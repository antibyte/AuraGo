"""Halls behind the seven landmarks: floor, ceiling, furniture, sliding doors. Each hall is authored in the frame of its building
(origins, doors and rooms in sysworld-lobbies.js) and keeps the colliders and workpoints of its v3 predecessor.
blender -b -P interiors.py -- <out dir> [preview]     HALLS=lobby-agent,... limits the set."""
import sys, os, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '..')]
import numpy as np, bpy
from kit import *
from forms import *
from furniture import *
from interiors_parts import *
OUT = sys.argv[sys.argv.index('--') + 1]; LOOK = 'preview' in sys.argv
F = .90                    # finished floor on the podium (.88)


def rect(x0, z0, x1, z1, m=8):
    c = np.array([(x1, z1), (x1, z0), (x0, z0), (x0, z1)], float); return np.concatenate([a + (b - a) * np.linspace(0, 1, m, endpoint=False)[:, None] for a, b in zip(c, np.roll(c, -1, 0))])


def fillet(pts, r, m=8):
    p = np.array(pts, float); out = [p[0]]
    for a, b, c in zip(p[:-2], p[1:-1], p[2:]):
        u, v = (a - b) / np.linalg.norm(a - b), (c - b) / np.linalg.norm(c - b); h = min(r / math.tan(math.acos(np.clip(u @ v, -1, 1)) / 2), np.linalg.norm(a - b) * .49, np.linalg.norm(c - b) * .49)
        for t in np.linspace(0, 1, m): out.append((1 - t) ** 2 * (b + u * h) + 2 * t * (1 - t) * b + t * t * (b + v * h))
    return np.array(out + [p[-1]])


def ground(M, o, mat='stone'): M.grid(np.array([rise(o, .84), rise(o, F), rise(o.mean(0) + (o - o.mean(0)) * .02, F)]), mat, close_u=True)
def disc(M, c, r, y, mat, q, r0=0): m = N(q, 96, 48, 24); w = np.linspace(0, TAU, m, endpoint=False); ring_ = lambda k: np.stack([c[0] + k * np.sin(w), 0 * w + y, c[1] + k * np.cos(w)], -1); M.grid(np.array([ring_(r), ring_(max(r0, 1e-3))]), mat, close_u=True)
def halo(M, y, r, q, at=(0, 0), hang=None):
    """Suspended ring of light in a bronze channel."""
    w = np.linspace(0, TAU, N(q, 96, 40, 18), endpoint=False); f = lambda d, h: np.stack([at[0] + (r + d) * np.sin(w), 0 * w + y + h, at[1] + (r + d) * np.cos(w)], -1)
    M.grid(np.array([f(-.05, 0), f(-.05, .09), f(.05, .09), f(.05, 0)])[::-1], 'bronze', close_u=True, close_v=True, mats=lambda i, j: 'warm' if i == 3 else 'bronze')
    if hang and q < 2: [M.tube([(at[0] + r * math.sin(a), y + .09, at[1] + r * math.cos(a)), (at[0] + r * math.sin(a), hang, at[1] + r * math.cos(a))], .006, 'bronze', 4) for a in np.arange(6) * TAU / 6 + .2]


def light_core(M, G, q):
    """Spire motif: ribs that twist from a planted ring up to the ceiling around strands of light."""
    lathe(M, [(1.12, 0), (1.18, .05), (1.10, .12), (1.12, .42), (1.18, .48), (1.12, .52), (.96, .52), (.94, .44), (.40, .44)], q, 'stone', (0, F, 0), (64, 32, 16), ['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'stone', 'soil'])
    m = N(q, 30, 14, 7); t = np.linspace(0, 1, m); R = .62 - .16 * np.sin(t * math.pi) ** 1.2 + 1.75 * t ** 5; y = F + .40 + (4.92 - F - .40) * t
    for i in range(12): a = i * TAU / 12 + t * 1.5; P = np.stack([R * np.sin(a), y, R * np.cos(a)], -1); up = np.stack([np.sin(a), 0 * a, np.cos(a)], -1); sweep(M, P, .20 + .26 * t ** 4, .055, min(q, 2), {0: 5, 1: 3, 2: 3}[q], mat='lime', up=up, bulge=.05)
    G.revolve([(.36, F + .45), (.30, 2.4), (.34, 4.6)], 'glass', N(q, 32, 16, 8))
    for i in range(N(q, 7, 5, 3)): a = i * TAU / 7 - t * 3.2; r = .17 + .05 * np.sin(t * 9 + i); M.tube(np.stack([r * np.sin(a), y, r * np.cos(a)], -1), .016 if i % 3 else .024, 'aqua' if i % 3 else 'warm', N(q, 6, 4, 3))
    if q == 0: [Mesh.plant(('fern', 'agapanthus', 'fern', 'monstera', 'shrub')[i % 5], .80 * math.sin(a), F + .46, .80 * math.cos(a), .42) for i, a in enumerate(np.arange(10) * TAU / 10)]


def lobby_agent(M, G, q):
    o = rect(-7.35, -7.35, 7.35, 7.35); ground(M, o); y = F + .004
    disc(M, (0, 0), 6.75, y, 'paving', q, 4.95); disc(M, (0, 0), 2.35, y, 'terracotta', q, 1.1); [inlay(M, y + .003, 'ring', q, c=(0, 0), r=r, t=t) for r, t in ((6.75, .035), (4.95, .035), (2.35, .03), (3.62, .012))]
    inlay(M, y + .005, 'star', q, c=(0, 0), r=2.28, r1=1.3, p=16, mat='bronze', mat2='stone')
    if q < 2: [inlay(M, y + .003, 'line', q, a=(4.98 * math.sin(a), 4.98 * math.cos(a)), b=(6.72 * math.sin(a), 6.72 * math.cos(a)), t=.014) for a in np.arange(24) * TAU / 24]
    light_core(M, G, q); slats(M, o, 5.05, q, holes=[(0, 0, 2.75)]); halo(M, 4.18, 3.1, q, hang=4.8); halo(M, 4.42, 4.6, q, hang=4.8)
    put(M, (0, F, 0), 0, counter, fillet([(2.95, -1.88), (2.95, 2.95), (-2.95, 2.95), (-2.95, -1.88)], 1.35, N(q, 14, 8, 4)), q, 1.06, .84)
    for x, z, a in ((-1.75, 2.78, 0), (1.75, 2.78, 0), (2.80, .3, math.pi / 2), (-2.80, .3, -math.pi / 2)): put(M, (x, F + 1.06, z), a, desk_screen, q)
    for s in (-1, 1):
        put(M, (s * 5.60, F, 3.6), -s * math.pi / 2, sofa, 2.6, .9, q); put(M, (s * 4.30, F, 5.55), math.pi, sofa, 2.2, .9, q, accent=('leather', 'terracotta')); put(M, (s * 4.66, F, 4.62), 0, table, .33, .40, q)
        for z in (-2.62, -1.58): put(M, (s * 5.76, F, z), -s * (math.pi / 2 - .1), armchair, q)
        put(M, (s * 5.2, F, -4.62), 0, stele, 1.1, 2.32, q, .16, 7, 'aqua', 1 + s); put(M, (s * 3.1, F, -5.9), 0, stele, .92, 2.32, q, .16, 7, 'warm', 4 + s); put(M, (s * 6.45, F, 5.35), 0 if s > 0 else math.pi, floor_lamp, q)
        for x, z, k, v in ((6.62, 6.62, 'banana', .62), (6.62, -6.62, 'monstera', 1.0)): pot(M, q, .40, .56, 'stone', k, v, (s * x, F, z))


def orrery(M, G, q, c=(0, 0, -1.0)):
    """Memory sphere: a lattice of light in a glass globe within three bronze gimbals on a stone drum."""
    x, _, z = c; lathe(M, [(1.36, 0), (1.42, .05), (1.34, .11), (1.34, .30), (1.18, .42), (.70, .50), (.42, .62), (.30, .86), (.40, .92), (0, .92)], q, 'stone', (x, F, z), (64, 32, 16), ['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'stone', 'bronze', 'bronze']); Y = F + 1.86; R = .88
    ring(M, F + .115, 1.345, .012, 'warm', q, (x, z), (64, 32, 16)); a = np.linspace(-1.35, 1.52, N(q, 16, 9, 5)); G.revolve([(R * math.cos(t), R * math.sin(t)) for t in a], 'glass', N(q, 40, 20, 10), at=(x, Y, z))
    w = np.linspace(0, TAU, N(q, 72, 36, 16), endpoint=False)
    for i, (rx, rz, r) in enumerate(((.42, 0, 1.0), (1.2, .5, 1.07), (-.35, .9, 1.14))): p = np.stack([r * np.cos(w), 0 * w, r * np.sin(w)], -1); cx, sx, cz, sz = math.cos(rx), math.sin(rx), math.cos(rz), math.sin(rz); p = np.stack([p[:, 0], p[:, 1] * cx - p[:, 2] * sx, p[:, 1] * sx + p[:, 2] * cx], -1); p = np.stack([p[:, 0] * cz - p[:, 1] * sz, p[:, 0] * sz + p[:, 1] * cz, p[:, 2]], -1); M.tube(p + [x, Y, z], .026, 'bronze', N(q, 8, 5, 4), closed=True, flat=.55); k = p[(len(p) // 5) * (i + 1)]; pearl(M, k + [x, Y, z], .055, max(q, 1), 'bronze')
    g = np.random.default_rng(5); n = N(q, 46, 26, 12); u = g.normal(size=(n, 3)); u /= np.linalg.norm(u, axis=1, keepdims=True); v = u * (.18 + .56 * g.random((n, 1)) ** .6) + [x, Y, z]
    for i in range(n): pearl(M, v[i], .017 + .020 * g.random(), 2, 'aqua' if i % 3 else 'warm')
    if q < 2:
        for i in range(n):
            for j in np.argsort(np.linalg.norm(v - v[i], axis=1))[1:3]: M.tube([v[i], v[j]], .0045, 'aqua', 3, caps=False)


def reading_table(M, q):
    b = .016 if q == 0 else 0; L = 4.3
    for x in (-1.5, 1.5): M.box((x, .36, 0), (.16, .68, .56), 'wood', bevel=b); M.box((x, .035, 0), (.26, .07, .78), 'bronze', bevel=b)
    M.box((0, .20, 0), (3.0, .06, .08), 'bronze'); o = outline(N(q, 56, 28, 14), L / 2, .52, 7); r = lambda k, y: rise(o * [1 - k / (L / 2), 1 - k / .52], y); M.grid(np.array([r(.06, .70), r(0, .72), r(0, .755), r(.012, .77), r(.10, .77), r(.10, .774), r(.50, .774) * [.98, 1, .02]]), 'wood', close_u=True, mats=lambda i, j: 'leather' if i == 5 else 'wood'); M.grid(np.array([r(.06, .70), r(.5, .70) * [.98, 1, .02]])[::-1], 'wood', close_u=True)
    for x in (-1.25, 1.25):
        lathe(M, [(.12, 0), (.11, .02), (.02, .035), (.016, .36)], q, 'bronze', (x, .774, 0), (20, 12, 7)); m = N(q, 20, 10, 5); t = np.linspace(-.24, .24, 3); a = np.linspace(-1.35, 1.35, m); S = np.array([np.stack([x + 0 * a + k, .774 + .30 + .13 * np.cos(a), .13 * np.sin(a)], -1) for k in t]); M.grid(S, 'bronze'); M.grid(S * [1, .998, 1], 'bronze', flip=True); M.box((x, .774 + .34, 0), (.44, .035, .05), 'warm')
        if q == 0:
            for s in (-1, 1): put(M, (x + .52 * s, .778, .20 * s), .15 * s, open_book, q)
    for x in (-1.45, -.5, .5, 1.45):
        for s in (-1, 1): put(M, (x, 0, s * .76), 0 if s < 0 else math.pi, stool, q)


def open_book(M, q): t = np.linspace(-1, 1, 13); h = .028 * (1 - np.abs(np.abs(t) - .42) * 1.4); M.grid(np.array([np.stack([t * .19, h, 0 * t + z], -1) for z in (.13, -.13)]), 'linen'); M.box((0, .004, 0), (.40, .008, .28), 'leather'); [M.box((s * .10, .031, .08 - .035 * i), (.11, .002, .006), 'dark') for s in (-1, 1) for i in range(5)]
def stool(M, q): lathe(M, [(.17, 0), (.16, .02), (.03, .04), (.03, .38)], q, 'bronze', n=(20, 12, 7)); pillow(M, (0, .43, 0), (.38, .12, .38), 'leather', q, e=2.6, puff=.02)


def lobby_memory(M, G, q):
    o = rect(-10.85, -9.85, 10.85, 7.85); ground(M, o); y = F + .004
    for x in (-5, 5): M.box((x, F + .006, 2.6), (2.5, .012, 10.0), 'paving'); [inlay(M, F + .014, 'line', q, a=(x + s * 1.18, -2.3), b=(x + s * 1.18, 7.55), t=.016) for s in (-1, 1)]
    disc(M, (0, -1), 3.1, y, 'paving', q, 2.2); disc(M, (0, -1), 2.2, y, 'terracotta', q); [inlay(M, y + .003, 'ring', q, c=(0, -1), r=r, t=t) for r, t in ((3.1, .03), (2.2, .03), (1.75, .012))]; inlay(M, y + .003, 'star', q, c=(0, -1), r=2.12, r1=1.5, p=12, mat='bronze', mat2='stone')
    orrery(M, G, q); slats(M, o, 6.12, q, gap=.24, wave=.22, holes=[(0, -1, 2.3)]); halo(M, 4.9, 1.75, q, (0, -1), 5.9); halo(M, 5.3, 2.6, q, (0, -1), 5.9)
    for i, x in enumerate((3.4, 5.9, 8.4)): [put(M, (s * x, F, -5.2), 0, stack, q, seed=i * 2 + (s > 0)) for s in (-1, 1)]
    for s in (-1, 1): put(M, (s * 6.6, F, 3.4), 0, reading_table, q); pendants(M, 5.78, [(s * 5.4, 3.4, 2.0), (s * 6.6, 3.4, 2.35), (s * 7.8, 3.4, 2.0)], q, .15); [pot(M, q, .46, .62, 'stone', k, v, (s * 10.0, F, z)) for z, k, v in ((6.95, 'banana', .75), (.2, 'monstera', 1.0), (-9.1, 'monstera', .9))]
    put(M, (0, F, 4.8), 0, counter, fillet([(1.86, -.30), (1.45, .06), (-1.45, .06), (-1.86, -.30)], .9, N(q, 12, 6, 3)), q, 1.08, .74); [put(M, (x, F + 1.08, 4.68), 0, desk_screen, q, .46) for x in (-.7, .7)]


def switchboard(M, q, L=4.4, H=2.86):
    """Exchange of a thousand sockets: timber cabinet, bronze jacks, patch cords in slack loops."""
    b = .014 if q == 0 else 0; M.box((0, .12, 0), (L, .24, .60), 'stone', bevel=b); M.box((0, H / 2 + .1, -.06), (L - .04, H - .24, .42), 'wood', bevel=b); M.box((0, .92, .16), (L - .1, .07, .30), 'wood', bevel=b); M.box((0, H - .02, .0), (L + .04, .08, .58), 'bronze', bevel=b); M.box((0, H - .09, .20), (L - .2, .03, .06), 'warm')
    nx, ny = N(q, (26, 9), (13, 5), (0, 0)); X = np.linspace(-L / 2 + .22, L / 2 - .22, max(nx, 2)); Y = np.linspace(1.18, H - .28, max(ny, 2)); f = .152
    for k in range(4): M.box((-L / 2 + (k + .5) * L / 4, (1.08 + H - .16) / 2, .15), (L / 4 - .07, H - .16 - 1.08, .012), 'dark', bevel=.003 if q == 0 else 0)
    g = np.random.default_rng(3)
    for i in range(nx):
        for j in range(ny): v = g.random(); M.box((X[i], Y[j], f + .010), (.044, .044, .016), 'aqua' if v > .90 else 'warm' if v > .76 else 'bronze')
    for i in range(N(q, 17, 8, 0)):
        a, c = g.integers(0, nx, 2); u, v = g.integers(ny // 2, ny), g.integers(0, ny); p0, p1 = np.array([X[a], Y[u], f + .02]), np.array([X[(a + 2 + c % 7) % nx], Y[v], f + .02]); s = np.linspace(0, 1, N(q, 18, 9, 3))[:, None]; M.tube(p0 * (1 - s) + p1 * s + np.concatenate([0 * s, -(.18 + .3 * g.random()) * 4 * s * (1 - s), .10 * np.sin(s * math.pi) ** .5], 1), .011, ('terracotta', 'linen', 'leather', 'red')[i % 4], 5)
    if q < 2: [M.tube([(x, .95, .14), (x, .985, .20)], .018, 'bronze', 6) for x in np.linspace(-L / 2 + .3, L / 2 - .3, 14)]


def pigeonholes(M, q, L=4.2, H=2.66, seed=2):
    """Parcel wall: timber compartments with wrapped boxes, tubes and lit numbers."""
    b = .012 if q == 0 else 0; g = np.random.default_rng(seed); nx, ny = 7, 5; w, h = (L - .08) / nx, (H - .34) / ny; M.box((0, .11, 0), (L, .22, .58), 'stone', bevel=b); M.box((0, .22 + (H - .3) / 2, -.25), (L - .04, H - .30, .05), 'wood'); M.box((0, H - .04, 0), (L + .04, .08, .60), 'bronze', bevel=b)
    for i in range(nx + 1): M.box((-L / 2 + .04 + i * w, .22 + (H - .30) / 2, 0), (.035, H - .30, .54), 'wood')
    for j in range(ny + 1): M.box((0, .235 + j * h, 0), (L - .06, .03, .54), 'wood')
    for i in range(nx):
        for j in range(ny):
            x, y = -L / 2 + .04 + (i + .5) * w, .25 + j * h; k = g.random()
            if q < 2: M.box((x, y + h - .055, .272), (.10, .03, .008), 'aqua' if k > .8 else 'warm')
            if k > .84: continue
            s = (w * (.5 + .32 * g.random()), h * (.34 + .34 * g.random()), .34); put(M, (x, y + s[1] / 2, .06), .12 * (g.random() - .5), parcel, s, q, ('leather', 'terracotta', 'linen', 'wood')[g.integers(4)])


def lobby_integrations(M, G, q):
    for s in (-1, 1):
        o = rect(s * 8 - 2.88, -4.38, s * 8 + 2.88, 4.38); ground(M, o); c = (s * 8, .9); y = F + .004; disc(M, c, 2.1, y, 'terracotta', q, 1.55); disc(M, c, 1.55, y, 'paving', q); [inlay(M, y + .003, 'ring', q, c=c, r=r, t=t) for r, t in ((2.1, .025), (1.55, .025))]; inlay(M, y + .003, 'star', q, c=c, r=1.5, r1=.5, p=8, mat='bronze', mat2='stone'); slats(M, o, 4.32, q, gap=.18, wave=.10); pendants(M, 4.0, [(s * 8 + .5 * math.sin(a), .9 + .5 * math.cos(a), .75 + .22 * (i % 3)) for i, a in enumerate(np.arange(5) * TAU / 5)], q, .12)
        for z, k, v in ((3.75, 'monstera', .8), (-3.95 if s < 0 else 3.75, 'fern', .9)): pot(M, q, .34, .50, 'stone', k, v, (s * 10.35 if z > 0 and k == 'monstera' else s * 5.62, F, z if s < 0 or k == 'monstera' else 3.8))
    put(M, (-8, F, -3.6), 0, switchboard, q); put(M, (-8, F, -1.4), 0, counter, [(1.03, 0), (.35, .05), (-.35, .05), (-1.03, 0)], q, 1.04, .84); [put(M, (x, F + 1.04, -1.45), 0, desk_screen, q, .44) for x in (-8.5, -7.5)]; put(M, (-9.95, F, 1.6), math.pi / 2, sofa, 2.0, .88, q)
    put(M, (8, F, -3.5), 0, pigeonholes, q); put(M, (6.85, F, -1.2), 0, counter, [(1.18, 0), (.4, .05), (-.4, .05), (-1.18, 0)], q, 1.04, .84); put(M, (6.5, F + 1.04, -1.25), 0, desk_screen, q, .46); put(M, (7.4, F + 1.05 + .11, -1.2), .3, parcel, (.34, .22, .26), q, 'terracotta'); put(M, (9.85, F, 2.4), -math.pi / 2, stele, 1.1, 2.05, q, .16, 6, 'aqua', 8)


def flap_board(M, q, W=11.6, H=1.62):
    """Split-flap departure board in a bronze frame: seven lines of times, places and gates."""
    b = .02 if q == 0 else 0; M.box((0, 0, 0), (W, H, .18), 'bronze', bevel=b); M.box((0, 0, .086), (W - .14, H - .14, .02), 'dark'); M.box((0, -H / 2 - .02, .05), (W - .4, .03, .05), 'warm')
    if q == 2: M.box((0, 0, .1), (W * .7, H * .5, .004), 'warm'); return
    rows, pitch = 7, .118; g = np.random.default_rng(12); y0 = H / 2 - .20; dy = (H - .30) / rows
    glyph = [[(0, .3, .7, .14), (0, -.3, .7, .14), (-.32, 0, .14, .7), (.32, 0, .14, .7)], [(0, 0, .14, .8)], [(0, .3, .7, .14), (0, 0, .7, .14), (0, -.3, .7, .14)], [(-.3, 0, .14, .8), (.1, .3, .6, .14), (.1, 0, .5, .14)], [(-.3, 0, .14, .8), (.3, 0, .14, .8), (0, 0, .5, .14)], [(0, .32, .8, .14), (0, -.04, .14, .7)], [(-.3, 0, .14, .8), (.05, -.32, .6, .14)]]
    for r in range(rows):
        y = y0 - r * dy; words = [(0, 4), (6, int(g.integers(6, 13))), (22, 3), (27, int(g.integers(5, 9)))]
        for side in (0, 1):
            x0 = -W / 2 + .36 + side * W / 2
            for at, n in words:
                for i in range(n):
                    x = x0 + (at + i) * pitch
                    if x > (side - .5) * W + W / 2 - .2: break
                    if q == 0: M.box((x, y, .098), (pitch * .88, dy * .80, .006), 'rubber')
                    for u, v, w, h in glyph[g.integers(len(glyph))][: N(q, 4, 2, 0)]: M.box((x + u * pitch * .52, y + v * dy * .62, .104), (w * pitch * .55, h * dy * .55, .004), 'warm')
            M.box((x0 + 36.4 * pitch, y, .102), (.07, .07, .01), 'aqua' if g.random() > .3 else 'warm')
    if q == 0: M.box((0, 0, .1), (.05, H - .14, .03), 'bronze')


def belt(M, q, L=21.0):
    """Luggage belt with stone cheeks, leather slats and trunks under way."""
    b = .03 if q == 0 else 0; M.box((0, .26, 0), (L, .52, 1.10), 'stone', bevel=b)
    for s in (-1, 1): M.box((0, .62, s * .52), (L, .20, .12), 'wood', bevel=b); M.tube([(-L / 2, .74, s * .52), (L / 2, .74, s * .52)], .028, 'bronze', N(q, 8, 5, 4)); M.box((0, .12, s * .555), (L - .3, .035, .02), 'warm')
    for i in range(N(q, 150, 50, 1)): n = N(q, 150, 50, 1); M.box((-L / 2 + (i + .5) * L / n, .575, 0), (L / n * (.9 if n > 1 else 1), .05, .92), 'rubber')
    g = np.random.default_rng(4); x = -L / 2 + .8
    while x < L / 2 - .8:
        k = g.random(); s = (.55 + .45 * g.random(), .28 + .26 * g.random(), .42 + .16 * g.random()); put(M, (x, .60, .05 * (g.random() - .5)), .25 * (g.random() - .5), trunk, q, s, ('leather', 'terracotta', 'linen', 'leather')[g.integers(4)])
        if k > .6: put(M, (x, .60 + s[1] + .10, 0), .5 * (g.random() - .5), parcel, (.40, .20, .30), q, 'linen')
        x += s[0] + .35 + 1.1 * g.random()


def armillary(M, c, R, q, hang):
    """World ring hanging in the hall: meridians, an equator with route pearls, a small sun."""
    c = np.array(c, float); w = np.linspace(0, TAU, N(q, 80, 40, 18), endpoint=False); M.tube([c + [0, R * 1.02, 0], [c[0], hang, c[2]]], .012, 'bronze', 5); pearl(M, c, R * .20, q)
    for i in range(N(q, 6, 4, 2)): a = i * math.pi / N(q, 6, 4, 2); M.tube(c + np.stack([R * np.sin(w) * math.cos(a), R * np.cos(w), R * np.sin(w) * math.sin(a)], -1), .014, 'bronze', N(q, 6, 4, 3), closed=True)
    for h in (-.5, 0, .5): r = R * math.cos(math.asin(h)); M.tube(c + np.stack([r * np.sin(w), 0 * w + R * h, r * np.cos(w)], -1), .022 if h == 0 else .012, 'bronze', N(q, 6, 4, 3), closed=True)
    tilt = .41; M.tube(c + 1.12 * R * np.stack([np.sin(w), np.cos(w) * math.sin(tilt), np.cos(w) * math.cos(tilt)], -1), .03, 'warm', N(q, 6, 4, 3), closed=True, flat=.4); g = np.random.default_rng(9)
    if q < 2:
        for i in range(9): u, v = g.normal(size=3), g.normal(size=3); u, v = u / np.linalg.norm(u), v / np.linalg.norm(v); t = np.linspace(0, 1, 16)[:, None]; p = u * (1 - t) + v * t; p = p / np.linalg.norm(p, axis=1, keepdims=True) * R * (1 + .16 * np.sin(t * math.pi)); M.tube(c + p, .007, 'aqua', 4); [pearl(M, c + e * R, .032, 2, 'aqua') for e in (u, v)]


def lobby_missions(M, G, q):
    o = rect(-12.85, -8.35, 12.85, 6.35, 12); ground(M, o); y = F + .004; M.box((0, F + .006, 0.35), (25.2, .012, 1.5), 'paving'); [inlay(M, F + .014, 'line', q, a=(-12.6, z), b=(12.6, z), t=.018) for z in (-.38, 1.08)]
    for x in (-9, -3, 3, 9): M.box((x, F + .006, 3.72), (2.5, .012, 5.2), 'paving'); [inlay(M, F + .014, 'line', q, a=(x + s * 1.22, 1.1), b=(x + s * 1.22, 6.3), t=.014) for s in (-1, 1)]; disc(M, (x, .35), .62, F + .0135, 'terracotta', q); inlay(M, F + .016, 'star', q, c=(x, .35), r=.56, r1=.2, p=8, mat='bronze', mat2='stone')
    slats(M, o, 6.12, q, gap=.26, wave=.24, axis=1, holes=[(0, 2.9, 1.5)]); put(M, (0, F, -7.0), 0, belt, q); put(M, (0, 4.20, -6.6), 0, flap_board, q); [M.tube([(x, 5.0, -6.6), (x, 6.0, -6.6)], .014, 'bronze', 5) for x in (-5, -1.7, 1.7, 5)]
    for i, x in enumerate((-9, -3, 3, 9)):
        put(M, (x, F, -1.42), 0, counter, fillet([(1.55, -.18), (1.15, .06), (-1.15, .06), (-1.55, -.18)], .7, N(q, 10, 5, 3)), q, 1.06, .76); put(M, (x - .55, F + 1.06, -1.5), 0, desk_screen, q); put(M, (x + .85, F + 1.06, -1.42), .3, trunk, q, (.42, .26, .30))
        c = np.array([x, 3.62, -1.4]); w = np.linspace(0, TAU, N(q, 40, 20, 10), endpoint=False); M.tube(c + np.stack([.36 * np.cos(w), .36 * np.sin(w), 0 * w], -1), .03, 'bronze', N(q, 8, 5, 4), closed=True, up=(0, 0, 1)); [M.box(c + [(j - i / 2) * .13, 0, 0], (.055, .34, .05), 'warm') for j in range(i + 1)]; M.tube([c + [0, .36, 0], (x, 5.9, -1.4)], .010, 'bronze', 5)
    for s in (-1, 1):
        rug(M, np.array([s * 6, 3.36]) + outline(N(q, 64, 32, 16), 1.75, 1.55, 6), F + .002, q); put(M, (s * 6, F, 2.38), 0, sofa, 2.6, .96, q); put(M, (s * 6, F, 4.32), math.pi, sofa, 2.6, .96, q, accent=('leather', 'terracotta')); put(M, (s * 6, F + .02, 3.36), 0, table, .28, .38, q); [pot(M, q, .44, .60, 'stone', k, v, (s * x, F, z)) for x, z, k, v in ((12.1, 5.55, 'banana', .75), (12.1, -3.2, 'monstera', 1.0), (12.1, 1.2, 'fern', 1.0))]; put(M, (s * 7.75, F, 3.4), math.pi if s < 0 else 0, floor_lamp, q)
        pendants(M, 5.75, [(s * (7.5 + k * .8), 1.6 + .5 * (i % 2), 1.0 + .35 * ((i * 2) % 3)) for i, k in enumerate((-1, 0, 1, 2))], q, .14)
    armillary(M, (0, 4.45, 2.9), .98, q, 6.0)


def rack(M, G, q, W=3.3, D=1.0, H=2.66, seed=0):
    """Machine cabinet: bronze carcass with glass doors to both aisles, blades with running lights, copper risers."""
    b = .02 if q == 0 else 0; g = np.random.default_rng(seed); M.box((0, .09, 0), (W, .18, D), 'stone', bevel=b); M.box((0, H - .08, 0), (W, .16, D), 'bronze', bevel=b); n = 4; w = W / n
    for i in range(n + 1): M.box((-W / 2 + .035 + i * (W - .07) / n, H / 2, 0), (.07, H - .2, D - .04), 'bronze', bevel=b / 2)
    M.box((0, H / 2, 0), (W - .1, H - .3, D - .34), 'dark')
    for s in (-1, 1):
        for i in range(n):
            x = -W / 2 + .035 + (i + .5) * (W - .07) / n; G_ = [[(x - w / 2 + .05, .22, s * (D / 2 - .04)), (x + w / 2 - .05, .22, s * (D / 2 - .04))], [(x - w / 2 + .05, H - .2, s * (D / 2 - .04)), (x + w / 2 - .05, H - .2, s * (D / 2 - .04))]]; G.grid(G_, 'glass', flip=s < 0)
            if q == 2: M.box((x, H / 2, s * (D / 2 - .165)), (w * .1, H * .6, .01), 'aqua'); continue
            k = N(q, 15, 8, 1)
            for j in range(k):
                y = .30 + (j + .5) * (H - .56) / k; M.box((x, y, s * (D / 2 - .16)), (w - .17, (H - .56) / k * .72, .03), 'steel' if (i + j) % 5 else 'bronze')
                l = g.random(); M.box((x - w * .30, y, s * (D / 2 - .142)), (.05, .014, .006), 'warm' if l > .8 else 'aqua')
                if q == 0: [M.box((x - w * .18 + .045 * m, y, s * (D / 2 - .142)), (.018, .014, .006), 'aqua' if g.random() > .35 else 'dark') for m in range(int(g.integers(2, 7)))]
            if q == 0: M.tube([(x + w / 2 - .09, .9, s * (D / 2 - .01)), (x + w / 2 - .09, 1.6, s * (D / 2 - .01))], .012, 'bronze', 6)
    if q < 2:
        for x in (-W * .32, W * .32): M.tube(curve([(x, H - .02, 0), (x, H + .5, 0), (x, H + .95, .12), (x, H + 1.0, .7)], N(q, 14, 8, 4)), .075, 'copper', N(q, 12, 8, 5)); lathe(M, [(.11, 0), (.12, .03), (.11, .06), (.08, .07)], q, 'bronze', (x, H - .01, 0), (18, 10, 6))


def lobby_infra(M, G, q):
    o = rect(-9.85, -8.85, 9.85, 2.85, 10); ground(M, o); y = F + .004; g = {'mat': 'aqua', 't': .028}
    for z in (-3.7, -6.2): M.box((0, F + .006, z), (18.4, .012, 1.0), 'paving'); [inlay(M, F + .014, 'line', q, a=(-9.1, z + s * .5), b=(9.1, z + s * .5), t=.014) for s in (-1, 1)]; inlay(M, F + .015, 'line', q, a=(-9.0, z), b=(9.0, z), **g)
    disc(M, (0, .2), 2.4, y, 'paving', q, 1.95); disc(M, (0, .2), 1.95, y, 'terracotta', q); [inlay(M, y + .003, 'ring', q, c=(0, .2), r=r, t=t) for r, t in ((2.4, .025), (1.95, .025))]; inlay(M, y + .003, 'line', q, a=(0, -2.2), b=(0, -3.7), **g)
    for i, x in enumerate((-6.9, -2.3, 2.3, 6.9)): [put2(M, G, (x, F, z), 0, rack, q, seed=i * 2 + j) for j, z in enumerate((-5.0, -7.4))]
    slats(M, o, 4.62, q, gap=.26, wave=.08, axis=1, drop=.36)
    for z in (-4.3, -6.7): M.tube([(-9.6, F + 3.66, z), (9.6, F + 3.66, z)], .085, 'copper', N(q, 12, 8, 5)); [ring_x(M, (x, F + 3.66, z), .105, q) for x in (-9, -4.6, 0, 4.6, 9)] if q < 2 else None
    put(M, (0, F, -.62), 0, counter, fillet([(-2.5, .28), (-1.6, -.10), (1.6, -.10), (2.5, .28)], 1.2, N(q, 14, 7, 4)), q, 1.02, .74, glow='aqua', back=True); [put(M, (x, F + 1.02, -.72 + .14 * abs(x)), math.pi - x * .22, desk_screen, q, .72) for x in (-1.75, -.88, 0, .88, 1.75)]
    if q < 2: [M.tube([(x - .09, F + .74, -.31 + .24 * smooth(1.2, 2.3, abs(x))), (x + .09, F + .74, -.31 + .24 * smooth(1.2, 2.3, abs(x)))], .012, 'bronze', 6) for x in np.linspace(-1.5, 1.5, 6)]
    pendants(M, 4.22, [(x, .3, .62 + .15 * (i % 2)) for i, x in enumerate((-1.4, -.5, .5, 1.4))], q, .12)
    for s in (-1, 1): put(M, (s * 8.9, F, .9), -s * math.pi / 2, sofa, 1.7, .84, q, 'leather', ('linen', 'terracotta')); [pot(M, q, .38, .54, 'stone', k, v, (s * 9.2, F, z)) for z, k, v in ((2.25, 'monstera', .8), (-1.6, 'fern', .95))]


def ring_x(M, c, r, q): w = np.linspace(0, TAU, N(q, 24, 14, 8), endpoint=False); M.tube(np.array(c) + np.stack([0 * w, r * np.cos(w), r * np.sin(w)], -1), .022, 'bronze', 5, closed=True, up=(1, 0, 0))


def put2(M, G, at, yaw, fn, *a, **k):
    m, g = M.mark(), G.mark(); fn(M, G, *a, **k); c, s = math.cos(yaw), math.sin(yaw); at = np.array(at, float); f = lambda v: np.stack([v[:, 0] * c + v[:, 2] * s, v[:, 1], -v[:, 0] * s + v[:, 2] * c], -1) + at; M.move(m, f); G.move(g, f)


def light_tree(M, G, q):
    """The tree of knowledge is the carob of the atrium itself: pearls hang from its crown on bronze wires, threads of
    light join neighbours to a web, and a bronze band with small lights winds up the trunk."""
    g = np.random.default_rng(21); n = 34; a = np.arange(n) * 2.39996; r = 1.35 + 2.75 * np.sqrt((np.arange(n) + .5) / n); y = F + 2.55 + .95 * g.random(n) + .42 * (r - 1.35)
    P = np.stack([r * np.sin(a), y, r * np.cos(a)], -1)
    for i, p in enumerate(P):
        top = p * [.86, 1, .86]; top[1] = 7.4; k = N(q, 7, 4, 2); u = np.linspace(0, 1, k)[:, None]; pearl(M, p, .052 + .055 * g.random(), max(q, 1) if i % 4 else q, 'aqua' if i % 4 == 1 else 'warm')
        if q < 2: M.tube(p * (1 - u) + top * u + [0, .05, 0], .0055, 'bronze', 4, caps=False); lathe(M, [(.022, 0), (.026, .02), (.010, .07)], max(q, 1), 'bronze', tuple(p + [0, .05, 0]))
    if q < 2:
        for i, p in enumerate(P):
            for j in np.argsort(np.linalg.norm(P - p, axis=1))[1:3]:
                if i < j or i not in np.argsort(np.linalg.norm(P - P[j], axis=1))[1:3]: u = np.linspace(0, 1, 9)[:, None]; M.tube(p * (1 - u) + P[j] * u - np.concatenate([0 * u, .13 * np.sin(u * math.pi), 0 * u], 1), .0045, 'aqua', 3, caps=False)


def bed(M, q, kinds, seed, W=2.7, D=2.2):
    """Raised planting bed, curved along the drum of the dome, back towards -z."""
    o = outline(N(q, 48, 24, 12), W / 2, D / 2, 3.4); r = lambda k, y: rise(o * [1 - k / (W / 2), 1 - k / (D / 2)], y); M.grid(np.array([r(.10, 0), r(.06, .05), r(.04, .12), r(0, .52), r(-.05, .58), r(-.05, .64), r(.02, .67), r(.24, .67), r(.27, .58), r(1.0, .60) * [1, 1, 0]]), 'stone', close_u=True, mats=lambda i, j: ('bronze', 'stone', 'stone', 'wood', 'wood', 'wood', 'wood', 'stone', 'soil')[i])


def pouf(M, q):
    """Round island seat around a small lamp table."""
    lathe(M, [(.90, 0), (.92, .10)], q, 'wood', n=(48, 24, 12), mats=['wood']); w = np.linspace(0, TAU, N(q, 6, 6, 6), endpoint=False)
    for i, a in enumerate(w): put(M, (.62 * math.sin(a), .28, .62 * math.cos(a)), a, pillow, (0, 0, 0), (.66, .34, .62), ('linen', 'linen', 'terracotta')[i % 3], q, 2.8, .03)
    lathe(M, [(.30, .1), (.28, .52), (.36, .55), (.36, .58), (0, .58)], q, 'wood', n=(28, 16, 9), mats=['wood', 'bronze', 'bronze', 'stone']); lathe(M, [(.07, .58), (.06, .60), (.012, .62), (.012, .80)], q, 'bronze', n=(14, 8, 6)); pearl(M, (0, .87, 0), .075, q)


BEDS = [(7.85, -2.696), (4.823, -6.755), (0, -8.3), (-4.823, -6.755), (-7.85, -2.696)]


def lobby_graph(M, G, q):
    ap = 9.45 * math.cos(math.pi / 12) - .12; w = np.arange(12) * TAU / 12 + math.pi / 12; o = np.stack([ap / math.cos(math.pi / 12) * np.sin(w), ap / math.cos(math.pi / 12) * np.cos(w)], -1); ground(M, o); y = F + .004
    disc(M, (0, 0), 6.3, y, 'paving', q, 5.7); disc(M, (0, 0), 3.0, y, 'terracotta', q, 1.5); [inlay(M, y + .003, 'ring', q, c=(0, 0), r=r, t=t) for r, t in ((6.3, .028), (5.7, .028), (3.0, .028))]; g = np.random.default_rng(2); pts = [(2.26 * math.sin(a), 2.26 * math.cos(a)) for a in np.arange(9) * TAU / 9] + [((3.6 + 1.6 * g.random()) * math.sin(a), (3.6 + 1.6 * g.random()) * math.cos(a)) for a in np.arange(18) * TAU / 18 + .1]; P = np.array(pts)
    if q < 2:
        for i, p in enumerate(P):
            disc(M, p, .085 if i % 4 else .15, y + .005, 'bronze', 2); [inlay(M, y + .004, 'line', q, a=p, b=P[j], t=.009) for j in np.argsort(np.linalg.norm(P - p, axis=1))[1:4]]
    light_tree(M, G, q); kinds = [('monstera', 'fern', 'hibiscus', 'agapanthus'), ('banana', 'fern', 'hibiscus', 'fern'), ('banana', 'monstera', 'agapanthus', 'fern'), ('banana', 'hibiscus', 'fern', 'fern'), ('monstera', 'fern', 'lavender', 'agapanthus')]
    for i, (x, z) in enumerate(BEDS):
        a = math.atan2(-x, -z); put(M, (x, F, z), a, bed, q, kinds[i], i)
        if q == 0:
            for j, (u, v, s) in enumerate(((-.45, -.35, .8), (.5, -.3, .75), (.1, .55, .7), (-.75, .35, .7), (.8, .45, .65))): Mesh.plant(kinds[i][j % 4], x + u * math.cos(a) + v * math.sin(a), F + .58, z - u * math.sin(a) + v * math.cos(a), s * (.72 if kinds[i][j % 4] == 'banana' else .9))
    for m, u, kind, v in ((1, -.9, 'palm', .30), (1, 1.3, 'fern', .7), (2, .9, 'banana', .36), (3, 1.5, 'monstera', .6), (4, .97, 'palm', .34), (5, 1.5, 'fern', .8)):  # pots on the benches between the piers
        for s_ in (1, -1): w = s_ * m * math.pi / 6; pot(M, q, .21, .36, 'terracotta' if m % 2 else 'stone', kind, v, (9.2 * math.sin(w) + s_ * u * math.cos(w), 1.31, 9.2 * math.cos(w) - s_ * u * math.sin(w)))
    for x in (-4.172, 4.172): [put(M, (x, F, z), .3, pouf, q) for z in (-4.172, 4.172)]
    for i, (x, z) in enumerate(((6.846, -.865), (-6.846, -.865), (6.562, 2.132), (-6.562, 2.132))): put(M, (x, F, z), math.atan2(-x, -z), stele, .95, 2.02, q, .15, 6, 'aqua' if i < 2 else 'warm', 11 + i)


HALLS = {  # builder, door plane z, doors [(n, x, width, height)], landmark, cameras for the preview
    'lobby-agent': (lobby_agent, 7.25, [(0, 0, 4, 3.5)], 'agent-spire', [('door', (0, 2.6, 6.9), (0, 2.6, 0), 19), ('lounge', (6.6, 2.5, -1.2), (-3.0, 2.2, 3.4), 19)], [(0, 3.9, 4), (4, 3.6, 4), (-4, 3.6, 4), (0, 3.9, -4)]),
    'lobby-memory': (lobby_memory, 7.75, [(0, -5, 2.8, 3.5), (1, 5, 2.8, 3.5)], 'memory-archive', [('door', (-5.5, 2.6, 7.2), (1.6, 2.6, -3.5), 18), ('stacks', (4.65, 2.6, .8), (3.8, 2.2, -8), 20)], [(0, 5, 2), (-6.6, 3.4, 3.4), (6.6, 3.4, 3.4), (-4.6, 4, -5), (4.6, 4, -5)]),
    'lobby-integrations': (lobby_integrations, 4.25, [(0, -8, 2, 2.92), (1, 8, 2, 2.92)], 'integration-gate', [('west', (-5.7, 2.6, 3.9), (-9.0, 2.0, -3.0), 18), ('east', (5.7, 2.6, 3.9), (9.0, 2.0, -3.0), 18)], [(-8, 3.4, 1), (8, 3.4, 1), (-8, 3.4, -2.2), (8, 3.4, -2.2)]),
    'lobby-missions': (lobby_missions, 6.25, [(i, x, 4, 3.5) for i, x in enumerate((-9, -3, 3, 9))], 'mission-terminal', [('door', (-3.4, 2.6, 5.9), (1.5, 2.9, -4), 18), ('side', (11.4, 2.7, 5.6), (-1.5, 2.6, -2.5), 19)], [(-7, 4.4, 2), (0, 4.2, 2), (7, 4.4, 2), (-6, 4, -4.5), (6, 4, -4.5)]),
    'lobby-infra': (lobby_infra, 2.75, [(0, -3.75, 2.4, 3.12), (1, 3.75, 2.4, 3.12)], 'compute-foundry', [('door', (-3.9, 2.6, 2.4), (1.0, 2.2, -4), 18), ('aisle', (9.2, 2.5, -3.6), (-3, 2.1, -4.0), 20)], [(0, 3.6, .5), (-6, 3.6, -3.7), (6, 3.6, -3.7), (0, 3.6, -6.2)]),
    'lobby-graph': (lobby_graph, 8.978, [(0, 0, 3.2, 3.1)], 'knowledge-atrium', [('door', (.8, 2.7, 8.3), (0, 2.8, 0), 18), ('garden', (-6.2, 2.6, 4.6), (3.0, 2.4, -3.4), 19)], [(0, 4.4, 2.6), (3, 3.6, -3), (-3, 3.6, -3)]),
}
pick = [p for p in os.environ.get('HALLS', '').split(',') if p] or list(HALLS)
for name in pick:
    build, dz, doors, home, cams, lamps = HALLS[name]; reset()
    for q in (0,) if LOOK else (0, 1, 2):
        Mesh.plants.clear(); M, G = Mesh(), Mesh(); build(M, G, q); obs = [M.build('structure')] + ([G.build('panes')] if G.n else []); obs[0].name = 'structure'
        if len(obs) > 1: obs[1].name = 'panes'
        for n, x, w, h in doors:
            for side, tag in ((-1, 'l'), (1, 'r')): D = Mesh(); door_leaf(D, D, w / 2, h, side, q); ob = D.build(f'door_{n}_{tag}'); ob.name = f'door_{n}_{tag}'; ob.location = V(np.array((x + side * w / 4, .88, dz), float)); obs.append(ob)
        print('PROP', name, q, 'tris', [sum(len(f.vertices) - 2 for f in o.data.polygons) for o in obs][:3])
        if q == 0: save_plants(f'{OUT}/{name}-plants.json')
        if not LOOK: panes = obs[1:2] if G.n else []; [setattr(o, 'hide_render', True) for o in panes]; bake_ao([o for o in obs if o not in panes], distance=2.2, samples=28, ground=None); [setattr(o, 'hide_render', False) for o in panes]; export(obs, f'{OUT}/{name}-lod{q}.glb'); [bpy.data.objects.remove(o) for o in obs]
    if LOOK:
        path = f'{OUT}/{home}-lod0.glb'
        if os.path.exists(path): bpy.ops.import_scene.gltf(filepath=path)
        for i, p in enumerate(lamps): l = bpy.data.lights.new(f'lamp{i}', 'POINT'); l.energy = 260; l.color = (1, .78, .52); l.shadow_soft_size = .3; lo = bpy.data.objects.new(f'lamp{i}', l); lo.location = V(np.array(p, float)); bpy.context.scene.collection.objects.link(lo)
        preview(f'{OUT}/{name}', cams, size=(1400, 800), samples=32)
