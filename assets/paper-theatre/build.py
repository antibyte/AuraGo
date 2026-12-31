#!/usr/bin/env python3
"""Paper Theatre: cut the engraved sheets of art/ into the sprite atlas of the living stage behind the "Crazy" desktop
theme, the large parts of its window acts and the paper parts of its shell.

Input:  art/*.webp, cut-outs in a regular grid on transparent ground.
Output: ui/img/themes/paper-theatre/{atlas.webp,atlas.json,grain.webp,acts/*,ui/*}
Needs Python 3.10+ with Pillow, numpy and scipy.  usage: build.py [atlas] [acts] [ui]   (default: all)
"""
import json
import math
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from scipy import ndimage

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "ui/img/themes/paper-theatre"
INK, PAPER = (23, 17, 13), (251, 245, 230)
FOG = 28

# sheet: (columns, rows, [(name, longest side in units of the 1600 x 900 stage, pixels per unit, anchor)]). "-" skips a cell.
# The anchor is the turning point or the foot of the object as a part of its own box.
SHEETS = {
    "s01": (2, 1, [("professor", 372, 2, (.5, 1)), ("bowler", 256, 2, (.123, .7))]),
    "s02": (2, 1, [("moon", 214, 2.1, (.5, .5)), ("sun", 262, 2, (.5, .5))]),
    "s03": (1, 1, [("foot", 560, 1.5, (.5, 0))]),
    "s04": (1, 1, [("piano", 470, 1.9, (.5, 1))]),
    "s05": (2, 2, [("octopus", 236, 2.1, (.5, .95)), ("candles", 132, 2.1, (.5, .97)), ("tentacle", 250, 2, (.035, .5)), ("-", 0, 0, 0)]),
    "s06": (2, 2, [("cow", 168, 2.3, (.5, .86)), ("wheel", 74, 2.3, (.5, .5)), ("fork", 92, 2.3, (.5, .06)), ("tower", 270, 2, (.5, 1))]),
    "s07": (3, 3, [("teapot", 104, 2.2, (.47, .93)), ("sunpot", 104, 2.2, (.47, .93)), ("alarm", 98, 2.2, (.5, .95)), ("armchair", 104, 2.2, (.5, .95)), ("dandy", 118, 2.2, (.5, .93)),
                    ("typewriter", 108, 2.2, (.5, .95)), ("snail", 110, 2.2, (.5, .96)), ("bathtub", 120, 2.2, (.45, .95)), ("globe", 112, 2.2, (.5, .96))]),
    "s08": (3, 2, [("thigh1", 56, 2.4, (298, 53)), ("thigh2", 56, 2.4, (745, 58)), ("thigh3", 56, 2.4, (1226, 49)), ("shank1", 58, 2.4, (295, 552)), ("shank2", 58, 2.4, (721, 550)), ("shank3", 58, 2.4, (1172, 552))]),
    "s09": (3, 3, [("carp", 78, 2.2, (.5, .5)), ("wing", 84, 2.2, (.93, .82)), ("eye", 104, 2.3, (.5, .5)), ("-", 0, 0, 0), ("balloon", 176, 2, (.5, .5)), ("ufo", 190, 2.1, (.5, .5)),
                    ("umbrella", 122, 2.1, (.5, .02)), ("pig", 150, 2.1, (.5, .5)), ("helmet", 110, 2.1, (.5, .97))]),
    "s10": (1, 1, [("giraffe", 640, 1.7, (.44, 1))]),
    "s11": (3, 2, [("hand", 236, 2, (.6, .985)), ("spread", 230, 2, (.5, .9)), ("duster", 250, 2, (.5, .06)), ("point", 210, 2, (.98, .3)), ("wave", 200, 2, (.5, 1)), ("flag", 208, 2, (.3, 1))]),
    "s13": (4, 4, [("scrap1", 40, 2, (.5, .5)), ("scrap2", 40, 2, (.5, .5)), ("scrap3", 40, 2, (.5, .5)), ("scrap4", 40, 2, (.5, .5)), ("spring", 40, 2, (.5, .5)), ("gear", 44, 2, (.5, .5)), ("feather", 46, 2, (.5, .5)), ("bone", 44, 2, (.5, .5)),
                    ("heart", 42, 2, (.5, .5)), ("key", 44, 2, (.5, .5)), ("button", 34, 2, (.5, .5)), ("sardine", 48, 2, (.5, .5)), ("what", 50, 2, (.5, .5)), ("bang", 50, 2, (.5, .5)), ("and", 50, 2, (.5, .5)), ("bolt", 54, 2, (.5, .5))]),
    "s14": (1, 4, [("cloud", 420, 1.7, (.5, .5)), ("streak", 380, 1.5, (.5, .5)), ("hills", 720, 1.35, (.5, 1)), ("moustache", 330, 2, (.5, .5))]),
}
ACTS = {"s12": (2, 2, ["upper", "tongue", "lower", "burst"]), "u01": (1, 1, ["frame"]), "u02": (2, 2, ["cherub", "gaze", "plate", "manicule"]), "u03": (1, 2, ["lip-upper", "lip-lower"]),
        "u04": (3, 2, ["tooth-gold", "tooth-white", "tooth-pink", "eye-open", "eye-half", "eye-shut"]), "u05": None}
# Parts that must keep the scale of another part of the same figure.
SAME_SCALE = {"bowler": "professor", "thigh2": "thigh1", "thigh3": "thigh1", "shank1": "thigh1", "shank2": "thigh1", "shank3": "thigh1", "wheel": None}
# Blank eyes in pixels of the sheet: centre and half axes. They are painted pure white; the shader draws pupils only there.
EYES = {
    "professor": ("s01", [(353, 306, 58, 36), (562, 306, 58, 36)]), "moon": ("s02", [(253, 428, 70, 43), (516, 433, 74, 44)]), "sun": ("s02", [(1040, 424, 56, 33), (1232, 424, 56, 33)]),
    "octopus": ("s05", [(270, 378, 46, 40), (411, 376, 44, 38)]), "cow": ("s06", [(383, 137, 16, 11)]), "eye": ("s09", [(1025, 218, 124, 66)]), "giraffe": ("s10", [(566, 303, 50, 27)]),
}
# The jaw of the professor is cut out like the jaw of a ventriloquist's dummy.
JAW = [(338, 508), (420, 497), (500, 497), (584, 508), (596, 560), (566, 618), (500, 640), (424, 640), (352, 616), (326, 560)]


@lru_cache(maxsize=None)
def sheet(name):
    """The sheet with clean alpha and pure white eyes, and nothing else pure white next to them."""
    data = np.asarray(Image.open(HERE / f"art/{name}.webp").convert("RGBA")).copy()
    data[data[..., 3] < FOG] = 0
    for figure, (source, eyes) in EYES.items():
        if source != name:
            continue
        for cx, cy, rx, ry in eyes:
            box = (slice(cy - ry - 4, cy + ry + 5), slice(cx - rx - 4, cx + rx + 5))
            part = data[box]
            light = ndimage.binary_opening(part[..., :3].min(-1) > 214, iterations=1)
            labels, _ = ndimage.label(light)
            white = ndimage.binary_fill_holes(labels == labels[ry + 4, rx + 4])
            part[..., 2] = np.where(white, 255, np.minimum(part[..., 2], 236))
            part[white, :3] = 255
    return data


def cut(name, cols, rows):
    """The objects of a sheet in reading order with their place: every connected cut-out goes to the cell of its centre."""
    data = sheet(name)
    height, width = data.shape[:2]
    if cols * rows == 1:
        owner = np.where(data[..., 3] > 0, 0, -1)
    else:
        mask = data[..., 3] > 70
        if name == "s02":
            while ndimage.label(mask)[0][428, 380] == ndimage.label(mask)[0][428, 1136]:
                mask = ndimage.binary_erosion(mask, iterations=3)   # the sun touches the moon with its paper edge
        if name == "u04":
            for line in (width // 3, width * 2 // 3):           # the frames of the eyes touch as well
                at = line - 40 + int(mask[height // 2:, line - 40:line + 40].sum(0).argmin())
                mask[height // 2:, at:at + 2] = False
        labels, count = ndimage.label(mask)
        sizes = np.bincount(labels.ravel(), minlength=count + 1)
        if name == "s02":                                       # tips of rays that the erosion cut off follow their neighbour
            labels[sizes[labels] < 9000] = 0
        cells = np.full(count + 1, -1)
        for i, (cy, cx) in enumerate(ndimage.center_of_mass(mask, labels, range(1, count + 1)), 1):
            if sizes[i] > 60:
                cells[i] = min(rows - 1, int(cy / height * rows)) * cols + min(cols - 1, int(cx / width * cols))
        nearest = ndimage.distance_transform_edt(labels == 0, return_distances=False, return_indices=True)
        owner = cells[labels[tuple(nearest)]]
    for i in range(cols * rows):
        part = data.copy()
        part[owner != i] = 0
        solid = part[..., 3] > 60
        ys, xs = np.nonzero(solid.sum(1) > 1)[0], np.nonzero(solid.sum(0) > 1)[0]
        top, left = max(ys[0] - 2, 0), max(xs[0] - 2, 0)
        yield part[top:ys[-1] + 3, left:xs[-1] + 3], left, top


def scaled(part, scale):
    size = max(2, round(part.shape[1] * scale)), max(2, round(part.shape[0] * scale))
    return Image.fromarray(part).convert("RGBa").resize(size, Image.LANCZOS).convert("RGBA")


def atlas():
    sprites, units = [], {}
    for name, (cols, rows, items) in SHEETS.items():
        for (figure, size, density, anchor), (part, left, top) in zip(items, cut(name, cols, rows)):
            if figure == "-":
                continue
            height, width = part.shape[:2]
            per_pixel = units.get(SAME_SCALE.get(figure)) or size / max(height, width)
            units[figure] = per_pixel
            if anchor[0] > 1:                                   # joints are given in pixels of the sheet
                anchor = ((anchor[0] - left) / width, (anchor[1] - top) / height)
            if per_pixel * density > 1.02:
                print(f"  {figure}: source is {1 / (per_pixel * density):.2f} of the wanted size")
            eyes = [[(cx - left) / width, (cy - top) / height, rx / width, ry / height] for cx, cy, rx, ry in EYES.get(figure, ("", []))[1]]
            sprites.append((figure, scaled(part, per_pixel * density), anchor, density, eyes))
            if figure == "professor":                           # jaw: anchor is the middle of its upper edge
                shape = Image.new("L", (width * 4, height * 4))
                ImageDraw.Draw(shape).polygon([((x - left) * 4, (y - top) * 4) for x, y in JAW], fill=255)
                shape = shape.filter(ImageFilter.GaussianBlur(34)).point(lambda v: 255 if v > 127 else 0)
                inner = shape.filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MinFilter(9))
                shape, inner = (np.asarray(i.resize((width, height), Image.LANCZOS)).astype(float)[..., None] / 255 for i in (shape, inner))
                jaw = part.astype(float)
                jaw[..., :3] = jaw[..., :3] * inner + np.array(INK) * (1 - inner)
                jaw[..., 3:] = np.minimum(jaw[..., 3:], shape * 255)
                x0, x1, y0, y1 = 322 - left, 600 - left, 493 - top, 644 - top
                sprites.append(("jaw", scaled(jaw[y0:y1, x0:x1].clip(0, 255).astype(np.uint8), per_pixel * density), (.5, 0), density, []))
                # Front of the open skull: whatever climbs out of the head is hidden behind it.
                yy, xx = np.mgrid[0:height, 0:width]
                arc = 148 - top + 37 * np.sqrt(np.clip(1 - ((xx - (452 - left)) / 234) ** 2, 0, 1))
                brow = part.copy()
                brow[(yy < arc) | (yy > 262 - top) | (abs(xx - (452 - left)) > 236)] = 0
                y0 = 146 - top
                sprites.append(("brow", scaled(brow[y0:262 - top + 1], per_pixel * density), (.5, 0), density, []))
            if figure == "bowler":                              # closed hat: without the view into its lining
                yy, xx = np.mgrid[0:height, 0:width]
                shut = part.copy()
                shut[((xx - (1168 - left)) / 252) ** 2 + ((yy - (566 - top)) / 56) ** 2 < 1] = 0
                shut[(yy > 566 - top) & (abs(xx - (1168 - left)) < 205)] = 0
                sprites.append(("bowler-shut", scaled(shut, per_pixel * density), anchor, density, []))
    data = sheet("s05")                                         # three notes share one cell
    labels, count = ndimage.label(data[..., 3] > 70)
    notes = sorted(((s[1].start, n, s) for n, s in enumerate(ndimage.find_objects(labels), 1) if s[0].start > 800 and s[1].start > 640 and s[0].stop - s[0].start > 60))
    for i, (_, number, (ys, xs)) in enumerate(notes, 1):
        note = data[ys, xs].copy()
        note[ndimage.binary_dilation(labels[ys, xs] == number, iterations=2) == 0] = 0
        sprites.append((f"note{i}", scaled(note, 62 * 2 / (ys.stop - ys.start)), (.3, .85), 2, []))
    sprites.append(("star", scaled(list(cut("s12", 2, 2))[3][0], 150 * 1.6 / 560), (.5, .5), 1.6, []))

    pad, width = 12, 2048                                       # wide gaps: shadows read a blurred level of the texture
    x = y = pad
    shelf, info, places = 0, {}, []
    for figure, image, anchor, density, eyes in sorted(sprites, key=lambda s: (-s[1].height, s[0])):
        if x + image.width + pad > width:
            x, y, shelf = pad, y + shelf + pad, 0
        places.append((image, x, y))
        info[figure] = [x, y, image.width, image.height, round(anchor[0], 4), round(anchor[1], 4), density]
        if eyes:
            info[figure].append([[round(v, 4) for v in eye] for eye in eyes])
        x, shelf = x + image.width + pad, max(shelf, image.height)
    height = math.ceil((y + shelf + pad) / 4) * 4
    page = Image.new("RGBA", (width, height))
    for image, x, y in places:
        page.paste(image, (x, y))
    OUT.mkdir(parents=True, exist_ok=True)
    page.save(OUT / "atlas.webp", quality=84, alpha_quality=92, method=6, exact=False)
    (OUT / "atlas.json").write_text(json.dumps({"size": [width, height], "sprites": dict(sorted(info.items()))}, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print("atlas", page.size, (OUT / "atlas.webp").stat().st_size, len(info), "used", round(sum(i.width * i.height for i, _, _ in places) / width / height, 2))


# ---- paper -------------------------------------------------------------------------------------------------------------
def smooth(rng, size, cells):
    """Tileable value noise of `cells` periods, about -1..1."""
    grid = rng.standard_normal((cells, cells))
    big = ndimage.zoom(np.pad(grid, 3, mode="wrap"), size / cells, order=3)
    at = round(3 * size / cells)
    part = big[at:at + size, at:at + size]
    return part / max(abs(part).max(), 1e-6)


def fibres(rng, size, count):
    layer = Image.new("L", (size * 3, size * 3))
    pen = ImageDraw.Draw(layer)
    for _ in range(count):
        x, y, a, bend = rng.uniform(0, size), rng.uniform(0, size), rng.uniform(0, 2 * math.pi), rng.uniform(-.09, .09)
        points = []
        for _ in range(int(rng.uniform(8, 22))):
            points.append((x, y))
            x, y, a = x + math.cos(a) * 3, y + math.sin(a) * 3, a + bend
        for ox in range(3):
            for oy in range(3):
                pen.line([(px + ox * size, py + oy * size) for px, py in points], fill=int(rng.uniform(70, 255)), width=1)
    return np.asarray(layer.filter(ImageFilter.GaussianBlur(.7))).astype(float)[size:2 * size, size:2 * size] / 255


def grain(size=256):
    """Print and paper of the backdrop: red cloudiness, green fibres, blue fine tooth."""
    rng = np.random.default_rng(23)
    cloud = smooth(rng, size, 3) * .5 + smooth(rng, size, 7) * .3 + smooth(rng, size, 17) * .2
    tooth = ndimage.gaussian_filter(rng.standard_normal((size, size)), .7, mode="wrap")
    channels = [cloud * .5 + .5, np.clip(fibres(rng, size, 170), 0, 1), np.clip(tooth / abs(tooth).max() * .8 + .5, 0, 1)]
    return Image.fromarray((np.dstack(channels) * 255).clip(0, 255).astype(np.uint8))


def tinted(size, colour, seed, cloudy=.014, fibre=.05, tooth=.012):
    rng = np.random.default_rng(seed)
    fine = ndimage.gaussian_filter(rng.standard_normal((size, size)), .7, mode="wrap")
    value = 1 + smooth(rng, size, 4) * cloudy + fine / abs(fine).max() * tooth * 2 - fibres(rng, size, size // 2) * fibre
    return Image.fromarray((np.array(colour) * value[..., None]).clip(0, 255).astype(np.uint8))


def save(image, name, folder="ui", **options):
    path = OUT / folder / f"{name}.webp"
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, **({"quality": 86, "alpha_quality": 95, "method": 6} | options))
    print(f"{folder}/{path.name}", image.size, path.stat().st_size)


def piece(name, wanted):
    if name == "u05":                                           # pelmet and two curtains
        data = sheet(name)
        labels, _ = ndimage.label(data[..., 3] > 70)
        boxes = sorted((s for s in ndimage.find_objects(labels) if s[0].stop - s[0].start > 100), key=lambda s: (s[0].start > 250, s[1].start))
        return data[boxes[("pelmet", "curtain-left", "curtain-right").index(wanted)]]
    cols, rows, items = ACTS[name] if name in ACTS else (SHEETS[name][0], SHEETS[name][1], [i[0] for i in SHEETS[name][2]])
    return list(cut(name, cols, rows))[items.index(wanted)][0]


def wide(name, wanted, width):
    part = piece(name, wanted)
    return scaled(part, width / part.shape[1])


def seamless(image, width, blend, at=0):
    """A strip of the picture that repeats: its end runs into its own beginning."""
    data = np.asarray(image.convert("RGBa")).astype(float)[:, at:at + width + blend]
    ramp = np.linspace(0, 1, blend)[None, :, None]
    out = data[:, :width].copy()
    out[:, :blend] = data[:, :blend] * ramp + data[:, width:width + blend] * (1 - ramp)
    return Image.fromarray(out.clip(0, 255).astype(np.uint8), "RGBa").convert("RGBA")


def acts():
    save(wide("s03", "foot", 620), "foot", "acts", quality=82)
    save(wide("s12", "upper", 720), "upper", "acts", quality=82)
    save(wide("s12", "lower", 720), "lower", "acts", quality=82)
    save(wide("s12", "burst", 440), "burst", "acts", quality=82)
    tongue = wide("s12", "tongue", 150)                         # the tip, then a long body from its own straight part
    body = tongue.crop((0, round(tongue.height * .62), 150, round(tongue.height * .9)))
    long = Image.new("RGBA", (150, 1500))
    long.paste(tongue.crop((0, 0, 150, round(tongue.height * .62))), (0, 0))
    y, turn = round(tongue.height * .62), False
    while y < long.height:
        long.paste(body.transpose(Image.FLIP_TOP_BOTTOM) if turn else body, (0, y))
        y, turn = y + body.height, not turn
    save(long, "tongue", "acts", quality=80)
    save(wide("s11", "hand", 190), "hand", "acts", quality=84)
    save(wide("s11", "spread", 330), "spread", "acts", quality=84)
    thigh, shank = piece("s08", "thigh1"), piece("s08", "shank1")
    save(scaled(thigh, .32), "thigh", "acts", quality=84)
    save(scaled(shank, .32), "shank", "acts", quality=84)
    sheet13 = Image.new("RGBA", (4 * 128, 4 * 128))
    for i, (part, _, _) in enumerate(cut("s13", 4, 4)):
        small = scaled(part, 120 / max(part.shape[:2]))
        sheet13.paste(small, (i % 4 * 128 + (128 - small.width) // 2, i // 4 * 128 + (128 - small.height) // 2))
    save(sheet13, "scraps", "acts", quality=84)


def ui():
    OUT.mkdir(parents=True, exist_ok=True)
    grain().save(OUT / "grain.webp", quality=88, method=6)
    save(tinted(256, PAPER, 11), "paper", quality=88)
    frames()
    mouth()
    for name in ("eye-open", "eye-half", "eye-shut"):
        save(wide("u04", name, 176), name)
    save(wide("u02", "cherub", 330), "crest-cherub")
    save(wide("u02", "gaze", 330), "crest-gaze")
    save(wide("u02", "plate", 300), "plate")
    save(wide("u02", "manicule", 260), "manicule")
    save(wide("u05", "pelmet", 1240), "pelmet", quality=84)
    save(wide("u05", "curtain-left", 300), "curtain-left", quality=84)
    save(wide("u05", "curtain-right", 300), "curtain-right", quality=84)


def shaded(image, margin, dx, dy, strength, blur):
    """The picture on a larger ground with the hard shadow of cut paper, all in pixels of the picture."""
    out = Image.new("RGBA", (image.width + 2 * margin, image.height + 2 * margin))
    shade = Image.new("L", out.size)
    shade.paste(image.getchannel("A"), (margin + dx, margin + dy))
    dark = Image.new("RGBA", out.size, (*INK, 0))
    dark.putalpha(shade.filter(ImageFilter.GaussianBlur(blur)).point(lambda v: round(v * strength)))
    out.alpha_composite(dark)
    out.alpha_composite(image, (margin, margin))
    return out


def frames():
    """Nine-slice of the engraved window frame with its shadow, two pixels per CSS pixel. Corners 34 px, rails 17 px."""
    part = Image.fromarray(piece("u01", "frame"))
    scale = 2 * 17 / 92                                         # the rail with its paper edge is 92 pixels wide
    small = part.convert("RGBa").resize((round(part.width * scale), round(part.height * scale)), Image.LANCZOS).convert("RGBA")
    corner, middle = 68, 180
    size = 2 * corner + middle
    page = Image.new("RGBA", (size, size))
    w, h = small.size
    for sx, sy, x, y in ((0, 0, 0, 0), (w - corner, 0, size - corner, 0), (0, h - corner, 0, size - corner), (w - corner, h - corner, size - corner, size - corner)):
        page.paste(small.crop((sx, sy, sx + corner, sy + corner)), (x, y))
    rail = small.crop((corner, 0, w - corner, corner)); page.paste(seamless(rail, middle, 40, 20), (corner, 0))
    rail = small.crop((corner, h - corner, w - corner, h)); page.paste(seamless(rail, middle, 40, 20), (corner, size - corner))
    for box, x in (((0, corner, corner, h - corner), 0), ((w - corner, corner, w, h - corner), size - corner)):
        rail = small.crop(box).transpose(Image.ROTATE_90)
        page.paste(seamless(rail, middle, 30, 6).transpose(Image.ROTATE_270), (x, corner))
    framed = shaded(page, 28, 8, 12, .42, 3)
    save(framed, "frame", quality=88)
    print("   slice", corner + 28, "of", framed.size)
    # Menus and notes: a crooked sheet with a black printed rule inside a white paper edge.
    k, up, side = 2, 4, 150
    rng = np.random.default_rng(6)
    big = Image.new("RGBA", (side * k * up, side * k * up))
    pen = ImageDraw.Draw(big)
    for inset, colour in ((9, PAPER), (12.5, INK), (15, PAPER)):
        jag = rng.uniform(-.9, .9, (4, 60)) * (1 if inset == 9 else .35)
        n = 60
        line = [(inset + (side - 2 * inset) * i / n, inset + jag[0][i % n]) for i in range(n)] + [(side - inset + jag[1][i % n], inset + (side - 2 * inset) * i / n) for i in range(n)]
        line += [(side - inset - (side - 2 * inset) * i / n, side - inset + jag[2][i % n]) for i in range(n)] + [(inset + jag[3][i % n], side - inset - (side - 2 * inset) * i / n) for i in range(n)]
        pen.polygon([(x * k * up, y * k * up) for x, y in line], fill=(*colour, 255))
    card = big.resize((side * k, side * k), Image.LANCZOS)
    shade = ImageChops.offset(card.getchannel("A"), 8, 10).filter(ImageFilter.GaussianBlur(2)).point(lambda v: round(v * .42))
    page = Image.new("RGBA", card.size, (*INK, 0))
    page.putalpha(shade)
    page.alpha_composite(card)
    save(page, "card", quality=90)


def mouth():
    """The taskbar: two red lips and a row of gold teeth between them, strips that repeat, two pixels per CSS pixel."""
    lower = Image.fromarray(piece("u03", "lip-lower"))
    skin = lower.crop((330, 26, 1170, 232))                     # the middle of the lip with its creases and lights
    for name, tall, flip in (("lip-top", 26, True), ("lip-bottom", 18, False)):
        width, height = 640, tall * 2
        strip = seamless(skin.resize((760, round(height * 1.15)), Image.LANCZOS), width, 90, 10)
        strip = (strip.transpose(Image.FLIP_TOP_BOTTOM) if flip else strip).crop((0, 0, width, height))
        data = np.asarray(strip).astype(float).copy()
        across = np.arange(width) / width * 2 * math.pi
        wave = 2.6 * np.sin(across * 2) + 1.8 * np.sin(across * 3 + 1) + 1.1 * np.sin(across * 7 + 2)
        rows = np.arange(height)[:, None]
        if flip:                                                # white paper edge above, a dark line towards the teeth
            top = 8 + wave[None, :]
            data[..., 3] = np.clip((rows - top + 6) * 90, 0, 255)
            paper = np.clip(1 - (rows - top) / 1.2, 0, 1)[..., None]
            line = np.clip(1 - abs(rows - top - 2.4) / 1.7, 0, 1)[..., None]
            under = np.clip((rows - (height - 9 + wave[None, ::-1] * .8)), 0, 1)
            data[..., 3] *= 1 - under
            dark = np.clip(1 - (height - 10 + wave[None, ::-1] * .8 - rows) / 2.4, 0, 1)[..., None]
        else:
            top = 6 + wave[None, ::-1] * .9
            data[..., 3] = np.clip((rows - top + 1) * 160, 0, 255)
            paper = np.zeros((height, width, 1))
            line = np.zeros((height, width, 1))
            dark = np.clip(1 - (rows - top) / 2.4, 0, 1)[..., None]
        rgb = data[..., :3] * (1 - paper) + np.array(PAPER) * paper
        rgb = rgb * (1 - line) + np.array(INK) * line
        data[..., :3] = rgb * (1 - dark) + np.array((60, 6, 10)) * dark
        save(Image.fromarray(data.clip(0, 255).astype(np.uint8)), name, quality=86)
    for source, name in (("upper", "teeth-top"), ("lower", "teeth-bottom")):
        part = piece("s12", source)
        yellow = (part[..., 0].astype(int) > 150) & (part[..., 2].astype(int) < 120) & (part[..., 1].astype(int) > 120)
        rows = np.nonzero(yellow.sum(1) > 30)[0]
        left, right = (.335, .665) if source == "upper" else (.36, .637)   # from gap to gap, then mirrored: a strip that repeats
        y0, y1 = rows[0], rows[-1] + 8
        four = Image.fromarray(part).crop((round(part.shape[1] * left), y0, round(part.shape[1] * right), min(y1, part.shape[0])))
        four = four.resize((264, round(four.height * 264 / four.width)), Image.LANCZOS)
        strip = Image.new("RGBA", (528, four.height))
        strip.paste(four, (0, 0)); strip.paste(four.transpose(Image.FLIP_LEFT_RIGHT), (264, 0))
        save(strip, name, quality=84)
    for name in ("tooth-gold", "tooth-white", "tooth-pink"):
        save(wide("u04", name, 220), name)


if __name__ == "__main__":
    jobs = sys.argv[1:] or ["atlas", "acts", "ui"]
    for job in jobs:
        {"atlas": atlas, "acts": acts, "ui": ui}[job]()
