"""Agent spire: four ivory legs twist up around a glass core, cradle the sky deck at 72.2 m and close in a crown.
blender -b -P spire.py -- <work dir> [preview]   Local origin = plan (0, -12), podium top .88 m (sysworld-lobbies.js)."""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np
from kit import *
OUT = sys.argv[sys.argv.index('--') + 1]; PREVIEW = 'preview' in sys.argv
R_LEG = [(.6, 13.2), (3, 11.6), (7, 9.3), (13, 7.5), (22, 6.5), (36, 6.0), (50, 6.1), (60, 7.4), (68, 9.3), (74, 10.2), (80, 9.4), (87, 6.6), (93, 3.9), (99, 1.9), (103, .9)]
R_CORE = [(5.4, 7.0), (10, 6.2), (18, 5.45), (30, 5.0), (46, 4.9), (58, 5.3), (66, 6.3), (71.4, 7.8)]
TWIST = math.pi


def leg_angle(h, k): return math.pi / 4 + k * math.pi / 2 + TWIST * smooth(7, 73, h) * 1.0 + .35 * smooth(76, 103, h)


def ribbon(M, h, ang, rad, width, thick, lean, across, mat='stone', rim='bronze'):
    """Sheet along heights h: centre at (rad, ang), width measured around the tower, `lean` tips the outer edge up."""
    h = np.asarray(h, float); C = np.stack([rad * np.sin(ang), h, rad * np.cos(ang)], -1)
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); O = np.stack([np.sin(ang), 0 * h, np.cos(ang)], -1)
    W = np.cross(T, O); W /= np.linalg.norm(W, axis=1, keepdims=True); N = np.cross(W, T); N *= np.sign((N * O).sum(1, keepdims=True))
    c, s = np.cos(lean)[:, None], np.sin(lean)[:, None]; W, N = W * c + N * s, N * c - W * s
    u = np.linspace(-1, 1, across); P = C[:, None] + W[:, None] * (u[None, :, None] * width[:, None, None] / 2) - N[:, None] * ((u ** 2)[None, :, None] * width[:, None, None] * .13)
    dn = N[:, None] + W[:, None] * (u[None, :, None] * .52); dn /= np.linalg.norm(dn, axis=2, keepdims=True)
    # Orientation: the shell expects across x along to face outward.
    test = np.cross(P[1, across // 2 + 1] - P[1, across // 2], P[2, across // 2] - P[1, across // 2])
    if test @ N[1] < 0: P = P[:, ::-1]; dn = dn[:, ::-1]
    M.shell(P, dn, thick, mat, rim=rim, round_=5 if across > 5 else 3 if across > 3 else 1); return C, W, N


def build(q):
    seg = {0: 84, 1: 40, 2: 18}[q]; across = {0: 9, 1: 5, 2: 3}[q]; M = Mesh(); G = Mesh()
    # Legs: feet on the diagonals, closing in a crown of four tips.
    h = np.concatenate([np.linspace(.5, 12, seg // 4, endpoint=False), np.linspace(12, 103, seg - seg // 4)])
    for k in range(4):
        w = spline([(.5, 2.5), (6, 2.7), (14, 3.5), (30, 3.3), (50, 3.1), (64, 4.3), (74, 4.9), (84, 3.6), (95, 1.7), (103, .16)], h)
        t = spline([(.5, 1.25), (8, 1.0), (30, .72), (74, .55), (95, .3), (103, .1)], h)
        ribbon(M, h, leg_angle(h, k), spline(R_LEG, h), w, t, .30 * smooth(52, 76, h) - .10, across)
        # Footing: a honed plinth that the leg grows out of.
        a = leg_angle(np.array([.5]), k)[0]; f = np.array([math.sin(a), math.cos(a)])
        M.revolve([(1.9, .70), (1.9, .98), (1.72, 1.12), (1.2, 1.2)], 'stone', 20 if q < 2 else 8, at=(13.3 * f[0], .0, 13.3 * f[1]))
    # Leaves: flame-like sails between the legs, tips turning free at different heights.
    for k, (top, start) in enumerate([(55, 11.5), (62, 9.5), (50, 9.5), (66, 9.5)]):
        n = seg * 2 // 3; hh = np.linspace(start, top, n); s = (hh - start) / (top - start)
        a = leg_angle(hh, k) - math.pi / 4 + .10 * s; r = spline(R_LEG, hh) * .985 - .25 + 4.2 * smooth(.62, 1, s) ** 1.6 + .4 * (1 - smooth(0, .15, s))
        ribbon(M, hh, a, r, .12 + 2.75 * smooth(0, .3, s) * (1 - smooth(.62, 1, s) ** 1.3) + .02, .15 + .4 * smooth(0, .15, s) * (1 - smooth(.75, 1, s)), .12 + .75 * smooth(.6, 1, s), max(across - 2, 3))
    # Glass core with twisted bronze mullions and floor rings; u counts bays, v counts floors for the window shader.
    sides = {0: 48, 1: 32, 2: 16}[q]; floors = np.arange(5.4, 71.5, 3.3); hc = np.linspace(5.4, 71.4, {0: 61, 1: 31, 2: 13}[q]); rc = spline(R_CORE, hc)
    ph = np.linspace(0, 2 * np.pi, sides, endpoint=False); tw = TWIST * .5 * smooth(7, 73, hc)
    A = ph[None] + tw[:, None]; P = np.stack([rc[:, None] * np.sin(A), np.repeat(hc[:, None], sides, 1), rc[:, None] * np.cos(A)], -1)
    G.grid(P, 'glass', np.stack(np.broadcast_arrays(ph[None] / (2 * np.pi) * 24 * 1.5, (hc[:, None] - 5.4)), -1), close_u=True)
    if q < 2:
        for j in range(24 if q == 0 else 12):
            hm = np.linspace(5.4, 71.6, 60 if q == 0 else 24); a = j * 2 * np.pi / (24 if q == 0 else 12) + TWIST * .5 * smooth(7, 73, hm); r = spline(R_CORE, np.minimum(hm, 71.4)) + .06
            M.tube(np.stack([r * np.sin(a), hm, r * np.cos(a)], -1), .085 if j % 2 else .13, 'bronze', 5 if q == 0 else 4, caps=False)
        for f in floors[1:]:
            r = float(spline(R_CORE, f)); M.revolve([(r - .55, f - .22), (r + .12, f - .18), (r + .17, f - .02), (r + .12, f + .1), (r - .55, f + .1)], 'bronze' if q else 'stone', sides, mats=['warm', 'bronze', 'bronze', 'stone'] if q == 0 else None)
    M.revolve([(1.9, 5.2), (1.7, 40), (1.9, 71)], 'dark', 12)
    # Sky deck: walkable ring 4.2..8 m at 72.2 m, bronze bowl below, glass guard.
    d = 72.2; sd = {0: 72, 1: 40, 2: 20}[q]
    M.revolve([(5.2, 68.6), (6.6, 69.6), (8.1, 71.1), (8.7, 71.75), (8.85, 72.0), (8.85, 72.16), (8.7, d), (3.4, d)], 'bronze', sd, mats=['bronze', 'bronze', 'bronze', 'warm', 'stone', 'stone', 'paving'])
    M.revolve([(4.15, d), (4.15, d + .5), (3.9, d + .62), (3.4, d + .62), (2.6, d + 3.9), (1.7, d + 9)], 'stone', sd // 2, mats=['bronze', 'stone', 'stone', 'glass', 'glass'])
    gap = .15 if q < 2 else .15
    G.revolve([(8.45, d + .05), (8.45, d + 1.12)], 'glass', sd, a0=math.pi / 2 + gap, a1=math.pi / 2 - gap + 2 * math.pi)
    rail = np.linspace(math.pi / 2 + gap, math.pi / 2 - gap + 2 * math.pi, sd); M.tube(np.stack([8.45 * np.sin(rail), 0 * rail + d + 1.15, 8.45 * np.cos(rail)], -1), .05, 'bronze', 6)
    # Crown: light needle held by the four tips.
    M.revolve([(1.5, 80), (.9, 88), (.5, 96), (.28, 104), (.05, 116)], 'bronze', 12); G.revolve([(2.5, 76), (2.2, 84), (1.3, 92), (.62, 99)], 'glass', 24)
    M.revolve([(0.0, 105.0), (.62, 105.5), (.8, 106.2), (.62, 106.9), (0, 107.4)], 'aqua', 16)
    # Lift guide: open lattice mast east of the tower, clear of the cab (x 8.5..11.1).
    if q < 2:
        for z in (-1.28, 1.28): M.tube([(11.35, .88, z), (11.35, 75.4, z)], .11, 'bronze', 6)
        for i, y in enumerate(np.arange(.9, 73, 3.0)):
            s = 1 if i % 2 else -1; M.tube([(11.35, y, -1.28 * s), (11.35, y + 3, 1.28 * s)], .05, 'bronze', 5, caps=False); M.box((11.35, y, 0), (.12, .12, 2.56), 'bronze')
        for y in (18.5, 35, 51.5): M.tube([(11.3, y, 0), (float(spline(R_CORE, y)), y + .6, 0)], .13, 'bronze', 6)
        M.tube([(11.35, 75.4, -1.28), (11.0, 76.2, 0), (11.35, 75.4, 1.28)], .11, 'bronze', 6)
    # Podium with six risers in front, honed edge and a recessed light line.
    b = .88; st = b / 6; o = 11.5; M.box((0, b / 2 - .06, 0), (2 * o, b + .10, 2 * o), 'stone', bevel=.05 if q == 0 else 0, top='paving')
    for i in range(5): M.box((0, (b - st * (i + 1)) / 2 - .05, o + .32 * i + .16), (7.5, b - st * (i + 1) + .1, .32), 'stone', bevel=.02 if q == 0 else 0, top='paving')
    for sx in (-1, 1): M.box((sx * 4.15, .42, o + .85), (.75, 1.06, 1.9), 'stone', bevel=.05 if q == 0 else 0); M.box((sx * 4.15, .98, o + .85), (.55, .1, 1.7), 'soil')
    if q == 0:
        for sx, sz, yaw, L in ((0, -1, 0, 23), (-1, 0, math.pi / 2, 23), (1, 0, math.pi / 2, 23)): M.box((sx * (o + .015), .2, sz * (o + .015)), (L - .6, .05, .03), 'warm', yaw=yaw)
    # Entrance hall: glazed 15 x 15 m room, bronze fins, door portal 4 x 3.5 m, timber canopy, glass vault up to the core.
    H = 5.0; r = 7.5
    for sx, sz in ((0, 1), (1, 0), (0, -1), (-1, 0)):
        yaw = math.atan2(sx, sz); c, s = math.cos(yaw), math.sin(yaw); place = lambda x, y, z: (x * c + z * s, y, -x * s + z * c)
        spans = [(-7.5, -2.1), (2.1, 7.5)] if sz == 1 else [(-7.5, 7.5)]
        for x0, x1 in spans: G.grid([[place(x0, b, r), place(x1, b, r)], [place(x0, H, r), place(x1, H, r)]], 'glass', [[(x0, 0), (x1, 0)], [(x0, H - b), (x1, H - b)]])
        if sz == 1: G.grid([[place(-2.1, b + 3.62, r), place(2.1, b + 3.62, r)], [place(-2.1, H, r), place(2.1, H, r)]], 'glass', [[(-2.1, 3.6), (2.1, 3.6)], [(-2.1, 4.1), (2.1, 4.1)]])
        if q < 2:
            for x in np.arange(-7.5, 7.51, 1.25 if q == 0 else 2.5):
                if sz == 1 and abs(x) < 2.0: continue
                M.box(place(x, (b + H) / 2, r + .08), (.07, H - b, .34), 'bronze', yaw=yaw)
            M.box(place(0, b + .1, r), (15 if sz != 1 else .01, .2, .16), 'bronze', yaw=yaw)
            if sz == 1:
                for x in (-4.8, 4.8): M.box(place(x, b + .1, r), (5.4, .2, .16), 'bronze', yaw=yaw)
                for x in (-2.15, 2.15): M.box(place(x, b + 1.85, r + .1), (.24, 3.7, .7), 'bronze', yaw=yaw, bevel=.03 if q == 0 else 0)
                M.box(place(0, b + 3.68, r + .1), (4.54, .24, .7), 'bronze', yaw=yaw, bevel=.03 if q == 0 else 0); M.box(place(0, b + 3.53, r + .3), (3.9, .04, .12), 'warm', yaw=yaw)
    n = {0: 96, 1: 48, 2: 24}[q]; w = np.linspace(0, 2 * np.pi, n, endpoint=False)
    def outline(rr, p=3.2): c, s = np.cos(w), np.sin(w); k = (np.abs(c) ** p + np.abs(s) ** p) ** (-1 / p); return rr * k * s, rr * k * c
    def ring(rr, y, lift=0): x, z = outline(rr); e = 1 + .0 * w; return np.stack([x, y + lift * np.cos(2 * w) ** 2 * 1.0, z], -1)
    # Canopy lifts over the four entrances' axes and dips toward the legs.
    M.grid(np.stack([ring(7.4, 5.02), ring(9.0, 5.06, .28), ring(10.2, 5.2, .75), ring(10.5, 5.32, .9), ring(10.5, 5.46, .9), ring(10.2, 5.6, .85), ring(8.6, 5.75, .5), ring(7.2, 6.1, .2)]), 'stone', close_u=True, flip=False, mats=lambda i, j: ['wood', 'wood', 'bronze', 'bronze', 'bronze', 'stone', 'stone'][i])
    G.grid(np.stack([ring(7.2, 6.1, .2) , ring(6.9, 7.6), np.stack([6.35 * np.sin(w), 0 * w + 9.6, 6.35 * np.cos(w)], -1)]), 'glass', np.stack(np.broadcast_arrays(w[None] / (2 * np.pi) * 36, np.array([0, 1.5, 3.5])[:, None]), -1), close_u=True)
    if q == 0:
        for j in range(40):   # hanging garden on the canopy
            a = (j + .5) * 2 * math.pi / 40; k = (abs(math.cos(a)) ** 3.2 + abs(math.sin(a)) ** 3.2) ** (-1 / 3.2); l = math.cos(2 * a) ** 2
            if min(abs((a - math.pi / 4 - i * math.pi / 2 + math.pi) % (2 * math.pi) - math.pi) for i in range(4)) < .16: continue
            M.plant('vine' if j % 3 else 'bougainhang', 10.15 * k * math.sin(a), 5.62 + .85 * l, 10.15 * k * math.cos(a), 1.1, a); M.plant(('fern', 'bougain', 'shrub', 'agapanthus')[j % 4], 9.0 * k * math.sin(a), 5.75 + .55 * l, 9.0 * k * math.cos(a), .9)
        for sx in (-1, 1):
            for dz in (.3, .85, 1.4): M.plant('lavender' if dz != .85 else 'agapanthus', sx * 4.15, 1.0, 11.5 + dz, .7)
        for j in range(72):   # timber fins under the canopy
            a = j * 2 * np.pi / 72; k = (abs(math.cos(a)) ** 3.2 + abs(math.sin(a)) ** 3.2) ** (-1 / 3.2); l = math.cos(2 * a) ** 2
            p = [(rr * k * math.sin(a), y + lift * l - .07, rr * k * math.cos(a)) for rr, y, lift in ((7.7, 5.02, .06), (9.0, 5.06, .28), (10.15, 5.2, .75))]; M.tube(p, .07, 'wood', 4)
        x, z = outline(9.55); M.tube(np.stack([x, 5.06 + .48 * np.cos(2 * w) ** 2, z], -1), .035, 'warm', 5, closed=True)
    return M.build(f'spire_{q}'), G.build(f'spire_glass_{q}')


reset(); done = []
for q in (0,) if PREVIEW else (0, 1, 2):
    if q == 1: save_plants(f'{OUT}/agent-spire-plants.json')
    obs = build(q)
    if not PREVIEW: bake_ao([obs[0]]); export(list(obs), f'{OUT}/agent-spire-lod{q}.glb'); [bpy.data.objects.remove(o) for o in obs]
if PREVIEW:
    print('tris', [sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs])
    preview(f'{OUT}/spire', [('far', (70, 34, 120), (0, 52, 0), 34), ('street', (14, 2.6, 42), (0, 17, 0), 22), ('door', (3, 2.6, 21), (-1, 4.6, 6), 24), ('deck', (24, 82, 30), (0, 74, 0), 32)])
