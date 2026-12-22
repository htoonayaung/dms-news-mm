#!/usr/bin/env python3
"""Generate DMS News MM PWA icons (PNG) with Pillow.

Why a script: the GitHub snapshot-push connector only carries UTF-8 files,
so PNG icons cannot be pushed through it directly. This script is the
source of truth for the icons; .github/workflows/generate-icons.yml runs
it on GitHub and commits the root *.png icons when they are missing. Locally:
    pip install pillow && python3 tools/generate_icons.py
Design: dark navy rounded square (UI hero #142a46), white newspaper,
blue masthead (#2557cc) with "DMS", orange dot (#f4a954, logo accent).
Maskable variant is full-bleed with content inside the 80% safe zone.
"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
OUT = ROOT  # icons live at repo root (uploaded to main root 2026-12-22)
NAVY = (20, 42, 70)
BLUE = (37, 87, 204)
ORANGE = (244, 169, 84)
LINES = (201, 212, 230)
WHITE = (255, 255, 255)


def font(size):
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def draw(size, maskable=False):
    s = size / 512.0
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, size, size], fill=NAVY)
        pad = 512 * 0.14  # keep newspaper inside maskable safe zone
    else:
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=96 * s, fill=NAVY)
        pad = 116
    x0, y0 = pad * s, (96 if not maskable else 128) * s
    x1, y1 = (512 - pad) * s, (416 if not maskable else 392) * s
    d.rounded_rectangle([x0, y0, x1, y1], radius=18 * s, fill=WHITE)
    # masthead (clip bottom corners by overdrawing white below the bar)
    mh = 72 * s
    d.rounded_rectangle([x0, y0, x1, y0 + mh], radius=18 * s, fill=BLUE)
    d.rectangle([x0, y0 + mh - 18 * s, x1, y0 + mh], fill=BLUE)
    d.text((x0 + 24 * s, y0 + 12 * s), "DMS", font=font(int(46 * s)), fill=WHITE)
    r = 16 * s
    cx, cy = x1 - 40 * s, y0 + mh / 2
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=ORANGE)
    # text lines
    lx0, lx1 = x0 + 28 * s, x1 - 28 * s
    y = y0 + mh + 28 * s
    for w in (1.0, 1.0, 0.68):
        d.rounded_rectangle([lx0, y, lx0 + (lx1 - lx0) * w, y + 20 * s],
                            radius=10 * s, fill=LINES)
        y += 42 * s
    # photo block + side lines
    d.rounded_rectangle([lx0, y + 8 * s, lx0 + 96 * s, y + 60 * s],
                        radius=8 * s, fill=ORANGE)
    for i in range(2):
        yy = y + 8 * s + i * 30 * s
        d.rounded_rectangle([lx0 + 116 * s, yy, lx1, yy + 16 * s],
                            radius=8 * s, fill=LINES)
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    master = draw(512)
    master.save(os.path.join(OUT, "icon-512.png"))
    master.resize((192, 192), Image.LANCZOS).save(
        os.path.join(OUT, "icon-192.png"))
    master.resize((180, 180), Image.LANCZOS).save(
        os.path.join(OUT, "apple-touch-icon.png"))
    draw(512, maskable=True).save(os.path.join(OUT, "icon-maskable-512.png"))
    print("icons written to", OUT)


if __name__ == "__main__":
    main()
