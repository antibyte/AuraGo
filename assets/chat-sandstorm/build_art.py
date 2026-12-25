"""Builds the pictures of the Sandstorm chat theme from the painted sheets.

python -I build_art.py [output directory] [strips | figures]

Reads only sheets/ next to this file (needs numpy and Pillow) and writes
  dune-*.webp   five opaque strips that repeat sideways; their crest line lives in world.json, not in an alpha channel
  sky.webp      brush-stroke clouds, repeats sideways
  storm.webp    the wall of dust, with alpha
  ship.webp     the sand ship, with alpha
  atlas.webp    every other figure and thing, with alpha
  world.json    crest lines, colour ramps of the painted sand and the places of all sprites in the atlas
"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SHEETS = os.path.join(HERE, 'sheets')
WEIGHT = np.array([0.299, 0.587, 0.114])


def load(name):
    """Painting as float RGBA; the faint fog around drawings is removed, colours reach a little under the edge."""
    path = os.path.join(SHEETS, name + '.webp')
    picture = np.asarray(Image.open(path).convert('RGBA')).astype(np.float64)
    alpha = np.clip((picture[..., 3] - 56) / (232 - 56), 0, 1)
    picture[..., 3] = alpha * 255
    return picture


def bleed(picture, reach=5):
    """Spreads the colour of the solid pixels outwards so that filtering never finds a dark or white rim."""
    colour, alpha = picture[..., :3], picture[..., 3]
    solid = (alpha > 200).astype(np.float64)
    layers = [np.clip(colour[..., c] * solid, 0, 255) for c in range(3)] + [solid * 255]
    soft = [np.asarray(Image.fromarray(layer.astype(np.uint8), 'L').filter(ImageFilter.GaussianBlur(reach))).astype(np.float64) for layer in layers]
    weight = soft[3] / 255
    mean = colour[solid > 0].mean(axis=0) if solid.any() else np.zeros(3)
    spread = np.dstack([np.where(weight > 0.02, soft[c] / np.maximum(weight, 0.02), mean[c]) for c in range(3)])
    keep = np.where(solid > 0, 1, alpha / 255 * 0.35)[..., None]
    out = picture.copy()
    out[..., :3] = np.clip(spread * (1 - keep) + colour * keep, 0, 255)
    return out


def save(array, name, out, quality):
    mode = 'RGBA' if array.shape[2] == 4 else 'RGB'
    Image.fromarray(np.clip(array + 0.5, 0, 255).astype(np.uint8), mode).save(os.path.join(out, name), quality=quality, method=6, exact=True)


def blur(values, radius, axis):
    """Box blur with a repeating border, twice."""
    size = radius * 2 + 1
    for _ in range(2):
        padded = np.concatenate([np.take(values, range(-radius - 1, 0), axis), values, np.take(values, range(radius), axis)], axis)
        run = np.cumsum(padded, axis)
        values = (np.take(run, range(size, run.shape[axis]), axis) - np.take(run, range(0, run.shape[axis] - size), axis)) / size
    return values


def seamless(picture, reach=150):
    """The paintings already run on from their right to their left edge; the last small step between both is levelled."""
    width = picture.shape[1]
    step = picture[:, :3].mean(axis=1) - picture[:, -3:].mean(axis=1)
    kernel = np.ones(9) / 9
    step = np.stack([np.convolve(np.pad(step[:, c], 4, mode='edge'), kernel, mode='valid') for c in range(step.shape[1])], axis=1)
    at = np.arange(width)
    weight = np.where(at < width / 2, -0.5 * np.exp(-at / reach), 0.5 * np.exp(-(width - 1 - at) / reach))
    return picture + step[:, None, :] * weight[None, :, None]


def dune(name, below, samples=512):
    """An opaque strip whose surface is flat on top: the painted sand follows its crest line, which is stored apart."""
    picture = load(name)
    height, width = picture.shape[:2]
    crest = np.argmax(picture[..., 3] > 128, axis=0).astype(np.float64)
    # Straighten: every column starts at its own crest, a few pixels below the painted edge.
    crest = blur(crest[None, :], 4, 1)[0]
    rows = np.arange(below)[:, None] + np.clip(crest + 4, 0, height - 1)[None, :]
    low = np.clip(np.floor(rows).astype(int), 0, height - 2)
    part = np.clip(rows - low, 0, 1)[..., None]
    columns = np.arange(width)[None, :].repeat(below, 0)
    colour = picture[..., :3]
    strip = seamless(colour[low, columns] * (1 - part) + colour[low + 1, columns] * part)
    # Dark sand is stored brighter: its few tones would not survive the compression. The scene colours it by its place in the ramp anyway.
    strip *= max(1.0, 236 / np.percentile(strip, 99.7))
    strip = np.clip(strip, 0, 255)
    line = seamless(crest[None, :, None], 260)[0, :, 0]
    top = line.min()
    line = np.interp(np.arange(samples) * width / samples, np.arange(width + 1), np.append(line, line[0])) - top
    light = strip @ WEIGHT
    marks = np.percentile(light, [2, 35, 70, 98.5])
    if name == 'dune_front':                # nearly one tone: its few steps are not to be pulled apart to the whole ramp
        marks = np.linspace(marks[0] - 34, marks[3] + 8, 4)
    native = []
    for mark in marks:
        near = np.abs(light - mark) < 5
        tone = strip[near].mean(axis=0) if near.any() else strip.mean(axis=(0, 1)) * mark / light.mean()
        native.append([int(v) for v in np.round(tone)])
    return strip, {'size': [width, below], 'crest': [round(float(v), 1) for v in line], 'light': [round(float(v) / 255, 3) for v in marks], 'native': native}


def cells(name, columns, rows):
    """The drawings of a sheet, found as the solid pixels of each grid cell."""
    picture = load(name)
    height, width = picture.shape[:2]
    solid = picture[..., 3] > 90
    # A drawing may lean over the line between two cells: cut where fewest pixels are in the way.
    def cuts(count, size, profile):
        lines = [0]
        for i in range(1, count):
            middle, reach = size * i // count, size // count // 5
            window = profile[middle - reach:middle + reach]
            best = np.flatnonzero(window == window.min())
            lines.append(middle - reach + int(best[np.argmin(np.abs(best - reach))]))
        return lines + [size]
    ys = cuts(rows, height, solid.sum(axis=1))
    for r in range(rows):
        band = solid[ys[r]:ys[r + 1]]
        xs = cuts(columns, width, band.sum(axis=0))
        for c in range(columns):
            part = picture[ys[r]:ys[r + 1], xs[c]:xs[c + 1]]
            yield bleed(part)


def trim(part, limit=40):
    solid = part[..., 3] > limit
    ys, xs = np.flatnonzero(solid.any(axis=1)), np.flatnonzero(solid.any(axis=0))
    return part[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1], (int(xs[0]), int(ys[0]))


def scaled(part, factor):
    size = (max(1, round(part.shape[1] * factor)), max(1, round(part.shape[0] * factor)))
    premultiplied = part.copy()
    premultiplied[..., :3] *= premultiplied[..., 3:4] / 255
    layers = [np.asarray(Image.fromarray(premultiplied[..., c].astype(np.float32), 'F').resize(size, Image.LANCZOS)).astype(np.float64) for c in range(4)]
    colour = [np.asarray(Image.fromarray(part[..., c].astype(np.float32), 'F').resize(size, Image.LANCZOS)).astype(np.float64) for c in range(3)]
    alpha = np.clip(layers[3], 0, 255)
    safe = np.maximum(alpha, 1) / 255
    out = np.zeros((size[1], size[0], 4))
    for c in range(3):
        out[..., c] = np.where(alpha > 12, np.clip(layers[c] / safe, 0, 255), colour[c])
    out[..., 3] = alpha
    return out


def strip_of(name, columns, rows, height):
    """Frames of one figure, all at the same scale: the tallest one gets the given height."""
    parts = [trim(part, 60)[0] for part in cells(name, columns, rows)]
    factor = height / max(part.shape[0] for part in parts)
    return [scaled(part, factor) for part in parts]


def shapes():
    """Three plain shapes that light, bolts and pennants are made of."""
    y, x = np.mgrid[0:128, 0:128]
    far = np.hypot(x - 63.5, y - 63.5) / 63.5
    glow = np.clip(1 - far, 0, 1) ** 2.2
    line_y = np.abs(np.arange(32) - 15.5) / 15.5
    line = np.repeat((np.clip(1 - line_y, 0, 1) ** 2.4)[:, None], 64, 1)
    rng = np.random.default_rng(7)
    grain = blur(rng.normal(0, 1, (64, 256)), 9, 1)
    grain = blur(grain, 1, 0)
    grain = (grain - grain.min()) / (grain.max() - grain.min())
    edge = np.clip((31.5 - np.abs(np.arange(64) - 31.5)) / 2.5, 0, 1)[:, None]
    cloth = np.dstack([np.repeat((150 + 100 * grain)[..., None], 3, 2), 255 * edge.repeat(256, 1)])
    white = lambda a: np.dstack([np.full(a.shape + (3,), 255.0), a * 255])
    return {'glow': white(glow), 'line': white(line), 'cloth': cloth}


def pack(items, width):
    """Shelves, tallest first."""
    order = sorted(items, key=lambda key: (-items[key].shape[0], key))
    x = y = shelf = 0
    pad, places = 4, {}
    for key in order:
        h, w = items[key].shape[:2]
        if x + w + pad > width:
            x, y, shelf = 0, y + shelf + pad, 0
        places[key] = (x, y, w, h)
        x += w + pad
        shelf = max(shelf, h)
    height = y + shelf
    atlas = np.zeros((height, width, 4))
    for key, (px, py, w, h) in places.items():
        atlas[py:py + h, px:px + w] = items[key]
    return atlas, places


def strips(out):
    facts = {'layers': {}}
    for name, below in (('far', 300), ('mid', 330), ('near', 400), ('track', 460), ('front', 380)):
        strip, facts['layers'][name] = dune('dune_' + name, below)
        save(strip, f'dune-{name}.webp', out, 93)
    save(seamless(load('sky')[..., :3]), 'sky.webp', out, 82)
    return facts


def figures(out):
    storm, _ = trim(bleed(load('storm'), 9))
    save(storm, 'storm.webp', out, 82)
    ship, origin = trim(bleed(load('ship')))
    save(ship, 'ship.webp', out, 88)
    items, frames = {}, {}
    for name, columns, rows, height in (('gopher', 4, 2, 190), ('falcon', 4, 2, 150), ('camel', 4, 2, 130), ('skipper', 3, 2, 170), ('dust', 4, 2, 250)):
        parts = strip_of(name, columns, rows, height)
        frames[name] = len(parts)
        items.update({f'{name}-{i}': part for i, part in enumerate(parts)})
    for name, columns, rows, factor in (('ruins', 3, 2, 0.86), ('places', 3, 2, 0.9), ('small', 4, 3, 0.56), ('fleet', 2, 2, 0.42)):
        for i, part in enumerate(cells(name, columns, rows)):
            items[f'{name}-{i}'] = scaled(trim(part)[0], factor)
        frames[name] = columns * rows
    whale, _ = trim(bleed(load('whale')))
    items['whale'] = scaled(whale, 0.5)
    items.update(shapes())
    atlas, places = pack(items, 2048)
    save(atlas, 'atlas.webp', out, 86)
    return {'ship': {'size': [ship.shape[1], ship.shape[0]], 'origin': list(origin)}, 'frames': frames,
            'atlas': [atlas.shape[1], atlas.shape[0]], 'sprites': {key: list(places[key]) for key in sorted(places)}}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'ui', 'img', 'sandstorm')
    parts = {'strips': strips, 'figures': figures}
    os.makedirs(out, exist_ok=True)
    path, world = os.path.join(out, 'world.json'), {}
    wanted = sys.argv[2:] or list(parts)
    facts = [parts[name](out) for name in wanted]
    if len(wanted) < len(parts) and os.path.exists(path):
        with open(path, encoding='utf-8') as file:
            world = json.load(file)
    for fact in facts:
        world.update(fact)
    with open(path, 'w', encoding='utf-8', newline='\n') as file:
        json.dump({key: world[key] for key in sorted(world)}, file, separators=(',', ':'))
        file.write('\n')
    for name in sorted(os.listdir(out)):
        print(name, os.path.getsize(os.path.join(out, name)))


if __name__ == '__main__':
    main()
