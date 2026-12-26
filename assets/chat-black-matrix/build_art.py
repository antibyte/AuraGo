"""Builds the pictures of the Black Matrix chat theme from the painted sheets.

python -I build_art.py [output directory]

Reads only sheets/ next to this file (needs numpy, scipy and Pillow) and writes
  sky.webp      rain clouds, repeats sideways
  houses.webp   the two near houses, with alpha
  strips.webp   distant town, viaduct and kerb, with alpha; every strip repeats sideways
  atlas.webp    clock tower, train, ropes, gopher and everything that moves, with alpha
  *-light.webp  half the size, lossless: red says how much a pixel glows, green is the number of its window
  world.json    places of all sprites and of every window
In the sheets every window is lit. The page switches them one by one and computes the light on the walls itself.
"""
import importlib.util
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('sandstorm_art', os.path.join(HERE, '..', 'chat-sandstorm', 'build_art.py'))
art = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(art)
art.SHEETS = os.path.join(HERE, 'sheets')

PAD = 24                                             # columns a strip carries beyond both of its ends, so that its seam filters well
# sheet: (columns, rows, height of the tallest drawing or a scale below 3, names)
FIGURES = {
    'gopher': (4, 2, 400, ['gopher-' + n for n in ('stand', 'look', 'type', 'send', 'cheer', 'alarm', 'sleep', 'wave')]),
    'signs': (4, 3, 0.62, ['sign-' + n for n in ('search', 'memory', 'shell', 'files', 'web', 'box', 'home', 'mail', 'other', 'art', 'date', 'star')]),
    'cat': (4, 3, 0.50, [f'cat-{i}' for i in range(8)] + ['cat-sit', 'cat-lick', 'cat-sleep', 'cat-stretch']),
    'pigeons': (4, 3, 0.36, [f'pigeon-{i}' for i in range(8)] + ['pigeon-stand', 'pigeon-peck', 'pigeon-sleep', 'pigeon-start']),
    'things': (4, 2, 0.80, ['airship', 'boat', 'lamp', 'hydrant', 'scooter', 'drone', 'bin', 'bench']),
    'walkers': (4, 2, 0.62, [f'lady-{i}' for i in range(4)] + [f'sir-{i}' for i in range(4)]),
}
SINGLE = {'tower': 0.76, 'train': 0.56, 'ropes': 0.70}


def amber(picture):
    """How much a pixel looks like lamp light: 0 .. 1."""
    r, g, b = (picture[..., c] / 255 for c in range(3))
    top = np.maximum(r, 0.001)
    return np.clip((r - 0.46) / 0.20, 0, 1) * np.clip(((r - b) / top - 0.40) / 0.16, 0, 1) * np.clip((g / top - 0.42) / 0.10, 0, 1) * np.clip((0.96 - g / top) / 0.06, 0, 1) * (picture[..., 3] > 120)


def misty(picture):
    """The same for the pale windows of the distant town: warmer than the mist around them."""
    r, g, b = (picture[..., c] / 255 for c in range(3))
    return np.clip((r - g + 0.03) / 0.08, 0, 1) * np.clip((r - b - 0.10) / 0.10, 0, 1) * np.clip((r - 0.42) / 0.12, 0, 1) * (picture[..., 3] > 120)


def disc(reach):
    return np.hypot(*np.mgrid[-reach:reach + 1, -reach:reach + 1]) <= reach


def windows(picture, join, least, first=1, clean=0, hot=0.0, see=amber):
    """Every window as one region: panes are joined over their bars, people and plants inside belong to it.
    `clean` cuts off thin things like leaves, `hot` asks for this share of really bright lamp light."""
    glow, edge = see(picture), join + clean + 2
    bright = (picture[..., 0] > 226) & (picture[..., 0] - picture[..., 2] > 96)
    closed = ndimage.binary_fill_holes(ndimage.binary_closing(np.pad(glow > 0.45, edge), disc(join)))
    if clean:
        closed = ndimage.binary_opening(closed, disc(clean))
    closed = closed[edge:-edge, edge:-edge] & (picture[..., 3] > 120)
    marks, many = ndimage.label(closed, np.ones((3, 3)))
    ids, facts = np.zeros(marks.shape, np.uint8), []
    for i, where in enumerate(ndimage.find_objects(marks), 1):
        part = marks[where] == i
        light = glow[where] * part
        if light.sum() < least or (bright[where] & part).sum() < hot * part.sum():
            continue
        number = first + len(facts)
        ids[where][part] = number
        ys, xs = where
        facts.append([xs.start, ys.start, xs.stop - xs.start, ys.stop - ys.start, round(float(light.sum() / part.sum()), 2)])
    assert first + len(facts) < 256, 'too many windows'
    return ids, facts


def lamp(picture):
    """Glow of things that carry a lamp or a glass tube: amber, neon green and the white hot core of both."""
    r, g, b = (picture[..., c] / 255 for c in range(3))
    green = np.clip((g - 0.62) / 0.2, 0, 1) * np.clip((g - r - 0.12) / 0.16, 0, 1)
    mask = np.maximum(amber(picture), green) * (picture[..., 3] > 120)
    core = np.clip((np.minimum(np.minimum(r, g), b) - 0.62) / 0.2, 0, 1) * (ndimage.maximum_filter(mask, 7) > 0.5)
    return np.maximum(mask, core)


def soft(mask):
    return ndimage.gaussian_filter(mask.astype(np.float64), 0.7)


def save_light(mask, ids, name, out):
    """Half size. The number reaches a few pixels beyond its window: the soft rim must find it as well."""
    h, w = mask.shape
    small = np.asarray(Image.fromarray((np.clip(mask, 0, 1) * 255).astype(np.uint8), 'L').resize((w // 2, h // 2), Image.BOX))
    small = (small.astype(int) + 8) // 17 * 17
    number = ids[1::2, 1::2][:h // 2, :w // 2]
    for _ in range(3):
        number = np.where(number == 0, ndimage.maximum_filter(number, 3), number)
    number = np.where(ndimage.maximum_filter(small, 5) > 0, number, 0)
    picture = np.dstack([small, number, np.zeros_like(number)]).astype(np.uint8)
    Image.fromarray(picture, 'RGB').save(os.path.join(out, name), lossless=True, quality=100, method=6)


def houses(out):
    parts, facts, x, ids_from = [], {}, 0, 1
    for name in ('house-left', 'house-right'):
        picture = art.bleed(art.load(name))
        part, _ = art.trim(picture, 90)
        ids, found = windows(part, 9, 700, ids_from, clean=9, hot=0.25)
        ids_from += len(found)
        facts[name] = {'box': [x, 0, part.shape[1], part.shape[0]], 'windows': found, 'first': ids_from - len(found)}
        parts.append((x, part, ids))
        x += part.shape[1] + 8
    x += x % 2
    high = max(part.shape[0] for _, part, _ in parts)
    high += high % 2
    sheet, mask, number = np.zeros((high, x, 4)), np.zeros((high, x)), np.zeros((high, x), np.uint8)
    for at, part, ids in parts:
        h, w = part.shape[:2]
        # The interior is part of the light: whoever stands in a lit window is a dark shape in front of it.
        sheet[:h, at:at + w], mask[:h, at:at + w], number[:h, at:at + w] = part, soft(ids > 0), ids
    art.save(sheet, 'houses.webp', out, 86)
    save_light(mask, number, 'houses-light.webp', out)
    return {'houses': [x, high], 'house': facts}


def strips(out):
    rows, y, facts, first = [], 0, {}, 1
    for name, join, least, see in (('town', 3, 9, misty), ('viaduct', 4, 60, amber), ('kerb', 1, 9999, amber)):
        picture = art.bleed(art.load(name))
        solid = np.flatnonzero((picture[..., 3] > 60).any(axis=1))
        picture = picture[solid[0]:solid[-1] + 1]
        colour = art.seamless(picture[..., :3], 60)
        picture = np.dstack([np.clip(colour, 0, 255), picture[..., 3]])
        ids, found = windows(picture, join, least, first, see=see)
        first += len(found)
        wide = picture.shape[1]
        wrap = lambda a: np.concatenate([a[:, -PAD:], a, a[:, :PAD]], axis=1)
        facts[name] = {'box': [PAD, y, wide, picture.shape[0]], 'windows': found, 'first': first - len(found)}
        rows.append((y, wrap(picture), wrap(ids)))
        y += picture.shape[0] + 6
        y += y % 2
    wide = rows[0][1].shape[1]
    sheet, mask, number = np.zeros((y, wide, 4)), np.zeros((y, wide)), np.zeros((y, wide), np.uint8)
    for at, picture, ids in rows:
        h = picture.shape[0]
        sheet[at:at + h], mask[at:at + h], number[at:at + h] = picture, soft(ids > 0), ids
    art.save(sheet, 'strips.webp', out, 86)
    save_light(mask, number, 'strips-light.webp', out)
    return {'strips': [wide, y], 'strip': facts}


def figures(out):
    items = {}
    for name, (columns, rows, size, names) in FIGURES.items():
        parts = [art.trim(part, 60)[0] for part in art.cells(name, columns, rows)]
        factor = size if size < 3 else size / max(part.shape[0] for part in parts)
        items.update({key: art.scaled(part, factor) for key, part in zip(names, parts)})
    for name, factor in SINGLE.items():
        items[name] = art.scaled(art.trim(art.bleed(art.load(name)))[0], factor)
    items.update({key: value for key, value in art.shapes().items() if key != 'cloth'})
    atlas, places = art.pack(items, 2048)
    if atlas.shape[0] % 2:
        atlas = np.concatenate([atlas, np.zeros((1, 2048, 4))])
    mask, number, facts = np.zeros(atlas.shape[:2]), np.zeros(atlas.shape[:2], np.uint8), {}
    first = 1
    for key, (x, y, w, h) in places.items():
        part = atlas[y:y + h, x:x + w]
        if key in ('glow', 'line') or key.startswith(('pigeon', 'lady', 'sir')):
            continue
        if key == 'tower':
            ids, found = windows(part, 5, 40, first)
            facts[key] = {'windows': found, 'first': first}
            first += len(found)
            number[y:y + h, x:x + w] = ids
            glow = ids > 0
        elif key in ('train', 'ropes', 'airship', 'lamp', 'drone', 'boat', 'scooter'):
            ids, found = windows(part, 5, 30, clean=2, hot=0.22)
            facts[key] = {'windows': found, 'first': 0}          # all of them hang on the power of their sprite
            glow = (ids > 0) & (np.mgrid[0:h, 0:w][1] > (w * 0.8 if key == 'scooter' else 0))     # the rider's face is no lamp
        elif key.startswith('sign'):
            glow = lamp(part)
        elif key == 'gopher-type':                               # only the little screen, not the raincoat
            glow = ndimage.binary_dilation(np.clip((part[..., 1] - part[..., 2] - 44) / 30, 0, 1) * (part[..., 1] > part[..., 0] + 16) * (np.mgrid[0:h, 0:w][1] > w * 0.68) > 0.5, iterations=1)
        else:
            continue
        mask[y:y + h, x:x + w] = soft(glow)
    art.save(atlas, 'atlas.webp', out, 86)
    save_light(mask, number, 'atlas-light.webp', out)
    return {'atlas': [atlas.shape[1], atlas.shape[0]], 'sprites': {key: list(places[key]) for key in sorted(places)}, 'lit': facts}


def sky(out):
    art.save(art.seamless(art.load('sky')[..., :3]), 'sky.webp', out, 82)
    return {}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'ui', 'img', 'black-matrix')
    os.makedirs(out, exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        world = {key: value for part in [pool.submit(job, out) for job in (houses, strips, figures, sky)] for key, value in part.result().items()}
    with open(os.path.join(out, 'world.json'), 'w', encoding='utf-8', newline='\n') as file:
        json.dump({key: world[key] for key in sorted(world)}, file, separators=(',', ':'))
        file.write('\n')
    for name in sorted(os.listdir(out)):
        print(name, os.path.getsize(os.path.join(out, name)))


if __name__ == '__main__':
    main()
