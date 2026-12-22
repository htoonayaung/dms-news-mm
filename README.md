# နေ့စဉ်သတင်း (Daily News MM)

မြန်မာ၊ နိုင်ငံတကာ၊ နည်းပညာ၊ ကွန်ပျူတာ၊ AI၊ Network & Telecom၊ Cybersecurity & CVE၊ Linux & Cloud၊ AI & Automation သတင်းများကို မြန်မာလို အကျဉ်းချုပ်ဖြင့် နေ့တိုင်း မနက် update လုပ်ပေးသော website ဖြစ်သည်။

Burmese daily news summary — Myanmar, world, tech, computer, AI, Network & Telecom, Cybersecurity & CVE, Linux & Cloud and AI & Automation news, updated every morning. Previous editions are in `archive/`.

## Structure (UI v1.4)

- `index.html`, `assets/styles.css`, `assets/app.js` — UI design (do not regenerate daily)
- `data/latest.json` — today's news data
- `data/health.json` — update health (last/next update, validation, counts); written by `tools/write_health.py`
- `data/archive-index.json` + `archive/YYYY-MM-DD.json` — past editions
- `archive/YYYY-MM-DD.html` — preserved historical HTML editions
- `tools/build_data.py YYYY-MM-DD` — convert the day's brief markdown to JSON data only

## Story schema (V1.1)

Each article may optionally carry `"featured": true` and
`"image": {"url": "https://…", "credit": "source name"}`. Images render only
for featured/breaking stories (cards), the lead hero, and the article reader;
they lazy-load and remove themselves on error. Only add image URLs verified to
load from the story's own source (e.g. a YouTube thumbnail
`https://i.ytimg.com/vi/<id>/hqdefault.jpg`); never invent or guess URLs.
In a brief markdown, put `![credit](image-url)` on its own line under a story
and `tools/build_data.py` will emit the fields. Max ~3 featured images/day.

## Story schema (V1.2)

News Intelligence + Improved Search: executive summary (top 5), source
verification, frequently-covered topics (not readership), related news,
read/unread, advanced search, weekly digest, text-to-speech. Optional new
fields: edition-level `executive_summary [{id, summary}]` and per-article
`source`, `published_at` (only when the source itself is dated — never
guessed), `tags[]`. Full rules: `docs/schema-v1.2.md`. Trending and the
weekly digest are computed client-side from the edition/archive JSONs —
no extra data files for the daily cron to maintain.

## Categories + CVE schema (V1.3)

New categories: `network` (Network & Telecom), `security`
(Cybersecurity & CVE Alerts), `linux` (Linux & Cloud Infrastructure),
`automation` (AI & Automation). CVE stories may carry a structured
optional `cve {id, severity, cvss, affected, fixed, advisory_url,
advisory_name, exploited}` object rendered as a severity-coloured card;
unknown fields are omitted, never invented, and `advisory_url` must be
the verified official advisory. Old editions without the new categories
keep rendering. Full rules + brief-markdown `CVE:` line format:
`docs/schema-v1.3.md`.

## Update health (V1.4)

`data/health.json` (written by the daily cron via `tools/write_health.py`,
the 5th data file of each push) records the last successful update, next
scheduled update, edition date, per-category story counts, and the
news/source-link/archive-backup validation results actually checked.
The UI always shows the edition date + last update, and shows an
"Update Delayed / နောက်ကျနေသည်" banner when today's edition has not
arrived (Yangon date past edition date and past 08:00, edition 2+ days
old, or health status delayed/failed) so stale news never looks new.
Health panel: sidebar / bottom-nav "အခြေအနေ". Full schema + honesty
rules: `docs/schema-v1.4.md`.
