#!/usr/bin/env python3
"""Retro Games control sprites.

Builds the two sprite sheets of the Retro Games desktop app from the raw masters:

  python scripts/build_retro_games_sprites.py              write the two WebP sheets
  python scripts/build_retro_games_sprites.py --preview D  also write preview PNGs into directory D

Masters: assets/retro-games-art/key-master.png and stick-strip.png come from the Codex CLI
image tool; the prompts are stored next to them (*.prompt.txt). Only the masters and this
script are the source, the WebP sheets are generated.

Outputs (ui/img/retro-games/):
  keys.webp   1408x384, 11 columns x 3 rows, cells of 128x128. The button (about 116x120 px)
              is centred in its cell. Rows: 0 released with the lamp on, 1 pressed with the
              lamp on, 2 released with the lamp off.
  stick.webp  800x160, 5 columns x 1 row, cells of 160x160. Lever tilted 25 deg left,
              12 deg left, upright, 12 deg right, 25 deg right. The dust washer sits at the
              same place (bottom centre) in every cell.

The column order of COLOURS is the --rg-spr index the stylesheets use, so new colours are
appended, never inserted. The key master is one red button (released + pressed); every
other colour is made from it by rotating the hue, so all colours share the same shape.
"""
import argparse
import colorsys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ART_DIR = ROOT / "assets" / "retro-games-art"
IMG_DIR = ROOT / "ui" / "img" / "retro-games"
KEY_MASTER = ART_DIR / "key-master.png"
STICK_MASTER = ART_DIR / "stick-strip.png"

KEY_CELL = 128      # px per key cell
KEY_ART = 120       # px the button's box takes inside the cell (the rest is margin)
STICK_CELL = 160    # px per joystick cell (square)
STICK_MARGIN = 6    # px kept free around the joystick inside its cell
FOG = 24            # alpha below this is generation fog and is dropped
SOLID = 48          # alpha from here on counts as the object when measuring

# Column order is the sprite index used by the stylesheets (--rg-spr).
COLOURS = [
    ('pink', '#ff2bd6'),      # 0 favourite key, arcade
    ('amber', '#ffb000'),     # 1 broken key, MS-DOS
    ('cyan', '#00f0ff'),      # 2 sound key, sound toggle, ZX Spectrum
    ('white', '#f1ebff'),     # 3 restart key
    ('green', '#39ff88'),     # 4 fullscreen key, Apple II
    ('violet', '#9d6bff'),    # 5 archive.org key
    ('red', '#ff4f6d'),       # 6 consoles, console systems
    ('orange', '#ff7a2f'),    # 7 Amiga
    ('yellow', '#ffe600'),    # 8 all platforms
    ('periwinkle', '#8f8cff'),  # 9 C64
    ('ice', '#bcd0ee'),       # 10 Windows 3.x
]


def clean(im):
    im = im.convert('RGBA')
    a = im.getchannel('A').point(lambda x: 0 if x < FOG else x)
    im.putalpha(a)
    return im


def runs(flags, min_gap=6, min_len=12):
    out, start, gap = [], None, 0
    for i, f in enumerate(flags):
        if f:
            if start is None:
                start = i
            gap = 0
        elif start is not None:
            gap += 1
            if gap >= min_gap:
                out.append((start, i - gap + 1))
                start, gap = None, 0
    if start is not None:
        out.append((start, len(flags) - gap))
    return [r for r in out if r[1] - r[0] >= min_len]


def frames(im):
    a = im.getchannel('A')
    w, h = a.size
    px = a.load()
    boxes = []
    for (y0, y1) in runs([any(px[x, y] >= SOLID for x in range(0, w, 2)) for y in range(h)]):
        for (x0, x1) in runs([any(px[x, y] >= SOLID for y in range(y0, y1, 2)) for x in range(w)]):
            ys = [y for y in range(y0, y1) if any(px[x, y] >= SOLID for x in range(x0, x1, 2))]
            boxes.append((x0, ys[0], x1, ys[-1] + 1))
    return boxes


def scaled(im, size):
    # Premultiplied resize, so the colour of transparent pixels cannot bleed into the edge.
    return im.convert('RGBa').resize(size, Image.LANCZOS, reducing_gap=3.0).convert('RGBA')


def hsv255(hex_colour):
    r, g, b = (int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5))
    h, s, v = colorsys.rgb_to_hsv(r, g, b)
    return h * 255, s, v


def master_hue(im):
    """Most common hue among the saturated, lit pixels of the master."""
    hsv = im.convert('RGB').convert('HSV')
    hist = [0] * 256
    a = im.getchannel('A').load()
    px = hsv.load()
    w, h = im.size
    for y in range(0, h, 3):
        for x in range(0, w, 3):
            hh, ss, vv = px[x, y]
            if a[x, y] > 200 and ss > 150 and vv > 120:
                hist[hh] += 1
    return max(range(256), key=lambda i: hist[i])


def recolour(im, hex_colour, base_hue):
    th, ts, tv = hsv255(hex_colour)
    shift = int(round(th - base_hue)) % 256
    h, s, v = im.convert('RGB').convert('HSV').split()
    h = h.point(lambda x: (x + shift) % 256)
    s = s.point(lambda x: min(255, int(round(x * ts))))
    # Light hues turn muddy in the shaded half of the plunger; lift the shadows a little
    # for them. Dark, saturated hues keep the master's full depth.
    lift = 0.30 * (1 - ts) + (0.22 if 30 <= th <= 120 else 0.0)   # pale colours, yellow..green..cyan
    v = v.point(lambda x: int(round(255 - (255 - x) * (1 - lift))) if x > 70 else x)
    out = Image.merge('HSV', (h, s, v)).convert('RGB')
    out.putalpha(im.getchannel('A'))
    return out


def unlit(lit, master):
    """The same button with its lamp off: only the coloured plunger goes dark, the black
    collar keeps its highlights. The plunger is where the red master is saturated."""
    cap = master.convert('RGB').convert('HSV').getchannel('S').point(lambda x: max(0, min(255, int((x - 70) * 255 / 90))))
    h, s, v = lit.convert('RGB').convert('HSV').split()
    dark = Image.merge('HSV', (h, s.point(lambda x: int(x * 0.9)), v.point(lambda x: int(x * 0.40)))).convert('RGB')
    out = Image.composite(dark, lit.convert('RGB'), cap)
    out.putalpha(lit.getchannel('A'))
    return out


def build_keys():
    raw = clean(Image.open(KEY_MASTER))
    boxes = frames(raw)
    assert len(boxes) == 2, boxes
    side = max(max(b[2] - b[0], b[3] - b[1]) for b in boxes)
    base = master_hue(raw)
    print('key master: boxes', boxes, 'hue', base, 'box side', side)
    # Rows: 0 released and lit, 1 pressed and lit, 2 released with the lamp off.
    sheet = Image.new('RGBA', (KEY_CELL * len(COLOURS), KEY_CELL * 3), (0, 0, 0, 0))
    off = (KEY_CELL - KEY_ART) // 2
    for row, b in enumerate(boxes):
        # Same square window around both states, so released and pressed register exactly.
        cx = (b[0] + b[2]) / 2
        top = boxes[0][1]
        win = (int(round(cx - side / 2)), top, int(round(cx - side / 2)) + side, top + side)
        frame = raw.crop(win)
        for col, (_, colour) in enumerate(COLOURS):
            lit = recolour(frame, colour, base)
            sheet.paste(scaled(lit, (KEY_ART, KEY_ART)), (col * KEY_CELL + off, row * KEY_CELL + off))
            if row == 0:
                sheet.paste(scaled(unlit(lit, frame), (KEY_ART, KEY_ART)), (col * KEY_CELL + off, 2 * KEY_CELL + off))
    return sheet


def build_stick():
    raw = clean(Image.open(STICK_MASTER))
    boxes = frames(raw)
    assert len(boxes) == 5, boxes
    px = raw.getchannel('A').load()
    info = []
    for b in boxes:
        x0, y0, x1, y1 = b
        band = range(y1 - int((y1 - y0) * 0.10), y1)   # the washer's lower rim
        xs = [x for x in range(x0, x1) if any(px[x, y] >= SOLID for y in band)]
        cx = (xs[0] + xs[-1] + 1) / 2
        info.append((b, cx, xs[-1] + 1 - xs[0]))
    half = max(max(cx - b[0], b[2] - cx) for b, cx, _ in info)
    height = max(b[3] - b[1] for b, _, _ in info)
    span = max(2 * half, height)
    scale = (STICK_CELL - 2 * STICK_MARGIN) / span
    print('stick: washer widths', [round(w) for _, _, w in info], 'half', round(half), 'height', height, 'scale', round(scale, 4))
    sheet = Image.new('RGBA', (STICK_CELL * 5, STICK_CELL), (0, 0, 0, 0))
    for col, (b, cx, _) in enumerate(info):
        frame = raw.crop(b)
        size = (max(1, int(round((b[2] - b[0]) * scale))), max(1, int(round((b[3] - b[1]) * scale))))
        art = scaled(frame, size)
        # Washer centre on the cell's centre line, washer bottom on a common baseline.
        x = col * STICK_CELL + int(round(STICK_CELL / 2 - (cx - b[0]) * scale))
        y = STICK_CELL - STICK_MARGIN - size[1]
        sheet.alpha_composite(art, (x, y))
    return sheet


def preview(sheet, name, cell_w, cell_h, out_dir):
    deck = Image.new('RGBA', sheet.size, (26, 18, 38, 255))
    deck.alpha_composite(sheet)
    deck.convert('RGB').save(out_dir / (name + '-sheet.png'))
    # The same sprites at the sizes the app shows them, on the deck colour.
    cols = sheet.size[0] // cell_w
    rows = sheet.size[1] // cell_h
    sizes = [64, 44, 40, 20] if name == 'keys' else [72, 56, 28]
    strip = Image.new('RGBA', (cols * 80, sum(s + 12 for s in sizes) * rows), (26, 18, 38, 255))
    y = 6
    for r in range(rows):
        for s in sizes:
            for c in range(cols):
                cell = sheet.crop((c * cell_w, r * cell_h, (c + 1) * cell_w, (r + 1) * cell_h))
                small = scaled(cell, (s, int(s * cell_h / cell_w)))
                strip.alpha_composite(small, (c * 80 + (80 - s) // 2, y))
            y += s + 12
    strip.convert('RGB').save(out_dir / (name + '-sizes.png'))


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--preview', metavar='DIR', help='also write preview PNGs into DIR')
    args = parser.parse_args()
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    preview_dir = None
    if args.preview:
        preview_dir = Path(args.preview)
        preview_dir.mkdir(parents=True, exist_ok=True)
    keys = build_keys()
    stick = build_stick()
    for name, sheet, cw, ch in (('keys', keys, KEY_CELL, KEY_CELL), ('stick', stick, STICK_CELL, STICK_CELL)):
        target = IMG_DIR / (name + '.webp')
        sheet.save(target, quality=92, method=6, alpha_quality=100)
        if preview_dir is not None:
            preview(sheet, name, cw, ch, preview_dir)
        print(name, sheet.size, 'webp', target.stat().st_size)


if __name__ == '__main__':
    main()
