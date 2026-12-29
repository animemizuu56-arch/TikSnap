"""Temporary files, safe filenames, size/MIME-checked downloads, ZIP, cleanup."""
import os
import re
import secrets
import subprocess
import time
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin

import httpx
import imageio_ffmpeg

from .errors import AppError
from .security import check_media_url

MAX_FILE = int(os.getenv("TIKSNAP_MAX_MB", "200")) * 1024 * 1024
TZ = timezone(timedelta(hours=float(os.getenv("TIKSNAP_UTC_OFFSET", "8"))))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36"


def make_filename(kind: str, ext: str) -> str:
    """TikSnap.io_<Kind>_<YYYYMMDD>_<HHMMSS+random>.<ext>: unique without shared storage."""
    now = datetime.now(TZ)
    return f"TikSnap.io_{kind}_{now:%Y%m%d}_{now:%H%M%S}{secrets.randbelow(1000):03d}.{ext}"


def sniff(head: bytes) -> tuple[str, str] | None:
    """Identify the real file type from magic bytes."""
    if head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand in (b"M4A ", b"M4B "):
            return "m4a", "audio/mp4"
        if brand in (b"heic", b"heix", b"mif1"):
            return "heic", "image/heic"
        if brand == b"qt  ":
            return "mov", "video/quicktime"
        return "mp4", "video/mp4"
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        return "webm", "video/webm"
    if head.startswith(b"\xff\xd8\xff"):
        return "jpg", "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", "image/png"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp", "image/webp"
    if head.startswith(b"ID3") or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE6 == 0xE2):
        return "mp3", "audio/mpeg"
    return None


def make_client() -> httpx.Client:
    return httpx.Client(timeout=httpx.Timeout(20.0, connect=10.0), follow_redirects=False)


def open_media(client: httpx.Client, url: str, headers: dict, extra: dict | None = None) -> httpx.Response:
    """Streamed GET that re-validates every redirect hop."""
    for _ in range(5):
        check_media_url(url)
        hdrs = {"User-Agent": UA, **(headers or {}), **(extra or {})}
        resp = client.send(client.build_request("GET", url, headers=hdrs), stream=True)
        if resp.status_code in (301, 302, 303, 307, 308):
            target = urljoin(url, resp.headers.get("location", ""))
            resp.close()
            # never forward cookies to a different host
            if httpx.URL(target).host != httpx.URL(url).host:
                headers = {k: v for k, v in (headers or {}).items() if k.lower() != "cookie"}
            url = target
            continue
        if resp.status_code >= 400:
            code = resp.status_code
            resp.close()
            raise AppError("NOT_FOUND" if code in (404, 410) else "PROCESS_FAILED",
                           None if code in (404, 410) else f"Sumber menolak unduhan (HTTP {code}). Proses ulang tautannya.")
        return resp
    raise AppError("PROCESS_FAILED", "Terlalu banyak pengalihan.")


def download(option: dict, dest: Path, progress, budget: int = MAX_FILE, deadline: float | None = None) -> tuple[str, str, int]:
    """Download one option to dest; return (ext, mime, bytes)."""
    deadline = deadline or time.monotonic() + 300
    try:
        with make_client() as client:
            resp = open_media(client, option["url"], option.get("headers"))
            try:
                total = int(resp.headers.get("content-length") or 0)
                if total > budget:
                    raise AppError("TOO_LARGE")
                done, head = 0, b""
                with open(dest, "wb") as fh:
                    for chunk in resp.iter_bytes(65536):
                        done += len(chunk)
                        if done > budget:
                            raise AppError("TOO_LARGE")
                        if time.monotonic() > deadline:
                            raise AppError("TIMEOUT")
                        if len(head) < 16:
                            head += chunk[:16 - len(head)]
                        fh.write(chunk)
                        progress(done, total)
            finally:
                resp.close()
    except httpx.TimeoutException:
        raise AppError("TIMEOUT")
    except httpx.HTTPError:
        raise AppError("NETWORK")
    kind = sniff(head)
    if not kind:
        raise AppError("BAD_MIME")
    return kind[0], kind[1], done


def extract_sound(src: Path, ext: str, folder: Path, stem: str = "sound") -> tuple[Path, str, str]:
    """Return (path, ext, mime) of the audio in a downloaded file, without re-encoding when possible."""
    if ext == "mp3":
        return src, "mp3", "audio/mpeg"
    out = folder / f"{stem}.m4a"
    base = [imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-loglevel", "error", "-y",
            "-protocol_whitelist", "file", "-i", str(src), "-map", "0:a:0", "-vn"]
    try:
        for codec in (["-c:a", "copy"], ["-c:a", "aac", "-b:a", "192k"]):
            done = subprocess.run([*base, *codec, "-f", "mp4", str(out)], capture_output=True, timeout=90)
            if done.returncode == 0 and out.stat().st_size:
                return out, "m4a", "audio/mp4"
            if b"matches no streams" in done.stderr:
                raise AppError("PROCESS_FAILED", "Media ini tidak punya suara.")
    except subprocess.TimeoutExpired:
        raise AppError("TIMEOUT")
    raise AppError("PROCESS_FAILED", "Suara tidak bisa diambil dari media ini.")


def _ffmpeg(args: list[str], timeout: float) -> subprocess.CompletedProcess:
    try:
        return subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-y", "-protocol_whitelist", "file", *args],
                              capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise AppError("TIMEOUT")


def make_slideshow(photos: list[Path], sound: Path, folder: Path, photo_seconds: float = 3.0) -> Path:
    """One MP4: the photos in order, looping, for as long as the music plays (at most 3 minutes)."""
    probe = _ffmpeg(["-i", str(sound)], 30).stderr.decode(errors="replace")
    found = re.search(r"Duration: (\d+):(\d+):(\d+(?:\.\d+)?)", probe)
    length = int(found[1]) * 3600 + int(found[2]) * 60 + float(found[3]) if found else 0
    if "Audio:" not in probe:
        raise AppError("PROCESS_FAILED", "Musik postingan ini tidak bisa dibaca.")
    total = min(180.0, max(length, photo_seconds * len(photos), 3.0))

    # every frame gets the size of the first photo (longest side 1280), others are padded to fit
    head = _ffmpeg(["-i", str(photos[0])], 30).stderr.decode(errors="replace")
    size = re.search(r"Video:.*?, (\d{2,5})x(\d{2,5})", head)
    if not size:
        raise AppError("PROCESS_FAILED", "Format foto ini tidak bisa dijadikan video.")
    w, h = int(size[1]), int(size[2])
    scale = min(1.0, 1280 / max(w, h))
    w, h = max(2, int(w * scale) // 2 * 2), max(2, int(h * scale) // 2 * 2)
    frames = []
    for i, photo in enumerate(photos):
        frame = folder / f"frame{i}.jpg"
        done = _ffmpeg(["-i", str(photo), "-vf",
                        f"scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1",
                        "-frames:v", "1", "-q:v", "2", str(frame)], 60)
        if done.returncode or not frame.is_file():
            raise AppError("PROCESS_FAILED", "Format foto ini tidak bisa dijadikan video.")
        frames.append(frame)

    each = total if len(frames) == 1 else photo_seconds
    lines, clock, i = [], 0.0, 0
    while clock < total:
        lines.append(f"file '{frames[i % len(frames)].name}'\nduration {min(each, total - clock):.3f}")
        clock += each
        i += 1
    lines.append(f"file '{frames[(i - 1) % len(frames)].name}'")  # concat needs the last frame twice
    playlist = folder / "frames.txt"
    playlist.write_text("\n".join(lines))

    out = folder / "slideshow.mp4"
    done = _ffmpeg(["-f", "concat", "-safe", "0", "-i", str(playlist), "-stream_loop", "-1",
                    "-protocol_whitelist", "file", "-i", str(sound), "-map", "0:v:0", "-map", "1:a:0",
                    "-vf", "fps=12,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage",
                    "-crf", "23", "-c:a", "aac", "-b:a", "160k", "-t", f"{total:.3f}", "-movflags", "+faststart", str(out)], 240)
    if done.returncode or not out.is_file():
        raise AppError("PROCESS_FAILED", "Video gagal dibuat.")
    return out


def ffmpeg_ready() -> bool:
    try:
        return subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-version"], capture_output=True, timeout=15).returncode == 0
    except (OSError, RuntimeError, subprocess.TimeoutExpired):
        return False


def build_zip(parts: list[tuple[Path, str]], dest: Path) -> None:
    # media is already compressed: store, don't deflate
    with zipfile.ZipFile(dest, "w", zipfile.ZIP_STORED) as zf:
        for path, name in parts:
            zf.write(path, name)
