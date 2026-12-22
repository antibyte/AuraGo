"""Mission terminal: a manta-shaped shell on four sculpted legs over the glazed hall, landing disc on top, trumpet control tower.
Origin plan (43, 36); hall x +-13, z -8.5..6.5, ceiling 6.1, doors at -9, -3, 3, 9."""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np
from kit import *
from forms import *


def shell_y(x, z):
    """Height of the roof surface: high along the nose, saddles between the legs, wings dipping to the corners."""
    u, v = x / 18.5, (z + .5) / 14.0; r = np.sqrt(u * u + v * v); corner = np.abs(u * v) * 4
    return 9.6 + 1.5 * (1 - np.clip(r, 0, 1) ** 2) + .9 * v * v * np.sign(v) + .5 * u * u - 2.3 * np.clip(corner, 0, 1.4) ** 1.6 * smooth(.45, 1.05, r)


def build(M, G, q):
    podium(M, 28, 25.5, 58, 46.5, [(43, 23)], q, at=(43, 36)); b = .88; n = {0: 160, 1: 72, 2: 32}[q]
    facade(M, G, (13, 6.5), (-13, 6.5), b, 6.1, 26, q, gaps=[(13 - x, 4, 3.5) for x in (-9, -3, 3, 9)]); facade(M, G, (13, -8.5), (13, 6.5), b, 6.1, 15, q); facade(M, G, (-13, 6.5), (-13, -8.5), b, 6.1, 15, q); facade(M, G, (-13, -8.5), (13, -8.5), b, 6.1, 18, q)
    plate(M, outline(n, 13.6, 8.1, p=9), 6.65, .5, at=(0, -1), light=False)
    # Shell: polar grid with a flowing rim; stone above, timber ribs below, bronze lip.
    w = np.linspace(0, TAU, n, endpoint=False); rim = outline(n, 18.6, 13.6, p=2.5, wave=.055, lobes=4, phase=math.pi); rim = rim * (1 + .05 * np.cos(2 * w))[:, None] + np.array([0, .4]); k = {0: 12, 1: 7, 2: 4}[q]; ts = np.linspace(.42, 1, k)
    up = np.array([rise(rim * t, shell_y(rim[:, 0] * t, rim[:, 1] * t)) for t in ts]); thick = np.interp(ts, [.42, .8, 1], [.95, .7, .16])[:, None]; lo = up.copy(); lo[..., 1] -= thick
    M.grid(up[::-1], 'stone', close_u=True); M.grid(lo, 'wood', close_u=True); M.grid(np.array([lo[-1], (lo[-1] + up[-1]) / 2 + rise(normals2(rim) * .12, 0), up[-1]]), 'bronze', close_u=True)
    if q == 0:
        for j in range(0, n, 2): M.tube(np.array([lo[i][j] - np.array([0, .06, 0]) for i in range(1, k)]), .075, 'wood', 4)
        M.tube(lo[-2] - np.array([0, .10, 0]), .045, 'warm', 5, closed=True)
    # Drum with a glass skylight ring and the landing disc.
    y0 = 10.6; M.revolve([(7.3, 9.4), (7.5, y0 + .5), (7.3, y0 + .8)], 'stone', n // 2); G.revolve([(7.2, y0 + .75), (8.3, y0 + 1.75)], 'glass', n // 2)
    M.revolve([(6.6, y0 + 1.2), (8.6, y0 + 1.72), (9.25, y0 + 1.95), (9.35, y0 + 2.1), (9.25, y0 + 2.25), (8.9, y0 + 2.27), (8.6, y0 + 2.27), (6.2, y0 + 2.27), (6.0, y0 + 2.28), (4.3, y0 + 2.28), (4.18, y0 + 2.285), (1.25, y0 + 2.285), (1.15, y0 + 2.29), (0, y0 + 2.29)], 'stone', n // 2, mats=['bronze', 'bronze', 'stone', 'stone', 'stone', 'warm', 'paving', 'bronze', 'paving', 'bronze', 'stone', 'bronze', 'paving'])
    if q < 2:
        Y = y0 + 2.31
        for i in range(8): a = i * TAU / 8; L = 5.7 if i % 2 == 0 else 3.9; wd = .5 if i % 2 == 0 else .34; d = np.array([math.sin(a), math.cos(a)]); e = np.array([d[1], -d[0]]); p = [d * .9 - e * .0, d * 1.7 + e * wd, d * L, d * 1.7 - e * wd]; M.grid([[(p[0][0], Y, p[0][1]), (p[1][0], Y, p[1][1])], [(p[3][0], Y, p[3][1]), (p[2][0], Y, p[2][1])]], 'bronze', flip=True)
        for i in range(24): a = i * TAU / 24; M.revolve([(.11, y0 + 2.26), (.09, y0 + 2.4), (0, y0 + 2.43)], 'aqua' if i % 3 == 0 else 'bronze', 6, at=(9.0 * math.sin(a), 0, 9.0 * math.cos(a)))
    # Legs: four sweeping blades from the ground beside the podium into the wings, two at the back wrap the hall.
    m = {0: 30, 1: 16, 2: 7}[q]; t = np.linspace(0, 1, m)
    for sx in (-1, 1):
        for sz in (-1, 1):
            foot = np.array([sx * 15.6, .0, 11.7 if sz > 0 else -12.0]); roof = lambda k, d: np.array([foot[0] * k, float(shell_y(foot[0] * k, foot[2] * k)) - d, foot[2] * k]); keys = [foot, foot * [1.0, 1, 1.0] + [0, 2.2, 0], foot * [.955, 1, .955] + [0, 4.6, 0], roof(.86, .85), roof(.74, .85), roof(.60, 1.0)]
            P = curve(keys, m); d = np.array([sx * .75, .55, sz * .62]); sweep(M, P, 1.3 + 3.4 * smooth(.35, .95, t), .85 - .5 * t, q, up=np.stack([d * (1 - a) + np.array([0, 1, 0]) * a for a in smooth(.45, .8, t)]), bulge=.10 ); M.revolve([(1.35, -.1), (1.35, .28), (1.2, .4), (.8, .42)], 'stone', max(n // 6, 6), at=foot * [1, 0, 1])
    # Control tower: twisted trumpet with a glazed cab.
    tx, tz = 14.3, -9.4; mt = {0: 30, 1: 16, 2: 7}[q]; h = np.linspace(.9, 20.6, mt); prof = [(.9, 1.55), (5, 1.05), (11, .85), (16, 1.35), (19, 2.5), (20.6, 3.3)]
    for i in range(5): a = i * TAU / 5 + .9 * smooth(2, 20, h); r = spline(prof, h); sweep(M, np.stack([tx + r * np.sin(a), h, tz + r * np.cos(a)], -1), np.minimum(1.05 + .2 * smooth(14, 20, h), r * 1.15), .24, q, up=np.stack([np.sin(a), 0 * h, np.cos(a)], -1), bulge=.1, across=5 if q == 0 else 3)
    c = max(n // 3, 12); M.revolve([(.6, .9), (.45, 10), (.6, 19.5)], 'dark', 10, at=(tx, 0, tz)); M.revolve([(1.0, 19.4), (3.0, 20.3), (3.75, 20.75), (3.8, 20.95), (3.6, 21.05), (0, 21.05)], 'bronze', c, at=(tx, 0, tz), mats=['bronze', 'warm', 'stone', 'stone', 'paving'])
    G.revolve([(3.05, 21.0), (3.55, 23.1)], 'glass', c, at=(tx, 0, tz)); M.revolve([(2.4, 23.0), (3.7, 23.15), (4.25, 23.4), (4.25, 23.6), (3.6, 23.85), (1.2, 24.2), (.5, 24.6), (.12, 27.5), (0, 27.6)], 'stone', c, at=(tx, 0, tz), mats=['warm', 'bronze', 'stone', 'stone', 'stone', 'bronze', 'bronze', 'aqua'])
    if q < 2:
        for i in range(12): a = i * TAU / 12; M.tube([(tx + 3.07 * math.sin(a), 21.0, tz + 3.07 * math.cos(a)), (tx + 3.57 * math.sin(a), 23.15, tz + 3.57 * math.cos(a))], .05, 'bronze', 4, caps=False)
    if q == 0:
        for x in (-14.2, 14.2):
            for z in (-6, -1, 4): M.revolve([(.45, .88), (.62, 1.05), (.8, 1.55), (.7, 1.55), (0, 1.48)], 'stone', 18, at=(x, 0, z), mats=['bronze', 'stone', 'stone', 'soil']) if not (x > 0 and z == -6) else None; Mesh.plant('palm' if z == -1 else 'monstera', x, 1.46, z, .38 if z == -1 else .9) if not (x > 0 and z == -6) else None
        for i in range(26):
            a = i * TAU / 26; j = int(a / TAU * n) % n; p = rim[j] * .62
            if abs(math.sin(a)) > .3: Mesh.plant(('shrub', 'fern', 'bougain', 'grass')[i % 4], p[0], float(shell_y(p[0], p[1])) - .05, p[1], .75)


main('mission-terminal', build, [('far', (30, 17, 40), (0, 9, 0), 28), ('near', (-6, 2.6, 24), (2, 6, 0), 21)])
