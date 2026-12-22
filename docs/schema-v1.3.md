# DMS News MM — Data schema V1.3 (Network & Cybersecurity categories)

UI/data separation is unchanged: `index.html` + `assets/` are UI;
`data/latest.json`, `data/archive-index.json`, `data/market.json` and
`archive/YYYY-MM-DD.json` are data. All V1.3 additions are optional and
backward compatible — editions from before V1.3 have no stories in the new
categories and keep rendering exactly as before (their category tabs show
0 stories for that edition; archive/search/weekly tolerate missing cats).

## New categories (`cat` ids)

| id | Label (UI) | Scope |
|---|---|---|
| `network` | ကွန်ရက်နှင့် ဆက်သွယ်ရေး (Network & Telecom) | Cisco, Huawei, Juniper/HPE, ZTE, H3C, MikroTik, ISP/carrier news |
| `security` | ဆိုက်ဘာလုံခြုံရေးနှင့် CVE (Cybersecurity & CVE Alerts) | Structured CVE advisories (see below) |
| `linux` | Linux နှင့် Cloud (Linux & Cloud Infrastructure) | Ubuntu/Debian/RHEL, Docker, Kubernetes, monitoring (Grafana/Prometheus/LibreNMS/Zabbix) |
| `automation` | AI နှင့် Automation (AI & Automation) | AI agents for ops, n8n, Ansible, Python, network automation |

Existing ids unchanged: `mm`, `world`, `tech`, `computer`, `ai`.
`automation` is automation-focused: a story that is only about a model or
AI company news belongs in `ai`, not both. Cross-list (same story in two
categories) only when it genuinely is both, and write the automation
angle for the `automation` copy. Prefer not duplicating.

Variable story count per category, never pad: a category with no genuinely
notable story that day may have few or zero stories. Do not present a
stale advisory/story as new — state its real date in the summary and set
`published_at` only when the source itself shows that date (V1.2 rule).

## Structured CVE fields (article-level, optional)

```json
"cve": {
  "id": "CVE-2026-147577",
  "severity": "critical",
  "cvss": 9.6,
  "affected": "FortiManager / FortiAnalyzer 8.0.1–8.0.2, 7.6.8 (incl. Cloud)",
  "fixed": "8.0.3+ / 7.6.9+",
  "advisory_url": "https://fortiguard.fortinet.com/psirt/FG-IR-26-290",
  "advisory_name": "FG-IR-26-290",
  "exploited": true
}
```

| Field | Type | Rule |
|---|---|---|
| `id` | string | Required for the card to render. Exact CVE id from the advisory. |
| `severity` | `critical`/`high`/`medium`/`low` | Vendor severity where given; drives the badge colour. Omit if unknown. |
| `cvss` | number | Base score as published by the vendor/CNA. Omit if none published — never estimate. |
| `affected` | string | Product + affected versions, copied from the advisory. |
| `fixed` | string | Fixed version(s) from the advisory. If the vendor has **no fix** (workaround only), say so honestly, e.g. `"No software fix planned — workaround only (see advisory)"`. |
| `advisory_url` | string | **Official** vendor/CERT advisory URL, verified to load. Never a guessed URL. |
| `advisory_name` | string | Optional advisory id (e.g. `FG-IR-26-290`, `VMSA-2026-0012`). |
| `exploited` | boolean | Only `true` when the vendor/CISA KEV explicitly says exploited in the wild. Omit otherwise. |

Every field except `id` is optional: unknown fields are omitted from the
card, never invented. The card renders in the feed and in the article
reader; CVE id/severity/affected/fixed are also searchable.

One story = one primary CVE in the structured card. If an advisory covers
several CVEs, pick the most relevant one for the card and mention the
others in the summary text.

## Brief-markdown conventions (`tools/build_data.py`)

New category headings (Burmese or English form both accepted):

```text
## ကွန်ရက်နှင့် ဆက်သွယ်ရေး (Network & Telecom)
## ဆိုက်ဘာလုံခြုံရေးနှင့် CVE သတိပေးချက်များ (Cybersecurity & CVE Alerts)
## Linux နှင့် Cloud Infrastructure
## AI နှင့် Automation
```

Under a CVE story, one optional structured line (not included in summary),
pipe-separated, trailing fields optional, `-` for an unknown middle field:

```text
CVE: CVE-2026-147577 | critical | 9.6 | FortiManager/FortiAnalyzer 8.0.1-8.0.2, 7.6.8 | 8.0.3+ / 7.6.9+ | https://fortiguard.fortinet.com/psirt/FG-IR-26-290 | exploited
```

`build_data.py` validates the CVE id shape and severity value, parses
`cvss` as a number, and only accepts an `http(s)` advisory URL; anything
malformed is dropped rather than emitted. `advisory_name` is not parsed
from the brief line (add it by hand in JSON only if needed) — the card
works without it.

V1.2 conventions (`Tags:`, `Published:`, `Exec:`, featured images) apply
to the new categories unchanged. Keep tag spelling consistent across
categories/days (e.g. `ဆိုက်ဘာလုံခြုံရေး`, `CVE`, `Cisco`, `MikroTik`,
`Linux`, `Kubernetes`, `n8n`, `Ansible`, `network automation`) so trending
and related news match.
