"""Islands, the atoll and the volcano: radial landforms in a ring of shallows (MIT).

``R(a)`` is the natural high-water line; ``s`` is the distance from the middle
as a share of it. Land is s < 1, the water steps run outwards to s = 1.45.
"""
from math import atan2, cos, exp, hypot, pi, sin, tau
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import land_kit as K
import coast_kit as C
import coast_rock as R

MIDDLE = (.3, .3)
WATER = ((1.0, C.FOAM), (1.045, C.LAGOON[0]), (1.16, C.LAGOON[1]), (1.29, C.LAGOON[2]), (1.45, None))


def angle_gap(a, b):
    return abs((a - b + pi) % tau - pi)


class Island:
    def __init__(self, radius, waves, columns=48, seed=1):
        self.radius, self.waves, self.n, self.seed = radius, waves, columns, seed

    def R(self, a):
        return self.radius * (1 + sum(k * sin(f * a + p) for f, k, p in self.waves))

    def at(self, a, s, y):
        r = self.R(a) * s
        return (MIDDLE[0] + r * cos(a), y, MIDDLE[1] + r * sin(a))

    def polar(self, x, z):
        a = atan2(z - MIDDLE[1], x - MIDDLE[0])
        return a, hypot(x - MIDDLE[0], z - MIDDLE[1]) / self.R(a)

    def build(self, g, rings, height, paint, jitter=.018, rough=.05, twist=None):
        """Rings of ``s`` values from the middle outwards plus the water steps."""
        all_s = list(rings) + [s for s, _ in WATER[1:]]
        points = []
        for j, s in enumerate(all_s):
            row = []
            for i in range(self.n):
                a = tau * (i + (K.rand(i, j, self.seed) - .5) * .55 * (s not in (1.45,))) / self.n
                t = s + (0 if s in (0, 1.0, 1.45) else (K.rand(j, i, self.seed + 1) - .5) * jitter *
                         (3 if s > 1.05 else 1))
                if s <= 1.0:
                    y = height(a, t)
                    if 0 < s < .99:
                        y += (K.rand(i, j, self.seed + 2) - .5) * rough * min(1, (y - C.SEA) * 2)
                else:
                    y = C.SEA + (0 if s == 1.45 else (K.rand(i, j, self.seed + 3) - .5) * .045)
                row.append(Vector(self.at(a + (twist(t) if twist else 0), t, y)))
            points.append(row)
        surf = K.Surf()
        cells = []

        def cell(j, i, a, b, c):
            before = len(surf.t)
            surf.tri(a, b, c, (0, 1, 0))
            if len(surf.t) > before:
                cells.append((j, i))
        for j in range(len(all_s) - 1):
            inner, outer = points[j], points[j + 1]
            for i in range(self.n):
                k = (i + 1) % self.n
                if all_s[j] == 0:
                    cell(j, i, inner[0], outer[k], outer[i])
                    continue
                a, b, c, d = inner[i], inner[k], outer[k], outer[i]
                if (a - c).length <= (b - d).length:
                    cell(j, i, a, b, c)
                    cell(j, i, a, c, d)
                else:
                    cell(j, i, a, b, d)
                    cell(j, i, b, c, d)
        colors, materials = [], []
        for t, (j, i) in zip(surf.t, cells):
            a, b, c = (surf.v[v] for v in t)
            centre = (a + b + c) / 3
            if j >= len(rings) - 1:
                colour, material = WATER[j - len(rings) + 1][1], 0
            else:
                colour, material = paint(j, i, centre, K.normal(a, b, c))
            colors.append(colour)
            materials.append(material)
        g.add([tuple(v) for v in surf.v], surf.t, colors, material=materials)
        C.walls(g, surf, C.LAGOON[2])
        self.tree = BVHTree.FromPolygons(surf.v, surf.t)

    def ground(self, x, z):
        hit = self.tree.ray_cast(Vector((x, 20, z)), Vector((0, -1, 0)))[0]
        return hit.y if hit else C.SEA

    def spot(self, a, s):
        x, _, z = self.at(a, s, 0)
        return x, self.ground(x, z), z


def beach_paint(s, patch):
    if s < .88:
        return C.DRY[2] if patch > .62 else C.DRY[0] if patch < .36 else C.DRY[1]
    return C.DAMP if s < .94 else C.WET


def green(c, seed):
    patch = K.fbm(c.x * .7, c.z * .7, seed)
    return C.GRASS[0] if patch < .42 else C.GRASS[2] if patch > .62 else C.GRASS[1]


def profile(points, s):
    for (a, ya), (b, yb) in zip(points, points[1:]):
        if a <= s <= b:
            return K.mix(ya, yb, (s - a) / (b - a))
    return points[-1][1]


def reef_rocks(g, isle, rng, spots, sizes=(.3, .5)):
    for i, (a, s) in enumerate(spots):
        x, _, z = isle.at(a, s, 0)
        size = rng.uniform(*sizes)
        C.foam_ring(g, x, z, size * 1.5, 90 + i)
        C.rock(g, x, C.SEA - .06, z, size, rng, count=3, sink=.28)


def beach_life(g, isle, rng, angles):
    """Shells, starfish, drift logs and tufts around the beach."""
    for i, a in enumerate(angles):
        x, y, z = isle.spot(a, .85 + .05 * (i % 2))
        kind = i % 4
        if kind == 0:
            C.driftwood(g, x, y - .04, z, 1.5, a + pi / 2, .11, rng)
        elif kind == 1:
            C.starfish(g, x, y + .02, z, .26, a, C.STARS[i % 3])
            C.shell(g, x + .4, isle.ground(x + .4, z + .1) + .012, z + .1, .15, a, C.SHELLS[1])
        elif kind == 2:
            C.rock(g, x, y - .03, z, .24, rng, count=3)
        else:
            C.shell(g, x, y + .012, z, .17, a * 2, C.SHELLS[2])
            C.shell(g, x - .3, isle.ground(x - .3, z + .25) + .012, z + .25, .12, a, C.SHELLS[3])


def greenery(g, isle, rng, bushes, tufts):
    for a, s, size in bushes:
        x, y, z = isle.spot(a, s)
        C.bush(g, x, y - .12, z, size, rng)
    for i, (a, s) in enumerate(tufts):
        x, y, z = isle.spot(a, s)
        C.tuft(g, x, y - .01, z, .36 - .05 * (i % 3), rng)
        C.tuft(g, x + .24, isle.ground(x + .24, z + .1) - .01, z + .1, .22, rng)


def palms(g, isle, rng, spots, fronds=7):
    for a, s, h, lean, turn in spots:
        x, y, z = isle.spot(a, s)
        C.palm(g, x, y, z, h, lean, turn, rng, fronds)


# -- the palm island -------------------------------------------------------------------

def island(g, rng):
    isle = Island(4.85, ((3, .09, .4), (5, .055, 2.0), (2, .06, 4.1), (8, .025, 1.0)), seed=401)
    rings = (0, .16, .3, .43, .54, .63, .66, .76, .88, .94, 1.0)
    hills = ((-1.2, -.9, 1.15, 1.5), (1.3, .5, .55, 1.1))

    def height(a, s):
        y = profile(((0, 1.0), (.3, .95), (.54, .78), (.63, .68), (.66, .4), (.76, .34), (.88, .24), (.94, .16),
                     (1.0, C.SEA)), s)
        if s < .64:
            x, _, z = isle.at(a, s, 0)
            for hx, hz, tall, wide in hills:
                y += tall * exp(-((x - hx) ** 2 + (z - hz) ** 2) / wide ** 2) * K.smooth((.64 - s) / .2)
        return y

    def paint(j, i, c, n):
        s = isle.polar(c.x, c.z)[1]
        if j < 5:
            return (green(c, 402), 0)
        if j == 5:
            return ('#8a6440' if i % 3 else '#75532f', 0)
        return (beach_paint((rings[j] + rings[j + 1]) / 2, K.fbm(c.x * .8, c.z * .8, 403)), 0)
    isle.build(g, rings, height, paint)
    palms(g, isle, rng, ((2.4, .36, 3.6, 1.3, 2.7), (3.7, .5, 3.0, 1.5, 3.9), (5.3, .42, 3.3, 1.1, 5.6),
                         (.6, .58, 2.6, 1.4, .5)), fronds=7)
    greenery(g, isle, rng, ((4.4, .3, .55), (1.3, .42, .46), (2.9, .52, .4), (.1, .34, .34), (5.9, .55, .42)),
             ((1.9, .5), (3.2, .34), (4.8, .52), (.9, .55), (5.6, .28), (1.0, .2)))
    for a, s, size in ((3.9, .24, .46), (1.7, .6, .34), (5.0, .6, .28)):
        x, y, z = isle.spot(a, s)
        C.rock(g, x, y - .08, z, size, rng)
    beach_life(g, isle, rng, (1.5, 2.2, 3.1, 4.2, 4.9, 5.7, .3, .9))
    reef_rocks(g, isle, rng, ((.8, 1.12), (2.85, 1.18), (4.55, 1.1), (5.95, 1.2)))


# -- atoll ----------------------------------------------------------------------------

def atoll(g, rng):
    isle = Island(4.9, ((3, .07, 1.3), (5, .05, .2), (2, .05, 2.6), (7, .025, 3.0)), seed=421)
    rings = (0, .22, .36, .45, .5, .56, .63, .72, .8, .9, 1.0)
    pass_a = 1.45

    def openness(a):
        return K.smooth((angle_gap(a, pass_a) - .12) / .26)

    def height(a, s):
        y = profile(((0, C.SEA), (.45, C.SEA), (.5, .22), (.56, .46), (.63, .72), (.72, .66), (.8, .36),
                     (.9, .24), (1.0, C.SEA)), s)
        return C.SEA + (y - C.SEA) * openness(a)

    def paint(j, i, c, n):
        a, _ = isle.polar(c.x, c.z)
        mid = (rings[j] + rings[j + 1]) / 2
        if mid < .45 or openness(a) < .12:
            if mid < .2:
                return (C.LAGOON[2] if K.fbm(c.x * .9, c.z * .9, 424) < .55 else C.LAGOON[1], 0)
            if mid < .33:
                return (C.LAGOON[1], 0)
            if mid < .41 or openness(a) < .12:
                return (C.LAGOON[0], 0)
            return (C.FOAM, 0)
        if .56 <= mid <= .76:
            return (green(c, 422), 0)
        if mid < .5:
            return (C.WET, 0)
        return (beach_paint(mid, K.fbm(c.x * .8, c.z * .8, 423)), 0)
    isle.build(g, rings, height, paint)
    palms(g, isle, rng, ((3.6, .66, 4.1, 1.5, .5), (4.3, .68, 3.3, 1.4, 4.4), (.0, .67, 3.6, 1.5, 3.3),
                         (5.5, .66, 2.9, 1.2, 5.4)), fronds=7)
    greenery(g, isle, rng, ((2.75, .65, .48), (4.75, .65, .4), (.6, .68, .36), (3.2, .7, .3), (5.9, .64, .4)),
             ((2.3, .66), (3.9, .7), (5.0, .68), (.35, .62), (6.05, .7), (2.0, .68)))
    beach_life(g, isle, rng, (2.45, 3.3, 3.9, 4.7, 5.15, 6.0, .55, 2.0))
    for i, (a, s) in enumerate(((1.12, .66), (1.8, .66))):
        x, y, z = isle.spot(a, s)
        C.rock(g, x, max(C.SEA, y) - .08, z, .38, rng)
    # Coral heads shimmer in the lagoon.
    for i, (a, s, r) in enumerate(((.7, .18, .34), (2.4, .26, .42), (3.9, .14, .3), (5.2, .28, .36))):
        x, _, z = isle.at(a, s, 0)
        K.stone(g, (x, C.SEA - .02, z), (r, r * .4, r * .9), rng,
                [('#8a4d60', '#b0627a', '#d08093', '#eaa1ac'), ('#8a6a2c', '#b08a38', '#d0a94a', '#e8c766')][i % 2])
    reef_rocks(g, isle, rng, ((.9, 1.14), (2.2, 1.17), (3.5, 1.1), (5.0, 1.2)))


# -- rocky island ------------------------------------------------------------------------

def rocky_island(g, rng):
    isle = Island(4.8, ((3, .1, 2.2), (5, .06, .9), (2, .06, .3), (9, .03, 2.0)), seed=441)
    rings = (0, .18, .36, .54, .68, .76, .84, .92, 1.0)

    def height(a, s):
        return profile(((0, 1.75), (.18, 1.6), (.36, 1.15), (.54, .85), (.68, .5), (.76, .36), (.84, .28), (.92, .19),
                        (1.0, C.SEA)), s)

    def paint(j, i, c, n):
        if j < 4:
            return (green(c, 442), 0)
        if j == 4:
            return (C.ROCK[2] if i % 3 else C.ROCK[1], 0)
        return (beach_paint((rings[j] + rings[j + 1]) / 2, K.fbm(c.x * .8, c.z * .8, 443)), 0)
    isle.build(g, rings, height, paint, rough=.09)
    look = R.Look(R.sea_field, (.4, .95, 1.55, 2.1, 2.75, 3.3))

    def side(x, z):
        # The massif rises towards the back left and opens to the front right.
        return cos(atan2(z - MIDDLE[1], x - MIDDLE[0]) - 3.9)
    heads = []

    def terrace(scale, base, low, high, sizes, back, gap):
        count = 40
        frame, length = R.closed_frame([(isle.at(tau * i / count, scale, 0)[0], isle.at(tau * i / count, scale, 0)[2])
                                        for i in range(count)])
        u = 0.0
        while u < length - 1e-6:
            end = u + rng.uniform(*sizes)
            if length - end < sizes[0]:
                end = length
            x, z = frame((u + end) / 2)[:2]
            k = side(x, z)
            # A gully leads from the beach up to the grass.
            if k > gap:
                top = K.mix(low, high, (k + 1) / 2) + rng.uniform(-.24, .24)
                foot = rng.uniform(-.1, .3)
                turf = rng.random() < .4
                heads.append((R.pillar(g, frame, u - .06, end + .06,
                                       R.steps(base, top, foot, foot - .3, rng, 2 if top - base > .9 else 1), rng, look,
                                       back=back, cap=True, turf=turf), turf))
            u = end
    terrace(.64, .16, .85, 1.75, (1.0, 1.7), -.9, -.86)
    terrace(.44, .6, 1.6, 2.8, (.9, 1.5), -.8, -.7)
    for x, z, r, top, lean, turf in ((-.85, -.85, .92, 4.0, (.1, -.1), False), (.2, -1.25, .66, 3.3, (.12, -.08), False),
                                     (-1.2, .25, .66, 3.0, (-.1, 0), True), (-.05, -.15, .55, 2.45, (.05, .1), True)):
        heads.append((R.stack(g, x, z, r, .9, top, rng, look, lean, parts=3, turf=turf), turf))
    # Sea stacks and a wave cut arch stand in the shallows.
    for a, s, r, top, lean in ((3.05, 1.12, .55, 1.75, (-.1, .06)), (3.32, .9, .36, 1.0, (.05, .05)),
                               (5.35, 1.1, .5, 1.45, (.08, -.05)), (2.6, .86, .34, .8, (0, .05))):
        x, _, z = isle.at(a, s, 0)
        if s > 1:
            C.foam_ring(g, x, z, r * 1.5, 120 + int(a * 10))
        R.stack(g, x, z, r, 0, top, rng, look, lean, turf=top > 1.7)
    ax, _, az = isle.at(.72, 1.06, 0)
    path = ((-1.05, 0, .52, .5), (-.98, .55, .42, .42), (-.86, 1.1, .4, .42), (-.42, 1.62, .36, .4),
            (.18, 1.72, .33, .38), (.68, 1.42, .36, .4), (.92, .9, .33, .36), (.98, .45, .4, .4), (1.08, 0, .54, .5))
    turn = .72 + pi / 2
    R.arch(g, [(ax + cos(turn) * t, y, az + sin(turn) * t, thick, deep) for t, y, thick, deep in path], rng, look)
    for t in (-1.05, 1.08):
        C.foam_ring(g, ax + cos(turn) * t, az + sin(turn) * t, .74, 130 + int(t * 3))

    for i, (at, turf) in enumerate(heads):
        if turf and i % 2 == 0:
            C.tuft(g, at.x, at.y - .04, at.z, .3, rng)
    greenery(g, isle, rng, ((.45, .24, .55), (.95, .46, .42), (1.3, .2, .45), (.1, .48, .38)),
             ((.7, .3), (1.1, .1), (.3, .5), (.9, .52), (.6, .12)))
    for a, s, size in ((1.35, .78, .42), (3.6, .8, .4), (5.0, .8, .5), (.1, .82, .32), (2.1, .82, .36)):
        x, y, z = isle.spot(a, s)
        C.rock(g, x, y - .08, z, size, rng, tones=(R.WET, C.STRATA[2], C.STRATA[1], C.STRATA[3]), count=4)
    beach_life(g, isle, rng, (.55, 1.8, 2.8, 4.2, 4.7, 5.8))
    reef_rocks(g, isle, rng, ((1.7, 1.2), (4.1, 1.18), (5.9, 1.16)), (.3, .5))


# -- volcano ---------------------------------------------------------------------------

LAVA = ('#e03400', '#ff7a00')


def volcano(g, rng):
    isle = Island(4.85, ((3, .08, 5.0), (5, .05, 1.6), (2, .05, 1.1), (8, .025, 2.4)), columns=50, seed=461)
    rings = (0, .055, .1, .135, .165, .21, .27, .34, .42, .5, .58, .66, .76, .87, .94, 1.0)
    flows = {4: .7, 17: .9, 29: .6, 41: .82}            # column -> how far the stream runs (s)
    cone = ((0, 3.72), (.1, 3.72), (.135, 4.05), (.165, 4.38), (.21, 3.85), (.27, 3.1), (.34, 2.38), (.42, 1.72),
            (.5, 1.18), (.58, .76), (.66, .52), (.76, .34), (.87, .24), (.94, .16), (1.0, C.SEA))

    def column(a):
        return int((a % tau) / tau * isle.n) % isle.n

    def height(a, s):
        y = profile(cone, s)
        if .15 < s < .66:
            fade = K.smooth((s - .15) / .1) * K.smooth((.66 - s) / .16)
            ridge = abs(sin(a * 6.5 + 1.2 * sin(a * 2) + s * 3)) - .55
            y += ridge * .5 * fade
        if .13 < s < .2:
            y += (K.vnoise(a * 7, s * 3, 462) - .5) * .3
        return y

    def paint(j, i, c, n):
        mid = (rings[j] + rings[j + 1]) / 2
        for start, reach in flows.items():
            col = start
            if .1 < mid < reach:
                wide = i == col or (mid > .45 and i == (col + 1) % isle.n)
                if wide:
                    return (LAVA[1] if (j + i) % 3 == 0 else LAVA[0], 3)
                if i in ((col - 1) % isle.n, (col + (2 if mid > .45 else 1)) % isle.n):
                    return ('#3a2a2a', 0)
        if mid < .1:
            return (LAVA[1] if (i * 7 + j * 3) % 5 < 2 else LAVA[0], 3)
        if mid < .15:
            return ('#4a2a24', 0)
        if mid < .22:
            return ('#3d3438' if i % 2 else '#4a3f41', 0)
        if mid < .5:
            tones = ('#554a4a', '#655856', '#766763')
            return (tones[2] if n.y > .72 else tones[1] if (c.x * .3 + n.x) > .1 else tones[0], 0)
        if mid < .58:
            return ('#6f5d52' if K.fbm(c.x, c.z, 463) < .55 else '#66723c', 0)
        if mid < .73:
            return (green(c, 464), 0)
        return (beach_paint(mid, K.fbm(c.x * .8, c.z * .8, 465)) if mid > .8 else '#cdb177', 0)
    # The whole cone twists a little down the flank, so the streams meander.
    isle.build(g, rings, height, paint, jitter=.012, rough=.14,
               twist=lambda s: (.13 * sin(s * 17) + .06 * sin(s * 37)) * K.smooth((s - .14) / .1) *
               K.smooth((.8 - s) / .1))
    # Basalt teeth round the crater and boulders on the flanks.
    for i, a in enumerate((.25, 1.35, 2.3, 3.45, 4.45, 5.6)):
        x, y, z = isle.spot(a, .172)
        C.rock(g, x, y - .14, z, .2 + .07 * (i % 3), rng, tones=('#2e282c', '#3d3438', '#4f4446', '#66585a'), count=2)
    for a, s, size in ((1.0, .56, .42), (2.6, .5, .34), (3.6, .6, .5), (5.0, .55, .38), (.1, .62, .3)):
        x, y, z = isle.spot(a, s)
        C.rock(g, x, y - .1, z, size, rng, tones=('#362f33', '#463c3e', '#584c4d', '#6f6060'), count=3)
    palms(g, isle, rng, ((.9, .72, 2.1, 1.0, .9), (2.5, .74, 2.5, 1.1, 2.3), (5.2, .72, 1.9, .9, 5.4)), fronds=6)
    greenery(g, isle, rng, ((1.3, .68, .46), (3.1, .68, .38), (4.3, .7, .5), (5.9, .67, .36), (.4, .7, .3)),
             ((1.9, .7), (3.9, .68), (5.6, .72), (2.9, .72)))
    beach_life(g, isle, rng, (1.6, 3.3, 4.7, 6.0))
    reef_rocks(g, isle, rng, ((.6, 1.12), (2.1, 1.18), (3.3, 1.1), (4.4, 1.2), (5.6, 1.12)), (.3, .55))


DESIGNS = {'island': island, 'atoll': atoll, 'rocky-island': rocky_island, 'volcano': volcano}
