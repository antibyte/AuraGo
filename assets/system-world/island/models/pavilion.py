"""Quay pavilion: an arcaded boathouse on the harbour wall under a roof like a leaf, with a gallery over the bay.
Plan axes, origin in the middle of the 12 x 12 m room (sysworld-layout.js `interiors`): the door is north (z -6), the sea
south (z +6). Room floor .16, gallery floor 4.16 with its edge at z 0 and x 2.4, lift shaft x 2.4..5.6, z 1.4..4.6.
Designs: `quay-pavilion` (still), `pavilion-door` (nodes `left`, `right` slide along x), `pavilion-lift` (travels 4 m up).
blender -b -P pavilion.py -- <out dir> [preview]"""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np, bpy
from kit import *
from forms import *
OUT = sys.argv[sys.argv.index('--') + 1]; LOOK = 'preview' in sys.argv
F, U = .16, 4.16          # room and gallery floor
W = 5.92                  # wall planes
BEAM = 7.62               # underside of the ring beam
N = lambda q, a, b, c: (a, b, c)[q]


def roof_y(x, z):
    """Upper side of the leaf: a ridge towards the sea, the edge curling up over the balcony, corners bowing down."""
    x, z = np.asarray(x, float), np.asarray(z, float); u, v = x / 8.2, z / 8.6
    return 8.55 + 1.55 * (1 - np.clip(np.abs(u), 0, 1.15) ** 2.1) + 1.75 * smooth(-.1, 1.05, v) ** 1.35 + .35 * smooth(.1, 1.0, -v) - .55 * np.clip(np.abs(u * v) * 2.2, 0, 1.6) ** 1.7


def rim(n):
    """Leaf outline: pointed towards the sea, soft lobes between the ribs."""
    w = np.linspace(0, TAU, n, endpoint=False); o = outline(n, 7.75, 7.7, p=4.2); return o * (1 + .10 * np.exp(-(np.minimum(w, TAU - w) / .34) ** 2) - .018 * (1 + np.cos(8 * w)) / 2)[:, None]


def thick(t): return np.interp(t, [.2, .7, .92, 1], [.52, .42, .22, .09])


def roof(M, G, q):
    n = N(q, 144, 64, 28); o = rim(n); ts = np.array(N(q, [.215, .3, .4, .5, .6, .7, .79, .87, .94, 1], [.215, .4, .6, .79, .92, 1], [.215, .65, 1])); up = np.array([rise(o * t, roof_y(o[:, 0] * t, o[:, 1] * t)) for t in ts]); lo = up.copy(); lo[..., 1] -= thick(ts)[:, None]
    M.grid(up[::-1], 'stone', close_u=True); M.grid(lo, 'wood', close_u=True); e = normals2(o)
    M.grid(np.array([lo[-1], lo[-1] * .5 + up[-1] * .5 + rise(e * .07, 0), up[-1] + rise(e * .01, .015), up[-1] - rise(e * .16, -.03), up[-1] - rise(e * .2, .01)]), 'bronze', close_u=True)
    # skylight in a bronze ring over the atrium, with a planted collar
    k = up[0]; c = k.mean(0); inn = lo[0]
    M.grid(np.array([inn, inn + [0, -.05, 0], (inn - c) * .96 * [1, 0, 1] + c + [0, inn[:, 1].mean() - c[1] - .02, 0]]), 'bronze', close_u=True); M.grid(np.array([k + [0, -.02, 0], k + [0, .34, 0], (k - c) * [.93, 1, .93] + c + [0, .36, 0], (k - c) * [.93, 1, .93] + c + [0, -.45, 0]]), 'bronze', close_u=True)
    dome = [((k - c) * [.94 * math.cos(a), 1, .94 * math.cos(a)] + c + [0, .3 + .55 * math.sin(a), 0]) for a in np.linspace(0, math.pi / 2 * .98, N(q, 7, 4, 2))]; G.grid(np.array(dome), 'glass', close_u=True)
    if q < 2:
        for i in range(8): j = i * n // 8; M.tube(np.array([d[j] + [0, .015, 0] for d in dome]), .028, 'bronze', 5)
        M.tube(np.array([c + [0, .82, 0], c + [0, 1.05, 0], c + [0, 1.45, 0]]), [.16, .05, .012], 'bronze', 8)
        # timber ribs run from the skylight to the lip, warm light follows the lip
        for j in range(0, n, N(q, 3, 4, 4)): M.tube(np.array([lo[i][j] - [0, .035, 0] for i in range(len(ts) - 1)]), .055, 'wood', 4)
        for t in (.5, .79): i = int(np.argmin(abs(ts - t))); M.tube(lo[i] - [0, .06, 0], .045, 'wood', 4, closed=True)
        M.tube(lo[-2] - [0, .075, 0], .035, 'warm', 5, closed=True)
    if q == 0:
        tier = (.36, .52)
        for r, (t, m) in enumerate(((tier[0], 20), (tier[1], 26))):
            for i in range(m):
                a = (i + .5 * r) * TAU / m; j = int(a / TAU * n) % n; p = o[j] * t
                Mesh.plant(('lavender', 'grass', 'shrub', 'agapanthus', 'bougain', 'fern')[(i * 5 + r) % 6], p[0], float(roof_y(p[0], p[1])) + .16, p[1], .5 + .2 * ((i * 7) % 5) / 5)
        for a in (.62, 1.35, 2.2, 3.7, 4.6, 5.55): j = int(a / TAU * n) % n; p = o[j] * .97; Mesh.plant(('bougainhang', 'vine')[int(a * 3) % 2], p[0], float(roof_y(p[0], p[1])), p[1], 1.0, math.atan2(p[0], p[1]))
    # green bed on the crown of the leaf
    bed = np.array([.27, .275, .57, .575]); rows = np.array([rise(o * t, roof_y(o[:, 0] * t, o[:, 1] * t) + h) for t, h in zip(bed, (-.02, .15, .15, -.02))]); M.grid(rows[::-1], 'soil', close_u=True, mats=lambda i, j: ('stone', 'soil', 'stone')[i])


def arcade(M, G, z, side, q):
    """A stone front of three bays at plan z, facing `side` (+1 the sea, -1 the street)."""
    bays = [(-4.0, 1.42, .95), (0.0, 1.62, 0), (4.0, 1.42, .95)] if side < 0 else [(-4.0, 1.5, 0), (0.0, 1.5, 0), (4.0, 1.5, 0)]; m = N(q, 14, 7, 3); D = .62; y1 = BEAM
    f = lambda x, y, d: np.array([side * x, y, z + side * d])          # local: x along the front seen from outside
    for c, r, sill in bays:
        spring = 5.35 - r + 1.0 if side < 0 else 5.0; w = np.linspace(math.pi, 0, 2 * m + 1); xs = np.concatenate([[c - 2, c - r, c - r], c + r * np.cos(w), [c + r, c + r, c + 2]]); ys = np.concatenate([[F, F, spring], spring + r * np.sin(w), [spring, F, F]])
        # wall with the opening cut out: strips between the arch line and the beam, then the reveals
        P = np.array([[f(x, y, .12) for x, y in zip(xs, ys)], [f(x, y1, .12) for x in xs]]); uv = np.array([[(x, y) for x, y in zip(xs, ys)], [(x, y1) for x in xs]]); M.grid(P, 'ashlar', uv, smooth_=False)
        Q = np.array([[f(x, y, .12 - D) for x, y in zip(xs, ys)], [f(x, y1, .12 - D) for x in xs]]); M.grid(Q, 'plaster', uv, flip=True, smooth_=False)
        line = np.array([(c - r, max(sill, F))] + [(x, y) for x, y in zip(c + r * np.cos(w), spring + r * np.sin(w))] + [(c + r, max(sill, F))]); M.grid(np.array([[f(x, y, .12) for x, y in line], [f(x, y, .12 - D) for x, y in line]]), 'plaster', flip=True, smooth_=False)
        if sill:  # parapet under the side windows
            M.box(f(c, (F + sill) / 2, .12 - D / 2), (2 * r, sill - F, D), 'ashlar'); M.box(f(c, sill + .04, .10 - D / 2), (2 * r + .3, .10, D + .28), 'stone', bevel=.02 if q == 0 else 0)
        # moulded archivolt in honed stone with a keystone
        if q < 2:
            arch = np.concatenate([[(c - r - .10, spring - .02)], np.stack([c + (r + .10) * np.cos(w), spring + (r + .10) * np.sin(w)], -1), [(c + r + .10, spring - .02)]]); M.tube(np.array([f(x, y, .14) for x, y in arch]), .115, 'stone', N(q, 8, 5, 4), flat=.6, up=(0, 0, 1)); M.tube(np.array([f(x + (x - c) * .085, y + (y - spring) * .085, .13) for x, y in arch]), .035, 'bronze', N(q, 6, 4, 4), up=(0, 0, 1))
            for s in (-1, 1): M.box(f(c + s * (r + .12), spring - .12, .0), (.5, .2, D + .22), 'stone', bevel=.03 if q == 0 else 0)
            k = M.mark(); M.box((0, 0, 0), (.34, .62, .42), 'stone', bevel=.03 if q == 0 else 0); M.move(k, lambda v: np.stack([v[:, 0] * (1 + .5 * v[:, 1]), v[:, 1], v[:, 2]], -1) + f(c, spring + r + .22, .1))
        # glass and bronze: a frame of ribs, a transom at the gallery, a sunburst in the arch
        g = -.34; glass = [(x, y) for x, y in line]; door = side < 0 and c == 0; low = 3.22 if door else max(sill, F)
        xs2 = np.linspace(c - r, c + r, 2 * m + 1); top = lambda x: spring + np.sqrt(np.clip(r * r - (x - c) ** 2, 0, None)); G.grid(np.array([[f(x, low, g) for x in xs2], [f(x, top(x), g) for x in xs2]]), 'glass', np.array([[(x, low) for x in xs2], [(x, top(x)) for x in xs2]]))
        if q < 2:
            M.tube(np.array([f(x, y, g) for x, y in (glass if not door else [(c - r, F)] + glass[1:-1] + [(c + r, F)])]), .06, 'bronze', N(q, 6, 4, 4), up=(0, 0, 1))
            for y in ((3.22, U + .06, spring) if door else (U + .06, spring)): M.box(f(c, y, g), (2 * r, .13 if y == 3.22 else .10, .13), 'bronze', bevel=.012 if q == 0 else 0)
            for x in (-r / 3, r / 3): M.box(f(c + x, ((3.22 if door else low) + spring) / 2, g), (.055, spring - (3.22 if door else low), .11), 'bronze')
            for a in (.25, .5, .75): d = np.array([math.cos(math.pi * a), math.sin(math.pi * a)]); M.tube(np.array([f(c + d[0] * .42, spring + d[1] * .42, g), f(c + d[0] * r, spring + d[1] * r, g)]), .026, 'bronze', 5)
            a = np.linspace(0, math.pi, 11); M.tube(np.array([f(c + .42 * math.cos(t), spring + .42 * math.sin(t), g) for t in a]), .03, 'bronze', 5, up=(0, 0, 1))
    # corner piers and the piers between the bays
    if q < 2:
        for x in (-6, -2, 2, 6): s = .62 if abs(x) == 6 else .5; M.box(f(x * .985, (F + 5.0) / 2, .16), (s, 5.0 - F, .22), 'stone', bevel=.03 if q == 0 else 0); M.box(f(x * .985, .42, .2), (s + .16, .56, .36), 'stone', bevel=.05 if q == 0 else 0); M.box(f(x * .985, 5.05, .19), (s + .14, .16, .34), 'stone', bevel=.03 if q == 0 else 0)
    if q < 2:
        for x in (-2, 2):
            for rr, tt, mm in ((.36, .05, 'stone'), (.27, .022, 'bronze')): w = np.linspace(0, TAU, N(q, 40, 20, 8), endpoint=False); M.tube(np.array([f(x + rr * math.cos(a), 6.62 + rr * math.sin(a), .13) for a in w]), tt, mm, N(q, 7, 4, 4), closed=True, up=(0, 0, 1))
            for i in range(8): a = i * TAU / 8; M.tube(np.array([f(x + .05 * math.cos(a), 6.62 + .05 * math.sin(a), .14), f(x + (.23 if i % 2 == 0 else .15) * math.cos(a), 6.62 + (.23 if i % 2 == 0 else .15) * math.sin(a), .13)]), [.035, .008], 'bronze', 5)
    if q == 0 and side < 0:
        for x in (-2, 2):  # lanterns on the middle piers
            M.tube(np.array([f(x, 3.55, .28), f(x, 3.7, .42), f(x, 3.66, .56)]), .022, 'bronze', 6); p = f(x, 3.28, .56); M.revolve([(0, -.16), (.05, -.13), (.105, -.08), (.115, .12), (.14, .15), (.03, .30), (0, .33)], 'warm', 12, at=p, mats=['bronze', 'bronze', 'warm', 'bronze', 'bronze', 'bronze'])


def ring_beam(M, G, q):
    """Stone ring over the walls and the clerestory between it and the leaf."""
    e = W + .20; path = [(e, e), (e, -e), (-e, -e), (-e, e)]
    prof = [(-.34, BEAM), (-.02, BEAM), (.03, BEAM), (.03, BEAM + .07), (.08, BEAM + .11), (.08, BEAM + .17), (.12, BEAM + .175), (.12, BEAM + .205), (.17, BEAM + .22), (.24, BEAM + .29), (.27, BEAM + .37), (.25, BEAM + .40), (-.34, BEAM + .42)]
    rows = np.array([[(x + d * np.sign(x), y, z + d * np.sign(z)) for x, z in path] for d, y in (prof if q < 2 else [prof[0], prof[2], prof[-2], prof[-1]])]); M.grid(rows, 'stone', close_u=True, close_v=True, smooth_=False, mats=lambda i, j: 'warm' if i == 1 and q < 2 else 'bronze' if i in (5, 6, 7) and q < 2 else 'stone')
    if q == 0:  # dentils
        for i in range(30):
            c = -e + .22 + i * (2 * e - .44) / 29
            for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)): M.box((s * (e + .075), BEAM + .125, c) if ax == 0 else (c, BEAM + .125, s * (e + .075)), (.10, .085, .17) if ax == 0 else (.17, .085, .10), 'stone')
    k = N(q, 24, 12, 5); y0 = BEAM + .42
    for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
        t = np.linspace(-W, W, k + 1); X, Z = (np.full(k + 1, s * W), t) if ax == 0 else (t, np.full(k + 1, s * W)); r = np.maximum(np.abs(X) / 7.75, np.abs(Z) / 7.7); top = roof_y(X, Z) - thick(np.clip(r, .3, 1)) - .01
        G.grid(np.array([np.stack([X, 0 * t + y0, Z], -1), np.stack([X, top, Z], -1)]), 'glass', np.array([np.stack([t, 0 * t], -1), np.stack([t, top - y0], -1)]))
        if q < 2:
            for i in range(0, k + 1, 2): M.box((X[i], (y0 + top[i]) / 2, Z[i]), (.06, max(top[i] - y0, .05), .06), 'bronze')


def sides(M, G, q):
    """Glazed long sides between flaring stone ribs that carry the leaf, with a planted bench at the foot."""
    for s in (-1, 1):
        facade(M, G, (s * W, W - .3), (s * W, -W + .3), F, BEAM, 12, q, depth=.24)
        if q < 2:
            for y in (2.7, U + .06): M.box((s * W, y, 0), (.16, .09, 2 * W - .7), 'bronze')
        m = N(q, 22, 12, 5); t = np.linspace(0, 1, m)
        for z in (-4.9, -1.65, 1.65, 4.9):
            z1 = z * 1.04; o = rim(720); o = o[o[:, 0] > 0]; edge = float(np.interp(z1, *(lambda k: (k[:, 1], k[:, 0]))(o[np.argsort(o[:, 1])]))) - .42; P = np.stack([s * (6.16 + .05 * t + (edge - 6.21) * t ** 4.2), (float(roof_y(edge, z1)) - .16) * t ** .97, z + (z1 - z) * t ** 3], -1); sweep(M, P, .46 + 1.55 * t ** 4.5, .40 - .16 * t, q, up=(s, 0, 0), bulge=.07); M.box((s * 6.16, .16, z), (.56, .34, .72), 'stone', bevel=.05 if q == 0 else 0)
        for z in (-3.27, 0, 3.27):
            M.box((s * 6.17, .29, z), (.42, .50, 2.42), 'stone', bevel=.04 if q == 0 else 0); M.box((s * 6.17, .535, z), (.26, .03, 2.2), 'soil')
            if q == 0:
                for i, d in enumerate((-.95, -.5, 0, .5, .95)): Mesh.plant(('lavender', 'agapanthus', 'fern', 'lavender', 'hibiscus')[(i + int(z)) % 5], s * 6.17, .54, z + d, .5)


def balcony(M, G, q):
    """Narrow balcony over the water with flower troughs; seen, not walked on."""
    x = np.linspace(-5.7, 5.7, N(q, 41, 21, 9)); d = .72 + .16 * np.cos(x * math.pi / 4); z0 = W + .16
    row = lambda k, y: np.stack([x, 0 * x + y, z0 + d * k], -1); prof = [(0, U - .42), (.35, U - .40), (.8, U - .20), (.98, U - .16), (1.0, U - .06), (.97, U), (0, U)]
    M.grid(np.array([row(k, y) for k, y in prof]), 'stone', mats=lambda i, j: ('plaster', 'plaster', 'warm' if q < 2 else 'stone', 'bronze', 'stone', 'paving')[i])
    for s in (0, -1): M.grid(np.array([[row(k, y)[s] for k, y in prof], [row(0, y)[s] for k, y in prof]]), 'stone', flip=s == 0, smooth_=False)
    e = row(.86, U); M.tube(e + [0, 1.02, 0], .035, 'bronze', N(q, 6, 5, 4))
    if q < 2:
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(e, axis=0), axis=1))])
        for s in np.arange(0, L[-1] + .01, N(q, .19, .38, 1)): p = [np.interp(s, L, e[:, k]) for k in range(3)]; M.tube(np.array([[p[0], U, p[2]], [p[0], U + 1.02, p[2]]]), .012, 'bronze', 4, caps=False)
        M.tube(e + [0, .12, 0], .018, 'bronze', 5)
        for c in (-5.55, -2, 2, 5.55):  # scrolled stone corbels on the piers
            t = np.linspace(0, 1, N(q, 14, 7, 4)); y = U - .36 - .98 * t; out = z0 + .66 * (1 - t) ** 1.6 + .10 * np.sin(t * math.pi) + .13; P = np.array([[(c + a_, y_, z_) for a_, z_ in ((-.17, z0 - .02), (-.17, o_), (.17, o_), (.17, z0 - .02))] for y_, o_ in zip(y, out)]); M.grid(P[::-1], 'stone', smooth_=False, caps=False); M.box((c, U - 1.38, z0 + .10), (.40, .10, .26), 'stone', bevel=.02 if q == 0 else 0); M.box((c, U - .34, z0 + .40), (.42, .08, .84), 'stone', bevel=.02 if q == 0 else 0)
    if q == 0:
        for c in (-4, 0, 4): M.tube(np.array([(c, U - .38, z0 + .42), (c, U - .66, z0 + .42)]), .012, 'bronze', 5); M.revolve([(0, -.18), (.06, -.15), (.13, -.09), (.145, .13), (.18, .17), (.04, .34), (0, .37)], 'warm', 14, at=(c, U - 1.0, z0 + .42), mats=['bronze', 'bronze', 'warm', 'bronze', 'bronze', 'bronze'])
    for c in (-4, 0, 4): z = z0 + .30; M.box((c, U + .22, z), (2.5, .42, .36), 'stone', bevel=.04 if q == 0 else 0); M.box((c, U + .425, z), (2.3, .03, .24), 'soil')
    if q == 0:
        for c in (-4, 0, 4):
            for i, d_ in enumerate((-1.0, -.5, 0, .5, 1.0)): Mesh.plant(('bougain', 'lavender', 'bougain', 'agapanthus', 'bougain')[i], c + d_, U + .43, z0 + .3, .5)
            for d_ in (-.8, .15, .9): Mesh.plant('bougainhang', c + d_, U + .4, z0 + .55, .62, 0)


def inside(M, G, q):
    """Room: inlaid floor with the lift pit, gallery, guards, shaft and pendant lamps."""
    a = W + .1; hole = (2.4, 1.4, 5.6, 4.6)
    for x0, z0, x1, z1 in ((-a, -a, a, hole[1]), (-a, hole[1], hole[0], hole[3]), (hole[2], hole[1], a, hole[3]), (-a, hole[3], a, a)): M.grid(np.array([[(x0, F, z1), (x1, F, z1)], [(x0, F, z0), (x1, F, z0)]]), 'paving', np.array([[(x0, z1), (x1, z1)], [(x0, z0), (x1, z0)]]))
    b = a + .25   # base slab round the pit, which keeps its depth when the lift is up
    for x0, z0, x1, z1 in ((-b, -b, b, hole[1]), (-b, hole[1], hole[0], hole[3]), (hole[2], hole[1], b, hole[3]), (-b, hole[3], b, b)): M.box(((x0 + x1) / 2, .07, (z0 + z1) / 2), (x1 - x0, .17, z1 - z0), 'stone')
    M.box((4, .01, 3), (3.2, .04, 3.2), 'dark')
    if q < 2:   # what the raised lift leaves behind: guide beams, buffers and a ring of light
        for d in (-.75, .75): M.box((4 + d, .045, 3), (.10, .05, 3.1), 'bronze'); M.box((4, .040, 3 + d), (3.1, .04, .10), 'bronze')
        M.revolve([(1.20, .032), (1.20, .058), (1.12, .058), (1.12, .032)], 'aqua', N(q, 56, 28, 14), at=(4, 0, 3)); M.revolve([(.34, .03), (.34, .09), (.22, .10), (.22, .055), (0, .055)], 'bronze', N(q, 28, 16, 8), at=(4, 0, 3))
    if q < 2:  # compass inlay under the skylight, a bronze frame round the pit
        for r, w_ in ((1.75, .05), (1.25, .03)): M.revolve([(r + w_, F + .004), (r, F + .006)], 'bronze', N(q, 64, 32, 16), at=(-.6, 0, -2.6))
        for i in range(8):
            b = i * TAU / 8; L = 1.2 if i % 2 == 0 else .75; wd = .17 if i % 2 == 0 else .11; d = np.array([math.sin(b), math.cos(b)]); e = np.array([d[1], -d[0]]); p = [d * 0, d * .3 + e * wd, d * L, d * .3 - e * wd]; M.grid([[(p[0][0] - .6, F + .008, p[0][1] - 2.6), (p[1][0] - .6, F + .008, p[1][1] - 2.6)], [(p[3][0] - .6, F + .008, p[3][1] - 2.6), (p[2][0] - .6, F + .008, p[2][1] - 2.6)]], 'bronze' if i % 2 == 0 else 'stone', smooth_=False)
        for x0, z0, x1, z1 in ((2.4, 1.4, 5.6, 1.4), (2.4, 4.6, 5.6, 4.6), (2.4, 1.4, 2.4, 4.6), (5.6, 1.4, 5.6, 4.6)): M.box(((x0 + x1) / 2, F - .02, (z0 + z1) / 2), (abs(x1 - x0) + .1, .07, abs(z1 - z0) + .1), 'bronze')
    # gallery slab with a rounded, lit nose
    y = U; z = np.array([W, .3, .06, -.02, -.02, .05, .3, W]); h = np.array([y - .32, y - .32, y - .29, y - .22, y - .06, y, y, y]); G0 = np.array([[(-W + .05, b, a_), (2.4, b, a_)] for a_, b in zip(z, h)]); M.grid(G0, 'plaster', smooth_=False, mats=lambda i, j: ('wood', 'warm', 'stone', 'bronze', 'stone', 'paving', 'paving')[i], flip=True)
    M.grid(np.array([[(2.4, b, a_) for a_, b in zip(z[:4], h[:4])], [(2.4, b, a_) for a_, b in zip(z[:3:-1], h[:3:-1])]]), 'stone', smooth_=False);
    M.box((2.435, U - .035, 3), (.09, .07, 2.94), 'bronze')   # threshold: closes the joint to the lift deck
    for path in ([(-W + .12, 0.06), (2.34, 0.06), (2.34, 1.36)], [(2.34, 4.64), (2.34, W - .3)]):
        P = np.array([(a_, U, b) for a_, b in path], float); M.tube(P + [0, 1.04, 0], .036, 'bronze', N(q, 8, 6, 4), caps=True)
        for p0, p1 in zip(P[:-1], P[1:]):
            G.grid(np.array([[p0 + [0, .08, 0], p1 + [0, .08, 0]], [p0 + [0, .98, 0], p1 + [0, .98, 0]]]), 'glass'); L = np.linalg.norm(p1 - p0)
            for s in np.linspace(0, 1, max(2, int(round(L / 1.4)) + 1)): p = p0 * (1 - s) + p1 * s; M.box((p[0], U + .52, p[2]), (.045, 1.04, .045), 'bronze') if q < 2 else None
    # lift shaft: four slender posts with rings, glass on the sides no one enters
    top = BEAM - .1
    for x, z_ in ((2.46, 1.46), (5.54, 1.46), (5.54, 4.54), (2.46, 4.54)): M.box((x, (F + top) / 2, z_), (.10, top - F, .10), 'bronze', bevel=.015 if q == 0 else 0)
    for y_ in (top, U + 1.15 + 1.9): [M.box(((a_ + c_) / 2, y_, (b_ + d_) / 2), (abs(c_ - a_) + .1, .10, abs(d_ - b_) + .1), 'bronze') for a_, b_, c_, d_ in ((2.46, 1.46, 5.54, 1.46), (2.46, 4.54, 5.54, 4.54), (2.46, 1.46, 2.46, 4.54), (5.54, 1.46, 5.54, 4.54))]
    for p0, p1 in (((5.54, 1.46), (5.54, 4.54)), ((5.54, 4.54), (2.46, 4.54))): G.grid(np.array([[(p0[0], F + .1, p0[1]), (p1[0], F + .1, p1[1])], [(p0[0], top, p0[1]), (p1[0], top, p1[1])]]), 'glass')
    # pendant pearls at different heights in the high part of the room
    if q < 2:
        for x, z_, y_, r in ((-.6, -2.6, 5.0, .30), (-2.3, -1.7, 5.9, .20), (1.1, -3.7, 6.2, .22), (1.5, -1.6, 5.5, .17), (-2.2, -4.0, 5.4, .18)):
            M.tube(np.array([(x, y_ + r, z_), (x, float(roof_y(x, z_)) - .45, z_)]), .012, 'bronze', 4, caps=False); a_ = np.linspace(-math.pi / 2, math.pi / 2, N(q, 11, 7, 5)); M.revolve([(max(r * math.cos(t), 0), r * math.sin(t)) for t in a_], 'warm', N(q, 22, 12, 8), at=(x, y_, z_)); M.revolve([(r * .55, r * .82), (r * .62, r * .9), (r * .2, r * 1.15), (.03, r * 1.3)], 'bronze', N(q, 18, 10, 8), at=(x, y_, z_))
    # pots beside the door and on the gallery
    if q == 0:
        for x, y_, z_, kind, s in ((-5.1, F, -5.0, 'monstera', .85), (5.0, F, -5.0, 'banana', .55), (5.1, F, .2, 'fern', .9), (-5.2, U, 5.1, 'monstera', .7), (1.7, U, 5.2, 'fern', .8)):
            M.revolve([(.24, 0), (.30, .04), (.40, .42), (.42, .52), (.36, .52), (.34, .44), (0, .44)], 'stone', 20, at=(x, y_, z_), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'soil']); Mesh.plant(kind, x, y_ + .44, z_, s)


def threshold(M, q):
    """Broad stone apron and two urns in front of the door; bronze strip where the leaves slide."""
    M.box((0, .055, -7.0), (4.6, .13, 1.6), 'stone', bevel=.03 if q == 0 else 0, top='paving'); M.box((0, F + .003, -W - .2), (3.24, .01, .12), 'bronze')
    if q < 2:
        for x in (-2.75, 2.75): M.revolve([(.30, 0), (.34, .05), (.24, .12), (.20, .22), (.34, .42), (.46, .66), (.50, .74), (.42, .74), (.38, .66), (0, .66)], 'stone', N(q, 28, 14, 8), at=(x, .0, -6.75), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'stone', 'stone', 'soil'])
    if q == 0:
        for x in (-2.75, 2.75): Mesh.plant('bougain', x, .68, -6.75, .62); Mesh.plant('vine', x, .7, -6.95, .42, math.pi)


def pavilion(M, G, q): threshold(M, q); inside(M, G, q); arcade(M, G, -W, -1, q); arcade(M, G, W, 1, q); sides(M, G, q); ring_beam(M, G, q); balcony(M, G, q); roof(M, G, q)


def door(q):
    """Two leaves of bronze and glass, closed at x 0, that slide 1.5 m behind the piers. Origin on the floor in the door plane."""
    parts = {}
    for name, s in (('left', -1), ('right', 1)):
        M = Mesh(); c = s * .80; M.grid([[(c - .72, .34, 0), (c + .72, .34, 0)], [(c - .72, 2.98, 0), (c + .72, 2.98, 0)]], 'glass'); b = .012 if q == 0 else 0
        for x, y, w, h in ((c - .755, 1.52, .09, 3.0), (c + .755, 1.52, .09, 3.0), (c, 2.975, 1.6, .10), (c, .17, 1.6, .32), (c, 1.12, 1.5, .05)): M.box((x, y, 0), (w, h, .075), 'bronze', bevel=b)
        if q < 2:
            a = np.linspace(-.9, .9, 15); [M.tube(np.stack([c - s * (.62 - .16 * np.cos(a * 1.5)), 1.5 + a, 0 * a + z], -1), .02, 'bronze', 6) for z in (-.075, .075)]
            for r in (.42, .30): t = np.linspace(0, TAU, 33)[:-1]; M.tube(np.stack([c + r * np.cos(t), 2.2 + r * np.sin(t), 0 * t], -1), .014, 'bronze', 5, closed=True, up=(0, 0, 1))
        parts[name] = (M, (0, 0, 0))
    return parts


def lift(q):
    """Platform of the shaft (3 x 3 m) with a light ring, glass guard on two sides and a console. Origin on the floor, centre."""
    M = Mesh(); M.box((0, -.05, 0), (3.02, .10, 3.02), 'stone', bevel=.02 if q == 0 else 0, top='paving'); n = N(q, 56, 28, 14)
    M.revolve([(1.22, .002), (1.16, .006)], 'bronze', n); M.revolve([(1.13, .003), (1.07, .007)], 'aqua', n); M.box((0, -.13, 0), (2.5, .08, 2.5), 'bronze')
    P = np.array([(1.42, 0, -1.42), (1.42, 0, 1.42), (-1.42, 0, 1.42)], float); M.tube(P + [0, 1.04, 0], .034, 'bronze', N(q, 8, 6, 4))
    for p0, p1 in zip(P[:-1], P[1:]):
        M.grid(np.array([[p0 + [0, .08, 0], p1 + [0, .08, 0]], [p0 + [0, .98, 0], p1 + [0, .98, 0]]]), 'glass')
        for s in (0, .5, 1): p = p0 * (1 - s) + p1 * s; M.box((p[0], .52, p[2]), (.045, 1.04, .045), 'bronze')
    M.tube(np.array([(1.05, 0, 1.05), (1.05, .86, 1.05)]), [.09, .055], 'bronze', N(q, 12, 8, 5)); M.revolve([(.0, .84), (.17, .86), (.19, .92), (.10, .98), (0, .985)], 'stone', N(q, 20, 12, 8), at=(1.05, 0, 1.05), mats=['bronze', 'bronze', 'aqua', 'dark']); return {'structure': (M, (0, 0, 0))}


def write(name, obs, q, hide=(), ground=0.0, distance=4):
    for o in hide: o.hide_render = True
    bake_ao([o for o in obs if o not in hide], distance=distance, samples=40, ground=ground)
    for o in hide: o.hide_render = False
    export(obs, f'{OUT}/{name}-lod{q}.glb'); [bpy.data.objects.remove(o) for o in obs]


reset()
for q in (0,) if LOOK else (0, 1, 2):
    M, G = Mesh(), Mesh(); Mesh.plants.clear(); pavilion(M, G, q); obs = [M.build(f'quay-pavilion_{q}'), G.build(f'quay-pavilion_glass_{q}')]; print('PROP quay-pavilion', q, [sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs])
    if q == 0: save_plants(f'{OUT}/quay-pavilion-plants.json')
    if not LOOK: write('quay-pavilion', obs, q, hide=obs[1:])
    for name, make, y in (('pavilion-door', door, F), ('pavilion-lift', lift, F)):
        built = []
        for part, (P, pivot) in make(q).items(): o = P.build(part); o.name = part; built.append(o)
        if LOOK:
            for o in built: o.location = V(np.array((4, F + float(os.environ.get('LIFT', 0)), 3) if name.endswith('lift') else (0, F, -W + .34 - .02)))
        else: write(name, built, q, ground=None, distance=2)
if LOOK: preview(f'{OUT}/pavilion', [('sea', (13, 3.2, 21), (0, 4.6, 0), 30), ('street', (-9, 2.0, -17), (0, 4.4, 0), 27), ('air', (15, 17, 16), (0, 5, 0), 32), ('room', (-4.6, 1.9, -4.9), (3.2, 3.6, 3.5), 17), ('gallery', (-5, 5.9, 4.9), (2.5, 5.0, -3.5), 17), ('pit', (1.0, 1.8, 0.2), (4, .1, 3), 24), ('sill', (.6, 5.8, 3), (3.2, 4.1, 3), 28)], size=(1300, 860), samples=32)
