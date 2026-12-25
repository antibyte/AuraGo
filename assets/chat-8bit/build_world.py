"""Step 2: small sheets -> the world of the 8-bit theme.

usage: python -I build_world.py [output directory] [world | frame]   (default ui/img/8bit, both)
Writes layers and sprites as indexed PNG with one common palette, world.json with every place in them, and the
picture sheets of the chat frame (icons, portraits) as lossless WebP, each art pixel four pixels wide.

Palette places: 0 clear | 1..GENERAL painting | then FALL (falling water), LAKE (still water), GLOW (lit windows and lamps).
The page recolours by place, so windows stay warm at night and water can move.
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from pixelgrid import Image, despeckle, kmeans, nearest, np, oklab  # noqa: E402

OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parents[1] / 'ui' / 'img' / '8bit'
GENERAL, FALL, LAKE, GLOW = 88, 10, 12, 8
OWN = 8
# While the picture is put together the alpha value says what a pixel is
PLAIN, IS_FALL, IS_LAKE, IS_GLOW = 255, 254, 253, 252


def sheet(name):
    return np.asarray(Image.open(HERE / 'sheets' / f'{name}.png').convert('RGBA')).copy()


def cells(name, columns, rows):
    """Sprites of a sheet, each trimmed, with the height of its feet above the cell floor kept for frames of one figure."""
    a = sheet(name)
    h, w = a.shape[0] // rows, a.shape[1] // columns
    out = []
    for i in range(columns * rows):
        c = a[i // columns * h:(i // columns + 1) * h, i % columns * w:(i % columns + 1) * w]
        solid = c[..., 3] > 0
        ys, xs = np.flatnonzero(solid.any(1)), np.flatnonzero(solid.any(0))
        out.append(c[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1])
    return out


BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]])


# ── Landscapes ────────────────────────────────────────────────────────────────
def ridge(a, x0, x1):
    solid = a[:, x0:x1, 3] > 0
    return int(np.median(np.where(solid.any(0), solid.argmax(0), a.shape[0])))


def shifted(a, top, height):
    """Moves a landscape so that its row 0 lies at top; below its last row the wood sinks into the dark, dithered."""
    out = np.zeros((height, a.shape[1], 4), np.uint8)
    n, night = len(a), (4, 30, 56, PLAIN)
    for y in range(max(0, top), height):
        out[y] = a[min(y - top, n - 1)]
        depth = (y - top - (n - 12)) / 14
        if depth > 0:
            x = np.arange(a.shape[1])
            out[y, BAYER[y % 4, x % 4] < depth * 16] = night
    return out


def seam(left, right, overlap):
    """Joins two landscapes along the path on which they look most alike, so that no straight cut is visible."""
    a, b = left[:, -overlap:], right[:, :overlap]
    lab = [oklab(p[..., :3]) for p in (a, b)]
    cost = np.linalg.norm(lab[0] - lab[1], axis=-1) + .6 * ((a[..., 3] > 0) != (b[..., 3] > 0))
    total, back = cost.copy(), np.zeros(cost.shape, int)
    for y in range(1, len(cost)):
        p = np.pad(total[y - 1], 2, constant_values=1e9)
        near = np.stack([p[i:i + overlap] for i in range(5)])
        back[y] = near.argmin(0) - 2
        total[y] += near.min(0)
    x = int(total[-1].argmin())
    joint = a.copy()
    for y in range(len(cost) - 1, -1, -1):
        joint[y, x:] = b[y, x:]
        x = int(np.clip(x + back[y, x], 0, overlap - 1))
    return np.concatenate([left[:, :-overlap], joint, right[:, overlap:]], 1)


def loop(pieces, overlap):
    whole = pieces[0]
    for piece in pieces[1:]:
        whole = seam(whole, piece, overlap)
    # The end runs into the beginning: join a copy of the start and cut both sides at the same place
    closed = seam(whole, whole[:, :overlap * 2], overlap)
    return np.concatenate([closed[:, whole.shape[1] - overlap:whole.shape[1]], whole[:, overlap:-overlap]], 1)


def put(a, sprite, x, foot):
    """Stands a sprite with its left edge at x and its last row on foot; wraps round the loop."""
    h, w = sprite.shape[:2]
    for i in range(w):
        column = sprite[:, i]
        ys = np.flatnonzero(column[:, 3])
        rows = foot - h + 1 + ys
        ok = (rows >= 0) & (rows < a.shape[0])
        a[rows[ok], (x + i) % a.shape[1]] = column[ys[ok]]


def far():
    a = sheet('far')
    # A hole of the painting in the lowest range is closed with the colour around it
    hole = a[..., 3] == 0
    hole[:ridge(a, 0, a.shape[1]) + 30] = False
    a[hole] = a[100, 300]
    below = a[95:].copy()
    pale = oklab(below[..., :3])[..., 0] > oklab(a[100, 300, :3])[0] + .05
    below[pale] = a[100, 300]
    a[95:] = below
    a[..., 3] = np.where(a[..., 3] > 0, 255, 0)
    return loop([a], 40)


def hills():
    castle, tower, dome = sheet('hills1'), sheet('hills3'), sheet('hills2')
    dark_windows(castle, 285, 25, 360, 62)
    lit(tower, 85, 14, 115, 62)
    lit(tower, 320, 55, 370, 78)
    lit(dome, 70, 24, 125, 56)
    height, line = 176, 104                                # line: height of the forest edge where two pieces meet
    placed = [shifted(p, line - (ridge(p, 0, 30) + ridge(p, p.shape[1] - 30, p.shape[1])) // 2, height) for p in (castle, tower, dome)]
    return loop(placed, 44)


# ── What glows and what flows ─────────────────────────────────────────────────
def lit(a, x0, y0, x1, y1):
    """Marks the yellow panes inside a window; pale walls and frames beside them stay as they are."""
    part = a[y0:y1, x0:x1]
    r, g, b = (part[..., k].astype(int) for k in range(3))
    part[(part[..., 3] > 0) & (r > 224) & (g > 128) & (g < 252) & ((r - b > .55 * r) | (g > 222) & (r - b > 80)), 3] = IS_GLOW


def dark_windows(a, x0, y0, x1, y1):
    """Small dark openings in a pale wall: black by day, lit at night."""
    part = a[y0:y1, x0:x1]
    light = oklab(part[..., :3])[..., 0]
    dark = (light < .5) & (part[..., 3] > 0)
    for y in range(2, len(part) - 2):
        for x in range(2, part.shape[1] - 2):
            if dark[y, x] and light[y, x - 1] > .72 and light[y, x + 1] > .66 and part[y, x - 1, 3] and part[y, x + 1, 3]:
                part[y, x, 3] = IS_GLOW


def water(a, kind, x0, y0, x1, y1, light=.42):
    part = a[y0:y1, x0:x1]
    r, g, b = (part[..., k].astype(int) for k in range(3))
    tone = oklab(part[..., :3])[..., 0]
    part[(part[..., 3] == PLAIN) & (b >= g) & (b - r > 18) & (tone > light) | (part[..., 3] == PLAIN) & (tone > .9) & (kind == IS_FALL), 3] = kind


def glitter(a, x0, y0, x1, y1):
    """The warm reflections on the water belong to the water."""
    part = a[y0:y1, x0:x1]
    r, b = part[..., 0].astype(int), part[..., 2].astype(int)
    part[(part[..., 3] == PLAIN) & (r > 170) & (r > b), 3] = IS_LAKE


def lake():
    """The lake; the painter copied a part of the model picture behind its right bank, it gives way to forest and sky."""
    a = sheet('village3')
    wood = a[80:124, 186:241].copy()
    keep = np.zeros(a.shape[:2], bool)
    keep[:, :428] = True
    edges = {428: 106, 436: 109, 440: 112, 446: 117, 447: 119, 478: 119, 486: 119, 490: 114, 497: 112, 501: 113, 502: 121, 511: 120, 512: 115, 515: 115, 516: 113, 522: 108,
             528: 106, 536: 107, 541: 111, 546: 114, 549: 119, 552: 120, 558: 113}
    line = np.interp(np.arange(a.shape[1]), list(edges), list(edges.values())).round().astype(int)
    for x in range(428, a.shape[1]):
        keep[line[x]:, x] = True
    new = np.where(keep[..., None], a, 0).astype(np.uint8)
    for x0, piece in ((437, wood), (437 + 55, wood[:, ::-1][:, :22])):
        h, w = piece.shape[:2]
        y0 = 121 - h
        spot = new[y0:y0 + h, x0:x0 + w]
        free = (spot[..., 3] == 0) & (piece[..., 3] > 0)
        spot[free] = piece[free]
    # No water above the new shore
    for box in ((0, 119, 480, 166),):
        water(new, IS_LAKE, *box)
    for box in ((228, 122, 248, 156), (140, 132, 160, 152), (256, 126, 276, 148), (334, 150, 350, 165), (444, 118, 462, 136), (98, 134, 114, 148)):
        glitter(new, *box)
    for box in ((103, 81, 113, 91), (136, 84, 145, 95), (80, 106, 89, 114), (104, 104, 114, 115), (346, 63, 355, 72), (365, 65, 374, 74)):
        lit(new, *box)
    return new


def village():
    height, grass = 224, 124                              # the crown of the big tree needs twelve rows above its sheet's grass
    one, two = sheet('village1'), sheet('village2')
    water(one, IS_FALL, 194, 62, 228, 109)
    water(one, IS_LAKE, 150, 109, 240, 130, .36)
    glitter(one, 190, 109, 226, 128)
    for box in ((101, 60, 111, 66), (116, 60, 121, 66), (147, 47, 156, 54), (164, 55, 172, 62), (262, 58, 272, 63), (277, 59, 283, 64), (299, 41, 304, 47), (322, 44, 326, 49),
                (315, 54, 321, 61), (322, 54, 328, 61), (344, 60, 353, 66), (358, 60, 364, 66)):
        lit(one, *box)
    for box in ((90, 70, 94, 74), (106, 79, 111, 84), (117, 79, 123, 85)):
        lit(two, *box)
    return loop([shifted(one, grass - 67, height), shifted(two, grass - 79, height), shifted(lake(), grass - 122, height)], 26)


# ── Near wood and ground ──────────────────────────────────────────────────────
def turn(a, degrees, size):
    """A sprite turned about its middle, picked from eight times enlarged pixels so that the edges stay clean."""
    n = a.shape[0]
    c = (np.arange(size * 5) + .5) / 5 - size / 2
    y, x = np.meshgrid(c, c, indexing='ij')
    k, t = n / size, np.radians(degrees)
    u = ((x * np.cos(t) + y * np.sin(t)) * k + n / 2).astype(int)
    v = ((y * np.cos(t) - x * np.sin(t)) * k + n / 2).astype(int)
    ok = (u >= 0) & (u < n) & (v >= 0) & (v < n)
    s = np.where(ok[..., None], a[np.clip(v, 0, n - 1), np.clip(u, 0, n - 1)], 0)
    s = s.reshape(size, 5, size, 5, 4).transpose(0, 2, 1, 3, 4).reshape(size, size, 25, 4).astype(np.float32)
    clear = s[..., 3] == 0
    lab = oklab(s[..., :3])
    cost = np.linalg.norm(lab[:, :, :, None] - lab[:, :, None], axis=-1) * ~clear[:, :, None, :]
    pick = (cost.sum(-1) + clear * 99).argmin(-1)
    out = np.take_along_axis(s, pick[..., None, None], 2)[:, :, 0].astype(np.uint8)
    out[clear.mean(-1) >= .5] = 0
    return out


def square(a):
    n = max(a.shape[:2])
    out = np.zeros((n, n, 4), np.uint8)
    y, x = (n - a.shape[0]) // 2, (n - a.shape[1]) // 2
    out[y:y + a.shape[0], x:x + a.shape[1]] = a
    return out


def near(trees, props):
    a = np.zeros((132, 1180, 4), np.uint8)
    foot = 131
    fern, bush, low = props[14], props[5], props[6]
    for x, k in ((6, 3), (70, 0), (118, 1), (330, 2), (398, 0), (640, 5), (668, 4), (742, 1), (905, 0), (936, 3), (1000, 1), (1108, 0)):
        put(a, trees[k], x, foot)
    for x, one in ((58, bush), (104, fern), (166, low), (312, low), (386, bush), (432, fern), (628, low), (726, fern), (790, bush), (890, fern), (990, bush), (1052, low), (1098, fern), (1150, bush)):
        put(a, one, x, foot)
    return a


def ground():
    a = sheet('ground')
    first = np.flatnonzero((a[..., 3] > 0).any(1))[0]
    return loop([a[first:]], 30)


# ── Small things drawn by hand ────────────────────────────────────────────────
INK = {'.': None, 'o': (20, 18, 46), 'l': (255, 246, 196), 'y': (255, 214, 64), 'g': (246, 170, 38), 'd': (196, 110, 28), 'w': (255, 252, 240), 'c': (226, 214, 214), 'm': (178, 164, 186),
       'r': (232, 48, 66), 'p': (255, 138, 142), 'k': (150, 24, 58), 'b': (120, 214, 255), 'n': (52, 214, 196)}
DRAWN = {
    'coin0': ['...oooo...', '..oyyyyo..', '.oylllygo.', 'oylyyyygdo', 'oylyllygdo', 'oylyllygdo', 'oylyllygdo', 'oylyllygdo', 'oyyyyyygdo', '.oygggddo.', '..odddho..'.replace('h', 'd'), '...oooo...'],
    'coin1': ['...ooo....', '..oylgo...', '.oyllygo..', '.oylyygo..', '.oylyygdo.', '.oylyygdo.', '.oylyygdo.', '.oylyygdo.', '.oyyyygo..', '.ogyygdo..', '..ogddo...', '...ooo....'],
    'coin2': ['....oo....', '...oyyo...', '...olyo...', '...olyo...', '...olgo...', '...olgo...', '...olgo...', '...olgo...', '...oygo...', '...ogdo...', '...oddo...', '....oo....'],
    'spark0': ['.....', '..l..', '.lwl.', '..l..', '.....'], 'spark1': ['..l..', '..w..', 'lwwwl', '..w..', '..l..'], 'spark2': ['l...l', '.....', '..y..', '.....', 'l...l'],
    'puff0': ['..ww..', '.wwwc.', 'wwwwcc', '.wccm.'], 'puff1': ['..wwc...', '.wwwwcc.', 'wwwwwccm', 'wwwwcccm', '.cwccmm.'], 'puff2': ['.wc..wc.', 'wcc.wccm', '..m...m.', '.c...c..'],
    'fish': ['...ooo..o', '.oobbbooo', 'obwbbbbo.', '.oowwwooo', '...ooo..o'],
    'z': ['www', '..w', '.w.', 'www'],
    'heart': ['.oo.oo.', 'orporro', 'orrrrro', '.orrko.', '..oko..', '...o...'],
    'note': ['..nnnn', '..n..n', '..n..n', '..n..n', 'nnnnnn', 'nn.nn.'],
}


def drawn(rows):
    a = np.zeros((len(rows), max(map(len, rows)), 4), np.uint8)
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if INK[c]:
                a[y, x] = (*INK[c], 255)
    return a


# ── Palette and files ─────────────────────────────────────────────────────────
def common_palette(pictures, own):
    """GENERAL colours for everything painted, OWN of them only for one small figure whose tones nothing else has, and a few for
    water and light; each is a colour that is really there."""
    rng = np.random.default_rng(8)
    groups = {kind: np.concatenate([p[p[..., 3] == kind][:, :3] for p in pictures]) for kind in (PLAIN, IS_FALL, IS_LAKE, IS_GLOW)}
    colours = [np.zeros((1, 3), np.uint8)]
    for kind, count in ((PLAIN, GENERAL), (IS_FALL, FALL), (IS_LAKE, LAKE), (IS_GLOW, GLOW)):
        rgb = np.concatenate([pick[rng.choice(len(pick), min(len(pick), 3000), replace=False)] for pick in (p[p[..., 3] == kind][:, :3] for p in pictures) if len(pick)]) if kind == PLAIN else groups[kind]
        lab = oklab(rgb)
        few = OWN if kind == PLAIN else 0
        centre, group = kmeans(lab if len(lab) < 40000 else lab[rng.choice(len(lab), 40000, replace=False)], count - few)
        near_by = nearest(centre, lab)                      # the real colour closest to each middle, no mixtures
        colours.append(rgb[near_by].astype(np.uint8))
        if few:
            tones = np.unique(own[own[..., 3] > 0][:, :3], axis=0)      # every tone counts once, however small its patch
            lab = oklab(tones)
            colours.append(tones[nearest(kmeans(lab, few)[0], lab)].astype(np.uint8))
    return np.concatenate(colours)


def index(a, palette):
    starts = {PLAIN: (1, GENERAL), IS_FALL: (1 + GENERAL, FALL), IS_LAKE: (1 + GENERAL + FALL, LAKE), IS_GLOW: (1 + GENERAL + FALL + LAKE, GLOW)}
    out = np.zeros(a.shape[:2], np.uint8)
    for kind, (start, count) in starts.items():
        m = a[..., 3] == kind
        out[m] = nearest(oklab(a[m][:, :3]), oklab(palette[start:start + count])) + start
    return out


def save(name, idx, palette):
    im = Image.fromarray(idx, 'P')
    im.putpalette(palette.tobytes())
    im.save(OUT / f'{name}.png', optimize=True, transparency=0)
    return (OUT / f'{name}.png').stat().st_size


def pack(sprites, width=512):
    """Shelves, tallest first."""
    order = sorted(sprites, key=lambda n: (-sprites[n].shape[0], n))
    x = y = tall = 0
    place = {}
    for n in order:
        h, w = sprites[n].shape[:2]
        if x + w > width:
            x, y, tall = 0, y + tall + 1, 0
        place[n] = [x, y, w, h]
        x, tall = x + w + 1, max(tall, h)
    a = np.zeros((y + tall, width, 4), np.uint8)
    for n, (px, py, w, h) in place.items():
        a[py:py + h, px:px + w] = sprites[n]
    return a, place


def runs(idx, start, count):
    """Where a kind of pixel lies: x, y, width, height of the box around it, cut into separate places."""
    m = (idx >= start) & (idx < start + count)
    boxes = []
    columns = np.flatnonzero(m.any(0))
    for part in np.split(columns, np.flatnonzero(np.diff(columns) > 30) + 1) if len(columns) else []:
        x0, x1 = int(part[0]), int(part[-1]) + 1
        rows = np.flatnonzero(m[:, x0:x1].any(1))
        boxes.append([x0, int(rows[0]), x1 - x0, int(rows[-1] - rows[0]) + 1])
    return boxes


def body(a):
    """Column in which the figure stands: the middle of its turquoise head and body, not of its scarf."""
    r, g, b = (a[..., k].astype(int) for k in range(3))
    m = (a[..., 3] > 0) & (g > 130) & (b > 130) & (r < 130)
    return int(np.median(np.flatnonzero(m.any(0))))


ICONS = """home chat globe board map gear mic radio clip tools plane broom quests bell smile stop plus cross sound mute
shield music brain star bulb target jester warning lens page card wand down power nodes disk bin quill key heart
moon sun terminal radar lollipop eclipse wave dune papyrus cube galaxy blocks gamepad gem fire hourglass chest leaf snow cloud""".split()


def frame_pictures():
    """Icons and portraits for the chat frame: every art pixel 4 x 4, so that any display scales them down cleanly."""
    pictures = [c for name in ('icons1', 'icons2', 'icons3') for c in cells(name, 5, 4)]
    size, columns = 34, 10
    rows = -(-len(pictures) // columns)
    a = np.zeros((rows * size, columns * size, 4), np.uint8)
    for i, c in enumerate(pictures):
        h, w = c.shape[:2]
        y, x = i // columns * size + (size - h) // 2, i % columns * size + (size - w) // 2
        a[y:y + h, x:x + w] = c
    faces = [c[1:57, 1:57] for c in cells('portraits', 3, 2)]
    f = np.concatenate([np.pad(c, ((0, 56 - c.shape[0]), (0, 56 - c.shape[1]), (0, 0)), mode='edge') for c in faces], 1)
    for name, picture in (('icons', a), ('faces', f)):
        solid = picture[..., 3] > 0                         # one small palette, flat areas become really flat
        centre, _ = kmeans(oklab(picture[solid][:, :3]), 64)
        rgb = picture[solid][:, :3]
        colours = rgb[nearest(centre, oklab(rgb))]
        clean = np.zeros_like(picture)
        clean[solid] = np.concatenate([colours[nearest(oklab(rgb), oklab(colours))], np.full((solid.sum(), 1), 255, np.uint8)], 1)
        Image.fromarray(clean.repeat(4, 0).repeat(4, 1)).save(OUT / f'{name}.webp', lossless=True, quality=100, method=6)
        print(name, clean.shape[1], 'x', clean.shape[0], (OUT / f'{name}.webp').stat().st_size, 'bytes')
    return {name: i for i, name in enumerate(ICONS)}


def main():
    trees, props = cells('trees', 6, 1), cells('props1', 5, 3)
    lit(props[10], 0, 0, props[10].shape[1], props[10].shape[0])
    sprites, anchors = {}, {}

    def frames(name, parts_, anchor=None):
        for i, p in enumerate(parts_):
            key = name + str(i) if len(parts_) > 1 else name
            sprites[key] = p
            if anchor:
                anchors[key] = anchor(p)
    frames('run', cells('hero_run', 4, 2), body)
    for key, p in zip(('stand', 'blink', 'look', 'wave', 'duck', 'jump', 'fall', 'land', 'cheer', 'dizzy', 'sit', 'sleep'), cells('hero_a', 4, 3)):
        frames(key, [p], body)
    slime = cells('slime', 4, 2)
    for key, p in zip(('rest', 'flat', 'tall', 'squash', 'wonder', 'laugh', 'burst', 'drops'), slime):
        frames('slime-' + key, [p])
    for key, p in zip(('mushroom', 'mushrooms', 'daisies', 'foxglove', 'yellow', 'bush', 'blooms', 'rock', 'stump', 'sign', 'lantern', 'fence', 'barrel', 'crate', 'fern'), props):
        frames(key, [p])
    frames('chest', cells('chest', 4, 1))
    small = cells('critters', 4, 3)
    frames('dove', small[0:4]), frames('bird', small[4:8]), frames('rabbit', small[8:11]), frames('butterfly', small[11:12])
    for key, p in zip(('crystal', 'gem', 'book', 'scroll', 'heart-big', 'star', 'satchel', 'potion'), cells('magic', 4, 3)[4:]):
        frames(key, [p])
    flying = cells('dragon', 3, 2)
    frames('dragon', flying[:4]), frames('balloon', flying[4:5]), frames('moon', flying[5:6])
    frames('cloud', cells('clouds', 2, 4)), frames('island', cells('islands', 3, 1))
    for p in ('island0', 'island1'):
        water(sprites[p], IS_LAKE, 0, 0, sprites[p].shape[1], sprites[p].shape[0] // 2 + 4)
    glitter(sprites['island1'], 24, 20, 62, 44)
    sail = square(cells('sails', 1, 1)[0])
    fire = cells('icons3', 5, 4)[14]
    lit(fire, 0, 0, fire.shape[1], fire.shape[0])
    frames('fire', [fire])
    frames('sails', [turn(sail, k * 11.25, 50) for k in range(8)])
    scene = village()
    # The mill wheel turns on its own: a round piece of the picture, six spokes, so 60 degrees are one step round
    wheel = sheet('village3')[104:138, 135:169].copy()
    c = np.hypot(*(np.mgrid[0:34, 0:34] - 16.5))
    wheel[(c > 15.6) | (wheel[..., 2] > wheel[..., 0]) & (oklab(wheel[..., :3])[..., 0] > .4)] = 0
    frames('wheel', [turn(wheel, k * 10, 34) for k in range(6)])
    for p in sprites:
        if p.startswith('wheel'):
            sprites[p] = sprites[p][:28]
    for name, rows in DRAWN.items():
        frames(name, [drawn(rows)])
    atlas, place = pack(sprites)
    layers = {'far': far(), 'hills': hills(), 'village': scene, 'near': near(trees, props), 'ground': ground()}
    palette = common_palette(list(layers.values()) + [atlas], sheet('slime'))
    world = {'palette': [list(map(int, c)) for c in palette], 'fall': [1 + GENERAL, FALL], 'lake': [1 + GENERAL + FALL, LAKE], 'glow': [1 + GENERAL + FALL + LAKE, GLOW], 'layers': {}, 'sprites': place, 'anchors': anchors}
    total = 0
    for name, a in layers.items():
        idx = index(a, palette)
        keep = idx.copy()
        idx = np.where(idx <= GENERAL, despeckle(idx), keep).astype(np.uint8) if name in ('hills', 'village', 'far') else idx
        total += save(name, idx, palette)
        world['layers'][name] = {'w': idx.shape[1], 'h': idx.shape[0]}
        if name == 'ground':                                # the row on which feet stand: where the bright edge closes
            bright = oklab(palette[idx][..., :3])[..., 0] * (idx > 0) > .78
            world['layers'][name]['surface'] = int(np.flatnonzero(bright.mean(1) > .8)[0])
        if name == 'village':
            world['layers'][name].update(falls=runs(idx, *world['fall']), lakes=runs(idx, *world['lake']))
    total += save('sprites', index(atlas, palette), palette)
    # Where moving parts sit in the loops: hub of the windmill, mill wheel (upper left corner), chimneys, lamp of the lighthouse
    world['places'] = {'sails': [728, 88], 'wheel': [915, 106], 'chimneys': [[315, 84], [507, 100], [893, 66], [1146, 52]], 'lamp': [484, 56]}
    (OUT / 'world.json').write_text(json.dumps(world, separators=(',', ':')), encoding='utf-8')
    print('colours', len(palette), 'layers', {k: (v['w'], v['h']) for k, v in world['layers'].items()}, 'atlas', atlas.shape[:2], round(total / 1024), 'KB')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    if sys.argv[2:] != ['world']:
        frame_pictures()
    if sys.argv[2:] != ['frame']:
        main()
