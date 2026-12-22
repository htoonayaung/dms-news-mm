# DMS News MM — Data schema V1.4 (Update Health Monitoring)

UI/data separation is unchanged: `index.html` + `assets/` are UI.
V1.4 adds one data file, `data/health.json`, written by the daily cron
(`tools/write_health.py`) as the 5th data file of each push, alongside
`data/latest.json`, `archive/<date>.json`, `data/archive-index.json`
and `data/market.json`. Nothing else about the data schema changes;
old editions/archives are untouched and keep rendering.

Purpose: stale news must never look new. The UI always shows the
edition date and the last successful update, and shows a prominent
"Update Delayed / နောက်ကျနေသည်" banner when today's edition has
not arrived.

## `data/health.json`

```json
{
  "status": "ok",
  "last_successful_update": "2026-12-22T07:15:00+06:30",
  "next_scheduled_update": "2026-12-23T07:15:00+06:30",
  "edition_date": "2026-12-22",
  "story_counts": {"mm": 5, "world": 5, "tech": 5, "computer": 5,
                   "ai": 5, "network": 4, "security": 5, "linux": 4,
                   "automation": 4, "total": 42},
  "news_validation":        {"status": "passed", "note": "…"},
  "source_link_validation": {"status": "passed", "note": "…"},
  "archive_backup": {"status": "passed", "note": "…",
                     "path": "archive/2026-12-22.json"},
  "checked_at": "2026-12-22T19:19:14+06:30",
  "note": "optional free-text honesty note"
}
```

| Field | Rule |
|---|---|
| `status` | `ok` (last run succeeded, checks passed) · `delayed` (today's run failed/has not landed) · `failed` (a validation check failed). |
| `last_successful_update` | ISO8601 with `+06:30`. Only ever moved by a **successful** run. A failed/delayed run keeps the previous value (`null` if none is known — never invented). |
| `next_scheduled_update` | Next daily run, `edition_date + 1` at `07:15+06:30`. |
| `edition_date` | Edition currently served by `data/latest.json`. |
| `story_counts` | Per-category counts for that edition + `total`. All 9 category ids always present (0 allowed). |
| `news_validation` | `{status: passed/failed/unknown, note}` — checks actually run: JSON parses, stories present, unique ids, title/summary/category complete, executive-summary ids exist. |
| `source_link_validation` | Same shape. Every `source_url` present and http(s)-shaped. This is a **format** check; the note must say so — it does not claim links were live-fetched. |
| `archive_backup` | Same shape + `path`. `archive/<edition>.json` exists, parses, matches `latest.json`, and is listed in `archive-index.json`. |
| `checked_at` | When `write_health.py` last ran (ISO8601 `+06:30`). |
| `note` | Optional. Use it for honesty caveats (e.g. a seeded timestamp that is the edition time, not a recorded push time). |

Validation honesty: a field may only say `passed` for a check that was
actually run in that cron execution. Anything not checked is
`unknown`. `tools/write_health.py` implements exactly the checks
above; do not hand-edit a `failed`/`unknown` into `passed`.

## Delayed-state UI logic (client-side, Asia/Yangon)

Delayed when any of these holds:

1. `health.status` is `delayed` or `failed`; or
2. today's Yangon date is after `edition_date` and the Yangon time is
   **08:00 or later** (07:15 schedule + buffer — the cron may still be
   running before that); or
3. the edition is 2+ days old, at any time of day.

When delayed: a red banner under the intro —
"⚠ Update Delayed / နောက်ကျနေသည်", naming the edition date being
shown and the last successful update — plus the same warning at the
top of the health panel. The edition date is always visible (intro
eyebrow + health indicator line), delayed or not.

Normal state: no banner; a small indicator line under the intro shows
"✓ Edition <date> · နောက်ဆုံး update <datetime> · နောက် update
<datetime>" with a link into the health panel.

Health panel (sidebar "Update အခြေအနေ", mobile bottom-nav
"အခြေအနေ", footer link, indicator link): edition date, last
successful update, next scheduled update, the three validation rows
with badges + notes, archive path, and per-category story counts.

If `data/health.json` is missing or unreadable, the UI falls back to
`latest.json`'s `edition_date`/`updated_at`, marks every validation
"မစစ်ဆေးရသေး" (unknown) and says so — it never invents a pass.
The delayed rule still applies from the edition date alone.

Test hook: `window.__DMS_NOW__` (ISO string) overrides the clock used
by the delayed rule, for harness/preview simulation only. Production
data never sets it.
