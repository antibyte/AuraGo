"""Set pieces of the four small islands, one model per island, standing on the real ground.
LAND=<height.npy> blender -b -P isles.py -- <out dir> [preview]

Coordinates: x and z from the island's centre (isles_land.ISLES), y = height above the sea. Nodes the runtime moves:
`lamp` (lantern lights), `lid`, `gold`, `flame-0..`, `chime-0..5`, `bottle`, `flag`. places.json lists obstacles, decks and stops."""
import sys, os, math, json, random; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..')); sys.path.insert(0, HERE)
import numpy as np, bpy
from kit import *
from forms import TAU, curve, outline, normals2, rise, sweep
from furniture import N, lathe, ring, pearl, pillow
from kit_parts import Kit, make, lily
from isles_land import ISLES, smooth_trail

LAND = np.load(os.environ.get('LAND', 'D:/sysworld-wonder/land/height.npy')); PLACES = {k: dict(blocks=[], decks=[], stops=[]) for k in ISLES}


class Ground:
    def __init__(self, name): self.name = name; self.I = ISLES[name]; self.cx, self.cz = self.I['centre']
    def y(self, x, z):
        """Height at island coordinates."""
        u, v = (np.asarray(x, float) + self.cx + 320) / .4 - .5, (np.asarray(z, float) + self.cz + 360) / .4 - .5; i, j = np.floor(u).astype(int), np.floor(v).astype(int); a, b = u - i, v - j
        return (LAND[j, i] * (1 - a) + LAND[j, i + 1] * a) * (1 - b) + (LAND[j + 1, i] * (1 - a) + LAND[j + 1, i + 1] * a) * b
    def at(self, X, Z, h=0): x, z = X - self.cx, Z - self.cz; return np.array([x, float(self.y(x, z)) + h, z])
    def block(self, X, Z, r): PLACES[self.name]['blocks'].append([round(X, 2), round(Z, 2), round(r, 2)])
    def deck(self, X, Z, r, y): PLACES[self.name]['decks'].append([round(X, 2), round(Z, 2), round(r, 2), round(float(y), 3)])
    def stop(self, id, X, Z, r): PLACES[self.name]['stops'].append([id, round(X, 2), round(Z, 2), r])


def placed(M, at, yaw, fn, lean=None):
    """Builds with fn at the origin, then leans, turns and moves it."""
    m = M.mark(); fn(); c, s = math.cos(yaw), math.sin(yaw)
    def go(v):
        if lean is not None: v = v @ lean.T
        return np.stack([v[:, 0] * c + v[:, 2] * s, v[:, 1], -v[:, 0] * s + v[:, 2] * c], -1) + np.array(at, float)
    M.move(m, go)
def rot(ax, a): c, s = math.cos(a), math.sin(a); return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax])
def stone(M, c, s, q, mat='ashlar', seed=0, yaw=0):
    """Weathered block: a box whose corners are worn unevenly."""
    r = np.random.default_rng(seed); n, k = N(q, 14, 10, 6), N(q, 6, 4, 3); o = outline(n, .5, .5, 6); P = np.array([rise(o * (1 - .12 * abs(2 * t - 1) ** 4), t - .5) for t in np.linspace(0, 1, k)]); P = P + r.normal(0, .022, P.shape); m = M.mark(); M.grid(P, mat, close_u=True, caps=True); cy, sy = math.cos(yaw), math.sin(yaw); M.move(m, lambda v: np.stack([v[:, 0] * s[0] * cy + v[:, 2] * s[2] * sy, v[:, 1] * s[1], -v[:, 0] * s[0] * sy + v[:, 2] * s[2] * cy], -1) + np.array(c, float))


def jetty(K, G, q):
    """Plank jetty with round piles, ropes, bronze bollards, a ladder on the berth side, a life ring and a lantern at its head."""
    M = K['structure']; X, Z, (ox, oz), seg = G.I['jetty']; L = seg * 4; f = lambda u, v, y: np.array([X - G.cx + ox * u - oz * v, y, Z - G.cz + oz * u + ox * v]); yaw = math.atan2(-oz, ox); r = random.Random(3); n = N(q, int(L / .30), int(L / .60), seg)
    for i in range(n): u = -.7 + (i + .5) * (L + .7) / n; M.box(f(u, r.uniform(-.03, .03) if q == 0 else 0, .55 + (r.uniform(-.006, .006) if q == 0 else 0)), ((L + .7) / n * (.93 if q < 2 else 1), .065, 2.2 + (r.uniform(-.05, .05) if q == 0 else 0)), 'wood', yaw=yaw, bevel=.012 if q == 0 else 0)
    for v in (-.80, .80): M.box(f(L / 2 - .3, v, .43), (L + .4, .17, .13), 'wood', yaw=yaw)
    for i in range(seg + 1):
        u = min(max(i * 4 - .1, .1), L - .15)
        for v in (-1.08, 1.08): p = f(u, v, 0); b = float(G.y(p[0], p[2])); lathe(M, [(.135, b - .5), (.125, 1.06), (.155, 1.10), (.155, 1.17), (0, 1.24)], q, 'wood', (p[0], 0, p[2]), (14, 9, 6), ['wood', 'bronze', 'bronze', 'bronze'])
        if q < 2: M.box(f(u, 0, .30), (.12, .14, 2.2), 'wood', yaw=yaw)
    if q < 2:
        for i in range(seg):
            a, b = max(i * 4 - .1, .1), min(i * 4 + 3.9, L - .15); M.tube(curve([f(a, 1.08, .98), f(a * .75 + b * .25, 1.08, .82), f((a + b) / 2, 1.08, .76), f(a * .25 + b * .75, 1.08, .82), f(b, 1.08, .98)], 13), .022, 'rope', N(q, 7, 4, 3))
        for u in (L - 7.2, L - 1.6): p = f(u, -.86, .585); lathe(M, [(.11, 0), (.10, .02), (.055, .05), (.050, .16), (.105, .20), (.10, .24), (0, .26)], q, 'bronze', p, (20, 10, 5)); w = np.linspace(0, 3 * TAU, 40); M.tube(np.stack([p[0] + .085 * np.sin(w), p[1] + .05 + .10 * w / (3 * TAU), p[2] + .085 * np.cos(w)], -1), .017, 'rope', 5)
        for v in (-.20, .20): M.tube([f(L - 4.4 + v, -1.16, 1.15), f(L - 4.4 + v, -1.20, .60), f(L - 4.4 + v, -1.20, -1.0)], .022, 'steel', N(q, 8, 5, 3))
        for y in np.arange(-.8, .6, .28): M.tube([f(L - 4.6, -1.20, y), f(L - 4.2, -1.20, y)], .016, 'steel', 6)
        for i in range(3): M.tube([f(L - 9 + 3.2 * i, -1.20, .42), f(L - 9 + 3.2 * i, -1.22, -.12)], [.085, .085], 'white', N(q, 14, 8, 5))          # fenders
    # Head lantern and life ring.
    p = f(L - .35, .86, .585); M.tube(curve([p, p + [0, 1.4, 0], p + [0, 2.25, 0], p + [0, 2.62, 0] + (f(0, -.28, 0) - f(0, 0, 0)), p + [0, 2.50, 0] + (f(0, -.52, 0) - f(0, 0, 0))], N(q, 22, 12, 6)), np.linspace(.050, .022, N(q, 22, 12, 6)), 'bronze', N(q, 10, 6, 4)); tip = p + [0, 2.42, 0] + (f(0, -.52, 0) - f(0, 0, 0)); lily(M, tip, .19, q); pearl(K['lamp'], tip + [0, -.02, 0], .082, q)
    if q < 2:
        c = p + [0, 1.02, 0] + (f(-.12, 0, 0) - f(0, 0, 0)); w = np.linspace(0, TAU, N(q, 32, 16, 8), endpoint=False); e = f(0, 1, 0) - f(0, 0, 0); R = np.array([c + e * .27 * math.cos(a) + np.array([0, .27, 0]) * math.sin(a) for a in w])
        k = len(w); M.grid(np.array([[c + (R[j] - c) * (1 + .22 * math.cos(b)) + (f(1, 0, 0) - f(0, 0, 0)) * -.052 * math.sin(b) for j in range(k)] for b in np.linspace(0, TAU, N(q, 10, 6, 4), endpoint=False)]), 'white', close_u=True, close_v=True, mats=lambda i, j: 'lacquer' if (j * 8 // k) % 2 else 'white')
    G.stop('berth', X + ox * (L - 3.6), Z + oz * (L - 3.6), 3.2)


def steps(M, G, q, pts, mat='stone', rail=None, wide=1.35):
    """Worn slabs along a trail: steps where it climbs, stepping stones where it is level."""
    T = np.array(smooth_trail(pts, 16)); d = np.concatenate([[0], np.cumsum(np.hypot(np.diff(T[:, 0]), np.diff(T[:, 1])))]); s = .55; k = 0; posts = []
    while s < d[-1] - .3:
        X, Z = np.interp(s, d, T[:, 0]), np.interp(s, d, T[:, 1]); a, b = np.interp([s - .3, s + .3], d, T[:, 2]); slope = abs(b - a) / .6; t = np.array([np.interp(s + .2, d, T[:, 0]) - np.interp(s - .2, d, T[:, 0]), np.interp(s + .2, d, T[:, 1]) - np.interp(s - .2, d, T[:, 1])]); t /= np.linalg.norm(t) + 1e-9; yaw = math.atan2(-t[1], t[0]); climb = slope > .14
        p = G.at(X, Z); w = wide * (.92 + .16 * ((k * 7) % 5) / 5) * (1 if climb else .62); D = .50 if climb else .46; off = 0 if climb else .13 * (-1) ** k
        if q < 2 or k % 2 == 0: stone(M, p + [-t[1] * off, -.045 if climb else -.055, t[0] * off], (D, .20 if climb else .16, w), min(q + 1, 2), mat, k, yaw + .05 * ((k * 5) % 3 - 1))
        if rail and k % 5 == 0: posts.append(G.at(X - t[1] * rail * (wide / 2 + .22), Z + t[0] * rail * (wide / 2 + .22)))
        s += np.interp(slope, [.1, .5], [.62, .46]) if climb else .74; k += 1
    if q == 2: return
    for p in posts: M.tube([p - [0, .3, 0], p + [0, .92, 0]], [.055, .045], 'wood', N(q, 9, 6, 4)); M.tube([p + [0, .86, 0], p + [0, .95, 0], p + [0, .97, 0]], [.052, .052, .02], 'bronze', N(q, 9, 6, 4))
    for a, b in zip(posts, posts[1:]): M.tube(curve([a + [0, .84, 0], (a * 3 + b) / 4 + [0, .70, 0], (a + b) / 2 + [0, .65, 0], (a + b * 3) / 4 + [0, .70, 0], b + [0, .84, 0]], N(q, 11, 7, 4)), .020, 'rope', N(q, 6, 4, 3))


def torch(K, p, q):
    M = K['structure']; M.tube([p - [0, .3, 0], p + [0, 1.35, 0]], [.035, .028], 'wood', N(q, 8, 5, 3)); lathe(M, [(.03, 1.30), (.085, 1.42), (.095, 1.52), (.075, 1.52), (.05, 1.46), (0, 1.45)], q, 'bronze', p, (16, 9, 5)); pearl(K['lamp'], p + [0, 1.53, 0], .058, q)


def light(K, q):
    G = Ground('light'); M = K['structure']; jetty(K, G, q); steps(M, G, q, G.I['trails'][0], 'stone', rail=1); steps(M, G, q, G.I['trails'][1], 'stone'); G.block(55, 228, 3.2); G.stop('lighthouse', 56.0, 223.9, 2.2)
    # The keeper's corner: signal mast, bench, upturned dinghy, floats, a crate and pots.
    p = G.at(67.0, 231.6); G.block(67.0, 231.6, .3); lathe(M, [(.42, -.2), (.42, .12), (.34, .18), (.09, .22), (.075, 5.2), (.05, 7.4), (0, 7.5)], q, 'stone', p, (22, 12, 6), ['stone', 'stone', 'stone', 'white', 'white', 'white']); pearl(M, p + [0, 7.55, 0], .08, q, 'bronze'); M.tube([p + [-1.15, 5.45, .2], p + [1.15, 5.45, -.2]], .032, 'white', N(q, 8, 5, 3))
    F = K['flag']; K.pivot['flag'] = p + [0, 6.8, 0]
    for i, (m, s) in enumerate((('red', 1), ('fabric', -1), ('lacquer', 1))):
        y = 6.95 - i * .62; u = np.linspace(0, 1, N(q, 12, 6, 3)); P = np.array([[p + [.10 + 1.05 * e, y + (v - .5) * .5 * (1 - .5 * e if i == 1 else 1), .10 * math.sin(e * 6 + i) * e] for v in np.linspace(0, 1, N(q, 4, 3, 2))] for e in u]); F.grid(P, 'red' if m == 'lacquer' else m); F.grid(P[:, ::-1] + [0, 0, .002], 'red' if m == 'lacquer' else m)
    b = G.at(64.0, 235.2); G.block(64.0, 235.2, .7)
    def bench():
        for x in (-.72, .72): M.box((x, .20, 0), (.16, .42, .42), 'stone', bevel=.02 if q == 0 else 0)
        for z in (-.15, 0, .15): M.box((0, .43, z), (1.9, .05, .13), 'wood', bevel=.012 if q == 0 else 0)
        for y in (.62, .76): M.box((0, y, -.24), (1.9, .10, .04), 'wood', bevel=.012 if q == 0 else 0)
        for x in (-.72, .72): M.box((x, .58, -.22), (.06, .50, .05), 'bronze')
    placed(M, b, math.radians(196), bench); G.stop('bench', 64.4, 235.6, 1.8)
    d = G.at(61.6, 231.9); G.block(61.6, 231.9, .9)
    def dinghy():
        t = np.linspace(0, 1, N(q, 26, 14, 7)); w = .62 * np.clip(1 - np.abs(2 * t - .82) ** 2.6 * .62, .0, 1) ** .8 * (1 - S01(.82, 1, t) ** 2); S = np.linspace(-1, 1, N(q, 15, 9, 5)); H = .50 + .06 * np.abs(2 * t - 1); P = np.array([[(-1.35 + 2.7 * t[i], H[i] * (1 - abs(s) ** 2.4) + .02, w[i] * np.sign(s) * abs(s) ** .72) for s in S] for i in range(len(t))]); M.grid(P, 'white', mats=lambda i, j: 'lacquer' if abs(j - (len(S) - 2) / 2) < len(S) * .16 else 'white'); M.tube(np.array([(x, y + .02, 0) for x, y in P[:, len(S) // 2, :2]]), .022, 'wood', N(q, 7, 4, 3)); [M.tube(P[:, e], .024, 'wood', N(q, 7, 4, 3)) for e in (0, -1)]; M.grid(np.array([P[0], P[0] * [1, 0, 1]]), 'wood', flip=True)
        [M.box((x, .06, 0), (.12, .12, 1.4), 'wood') for x in (-.8, .7)]
    placed(M, d, math.radians(-40), dinghy)
    if q < 2:
        r = random.Random(5); a = G.at(63.0, 229.4); G.block(63.0, 229.4, .55); M.box(a + [0, .24, 0], (.78, .50, .56), 'wood', yaw=.5, bevel=.02); [M.box(a + [0, y, 0], (.80, .035, .58), 'bronze', yaw=.5) for y in (.10, .40)]; M.box(a + [.05, .68, .02], (.50, .36, .42), 'wood', yaw=.9, bevel=.02)
        for i in range(7): c = a + [.62 + .20 * math.sin(i * 2.3), .10 + .17 * (i // 4), .35 + .24 * math.cos(i * 2.3)]; pearl(M, c, .105, 1, ('lacquer', 'white', 'warm' if False else 'maple')[i % 3])
        w = np.linspace(0, 5 * TAU, 90); c = G.at(62.2, 228.4); M.tube(np.stack([c[0] + (.16 + .017 * w / TAU * 2) * np.sin(w), c[1] + .03 + .012 * w / TAU, c[2] + (.16 + .017 * w / TAU * 2) * np.cos(w)], -1), .022, 'rope', 5)
    G.stop('terminal', 66.2, 234.6, 2.0); G.block(66.2, 234.6, .45)


def S01(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def palms(K, q):
    G = Ground('palms'); M = K['structure']; jetty(K, G, q); steps(M, G, q, G.I['trails'][0], 'wood', wide=1.2); steps(M, G, q, G.I['trails'][1], 'wood', wide=1.2)
    for X, Z in ((210.2, 105.0), (206.8, 99.6), (201.8, 99.0), (195.0, 91.0), (191.2, 94.0), (187.0, 90.6)): torch(K, G.at(X, Z), q); G.block(X, Z, .16)
    # Fire place under a sun sail.
    cx, cz = 199.4, 93.4; p = G.at(cx, cz); G.block(cx, cz, .75); lathe(M, [(.62, -.1), (.60, .10), (.30, .18), (.26, .30), (.70, .46), (.78, .52), (.74, .54), (.60, .46), (0, .36)], q, 'bronze', p, (40, 20, 10), ['stone', 'stone', 'bronze', 'bronze', 'bronze', 'bronze', 'dark', 'dark'])
    for i in range(N(q, 9, 5, 3)): a = i * 2.4; M.tube([p + [.34 * math.sin(a), .44, .34 * math.cos(a)], p + [-.10 * math.sin(a), .66 + .05 * (i % 3), -.10 * math.cos(a)]], [.055, .042], 'wood', N(q, 8, 5, 3))
    K['flame-0'].tube([p + [0, .50, 0], p + [0, .56, 0]], [.20, .16], 'warm', 8); K.pivot['flame-0'] = p + [0, .5, 0]; G.stop('fire', cx + 1.2, cz + .2, 2.2)
    for i, a in enumerate((.5, 1.75, 3.6, 4.85)):
        c = np.array([cx + 2.25 * math.sin(a), cz + 2.25 * math.cos(a)]); g = G.at(*c); G.block(*c, .55)
        def seat(): L = np.linspace(-.82, .82, N(q, 9, 5, 3)); M.tube(np.stack([L, .24 + .02 * np.cos(L * 5), 0 * L], -1), .20 + .012 * np.sin(L * 9), 'wood', N(q, 16, 9, 6)); pillow(M, (0, .47, 0), (1.35, .10, .42), ('linen', 'red')[i % 2], q, e=4) if q < 2 else None
        placed(M, g, a, seat)
    posts = [(195.3, 95.9, 3.0), (197.8, 89.2, 3.9), (203.6, 91.0, 2.9), (202.4, 97.6, 4.1)]; tops = []
    for X, Z, h in posts: g = G.at(X, Z); G.block(X, Z, .16); d = np.array([X - cx, 0, Z - cz]); d /= np.linalg.norm(d); M.tube([g - [0, .4, 0], g + [0, h, 0] + d * .30], [.075, .055], 'wood', N(q, 10, 6, 4)); tops.append(g + [0, h - .12, 0] + d * .26); lathe(M, [(.06, 0), (.07, .02), (.05, .09), (0, .11)], q, 'bronze', g + [0, h, 0] + d * .30, (12, 7, 4)); M.tube([g + [0, h - .1, 0] + d * .28, G.at(X + d[0] * 1.5, Z + d[2] * 1.5)], .010, 'rope', 4)
    a, b, c, d = tops; u = np.linspace(0, 1, N(q, 21, 11, 5)); P = np.array([[(a * (1 - s) + d * s) * (1 - t) + (b * (1 - s) + c * s) * t + np.array([0, -.35 * math.sin(math.pi * s) * math.sin(math.pi * t), 0]) for s in u] for t in u]); m = P.mean((0, 1)); e = 1 - .10 * (np.sin(np.pi * u)[None] * (np.abs(2 * u - 1) ** 4)[:, None] + np.sin(np.pi * u)[:, None] * (np.abs(2 * u - 1) ** 4)[None]); P = m + (P - m) * e[..., None]; M.grid(P, 'fabric'); M.grid(P[:, ::-1] - [0, .006, 0], 'fabric'); edge = np.concatenate([P[0], P[1:, -1], P[-1, -2::-1], P[-2:0:-1, 0]]); M.tube(edge, .012, 'rope', N(q, 5, 4, 3), closed=True)
    # Sun beds at the water's edge, a parasol, a low table with a carafe.
    for i, (X, Z, yaw) in enumerate(((183.0, 90.0, -1.45), (182.4, 92.6, -1.60), (183.2, 95.4, -1.75))):
        g = G.at(X, Z); G.block(X, Z, .8)
        def bed():
            s = curve([(0, .30, 1.02), (0, .32, .2), (0, .34, -.25), (0, .62, -.78), (0, .74, -.98)], N(q, 21, 11, 5))
            for x in (-.33, .33): M.tube(s + [x, -.04, 0], .030, 'wood', N(q, 8, 5, 3)); [M.tube([(x, .28, z), (x, 0, z)], .030, 'wood', N(q, 8, 5, 3)) for z in (.85, -.35)]
            if q < 2:
                for j in range(len(s)): M.box(s[j] + [0, -.015, 0], (.72, .022, .075), 'wood')
            sweep(M, s + [0, .055, 0], .62, .09, q, 3, mat='hide', rim='hide', up=(0, 1, .25), bulge=-.02); pillow(M, (0, .80, -.86), (.46, .12, .24), 'red', q, e=3, tilt=-.55)
        placed(M, g, yaw, bed)
    G.stop('lounger', 183.6, 92.7, 1.7)
    X, Z = 184.6, 91.3; g = G.at(X, Z); G.block(X, Z, .3); lathe(M, [(.20, 0), (.19, .02), (.035, .05), (.03, .36), (.10, .40), (.24, .41), (.25, .43), (0, .43)], q, 'mahogany', g, (24, 12, 6));
    if q < 2: lathe(M, [(.045, .43), (.055, .50), (.050, .58), (.022, .64), (.028, .70)], q, 'glass', g + [.06, 0, .04], (16, 9, 5)); [lathe(M, [(.022, .43), (.028, .53)], q, 'glass', g + [dx, 0, dz], (12, 7, 4)) for dx, dz in ((-.10, .06), (-.02, -.12))]
    X, Z = 184.9, 94.1; g = G.at(X, Z); G.block(X, Z, .15); w = np.linspace(0, TAU, N(q, 48, 24, 12) + 1)[:-1]; sc = np.abs(np.sin(w * 4)); T = np.linspace(0, 1, N(q, 8, 5, 3)); C = np.array([np.stack([(.03 + 1.5 * t) * (1 - .06 * t * sc) * np.sin(w), 2.55 - .52 * t ** 1.35 - .05 * t * sc, (.03 + 1.5 * t) * (1 - .06 * t * sc) * np.cos(w)], -1) for t in T]) + g; k = len(w); M.grid(C[::-1], 'fabric', close_u=True, mats=lambda i, j: 'red' if (j * 8 // k) % 2 else 'fabric'); M.grid(C - [0, .012, 0], 'fabric', close_u=True); M.tube([g - [0, .4, 0], g + [0, 2.62, 0]], .030, 'wood', N(q, 8, 5, 3))
    # Message in a bottle at the water line.
    X = 178.8; Z = 96.6; g = G.at(X, Z); g[1] = max(g[1], .12); B = K['bottle']; K.pivot['bottle'] = g + [0, .05, 0]
    def bottle(): prof = [(0, 0), (.040, 0), (.044, .02), (.044, .16), (.030, .20), (.015, .23), (.015, .28), (.019, .285), (.019, .295)]; lathe(B, prof, q, 'glass', (0, -.14, 0), (18, 10, 6)); B.tube([(0, -.11, 0), (0, .03, 0)], [.020, .020], 'maple', N(q, 12, 7, 4)); lathe(B, [(.013, .13), (.015, .165), (0, .17)], q, 'wood', (0, 0, 0), (10, 6, 4)); ring(B, -.04, .022, .004, 'red', q)
    placed(B, g + [0, .05, 0], .7, bottle, rot('z', 1.25)); G.stop('bottle', X, Z, 1.8)


def bank(K, q):
    G = Ground('bank'); M = K['structure']; jetty(K, G, q); X, Z = 229.6, 42.4; g = G.at(X, Z); yaw = math.atan2(-.5, -.866); L = 10.4; r = random.Random(11)
    B = lambda t: 1.55 * np.clip(1 - np.abs(2 * t - .96) ** 2.7, 0, 1) ** .66; D = lambda t: 1.55 + .85 * np.abs(2 * t - 1) ** 2.6; pt = lambda t, u, s: np.array([-L / 2 + L * t + .5 * (t - .5) * u, D(t) * u ** 1.35 - .30 + .30 * abs(2 * t - 1) ** 3, s * B(t) * (1 - (1 - u) ** 2.3)])
    lean = rot('x', math.radians(-24)) @ rot('z', math.radians(4))
    def wreck():
        M.tube(np.array([pt(t, 0, 1) for t in np.linspace(.02, .98, N(q, 24, 12, 6))]) - [0, .06, 0], .12, 'wood', N(q, 8, 5, 4)); stem = curve([pt(.98, 0, 1), pt(.995, .5, 1), pt(1, 1.0, 1) + [.12, .35, 0]], N(q, 12, 7, 4)); M.tube(stem, .10, 'wood', N(q, 8, 5, 4)); M.tube([pt(.02, 0, 1), pt(.0, 1, 1) + [-.05, .15, 0]], .10, 'wood', N(q, 8, 5, 4))
        for i in range(17):
            t = .05 + .9 * i / 16
            for s in (-1, 1):
                top = 1.0 if s < 0 else (1.05, .45, .8, 1.0, .35, .6, 1.02, .9, .4, .7, 1.0, .3, .55, .95, 1.0, .8, 1.0)[i]
                if q == 2 and i % 2: continue
                M.tube(np.array([pt(t, u, s) for u in np.linspace(0, top, N(q, 11, 6, 4))]), .052, 'wood', N(q, 6, 4, 3), flat=1.35)
        strakes = N(q, 9, 9, 4)
        for s in (-1, 1):
            for j in range(strakes):
                u0, u1 = j / strakes, (j + 1) / strakes; runs = [(.03, .97)] if s < 0 else ([(.04, .96)] if u0 < .3 else [(.04, .30 - .1 * u0), (.62 + .1 * r.random(), .97)] if u0 < .8 else [(.70, .98)])
                if s < 0 and j in (4, 6): runs = [(.03, .38 + .05 * j / 6), (.55, .97)]
                for a, b in runs:
                    n = max(3, int((b - a) * N(q, 26, 13, 7))); tt = np.linspace(a, b, n); gap = .010 if q < 2 else 0; P = np.array([[pt(t, u0 + gap, s) * [1, 1, 1.02] + [0, 0, s * .05], pt(t, u1 - gap, s) * [1, 1, 1.02] + [0, 0, s * .05]] for t in tt]); M.grid(P, 'wood', flip=s > 0, uv=[[(0, t * L), (.2, t * L)] for t in tt]); M.grid(P - [0, 0, s * .045], 'wood', flip=s < 0, uv=[[(0, t * L), (.2, t * L)] for t in tt])
        for t in (.16, .27, .70, .80, .90): a, b = pt(t, .86, -1), pt(t, .86, 1); M.tube([a, (a + b) / 2 + [0, .07, 0], b], .055, 'wood', N(q, 6, 4, 3), flat=1.4)
        for i in range(N(q, 7, 4, 2)): z = -.72 + .24 * i; a, b = pt(.68, .90, 1), pt(.96, .90, 1); M.box(((a[0] + b[0]) / 2 - .15 * (i % 3), a[1] + .10, z * .95), ((b[0] - a[0]) * (1 - .12 * (i % 3)), .035, .20), 'wood')
        # Broken mast with a torn sail, its shrouds, a helm that still turns in the wind.
        m0 = pt(.46, 0, 1); M.tube([m0, m0 + [.25, 3.9, 0]], [.13, .10], 'wood', N(q, 12, 7, 5)); M.tube([m0 + [.25, 3.85, 0], m0 + [1.7, 2.9, 1.3], m0 + [3.1, 1.6, 2.3]], [.10, .075, .05], 'wood', N(q, 10, 6, 4)); y = m0 + [.2, 3.1, 0]; M.tube([y + [-.1, .1, -1.7], y, y + [.1, -.25, 1.9]], .05, 'wood', N(q, 8, 5, 3))
        u, v = np.linspace(0, 1, N(q, 25, 13, 6)), np.linspace(0, 1, N(q, 11, 6, 3)); torn = 1.9 - .55 * np.abs(np.sin(u * 9.2)) - .6 * np.abs(np.sin(u * 4.1 + 1)); S = np.array([[y + np.array([.1 * (2 * a - 1) + .34 * math.sin(b * 2.4) * (1 + .3 * math.sin(a * 7)), .1 - .35 * a - b * torn[i], -1.62 + 3.4 * a]) for b in v] for i, a in enumerate(u)]); M.grid(S, 'fabric'); M.grid(S[:, ::-1] + [.006, 0, 0], 'fabric')
        if q < 2: [M.tube([m0 + [.24, 3.75, 0], pt(t, 1, -1)], .012, 'rope', 4) for t in (.34, .46, .58)]
    placed(M, g + [0, .12, 0], yaw, wreck, lean)
    ax = np.array([-.866, .5]); [G.block(X + ax[0] * k, Z + ax[1] * k, 1.35) for k in (-4.4, -2.9, -1.4, 0, 1.4, 2.9, 4.4)]
    # Anchor, barrels, planks washed up.
    a = G.at(236.4, 39.6); G.block(236.4, 39.6, .5)
    def anchor(): M.tube([(0, .06, -.75), (0, .14, .75)], .045, 'dark', N(q, 9, 6, 4)); M.tube(curve([(-.55, .30, .42), (-.34, .16, .74), (0, .13, .86), (.34, .16, .74), (.55, .30, .42)], N(q, 17, 9, 5)), np.interp(np.linspace(0, 1, N(q, 17, 9, 5)), [0, .5, 1], [.028, .055, .028]), 'dark', N(q, 9, 6, 4)); M.tube([(-.42, .30, -.55), (.42, -.02, -.55)], .035, 'wood', N(q, 8, 5, 3)); w = np.linspace(0, TAU, 18, endpoint=False); M.tube(np.stack([.11 * np.sin(w), .06 + 0 * w, -.86 + .11 * np.cos(w)], -1), .018, 'dark', 6, closed=True)
    placed(M, a, .8, anchor)
    for i, (x, z, up) in enumerate(((234.0, 37.4, 1), (234.9, 36.9, 1), (233.3, 36.2, 0))):
        b = G.at(x, z); G.block(x, z, .4)
        def barrel(): lathe(M, [(0, 0), (.25, 0), (.27, .04), (.325, .30), (.335, .43), (.325, .56), (.27, .82), (.25, .86), (.23, .84), (0, .84)], q, 'wood', n=(24, 13, 7)); [ring(M, y, r_, .014, 'bronze', q, n=(24, 13, 7)) for y, r_ in ((.10, .288), (.27, .322), (.59, .322), (.76, .288))]
        placed(M, b + ([0, -.10, 0] if up else [0, .26, 0]), i * 1.3, barrel, None if up else rot('z', 1.52))
    if q < 2:
        for i in range(9): x, z = 224.5 + 13 * r.random(), 33.8 + 5 * r.random(); b = G.at(x, z, .015); M.box(b, (1.1 + r.random(), .04, .17), 'wood', yaw=r.random() * 3)
    # The chest at the end of the spit: body, lid, coins.
    X, Z = 244.8, 34.8; c = G.at(X, Z, -.04); G.block(X, Z, .55); G.stop('chest', X - .6, Z + .5, 2.0); yaw = math.radians(-52); W, H, DD = .92, .42, .56; cy, sy = math.cos(yaw), math.sin(yaw); Y = lambda v: c + np.array([v[0] * cy + v[2] * sy, v[1], -v[0] * sy + v[2] * cy])
    def body():
        for z, s in ((DD / 2, 1), (-DD / 2, 1)): M.box((0, H / 2, z), (W, H, .04), 'mahogany')
        for x in (-W / 2, W / 2): M.box((x, H / 2, 0), (.04, H, DD), 'mahogany')
        M.box((0, .02, 0), (W, .04, DD), 'mahogany')
        for x in (-.34, 0, .34): M.box((x, H / 2, DD / 2 + .022), (.075, H + .02, .012), 'bronze'); M.box((x, H / 2, -DD / 2 - .022), (.075, H + .02, .012), 'bronze')
        M.tube([(-W / 2 - .02, H, -DD / 2 - .02), (W / 2 + .02, H, -DD / 2 - .02), (W / 2 + .02, H, DD / 2 + .02), (-W / 2 - .02, H, DD / 2 + .02)], .018, 'bronze', N(q, 7, 5, 3), closed=True)
        for x in (-W / 2 - .03, W / 2 + .03): M.tube(curve([(x, H * .70, -.12), (x * 1.05, H * .58, -.10), (x * 1.08, H * .50, -.05), (x * 1.08, H * .50, .05), (x * 1.05, H * .58, .10), (x, H * .70, .12)], N(q, 17, 9, 5)), .012, 'bronze', N(q, 8, 5, 3)); [pearl(M, (x, H * .70, z), .024, 2, 'bronze') for z in (-.12, .12)]
    placed(M, c, yaw, body); T = K['lid']; K.pivot['lid'] = Y((0, H, -DD / 2))
    def lid():
        w = np.linspace(0, math.pi, N(q, 15, 9, 5)); A = np.array([[(x, H + .002 + .26 * math.sin(a), DD / 2 * math.cos(a)) for a in w] for x in np.linspace(-W / 2, W / 2, 3)]); T.grid(A, 'mahogany', flip=True); T.grid(A * [.98, .97, .96] , 'dark', flip=False)
        for x, f in ((-W / 2, False), (W / 2, True)): e = np.array([(x, H + .002 + .26 * math.sin(a), DD / 2 * math.cos(a)) for a in w]); T.grid(np.array([e, e * [1, 0, 1] + [0, H + .002, 0]]), 'mahogany', flip=f)
        for x in (-.34, 0, .34): T.grid(np.array([[(x + dx, H + .004 + (.262 + dr) * math.sin(a), (DD / 2 + .004 + dr) * math.cos(a)) for dx, dr in ((-.036, -.004), (-.034, .008), (.034, .008), (.036, -.004))] for a in w]), 'bronze', smooth_=False); [pearl(T, (x, H + .004 + .271 * math.sin(a), (DD / 2 + .013) * math.cos(a)), .011, 2, 'bronze') for a in ((.35, 1.05, 2.09, 2.79) if q < 2 else ())]
        T.box((0, H - .01, DD / 2 + .035), (.13, .16, .025), 'bronze', bevel=.01 if q == 0 else 0); T.box((0, H - .03, DD / 2 + .050), (.02, .045, .006), 'dark')
    placed(T, c, yaw, lid); O = K['gold']
    def gold():
        u = np.linspace(-1, 1, N(q, 13, 7, 4)); O.grid(np.array([[(a * (W / 2 - .03), .27 + .09 * (1 - a * a) * (1 - b * b) + .012 * math.sin(a * 17) * math.cos(b * 13), b * (DD / 2 - .03)) for a in u] for b in u[::-1]]), 'bronze')
        rr = random.Random(2)
        for i in range(N(q, 70, 24, 0)): a, b = rr.uniform(-.85, .85), rr.uniform(-.85, .85); p = np.array([a * (W / 2 - .05), .285 + .09 * (1 - a * a) * (1 - b * b), b * (DD / 2 - .05)]); n = np.array([rr.uniform(-.5, .5), 1, rr.uniform(-.5, .5)]); n /= np.linalg.norm(n); O.tube([p, p + n * .006], [.021, .020], 'bronze', N(q, 10, 6, 4))
        for x, z, m in ((-.22, .06, 'lacquer'), (.18, -.08, 'aqua'), (.05, .13, 'white')): pearl(O, (x, .38, z), .024, q, m)
        lathe(O, [(.05, .33), (.045, .345), (.012, .37), (.010, .43), (.045, .47), (.055, .54), (.048, .54), (0, .47)], q, 'bronze', (.27, 0, .05), (18, 10, 6))
    placed(O, c, yaw, gold)


def ruin(K, q):
    G = Ground('ruin'); M = K['structure']; jetty(K, G, q); steps(M, G, q, G.I['trails'][0], 'ashlar', rail=1, wide=1.6); steps(M, G, q, G.I['trails'][1], 'ashlar', wide=1.3); X, Z = -200.8, 89.8; c = G.at(X, Z); c[1] = 10.2; r = random.Random(4); R = 5.0
    # Three worn round steps, a mosaic floor, ten columns: six carry the broken ring, two are stumps, two lie in the grass.
    n = N(q, 72, 40, 20); jag = lambda y, rad, s: rise(outline(n, rad, rad, 2) * (1 + .010 * np.sin(np.arange(n) * 2.7 + s) + .006 * np.sin(np.arange(n) * 7.1))[:, None], y)
    prof = [(6.5, -.6), (6.5, .13), (6.42, .17), (6.0, .17), (5.98, .30), (5.9, .34), (5.55, .34), (5.53, .47), (5.45, .51)]; inner = N(q, [5.3, 4.95, 4.6, 4.3, 3.9, 3.5, 3.16, 3.05, 2.94, 2.6, 2.24, 2.1, 1.96, 1.6, 1.25, .95, .70, .02], [4.9, 4.3, 3.6, 3.05, 2.6, 2.1, 1.5, .8, .02], [3.05, 2.1, .02])
    # the baked shade lives in the points of the floor: close rings, and none of them left black under a column, an inlay or the altar
    M.grid(np.array([jag(y, rad, i // 3) for i, (rad, y) in enumerate(prof)] + [jag(.51 if rad > 2.5 else .512, rad, 9) for rad in inner]) + c, 'ashlar', close_u=True, mats=lambda i, j: 'ashlar' if i < 8 else 'stone' if 2.1 < ([5.45] + inner)[i - 8] <= 3.05 else 'paving'); M.mend = (c[1] + .505, c[1] + .5125)
    for i, (rad, y) in enumerate(((6.45, .17), (5.95, .34), (5.5, .51))): G.deck(X, Z, rad, c[1] + y)
    for k in range(N(q, 16, 8, 0)): a = k * TAU / 16 + .25 * TAU / n; M.tube([c + [2.15 * math.sin(a), .515, 2.15 * math.cos(a)], c + [3.0 * math.sin(a), .515, 3.0 * math.cos(a)]], .030, 'copper' if k % 2 else 'bronze', 4, flat=.2)
    ring(M, c[1] + .513, 2.12, .022, 'bronze', q, (c[0], c[2])); ring(M, c[1] + .513, 3.03, .022, 'bronze', q, (c[0], c[2])); flutes = N(q, 40, 20, 10); H = 4.3
    def column(M, h, cap, broken=0, seed=0):
        w = np.linspace(0, TAU, flutes, endpoint=False); f = 1 - (.055 * (np.arange(flutes) % 2) if q < 2 else 0); ys = np.linspace(0, h, N(q, 9, 5, 3)); rows = [np.stack([(.36 - .055 * (y / H) ** 1.4) * f * np.sin(w), 0 * w + .20 + y, (.36 - .055 * (y / H) ** 1.4) * f * np.cos(w)], -1) for y in ys]
        if broken:
            rows[-1][:, 1] += .22 * np.sin(w * 2 + seed) + .10 * np.sin(w * 5); top = rows[-1]; mid = top.mean(0)
            for f_, k_ in ((.70, .55), (.35, .25), (.03, 0)): row = mid + (top - mid) * [f_, k_, f_]; row[:, 1] += .035 * np.sin(w * 3 + f_ * 9) - .05 * (1 - f_); rows.append(row)      # rough broken face
        M.grid(np.array(rows), 'ashlar', close_u=True, caps=True); lathe(M, [(.50, 0), (.50, .07), (.46, .10), (.43, .14), (.44, .18), (.37, .21)], q, 'ashlar', n=(32, 16, 8))
        if cap: lathe(M, [(.31, h + .18), (.33, h + .24), (.46, h + .36), (.50, h + .40)], q, 'ashlar', n=(32, 16, 8)); M.box((0, h + .46, 0), (1.02, .14, 1.02), 'ashlar', bevel=.02 if q == 0 else 0)
    ang = [k * TAU / 10 + .31 for k in range(10)]; state = [1, 1, 1, 1, 1, 1, 0, 2, 3, 0]
    for k, a in enumerate(ang):
        p = c + [R * math.sin(a), .51, R * math.cos(a)]
        if state[k] == 0: lathe(M, [(.50, 0), (.50, .07), (.46, .10), (.43, .14), (.36, .20), (0, .20)], q, 'ashlar', p, (28, 14, 7)); G.block(X + R * math.sin(a), Z + R * math.cos(a), .5); continue
        h = {1: H, 2: 2.35, 3: 1.05}[state[k]]; placed(M, p, a, lambda: column(M, h, state[k] == 1, state[k] > 1, k)); G.block(X + R * math.sin(a), Z + R * math.cos(a), .56)
    a = np.linspace(ang[0] - .16, ang[5] + .10, N(q, 60, 30, 14)); y0 = c[1] + .51 + H + .53; band = [(-.42, 0), (.42, 0), (.42, .32), (.47, .34), (.47, .62), (.62, .70), (.64, .80), (.30, .84), (-.42, .84)]
    P = np.array([[(c[0] + (R + d) * math.sin(b), y0 + y - (.0 if y < .5 else .30 * S01(.55, 1, abs(2 * i / (len(a) - 1) - 1)) * (1 + .5 * math.sin(i * 1.9))), c[2] + (R + d) * math.cos(b)) for d, y in band] for i, b in enumerate(a)]); M.grid(P, 'ashlar', close_u=True, caps=True, flip=True, smooth_=True)
    if q < 2: [M.box((c[0] + (R + .56) * math.sin(b), y0 + .66, c[2] + (R + .56) * math.cos(b)), (.13, .09, .12), 'ashlar', yaw=b) for b in np.arange(a[3], a[-3], .058 * (1 + q))]
    # Altar with a flame, fallen drums, blocks, jars.
    lathe(M, [(.75, .51), (.75, .66), (.62, .70), (.52, .80), (.48, 1.20), (.60, 1.32), (.64, 1.42), (0, 1.42)], q, 'stone', c, (36, 18, 9)); lathe(M, [(.14, 1.42), (.12, 1.48), (.34, 1.58), (.42, 1.66), (.39, 1.67), (.28, 1.60), (0, 1.56)], q, 'bronze', c, (32, 16, 8)); K['flame-0'].tube([c + [0, 1.58, 0], c + [0, 1.64, 0]], [.14, .11], 'warm', 8); K.pivot['flame-0'] = c + [0, 1.6, 0]; G.block(X, Z, .85); G.stop('altar', X + 1.2, Z + 1.0, 2.2)
    for i, (x, z, yaw, L) in enumerate(((-208.0, 91.0, .5, 1.5), (-206.9, 93.6, .9, 1.1), (-205.2, 97.2, 1.9, 1.3), (-195.6, 81.6, -.4, 1.6), (-192.9, 82.6, .3, .9))):
        p = G.at(x, z, .24); G.block(x, z, .7)
        def drum(): w = np.linspace(0, TAU, flutes, endpoint=False); f = 1 - (.055 * (np.arange(flutes) % 2) if q < 2 else 0); M.grid(np.array([np.stack([.35 * f * np.sin(w), 0 * w + y, .35 * f * np.cos(w)], -1) + ([0, .06 * math.sin(i), 0] if y > 0 else 0) for y in (-L / 2, L / 2)]), 'ashlar', close_u=True, caps=True)
        placed(M, p, yaw, drum, rot('z', math.pi / 2 - .08 * i))
    for i, (x, z, s) in enumerate(((-207.4, 86.2, .8), (-206.2, 84.6, .55), (-194.4, 95.4, .7), (-193.6, 94.4, .45), (-203.8, 98.6, .6), (-198.4, 80.8, .75))): stone(M, G.at(x, z, s * .22), (s * 1.3, s * .7, s), min(q + 1, 2), 'ashlar', 20 + i, i * .8); G.block(x, z, s * .7)
    # Bronze wind chimes under the ring.
    b = (ang[2] + ang[3]) / 2; o = c + [R * math.sin(b), .51 + H + .50, R * math.cos(b)]; ring(M, o[1] - .55, .20, .013, 'bronze', q, (o[0], o[2]), (24, 12, 6)); [M.tube([o, o + [.20 * math.sin(e), -.55, .20 * math.cos(e)]], .005, 'bronze', 4) for e in (0, TAU / 3, 2 * TAU / 3)]
    for i in range(6): e = i * TAU / 6; p = o + [.20 * math.sin(e), -.56, .20 * math.cos(e)]; k = f'chime-{i}'; K.pivot[k] = p; l = .52 + .10 * i; K[k].tube([p, p - [0, .16, 0]], .003, 'rope', 3); K[k].tube([p - [0, .16, 0], p - [0, .16 + l, 0]], .017, 'bronze', N(q, 10, 6, 4))
    G.stop('chimes', X + (R - 1.1) * math.sin(b), Z + (R - 1.1) * math.cos(b), 1.9); G.stop('telescope', -188.0, 87.2, 1.7); G.block(-188.0, 87.2, .4)
    for x, z, s in ((-197.2, 92.9, 1.0), (-197.7, 93.5, .8)):
        p = G.at(x, z); p[1] = c[1] + .51; G.block(x, z, .3); lathe(M, [(.07, 0), (.10, .03), (.19, .26), (.21, .40), (.16, .56), (.07, .64), (.065, .74), (.10, .78), (.09, .79), (.05, .74)], q, 'terracotta', p, (24, 13, 7)); [M.tube(curve([p + [e * .07, .72, 0], p + [e * .20, .70, 0], p + [e * .19, .50, 0]], 9), .016, 'terracotta', N(q, 7, 4, 3)) for e in (-1, 1)]


def terrain(name):
    """The real ground (and the sea in the preview) around the island: it shades the bake."""
    G = Ground(name); r = G.I['reach'] + 14; g = np.arange(-r, r + .1, .8); X, Z = np.meshgrid(g, g); P = np.stack([X, G.y(X, Z) - .012, Z], -1); M = Mesh(); M.grid(P[::-1], 'fabric' if name != 'ruin' else 'ashlar'); out = [M.build('terrain')]
    if 'preview' in sys.argv: W = Mesh(); W.grid([[(-300, 0, 300), (300, 0, 300)], [(-300, 0, -300), (300, 0, -300)]], 'water'); out.append(W.build('sea'))
    return out


SET = {'isle-light': light, 'isle-palms': palms, 'isle-bank': bank, 'isle-ruin': ruin}
if __name__ == '__main__':
    OUT = sys.argv[sys.argv.index('--') + 1]; make(SET, OUT, 'preview' in sys.argv, 'isle', ground=lambda n: None, distance=2.0, scene=lambda n: terrain(n[5:]))
    if 'preview' not in sys.argv:
        for P in PLACES.values():
            for k in P: P[k] = [list(t) for t in dict.fromkeys(map(tuple, P[k]))]
        json.dump(PLACES, open(f'{OUT}/places.json', 'w'), indent=1)
