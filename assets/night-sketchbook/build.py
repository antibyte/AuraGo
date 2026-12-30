#!/usr/bin/env python3
"""Night Sketchbook: cut the drawn sheets of art/ into one sprite atlas for the living drawing board of the
"Electronic Dreams" desktop theme and compute the paper parts of its shell.

Input:  art/*.webp, one sheet per file, objects in a regular grid on transparent ground.
Output: ui/img/themes/night-sketchbook/{atlas.webp,atlas.json,grain.webp,ui/*}
Needs Python 3.10+ with Pillow, numpy and scipy.  usage: build.py [atlas] [ui]   (default: both)
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "ui/img/themes/night-sketchbook"
HAND = HERE.parents[1] / "ui/fonts/4iC86LVlZsRSjQhpWGedwyOoW-0A6_kpsyNmpAzHGQ.woff2"   # Shadows Into Light Two, OFL-1.1
DENSITY = 2.2                                                   # atlas pixels per unit of the 1600 x 900 board
FOG = 28

# sheet: (columns, rows, [(name, longest side in units, anchor)]).  "-" skips a cell. The anchor is the turning point or
# the foot of the object as a part of its own box; "feet" and "wool" are measured, so that frames do not jump.
SHEETS = {
    "whale": (1, 1, [("whale", 430, (.5, .5))]),
    "whaleparts": (4, 2, [("fin", 92, (.24, .06)), ("gear12", 44, (.5, .5)), ("gear9", 32, (.5, .5)), ("spout", 92, (.5, 1)),
                          ("plane", 66, (.5, .5)), ("moth", 62, (.5, .4)), ("moth-shut", 48, (.5, .4)), ("boat", 30, (.5, .8))]),
    "clouds": (3, 2, [("cloud1", 190, (.5, .5)), ("cloud2", 176, (.5, .5)), ("cloud3", 100, (.5, .5)), ("cloud4", 184, (.5, .5)), ("cloud5", 172, (.5, .5)), ("cloud6", 186, (.5, .5))]),
    "moon": (2, 1, [("moon", 126, (.5, .5)), ("moon-night", 126, (.5, .5))]),
    "lift": (3, 3, [("pulley", 74, (.5, .5)), ("pulley-small", 52, (.5, .5)), ("bracket", 66, (.5, .88)), ("hook", 46, (.5, .1)), ("winch", 134, (.5, 1)),
                    ("crank", 64, (.115, .5)), ("gear16", 64, (.5, .5)), ("tape", 58, (.5, .5)), ("battery", 104, (.5, 1))]),
    "clock": (1, 1, [("clock", 212, (.5, 1))]),
    "clockparts": (3, 2, [("hour-hand", 52, (.5, .885)), ("minute-hand", 70, (.5, .9)), ("gear20", 78, (.5, .5)), ("clock-key", 64, (.98, .5)), ("lamp", 54, (.5, 1)), ("cat", 92, (.42, .665))]),
    "gopher2": (4, 2, [(f"gopher{i}", 124, "feet") for i in range(1, 9)]),
    "flower": (3, 1, [("plant", 124, (.5, 1)), ("bulb", 112, (.5, 1)), ("bulb-dark", 112, (.5, 1))]),
    "water": (3, 2, [("tank", 104, (.5, .5)), ("shower", 74, (.5, 0)), ("wheel", 40, (.5, .5)), ("elbow", 46, (.5, .5)), ("gauge", 84, (.5, .88)), ("can", 92, (.5, 1))]),
    "counter": (1, 1, [("counter", 252, (.5, 1))]),
    "sheep": (4, 2, [(f"sheep{i}", 88, "wool") for i in range(1, 9)]),
    "parts1": (4, 3, [("valve", 90, (.5, .72)), ("switch", 58, (.5, .5)), ("switch-lever", 50, (.5, .88)), ("morse", 78, (.5, .9)), ("morse-lever", 78, (.08, .55)),
                      ("bell", 48, (.5, .06)), ("clapper", 40, (.5, .04)), ("horn", 84, (.88, .95)), ("capacitor", 86, (.5, .9)), ("fuse", 78, (.5, .5)),
                      ("knife", 80, (.5, .72)), ("meter", 62, (.5, .5))]),
    "desk": (4, 3, [("coffee", 132, (.5, .5)), ("pin", 26, (.5, .5)), ("pencil", 92, (.02, .98)), ("eraser", 74, (.5, .5)), ("calendar", 86, (.5, .5)), ("swatch", 88, (.5, .5)),
                    ("blot", 62, (.5, .5)), ("compass", 88, (.5, .5)), ("square", 98, (.5, .5)), ("catcher", 116, (.5, .02)), ("clip", 52, (.5, .5)), ("snail", 50, (.5, 1))]),
}
# Frames of one figure share one scale, so that the figure keeps its size.
FIGURES = {"gopher2", "sheep"}


def cut(sheet, cols, rows):
    """The objects of a sheet in reading order: every connected drawing goes to the cell that holds its centre."""
    data = np.asarray(Image.open(HERE / f"art/{sheet}.webp").convert("RGBA")).copy()
    data[data[..., 3] < FOG] = 0
    height, width = data.shape[:2]
    if cols * rows == 1:
        owner = np.where(data[..., 3] > 0, 0, -1)
    else:
        mask = ndimage.binary_dilation(data[..., 3] > 70, iterations=3)
        labels, count = ndimage.label(mask)
        sizes = np.bincount(labels.ravel(), minlength=count + 1)
        cells = np.full(count + 1, -1)
        for i, (cy, cx) in enumerate(ndimage.center_of_mass(mask, labels, range(1, count + 1)), 1):
            if sizes[i] > 40:
                cells[i] = min(rows - 1, int(cy / height * rows)) * cols + min(cols - 1, int(cx / width * cols))
        owner = cells[labels]
    for i in range(cols * rows):
        part = data.copy()
        part[owner != i] = 0
        solid = part[..., 3] > 60
        ys, xs = np.nonzero(solid.sum(1) > 1)[0], np.nonzero(solid.sum(0) > 1)[0]
        yield part[max(ys[0] - 2, 0):ys[-1] + 3, max(xs[0] - 2, 0):xs[-1] + 3]


def anchor_of(kind, part):
    if not isinstance(kind, str):
        return kind
    height, width = part.shape[:2]
    solid = part[..., 3] > 128
    if kind == "feet":                                          # middle of the two feet on the ground
        xs = np.nonzero(solid[int(height * .965):].any(0))[0]
        return ((xs[0] + xs[-1]) / 2 / width, 1)
    r, g, b = (part[..., i].astype(int) for i in range(3))      # middle of the wool, the feet may hang anywhere
    ys, xs = np.nonzero(solid & (r > 190) & (r > b + 18))
    return (xs.mean() / width, ys.mean() / height)


def atlas():
    sprites = []
    for sheet, (cols, rows, items) in SHEETS.items():
        parts = list(cut(sheet, cols, rows))
        longest = max(max(p.shape[:2]) for p in parts)
        for (name, size, anchor), part in zip(items, parts):
            if name == "-":
                continue
            scale = size * DENSITY / (longest if sheet in FIGURES else max(part.shape[:2]))
            w, h = max(2, round(part.shape[1] * scale)), max(2, round(part.shape[0] * scale))
            small = Image.fromarray(part).convert("RGBa").resize((w, h), Image.LANCZOS).convert("RGBA")
            if scale > 1:
                print(f"  {name}: source is {1 / scale:.2f} of the wanted size")
            sprites.append((name, small, anchor_of(anchor, part)))
    pad, width = 6, 2048
    x = y = pad
    shelf, info, places = 0, {}, []
    for name, image, anchor in sorted(sprites, key=lambda s: (-s[1].height, s[0])):
        if x + image.width + pad > width:
            x, y, shelf = pad, y + shelf + pad, 0
        places.append((image, x, y))
        info[name] = [x, y, image.width, image.height, round(anchor[0], 4), round(anchor[1], 4)]
        x, shelf = x + image.width + pad, max(shelf, image.height)
    height = math.ceil((y + shelf + pad) / 4) * 4
    sheet = Image.new("RGBA", (width, height))
    for image, x, y in places:
        sheet.paste(image, (x, y))
    OUT.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT / "atlas.webp", quality=90, alpha_quality=96, method=6, exact=False)
    head = {"size": [width, height], "density": DENSITY, "sprites": dict(sorted(info.items()))}
    (OUT / "atlas.json").write_text(json.dumps(head, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print("atlas", sheet.size, (OUT / "atlas.webp").stat().st_size, len(info))


# ---- paper -------------------------------------------------------------------------------------------------------------
def smooth(rng, size, cells, periodic=True):
    """Tileable value noise of `cells` periods, about -1..1."""
    grid = rng.standard_normal((cells, cells))
    big = ndimage.zoom(np.pad(grid, 3, mode="wrap"), size / cells, order=3)
    cut_at = round(3 * size / cells)
    part = big[cut_at:cut_at + size, cut_at:cut_at + size]
    return part / max(abs(part).max(), 1e-6)


def fibres(rng, size, count, width):
    """Short curved fibres, wrapped at the edges."""
    layer = Image.new("L", (size * 3, size * 3))
    pen = ImageDraw.Draw(layer)
    for _ in range(count):
        x, y, a, bend = rng.uniform(0, size), rng.uniform(0, size), rng.uniform(0, 2 * math.pi), rng.uniform(-.09, .09)
        points = []
        for _ in range(int(rng.uniform(8, 22))):
            points.append((x, y))
            x, y, a = x + math.cos(a) * 3, y + math.sin(a) * 3, a + bend
        level = int(rng.uniform(70, 255))
        for ox in range(3):
            for oy in range(3):
                pen.line([(px + ox * size, py + oy * size) for px, py in points], fill=level, width=width)
    layer = layer.filter(ImageFilter.GaussianBlur(.7))
    return np.asarray(layer).astype(float)[size:2 * size, size:2 * size] / 255


def grain(size=512):
    """Tooth of the drawing paper: red is the coarse cloudiness, green the fibres, blue the fine tooth."""
    rng = np.random.default_rng(41)
    cloud = smooth(rng, size, 4) * .5 + smooth(rng, size, 8) * .3 + smooth(rng, size, 16) * .2
    tooth = ndimage.gaussian_filter(rng.standard_normal((size, size)), .8, mode="wrap")
    tooth /= abs(tooth).max()
    fibre = fibres(rng, size, 620, 1)
    channels = [cloud * .5 + .5, np.clip(fibre, 0, 1), np.clip(tooth * .75 + .5, 0, 1)]
    return Image.fromarray((np.dstack(channels) * 255).clip(0, 255).astype(np.uint8))


def tinted(size, colour, seed, cloudy=.018, fibre=.03, tooth=.012):
    rng = np.random.default_rng(seed)
    cloud = smooth(rng, size, 3) * .6 + smooth(rng, size, 9) * .4
    fine = ndimage.gaussian_filter(rng.standard_normal((size, size)), .7, mode="wrap")
    value = 1 + cloud * cloudy + fine / abs(fine).max() * tooth * 2 - fibres(rng, size, 420, 1) * fibre + fibres(rng, size, 260, 1) * fibre * .7
    return Image.fromarray((np.array(colour) * value[..., None]).clip(0, 255).astype(np.uint8))


def wobble(rng, length, step, amount):
    """Slow uneven line: control points every `step` pixels."""
    n = max(4, int(length / step) + 3)
    return ndimage.zoom(rng.standard_normal(n) * amount, (length + 1) / n, order=3)[:length + 1]


def seamless(line, corner, blend):
    """The part between two corners repeats along a window: its end runs into its own beginning."""
    period = len(line) - 1 - 2 * corner
    out = line.copy()
    for p in range(len(line) - 1 - corner - blend, len(line) - 1 - corner):
        t = (p - (len(line) - 1 - corner - blend)) / blend
        t = t * t * (3 - 2 * t)
        out[p] = line[p] * (1 - t) + line[max(p - period, 0)] * t
    out[len(line) - 1 - corner:] += (line[corner] - line[len(line) - 1 - corner]) * np.linspace(1, 0, corner + 1)
    return out


def art(sheet, name, width):
    """One drawing of a sheet, `width` pixels wide."""
    cols, rows, items = SHEETS[sheet]
    part = list(cut(sheet, cols, rows))[[item[0] for item in items].index(name)]
    return Image.fromarray(part).convert("RGBa").resize((width, round(part.shape[0] * width / part.shape[1])), Image.LANCZOS).convert("RGBA")


def frame(name, colour, edge, ink, margin, corner, middle, rules, hole, seed, rough=1.05, depth=1.0, pins=0):
    """Nine-slice of a sheet of paper, all measures in CSS pixels, two image pixels each: a torn edge with a light rim, its
    own soft shadow in the margin around it, ruled lines and, for a window, two brass pins. The corners are
    margin + corner wide; the middle repeats without a seam."""
    k, up = 2, 4
    rng = np.random.default_rng(seed)
    size, slice_at = (2 * (margin + corner) + middle) * k, (margin + corner) * k
    big, near = size * up, (margin + 1.2) * k * up
    sides = [seamless(wobble(rng, big, 34 * up, rough * .62 * up) + wobble(rng, big, 9 * up, rough * .34 * up) + wobble(rng, big, 2.6 * up, rough * .16 * up), slice_at * up, 40 * up) for _ in range(4)]
    axis = np.arange(big)
    mask = (axis[:, None] > near + sides[0][:-1][None, :]) & (axis[:, None] < big - near + sides[1][:-1][None, :])
    mask &= (axis[None, :] > near + sides[2][:-1][:, None]) & (axis[None, :] < big - near + sides[3][:-1][:, None])
    mask = Image.fromarray((mask * 255).astype(np.uint8)).resize((size, size), Image.BOX)

    paper = np.asarray(tinted(size, colour, seed + 1)).astype(float)
    inner = np.asarray(mask.filter(ImageFilter.GaussianBlur(2.2))).astype(float) / 255
    rim = np.clip((.985 - inner) * 2.2, 0, 1)[..., None]
    paper = Image.fromarray((paper * (1 - rim) + np.array(edge) * rim).clip(0, 255).astype(np.uint8)).convert("RGBA")
    paper.putalpha(mask)

    lines = Image.new("L", (big, big))
    pen = ImageDraw.Draw(lines)
    for number, at in enumerate(rules):
        for side in range(4):
            offset = seamless(wobble(rng, big, 44 * up, .36 * up), slice_at * up, 40 * up)
            line, start, end = (margin + at) * k * up, int(((margin + at) * k - 3) * up), int((size - (margin + at) * k + 3) * up)
            pen.line([[(p, line + offset[p]), (p, big - line - offset[p]), (line + offset[p], p), (big - line - offset[p], p)][side] for p in range(start, end, 6)],
                     fill=235 if number else 205, width=round((1.6 if number else 1.15) * up), joint="curve")
    ruled = Image.new("RGBA", (size, size), (*ink, 0))
    ruled.putalpha(lines.resize((size, size), Image.LANCZOS))

    sheet = Image.new("RGBA", (size, size))
    for blur, down, strength in ((1.6, 1, .34), (margin * .36, margin * .26, .46)):
        shade = ImageChops.offset(mask, 0, round(down * k)).filter(ImageFilter.GaussianBlur(blur * k)).point(lambda v, q=strength * depth: round(v * q))
        layer = Image.new("RGBA", (size, size), (3, 10, 34, 0))
        layer.putalpha(shade)
        sheet.alpha_composite(layer)
    sheet.alpha_composite(paper)
    sheet.alpha_composite(ruled)
    if hole:                                                    # the middle belongs to the window
        clear, at = Image.new("L", (size, size), 255), round((margin + hole) * k)
        ImageDraw.Draw(clear).rectangle([at, at, size - at - 1, size - at - 1], fill=0)
        sheet.putalpha(ImageChops.darker(sheet.getchannel("A"), clear))
    if pins:
        pin = art("desk", "pin", pins * k)
        for x in ((margin + 15) * k, size - (margin + 15) * k):
            left, top = round(x - pin.width / 2), round((margin + 5.5) * k - pin.height / 2)
            shade = Image.new("L", (size, size))
            shade.paste(pin.getchannel("A"), (left + 3, top + 6))
            layer = Image.new("RGBA", (size, size), (6, 18, 52, 0))
            layer.putalpha(shade.filter(ImageFilter.GaussianBlur(3)).point(lambda v: round(v * .5)))
            sheet.alpha_composite(layer)
            sheet.alpha_composite(pin, (left, top))
    save(sheet, name)
    print("   slice", slice_at, "of", size)


def save(image, name, **options):
    path = OUT / "ui" / f"{name}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, **({"quality": 92, "alpha_quality": 95, "method": 6} | options))
    print(path.name, image.size, path.stat().st_size)


def ruler():
    """The taskbar is a ruler in real CSS centimetres (96 px = 2.54 cm), twice supersampled: a wooden strip that repeats
    and one long strip of ticks and figures, 130 cm of it, so that the figures never start again on a wide screen."""
    cm, k = 96 / 2.54, 2
    width, height = 640 * k, 64 * k
    rng = np.random.default_rng(77)
    base = np.array([241, 228, 196])
    flow = ndimage.gaussian_filter1d(np.cumsum(rng.standard_normal((height, 1)), 0), 1.2, axis=0)
    flow = flow - ndimage.gaussian_filter1d(flow, 26, axis=0)
    flow = flow / abs(flow).max()
    across = np.arange(width) / width * 2 * math.pi             # the grain bends in whole waves, so the strip repeats
    sway = sum(math.sqrt(1 / n) * np.sin(across * n + rng.uniform(0, 6))[None, :] * np.sin(np.arange(height)[:, None] / height * math.pi * (1 + n % 3) + rng.uniform(0, 6)) for n in (1, 2, 3, 5))
    rows = (np.arange(height)[:, None] + sway * 4).clip(0, height - 1).astype(int)
    fine = ndimage.gaussian_filter(rng.standard_normal((height, width)), (.5, 14), mode="wrap")
    value = 1 + flow[rows, 0] * .030 + fine / abs(fine).max() * .026
    bevel = np.zeros((height, 1))
    bevel[:3], bevel[3:7], bevel[-8:] = .05, .02, -.03
    save(Image.fromarray((base * (value + bevel)[..., None]).clip(0, 255).astype(np.uint8)), "ruler", quality=90)

    metre, tall, s = 130, 15, 4                                 # ticks and figures, drawn four times as large
    ticks = Image.new("L", (round(cm * metre * k), tall * k))
    font = ImageFont.truetype(str(HAND), 11 * k * s)
    for mm in range(metre * 10):
        x, long = (mm * cm / 10 + .5) * k, 12.5 if mm % 10 == 0 else 9 if mm % 5 == 0 else 5.5
        half = (.62 if mm % 10 == 0 else .5) * k
        strip = Image.new("L", (6 * s, tall * k * s))
        left = int(x) - 3
        ImageDraw.Draw(strip).rectangle([(x - left - half) * s, 0, (x - left + half) * s - 1, long * k * s], fill=235 if mm % 10 == 0 else 170)
        ticks.paste(ImageChops.lighter(ticks.crop((left, 0, left + 6, tall * k)), strip.resize((6, tall * k), Image.BOX)), (left, 0))
        if mm % 10 == 0:
            figure = Image.new("L", (30 * k * s, tall * k * s))
            ImageDraw.Draw(figure).text((0, 13.6 * k * s), str(mm // 10), font=font, fill=240, anchor="ls")
            small = figure.resize((30 * k, tall * k), Image.LANCZOS)
            at = (round(x + 2.6 * k), 0)
            ticks.paste(ImageChops.lighter(ticks.crop((*at, at[0] + 30 * k, tall * k)), small), at)
    inked = Image.new("RGBA", ticks.size, (27, 47, 99, 0))
    inked.putalpha(ticks)
    save(inked, "ruler-ticks", quality=80)


def ui():
    OUT.mkdir(parents=True, exist_ok=True)
    grain().save(OUT / "grain.webp", quality=90, method=6)
    print("grain", (OUT / "grain.webp").stat().st_size)
    save(tinted(256, (222, 235, 246), 11), "tracing", quality=90)      # window paper
    save(tinted(256, (247, 238, 215), 12), "note", quality=90)         # menus and notes
    blue, light, ink = (207, 226, 241), (240, 248, 253), (34, 74, 146)
    frame("window", blue, light, ink, margin=26, corner=34, middle=280, rules=(8.5, 11), hole=13, seed=5, pins=25)
    frame("window-plain", blue, light, ink, margin=26, corner=34, middle=280, rules=(8.5, 11), hole=13, seed=5)
    frame("card", (247, 238, 215), (255, 251, 238), (122, 94, 46), margin=16, corner=16, middle=170, rules=(6,), hole=9, seed=9, rough=.8)
    save(art("lift", "tape", 176), "tape")
    ruler()


if __name__ == "__main__":
    jobs = sys.argv[1:] or ["atlas", "ui"]
    for job in jobs:
        {"atlas": atlas, "ui": ui}[job]()
