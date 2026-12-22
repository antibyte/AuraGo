"""Workplaces, landmarks and sky lift of the island. Ids, footprints, part names and clips are those of the v2 kit.
blender -b -P works.py -- <out dir> [preview]     PROPS=id,id limits the set."""
import sys, os, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '..')]
import numpy as np, bpy
from kit import *
from forms import *
from furniture import *
from kit_parts import Kit, spin, slide, swing, make, lily
from interiors_parts import trunk, parcel, books
OUT = sys.argv[sys.argv.index('--') + 1]; LOOK = 'preview' in sys.argv


def leaf_roof(M, G, q, rx, rz, y, lift=.42, n=(96, 48, 24), light=True, plants=()):
    """Small leaf canopy: stone shell above, timber fins below, bronze lip with a line of light."""
    m = N(q, *n); o = outline(m, rx, rz, 3.4); w = np.linspace(0, TAU, m, endpoint=False); o = o * (1 + .05 * np.cos(2 * w))[:, None]; T = np.array(N(q, [0.02, .25, .5, .72, .88, .97, 1], [.02, .5, .85, 1], [.02, .7, 1])); H = lambda p: y + lift * (np.abs(p[:, 0] / rx) ** 2.2) - .16 * np.abs(p[:, 1] / rz) ** 2
    up = np.array([rise(o * t, H(o * t) + .13 * (1 - t ** 5)) for t in T]); lo = np.array([rise(o * t, H(o * t) - .13 * (1 - t ** 5)) for t in T]); M.grid(up[::-1], 'stone', close_u=True); M.grid(lo, 'wood', close_u=True); M.tube(rise(o * 1.002, H(o)), .045, 'bronze', N(q, 8, 6, 4), closed=True)
    if q < 2:
        if light: M.tube(rise(o * .90, H(o * .90) - .10), .022, 'warm', 5, closed=True)
        for x in np.arange(-rx + .35, rx - .2, N(q, .30, .6, 1)): zz = rz * (1 - (abs(x) / rx) ** 3.4) ** (1 / 3.4) * .93; t = np.linspace(-zz, zz, 9); p = np.stack([0 * t + x, t], -1); M.tube(rise(p, H(p) - .155), .026, 'wood', 4)
    if q == 0:
        for k, x, z, s, a in plants: Mesh.plant(k, x, float(H(np.array([[x, z]]))[0]) + .06, z, s, a)
    return H


def rib(M, q, foot, head, w0=.42, w1=.9, thick=.16, out=(0, 0, 1), belly=.35):
    """Flaring stone rib from the ground into a canopy."""
    t = np.linspace(0, 1, N(q, 18, 10, 5)); f, h, o = np.array(foot, float), np.array(head, float), np.array(out, float); P = f + (h - f) * np.stack([t ** 2.4, t, t ** 2.4], -1) - o * (belly * np.sin(t * math.pi))[:, None]; sweep(M, P, w0 + (w1 - w0) * t ** 3, thick * (1.2 - .5 * t), q, up=o, bulge=.06)


def meeting_charge(K, q):
    """Resting place for robots: a leaf canopy on two ribs, an upholstered bench and three charging lilies."""
    M = K['structure']; b = .03 if q == 0 else 0; o = outline(N(q, 64, 32, 16), 3.25, 2.0, 7); r = lambda k, y: rise(o - normals2(o) * k, y); M.grid(np.array([r(.06, 0), r(.03, .05), r(0, .08), r(0, .19), r(.03, .235), r(.10, .24), r(.42, .24), r(.44, .243), r(.47, .243), r(.49, .24), r(3, .24) * [.02, 1, .02]]), 'stone', close_u=True, mats=lambda i, j: ('bronze', 'bronze', 'stone', 'stone', 'stone', 'stone', 'bronze', 'bronze', 'bronze', 'paving')[i]); M.tube(r(-.005, .10), .014, 'warm', 5, closed=True)
    leaf_roof(M, M, q, 3.3, 2.1, 4.55, .22, plants=[('bougainhang', -2.6, 1.7, .8, .3), ('vine', 2.7, 1.55, .7, -.2), ('bougainhang', 2.9, -.9, .7, 1.5)])
    for s in (-1, 1): rib(M, q, (s * 2.95, .22, -1.5), (s * 2.2, 4.52, -.30), .46, 1.5, out=(0, 0, 1)); M.box((s * 2.95, .34, -1.5), (.62, .22, .62), 'stone', bevel=b)
    M.box((0, .44, -1.30), (4.7, .42, .82), 'stone', bevel=b); M.box((0, .665, -1.30), (4.76, .05, .88), 'wood', bevel=.012 if q == 0 else 0)
    for i in range(5): put(M, (-1.88 + i * .94, .76, -1.24), 0, pillow, (0, 0, 0), (.90, .16, .72), 'linen', q, 3.4, .03); put(M, (-1.88 + i * .94, 1.08, -1.58), 0, pillow, (0, 0, 0), (.90, .46, .16), ('linen', 'terracotta', 'linen', 'leather', 'linen')[i], q, 3, 0, 0, .16)
    m = N(q, 25, 13, 6); x = np.linspace(-2.35, 2.35, m); M.shell(np.array([np.stack([x, 0 * x + y, -1.74 + 0 * x - .03 * k], -1) for k, y in enumerate((.66, 1.0, 1.36, 1.44))]), np.broadcast_to([0, 0, 1.0], (4, m, 3)), .06, 'wood', rim='bronze', round_=N(q, 3, 2, 1))
    for x in (-1.41, 0, 1.41): s = curve([(x, .6, -1.80), (x, 1.5, -1.84), (x, 2.05, -1.72), (x, 2.24, -1.42), (x, 2.10, -1.20)], N(q, 20, 11, 6)); M.tube(s, np.linspace(.034, .018, len(s)), 'bronze', N(q, 8, 6, 4)); lily(M, (x, 1.96, -1.20), .14, q)
    if q < 2: [ring(M, .246, .52, .018, 'aqua', q, (x, .55), (48, 24, 12)) for x in (-1.41, 0, 1.41)]
    for s in (-1, 1): pot(M, q, .30, .46, 'terracotta', 'agapanthus' if s < 0 else 'fern', .75, (s * 2.72, .24, 1.35))


def repair_bay(K, q):
    """Robot tailor: a workbench and tool wall under a timber hood, with a jointed arm (part `manipulator`) carrying a lamp."""
    M = K['structure']; b = .03 if q == 0 else 0; o = outline(N(q, 56, 28, 14), 2.5, 1.9, 7); r = lambda k, y: rise(o - normals2(o) * k, y); M.grid(np.array([r(.05, 0), r(0, .05), r(0, .15), r(.03, .18), r(.36, .18), r(.38, .183), r(.41, .183), r(.43, .18), r(3, .18) * [.02, 1, .02]]), 'stone', close_u=True, mats=lambda i, j: ('bronze', 'stone', 'stone', 'stone', 'bronze', 'bronze', 'bronze', 'paving')[i])
    m = N(q, 33, 17, 9); w = np.linspace(-1, 1, m); hood = np.array([np.stack([w * 2.35, 2.42 + .55 * (1 - w ** 2) - .04 * k + .10 * k * k, 0 * w + z], -1) for k, z in enumerate((-1.75, -1.1, -.4, .30))]); M.shell(hood, np.broadcast_to([0, 1.0, 0], hood.shape), .09, 'stone', inner='wood', rim='bronze', round_=N(q, 3, 2, 1)); M.tube(hood[-1] - [0, .075, .05], .02, 'warm', 5)
    for x in (-2.28, 2.28): rib(M, q, (x, .16, -1.45), (x * .99, 2.42, -.75), .40, .95, .12, (0, 0, 1), .16)
    M.box((0, 1.32, -1.70), (4.3, 1.85, .06), 'wood', bevel=b / 3); g = np.random.default_rng(6)
    if q < 2:
        for i in range(14): x = -1.95 + i * .30; h = .18 + .22 * g.random(); M.tube([(x, 1.95, -1.655), (x, 1.95 - h, -1.655)], .012, 'bronze', 5); k = i % 4; (ring_z(M, (x, 1.95 - h - .06, -1.655), .055, q) if k == 0 else M.box((x, 1.95 - h - .05, -1.655), (.10, .06, .03), 'steel', bevel=.008 if q == 0 else 0) if k == 1 else M.tube([(x, 1.95 - h, -1.655), (x, 1.95 - h - .13, -1.655)], .024, ('red', 'wood')[i % 2], 7))
        for y in (1.42,): M.box((0, y, -1.58), (4.0, .035, .24), 'wood'); put(M, (0, y + .02, -1.58), 0, books, 3.8, .26, .2, q, g)
    M.box((-.35, .96, -1.25), (3.3, .08, .80), 'wood', bevel=b / 2); [M.box((x, .55, -1.25), (.10, .76, .70), 'bronze', bevel=b / 3) for x in (-1.85, 1.15)]; M.box((-1.2, .66, -1.28), (.95, .52, .60), 'wood', bevel=b / 2)
    if q < 2: [M.box((-1.2, .66 + d, -.965), (.80, .012, .012), 'bronze') for d in (-.12, .06, .22)]; put(M, (-1.45, 1.0, -1.2), .4, trunk, q, (.44, .20, .26), 'terracotta'); put(M, (-.35, 1.0, -1.15), .1, desk_screen, q, .5); lathe(M, [(.07, 1.0), (.08, 1.05), (.08, 1.18), (.075, 1.19)], q, 'terracotta', (.35, 0, -1.35), (16, 9, 6))
    lathe(M, [(.44, .18), (.45, .24), (.40, .27), (.36, .48), (.40, .52), (.40, .58), (0, .60)], q, 'stone', (.55, 0, .55), (40, 20, 12), ['bronze', 'stone', 'stone', 'wood', 'wood', 'leather']); lathe(M, [(.16, .18), (.15, .26), (.09, .32), (.08, 1.16), (.13, 1.22), (.13, 1.30)], q, 'bronze', (.9, 0, -.7), (22, 13, 8))
    A = K['manipulator']; K.pivot['manipulator'] = (.9, 1.3, -.7); c = np.array([.9, 1.3, -.7]); s = curve([c, c + [0, .32, .02], c + [-.06, .72, .16], c + [-.14, .82, .55], c + [-.22, .66, .94], c + [-.28, .40, 1.10]], N(q, 26, 14, 8)); A.tube(s, np.linspace(.060, .030, len(s)), 'white', N(q, 10, 7, 5)); [pearl(A, s[int(k * (len(s) - 1))], .082 - .03 * k, max(q, 0), 'bronze') for k in (.02, .42, .78)]; lathe(A, [(.10, 1.27), (.12, 1.31), (.10, 1.36), (.06, 1.38)], q, 'bronze', (.9, 0, -.7), (20, 12, 8)); lily(A, s[-1] - [0, .06, 0], .12, q)
    if q < 2: [A.tube(curve([s[-1], s[-1] + [k * .06, -.10, .02], s[-1] + [k * .05, -.20, .03]], 6), .010, 'bronze', 5) for k in (-1, 1)]
    swing(K, 'manipulator', 'operate', 'y', .55, 5)


def ring_z(M, c, r, q): w = np.linspace(0, TAU, N(q, 20, 12, 8), endpoint=False); M.tube(np.array(c) + np.stack([r * np.cos(w), r * np.sin(w), 0 * w], -1), .012, 'steel', 5, closed=True, up=(0, 0, 1))


def parcel_sorter(K, q):
    """Sorting belt that runs through a timber tunnel; the part `parcel` rides along it."""
    M = K['structure']; b = .025 if q == 0 else 0; M.box((0, .30, 0), (6.2, .60, .96), 'stone', bevel=b); M.box((0, .10, .485), (5.9, .03, .02), 'warm')
    for s in (-1, 1): M.box((0, .72, s * .46), (6.24, .20, .10), 'wood', bevel=b / 2); M.tube([(-3.12, .84, s * .46), (3.12, .84, s * .46)], .024, 'bronze', N(q, 8, 5, 4))
    n = N(q, 52, 26, 1); [M.box((-3.05 + (i + .5) * 6.1 / n, .665, 0), (6.1 / n * (.88 if n > 1 else 1), .05, .80), 'rubber') for i in range(n)]
    m = N(q, 25, 13, 7); a = np.linspace(math.pi, 0, m); arch = np.concatenate([[(-.86, .0)], np.stack([.86 * np.cos(a), 1.90 + .86 * np.sin(a)], -1), [(.86, .0)]])
    P = np.array([np.stack([0 * arch[:, 0] + x, arch[:, 1] + .60 * (arch[:, 1] < .1) * 0, arch[:, 0]], -1) for x in np.linspace(-1.15, 1.15, N(q, 6, 3, 2))]); nn = np.concatenate([[(-1, 0)], np.stack([np.cos(a), np.sin(a)], -1), [(1, 0)]]); M.shell(P, np.broadcast_to(np.stack([0 * nn[:, 0], nn[:, 1], nn[:, 0]], -1), P.shape), .12, 'wood', inner='lime', rim='bronze', round_=N(q, 3, 2, 1))
    if q < 2:
        for x in (-1.2, 0, 1.2): M.tube(np.array([(x, y_ + (.07 if y_ > .1 else 0), z_ * 1.09) for z_, y_ in arch]), .030, 'bronze', 7, up=(1, 0, 0))
        M.tube(np.array([(1.19, y_ - .05, z_ * .90) for z_, y_ in arch[1:-1]]), .018, 'warm', 5, up=(1, 0, 0)); M.tube(np.array([(-1.19, y_ - .05, z_ * .90) for z_, y_ in arch[1:-1]]), .018, 'warm', 5, up=(1, 0, 0)); M.box((0, 2.95, 0), (.9, .30, .30), 'bronze', bevel=b); [M.box((-.24 + .24 * i, 2.95, .156), (.12, .10, .01), 'aqua' if i == 1 else 'warm') for i in range(3)]
        g = np.random.default_rng(8)
        for x, c in ((-2.5, 'leather'), (2.25, 'terracotta')): put(M, (x, .70, 0), .15, trunk, q, (.55, .30, .44), c)
        put(M, (2.72, .82, .05), -.2, parcel, (.34, .26, .34), q, 'linen')
    # console at the back
    M.box((2.0, .55, -1.42), (.86, 1.10, .60), 'white', bevel=b); M.box((2.0, 1.13, -1.42), (.94, .06, .68), 'wood', bevel=b / 2); put(M, (2.0, 1.16, -1.42), 0, desk_screen, q, .56)
    D = K['parcel']; K.pivot['parcel'] = (-1.75, .83, 0); put(D, (-1.75, .83, 0), 0, parcel, (.46, .28, .40), q, 'linen'); slide(K, 'parcel', 'operate', (3.35, 0, 0), 6, True)


def relay_mast(K, q):
    """Listening flower: three bronze ribs lift a slowly turning calyx (part `antenna`) over a stone bowl."""
    M = K['structure']; lathe(M, [(1.48, 0), (1.54, .06), (1.46, .13), (1.46, .42), (1.54, .48), (1.46, .54), (1.22, .54), (1.18, .44), (0, .48)], q, 'stone', n=(64, 32, 16), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'stone', 'soil']); t = np.linspace(0, 1, N(q, 36, 18, 9))
    for i in range(3):
        for e in (-1, 1): a = i * TAU / 3 + e * 1.15 * t; r = .92 - .80 * smooth(0, .8, t) + .16 * smooth(.82, 1, t); M.tube(np.stack([r * np.sin(a), .44 + 5.36 * t, r * np.cos(a)], -1), .050 - .022 * t, 'bronze', N(q, 9, 6, 4))
    for y, r in ((1.6, .62), (2.7, .36), (5.74, .30)): ring(M, y, r, .024, 'bronze', q)
    if q < 2: [M.tube(np.stack([.05 * np.sin(t * 14 + k), .5 + 5.2 * t, .05 * np.cos(t * 14 + k)], -1), .012, 'aqua', 5) for k in (0, math.pi)]
    if q == 0: [Mesh.plant(('lavender', 'agapanthus', 'fern', 'daisy')[i % 4], .92 * math.sin(a), .47, .92 * math.cos(a), .55) for i, a in enumerate(np.arange(8) * TAU / 8)]
    A = K['antenna']; K.pivot['antenna'] = (0, 6.1, 0); m0 = A.mark(); s = np.linspace(-1, 1, N(q, 9, 5, 3)); u = np.linspace(0, 1, N(q, 12, 7, 4))
    for i in range(6):
        a = i * TAU / 6; w = .40 * np.sin(np.clip(u * .93 + .05, 0, 1) * math.pi) ** .7; r = .10 + 1.02 * u ** .9; y = .06 + .62 * u ** 2.0; P = np.array([np.stack([rr * np.sin(a) + ss * ww * np.cos(a), 0 * ss + yy + .10 * ss * ss * (0 * ss + 1), rr * np.cos(a) - ss * ww * np.sin(a)], -1) for rr, yy, ww, ss in ((r_, y_, w_, s) for r_, y_, w_ in zip(r, y, w))]); A.grid(P, 'bronze', smooth_=True); A.grid(P - [0, .015, 0], 'white', flip=True, smooth_=True); A.tube(np.stack([r * math.sin(a), y + .012, r * math.cos(a)], -1), .012, 'bronze', 5)
    A.tube([(0, 0, 0), (0, .86, 0)], [.035, .012], 'bronze', 7); pearl(A, (0, .90, 0), .060, q, 'aqua'); [pearl(A, (.20 * math.sin(a), .66, .20 * math.cos(a)), .030, max(q, 1), 'warm') for a in np.arange(5) * TAU / 5]; q < 2 and [A.tube(curve([(0, .1, 0), (.12 * math.sin(a), .45, .12 * math.cos(a)), (.20 * math.sin(a), .64, .20 * math.cos(a))], 7), .007, 'bronze', 4) for a in np.arange(5) * TAU / 5]
    tl = .42; A.move(m0, lambda v: np.stack([v[:, 0], v[:, 1] * math.cos(tl) - v[:, 2] * math.sin(tl) + 6.1, v[:, 1] * math.sin(tl) + v[:, 2] * math.cos(tl)], -1)); lathe(A, [(.10, 6.0), (.14, 6.06), (.12, 6.14), (.0, 6.18)], q, 'bronze', n=(20, 12, 8)); lathe(M, [(.06, 5.72), (.12, 5.80), (.12, 5.94), (.07, 6.0)], q, 'bronze', n=(20, 12, 8)); spin(K, 'antenna', 'operate', 'y', 1, 14)


def glass_garden(K, q):
    """Wardian case: a glasshouse with an ogee roof over two planting tables."""
    M = K['structure']; b = .03 if q == 0 else 0; o = outline(N(q, 56, 28, 16), 2.68, 2.18, 9); r = lambda k, y: rise(o - normals2(o) * k, y); M.grid(np.array([r(.04, 0), r(0, .05), r(0, .26), r(.04, .30), r(3, .30) * [.02, 1, .02]]), 'stone', close_u=True, mats=lambda i, j: ('bronze', 'stone', 'stone', 'paving')[i])
    for s in (-1, 1):
        M.box((s * 1.40, .66, 0), (1.42, .72, 3.0), 'stone', bevel=b); M.box((s * 1.40, 1.03, 0), (1.50, .06, 3.08), 'wood', bevel=b / 2); M.box((s * 1.40, 1.062, 0), (1.26, .012, 2.84), 'soil')
        if q == 0: [Mesh.plant(k, s * (1.40 + dx), 1.06, z, v) for k, dx, z, v in (('monstera', 0, -1.0, .75), ('fern', .2, -.35, .7), ('lily', -.2, .2, .7), ('hibiscus', .15, .75, .6), ('agapanthus', -.15, 1.2, .7), ('daisy', .3, .1, .5))]
        for sz in (-1, 1): M.tube([(s * 2.5, .28, sz * 2.0), (s * 2.5, 3.85, sz * 2.0)], .055, 'bronze', N(q, 12, 8, 5)); M.box((s * 2.5, .42, sz * 2.0), (.24, .24, .24), 'stone', bevel=b)
    t = np.linspace(0, 1, N(q, 15, 8, 4)); k = 1 - .93 * t; y = 3.86 + 1.16 * (t ** .62 * .55 + t ** 3.2 * .45); e = outline(N(q, 64, 32, 16), 2.62, 2.12, 9); P = np.array([rise(e * kk, yy) for kk, yy in zip(k, y)]); M.grid(P, 'dome', close_u=True); step = N(q, 4, 4, 4)
    for j in range(0, len(e), step): M.tube(P[:, j], .024, 'bronze', N(q, 6, 5, 4))
    for i in (0, len(t) // 3, 2 * len(t) // 3): M.tube(P[i], .045 if i == 0 else .022, 'bronze', N(q, 7, 5, 4), closed=True)
    if q < 2:
        for sx in (-1, 1): xs = np.linspace(-2.0, 2.0, 7); M.grid([[(sx * 2.5, .32, -2), (sx * 2.5, .32, 2)], [(sx * 2.5, 3.8, -2), (sx * 2.5, 3.8, 2)]], 'dome', flip=sx > 0); [M.tube([(sx * 2.5, .3, z), (sx * 2.5, 3.85, z)], .020, 'bronze', 5) for z in xs[1:-1]]; a = np.linspace(0, math.pi, 15); [M.tube(np.stack([0 * a + sx * 2.5, 3.0 + .80 * np.sin(a), c + .64 * np.cos(a)], -1), .016, 'bronze', 5, up=(1, 0, 0)) for c in (-1.33, 0, 1.33)]
        pendants(M, 4.7, [(0, -.8, 1.5), (0, .8, 1.5)], q, .11)
    V_ = K['vent']; K.pivot['vent'] = (0, 5.05, 0); lathe(V_, [(.20, 4.98), (.22, 5.02), (.06, 5.06), (.03, 5.16)], q, 'bronze', n=(20, 12, 8))
    for i in range(6): a = i * TAU / 6; w = np.linspace(-.07, .07, 3); V_.grid(np.array([[(.08 * math.sin(a) + ww * math.cos(a), 5.06, .08 * math.cos(a) - ww * math.sin(a)) for ww in w], [(.30 * math.sin(a + .5) + ww * math.cos(a), 5.14, .30 * math.cos(a + .5) - ww * math.sin(a)) for ww in w]]), 'bronze')
    spin(K, 'vent', 'operate', 'y', 1, 5)


def data_monument(K, q):
    """Memory of the island: two interlaced ribbons of stone rise from a lotus, hold a crystal, and three rings of light turn around them."""
    M = K['structure']; lathe(M, [(3.10, 0), (3.14, .06), (3.06, .14), (3.06, .40), (3.14, .46), (3.04, .52), (2.70, .52), (2.66, .40), (.4, .40)], q, 'stone', n=(80, 40, 20), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'stone', 'water']); ring(M, .30, 3.068, .014, 'warm', q, n=(80, 40, 20)); s = np.linspace(-1, 1, N(q, 9, 5, 3)); u = np.linspace(0, 1, N(q, 12, 7, 4))
    for tier, (cnt, L, h, m) in enumerate(((10, 1.75, .62, 'bronze'), (8, 1.15, 1.22, 'stone'))):
        for i in range(cnt):
            a = (i + .5 * tier) * TAU / cnt; w = .52 * L / 1.6 * np.sin(np.clip(u * .90 + .09, 0, 1) * math.pi) ** .8; r = .55 + L * u; y = .40 + h * u ** 1.6; P = np.array([np.stack([rr * math.sin(a) + s * ww * math.cos(a), yy + .16 * ww * s * s, rr * math.cos(a) - s * ww * math.sin(a)], -1) for rr, yy, ww in zip(r, y, w)]); nn = np.broadcast_to([-.35 * math.sin(a), .94, -.35 * math.cos(a)], P.shape); M.shell(P, nn, .05, m, rim='bronze', round_=N(q, 3, 1, 1))
    t = np.linspace(0, 1, N(q, 72, 36, 16)); y = .5 + 12.2 * t
    for k in range(2): a = k * math.pi + t * 5.6; r = .30 + .30 * (1 - t) ** 2 + .52 * np.exp(-((y - 8.9) / 1.15) ** 2) - .24 * smooth(.88, 1, t); P = np.stack([r * np.sin(a), y, r * np.cos(a)], -1); sweep(M, P, .72 - .50 * t ** 1.5, .13 - .05 * t, q, up=np.stack([np.sin(a), 0 * a, np.cos(a)], -1), bulge=.10)
    C = K['monument_core']; K.pivot['monument_core'] = (0, 8.9, 0); C.revolve([(.0, 8.15), (.30, 8.75), (.33, 8.95), (.0, 9.75)], 'aqua', 6, smooth_=False); C.revolve([(.0, 8.02), (.40, 8.72), (.44, 8.97), (.0, 9.90)], 'glass', 6, smooth_=False); spin(K, 'monument_core', 'spin', 'y', -1, 12)
    w = np.linspace(0, TAU, N(q, 112, 56, 24), endpoint=False)
    for n_, y0, R, rx, rz, turns, m, cnt in (('ring_outer', 4.2, 3.12, .16, .0, 1, 'bronze', 5), ('ring_mid', 5.8, 2.42, -.10, .22, -2, 'bronze', 4), ('ring_inner', 7.2, 1.72, .24, -.12, 3, 'bronze', 3)):
        G_ = K[n_]; K.pivot[n_] = (0, y0, 0); f = lambda d, h: np.stack([(R + d) * np.sin(w), 0 * w + h, (R + d) * np.cos(w)], -1); m0 = G_.mark(); G_.grid(np.array([f(-.05, -.09), f(-.05, .09), f(.0, .11), f(.05, .09), f(.05, -.09), f(0, -.11)])[::-1], m, close_u=True, close_v=True, mats=lambda i, j: 'warm' if i == 1 and (j * 40 // len(w)) % 4 else m); [pearl(G_, (R * math.sin(a), 0, R * math.cos(a)), .12, q, 'aqua' if i else 'warm') for i, a in enumerate(np.arange(cnt) * TAU / cnt)]
        cx, sx, cz, sz = math.cos(rx), math.sin(rx), math.cos(rz), math.sin(rz); G_.move(m0, lambda v: (lambda p: np.stack([p[:, 0] * cz - p[:, 1] * sz, p[:, 0] * sz + p[:, 1] * cz + y0, p[:, 2]], -1))(np.stack([v[:, 0], v[:, 1] * cx - v[:, 2] * sx, v[:, 1] * sx + v[:, 2] * cx], -1))); spin(K, n_, 'spin', 'y', turns, 12)


def sky_pod(K, q):
    """Weather lantern: three stone ribs carry a glazed gallery; above it the part `scanner` turns its two eyes."""
    M = K['structure']; lathe(M, [(1.90, 0), (1.94, .06), (1.86, .14), (1.86, .60), (1.94, .68), (1.84, .74), (0, .76)], q, 'stone', n=(56, 28, 14), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'paving'])
    t = np.linspace(0, 1, N(q, 30, 16, 8))
    for i in range(3): a = i * TAU / 3 + t * .9; r = 1.45 - 1.05 * np.sin(np.clip(t * 1.08, 0, 1) * math.pi * .62) + 1.35 * t ** 6; P = np.stack([r * np.sin(a), .6 + 9.0 * t, r * np.cos(a)], -1); sweep(M, P, .80 - .42 * np.sin(t * math.pi) + .5 * t ** 5, .20, q, up=np.stack([np.sin(a), 0 * a, np.cos(a)], -1), bulge=.09)
    lathe(M, [(.9, 9.45), (1.75, 9.62), (2.05, 9.74), (2.05, 9.84), (1.95, 9.90), (0, 9.90)], q, 'stone', n=(56, 28, 14), mats=['lime', 'warm', 'bronze', 'stone', 'paving']); lathe(M, [(1.62, 9.9), (1.70, 11.1)], q, 'glass', n=(48, 24, 12)); lathe(M, [(1.72, 11.06), (2.10, 11.10), (2.14, 11.18), (1.90, 11.32), (1.0, 11.58), (.30, 11.66), (0, 11.66)], q, 'bronze', n=(56, 28, 14), mats=['wood', 'bronze', 'stone', 'stone', 'stone', 'bronze']); lathe(M, [(1.70, 11.05), (0, 11.05)], q, 'wood', n=(40, 20, 12)); pearl(M, (0, 10.45, 0), .34, q)
    if q < 2: [M.tube([(1.64 * math.sin(a), 9.9, 1.64 * math.cos(a)), (1.72 * math.sin(a), 11.1, 1.72 * math.cos(a))], .03, 'bronze', 6) for a in np.arange(12) * TAU / 12]; ring(M, 10.55, 1.98, .02, 'bronze', q); [M.tube([(1.98 * math.sin(a), 9.88, 1.98 * math.cos(a)), (1.98 * math.sin(a), 10.55, 1.98 * math.cos(a))], .012, 'bronze', 4) for a in np.arange(N(q, 30, 15, 0)) * TAU / N(q, 30, 15, 1)]
    S = K['scanner']; K.pivot['scanner'] = (0, 11.9, 0); lathe(S, [(.22, 11.66), (.24, 11.74), (.10, 11.84), (.05, 12.6), (.03, 14.3), (0, 14.5)], q, 'bronze', n=(20, 12, 8)); [S.tube(curve([(0, 11.92, 0), (s * .5, 12.02, 0), (s * .95, 12.32, 0)], 9), .035, 'bronze', 7) for s in (-1, 1)]
    for s in (-1, 1): m0 = S.mark(); S.revolve([(0, -.24), (.17, -.20), (.24, -.02), (.25, .20), (.29, .26), (.24, .27), (.20, .20), (0, .17)], 'white', N(q, 28, 16, 9), mats=['white', 'white', 'white', 'bronze', 'bronze', 'dark', 'aqua' if s > 0 else 'warm']); S.move(m0, lambda v: np.stack([v[:, 0] + s * 1.0, -v[:, 2] * .97 + 12.42 + .1 * v[:, 1], v[:, 1] * s], -1) if s > 0 else np.stack([-v[:, 0] + s * 1.0, -v[:, 2] * .97 + 12.42 + .1 * v[:, 1], -v[:, 1]], -1))
    for y_, r_ in ((13.1, .34), (13.5, .24), (13.9, .15)): ring(S, y_, r_, .014, 'bronze', q)
    spin(K, 'scanner', 'scan', 'y', 1, 16)


def tidal_turbine(K, q):
    """Wind blossom out on the water: a stone calyx and three helical blades (part `turbine_rotor`). Water stands 3.2 m above the origin."""
    M = K['structure']; lathe(M, [(3.3, 0), (3.1, 2.6), (3.3, 3.4), (3.42, 3.7), (3.30, 3.86), (2.9, 3.9), (1.7, 4.3), (1.05, 5.6), (.74, 8.0), (.60, 11.0), (.80, 12.0), (.86, 12.3), (.70, 12.5), (0, 12.5)], q, 'stone', n=(64, 32, 16), mats=['ashlar', 'ashlar', 'stone', 'bronze', 'stone', 'paving', 'stone', 'stone', 'stone', 'stone', 'bronze', 'bronze', 'bronze']); ring(M, 3.60, 3.44, .03, 'warm', q, n=(64, 32, 16))
    if q < 2: [ring(M, y, r, .045, 'bronze', q) for y, r in ((5.6, 1.08), (8.0, .77))]; ring(M, 4.85, 3.2, .026, 'bronze', q, n=(64, 32, 16)); [M.tube([(3.2 * math.sin(a), 3.86, 3.2 * math.cos(a)), (3.2 * math.sin(a), 4.85, 3.2 * math.cos(a))], .02, 'bronze', 5) for a in np.arange(N(q, 24, 12, 0)) * TAU / N(q, 24, 12, 1)]
    R_ = K['turbine_rotor']; K.pivot['turbine_rotor'] = (0, 18.6, 0); lathe(R_, [(.5, 12.52), (.55, 12.8), (.22, 13.3), (.16, 17), (.12, 21.6), (.03, 22.3)], q, 'bronze', n=(20, 12, 8)); t = np.linspace(0, 1, N(q, 44, 24, 11))
    for i in range(3):
        a = i * TAU / 3 + t * 2.3; r = .30 + 4.1 * np.sin(np.clip(t, .0, 1) * math.pi) ** .72; P = np.stack([r * np.sin(a), 13.0 + 8.6 * t, r * np.cos(a)], -1); sweep(R_, P, .30 + .95 * np.sin(t * math.pi) ** .6, .09, q, mat='white', up=np.stack([np.sin(a), 0 * a, np.cos(a)], -1), bulge=.05)
        if q < 2: [R_.tube(curve([(0, 13 + 8.6 * k, 0), P[int(k * (len(t) - 1))]], 5), [.05, .05, .045, .04, .035], 'bronze', 6) for k in (.25, .5, .75)]
    spin(K, 'turbine_rotor', 'spin', 'y', 1, 9)


def sky_deck(K, q):
    """Fittings of the terrace that the spire carries: compass inlay, planted inner ring, gate posts of the lift bridge. Floor y 0."""
    M = K['structure']; y = .012
    for r_, t in ((4.75, .03), (7.65, .035), (6.2, .012)): inlay(M, y, 'ring', q, c=(0, 0), r=r_, t=t)
    for i in range(N(q, 32, 16, 8)): a = i * TAU / N(q, 32, 16, 8); r0, r1 = 4.85, 7.55 if i % 4 == 0 else 6.12; inlay(M, y, 'line', q, a=(r0 * math.sin(a), r0 * math.cos(a)), b=(r1 * math.sin(a), r1 * math.cos(a)), t=.022 if i % 4 == 0 else .009)
    for i in range(8): a = i * TAU / 8 + .0; w = .16; d = np.array([math.sin(a), math.cos(a)]); e = np.array([d[1], -d[0]]); p = [d * 7.5, d * 6.6 + e * w, d * 6.3, d * 6.6 - e * w]; M.grid([[(p[0][0], y + .002, p[0][1]), (p[3][0], y + .002, p[3][1])], [(p[1][0], y + .002, p[1][1]), (p[2][0], y + .002, p[2][1])]], 'bronze' if i % 2 == 0 else 'terracotta', flip=True, smooth_=False)
    n = N(q, 72, 36, 18); w = np.linspace(0, TAU, n, endpoint=False); f = lambda r, h: np.stack([r * np.sin(w), 0 * w + h, r * np.cos(w)], -1); M.grid(np.array([f(4.52, 0), f(4.56, .06), f(4.48, .40), f(4.54, .47), f(4.44, .50), f(4.22, .50), f(4.18, .40), f(3.80, .42)]), 'stone', close_u=True, mats=lambda i, j: ('bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'soil')[i]); ring(M, .10, 4.565, .012, 'warm', q, n=(72, 36, 18))
    if q == 0: [Mesh.plant(('lavender', 'agapanthus', 'shrub', 'lavender', 'bougain', 'grass')[i % 6], 4.02 * math.sin(a), .42, 4.02 * math.cos(a), .55 + .12 * (i % 3)) for i, a in enumerate(np.arange(26) * TAU / 26)]
    M.box((8.45, -.06, 0), (1.3, .12, 2.0), 'stone', bevel=.02 if q == 0 else 0, top='paving')
    for s in (-1, 1): lathe(M, [(.12, 0), (.13, .04), (.07, .10), (.06, 1.10), (.10, 1.16), (.10, 1.20), (.03, 1.24)], q, 'bronze', (8.15, 0, s * 1.08), (18, 11, 7)); pearl(M, (8.15, 1.32, s * 1.08), .10, q); M.tube([(8.15, 1.08, s * 1.08), (9.05, 1.08, s * 1.08)], .026, 'bronze', 7); M.grid([[(8.15, .06, s * 1.08), (9.05, .06, s * 1.08)], [(8.15, 1.04, s * 1.08), (9.05, 1.04, s * 1.08)]], 'glass')


def sky_lift(K, q):
    """Glass lift: four slender columns woven together by strands of bronze, tied to the spire by curved arms. `cab` travels 71.32 m."""
    M = K['structure']; H = 75.4; c = 1.45; n = N(q, 90, 45, 16); y = np.linspace(0, H, n)
    for sx in (-1, 1):
        for sz in (-1, 1): M.tube([(sx * c, .0, sz * c), (sx * c, H, sz * c)], .075, 'bronze', N(q, 10, 7, 4)); M.box((sx * c, .16, sz * c), (.26, .32, .26), 'stone', bevel=.03 if q == 0 else 0)
    o = outline(N(q, 48, 24, 8), 1.50, 1.50, 7)
    for h in np.arange(3.6, 73.5, 3.6): M.tube(rise(o, h), .036, 'bronze', N(q, 6, 5, 3), closed=True)
    if q < 2:  # one strand weaves over each face
        for k, (ax, s) in enumerate(((0, 1), (0, -1), (1, 1), (1, -1))):
            lo = np.linspace(3.6, 68.4 if ax == 0 and s < 0 else 75.4, N(q, 170, 80, 0)); u = 1.45 * np.cos((lo - 3.6) * TAU / 14.4)
            for e in (-1, 1): M.tube(np.stack([0 * lo + s * 1.50, lo, e * u] if ax == 0 else [e * u, lo, 0 * lo + s * 1.50], -1), .020, 'bronze', N(q, 5, 4, 3))
    for ax, s in ((0, 1), (1, 1), (1, -1)):
        P = [[(s * c, 3.7, -c), (s * c, 3.7, c)], [(s * c, 74, -c), (s * c, 74, c)]] if ax == 0 else [[(-c, 3.7, s * c), (c, 3.7, s * c)], [(-c, 74, s * c), (c, 74, s * c)]]; M.grid(P, 'dome', flip=(s > 0) == (ax == 0))
    M.box((0, -.05, 0), (3.9, .12, 3.9), 'stone', bevel=.03 if q == 0 else 0, top='paving'); inlay(M, .015, 'ring', q, c=(0, 0), r=1.72, t=.025)
    lathe(M, [(1.95, 3.42), (2.02, 3.46), (2.02, 3.56), (1.90, 3.62), (1.3, 3.66)], q, 'bronze', n=(40, 20, 12), mats=['bronze', 'bronze', 'stone', 'stone']); lathe(M, [(1.94, 3.42), (1.55, 3.40)], q, 'wood', n=(40, 20, 12)); ring(M, 3.41, 1.75, .02, 'warm', q)
    lathe(M, [(1.95, 74.0), (2.05, 74.08), (1.90, 74.22), (1.2, 74.5), (.45, 74.9), (.12, 75.6), (.02, 77.2)], q, 'bronze', n=(40, 20, 12), mats=['bronze', 'bronze', 'stone', 'stone', 'bronze', 'bronze'])
    for h, r_ in ((14.4, 5.3), (28.8, 5.0), (43.2, 4.9), (57.6, 5.3)):  # arms to the spire's core at x -9.8
        x1 = -9.8 + r_ + .1
        for s in (-1, 1): M.tube(curve([(-1.45, h, s * 1.45), (-2.4, h + .35, s * 1.25), (-3.5, h + .35, s * .8), (x1, h, s * .55)], N(q, 14, 8, 4)), .060, 'bronze', N(q, 8, 6, 4))
        q < 2 and M.tube([(-2.4, h + .35, -1.25), (-2.4, h + .35, 1.25)], .03, 'bronze', 5)
    C = K['cab']; b = .02 if q == 0 else 0; C.box((0, -.02, 0), (2.56, .10, 2.56), 'wood', bevel=b, top='wood'); ring(C, .035, 1.05, .012, 'warm', q, n=(48, 24, 12)); C.box((0, 2.62, 0), (2.60, .12, 2.60), 'bronze', bevel=b); C.box((0, 2.553, 0), (2.3, .012, 2.3), 'lime'); ring(C, 2.54, .82, .03, 'warm', q, n=(48, 24, 12))
    for sx in (-1, 1):
        for sz in (-1, 1): C.tube([(sx * 1.22, 0, sz * 1.22), (sx * 1.22, 2.6, sz * 1.22)], .032, 'bronze', N(q, 8, 6, 4))
    for ax, s in ((0, 1), (1, 1), (1, -1)):
        P = np.array([[(s * 1.22, .1, -1.2), (s * 1.22, .1, 1.2)], [(s * 1.22, 2.55, -1.2), (s * 1.22, 2.55, 1.2)]] if ax == 0 else [[(-1.2, .1, s * 1.22), (1.2, .1, s * 1.22)], [(-1.2, 2.55, s * 1.22), (1.2, 2.55, s * 1.22)]]); C.grid(P, 'dome', flip=(s > 0) == (ax == 0)); e = (P[0] + [0, .92, 0]) * [.95, 1, .95]; C.tube(e, .026, 'wood', N(q, 8, 6, 4))
    C.tube([(.95, .03, .95), (.95, .95, .95)], [.07, .045], 'bronze', N(q, 12, 8, 5)); lathe(C, [(0, .93), (.14, .95), (.16, 1.0), (.09, 1.05), (0, 1.055)], q, 'stone', (.95, 0, .95), (20, 12, 8), ['bronze', 'bronze', 'aqua', 'dark'])


def landing_pad(K, q):
    """Drone pad, 8 m across: honed disc with a compass star and a ring of lights let into the rim."""
    M = K['structure']; lathe(M, [(3.96, 0), (4.0, .06), (3.94, .12), (3.94, .22), (3.98, .27), (3.90, .32), (3.60, .32), (3.56, .325), (3.44, .325), (3.40, .32), (2.62, .32), (2.60, .324), (2.52, .324), (2.50, .32), (.0, .32)], q, 'stone', n=(96, 48, 24), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'bronze', 'warm', 'bronze', 'terracotta', 'bronze', 'bronze', 'bronze', 'paving']); inlay(M, .327, 'star', q, c=(0, 0), r=2.36, r1=.82, p=8, mat='bronze', mat2='stone'); inlay(M, .331, 'ring', q, c=(0, 0), r=.62, t=.05, mat='aqua'); inlay(M, .329, 'ring', q, c=(0, 0), r=1.1, t=.02)
    for i in range(12): a = (i + .5) * TAU / 12; lathe(M, [(.10, .32), (.11, .36), (.07, .43), (0, .44)], q, 'bronze', (3.72 * math.sin(a), 0, 3.72 * math.cos(a)), (14, 9, 6), ['bronze', 'warm', 'bronze'])


def service_drone(K, q):
    """Courier of the sky: a boat-built pod (ivory deck, timber hull) between four ducted fans, a parcel in its cradle. Front +z, origin at the hull's middle.
    `rotor_0..3` turn about y; the app drives them."""
    M = K['structure']; n = N(q, 44, 24, 12); Z = -1.24 + 2.015 * np.linspace(0, 1, N(q, 30, 16, 9)) ** 1.5; w = np.linspace(0, TAU, n, endpoint=False); cy = lambda z: .05 * z ** 2 - .03 * z
    half = lambda z: .50 * np.clip(1 - np.abs((z + .12) / 1.12) ** 2.6, 0, 1) ** .55 + .012
    def hull(z, k=1.0, c=0.0):
        r = half(z) * k + c; up = np.where(np.sin(w) > 0, .62, .74); return np.stack([r * np.cos(w), cy(z) + r * np.sin(w) * up, np.full(n, z * 1.18)], -1)
    P = np.array([hull(z) for z in Z]); M.grid(P, 'white', close_u=True, flip=True, mats=lambda i, j: 'white' if j < n // 2 else 'wood')
    for side in (0, n // 2): M.tube(P[1:-1, side] * [1.012, 1, 1], .022, 'bronze', N(q, 8, 6, 4))
    lathe_z = lambda prof, mats, at, k=N(q, 40, 22, 12): M.grid(np.array([np.stack([r * np.cos(v), 0 * v + r * np.sin(v) * .72 + at[1], 0 * v + at[2] + d], -1) for v in (np.linspace(0, TAU, k, endpoint=False),) for r, d in prof]), mats[0], close_u=True, flip=True, mats=lambda i, j: mats[i])
    lathe_z([(.365, -.02), (.400, .02), (.385, .06), (.345, .075), (.335, .06), (.30, .115), (.20, .165), (.09, .19), (.004, .195)], ['bronze'] * 4 + ['visor'] * 4, (0, .035, .90))
    if q < 2:  # the face of the residents: two tall eyes and a seam of light
        for x in (-.105, .105): e = np.linspace(0, TAU, N(q, 20, 12, 8), endpoint=False); f = lambda k, d: np.stack([x + .038 * k * np.cos(e), .045 + .072 * k * np.sin(e), 0 * e + .90 + d], -1); M.grid(np.array([f(1, .155), f(1, .186), f(.72, .194), f(.02, .197)]), 'aqua', close_u=True, flip=True)
    for i, (sx, sz) in enumerate(((1, 1), (-1, 1), (1, -1), (-1, -1))):
        c = np.array([sx * 1.36, .20, sz * 1.02]); a = math.atan2(c[0], c[2]); d = np.array([math.sin(a), 0, math.cos(a)]); R_ = .70
        root = np.array([sx * .34, .10, sz * .50]); tip = c - d * (R_ + .05); path = curve([root, root * .55 + tip * .45 + [0, .13, 0], tip + [0, .02, 0]], N(q, 16, 9, 5)); t = np.linspace(0, 1, len(path)); sweep(M, path, .34 - .19 * np.sin(t * math.pi / 2) ** .8 + .10 * t ** 6, .085, q, mat='white', up=np.tile([0, 1, 0], (len(path), 1)), bulge=.04)
        if q < 2: M.tube(path + [0, -.055, 0], .018, 'warm', 5)
        v = np.linspace(0, TAU, N(q, 72, 36, 18), endpoint=False); f = lambda r, y: np.stack([c[0] + r * np.sin(v), 0 * v + c[1] + y, c[2] + r * np.cos(v)], -1); K_ = [('bronze', R_ + .012, .150), ('white', R_ + .065, .115), ('white', R_ + .092, .035), ('bronze', R_ + .082, -.055), ('bronze', R_ + .060, -.085), ('white', R_ + .030, -.135), ('dark', R_ + .006, -.140), ('dark', R_ - .006, -.02), ('bronze', R_ - .012, .12)]
        M.grid(np.array([f(r, y) for _, r, y in K_]), 'white', close_u=True, close_v=True, flip=True, mats=lambda i, j: K_[i][0]); M.tube(f(R_ + .018, -.142), .010, 'warm', N(q, 6, 4, 3), closed=True)
        for b in range(3): g = a + b * TAU / 3; e = np.array([math.sin(g), 0, math.cos(g)]); M.tube([c + e * .07 + [0, -.10, 0], c + e * (R_ - .002) + [0, -.075, 0]], N(q, .016, .016, .02), 'bronze', N(q, 8, 5, 4), flat=2.0)
        lathe(M, [(0, -.20), (.045, -.19), (.085, -.14), (.09, -.06), (.07, -.02)], q, 'bronze', c, (24, 14, 8))
        T = K[f'rotor_{i}']; K.pivot[f'rotor_{i}'] = tuple(c); lathe(T, [(.075, -.015), (.082, .02), (.07, .06), (.035, .095), (0, .105)], q, 'white', c, (22, 12, 8), mats=['bronze', 'white', 'white', 'white']); s_ = np.linspace(0, 1, N(q, 9, 5, 3)); turn = 1 if i in (0, 3) else -1
        for b in range(4):
            g = b * TAU / 4; r = .06 + (R_ - .075) * s_; ch = .075 + .075 * np.sin(s_ * math.pi) ** .7; sw = .22 * s_ ** 1.6; pitch = .55 - .33 * s_
            blade = lambda k, h: np.stack([c[0] + r * np.sin(g + turn * (sw + k * ch / np.maximum(r, .12))), c[1] + .025 + turn * 0 + k * ch * np.tan(pitch) * .5 + h, c[2] + r * np.cos(g + turn * (sw + k * ch / np.maximum(r, .12)))], -1); T.grid(np.array([blade(-.5, 0), blade(0, .010), blade(.5, 0)]), 'dark', flip=turn > 0, mats=lambda i_, j: 'bronze' if j == len(s_) - 2 else 'dark'); T.grid(np.array([blade(-.5, 0), blade(0, -.006), blade(.5, 0)]), 'dark', flip=turn < 0, mats=lambda i_, j: 'bronze' if j == len(s_) - 2 else 'dark')
    M.tube([(0, cy(-1.24), -1.40), (0, cy(-1.24), -1.47), (0, cy(-1.24), -1.51)], [.10, .075, .05], 'bronze', N(q, 18, 10, 6)); pearl(M, (0, cy(-1.24), -1.545), .055, q)
    for sx in (-1, 1):  # tail fins and landing runners
        z = np.linspace(0, 1, N(q, 9, 6, 4)); base = np.stack([sx * (.13 + .02 * z), .20 + 0 * z, -.72 - .40 * z], -1); top = np.stack([sx * (.33 + .05 * z), .52 + .10 * z, -1.02 - .26 * z], -1); mid = (base + top) / 2 + [sx * .03, 0, 0]; nrm = np.tile([sx * .85, -.5, 0], (len(z), 1)); M.shell(np.stack([base, mid, top], 1), np.stack([nrm] * 3, 1), .035, 'white', rim='bronze', round_=N(q, 3, 2, 1))
        M.tube(curve([(sx * .50, -.80, .82), (sx * .52, -.88, .62), (sx * .52, -.88, -.62), (sx * .50, -.80, -.84)], N(q, 18, 10, 6)), .028, 'bronze', N(q, 9, 6, 4)); [M.tube(curve([(sx * .30, -.22, z_), (sx * .45, -.42, z_ * 1.05), (sx * .52, -.87, z_ * 1.08)], N(q, 10, 6, 4)), .022, 'bronze', N(q, 8, 5, 4)) for z_ in (-.44, .44)]
    M.box((0, -.585, 0), (.74, .42, .82), 'wood', bevel=.03 if q < 2 else 0); [M.box((x, -.585, 0), (.075, .432, .832), 'leather', bevel=.012 if q == 0 else 0) for x in (-.20, .20)]; M.box((0, -.585, 0), (.752, .05, .832), 'bronze', bevel=.012 if q == 0 else 0)
    M.tube(curve([(-.30, -.30, 0), (-.41, -.42, 0), (-.41, -.74, 0), (-.30, -.82, 0), (.30, -.82, 0), (.41, -.74, 0), (.41, -.42, 0), (.30, -.30, 0)], N(q, 34, 18, 10)), .020, 'bronze', N(q, 8, 5, 4))
    if q < 2: M.box((0, -.52, .418), (.16, .10, .012), 'bronze', bevel=.004); lathe(M, [(.15, .30), (.16, .325), (.12, .345), (.09, .345)], q, 'bronze', (0, 0, -.10), (36, 18, 10)); pearl(M, (0, .365, -.10), .075, q); ring(M, .318, .215, .008, 'bronze', q, (0, -.10), (48, 24, 12))


SET = {'meeting-charge': meeting_charge, 'repair-bay': repair_bay, 'parcel-sorter': parcel_sorter, 'glass-garden': glass_garden, 'landing-pad': landing_pad, 'relay-mast': relay_mast, 'data-monument': data_monument, 'sky-pod': sky_pod, 'tidal-turbine': tidal_turbine, 'sky-deck': sky_deck, 'sky-lift': sky_lift, 'service-drone': service_drone}
make(SET, OUT, LOOK, 'works', ground=lambda n: None if n in ('tidal-turbine', 'sky-deck', 'sky-lift', 'service-drone') else 0.0)
