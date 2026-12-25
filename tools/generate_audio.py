#!/usr/bin/env python3
"""Generate pre-recorded Burmese TTS audio for the executive summary.

Why: iOS has no Burmese speechSynthesis voice, so the site plays a
pre-generated mp3 (`audio_url` in data) instead. See
hidden_files/tts-and-approval-2026-12-25.md in the goal workspace.

Usage:
    python3 tools/generate_audio.py [--voice my-MM-NilarNeural] [--dry-run]
                                    [--force] [--data data/latest.json]

Reads data/latest.json (site root = parent of tools/), synthesizes one
mp3 per executive_summary entry (title + exec summary text) into
audio/<edition_date>-exec-<n>.mp3, then writes `audio_url` onto the
exec entry and its matching article in data/latest.json and
archive/<edition_date>.json (if present). Idempotent: entries whose
mp3 already exists and already carry audio_url are skipped unless
--force, so a CI job triggered by its own commit terminates.

Requires: pip install edge-tts   (Microsoft Edge neural voices,
my-MM-NilarNeural / my-MM-ThihaNeural; no API key.)
In the Muse VM the egress proxy MITMs TLS and edge-tts hardcodes the
certifi CA bundle, so we add the VM egress CA when present and pass
the proxy from the environment. In GitHub Actions neither is needed.
NOTE (2026-12-25): in-VM synthesis connected but the websocket read
timed out through the egress proxy; treat VM generation as UNVERIFIED
until a sample succeeds. CI generation avoids the proxy entirely.
"""
import argparse, asyncio, json, os, pathlib, re, ssl, sys

SITE = pathlib.Path(__file__).resolve().parent.parent
EGRESS_CA = "/run/hatch/egress-tls/ca-bundle.pem"
MAX_CHARS = 800  # edge-tts handles more, but chunking limits failure blast radius


def chunk(text, limit=MAX_CHARS):
    parts, cur = [], ""
    for sent in re.findall(r"[^။]+။?", text):
        sent = sent.strip()
        if not sent:
            continue
        while len(sent) > limit:  # pathological single sentence
            cut = sent.rfind("၊", 0, limit)
            cut = cut + 1 if cut > limit * 0.4 else limit
            parts.append(sent[:cut].strip()); sent = sent[cut:].strip()
        if len(cur) + len(sent) + 1 > limit and cur:
            parts.append(cur); cur = sent
        else:
            cur = f"{cur} {sent}".strip()
    if cur:
        parts.append(cur)
    return parts


def patch_tls():
    """Add the Muse VM egress CA to edge-tts' hardcoded certifi context."""
    if not os.path.exists(EGRESS_CA):
        return
    import certifi, edge_tts.communicate as comm
    ctx = ssl.create_default_context(cafile=certifi.where())
    ctx.load_verify_locations(cafile=EGRESS_CA)
    comm.SSL_CTX = ctx


async def synth(text, voice, out_path):
    import edge_tts
    proxy = os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY")
    blobs = []
    for part in chunk(text):
        tmp = out_path.with_suffix(".part.mp3")
        await edge_tts.Communicate(part, voice, proxy=proxy).save(str(tmp))
        blobs.append(tmp.read_bytes()); tmp.unlink()
    # Same-format mp3 frames concatenate into a playable file.
    out_path.write_bytes(b"".join(blobs))
    if out_path.stat().st_size < 1024:
        raise RuntimeError(f"suspiciously small audio: {out_path} "
                           f"({out_path.stat().st_size} bytes)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="my-MM-NilarNeural")
    ap.add_argument("--data", default=str(SITE / "data" / "latest.json"))
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    data_path = pathlib.Path(args.data)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    date = data["edition_date"]
    articles = {a["id"]: a for a in data.get("articles", [])}
    audio_dir = SITE / "audio"

    jobs = []
    for i, e in enumerate(data.get("executive_summary", []), 1):
        art = articles.get(e["id"], {})
        rel = f"audio/{date}-exec-{i}.mp3"
        text = ". ".join(x for x in [art.get("title", "").strip(),
                                      e.get("summary", "").strip()] if x)
        done = (SITE / rel).exists() and e.get("audio_url") == rel
        jobs.append((i, e, rel, text, done and not args.force))

    for i, e, rel, text, skip in jobs:
        print(f"{'SKIP' if skip else 'MAKE'} {rel}  ({len(text)} chars)  {text[:60]}…")
    if args.dry_run:
        return 0
    todo = [j for j in jobs if not j[4]]
    if not todo:
        print("Nothing to do (audio already generated).")
        return 0

    patch_tls()
    audio_dir.mkdir(exist_ok=True)
    for i, e, rel, text, _ in todo:
        asyncio.run(synth(text, args.voice, SITE / rel))
        print(f"wrote {rel} ({(SITE / rel).stat().st_size} bytes)")

    for i, e, rel, text, _ in jobs:
        e["audio_url"] = rel
        if e["id"] in articles:
            articles[e["id"]]["audio_url"] = rel
    for p in [data_path, SITE / "archive" / f"{date}.json"]:
        if p.exists():
            d = data if p == data_path else json.loads(p.read_text(encoding="utf-8"))
            if p != data_path:  # mirror audio_url into the archive copy
                by_id = {e["id"]: e.get("audio_url") for e in data["executive_summary"]}
                for e in d.get("executive_summary", []):
                    if by_id.get(e["id"]):
                        e["audio_url"] = by_id[e["id"]]
                for a in d.get("articles", []):
                    if by_id.get(a["id"]):
                        a["audio_url"] = by_id[a["id"]]
            p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n",
                         encoding="utf-8")
            print(f"updated {p.relative_to(SITE)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
