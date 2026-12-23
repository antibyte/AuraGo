"""Room furniture of the island: upholstery, fluted counters, lamps, tables, screens, slatted ceilings and inlaid floors.

Every builder draws around the plan origin with its front towards +z and its feet on y 0; `put` sets it into a room.
`q` is the level of detail (0 near, 1 medium, 2 far)."""
import math
import numpy as np
from kit import Mesh, MATS
from forms import TAU, outline, normals2, rise, curve

MATS.setdefault('terracotta', ((.52, .20, .085), .7, 0, 0)); MATS.setdefault('leather', ((.30, .13, .055), .6, 0, 0))
N = lambda q, a, b, c: (a, b, c)[q]


def put(M, at, yaw, fn, *a, **k):
    m = M.mark(); fn(M, *a, **k); c, s = math.cos(yaw), math.sin(yaw); at = np.array(at, float)
    M.move(m, lambda v: np.stack([v[:, 0] * c + v[:, 2] * s, v[:, 1], -v[:, 0] * s + v[:, 2] * c], -1) + at)


def lathe(M, prof, q, mat='stone', at=(0, 0, 0), n=(40, 20, 10), mats=None): M.revolve(prof, mat, N(q, *n), at=at, mats=mats)
def ring(M, y, r, t, mat, q, at=(0, 0), n=(48, 24, 12)): w = np.linspace(0, TAU, N(q, *n), endpoint=False); M.tube(np.stack([at[0] + r * np.sin(w), 0 * w + y, at[1] + r * np.cos(w)], -1), t, mat, N(q, 8, 5, 4), closed=True)
def pearl(M, c, r, q, mat='warm'): a = np.linspace(-math.pi / 2, math.pi / 2, N(q, 12, 8, 5)); lathe(M, [(max(r * math.cos(t), 0), r * math.sin(t)) for t in a], q, mat, c, (22, 12, 7))


def pillow(M, c, s, mat, q, e=3.4, puff=.0, yaw=0, tilt=0, seam=True):
    """Upholstered block: a superellipsoid with a crowned top and a piped seam. `tilt` leans it back (about x)."""
    n, k = N(q, 36, 20, 12), N(q, 13, 8, 5); a = np.linspace(-math.pi / 2, math.pi / 2, k); o = outline(n, s[0] / 2, s[2] / 2, 5.5); f = lambda t: np.sign(np.sin(t)) * np.abs(np.sin(t)) ** (2 / e); g = lambda t: np.abs(np.cos(t)) ** (2 / e)
    rows = []
    for t in a:
        r = o * max(g(t), .0); d = np.hypot(r[:, 0] / (s[0] / 2), r[:, 1] / (s[2] / 2)); rows.append(rise(r, f(t) * s[1] / 2 + (puff * (1 - np.clip(d, 0, 1) ** 2) if t > 0 else 0)))
    P = np.array(rows); ct, st = math.cos(tilt), math.sin(tilt); cy, sy = math.cos(yaw), math.sin(yaw)
    def turn(v): x, y, z = v[..., 0], v[..., 1] * ct + v[..., 2] * st, -v[..., 1] * st + v[..., 2] * ct; return np.stack([x * cy + z * sy, y, -x * sy + z * cy], -1) + np.array(c, float)
    M.grid(turn(P), mat, close_u=True)
    if seam and q == 0:
        for h in (.30, -.34): M.tube(turn(rows[int(np.argmin(np.abs(f(a) - 2 * h)))]), .008, mat, 5, closed=True)  # on a row of the cushion's own mesh


def sofa(M, L, D, q, mat='linen', accent=('terracotta', 'leather'), arms=True, seats=None):
    """Deep lounge sofa on a timber plinth with bronze feet."""
    b = .014 if q == 0 else 0; M.box((0, .16, 0), (L - .06, .09, D - .08), 'wood', bevel=b); M.box((0, .10, 0), (L - .3, .05, D - .3), 'bronze')
    if q < 2: [M.tube([(sx * (L / 2 - .16), .13, sz * (D / 2 - .15)), (sx * (L / 2 - .10), 0, sz * (D / 2 - .09))], [.028, .016], 'bronze', 8) for sx in (-1, 1) for sz in (-1, 1)]
    w = L - (.44 if arms else .04); k = seats or max(1, round(w / .85)); d = D - .26
    for i in range(k): x = -w / 2 + (i + .5) * w / k; pillow(M, (x, .345, .12), (w / k - .012, .25, d), mat, q, puff=.045); pillow(M, (x, .66, -D / 2 + .20), (w / k - .012, .52, .24), mat, q, e=3, tilt=.18)
    pillow(M, (0, .42, -D / 2 + .09), (L - .04, .60, .17), mat, q, e=5, seam=False)
    if arms: [pillow(M, (s * (L / 2 - .12), .40, .02), (.22, .44, D - .06), mat, q, e=4) for s in (-1, 1)]
    if q < 2:
        for i, m in enumerate(accent): s = (-1) ** i; pillow(M, (s * (w / 2 - .24), .66, -D / 2 + .42), (.42, .40, .15), m, q, e=2.4, yaw=-s * .35, tilt=.32)


def armchair(M, q, mat='leather', D=.80):
    """Shell chair: a bent timber shell with a loose seat and headroll."""
    w = np.linspace(-2.15, 2.15, N(q, 25, 13, 7)); t = np.linspace(0, 1, N(q, 8, 5, 3)); R = D / 2; H = .30 + .56 * np.cos(w / 2.15 * 1.45) ** .8
    P = np.array([np.stack([np.sin(w) * R * (.80 + .20 * k ** .6), .22 + H * k, -np.cos(w) * R * (.80 + .20 * k ** .6)], -1) for k in t]); n = np.stack([np.sin(w), 0 * w, -np.cos(w)], -1)
    M.shell(P, np.broadcast_to(n, P.shape), .045, 'wood', inner=mat, rim='wood', round_=N(q, 3, 2, 1)); pillow(M, (0, .345, .02), (D - .16, .22, D - .14), mat, q, puff=.05); pillow(M, (0, .60, -.24), (D - .30, .34, .16), mat, q, e=2.6, tilt=.26)
    lathe(M, [(.27, 0), (.26, .02), (.05, .05), (.035, .22), (.12, .245)], q, 'bronze', n=(24, 14, 8))


def table(M, r, h, q, top='stone', leg='bronze'):
    lathe(M, [(r * .52, 0), (r * .50, .018), (r * .14, .04), (.04, .12), (.035, h * .55), (.10, h - .06), (r * .55, h - .04)], q, leg, n=(28, 16, 9)); lathe(M, [(0, h - .04), (r - .035, h - .04), (r, h - .025), (r, h - .012), (r - .02, h), (0, h)], q, top, n=(44, 22, 12)); ring(M, h - .02, r + .002, .007, 'bronze', q)
    if q == 0: [M.box((.02 * i, h + .012 + .022 * i, -.05), (.24 - .02 * i, .02, .17), ('leather', 'white', 'terracotta')[i], yaw=.3 + .25 * i, bevel=.004) for i in range(3)]


def floor_lamp(M, q, h=1.75):
    lathe(M, [(.17, 0), (.165, .02), (.03, .035), (.014, .10)], q, 'stone', n=(24, 12, 8), mats=['bronze', 'stone', 'bronze']); s = curve([(0, .05, 0), (.02, h * .5, 0), (.10, h * .92, 0), (.30, h, 0), (.42, h - .12, 0)], N(q, 20, 10, 6)); M.tube(s, .012, 'bronze', 6)
    lathe(M, [(.20, -.10), (.17, -.02), (.10, .06), (.03, .10)], q, 'lime', (.42, h - .20, 0), (28, 14, 8)); pearl(M, (.42, h - .27, 0), .085, q)


def pendants(M, y, spots, q, r=.13):
    """Cluster of glass pearls on thin rods from the ceiling at `y`: spots = [(x, z, drop)]."""
    for x, z, d in spots:
        M.tube([(x, y, z), (x, y - d + r, z)], .007, 'bronze', 4); lathe(M, [(.05, y - .03), (.06, y)], q, 'bronze', (x, 0, z), (14, 8, 6)); pearl(M, (x, y - d, z), r, q); lathe(M, [(r * .72, y - d + r * .66), (r * .46, y - d + r * .98), (.02, y - d + r * 1.35)], q, 'bronze', (x, 0, z), (18, 10, 6))


def counter(M, path, q, h=1.10, depth=.72, front=1, closed=False, top='stone', glow='warm', back=False):
    """Reception counter along a plan polyline [(x, z)]: fluted timber front, stone top, bronze plinth, light under the lip.
    The visitor's side lies to the left of the path when front = 1; `back` flutes the other side too."""
    p = np.asarray(path, float); T = np.gradient(p, axis=0) if not closed else np.roll(p, -1, 0) - np.roll(p, 1, 0); T /= np.linalg.norm(T, axis=1, keepdims=True); n = np.stack([T[:, 1], -T[:, 0]], -1) * front; f = depth / 2
    r = lambda d, y: rise(p + n * d, y); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    prof = [(f - .10, 0), (f - .10, .10), (f - .05, .12), (f - .05, h - .16), (f - .12, h - .14), (f - .12, h - .06), (f + .02, h - .055), (f + .035, h - .035), (f + .02, h), (-f, h), (-f - .01, h - .03), (-f, h - .06), (-f + .04, h - .06), (-f + .04, .06), (-f + .10, 0)]
    mats = ['bronze', 'bronze', 'dark', glow, glow, top, top, top, top, top, top, 'dark' if back else 'wood', 'dark' if back else 'wood', 'bronze', 'dark']; P = np.array([r(d, y) for d, y in prof]); M.grid(P[::-1] if front > 0 else P, 'wood', close_u=closed, close_v=True, mats=(lambda i, j: mats[i]) if front < 0 else (lambda i, j: mats[(len(prof) - 2 - i) % len(prof)]), smooth_=False)
    if not closed:
        for j, e in ((0, -1), (-1, 1)):  # timber cheek under the slab, and the slab's own end
            t = np.array([T[j][0], 0, T[j][1]]) * e; c = p[j]; ang = math.atan2(n[j][0], n[j][1]); mid = c + n[j] * -.012; b = .012 if q == 0 else 0
            M.box(np.array([mid[0], (h - .055) / 2, mid[1]]) + t * .022, (.052, h - .055, depth - .024), 'wood', yaw=ang, bevel=b); end = [6, 7, 8, 9, 10, 11]; ring_ = P[end, j]; M.grid(np.array([ring_, np.repeat([ring_.mean(0)], len(end), 0)]), top, close_u=True, flip=(e > 0) == (front > 0), smooth_=False)
            M.grid(np.array([ring_, np.repeat([ring_.mean(0)], len(end), 0)]), top, close_u=True, flip=(e > 0) != (front > 0), smooth_=False)
    if q < 2:  # reeds
        for s, g_ in [(s, g_) for g_ in ((f - .046, -(f - .036)) if back else (f - .046,)) for s in np.arange(.04, L[-1], N(q, .062, .13, 1))]: i = min(np.searchsorted(L, s, 'right') - 1, len(p) - 2); g = (s - L[i]) / (L[i + 1] - L[i]); c = p[i] * (1 - g) + p[i + 1] * g; m = n[i] * (1 - g) + n[i + 1] * g; c = c + m * g_; M.tube([(c[0], .125, c[1]), (c[0], h - .165, c[1])], N(q, .026, .05, 1), 'wood', N(q, 6, 4, 3), caps=False)
        M.tube(r(f - .035, .115), .010, 'bronze', 5, closed=closed); M.tube(r(f - .03, h - .165), .009, 'bronze', 5, closed=closed)


def desk_screen(M, q, w=.52, mat='aqua'):
    """Slim display on a bronze foot; its bright side faces the clerk (-z)."""
    lathe(M, [(.11, 0), (.10, .012), (.014, .02), (.012, .18)], q, 'bronze', n=(18, 10, 6)); M.box((0, .32, .0), (w, .32, .018), 'bronze', bevel=.006 if q == 0 else 0)
    M.box((0, .32, .012), (w - .04, .28, .010), 'white', bevel=.004 if q == 0 else 0); M.box((0, .32, -.0105), (w - .035, .285, .003), 'dark')
    if q < 2: [M.tube(np.stack([r * np.sin(a), .32 + r * np.cos(a), 0 * a + .018], -1), .005, 'bronze', 5, closed=True, up=(0, 0, 1)) for r in (.075, .045) for a in (np.linspace(0, TAU, 28, endpoint=False),)]
    if q < 2: [M.box((-w * .06 * (i % 3) - .02, .42 - .042 * i, -.013), (w * (.66 - .12 * (i % 3)), .012, .002), mat if i % 3 == 0 else 'warm') for i in range(5)]


def stele(M, w, h, q, d=.16, rows=7, mat='aqua', seed=0, body='lime'):
    """Standing information wall: honed slab, bronze frame, engraved figure and lines of light on +z."""
    b = .02 if q == 0 else 0; M.box((0, .05, 0), (w + .10, .10, d + .22), 'stone', bevel=b); M.box((0, h / 2 + .06, 0), (w, h - .08, d), body, bevel=b)
    if q < 2: M.tube(np.array([(-w / 2 - .01, .1, 0), (-w / 2 - .01, h + .03, 0), (w / 2 + .01, h + .03, 0), (w / 2 + .01, .1, 0)]), .022, 'bronze', 6)
    f = d / 2 + .004; M.box((0, h * .60, f), (w * .82, h * .62, .012), 'dark', bevel=.004 if q == 0 else 0); rng = np.random.default_rng(seed + 3)
    if q < 2:
        y0, H, W = h * .30, h * .60, w * .74; k = N(q, 34, 18, 1); x = np.linspace(-W / 2, W / 2, k); y = np.cumsum(rng.normal(size=k)); y = (y - y.min()) / np.ptp(y); M.tube(np.stack([x, y0 + H * (.55 + .38 * y), 0 * x + f + .010], -1), .007, mat, 4)
        for i in range(rows): l = W * (.35 + .6 * rng.random()); M.box((-W / 2 + l / 2, y0 + H * (.44 - .055 * i), f + .008), (l, .018, .004), mat if i % 4 == 0 else 'warm')


def pot(M, q, r=.34, h=.52, mat='stone', kind=None, size=.8, at=(0, 0, 0)):
    """Turned pot; the plant belongs to the planting list, so `at` is the place in the room and `put` must not turn it."""
    lathe(M, [(r * .62, 0), (r * .70, .03), (r * .92, h * .5), (r, h * .84), (r * 1.05, h * .96), (r * .98, h), (r * .86, h), (r * .82, h * .88), (0, h * .88)], q, mat, at, (30, 16, 9), ['bronze', mat, mat, mat, mat, mat, mat, 'soil'])
    if kind and q == 0: Mesh.plant(kind, at[0], at[1] + h * .88, at[2], size)


def rug(M, o, y, q, a='linen', b='terracotta', c='leather'):
    """Woven rug with three borders along an outline (n, 2)."""
    m = o.mean(0); r = lambda k, h: rise(m + (o - m) * k, y + h); M.grid(np.array([r(1, 0), r(1, .016), r(.965, .020), r(.90, .020), r(.86, .020), r(.80, .020), r(.77, .020), r(.02, .020)]), a, close_u=True, mats=lambda i, j: (b, b, a, c, a, b, a)[i])


def inlay(M, y, kind, q, **k):
    """Bronze or stone lines let into a floor: circles, rays, lines."""
    t = k.get('t', .02); mat = k.get('mat', 'bronze'); m = N(q, 96, 48, 24)
    if kind == 'ring': c, r = k['c'], k['r']; w = np.linspace(k.get('a0', 0), k.get('a1', TAU), m); full = 'a0' not in k; w = w[:-1] if full else w; M.grid(np.array([np.stack([c[0] + (r + d) * np.sin(w), 0 * w + y, c[1] + (r + d) * np.cos(w)], -1) for d in (t, -t)]), mat, close_u=full)
    if kind == 'line': a, b = np.array(k['a'], float), np.array(k['b'], float); u = (b - a) / np.linalg.norm(b - a); n = np.array([-u[1], u[0]]) * t; P = [[(*(a + n)[:1], y, (a + n)[1]), (*(b + n)[:1], y, (b + n)[1])], [(*(a - n)[:1], y, (a - n)[1]), (*(b - n)[:1], y, (b - n)[1])]]; M.grid(P, mat)
    if kind == 'star':
        c, r, r1, p = k['c'], k['r'], k['r1'], k['p']; w = np.arange(2 * p) * TAU / (2 * p) + k.get('turn', 0); R = np.where(np.arange(2 * p) % 2 == 0, r, r1); o = np.stack([c[0] + R * np.sin(w), 0 * w + y, c[1] + R * np.cos(w)], -1); ce = np.array([c[0], y, c[1]])
        for i in range(2 * p): M.grid([[o[i], o[(i + 1) % (2 * p)]], [ce, ce]], mat if i % 2 else k.get('mat2', mat), smooth_=False)


def slats(M, o, y, q, gap=.20, wave=.16, light=True, holes=(), axis=0, wood='wood', drop=.30):
    """Slatted timber ceiling within an outline: a plaster sky with a cove of light, fins hanging in a slow wave.
    holes = [(x, z, r)] stay open for pendants or a skylight ring."""
    m = o.mean(0); r = lambda k, h: rise(m + (o - m) * k, y + h); M.grid(np.array([r(1, -.02), r(1, -.34), r(.955, -.36), r(.95, -.30), r(.93, -.10), r(.02, -.06)])[::-1], 'lime', close_u=True, mats=lambda i, j: ('lime', 'lime', 'warm' if light else 'lime', 'lime', 'bronze')[i])
    for x, z, h_ in holes:  # hoop around the opening
        w = np.linspace(0, TAU, N(q, 96, 40, 18), endpoint=False); f = lambda d, h: np.stack([x + (h_ + d) * np.sin(w), 0 * w + y + h, z + (h_ + d) * np.cos(w)], -1)
        M.grid(np.array([f(-.05, -.06), f(-.05, -drop - wave - .14), f(.05, -drop - wave - .14), f(.05, -.06)]), 'lime', close_u=True, mats=lambda i, j: ('lime', 'bronze', 'lime')[i])
    p = m + (o - m) * .93; lo, hi = p.min(0), p.max(0); g = N(q, gap, gap * 2, gap * 5); k = N(q, 28, 12, 4)
    for s in np.arange(lo[1 - axis] + g / 2, hi[1 - axis], g):
        a, b = p, np.roll(p, -1, 0); cut = (a[:, 1 - axis] - s) * (b[:, 1 - axis] - s) < 0
        if cut.sum() < 2: continue
        x = np.sort((a[:, axis] + (s - a[:, 1 - axis]) / (b[:, 1 - axis] - a[:, 1 - axis] + 1e-12) * (b[:, axis] - a[:, axis]))[cut])[[0, -1]]; runs = [(x[0] + .05, x[1] - .05)]
        for h in holes:
            c, d = h[axis], abs(h[1 - axis] - s)
            if d < h[2]: e = math.sqrt(h[2] ** 2 - d * d); runs = [v for u0, u1 in runs for v in ((u0, min(u1, c - e)), (max(u0, c + e), u1)) if v[1] - v[0] > .15]
        for u0, u1 in runs:
            t = np.linspace(u0, u1, max(3, int(k * (u1 - u0) / max(x[1] - x[0], 1e-6)))); h = y - drop + wave * np.sin(t * .55 + s * .42) * np.cos(s * .31 - t * .18); w = N(q, .020, .035, .08)
            row = lambda e, dy: np.stack([t, h + dy, 0 * t + s + e], -1) if axis == 0 else np.stack([0 * t + s + e, h + dy, t], -1); R = np.array([row(-w, -.08), row(w, -.08), row(w, .08), row(-w, .08)]).transpose(1, 0, 2); M.grid(R, wood, close_u=True, smooth_=False, flip=axis == 0)


def door_leaf(M, G, w, h, side, q):
    """One sliding leaf (w x h, origin at its middle on the floor): bronze stiles, tall pull, a ring in the glass."""
    b = .010 if q == 0 else 0; G.grid([[(-w / 2 + .05, .20, 0), (w / 2 - .05, .20, 0)], [(-w / 2 + .05, h - .07, 0), (w / 2 - .05, h - .07, 0)]], 'glass')
    for x, y, a, c in ((-w / 2 + .035, h / 2, .07, h), (w / 2 - .035, h / 2, .07, h), (0, h - .035, w, .07), (0, .10, w, .20)): M.box((x, y, 0), (a, c, .06), 'bronze', bevel=b)
    if q < 2:
        x = -side * (w / 2 - .16); a = np.linspace(-.7, .7, 13); [M.tube(np.stack([x + side * .05 * np.cos(a * 2), 1.25 + a, 0 * a + z], -1), .016, 'bronze', 6) for z in (-.065, .065)]
        for r in (.26, .18): t = np.linspace(0, TAU, 29)[:-1]; M.tube(np.stack([r * np.cos(t), h * .64 + r * np.sin(t), 0 * t], -1), .010, 'bronze', 5, closed=True, up=(0, 0, 1))
