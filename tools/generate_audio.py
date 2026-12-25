#!/usr/bin/env python3
"""Generate Burmese exec-summary audio with Nara Mini v1 (Shoon voice).

Reads data/latest.json, synthesizes headline + full article summary
exactly as written for each executive_summary entry (5 stories) into
audio/<edition_date>-exec-<n>.mp3, and writes audio_url +
audio_text_sha onto the exec entry and matching article in
data/latest.json and archive/<edition_date>.json.

Idempotent: an entry is skipped only when its mp3 exists AND the
stored audio_text_sha matches sha256(voice|model|text), so a
text/voice/model change regenerates and a CI job triggered by its
own commit terminates.

Model: YeeNyunn/nara-mini-v1 (Apache 2.0; see tools/nara/LICENSE and
tools/nara/NOTICE). Inference code is vendored under tools/nara/;
only the Shoon ONNX voice (~190 MB) is downloaded from Hugging Face
into the model cache (default .cache/nara-mini-v1, override with
--model-cache or $NARA_MODEL_CACHE) and reused across runs.

Requires: pip install numpy onnxruntime misaki phonemizer-fork
espeakng-loader, plus ffmpeg on PATH for wav -> mp3.
"""
import argparse
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import urllib.request

SITE = pathlib.Path(__file__).resolve().parent.parent
NARA_DIR = pathlib.Path(__file__).resolve().parent / "nara"
MODEL_ID = "nara-mini-v1"
HF_BASE = "https://huggingface.co/YeeNyunn/nara-mini-v1/resolve/main"


def story_text(article, exec_entry):
    """Headline + full summary, exactly as written. Nothing added."""
    title = (article.get("title") or "").strip()
    body = (article.get("summary") or "").strip()
    if not body:
        body = (exec_entry.get("summary") or "").strip()
    if title and not title.endswith(("။", ".", "!", "?")):
        title += "။"
    return " ".join(x for x in [title, body] if x)


def text_sha(text, voice):
    return hashlib.sha256(
        f"{MODEL_ID}|{voice}|{text}".encode("utf-8")).hexdigest()[:16]


def ensure_voice(cache, voice):
    """Download the voice ONNX files into cache/onnx/<voice>/ if absent."""
    folder = cache / "onnx" / voice
    folder.mkdir(parents=True, exist_ok=True)
    for name in ("encoder.onnx", "decoder.onnx", "voice.json"):
        dest = folder / name
        if dest.exists() and dest.stat().st_size > 1024:
            continue
        url = f"{HF_BASE}/onnx/{voice}/{name}"
        print(f"download {url}")
        tmp = dest.with_suffix(dest.suffix + ".part")
        urllib.request.urlretrieve(url, tmp)
        tmp.replace(dest)
    return cache / "onnx"


def synth(text, voice, model_dir, out_path):
    wav = out_path.with_suffix(".wav")
    out_path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [sys.executable, str(NARA_DIR / "synthesize.py"),
         "--voice", voice, "--model-dir", str(model_dir),
         "--text", text, "--output", str(wav)],
        check=True)
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(wav),
         "-codec:a", "libmp3lame", "-b:a", "64k", str(out_path)],
        check=True)
    wav.unlink()
    if out_path.stat().st_size < 1024:
        raise RuntimeError(f"suspiciously small audio: {out_path}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--voice", default="shoon",
                    choices=["shoon", "thazin", "ko-banyar", "htet-myat"])
    ap.add_argument("--data", default=str(SITE / "data" / "latest.json"))
    ap.add_argument("--model-cache",
                    default=os.environ.get(
                        "NARA_MODEL_CACHE",
                        str(SITE / ".cache" / "nara-mini-v1")))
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
        sha = text_sha(text, args.voice)
        done = ((SITE / rel).exists() and e.get("audio_url") == rel
                and e.get("audio_text_sha") == sha)
        jobs.append({"i": i, "e": e, "rel": rel, "text": text,
                     "sha": sha, "skip": done and not args.force})

    for j in jobs:
        print(f"{'SKIP' if j['skip'] else 'MAKE'} {j['rel']}  "
              f"({len(j['text'])} chars)  {j['text'][:60]}…")
    if args.dry_run:
        return 0
    todo = [j for j in jobs if not j["skip"]]
    if not todo:
        print("Nothing to do (audio already generated).")
        return 0

    model_dir = ensure_voice(pathlib.Path(args.model_cache), args.voice)
    for j in todo:
        synth(j["text"], args.voice, model_dir, SITE / j["rel"])
        print(f"wrote {j['rel']} ({(SITE / j['rel']).stat().st_size} bytes)")

    for j in jobs:
        j["e"]["audio_url"] = j["rel"]
        j["e"]["audio_text_sha"] = j["sha"]
        if j["e"]["id"] in articles:
            articles[j["e"]["id"]]["audio_url"] = j["rel"]
            articles[j["e"]["id"]]["audio_text_sha"] = j["sha"]
    for p in [data_path, SITE / "archive" / f"{date}.json"]:
        if not p.exists():
            continue
        d = data if p == data_path else json.loads(
            p.read_text(encoding="utf-8"))
        if p != data_path:
            by_id = {e["id"]: (e.get("audio_url"), e.get("audio_text_sha"))
                     for e in data["executive_summary"]}
            for group in ("executive_summary", "articles"):
                for item in d.get(group, []):
                    if item["id"] in by_id and by_id[item["id"]][0]:
                        item["audio_url"], item["audio_text_sha"] = by_id[item["id"]]
        p.write_text(json.dumps(d, ensure_ascii=False, indent=1) + "\n",
                     encoding="utf-8")
        print(f"updated {p.relative_to(SITE)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
