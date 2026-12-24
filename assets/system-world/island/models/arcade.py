"""Games hall at the harbour, its cabinets, the telephone booth and the information terminal.
blender -b -P arcade.py -- <out dir> [preview]     front = +z, feet on y = 0

Nodes the runtime uses: `screen` (flat quad, UV 0..1, the picture and the place of the game), `side-art`, `marquee`,
`backglass`, `playfield` (UV 0..1, printed pictures), `stick`, `buttons`, `wheel`, `throttle`, `coin`, `door`, `receiver`,
`cord-rest`, `cord-up`, `sign`. Materials `print`, `screen` and `carpet` get their picture there."""
import sys, os, math; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..')); sys.path.insert(0, HERE)
import numpy as np, bpy
from kit import *
from forms import TAU, curve, outline, normals2, rise, plate, spline, sweep
from furniture import N, lathe, ring, pearl, pillow, slats
from kit_parts import Kit, make, lily

FONT = os.path.join(HERE, '../../../../ui/fonts/BarlowCondensed-SemiBold.ttf')


def rounded(poly, r, n):
    """Polygon (k, 2) with rounded corners."""
    P = np.array(poly, float); out = []
    for i in range(len(P)):
        a, b, c = P[i - 1], P[i], P[(i + 1) % len(P)]; u, v = a - b, c - b; lu, lv = np.linalg.norm(u), np.linalg.norm(v); d = min(r, lu * .45, lv * .45); s, e = b + u / lu * d, b + v / lv * d
        for t in np.linspace(0, 1, n): out.append(s * (1 - t) ** 2 + 2 * b * t * (1 - t) + e * t * t)
    return np.array(out)


def face(M, P, uv, mat, flip=False):
    """One flat polygon with its own UVs."""
    q = [M.n + i for i in range(len(P))]; t = [np.array(c, float) for c in uv]; M.v.append(np.array(P, float)); M.n += len(P); M.f.append(q[::-1] if flip else q); M.uv.append(t[::-1] if flip else t); M.m.append(mat); M.s.append(False)


def sides(K, poly, half, q, thick=.022, edge='bronze', art='print', part='side-art', mirror=False):
    """Two cut-out side panels with a printed outside and an edge moulding. poly = (z, y), any direction of travel."""
    M, A = K['structure'], K[part]; o = rounded(poly, .035, N(q, 6, 3, 1)); area = np.sum(o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1]); o = o if area > 0 else o[::-1]; lo, hi = o.min(0), o.max(0); uv = (o - lo) / (hi - lo)
    for s in (1, -1):
        x = s * half; out = np.stack([0 * o[:, 0] + x, o[:, 1], o[:, 0]], -1); inn = out - [s * thick, 0, 0]
        face(A, out + [s * .0008, 0, 0], np.stack([1 - uv[:, 0] if s > 0 or mirror else uv[:, 0], uv[:, 1]], -1), art, flip=s > 0); face(M, inn, o, 'dark', flip=s < 0)
        M.tube(out - [s * thick / 2, 0, 0], thick * .62, edge, N(q, 8, 5, 3), closed=True, up=(1, 0, 0))


class Front:
    """Panels between the sides along a profile of (z, y) points, numbered by segment."""
    def __init__(self, M, prof, half, q): self.M, self.P, self.half, self.q = M, np.array(prof, float), half, q
    def at(self, i, x, k, h=0):
        """Point on segment i: x across, k 0..1 along, h above the face."""
        a, b = self.P[i], self.P[i + 1]; t = (b - a) / np.linalg.norm(b - a); n = np.array([t[1], -t[0]]); p = a + (b - a) * k + n * h; return np.array([x, p[1], p[0]])
    def span(self, i, mat, h=0, x=None):
        w = self.half if x is None else x; self.M.grid([[self.at(i, -w, 0, h), self.at(i, w, 0, h)], [self.at(i, -w, 1, h), self.at(i, w, 1, h)]], mat, smooth_=False)
    def length(self, i): return float(np.linalg.norm(self.P[i + 1] - self.P[i]))
    def axes(self, i): a, b = self.P[i], self.P[i + 1]; t = (b - a) / np.linalg.norm(b - a); return np.array([0, t[1], t[0]]), np.array([0, -t[0], t[1]])
    def disc(self, M, i, x, k, r, h, mat, sides_=(22, 11, 6), dome=0, base=0):
        t, n = self.axes(i); c = self.at(i, x, k, base); w = np.linspace(0, TAU, N(self.q, *sides_), endpoint=False); e = np.array([1., 0, 0]); circle = lambda rr, hh: np.array([c + e * rr * math.cos(a) + t * rr * math.sin(a) + n * hh for a in w])
        rows = [circle(r, 0), circle(r, h * .8), circle(r * .92, h)] + ([circle(r * .6, h + dome * .7), circle(r * .15, h + dome)] if dome else [circle(r * .02, h)]); M.grid(np.array(rows), mat, close_u=True)
    def bar(self, M, i, x, k, size, mat, h=0, bevel=0):
        """Small block on the face: size = (across, along, height)."""
        t, n = self.axes(i); c = self.at(i, x, k, h); m = M.mark(); M.box((0, size[2] / 2, 0), (size[0], size[2], size[1]), mat, bevel=bevel if self.q == 0 else 0); M.move(m, lambda v: c + np.outer(v[:, 0], [1, 0, 0]) + np.outer(v[:, 1], n) - np.outer(v[:, 2], t))
    def screen(self, K, i, w, h, deep=.045, k=.5, bezel='visor', trim=None):
        """Sunken picture in segment i with a black mask around it."""
        M, L = self.M, self.length(i); a, b = k - h / 2 / L, k + h / 2 / L; W, m = self.half, .030; o = [(-W, 0), (W, 0), (W, 1), (-W, 1)]; f = [(-w / 2 - m, a - m / L), (w / 2 + m, a - m / L), (w / 2 + m, b + m / L), (-w / 2 - m, b + m / L)]; s = [(-w / 2, a), (w / 2, a), (w / 2, b), (-w / 2, b)]
        ring_ = lambda A, B, ha, hb, mat: [M.grid([[self.at(i, *A[j], ha), self.at(i, *A[(j + 1) % 4], ha)], [self.at(i, *B[j], hb), self.at(i, *B[(j + 1) % 4], hb)]], mat, smooth_=False) for j in range(4)]
        ring_(o, f, -.004, -.006, bezel); ring_(f, s, -.006, -deep, 'dark'); S = K['screen']; q = [[self.at(i, *s[0], -deep), self.at(i, *s[1], -deep)], [self.at(i, *s[3], -deep), self.at(i, *s[2], -deep)]]; K.pivot['screen'] = np.mean(q, (0, 1)); S.grid(q, 'screen', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], smooth_=False)
        if trim: M.tube([self.at(i, *c, -.002) for c in f], .005, trim, N(self.q, 6, 4, 3), closed=True)


def coin_door(F, K, i, k, q, x=0, w=.26, h=.34):
    M = F.M; F.bar(M, i, x, k, (w, h, .014), 'steel', bevel=.004)
    if q == 2: return
    L = F.length(i); F.bar(M, i, x, k + .10 / L, (w - .03, .010, .004), 'dark', .014); F.bar(M, i, x, k - .06 / L, (w - .07, .11, .004), 'dark', .014); F.disc(M, i, x + w * .36, k + .005 / L, .012, .012, 'bronze', base=.014)
    for s in (-1, 1): F.bar(K['coin'], i, x + s * .055, k + .055 / L, (.046, .066, .010), 'warm', .014, .003); F.bar(M, i, x + s * .055, k + .058 / L, (.005, .034, .003), 'dark', .024); F.disc(M, i, x + s * .055, k - .012 / L, .013, .008, 'bronze', base=.014)


def speaker(F, i, q, xs=(-.17, .17), r=.055):
    if q == 2: return
    for x in xs:
        for a in range(-3, 4):
            for b in range(-3, 4):
                if a * a + b * b <= 10 and (q == 0 or (a + b) % 2 == 0): F.disc(F.M, i, x + a * r / 3.4, .5 + b * r / 3.4 / F.length(i), .0052, .0012, 'rubber', (6, 5, 3))


def upright(K, q):
    """Standing cabinet with an upright 3:4 picture."""
    M = K['structure']; prof = [(.30, .055), (.33, .30), (.33, .72), (.50, .855), (.535, .93), (.50, .968), (.165, 1.035), (-.045, 1.630), (.215, 1.690), (.255, 1.715), (.235, 1.930), (-.27, 1.965), (-.41, 1.80), (-.41, .055)]
    big = [(z + (.022 if z > 0 else -.012), y + (.020 if y > 1.5 or i in (4, 5) else 0)) for i, (z, y) in enumerate(prof)]; big[6] = (.235, 1.062); big[7] = (.055, 1.600); big[0] = (.32, .03); big[-1] = (-.42, .03); sides(K, big, .335, q); F = Front(M, prof, .313, q)
    for i, m in ((0, 'dark'), (1, 'wood'), (2, 'wood'), (3, 'bronze'), (4, 'bronze'), (5, 'visor'), (7, 'dark'), (8, 'bronze'), (10, 'wood'), (11, 'dark'), (12, 'dark')): F.span(i, m)
    F.screen(K, 6, .420, .560, trim='bronze'); speaker(F, 7, q); coin_door(F, K, 1, .45, q); F.bar(M, 0, 0, .5, (.60, .012, .004), 'bronze')
    A = K['marquee']; h = .012; A.grid([[F.at(9, -.300, .06, h), F.at(9, .300, .06, h)], [F.at(9, -.300, .94, h), F.at(9, .300, .94, h)]], 'print', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], smooth_=False); F.span(9, 'dark'); [F.bar(M, 9, 0, k, (.626, .016, .020), 'bronze', bevel=.004) for k in (.03, .97)]
    # Stick on the left, six buttons in two arcs, two start buttons.
    S, B = K['stick'], K['buttons']; c = F.at(5, -.165, .46); t, n = F.axes(5); K.pivot['stick'] = c; F.disc(M, 5, -.165, .46, .040, .004, 'dark', dome=.004); S.tube([c + n * .002, c + n * .060], [.0065, .0058], 'steel', N(q, 10, 6, 4)); g = c + n * .076; a = np.linspace(-math.pi / 2, math.pi / 2, N(q, 11, 7, 4)); w = np.linspace(0, TAU, N(q, 20, 10, 6), endpoint=False); S.grid(np.array([[g + (np.array([1, 0, 0]) * math.cos(u) + t * math.sin(u)) * .0205 * math.cos(b) + n * .0205 * math.sin(b) for u in w] for b in a]), 'lacquer', close_u=True)
    for j in range(6): x, k = .035 + .062 * (j % 3), .36 + .30 * (j // 3) + (.0, .10, .08)[j % 3]; F.disc(M, 5, x, k, .0205, .006, 'bronze'); F.disc(B, 5, x, k, .0150, .013, ('lacquer', 'white', 'aqua')[j % 3], dome=.002)
    for x, m in ((-.24, 'warm'), (-.075, 'white')): F.disc(M, 5, x + .02, .84, .0150, .005, 'bronze'); F.disc(B, 5, x + .02, .84, .0105, .010, m)
    if q < 2: [M.tube([(sx * .27, 0, sz), (sx * .27, .055, sz)], [.026, .018], 'rubber', N(q, 12, 7, 4)) for sx in (-1, 1) for sz in (-.33, .23)]


def racer(K, q):
    """Sit-down cabinet of the boat race: one long wave of a side panel, a bucket seat, a helm and a wide picture."""
    M = K['structure']; H = .50; knots = [(1.04, .10), (1.06, .52), (1.00, .93), (.90, .985), (.80, .90), (.66, .60), (.42, .435), (.14, .43), (-.12, .56), (-.30, .82), (-.385, 1.15), (-.40, 1.50), (-.315, 1.74), (-.315, 1.99), (-.40, 2.055), (-1.0, 2.055), (-1.06, 1.98), (-1.06, .10)]
    wave = curve([(z, y, 0) for z, y in knots[1:14]], N(q, 60, 30, 14))[:, :2]; sides(K, [knots[0]] + wave.tolist() + knots[14:], H, q, .026, 'lacquer', mirror=True)
    prof = [(-.17, .06), (-.20, .72), (-.02, .80), (-.03, .845), (-.40, .93), (-.555, 1.615), (-.36, 1.755), (-.335, 1.775), (-.335, 2.00), (-.98, 2.035), (-1.045, 1.96), (-1.045, .06)]; F = Front(M, prof, H - .026, q)
    for i, m in ((0, 'mahogany'), (1, 'dark'), (2, 'bronze'), (3, 'mahogany'), (5, 'dark'), (6, 'bronze'), (8, 'mahogany'), (9, 'dark'), (10, 'dark')): F.span(i, m)
    F.screen(K, 4, .800, .600, .05, .49, trim='bronze'); speaker(F, 5, q, (-.30, .30), .06); F.span(7, 'dark'); A = K['marquee']; h = .014; A.grid([[F.at(7, -.455, .07, h), F.at(7, .455, .07, h)], [F.at(7, -.455, .93, h), F.at(7, .455, .93, h)]], 'print', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], smooth_=False); [F.bar(M, 7, 0, k, (.945, .018, .022), 'bronze', bevel=.004) for k in (.03, .97)]
    # Floor pan, seat on a pedestal, coin door beside the knees.
    M.box((0, .075, 0), (H * 2 - .06, .09, 2.02), 'dark', bevel=.02 if q == 0 else 0); [M.box((x, .124, .10), (.012, .008, .62), 'bronze') for x in np.linspace(-.38, .38, N(q, 12, 6, 0))]; M.box((0, .22, .64), (.56, .22, .52), 'mahogany', bevel=.05 if q < 2 else 0)
    pillow(M, (0, .385, .60), (.62, .17, .58), 'hide', q, puff=.03); pillow(M, (0, .70, .885), (.64, .66, .17), 'hide', q, puff=.02, tilt=-.16); [pillow(M, (s * .30, .44, .62), (.12, .22, .54), 'lacquer', q, e=3) for s in (-1, 1)]; pillow(M, (0, 1.02, .955), (.34, .16, .13), 'lacquer', q, e=2.8, tilt=-.16)
    bucket(M, q)
    coin_door(F, K, 0, .60, q, .28, .24, .30)
    # Helm: the wheel of the real boat, a lever, two start buttons.
    W = K['wheel']; hub = np.array([0, .945, -.105]); ax = np.array([0, .42, .907]); up = np.array([0, .907, -.42]); sd = np.array([1., 0, 0]); K.pivot['wheel'] = hub; on = lambda e, r, h=0: hub + (up * math.cos(e) + sd * math.sin(e)) * r + ax * h; w = np.linspace(0, TAU, N(q, 48, 24, 12), endpoint=False)
    M.tube([hub - ax * .16, hub - ax * .005], [.034, .026], 'bronze', N(q, 14, 8, 5)); W.tube(np.array([on(e, .165, .035) for e in w]), .015, 'mahogany', N(q, 10, 6, 4), closed=True); W.tube([hub - ax * .005, hub + ax * .026, hub + ax * .036], [.040, .039, .022], 'bronze', N(q, 24, 12, 6)); W.tube([hub + ax * .034, hub + ax * .040], [.021, .017], 'lacquer', N(q, 18, 9, 5))
    for e in (0, TAU / 3, 2 * TAU / 3): [W.tube([on(e + s * .2, .028), on(e + s * .06, .160, .034)], [.008, .006], 'bronze', N(q, 7, 4, 3)) for s in (-1, 1)]
    T = K['throttle']; c = F.at(3, .33, .30); K.pivot['throttle'] = c; F.bar(M, 3, .33, .40, (.085, .24, .012), 'bronze', bevel=.004); T.tube([c, c + [0, .10, .02], c + [0, .165, .02]], .008, 'steel', N(q, 8, 5, 3)); pearl(T, c + [0, .185, .02], .026, q, 'lacquer')
    for x, m in ((-.36, 'warm'), (-.28, 'white')): F.disc(M, 3, x, .40, .019, .006, 'bronze'); F.disc(K['buttons'], 3, x, .40, .013, .012, m)


def bucket(M, q):
    """Moulded shell behind the driver: lacquer outside, bronze rim, five ribs and a chequered plate."""
    t, u = np.linspace(0, 1, N(q, 14, 8, 4)), np.linspace(-1, 1, N(q, 21, 11, 5)); w = np.interp(t, [0, .25, .7, 1], [.34, .375, .35, .25]); y = .30 + .83 * t; z = .93 + .115 * t
    P = np.array([[(e * w[i], y[i] - .05 * abs(e) ** 3 * t[i] ** 4, z[i] + .055 - .15 * abs(e) ** 3.2) for e in u] for i in range(len(t))]); M.grid(P, 'lacquer', flip=False); M.grid(P - [0, 0, .022], 'dark', flip=True); rim = np.concatenate([P[:, 0], P[-1, 1:], P[-2::-1, -1]]); M.tube(rim - [0, 0, .011], .015, 'bronze', N(q, 8, 5, 3))
    if q == 2: return
    at = lambda e, k, h: np.array([e * np.interp(k, t, w), .30 + .83 * k - .05 * abs(e) ** 3 * k ** 4, .93 + .115 * k + .055 - .15 * abs(e) ** 3.2 + h])
    for e in (-.62, -.31, 0, .31, .62): M.tube([at(e, k, .004) for k in np.linspace(.08, .52, 7)], .009, 'bronze', N(q, 7, 4, 3))
    for i in range(6):
        for j in range(4): a, b, c, d = -.42 + .14 * i, -.42 + .14 * (i + 1), .62 + .055 * j, .62 + .055 * (j + 1); M.grid([[at(a, c, .003), at(b, c, .003)], [at(a, d, .003), at(b, d, .003)]], 'white' if (i + j) % 2 else 'visor', smooth_=False)


def pinball(K, q):
    """Pinball table: legs, sloped body under glass, playfield with toys, back box."""
    M = K['structure']; H = .355; zf, zr = .64, -.62; yf, yr = .895, 1.045; body = [(zf, .60), (zf, yf), (zr, yr), (zr, .50), (-.30, .50)]; sides(K, body, H, q, .024, 'steel'); prof = [(-.30, .50), (zf, .60), (zf, yf)]; F = Front(M, prof, H - .024, q); F.span(0, 'dark'); F.span(1, 'print'); coin_door(F, K, 1, .42, q, 0, .24, .22)
    M.grid([[(H, .50, zr), (-H, .50, zr)], [(H, yr, zr), (-H, yr, zr)]], 'dark', smooth_=False); t = np.array([0, yr - yf, zr - zf]); L = np.linalg.norm(t); t /= L; n = np.array([0, -t[2], t[1]]); on = lambda x, s, h=0: np.array([x, yf, zf]) + t * s + n * h; w = H - .040
    G = K['glass']; G.grid([[on(-w, .055, -.004), on(w, .055, -.004)], [on(-w, L - .02, -.004), on(w, L - .02, -.004)]], 'glass', smooth_=False); S = K['screen']; a, b = .06, L - .025; K.pivot['screen'] = on(0, (a + b) / 2, .002); S.grid([[on(-w + .004, a, .002), on(w - .004, a, .002)], [on(-w + .004, b, .002), on(w - .004, b, .002)]], 'screen', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], smooth_=False)
    P = K['playfield']; d = -.085; P.grid([[on(-w, .055, d), on(w, .055, d)], [on(-w, L - .02, d), on(w, L - .02, d)]], 'print', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], smooth_=False)
    for s in (-1, 1): M.grid([[on(s * w, .055, d), on(s * w, L - .02, d)], [on(s * w, .055, 0), on(s * w, L - .02, 0)]], 'mahogany', flip=s > 0, smooth_=False); M.tube([on(s * (H - .018), .0, .012), on(s * (H - .018), L, .012)], .020, 'steel', N(q, 10, 6, 4), flat=.55, up=(1, 0, 0))
    for s_, fl in ((.055, True), (L - .02, False)): M.grid([[on(-w, s_, d), on(w, s_, d)], [on(-w, s_, 0), on(w, s_, 0)]], 'mahogany', flip=fl, smooth_=False)
    m = M.mark(); M.box((0, 0, 0), (H * 2 + .012, .040, .085), 'steel', bevel=.014 if q < 2 else 0); M.move(m, lambda v: on(0, .028, .012) + np.outer(v[:, 0], [1, 0, 0]) + np.outer(v[:, 1], n) - np.outer(v[:, 2], t))
    legs = [(sx, z, y) for sx in (-1, 1) for z, y in ((zf - .03, .66), (zr + .04, .62))]
    for sx, z, y in legs: out = .10 if z > 0 else -.08; M.tube([(sx * (H + .004), y, z), (sx * (H + .012), .30, z + out * .55), (sx * (H + .018), .035, z + out)], [.030, .024, .018], 'steel', N(q, 8, 6, 4), flat=.6); lathe(M, [(.030, 0), (.030, .012), (.010, .040)], q, 'steel', (sx * (H + .018), 0, z + out), (14, 8, 5))
    for s in (-1, 1): p = np.array([s * H, yf - .075, zf - .075]); M.tube([p, p + [s * .014, 0, 0]], [.017, .015], 'bronze', N(q, 14, 8, 5)); K['buttons'].tube([p + [s * .012, 0, 0], p + [s * .022, 0, 0]], [.011, .010], 'lacquer', N(q, 12, 7, 4))
    p = np.array([H - .075, yf - .11, zf]); M.tube([p, p + [0, 0, .03], p + [0, 0, .085]], [.019, .009, .007], 'steel', N(q, 12, 7, 4)); pearl(M, p + [0, 0, .10], .019, q, 'lacquer')
    if q < 2:                                            # toys: bumpers, flippers, slings, two wire ramps, posts, the ball
        up = lambda x, s: (lambda v: on(x, s, d) + np.outer(v[:, 0], [1, 0, 0]) + np.outer(v[:, 1], n) - np.outer(v[:, 2], t)); T = K['toys']
        for x, s in ((-.12, .86), (.10, .90), (-.01, .74)): m = T.mark(); lathe(T, [(.040, 0), (.034, .010), (.030, .038), (.046, .044), (.048, .050), (.040, .058), (0, .062)], q, 'white', n=(26, 13, 6), mats=['steel', 'white', 'lacquer', 'lacquer', 'warm', 'warm']); T.move(m, up(x, s))
        for s_ in (-1, 1):
            m = T.mark(); T.loft([[(s_ * .105, y, .012), (s_ * .035, y, .034), (s_ * .030, y, .028), (s_ * .100, y, -.012)][::s_] for y in (.010, .030)], 'hide'); T.move(m, up(0, .19)); T.tube([on(s_ * .165, .25, d + .02), on(s_ * .195, .40, d + .02), on(s_ * .235, .38, d + .02), on(s_ * .230, .28, d + .02)], .006, 'lacquer', N(q, 7, 5, 3), closed=True)
            r = curve([on(s_ * .15, .56, d + .008), on(s_ * .20, .78, d + .055), on(s_ * .17, 1.02, d + .066), on(s_ * .26, 1.06, d + .062), on(s_ * .285, .80, d + .050), on(s_ * .272, .42, d + .022), on(s_ * .245, .26, d + .010)], N(q, 44, 20, 8)); side = np.cross(np.gradient(r, axis=0), n); side /= np.linalg.norm(side, axis=1, keepdims=True); [T.tube(r + side * e, .0022, 'steel', N(q, 5, 4, 3)) for e in (-.015, .015)]
        for x, s in ((-.27, .52), (.27, .52), (-.21, .66), (.21, .62), (-.06, 1.05), (.05, 1.08), (-.28, .95)): m = T.mark(); lathe(T, [(.008, 0), (.006, .008), (.006, .026), (.010, .030), (0, .034)], q, 'aqua', n=(10, 6, 4)); T.move(m, up(x, s))
        pearl(T, on(.298, .16, d + .014), .0135, q, 'steel')
    # Back box, leaning a little, with the painted glass.
    z = zr + .02; y0, y1 = yr + .03, 1.86; box = [(z - .01, y0 - .06), (z + .005, y0), (z - .015, y1), (z - .235, y1), (z - .235, y0 - .06)]; sides(K, box, H + .015, q, .024, 'steel', part='box-art', art='lacquer'); B = Front(M, [box[1], box[2], box[3], box[4]], H - .009, q); [B.span(i, 'dark') for i in range(3)]
    A = K['backglass']; e, W = .010, H - .030; A.grid([[B.at(0, -W, .24, e), B.at(0, W, .24, e)], [B.at(0, -W, .97, e), B.at(0, W, .97, e)]], 'print', uv=[[(.13, 0), (.87, 0)], [(.13, 1), (.87, 1)]], smooth_=False); [B.bar(M, 0, 0, k, (W * 2 + .02, .016, .016), 'steel') for k in (.232, .978)]; B.bar(M, 0, 0, .125, (W * 2, .13, .010), 'visor'); speaker(B, 0, q, (), .05); [B.disc(M, 0, x, .125, .052, .016, 'steel', dome=-.012) for x in (-.25, .25)]; B.bar(K['score'], 0, 0, .125, (.33, .085, .012), 'aqua')


def letters(M, text, size, depth, place, mat, q, space=1.12):
    """Extruded letters standing on their middle line: place(u, v, w) with w 0..depth."""
    c = bpy.data.curves.new('t', 'FONT'); c.body = text; c.size = size; c.extrude = depth / 2; c.resolution_u = N(q, 5, 2, 1); c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.space_character = space; c.font = bpy.data.fonts.load(FONT, check_existing=True)
    o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); base = M.n; P = np.array([v.co[:] for v in me.vertices]); M.v.append(np.array([place(p[0], p[1], p[2] + depth / 2) for p in P])); M.n += len(P)
    for f in me.polygons: i = tuple(f.vertices); M.f.append([base + k for k in i]); M.uv.append([P[k][:2] for k in i]); M.m.append(mat); M.s.append(False)
    bpy.data.objects.remove(o)


def games(K, q):
    """Open timber hall, 10.4 x 6.8 m: four bent frames, a copper roof like a sail, slatted ceiling with light, a wall of slats with waves of light."""
    M = K['structure']; X = 5.2; depth = 3.4; crown = lambda z: 3.18 + .92 * (1 - (np.asarray(z, float) / 3.7) ** 2); lift = lambda x: .20 * (np.asarray(x, float) / X) ** 2
    nx, nz = N(q, 41, 21, 9), N(q, 25, 13, 7); xs, zs = np.linspace(-1, 1, nx), np.linspace(-1, 1, nz); R = np.array([[(x * (X + .55), 0, z * (3.62 + .28 * math.cos(x * math.pi / 2)))for x in xs] for z in zs]); R[..., 1] = crown(R[..., 2]) + lift(R[..., 0]); up = np.array([0, .10, 0]); M.grid(R[::-1] + up, 'copper'); M.grid(R - up * .2, 'wood', uv=np.stack([R[..., 2], R[..., 0]], -1)); edge = np.concatenate([R[0], R[1:, -1], R[-1, -2::-1], R[-2:0:-1, 0]]); M.tube(edge + up * .4, .075, 'bronze', N(q, 9, 6, 4), closed=True, flat=1.0)
    if q < 2:
        for x in np.linspace(-X - .3, X + .3, N(q, 24, 12, 0)): z = np.linspace(-1, 1, 15) * (3.62 + .28 * math.cos(x / (X + .55) * math.pi / 2)); M.tube(np.stack([0 * z + x, crown(z) + lift(x) + .105, z], -1), .013, 'copper', N(q, 5, 3, 3))      # standing seams
        for z in np.linspace(-3.05, 3.05, N(q, 26, 13, 0)): x = np.linspace(-X, X, 13); y = crown(z) + lift(x) - .085 - .05 * np.cos(x * 1.1 + z); M.tube(np.stack([x, y, 0 * x + z], -1), .024, 'wood', 4, flat=1.8)                                  # ceiling slats
        for z in (-1.9, 0, 1.9): x = np.linspace(-X + .2, X - .2, 13); M.tube(np.stack([x, crown(z) + lift(x) - .055, 0 * x + z], -1), .016, 'warm', 4)
    for x in (-4.6, -1.55, 1.55, 4.6):                    # bent frames: post and rafter in one curve, bronze shoes
        zz = np.linspace(-1, 1, 9); mid = [(x, float(crown(3.02 * k) + lift(x)) - .20 - .05 * abs(k), 3.02 * k) for k in zz[1:-1]]; P = curve([(x, 0, -3.05), (x, 1.3, -3.08), (x, 2.35, -3.02)] + mid + [(x, 2.35, 3.02), (x, 1.3, 3.08), (x, 0, 3.05)], N(q, 72, 34, 16)); T = np.gradient(P, axis=0); O = np.stack([0 * P[:, 0], -T[:, 2], T[:, 1]], -1); O /= np.linalg.norm(O, axis=1, keepdims=True); sweep(M, P, .17, .15, q, 5 if q == 0 else 3, mat='wood', rim='wood', up=-O, bulge=0)
        for z in (-3.05, 3.05): M.box((x, .10, z), (.23, .20, .21), 'bronze', bevel=.02 if q < 2 else 0); M.box((x, .02, z), (.36, .04, .34), 'stone')
    M.box((0, .010, 0), (2 * X - .3, .024, 5.9), 'carpet'); M.tube([(-X + .15, .02, -2.95), (X - .15, .02, -2.95), (X - .15, .02, 2.95), (-X + .15, .02, 2.95)], .022, 'bronze', N(q, 6, 4, 3), closed=True)
    # Back wall: upright slats that breathe in depth, two waves of light in front.
    n = N(q, 92, 46, 16); d = lambda x: .11 * np.sin(x * 1.15) + .05 * np.sin(x * 2.7 + 1)
    M.grid([[(-4.6, .02, -3.13), (4.6, .02, -3.13)], [(-4.6, 2.72, -3.13), (4.6, 2.72, -3.13)]], 'lime', smooth_=False); M.grid([[(4.6, .02, -3.17), (-4.6, .02, -3.17)], [(4.6, 2.72, -3.17), (-4.6, 2.72, -3.17)]], 'wood', smooth_=False); M.box((0, 2.75, -3.12), (9.3, .07, .20), 'bronze'); M.box((0, .09, -2.98), (9.2, .18, .34), 'stone', bevel=.02 if q == 0 else 0)
    for i in range(n): x = -4.5 + 9 * (i + .5) / n; e = .16 + float(d(x)) * .8; M.box((x, 1.45, -3.13 + e / 2), (9 / n * .42, 2.52, e), 'wood')
    G = K['neon']; x = np.linspace(-4.4, 4.4, N(q, 90, 44, 20))
    for k, m in ((0, 'aqua'), (1, 'warm')): y = 2.18 + .20 * np.sin(x * 1.5 + k * 1.1) + .10 * np.sin(x * .7) + k * .16; G.tube(np.stack([x, y, -2.80 + .0 * x], -1), .014, m, N(q, 7, 5, 3))
    if q < 2: [M.tube([(v, 2.2 + .2 * math.sin(v * 1.5) + .1 * math.sin(v * .7), -3.0), (v, 2.2 + .2 * math.sin(v * 1.5) + .1 * math.sin(v * .7), -2.80)], .006, 'bronze', 4) for v in np.linspace(-4.2, 4.2, 9)]
    # Name over the front, in letters of light on a bronze rail.
    S = K['sign']; y = float(crown(3.2)) + .20; letters(S, 'ARCADE', .74, .07, lambda u, v, w: (u, y + .02 + v, 3.80 + w), 'warm', q, 1.25); letters(M, 'ARCADE', .80, .05, lambda u, v, w: (u, y + .02 + v, 3.755 + w), 'bronze', q, 1.158); [M.tube([(-1.65, y + h, 3.75), (1.65, y + h, 3.75)], .016, 'bronze', N(q, 7, 5, 3)) for h in (-.16, .18)]; [M.tube([(v, y - .16, 3.75), (v, y + .18, 3.75), (v, y + .10, 3.45)], .013, 'bronze', N(q, 6, 4, 3)) for v in (-1.5, -.5, .5, 1.5)]
    for x, z in ((-3.4, -.4), (0, -.4), (3.2, -.2)): h = float(crown(z) + lift(x)) - .1; M.tube([(x, h, z), (x, 2.86, z)], .008, 'bronze', 5); lily(M, (x, 2.62, z), .24, q)
    # Left end: a changer, a high table with stools; right end: a bench along the frame.
    c = (-4.72, 0, -1.55); M.box((c[0], .78, c[2]), (.42, 1.44, .62), 'mahogany', bevel=.05 if q < 2 else 0); M.box((c[0] + .212, 1.12, c[2]), (.012, .34, .44), 'bronze', bevel=.004 if q == 0 else 0); M.box((c[0] + .218, 1.14, c[2]), (.010, .16, .30), 'aqua'); M.box((c[0] + .215, .62, c[2]), (.03, .14, .26), 'steel', bevel=.01 if q == 0 else 0); M.box((c[0], .03, c[2]), (.36, .06, .56), 'bronze')
    if q < 2:
        for x, z in ((-3.35, 1.55),):
            lathe(M, [(.24, .02), (.23, .04), (.05, .07), (.032, .9), (.12, 1.02)], q, 'bronze', (x, 0, z), (26, 14, 8)); lathe(M, [(0, 1.02), (.33, 1.02), (.36, 1.045), (.34, 1.07), (0, 1.07)], q, 'mahogany', (x, 0, z), (36, 18, 9)); ring(M, 1.045, .362, .009, 'bronze', q, (x, z))
            for a in (.5, 2.6, 4.6): u, v = x + .72 * math.sin(a), z + .72 * math.cos(a); lathe(M, [(.17, .02), (.16, .035), (.03, .06), (.022, .66), (.08, .70)], q, 'bronze', (u, 0, v), (20, 10, 6)); lathe(M, [(0, .70), (.165, .70), (.185, .735), (.17, .77), (0, .785)], q, 'lacquer', (u, 0, v), (26, 13, 7)); ring(M, .30, .13, .008, 'bronze', q, (u, v))
    if q == 0:
        for x, z in ((-5.0, 2.45), (5.0, 2.45), (5.0, -2.4)): lathe(M, [(.20, .02), (.27, .10), (.31, .34), (.29, .50), (.31, .53), (.27, .53), (.25, .46), (0, .46)], q, 'stone', (x, 0, z), mats=['stone'] * 6 + ['soil']); Mesh.plant('palm-fan' if False else 'agapanthus', x, .46, z, 1.0)


def corner_glass(M, G, c, o, q):
    """Bent pane between two posts, held by bronze rails."""
    G.grid(np.array([rise(c * .985, y) for y in (.78, 2.20)]), 'glass'); G.grid(np.array([rise(c * .978, y) for y in (2.20, .78)]), 'glass')
    for y, r in ((.785, .019), (1.27, .009), (1.74, .009), (2.215, .019)): M.tube(rise(c * .985, y), r if q < 2 else .019, 'bronze', N(q, 6, 4, 3)) if q < 2 or r > .01 else None
    if q < 2: m = c[len(c) // 2] * .985; M.tube([(m[0], .78, m[1]), (m[0], 2.20, m[1])], .009, 'bronze', 6); [M.tube(rise(c[::max(1, len(c) // 8)][k:k + 1].repeat(2, 0) * 1.03, np.array([.20, .72])), .008, 'bronze', 5) for k in range(1, 8) if k < len(c[::max(1, len(c) // 8)])]


def booth(K, q):
    """Telephone booth, 1.16 m square with soft corners: teak foot, panes in bronze bars, a copper hood with a lit band."""
    M, G = K['structure'], K['glass']; n = N(q, 72, 40, 20); o = outline(n, .56, .56, 7); r = lambda k, y: rise(o * k, y); arc = np.arctan2(o[:, 0], o[:, 1]); half = .355; front = (np.abs(o[:, 0]) <= half) & (o[:, 1] > .4)
    M.grid(np.array([r(1.10, 0), r(1.10, .10), r(1.06, .14), r(1.0, .14), r(.9, .142), r(.02, .142)]), 'stone', close_u=True, mats=lambda i, j: 'stone' if i < 4 else 'bronze'); M.tube(r(1.045, .155), .020, 'bronze', N(q, 8, 5, 3), closed=True)
    posts = [(s * half, .56) for s in (-1, 1)] + [(s * .56, z) for s in (-1, 1) for z in (-.36, .36)] + [(s * .36, -.56) for s in (-1, 1)]
    for x, z in posts: M.box((x * .985, 1.20, z * .985), (.055, 2.10, .055), 'wood', bevel=.012 if q < 2 else 0)
    corner = lambda sx, sz: np.array([p for p in o if p[0] * sx > .33 and p[1] * sz > .33])
    for sx in (-1, 1):
        for sz in (-1, 1): c = corner(sx, sz); c = c[np.argsort(np.arctan2(c[:, 0], c[:, 1]) * 1)]; M.shell(np.stack([rise(c * .985, y) for y in np.linspace(.15, .77, 4)]), np.stack([rise(normals2(o)[[int(np.argmin(((o - p) ** 2).sum(1))) for p in c]], 0)] * 4), .045, 'wood', rim='wood', round_=1); corner_glass(M, G, c, o, q)
    walls = [((-.36, -.55), (.36, -.55)), ((-.55, .36), (-.55, -.36)), ((.55, -.36), (.55, .36))]
    def pane(Ms, Gs, a, b, y0=.155, flip=False):
        a, b = np.array(a), np.array(b); u = (b - a) / np.linalg.norm(b - a); L = np.linalg.norm(b - a); yaw = math.atan2(-u[1], u[0]); at = lambda s, d=0: a + u * s + np.array([-u[1], u[0]]) * d; c = at(L / 2); Ms.box((c[0], y0 + .30, c[1]), (L, .60, .030), 'wood', yaw=yaw); [Ms.box((c[0], y, c[1]), (L, .035, .042), 'bronze', yaw=yaw) for y in (y0 + .61, 2.21)]
        if q < 2: [Ms.box((at(L * k)[0], y0 + .30, at(L * k)[1]), (.010, .50, .040), 'bronze', yaw=yaw) for k in (.2, .35, .5, .65, .8)]; [Ms.tube([(*at(L * k)[:1], y0 + .62, at(L * k)[1]), (*at(L * k)[:1], 2.20, at(L * k)[1])], .009, 'bronze', 6) for k in (1 / 3, 2 / 3)]; [Ms.tube([(*at(0)[:1], y, at(0)[1]), (*at(L)[:1], y, at(L)[1])], .009, 'bronze', 6) for y in (1.27, 1.74)]
        for s, f in ((.004, False), (-.004, True)): p0, p1 = at(0, s), at(L, s); Gs.grid([[(p0[0], y0 + .62, p0[1]), (p1[0], y0 + .62, p1[1])], [(p0[0], 2.20, p0[1]), (p1[0], 2.20, p1[1])]], 'glass', flip=f, smooth_=False)
    for a, b in walls: pane(M, G, a, b)
    D, DG = K['door'], K['door-glass']; K.pivot['door'] = K.pivot['door-glass'] = (-half + .03, 0, .55); K.parent['door-glass'] = 'door'; pane(D, DG, (-half + .03, .55), (half - .03, .55)); D.tube([(half - .09, .95, .585), (half - .09, .98, .610), (half - .09, 1.30, .610), (half - .09, 1.33, .585)], .011, 'bronze', N(q, 8, 5, 3))
    # Hood: a lit band with raised handsets, a copper cushion and a pearl.
    band = [r(1.05, 2.24), r(1.09, 2.27), r(1.09, 2.30)]; M.grid(np.array([r(.96, 2.235)] + band), 'bronze', close_u=True); K['sign'].grid(np.array([r(1.075, 2.30), r(1.075, 2.50)]), 'warm', close_u=True); hood = [(1.10, 2.50), (1.12, 2.53), (1.10, 2.56), (1.0, 2.62), (.80, 2.70), (.52, 2.765), (.22, 2.80), (.06, 2.81)]; M.grid(np.array([r(.9, 2.50)] + [r(k, y) for k, y in hood]), 'copper', close_u=True, mats=lambda i, j: 'bronze' if i < 3 else 'copper'); M.grid(np.array([r(.02, 2.232), r(.98, 2.232)]), 'lime', close_u=True); lathe(M, [(.05, 2.80), (.035, 2.84), (.05, 2.86)], q, 'bronze', n=(16, 9, 5)); pearl(M, (0, 2.90, 0), .055, q); ring(K['lamp'], 2.215, .16, .018, 'warm', q)
    def handset(m, c, s, yaw, mat): u = np.linspace(-1, 1, N(q, 17, 9, 5)); p = np.stack([u * .15 * s, .045 * s * (1 - u * u) + 0 * u, 0 * u], -1); rr = s * (.017 + .013 * smooth(.62, .82, np.abs(u))); k = m.mark(); m.tube(p, rr, mat, N(q, 10, 6, 4)); [m.tube([(e * .137 * s, .010 * s, 0), (e * .140 * s, -.030 * s, 0)], [.031 * s, .034 * s], mat, N(q, 12, 7, 4)) for e in (-1, 1)]; cy, sy = math.cos(yaw), math.sin(yaw); m.move(k, lambda v: np.stack([v[:, 0] * cy + v[:, 2] * sy, v[:, 1], -v[:, 0] * sy + v[:, 2] * cy], -1) + np.array(c))
    if q < 2: [handset(M, (.605 * math.sin(a), 2.395, .605 * math.cos(a)), 1.0, a, 'bronze') for a in (0, math.pi / 2, math.pi, -math.pi / 2)]
    # Telephone on the back wall, red lacquer with bronze and cream keys: body, display, keys, hook, armoured cord, shelf with books.
    Z = -.50; tilt = lambda v: v; M.box((0, 1.33, Z + .02), (.40, .66, .03), 'mahogany', bevel=.012 if q < 2 else 0); prof = [(Z + .16, 1.06), (Z + .185, 1.10), (Z + .185, 1.24), (Z + .125, 1.46), (Z + .125, 1.60), (Z + .10, 1.625), (Z + .035, 1.625), (Z + .035, 1.06)]
    for s in (-1, 1): p = np.array([(s * .14, y, z) for z, y in prof]); face(M, p, [(z, y) for z, y in prof], 'lacquer', flip=s > 0)
    F = Front(M, prof + [prof[0]], .14, q); [F.span(i, m) for i, m in ((0, 'bronze'), (1, 'lacquer'), (2, 'lacquer'), (3, 'lacquer'), (4, 'bronze'), (5, 'lacquer'), (7, 'lacquer'))]; S = K['screen']; e = .003; quad = [[F.at(3, -.065, .12, e), F.at(3, .105, .12, e)], [F.at(3, -.065, .88, e), F.at(3, .105, .88, e)]]; K.pivot['screen'] = np.mean(quad, (0, 1)); S.grid(quad, 'screen', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], smooth_=False); M.tube([quad[0][0], quad[0][1], quad[1][1], quad[1][0]], .005, 'bronze', N(q, 6, 4, 3), closed=True)
    if q < 2:
        for i in range(12): F.bar(K['keys'], 2, -.022 + .046 * (i % 3), .80 - .205 * (i // 3), (.034, .032, .009), 'white' if i not in (9, 11) else 'bronze', bevel=.003)
        if q == 0:
            tt, nn = F.axes(2)
            for i, g in enumerate('123456789*0#'): c = F.at(2, -.022 + .046 * (i % 3), .80 - .205 * (i // 3), .0092); letters(K['keys'], g, .024, .0006, lambda u, v, w, c=c: c + np.array([u, 0, 0]) + tt * v + nn * w, 'dark', 1)
        F.bar(M, 1, .04, .50, (.16, .070, .006), 'bronze', bevel=.002); F.bar(M, 1, .04, .55, (.050, .005, .003), 'dark', .006); F.bar(M, 1, -.075, .50, (.030, .060, .014), 'bronze', bevel=.003)
        for i, m in enumerate(('leather', 'white', 'maple')): M.box((.03, .985 + .028 * i, Z + .15), (.24 - .015 * i, .024, .18), m, yaw=.1 - .08 * i, bevel=.003 if q == 0 else 0)
    M.box((0, .955, Z + .15), (.62, .035, .28), 'wood', bevel=.010 if q < 2 else 0); [M.tube([(s * .24, .94, Z + .26), (s * .24, .80, Z + .03)], .010, 'bronze', 6) for s in (-1, 1)]
    hk = np.array([-.105, 1.36, Z + .185]); M.tube([hk + [0, .115, -.05], hk + [0, .115, .012], hk + [0, .135, .022]], .008, 'bronze', N(q, 7, 5, 3)); M.tube([hk + [0, -.12, -.03], hk + [0, -.12, .012], hk + [0, -.10, .022]], .008, 'bronze', N(q, 7, 5, 3))
    # Receiver hangs upright: ear piece on top. The handset is built lying, so it is turned.
    R = K['receiver']; K.pivot['receiver'] = hk; k = R.mark(); handset(R, (0, 0, 0), .92, 0, 'visor'); R.move(k, lambda v: np.stack([v[:, 2], v[:, 0], v[:, 1]], -1) + hk); [R.tube([hk + [0, s * .118, .002], hk + [0, s * .128, .002]], .0165, 'bronze', N(q, 12, 7, 4)) for s in (-1, 1)]
    a = hk + [0, -.150, -.005]; b = np.array([-.10, 1.075, Z + .14]); C = K['cord-rest']; C.tube(curve([a, a + [0, -.16, .03], a + [.03, -.36, .05], (a + b) / 2 + [.02, -.42, .06], b + [0, -.10, .03], b], N(q, 40, 20, 9)), .0065, 'steel', N(q, 7, 5, 3)); U = K['cord-up']; U.tube(curve([b, b + [0, -.09, .06], (-.06, 1.02, Z + .34), (.10, 1.10, Z + .52), (.17, 1.30, Z + .60)], N(q, 36, 18, 8)), .0065, 'steel', N(q, 7, 5, 3))


def terminal(K, q):
    """Information terminal: a stone foot, a bent lime stem, a sloped glass desk of .80 x .50 m under a slim picture light.
    Everything stays below 1.5 m: a lamp above the glass stood in the visitor's view (eye 2.4 m)."""
    M = K['structure']; lathe(M, [(.40, 0), (.40, .05), (.36, .085), (.17, .11), (.13, .14), (0, .145)], q, 'stone', n=(48, 24, 12)); ring(M, .092, .35, .008, 'satin', q); ring(M, .115, .20, .010, 'aqua', q)
    # the stem ends inside the desk
    P = curve([(0, .10, 0), (0, .45, .015), (0, .80, -.035), (0, .99, -.075), (0, 1.11, -.040)], N(q, 24, 13, 7)); T = np.gradient(P, axis=0); O = np.stack([0 * P[:, 0], -T[:, 2], T[:, 1]], -1); O /= np.linalg.norm(O, axis=1, keepdims=True); w = spline([(0, .26), (.35, .155), (.70, .165), (1, .30)], np.linspace(0, 1, len(P))).ravel(); first = len(M.v); sweep(M, P, w, .075, q, 7 if q == 0 else 5 if q == 1 else 3, mat='lime', rim='satin', up=O, bulge=.10)
    front = np.concatenate([np.reshape(v, (-1, 3)) for v in M.v[first:]]); front = front[(abs(front[:, 1] - .62) < .07) & (abs(front[:, 0]) < .03)][:, 2].max()
    a = math.radians(38); c = np.array([0, 1.115, .02]); t = np.array([0, math.cos(a), -math.sin(a)]); n = np.array([0, math.sin(a), math.cos(a)]); on = lambda x, y, h=0: c + np.array([x, 0, 0]) + t * y + n * h; W, H = .80, .50
    corner = N(q, 8, 4, 2); frame = lambda w, h, r: rounded([(-w, -h), (w, -h), (w, h), (-w, h)], r, corner); o = frame(W / 2 + .055, H / 2 + .055, .075); i_ = frame(W / 2 + .004, H / 2 + .004, .012); r = lambda s, h: np.array([on(p[0] - np.sign(p[0]) * min(s, abs(p[0])), p[1] - np.sign(p[1]) * min(s, abs(p[1])), h) for p in o]); q_ = lambda h: np.array([on(p[0], p[1], h) for p in i_])
    # wooden back and rim (a bronze one threw the noon sun over the tabs), a bronze line, black glass around the picture
    M.grid(np.array([r(1, -.070), r(.12, -.068), r(.045, -.056), r(.008, -.030), r(0, -.018), r(0, .004), r(.005, .012), r(.013, .012)]), 'satin', close_u=True, mats=lambda i, j: 'wood' if i < 6 else 'satin'); M.grid(np.array([r(.013, .012), r(.0145, .010), q_(.008), q_(-.004), np.array([on(p[0] * .97, p[1] * .97, -.004) for p in i_])]), 'visor', close_u=True, mats=lambda i, j: 'visor' if i else 'satin')
    S = K['screen']; e = .001; quad = [[on(-W / 2, -H / 2, e), on(W / 2, -H / 2, e)], [on(-W / 2, H / 2, e), on(W / 2, H / 2, e)]]; K.pivot['screen'] = on(0, 0, e); S.grid(quad, 'screen', uv=[[(0, 0), (1, 0)], [(0, 1), (1, 1)]], smooth_=False)
    # picture light: a hood open towards the glass, a warm rod in it, two arms from the back
    hood = lambda x, ang, rad: on(x, H / 2 + .105, .078) + (t * math.cos(ang + .5) + n * math.sin(ang + .5)) * rad; k = N(q, 13, 8, 4); arc = np.linspace(-1.75, 1.75, k); L = .29; xs = [-L, -L + .003, -L + .012, L - .012, L - .003, L]; f = [.02, .7, 1, 1, .7, .02]
    M.grid(np.array([[hood(x, g, .030 * s) for x, s in zip(xs, f)] for g in arc] + [[hood(x, g, .0255 * s) for x, s in zip(xs, f)] for g in arc[::-1]] + [[hood(x, arc[0], .030 * s) for x, s in zip(xs, f)]]), 'satin')
    M.tube([hood(x, 0, 0) - t * .006 for x in (-L + .03, L - .03)], .0095, 'warm', N(q, 9, 6, 4))
    for x in (-.17, .17): M.tube(curve([on(x, .16, -.066), on(x, .27, -.078), on(x, .355, -.045), on(x, .383, .030), on(x, .372, .076)], N(q, 18, 9, 5)), .0075, 'satin', N(q, 8, 5, 3))
    # the sign on the stem: an i in light
    if q < 2:
        k = N(q, 32, 18, 9); g = np.linspace(0, TAU, k, endpoint=False); disc = lambda rad, h: np.stack([rad * np.cos(g), .62 + rad * np.sin(g), 0 * g + front + h], -1); M.grid(np.array([disc(.052, -.03), disc(.052, .004), disc(.049, .008), disc(.043, .008), disc(.040, .004), disc(.0004, .004)]), 'satin', close_u=True, mats=lambda i, j: 'aqua' if i == 4 else 'satin')
        if q == 0: letters(M, 'i', .070, .005, lambda u, v, w: (u, .619 + v, front + .003 + w), 'satin', q)


SET = {'cabinet-upright': upright, 'cabinet-racer': racer, 'cabinet-pinball': pinball, 'games-hall': games, 'phone-booth': booth, 'info-terminal': terminal}
if __name__ == '__main__':
    OUT = sys.argv[sys.argv.index('--') + 1]; make(SET, OUT, 'preview' in sys.argv, 'arcade', ground=lambda n: 0.0, distance=1.6)
