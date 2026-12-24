"""Ground of the four small islands the visitor can land on: trails, standing places, beaches (numpy only).

The last part dredges the harbour fairway for the boat. Used by island.py (heights and masks) and by models/isles.py (which sets steps, jetties and props on this ground).
World metres; heights above the sea. The runtime table ui/js/desktop/apps/sysworld-isles.js repeats these places."""
import numpy as np

def S(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# trail: (x, z, height) from the foot of the jetty; pads: (x, z, radius, height); jetty: foot x, z, outward direction, segments of 4 m
ISLES = {
    'light': dict(centre=(56, 226), reach=34, jetty=(46.6, 209.2, (-.12, -.993), 4),
                  trails=[[(46.6, 209.2, .62), (47.4, 213.0, 1.6), (51.6, 215.6, 3.2), (56.6, 216.4, 4.9), (58.6, 220.2, 6.2), (56.0, 223.4, 6.6)], [(56.0, 226.0, 6.6), (61.5, 229.6, 6.1), (64.6, 232.6, 5.6)]],
                  pads=[(55.0, 228.0, 6.4, 6.6), (65.2, 233.4, 3.4, 5.5)]),
    'palms': dict(centre=(196, 90), reach=42, jetty=(212.6, 104.6, (.92, .39), 4), crown=3.0,
                  trails=[[(212.6, 104.6, .62), (208.6, 102.6, 1.3), (204.0, 98.6, 2.0), (200.4, 94.6, 2.35)], [(200.4, 94.6, 2.35), (193.6, 92.6, 2.9), (189.2, 92.4, 2.0), (184.8, 92.2, 1.0)]],
                  pads=[(199.4, 93.4, 4.6, 2.35), (184.6, 92.4, 4.6, 1.0)]),
    'bank': dict(centre=(232, 41), reach=23, jetty=(238.4, 47.2, (.55, .835), 3), bank=((-.866, .5), 19, 9.5, 1.55),
                 trails=[[(238.4, 47.2, .62), (235.4, 43.6, 1.15), (230.4, 42.6, 1.45), (224.6, 45.4, 1.2)], [(235.4, 43.6, 1.15), (240.8, 37.8, 1.2), (244.6, 34.8, .95)]],
                 pads=[(244.4, 35.0, 2.6, .95), (229.6, 42.4, 6.0, 1.40)]),
    'ruin': dict(centre=(-198, 95), reach=46, jetty=(-178.8, 98.4, (.995, .10), 4), squash=(3.0, .355),
                 trails=[[(-178.8, 98.4, .62), (-182.0, 99.2, 1.4), (-186.4, 102.4, 3.2), (-191.6, 104.4, 5.2), (-196.8, 103.2, 7.4), (-200.0, 99.4, 9.4), (-200.6, 96.2, 10.2)], [(-200.6, 91.0, 10.2), (-193.6, 88.4, 10.0), (-188.6, 87.4, 9.6)]],
                 pads=[(-200.8, 89.8, 9.0, 10.2), (-188.0, 87.2, 2.7, 9.6)]),
}


def trail_at(X, Z, pts):
    """Distance to a trail and the trail's height at the nearest place."""
    best = np.full(np.shape(X), 1e9); high = np.zeros(np.shape(X))
    for (ax, az, ah), (bx, bz, bh) in zip(pts, pts[1:]):
        dx, dz = bx - ax, bz - az; t = np.clip(((X - ax) * dx + (Z - az) * dz) / (dx * dx + dz * dz), 0, 1); d = np.hypot(X - ax - t * dx, Z - az - t * dz); k = d < best
        best = np.where(k, d, best); high = np.where(k, ah + t * (bh - ah), high)
    return best, high


def smooth_trail(pts, n=8):
    """Catmull-Rom through the points, so that trails bend like foot paths."""
    p = np.array([pts[0]] + list(pts) + [pts[-1]], float); out = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1:i + 3]
        for t in np.arange(n) / n: out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [tuple(q) for q in out] + [tuple(map(float, pts[-1]))]


def shape(X, Z, h, n1, n3):
    """Returns the new heights and a 0..1 mask of trodden ground."""
    h = h.copy(); trod = np.zeros_like(h)
    for name, I in ISLES.items():
        cx, cz = I['centre']; near = np.hypot(X - cx, Z - cz); mine = near < I['reach'] + 10; fade = S(I['reach'] + 9, I['reach'], near)
        if not mine.any(): continue
        g = h.copy()
        if 'squash' in I: lo, k = I['squash']; g = np.where(g > lo, lo + (g - lo) * k, g)
        if 'crown' in I: g = np.where(g > .4, .4 + (I['crown'] - .4) * (1 - np.exp(-(g - .4) / (I['crown'] - .4) * 1.15)) + .28 * n3 * S(.6, 1.8, g), g)
        if 'bank' in I:
            (ax, az), a, b, top = I['bank']; u = (X - cx) * ax + (Z - cz) * az; v = -(X - cx) * az + (Z - cz) * ax; v = v + .016 * u * u - 2.0 + 1.6 * n1 + .6 * n3; r = np.hypot(u / a, v / b)
            sand = top * (1 - r ** 2.2) - np.maximum(r - 1, 0) * 1.8 + .10 * n3; g = np.where((g > 0) | (r < 1.25), sand, np.maximum(g, sand))
        h = np.where(mine, h + (g - h) * fade, h)
        for x, z, r, y in I['pads']: d = np.hypot(X - x, Z - z) + .35 * n3; k = S(r + 4.2, r, d); h = h + (y - h) * k; trod = np.maximum(trod, S(r + .7, r - .5, d) * .85)
        for pts in I['trails']: d, y = trail_at(X, Z, smooth_trail(pts)); k = S(3.6, 1.15, d); h = h + (y - h) * k; trod = np.maximum(trod, S(1.55, .75, d + .22 * n3))
        jx, jz, (ox, oz), k = I['jetty']; u = (X - jx) * ox + (Z - jz) * oz; v = np.abs(-(X - jx) * oz + (Z - jz) * ox)
        lane = S(9, 4, v) * S(3.5, 8, u) * S(40, 30, u); h = np.where(lane > 0, np.minimum(h, h + (-2.4 - h) * lane), h)      # water under the hull
        under = S(4.5, 2.2, v) * S(-.5, 1.2, u) * S(6, 3, u); h = np.where(under > 0, np.minimum(h, h + (.35 - .42 * np.clip(u, 0, 9) - h) * under), h)
    return fairway(X, Z, h, n1, n3), trod


# The dredged way out of the harbour, between the channel buoys (sysworld-harbour.js ISLAND_BUOYS): middle line, half width, depth.
FAIRWAY = dict(line=[(18, 84), (15, 98), (14, 124)], half=21, soft=15, depth=2.9)


def fairway(X, Z, h, n1, n3):
    d, _ = trail_at(X, Z, [(x, z, 0) for x, z in FAIRWAY['line']])
    k = S(FAIRWAY['half'] + FAIRWAY['soft'], FAIRWAY['half'], d + 3.5 * n1 + 1.2 * n3) * (h < 0)
    return np.where(k > 0, np.minimum(h, h + (-FAIRWAY['depth'] + .35 * n1 + .25 * n3 - h) * k), h)
