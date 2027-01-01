#!/usr/bin/env python3
"""Generate pre-recorded Burmese TTS audio for the executive summary.

Why: iOS has no Burmese speechSynthesis voice, so the site plays a
pre-generated mp3 (`audio_url` in data) instead.

What is read (2026-12-25, Htoo's feedback): the FULL story text exactly
as written on the site — headline, then the article's complete Burmese
summary — not just the headline / one-line exec summary. No
paraphrasing, no added words. Each Burmese sentence (ending in "။") is
synthesized as its own utterance so there is a natural pause between
sentences, and the default rate is slightly slower (-10%) for news
reading.

Usage:
    python3 tools/generate_audio.py [--voice my-MM-NilarNeural]
                                    [--rate -10%] [--dry-run] [--force]
                                    [--data data/latest.json]

Reads data/latest.json (site root = parent of tools/), synthesizes one
mp3 per executive_summary entry into audio/<edition_date>-exec-<n>.mp3,
then writes `audio_url` + `audio_text_sha` onto the exec entry and its
matching article in data/latest.json and archive/<edition_date>.json.
Idempotent: an entry is skipped only when its mp3 exists AND the stored
audio_text_sha matches the hash of the exact text+voice+rate that would
be read now — so a text/voice/rate change regenerates, and a CI job
triggered by its own commit terminates.

Voice audition samples: on the first run where audio/samples/ does not
exist yet, the first exec story's full text is also synthesized in
three variants (Nilar -10%, Thiha -10%, Nilar +0%) into audio/samples/
so Htoo can listen and pick. Later runs skip samples (delete the
folder to regenerate). Changing the default voice afterwards is a
one-line change to --voice default below / the workflow call.

Scope: exec-summary 5 stories only. All ~59 stories would be ~30k
chars/day of synthesis and tens of MB of mp3s committed to the repo
daily — not sustainable in git; that would need external audio storage.

Requires: pip install edge-tts (Microsoft Edge neural voices,
my-MM-NilarNeural female / my-MM-ThihaNeural male; no API key.)
In the Muse VM the egress proxy MITMs TLS and edge-tts hardcodes the
certifi CA bundle, so we add the VM egress CA when present and pass
the proxy from the environment. In GitHub Actions neither is needed.
NOTE (2026-12-25): in-VM synthesis websocket timed out through the
egress proxy; CI generation avoids the proxy entirely.
"""
import argparse, asyncio, hashlib, json, os, pathlib, re, ssl, sys

SITE = pathlib.Path(__file__).resolve().parent.parent
EGRESS_CA = "/run/hatch/egress-tls/ca-bundle.pem"
MAX_CHARS = 400  # per-utterance cap; sentences are normally far shorter
SAMPLE_VARIANTS = [
    ("nilar-slow", "my-MM-NilarNeural", "-10%"),
    ("thiha-slow", "my-MM-ThihaNeural", "-10%"),
    ("nilar-normal", "my-MM-NilarNeural", "+0%"),
]


def sentences(text):
    """Split into Burmese sentences, keeping the exact wording.

    One utterance per sentence gives a natural pause at each "။".
    Over-long sentences split at "၊" (comma) without changing words.
    """
    parts = []
    for sent in re.findall(r"[^။]+။?", text):
        sent = sent.strip()
        if not sent:
            continue
        while len(sent) > MAX_CHARS:
            cut = sent.rfind("၊", 0, MAX_CHARS)
            cut = cut + 1 if cut > MAX_CHARS * 0.4 else MAX_CHARS
            parts.append(sent[:cut].strip())
            sent = sent[cut:].strip()
        if sent:
            parts.append(sent)
    return parts


def story_text(article, exec_entry):
    """Headline + full summary, exactly as written. Nothing added."""
    title = (article.get("title") or "").strip()
    body = (article.get("summary") or "").strip()
    if not body:  # fall back to the one-liner only if no full text exists
        body = (exec_entry.get("summary") or "").strip()
    if title and not title.endswith(("။", ".", "!", "?")):
        title += "။"
    return " ".join(x for x in [title, body] if x)


def text_sha(text, voice, rate):
    return hashlib.sha256(f"{voice}|{rate}|{text}".encode("utf-8")).hexdigest()[:16]


def patch_tls():
    """Add the Muse VM egress CA to edge-tts' hardcoded certifi context."""
    if not os.path.exists(EGRESS_CA):
        return
    import certifi, edge_tts.communicate as comm
    ctx = ssl.create_default_context(cafile=certifi.where())
    ctx.load_verify_locations(cafile=EGRESS_CA)
    comm.SSL_CTX = ctx
    try:
        import edge_tts.voices as voices_mod
        voices_mod.SSL_CTX = ctx
    except Exception:
        pass


async def synth(text, voice, rate, out_path):
    import edge_tts
    proxy = os.environ.get("https_proxy") or os.environ.get("HTTPS_PROXY")
    out_path.parent.mkdir(parents=True, exist_ok=True)  # samples/ may not exist in CI
    blobs = []
    for part in sentences(text):
        tmp = out_path.with_suffix(".part.mp3")
        await edge_tts.Communicate(part, voice, rate=rate, proxy=proxy).save(str(tmp))
        blobs.append(tmp.read_bytes())
        tmp.unlink()
    # Same-format mp3 frames concatenate into a playable file; the
    # per-sentence split is what creates the pauses between sentences.
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(b"".join(blobs))
    if out_path.stat().st_size < 1024:
        raise RuntimeError(f"suspiciously small audio: {out_path} "
                           f"({out_path.stat().st_size} bytes)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="my-MM-NilarNeural")
    ap.add_argument("--rate", default="-10%")
    ap.add_argument("--data", default=str(SITE / "data" / "latest.json"))
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    data_path = pathlib.Path(args.data)
    data = json.loads(data_path.read_text(encoding="utf-8"))
    date = data["edition_date"]
    articles = {a["id"]: a for a in data.get("articles", [])}

    jobs = []
    for i, e in enumerate(data.get("executive_summary", []), 1):
        art = articles.get(e["id"], {})
        rel = f"audio/{date}-exec-{i}.mp3"
        text = story_text(art, e)
        sha = text_sha(text, args.voice, args.rate)
        done = ((SITE / rel).exists() and e.get("audio_url") == rel
                and e.get("audio_text_sha") == sha)
        jobs.append({"i": i, "e": e, "rel": rel, "text": text, "sha": sha,
                     "skip": done and not args.force})

    sample_dir = SITE / "audio" / "samples"
    make_samples = bool(jobs) and not sample_dir.exists()
    for j in jobs:
        print(f"{'SKIP' if j['skip'] else 'MAKE'} {j['rel']}  "
              f"({len(j['text'])} chars, {len(sentences(j['text']))} sentences)  "
              f"{j['text'][:60]}…")
    if make_samples:
        print(f"MAKE audio/samples/ ({len(SAMPLE_VARIANTS)} voice variants "
              f"of exec-1 full text)")
    if args.dry_run:
        return 0
    todo = [j for j in jobs if not j["skip"]]
    if not todo and not make_samples:
        print("Nothing to do (audio already generated).")
        return 0

    patch_tls()
    for j in todo:
        asyncio.run(synth(j["text"], args.voice, args.rate, SITE / j["rel"]))
        print(f"wrote {j['rel']} ({(SITE / j['rel']).stat().st_size} bytes)")
    if make_samples:
        for name, voice, rate in SAMPLE_VARIANTS:
            rel = f"audio/samples/{date}-exec-1-{name}.mp3"
            try:  # samples must never kill the real exec audio
                asyncio.run(synth(jobs[0]["text"], voice, rate, SITE / rel))
                print(f"wrote {rel} ({(SITE / rel).stat().st_size} bytes)")
            except Exception as e:
                print(f"WARN sample {rel} failed: {e}")

    for j in jobs:
        j["e"]["audio_url"] = j["rel"]
        j["e"]["audio_text_sha"] = j["sha"]
        if j["e"]["id"] in articles:
            articles[j["e"]["id"]]["audio_url"] = j["rel"]
            articles[j["e"]["id"]]["audio_text_sha"] = j["sha"]
    for p in [data_path, SITE / "archive" / f"{date}.json"]:
        if p.exists():
            d = data if p == data_path else json.loads(p.read_text(encoding="utf-8"))
            if p != data_path:  # mirror audio fields into the archive copy
                by_id = {e["id"]: (e.get("audio_url"), e.get("audio_text_sha"))
                         for e in data["executive_summary"]}
                for e in d.get("executive_summary", []):
                    if by_id.get(e["id"], (None,))[0]:
                        e["audio_url"], e["audio_text_sha"] = by_id[e["id"]]
                for a in d.get("articles", []):
                    if by_id.get(a["id"], (None,))[0]:
                        a["audio_url"], a["audio_text_sha"] = by_id[a["id"]]
            p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n",
                         encoding="utf-8")
            print(f"updated {p.relative_to(SITE)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
