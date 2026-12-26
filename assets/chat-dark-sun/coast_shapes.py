"""Shapes of the coast of the Dark Sun chat theme: basalt columns, terrace, steps, bowls. Plain numpy, no Blender."""
import math

import numpy as np

EYE, HALF, HORIZON = 4.6, 0.325, 0.40          # eye above the sea, half height of the picture at distance 1, horizon from below
SPAN = 2 * HALF
TERRACE = dict(x=-9.1, y=24.5, z=3.9, r=4.1)
# Crest of the rock: x, y, height, half width. The first lines carry the terrace and run out into the sea.
CRESTS = [
    [(-24, 31, 6.4, 5.0), (-17.5, 28, 5.6, 4.2), (-13.6, 26.4, 4.4, 3.4), (-9.1, 24.5, 3.7, 4.4), (-5.6, 23.3, 3.3, 2.0), (-3.5, 23.0, 2.5, 1.7), (-1.0, 22.6, 1.65, 1.5),
     (1.3, 22.0, 1.0, 1.25), (3.6, 21.3, 0.5, 1.0), (5.3, 20.6, 0.05, 0.7)],
    [(-9.4, 21.0, 3.3, 3.2), (-7.6, 17.0, 2.7, 2.5), (-6.4, 13.6, 1.9, 1.9), (-5.2, 10.4, 1.3, 1.6)],
    [(-17.0, 21.0, 4.6, 3.6), (-12.4, 17.0, 3.7, 2.7), (-9.2, 13.0, 2.75, 1.9), (-6.9, 9.8, 2.0, 1.3)],
]
SHELF = [[(12.0, 21.0, 1.5, 2.6), (9.6, 17.6, 1.15, 1.9), (7.6, 15.6, 0.72, 1.3), (6.3, 14.6, 0.2, 0.8)],
         [(13.5, 16.5, 2.4, 2.6), (9.4, 13.0, 1.6, 1.2), (8.0, 11.6, 1.1, 0.8)]]
STAIRS = np.array([(-8.75, 20.3, 3.82), (-7.75, 17.8, 3.18), (-6.75, 15.2, 2.50), (-5.95, 12.9, 1.92), (-5.35, 10.8, 1.40)])
# Lava falls: from the source on top to the foot in the sea. x, y, z, half width.
FALLS = [np.array([(-6.35, 23.1, 3.06, 0.20), (-5.95, 22.2, 3.02, 0.24), (-5.62, 21.42, 2.94, 0.27), (-5.50, 21.12, 2.60, 0.26), (-5.45, 20.98, 1.70, 0.28), (-5.42, 20.86, 0.70, 0.33), (-5.38, 20.60, 0.02, 0.44)]),
         np.array([(-3.25, 23.3, 2.12, 0.15), (-2.95, 22.3, 2.08, 0.18), (-2.74, 21.55, 2.00, 0.21), (-2.66, 21.26, 1.62, 0.20), (-2.62, 21.12, 0.90, 0.23), (-2.58, 20.92, 0.02, 0.34)])]
# Fire bowls: x, y, height of the pillar, size. The ground below decides where they stand.
BOWLS = [(-12.35, 25.2, 1.15, 0.42), (-6.10, 23.35, 1.15, 0.42), (-10.35, 20.55, 1.10, 0.42), (-6.05, 17.35, 1.05, 0.42), (-7.05, 12.75, 0.95, 0.40), (-0.55, 22.35, 0.95, 0.38), (7.75, 15.65, 0.90, 0.38)]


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
    fx, fy, fz = (f * f * f * (f * (f * 6 - 15) + 10) for f in (x - ix, y - iy, z - iz))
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
    points = np.asarray(points, float)
    p = np.vstack([2 * points[0] - points[1], points, 2 * points[-1] - points[-2]])
    out = []
    for i in range(1, len(p) - 2):
        t = np.linspace(0, 1, 48, endpoint=False)[:, None]
        a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.vstack(out + [points[-1:]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out[:, :min(3, out.shape[1])], axis=0), axis=1))])
    return np.stack([np.interp(np.linspace(0, s[-1], n), s, out[:, k]) for k in range(out.shape[1])], axis=1)


def along(path, x, y):
    """Distance to a line of points (x, y, value, value) and the values there."""
    x, y = np.asarray(x, float), np.asarray(y, float)
    best, values = np.full(x.shape, 1e9), np.zeros(x.shape + (path.shape[1] - 2,))
    for a, b in zip(path[:-1], path[1:]):
        ab = b[:2] - a[:2]
        t = np.clip(((x - a[0]) * ab[0] + (y - a[1]) * ab[1]) / max(1e-9, ab @ ab), 0, 1)
        d = np.hypot(x - a[0] - t * ab[0], y - a[1] - t * ab[1])
        near = d < best
        best = np.where(near, d, best)
        values = np.where(near[..., None], a[2:] + (b[2:] - a[2:]) * t[..., None], values)
    return best, values


_CRESTS = {"coast": [spline(c, 60) for c in CRESTS], "shelf": [spline(c, 40) for c in SHELF]}
_FALLS = [spline(f, 90) for f in FALLS]
_STAIRS = spline(STAIRS, 80)


def rock_height(layer, x, y):
    """Top of the rock before it is broken into columns."""
    h = np.full(np.shape(x), -9.0)
    for crest in _CRESTS[layer]:
        d, v = along(crest, x, y)
        out = np.maximum(0, d - v[..., 1])
        h = np.maximum(h, v[..., 0] - 0.07 * d - 2.3 * out ** 1.35)
    return h


def clip(polygon, normal, limit):
    """Part of a convex polygon with p·normal <= limit."""
    out, n = [], len(polygon)
    side = [p[0] * normal[0] + p[1] * normal[1] - limit for p in polygon]
    for i in range(n):
        a, b, sa, sb = polygon[i], polygon[(i + 1) % n], side[i], side[(i + 1) % n]
        if sa <= 0:
            out.append(a)
        if (sa < 0 < sb) or (sb < 0 < sa):
            t = sa / (sa - sb)
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def cells(rng, x0, x1, y0, y1, step, jitter=0.24):
    """Honeycomb with irregular cells: list of (seed, polygon)."""
    rows = int((y1 - y0) / (step * 0.866)) + 1
    seeds = [(x0 + (i + 0.5 * (j % 2)) * step + rng.normal() * jitter * step * 0.5, y0 + j * step * 0.866 + rng.normal() * jitter * step * 0.5)
             for j in range(rows) for i in range(int((x1 - x0) / step) + 1)]
    grid = {}
    for k, (x, y) in enumerate(seeds):
        grid.setdefault((int(x // step), int(y // step)), []).append(k)
    out = []
    for k, (x, y) in enumerate(seeds):
        r = step * 1.6
        poly = [(x - r, y - r), (x + r, y - r), (x + r, y + r), (x - r, y + r)]
        cx, cy = int(x // step), int(y // step)
        for i in range(cx - 2, cx + 3):
            for j in range(cy - 2, cy + 3):
                for m in grid.get((i, j), ()):
                    if m == k:
                        continue
                    dx, dy = seeds[m][0] - x, seeds[m][1] - y
                    l = math.hypot(dx, dy)
                    poly = clip(poly, (dx / l, dy / l), (x * dx + y * dy) / l + l / 2)
        out.append(((x, y), np.array(poly)))
    return out


def ring(polygon, gap, round_, count):
    """Outline of a column: the cell without its gap, corners rounded, evenly spaced points."""
    c = polygon.mean(0)
    p = c + (polygon - c) * (1 - gap / max(0.05, np.linalg.norm(polygon - c, axis=1).mean()))
    pts, n = [], len(p)
    for i in range(n):
        a, b, d = p[i - 1], p[i], p[(i + 1) % n]
        la, ld = np.linalg.norm(a - b), np.linalg.norm(d - b)
        r = min(round_, la * 0.4, ld * 0.4)
        for t in (0.0, 0.33, 0.67, 1.0):
            pts.append((1 - t) ** 2 * (b + (a - b) * r / max(la, 1e-9)) + 2 * t * (1 - t) * b + t * t * (b + (d - b) * r / max(ld, 1e-9)))
    pts = np.array(pts + [pts[0]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    # Corners stay points of the outline, the flats between them are divided evenly.
    even = np.linspace(0, s[-1], max(3, count - len(pts) + 1), endpoint=False)
    at = np.sort(np.concatenate([s[:-1], even]))[:count]
    return np.stack([np.interp(at, s, pts[:, k]) for k in (0, 1)], 1)


def column(rng, outline, bottom, top, lean, fine=1.0):
    """One pillar of drums. Returns vertices, quads, triangles; the outline runs against the clock."""
    n, c = len(outline), outline.mean(0)
    size = np.linalg.norm(outline - c, axis=1).mean()
    joints, z = [], top
    while z > bottom:
        z -= size * (2.2 + 4.2 * rng.random() ** 1.5)
        joints.append(max(z, bottom))
    rows, high = [], top
    slip = np.zeros(2)
    cut = rng.normal(size=2) * 0.13
    for low in joints:
        t = high - low
        steps = max(2, int(t / (0.10 / fine)))
        inner = np.linspace(0.05, 0.95, steps)
        for k, shrink in [(0.0, 0.978), (0.010 / t if t > 0.05 else 0.02, 0.996), *((q, 1.0) for q in inner), (1 - (0.010 / t if t > 0.05 else 0.02), 0.992)]:
            rows.append((high - t * k, shrink * (1 + 0.006 * math.sin(k * 3.1)), slip.copy()))
        high = low
        slip = slip + rng.normal(size=2) * size * 0.012
    z = np.array([r[0] for r in rows])
    s = np.array([r[1] for r in rows])
    d = np.stack([r[2] for r in rows])
    v = np.empty((len(rows), n, 3))
    v[..., :2] = c + d[:, None] + (outline - c)[None] * s[:, None, None]
    v[..., 2] = z[:, None]
    # The top is broken a little askew.
    tilt = (outline - c) @ cut
    fade = smooth(top - 0.5, top, z)
    v[..., 2] += tilt[None] * fade[:, None]
    dish = rng.normal() * 0.012
    lid = [np.concatenate([c + (outline - c) * q, (top + tilt * q + (1 - q * q) * dish + 0.004)[:, None]], 1) for q in (0.945, 0.74, 0.40)]
    v = np.concatenate([np.stack(lid[::-1]), v]).reshape(-1, 3)
    v = np.vstack([v, [[c[0], c[1], top + dish + 0.006]]])
    v[:, :2] += lean[None] * (v[:, 2:3] - bottom)
    m = (len(v) - 1) // n
    i = np.arange(m * n).reshape(m, n)
    j = np.roll(i, -1, 1)
    quads = np.stack([i[:-1], i[1:], j[1:], j[:-1]], -1).reshape(-1, 4)
    fan = np.stack([np.full(n, len(v) - 1), i[0], j[0]], -1)
    return v, quads, fan


def columns(rng, layer, box, step, fine):
    """All pillars of a layer in one mesh. Returns vertices, quads, triangles and the tops for things that stand on them."""
    V, Q, T, tops, base = [], [], [], [], 0
    for (x, y), poly in cells(rng, *box, step):
        if y < 6.5 or len(poly) < 4:
            continue
        h = float(rock_height(layer, x, y))
        if h < -0.35:
            continue
        # Groups of neighbours break at the same height, single ones deeper.
        broken = 0.42 * float(noise(x * 0.55, y * 0.55, 1.0, 3)) + 0.26 * rng.normal() * (1.0 if rng.random() < 0.7 else 1.9)
        if layer == "coast":
            r = math.hypot(x - TERRACE["x"], y - TERRACE["y"])
            d, v = along(_STAIRS, x, y)
            if r < TERRACE["r"] + 0.15:
                if r < TERRACE["r"] - 0.9:
                    continue
                h, broken = TERRACE["z"] - 0.75, -abs(broken) * 0.3
            elif d < 1.25 and y < 20.6:
                h, broken = float(v[0]) - 0.34, -abs(broken) * 0.25
            elif d < 1.95 and y < 21:
                h = max(h, float(v[0]) - 0.05)
                broken *= 0.75
            for fall, line in enumerate(_FALLS):
                d, v = along(line, x, y)
                wide = float(v[1])
                if d < wide + step * 0.42:
                    h, broken = min(h, float(v[0]) - 0.55), -abs(broken) * 0.3
                elif d < wide + step * 1.3 and y < line[0, 1] + 0.3:
                    h, broken = max(h, min(float(v[0]) + 0.25, line[0, 2] + 0.25)) if y > 21.0 else h, broken * 0.6
        for bx, by, _, size in BOWLS:
            if math.hypot(x - bx, y - by) < size * 1.15:
                broken = 0.0
                h = float(rock_height(layer, bx, by)) if (layer == "coast") == (bx < 5) else h
        top = h + broken
        if top < -0.12:
            continue
        near = max(6.0, y)
        out = ring(poly, 0.008 + 0.016 * rng.random(), 0.020 * step / 0.5, 34 if near < 16 else 28)
        v, q, t = column(rng, out, min(-0.5, top - 0.8) if top < 6 else top - 6, top, rng.normal(size=2) * 0.006, fine * min(1.2, 14.0 / near))
        V.append(v), Q.append(q + base), T.append(t + base)
        base += len(v)
        tops.append((x, y, top))
    v = np.vstack(V)
    # Weather: every face a little uneven, edges chipped.
    k = 0.026 * fbm(v[:, 0] * 2.2, v[:, 1] * 2.2, v[:, 2] * 1.1, 4, 11)
    a = 6.283 * noise(v[:, 0] * 0.9, v[:, 1] * 0.9, v[:, 2] * 0.7, 21)
    v = v + np.stack([np.cos(a) * k, np.sin(a) * k, 0.4 * k], 1)
    chip = np.clip(fbm(v[:, 0] * 7.0, v[:, 1] * 7.0, v[:, 2] * 7.0, 2, 31) - 0.30, 0, 1)
    v[:, 2] -= 0.09 * chip
    return v, np.vstack(Q), np.vstack(T), np.array(tops)


def lathe(profile, segments=96):
    """Turn a profile of (radius, height) around z, open at both ends unless the radius is 0."""
    p = np.asarray(profile, float)
    a = np.linspace(0, 2 * math.pi, segments, endpoint=False)
    v = np.stack([p[:, None, 0] * np.cos(a), p[:, None, 0] * np.sin(a), np.repeat(p[:, 1:2], segments, 1)], -1).reshape(-1, 3)
    i = np.arange(len(p) * segments).reshape(len(p), segments)
    j = np.roll(i, -1, 1)
    return v, np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)


def tube(path, radius, sides=24, closed=False):
    """Tube along a path."""
    p = np.asarray(path, float)
    r = np.broadcast_to(np.asarray(radius, float), (len(p),))
    t = np.gradient(p, axis=0)
    if closed:
        t = np.roll(p, -1, 0) - np.roll(p, 1, 0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    n = np.zeros_like(p)
    up = np.array([0, 0, 1.0]) if abs(t[0, 2]) < 0.9 else np.array([0, 1.0, 0])
    n[0] = np.cross(np.cross(t[0], up), t[0])
    n[0] /= np.linalg.norm(n[0])
    for i in range(1, len(p)):
        n[i] = n[i - 1] - t[i] * (n[i - 1] @ t[i])
        n[i] /= np.linalg.norm(n[i])
    b = np.cross(t, n)
    a = np.linspace(0, 2 * math.pi, sides, endpoint=False)
    v = p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * n[:, None] + np.sin(a)[None, :, None] * b[:, None])
    i = np.arange(len(p) * sides).reshape(len(p), sides)
    if closed:
        i = np.vstack([i, i[:1]])
    j = np.roll(i, -1, 1)
    return v.reshape(-1, 3), np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)


def block(size, bevel, detail=7):
    """Dressed stone: a box with worn edges, centred."""
    size = np.asarray(size, float) / 2
    V, Q, base = [], [], 0
    t = np.linspace(-1, 1, detail)
    for axis in range(3):
        for sign in (-1, 1):
            u, w = np.meshgrid(t, t, indexing="ij")
            p = np.empty((detail, detail, 3))
            p[..., axis], p[..., (axis + 1) % 3], p[..., (axis + 2) % 3] = sign, u, w
            p = p.reshape(-1, 3) * size
            inner = np.clip(p, -(size - bevel), size - bevel)
            d = p - inner
            l = np.linalg.norm(d, axis=1, keepdims=True)
            V.append(inner + d / np.maximum(l, 1e-9) * bevel)
            i = np.arange(detail * detail).reshape(detail, detail) + base
            q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
            Q.append(q if sign > 0 else q[:, ::-1])
            base += detail * detail
    return np.vstack(V), np.vstack(Q)


def curved_block(r0, r1, a0, a1, z0, z1, bevel, nr=5, na=9, nz=5):
    """Stone of a ring wall or a round floor."""
    v, q = block((2, 2, 2), 0.0001, max(nr, na, nz))
    v = np.clip(v, -1, 1)
    r, w, h = (r1 - r0) / 2, (a1 - a0) / 2 * (r0 + r1) / 2, (z1 - z0) / 2
    p = v * (r, w, h)
    inner = np.clip(p, -(np.array([r, w, h]) - bevel), np.array([r, w, h]) - bevel)
    d = p - inner
    p = inner + d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9) * bevel * (np.linalg.norm(d, axis=1, keepdims=True) > 1e-9)
    rr, aa = (r0 + r1) / 2 + p[:, 0], (a0 + a1) / 2 + p[:, 1] / ((r0 + r1) / 2)
    return np.stack([rr * np.cos(aa), rr * np.sin(aa), (z0 + z1) / 2 + p[:, 2]], 1), q


def gather(parts):
    """Several meshes of quads as one."""
    V, Q, base = [], [], 0
    for v, q in parts:
        V.append(v), Q.append(q + base)
        base += len(v)
    return np.vstack(V), np.vstack(Q)


def turned(v, angle, at=(0, 0, 0), scale=1.0):
    c, s = math.cos(angle), math.sin(angle)
    return (np.asarray(v) * scale) @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + np.asarray(at)


def terrace(rng):
    """Floor of ringed stones, wall of three courses with niches, cornice."""
    T, floor, wall = TERRACE, [], []
    edges = [1.18, 1.62, 2.22, 2.86, 3.44, T["r"] + 0.10]
    for k, (a, b) in enumerate(zip(edges[:-1], edges[1:])):
        n = [12, 18, 24, 30, 36][k]
        for i in range(n):
            a0 = (i + 0.5 * (k % 2)) * 2 * math.pi / n
            lift = rng.normal() * 0.010 + (0.05 if k == 4 else 0.0)
            floor.append(curved_block(a + 0.008, b - 0.008, a0 + 0.006 / a, a0 + 2 * math.pi / n - 0.006 / a, -0.22, lift, 0.018))
    v, q = lathe([(0.0, 0.0), (0.7, 0.0), (1.13, 0.0), (1.16, -0.03), (1.16, -0.2)], 96)
    floor.append((v, q))
    for course, (z0, z1, r) in enumerate([(-0.62, -0.26, T["r"] - 0.08), (-1.02, -0.63, T["r"] - 0.06), (-1.46, -1.03, T["r"] + 0.02)]):
        n = 40
        for i in range(n):
            a0 = (i + 0.5 * (course % 2)) * 2 * math.pi / n
            wall.append(curved_block(r - 0.45, r + rng.normal() * 0.012, a0 + 0.003, a0 + 2 * math.pi / n - 0.003, z0 + 0.006, z1 - 0.006, 0.022))
    v, q = lathe([(T["r"] - 0.3, -0.26), (T["r"] + 0.02, -0.26), (T["r"] + 0.05, -0.22), (T["r"] + 0.17, -0.14), (T["r"] + 0.20, -0.10), (T["r"] + 0.20, -0.02), (T["r"] + 0.17, 0.015), (T["r"] - 0.1, 0.02)], 220)
    wall.append((v + 0.006 * fbm(v[:, 0:1] * 4, v[:, 1:2] * 4, v[:, 2:3] * 4, 3, 5), q))
    for i in range(80):
        a = (i + 0.5) * 2 * math.pi / 80
        wall.append((turned(block((0.16, 0.13, 0.13), 0.02, 5)[0], a, (math.cos(a) * (T["r"] + 0.05), math.sin(a) * (T["r"] + 0.05), -0.31)), block((0.16, 0.13, 0.13), 0.02, 5)[1]))
    at = np.array([T["x"], T["y"], T["z"]])
    return [(v + at, q) for v, q in (gather(floor), gather(wall))]


def inlay():
    """Circles and degree marks of bronze in the floor."""
    parts = []
    for r, w in ((1.40, 0.022), (2.54, 0.030), (3.15, 0.022)):
        a = np.linspace(0, 2 * math.pi, 240, endpoint=False)
        parts.append(tube(np.stack([np.cos(a) * r, np.sin(a) * r, np.full(240, 0.014)], 1), w, 8, True))
    for i in range(72):
        a, long = i * math.pi / 36, 0.42 if i % 6 == 0 else 0.20
        p = np.linspace(2.62, 2.62 + long, 6)
        parts.append(tube(np.stack([np.cos(a) * p, np.sin(a) * p, np.full(6, 0.012)], 1), 0.016 if i % 6 else 0.024, 6))
    v, q = gather(parts)
    return v + np.array([TERRACE["x"], TERRACE["y"], TERRACE["z"]]), q


def stairs(rng):
    parts = []
    path = _STAIRS
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path[:, :2], axis=0), axis=1))])
    z = TERRACE["z"] - 0.10
    n = int((path[0, 2] - path[-1, 2]) / 0.155)
    for i in range(n):
        s = length[-1] * (i + 0.5) / n
        x, y = np.interp(s, length, path[:, 0]), np.interp(s, length, path[:, 1])
        x1, y1 = np.interp(s + 0.05, length, path[:, 0]), np.interp(s + 0.05, length, path[:, 1])
        turn = math.atan2(y1 - y, x1 - x)
        z = path[0, 2] - 0.02 - 0.155 * i
        for k in range(3):       # three stones side by side
            wide = [0.72, 0.80, 0.70][(k + i) % 3]
            off = [-0.76, 0.0, 0.76][k]
            v, q = block((length[-1] / n + 0.16, wide, 0.42), 0.022, 8)
            parts.append((turned(v, turn + rng.normal() * 0.012, (x - math.sin(turn) * off, y + math.cos(turn) * off, z - 0.21 + rng.normal() * 0.008)), q))
        for side in (-1, 1):
            v, q = block((length[-1] / n + 0.02, 0.24, 0.62), 0.03, 8)
            parts.append((turned(v, turn, (x - math.sin(turn) * 1.24 * side, y + math.cos(turn) * 1.24 * side, z - 0.10 + rng.normal() * 0.01)), q))
    return gather(parts)


def pillar(height):
    """Stone foot of a fire bowl, 0 at the ground."""
    parts = []
    for (w0, w1, z0, z1) in ((0.62, 0.60, -0.5, 0.10), (0.50, 0.48, 0.10, 0.17), (0.36, 0.29, 0.17, height - 0.16), (0.36, 0.40, height - 0.16, height - 0.09), (0.46, 0.46, height - 0.09, height)):
        v, q = block((1, 1, 1), 0.035, 12)
        k = v[:, 2:3] + 0.5
        v = np.concatenate([v[:, :2] * (w0 + (w1 - w0) * k), z0 + (z1 - z0) * k], 1)
        parts.append((v, q))
    v, q = gather(parts)
    return v + 0.008 * fbm(v[:, 0:1] * 6 + height, v[:, 1:2] * 6, v[:, 2:3] * 6, 3, 9), q


def bowl(size):
    """Bronze bowl; its rim lies at 0.62 of the size above the foot."""
    k = np.array([(0.0, 0.05), (0.18, 0.05), (0.34, 0.035), (0.36, 0.0), (0.30, 0.0), (0.16, 0.06), (0.13, 0.13), (0.24, 0.19), (0.52, 0.27), (0.80, 0.42), (0.97, 0.585), (1.05, 0.60), (1.07, 0.625),
                  (1.05, 0.655), (0.97, 0.65), (0.93, 0.60), (0.76, 0.47), (0.48, 0.37), (0.0, 0.34)])
    p = np.vstack([k[:4], spline(k[4:12], 40), spline(k[11:], 40)])
    return lathe(p * size, 72)


def needle(rng, height, width, detail=60, seed=0):
    """Rock needle far out in the sea."""
    a = np.linspace(0, 2 * math.pi, 64, endpoint=False)
    t = np.linspace(0, 1, detail)
    r = width * (1 - t ** 1.7) ** 0.8 * (1 + 0.35 * np.exp(-t * 7))
    x = r[:, None] * np.cos(a) + 0.10 * width * np.sin(t * 5 + seed)[:, None]
    y = r[:, None] * np.sin(a)
    z = np.repeat((t * height)[:, None], 64, 1)
    k = fbm(x / width * 1.3, y / width * 1.3, z / width * 0.5 + seed, 5, seed)
    f = 1 + 0.55 * k
    v = np.stack([x * f, y * f, z + 0.10 * width * k - 0.4], -1).reshape(-1, 3)
    i = np.arange(detail * 64).reshape(detail, 64)
    j = np.roll(i, -1, 1)
    return v, np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)


def volcano(radius, height, n=420):
    """Cone with ravines and a broken crater. Returns also how close every point lies to a stream of lava."""
    u = np.linspace(-1, 1, n)
    x, y = np.meshgrid(u, u, indexing="ij")
    r, a = np.hypot(x, y), np.arctan2(y, x)
    ravine = fbm(np.cos(a) * 3.1, np.sin(a) * 3.1, r * 0.8, 5, 71)
    z = np.exp(-r * 3.1) * 1.32 - 0.06 + 0.10 * ravine * np.sqrt(np.clip(r, 0, 1)) * np.exp(-r * 1.6)
    z = np.where(r < 0.085, np.minimum(z, 0.90 + (r - 0.085) * 1.6 + 0.05 * noise(a * 1.5, 0, 0, 5)), z)
    glow = np.zeros_like(r)
    for k, (start, bend, reach) in enumerate(((-1.9, 0.35, 0.50), (-1.25, -0.30, 0.62), (-1.62, 0.12, 0.36), (-2.5, 0.2, 0.30), (-0.75, 0.25, 0.34))):
        line = start + bend * r * 2 + 0.10 * noise(r * 14, k, 0, 81)
        d = np.abs((a - line + math.pi) % (2 * math.pi) - math.pi) * r
        glow = np.maximum(glow, smooth(0.012 * (1 + r), 0.003, d) * smooth(reach, reach * 0.5, r) * smooth(0.05, 0.08, r))
    glow = np.maximum(glow, smooth(0.075, 0.03, r))
    v = np.stack([x * radius, y * radius, z * height], -1).reshape(-1, 3)
    i = np.arange(n * n).reshape(n, n)
    return v, np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4), glow.reshape(-1)


def ribbon(line, across=20, wide=1.0):
    """Surface of a lava fall."""
    p = spline(line, 120)
    t = np.gradient(p[:, :3], axis=0)
    side = np.stack([-t[:, 1], t[:, 0], 0 * t[:, 0]], 1)
    l = np.linalg.norm(side, axis=1, keepdims=True)
    side = side / np.maximum(l, 1e-6)
    side = np.where(side[:, :1] < 0, -side, side)
    k = np.linspace(-1, 1, across + 1)
    v = p[:, None, :3] + side[:, None] * (k[None, :, None] * p[:, None, 3:4] * wide)
    v[..., 2] += 0.05 * (1 - k[None] ** 2)
    i = np.arange(120 * (across + 1)).reshape(120, across + 1)
    return v.reshape(-1, 3), np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
