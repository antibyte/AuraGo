"""Rock pieces: cliff, cliff corner and natural arch (MIT).

The cliff tiles sweep one side profile along a path: 3.12 m plateau up to
z = -.571, a straight drop to the .26 m ground at z = 0. Both ends of the sweep
are exactly that profile, so cliffs and corners join; in between the face breaks
into offset strata blocks with ledges, cracks and an overhanging grass lip.
"""
from math import cos, hypot, pi, sin
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import land_kit as K
from land_forms import scatter_tufts

HIGH, LOW, BROW, RUN = 3.12, .26, -.571, .571
LEVELS = (.66, 1.32, 1.98, 2.62, 3.3, 3.95, 4.6)


def wave(p):
    return p.y + .09 * sin(p.x * 1.7 + p.z * .9) + .05 * sin(p.z * 2.9 - p.x)


def layer(p):
    value = wave(p)
    return sum(value > level for level in LEVELS)


def rock_paint(c, n, cap=True):
    """Layered rock: each stratum its own tone, sunlit ledges, mossy tops."""
    if n.y > .72:
        if cap and K.fbm(c.x * 1.4, c.z * 1.4, 101) > .5:
            return '#6f9447' if K.fbm(c.x * 3, c.z * 3, 102) > .5 else '#7d9f4c'
        return K.ROCK[3]
    if n.y < -.45:
        return K.ROCK[0]
    return K.STRATA[layer(c) % len(K.STRATA)]


def wall(g, u_low, u_high, profile, fixed, axis, out, seed, turf, lip=False):
    """Flat cut through a cliff tile: rock layers under a soil-and-turf lip.

    ``profile`` is [(u, y)] from u_low to u_high, drawn in the plane
    ``axis = fixed``.
    """
    def top(u):
        for (a, ya), (b, yb) in zip(profile, profile[1:]):
            if a <= u <= b:
                return K.mix(ya, yb, (u - a) / (b - a or 1))
        return profile[-1][1]
    outline = [(u_low, 0)] + [(u_high, 0)] + list(reversed(profile))
    shapes = []
    for level, thick, paint in ((.45, .5, K.STRATA[2]), (1.3, .55, K.STRATA[1]), (2.15, .45, K.STRATA[3])):
        lower, upper = [], []
        for i in range(25):
            u = u_low + (u_high - u_low) * i / 24
            y = level + .1 * sin(u * 1.3 + seed) + .05 * sin(u * 3.3)
            roof = top(u) - .26
            a, b = min(y, roof), min(y + thick, roof + .02)
            if b - a > .06:
                lower.append((u, a))
                upper.append((u, b))
        if len(lower) > 2:
            shapes.append((lower + upper[::-1], paint))
    for line in turf:
        fine = [(K.mix(line[0][0], line[1][0], i / 8), line[0][1]) for i in range(9)]
        shapes.append((fine + [(u, y - .12 - .06 * K.rand(i, seed, 3)) for i, (u, y) in
                               reversed(list(enumerate(fine)))], '#5d7a38'))
    if lip:
        shapes.append(([(BROW - .2, HIGH), (BROW + .02, HIGH), (BROW + .14, HIGH - .07), (BROW + .07, HIGH - .24),
                        (BROW - .2, HIGH - .2)], '#5d7a38'))
    place = (lambda u, y: (fixed, y, u)) if axis == 'x' else (lambda u, y: (u, y, fixed))
    K.panel(g, outline, shapes, place, K.STRATA[0], out)


def sample_line(a, b, step=.5):
    n = max(1, round(abs(b - a) / step))
    return [a + (b - a) * i / n for i in range(n + 1)]


def surface(outline, height, spacing, seed, keep):
    """A patch-ready ground surface over an outline with jittered inner points."""
    points = []
    n = int(8 / spacing)
    for i in range(1, n):
        for j in range(1, n):
            x = -4 + i * spacing + (K.rand(i, j, seed) - .5) * spacing * .6
            z = -4 + j * spacing + (K.rand(j, i, seed + 1) - .5) * spacing * .6
            if keep(x, z):
                points.append((x, z))
    verts, tris, _ = K.triangulate(outline, [], points)
    s = K.Surf()
    for t in tris:
        s.tri(*[(verts[i].x, height(verts[i].x, verts[i].y), verts[i].y) for i in t], up=(0, 1, 0))
    return s


def face(g, rng, frame, length, columns):
    """The sculpted drop along ``frame(s) -> (x, z, nx, nz)``; returns the brow."""
    stations = [length * i / columns for i in range(columns + 1)]
    for i in range(1, columns):
        stations[i] += rng.uniform(-.28, .28) * length / columns
    fade = [K.smooth(min(s, length - s) / 1.15) for s in stations]
    strata = ((.2, 1.02), (1.02, 1.86), (1.86, 2.56), (2.56, HIGH - .04))
    bulges = []
    for k in range(len(strata)):
        row, left, value = [], 0, 0
        for i in range(columns + 1):
            if left == 0:
                left = rng.randrange(2, 5)
                value = rng.uniform(-.08, .26) + (3 - k) * .05
                crack = True
            else:
                crack = False
            row.append(value + rng.uniform(-.05, .05) - (.11 if crack else 0))
            left -= 1
        bulges.append(row)
    rows = []
    for k, (y0, y1) in enumerate(strata):
        for y, shrink in ((y0 + (.03 if k else 0), 1.06), (y1 - (.03 if k < 3 else 0), .82)):
            row = []
            for i, s in enumerate(stations):
                x, z, nx, nz = frame(s)
                lift = y if y in (.2, HIGH - .04) else y + rng.uniform(-.09, .09) * fade[i]
                slope = RUN * (HIGH - max(LOW, lift)) / (HIGH - LOW)
                d = slope + max(-.1, bulges[k][i] * shrink) * fade[i]
                row.append((x + nx * d, lift, z + nz * d))
            rows.append(row)
    s = K.Surf()
    for a, b in zip(rows, rows[1:]):
        for i in range(columns):
            x, z, nx, nz = frame(stations[i])
            s.quad(a[i], a[i + 1], b[i + 1], b[i], (nx, .25 * abs(b[i][1] - a[i][1]) + (b[i][1] - a[i][1] < .1), nz))
    s.contour(wave, LEVELS[:4])
    s.write(g, lambda c, n: rock_paint(c, n, False))

    # Grass rolls over the brow and hangs down in an uneven fringe.
    top = rows[-1]
    inner, crest, edge, hang = [], [], [], []
    for i, st in enumerate(stations):
        x, z, nx, nz = frame(st)
        d = (top[i][0] - x) * nx + (top[i][2] - z) * nz
        droop = (K.rand(i, 0, 103) - .5) * fade[i]
        inner.append((x - nx * .2, HIGH - .005, z - nz * .2))
        crest.append((x + nx * (d + .02), HIGH + .025 * fade[i], z + nz * (d + .02)))
        edge.append((x + nx * (d + .14), HIGH - .07, z + nz * (d + .14)))
        hang.append((x + nx * (d + .07), HIGH - .24 + droop * .22, z + nz * (d + .07)))
    lip = K.Surf()
    for a, b, up in ((inner, crest, 1), (crest, edge, 1), (edge, hang, 0)):
        for i in range(columns):
            x, z, nx, nz = frame(stations[i])
            lip.quad(a[i], a[i + 1], b[i + 1], b[i], (nx * (not up), up, nz * (not up)))
    under = [(p[0] - frame(st)[2] * .2, HIGH - .2, p[2] - frame(st)[3] * .2) for p, st in zip(hang, stations)]
    for i in range(columns):
        lip.quad(hang[i], hang[i + 1], under[i + 1], under[i], (0, -1, 0))
    lip.write(g, lambda c, n: K.GRASS[1] if n.y > .6 else '#5d7a38' if n.y > -.2 else '#4a5f2e')
    return inner


def cliff_ground(g, rng, brow, foot, corner):
    """Plateau above the brow and the rubble strewn ground below the face."""
    if corner:
        high = [(-4, -4)] + [(-4, brow[0][2])] + [(p[0], p[2]) for p in brow[1:-1]] + [(brow[-1][0], -4)]
    else:
        high = [(-4, -4), (-4, brow[0][2])] + [(p[0], p[2]) for p in brow[1:-1]] + [(4, brow[-1][2]), (4, -4)]
    edge = sample_line(-4, 4, .5)

    def top_height(x, z):
        calm = K.smooth(min(x + 4, 4 - x, z + 4, K.dist_to(brow, x, z)) / .9)
        return HIGH + (K.fbm(x * .9, z * .9, 104) - .4) * .16 * calm
    outline = []
    for a, b in zip(high, high[1:] + high[:1]):
        steps = max(1, round(hypot(b[0] - a[0], b[1] - a[1]) / .55))
        outline += [(K.mix(a[0], b[0], i / steps), K.mix(a[1], b[1], i / steps)) for i in range(steps)]
    s = surface(outline, top_height, .8, 105,
                lambda x, z: K.inside(outline, x, z) and K.dist_to(brow, x, z) > .3)
    s.contour(lambda p: K.grass_field(p.x, p.z), K.GRASS_LEVELS)
    s.write(g, lambda c, n: K.grass_paint(K.grass_field(c.x, c.z)))

    low = [(p[0], p[2]) for p in foot]
    if corner:
        ring = low + [(low[-1][0], -4)] + [(v, -4) for v in edge if v > low[-1][0] + .1] + \
            [(4, v) for v in edge[1:]] + [(v, 4) for v in edge[::-1][1:]] + \
            [(-4, v) for v in edge[::-1][1:] if v > low[0][1] + .1]
    else:
        ring = low + [(4, v) for v in edge if v > low[-1][1] + .1] + [(v, 4) for v in edge[::-1][1:]] + \
            [(-4, v) for v in edge[::-1][1:] if v > low[0][1] + .1]

    def low_height(x, z):
        calm = K.smooth(min(x + 4, 4 - x, 4 - z) / .8)
        return LOW + (K.fbm(x * 1.1, z * 1.1, 106) - .45) * .07 * calm
    s = surface(ring, low_height, .85, 107, lambda x, z: K.inside(ring, x, z) and K.dist_to(foot, x, z) > .25)

    def scree(p):
        near = K.dist_to(foot, p.x, p.z) + (K.fbm(p.x * 1.6, p.z * 1.6, 108) - .5) * 1.1
        # Gravel fades out before the tile border so neighbours stay grassy.
        return near + 1.4 * (1 - K.smooth(min(4 - abs(p.x), 4 - p.z) / .9))
    s.contour(scree, (.95, 1.2))
    s.contour(lambda p: K.grass_field(p.x, p.z), K.GRASS_LEVELS)

    def paint(c, n):
        d = scree(c)
        if d < .95:
            return K.SCREE[1] if K.fbm(c.x * 2.2, c.z * 2.2, 109) > .55 else K.SCREE[0]
        if d < 1.2:
            return '#8a8b5c'
        return K.grass_paint(K.grass_field(c.x, c.z))
    s.write(g, paint)


def cliff_piece(g, rng, corner):
    radius = 1.05
    cx = cz = BROW - radius
    first = cx + 4
    arc = radius * pi / 2
    if corner:
        length = first + arc + (cz + 4)

        def frame(s):
            if s <= first:
                return -4 + s, BROW, 0.0, 1.0
            if s <= first + arc:
                a = pi / 2 - (s - first) / radius
                return cx + radius * cos(a), cz + radius * sin(a), cos(a), sin(a)
            return BROW, cz - (s - first - arc), 1.0, 0.0
        columns = 19
    else:
        length = 8

        def frame(s):
            return -4 + s, BROW, 0.0, 1.0
        columns = 20
    brow = face(g, rng, frame, length, columns)
    foot = []
    for i in range(columns + 1):
        x, z, nx, nz = frame(length * i / columns)
        inset = RUN - (.3 if 0 < i < columns else 0)
        foot.append((x + nx * inset, LOW, z + nz * inset))
    cliff_ground(g, rng, brow, foot, corner)

    # Cut faces of the tile: identical on every side that shows the same level.
    end = [(-4, HIGH), (-2.6, HIGH), (-1.4, HIGH), (BROW - .2, HIGH), (BROW + .02, HIGH), (BROW + .14, HIGH - .07),
           (BROW + .07, HIGH - .24), (BROW + .043, HIGH - .25), (0, LOW), (1.3, LOW), (2.7, LOW), (4, LOW)]
    flat_high = [(u, HIGH) for u in sample_line(-4, 4, 1)]
    flat_low = [(u, LOW) for u in sample_line(-4, 4, 1)]
    cut = dict(turf=(((-4, HIGH), (BROW - .2, HIGH)), ((0, LOW), (4, LOW))), lip=True)
    wall(g, -4, 4, end, -4, 'x', (-1, 0, 0), 1, **cut)
    high, low = (((-4, HIGH), (4, HIGH)),), (((-4, LOW), (4, LOW)),)
    if corner:
        wall(g, -4, 4, end, -4, 'z', (0, 0, -1), 1, **cut)
        wall(g, -4, 4, flat_low, 4, 'x', (1, 0, 0), 2, low)
    else:
        wall(g, -4, 4, end, 4, 'x', (1, 0, 0), 1, **cut)
        wall(g, -4, 4, flat_high, -4, 'z', (0, 0, -1), 3, high)
    wall(g, -4, 4, flat_low, 4, 'z', (0, 0, 1), 2, low)

    # Fallen blocks at the foot, bushes and grass above.
    at = lambda x, z: LOW
    places = ((-2.7, .72, .34, 3), (-.9, .95, .2, 2), (1.25, .65, .42, 3), (2.95, 1.05, .18, 2),
              (.1, 2.0, .11, 1))
    if corner:
        places = ((-2.7, .72, .34, 3), (-1.1, .85, .2, 2), (.55, -.1, .4, 3), (.75, -2.05, .28, 2),
                  (1.05, -3.15, .16, 2), (1.1, 1.5, .11, 2))
    for x, z, size, n in places:
        K.stones(g, x, LOW - .02, z, size, rng, count=n, sink=.32)
    spots = ((-2.9, 2.2), (-.6, 3.0), (1.8, 2.4), (3.1, -.1) if not corner else (2.6, -1.6), (2.7, 3.2),
             (-1.9, 1.45))
    scatter_tufts(g, at, rng, spots[:3], .2, per=2)
    above = lambda x, z: HIGH - .02
    scatter_tufts(g, above, rng, ((-3.0, -1.4), (-1.8, -3.0), (.6 if not corner else -2.9, -1.7)), .17, per=3)
    scatter_tufts(g, above, rng, ((-2.2, -1.9),), .14, per=1, flowers=('#f0e6c8', '#e9bd4f'))
    K.shrub(g, -2.9, HIGH - .08, -2.7, .42, rng)
    if corner:
        # The old corner reached 2.4 cm past its west side; a pebble keeps that.
        g.add([(-4.024, .27, 1.9), (-3.9, .24, 1.8), (-3.9, .24, 2.02), (-3.92, .36, 1.91)],
              [(0, 1, 3), (1, 2, 3), (2, 0, 3), (0, 2, 1)], K.ROCK[2])
    else:
        K.shrub(g, 2.5, HIGH - .06, -2.9, .34, rng)


def cliff(g, rng):
    cliff_piece(g, rng, False)


def cliff_corner(g, rng):
    cliff_piece(g, rng, True)


# -- cave -------------------------------------------------------------------------

def seated(g, rng, spots):
    """Grass tufts on the rock already built: dropped from above onto it."""
    part = g.parts['body']
    tree = BVHTree.FromPolygons([Vector(v) for v in part['vertices']], part['faces'])
    for x, z, height in spots:
        for i in range(3):
            px, pz = x + rng.uniform(-.2, .2), z + rng.uniform(-.18, .18)
            hit = tree.ray_cast(Vector((px, 9, pz)), Vector((0, -1, 0)))[0]
            if hit is not None:
                K.tuft(g, px, hit.y - .05, pz, height * rng.uniform(.75, 1), rng, spread=height * .25)


# -- natural arch -----------------------------------------------------------------

def rock_arch(g, rng):
    """One continuous weathered bow of rock on two broad, stepped feet."""
    # (x, y, radial half-thickness, half-depth, depth offset) along the bow.
    spine = ((-2.45, -.05, .9, 1.3, .1), (-2.33, .62, .78, 1.12, .05), (-2.38, .7, .9, 1.22, .05),
             (-2.18, 1.6, .66, .92, 0), (-2.2, 1.7, .76, 1.03, 0), (-1.93, 2.75, .58, .82, -.05),
             (-1.45, 3.55, .52, .8, -.05), (-.7, 4.08, .48, .76, 0), (.15, 4.2, .46, .7, .05),
             (.95, 3.95, .55, .82, .05), (1.6, 3.35, .5, .72, 0), (2.02, 2.55, .6, .84, 0),
             (2.1, 1.75, .7, 1.0, .02), (2.18, 1.65, .58, .84, .02), (2.3, .75, .78, 1.08, .05),
             (2.28, .65, .9, 1.24, .05), (2.42, -.05, .95, 1.34, .1))
    sides = 9
    rows = []
    for k, (x, y, thick, depth, dz) in enumerate(spine):
        a = Vector((spine[max(k - 1, 0)][0], spine[max(k - 1, 0)][1], 0))
        b = Vector((spine[min(k + 1, len(spine) - 1)][0], spine[min(k + 1, len(spine) - 1)][1], 0))
        if k in (1, 3, 12, 14):
            b = Vector((spine[k + 2][0], spine[k + 2][1], 0))
        if k in (2, 4, 13, 15):
            a = Vector((spine[k - 2][0], spine[k - 2][1], 0))
        t = (b - a).normalized()
        out = Vector((-t.y, t.x, 0))
        row = []
        for i in range(sides):
            angle = 2 * pi * (i + .5) / sides
            r = 1 + rng.uniform(-.17, .17)
            p = Vector((x, y, dz)) + out * (cos(angle) * thick * r) + Vector((0, 0, sin(angle) * depth * r))
            p.y = max(0.0, p.y) if 0 < k < len(spine) - 1 else 0.0
            row.append(tuple(p))
        rows.append(row)
    s = K.Surf()
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        core = (Vector((spine[k][0], spine[k][1], spine[k][4])) + Vector((spine[k + 1][0], spine[k + 1][1],
                                                                          spine[k + 1][4]))) / 2
        for i in range(sides):
            j = (i + 1) % sides
            mid = (Vector(a[i]) + Vector(a[j]) + Vector(b[i]) + Vector(b[j])) / 4
            s.quad(a[i], a[j], b[j], b[i], mid - core)
    s.contour(wave, LEVELS)
    s.write(g, rock_paint)
    for x, y, z, rx, ry, rz in ((-1.05, 4.22, -.15, .62, .34, .6), (.55, 4.35, .12, .55, .3, .55),
                                (-2.72, 1.95, -.2, .42, .55, .55), (2.68, 2.15, .15, .4, .5, .5)):
        K.stone(g, (x, y, z), (rx, ry, rz), rng, (K.ROCK[0], K.STRATA[0], K.STRATA[1], K.ROCK[3]), floor=-.8)
    for x, z, size, n in ((-2.55, 1.32, .34, 4), (-1.55, -.85, .24, 3), (1.6, 1.15, .28, 3), (2.6, -1.15, .26, 3),
                          (-.75, .7, .1, 2), (.55, -.55, .08, 2)):
        K.stones(g, x, 0, z, size, rng, count=n, sink=.25)
    seated(g, rng, ((-1.1, .1, .22), (.1, -.1, .24), (.7, .2, .2), (-2.65, .1, .18)))
    for x, z, h in ((-3.0, -.9, .32), (-1.3, 1.3, .24), (1.4, -1.0, .28), (3.0, .9, .26), (-.3, 1.0, .16)):
        for i in range(3):
            K.tuft(g, x + rng.uniform(-.2, .2), 0, z + rng.uniform(-.2, .2), h * rng.uniform(.7, 1), rng)


DESIGNS = {'cliff': cliff, 'cliff-corner': cliff_corner, 'rock-arch': rock_arch}
