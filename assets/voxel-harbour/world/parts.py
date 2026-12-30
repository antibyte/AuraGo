"""Building blocks of the harbour city: houses, cathedral, lighthouse, bridge, trees, props."""
import numpy as np
from vox import P, Grid, noise, fbm

WALLS = ['ivory', 'cream', 'cream', 'sand', 'blush', 'ochre', 'white', 'ivory']
SHUT = ['shutT', 'shutT', 'shutG', 'shutB']


def disc(r, r2=None, off=0.):
    n = int(np.ceil(r)) * 2 + 1
    a = np.arange(n) - n // 2 + off
    d = np.hypot(*np.meshgrid(a, a, indexing='ij'))
    return d <= r if r2 is None else (d <= r) & (d > r2)


def cyl(g, x, y, z, r, h, c, r2=None):
    m = disc(r, r2); n = m.shape[0] // 2
    g.stamp((m[:, :, None] * (P[c] if isinstance(c, str) else c)).astype(np.uint8).repeat(int(h), 2), x - n, y - n, z)


def ellipsoid(rx, ry, rz, rng=None, rough=0., cell=3.):
    n = [int(np.ceil(r)) + 1 for r in (rx, ry, rz)]
    ax = [np.arange(-k, k + 1) for k in n]
    X, Y, Z = np.meshgrid(*ax, indexing='ij')
    d = np.sqrt((X / rx) ** 2 + (Y / ry) ** 2 + (Z / rz) ** 2)
    if rng is not None and rough:
        d = d + (noise(d.shape, cell, rng) - .5) * rough * 2
    return d <= 1, n


def dome(g, x, y, z, r, hh=1.1, ribs=12, main='teal', rib='gold'):
    n = int(np.ceil(r)) + 1
    a = np.arange(-n, n + 1)
    X, Y = np.meshgrid(a, a, indexing='ij')
    H = int(np.ceil(r * hh))
    ang = np.arctan2(Y, X) / (2 * np.pi) * ribs
    near = np.abs(ang - np.round(ang)) * 2 * np.pi / ribs
    R = np.hypot(X, Y)
    for k in range(H + 1):
        rr = r * np.sqrt(max(0., 1 - (k / (r * hh)) ** 2))
        m = R <= rr + .25
        lay = np.zeros(m.shape, np.uint8)
        pick = ((X + 2 * Y + 64 + k // 2) % 5 == 0) | (k % 4 == 3)
        lay[m] = P[main + 'B']
        lay[m & pick] = P[main + 'A']
        if ribs:
            lay[m & (near * np.maximum(R, 1) < .75) & (R > rr - 2.2)] = P[rib]
        g.stamp(lay[:, :, None], x - n, y - n, z + k)
    return z + H


def arch(g, x, y, z, w, h, depth, back, frame='trim', lampin=None, along='x'):
    """Round-headed opening cut into a front that faces -y (along x) or +-x (along y)."""
    r = w / 2
    for i in range(w):
        dx = i + .5 - r
        top = int(round(h - r + np.sqrt(max(r * r - dx * dx, 0))))
        if along == 'x':
            g.clear(x + i, y, z, 1, depth, top)
            g.box(x + i, y + depth, z, 1, 1, top, back)
            if frame:
                g.box(x + i, y, z + top, 1, 1, 1, frame)
        else:
            s = 1 if depth > 0 else -1
            for q in range(abs(depth)):
                g.clear(x + s * q, y + i, z, 1, 1, top)
            g.box(x + depth, y + i, z, 1, 1, top, back)
            if frame:
                g.box(x, y + i, z + top, 1, 1, 1, frame)
    if lampin:
        g.set(x + w // 2, y + max(depth - 2, 0), z + h - int(r) - 1, lampin)


def window(g, rng, x, y, z, w, h, side, shut, lit, box=True):
    """side: 'f' faces -y, 'l' faces -x, 'r' faces +x; x, y is the wall cell at the lower corner."""
    glass = lit
    dx, dy = {'f': (1, 0), 'l': (0, 1), 'r': (0, 1)}[side]
    ox, oy = {'f': (0, -1), 'l': (-1, 0), 'r': (1, 0)}[side]
    round_top = h >= 6
    for i in range(w):
        top = h - 1 if round_top and i in (0, w - 1) else h
        for k in range(h):
            px, py = x + dx * i, y + dy * i
            if k < top:
                g.set(px, py, z + k, 0)
                g.set(px - ox, py - oy, z + k, glass if (k != h // 2 or w < 3) and not (w >= 4 and i == w // 2) else 'trim')
            if k == top - 1:
                g.set(px, py, z + k + 1, 'trim')
    for i in range(-1, w + 1):
        g.set(x + dx * i + ox, y + dy * i + oy, z - 1, 'trim')
    if shut:
        for i in (-1, w) if w < 4 else (-2, -1, w, w + 1):
            for k in range(h - (1 if round_top else 0)):
                g.set(x + dx * i + ox, y + dy * i + oy, z + k, shut)
    if box and rng.random() < .34:
        fl = rng.choice(['bouA', 'flowR', 'blosA', 'flowY', 'flowW'])
        for i in range(-1, w + 1):
            g.set(x + dx * i + 2 * ox, y + dy * i + 2 * oy, z - 1, 'wood')
            g.set(x + dx * i + 2 * ox, y + dy * i + 2 * oy, z, fl if rng.random() < .6 else 'leafB')
            if rng.random() < .3:
                g.set(x + dx * i + 2 * ox, y + dy * i + 2 * oy, z + 1, fl)


def roof(g, rng, x, y, z, w, d, kind, col='terra', slope=.55):
    """Tiled roof over w*d with an overhang of 2."""
    if col == 'terra' and rng.random() < .3:
        col = 'clay'
    x -= 2; y -= 2; w += 4; d += 4
    X, Y = np.meshgrid(np.arange(w), np.arange(d), indexing='ij')
    ex, ey = np.minimum(X, w - 1 - X), np.minimum(Y, d - 1 - Y)
    H = {'x': ey, 'y': ex, 'hip': np.minimum(ex, ey)}[kind]
    H = np.floor(H * slope).astype(int)
    a, b, c = P[col + 'A'], P[col + 'B'], P[col + ('D' if col == 'teal' else 'C')]
    run_y = (kind == 'x') | ((kind == 'hip') & (ey <= ex))
    band = np.where(run_y, X, Y) % 3
    r = rng.random((w, d))
    tile = np.where(band == 0, b, np.where(r < .22, c, a)).astype(np.uint8)
    out = np.zeros((w, d, H.max() + 2), np.uint8)
    for i in range(w):
        for j in range(d):
            h = H[i, j]
            out[i, j, max(0, h - 1):h + 1] = tile[i, j]
            if h > 1 and 2 <= i < w - 2 and 2 <= j < d - 2:
                out[i, j, 0:h - 1] = P['cream']
    if kind == 'x':
        out[:, d // 2 - 1:d // 2 + 1, H.max() + 1] = b
    elif kind == 'y':
        out[w // 2 - 1:w // 2 + 1, :, H.max() + 1] = b
    else:
        m = H == H.max(); out[m, H.max() + 1] = b
    g.stamp(out, x, y, z)
    return z + H.max() + 1


def house(g, rng, x, y, z, w, d, floors, wall=None, style=None, shop=False, lamps=None):
    wall = wall or rng.choice(WALLS); shut = rng.choice(SHUT)
    fh = int(rng.integers(10, 13))
    h = floors * fh + 1
    g.box(x, y, z - 12, w, d, h + 12, wall)
    g.box(x - 1, y - 1, z - 12, w + 2, d + 1, 14, 'stoneL')
    for f in range(1, floors):
        g.box(x - 1, y - 1, z + f * fh, w + 2, d + 1, 1, 'trim')
    g.box(x - 1, y - 1, z + h - 1, w + 2, d + 2, 1, 'trim')
    for k in range(0, h - 1):
        if k // 2 % 2 == 0:
            for cx in (x, x + w - 2):
                g.box(cx, y, z + k, 2, 1, 1, 'stoneL')
    n = max(1, (w - 4) // 8)
    pitch = w / n
    arched = rng.random() < .5
    door = int(rng.integers(0, n))
    for f in range(floors):
        zz = z + f * fh + 3
        for i in range(n):
            cx = int(x + pitch * (i + .5))
            lit = 'glassA' if rng.random() < .62 else 'glassB'
            if f == 0:
                if shop:
                    ww = int(min(pitch - 3, 9))
                    arch(g, cx - ww // 2, y - 1, z, ww, 9, 4, 'glassA', 'trim')
                    continue
                if i == door:
                    arch(g, cx - 2, y - 1, z, 5, 8, 2, 'woodD', 'trim')
                    g.box(cx - 3, y - 3, z, 7, 2, 1, 'stoneM')
                    if lamps is not None:
                        g.set(cx + 4, y - 2, z + 7, 'lamp'); g.set(cx + 4, y - 2, z + 8, 'iron')
                    continue
            ww, hh = (4, 6) if arched and pitch >= 8 else (3, 5)
            window(g, rng, cx - ww // 2, y, zz, ww, hh, 'f', shut, lit)
        m = max(1, (d - 3) // 8)
        for i in range(m):
            cy = int(y + d * (i + .5) / m)
            for side, sx in (('l', x), ('r', x + w - 1)):
                window(g, rng, sx, cy - 1, zz, 3, 5, side, shut if rng.random() < .6 else None,
                       'glassA' if rng.random() < .5 else 'glassB')
    if shop:
        c2 = rng.choice(['awnT', 'awnT', 'awnR'])
        for i in range(w - 2):
            for q in range(6):
                col = c2 if (i // 2) % 2 == 0 else 'awnW'
                g.set(x + 1 + i, y - 2 - q, z + 12 - q // 2, col)
            g.set(x + 1 + i, y - 8, z + 9, c2 if (i // 2) % 2 == 0 else 'awnW')
        for i in range(0, w - 4, 4):                       # crates with fruit
            if rng.random() < .8:
                g.box(x + 2 + i, y - 6, z, 3, 3, 2, 'woodL')
                fr = rng.choice(['flowR', 'flowY', 'leafB', 'terraC'])
                g.box(x + 2 + i, y - 6, z + 2, 3, 3, 1, fr)
    if floors > 1 and rng.random() < .55 and w >= 18:      # balcony
        bw = int(rng.integers(8, min(15, w - 4))); bx = x + int(rng.integers(2, max(3, w - bw - 1))); bz = z + (floors - 1) * fh + 1
        g.box(bx, y - 4, bz, bw, 4, 1, 'trim')
        for i in range(bw):
            if i % 2 == 0:
                g.box(bx + i, y - 4, bz + 1, 1, 1, 2, 'trim')
        g.box(bx, y - 4, bz + 3, bw, 1, 1, 'trim')
        for q in (0, bw - 1):
            g.box(bx + q, y - 4, bz, 1, 4, 4, 'trim')
        if rng.random() < .6:
            for i in range(bw):
                if rng.random() < .6:
                    for q in range(int(rng.integers(1, 5))):
                        g.set(bx + i, y - 5, bz + 3 - q, 'bouA' if rng.random() < .65 else 'leafB')
    style = style or rng.choice(['x', 'x', 'hip', 'hip', 'y', 'flat', 'dome'], p=[.24, .14, .22, .08, .12, .14, .06])
    top = z + h
    if style == 'dome':
        r = min(w, d) / 2 - 2
        g.box(x, y, top, w, d, 1, 'trim')
        cyl(g, x + w // 2, y + d // 2, top, r, 4, wall)
        t = dome(g, x + w // 2, y + d // 2, top + 4, r + .6, 1.05, 8)
        g.box(x + w // 2, y + d // 2, t, 1, 1, 4, 'gold')
    elif style == 'flat':
        for i in range(w):
            for yy in (y, y + d - 1):
                g.box(x + i, yy, top, 1, 1, 2 if i % 3 else 3, wall)
        for j in range(d):
            for xx in (x, x + w - 1):
                g.box(xx, y + j, top, 1, 1, 2 if j % 3 else 3, wall)
        g.box(x + 1, y + 1, top, w - 2, d - 2, 1, 'terraC')
        if rng.random() < .75:                             # pergola with vines
            for px in range(x + 3, x + w - 3, 5):
                for py in (y + 3, y + d - 4):
                    g.box(px, py, top, 1, 1, 8, 'wood')
            for i in range(x + 2, x + w - 2):
                for j in range(y + 2, y + d - 2):
                    if rng.random() < .55:
                        g.set(i, j, top + 8, rng.choice(['leafA', 'leafB', 'bouA', 'leafC']))
                    if rng.random() < .1:
                        g.set(i, j, top + 7, 'bouA')
    else:
        t = roof(g, rng, x, y, top, w, d, style, slope=float(rng.uniform(.5, .72)))
        if style == 'y':                                   # gable wall
            for i in range(w):
                q = int((min(i, w - 1 - i) + 2) * .6)
                g.box(x + i, y, top, 1, 1, max(q - 1, 0), wall)
            window(g, rng, x + w // 2 - 1, y, top + 1, 3, 3, 'f', None, 'glassA', False)
        if rng.random() < .7:
            cx, cy = x + int(rng.integers(3, w - 4)), y + int(rng.integers(d // 2, d - 3))
            g.box(cx, cy, top, 3, 3, t - top + 3, 'cream'); g.box(cx - 0, cy, t + 3, 3, 3, 1, 'terraB')
    return top


def lantern(g, x, y, z, h=9):
    g.box(x, y, z, 1, 1, h, 'iron'); g.box(x - 1, y - 1, z, 3, 3, 1, 'iron')
    g.box(x - 1, y - 1, z + h, 3, 3, 3, 'lamp')
    for a in (-1, 1):
        for b in (-1, 1):
            g.box(x + a, y + b, z + h, 1, 1, 3, 'iron')
    g.box(x - 1, y - 1, z + h + 3, 3, 3, 1, 'iron'); g.set(x, y, z + h + 4, 'gold')


# ---- plants -------------------------------------------------------------------------------------------------------
def leaves(g, rng, x, y, z, rx, ry, rz, cols, dens=.86, rough=.35, cell=3.):
    m, n = ellipsoid(rx, ry, rz, rng, rough, cell)
    r = rng.random(m.shape)
    m &= r < dens
    zz = np.linspace(0, 1, m.shape[2])[None, None, :]
    pick = zz + (rng.random(m.shape) - .5) * .75
    c = np.where(pick > .72, P[cols[2]], np.where(pick > .36, P[cols[1]], P[cols[0]]))
    g.stamp((m * c).astype(np.uint8), x - n[0], y - n[1], z - n[2])


def cypress(g, rng, x, y, z, h):
    r = h * .13 + 1.2
    g.box(x, y, z, 1, 1, 4, 'woodD')
    n = int(r) + 2
    a = np.arange(-n, n + 1); X, Y = np.meshgrid(a, a, indexing='ij'); R = np.hypot(X, Y)
    for k in range(h):
        t = k / h
        rr = r * min(1, (t + .06) * 5) * (1 - t) ** .62 * 1.18 + rng.uniform(-.5, .5)
        m = (R <= rr) & (rng.random(R.shape) < .9)
        c = np.where(rng.random(R.shape) < .45 + .3 * t, P['cypB'], P['cypA'])
        g.stamp((m * c).astype(np.uint8)[:, :, None], x - n, y - n, z + 2 + k)


def tree(g, rng, x, y, z, size, kind='leaf'):
    cols = {'leaf': ('leafC', 'leafA', 'leafB'), 'olive': ('leafC', 'olive', 'olive'),
            'blossom': ('blosC', 'blosA', 'blosB'), 'pine': ('cypA', 'cypB', 'leafA')}[kind]
    th = int(size * (.95 if kind != 'pine' else 1.7))
    px, py = float(x), float(y)
    lean = rng.uniform(-.25, .25, 2)
    tr = max(1, int(size / 9))
    for k in range(th):
        px += lean[0] * .5; py += lean[1] * .5
        g.box(round(px) - tr // 2, round(py) - tr // 2, z + k, tr + 1, tr + 1, 1, 'wood' if k % 3 else 'woodD')
    tips = []
    for b in range(5 + int(size / 5)):
        a = rng.uniform(0, 2 * np.pi); ln = size * rng.uniform(.35, .85)
        up = rng.uniform(.25, .85) if kind != 'pine' else rng.uniform(.0, .22)
        z0 = z + th * rng.uniform(.55, 1.)
        for q in range(int(ln)):
            g.set(px + np.cos(a) * q, py + np.sin(a) * q * .9, z0 + q * up, 'wood')
        tips.append((px + np.cos(a) * ln, py + np.sin(a) * ln * .9, z0 + ln * up))
    tips.append((px, py, z + th + size * .3))
    f = .62 if kind == 'pine' else .9
    for tx, ty, tz in tips:
        r = size * rng.uniform(.3, .5)
        leaves(g, rng, int(tx), int(ty), int(tz), r * 1.15, r * 1.1, r * f, cols, .8, .5, 2.6)


def bush(g, rng, x, y, z, r, cols=('leafC', 'leafA', 'leafB')):
    leaves(g, rng, x, y, z + int(r * .4), r, r, r * .85, cols, .85, .4, 2.4)


def vines(g, rng, x, y, z, w, side, cols=('leafA', 'leafB', 'leafC'), drop=16, flower=None):
    """Hanging plants along a wall top; (x, y) is the free cell in front of the wall."""
    dx, dy = (1, 0) if side == 'f' else (0, 1)
    for i in range(w):
        ln = int(rng.uniform(.1, 1) ** 1.6 * drop)
        for k in range(ln):
            if rng.random() < .85:
                c = flower if flower and rng.random() < .5 else rng.choice(cols)
                if g.get(x + dx * i, y + dy * i, z - k) == 0:
                    g.set(x + dx * i, y + dy * i, z - k, c)


# ---- landmarks ----------------------------------------------------------------------------------------------------
def columns(g, x, y, z, n, pitch, h, r=1, c='trim'):
    for i in range(n):
        cx = x + i * pitch
        g.box(cx - r, y - r, z, 2 * r + 1, 2 * r + 1, h, c)
        g.box(cx - r - 1, y - r - 1, z, 2 * r + 3, 2 * r + 3, 1, 'stoneL'); g.box(cx - r - 1, y - r - 1, z + h - 1, 2 * r + 3, 2 * r + 3, 1, 'stoneL')


def balustrade(g, x, y, z, w, side='f'):
    for i in range(w):
        px, py = (x + i, y) if side == 'f' else (x, y + i)
        post = i % 12 == 0
        if i % 2 == 0 or post:
            g.box(px, py, z, 1, 1, 3, 'trim')
        g.set(px, py, z + 3, 'trim')
        if post:
            g.set(px, py, z + 4, 'stoneL')


def turret(g, x, y, z, r, h, lit='glassA', cap=1.25, ribs=8):
    cyl(g, x, y, z, r, h, 'ivory'); cyl(g, x, y, z + h - 2, r + 1, 1, 'trim'); cyl(g, x, y, z, r + 1, 2, 'stoneL')
    cyl(g, x, y, z + h // 2, r + .6, 1, 'gold')
    for q, hh in ((z + h // 2 + 3, 7), (z + 5, 6)):
        if q + hh < z + h - 2:
            for sx, sy in ((0, -1), (-1, 0), (1, 0)):
                for i in (-1, 0, 1):
                    for k in range(hh - abs(i)):
                        px, py = x + (i if sx == 0 else sx * int(r)), y + (i if sx else sy * int(r))
                        g.set(px, py, q + k, lit)
    t = dome(g, x, y, z + h, r + 1, cap, ribs)
    g.box(x, y, t, 1, 1, 6, 'gold'); g.box(x - 1, y - 1, t + 1, 3, 3, 1, 'gold')
    return t


def cathedral(g, rng, x, y, z):
    """x, y: middle of the front; the nave reaches back 62 cells."""
    w, d, h = 66, 58, 38
    g.box(x - 52, y - 16, z - 14, 104, 92, 14, 'stoneL')
    for i in range(0, 104, 1):                               # base relief
        if i % 7 == 0:
            g.box(x - 52 + i, y - 17, z - 14, 2, 1, 13, 'trim')
    balustrade(g, x - 52, y - 17, z, 36); balustrade(g, x + 16, y - 17, z, 36)
    balustrade(g, x - 52, y - 16, z, 60, 'l'); balustrade(g, x + 51, y - 16, z, 60, 'l')
    g.box(x - w // 2, y, z, w, d, h, 'ivory')
    g.box(x - w // 2 - 1, y - 1, z, w + 2, d + 2, 4, 'stoneL')
    for q, c in ((16, 'trim'), (h - 7, 'trim'), (h - 5, 'gold'), (h - 1, 'trim'), (h, 'trim')):
        g.box(x - w // 2 - 1, y - 1, z + q, w + 2, d + 2, 1, c)
    for i in range(-3, 4):                                   # pilasters
        g.box(x + i * 10 - 1, y - 1, z, 2, 1, h - 7, 'trim')
    for i in range(-3, 3):                                   # tall windows, side walls too
        cx = x + i * 10 + 5
        if i in (-1, 0):
            continue
        window(g, rng, cx - 2, y, z + 20, 5, 11, 'f', None, 'glassA', False)
        arch(g, cx - 3, y - 1, z, 7, 13, 5, 'glassB', 'gold')
    for i in range(5):
        for side, sx in (('l', x - w // 2), ('r', x + w // 2 - 1)):
            window(g, rng, sx, y + 6 + i * 10, z + 19, 4, 11, side, None, 'glassA', False)
            window(g, rng, sx, y + 6 + i * 10, z + 5, 4, 8, side, None, 'glassB', False)
    # portico
    g.box(x - 14, y - 10, z, 28, 10, 2, 'stoneL')
    columns(g, x - 11, y - 8, z + 2, 4, 7, 19)
    g.box(x - 14, y - 11, z + 21, 29, 11, 3, 'trim'); g.box(x - 14, y - 11, z + 22, 29, 1, 1, 'gold')
    for k in range(9):
        g.box(x - 14 + int(k * 1.6), y - 10, z + 24 + k, 29 - int(k * 3.2), 10, 1, 'ivory')
        g.box(x - 15 + int(k * 1.6), y - 11, z + 24 + k, 2, 11, 1, 'tealA'); g.box(x + 14 - int(k * 1.6), y - 11, z + 24 + k, 2, 11, 1, 'tealA')
    arch(g, x - 5, y - 1, z + 2, 11, 17, 4, 'glassA', 'gold')
    for a in range(-4, 5):                                   # rose window
        for b in range(-4, 5):
            q = a * a + b * b
            if q <= 18:
                g.set(x + a, y, z + 36 + b, 0)
                g.set(x + a, y + 1, z + 36 + b, 'glassA' if (a * b != 0 and q > 2) else 'gold')
    for a in range(-6, 7):
        for b in range(-6, 7):
            if 19 < a * a + b * b <= 31:
                g.box(x + a, y - 1, z + 36 + b, 1, 2, 1, 'trim')
    # drum and dome
    cy = y + d // 2 + 2
    cyl(g, x, cy, z + h, 29, 3, 'trim')
    cyl(g, x, cy, z + h + 3, 25, 17, 'ivory')
    for i in range(24):
        a = i / 24 * 2 * np.pi
        px, py = x + np.cos(a) * 26, cy + np.sin(a) * 26
        g.box(round(px) - 1, round(py) - 1, z + h + 3, 2, 2, 15, 'trim')
        a += np.pi / 24
        for k in range(10):
            for q in (-1, 0, 1):
                if k == 9 and q:
                    continue
                g.set(round(x + np.cos(a) * 25 - np.sin(a) * q), round(cy + np.sin(a) * 25 + np.cos(a) * q), z + h + 6 + k, 'glassA')
    cyl(g, x, cy, z + h + 18, 27.5, 2, 'trim'); cyl(g, x, cy, z + h + 20, 26.5, 1, 'gold')
    t = dome(g, x, cy, z + h + 21, 25, 1.12, 16)
    cyl(g, x, cy, t - 1, 7, 2, 'trim'); cyl(g, x, cy, t + 1, 5, 9, 'ivory')
    for i in range(8):
        a = i / 8 * 2 * np.pi
        g.box(round(x + np.cos(a) * 5), round(cy + np.sin(a) * 5), t + 2, 1, 1, 6, 'lamp')
    cyl(g, x, cy, t + 10, 6, 1, 'gold')
    t = dome(g, x, cy, t + 11, 5, 1.3, 8)
    g.box(x, cy, t, 1, 1, 13, 'gold'); g.box(x - 1, cy - 1, t + 1, 3, 3, 2, 'gold'); g.box(x - 2, cy, t + 8, 5, 1, 1, 'gold')
    for sx in (-1, 1):
        turret(g, x + sx * 34, y + 3, z, 7, 44)
        turret(g, x + sx * 34, y + d - 3, z, 6, 40)
        turret(g, x + sx * 47, y - 11, z, 4, 20, ribs=6)
    return cy


def campanile(g, rng, x, y, z, h):
    g.box(x - 7, y - 7, z - 10, 15, 15, h + 10, 'cream'); g.box(x - 8, y - 8, z, 17, 17, 4, 'stoneL')
    for q in range(16, h - 18, 14):
        g.box(x - 8, y - 8, z + q, 17, 17, 1, 'trim')
        for sx, sy, s in ((x - 1, y - 7, 'f'), (x - 7, y - 1, 'l'), (x + 7, y - 1, 'r')):
            window(g, rng, sx, sy, z + q + 3, 3, 7, s, None, 'glassB', False)
    zz = z + h - 16
    g.box(x - 9, y - 9, zz, 19, 19, 2, 'trim')
    for s in range(-1, 2, 2):
        for i in (-5, 1):
            arch(g, x + i, y - 7, zz + 2, 5, 11, 14, 'dark', None)
    g.box(x - 2, y - 2, zz + 5, 5, 5, 5, 'gold'); g.set(x, y, zz + 4, 'lamp')
    g.box(x - 9, y - 9, z + h, 19, 19, 2, 'trim'); g.box(x - 9, y - 9, z + h + 1, 19, 19, 1, 'gold')
    roof(g, rng, x - 7, y - 7, z + h + 2, 15, 15, 'hip', 'teal', 1.5)
    g.box(x, y, z + h + 14, 1, 1, 10, 'gold')


def lighthouse(g, rng, x, y, z, h=82):
    g.box(x - 20, y - 14, z - 8, 40, 30, 8, 'stoneL'); balustrade(g, x - 20, y - 15, z, 40)
    house(g, rng, x - 19, y - 4, z, 17, 15, 1, 'ivory', 'hip')
    for k in range(h):
        r = 12.5 - 4.8 * (k / h) ** .8
        c = 'white' if (k // 14) % 2 == 0 else 'ivory'
        if k % 14 == 13:
            c, r = 'trim', r + 1
        cyl(g, x + 3, y, z + k, r, 1, c, r - 4 if k < h - 2 else None)
    for k in range(8, h - 12, 15):
        r = 12.5 - 4.8 * (k / h) ** .8
        for sx, sy in ((0, -1), (-1, 0)):
            for i in (-1, 0, 1):
                g.box(round(x + 3 + (i if sx == 0 else sx * int(r))), round(y + (i if sx else sy * int(r))), z + k, 1, 1, 6 - abs(i), 'glassA')
    arch(g, x, y - 13, z, 7, 11, 4, 'woodD', 'gold')
    t = z + h
    cyl(g, x + 3, y, t, 12, 2, 'trim'); cyl(g, x + 3, y, t + 2, 12, 3, 'iron', 11); cyl(g, x + 3, y, t + 5, 12, 1, 'gold', 11)
    cyl(g, x + 3, y, t + 2, 7, 2, 'ivory'); cyl(g, x + 3, y, t + 4, 6, 11, 'lamp')
    for i in range(10):
        a = i / 10 * 2 * np.pi
        g.box(round(x + 3 + np.cos(a) * 6.4), round(y + np.sin(a) * 6.4), t + 4, 1, 1, 11, 'iron')
    cyl(g, x + 3, y, t + 15, 9, 1, 'gold')
    q = dome(g, x + 3, y, t + 16, 8, 1.0, 8)
    g.box(x + 3, y, q, 1, 1, 9, 'gold'); g.box(x + 2, y - 1, q + 1, 3, 3, 3, 'gold')
    return (x + 3, y, t + 9)


def bridge(g, rng, x0, x1, y, z, width=15, arches=2):
    """Stone bridge along x; z is the road."""
    L = x1 - x0
    span = L / arches; pier = 9
    r = (span - pier) / 2
    for i in range(L):
        u = (i % span) - span / 2
        gap = np.sqrt(max(r * r - u * u, 0)) if abs(u) < r else -1
        ztop = z - 5
        zin = ztop - 3 - r + gap if gap >= 0 else -4
        lo = int(round(zin)) if gap >= 0 else -4
        g.box(x0 + i, y, lo, 1, width, z - lo, 'sand')
        if gap >= 0:
            for q in range(3):
                g.box(x0 + i, y - 1, lo + q, 1, 1, 1, 'trim'); g.box(x0 + i, y + width, lo + q, 1, 1, 1, 'trim')
            g.box(x0 + i, y - 1, lo, 1, width + 2, 1, 'trim')
        if gap < 0:
            for k in range(lo, z - 6):
                if (k // 3 + i // 4) % 2 == 0:
                    g.box(x0 + i, y - 1, k, 1, 1, 1, 'stoneL')
                else:
                    g.box(x0 + i, y - 1, k, 1, 1, 1, 'sand')
    g.box(x0, y - 2, z - 5, L, width + 4, 2, 'trim'); g.box(x0, y - 1, z - 3, L, width + 2, 3, 'stoneL')
    balustrade(g, x0, y - 1, z, L); balustrade(g, x0, y + width, z, L)
    for a in range(arches + 1):
        cx = int(min(x0 + a * span, x1 - 1))
        lantern(g, cx, y, z + 4, 8)
        if 0 < a < arches or True:
            for i in range(-4, 5):                           # banner
                for k in range(26 - abs(i) // 2 * 2):
                    c = 'gold' if abs(i) == 4 or (abs(abs(i) - 1) < 1 and 8 <= k <= 14 and (k + i) % 2 == 0) else 'banner'
                    g.set(cx + i, y - 3, z - 7 - k, c)


def palace(g, rng, x, y, z):
    """Arcaded palace with two teal towers on the left shoulder; 52 wide."""
    w, d, h = 52, 26, 30
    g.box(x, y, z - 30, w, d, h + 30, 'cream'); g.box(x - 1, y - 1, z - 30, w + 2, d + 2, 32, 'stoneL')
    for q in (14, 27, h):
        g.box(x - 1, y - 1, z + q, w + 2, d + 2, 1, 'trim')
    g.box(x - 1, y - 1, z + 28, w + 2, 1, 1, 'gold')
    for i in range(5):
        arch(g, x + 3 + i * 10, y - 1, z, 7, 12, 6, 'dark', 'trim', 'lamp')
        window(g, rng, x + 4 + i * 10, y, z + 17, 5, 8, 'f', 'shutT', 'glassA')
    for i in range(3):
        for s, sx in (('l', x), ('r', x + w - 1)):
            window(g, rng, sx, y + 4 + i * 8, z + 17, 3, 7, s, None, 'glassA', False)
    roof(g, rng, x, y, z + h + 1, w, d, 'hip', 'terra', .6)
    for sx in (x - 3, x + w + 2):
        turret(g, sx, y + 4, z - 20, 7, 66, ribs=8)
