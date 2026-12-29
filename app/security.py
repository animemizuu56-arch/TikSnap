"""URL validation, domain allowlists, SSRF protection, rate limiting."""
import ipaddress
import socket
import threading
import time
from urllib.parse import urlsplit, urlunsplit

from .errors import AppError

INPUT_HOSTS = {
    "tiktok": {"tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"},
    "instagram": {"instagram.com", "www.instagram.com", "m.instagram.com"},
}
# Media may only be fetched from these CDN domains (exact match or subdomain).
MEDIA_SUFFIXES = (
    "tiktok.com", "tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com", "tiktokv.com",
    "tiktokv.us", "tiktokv.eu", "muscdn.com", "byteoversea.com", "ibytedtos.com",
    "ibyteimg.com", "cdninstagram.com", "fbcdn.net",
)


def parse_input(raw: str) -> tuple[str, str]:
    """Return (platform, normalized_url) or raise AppError."""
    raw = (raw or "").strip()
    if not raw or len(raw) > 2048 or any(c.isspace() or ord(c) < 32 for c in raw) or "\\" in raw:
        raise AppError("INVALID_URL")
    if "://" not in raw:
        raw = "https://" + raw
    try:
        parts = urlsplit(raw)
        port = parts.port
    except ValueError:
        raise AppError("INVALID_URL")
    host = (parts.hostname or "").lower().rstrip(".")
    if parts.scheme not in ("http", "https") or not host or "." not in host:
        raise AppError("INVALID_URL")
    if parts.username or parts.password or port not in (None, 80, 443):
        raise AppError("INVALID_URL")
    for platform, hosts in INPUT_HOSTS.items():
        if host in hosts:
            if parts.path in ("", "/"):
                raise AppError("INVALID_URL")
            return platform, urlunsplit(("https", host, parts.path, parts.query, ""))
    raise AppError("UNSUPPORTED")


def _resolve(host: str) -> list[str]:
    return [i[4][0] for i in socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)]


def check_media_url(url: str) -> str:
    """Reject anything that is not an https URL on an allowed CDN with public IPs."""
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise AppError("PROCESS_FAILED")
    host = (parts.hostname or "").lower().rstrip(".")
    allowed = any(host == s or host.endswith("." + s) for s in MEDIA_SUFFIXES)
    if parts.scheme != "https" or not allowed or parts.username or port not in (None, 443):
        raise AppError("PROCESS_FAILED", "Alamat media dari sumber ditolak oleh filter keamanan.")
    try:
        ips = _resolve(host)
    except OSError:
        raise AppError("NETWORK")
    if not ips or any(not ipaddress.ip_address(ip.split("%")[0]).is_global for ip in ips):
        raise AppError("PROCESS_FAILED", "Alamat media dari sumber ditolak oleh filter keamanan.")
    return url


class RateLimiter:
    """Sliding-window limiter, per process."""

    def __init__(self, limit: int, window: float = 60.0):
        self.limit, self.window = limit, window
        self.hits: dict[str, list[float]] = {}
        self.lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self.lock:
            if len(self.hits) > 5000:
                self.hits = {k: v for k, v in self.hits.items() if v and now - v[-1] < self.window}
            recent = [t for t in self.hits.get(key, []) if now - t < self.window]
            if len(recent) >= self.limit:
                self.hits[key] = recent
                raise AppError("RATE_LIMIT")
            recent.append(now)
            self.hits[key] = recent
