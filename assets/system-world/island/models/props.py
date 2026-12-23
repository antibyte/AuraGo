"""Street, garden and harbour kit of the island. Ids shared with v2/v3 keep their footprint, so routes and colliders stay valid.
blender -b -P props.py -- <out dir> [preview]     PROPS=id,id limits the set. Parts other than `structure` are own nodes with a pivot."""
import sys, os, math, json; HERE = os.path.dirname(__file__); sys.path.insert(0, os.path.join(HERE, '..'))
import numpy as np, bpy
from kit import *
from forms import *
OUT = sys.argv[sys.argv.index('--') + 1]; LOOK = 'preview' in sys.argv
MATS.update({'terracotta': ((.52, .20, .085), .7, 0, 0), 'leather': ((.30, .13, .055), .6, 0, 0)})
N = lambda q, a, b, c: (a, b, c)[q]


class Kit:
    """One mesh per named node; `glass` and friends stay in the node they belong to."""
    def __init__(self): self.parts = {}; self.pivot = {}
    def __getitem__(self, k): return self.parts.setdefault(k, Mesh())


def lathe(M, prof, q, mat='stone', at=(0, 0, 0), n=(40, 20, 10), mats=None): M.revolve(prof, mat, N(q, *n), at=at, mats=mats)
def ring(M, y, r, t, mat, q, at=(0, 0), n=(40, 20, 10)): w = np.linspace(0, TAU, N(q, *n), endpoint=False); M.tube(np.stack([at[0] + r * np.sin(w), 0 * w + y, at[1] + r * np.cos(w)], -1), t, mat, N(q, 8, 5, 4), closed=True)
def arc(c, r, a0, a1, n, plane='xy'): a = np.linspace(a0, a1, n); u, v = r * np.cos(a), r * np.sin(a); return np.stack([c[0] + u, c[1] + v, 0 * a + c[2]], -1) if plane == 'xy' else np.stack([0 * a + c[0], c[1] + v, c[2] + u], -1)
def pearl(M, c, r, q, mat='warm'): a = np.linspace(-math.pi / 2, math.pi / 2, N(q, 12, 8, 5)); lathe(M, [(max(r * math.cos(t), 0), r * math.sin(t)) for t in a], q, mat, c, (22, 12, 7))


def lily(M, tip, r, q, down=True, mat='bronze'):
    """Bell shaped lamp head with a glowing pearl, opening downward."""
    s = -1 if down else 1; P = [(.03, .33), (.10, .305), (.175, .24), (.215, .14), (.24, .04), (.285, -.05), (.36, -.115), (.345, -.115), (.265, -.03), (.215, .06), (.18, .16), (.08, .25)]; P = [(a * r / .36, tip[1] + (-s) * b * r / .36) for a, b in P]
    M.revolve([(a, b) for a, b in P][::1 if down else -1][::-1], mat, N(q, 30, 16, 8), at=(tip[0], 0, tip[2]), mats=['plaster' if i < 5 else mat for i in range(11)] if down else None); pearl(M, (tip[0], tip[1] + .02 * r, tip[2]), r * .52, q)


def street_lamp(K, q):
    M = K['structure']; lathe(M, [(.30, 0), (.30, .16), (.27, .22), (.20, .28), (.17, .40), (.12, .52)], q, 'stone'); lathe(M, [(.125, .50), (.135, .54), (.10, .62), (.075, 1.2), (.058, 3.0), (.050, 4.6)], q, 'bronze', n=(20, 12, 7))
    for y in (.95, 3.0): ring(M, y, .085, .018, 'bronze', q, n=(20, 12, 8))
    stem = curve([(0, 4.5, 0), (.02, 5.4, 0), (.25, 6.2, 0), (.85, 6.62, 0), (1.50, 6.48, 0), (1.86, 6.02, 0), (1.90, 5.72, 0)], N(q, 30, 16, 8)); M.tube(stem, np.linspace(.050, .026, len(stem)), 'bronze', N(q, 10, 7, 5)); lily(M, (1.90, 5.42, 0), .36, q)
    if q < 2:
        s2 = curve([(0, 4.2, 0), (-.05, 4.9, 0), (-.14, 5.25, .0), (-.24, 5.28, 0), (-.27, 5.12, 0)], 14); M.tube(s2, np.linspace(.035, .02, 14), 'bronze', 7); pearl(M, (-.27, 5.0, 0), .10, q)
        t = np.linspace(0, 1, 30); M.tube(np.stack([.10 * np.cos(t * 9), 3.05 + t * 2.2, .10 * np.sin(t * 9)], -1) + np.interp(t, [0, .6, 1], [0, 0, .1])[:, None] * [1, 0, 0], .012, 'bronze', 5)


def planter(K, q):
    M = K['structure']; n = N(q, 56, 28, 14); o = outline(n, 1.72, .76, 2.6); r = lambda k, y: rise(o * [1 + k / 1.72, 1 + k / .76], y)
    M.grid(np.array([r(-.22, 0), r(-.20, .06), r(-.10, .14), r(.0, .40), r(.06, .62), r(.08, .68), r(.06, .73), r(-.06, .73), r(-.08, .66), r(-1, .66) * [0, 1, 0]]), 'stone', close_u=True, mats=lambda i, j: 'bronze' if i in (4, 5) and False else ('soil' if i == 8 else 'stone'))
    M.tube(r(.035, .50), .022, 'bronze', N(q, 8, 5, 4), closed=True); M.tube(r(-.19, .05), .03, 'bronze', N(q, 8, 5, 4), closed=True)
    if q == 0:
        for x, kind, s in ((-1.15, 'agapanthus', .8), (-.55, 'shrub', .8), (.05, 'bougain', .7), (.65, 'shrub', .75), (1.2, 'lavender', .85)): Mesh.plant(kind, x, .66, .05, s)
        for x, z, y in ((-1.3, .62, 0), (.2, .78, 0), (1.3, -.62, math.pi), (-.3, -.78, math.pi)): Mesh.plant('bougainhang', x, .70, z, .6, y)


def bench(M, L, D, q, back=True, y0=0):
    k = N(q, 11, 5, 3); prof = curve([(0, .46, D * .46), (0, .475, D * .2), (0, .45, -D * .10), (0, .47, -D * .30), (0, .60, -D * .42), (0, .92, -D * .50)] if back else [(0, .46, D * .48), (0, .47, 0), (0, .46, -D * .48)], k)
    for i in range(k - (q > 0)):
        p = prof[i]; d = (prof[min(i + 1, k - 1)] - prof[max(i - 1, 0)]); a = math.atan2(d[1], -d[2]); m = M.mark(); w = np.linalg.norm(prof[1] - prof[0]) * .80; M.box((0, 0, 0), (L, .030, w), 'wood', bevel=.010 if q == 0 else 0); M.move(m, lambda v: np.stack([v[:, 0], v[:, 1] * math.cos(a) + v[:, 2] * -math.sin(a) + p[1] + y0, v[:, 1] * math.sin(a) + v[:, 2] * math.cos(a) + p[2]], -1))
    for x in ((-L * .40, 0, L * .40) if L > 2.4 else (-L * .38, L * .38)):
        under = prof - [0, .035, 0]; M.tube(under + [x, y0, 0], .020, 'bronze', N(q, 7, 5, 4)); M.tube(curve([(x, y0 + .43, D * .42), (x, y0 + .22, D * .30), (x, y0 + .0, D * .46)], 8), .024, 'bronze', N(q, 7, 5, 4)); M.tube(curve([(x, y0 + .44, -D * .28), (x, y0 + .22, -D * .26), (x, y0, -D * .46)], 8), .024, 'bronze', N(q, 7, 5, 4))
        if back and q < 2 and x: M.tube(curve([(x * 1.18, y0 + .46, D * .40), (x * 1.2, y0 + .66, D * .36), (x * 1.2, y0 + .70, -D * .05), (x * 1.18, y0 + .72, -D * .44)], 14), .020, 'bronze', 6)


def street_bench(K, q): bench(K['structure'], 2.0, .60, q)
def long_bench(K, q):
    M = K['structure']
    for x in (-1.32, 1.32): M.box((x, .24, 0), (.34, .48, .74), 'stone', bevel=.05 if q < 2 else 0)
    bench(M, 2.34, .72, q)


def kiosk(K, q):
    M = K['structure']; at = np.array([0, 0, 0]); n = N(q, 48, 24, 12); lathe(M, [(1.30, 0), (1.30, .10), (1.22, .12), (1.22, .92), (1.30, .97)], q, 'white', n=(48, 24, 12), mats=['bronze', 'white', 'white', 'white']); lathe(M, [(1.0, .97), (1.38, .97), (1.38, 1.04), (.98, 1.04)], q, 'wood', n=(48, 24, 12)); M.revolve([(1.0, .02), (1.0, 1.04)][::-1], 'wood', n)
    ring(M, .30, 1.225, .02, 'bronze', q, n=(48, 24, 12)); ring(M, .80, 1.225, .014, 'aqua', q, n=(48, 24, 12)); lathe(M, [(.20, .02), (.16, .3), (.11, 1.2), (.10, 2.6), (.34, 3.05)], q, 'bronze', n=(16, 10, 6))
    # Scalloped canopy: eight petals of cloth between bronze ribs.
    P = 8; a = np.linspace(0, TAU, n + 1)[:-1]; w = np.abs(np.sin(a * P / 2)); T = np.linspace(0, 1, N(q, 11, 6, 4)); R = .16 + 1.74 * T; Y = 3.44 - .28 * T ** 1.7 - .30 * T ** 5
    G = np.array([np.stack([R[i] * (1 - .05 * T[i] * (1 - w)) * np.sin(a), Y[i] + .12 * T[i] * w ** .7 * (1 - .4 * T[i]) - .02, R[i] * (1 - .05 * T[i] * (1 - w)) * np.cos(a)], -1) for i in range(len(T))])
    M.grid(G[::-1], 'fabric', close_u=True); M.grid(G - [0, .02, 0], 'fabric', close_u=True); M.tube(G[-1], .016, 'red', N(q, 6, 4, 3), closed=True); lathe(M, [(.17, 3.42), (.18, 3.47), (.06, 3.53), (.0, 3.62)], q, 'bronze', n=(16, 10, 6))
    if q < 2:
        for i in range(P): b = TAU * (i + .0) / P; s, c = math.sin(b), math.cos(b); M.tube([(r * s, y - .045, r * c) for r, y in zip(R, Y)], .016, 'bronze', 5)
        for i in range(6): b = TAU * (i + .5) / 6; M.tube(curve([(1.12 * math.sin(b), 1.04, 1.12 * math.cos(b)), (1.10 * math.sin(b), 2.0, 1.10 * math.cos(b)), (1.0 * math.sin(b), 2.9, 1.0 * math.cos(b)), (.72 * math.sin(b), 3.28, .72 * math.cos(b))], 10), .020, 'bronze', 6)
        for i in range(7): b = .3 + TAU * i / 7; c = (1.17 * math.sin(b), 1.04, 1.17 * math.cos(b)); lathe(M, [(.05, 0), (.075, .04), (.08, .12), (.05, .17), (.045, .21), (.06, .23)], q, ('terracotta', 'white', 'bronze')[i % 3], c, (14, 8, 5))
        for i in range(4): b = TAU * (i + .25) / 4; pearl(M, (1.3 * math.sin(b), 2.72, 1.3 * math.cos(b)), .075, 1); M.tube([(1.3 * math.sin(b), 2.79, 1.3 * math.cos(b)), (1.3 * math.sin(b), 3.2, 1.3 * math.cos(b))], .006, 'bronze', 4)


def cafe_set(K, q):
    M = K['structure']; lathe(M, [(.24, 0), (.22, .03), (.05, .06), (.035, .68), (.12, .72)], q, 'bronze', n=(20, 12, 7)); lathe(M, [(.0, .72), (.44, .72), (.46, .74), (.44, .765), (.0, .765)], q, 'stone', n=(36, 18, 10)); ring(M, .742, .457, .012, 'bronze', q)
    M.tube([(0, .76, 0), (0, 2.8, 0)], .022, 'bronze', N(q, 8, 6, 4)); P = 8; n = N(q, 48, 24, 16); a = np.linspace(0, TAU, n + 1)[:-1]; w = np.abs(np.sin(a * P / 2)); T = np.linspace(0, 1, N(q, 8, 5, 3))
    rad = lambda t: (.03 + 1.38 * t) * (1 - .06 * t * w); G = np.array([np.stack([rad(t) * np.sin(a), 2.74 - .52 * t ** 1.35 - .05 * t * w, rad(t) * np.cos(a)], -1) for t in T]); stripes = lambda i, j: 'fabric' if (j * P // n) % 2 else 'red'
    M.grid(G[::-1], 'fabric', close_u=True, mats=stripes); M.grid(np.concatenate([G - [0, .012, 0], [G[-1] - [0, .13, 0]]]), 'fabric', close_u=True, mats=stripes); pearl(M, (0, 2.78, 0), .04, 1, 'bronze')
    for i in range(3):
        b = TAU * i / 3 + .5; c = np.array([.98 * math.sin(b), 0, .98 * math.cos(b)]); m = M.mark(); lathe(M, [(.0, .44), (.20, .44), (.215, .455), (.20, .475), (.0, .485)], q, 'wood', n=(22, 12, 7))
        if q < 2:
            M.tube(curve([(-.20, .0, .17), (-.18, .44, .12), (-.21, .72, .17), (-.13, .92, .22), (0, .97, .235), (.13, .92, .22), (.21, .72, .17), (.18, .44, .12), (.20, 0, .17)], 34), .014, 'bronze', 6); M.tube(curve([(-.12, .46, .17), (-.09, .72, .21), (0, .82, .225), (.09, .72, .21), (.12, .46, .17)], 14), .010, 'bronze', 5)
            for sx in (-1, 1): M.tube([(sx * .15, .44, -.12), (sx * .19, 0, -.19)], .014, 'bronze', 6)
        M.move(m, lambda v: np.stack([v[:, 0] * math.cos(b) + v[:, 2] * math.sin(b), v[:, 1], -v[:, 0] * math.sin(b) + v[:, 2] * math.cos(b)], -1) + c)
    if q == 0:
        for b in (.4, 2.6): c = (.24 * math.sin(b), .765, .24 * math.cos(b)); lathe(M, [(.06, 0), (.065, .008), (.02, .012), (.032, .03), (.038, .07)], 1, 'white', c)
        lathe(M, [(.035, 0), (.05, .05), (.03, .12), (.035, .15)], 1, 'terracotta', (.05, .765, -.2)); Mesh.plant('daisy', .05, .88, -.2, .3)


def charge_post(K, q):
    M = K['structure']; lathe(M, [(.72, 0), (.72, .05), (.68, .07), (.56, .07), (.53, .055), (.47, .055), (.44, .07), (.0, .07)], q, 'stone', n=(48, 24, 12), mats=['bronze', 'stone', 'stone', 'aqua', 'aqua', 'stone', 'paving'])
    s = curve([(0, .06, -.62), (0, .8, -.70), (0, 1.5, -.55), (0, 1.86, -.12), (0, 1.80, .16)], N(q, 18, 10, 6)); sweep(M, s, np.linspace(.30, .16, len(s)), .06, min(q, 2), mat='white', up=np.stack([0 * s[:, 0], np.interp(np.arange(len(s)), [0, len(s) - 1], [.0, 1]), np.interp(np.arange(len(s)), [0, len(s) - 1], [-1, -.2])], -1)); lily(M, (0, 1.66, .18), .17, q)


def info_pylon(K, q):
    M = K['structure']; M.box((0, .08, 0), (.96, .16, .44), 'stone', bevel=.03 if q < 2 else 0); T = np.linspace(0, 1, N(q, 12, 7, 4)); Y = .14 + 2.52 * T; W = .36 - .07 * np.sin(T * math.pi) + .05 * T; D = .10 - .035 * T; n = N(q, 24, 12, 8)
    M.grid(np.array([rise(outline(n, w, d, 4), y) for w, d, y in zip(W, D, Y)]), 'plaster', close_u=True, caps='bronze')
    for sx in (-1, 1): M.tube(np.stack([sx * (W + .004), Y, 0 * Y], -1), .022, 'bronze', N(q, 7, 5, 4))
    if q < 2:
        for sz in (-1, 1):
            f = lambda y: float(np.interp(y, Y, D)) * sz
            for r_, t in ((.135, .012), (.075, .009)): a = np.linspace(0, TAU, 28, endpoint=False); M.tube(np.stack([r_ * np.cos(a), 2.12 + r_ * np.sin(a), 0 * a + f(2.12)], -1), t, 'bronze', 6, closed=True)
            for i in range(6): M.box((-.03 + .02 * (i % 2), 1.72 - .16 * i, f(1.72 - .16 * i)), (.34 - .06 * (i % 3), .028, .012), 'aqua' if i == 0 else 'bronze')


def mooring_post(K, q):
    M = K['structure']; lathe(M, [(.30, 0), (.30, .05), (.19, .09), (.14, .20), (.13, .40), (.17, .50), (.245, .55), (.25, .60), (.19, .64), (.0, .66)], q, 'bronze', n=(28, 16, 9))
    if q < 2: t = np.linspace(0, 1, 90); a = t * TAU * 3.2; r = .17 + .015 * np.sin(a * .5); M.tube(np.stack([r * np.cos(a), .16 + .16 * t, r * np.sin(a)], -1), .024, 'rope', 6); M.tube(curve([(.18, .30, 0), (.40, .10, .05), (.62, .03, .0), (.85, .03, -.12), (1.03, .03, .02)], 18), .024, 'rope', 6)


def amphorae(K, q):
    M = K['structure']; body = [(.09, 0), (.12, .03), (.10, .07), (.22, .32), (.27, .55), (.24, .74), (.14, .88), (.10, .94), (.10, 1.00), (.145, 1.05), (.125, 1.055), (.08, .99)]
    for x, z, s, m_ in ((-.36, 0, 1.18, 'terracotta'), (.12, .02, .90, 'plaster'), (.46, -.02, .66, 'terracotta')):
        lathe(M, [(r * s * .92, y * s) for r, y in body], q, m_, (x, 0, z), (26, 14, 8)); ring(M, 1.045 * s, .13 * s, .014 * s, 'bronze', q, (x, z), (24, 14, 8)); ring(M, .55 * s, .25 * s, .008, 'bronze', q, (x, z), (24, 14, 8)) if q == 0 else None
        if q < 2: [M.tube(curve([(x + k * .20 * s, .78 * s, z), (x + k * .26 * s, .92 * s, z), (x + k * .19 * s, 1.0 * s, z), (x + k * .10 * s, .97 * s, z)], 10), .017 * s, m_, 6) for k in (-1, 1)]
    if q == 0: Mesh.plant('agapanthus', -.36, 1.18, 0, .7); Mesh.plant('lavender', .12, .90, .02, .6)


def bollard(K, q):
    M = K['structure']; lathe(M, [(.11, 0), (.11, .04), (.085, .08), (.070, .55), (.075, .70)], q, 'stone', n=(14, 10, 6), mats=['bronze', 'stone', 'stone', 'stone']); lathe(M, [(.085, .70), (.09, .73), (.07, .75), (.07, .84), (.095, .86), (.07, .93), (.0, .97)], q, 'bronze', n=(14, 10, 6), mats=['bronze', 'bronze', 'warm', 'bronze', 'bronze', 'bronze'])


def lantern_post(K, q):
    M = K['structure']; lathe(M, [(.11, 0), (.11, .10), (.06, .16), (.035, .5), (.028, 2.5)], q, 'bronze', n=(14, 9, 6)); s = curve([(0, 2.45, 0), (0, 2.85, 0), (.08, 3.06, 0), (.22, 3.06, 0), (.27, 2.92, 0)], N(q, 14, 9, 5)); M.tube(s, np.linspace(.028, .014, len(s)), 'bronze', N(q, 7, 5, 4))
    c = (.27, 2.55, 0); lathe(M, [(.03, .34), (.10, .27), (.11, .25)][::-1], q, 'bronze', c, (12, 8, 6)); lathe(M, [(.10, .0), (.11, .02), (.085, .05), (.085, .22), (.10, .25)], q, 'warm', c, (12, 8, 6), ['bronze', 'bronze', 'warm', 'bronze'])
    if q < 2: [M.tube([(c[0] + .095 * math.sin(b), 2.57, .095 * math.cos(b)), (c[0] + .095 * math.sin(b), 2.81, .095 * math.cos(b))], .007, 'bronze', 4) for b in np.arange(6) * TAU / 6]


def litter_bin(K, q):
    M = K['structure']; lathe(M, [(.24, .0), (.24, .06), (.21, .08), (.225, .5), (.27, .92), (.285, .95), (.265, .97), (.20, .90), (.18, .5)], q, 'dark', n=(28, 16, 9), mats=['stone', 'stone', 'dark', 'dark', 'bronze', 'bronze', 'dark', 'dark'])
    if q < 2: n = N(q, 26, 14, 0); [M.tube([(r * math.sin(b), y, r * math.cos(b)) for r, y in ((.215, .08), (.232, .5), (.277, .93))], .009, 'bronze', 4) for b in np.arange(n) * TAU / n]


def banner_mast(K, q):
    M = K['structure']; lathe(M, [(.24, 0), (.24, .14), (.15, .20), (.10, .34)], q, 'stone', n=(20, 12, 7)); lathe(M, [(.07, .32), (.045, 1.2), (.030, 7.0), (.06, 7.05), (.03, 7.12), (.0, 7.24)], q, 'bronze', n=(14, 9, 6)); M.tube([(-.05, 6.75, 0), (1.05, 6.95, 0)], .016, 'bronze', N(q, 6, 5, 4))
    B = K['banner']; k, m = N(q, 24, 12, 6), N(q, 9, 5, 3); t = np.linspace(0, 1, k); u = np.linspace(0, 1, m); w = .92 * (1 - .30 * t ** 2); P = np.array([[(.08 + uu * ww, 6.74 + .16 * uu - 3.6 * tt - (.45 * (1 - abs(2 * uu - 1)) if tt == 1 else 0), .07 * math.sin(tt * 7 + uu * 2) * tt) for uu in u] for tt, ww in zip(t, w)]); mm = lambda i, j: 'red' if j in (0, m - 2) and m > 3 else 'fabric'; B.grid(P, 'fabric', mats=mm); B.grid(P[:, ::-1], 'fabric', mats=mm)


def flower_bed(K, q):
    M = K['structure']; n = N(q, 48, 24, 14); o = outline(n, 1.6, .70, 3.4); r = lambda k, y: rise(o * [1 - k / 1.6, 1 - k / .7], y); M.grid(np.array([r(0, 0), r(0, .26), r(.03, .30), r(.15, .30), r(.18, .26), r(.70, .30) * [0, 1, 0]]), 'stone', close_u=True, mats=lambda i, j: 'soil' if i == 4 else 'stone'); M.tube(r(-.004, .16), .012, 'bronze', N(q, 6, 4, 3), closed=True)
    if q == 0: [Mesh.plant(k, x, .26, z, s) for k, x, z, s in (('lavender', -1.2, .1, .9), ('agapanthus', -.75, -.15, .8), ('daisy', -.4, .25, .8), ('hibiscus', 0, -.05, .7), ('daisy', .4, .25, .8), ('lavender', .75, -.12, .9), ('grass', 1.15, .1, .8), ('lavender', -.1, .35, .6))]


def hull(M, L, B, H, q, mat='white', keel=.35, flare=.16, sheer=.22, deck='wood', stern=.72, rim='wood', inside=None, depth=.0):
    """Round bilge hull, bow +x, waterline y = 0, deck at H with sheer."""
    a, b = N(q, 30, 16, 9), N(q, 11, 7, 5); t = np.linspace(0, 1, a); x = -L / 2 + L * t; w = B / 2 * np.where(t < .55, stern + (1 - stern) * np.sin(np.clip(t / .55, 0, 1) * math.pi / 2), np.cos(np.clip((t - .55) / .45, 0, 1) ** 1.7 * math.pi / 2) ** .8); w = np.maximum(w, .012); nose = np.clip((t - .80) / .20, 0, 1) ** 1.6; top = H + sheer * (2 * t - .75) ** 2 * (t > .375) + sheer * .25 * np.clip(.375 - t, 0, 1); bot = -keel * (1 - np.clip((t - .70) / .30, 0, 1) ** 2.4 * 1.0) * (1 - .25 * np.clip(.2 - t, 0, 1) / .2)
    S = np.linspace(-1, 1, 2 * b - 1); P = np.array([[(x[i] + L * .055 * nose[i] * (abs(s) ** 1.2 - 1), bot[i] + (top[i] - bot[i]) * abs(s) ** 1.9, np.sign(s) * w[i] * (1 - (1 - abs(s)) ** 2.4) * (1 - flare * (1 - abs(s)))) for s in S] for i in range(a)]); M.grid(P, mat, caps=mat, flip=True, mats=lambda i, j: 'dark' if .5 * (P[i, j, 1] + P[i, j + 1, 1]) < -.06 else mat)
    for e in (0, -1): M.tube(P[:, e] + [0, .01, 0], .035 * min(1, L / 7), rim, N(q, 7, 5, 4))
    D = np.array([[(P[i, 0, 0], top[i] - depth, z) for z in np.linspace(P[i, 0, 2], P[i, -1, 2], 3) * .97] for i in range(a)]); M.grid(D, deck, uv=np.stack([D[..., 2], D[..., 0]], -1)); M.grid(np.array([P[:, 0], P[:, 0] * [1, 0, .97] + np.stack([0 * x, top - depth, 0 * x], -1)]), inside or mat, flip=True); M.grid(np.array([P[:, -1] * [1, 0, .97] + np.stack([0 * x, top - depth, 0 * x], -1), P[:, -1]]), inside or mat, flip=True); return lambda px: (float(np.interp(px, x, w)), float(np.interp(px, x, top)))


def sail(M, tack, clew, head, belly, q, mat='fabric', side=1):
    a, b = N(q, 16, 9, 5), N(q, 10, 6, 4); T, C, H = (np.array(v, float) for v in (tack, clew, head)); P = []
    for i, t in enumerate(np.linspace(0, .985, a)): l = T + (H - T) * t; r = C + (H - C) * t + np.array([-.10, 0, 0]) * math.sin(t * math.pi) * np.linalg.norm(H - T) * .16; P.append([l + (r - l) * u + np.array([0, 0, side * belly * math.sin(u * math.pi) * (1 - t) ** .6 * math.sin(min(t + .25, 1) * math.pi / 1.25)]) for u in np.linspace(0, 1, b)])
    P = np.array(P); M.grid(P, mat); M.grid(P[:, ::-1], mat)
    if q == 0: [M.tube(P[i] + [0, 0, side * .004], .006, 'rope', 3) for i in (3, 6, 9, 12)]
    M.tube(P[:, -1], .010, 'rope', 3) if q < 2 else None


def sail_skiff(K, q):
    M = K['structure']; f = hull(M, 5.4, 1.86, .50, q, 'wood', .30, depth=.20, deck='wood', inside='wood')
    for x in (-1.3, .1): M.box((x, .42, 0), (.28, .04, f(x)[0] * 1.9), 'wood', bevel=.01 if q < 2 else 0)
    R = K['rig']; R.tube([(.75, .3, 0), (.75, 6.5, 0)], [.045, .025], 'wood', N(q, 8, 6, 4)); R.tube([(.72, 1.05, 0), (-2.1, 1.15, 0)], .028, 'wood', N(q, 8, 6, 4)); pearl(R, (.75, 6.55, 0), .05, 1, 'bronze'); sail(R, (.70, 1.15, 0), (-2.0, 1.22, 0), (.72, 6.3, 0), .42, q); sail(R, (2.45, .75, 0), (.55, 1.05, .1), (.80, 5.4, 0), .30, q, 'red')
    if q < 2: [R.tube([(a, .55, z), (.75, 6.2, 0)], .006, 'rope', 3) for a, z in ((2.55, 0), (.6, .85), (.6, -.85))]
    K.pivot['rig'] = (.75, 0, 0)


def launch(K, q):
    M = K['structure']; f = hull(M, 9.0, 2.9, .85, q, 'white', .45, sheer=.35, depth=.18, inside='wood'); o = [(x, z) for x, z in ((-3.0, 1.12), (1.2, 1.18), (1.2, -1.18), (-3.0, -1.12))]
    if q < 2: t = np.linspace(-4.3, 4.3, N(q, 40, 20, 0)); [M.tube(np.array([(x, .55 + (f(x)[1] - .85) * .8, s * f(x)[0] * .985) for x in t]), .03, 'bronze', 6) for s in (-1, 1)]
    # Canopy on six curved bronze ribs, glowing pearl line, benches, wheel stand.
    xs = np.linspace(-3.4, 1.5, N(q, 16, 9, 5)); u = np.linspace(-1, 1, N(q, 13, 8, 5)); C = np.array([[(x + .15 * (1 - v * v), 3.02 - .38 * v ** 2 - .10 * ((x + .95) / 2.45) ** 2, v * 1.36) for v in u] for x in xs]); M.grid(C, 'fabric'); M.grid(C[:, ::-1] - [0, .025, 0], 'plaster'); [M.tube(C[:, e], .022, 'red', N(q, 6, 5, 4)) for e in (0, -1)]; [M.tube(C[e], .022, 'bronze', N(q, 6, 5, 4)) for e in (0, -1)]
    for x in (-3.2, -.95, 1.3):
        for s in (-1, 1): M.tube(curve([(x, .72, s * 1.16), (x, 1.6, s * 1.30), (x, 2.35, s * 1.32), (x + .02, 2.68, s * 1.24)], 9), .024, 'bronze', N(q, 7, 5, 4))
    for s in (-1, 1): M.box((-1.4, 1.02, s * .92), (3.2, .10, .44), 'leather', bevel=.04 if q < 2 else 0); M.box((-1.4, .84, s * .92), (3.2, .30, .40), 'wood', bevel=.02 if q < 2 else 0); M.box((-1.4, 1.26, s * 1.14), (3.2, .34, .08), 'leather', bevel=.03 if q < 2 else 0)
    M.box((1.75, 1.18, 0), (.34, .95, 1.1), 'wood', bevel=.05 if q < 2 else 0); m = np.linspace(-1, 1, 9); W = np.array([[(2.02 - .30 * h, 1.60 + .46 * h, 1.02 * v * (1 - .1 * h)) for v in m] for h in (0, .5, 1)]); M.grid(W, 'glass'); M.tube(W[-1], .018, 'bronze', 5)
    if q < 2: a = np.linspace(0, TAU, 24, endpoint=False); M.tube(np.stack([1.50 - .0 * a, 1.55 + .24 * np.sin(a), .24 * np.cos(a)], -1), .018, 'wood', 6, closed=True); [M.tube([(1.50, 1.55, 0), (1.50, 1.55 + .23 * math.sin(b), .23 * math.cos(b))], .010, 'bronze', 4) for b in np.arange(6) * TAU / 6]; M.tube(curve([(-4.4, .98, .9), (-4.5, 1.35, .95), (-4.48, 1.42, 0), (-4.5, 1.35, -.95), (-4.4, .98, -.9)], 22), .018, 'bronze', 6); [M.tube([(x, 2.88, 0), (x, 2.72, 0)], .006, 'bronze', 4) or pearl(M, (x, 2.66, 0), .06, 1) for x in (-2.6, -.95, .7)]
    pearl(M, (4.2, 1.42, 0), .06, 1); M.tube(np.array([(4.2, 1.2, 0), (4.2, 1.40, 0)]), .015, 'bronze', 5)


def barge(K, q):
    M = K['structure']; f = hull(M, 22, 6.2, 1.25, q, 'white', .70, sheer=.55, stern=.86, depth=.12); t = np.linspace(-10.6, 10.6, N(q, 60, 30, 12)); [M.tube(np.array([(x, .92 + (f(x)[1] - 1.25) * .7, s * f(x)[0] * .99) for x in t]), .05, 'bronze', N(q, 7, 5, 4)) for s in (-1, 1)]
    # Deckhouse aft with a planted roof, awning amidships, cargo of amphorae and crates forward.
    o = outline(N(q, 40, 20, 12), 2.6, 2.05, 4, 0) + [-6.6, 0]; M.grid(np.array([rise(o, 1.1), rise(o, 1.75)]), 'white', close_u=True); M.grid(np.array([rise(o, 1.75), rise(o, 3.15)]), 'glass', close_u=True); k = len(o); [M.tube([(o[i][0], 1.7, o[i][1]), (o[i][0], 3.2, o[i][1])], .045, 'bronze', N(q, 6, 5, 4)) for i in range(0, k, max(k // 12, 1))]
    p = outline(N(q, 48, 24, 12), 3.1, 2.45, 3.4) + [-6.6, 0]; plate(M, p, 3.55, .38, 'white', 'soil', 'plaster', trim='bronze'); xs = np.linspace(-3.0, 3.2, N(q, 16, 9, 5)); u = np.linspace(-1, 1, N(q, 13, 8, 5)); C = np.array([[(x, 3.7 - .5 * v ** 2 + .12 * math.cos((x + 3) * 2.03), v * 2.5) for v in u] for x in xs]); M.grid(C, 'fabric'); M.grid(C[:, ::-1] - [0, .03, 0], 'fabric')
    [M.tube([(x, 1.1, s * 2.4), (x, 3.2, s * 2.46)], .045, 'bronze', N(q, 7, 5, 4)) for x in (-2.95, .1, 3.15) for s in (-1, 1)]; [M.tube(C[:, e], .035, 'red', N(q, 6, 5, 4)) for e in (0, -1)]; M.tube([(-6.6, 3.5, 0), (-6.6, 7.4, 0)], [.06, .03], 'bronze', N(q, 8, 6, 4)); pearl(M, (-6.6, 7.45, 0), .12, 1)
    rnd = np.random.default_rng(4)
    for i in range(9 if q < 2 else 4): x, z, s = 4.6 + (i % 3) * 1.25, ((i // 3) - 1) * 1.35, .8 + .25 * rnd.random(); M.box((x, 1.2 + s / 2, z), (1.0, s, 1.0), 'wood', yaw=rnd.random() * .2, bevel=.03 if q == 0 else 0)
    if q == 0: [Mesh.plant(kk, -6.6 + 2.2 * math.cos(b), 3.5, 1.6 * math.sin(b), ss) for kk, b, ss in zip(('bougain', 'shrub', 'grass', 'lavender', 'shrub', 'agapanthus', 'bougain', 'olive'), np.arange(8) * TAU / 8, (.8, .8, .9, .9, .8, .9, .8, .35))]; [Mesh.plant('bougainhang', -6.6 + 2.9 * math.cos(b), 3.5, 2.3 * math.sin(b), .8, math.pi / 2 - b) for b in np.arange(9) * TAU / 9]


def buoy(K, q):
    M = K['structure']; lathe(M, [(.30, -.55), (.62, -.35), (.78, -.05), (.79, .10), (.70, .24), (.50, .34), (.20, .40)], q, 'red', n=(32, 18, 10), mats=['dark', 'dark', 'red', 'white', 'red', 'red']); ring(M, .24, .71, .03, 'bronze', q)
    for b in np.arange(4) * TAU / 4: M.tube(curve([(.46 * math.sin(b), .34, .46 * math.cos(b)), (.34 * math.sin(b), 1.2, .34 * math.cos(b)), (.16 * math.sin(b), 1.95, .16 * math.cos(b))], 8), .028, 'bronze', N(q, 7, 5, 4))
    for y, r in ((1.0, .375), (1.55, .27)): ring(M, y, r, .018, 'bronze', q, n=(24, 14, 8))
    lathe(M, [(.20, 1.92), (.20, 1.98), (.06, 1.99)], q, 'bronze', n=(20, 12, 8)); L = K['lamp']; lathe(L, [(.11, 1.98), (.12, 2.02), (.12, 2.18), (.0, 2.32)], q, 'warm', n=(18, 10, 7)); lathe(M, [(.14, 2.22), (.10, 2.30), (.02, 2.40)], q, 'bronze', n=(18, 10, 7))


def quay_lantern(K, q):
    M = K['structure']; lathe(M, [(.34, 0), (.34, .12), (.28, .18), (.20, .30), (.15, .9), (.17, 1.18), (.30, 1.26), (.32, 1.32)], q, 'stone', n=(30, 16, 9), mats=['stone'] * 5 + ['bronze'] * 2); G = K['glow']; lathe(G, [(.18, 1.32), (.22, 1.40), (.23, 1.62), (.18, 1.80), (.0, 1.86)], q, 'warm', n=(20, 12, 8)); lathe(M, [(.0, 2.2), (.06, 2.08), (.30, 1.94), (.32, 1.88), (.0, 1.90)][::-1], q, 'bronze', n=(30, 16, 9))
    [M.tube(curve([(.27 * math.sin(b), 1.30, .27 * math.cos(b)), (.30 * math.sin(b), 1.6, .30 * math.cos(b)), (.26 * math.sin(b), 1.92, .26 * math.cos(b))], 7), .014, 'bronze', N(q, 6, 5, 4)) for b in np.arange(N(q, 8, 6, 4)) * TAU / N(q, 8, 6, 4)]


def timetable(M, x, y, z, q):
    """Hanging departure board, readable from the platform and from the street: the ring line with its stops, two trams below."""
    M.box((x, y, z), (1.08, .70, .046), 'bronze', bevel=.02); M.box((x, y, z), (1.00, .62, .056), 'visor', bevel=.012)
    [M.tube([(x + d, y + .33, z), (x + d, 3.12, z)], .012, 'bronze', 6) for d in (-.38, .38)]
    for f in (-1, 1):
        at = lambda u, v, w, h, m, d=.030: M.box((x + f * u, y + v, z + f * d), (w, h, .006), m)
        at(0, .17, .84, .010, 'aqua'); [at(-.42 + .14 * k, .17, .034, .034, 'warm' if k == 2 else 'aqua', .032) for k in range(7)]; [at(-.42 + .14 * k, .115, .07 - .012 * (k % 3), .008, 'aqua') for k in range(7)]; at(-.14, .225, .10, .012, 'warm'); at(0, .05, .84, .003, 'aqua')
        for v, words, mins in ((-.04, (.07, .13, .05, .10), .030), (-.13, (.11, .06, .12), .058), (-.22, (.08, .09, .05, .06), .058)):
            at(-.385, v, .044, .044, 'aqua' if v < -.2 else 'warm'); u = -.32
            for w in words: at(u + w / 2, v, w, .026, 'warm' if v > -.1 else 'aqua'); u += w + .022
            at(.38 - mins / 2, v, mins, .034, 'warm' if v > -.1 else 'aqua'); at(.405, v - .012, .016, .010, 'aqua')


def station(K, q):
    M = K['structure']; o = outline(N(q, 64, 32, 16), 4.5, 2.0, 7); plate(M, o, .30, .30, 'stone', 'paving', 'stone', light=False); e = np.array([p for p in rise(o, .305) if p[2] > 1.0]); M.box((0, .305, 1.72), (8.2, .012, .10), 'bronze')
    # Wing roof: one sheet that rises to the rail side, on two tree-shaped columns at the collider spots.
    a, b = N(q, 30, 16, 8), N(q, 14, 8, 5); xs = np.linspace(-4.5, 4.5, a); zs = np.linspace(-1.98, 1.98, b); tr = np.clip(np.abs(xs) / 4.5, 0, 1); P = np.array([[(x, 3.42 + .30 * (z / 2) + .10 * (z / 2) ** 2 + .16 * (abs(x) / 4.5) ** 2 - .10, z * (1 - .30 * k ** 4)) for z in zs] for x, k in zip(xs, tr)]); Nn = np.zeros_like(P); Nn[..., 1] = 1; M.shell(P, Nn, .11, 'white', inner='plaster', rim='bronze', round_=N(q, 5, 3, 1))
    for sx in (-1, 1):
        base = np.array([sx * 4.0, .3, -1.5]); lathe(M, [(.20, .3), (.20, .38), (.12, .46)], q, 'bronze', (sx * 4.0, 0, -1.5), (20, 12, 7))
        for tx, tz in ((-1.3, 1.1), (-.2, 1.35), (-2.0, -.1), (-1.0, -1.45), (.25, -.2)) if q < 2 else ((-1.3, 1.1), (-1.6, -.6)): t = np.array([sx * (4.0 + tx), 0, tz]); y = 3.30 + .30 * (tz / 2); M.tube(curve([base, base + [0, 1.1, 0], base * [1, 0, 1] + [(t[0] - base[0]) * .25, 2.2, (t[2] - base[2]) * .28], [t[0], y, t[2]]], N(q, 14, 9, 5)), np.linspace(.075, .03, N(q, 14, 9, 5)), 'bronze', N(q, 8, 6, 4))
    P2 = P - [0, .075, 0]; k = b // 2; M.tube(P2[2:-2, k], .022, 'warm', N(q, 6, 5, 4)); m = M.mark(); bench(M, 3.4, .62, q, y0=.30); M.move(m, lambda v: v + [0, 0, -1.30])
    if q < 2: timetable(M, 2.9, 2.0, -1.42, q)
    if q == 0: [Mesh.plant('vine', sx * 4.0, 3.3, -1.45, .8, math.pi) for sx in (-1, 1)]


def pergola(K, q):
    M = K['structure']
    for sx in (-1, 1):
        M.box((sx * 3.0, .22, 0), (.62, .44, 2.1), 'stone', bevel=.05 if q < 2 else 0)
        for z in (-.8, .8): s = curve([(sx * 3.02, .4, z), (sx * 3.0, 2.4, z), (sx * 2.75, 3.7, z), (sx * 1.9, 4.50, z), (0, 4.86, z)], N(q, 26, 14, 8)); up = np.stack([sx * np.linspace(1, 0, len(s)) ** .7, np.linspace(0, 1, len(s)), 0 * s[:, 0]], -1); sweep(M, s, np.linspace(.34, .16, len(s)), np.linspace(.20, .12, len(s)), min(q, 2), mat='plaster', up=up)
        if q == 0: [Mesh.plant('bougain', sx * 3.0, .44, z, .8) for z in (-.3, .4)]; [Mesh.plant('vine', sx * x, y, z, .9) for x, y, z in ((2.9, 3.3, .8), (2.2, 4.3, -.8), (1.0, 4.7, .8))]
    for t in np.linspace(-1, 1, N(q, 15, 9, 5)): x = 2.85 * t; y = 4.88 - .95 * abs(t) ** 3.4; M.tube([(x, y, -1.15), (x, y + .03, 0), (x, y, 1.15)], .035, 'wood', N(q, 6, 5, 4))
    if q < 2: M.tube([(0, 4.7, 0), (0, 4.15, 0)], .008, 'bronze', 4); lily(M, (0, 3.95, 0), .24, q)
    if q == 0: [Mesh.plant('bougainhang', x, 4.85 - .06 * x * x, z, .9) for x, z in ((-2.2, .9), (-1.1, -.9), (0, .95), (1.2, -.9), (2.1, .9))]


def garden_ring(K, q):
    M = K['structure']; n = N(q, 56, 28, 14); o = outline(n, 1.98, 1.98, 2.0); r = lambda k, y: rise(o * (1 - k / 1.98), y); M.grid(np.array([r(.10, 0), r(.10, .30), r(.0, .40), r(.0, .46), r(.46, .46), r(.50, .50), r(.62, .50), r(.66, .42), r(1.96, .52)]), 'stone', close_u=True, mats=lambda i, j: ('stone', 'stone', 'wood', 'wood', 'stone', 'stone', 'stone', 'soil')[i]); M.tube(r(.09, .10), .018, 'warm', N(q, 6, 4, 3), closed=True)
    if q == 0: Mesh.plant('olive', 0, .5, 0, .8); [Mesh.plant(k, 1.0 * math.sin(b), .44, 1.0 * math.cos(b), s) for k, b, s in zip(('lavender', 'agapanthus', 'daisy', 'grass', 'lavender', 'hibiscus', 'daisy', 'grass', 'agapanthus'), np.arange(9) * TAU / 9, (.9, .9, .8, .8, .9, .7, .8, .8, .9))]


def fountain(K, q):
    M = K['structure']; n = (72, 36, 18); lathe(M, [(3.05, 0), (3.08, .10), (2.95, .20), (2.96, .46), (3.06, .54), (3.04, .62), (2.72, .62), (2.66, .54), (2.62, .18), (.0, .16)], q, 'stone', n=n, mats=['stone', 'stone', 'plaster', 'stone', 'stone', 'stone', 'stone', 'plaster', 'paving']); ring(M, .33, 2.965, .022, 'bronze', q, n=n); lathe(M, [(2.64, .46), (.0, .46)], q, 'water', n=n)
    lathe(M, [(.62, .16), (.50, .5), (.26, .72), (.22, 1.02), (.42, 1.20), (1.15, 1.42), (1.22, 1.47), (1.14, 1.48), (.4, 1.30), (.0, 1.28)], q, 'stone', n=(48, 24, 12)); lathe(M, [(1.10, 1.445), (.0, 1.445)], q, 'water', n=(48, 24, 12)); ring(M, 1.475, 1.20, .018, 'bronze', q, n=(48, 24, 12))
    S = K['sculpture']; K.pivot['sculpture'] = (0, 1.30, 0)
    for lay, (cnt, h, r0, tw) in enumerate(((7, 1.10, .62, 0), (5, 1.45, .40, .4))):   # bronze lotus
        for i in range(cnt if q < 2 else cnt - 2): b = TAU * i / (cnt if q < 2 else cnt - 2) + tw; d = np.array([math.sin(b), 0, math.cos(b)]); s = curve([d * .06 + [0, 1.30, 0], d * r0 * .75 + [0, 1.30 + h * .30, 0], d * r0 + [0, 1.30 + h * .65, 0], d * r0 * (1.15 if lay == 0 else .55) + [0, 1.30 + h, 0]], N(q, 14, 8, 5)); u = np.linspace(0, 1, len(s)); sweep(S, s, .03 + .46 * np.sin(np.clip(u * .96 + .03, 0, 1) * math.pi) ** .8 * (1 if lay == 0 else .8), .022, q, mat='bronze', up=d + [0, -.25, 0], bulge=-.12)
    pearl(S, (0, 2.35, 0), .17, q, 'warm')


def canal_arch(K, q):
    """Face of a canal bridge: 7.6 m along x, water at y = -1.15, parapet to y = 1.0. Two per bridge, deck between them."""
    M = K['structure']; k = N(q, 33, 17, 9); x = np.linspace(-3.25, 3.25, k); y = -1.05 + .98 * np.sqrt(np.clip(1 - (x / 3.25) ** 2, 0, 1)) ** .8 - .05; X = np.concatenate([[-3.8], x, [3.8]]); Y = np.concatenate([[-1.6], y, [-1.6]]); Y[1] = Y[-2] = -1.6; F = lambda z, h: np.stack([X, Y if h is None else 0 * X + h, 0 * X + z], -1)
    for z, s in ((.19, 1), (-.19, -1)): M.grid(np.array([F(z, None), F(z, .16)])[:, ::s], 'ashlar', smooth_=False)
    M.grid(np.array([F(-.19, None), F(.19, None)]), 'ashlar'); a = np.stack([x, y - .0, 0 * x], -1); T = np.array([[-1.6]]); up = np.stack([x / 3.25, np.sqrt(np.clip(1 - (x / 3.25) ** 2, .05, 1)), 0 * x], -1); sweep(M, a + up * .13, .50, .26, q, 3, mat='stone', rim='stone', up=up, bulge=0)
    M.box((0, .20, 0), (7.6, .14, .54), 'stone', bevel=.03 if q < 2 else 0); balusters(M, 7.0, q, .27); [pier(M, sx * 3.62, q, .2) for sx in (-1, 1)]
    if q < 2: M.box((0, .02, .23), (.42, .5, .14), 'stone', bevel=.04); M.box((0, .02, .31), (.10, .22, .03), 'bronze', bevel=.01)


def balusters(M, L, q, y0=0.0):
    k = max(int(round(L / .26)), 1); prof = [(.065, .0), (.065, .05), (.035, .09), (.062, .24), (.058, .32), (.030, .50), (.050, .56), (.060, .60)]
    for i in range(k): lathe(M, [(r, y0 + h) for r, h in prof], q, 'stone', ((i + .5) * L / k - L / 2, 0, 0), (12, 7, 4))
    M.box((0, y0 + .65, 0), (L, .10, .26), 'stone', bevel=.025 if q < 2 else 0); M.box((0, y0 + .715, 0), (L, .035, .10), 'bronze', bevel=.008 if q < 2 else 0)


def pier(M, x, q, y0=0.0, lamp=True):
    M.box((x, y0 + .40, 0), (.36, .84, .36), 'stone', bevel=.03 if q < 2 else 0); M.box((x, y0 + .85, 0), (.46, .10, .46), 'stone', bevel=.03 if q < 2 else 0)
    if lamp: lathe(M, [(.09, .90), (.05, .96), (.05, 1.02), (.13, 1.06)], q, 'bronze', (x, y0, 0), (16, 10, 6)); pearl(M, (x, y0 + 1.19, 0), .145, q)


def balustrade(K, q): M = K['structure']; M.box((0, .06, 0), (2.0, .12, .34), 'stone', bevel=.02 if q < 2 else 0); balusters(M, 2.0, q, .12)
def balustrade_pier(K, q): pier(K['structure'], 0, q, 0)
def balustrade_urn(K, q):
    M = K['structure']; pier(M, 0, q, 0, False); lathe(M, [(.12, .90), (.08, .96), (.20, 1.10), (.30, 1.28), (.31, 1.40), (.36, 1.44), (.29, 1.45), (.0, 1.40)], q, 'stone', n=(30, 16, 9), mats=['bronze'] * 1 + ['stone'] * 5 + ['soil'])
    if q == 0: Mesh.plant('bougain', 0, 1.40, 0, .55); Mesh.plant('bougainhang', 0, 1.42, .28, .5, 0)


def lighthouse(K, q):
    M = K['structure']; n = (64, 32, 16); lathe(M, [(4.6, -2.5), (4.4, .4), (4.1, .6), (3.0, .6)], q, 'ashlar', n=n, mats=['ashlar', 'stone', 'paving']); T = np.linspace(0, 1, N(q, 22, 12, 7)); R = 2.35 - 1.15 * T ** .75 + .16 * T ** 6; lathe(M, list(zip(R, .6 + 14.0 * T)), q, 'plaster', n=n)
    t = np.linspace(0, 1, N(q, 120, 60, 26)); a = t * TAU * 2.25; r = np.interp(t, T, R) + .03; M.tube(np.stack([r * np.sin(a), 1.2 + 12.6 * t, r * np.cos(a)], -1), .075, 'bronze', N(q, 8, 5, 4)); M.tube(np.stack([(r + .02) * np.sin(a), 1.02 + 12.6 * t, (r + .02) * np.cos(a)], -1), .035, 'warm', N(q, 6, 4, 3))
    o = outline(N(q, 56, 28, 14), 2.35, 2.35, 2); plate(M, o, 14.9, .42, 'stone', 'paving', 'plaster'); guard(M, M, o, 14.9, .16, 1.0, .9); lathe(M, [(1.15, 14.9), (1.15, 15.5), (1.22, 15.55)], q, 'white', n=n); lathe(M, [(1.12, 15.5), (1.18, 16.6), (1.10, 17.7)], q, 'glass', n=(36, 18, 10)); [M.tube([(1.16 * math.sin(b), 15.5, 1.16 * math.cos(b)), (1.21 * math.sin(b), 16.6, 1.21 * math.cos(b)), (1.13 * math.sin(b), 17.7, 1.13 * math.cos(b))], .035, 'bronze', N(q, 6, 5, 4)) for b in np.arange(8) * TAU / 8]
    lathe(M, [(1.45, 17.62), (1.50, 17.72), (1.30, 18.0), (.85, 18.55), (.30, 18.95), (.10, 19.3), (.05, 20.2), (.0, 20.9)], q, 'bronze', n=n); L = K['beam']; lathe(L, [(.0, 15.7), (.35, 15.9), (.48, 16.55), (.35, 17.2), (.0, 17.4)], q, 'warm', n=(24, 14, 8))
    if q < 2:
        for y, b in ((3.2, .5), (6.2, 2.3), (9.2, 4.1), (12.0, 5.7)): r = float(np.interp((y - .6) / 14, T, R)); d = np.array([math.sin(b), 0, math.cos(b)]); s = np.array([d[2], 0, -d[0]]); w = arc((0, 0, 0), .32, 0, math.pi, 9); pts = [d * (r + .02) + s * v[0] + [0, y + v[1], 0] for v in w]; pts = [pts[0] + [0, -.7, 0]] + pts + [pts[-1] + [0, -.7, 0]]; M.tube(pts, .05, 'bronze', 6); cc = d * (r + .01) + [0, y, 0]; M.grid(np.array([[p * .5 + cc * .5 for p in pts], pts]), 'warm'); M.grid(np.array([pts, [p * .5 + cc * .5 for p in pts]]), 'warm')
        s = arc((0, 0, 2.38), .62, 0, math.pi, 13); d = [np.array([.62, .6, 2.36])] + [np.array([p[0], 2.0 + p[1], 2.10 - .0]) for p in s] + [np.array([-.62, .6, 2.36])]; M.tube(d, .07, 'bronze', 7); M.grid(np.array([[p * [0, 1, 1] for p in d], [p - [0, 0, .02] for p in d]]), 'wood')
    if q == 0: [Mesh.plant(k, 3.7 * math.sin(b), .6, 3.7 * math.cos(b), s) for k, b, s in (('agapanthus', 1.2, .9), ('lavender', 1.6, .9), ('bougain', 2.2, .9), ('grass', 3.0, .9), ('lavender', 4.2, .9), ('pine', 3.6, .35), ('agapanthus', 5.0, .9))]


def jetty(K, q):
    M = K['structure']; k = N(q, 13, 13, 1)
    for i in range(k): M.box((-1.0 * 2 + (i + .5) * 4 / k, .55, 0), (4 / k * (.94 if k > 1 else 1), .07, 2.2), 'wood', bevel=.012 if q == 0 else 0)
    [M.box((0, .44, z), (4, .16, .12), 'wood') for z in (-.85, .85)]
    for x in (-1.85, 1.85):
        for z in (-1.02, 1.02): lathe(M, [(.13, -2.6), (.12, 1.10), (.15, 1.14), (.15, 1.20), (.0, 1.26)], q, 'wood', (x, 0, z), (14, 9, 6), ['wood', 'bronze', 'bronze', 'bronze'])
    if q < 2: [M.tube(curve([(-1.85, 1.0, z), (-.9, .84, z), (0, .79, z), (.9, .84, z), (1.85, 1.0, z)], 14), .022, 'rope', 5) for z in (-1.02, 1.02)]


def beach_set(K, q):
    M = K['structure']; cafe = np.linspace(0, TAU, N(q, 48, 24, 16) + 1)[:-1]; w = np.abs(np.sin(cafe * 4)); T = np.linspace(0, 1, N(q, 8, 5, 3)); n = len(cafe); G = np.array([np.stack([(.03 + 1.42 * t) * (1 - .06 * t * w) * np.sin(cafe), 2.5 - .5 * t ** 1.35 - .05 * t * w, (.03 + 1.42 * t) * (1 - .06 * t * w) * np.cos(cafe)], -1) for t in T]); M.grid(G[::-1], 'fabric', close_u=True); M.grid(G - [0, .012, 0], 'fabric', close_u=True); M.tube([(0, -.3, 0), (0, 2.55, 0)], .028, 'wood', N(q, 8, 6, 4)); M.tube(G[-1], .012, 'red', 4, closed=True)
    for sx in (-1, 1):
        s = curve([(sx * .95, .34, 1.0), (sx * .95, .36, .1), (sx * .95, .40, -.35), (sx * .95, .78, -.95)], N(q, 12, 7, 5)); sweep(M, s, .62, .05, min(q, 2), 3, mat='fabric', rim='fabric', up=(0, 1, .2), bulge=0); [M.tube(s + [e * .34, -.05, 0], .026, 'wood', N(q, 7, 5, 4)) for e in (-1, 1)]; [M.tube([(sx * .95 + e * .34, .32, z), (sx * .95 + e * .34, 0, z)], .024, 'wood', N(q, 6, 5, 4)) for e in (-1, 1) for z in (.85, -.3)]


def gondola(K, q):
    M = K['structure']; t = np.linspace(0, 1, N(q, 34, 18, 10)); x = -3.3 + 6.6 * t; w = .62 * np.sin(np.clip(t * .96 + .02, 0, 1) * math.pi) ** .55; top = .42 + .85 * np.abs(2 * t - 1) ** 3.2; bot = -.16 + .55 * np.abs(2 * t - 1) ** 3.4; S = np.linspace(-1, 1, N(q, 13, 9, 5)); P = np.array([[(x[i], bot[i] + (top[i] - bot[i]) * abs(s) ** 2.2, np.sign(s) * w[i] * (1 - (1 - abs(s)) ** 2.2)) for s in S] for i in range(len(t))]); M.grid(P, 'dark', flip=True); M.grid(P[1:-1, ::-1] * [.985, 1, .90] + [0, .035, 0], 'wood', flip=True); [M.tube(P[:, e], .028, 'bronze', N(q, 7, 5, 4)) for e in (0, -1)]
    M.tube(curve([(3.25, 1.18, 0), (3.42, 1.55, 0), (3.30, 1.80, 0), (3.12, 1.72, 0), (3.16, 1.58, 0)], N(q, 16, 10, 6)), .04, 'bronze', N(q, 8, 6, 4)); [M.box((a, .34, 0), (.42, .10, .92), 'red', bevel=.04 if q < 2 else 0) for a in (-1.0, .45)]; M.tube([(-2.7, .8, 0), (-2.7, 1.5, 0)], .014, 'bronze', 5); pearl(M, (-2.7, 1.58, 0), .09, q)


def service_drone_dock(K, q): pass


SET = {'street-lamp': street_lamp, 'planter': planter, 'street-bench': street_bench, 'bench': long_bench, 'kiosk': kiosk, 'cafe-set': cafe_set, 'charge-post': charge_post, 'info-pylon': info_pylon, 'mooring-post': mooring_post, 'utility-cabinet': amphorae, 'bollard': bollard, 'zebra-sign': lantern_post,
       'litter-bin': litter_bin, 'banner-mast': banner_mast, 'flower-bed': flower_bed, 'sail-skiff': sail_skiff, 'harbour-launch': launch, 'harbour-barge': barge, 'harbour-buoy': buoy, 'quay-lantern': quay_lantern, 'station': station, 'arcade': pergola, 'garden': garden_ring, 'kinetic-fountain': fountain,
       'canal-arch': canal_arch, 'balustrade': balustrade, 'balustrade-pier': balustrade_pier, 'balustrade-urn': balustrade_urn, 'lighthouse': lighthouse, 'jetty': jetty, 'beach-set': beach_set, 'gondola': gondola}
pick = [p for p in os.environ.get('PROPS', '').split(',') if p] or list(SET)
reset(); shift = 0; places = []
for name in pick:
    if not LOOK: reset()
    Mesh.plants.clear()
    for q in (0,) if LOOK else (0, 1, 2):
        K = Kit(); SET[name](K, q); obs = []
        for part, M in K.parts.items():
            p = np.array(K.pivot.get(part, (0, 0, 0)), float); M.move(0, lambda v: v - p); ob = M.build(part); ob.name = part; ob.location = (p[0], -p[2], p[1]); obs.append(ob)
        tris = sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in obs); lo = np.min([np.min([np.array(o.location) + np.array(c) for c in o.bound_box], 0) for o in obs], 0); hi = np.max([np.max([np.array(o.location) + np.array(c) for c in o.bound_box], 0) for o in obs], 0)
        print('PROP', name, q, 'tris', tris, 'x', lo[0].round(2), hi[0].round(2), 'y', lo[2].round(2), hi[2].round(2), 'z', (-hi[1]).round(2), (-lo[1]).round(2))
        if LOOK:
            shift += -lo[0]; places.append((shift + (lo[0] + hi[0]) / 2, hi[2], max(hi[0] - lo[0], hi[2])))
            for o in obs: o.location.x += shift
            shift += hi[0] + .8
        else:
            if q == 0 and Mesh.plants: save_plants(f'{OUT}/{name}-plants.json')
            bake_ao(obs, distance=2.5, samples=24, ground=None if name in ('sail-skiff', 'harbour-launch', 'harbour-barge', 'harbour-buoy', 'canal-arch', 'jetty', 'gondola') else 0.0); export(obs, f'{OUT}/{name}-lod{q}.glb'); [bpy.data.objects.remove(o) for o in obs]
if LOOK:
    w = shift; h = max(p[1] for p in places); d = max(w * 1.02, h * 2.6); preview(f'{OUT}/props', [(os.environ.get('SHOT', 'row'), (w / 2 + d * .30, h * .55 + d * .14, d * 1.0), (w / 2, h * .46, 0), 36)], size=(1700, 720), samples=20)
