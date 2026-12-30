"""TikSnap.io, stateless build for Vercel: everything a download needs travels in an encrypted token."""
import base64
import functools
import hashlib
import io
import json
import logging
import os
import shutil
import tempfile
import threading
import zlib
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageDraw
from pydantic import BaseModel, Field

from . import extractors, presets, storage
from .errors import AppError
from .security import RateLimiter, parse_input

log = logging.getLogger("tiksnap")
ROOT = Path(__file__).resolve().parent
TOKEN_TTL = 1800
MIMES = ("image/jpeg", "image/png", "image/webp", "image/heic", "video/mp4", "video/webm", "video/quicktime")
EXTENSIONS = {"video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "image/jpeg": "jpg",
              "image/png": "png", "image/webp": "webp", "image/heic": "heic"}
resolve_limit = RateLimiter(int(os.getenv("TIKSNAP_RESOLVE_PER_MIN", "12")))
download_limit = RateLimiter(int(os.getenv("TIKSNAP_JOBS_PER_MIN", "30")))
slots = threading.BoundedSemaphore(12)


def _fernet() -> Fernet:
    secret = os.getenv("TIKSNAP_SECRET")
    if not secret:
        secret = (ROOT / "secret.key").read_text().strip()
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(secret.encode()).digest()))


def seal(data: dict) -> str:
    return _fernet().encrypt(zlib.compress(json.dumps(data).encode())).decode()


def unseal(token: str) -> dict:
    try:
        return json.loads(zlib.decompress(_fernet().decrypt(token.encode(), ttl=TOKEN_TTL)))
    except (InvalidToken, ValueError):
        raise AppError("EXPIRED")


app = FastAPI(title="TikSnap.io", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def headers(request: Request, call_next):
    limit = 200_000 if request.url.path in ("/api/zip", "/api/slideshow") else 4096
    if request.method == "POST" and int(request.headers.get("content-length") or 0) > limit:
        return JSONResponse({"error": {"code": "INVALID_URL", "message": "Permintaan terlalu besar."}}, 413)
    resp = await call_next(request)
    resp.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data: blob:; media-src 'self'; style-src 'self' 'unsafe-inline'; "
        "script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    return resp


@app.exception_handler(AppError)
async def app_error(_request, exc: AppError):
    return JSONResponse({"error": {"code": exc.code, "message": exc.message}}, exc.status)


def client_ip(request: Request) -> str:
    # Vercel overwrites X-Forwarded-For, so it can be trusted there.
    if os.getenv("VERCEL"):
        fwd = request.headers.get("x-forwarded-for")
        if fwd:
            return fwd.split(",")[0].strip()
    return request.client.host if request.client else "?"


class ResolveBody(BaseModel):
    url: str = Field(max_length=2048)


class ZipBody(BaseModel):
    tokens: list[str] = Field(min_length=1, max_length=31)


@app.get("/api/health")
def health():
    return {"ok": True, "sound": storage.ffmpeg_ready()}


@app.post("/api/resolve")
def resolve(body: ResolveBody, request: Request):
    resolve_limit.check(client_ip(request))
    platform, url = parse_input(body.url)
    log.info("resolve started: platform=%s", platform)
    try:
        media = extractors.extract(platform, url)
    except AppError as exc:
        log.warning("resolve failed: platform=%s code=%s", platform, exc.code)
        raise
    except Exception:
        log.exception("extractor crashed: platform=%s", platform)
        raise AppError("EXTRACTOR")
    log.info("resolve completed: platform=%s item_count=%s", platform, len(media.get("items") or []))
    def sound_token(source: dict) -> str:
        return seal({"u": source["url"], "h": source.get("headers") or {}, "p": platform, "k": "audio"})

    post_sound = sound_token(media["sound"]) if media.get("sound") else None
    items = []
    for i, item in enumerate(media["items"]):
        options = []
        for o in item["options"]:
            token = seal({"u": o["url"], "h": o.get("headers") or {}, "p": platform, "k": item["type"]})
            options.append({**{k: o.get(k) for k in ("id", "ext", "width", "height", "size", "size_exact", "codec", "watermark")},
                            "token": token})
        items.append({"index": i, "type": item["type"], "duration": item.get("duration"), "options": options,
                      # a video carries its own sound; photos use the post's music
                      "sound": sound_token(item["options"][0]) if item["type"] == "video" else post_sound,
                      "thumb": "/api/media?t=" + seal({"u": item["thumb"], "h": {}}) if item.get("thumb") else None,
                      "preview": "/api/media?t=" + options[0]["token"]})
    states = {o["watermark"] for it in media["items"] for o in it["options"]}
    return {"platform": platform, "url": url, "title": media["title"], "author": media["author"], "items": items,
            "has_clean": "clean_source" in states, "has_watermarked": "watermarked" in states}


@app.get("/api/media")
def preview(t: str, request: Request):
    data = unseal(t)
    client = storage.make_client()
    try:
        rng = request.headers.get("range", "")
        upstream = storage.open_media(client, data["u"], data["h"], {"Range": rng} if rng.startswith("bytes=") else None)
        ctype = upstream.headers.get("content-type", "").split(";")[0].strip().lower()
        if ctype not in MIMES:
            raise AppError("BAD_MIME")
    except AppError:
        client.close()
        raise
    except Exception:
        client.close()
        raise AppError("NETWORK")

    def body():
        sent = 0
        try:
            for chunk in upstream.iter_bytes(65536):
                sent += len(chunk)
                if sent > storage.MAX_FILE:
                    break
                yield chunk
        finally:
            upstream.close()
            client.close()

    out = {k: upstream.headers[k] for k in ("content-length", "content-range", "accept-ranges") if k in upstream.headers}
    out["Cache-Control"] = "private, max-age=600"
    return StreamingResponse(body(), upstream.status_code, out, media_type=ctype)


def send(path: Path, folder: str, name: str, mime: str) -> StreamingResponse:
    """Stream a finished temp file (streamed responses have no 4.5 MB cap), then delete it."""
    size = path.stat().st_size

    def body():
        try:
            with open(path, "rb") as fh:
                while chunk := fh.read(262144):
                    yield chunk
        finally:
            shutil.rmtree(folder, ignore_errors=True)
            slots.release()

    return StreamingResponse(body(), media_type=mime, headers={
        "Content-Disposition": f'attachment; filename="{name}"', "Content-Length": str(size), "Cache-Control": "no-store"})


def platform_name(data: dict) -> str:
    if "p" not in data:
        raise AppError("EXPIRED")
    return "TikTok" if data["p"] == "tiktok" else "Instagram"


def run(work):
    if not slots.acquire(blocking=False):
        raise AppError("BUSY")
    folder = tempfile.mkdtemp(prefix="tiksnap-")
    try:
        path, name, mime = work(Path(folder))
        return send(path, folder, name, mime)
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        slots.release()
        raise


@app.get("/api/download")
def download(t: str, request: Request):
    download_limit.check(client_ip(request))
    data = unseal(t)
    platform = platform_name(data)

    def work(folder: Path):
        tmp = folder / "part"
        ext, mime, _ = storage.download({"url": data["u"], "headers": data["h"]}, tmp, lambda *_: None)
        if data["k"] == "audio":
            out, ext, mime = storage.extract_sound(tmp, ext, folder)
            return out, storage.make_filename(f"{platform}_Sound", ext), mime
        kind = f"{platform}_Photo" if data["k"] == "photo" else platform
        return tmp, storage.make_filename(kind, ext), mime

    return run(work)


@app.post("/api/zip")
def download_zip(body: ZipBody, request: Request):
    download_limit.check(client_ip(request))
    entries = [unseal(t) for t in body.tokens]
    platform = platform_name(entries[0])

    def work(folder: Path):
        parts, total = [], 0
        for i, data in enumerate(entries):
            tmp = folder / f"part{i}"
            ext, _, size = storage.download({"url": data["u"], "headers": data["h"]}, tmp, lambda *_: None,
                                            storage.MAX_FILE - total)
            total += size
            if data["k"] == "audio":
                out, ext, _ = storage.extract_sound(tmp, ext, folder, f"sound{i}")
                parts.append((out, f"TikSnap.io_{platform}_Sound.{ext}"))
            else:
                parts.append((tmp, f"TikSnap.io_{platform}_{i + 1:02d}.{ext}"))
        out = folder / "all.zip"
        storage.build_zip(parts, out)
        return out, storage.make_filename(f"{platform}_Carousel", "zip"), "application/zip"

    return run(work)


@app.post("/api/slideshow")
def slideshow(body: ZipBody, request: Request):
    """Photos plus the post's music, rendered into one video."""
    download_limit.check(client_ip(request))
    entries = [unseal(t) for t in body.tokens]
    platform = platform_name(entries[0])
    photos = [e for e in entries if e["k"] == "photo"]
    sounds = [e for e in entries if e["k"] == "audio"]
    if not photos or not sounds:
        raise AppError("PROCESS_FAILED", "Postingan ini tidak punya foto atau musik untuk dijadikan video.")

    def work(folder: Path):
        files, total = [], 0
        for i, data in enumerate([sounds[0], *photos]):
            tmp = folder / f"part{i}"
            _, _, size = storage.download({"url": data["u"], "headers": data["h"]}, tmp, lambda *_: None,
                                          storage.MAX_FILE - total)
            total += size
            files.append(tmp)
        out = storage.make_slideshow(files[1:], files[0], folder)
        return out, storage.make_filename(f"{platform}_Video", "mp4"), "video/mp4"

    return run(work)


@app.post("/api/preset")
def preset(body: ResolveBody, request: Request):
    resolve_limit.check(client_ip(request))
    return presets.scan(body.url)


@functools.lru_cache(maxsize=8)
def render_icon(name: str) -> bytes:
    art = Image.open(ROOT.parent / "static" / "icon.webp").convert("RGBA")
    size = 512 if name == "maskable" else int(name)
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=size * 4 // 5, fill=255)
    art = art.resize((size, size), Image.LANCZOS)
    art.putalpha(mask.resize((size, size), Image.LANCZOS))
    if name in ("maskable", "180"):  # launchers crop these: keep the art inside a solid tile
        inner = int(size * (0.82 if name == "maskable" else 1))
        tile = Image.new("RGBA", (size, size), (20, 122, 16, 255))
        small = art.resize((inner, inner), Image.LANCZOS)
        tile.alpha_composite(small, ((size - inner) // 2, (size - inner) // 2))
        art = tile
    out = io.BytesIO()
    art.save(out, "PNG")
    return out.getvalue()


@app.get("/icons/{name}.png")
def icon(name: str):
    if name not in ("64", "96", "180", "192", "512", "maskable"):
        return Response(status_code=404)
    return Response(render_icon(name), media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


app.mount("/", StaticFiles(directory=ROOT.parent / "static", html=True), name="static")
