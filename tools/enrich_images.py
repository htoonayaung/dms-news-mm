#!/usr/bin/env python3
"""Enrich DMS News articles with verified og:image / twitter:image.

Reads data/latest.json (+ archive/<edition_date>.json mirror), for each
article without `image` fetches source_url, extracts og:image then
twitter:image, HEAD-verifies content-type image/*, inserts
image={url, credit=source domain}. Idempotent, fail-reason counts printed.
Never guesses/stock images: only the source article's own meta image.
Usage: python3 tools/enrich_images.py [--timeout 8] [--workers 8]
"""
import argparse, concurrent.futures, html, json, pathlib, re, urllib.parse, urllib.request
from collections import Counter

SITE = pathlib.Path(__file__).resolve().parent.parent
UA = {"User-Agent": "Mozilla/5.0 (compatible; DMSNewsBot/1.0)"}

def fetch(url, timeout, method="GET"):
    req = urllib.request.Request(url, headers=UA, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.headers.get("Content-Type",""), r.read(300_000) if method=="GET" else b""

def extract(page, base):
    text = page.decode("utf-8", "ignore")
    for prop in ("og:image", "twitter:image", "og:image:url"):
        for m in re.finditer(r'<meta[^>]+>', text, re.I):
            tag = m.group(0)
            if prop in tag:
                c = re.search(r'content=["\']([^"\']+)["\']', tag, re.I)
                if c:
                    return urllib.parse.urljoin(base, html.unescape(c.group(1).strip()))
    return None

def one(article, timeout):
    url = article.get("source_url") or ""
    if not url.startswith("http"):
        return article["id"], None, "no-source-url"
    try:
        _, ctype, body = fetch(url, timeout)
    except Exception as e:
        return article["id"], None, f"fetch-{type(e).__name__}"
    if "html" not in ctype and b"<meta" not in body[:5000].lower():
        return article["id"], None, "not-html"
    img = extract(body, url)
    if not img:
        return article["id"], None, "no-og-image"
    try:
        _, ict, _ = fetch(img, timeout, "HEAD")
    except Exception:
        try:  # some CDNs reject HEAD
            _, ict, _ = fetch(img, timeout)
        except Exception as e:
            return article["id"], None, f"img-{type(e).__name__}"
    if not ict.startswith("image/"):
        return article["id"], None, f"img-type-{ict[:30]}"
    credit = urllib.parse.urlparse(url).netloc.replace("www.", "")
    return article["id"], {"url": img, "credit": credit}, "ok"

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--timeout", type=float, default=8)
    ap.add_argument("--workers", type=int, default=8); args = ap.parse_args()
    latest = SITE / "data" / "latest.json"
    data = json.loads(latest.read_text(encoding="utf-8"))
    arts = data.get("articles", [])
    before = sum(1 for a in arts if a.get("image"))
    todo = [a for a in arts if not a.get("image")]
    reasons = Counter(); found = {}
    with concurrent.futures.ThreadPoolExecutor(args.workers) as ex:
        for aid, img, why in ex.map(lambda a: one(a, args.timeout), todo):
            reasons[why] += 1
            if img: found[aid] = img
    for a in arts:
        if a["id"] in found: a["image"] = found[a["id"]]
    after = sum(1 for a in arts if a.get("image"))
    latest.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    arch = SITE / "archive" / f"{data['edition_date']}.json"
    if arch.exists():
        d = json.loads(arch.read_text(encoding="utf-8"))
        by = {a["id"]: a.get("image") for a in arts}
        for a in d.get("articles", []):
            if by.get(a["id"]): a["image"] = by[a["id"]]
        arch.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"images {before}/{len(arts)} -> {after}/{len(arts)}; attempted={len(todo)} reasons={dict(reasons)}")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
