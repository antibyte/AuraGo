"""Natural 8 m tiles: ground, hill, dune, mountain, crag, slope and island (MIT).

Every tile has its old edge height (.14 m; the slope climbs .14 -> 3.32 m) and
the shared edge colouring of ``land_kit``, so any two of them join cleanly.
"""
from math import atan2, cos, hypot, pi, sin, tau
from mathutils import Vector
import land_kit as K

EDGE = .14


def grid(n, height, seed, jitter=.3):
    """Jittered 8 x 8 m grid; border points stay exactly on the border."""
    def vertex(i, j):
        x, z = 8 * i / n - 4, 8 * j / n - 4
        if 0 < i < n and 0 < j < n:
            x += (K.rand(i, j, seed) - .5) * jitter * 8 / n * 2
            z += (K.rand(i, j, seed + 1) - .5) * jitter * 8 / n * 2
        return (x, height(x, z), z)
    s = K.Surf()
    rows = [[vertex(i, j) for i in range(n + 1)] for j in range(n + 1)]
    for j in range(n):
        for i in range(n):
            a, b, c, d = rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]
            s.quad(a, b, c, d, (0, 1, 0))
    return s


class Ground:
    """Height of the finished surface under a point (to seat stones and tufts)."""

    def __init__(self, surf):
        self.tris = [[surf.v[i] for i in t] for t in surf.t]

    def __call__(self, x, z):
        for a, b, c in self.tris:
            d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z)
            if abs(d) < 1e-9:
                continue
            u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d
            v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d
            if u >= -1e-6 and v >= -1e-6 and u + v <= 1 + 1e-6:
                return u * a.y + v * b.y + (1 - u - v) * c.y
        return EDGE


def soil_skirt(g, height, n=16, levels=(.05,)):
    for line, out in K.borders(n, height):
        K.skirt(g, line, out, K.soil_paint, levels)


def meadow(g, surf, field=K.grass_field):
    surf.contour(lambda p: field(p.x, p.z), K.GRASS_LEVELS)
    surf.write(g, lambda c, n: K.grass_paint(field(c.x, c.z)))


def scatter_tufts(g, at, rng, spots, height, per=4, radius=.34, flowers=()):
    for x, z in spots:
        for i in range(per):
            a, d = rng.random() * tau, radius * (rng.random() ** .5) if i else 0
            px, pz = x + cos(a) * d, z + sin(a) * d
            px, pz = max(-3.8, min(3.8, px)), max(-3.8, min(3.8, pz))
            K.tuft(g, px, at(px, pz), pz, height * rng.uniform(.75, 1), rng)
        if flowers:
            for i in range(3):
                a = rng.random() * .9 + i * tau / 3
                px, pz = x + cos(a) * radius * 1.2, z + sin(a) * radius * 1.2
                px, pz = max(-3.85, min(3.85, px)), max(-3.85, min(3.85, pz))
                K.flower(g, px, at(px, pz), pz, height * .75, rng, flowers[rng.randrange(len(flowers))])


# -- ground -----------------------------------------------------------------------

def ground(g, rng):
    def height(x, z):
        fade = K.smooth(min(4 - abs(x), 4 - abs(z)) / 1.2)
        return EDGE + .042 * fade * (K.fbm(x * .9 + 3, z * .9, 4) - .3)
    surf = grid(16, height, 5)
    at = Ground(surf)
    # A trodden earth patch breaks the lawn, well inside the tile.
    bare = lambda x, z: hypot((x - .9) / 1.25, (z + .7) / .8) + (K.fbm(x * 2.1, z * 2.1, 8) - .5) * .9
    surf.contour(lambda p: K.grass_field(p.x, p.z), K.GRASS_LEVELS)
    surf.contour(lambda p: bare(p.x, p.z), (.75, 1.0))

    def paint(c, n):
        value = bare(c.x, c.z)
        if value < .75:
            return '#a58a5f'
        if value < 1.0:
            return '#8f9450'
        return K.grass_paint(K.grass_field(c.x, c.z))
    surf.write(g, paint)
    soil_skirt(g, height)
    for x, z, size in ((-2.4, -1.9, .085), (2.5, 2.1, .075), (-.6, 2.7, .065), (1.3, -.5, .06), (-2.9, 1.3, .05)):
        K.stones(g, x, at(x, z), z, size, rng, count=3, sink=.3)
    scatter_tufts(g, at, rng, ((-2.0, -2.3), (-1.2, .5), (2.3, 1.6), (2.9, -2.6), (.2, 2.4), (-3.0, 2.8),
                               (1.0, -3.0), (-3.1, -.6)), .062, per=5, radius=.4)
    scatter_tufts(g, at, rng, ((-1.0, 1.2), (2.0, 2.9), (-2.6, -2.7)), .055, per=1,
                  flowers=('#f0e6c8', '#e9bd4f'))


# -- hill -------------------------------------------------------------------------

def hill(g, rng):
    def lobe(x, z, cx, cz, radius, h, phase):
        a = atan2(z - cz, x - cx)
        r = radius * (1 + .1 * sin(3 * a + phase) + .07 * sin(5 * a + phase * 2.3))
        t = min(1, hypot(x - cx, z - cz) / r)
        return h * (.5 + .5 * cos(pi * t)) ** 1.05

    def raw(x, z):
        a = lobe(x, z, -.35, -.35, 3.3, 2.56, .6)
        b = lobe(x, z, 1.35, 1.05, 2.3, 1.35, 2.2)
        c = lobe(x, z, -1.75, 1.4, 1.75, .72, 4.0)
        top = max(a, b, c)
        return -K.smin(-a, -top, .45) if top > a else a

    def height(x, z):
        fade = K.smooth(min(4 - abs(x), 4 - abs(z)) / .7)
        rough = (K.fbm(x * 1.5, z * 1.5, 31) - .5) * .2 * min(1, raw(x, z) * 2)
        return EDGE + max(0, raw(x, z) + rough) * fade
    surf = grid(16, height, 11, .24)

    # A trail winds from the meadow round the flank up to the top.
    trail = []
    for i in range(29):
        t = i / 28
        a = 2.3 - t * 4.6
        r = 3.15 * (1 - t) ** .85 + .15
        trail.append((-.35 + cos(a) * r, -.35 + sin(a) * r))

    def path(x, z):
        return min(K.dist_segment(x, z, a, b) for a, b in zip(trail, trail[1:])) + \
            (K.fbm(x * 2.5, z * 2.5, 40) - .5) * .12

    def field(x, z):
        return K.grass_field(x, z) + .16 * K.smooth((height(x, z) - .5) / 2)
    surf.contour(lambda p: field(p.x, p.z), K.GRASS_LEVELS)
    surf.contour(lambda p: path(p.x, p.z), (.2, .34))

    def paint(c, n):
        d = path(c.x, c.z)
        if d < .2:
            return '#b0915f'
        if d < .34:
            return '#8b8a4b'
        return K.grass_paint(field(c.x, c.z))
    surf.write(g, paint)
    soil_skirt(g, height)
    at = Ground(surf)
    for x, z, size, n in ((-1.35, -.9, .34, 4), (1.95, .65, .26, 3), (.4, -1.9, .2, 3), (-2.3, 2.1, .17, 3),
                          (.2, -.15, .15, 2), (2.7, -2.6, .13, 2)):
        K.stones(g, x, at(x, z) - size * .2, z, size, rng, count=n, sink=.34)
    scatter_tufts(g, at, rng, ((-2.6, -.2), (.5, .7), (1.0, -1.1), (-.9, -2.3), (2.6, 1.9), (-1.2, .9),
                               (3.0, -.6), (-2.9, -2.9)), .19, per=4)
    scatter_tufts(g, at, rng, ((-.6, -.9), (1.6, 1.7), (-2.2, .9)), .13, per=1, flowers=('#f0e6c8', '#e9bd4f'))
    K.shrub(g, -2.55, at(-2.55, -1.35) - .08, -1.35, .42, rng)
    K.shrub(g, -2.15, at(-2.15, -1.8) - .06, -1.8, .28, rng)


# -- dune -------------------------------------------------------------------------

def dune(g, rng):
    crest = lambda x: -.95 + .29 * x * x                        # horns point downwind (+z)
    peak = lambda x: 2.02 * max(0, 1 - (x / 3.65) ** 2) ** 1.35
    lee_run = lambda x: .14 + peak(x) * .62

    def raw(x, z):
        h, d = peak(x), z - crest(x)
        if d <= 0:                                              # long windward back
            length = 1.0 + 1.2 * h
            t = max(0, 1 + d / length)
            y = h * t ** 1.55
        else:                                                   # steep slip face
            length = lee_run(x)
            y = h * max(0, 1 - d / length) ** 1.12
        return y

    def wave(x, z):
        """Ripples run with the crest across the windward back."""
        return sin((z - crest(x) * .6) * tau / .74 + 1.3 * sin(x * 1.1) + x * .4)

    def height(x, z):
        fade = K.smooth(min(4 - abs(x), 4 - abs(z)) / .9)
        ripple = .045 * wave(x, z) if z < crest(x) - .12 else 0
        swell = .05 * (K.fbm(x * .7, z * .7, 50) - .35)
        return EDGE + (raw(x, z) + ripple + swell) * fade

    n = 20
    s = K.Surf()

    def column(i):
        """Rows of one column, stretched so that rows lie on crest and foot."""
        x = -4 + 8 * i / n
        if 0 < i < n:
            x += (K.rand(i, 0, 51) - .5) * .06
        c = max(-3, min(2.75, crest(x)))
        foot = c + max(.12, lee_run(x))
        k = 10
        zs = [-4 + (c + 4) * j / k for j in range(k)] + [c + (foot - c) * j / 4 for j in range(4)] + \
            [foot + (4 - foot) * j / (n - k - 4) for j in range(n - k - 3)]
        return [(x, height(x, z), z) for z in zs]
    columns = [column(i) for i in range(n + 1)]
    for a, b in zip(columns, columns[1:]):
        for j in range(n):
            s.quad(a[j], a[j + 1], b[j + 1], b[j], (0, 1, 0))

    sand = lambda x, z: K.edge_blend(x, z, K.fbm(x * .5, z * .5, 52))

    def stripe(x, z):
        lee = z - crest(x)
        fade = min(K.smooth(min(4 - abs(x), 4 - abs(z)) / .8), K.smooth((-lee - .2) / .4), K.smooth(peak(x) * 2))
        return wave(x, z) * fade
    s.contour(lambda p: stripe(p.x, p.z), (.35,))

    def slide(x, z):
        """Sand tongues that slid down the lee face; calm along crest and foot."""
        d, run = z - crest(x), lee_run(x)
        inside = K.smooth(min(d, run - d) / (run * .3)) if 0 < d < run else 0
        return .5 + (K.vnoise(x * 1.45 + 3, d * .3, 53) - .5) * inside * K.smooth(peak(x) * 1.4)
    s.contour(lambda p: slide(p.x, p.z), (.58,))
    s.contour(lambda p: sand(p.x, p.z), (.34, .66))

    def paint(c, n):
        d = c.z - crest(c.x)
        if peak(c.x) > .1 and -.01 <= d <= lee_run(c.x) + .02:
            return '#cfa265' if slide(c.x, c.z) > .58 else '#c5965c'
        if -.3 < d < 0 and peak(c.x) > .5:
            return '#f0d7a6'
        if stripe(c.x, c.z) > .35:
            return '#edd099'
        v = sand(c.x, c.z)
        return K.SAND[0] if v < .34 else '#e6c48a' if v > .66 else K.SAND[1]
    s.write(g, paint)
    for line, out in K.borders(n, height):
        K.skirt(g, line, out, lambda c, m: '#b98f58' if c.y < .07 else '#cfa468', (.07,))
    at = Ground(s)
    for x, z, size in ((-2.9, 2.6, .2), (2.4, 3.05, .12), (.9, 2.6, .08), (-3.1, -2.7, .1)):
        K.stones(g, x, at(x, z), z, size, rng, tones=('#7b6650', '#94795c', '#ab8c6a', '#c3a47c'), count=3,
                 sink=.4)
    for x, z in ((-1.9, 2.7), (2.95, -1.9), (.2, 3.0), (-3.0, -1.2)):
        for i in range(3):
            px, pz = x + rng.uniform(-.3, .3), z + rng.uniform(-.3, .3)
            K.tuft(g, px, at(px, pz), pz, rng.uniform(.18, .3), rng, ('#a89b55', '#8f8a4a', '#bdae66')[i], 6)


# -- mountain ---------------------------------------------------------------------

def stitch(s, a, b):
    """Triangulate between two rings of (angle index, point) pairs (mod 64)."""
    i = j = 0
    na, nb = len(a), len(b)
    while i < na or j < nb:
        next_a = a[i + 1][0] if i + 1 < na else a[0][0] + 64
        next_b = b[j + 1][0] if j + 1 < nb else b[0][0] + 64
        if j >= nb or (i < na and next_a <= next_b):
            s.tri(a[i % na][1], a[(i + 1) % na][1], b[j % nb][1], (0, 1, 0))
            i += 1
        else:
            s.tri(a[i % na][1], b[(j + 1) % nb][1], b[j % nb][1], (0, 1, 0))
            j += 1


def mountain(g, rng):
    border = K.perimeter(16)
    centre = (-.2, -.25)
    ridges = {4: 1.0, 16: .85, 30: .95, 42: .75, 54: .9}

    def spur(i):
        return max(weight * max(0, 1 - min((i - r) % 64, (r - i) % 64) / 6) for r, weight in ridges.items())

    def point(i, f, ring):
        px, pz = border[i]
        dx, dz = px - centre[0], pz - centre[1]
        full = hypot(dx, dz)
        if f >= 1:
            return (px, EDGE, pz)
        s = spur(i)
        reach = min(full - .35, 2.9 + 1.0 * s + .35 * K.rand(i // 4, 0, 61))
        r = f * full
        t = max(0, 1 - r / reach)
        h = 5.55 * t ** (1.55 - .5 * s)
        h += (K.rand(i, ring, 62) - .5) * .42 * min(1, t * 3) * (1 if ring else 0)
        # A shoulder summit to the east breaks the cone.
        x, z = centre[0] + dx / full * r, centre[1] + dz / full * r
        h = max(h, 3.55 - 2.3 * hypot(x - 1.25, z - .55))
        a = (K.rand(i, ring, 63) - .5) * .05 if ring else 0
        return (x + dz * a, EDGE + max(0, h), z - dx * a)

    s = K.Surf()
    top = (centre[0], EDGE + 5.6, centre[1])
    previous = None
    fractions = ((.06, 8), (.13, 4), (.21, 4), (.3, 2), (.39, 2), (.49, 2), (.6, 2), (.71, 2), (.84, 2), (1, 1))
    for ring, (f, step) in enumerate(fractions, 1):
        current = [(i, point(i, f, ring)) for i in range(0, 64, step)]
        if previous is None:
            for k, (_, p) in enumerate(current):
                s.tri(top, p, current[(k + 1) % len(current)][1], (0, 1, 0))
        else:
            stitch(s, previous, current)
        previous = current

    def gully(x, z):
        a = atan2(z - centre[1], x - centre[0])
        return K.fbm(a * 5.5, hypot(x - centre[0], z - centre[1]) * .7, 64)

    foot = lambda p: p.y - (.48 + .7 * K.fbm(p.x * 1.2, p.z * 1.2, 65))
    scree = lambda p: p.y - (.7 + 2.0 * gully(p.x, p.z) ** 2)
    snow = lambda p: p.y - (2.6 + 1.9 * gully(p.x, p.z))
    fade = lambda p: min(4 - abs(p.x), 4 - abs(p.z))
    s.contour(foot, (0,))
    s.contour(scree, (0,))
    s.contour(snow, (0,))
    s.contour(lambda p: K.grass_field(p.x, p.z), K.GRASS_LEVELS)
    light = Vector((-.55, .62, .55)).normalized()

    def paint(c, n):
        if snow(c) > 0 and n.y > .18:
            return K.SNOW[1] if n.dot(light) > .55 else K.SNOW[0]
        if foot(c) < 0 and (n.y > .5 or fade(c) < .9):
            return K.grass_paint(K.grass_field(c.x, c.z))
        if scree(c) < 0:
            return K.SCREE[1] if gully(c.x, c.z) > .52 else K.SCREE[0]
        tone = n.dot(light) + (K.fbm(c.x * 1.7, c.z * 1.7 + c.y, 66) - .5) * .5
        return K.ROCK[0] if tone < .02 else K.ROCK[1] if tone < .42 else K.ROCK[2] if tone < .78 else K.ROCK[3]
    s.write(g, paint)
    soil_skirt(g, lambda x, z: EDGE)
    at = Ground(s)
    for x, z, size, n in ((-2.55, 1.75, .3, 4), (2.6, -1.9, .26, 3), (.6, 2.95, .22, 3), (-2.1, -2.55, .2, 3),
                          (3.05, 1.35, .16, 2), (-3.05, -.4, .14, 2)):
        K.stones(g, x, at(x, z), z, size, rng, count=n, sink=.4)
    scatter_tufts(g, at, rng, ((-3.0, 3.0), (2.9, 2.9), (3.2, -.4), (-1.0, 3.3), (1.3, -3.2), (-3.3, -2.0)), .16,
                  per=3)


# -- crag -------------------------------------------------------------------------

def tower(g, rng, x, z, radius, top, lean, sides=7, turn=0.0):
    """A weathered rock pinnacle: stacked strata with ledges and a broken head."""
    angles = [turn + tau * i / sides + rng.uniform(-.24, .24) for i in range(sides)]
    bulge = [rng.uniform(.78, 1.2) for _ in range(sides)]
    levels = ((-.02, 1.22), (.13, 1.02), (.3, .93), (.33, .76), (.52, .73), (.55, .59), (.74, .56), (.77, .44),
              (.93, .36))
    rows = []
    for k, (f, r) in enumerate(levels):
        y = EDGE + (top - EDGE) * f
        row = []
        for i, a in enumerate(angles):
            wobble = 1 + rng.uniform(-.09, .09)
            tilt = (top - EDGE) * .035 * sin(a * 2 + k) if 0 < k < len(levels) - 1 else 0
            if k == len(levels) - 1:
                tilt = (top - EDGE) * .07 * sin(a + turn * 3)
            d = radius * r * bulge[i] * wobble
            row.append((x + lean[0] * f + cos(a) * d, y + tilt, z + lean[1] * f + sin(a) * d))
        rows.append(row)
    s = K.Surf()
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(sides):
            j = (i + 1) % sides
            mid = Vector(a[i]) + Vector(a[j]) + Vector(b[i]) + Vector(b[j])
            out = mid / 4 - Vector((x + lean[0] * levels[k][0], mid.y / 4, z + lean[1] * levels[k][0]))
            s.quad(a[i], a[j], b[j], b[i], (out.x, .3 * out.length, out.z))
    head = (x + lean[0] * 1.05, top, z + lean[1] * 1.05)
    last = rows[-1]
    for i in range(sides):
        s.tri(head, last[i], last[(i + 1) % sides], (0, 1, 0))

    def paint(c, n):
        band = int((c.y + .12 * sin(c.x * 3 + c.z * 2)) / .62) % len(K.STRATA)
        if n.y > .72:
            return K.ROCK[3] if (c.x * 3.1 + c.z * 2.3 + c.y) % 1 < .72 else '#7a8f4c'
        return K.STRATA[band] if n.y > -.2 else K.ROCK[0]
    s.write(g, paint)


def crag(g, rng):
    def height(x, z):
        fade = K.smooth(min(4 - abs(x), 4 - abs(z)) / 1.1)
        d = hypot(x, z + .1)
        mound = .78 * K.smooth((3.1 - d) / 2.3)
        return EDGE + fade * (mound + (K.fbm(x * 1.3, z * 1.3, 71) - .45) * .3 * K.smooth((3.4 - d) / 1.5))
    surf = grid(11, height, 72)
    rocky = lambda x, z: hypot(x, z + .1) + (K.fbm(x * 1.2, z * 1.2, 73) - .5) * 2.0
    surf.contour(lambda p: K.grass_field(p.x, p.z), K.GRASS_LEVELS)
    surf.contour(lambda p: rocky(p.x, p.z), (2.35, 2.65))

    def paint(c, n):
        d = rocky(c.x, c.z)
        if d < 2.35:
            return K.SCREE[1] if K.fbm(c.x * 2, c.z * 2, 74) > .55 else K.SCREE[0]
        if d < 2.65:
            return '#8a8b5c'
        return K.grass_paint(K.grass_field(c.x, c.z))
    surf.write(g, paint)
    soil_skirt(g, height)
    at = Ground(surf)
    tower(g, rng, -.15, -.5, 1.05, 5.12, (.18, -.12), 8, .3)
    tower(g, rng, 1.3, .35, .82, 3.75, (.22, .06), 7, 1.4)
    tower(g, rng, -1.5, .25, .78, 3.05, (-.22, .1), 7, 2.3)
    tower(g, rng, .2, 1.45, .55, 1.95, (.06, .2), 6, .9)
    tower(g, rng, -1.0, -1.65, .62, 2.5, (-.12, -.2), 6, 4.1)
    tower(g, rng, .95, -1.25, .5, 2.85, (.2, -.16), 6, 2.7)
    for x, z, size, n in ((-.85, 1.15, .4, 4), (1.75, -.85, .36, 3), (-2.25, -.75, .3, 3), (1.15, 1.75, .28, 3),
                          (.1, -2.25, .3, 3), (2.6, 1.5, .2, 3), (-2.4, 1.85, .22, 3),
                          (-.45, 2.55, .15, 2)):
        K.stones(g, x, at(x, z), z, size, rng, count=n, sink=.35)
    scatter_tufts(g, at, rng, ((-2.9, -2.4), (2.9, 2.7), (-2.9, 2.9), (3.0, -.6), (.7, 2.9), (-3.1, .3),
                               (2.0, -2.9)), .17, per=4)


# -- slope ------------------------------------------------------------------------

def cut_wall(g, rng, line, out, seed):
    """One side of the earth under a ramp, drawn flat in (along, height)."""
    axis = 0 if out[2] else 2
    line = sorted(line, key=lambda p: p[axis])
    u = [p[axis] for p in line]
    fixed = line[0][2 - axis]

    def top(v):
        for a, b in zip(line, line[1:]):
            if a[axis] <= v <= b[axis]:
                return K.mix(a[1], b[1], (v - a[axis]) / (b[axis] - a[axis]))
        return line[-1][1]
    outline = [(v, 0) for v in u] + [(p[axis], p[1]) for p in reversed(line)]
    shapes = []
    for level, thick, paint in ((.55, .6, K.SOIL[1]), (1.55, .45, '#775a43'), (2.35, .5, K.SOIL[2])):
        upper, lower = [], []
        for i in range(25):
            v = -4 + 8 * i / 24
            wave = level + .16 * sin(v * 1.25 + seed) + .07 * sin(v * 3.1 + level)
            roof = top(v) - .2
            a, b = min(wave, roof), min(wave + thick, roof + .02)
            if b - a > .06:
                lower.append((v, a))
                upper.append((v, b))
        if len(lower) > 2:
            shapes.append((lower + upper[::-1], paint))
    turf = [(p[axis], p[1]) for p in line]
    shapes.append((turf + [(v, y - .09 - .04 * K.rand(i, seed, 7)) for i, (v, y) in reversed(list(enumerate(turf)))],
                   '#5d7a38'))
    for i, (v, frac, size) in enumerate(((-2.7, .35, .2), (-.6, .62, .26), (.9, .3, .16), (2.4, .55, .3),
                                         (3.1, .22, .18))):
        v += seed * .23 - .4
        y = frac * top(v)
        if y > size and y + size < top(v) - .2:
            shapes.append((K.lump(v, y, size, size * .62, seed * 10 + i), ('#8b837a', '#9a9186')[i % 2]))

    def place(v, y):
        return (v, y, fixed) if axis == 0 else (fixed, y, v)
    K.panel(g, outline, shapes, place, K.SOIL[0], out)


def slope(g, rng):
    def height(x, z):
        fade = K.smooth(min(4 - abs(x), 4 - abs(z)) / 1.3)
        return .14 + (z + 4) * (3.18 / 8) + (K.fbm(x * .85, z * .85, 81) - .5) * .34 * fade
    surf = grid(12, height, 82)
    bare = lambda x, z: K.fbm(x * .75 + 4, z * 1.5, 83) - .3 * (1 - K.smooth(min(4 - abs(x), 4 - abs(z)) / 1.4))
    surf.contour(lambda p: K.grass_field(p.x, p.z), K.GRASS_LEVELS)
    surf.contour(lambda p: bare(p.x, p.z), (.68, .73))

    def paint(c, n):
        v = bare(c.x, c.z)
        if v > .73:
            return '#a08662'
        if v > .68:
            return '#8b8a4b'
        return K.grass_paint(K.grass_field(c.x, c.z))
    surf.write(g, paint)
    # The cut earth under the ramp: wavy strata and a few buried stones.
    for k, (line, out) in enumerate(K.borders(13, height)):
        cut_wall(g, rng, line, out, k)
    at = Ground(surf)
    for x, z, size, n in ((-2.2, 1.4, .3, 3), (2.4, -.9, .24, 3), (.5, 2.8, .18, 2), (-1.0, -2.4, .13, 2)):
        K.stones(g, x, at(x, z), z, size, rng, count=n, sink=.42)
    scatter_tufts(g, at, rng, ((-2.8, -2.0), (1.4, -2.6), (-.35, .3), (2.7, 1.9), (-2.9, 3.0), (1.3, 1.0),
                               (3.1, -2.9), (-1.5, 2.2)), .17, per=4)
    rng.random()
    scatter_tufts(g, at, rng, ((.8, -1.2), (-1.8, -.05), (2.0, 2.9)), .13, per=1, flowers=('#f0e6c8', '#e9bd4f'))


# -- island -----------------------------------------------------------------------

def palm(g, rng, x, y, z, height, bend, turn=0.0):
    s = K.Surf()
    path = [(x + bend[0] * t * t, y + height * t, z + bend[1] * t * t) for t in (0, .25, .5, .75, 1)]
    K.tube(s, path, [.085, .07, .062, .056, .05], 6)
    s.contour(lambda p: ((p.y - y) * 6) % 1, (.5,))
    s.write(g, lambda c, n: '#8a6c4a' if ((c.y - y) * 6) % 1 < .5 else '#9d7d57')
    top = Vector(path[-1])
    for i in range(7):
        a = turn + tau * i / 7 + rng.uniform(-.2, .2)
        out, side = Vector((cos(a), 0, sin(a))), Vector((-sin(a), 0, cos(a)))
        length = .78 + rng.uniform(-.1, .12)
        spine = [top + out * (length * t) + Vector((0, .3 * t - .62 * t * t, 0)) for t in (0, .28, .55, .8, 1)]
        widths = (.03, .17, .17, .11, 0)
        points, faces = [], []
        for p, w in zip(spine, widths):
            points += [p + side * w - Vector((0, w * .35, 0)), p + Vector((0, .028, 0)),
                       p - side * w - Vector((0, w * .35, 0))]
        for k in range(len(spine) - 1):
            b = k * 3
            faces += [(b, b + 3, b + 4, b + 1), (b + 1, b + 4, b + 5, b + 2)]
        g.add([tuple(p) for p in points[:-3]] + [tuple(spine[-1])],
              [tuple(min(v, len(points) - 3) for v in f) if max(f) < len(points) - 3 else
               tuple(dict.fromkeys(min(v, len(points) - 3) for v in f)) for f in faces],
              ('#3f7a3c', '#549444', '#69a84b')[i % 3])
    for i in range(3):
        a = turn + i * 2.1
        K.stone(g, (top.x + cos(a) * .08, top.y - .09, top.z + sin(a) * .08), (.07, .075, .07), rng,
                ('#5b4029', '#6b4c31', '#7a5a3b', '#8a6946'), floor=-1.2)


def island(g, rng):
    border = K.perimeter(16)
    centre = (.05, -.1)

    def shore(a):
        return 2.72 * (1 + .1 * sin(2 * a + 1) + .08 * sin(3 * a - .6) + .05 * sin(5 * a + 2))

    def height(x, z, off):
        inner = max(0, 1 - hypot(x - centre[0] + .35, z - centre[1] + .25) / 2.0)
        if off <= -.82:
            return .5 + .92 * K.smooth(inner * 1.15) + (K.fbm(x * 1.6, z * 1.6, 91) - .5) * .16
        if off <= -.7:
            return .35
        if off < 0:
            return .15 + .2 * (-off / .7) ** 1.3
        calm = K.smooth(min(4 - abs(x), 4 - abs(z)) / .5) * K.smooth(off / .5)
        return EDGE + (K.fbm(x * 1.7, z * 1.7, 92) - .5) * .075 * calm

    s = K.Surf()
    offsets = ((-1.95, 4), (-1.35, 4), (-.82, 1), (-.7, 1), (-.38, 2), (-.16, 1), (.0, 1), (.13, 1), (.52, 2),
               (1.0, 2), (None, 1))

    def ring_point(i, off):
        px, pz = border[i]
        dx, dz = px - centre[0], pz - centre[1]
        full = hypot(dx, dz)
        if off is None:
            return (px, EDGE, pz)
        a = atan2(dz, dx)
        edge = shore(a)
        r = edge + off + (K.rand(i, int(off * 10) + 40, 93) - .5) * .09
        r = max(.25, min(r, full - .12))
        x, z = centre[0] + dx / full * r, centre[1] + dz / full * r
        x, z = max(-3.9, min(3.9, x)), max(-3.9, min(3.9, z))
        return (x, height(x, z, off), z)

    top = (centre[0] - .35, 1.42, centre[1] - .25)
    previous = None
    for off, step in offsets:
        current = [(i, ring_point(i, off)) for i in range(0, 64, step)]
        if previous is None:
            for k, (_, p) in enumerate(current):
                s.tri(top, p, current[(k + 1) % len(current)][1], (0, 1, 0))
        else:
            stitch(s, previous, current)
        previous = current

    def paint(c, n):
        dx, dz = c.x - centre[0], c.z - centre[1]
        off = hypot(dx, dz) - shore(atan2(dz, dx))
        if off < -.82:
            v = K.fbm(c.x * .9, c.z * .9, 94)
            return K.GRASS[0] if v < .38 else K.GRASS[2] if v > .6 else K.GRASS[1]
        if off < -.7:
            return '#7a6a44' if c.y < .47 else K.GRASS[0]
        if off < -.19:
            return K.SAND[2] if K.fbm(c.x * 1.4, c.z * 1.4, 95) > .55 else K.SAND[1]
        if off < -.02:
            return K.WET
        if off < .12:
            return K.FOAM
        if off < .5:
            return K.WATER[3]
        if off < .98 and min(4 - abs(c.x), 4 - abs(c.z)) > .25:
            return K.WATER[2]
        return '#257f98' if deep(c.x, c.z) < .36 else K.WATER[1]
    def deep(x, z):
        return K.edge_blend(x, z, K.fbm(x * .8, z * .8, 96), 1.0)
    far = lambda p: hypot(p.x - centre[0], p.z - centre[1]) - shore(atan2(p.z - centre[1], p.x - centre[0]))
    s.contour(lambda p: deep(p.x, p.z) if far(p) > .9 else .5, (.36,))
    s.write(g, paint)
    for line, out in K.borders(16, lambda x, z: EDGE):
        K.skirt(g, line, out, lambda c, n: '#175a73' if c.y < .09 else K.WATER[0], (.09,))
    at = Ground(s)
    for x, z, size, n in ((2.05, 1.45, .28, 4), (-2.2, -1.25, .22, 3), (-.2, 2.45, .13, 3), (.75, -.55, .17, 2)):
        K.stones(g, x, at(x, z), z, size, rng, count=n, sink=.3)
    for x, z, size, n in ((-3.25, 2.6, .2, 3), (2.95, -2.75, .15, 2)):
        K.stones(g, x, EDGE, z, size, rng, count=n, sink=.35)
    palm(g, rng, -.65, at(-.65, -.45) - .1, -.45, .72, (.4, -.2), .3)
    palm(g, rng, .15, at(.15, .1) - .1, .1, .52, (.5, .28), 1.4)
    K.shrub(g, -1.15, at(-1.15, .35) - .08, .35, .36, rng)
    K.shrub(g, .55, at(.55, -1.05) - .06, -1.05, .28, rng)
    for x, z in ((.9, .55), (-.9, -1.2)):
        for i in range(3):
            px, pz = x + rng.uniform(-.25, .25), z + rng.uniform(-.25, .25)
            K.tuft(g, px, at(px, pz), pz, rng.uniform(.13, .21), rng)


DESIGNS = {'ground': ground, 'hill': hill, 'dune': dune, 'mountain': mountain, 'crag': crag, 'slope': slope,
           'island': island}
