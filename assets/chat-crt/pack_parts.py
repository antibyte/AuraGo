"""Joins the rendered frames of the Retro CRT control parts and writes the shipped pictures.

Run:
  python pack_parts.py --in RENDERS --out ui/img/crt
"""
import argparse
import os

from PIL import Image, ImageChops, ImageDraw, ImageFilter

DOWN = {"key": 2, "key-small": 2, "button-round": 2, "drive": 2}
ACROSS = {"knob": 9, "screw": 2}
QUALITY = {"knob": 86, "meter": 88}


def clean(picture):
    """Drops the nearly invisible fog around a shadow: it costs bytes and shows as an edge on other colours."""
    r, g, b, a = picture.convert("RGBA").split()
    a = a.point(lambda v: 0 if v < 5 else v)
    # Fade the last pixels, so that a shadow never ends at a hard border.
    w, h = picture.size
    fade = Image.new("L", (w, h), 0)
    ImageDraw.Draw(fade).rectangle((3, 3, w - 4, h - 4), fill=255)
    a = ImageChops.multiply(a, fade.filter(ImageFilter.GaussianBlur(1.6)))
    return Image.merge("RGBA", (r, g, b, a))


def glass(picture):
    """The reflection on the glass of the meter: one soft slanted band and a brighter upper edge."""
    w, h = picture.size
    k = w / 208
    window = Image.new("L", (w, h), 0)
    ImageDraw.Draw(window).rounded_rectangle((14 * k, 14 * k, 194 * k, 101 * k), 8 * k, fill=255)
    shine = Image.new("L", (w, h), 0)
    pen = ImageDraw.Draw(shine)
    pen.polygon([(14 * k, 14 * k), (112 * k, 14 * k), (58 * k, 102 * k), (14 * k, 102 * k)], fill=30)
    pen.polygon([(126 * k, 14 * k), (142 * k, 14 * k), (88 * k, 102 * k), (72 * k, 102 * k)], fill=20)
    shine = ImageChops.multiply(shine.filter(ImageFilter.GaussianBlur(1.2 * k)), window)
    light = Image.new("RGBA", (w, h), (255, 250, 240, 0))
    light.putalpha(shine)
    light.alpha_composite(picture)
    return light


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="source", required=True)
    ap.add_argument("--out", required=True)
    opt = ap.parse_args()
    os.makedirs(opt.out, exist_ok=True)

    def load(name):
        return Image.open(os.path.join(opt.source, name + ".png")).convert("RGBA")

    def save(name, picture):
        path = os.path.join(opt.out, name + ".webp")
        picture.save(path, quality=QUALITY.get(name, 90), method=6, alpha_quality=92)
        print(name, picture.size, os.path.getsize(path))

    for name, count in {**DOWN, **ACROSS}.items():
        frames = [clean(load(f"{name}-{i}")) for i in range(count)]
        w, h = frames[0].size
        tall = name in DOWN
        strip = Image.new("RGBA", (w, h * count) if tall else (w * count, h))
        for i, frame in enumerate(frames):
            strip.paste(frame, (0, i * h) if tall else (i * w, 0))
        save(name, strip)
    for name in ("meter", "well", "badge"):
        save(name, clean(load(name)))
    save("meter-glass", glass(load("meter-glass")))
    vent = load("vent")
    k = vent.width / 208
    save("vent", vent.crop((0, round(28 * k), vent.width, round(42 * k))))


main()
