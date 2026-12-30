"""Voxel kit: palette, grid, noise and the exposed faces of a grid (numpy only)."""
import numpy as np

STONE, LEAF, METAL, GLASS_A, GLASS_B, LAMP, TILE, FALL, CLOTH, WOOD, PETAL = range(11)


def srgb(hexa):
    c = np.array([int(hexa[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


class Palette:
    def __init__(self):
        self.names, self.rgb, self.jit, self.cls = {}, [np.zeros(3, np.float32)], [0.], [0]

    def add(self, name, hexa, jit=.07, cls=STONE):
        self.names[name] = len(self.rgb)
        self.rgb.append(srgb(hexa)); self.jit.append(jit); self.cls.append(cls)

    def __getitem__(self, name):
        return self.names[name]


P = Palette()
for n, h, j, c in [
    ('ivory', 'E9DCC0', .05, STONE), ('cream', 'E5D0A8', .05, STONE), ('sand', 'DBBD8E', .06, STONE),
    ('blush', 'E2BCA2', .05, STONE), ('ochre', 'E0B273', .06, STONE), ('white', 'ECE4D2', .04, STONE),
    ('trim', 'F0E7D4', .03, STONE), ('stoneL', 'D6C8AF', .08, STONE), ('stoneM', 'B5A58D', .1, STONE),
    ('stoneD', '8B7E6E', .1, STONE), ('rockL', 'C2AC90', .1, STONE), ('rockM', '9A8570', .12, STONE),
    ('rockD', '6C5F55', .12, STONE), ('pave', 'DCCAA8', .08, STONE), ('pave2', 'C6B494', .08, STONE),
    ('terraA', 'C66F49', .12, TILE), ('terraB', 'AD5B3A', .12, TILE), ('terraC', 'D88F66', .12, TILE),
    ('clayA', 'B98058', .12, TILE), ('clayB', '9C6644', .12, TILE), ('clayC', 'CFA07A', .12, TILE), ('cloud', 'FFFFFF', .01, PETAL),
    ('tealA', '1C8383', .08, TILE), ('tealB', '2EA39C', .08, TILE), ('tealD', '11605F', .08, TILE),
    ('gold', 'E2A63C', .05, METAL), ('wood', '80522F', .12, WOOD), ('woodD', '50331F', .12, WOOD),
    ('woodL', 'B07B47', .1, WOOD), ('shutT', '2B8380', .06, WOOD), ('shutG', '55844D', .06, WOOD),
    ('shutB', '3E73A3', .06, WOOD), ('cypA', '376742', .2, LEAF), ('cypB', '4B834E', .2, LEAF),
    ('leafA', '6B9D43', .2, LEAF), ('leafB', '92BC57', .2, LEAF), ('leafC', '4E8540', .2, LEAF),
    ('olive', '8C9F62', .16, LEAF), ('blosA', 'EE93B2', .1, PETAL), ('blosB', 'F6C6D4', .08, PETAL),
    ('blosC', 'DC739B', .1, PETAL), ('bouA', 'D93A7E', .14, PETAL), ('bouB', 'B32A74', .14, PETAL),
    ('flowY', 'F4C543', .1, PETAL), ('flowR', 'DB3F35', .1, PETAL), ('flowW', 'FFFFFF', .05, PETAL),
    ('grassA', '6F9C42', .16, LEAF), ('grassB', '8AB452', .16, LEAF), ('moss', '5E7E3B', .2, LEAF),
    ('glassA', '2C4552', .1, GLASS_A), ('glassB', '34505A', .1, GLASS_B), ('lamp', 'FFD79A', .02, LAMP),
    ('dark', '3A2E27', .1, STONE), ('fall', 'EAF6F8', .04, FALL), ('sail', 'F7EEDB', .03, CLOTH),
    ('awnT', '23817E', .03, CLOTH), ('awnW', 'FBF5E8', .03, CLOTH), ('awnR', 'CC5136', .03, CLOTH),
    ('banner', '125C66', .04, CLOTH), ('rope', 'A88A5E', .08, WOOD), ('hull', '16504F', .08, WOOD),
    ('iron', '39393C', .08, METAL), ('snow', 'F4F7FB', .03, STONE),
]:
    P.add(n, h, j, c)


def hash3(x, y, z, s=0):
    """Uniform 0..1 per cell."""
    h = (x.astype(np.uint32) * np.uint32(73856093)) ^ (y.astype(np.uint32) * np.uint32(19349663)) ^ \
        (z.astype(np.uint32) * np.uint32(83492791)) ^ np.uint32((s * 2654435761) & 0xffffffff)
    h ^= h >> np.uint32(13); h *= np.uint32(1274126177); h ^= h >> np.uint32(16)
    return (h & np.uint32(0xffffff)).astype(np.float32) / float(0xffffff)


def noise(shape, cell, rng):
    """Smooth value noise 0..1 for a 2D or 3D block."""
    cell = np.broadcast_to(np.array(cell, float), (len(shape),))
    lat = rng.random([int(n / c) + 3 for n, c in zip(shape, cell)]).astype(np.float32)
    out = lat
    for ax, (n, c) in enumerate(zip(shape, cell)):
        t = np.arange(n) / c
        i = t.astype(int); f = (t - i).astype(np.float32); f = f * f * (3 - 2 * f)
        sh = [1] * out.ndim; sh[ax] = n
        f = f.reshape(sh)
        out = np.take(out, i, ax) * (1 - f) + np.take(out, i + 1, ax) * f
    return out


def fbm(shape, cell, rng, octaves=3):
    out, amp, tot = 0, 1., 0.
    cell = np.broadcast_to(np.array(cell, float), (len(shape),))
    for o in range(octaves):
        out = out + amp * noise(shape, np.maximum(cell / 2 ** o, 1.01), rng); tot += amp; amp *= .5
    return out / tot


class Grid:
    def __init__(self, nx, ny, nz, ox=0, oy=0, oz=0):
        self.v = np.zeros((nx, ny, nz), np.uint8)
        self.o = (ox, oy, oz)

    def cut(self, x0, y0, z0, x1, y1, z1):
        lo = [int(a - o) for a, o in zip((x0, y0, z0), self.o)]
        hi = [int(a - o) for a, o in zip((x1, y1, z1), self.o)]
        return tuple(slice(max(a, 0), max(min(b, n), 0)) for a, b, n in zip(lo, hi, self.v.shape))

    def box(self, x, y, z, w, d, h, c):
        self.v[self.cut(x, y, z, x + w, y + d, z + h)] = P[c] if isinstance(c, str) else c

    def clear(self, x, y, z, w, d, h):
        self.v[self.cut(x, y, z, x + w, y + d, z + h)] = 0

    def set(self, x, y, z, c):
        i, j, k = int(x) - self.o[0], int(y) - self.o[1], int(z) - self.o[2]
        n = self.v.shape
        if 0 <= i < n[0] and 0 <= j < n[1] and 0 <= k < n[2]:
            self.v[i, j, k] = P[c] if isinstance(c, str) else c

    def get(self, x, y, z):
        i, j, k = int(x) - self.o[0], int(y) - self.o[1], int(z) - self.o[2]
        n = self.v.shape
        return self.v[i, j, k] if 0 <= i < n[0] and 0 <= j < n[1] and 0 <= k < n[2] else 0

    def stamp(self, arr, x, y, z, keep=False):
        """Copy the filled cells of arr; keep=True never overwrites."""
        x, y, z = int(x) - self.o[0], int(y) - self.o[1], int(z) - self.o[2]
        a = [max(0, -q) for q in (x, y, z)]
        b = [min(s, n - q) for s, n, q in zip(arr.shape, self.v.shape, (x, y, z))]
        if any(q <= p for p, q in zip(a, b)):
            return
        src = arr[a[0]:b[0], a[1]:b[1], a[2]:b[2]]
        dst = self.v[x + a[0]:x + b[0], y + a[1]:y + b[1], z + a[2]:z + b[2]]
        m = src > 0
        if keep:
            m &= dst == 0
        dst[m] = src[m]


def faces(v, origin, skip_bottom=False):
    """Exposed faces as (cell xyz int16, axis-direction 0..5, palette index)."""
    out = []
    pad = np.pad(v, 1)
    solid = pad > 0
    core = solid[1:-1, 1:-1, 1:-1]
    for d, (ax, s) in enumerate([(0, 1), (0, -1), (1, 1), (1, -1), (2, 1), (2, -1)]):
        if skip_bottom and d == 5:
            continue
        sl = [slice(1, -1)] * 3
        sl[ax] = slice(2, None) if s > 0 else slice(0, -2)
        i = np.argwhere(core & ~solid[tuple(sl)])
        c = v[i[:, 0], i[:, 1], i[:, 2]]
        out.append((i.astype(np.int16) + np.array(origin, np.int16), np.full(len(i), d, np.uint8), c))
    return tuple(np.concatenate(q) for q in zip(*out))


def colours(cells, pal):
    """Colour per face: base, jitter per voxel, slow weathering."""
    rgb = np.array(P.rgb, np.float32)[pal]
    jit = np.array(P.jit, np.float32)[pal]
    x, y, z = (cells[:, i].astype(np.int32) + 4096 for i in range(3))
    r = hash3(x, y, z) * 2 - 1
    r2 = hash3(x // 3, y // 3, z // 3, 7) * 2 - 1
    big = np.sin(x * .031 + np.sin(z * .05) * 2) * np.sin(y * .027 + 1.3) * np.sin(z * .041 + .4)
    k = 1 + jit * (1.0 * r + .55 * r2 + .5 * big)
    out = rgb * k[:, None]
    warm = (hash3(x, y, z, 3) * 2 - 1) * jit * .5
    out[:, 0] *= 1 + warm; out[:, 2] *= 1 - warm
    return np.clip(out, 0, 1)


def save(path, grids, scale=1.):
    parts = [faces(g.v, g.o) for g in grids]
    cells = np.concatenate([p[0] for p in parts]); dirs = np.concatenate([p[1] for p in parts])
    pal = np.concatenate([p[2] for p in parts])
    np.savez(path, cells=cells, dirs=dirs, col=colours(cells, pal).astype(np.float32),
             cls=np.array(P.cls, np.uint8)[pal], scale=scale)
    return len(cells)
