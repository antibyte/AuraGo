"""Water pieces: river, bend, junction and lake with shaped banks (MIT).

One cross section serves all of them, measured outwards from the middle of the
stream: deep water, shallows, a wet edge, a sand lip that rises above the water
and a turf shoulder that falls to the ground. Water lies at .10 m as before.
"""
from math import cos, hypot, pi, sin, tau
from mathutils import Vector
import land_kit as K
from solids import tone

LEVEL = .10
# (distance from the centre line, height, colour of the band that ENDS here, wave)
CUT = ((0.0, LEVEL, None, 1), (.5, LEVEL, K.WATER[0], 1), (1.0, LEVEL, K.WATER[1], 1),
       (1.34, LEVEL, K.WATER[2], .4), (1.45, LEVEL, K.WATER[3], 0), (1.5, .098, K.FOAM, 0),
       (1.57, .172, K.WET, 0), (1.69, .185, K.SAND[1], 0), (1.82, .14, K.GRASS[2], 0), (1.95, .012, K.GRASS[1], 0))


def bank_paint(band, x, z):
    if band == K.SAND[1] and K.fbm(x * 2.1, z * 2.1, 121) > .6:
        return K.SAND[2]
    if band in (K.GRASS[1], K.GRASS[2]):
        v = K.fbm(x * 1.6, z * 1.6, 122)
        return K.GRASS[0] if v < .36 else K.GRASS[2] if v > .62 else K.GRASS[1]
    return band


def sweep(g, rows, cuts, calm, seed=123, stretch=None):
    """Skin cross sections; ``rows[i](d)`` is the plan point at distance d.

    ``calm(i)`` (0..1) stills the water towards the ends so pieces meet flush.
    ``stretch(i, d)`` may move bank vertices sideways (ragged shoreline).
    """
    grid = []
    for i, row in enumerate(rows):
        line = []
        for k, (d, y, _, waves) in enumerate(cuts):
            if stretch and d >= 1.3:
                d = d + stretch(i, k) * calm(i)
            x, z = row(d)
            if waves and d > 0:
                y += (K.vnoise(x * 1.7 + seed, z * 1.7, 124) - .5) * .05 * waves * calm(i)
            elif d > 1.55 and y > .1:
                y += (K.rand(i, k, seed) - .5) * .035 * calm(i)
            line.append((x, y, z))
        grid.append(line)
    for k in range(len(cuts) - 1):
        band = cuts[k + 1][2]
        if band is None:
            continue
        s = K.Surf()
        for i in range(len(grid) - 1):
            a, b = grid[i], grid[i + 1]
            s.quad(a[k], a[k + 1], b[k + 1], b[k], (0, 1, 0))
        water = band in K.WATER or band == K.FOAM

        def paint(c, n, band=band, water=water):
            if water:
                if band != K.FOAM and n.y < .99985 and (n.x + n.z) > .004:
                    return tone(band, 1.07)
                return band
            return bank_paint(band, c.x, c.z)
        s.write(g, paint)
    return grid


def section_end(g, line, out):
    """The cut face where a stream leaves its tile: water over a sandy bed."""
    s = K.Surf()
    for a, b in zip(line, line[1:]):
        s.quad((a[0], 0, a[2]), (b[0], 0, b[2]), b, a, out)
    s.contour(lambda p: p.y, (.045,))
    s.write(g, lambda c, n: '#8a6c4a' if c.y < .045 else '#1b5f78' if abs(c.y) < .09 else '#86704f')


def foam(g, rows, calm, spots):
    """Short streaks that show which way the water runs, a hair above it."""
    for i, d, length in spots:
        i = min(i, len(rows) - 2)
        a, b = Vector(rows[i](d)), Vector(rows[i + 1](d + .03))
        b = a.lerp(b, length)
        side = Vector((-(b - a).y, (b - a).x)).normalized() * .022
        y = LEVEL + .016
        p = [a, a.lerp(b, .5) + side, b, a.lerp(b, .5) - side]
        points = [(q.x, y, q.y) for q in p]
        mid = a.lerp(b, .5)
        points += [(mid.x, LEVEL - .045, mid.y)]
        g.add(points, [(0, 1, 2), (0, 2, 3), (1, 0, 4), (2, 1, 4), (3, 2, 4), (0, 3, 4)], K.FOAM)


def reeds(g, x, z, rng, count=7, height=.42):
    for i in range(count):
        px, pz = x + rng.uniform(-.17, .17), z + rng.uniform(-.17, .17)
        h = height * (rng.uniform(.62, 1) if i else 1.06)
        lean = Vector((rng.uniform(-.07, .07), 0, rng.uniform(-.07, .07)))
        base = [(px + cos(k * tau / 3) * .022, .02, pz + sin(k * tau / 3) * .022) for k in range(3)]
        tip = (px + lean.x, .06 + h, pz + lean.z)
        g.add(base + [tip], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], ('#5f8a3a', '#78a043', '#8fae4c')[i % 3])
        if i % 3 == 0:
            a = Vector((px, .02, pz)).lerp(Vector(tip), .72)
            r = .028
            head = [(a.x + r, a.y, a.z), (a.x, a.y, a.z + r), (a.x - r, a.y, a.z), (a.x, a.y, a.z - r),
                    (a.x, a.y + .075, a.z), (a.x, a.y - .075, a.z)]
            g.add(head, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)],
                  '#6b4a31')


def rocks(g, rng, spots, top=.56):
    for x, z, size, count in spots:
        K.stones(g, x, .125, z, size, rng, count=count, sink=.36)


def water_collider(g, center, size):
    g.colliders.append(dict(type='box', center=list(center), size=list(size)))


# -- river ------------------------------------------------------------------------

def straight_rows(path, side, count):
    return [lambda d, s=path.length * i / count: path.pt(side * d, s) for i in range(count + 1)]


def ragged(seed):
    return lambda i, k: (K.rand(i, k // 4, seed) - .5) * (.1 if k < 6 else .17) - (.02 if k == 9 else 0)


def ends_calm(count):
    return lambda i: min(1, min(i, count - i) / 1.6)


def stream(g, path, count, seed):
    calm = ends_calm(count)
    for side in (-1, 1):
        rows = straight_rows(path, side, count)
        grid = sweep(g, rows, CUT, calm, seed, ragged(seed + side + 5))
        section_end(g, grid[0], (0, 0, -1))
        out = Vector((path.pt(0, path.length)[0] - path.pt(0, path.length - .1)[0], 0,
                      path.pt(0, path.length)[1] - path.pt(0, path.length - .1)[1]))
        section_end(g, grid[-1], out)


def river(g, rng):
    path = K.Straight(-3, 3)
    stream(g, path, 12, 125)
    foam(g, straight_rows(path, 1, 12), None, ((2, .35, .8), (6, .85, .7), (9, .2, .6)))
    foam(g, straight_rows(path, -1, 12), None, ((4, .6, .7), (8, .95, .55)))
    rocks(g, rng, ((1.55, -1.7, .24, 3), (-1.62, .35, .28, 4), (1.56, 1.85, .2, 2), (-1.55, -2.5, .14, 2),
                   (.72, .9, .13, 1), (-1.6, 2.3, .12, 1)))
    reeds(g, -1.45, -1.15, rng)
    reeds(g, 1.47, .55, rng, 8, .48)
    reeds(g, -1.45, 1.6, rng, 5, .34)
    for x, z in ((1.75, -.6), (-1.74, -1.9), (-1.75, 1.0), (1.74, 2.55), (1.76, -2.4)):
        K.tuft(g, x, .15, z, .17, rng)
    water_collider(g, (.01783, .28792, 0.0), (3.92435, .57585, 6.24095))


def river_curve(g, rng):
    path = K.Arc(-3, -1.5, 3)
    stream(g, path, 13, 127)
    foam(g, straight_rows(path, 1, 13), None, ((2, .45, .8), (7, .9, .7), (10, .15, .7)))
    foam(g, straight_rows(path, -1, 13), None, ((4, .5, .7), (8, .25, .6)))

    def at(u, t):
        return path.pt(u, path.length * t)
    rocks(g, rng, [(*at(u, t), size, n) for u, t, size, n in
                   ((1.6, .22, .25, 3), (1.58, .66, .3, 4), (-1.6, .5, .22, 3), (1.6, .9, .13, 2),
                    (-1.56, .14, .13, 2), (.62, .42, .12, 1))])
    for u, t, n, h in ((1.45, .42, 8, .46), (-1.44, .76, 6, .38), (1.46, .8, 5, .34)):
        reeds(g, *at(u, t), rng, n, h)
    for u, t in ((1.75, .08), (1.74, .52), (-1.74, .3), (-1.76, .88), (1.76, .74)):
        x, z = at(u, t)
        K.tuft(g, x, .15, z, .17, rng)
    water_collider(g, (-.63199, .29031, .85018), (5.2042, .58062, 5.2608))


def corner_rows(sign, radius=2.2, count_in=2, count_arc=7, count_out=3):
    """Cross sections round one inner corner of the junction (sign: -1 lower, +1 upper).

    The centre line of the corner is a quarter circle of ``radius`` tangent to
    both streams; offsetting it by d gives the fillet of the bank.
    """
    rows = []
    for i in range(count_in + 1):
        z = sign * (3 - (3 - radius) * i / count_in)
        rows.append(lambda d, z=z: (d, z))
    for i in range(1, count_arc + 1):
        a = pi / 2 * i / count_arc
        rows.append(lambda d, a=a: (radius - (radius - d) * cos(a), sign * (radius - (radius - d) * sin(a))))
    for i in range(1, count_out + 1):
        x = radius + (4 - radius) * i / count_out
        rows.append(lambda d, x=x: (x, sign * d))
    return rows


def river_tee(g, rng):
    # West bank: one straight run.
    west = K.Straight(-3, 3)
    calm = ends_calm(12)
    grid = sweep(g, straight_rows(west, -1, 12), CUT, calm, 129, ragged(130))
    section_end(g, grid[0], (0, 0, -1))
    section_end(g, grid[-1], (0, 0, 1))
    # The two rounded corners towards the side arm.
    for sign in (-1, 1):
        rows = corner_rows(sign)
        count = len(rows) - 1
        wild = ragged(133 + sign)
        grid = sweep(g, rows, CUT, ends_calm(count), 131 + sign, lambda i, k: wild(i, k) * (.25 if 2 < i < 10 else 1))
        section_end(g, grid[0], (0, 0, sign))
        section_end(g, grid[-1], (1, 0, 0))
    # Open water between the three runs.
    edge = [corner_rows(-1)[i](0.0) for i in range(13)]
    other = [corner_rows(1)[i](0.0) for i in range(13)]
    # Both corners leave the west line at z = -2.2 / +2.2; close the loop along x = 0.
    west_side = [(0, z) for z in (2.0, 1.5, 1.0, .5, 0, -.5, -1.0, -1.5, -2.0)]
    outline = edge[2:] + other[::-1][1:-2] + west_side
    points = [(.4 + .42 * i + .13 * (j % 2), -1.68 + .42 * j) for i in range(5) for j in range(9)
              if .4 + .42 * i < 1.4 - abs(-1.68 + .42 * j) * .35 or abs(-1.68 + .42 * j) < .9]
    verts, tris, _ = K.triangulate(outline, [], points)
    inner = {(round(x * 500), round(z * 500)) for x, z in points}

    def surface(p):
        ripple = (K.vnoise(p.x * 1.7 + 129, p.y * 1.7, 124) - .5) * .04 \
            if (round(p.x * 500), round(p.y * 500)) in inner else 0
        return (p.x, LEVEL + ripple, p.y)
    s = K.Surf()
    for tri in tris:
        s.tri(*[surface(verts[i]) for i in tri], up=(0, 1, 0))
    # Where the streams meet the deep water swirls in a few soft patches.
    swirl = lambda x, z: K.fbm(x * .75 + 2, z * .75, 127) * K.smooth((2.3 - hypot(x - 1.1, z)) / 1.2)
    s.contour(lambda p: swirl(p.x, p.z), (.52,))
    s.write(g, lambda c, n: '#247a98' if swirl(c.x, c.z) > .52 else K.WATER[0])

    foam(g, straight_rows(west, -1, 12), None, ((2, .5, .8), (7, .85, .7), (10, .3, .6)))
    for sign in (-1, 1):
        foam(g, corner_rows(sign), None, ((3, .7, .9), (9, .35 if sign < 0 else .9, .7)))
    rocks(g, rng, ((-1.62, -.9, .28, 4), (-1.56, 1.9, .18, 3), (1.82, -1.86, .25, 3), (1.74, 1.78, .2, 3),
                   (3.35, -1.6, .15, 2), (-1.55, -2.45, .13, 2), (.35, .75, .12, 1)))
    reeds(g, -1.45, .55, rng, 8, .48)
    reeds(g, 2.45, 1.45, rng, 6, .38)
    reeds(g, 1.55, -2.45, rng, 6, .4)
    for x, z in ((-1.75, -1.9), (-1.74, 1.2), (1.95, -1.95), (2.9, 1.73), (3.5, -1.74)):
        K.tuft(g, x, .15, z, .17, rng)
    water_collider(g, (1.05033, .27524, 0.0), (5.98935, .55047, 6.24095))


# -- lake -------------------------------------------------------------------------

def lake(g, rng):
    count = 44

    def shore(a):
        r = 1 + .088 * sin(3 * a) + .06 * cos(5 * a)
        return Vector((5 * r * cos(a), 4 * r * sin(a)))

    def outward(a):
        t = shore(a + .01) - shore(a - .01)
        return Vector((t.y, -t.x)).normalized()

    # Distances are shifted so that 1.5 falls on the shore line of the old lake.
    cuts = ((-.5, LEVEL, None, 1), (.45, LEVEL, K.WATER[1], 1), (1.12, LEVEL, K.WATER[2], .5)) + CUT[4:]

    def row(a):
        # The deep end of each section is a shrunk shore (a plain offset folds in the bays).
        return lambda d: tuple(shore(a) * .56 if d < 0 else shore(a) + outward(a) * (d - 1.5))
    rows = [row(tau * i / count) for i in range(count)] + [row(0)]
    sweep(g, rows, cuts, lambda i: 1, 135, lambda i, k: (K.rand(i % count, k // 4, 136) - .5) * (.16 if k < 5 else .24))
    # Deep middle: an even scatter of facets, level along its rim.
    rim = [rows[i](-.5) for i in range(count)]
    outline = [(p[0], p[1]) for p in rim]
    points = []
    for i in range(-5, 6):
        for j in range(-4, 5):
            x = i * .85 + (K.rand(i, j, 137) - .5) * .5
            z = j * .85 + (K.rand(j, i, 138) - .5) * .5
            if (x / 3.7) ** 2 + (z / 2.7) ** 2 < 1:
                points.append((x, z))
    verts, tris, _ = K.triangulate(outline, [], points)
    inner = {(round(x * 500), round(z * 500)) for x, z in points}
    s = K.Surf()
    for tri in tris:
        corners = []
        for i in tri:
            p = verts[i]
            ripple = (K.vnoise(p.x * 1.7 + 135, p.y * 1.7, 124) - .5) * .045 \
                if (round(p.x * 500), round(p.y * 500)) in inner else 0
            corners.append((p.x, LEVEL + ripple, p.y))
        s.tri(*corners, up=(0, 1, 0))
    s.write(g, lambda c, n: tone(K.WATER[0], 1.07) if n.y < .99985 and (n.x + n.z) > .006 else K.WATER[0])

    for x, z, length, lean in ((-1.6, .7, .9, .1), (1.2, -1.2, .75, -.08), (2.3, 1.0, .6, .06), (-.4, -1.9, .5, 0)):
        foam(g, [lambda d, x=x, z=z: (x, z), lambda d, x=x, z=z, length=length, lean=lean: (x + length, z + lean)],
             None, ((0, 0, 1.0),))

    def at(a, off):
        return tuple(shore(a) + outward(a) * off)
    rocks(g, rng, [(*at(a, off), size, n) for a, off, size, n in
                   ((.35, .08, .34, 4), (1.3, .2, .2, 2), (2.45, .05, .4, 4), (3.4, .2, .18, 3),
                    (4.35, .12, .28, 3), (5.45, .1, .22, 3), (5.9, .25, .13, 2))])
    for a, off, n, h in ((1.0, -.08, 9, .48), (1.9, -.05, 6, .4), (3.0, -.1, 9, .46), (4.8, -.06, 7, .42)):
        reeds(g, *at(a, off), rng, n, h)
    for a in (.0, .75, 1.6, 2.2, 2.75, 3.8, 4.6, 5.15, 6.05):
        x, z = at(a, .27)
        K.tuft(g, x, .15, z, .18, rng)
    # Lily pads on the quiet side.
    for x, z, r in ((-2.9, -1.0, .2), (-2.45, -1.35, .15), (-3.05, -1.55, .12), (2.6, 1.55, .17), (2.2, 1.85, .12)):
        rim_points = [(x + r * cos(tau * i / 8), LEVEL + .032, z + r * sin(tau * i / 8)) for i in range(8)]
        g.add(rim_points + [(x, LEVEL - .03, z)], [(0, i + 1, i) for i in range(1, 7)] +
              [(i, (i + 1) % 8, 8) for i in range(8)], '#57893f')
        g.add([(x + .03, LEVEL + .02, z - .03), (x - .03, LEVEL + .02, z - .03), (x, LEVEL + .02, z + .04),
               (x, LEVEL + .085, z)], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], '#e8c8d0')
    water_collider(g, (.16227, .28827, -.29525), (11.36698, .57655, 9.24638))


DESIGNS = {'river': river, 'river-curve': river_curve, 'river-tee': river_tee, 'lake': lake}
