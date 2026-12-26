"""The visitor's race boat: a low lacquered runabout of the island yard, 8.6 m, bow +x, waterline y = 0, starboard +z.
blender -b -P boat.py -- <out dir> [preview]

Moving nodes for the runtime: `wheel` (turns about WHEEL_AXIS), `throttle` (about z), `drive` (rudder and propellers, about y),
`screws` (about x), `pennant` (about y), `gauges` (dial panel, UV 0..1, drawn by the runtime), `lamp-red`, `lamp-green`,
`lamp-white`, `beam` (navigation lights and search light). Everything else is `structure`."""
import sys, os, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..')); sys.path.insert(0, HERE)
import numpy as np, bpy
from kit import *
from forms import TAU, curve
from furniture import N, lathe
from kit_parts import Kit, make

FONT = os.path.join(HERE, '../../../../ui/fonts/BarlowCondensed-SemiBold.ttf')
STERN, BOW = -4.05, 4.55
KEEL = [(0, (-3.98, -.44)), (.35, (-1.1, -.50)), (.62, (1.35, -.45)), (.80, (2.90, -.16)), (.92, (3.98, .38)), (1, (4.62, .98))]
CHINE = [(0, (-4.00, -.13, 1.02)), (.35, (-1.1, -.10, 1.13)), (.62, (1.35, .03, .98)), (.80, (2.92, .28, .58)), (.92, (4.00, .64, .19)), (1, (4.63, 1.00, .012))]
SHEER = [(0, (-4.30, .60, 1.00)), (.35, (-1.1, .72, 1.20)), (.62, (1.35, .86, 1.13)), (.80, (2.95, .97, .80)), (.92, (4.08, 1.05, .34)), (1, (4.70, 1.08, .014))]
COCKPIT = (-1.95, 1.05, .80, 4.6)                       # x from, x to, half width, squareness
WHEEL = (.42, .79, .36); TILT = math.radians(24)        # steering wheel hub and lean
S_X = [k[1][0] for k in SHEER]


def rows(t): return spline(KEEL, t), spline(CHINE, t), spline(SHEER, t)
def at_x(x):
    """Station of a sheer x."""
    t = np.linspace(0, 1, 400); return np.interp(x, spline(SHEER, t)[:, 0], t)
def deck_y(x, z):
    """Cambered deck: highest on the centre line, fading into the stem."""
    s = spline(SHEER, at_x(np.asarray(x, float))); r = np.clip(np.abs(z) / np.maximum(s[..., 2], .02), 0, 1); return s[..., 1] + np.interp(x, [-4.3, -1.5, 1.2, 4.7], [.05, .06, .09, .015]) * (1 - r ** 2)
def opening(x):
    a, b, w, p = COCKPIT; u = np.clip((np.asarray(x, float) - (a + b) / 2) / ((b - a) / 2), -1, 1); return w * (1 - np.abs(u) ** p) ** (1 / p)
def rim(n):
    a, b, w, p = COCKPIT; k = np.linspace(0, TAU, n, endpoint=False); c, s = np.cos(k), np.sin(k)
    return np.stack([(a + b) / 2 + (b - a) / 2 * np.sign(c) * np.abs(c) ** (2 / p), w * np.sign(s) * np.abs(s) ** (2 / p)], -1)


def topside(t, u):
    """Point on the starboard topside: u = 0 chine .. 1 sheer; tumblehome aft, flare at the bow."""
    _, c, s = rows(t); u = np.asarray(u, float)[..., None]; p = c + (s - c) * u; swell = np.interp(t, [0, .35, .62, .82, .95, 1], [.085, .085, .02, -.085, -.03, 0])
    p[..., 2] += swell * np.sin(u[..., 0] * math.pi); return p


def hull(M, q):
    n = N(q, 72, 30, 12); t = np.concatenate([np.linspace(0, .55, n // 2, endpoint=False), np.linspace(.55, 1, n - n // 2)]); k, c, s = rows(t)
    nb, bands = N(q, 7, 4, 2), []
    # A crimson band sweeps along the side: narrow at the bow, wide at the stern.
    low, high = np.interp(t, [0, .3, .7, 1], [.17, .22, .34, .46]), np.interp(t, [0, .3, .7, 1], [.72, .60, .46, .50])
    steps = N(q, (3, 6, 3), (2, 3, 2), (1, 1, 1))
    for side in (1, -1):
        P, kinds = [], []
        for i in range(nb):
            u = i / nb; b = np.stack([k[:, 0], k[:, 1], 0 * t], -1); w = b + (c - b) * u; w[:, 1] -= .045 * math.sin(u * math.pi) * np.interp(t, [0, .6, 1], [1, .7, 0]); P.append(w); kinds.append('lacquer')
        lip = c + np.stack([0 * t, -.012 * (1 - t), .045 * (1 - t ** 3)], -1); P += [c, lip]; kinds += ['lacquer', 'lacquer']
        for (a, b), m, mat in zip(((0 * t, low), (low, high), (high, 0 * t + 1)), steps, ('white', 'lacquer', 'white')):
            for i in range(m): P.append(topside(t, a + (b - a) * (i + (1 if a is not low or True else 0)) / m)); kinds.append(mat)
        P = np.stack(P, 1) * [1, 1, side]; M.grid(P, 'white', flip=side > 0, mats=lambda i, j: kinds[min(j, len(kinds) - 1)])
        bands.append(P)
        if q < 2:
            for u in (.42, .74):                         # spray rails under the bottom
                m = (t > .10) & (t < .93); b = np.stack([k[:, 0], k[:, 1], 0 * t], -1); w = b + (c - b) * u; w[:, 1] -= .045 * math.sin(u * math.pi) * np.interp(t, [0, .6, 1], [1, .7, 0]) + .008
                M.tube((w * [1, 1, side])[m], .020, 'lacquer', N(q, 5, 3, 3))
            for e in (low, high): M.tube(topside(t, e)[1:-1] * [1, 1, side] + [0, 0, side * .002], .007, 'bronze', N(q, 5, 3, 3))
        M.tube(s * [1, 1, side] + [0, -.012, side * .006], np.interp(t, [0, .8, 1], [.030, .028, .016]), 'bronze', N(q, 8, 5, 3))
    M.tube(np.stack([spline(KEEL, np.linspace(.72, 1, 14))[:, 0] + .008, spline(KEEL, np.linspace(.72, 1, 14))[:, 1], 0 * np.arange(14)], -1), .018, 'bronze', N(q, 6, 4, 3))
    # Transom: closes the two sides, slightly crowned.
    a, b = bands[0][0], bands[1][0]; m = N(q, 9, 5, 3); T = np.array([a + (b - a) * u - [.05 * math.sin(u * math.pi), 0, 0] for u in np.linspace(0, 1, m)])
    top = T[:, -1].copy(); top[:, 1] = [float(deck_y(-4.30, z)) + .002 for z in top[:, 2]]; T = np.concatenate([T, top[:, None]], 1); M.grid(T, 'mahogany'); M.tube(top, .020, 'bronze', N(q, 8, 5, 3))


def deck(M, q):
    a, b, w, p = COCKPIT; ends = lambda c, d, k: c + (d - c) * (1 - np.cos(np.linspace(0, math.pi / 2, k))); m = N(q, 14, 7, 4)
    x = np.unique(np.concatenate([np.linspace(-4.30, a, N(q, 18, 8, 4)), ends(a, a + .7, m), np.linspace(a + .7, b - .7, N(q, 8, 5, 3)), b - ends(0, .7, m)[::-1], np.linspace(b, 4.70, N(q, 34, 16, 7))])); t = at_x(x); s = spline(SHEER, t); inner = np.where((x > a) & (x < b), opening(x), 0)
    v = np.linspace(0, 1, N(q, 12, 7, 4)); D = np.array([[(x[i], 0, inner[i] + (s[i, 2] - inner[i]) * k) for k in v] for i in range(len(x))]); D[..., 1] = deck_y(D[..., 0], D[..., 2])
    for side in (1, -1): P = D * [1, 1, side]; M.grid(P, 'mahogany', flip=side < 0, uv=np.stack([P[..., 2], P[..., 0]], -1))
    if q == 2: return
    # Pale inlay lines along the planks, and the covering board that follows the sheer.
    strip = lambda pts, h: M.grid(np.stack([pts + [0, .0028, -h], pts + [0, .0028, h]], 1), 'maple', flip=False)
    for z in np.arange(1, N(q, 11, 6, 0)) * N(q, .092, .184, 1):
        for side in (1, -1):
            for lo, hi in ((-4.22, 4.4),):
                g = np.linspace(lo, hi, N(q, 260, 90, 0)); ok = (z < spline(SHEER, at_x(g))[:, 2] - .115) & ((g < a) | (g > b) | (z > opening(g) + .075)); start = None
                for i in range(len(g) + 1):
                    if i < len(g) and ok[i]: start = i if start is None else start; continue
                    if start is not None and i - start > 3: xs = np.linspace(g[start], g[i - 1], N(q, 14, 7, 0)); strip(np.stack([xs, deck_y(xs, z), 0 * xs + side * z], -1), .0035)
                    start = None
    g = np.linspace(-4.24, 4.45, N(q, 80, 34, 0)); z = np.maximum(spline(SHEER, at_x(g))[:, 2] - .10, .01)
    for side in (1, -1): strip(np.stack([g, deck_y(g, z), side * z], -1), .0055)


def pad(M, c, size, q, channels=6, mat='hide', lean=0, turn=0, round_=.05):
    """Upholstered cushion with stitched channels; `lean` tips it back about z, seen from the front of the seat."""
    w, h, d = size; a, b = N(q, 13, 7, 4), channels * N(q, 6, 3, 1) + 1; u, v = np.linspace(-1, 1, a), np.linspace(-1, 1, b)
    edge = lambda e: (1 - np.abs(e) ** 6) ** .5; U, W = np.meshgrid(u, v, indexing='ij'); lift = d * (.62 + .38 * edge(U) * edge(W)) - (.014 if q < 2 else 0) * (1 - np.abs(np.sin(W * channels * math.pi / 2)) ** .35) * edge(U)
    top = np.stack([U * h / 2, lift, W * w / 2], -1); rim_ = np.concatenate([top[0], top[1:, -1], top[-1, -2::-1], top[-2:0:-1, 0]]); m = M.mark(); M.grid(top, mat, flip=False)
    M.grid(np.array([rim_ * [1, 0, 1], rim_ * [1.012, .5, 1.012], rim_]), mat, close_u=True, flip=True)
    ca, sa, cb, sb = math.cos(lean), math.sin(lean), math.cos(turn), math.sin(turn)
    def place(p):
        x, y = p[:, 0] * ca - p[:, 1] * sa, p[:, 0] * sa + p[:, 1] * ca; return np.stack([x * cb + p[:, 2] * sb, y, -x * sb + p[:, 2] * cb], -1) + np.array(c, float)
    M.move(m, place)


def cockpit(K, q):
    M = K['structure']; r = rim(N(q, 88, 44, 20)); y = deck_y(r[:, 0], r[:, 1]); mid = (COCKPIT[0] + COCKPIT[1]) / 2; ring = lambda k, h: np.stack([mid + (r[:, 0] - mid) * k, h * np.ones(len(r)), r[:, 1] * k], -1); FLOOR = -.02
    M.grid(np.array([ring(.955, FLOOR), ring(.965, .30), ring(.970, .34), ring(.965, .36), ring(1.0, y - .02)]), 'mahogany', close_u=True, mats=lambda i, j: ('mahogany', 'bronze', 'hide', 'hide')[i])
    M.tube(np.stack([r[:, 0], y + .016, r[:, 1]], -1), .040, 'hide', N(q, 10, 6, 4), closed=True, flat=.8)
    a, b, w, _ = COCKPIT; xs = np.linspace(a + .02, b - .02, N(q, 24, 12, 6)); half = opening(xs) * .955; M.grid(np.array([[(x, FLOOR, -h), (x, FLOOR, h)] for x, h in zip(xs, half)]), 'wood', uv=np.array([[(-h, x), (h, x)] for x, h in zip(xs, half)]))
    if q < 2:
        for z in np.arange(-7, 8) * .1: g = xs[half > abs(z) + .01]; M.grid(np.stack([np.stack([g, 0 * g + FLOOR + .003, 0 * g + z - .004], -1), np.stack([g, 0 * g + FLOOR + .003, 0 * g + z + .004], -1)], 1), 'rubber', flip=False)
    # Dashboard: a mahogany board under a padded brow, dials to starboard, switches in the middle.
    d = np.linspace(-1, 1, N(q, 25, 13, 7)); wide = .70; P = np.array([[(.80 - .05 * (1 - v * v) + dx, h, v * wide) for v in d] for dx, h in ((.03, .28), (.0, .44), (-.075, .70), (-.10, .775), (-.07, .815), (.20, .86))]); M.grid(P, 'mahogany', mats=lambda i, j: ('mahogany', 'mahogany', 'hide', 'hide', 'hide')[i])
    slope = np.array([-.075, .26, 0]); slope /= np.linalg.norm(slope); out = np.array([-slope[1], slope[0], 0]); base = lambda z: .80 - .05 * (1 - (z / wide) ** 2)
    face = lambda z, k: np.array([base(z), .44, z]) + slope * k + out * .006
    G = K['gauges']; z0, z1 = WHEEL[2] - .27, WHEEL[2] + .27; k0, k1 = .045, .215; K.pivot['gauges'] = face(WHEEL[2], (k0 + k1) / 2); quad = [[face(z0, k0), face(z1, k0)], [face(z0, k1), face(z1, k1)]]; G.grid(np.array(quad) + out * .004, 'screen', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], flip=False, smooth_=False)
    def dial(z, k, rad, mat='bronze', tube=.007):
        w = np.linspace(0, TAU, N(q, 36, 18, 9), endpoint=False); c = face(z, k); M.tube(np.array([c + slope * rad * math.sin(e) + np.array([0, 0, rad * math.cos(e)]) + out * .008 for e in w]), tube, mat, N(q, 7, 4, 3), closed=True)
    dial(WHEEL[2], .13, .081); dial(WHEEL[2] - .178, .13, .060); dial(WHEEL[2] + .178, .13, .060)
    if q < 2:
        for i in range(6):
            c = face(-.31 + .058 * i, .085); M.tube([c, c + out * .014], [.013, .011], 'bronze', N(q, 12, 6, 3)); M.tube([c + out * .012, c + out * .040 + slope * (.014 if i % 3 else -.014)], [.005, .007], 'bronze', N(q, 7, 4, 3))
        for z in (-.56, -.42): c = face(z, .13); M.tube([c, c + out * .012], [.040, .036], 'bronze', N(q, 24, 12, 4)); M.tube([c + out * .010, c + out * .013], [.030, .030], 'visor', N(q, 20, 10, 4))
        M.box((.785, .50, -.48), (.012, .006, .40), 'bronze')
    # Steering wheel, throttle, seats.
    H = np.array(WHEEL); axis = np.array([-math.cos(TILT), math.sin(TILT), 0]); up = np.array([math.sin(TILT), math.cos(TILT), 0]); side = np.array([0, 0, 1.]); W = K['wheel']; K.pivot['wheel'] = H; w = np.linspace(0, TAU, N(q, 48, 24, 12), endpoint=False)
    on = lambda e, r_, h=0: H + (up * math.cos(e) + side * math.sin(e)) * r_ + axis * h
    W.tube(np.array([on(e, .190, .030) for e in w]), .0155, 'mahogany', N(q, 10, 6, 4), closed=True); W.tube(np.array([on(e, .176, .034) for e in w]), .0045, 'bronze', N(q, 5, 3, 3), closed=True)
    for e in (0, TAU / 3, 2 * TAU / 3):
        for s in (-1, 1): W.tube(np.array([on(e + s * .22, .030, -.006), on(e + s * .10, .10, .004), on(e + s * .055, .182, .030)]), [.0085, .0065, .0075], 'bronze', N(q, 7, 4, 3))
    W.tube([H - axis * .012, H + axis * .020, H + axis * .030], [.045, .044, .026], 'bronze', N(q, 28, 14, 6)); W.tube([H + axis * .028, H + axis * .034], [.024, .020], 'lacquer', N(q, 20, 10, 5)); M.tube([H - axis * .30, H - axis * .010], [.026, .022], 'bronze', N(q, 12, 7, 4))
    T = K['throttle']; at = np.array([.36, .43, 0.]); K.pivot['throttle'] = at; T.tube([at, at + [-.02, .12, 0], at + [-.015, .205, 0]], [.009, .008, .008], 'bronze', N(q, 8, 5, 3)); T.tube([at + [-.015, .200, 0], at + [-.014, .225, 0], at + [-.013, .250, 0], at + [-.012, .262, 0]], [.014, .024, .022, .008], 'lacquer', N(q, 14, 8, 4))
    M.box((.36, .19, 0), (.74, .42, .20), 'mahogany', bevel=.03 if q < 2 else 0); M.box((.34, .405, 0), (.34, .022, .13), 'bronze', bevel=.006 if q == 0 else 0); M.box((.34, .418, 0), (.24, .006, .014), 'dark')
    for z in (-.40, .40):
        M.box((-.12, .10, z), (.50, .22, .46), 'mahogany', bevel=.04 if q < 2 else 0); pad(M, (-.10, .20, z), (.52, .54, .16), q, 6); pad(M, (-.385, .56, z), (.50, .52, .13), q, 6, lean=math.radians(-79)); M.box((-.46, .53, z), (.05, .54, .50), 'mahogany', bevel=.022 if q < 2 else 0)
        M.tube(curve([(-.44, .76, z - .25), (-.452, .835, z - .20), (-.455, .85, z), (-.452, .835, z + .20), (-.44, .76, z + .25)], N(q, 16, 9, 5)), .014, 'bronze', N(q, 8, 5, 3))
    M.box((-1.42, .10, 0), (.56, .22, 1.30), 'mahogany', bevel=.04 if q < 2 else 0); pad(M, (-1.40, .20, 0), (1.32, .54, .16), q, 13); pad(M, (-1.70, .50, 0), (1.28, .46, .13), q, 13, lean=math.radians(-79))


def screen(M, q):
    """Low wrap-around windscreen in a bronze frame."""
    w = np.linspace(-1, 1, N(q, 33, 17, 9)); a = w * 1.22; X = .42 + 1.02 * np.cos(a) ** .85; Z = 1.00 * np.sin(a) / math.sin(1.22) * .985; foot = np.stack([X, deck_y(X, Z) + .004, Z], -1); high = .13 + .25 * np.cos(w * math.pi / 2) ** .7; lean = np.stack([-.62 * high * np.cos(a), high, .06 * high * np.sin(a)], -1)
    G = np.array([foot + lean * k for k in (0, .5, 1)]); M.grid(G, 'glass', flip=True); M.tube(foot + [0, .008, 0], .016, 'bronze', N(q, 8, 5, 3)); M.tube(foot + lean, .0125, 'bronze', N(q, 8, 5, 3))
    for j in ((len(w) // 2, len(w) // 4, -len(w) // 4) if q < 2 else (len(w) // 2,)): M.tube([foot[j], foot[j] + lean[j]], .010, 'bronze', N(q, 7, 4, 3))


def louvre_hatch(M, q):
    """Engine hatch with eight intake trumpets and louvres."""
    a, b, h = -3.92, -2.22, .115; x = np.linspace(a, b, N(q, 15, 8, 5)); v = np.linspace(-1, 1, N(q, 15, 8, 5)); f = lambda e: (1 - np.abs(e) ** 5) ** .45
    P = np.array([[(X, deck_y(X, .62 * k) + .004 + h * float(f(2 * (X - a) / (b - a) - 1) * f(k)), .62 * k) for k in v] for X in x]); M.grid(P, 'mahogany', uv=np.stack([P[..., 2], P[..., 0]], -1))
    y = lambda X, z: float(deck_y(X, z)) + .004 + h * float(f(2 * (X - a) / (b - a) - 1) * f(z / .62))
    if q < 2:
        for z in (-.30, 0, .30): g = x[1:-1]; L = np.array([(X, y(X, z) + .003, z) for X in g]); M.grid(np.stack([L - [0, 0, .0035], L + [0, 0, .0035]], 1), 'maple', flip=False)
        for s in (-1, 1):
            for i in range(9): X = -3.62 + .115 * i; M.box((X, y(X, s * .47) + .006, s * .465), (.050, .020, .17), 'bronze', bevel=.006 if q == 0 else 0)
        for s in (-1, 1): M.tube([(b - .02, y(b - .03, s * .36) + .014, s * .42), (b - .02, y(b - .03, s * .36) + .014, s * .28)], .010, 'bronze', 6)
    for i in range(4):
        for s in (-1, 1): X = -3.42 + .30 * i; Y = y(X, s * .15) - .02; lathe(M, [(.052, 0), (.050, .10), (.050, .15), (.058, .175), (.082, .200), (.084, .206), (.074, .204), (.047, .17), (.043, .06), (0, .06)], q, 'bronze', (X, Y, s * .15), (26, 13, 7), mats=['bronze'] * 7 + ['dark'] * 2)


def cleat(M, x, z, q, yaw=0):
    y = float(deck_y(x, z)); c, s = math.cos(yaw), math.sin(yaw); p = lambda u, h: (x + u * c, y + h, z - u * s)
    M.tube([p(-.095, .046), p(-.05, .040), p(0, .038), p(.05, .040), p(.095, .046)], [.007, .012, .013, .012, .007], 'bronze', N(q, 8, 5, 3)); [M.tube([p(u, 0), p(u, .040)], [.016, .010], 'bronze', N(q, 8, 5, 3)) for u in (-.032, .032)]


def fittings(K, q):
    M = K['structure']
    for x, z, a in ((3.05, .50, .32), (3.05, -.50, -.32), (-3.98, .80, 0), (-3.98, -.80, 0), (.1, 1.03, 0), (.1, -1.03, 0)): cleat(M, x, z, q, a) if q < 2 else None
    # Bow: lifting ring, light fitting, long centre handle; search light behind it.
    y = float(deck_y(4.28, 0)); M.tube([(4.02, float(deck_y(4.02, 0)), 0), (4.12, float(deck_y(4.12, 0)) + .045, 0), (4.38, y + .075, 0), (4.52, y + .040, 0)], [.020, .034, .036, .010], 'bronze', N(q, 12, 7, 4))
    for name, s in (('lamp-red', -1), ('lamp-green', 1)): L = K[name]; c = np.array([4.33, y + .076, s * .024]); K.pivot[name] = c; L.tube([c + [-.05, 0, 0], c + [-.02, 0, s * .012], c + [.03, 0, s * .012], c + [.055, 0, 0]], [.004, .018, .018, .004], 'warm', N(q, 10, 6, 4))
    x = 2.02; y = float(deck_y(x, 0)); lathe(M, [(.075, 0), (.070, .012), (.026, .030), (.020, .075)], q, 'bronze', (x, y, 0), (24, 12, 6)); c = np.array([x, y + .150, 0]); prof = [(-.150, .004), (-.140, .030), (-.100, .062), (-.02, .082), (.060, .088), (.075, .092), (.082, .086)]
    M.tube([c + [u, 0, 0] for u, _ in prof], [r for _, r in prof], 'bronze', N(q, 26, 13, 7), caps=False); B = K['beam']; K.pivot['beam'] = c + [.070, 0, 0]; B.tube([c + [.062, 0, 0], c + [.074, 0, 0], c + [.082, 0, 0]], [.084, .070, .010], 'warm', N(q, 24, 12, 7))
    if q < 2:
        for s in (-1, 1):                                # two low air scoops on the fore deck, grab rails beside the cockpit
            x0 = 1.66; k = np.linspace(0, 1, N(q, 9, 5, 3)); S = np.array([[(x0 + .30 * e, float(deck_y(x0 + .30 * e, s * .42)) + .002 + (.085 * (1 - (1 - e) ** 2) ** .5) * math.sin(b) ** .8, s * .42 - .085 * math.cos(b)) for b in np.linspace(0, math.pi, N(q, 11, 7, 5))] for e in k]); M.grid(S, 'bronze'); M.grid(S[:, ::-1] * [1, .999, 1], 'dark')
            g = curve([(-.95, 0, 0), (-.93, .052, 0), (-.80, .062, 0), (.20, .062, 0), (.33, .052, 0), (.35, 0, 0)], N(q, 24, 12, 6)); M.tube(np.stack([g[:, 0], deck_y(g[:, 0], .965) + g[:, 1], 0 * g[:, 0] + s * .965], -1), .011, 'bronze', N(q, 8, 5, 3))
            M.tube(np.array([(-4.02, .52, s * .86), (-4.16, .50, s * .88), (-4.36, .47, s * .885)]), .052, 'bronze', N(q, 18, 10, 6)); M.tube(np.array([(-4.352, .4712, s * .885), (-4.365, .4694, s * .885)]), .043, 'dark', N(q, 16, 9, 5))
            M.tube(np.array([(-4.02, .52, s * .72), (-4.16, .50, s * .735), (-4.36, .47, s * .740)]), .052, 'bronze', N(q, 18, 10, 6)); M.tube(np.array([(-4.352, .4712, s * .740), (-4.365, .4694, s * .740)]), .043, 'dark', N(q, 16, 9, 5))
    # Stern light and pennant staff.
    y = float(deck_y(-4.18, 0)); M.tube([(-4.18, y, 0), (-4.20, y + .02, 0), (-4.36, y + .74, 0)], [.024, .012, .008], 'bronze', N(q, 8, 5, 3)); L = K['lamp-white']; c = np.array([-4.367, y + .765, 0]); K.pivot['lamp-white'] = c; lathe(L, [(.004, -.028), (.022, -.016), (.026, .004), (.016, .024), (0, .030)], q, 'warm', c, (14, 8, 5))
    F = K['pennant']; c = np.array([-4.30, y + .50, 0]); K.pivot['pennant'] = c; u = np.linspace(0, 1, N(q, 14, 7, 4)); P = np.array([[c + [-.012 - .56 * e, .17 * (1 - .82 * e) * (v + .15) - .08 * e, .035 * math.sin(e * 7) * e] for v in np.linspace(-1, 1, N(q, 5, 3, 2))] for e in u]); F.grid(P, 'red'); F.grid(P[:, ::-1] + [0, 0, .001], 'red')


def drive(K, q):
    """Two surface drives: leg, skeg rudder and a five-bladed screw each."""
    D = K['drive']; S = K['screws']; K.pivot['drive'] = (-4.02, -.20, 0); K.pivot['screws'] = (-4.50, -.36, 0)
    for z in (-.42, .42):
        D.tube([(-3.98, -.16, z), (-4.20, -.22, z), (-4.42, -.34, z)], [.085, .070, .052], 'bronze', N(q, 16, 9, 5)); D.box((-4.26, -.105, z), (.40, .018, .20), 'bronze', bevel=.006 if q < 2 else 0)
        f = np.array([[(-4.18 - .02 * e - .20 * k + .05 * e, -.30 - .30 * e, z + .012 * math.sin(k * math.pi) * (1 - e) * s) for k in np.linspace(0, 1, N(q, 7, 5, 3))] for e in np.linspace(0, 1, 4) for s in (1,)]); D.grid(f, 'bronze'); D.grid(f[:, ::-1] * [1, 1, 1] - [0, 0, .004], 'bronze')
        S.tube([(-4.40, -.36, z), (-4.52, -.36, z), (-4.60, -.36, z)], [.048, .046, .012], 'steel', N(q, 14, 8, 5))
        for b in range(5):
            a0 = b * TAU / 5; B = np.array([[(-4.46 - .055 * math.sin((k - .5) * 1.7 + .2) * (1 - .2 * e), -.36 + (.045 + .175 * e) * math.cos(a0 + (k - .5) * (.95 - .45 * e) + .5 * e), z + (.045 + .175 * e) * math.sin(a0 + (k - .5) * (.95 - .45 * e) + .5 * e)) for k in np.linspace(0, 1, N(q, 6, 4, 2))] for e in np.linspace(0, 1, N(q, 6, 4, 2))])
            S.grid(B, 'steel'); S.grid(B[:, ::-1] - [.004, 0, 0], 'steel')


def lettering(text, size, res):
    """Small flat faces of a text as (n, 2) points and faces, centred, so that it can follow a curved side."""
    import bmesh
    c = bpy.data.curves.new('t', 'FONT'); c.body = text; c.size = size; c.resolution_u = res; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.space_character = 1.12; c.font = bpy.data.fonts.load(FONT, check_existing=True)
    o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bm = bmesh.new(); bm.from_mesh(me)
    for _ in range(4 if res > 2 else 2): bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > .16 * size], cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free(); P = np.array([v.co[:2] for v in me.vertices]); F = [tuple(f.vertices) for f in me.polygons]; bpy.data.objects.remove(o); return P, F


def stick(M, P, F, place, mat):
    base = M.n; X = np.array([place(u, v) for u, v in P], float); M.v.append(X); M.n += len(X)
    for f in F: M.f.append([base + i for i in f]); M.uv.append([P[i] for i in f]); M.m.append(mat); M.s.append(True)


def side_z(x, y):
    """Half width of the topside at (x, y)."""
    t = np.linspace(0, 1, 160); u = np.linspace(0, 1, 40); best = None; T = float(np.interp(x, spline(SHEER, t)[:, 0] * .5 + spline(CHINE, t)[:, 0] * .5, t)); c = topside(np.array(T), u); return float(np.interp(y, c[:, 1], c[:, 2]))


def markings(M, q):
    if q == 2: return
    # Start number in a white roundel on the band, name across the transom.
    cx, cy, r = -1.55, .345, .215; w = np.linspace(0, TAU, N(q, 48, 24, 0), endpoint=False); disc = np.array([(0, 0)] + [(k * r * math.cos(a), k * r * math.sin(a)) for k in (.25, .5, .75, 1) for a in w]); n = len(w); F = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)] + [(1 + r_ * n + i, 1 + r_ * n + n + i, 1 + r_ * n + n + (i + 1) % n, 1 + r_ * n + (i + 1) % n) for r_ in range(3) for i in range(n)]
    P7, F7 = lettering('7', .42, N(q, 6, 2, 1))
    for s in (1, -1):
        on = lambda h: (lambda u, v: (cx + s * u, cy + v, s * (side_z(cx + s * u, cy + v) + h)))
        stick(M, disc, F, on(.010), 'white'); stick(M, P7, F7, on(.0135), 'lacquer'); W = np.array([on(.010)(r * math.cos(a), r * math.sin(a)) for a in w]); M.tube(W, .006, 'bronze', N(q, 5, 3, 3), closed=True)
    P, F = lettering('MAREA', .34, N(q, 5, 2, 1)); back = lambda v: float(np.interp(v, [-.13, .60], [-4.00, -4.30])); stick(M, P, F, lambda u, v: (back(.27 + v) - .05 * math.cos(u * 1.4) - .006, .27 + v, u), 'bronze')


def boat(K, q):
    M = K['structure']; hull(M, q); deck(M, q); cockpit(K, q); screen(M, q); louvre_hatch(M, q); fittings(K, q); drive(K, q); markings(M, q)


if __name__ == '__main__':
    OUT = sys.argv[sys.argv.index('--') + 1]; make({'race-boat': boat}, OUT, 'preview' in sys.argv, 'boat', ground=lambda n: None, distance=1.2)
