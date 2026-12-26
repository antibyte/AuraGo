"""Builds the pictures of the Papyrus chat theme from the painted sheets.

python -I build_art.py [output directory]

Reads only sheets/ next to this file (needs numpy and Pillow) and writes
  sheet.webp   the blank papyrus, repeats in both directions
  leaf.webp    the same papyrus bleached, small: the ground of messages and menus
  mark.webp    the sign of the theme: scribe and sun
  atlas.webp   every figure and thing, with alpha
  world.json   the places of all sprites, and where the back of the sky goddess was cut
"""
import importlib.util
import json
import os
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('sandstorm_art', os.path.join(HERE, '..', 'chat-sandstorm', 'build_art.py'))
art = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(art)
art.SHEETS = os.path.join(HERE, 'sheets')
WEIGHT = art.WEIGHT

# sheet: (columns, rows, scale, names). A name of None skips the cell. All cells of a sheet share one scale.
SHEETS = {
    'scribe': (4, 2, 1.0, ['scribe-body', 'scribe-arm', 'head-calm', 'head-blink', 'head-laugh', 'head-fright', 'head-sleep', 'head-look']),
    'desk': (2, 2, 0.70, ['desk', 'scrolls', 'jar', 'palette']),
    'cat': (4, 2, 0.62, ['cat-sit', 'cat-tail', 'cat-lick', 'cat-sleep', 'cat-walk-0', 'cat-walk-1', 'cat-fright', 'cat-stretch']),
    'bearers': (5, 2, 0.70, ['falcon', 'puss', 'baboon', 'thoth', 'jackal', 'falcon-leg', 'puss-leg', 'baboon-leg', 'thoth-leg', 'jackal-leg']),
    'objects': (4, 3, 0.46, [f'gift-{i}' for i in range(12)]),
    'tools': (4, 2, 0.60, ['pen', 'pot', 'pot-spilt', 'lamp', 'flame', 'seal', 'stamp', None]),
    'boats': (2, 2, 0.56, [f'boat-{i}' for i in range(4)]),
    'sunboat': (1, 1, 0.42, ['sunboat']),
    'moonboat': (1, 1, 0.38, ['moonboat']),
    'discs': (2, 2, 0.62, ['sun', 'moon', 'winged', 'scarab']),
    'thicket': (8, 1, 0.70, [f'stalk-{i}' for i in range(8)]),
    'plants': (4, 2, 0.70, ['palm-0', 'palm-1', 'grass', 'reeds', 'lotus-2', 'lotus-1', 'lotus-0', 'pads']),
    'river': (4, 3, 0.62, ['hippo', 'hippo-yawn', 'hippo-sleep', 'hippo-peek', 'crocodile', 'crocodile-open', 'fish-0', 'fish-1', 'fish-2', 'duck', 'frog', 'egret']),
    'ibis': (4, 2, 0.46, [f'ibis-{i}' for i in range(8)]),
    'birds': (4, 2, 0.60, ['wader-0', 'wader-1', 'heron-0', 'heron-1', 'hoopoe', 'hawk', 'dragonfly', 'owl']),
    'places': (2, 2, 0.62, ['pyramids', 'temple', 'sphinx', 'obelisks']),
}
# Drawings of plain ink: only their shape is kept, the scene chooses the colour.
INK = {
    'glyphs1': (4, 4, 0.40, ['a', 'b', 'd', 'aa', 'i', 'f', 'g', 'h', 'hh', 'j', 'k', 'l', 'm', 'n', 'o', 'p']),
    'glyphs2': (4, 4, 0.40, ['q', 'r', 's', 't', 'u', 'z', 'sh', 'tj', 'kh', 'eye', 'ankh', 'sun', 'man', 'scroll', 'house', 'star']),
    'blots': (2, 2, 0.36, ['blot-0', 'blot-1', 'blot-2', 'blot-3']),
}
SIDE, OVER = 1024, 220


def papyrus():
    """The blank sheet as a tile: its ends run into each other and no corner is brighter than another."""
    picture = art.load('sheet')[..., :3]
    for axis in (0, 1):
        ramp = np.sin(np.linspace(0, np.pi / 2, OVER)) ** 2
        ramp = ramp[:, None, None] if axis == 0 else ramp[None, :, None]
        take = lambda a, b: picture[a:b] if axis == 0 else picture[:, a:b]
        joint = take(0, OVER) * ramp + take(SIDE, SIDE + OVER) * (1 - ramp)
        picture = np.concatenate([joint, take(OVER, SIDE)], axis)
    wide = art.blur(art.blur(picture, 150, 0), 150, 1)
    return np.clip(picture + (wide.mean(axis=(0, 1)) - wide) * 0.8, 0, 255)


def leaf(tile):
    """Fresh, light papyrus for everything that carries text: the same fibres with little contrast."""
    small = np.asarray(Image.fromarray(tile.astype(np.uint8), 'RGB').resize((512, 512), Image.LANCZOS)).astype(np.float64)
    fibre = small - small.mean(axis=(0, 1))
    return np.clip(np.array([250.0, 240.0, 216.0]) + fibre * np.array([0.26, 0.28, 0.30]) , 0, 255)


def ink(part):
    """Keeps the shape: how much black covers each pixel."""
    dark = np.clip((190 - part[..., :3] @ WEIGHT) / 130, 0, 1)
    out = np.full_like(part, 255.0)
    out[..., 3] = part[..., 3] * dark
    return out


def alone(sign):
    """Drops specks of a neighbour above or below: only the rows of the sign itself stay."""
    full = np.concatenate([[False], (sign[..., 3] > 60).any(axis=1), [False]])
    edge = np.flatnonzero(full[1:] != full[:-1])
    runs = [[a, b] for a, b in zip(edge[::2], edge[1::2])]
    joined = [runs[0]]
    for a, b in runs[1:]:
        if a - joined[-1][1] < 6:
            joined[-1][1] = b
        else:
            joined.append([a, b])
    a, b = max(joined, key=lambda run: sign[run[0]:run[1], :, 3].sum())
    return art.trim(sign[a:b], 60)[0]


def star():
    """A small painted star with five points and a dark outline."""
    size, big = 72, 288
    y, x = np.mgrid[0:big, 0:big] / big * 2 - 1
    turn, far = np.arctan2(x, -y - 0.03), np.hypot(x, y + 0.03)
    part = np.abs((turn / (2 * np.pi / 5) + 0.5) % 1 - 0.5) * 2 * np.pi / 5
    # Distance to the edge that runs from a point of the star to the notch beside it.
    outer, inner = 0.90, 0.30
    notch = np.array([inner * np.cos(np.pi / 5), inner * np.sin(np.pi / 5)]) - np.array([outer, 0])
    side = np.array([-notch[1], notch[0]]) / np.hypot(*notch)
    edge = -((far * np.cos(part) - outer) * side[0] + far * np.sin(part) * side[1])
    edge = edge if edge[big // 2, big // 2] > 0 else -edge
    body = np.clip(edge / 0.02 + 0.5, 0, 1)
    gold = np.clip((edge - 0.045) / 0.02, 0, 1)[..., None]
    colour = np.array([242.0, 190.0, 62.0]) * gold + np.array([70.0, 40.0, 16.0]) * (1 - gold)
    return art.scaled(np.dstack([colour, body * 255]), size / big)


def cartouche():
    """The ring of rope around a royal name: gold leaf with a dark outline and a knot bar at its foot."""
    wide, high, line = 132, 330, 6
    y, x = np.mgrid[0:high + 22, 0:wide].astype(np.float64)
    cx, r = (wide - 1) / 2, wide / 2 - 2
    away = np.hypot(x - cx, y - np.clip(y, r + 2, high - r - 2))
    ring = np.clip(r - away + 0.5, 0, 1)
    band = np.clip(r - line - away + 0.5, 0, 1)            # inside the outer outline
    hollow = np.clip(r - 15 - away + 0.5, 0, 1)            # inside the gold rope
    page = np.clip(r - 15 - 4 - away + 0.5, 0, 1)
    bar = (np.abs(y - high - 9) < 11) * np.clip(r - np.abs(x - cx) + 0.5, 0, 1)
    core = (np.abs(y - high - 9) < 6) * np.clip(r - 5 - np.abs(x - cx) + 0.5, 0, 1)
    dark, gold, cream = np.array([60.0, 34.0, 14.0]), np.array([240.0, 186.0, 58.0]), np.array([247.0, 224.0, 170.0])
    colour = np.broadcast_to(dark, y.shape + (3,)).copy()
    for cover, tone in ((band, gold), (hollow, dark), (page, cream), (core, gold)):
        colour = colour * (1 - cover[..., None]) + tone * cover[..., None]
    return np.dstack([colour, np.maximum(ring, bar) * 255])


def mark(items):
    """The sign of the theme: the scribe in front of the sun, in a ring of lapis between two gold lines."""
    size = 384
    y, x = np.mgrid[0:size, 0:size].astype(np.float64)
    far = np.hypot(x - size / 2 + 0.5, y - size / 2 + 0.5)
    disc = lambda r: np.clip(r - far + 0.5, 0, 1)[..., None]
    sun = np.asarray(Image.fromarray(np.clip(items['sun'], 0, 255).astype(np.uint8), 'RGBA').resize((430, 430), Image.LANCZOS))[23:407, 23:407, :3].astype(np.float64)
    colour = np.broadcast_to(np.array([58.0, 32.0, 12.0]), (size, size, 3)).copy()
    for radius, tone in ((186, [233.0, 180.0, 70.0]), (177, [58.0, 32.0, 12.0]), (173, [32.0, 66.0, 138.0]), (152, [58.0, 32.0, 12.0]), (148, [233.0, 180.0, 70.0]), (141, [58.0, 32.0, 12.0])):
        colour = colour * (1 - disc(radius)) + np.array(tone) * disc(radius)
    colour = colour * (1 - disc(137)) + (sun * 0.86 + 34) * disc(137)
    head = art.scaled(items['head-calm'], 0.95)
    high, wide = head.shape[:2]
    top, left = 384 - 64 - high, 36
    cover = np.zeros((size, size, 1))
    face = np.zeros((size, size, 3))
    face[top:top + high, left:left + wide] = head[..., :3]
    cover[top:top + high, left:left + wide] = head[..., 3:] / 255
    # The nose may stand over the ring, the neck ends at it.
    cover *= np.maximum(disc(137), (y < 262)[..., None])
    colour = colour * (1 - cover) + face * cover
    return art.scaled(np.dstack([colour, np.maximum(disc(190), cover) * 255]), 0.5)


def goddess(items):
    """Cuts the arch into her feet and legs, a piece of her straight back and her head with the arms."""
    picture = art.trim(art.bleed(art.load('nut')))[0]
    height, width = picture.shape[:2]
    left, right = round(width * NUT[0]), round(width * NUT[1])
    parts = {'nut-legs': picture[:, :left], 'nut-back': picture[:, left:right], 'nut-head': picture[:, right:]}
    for name, part in parts.items():
        rows = np.flatnonzero((part[..., 3] > 40).any(axis=1))
        items[name] = art.scaled(part[:rows[-1] + 1], NUT[2])
    return [round(width * NUT[2]), round(height * NUT[2])]


NUT = (0.30, 0.66, 0.80)


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', '..', 'ui', 'img', 'papyrus')
    os.makedirs(out, exist_ok=True)
    tile = papyrus()
    art.save(tile, 'sheet.webp', out, 84)
    art.save(leaf(tile), 'leaf.webp', out, 82)
    items = {}
    for table, signs in ((SHEETS, False), (INK, True)):
        for sheet, (columns, rows, scale, names) in table.items():
            if not os.path.exists(os.path.join(art.SHEETS, sheet + '.webp')):
                print('missing', sheet)
                continue
            for name, part in zip(names, art.cells(sheet, columns, rows)):
                if name:
                    part = art.scaled(art.trim(part, 60)[0], scale)
                    if not signs:
                        items[name] = part
                    elif '-' in name:
                        items[name] = ink(part)
                    else:
                        items['sign-' + name] = alone(ink(part))
    # The topmost scroll of the pile is also the one the ibis carries.
    pile = items['scrolls']
    items['roll'] = art.trim(pile[:round(pile.shape[0] * 0.308)], 60)[0]
    for spare in ('scrolls', 'jar', 'palette', 'moon', 'blot-3'):       # painted, but without a place in the scene
        items.pop(spare, None)
    world = {}
    if os.path.exists(os.path.join(art.SHEETS, 'nut.webp')):
        world['nut'] = goddess(items)
    items.update({name: shape for name, shape in art.shapes().items() if name != 'cloth'}, star=star(), cartouche=cartouche())
    art.save(mark(items), 'mark.webp', out, 90)
    atlas, places = art.pack(items, 4096)
    art.save(atlas, 'atlas.webp', out, 86)
    world.update({'atlas': [atlas.shape[1], atlas.shape[0]], 'sprites': {key: list(places[key]) for key in sorted(places)}})
    with open(os.path.join(out, 'world.json'), 'w', encoding='utf-8', newline='\n') as file:
        json.dump({key: world[key] for key in sorted(world)}, file, separators=(',', ':'))
        file.write('\n')
    print(world['atlas'], {name: os.path.getsize(os.path.join(out, name)) for name in sorted(os.listdir(out))})


if __name__ == '__main__':
    main()
