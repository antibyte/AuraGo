"""Furniture and machines that stand in the pavilions, on the sky deck and along the streets. Ids, footprints, part names and clips
are those of the v2 kit, so places, colliders and animation calls stay valid.
blender -b -P rooms.py -- <out dir> [preview]     PROPS=id,id limits the set, FRAME=n picks the preview frame."""
import sys, os, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '..')]
import numpy as np, bpy
from kit import *
from forms import *
from furniture import *
OUT = sys.argv[sys.argv.index('--') + 1]; LOOK = 'preview' in sys.argv
LAND = os.path.join(HERE, '..', '..', '..', '..', 'ui', '3d', 'system-world', 'island', 'height.bin')
from kit_parts import Kit, spin, slide, make, lily, belly, table_top


def console(K, q):
    """Chart desk: a stone pedestal with a sloping bronze instrument face, dials, levers and a sheet of light. Operated from +z."""
    M = K['structure']; b = .02 if q == 0 else 0; o = lambda w, d, y, z: rise(outline(N(q, 40, 20, 12), w, d, 5) + [0, z], y)
    M.grid(np.array([o(.62, .28, 0, 0), o(.64, .30, .06, 0), o(.60, .26, .12, 0), o(.52, .20, .45, -.02), o(.60, .26, .78, -.02), o(.80, .40, .90, 0), o(.83, .43, .93, 0), o(.83, .43, .955, 0), o(.80, .40, .965, 0), o(.02, .02, .965, 0)]), 'stone', close_u=True, mats=lambda i, j: ('bronze', 'stone', 'stone', 'stone', 'stone', 'wood', 'wood', 'wood', 'wood')[i])
    m = M.mark(); M.box((0, 0, 0), (1.40, .05, .52), 'bronze', bevel=b); M.box((0, .027, 0), (1.32, .012, .44), 'dark', bevel=.004 if q == 0 else 0); t = .52
    if q < 2:
        for x, r in ((-.50, .13), (-.22, .10)):
            lathe(M, [(r, .03), (r, .055), (r - .014, .058), (r - .02, .044), (0, .044)], q, 'bronze', (x, 0, .0), (32, 16, 10), ['bronze', 'bronze', 'bronze', 'lime']); M.box((x + r * .25, .05, -r * .2), (r * .85, .006, .010), 'red', yaw=.7); [M.box((x + r * .72 * math.sin(a), .046, r * .72 * math.cos(a)), (.006, .003, .02), 'dark', yaw=a) for a in np.linspace(.8, 5.5, N(q, 11, 6, 2))]
        M.box((.30, .036, .02), (.62, .006, .34), 'dark'); [M.box((.30 - .05 * (i % 3), .042, -.10 + .05 * i), (.52 - .10 * (i % 3), .004, .012), 'aqua' if i % 2 == 0 else 'warm') for i in range(6)]
    M.move(m, lambda v: np.stack([v[:, 0], v[:, 1] * math.cos(t) - v[:, 2] * math.sin(t) + 1.13, v[:, 1] * math.sin(t) + v[:, 2] * math.cos(t) - .03], -1))
    if q < 2: [M.tube(curve([(x, .96, .33), (x, 1.05, .36), (x, 1.12, .34)], 7), .010, 'bronze', 6) for x in (-.62, -.52, .62)]; [pearl(M, (x, 1.13, .335), .022, 2, mm) for x, mm in ((-.62, 'red'), (-.52, 'wood'), (.62, 'wood'))]; M.tube([(-.76, .98, -.36), (-.76, 1.30, -.36), (.76, 1.30, -.36), (.76, .98, -.36)], .013, 'bronze', 6)


def archive_shelf(K, q):
    """Scroll cabinet with glowing memory jars, open to both sides."""
    from interiors_parts import stack
    m = K['structure']; k = m.mark(); stack(m, q, L=2.34, D=.92, H=3.36, seed=7, cells=2); m.move(k, lambda v: np.stack([v[:, 2], v[:, 1], -v[:, 0]], -1))


MODEL = 1.04 / 175   # table metres per metre of land; the table's middle is (0, -28) in the island's world space


def land():
    """Heights of the runtime's own height field at table points (x, z), in table metres above the water."""
    h = np.fromfile(LAND, '<u2').reshape(1024, 1024) / 65535 * 190 - 40
    k = np.exp(-.5 * (np.arange(-14, 15) / 4.6) ** 2); k /= k.sum()   # eased by 3 m, a cell of the model: walls would come out as saw teeth
    for axis in (0, 1): h = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 14, 'edge'), k, 'valid'), axis, h)
    def at(x, z):
        u, v = (np.asarray(x) / MODEL + 320) / .625, (np.asarray(z) / MODEL - 28 + 360) / .625; i, j = np.clip(v.astype(int), 0, 1022), np.clip(u.astype(int), 0, 1022); f, g = v - i, u - j
        return (h[i, j] * (1 - f) * (1 - g) + h[i, j + 1] * (1 - f) * g + h[i + 1, j] * f * (1 - g) + h[i + 1, j + 1] * f * g) * MODEL
    return at


def contours(at, level, R, n):
    """Lines of one height inside the table's circle (marching squares, linked and eased); (points, closed) in the plane."""
    g = np.linspace(-R, R, n); H = at(*np.meshgrid(g, g)) - level; H[H == 0] = 1e-9; links = {}
    edge = lambda i, j, k: ('h', i + (k == 2), j) if k in (0, 2) else ('v', i, j + (k == 1))
    for i, j in np.argwhere((np.sign(H[:-1, :-1]) != np.sign(H[:-1, 1:])) | (np.sign(H[:-1, :-1]) != np.sign(H[1:, :-1])) | (np.sign(H[1:, 1:]) != np.sign(H[:-1, 1:])) | (np.sign(H[1:, 1:]) != np.sign(H[1:, :-1]))):
        c = [H[i, j] > 0, H[i, j + 1] > 0, H[i + 1, j + 1] > 0, H[i + 1, j] > 0]; cut = [k for k in range(4) if c[k] != c[(k + 1) % 4]]
        for a, b in ((0, 1),) if len(cut) == 2 else ((0, 1), (2, 3)): a, b = edge(i, j, cut[a]), edge(i, j, cut[b]); links.setdefault(a, []).append(b); links.setdefault(b, []).append(a)
    def spot(e):
        k, i, j = e; a, b = H[i, j], H[i, j + 1] if k == 'h' else H[i + 1, j]; t = a / (a - b); return (g[j] + (g[1] - g[0]) * t, g[i]) if k == 'h' else (g[j], g[i] + (g[1] - g[0]) * t)
    todo = set(links); out = []
    for start in sorted(todo, key=lambda e: (len(links[e]), e)):   # open lines first, from their ends
        if start not in todo: continue
        line = [start]; todo.discard(start)
        while (step := next((e for e in links[line[-1]] if e in todo), None)): line.append(step); todo.discard(step)
        P = np.array([spot(e) for e in line]); closed = len(line) > 8 and line[0] in links[line[-1]]
        for _ in range(3): Q = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4; P = Q if closed else np.concatenate([P[:1], Q[1:-1], P[-1:]])
        P = P[::2] if len(P) > 12 else P; keep = np.hypot(*P.T) < R * .985
        if len(P) > 5 and keep.all(): out.append((P, closed))
        elif keep.sum() > 5: cuts = np.flatnonzero(np.diff(keep.astype(int))) + 1; out += [(p, False) for p, k in zip(np.split(P, cuts), np.split(keep, cuts)) if k[0] and len(p) > 5]
    return out


def hologram(K, q):
    """Round chart table with a carved model of the island under a slowly turning ring of light (part `display`): limestone
    relief, inlaid bronze contour lines, a glowing shore, pin-head trees and the city as needles of light."""
    M = K['structure']; lathe(M, [(.62, 0), (.66, .05), (.60, .10), (.40, .22), (.30, .46), (.40, .66), (.88, .78), (1.16, .84), (1.24, .87), (1.26, .91), (1.23, .945), (1.12, .95), (1.10, .915), (0, .915)], q, 'stone', n=(72, 36, 18), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'wood', 'wood', 'bronze', 'bronze', 'bronze', 'bronze', 'water']); ring(M, .775, .88, .012, 'warm', q, n=(64, 32, 16))
    m = M.mark(); at, R, tall = land(), 1.04, 1.15; up = lambda x, z: .915 + np.maximum(at(x, z), -.004) * tall
    r = np.linspace(0, R, N(q, 64, 26, 10))[:, None]; w = np.linspace(0, TAU, N(q, 168, 64, 26), endpoint=False); X, Z = r * np.sin(w), r * np.cos(w); Y = at(X, Z)
    M.grid(np.stack([X, .915 + np.maximum(Y, -.004) * tall - np.where(Y > 0, 0, .004), Z], -1)[::-1], 'lime', close_u=True)
    rim = lambda y, k=1.0: np.stack([X[-1] * k, y, Z[-1] * k], -1); top = .915 + np.maximum(Y[-1], -.004) * tall - .0002; M.grid(np.array([rim(0 * top + .905), rim(np.maximum(top, .905))]), 'stone', close_u=True)   # the cut through the mountain
    if q < 2:
        for k in range(N(q, 12, 5, 0)):
            level = k * 12 * MODEL * (1 if q == 0 else 2.4)
            on = Y[-1] > level + .004; gap = np.flatnonzero(~on)
            if k and on.any() and len(gap):   # its beds, at the heights of the contour lines
                order = np.roll(np.arange(len(w)), -gap[0]); [M.tube(rim(0 * top + .915 + level * tall, 1.001)[r], .0022, 'bronze', N(q, 5, 4, 3)) for r in np.split(order, np.flatnonzero(np.diff(on[order].astype(int))) + 1) if on[r[0]] and len(r) > 2]
            for P, closed in contours(at, level + .0012, R, N(q, 230, 110, 0)): M.tube(np.stack([P[:, 0], up(*P.T) + .0008, P[:, 1]], -1), .0042 if k == 0 else .0022, 'bronze' if k else 'aqua', N(q, 5, 4, 3), closed=closed, caps=not closed)
        for x, z, t in ((0, -12, .23), (-43, -10, .06), (-37, -53, .06), (35, -10, .10), (51, -10, .12), (43, 36, .03), (-43, 36, .05), (0, 36, .07)): x, z = x * MODEL, (z + 28) * MODEL; y = float(up(x, z)); M.tube([(x, y - .01, z), (x, y + .03 + t, z)], [.010, .003], 'warm', 6); M.revolve([(.020, y - .01), (.018, y + .006), (0, y + .007)], 'bronze', N(q, 14, 8, 5), at=(x, 0, z))
    if q == 0:   # pin-head trees on the gentle green slopes, none in the town
        rnd = np.random.default_rng(11); x, z = rnd.uniform(-R, R, (2, 5200)); e = .008; slope = np.hypot(at(x + e, z) - at(x - e, z), at(x, z + e) - at(x, z - e)) / (2 * e); h = at(x, z) / MODEL; wood = np.sin(x * 11 + 1.3) + np.sin(z * 13 + x * 5) + np.sin((x - z) * 7)
        town = (np.abs(x / MODEL) < 92) & (z / MODEL - 28 > -72) & (z / MODEL - 28 < 84); ok = (np.hypot(x, z) < R * .95) & (h > 4) & (slope < .62) & ~town & (wood > .1)
        for a, b in list(zip(x[ok], z[ok]))[:300]: s = rnd.uniform(.007, .013); M.revolve([(0, -s * .3), (s, s * .5), (s * .75, s * 1.25), (0, s * 1.65)], 'leaf', 6, at=(a, float(up(a, b)), b), a0=a * 9, a1=a * 9 + TAU)
    M.move(m, lambda v: v * [-1, 1, -1])   # whoever comes in by the door looks over the harbour to the mountain
    D = K['display']; w = np.linspace(0, TAU, N(q, 96, 48, 24), endpoint=False)
    for r, y_, t, mm in ((1.078, 1.30, .012, 'aqua'), (.80, 1.90, .008, 'warm')): D.tube(np.stack([r * np.sin(w), 0 * w + y_, r * np.cos(w)], -1), t, mm, N(q, 6, 5, 4), closed=True); [pearl(D, (r * math.sin(a), y_, r * math.cos(a)), .030, max(q, 1), mm) for a in np.arange(3) * TAU / 3 + r]
    if q < 2: [D.box((1.078 * math.sin(a), 1.30, 1.078 * math.cos(a)), (.006, .06 if i % 4 == 0 else .03, .012), 'aqua', yaw=a) for i, a in enumerate(np.linspace(0, TAU, N(q, 48, 24, 0), endpoint=False))]
    spin(K, 'display', 'operate', 'y', 1)


def cargo(K, q):
    """Freight on a slatted pallet: a strapped trunk, a crate and two wrapped parcels."""
    from interiors_parts import trunk, parcel
    M = K['structure']; b = .010 if q == 0 else 0
    for i in range(N(q, 7, 7, 1)): n = N(q, 7, 7, 1); M.box((-.86 + (i + .5) * 1.72 / n, .115, 0), (1.72 / n * (.86 if n > 1 else 1), .03, 1.26), 'wood', bevel=b)
    [M.box((0, .05, z), (1.72, .10, .10), 'wood', bevel=b) for z in (-.55, 0, .55)]; put(M, (-.30, .13, -.02), 0, trunk, q, (1.05, .56, .92)); put(M, (-.36, .69, -.06), .10, trunk, q, (.82, .36, .62), 'terracotta')
    c = np.array([.54, .13, .04]); M.box(c + [0, .30, 0], (.56, .60, .86), 'wood', bevel=b)
    if q < 2: [M.box(c + [0, y, 0], (.60, .055, .90), 'wood', bevel=b) for y in (.05, .30, .55)]; [M.box(c + [sx * .285, .30, sz * .435], (.05, .61, .05), 'bronze', bevel=b) for sx in (-1, 1) for sz in (-1, 1)]
    put(M, (.50, .13 + .60 + .12, .0), -.15, parcel, (.42, .24, .50), q, 'linen')


def charger(K, q):
    """Slender charging lily for machines: stone foot, bronze stem, bell of light."""
    M = K['structure']; lathe(M, [(.24, 0), (.24, .05), (.20, .08), (.16, .30), (.12, .34)], q, 'stone', n=(32, 18, 10), mats=['bronze', 'stone', 'stone', 'stone']); s = curve([(0, .3, 0), (-.03, 1.0, 0), (.02, 1.8, 0), (.22, 2.26, 0), (.42, 2.24, 0), (.48, 2.02, 0)], N(q, 22, 12, 7)); M.tube(s, np.linspace(.050, .022, len(s)), 'bronze', N(q, 10, 7, 5)); lily(M, (.48, 1.86, 0), .16, q)
    if q < 2: M.box((.0, 1.12, .055), (.13, .22, .05), 'white', bevel=.016 if q == 0 else 0); M.box((0, 1.15, .082), (.08, .10, .004), 'aqua'); M.tube(curve([(.03, 1.02, .07), (.16, .62, .16), (.24, .72, .12), (.10, 1.24, .09)], 18), .012, 'rubber', 6)


def telescope(K, q):
    """Brass viewer on a turned column; `tube` swivels about its trunnions at eye height 2.05 m and looks along +z."""
    M = K['structure']; lathe(M, [(.34, 0), (.35, .04), (.29, .09), (.20, .16), (.12, .30), (.085, .70), (.075, 1.30), (.10, 1.40), (.13, 1.46), (.10, 1.54), (.05, 1.58)], q, 'stone', n=(40, 20, 12), mats=['bronze', 'stone', 'stone', 'stone', 'stone', 'stone', 'bronze', 'bronze', 'bronze', 'bronze'])
    for s in (-1, 1): M.tube(curve([(0, 1.55, 0), (s * .13, 1.66, 0), (s * .185, 1.86, 0), (s * .175, 2.05, 0)], N(q, 14, 8, 5)), .022, 'bronze', N(q, 8, 6, 4))
    T = K['tube']; K.pivot['tube'] = (0, 2.05, 0); prof = [(.058, -.52), (.062, -.50), (.050, -.44), (.050, -.30), (.066, -.29), (.068, -.24), (.066, -.22), (.092, -.21), (.095, -.17), (.092, -.15), (.098, .30), (.112, .33), (.128, .55), (.140, .58), (.140, .62), (.120, .63), (.116, .58), (0, .57)]
    m = T.mark(); T.revolve(prof, 'bronze', N(q, 32, 18, 10), mats=['bronze'] * 9 + ['leather', 'bronze', 'bronze', 'bronze', 'bronze', 'bronze', 'dark', 'glass']); T.revolve([(0, -.515), (.050, -.515)], 'dark', N(q, 20, 12, 8), flip=True); T.move(m, lambda v: np.stack([v[:, 0], -v[:, 2] + 2.05, v[:, 1]], -1)); T.tube([(-.175, 2.05, 0), (.175, 2.05, 0)], .026, 'bronze', N(q, 12, 8, 5))
    if q < 2: T.tube([(.0, 2.17, -.18), (.0, 2.17, .16)], .018, 'bronze', 8); [T.box((0, 2.14, z), (.02, .06, .02), 'bronze') for z in (-.12, .10)]


def cooler(K, q):
    """Copper heat exchanger of the foundry: finned drum on a stone base, a bell of louvres and a fan on top."""
    M = K['structure']; lathe(M, [(1.18, 0), (1.22, .06), (1.16, .12), (1.16, .30), (1.08, .36), (.98, .36)], q, 'stone', n=(56, 28, 14), mats=['bronze', 'stone', 'stone', 'stone', 'stone']); lathe(M, [(.98, .36), (1.04, .60), (1.04, 2.10), (.96, 2.34), (.98, 2.42), (1.10, 2.62), (1.12, 2.90), (1.06, 2.92), (1.02, 2.66), (.5, 2.60), (0, 2.6)], q, 'copper', n=(56, 28, 14), mats=['copper'] * 6 + ['bronze', 'dark', 'dark', 'dark'])
    if q < 2:
        for i in range(N(q, 44, 22, 0)): a = i * TAU / N(q, 44, 22, 1); s, c = math.sin(a), math.cos(a); M.box((1.09 * s, 1.35, 1.09 * c), (.018, 1.46, .13), 'copper', yaw=a)
        for y in (.70, 1.35, 2.0): ring(M, y, 1.16, .028, 'bronze', q, n=(56, 28, 14))
        for s in (-1, 1): M.tube(curve([(s * 1.05, .75, .35), (s * 1.36, .75, .35), (s * 1.40, .45, .35), (s * 1.40, 0, .35)], N(q, 16, 9, 5)), .075, 'copper', N(q, 12, 8, 5)); lathe(M, [(.12, 0), (.12, .05), (.09, .07)], q, 'bronze', (s * 1.40, 0, .35), (18, 10, 6))
        for r in (.36, .66, .94): ring(M, 2.96, r, .012, 'bronze', q)
        for i in range(8): a = i * TAU / 8; M.tube([(.1 * math.sin(a), 2.96, .1 * math.cos(a)), (1.10 * math.sin(a), 2.94, 1.10 * math.cos(a))], .012, 'bronze', 5)
    V_ = K['fan']; K.pivot['fan'] = (0, 2.78, 0); lathe(V_, [(.14, 2.70), (.16, 2.76), (.10, 2.86), (0, 2.88)], q, 'bronze', n=(20, 12, 8))
    for i in range(7): a = i * TAU / 7; t = np.linspace(0, 1, N(q, 9, 5, 3)); r = .13 + .83 * t; b = a + .5 * t; w = .15 + .10 * t; V_.grid(np.array([np.stack([r * np.sin(b + e * w / r), 2.78 + e * (.075 - .03 * t), r * np.cos(b + e * w / r)], -1) for e in (-1, 0, 1)]), 'bronze'); V_.grid(np.array([np.stack([r * np.sin(b + e * w / r), 2.778 + e * (.075 - .03 * t), r * np.cos(b + e * w / r)], -1) for e in (-1, 0, 1)]), 'bronze', flip=True)
    spin(K, 'fan', 'operate', 'y', 1)


def hover_pack(K, q):
    """Dock with a hover pack: a sculpted stand, two ducted fans on a leather harness. `pack` leaves the dock with its parts."""
    k = K['kiosk']; o = lambda w, d, y, z: rise(outline(N(q, 36, 18, 10), w, d, 4) + [0, z], y); k.grid(np.array([o(.50, .34, 0, 0), o(.52, .36, .05, 0), o(.44, .28, .10, -.02), o(.20, .10, .34, -.12), o(.13, .07, 1.0, -.20), o(.17, .07, 1.7, -.22), o(.30, .075, 1.98, -.20), o(.30, .07, 2.04, -.20), o(.02, .01, 2.05, -.20)]), 'white', close_u=True, mats=lambda i, j: ('bronze', 'stone', 'stone', 'white', 'white', 'white', 'bronze', 'white')[i])
    s = K['structure']; [s.tube(curve([(x, 1.50, -.20), (x, 1.44, -.06), (x, 1.50, .06)], 8), .016, 'bronze', 6) for x in (-.13, .13)]; ring(s, .102, .60, .014, 'aqua', q, (0, 1.0), (56, 28, 14)); t = K['trim']; t.box((0, 1.90, -.118), (.34, .10, .01), 'dark'); [t.box((-.08 + .08 * i, 1.90, -.111), (.05, .012, .004), 'aqua') for i in range(3)]
    p = K['pack']; P0 = (0, 1.42, -.06); K.pivot['pack'] = P0; pillow(p, (0, 1.42, .05), (.34, .52, .17), 'white', q, e=3, seam=False); p.box((0, 1.42, .13), (.10, .34, .02), 'bronze', bevel=.006 if q == 0 else 0); [p.tube([(x * .12, 1.52, .03), (x * .20, 1.46, -.03)], .022, 'bronze', 7) for x in (-1, 1)]
    c = K['charge']; K.pivot['charge'] = (0, 1.70, -.03); K.parent['charge'] = 'pack'; pearl(c, (0, 1.70, .06), .034, q, 'aqua')
    for x, n in ((-1, 'fan_l'), (1, 'fan_r')):
        X = x * .34; w = np.linspace(0, TAU, N(q, 40, 20, 12), endpoint=False); f = lambda r, y: np.stack([X + r * np.sin(w), 0 * w + y, -.05 + r * np.cos(w)], -1); p.grid(np.array([f(.185, 1.36), f(.205, 1.35), f(.215, 1.42), f(.200, 1.50), f(.180, 1.51), f(.172, 1.44)]), 'bronze', close_u=True, close_v=True); F_ = K[n]; K.pivot[n] = (X, 1.42, -.05); K.parent[n] = 'pack'; lathe(F_, [(.028, 1.39), (.034, 1.42), (0, 1.47)], q, 'bronze', (X, 0, -.05), (14, 9, 6))
        for i in range(5): a = i * TAU / 5; t_ = np.linspace(0, 1, 5); r = .03 + .135 * t_; F_.grid(np.array([np.stack([X + r * np.sin(a + e * .35), 1.42 + 0 * r + e * .014, -.05 + r * np.cos(a + e * .35)], -1) for e in (-1, 1)]), 'dark'); F_.grid(np.array([np.stack([X + r * np.sin(a + e * .35), 1.419 + 0 * r + e * .014, -.05 + r * np.cos(a + e * .35)], -1) for e in (-1, 1)]), 'dark', flip=True)
        spin(K, n, 'idle', 'y', 6 * x)
    S = K['straps']; K.parent['straps'] = 'pack'; K.pivot['straps'] = P0; [S.tube(curve([(x * .11, 1.64, .12), (x * .13, 1.70, .20), (x * .14, 1.46, .27), (x * .12, 1.22, .16)], N(q, 14, 8, 5)), .016, 'leather', N(q, 7, 5, 4), flat=.5) for x in (-1, 1)]


def service_cart(K, q):
    """Market cart of the island: a tram-bodied kiosk on spoked wheels under a scalloped awning; two shutters slide open."""
    M = K['structure']; b = .03 if q == 0 else 0; o = lambda w, d, y: rise(outline(N(q, 48, 24, 14), w, d, 5), y); M.grid(np.array([o(1.10, .74, .42), o(1.22, .84, .50), o(1.26, .88, 1.05), o(1.22, .84, 1.12), o(1.34, .98, 1.14), o(1.34, .98, 1.19), o(1.20, .84, 1.20), o(1.18, .82, .6)]), 'white', close_u=True, mats=lambda i, j: ('bronze', 'white', 'white', 'wood', 'wood', 'wood', 'lime')[i]); M.grid(np.array([o(1.10, .74, .42), o(.02, .02, .42)])[::-1], 'wood', close_u=True)
    ring_ = lambda y, w, d, t, m: M.tube(o(w, d, y), t, m, N(q, 7, 5, 4), closed=True); ring_(.62, 1.245, .865, .014, 'bronze'); ring_(.98, 1.27, .89, .014, 'bronze')
    for sx in (-1, 1):
        for sz in (-1, 1): M.tube([(sx * 1.10, 1.18, sz * .74), (sx * 1.10, 2.42, sz * .74)], .028, 'bronze', N(q, 10, 7, 5))
        for z in (-.80, .80):  # spoked wheels
            c = np.array([sx * .72, .38, z * 1.12]); w = np.linspace(0, TAU, N(q, 40, 20, 12), endpoint=False); M.tube(c + np.stack([.36 * np.cos(w), .36 * np.sin(w), 0 * w], -1), .026, 'bronze', N(q, 8, 6, 4), closed=True, up=(0, 0, 1)); M.tube(c + np.stack([.383 * np.cos(w), .383 * np.sin(w), 0 * w], -1), .012, 'rubber', 5, closed=True, up=(0, 0, 1)); [M.tube([c, c + [.35 * math.cos(a), .35 * math.sin(a), 0]], .011, 'wood', 5) for a in np.arange(N(q, 12, 8, 4)) * TAU / N(q, 12, 8, 4)]; M.tube([c - [0, 0, .07], c + [0, 0, .07]], .055, 'bronze', N(q, 14, 9, 6))
    n = N(q, 96, 48, 24); a = np.linspace(0, TAU, n, endpoint=False); T = np.linspace(0, 1, N(q, 8, 5, 3)); sc = np.abs(np.sin(a * 7)); base = outline(n, 1, 1, 5); G = np.array([np.stack([base[:, 0] * (.05 + 1.40 * t), 3.02 - .46 * t ** 1.6 - .02 * t * sc, base[:, 1] * (.05 + 1.02 * t)], -1) for t in T]); stripe = lambda i, j: 'fabric' if (j * 14 // n) % 2 else 'terracotta'
    M.grid(G[::-1], 'fabric', close_u=True, mats=stripe); M.grid(np.concatenate([G - [0, .014, 0], [G[-1] - np.stack([0 * a, .14 + .06 * sc, 0 * a], -1)]]), 'fabric', close_u=True, mats=stripe); M.grid(np.array([G[-1] - np.stack([0 * a, .14 + .06 * sc, 0 * a], -1), G[-1]])[:, :] * [1.004, 1, 1.004], 'fabric', close_u=True, mats=stripe); pearl(M, (0, 3.10, 0), .085, q, 'bronze')
    if q < 2:
        for i, (x, k, m) in enumerate(((-.85, 'amphora', 'terracotta'), (-.55, 'jar', 'aqua'), (-.25, 'jar', 'warm'), (.10, 'amphora', 'lime'), (.45, 'jar', 'terracotta'), (.80, 'amphora', 'bronze'))): lathe(M, [(.05, 1.20), (.09, 1.26), (.095, 1.36), (.05, 1.45), (.055, 1.48)], q, m, (x, 0, .30 - .1 * (i % 2)), (18, 10, 6))
        for x in (-.7, 0, .7): M.tube([(x, 2.80, .55), (x, 2.36, .55)], .006, 'bronze', 4); pearl(M, (x, 2.30, .55), .07, q)
    for s, n_ in ((-1, 'door_l'), (1, 'door_r')):
        D = K[n_]; K.pivot[n_] = (s * .58, 1.78, -.72)
        for i in range(N(q, 11, 6, 1)): m = N(q, 11, 6, 1); D.box((s * .58, 1.24 + (i + .5) * 1.08 / m, -.74), (1.08, 1.08 / m * (.9 if m > 1 else 1), .025), 'wood', bevel=.006 if q == 0 else 0)
        [D.box((s * .58 + e * .54, 1.78, -.74), (.05, 1.14, .045), 'bronze') for e in (-1, 1)]; slide(K, n_, 'open', (s * .92, 0, 0))


SET = {'console': console, 'archive-shelf': archive_shelf, 'hologram': hologram, 'cargo': cargo, 'charger': charger, 'telescope': telescope, 'cooler': cooler, 'hover-pack': hover_pack, 'service-cart': service_cart}
make(SET, OUT, LOOK, 'rooms')
