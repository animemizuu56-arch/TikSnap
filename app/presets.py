"""Alight Motion preset links shared in the public comments of a TikTok video. No login, no cookies."""
import re
import time

import httpx

from .errors import AppError
from .extractors import expand_short
from .security import parse_input

API = "https://www.tiktok.com/api/comment/list/"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36"
# only known preset hosts: never surface arbitrary links written by strangers
LINK = re.compile(r"(?<![\w.@/-])(?:https?://)?(?:www\.)?((?:alight\.link|alightcreative\.com|drive\.google\.com|mediafire\.com|mega\.nz)"
                  r"/[A-Za-z0-9\-._~/?#=&%+!]+)", re.I)


def find_links(text: str) -> list[str]:
    return ["https://" + m.rstrip(".,!?#&") for m in LINK.findall(text or "")]


def video_id(raw: str) -> tuple[str, str]:
    platform, url = parse_input(raw)
    if platform != "tiktok":
        raise AppError("UNSUPPORTED", "Fitur preset hanya untuk tautan video TikTok.")
    url = expand_short(url)
    found = re.search(r"/(?:video|photo)/(\d{6,25})", url)
    if not found:
        raise AppError("INVALID_URL", "Tempel tautan video TikTok, bukan profil atau halaman lain.")
    author = re.search(r"/@([\w.]+)/", url)
    return found.group(1), author.group(1).lower() if author else ""


def _get(client: httpx.Client, url: str, params: dict) -> dict:
    try:
        resp = client.get(url, params={"aid": 1988, **params})
        return resp.json()
    except httpx.TimeoutException:
        raise AppError("TIMEOUT")
    except httpx.HTTPError:
        raise AppError("NETWORK")
    except ValueError:
        raise AppError("EXTRACTOR", "TikTok tidak memberikan komentarnya. Salin linknya dari komentar lalu tempel di sini.")


def scan(raw: str, pages: int = 6, budget: float = 25.0, transport=None) -> dict:
    vid, author = video_id(raw)
    links, seen, scanned, cursor, total = [], set(), 0, 0, None
    deadline = time.monotonic() + budget

    def take(comment: dict):
        nonlocal scanned
        scanned += 1
        user = comment.get("user") or {}
        own = bool(author) and str(user.get("unique_id") or "").lower() == author
        for link in find_links(comment.get("text")):
            if link not in seen and len(links) < 30:
                seen.add(link)
                links.append({"url": link, "by_creator": own, "comment": str(comment.get("text"))[:140]})

    headers = {"User-Agent": UA, "Referer": "https://www.tiktok.com/"}
    with httpx.Client(headers=headers, timeout=10, transport=transport) as client:
        threads = []
        for _ in range(pages):
            data = _get(client, API, {"aweme_id": vid, "count": 50, "cursor": cursor})
            comments = data.get("comments") or []
            total = data.get("total") or total
            for c in comments:
                take(c)
                # creators often put the link in a reply
                if c.get("reply_comment_total") and re.search(r"preset|link|xml|5mb", str(c.get("text")), re.I):
                    threads.append(c.get("cid"))
            cursor = data.get("cursor") or cursor + 50
            if not comments or not data.get("has_more") or time.monotonic() > deadline:
                break
        for cid in threads[:10]:
            if time.monotonic() > deadline:
                break
            data = _get(client, API + "reply/", {"item_id": vid, "comment_id": cid, "count": 50, "cursor": 0})
            for c in data.get("comments") or []:
                take(c)
    if not scanned:
        raise AppError("NOT_FOUND", "Komentar tidak terbaca (video privat, dihapus, atau komentar dimatikan).")
    links.sort(key=lambda x: not x["by_creator"])
    return {"links": links, "scanned": scanned, "total": total}
