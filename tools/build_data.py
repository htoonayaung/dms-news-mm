#!/usr/bin/env python3
"""Convert a daily brief markdown file into news JSON (data only; never touches UI files).

Usage: build_data.py YYYY-MM-DD [brief.md]
Reads briefs/<date>-website.md if present else briefs/<date>.md (relative to goal dir),
or the explicit brief path. Writes data/latest.json, archive/<date>.json and
data/archive-index.json in the site root (parent of tools/).
"""
import hashlib, json, pathlib, re, sys
from urllib.parse import urlparse

date = sys.argv[1]
site = pathlib.Path(__file__).resolve().parent.parent
goal = site.parent.parent
if len(sys.argv) > 2:
    brief = pathlib.Path(sys.argv[2])
else:
    website_brief = goal / "briefs" / f"{date}-website.md"
    brief = website_brief if website_brief.exists() else goal / "briefs" / f"{date}.md"
text = brief.read_text(encoding="utf-8")

CATS = [
    ("မြန်မာ့သတင်း", "mm"), ("နိုင်ငံတကာသတင်း", "world"),
    ("နည်းပညာသတင်း", "tech"), ("ကွန်ပျူတာသတင်း", "computer"),
    ("AI သတင်း", "ai"),
]
def cat_id(heading):
    for name, cid in CATS:
        if name in heading:
            return cid
    return None

articles, cur = [], None
for line in text.splitlines():
    if line.startswith("## "):
        cur = cat_id(line[3:].strip())
    elif line.startswith("**[") and cur:
        m = re.match(r"\*\*\[(.+?)\]\((https?://[^)]+)\)\*\*", line)
        if m:
            title, url = m.group(1).strip(), m.group(2).strip()
            aid = hashlib.sha1((date + url + title).encode()).hexdigest()[:12]
            articles.append({
                "id": f"{date}-{aid}", "cat": cur, "title": title, "summary": "",
                "source_url": url,
                "source_name": urlparse(url).netloc.replace("www.", ""),
                "date": date, "mins": 2,
            })
    elif line.strip().startswith("![") and cur and articles and articles[-1]["cat"] == cur:
        m = re.match(r"!\[(.*?)\]\((https?://[^)]+)\)", line.strip())
        if m:  # featured story image: ![credit](image-url) — only verified-loadable URLs
            articles[-1]["featured"] = True
            articles[-1]["image"] = {"url": m.group(2).strip(), "credit": m.group(1).strip()}
    elif line.strip() and cur and articles and articles[-1]["cat"] == cur \
            and not line.startswith(("မှတ်ချက်", "#", "---")):
        articles[-1]["summary"] = (articles[-1]["summary"] + " " + line.strip()).strip()

for a in articles:
    a["mins"] = max(1, round(len(a["summary"]) / 600))

edition = {
    "edition_date": date,
    "updated_at": f"{date}T07:15:00+06:30",
    "articles": articles,
}
(site / "data").mkdir(exist_ok=True)
(site / "archive").mkdir(exist_ok=True)
payload = json.dumps(edition, ensure_ascii=False, indent=1)
(site / "archive" / f"{date}.json").write_text(payload, encoding="utf-8")

index_path = site / "data" / "archive-index.json"
editions = []
if index_path.exists():
    editions = json.loads(index_path.read_text(encoding="utf-8")).get("editions", [])
editions = [e for e in editions if e["date"] != date]
editions.append({"date": date, "path": f"archive/{date}.json", "count": len(articles)})
editions.sort(key=lambda e: e["date"], reverse=True)
index_path.write_text(json.dumps({"editions": editions}, ensure_ascii=False, indent=1), encoding="utf-8")

latest_path = site / "data" / "latest.json"
current = None
if latest_path.exists():
    current = json.loads(latest_path.read_text(encoding="utf-8")).get("edition_date")
if current is None or date >= current:
    latest_path.write_text(payload, encoding="utf-8")

from collections import Counter
print(date, dict(Counter(a["cat"] for a in articles)), "total", len(articles))
