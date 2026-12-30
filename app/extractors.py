"""Turn a public post URL into a normalized media description.

TikTok video  -> yt-dlp
TikTok photos -> gallery-dl
Instagram     -> gallery-dl, falling back to yt-dlp (video)
No user cookies or passwords are ever used.
"""
import json
import logging
import os
import re
import subprocess
import sys
from urllib.parse import urlsplit

import httpx
import yt_dlp

from .errors import AppError, classify
from .security import parse_input

log = logging.getLogger('tiksnap.extractor')

TIMEOUT = 45
MAX_ITEMS = 30
VIDEO_EXT = {"mp4", "webm", "mov", "m4v"}
IMAGE_EXT = {"jpg", "jpeg", "png", "webp", "heic"}


class _Quiet:
    def debug(self, *_): pass
    def warning(self, *_): pass
    def error(self, *_): pass


def watermark_state(platform: str, fmt: dict) -> str:
    """Only report what the source tells us. Never claim a pixel-level check."""
    note = str(fmt.get("format_note") or "").lower()
    if "watermarked" in note or fmt.get("format_id") == "download":
        return "watermarked"
    if platform == "tiktok" and str(fmt.get("format_id", "")).startswith(("play", "bytevc", "h264", "normal", "lowest", "adapt")):
        return "clean_source"
    return "unknown"


def video_options(platform: str, info: dict, jar=None) -> list[dict]:
    formats = info.get("formats") or [info]
    usable = []
    for f in formats:
        url = f.get("url")
        if not url or not str(url).startswith("https://"):
            continue
        if f.get("vcodec") == "none" or f.get("acodec") == "none" or (f.get("protocol") or "https") not in ("https", "http"):
            continue
        if (f.get("ext") or "mp4") not in VIDEO_EXT:
            continue
        headers = dict(f.get("http_headers") or info.get("http_headers") or {})
        if jar is not None:
            cookie = jar.get_cookie_header(url)
            if cookie:
                headers["Cookie"] = cookie
        codec = str(f.get("vcodec") or "").lower()
        usable.append({
            "url": url,
            "headers": headers,
            "ext": f.get("ext") or "mp4",
            "width": f.get("width"),
            "height": f.get("height"),
            "size": f.get("filesize") or f.get("filesize_approx"),
            "size_exact": bool(f.get("filesize")),
            "codec": "H.265" if codec.startswith(("hev", "h265", "bytevc1")) else "H.264" if codec.startswith(("avc", "h264")) else None,
            "watermark": watermark_state(platform, f),
            "tbr": f.get("tbr") or 0,
        })
    # clean first, then larger, then H.264 (plays everywhere), then bitrate
    usable.sort(key=lambda o: (o["watermark"] == "watermarked", -(min(o["width"] or 0, o["height"] or 0)),
                               o["codec"] == "H.265", -o["tbr"]))
    seen, out = set(), []
    for o in usable:
        key = (o["watermark"], o["width"], o["height"], o["codec"])
        if key in seen:
            continue
        seen.add(key)
        o["id"] = f"q{len(out)}"
        out.append(o)
    return out[:8]


def run_ytdlp(platform: str, url: str) -> dict:
    opts = {"quiet": True, "no_warnings": True, "logger": _Quiet(), "skip_download": True,
            "socket_timeout": 15, "retries": 1, "playlistend": MAX_ITEMS, "cachedir": False}
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
            entries = list(info.get("entries") or []) or [info]
            items = []
            for e in entries[:MAX_ITEMS]:
                options = video_options(platform, e, ydl.cookiejar)
                if options:
                    items.append({"type": "video", "thumb": e.get("thumbnail"), "options": options,
                                  "duration": e.get("duration")})
    except yt_dlp.utils.DownloadError as exc:
        raise AppError(classify(str(exc)))
    if not items:
        raise AppError("NOT_FOUND", "Tidak ada video yang bisa diunduh dari tautan ini.")
    return {"title": (info.get("title") or info.get("description") or "")[:200],
            "author": info.get("uploader") or info.get("channel") or "", "items": items}


def parse_gallery(messages: list) -> dict:
    """Parse gallery-dl event messages and per-file JSON metadata."""
    items, meta, error, sound = [], {}, None, None
    # A single event may be emitted as one JSON array rather than an array of events.
    if isinstance(messages, dict):
        messages = [messages]
    if isinstance(messages, list) and messages and isinstance(messages[0], int):
        messages = [messages]

    for msg in messages:
        # Some gallery-dl builds emit one metadata object per file with --dump-json.
        # Normalize that shape to the same file event used by the event-message format.
        if isinstance(msg, dict):
            meta = meta or msg
            if not msg.get("url"):
                continue
            msg = [3, msg["url"], msg]
        if not isinstance(msg, list) or not msg:
            continue
        if msg[0] == -1:
            details = msg[1] if len(msg) > 1 else None
            if isinstance(details, dict):
                error = f'{details.get("error") or ""}: {details.get("message") or ""}'.strip(": ")
            elif isinstance(details, str):
                error = details
            else:
                error = str(details or "gallery-dl reported an unspecified error")
        elif msg[0] == 2 and len(msg) > 1 and isinstance(msg[1], dict):
            meta = meta or msg[1]
        elif msg[0] == 3 and len(msg) > 2 and isinstance(msg[2], dict):
            url, kw = msg[1], msg[2]
            ext = str(kw.get("extension") or "").lower()
            if url.startswith("ytdl:"):
                url = url[5:]
            # the post's music: TikTok marks it type=audio, Instagram repeats it in audio_url
            if kw.get("type") == "audio" or url == kw.get("audio_url"):
                if url.startswith("https://") and not url.startswith(("https://www.tiktok.com/", "https://www.instagram.com/")):
                    sound = sound or {"url": url, "headers": {}}
                continue
            if len(items) >= MAX_ITEMS:
                continue
            if not url.startswith("https://") or ext not in VIDEO_EXT | IMAGE_EXT:
                continue  # DASH manifests
            kind = "video" if ext in VIDEO_EXT else "photo"
            items.append({
                "type": kind,
                "thumb": kw.get("display_url") or (url if kind == "photo" else None),
                "duration": None,
                "options": [{"id": "q0", "url": url, "headers": {}, "ext": "jpg" if ext == "jpeg" else ext,
                             "width": kw.get("width"), "height": kw.get("height"), "size": None,
                             "size_exact": False, "codec": None, "watermark": "unknown"}],
            })
    if not items:
        raise AppError(classify(error) if error else "NOT_FOUND")
    title = meta.get("description") or meta.get("desc") or meta.get("title") or ""
    author = meta.get("username") or meta.get("fullname") or ""
    if not author and isinstance(meta.get("author"), dict):
        author = meta["author"].get("uniqueId") or ""
    return {"title": str(title)[:200], "author": str(author), "items": items, "sound": sound}


def run_gallery(url: str) -> dict:
    cmd = [sys.executable, "-m", "gallery_dl", "--config-ignore", "--dump-json",
           "--http-timeout", "15", "--retries", "1", "--range", f"1-{MAX_ITEMS + 1}",
           "-o", "extractor.instagram.audio=merged", url]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=TIMEOUT,
                              env={**os.environ, "PYTHONPATH": os.pathsep.join(p for p in sys.path if p),
                                   "HOME": "/tmp", "XDG_CACHE_HOME": "/tmp"})
    except subprocess.TimeoutExpired:
        raise AppError("TIMEOUT")
    # gallery-dl versions may emit either one JSON document or JSONL
    # (one message array per line). Accept both formats before parsing.
    parse_mode = "json"
    try:
        messages = json.loads(proc.stdout)
    except ValueError:
        parse_mode = "jsonl"
        messages = []
        try:
            for line in proc.stdout.splitlines():
                if line.strip():
                    messages.append(json.loads(line))
        except ValueError:
            code = classify(proc.stderr or proc.stdout)
            log.warning("gallery-dl output invalid: returncode=%s mode=%s stdout_bytes=%s stderr_bytes=%s classified=%s",
                        proc.returncode, parse_mode, len(proc.stdout or ""), len(proc.stderr or ""), code)
            raise AppError(code)
    if isinstance(messages, dict):
        messages = [messages]
    if not messages:
        code = classify(proc.stderr or proc.stdout)
        log.warning("gallery-dl returned no messages: returncode=%s stdout_bytes=%s stderr_bytes=%s classified=%s",
                    proc.returncode, len(proc.stdout or ""), len(proc.stderr or ""), code)
        raise AppError(code)
    try:
        media = parse_gallery(messages)
    except AppError as exc:
        first = messages[0] if isinstance(messages, list) and messages else None
        if isinstance(first, dict):
            shape = "dict:" + ",".join(sorted(str(k) for k in first.keys())[:12])
            details = first.get("message") or first.get("error") or ""
        elif isinstance(first, list):
            shape = "list:event=" + str(first[0] if first else "empty") + ":len=" + str(len(first))
            details = first[1] if len(first) > 1 else ""
        else:
            shape, details = type(first).__name__, ""
        # Keep diagnostics useful without recording full media URLs or credentials.
        diagnostic = re.sub(r"https?://\\S+", "[url]", str(details))
        diagnostic = re.sub(r"(?i)(cookie|authorization|password|token)=\\S+", r"\\1=[redacted]", diagnostic)
        diagnostic = " ".join(diagnostic.split())[:240]
        log.warning("gallery-dl media parse failed: returncode=%s mode=%s messages_type=%s message_count=%s first_shape=%s stdout_bytes=%s stderr_bytes=%s classified=%s detail=%r",
                    proc.returncode, parse_mode, type(messages).__name__,
                    len(messages) if hasattr(messages, "__len__") else -1, shape,
                    len(proc.stdout or ""), len(proc.stderr or ""), exc.code, diagnostic)
        raise
    log.info("gallery-dl media parsed: returncode=%s mode=%s item_count=%s", proc.returncode, parse_mode, len(media["items"]))
    return media


def expand_short(url: str) -> str:
    """vt./vm.tiktok.com links hide whether the post is a video or photos: read one redirect."""
    parts = urlsplit(url)
    if parts.hostname not in ("vt.tiktok.com", "vm.tiktok.com") and not parts.path.startswith("/t/"):
        return url
    try:
        resp = httpx.get(url, follow_redirects=False, timeout=10)
        platform, target = parse_input(resp.headers.get("location", ""))
    except (httpx.HTTPError, AppError):
        return url
    return target if platform == "tiktok" else url


def extract(platform: str, url: str) -> dict:
    if platform == "tiktok":
        url = expand_short(url)
        if "/photo/" in url:
            media = run_gallery(url)
            referer = {"Referer": "https://www.tiktok.com/"}
            for item in media["items"]:
                for option in item["options"]:
                    option["headers"] = referer
            if media["sound"]:
                media["sound"]["headers"] = referer
            return media
        return run_ytdlp(platform, url)
    try:
        media = run_gallery(url)
    except AppError as first:
        if first.code in ("PRIVATE", "NOT_FOUND"):
            raise
        try:
            return run_ytdlp(platform, url)
        except AppError as fallback:
            log.warning("Instagram fallback failed: gallery_code=%s ytdlp_code=%s", first.code, fallback.code)
            # Prefer the fallback's more specific diagnosis when it differs.
            raise fallback if fallback.code != "EXTRACTOR" else first

    # Instagram's public CDN can reject requests without an origin referrer.
    # Keep this limited to public media URLs returned by gallery-dl; no cookies
    # or authenticated-session data are added.
    referer = {"Referer": "https://www.instagram.com/"}
    for item in media["items"]:
        for option in item["options"]:
            option["headers"] = {**(option.get("headers") or {}), **referer}
    if media.get("sound"):
        media["sound"]["headers"] = {**(media["sound"].get("headers") or {}), **referer}
    return media
