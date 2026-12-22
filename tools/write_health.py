#!/usr/bin/env python3
"""Write data/health.json for DMS News MM (V1.4 Update Health Monitoring).

Run by the daily cron AFTER build_data.py and the pre-push verification,
as the 5th data file of the push (see docs/schema-v1.4.md). It only reads
data/latest.json, data/archive-index.json, data/market.json and
archive/<edition>.json in the site root (parent of tools/) and writes
data/health.json. It never touches UI files or news data.

Usage:
  write_health.py [--at ISO8601+06:30] [--note TEXT]
      Record a successful update. --at defaults to now (Asia/Yangon).
      Validation fields reflect checks actually run here; a failed check
      is recorded as "failed" and the overall status becomes "failed" —
      never report a pass that did not happen.
  write_health.py --delayed [--reason TEXT]
      Record a failed/delayed run honestly: keep the previous
      last_successful_update, edition_date and story_counts, set
      status="delayed" and checked_at=now. If no previous health.json
      exists, last_successful_update is null (unknown, not invented).
"""
import argparse
import json
import pathlib
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

YANGON = timezone(timedelta(hours=6, minutes=30))
CATS = ["mm", "world", "tech", "computer", "ai",
        "network", "security", "linux", "automation"]
site = pathlib.Path(__file__).resolve().parent.parent
health_path = site / "data" / "health.json"


def now_yangon():
    return datetime.now(YANGON)


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def next_scheduled(edition_date):
    d = datetime.strptime(edition_date, "%Y-%m-%d") + timedelta(days=1)
    return d.strftime("%Y-%m-%dT07:15:00+06:30")


def check(status, note):
    return {"status": status, "note": note}


def success(at, note):
    problems = []
    try:
        latest = load_json(site / "data" / "latest.json")
    except Exception as e:  # JSON invalid / missing: record honestly
        health = {
            "status": "failed",
            "last_successful_update": None,
            "next_scheduled_update": None,
            "edition_date": None,
            "story_counts": {"total": 0},
            "news_validation": check("failed", f"data/latest.json ဖတ်၍ မရပါ: {e}"),
            "source_link_validation": check("unknown", "မစစ်ဆေးရသေးပါ"),
            "archive_backup": check("unknown", "မစစ်ဆေးရသေးပါ"),
            "checked_at": now_yangon().isoformat(timespec="seconds"),
        }
        health_path.write_text(json.dumps(health, ensure_ascii=False, indent=1),
                               encoding="utf-8")
        print("health: FAILED (latest.json unreadable)")
        return 1

    articles = latest.get("articles") or []
    edition = latest.get("edition_date") or ""
    counts = Counter(a.get("cat") for a in articles)

    # --- news validation: structure actually checked here ---
    ids = [a.get("id") for a in articles]
    if not articles:
        problems.append("သတင်း မရှိပါ")
    if len(set(ids)) != len(ids):
        problems.append("article id ထပ်နေသည်")
    for a in articles:
        if not a.get("title") or not a.get("summary"):
            problems.append(f"title/summary မပြည့်စုံသော သတင်း: {a.get('id')}")
        if a.get("cat") not in CATS:
            problems.append(f"မသိသော category: {a.get('cat')}")
    exec_ids = [e.get("id") for e in latest.get("executive_summary") or []]
    if exec_ids and not all(i in set(ids) for i in exec_ids):
        problems.append("executive_summary id များ articles တွင် မရှိပါ")
    for extra in ("data/archive-index.json", "data/market.json"):
        p = site / extra
        if p.exists():
            try:
                load_json(p)
            except Exception as e:
                problems.append(f"{extra} JSON မမှန်ပါ: {e}")
    news_validation = check(
        "failed" if problems else "passed",
        "; ".join(problems) if problems else
        f"JSON valid; သတင်း {len(articles)} ပုဒ်၊ id မထပ်၊ title/summary/category "
        f"ပြည့်စုံ၊ executive summary {len(exec_ids)} ပုဒ် id မှန်သည်")

    # --- source link validation: URL shape only, no live fetch claimed ---
    bad = [a.get("id") for a in articles
           if urlparse(a.get("source_url") or "").scheme not in ("http", "https")
           or not urlparse(a.get("source_url") or "").netloc]
    source_link_validation = check(
        "failed" if bad else "passed",
        f"source_url ပုံစံ မမှန်သော သတင်း {len(bad)} ပုဒ်: {', '.join(map(str, bad))}"
        if bad else
        f"သတင်း {len(articles)} ပုဒ်လုံး source_url ရှိပြီး http(s) ပုံစံ မှန်သည် "
        "(link ကို live fetch လုပ်၍ စစ်ထားခြင်း မဟုတ်ပါ)")

    # --- archive backup: today's archive copy exists and matches ---
    archive_rel = f"archive/{edition}.json"
    archive_path = site / archive_rel
    archive_problems = []
    if not archive_path.exists():
        archive_problems.append(f"{archive_rel} မရှိပါ")
    else:
        try:
            archived = load_json(archive_path)
            if (archived.get("articles") or []) != articles:
                archive_problems.append("archive copy သည် latest.json နှင့် မတူပါ")
        except Exception as e:
            archive_problems.append(f"{archive_rel} JSON မမှန်ပါ: {e}")
    try:
        index = load_json(site / "data" / "archive-index.json")
        if edition not in [e.get("date") for e in index.get("editions", [])]:
            archive_problems.append("archive-index တွင် ယနေ့ edition မပါပါ")
    except Exception:
        pass  # already reported under news validation if unparseable
    archive_backup = check(
        "failed" if archive_problems else "passed",
        "; ".join(archive_problems) if archive_problems else
        f"{archive_rel} ရှိပြီး latest.json နှင့် တူညီသည်; archive-index တွင် ပါဝင်သည်")
    archive_backup["path"] = archive_rel

    story_counts = {c: counts.get(c, 0) for c in CATS}
    story_counts["total"] = len(articles)
    all_passed = all(c["status"] == "passed" for c in
                     (news_validation, source_link_validation, archive_backup))
    health = {
        "status": "ok" if all_passed else "failed",
        "last_successful_update": at,
        "next_scheduled_update": next_scheduled(edition) if edition else None,
        "edition_date": edition or None,
        "story_counts": story_counts,
        "news_validation": news_validation,
        "source_link_validation": source_link_validation,
        "archive_backup": archive_backup,
        "checked_at": now_yangon().isoformat(timespec="seconds"),
    }
    if note:
        health["note"] = note
    health_path.write_text(json.dumps(health, ensure_ascii=False, indent=1),
                           encoding="utf-8")
    print("health:", health["status"], edition, story_counts)
    return 0 if all_passed else 1


def delayed(reason):
    prev = {}
    if health_path.exists():
        try:
            prev = load_json(health_path)
        except Exception:
            prev = {}
    health = {
        "status": "delayed",
        # Honesty rule: a failed run never moves last_successful_update.
        "last_successful_update": prev.get("last_successful_update"),
        "next_scheduled_update": prev.get("next_scheduled_update"),
        "edition_date": prev.get("edition_date"),
        "story_counts": prev.get("story_counts") or {"total": 0},
        "news_validation": prev.get("news_validation") or
            check("unknown", "မစစ်ဆေးရသေးပါ"),
        "source_link_validation": prev.get("source_link_validation") or
            check("unknown", "မစစ်ဆေးရသေးပါ"),
        "archive_backup": prev.get("archive_backup") or
            check("unknown", "မစစ်ဆေးရသေးပါ"),
        "checked_at": now_yangon().isoformat(timespec="seconds"),
        "note": reason or "နေ့စဉ် update မအောင်မြင်သေးပါ / နောက်ကျနေသည်။",
    }
    health_path.write_text(json.dumps(health, ensure_ascii=False, indent=1),
                           encoding="utf-8")
    print("health: delayed (last successful kept:",
          health["last_successful_update"], ")")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--at", help="ISO8601 with +06:30 (default: now, Yangon)")
    ap.add_argument("--note")
    ap.add_argument("--delayed", action="store_true")
    ap.add_argument("--reason")
    args = ap.parse_args()
    if args.delayed:
        sys.exit(delayed(args.reason))
    at = args.at or now_yangon().isoformat(timespec="seconds")
    sys.exit(success(at, args.note))
