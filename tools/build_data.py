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

# Order matters: more specific headings first (e.g. "AI နှင့် Automation"
# must win over "AI သတင်း"). V1.3 headings are optional in a brief;
# editions without them simply have no stories in the new categories.
CATS = [
    ("ကွန်ရက်နှင့် ဆက်သွယ်ရေး", "network"), ("Network & Telecom", "network"),
    ("ဆိုက်ဘာလုံခြုံရေးနှင့် CVE", "security"), ("Cybersecurity & CVE", "security"),
    ("Linux နှင့် Cloud", "linux"), ("Linux & Cloud", "linux"),
    ("AI နှင့် Automation", "automation"), ("AI & Automation", "automation"),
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
executive_summary = []  # V1.2: from "Exec: ..." lines under stories (max 5)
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
                "source": urlparse(url).netloc.replace("www.", ""),
                "date": date, "mins": 2,
            })
    elif line.strip().startswith("![") and cur and articles and articles[-1]["cat"] == cur:
        m = re.match(r"!\[(.*?)\]\((https?://[^)]+)\)", line.strip())
        if m:  # featured story image: ![credit](image-url) — only verified-loadable URLs
            articles[-1]["featured"] = True
            articles[-1]["image"] = {"url": m.group(2).strip(), "credit": m.group(1).strip()}
    elif line.strip().startswith(("Tags:", "tags:")) and cur and articles and articles[-1]["cat"] == cur:
        # V1.2: "Tags: tag one, tag two" — derived from the story's real content
        tags = [t.strip() for t in line.strip().split(":", 1)[1].split(",") if t.strip()]
        if tags:
            articles[-1]["tags"] = tags[:6]
    elif line.strip().startswith(("Published:", "published:")) and cur and articles and articles[-1]["cat"] == cur:
        # V1.2: only when the source itself shows the date/time; never guess.
        val = line.strip().split(":", 1)[1].strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?([+-]\d{2}:?\d{2}|Z)?)?", val):
            articles[-1]["published_at"] = val.replace(" ", "T")
    elif line.strip().startswith(("CVE:", "cve:")) and cur and articles and articles[-1]["cat"] == cur:
        # V1.3 structured CVE fields, pipe-separated, trailing fields optional:
        # CVE: CVE-2026-00000 | critical | 9.6 | affected product/versions | fixed version | https://official-advisory | exploited
        # Only values verified from the official advisory; omit unknown
        # trailing fields (use "-" for an unknown middle field). Never invent.
        parts = [x.strip() for x in line.strip().split(":", 1)[1].split("|")]
        if parts and re.fullmatch(r"CVE-\d{4}-\d{4,}", parts[0], re.I):
            cve = {"id": parts[0].upper()}
            def field(i):
                return parts[i] if len(parts) > i and parts[i] not in ("", "-") else None
            if field(1) and field(1).lower() in ("critical", "high", "medium", "low"):
                cve["severity"] = field(1).lower()
            if field(2):
                try:
                    cve["cvss"] = float(field(2))
                except ValueError:
                    pass
            if field(3):
                cve["affected"] = field(3)
            if field(4):
                cve["fixed"] = field(4)
            if field(5) and field(5).startswith(("http://", "https://")):
                cve["advisory_url"] = field(5)
            if field(6) and field(6).lower() in ("exploited", "yes", "true"):
                cve["exploited"] = True
            articles[-1]["cve"] = cve
    elif line.strip().startswith(("Exec:", "exec:")) and cur and articles and articles[-1]["cat"] == cur:
        # V1.2: marks this story for the executive summary (order = brief order)
        summary = line.strip().split(":", 1)[1].strip()
        if summary and len(executive_summary) < 5:
            executive_summary.append({"id": articles[-1]["id"], "summary": summary})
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
if executive_summary:
    edition["executive_summary"] = executive_summary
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
