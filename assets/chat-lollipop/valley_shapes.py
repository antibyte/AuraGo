"""Shapes of the candy valley: noise, terrain, river and the small things that stand in it.

Blender axes. The camera stands at (0, 0, EYE) and looks along +Y, so y is the distance from it.
"""
import math

import numpy as np

EYE = 1.7
HALF = math.tan(math.radians(17.5))     # half picture height at distance 1
LEVEL = 0.0                             # surface of the lower river

# Centre line of the river: x, distance, half width.
RIVER = np.array([
    (3.55, 2.6, 1.25), (3.05, 4.2, 1.12), (2.72, 5.7, 1.02), (2.62, 7.5, 0.95),
    (3.05, 9.6, 0.86), (4.35, 12.1, 0.86), (5.75, 14.2, 0.95), (6.05, 15.1, 0.95),
])
FALL = dict(x=6.05, y=15.35, half=0.80, top=2.05)     # lip of the waterfall

# Track over the viaduct, from the right edge into the tunnel: x, y, z of the rail top.
TRACK = np.array([
    (18.0, 17.6, 3.62), (14.6, 17.3, 3.76), (11.6, 17.0, 3.86), (9.2, 16.8, 3.90), (7.0, 16.8, 3.88),
    (5.1, 17.1, 3.80), (3.6, 17.9, 3.66), (2.6, 19.2, 3.50), (2.1, 21.0, 3.36), (2.0, 23.4, 3.28),
])


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _hash(ix, iy, iz, seed):
    n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 16)) * 2246822519) & 0xFFFFFFFF
    return ((n ^ (n >> 15)) & 0xFFFFFF) / 0xFFFFFF


def noise(x, y, z=0.0, seed=0):
    """Smooth value noise, -1 to 1, for arrays of any shape."""
    x, y, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float), np.asarray(z, float))
    ix, iy, iz = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64), np.floor(z).astype(np.int64)
    fx, fy, fz = x - ix, y - iy, z - iz
    fx, fy, fz = (f * f * f * (f * (f * 6 - 15) + 10) for f in (fx, fy, fz))
    total = np.zeros(x.shape)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (fx if dx else 1 - fx) * (fy if dy else 1 - fy) * (fz if dz else 1 - fz)
                total += w * _hash(ix + dx, iy + dy, iz + dz, seed)
    return total * 2.0 - 1.0


def fbm(x, y, z=0.0, octaves=4, seed=0, gain=0.5):
    total, amp, norm, f = 0.0, 1.0, 0.0, 1.0
    for i in range(octaves):
        total = total + amp * noise(np.asarray(x) * f, np.asarray(y) * f, np.asarray(z) * f, seed + i * 17)
        norm += amp
        amp *= gain
        f *= 2.03
    return total / norm


def spline(points, n):
    """Catmull-Rom through the points, n samples evenly spaced by length."""
    p = np.vstack([2 * points[0] - points[1], points, 2 * points[-1] - points[-2]])
    out = []
    for i in range(1, len(p) - 2):
        t = np.linspace(0, 1, 64, endpoint=False)[:, None]
        a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.vstack(out + [points[-1:]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out[:, :min(3, out.shape[1])], axis=0), axis=1))])
    at = np.linspace(0, s[-1], n)
    return np.stack([np.interp(at, s, out[:, k]) for k in range(out.shape[1])], axis=1)


_RIVER = spline(RIVER, 220)


def river_distance(x, y):
    """Distance to the bank of the river: negative in the river, positive on land."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    best = np.full(x.shape, 1e9)
    for i in range(0, len(_RIVER) - 1, 3):
        a, b = _RIVER[i], _RIVER[min(i + 3, len(_RIVER) - 1)]
        ab = b[:2] - a[:2]
        t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1]) / max(1e-9, ab @ ab), 0, 1)
        d = np.hypot(x - a[0] - t * ab[0], y - a[1] - t * ab[1]) - (a[2] + (b[2] - a[2]) * t)
        best = np.minimum(best, d)
    return best


def terrain(x, y):
    """Height of the sugar ground."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    h = 0.16 + 0.10 * fbm(x * 0.32, y * 0.32, 3.1, 3, 5) + 0.012 * (y - 5)
    # The left side climbs to the lollipop grove.
    left = smooth(-1.4, -5.4, x) * (0.85 + 0.35 * smooth(6, 16, y))
    h = h + left + smooth(-4.5, -10, x) * 1.0
    h = h + 0.16 * np.exp(-(((x + 2.75) / 1.1) ** 2 + ((y - 6.3) / 0.9) ** 2))
    # Bank on the far side of the river, where the yellow bear lives.
    d = river_distance(x, y)
    right = smooth(2.4, 4.4, x - 0.0 * y) * smooth(0.0, 1.5, d)
    h = h + right * (0.42 + 0.14 * noise(x * 0.7, y * 0.7, 1.0, 9))
    # The table of rock that carries the waterfall and the viaduct.
    edge = 0.55 * fbm(x * 0.55, y * 0.4, 7.0, 3, 21)
    table = smooth(14.75, 15.5, y + edge * smooth(0.9, 2.2, np.abs(x - FALL['x']))) * smooth(3.3, 5.0, x + 0.3 * edge)
    h = h * (1 - table) + (1.92 + 0.16 * fbm(x * 0.5, y * 0.5, 2.0, 3, 31)) * table
    slot = np.exp(-(((x - FALL['x']) / 0.78) ** 6)) * smooth(14.8, 15.3, y)
    h = h - 0.30 * slot * table
    # Rolling land behind it.
    far = smooth(15, 34, y)
    h = h + far * (0.35 + 0.95 * fbm(x * 0.11, y * 0.09, 5.0, 3, 41)) * (1 - 0.5 * table)
    # The flank that the track runs into.
    h = h + 4.3 * np.exp(-(((x - 1.7) / 2.5) ** 2 + ((y - 25.2) / 3.1) ** 2) ** 1.25)
    # The bed of the river, with a soft lip of sugar.
    lip = 0.07 * np.exp(-((d - 0.10) / 0.10) ** 2) * (1 - table)
    bed = smooth(0.34, -0.10, d) * (1 - table)
    h = (h + lip) * (1 - bed) + (LEVEL - 0.24) * bed
    # Fine dunes and grains.
    near = smooth(26, 5, y)
    return h + near * (0.034 * fbm(x * 1.9, y * 1.9, 0.4, 4, 51) + 0.007 * fbm(x * 9, y * 9, 0.7, 2, 61))


def terrain_grid(columns=1500, rows=1300, near=2.9, far=95.0, wide=1.62):
    """Grid that is even in the picture: fine in front, coarse at the horizon. Returns vertices, quads."""
    s = np.linspace(0, 1, rows)
    y = 1.0 / ((1 - s) / near + s / far)
    u = np.linspace(-wide, wide, columns)
    X = u[None, :] * (2 * HALF * y[:, None])
    Y = np.repeat(y[:, None], columns, 1)
    Z = terrain(X, Y)
    v = np.stack([X, Y, Z], -1).reshape(-1, 3)
    i = np.arange(rows * columns).reshape(rows, columns)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return v, q


def lathe(profile, segments=96):
    """Turn a profile of (radius, height) around z. The profile starts and ends on the axis."""
    p = np.asarray(profile, float)
    a = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    inner = p[1:-1]
    ring = np.stack([inner[:, None, 0] * np.cos(a), inner[:, None, 0] * np.sin(a), np.repeat(inner[:, 1:2], segments, 1)], -1)
    v = np.vstack([[[0, 0, p[0, 1]]], ring.reshape(-1, 3), [[0, 0, p[-1, 1]]]])
    n, faces = len(inner), []
    for k in range(segments):
        k1 = (k + 1) % segments
        faces.append((0, 1 + k1, 1 + k))
        for j in range(n - 1):
            faces.append((1 + j * segments + k, 1 + j * segments + k1, 1 + (j + 1) * segments + k1, 1 + (j + 1) * segments + k))
        faces.append((len(v) - 1, 1 + (n - 1) * segments + k, 1 + (n - 1) * segments + k1))
    return v, faces


def curve_profile(points, n=40):
    return spline(np.asarray(points, float), n)


def gumdrop(rng, segments=96):
    """Rounded cone with a soft foot, radius 1, about 1.25 high, slightly uneven."""
    top = 1.36 + rng.random() * 0.26
    p = curve_profile([(0, -0.10), (0.62, -0.09), (0.90, 0.06), (1.0, 0.36), (0.93, top * 0.55), (0.70, top * 0.83), (0.36, top * 0.97), (0.0, top)], 48)
    v, f = lathe(p, segments)
    seed = int(rng.integers(1000))
    r = 1 + 0.045 * fbm(v[:, 0] * 1.4 + seed, v[:, 1] * 1.4, v[:, 2] * 1.4, 2, seed)
    return v * r[:, None], f


def mushroom(rng, height=1.0, cap=0.72):
    """Marshmallow mushroom: thick stalk, swollen cap. Returns stalk and cap."""
    stalk = curve_profile([(0, -0.12), (0.25, -0.10), (0.29, 0.03), (0.25, 0.20), (0.205, 0.46), (0.20, 0.64), (0.24, 0.80), (0, 0.86)], 48) * (1, height)
    lid = curve_profile([(0, 0.74), (0.20, 0.74), (0.42, 0.64), (cap * 0.86, 0.585), (cap * 0.985, 0.66), (cap, 0.78), (cap * 0.93, 0.95), (cap * 0.72, 1.12), (cap * 0.40, 1.225), (0, 1.26)], 72) * (1, height)
    parts = []
    for profile, bump in ((stalk, 0.02), (lid, 0.045)):
        v, f = lathe(profile, 128)
        seed = int(rng.integers(1000))
        r = 1 + bump * fbm(v[:, 0] * 2.2 + seed, v[:, 1] * 2.2, v[:, 2] * 2.2, 3, seed)
        v[:, :2] *= r[:, None]
        v[:, 2] += 0.02 * fbm(v[:, 0] * 3 + seed, v[:, 1] * 3, 0.0, 2, seed + 5)
        parts.append((v, f))
    return parts


def ball(subdivisions=5):
    """Cube sphere, radius 1: even quads for displacement."""
    n = 2 ** subdivisions
    t = np.tan(np.linspace(-math.pi / 4, math.pi / 4, n + 1))
    a, b = np.meshgrid(t, t, indexing='ij')
    one = np.ones_like(a)
    vs, fs, base = [], [], 0
    for v in ((one, a, b), (-one, b, a), (b, one, a), (a, -one, b), (a, b, one), (b, a, -one)):
        p = np.stack(v, -1)
        vs.append((p / np.linalg.norm(p, axis=-1, keepdims=True)).reshape(-1, 3))
        i = base + np.arange((n + 1) ** 2).reshape(n + 1, n + 1)
        fs.append(np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4))
        base += (n + 1) ** 2
    v, f = np.vstack(vs), np.vstack(fs)
    # Weld the seams between the six sides.
    key = np.round(v * 1e5).astype(np.int64)
    _, first, inverse = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return v[first], inverse.reshape(-1)[f]


def rock(rng, detail=6):
    """Boulder of nougat: a rounded, chipped block."""
    v, f = ball(detail)
    seed = int(rng.integers(1000))
    p = np.sign(v) * np.abs(v) ** 0.72
    p = p / np.maximum(1e-6, np.abs(p).max(1, keepdims=True)) * 0.35 + v * 0.65
    d = 0.20 * fbm(v[:, 0] * 1.5 + seed, v[:, 1] * 1.5, v[:, 2] * 1.5, 3, seed)
    ridge = 1 - np.abs(noise(v[:, 0] * 3.1, v[:, 1] * 3.1 + seed, v[:, 2] * 4.5, seed + 3))
    d += 0.10 * (ridge - 0.6) + 0.025 * fbm(v[:, 0] * 9, v[:, 1] * 9, v[:, 2] * 9 + seed, 3, seed + 9)
    return p + v * d[:, None], f


def scoop(rng, detail=7, rough=1.0):
    """Ball of ice cream: torn, layered surface as a scoop leaves it, with a ruffled skirt."""
    v, f = ball(detail)
    seed = int(rng.integers(1000))
    x, y, z = v.T
    tear = fbm(x * 2.0 + seed, y * 2.0, z * 7.5, 4, seed)
    pits = noise(x * 13, y * 13 + seed, z * 17, seed + 4)
    d = rough * (0.045 * tear + 0.020 * fbm(x * 9 + seed, y * 9, z * 15, 3, seed + 2) - 0.030 * smooth(0.35, 0.8, pits))
    skirt = np.exp(-((z + 0.42) / 0.13) ** 2) * (0.10 + 0.09 * noise(np.arctan2(y, x) * 3.2, z * 5, seed, seed + 6))
    p = v * (1 + d + skirt)[:, None]
    p[:, 2] = np.where(p[:, 2] < -0.5, -0.5 + (p[:, 2] + 0.5) * 0.4, p[:, 2])
    return p, f


def fluff(rng, detail=6, lobes=11):
    """Cloud of cotton candy, radius about 1: many soft lobes as one closed skin, torn into fibres."""
    v, f = ball(detail)
    far = np.full(len(v), 0.42)
    for i in range(lobes):
        a, h = i * 2.399 + rng.random() * 0.5, -0.55 + 1.35 * (i + 0.5) / lobes
        q = math.sqrt(max(0.0, 1 - (h * 0.95) ** 2)) * 0.56
        c, s = np.array([math.cos(a) * q, math.sin(a) * q, h * 0.62]), 0.36 + 0.13 * rng.random()
        along = v @ c
        inside = along ** 2 - c @ c + s * s
        far = np.maximum(far, np.where(inside > 0, along + np.sqrt(np.maximum(inside, 0)), 0))
    seed = int(rng.integers(1000))
    p = v * far[:, None]
    x, y, z = p.T
    d = 0.10 * fbm(x * 3.4 + seed, y * 3.4, z * 4.6, 5, seed, 0.62) + 0.035 * fbm(x * 15, y * 15 + seed, z * 24, 3, seed + 3, 0.6)
    return p + v * d[:, None], f


def whip(turns=3.4, ridges=7, sides=112):
    """Whipped cream as a star nozzle leaves it: one ridged rope that winds up to a tip. Foot radius about 0.78, 1.3 high."""
    n = 340
    t = np.linspace(0, 1, n)
    a = t * turns * 2 * math.pi
    out = 0.50 * (1 - t) ** 0.85
    path = np.stack([np.cos(a) * out, np.sin(a) * out, 0.16 + 0.98 * t ** 0.92], 1)
    thick = 0.30 * (1 - 0.80 * t ** 1.5) * np.clip((1 - t) / 0.05, 0.02, 1) ** 0.5 * np.clip(t / 0.03, 0.05, 1) ** 0.5
    v, q, uv = tube(path, thick, sides)
    p = v.reshape(n, sides, 3)
    phi = uv.reshape(n, sides, 2)[..., 1] * 2 * math.pi
    wave = np.abs(np.cos(phi * ridges / 2 + a[:, None] * 0.9)) ** 0.8
    p = path[:, None] + (p - path[:, None]) * (0.70 + 0.36 * wave)[..., None]
    return p.reshape(-1, 3), q


def sauce(rng, points, faces, drip=0.35, level=0.42, thick=0.035):
    """Sauce over a scoop: the upper part of it, swollen, with long drips at the rim."""
    a = np.arctan2(points[:, 1], points[:, 0])
    seed = int(rng.integers(1000))
    lobes = noise(np.cos(a) * 3.1 + seed, np.sin(a) * 3.1, 0.0, seed) + 0.6 * noise(np.cos(a) * 7 + seed, np.sin(a) * 7, 2.0, seed + 1)
    rim = level - drip * smooth(-0.35, 0.95, lobes)
    inside = points[:, 2] - rim
    r = np.linalg.norm(points, axis=1, keepdims=True)
    soft = points / r * (r * 0.35 + 0.65 * 1.0)
    edge = np.sqrt(np.clip(inside / 0.10, 0, 1))
    v = soft + points / r * (thick * edge - 0.03 * (1 - edge))[:, None]
    keep = (inside > -0.015)[faces].all(1)
    return v, faces[keep]


def tube(path, radius, sides=24, closed=False):
    """Tube along a path. Returns vertices, quads and uv (length along, turn around)."""
    p = np.asarray(path, float)
    r = np.broadcast_to(np.asarray(radius, float), (len(p),))
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    n = np.zeros_like(p)
    up = np.array([0, 0, 1.0]) if abs(t[0, 2]) < 0.9 else np.array([0, 1.0, 0])
    n[0] = np.cross(np.cross(t[0], up), t[0])
    for i in range(1, len(p)):
        n[i] = n[i - 1] - t[i] * (n[i - 1] @ t[i])
        n[i] /= np.linalg.norm(n[i])
    n[0] /= np.linalg.norm(n[0])
    b = np.cross(t, n)
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    v = p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * n[:, None] + np.sin(a)[None, :, None] * b[:, None])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    i = np.arange(len(p) * sides).reshape(len(p), sides)
    j = np.roll(i, -1, 1)
    q = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
    uv = np.stack([np.repeat(s[:, None], sides, 1), np.repeat(a[None] / (2 * math.pi), len(p), 0)], -1).reshape(-1, 2)
    return v.reshape(-1, 3), q, uv


def round_ends(path, radius, n=8):
    """Radii and path of a stick with rounded ends."""
    p = np.asarray(path, float)
    k = np.sin(np.linspace(0, math.pi / 2, n))
    d0, d1 = p[0] - p[1], p[-1] - p[-2]
    d0, d1 = d0 / np.linalg.norm(d0), d1 / np.linalg.norm(d1)
    c = np.cos(np.linspace(0, math.pi / 2, n))
    head = p[0] + d0 * (radius * c)[:, None]
    tail = p[-1] + d1 * (radius * c[::-1])[:, None]
    return np.vstack([head, p[1:-1], tail]), np.concatenate([np.maximum(k, 0.02) * radius, np.full(len(p) - 2, radius), np.maximum(k[::-1], 0.02) * radius])


def tuft(rng, blades=14, length=1.0):
    """A few curved shoots of pulled caramel."""
    vs, fs, base = [], [], 0
    for _ in range(blades):
        a, lean, l = rng.random() * 6.283, 0.25 + rng.random() * 0.75, length * (0.5 + rng.random() * 0.6)
        t = np.linspace(0, 1, 9)
        out = 0.05 + lean * 0.62 * l * t ** 1.7
        path = np.stack([np.cos(a) * out, np.sin(a) * out, l * (t - 0.34 * lean * t ** 2)], 1)
        v, q, _ = tube(path, 0.032 * length * (1 - t) ** 0.7 + 0.002, 7)
        vs.append(v)
        fs.append(q + base)
        base += len(v)
    return np.vstack(vs), np.vstack(fs)
