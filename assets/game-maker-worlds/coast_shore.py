"""4 m shore tiles: beaches, the cove and the sea floor (MIT).

All beaches share one cross section ``height(w)``: w is the distance seaward,
dry sand up to the waterline at w = 1 and water steps beyond. Along the joining
sides w equals the plain coordinate, so the tiles meet exactly.
"""
from math import cos, hypot, pi, sin
import land_kit as K
import coast_kit as C

LAND, EDGE = .35, 2.4
LEVELS = (-.4, .4, .68, 1.0, 1.14, 1.3, 1.36, 1.6, 1.95)


def height(w):
    if w <= -.4:
        return LAND
    if w <= .4:
        return K.mix(LAND, .24, K.smooth((w + .4) / .8))
    if w <= 1.0:
        return K.mix(.24, C.SEA, (w - .4) / .6)
    return C.SEA


def paint(w, x, z, patch):
    if w < .4:
        return C.DRY[2] if patch > .63 else C.DRY[0] if patch < .36 else C.DRY[1]
    if w < .68:
        return C.DAMP
    if w < 1.0:
        return C.WET
    if w < 1.14 or 1.3 < w < 1.36:
        return C.FOAM
    if w < 1.3 or w < 1.6:
        return C.LAGOON[0]
    if w < 1.95:
        return C.LAGOON[1]
    return C.LAGOON[2]


def shore(g, outline, w, fade, seed):
    """Sand falling into the sea; ``fade(x, z)`` is 0 on the joining sides."""
    def field(x, z):
        return w(x, z) + (K.fbm(x * 1.5, z * 1.5, seed) - .5) * .42 * fade(x, z)

    def patch(x, z):
        return K.mix(.5, K.fbm(x * 1.1, z * 1.1, seed + 3), fade(x, z))
    surf = C.domain(outline, .42, seed + 1)
    surf.contour(lambda p: field(p.x, p.z), LEVELS)
    surf.contour(lambda p: patch(p.x, p.z) if field(p.x, p.z) < .4 else .5, (.36, .63))

    def level(x, z):
        value = field(x, z)
        y = height(value)
        if value > 1.0:
            y += (K.vnoise(x * 2.4, z * 2.4, seed + 5) - .5) * .034 * fade(x, z) * K.smooth((value - 1.0) / .3)
        elif value < .3:
            y += (K.vnoise(x * 1.9, z * 1.9, seed + 6) - .5) * .045 * fade(x, z)
        return y
    C.lift(surf, level)
    surf.write(g, lambda c, n: paint(field(c.x, c.z), c.x, c.z, patch(c.x, c.z)))
    C.walls(g, surf, lambda c, n: paint(field(c.x, c.z), c.x, c.z, .5) if field(c.x, c.z) >= 1.0
            else '#b8955f')
    return field


def ground(field, x, z):
    return height(field(x, z))


def flotsam(g, rng, field, shells, stars, tufts, pebbles):
    for i, (x, z) in enumerate(shells):
        y = ground(field, x, z) + .004
        if i % 3 == 2:
            C.cone_shell(g, x, y - .02, z, .075, i * 2.1, C.SHELLS[2])
        else:
            C.shell(g, x, y, z, .1 - .015 * (i % 2), i * 1.7, C.SHELLS[1 + i % 3])
    for i, (x, z) in enumerate(stars):
        C.starfish(g, x, ground(field, x, z) + .008, z, .19 - .03 * (i % 2), i * 1.3, C.STARS[i % 3])
    for i, (x, z, h) in enumerate(tufts):
        C.tuft(g, x, ground(field, x, z), z, h, rng)
        C.tuft(g, x + .17, ground(field, x + .17, z + .08), z + .08, h * .66, rng)
    for i, (x, z, s) in enumerate(pebbles):
        C.rock(g, x, ground(field, x, z) - .02, z, s, rng, count=2 if s < .1 else 3)


def tide(g, rng, field, path, glints):
    """A wrack line along the damp sand and a few glints on the water."""
    pts = []
    for (ax, az), (bx, bz) in zip(path, path[1:]):
        for i in range(7):
            t = (i + rng.random() * .6) / 7
            pts.append((K.mix(ax, bx, t) + rng.uniform(-.05, .05), K.mix(az, bz, t) + rng.uniform(-.09, .09)))
    C.wrack(g, pts, lambda x, z: ground(field, x, z), rng)
    for i, (x, z) in enumerate(glints):
        C.glint(g, x, z, .09 + .04 * (i % 3), .25 * sin(i * 2.1))


def surf_rocks(g, rng, spots):
    for i, (x, z, s) in enumerate(spots):
        C.foam_ring(g, x, z, s * 1.55, 30 + i)
        C.rock(g, x, C.SEA - .04, z, s, rng, count=3, sink=.3)


def beach_straight(g, rng):
    fade = lambda x, z: K.smooth(min((2 - abs(x)) / .7, (z + 2) / .5))
    field = shore(g, K.rect(-2, 2, -2, EDGE), lambda x, z: z, fade, 201)
    # A dune shoulder with a boulder group, a log across the drift line.
    C.rock(g, -1.2, LAND - .03, -1.25, .42, rng, count=3, sink=.22)
    C.driftwood(g, .55, ground(field, .55, -.25) - .02, -.25, 1.5, .28, .1, rng)
    flotsam(g, rng, field,
            shells=((.2, .5), (-.55, .2), (1.35, .55), (-1.5, .66), (.95, .1), (-.1, -1.1)),
            stars=((-.95, .5), (1.6, -.15)),
            tufts=((-1.65, -1.6, .46), (-.55, -1.55, .34), (1.45, -1.5, .5), (1.05, -.95, .3), (-1.7, -.55, .28)),
            pebbles=((.15, -.75, .09), (-.3, -.35, .06), (1.7, .2, .07)))
    surf_rocks(g, rng, ((-1.25, 1.55, .24), (1.3, 1.85, .15)))
    C.crab(g, .85, ground(field, .85, .42), .42, .11, 1.9)
    C.bottle(g, -.3, ground(field, -.3, .28) - .035, .28, 2.6)
    C.plank(g, 1.2, ground(field, 1.2, -.75), -.75, 1.1, .62, .17, rng)
    tide(g, rng, field, ((-1.72, .3), (.1, .12), (1.72, .32)),
         ((-.4, 1.75), (.55, 1.55), (-1.7, 2.0), (.1, 2.15), (1.65, 1.45), (.85, 2.2)))


def beach_corner(g, rng):
    turn = -.2

    def w(x, z):
        if x > turn and z > turn:
            return turn + hypot(x - turn, z - turn)
        return max(x, z)
    r = EDGE - turn
    arc = [(turn + r * cos(a), turn + r * sin(a)) for a in (pi / 2 * i / 10 for i in range(11))]
    outline = [(-2, -2), (EDGE, -2)] + arc + [(-2, EDGE)]
    fade = lambda x, z: K.smooth(min(x + 2, z + 2) / .7)
    field = shore(g, outline, w, fade, 221)
    C.rock(g, -1.25, LAND - .03, -1.15, .42, rng, count=3, sink=.22)
    C.driftwood(g, -.35, ground(field, -.35, .05) - .02, .05, 1.45, -.75, .095, rng)
    flotsam(g, rng, field,
            shells=((.55, -.55), (-.6, .55), (.15, .2), (-1.4, .55), (.5, -1.45), (-1.0, -.3)),
            stars=((.45, .05), (-1.5, -.1)),
            tufts=((-1.65, -1.6, .48), (-.4, -1.55, .34), (-1.6, -.65, .32), (-.8, -1.05, .26), (.1, -1.6, .42)),
            pebbles=((-.3, -.7, .09), (-1.1, .15, .06), (.25, -1.0, .07)))
    surf_rocks(g, rng, ((1.45, 1.05, .24), (-.55, 1.75, .15), (1.8, -1.0, .14)))
    C.crab(g, .2, ground(field, .2, .5), .5, .11, .8)
    C.bottle(g, .5, ground(field, .5, -.1) - .035, -.1, -2.4)
    C.plank(g, -1.3, ground(field, -1.3, .45), .45, -.2, .6, .17, rng)
    tide(g, rng, field, ((-1.72, .32), (-.4, .22), (.25, -.3), (.3, -1.72)),
         ((-.9, 1.8), (.6, 1.65), (1.6, .5), (1.85, -.3), (-1.7, 2.05), (1.2, 1.75)))


def coast_inlet(g, rng):
    """A sheltered cove between two sandy arms with rocks on their heads."""
    def bay(x):
        return 2.05 * K.smooth(1 - abs(x) / 1.75) ** .85

    def w(x, z):
        # The cove ends before the back edge, which stays dry and level.
        return z + bay(x) * K.smooth((z + 2) / .9)
    fade = lambda x, z: K.smooth(min((2 - abs(x)) / .45, (z + 2) / .5))
    field = shore(g, K.rect(-2, 2, -2, EDGE), w, fade, 241)
    # Rock arms guard the mouth.
    for side, big in ((-1, .33), (1, .29)):
        C.foam_ring(g, side * 1.3, 1.35, big * 1.5, 61 + side)
        C.rock(g, side * 1.3, C.SEA - .03, 1.35, big, rng, count=4, sink=.2)
        C.rock(g, side * 1.55, ground(field, side * 1.55, .55) - .05, .55, big * .72, rng, count=3, sink=.25)
        C.rock(g, side * 1.05, C.SEA - .05, 1.95, .14, rng, count=2)
    C.driftwood(g, -.15, ground(field, -.15, -1.3) - .02, -1.3, 1.15, .15, .085, rng)
    flotsam(g, rng, field,
            shells=((.45, -1.4), (-.7, -1.15), (1.2, -.45), (-1.3, -.1), (.75, -.95)),
            stars=((.15, -1.7), (-1.45, .35)),
            tufts=((-1.6, -1.55, .29), (1.55, -1.6, .28), (-1.05, -1.7, .22), (1.6, -.8, .24), (-1.7, -.75, .2),
                   (.8, -1.75, .18)),
            pebbles=((.95, -1.35, .08), (-.55, -1.65, .06)))
    C.crab(g, -.55, ground(field, -.55, -1.45), -1.45, .1, 1.3)
    C.plank(g, 1.35, ground(field, 1.35, -1.15), -1.15, 2.0, .6, .16, rng)
    C.bottle(g, -1.15, ground(field, -1.15, -.75) - .035, -.75, .4)
    tide(g, rng, field, ((-1.72, .28), (-1.05, -.35), (-.35, -1.12), (.35, -1.12), (1.05, -.35), (1.72, .28)),
         ((0, .2), (-.45, .9), (.5, 1.2), (0, 1.9), (-.7, 2.1), (.75, 2.15), (.2, -.4)))


# -- sea floor ------------------------------------------------------------------------

def floor_tile(g, seed, amp=.028, calm=None):
    """Rippled sand, 4 x 4 m, flat along its border; returns the height function."""
    calm = calm or (lambda x, z: 1.0)

    def inner(x, z):
        return K.smooth(min(2 - abs(x), 2 - abs(z)) / .45) * calm(x, z)
    period = .46
    count = 18

    def row_z(j, x):
        z = -2 + 4 * j / count
        if j in (0, count):
            return z
        wave = .11 * sin(x * 2.1 + seed) + .06 * sin(x * 4.6 + j * .7)
        return z + wave * K.smooth((2 - abs(x)) / .5)

    def level(j, x, z):
        crest = amp if j % 2 else -amp
        return LAND + crest * inner(x, z)
    columns = 12
    surf = K.Surf()
    rows = []
    for j in range(count + 1):
        row = []
        for i in range(columns + 1):
            x = -2 + 4 * i / columns
            z = row_z(j, x)
            row.append((x, level(j, x, z), z))
        rows.append(row)
    bands = []
    for j in range(count):
        start = len(surf.t)
        for i in range(columns):
            surf.quad(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i], (0, 1, 0))
        bands.append((start, len(surf.t)))
    colors = []
    for j, (a, b) in enumerate(bands):
        for k in range(a, b):
            c = sum((surf.v[i] for i in surf.t[k]), surf.v[0] * 0) / 3
            patch = K.fbm(c.x * .9, c.z * .9, seed + 4)
            tone = 0 if patch < .4 else 2 if patch > .66 else 1
            if inner(c.x, c.z) < .5:
                tone = 1
            colors.append((C.DRY if j % 2 else ('#d7bb80', '#dfc48a', '#e6cf97'))[tone])
    surf.write(g, colors)
    C.walls(g, surf, '#b8955f')
    return lambda x, z: LAND + amp * .2 * inner(x, z)


def sea_grass(g, x, y, z, height_, rng, colour):
    """A clump of long waving blades."""
    for i in range(5):
        a = i * 1.35 + rng.uniform(-.3, .3)
        d = (cos(a), sin(a))
        base = (x + d[0] * .05, y - .04 - .006 * i - rng.random() * .004, z + d[1] * .05)
        h = height_ * rng.uniform(.65, 1.0) if i else height_
        lean = rng.uniform(.1, .24)
        mid = (base[0] + d[0] * lean * .35, y + h * .55, base[2] + d[1] * lean * .35)
        tip = (base[0] + d[0] * lean, y + h, base[2] + d[1] * lean)
        side = (-d[1] * .032, 0, d[0] * .032)
        verts = [(base[0] + side[0], base[1], base[2] + side[2]), (base[0] - side[0], base[1], base[2] - side[2]),
                 (base[0] + d[0] * .02, base[1], base[2] + d[1] * .02),
                 (mid[0] + side[0], mid[1], mid[2] + side[2]), (mid[0] - side[0], mid[1], mid[2] - side[2]),
                 (mid[0] + d[0] * .018, mid[1], mid[2] + d[1] * .018), tip]
        g.add(verts, [(0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5), (3, 4, 6), (4, 5, 6), (5, 3, 6), (0, 2, 1)], colour)


def seabed(g, rng):
    at = floor_tile(g, 261)
    C.rock(g, -.95, LAND - .05, -.65, .34, rng, count=4, sink=.2)
    C.rock(g, 1.25, LAND - .04, 1.1, .22, rng, count=3, sink=.25)
    for i, (x, z, h) in enumerate(((-1.45, -.3, .36), (-.5, -1.0, .3), (.95, 1.45, .34), (1.5, .75, .28),
                                   (1.35, -1.35, .38), (1.05, -1.55, .26), (-1.3, 1.35, .32), (-.95, 1.55, .24),
                                   (.15, .05, .22))):
        sea_grass(g, x, at(x, z), z, h, rng, ('#2f8a63', '#4a9d5a', '#76ad52')[i % 3])
    for i, (x, z) in enumerate(((.45, -.45), (-.3, 1.0), (1.55, -.35), (-1.55, .55))):
        C.starfish(g, x, at(x, z) + .012, z, .22 - .025 * i, i * 1.9, C.STARS[i % 3])
    for i, (x, z) in enumerate(((-.15, -.3), (.8, .55), (-.8, .35), (.3, -1.5), (-1.6, -1.45), (.6, 1.05),
                                (1.7, -.95), (-.45, 1.65))):
        if i % 3 == 1:
            C.cone_shell(g, x, at(x, z) - .012, z, .09, i * 2.3, C.SHELLS[2])
        else:
            C.shell(g, x, at(x, z) + .006, z, .12 - .012 * (i % 3), i * 1.4, C.SHELLS[1 + i % 3])
    C.driftwood(g, .35, at(.35, .35) - .045, .35, .85, 2.4, .06, rng)
    C.amphora(g, -1.25, at(-1.25, -1.1) - .08, -1.1, .5, 1.05)
    C.plank(g, .85, at(.85, -.95) - .012, -.95, -.5, .8, .18, rng)
    C.urchin(g, -.6, at(-.6, -.45), -.45, .1, rng)
    C.urchin(g, .75, at(.75, .1), .1, .08, rng)
    C.urchin(g, -.35, at(-.35, 1.45), 1.45, .09, rng)
    C.crab(g, .55, at(.55, 1.5), 1.5, .1, -2.0)
    for i in range(34):
        x, z = -1.8 + 3.6 * K.rand(i, 1, 281), -1.8 + 3.6 * K.rand(i, 2, 282)
        K.stone(g, (x, at(x, z) + .004, z), (.04 + .03 * K.rand(i, 3), .03, .035), rng,
                (('#b98a78', '#cf9f8a', '#e3b7a0', '#f2d3bd'), ('#8d7a62', '#a8937a', '#c4b097', '#ded0b8'))[i % 2],
                floor=-.5)


DESIGNS = {'beach-straight': beach_straight, 'beach-corner': beach_corner, 'coast-inlet': coast_inlet,
           'seabed': seabed}
