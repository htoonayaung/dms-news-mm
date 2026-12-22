# DMS News MM — Data schema V1.2 (News Intelligence + Improved Search)

UI/data separation is unchanged: `index.html` + `assets/` are UI;
`data/latest.json`, `data/archive-index.json`, `data/market.json` and
`archive/YYYY-MM-DD.json` are data. All V1.2 fields are optional — old
editions without them keep rendering exactly as before.

## Edition-level (in `data/latest.json` and that day's archive copy)

```json
"executive_summary": [
  {"id": "2026-12-22-…", "summary": "short Burmese summary"}
]
```

- Up to 5 entries, `id` must reference an article in the same edition.
- If absent/empty, the UI falls back to featured stories, then the first
  story of each category, then remaining stories (real stories only).

## Article-level additions

| Field | Type | Rule |
|---|---|---|
| `source` | string | Display name of the source. `source_name` is kept for backward compatibility; UI prefers `source`. |
| `published_at` | string | `YYYY-MM-DD` or ISO datetime. **Only when the source itself shows that date/time** (dated programme/report, dated source page). Never guess or copy the edition date into it. Omit when unknown — the UI then shows the edition date, labelled "Edition". |
| `tags` | string[] | 2–4 short topic tags derived from the story's real content (Burmese and/or English proper nouns, e.g. `["ဆိုက်ဘာလုံခြုံရေး","CVE","Cisco"]`). Reuse the same tag spelling across stories/days so trending and related news can match. |

Existing fields unchanged: `id`, `cat`, `title`, `summary`, `source_url`,
`source_name`, `date` (edition date), `mins`, optional `featured`,
`image {url, credit}`, optional edition-level `breaking`.

## How the UI derives V1.2 features (no extra data files)

- **Trending topics** — counted client-side from `tags` across the latest
  edition plus editions from the last 7 days; a topic needs ≥ 2 stories and
  shows story count + distinct source count. It is *frequently covered*,
  explicitly **not** readership/popularity (labelled so in Burmese in the UI).
- **Related news** — in the reader, scored by shared tags (×2) + same
  category, from latest + loaded archive.
- **Weekly digest** — generated client-side from the archive edition JSONs
  of the last 7 days. **Choice:** no `data/weekly.json`; computing from the
  same files the archive uses means the digest can never drift from the
  archive and the daily cron needs no extra output for it.
- **Advanced search** — keyword (title/summary/category/source/tags) +
  category + date range over latest + full archive (loaded on demand).
- **Read/unread** — `localStorage` key `dms-news-read` (per device/browser,
  never sent anywhere). Opening a story marks it read.
- **Text-to-speech** — `speechSynthesis`, `my-MM` voice preferred; if no
  Burmese voice exists the UI says so and falls back to the default voice.

## Brief-markdown conventions (`tools/build_data.py`)

Under a story, optional lines (not included in the summary):

```text
Tags: ဆိုက်ဘာလုံခြုံရေး, CVE, Cisco
Published: 2026-12-21
Exec: တစ်ကြောင်းတည်း အနှစ်ချုပ် (marks the story for executive summary, max 5, brief order)
```

`build_data.py` emits `source` automatically from the source URL host.
