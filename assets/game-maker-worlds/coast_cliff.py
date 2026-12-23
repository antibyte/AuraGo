"""Sea cliffs and the sea cave (MIT).

The cliff tiles follow one path: plateau at 3.0 m up to the brow at d = 0,
jointed rock pillars battering down to the water. Both ends of the path keep the
same rock profile (``EDGE``) and level strata, so cliffs and corners join.
"""
from math import atan2, cos, hypot, pi, sin, tau
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import land_kit as K
import coast_kit as C
import coast_rock as R
from solids import loft, tone

FACE, TOP = 1.0, 3.0
BACK_D = -.35


# Rock profile (y, d) every cliff tile keeps at its ends, so neighbours join.
EDGE = ((0, .5), (.78, .43), (.825, .32), (1.62, .27), (1.665, .16), (2.8, .05), (2.9, -.05))
LEVELS = (.33, .85, 1.4, 1.95, 2.45)


def rock_face(g, frame, along, length, rng):
    """Jointed pillars along the whole brow with broken stubs in front."""
    look = R.Look(lambda p: p.y + .1 * sin(tau * along(p) / length) + .06 * sin(2 * tau * along(p) / length), LEVELS)
    u = 0.0
    while u < length - 1e-6:
        end = u + rng.uniform(.5, .98)
        if length - end < .5:
            end = length
        ends = (u == 0, end == length)
        shift = rng.uniform(-.1, .15)
        if any(ends):
            rows = [(y, d + .05) for y, d in EDGE]
        else:
            rows = R.steps(0, 2.8, .46 + shift, .1 + shift, rng, rng.choice((2, 3, 3)))
            rows.append((2.9, rows[-1][1] - .09))
        R.pillar(g, frame, u - (0 if ends[0] else .04), end + (0 if ends[1] else .04), rows, rng, look, BACK_D,
                 edge=EDGE if any(ends) else None, ends=ends)
        u = end
    count = round(length / .95)
    heads = []
    for i in range(count):
        u = .42 + (length - .84) * (i + rng.uniform(.15, .85)) / count
        half = rng.uniform(.17, .34)
        u = min(max(u, .3 + half), length - .3 - half)
        tall = (.55, 1.5, .85, 1.95, 1.15, .6)[i % 6] * rng.uniform(.85, 1.15)
        foot = rng.uniform(.58, .74)
        turf = i % 3 == 1
        heads.append((R.pillar(g, frame, u - half, u + half, R.steps(0, tall, foot, foot - .1, rng, 1 + (tall > 1.1)),
                               rng, look, back=-.05 - .013 * i, cap=True, turf=turf), turf))
    for at, turf in heads:
        if turf:
            C.tuft(g, at.x, at.y - .03, at.z, .2, rng)


def cut_wall(g, a, b, out, seed, face=True, top=TOP):
    """A rough rock section between the plan points ``a`` and ``b``; border exact."""
    width = hypot(b[0] - a[0], b[1] - a[1])
    outline = C.border_points([(0, 0), (width, 0), (width, top), (0, top)], .62)
    points = []
    for i in range(1, int(width / .5) + 1):
        for j in range(1, int(top / .42) + 1):
            u = i * .5 + (K.rand(i, j, seed) - .5) * .34
            y = j * .42 + (K.rand(j, i, seed + 1) - .5) * .28
            if .2 < u < width - .2 and .2 < y < top - .2:
                points.append((u, y))
    verts, tris, _ = K.triangulate(outline, [], points)
    inward = Vector((-out[0], 0, -out[2]))

    def place(p):
        t = p.x / width
        q = Vector((K.mix(a[0], b[0], t), p.y, K.mix(a[1], b[1], t)))
        if .05 < p.x < width - .05 and .05 < p.y < top - .05:
            q += inward * K.rand(round(p.x * 37), round(p.y * 41), seed + 2) * .17
        return q
    surf = K.Surf()
    for t in tris:
        surf.tri(*[tuple(place(verts[i])) for i in t], up=out)

    def field(p):
        # The strata are level where the wall meets the rock face at ``b``.
        t = hypot(p.x - b[0], p.z - b[1]) if face else p.x + 2
        return p.y + (.1 * sin(t * 2.2) if face else .1 * sin(2.65 * 2.2) + .07 * sin(t * pi / 2))
    surf.contour(field, LEVELS)

    def paint(c, n):
        k = sum(field(c) > level for level in LEVELS)
        return tone(R.TONES[k], (.88, .94, 1.0)[int(K.rand(round(c.x * 9), round(c.z * 9 + c.y * 7), seed) * 2.99)])
    surf.write(g, paint)


def lip(g, frame, stations):
    """Turf rolling over the brow with an uneven fringe."""
    length = stations[-1]
    rows = [[], [], [], [], []]
    for i, s in enumerate(stations):
        x, z, nx, nz = frame(s)
        hold = i in (0, len(stations) - 1)
        swell = 0 if hold else (K.rand(i, 2, 301) - .5) * .12
        droop = 0 if hold else (K.rand(i, 3, 302) - .5) * .3
        for row, (d, y) in zip(rows, ((-.3, TOP), (.12 + swell, TOP + .045), (.25 + swell, TOP - .05),
                                      (.17 + swell, TOP - .24 + droop), (-.12, TOP - .18))):
            row.append((x + nx * d, y, z + nz * d))
    surf = K.Surf()
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(len(stations) - 1):
            x, z, nx, nz = frame((stations[i] + stations[i + 1]) / 2)
            up = (0, 1, 0) if k < 2 else (nx, .1, nz) if k == 2 else (0, -1, 0)
            surf.quad(a[i], a[i + 1], b[i + 1], b[i], up)
    surf.write(g, lambda c, n: C.GRASS[2] if n.y > .7 else C.GRASS[0] if n.y > -.2 else '#46662f')
    for s, sign in ((0, -1), (length, 1)):
        x, z, nx, nz = frame(s)
        profile = ((BACK_D, 2.9), (BACK_D, TOP), (-.3, TOP), (.12, TOP + .045), (.25, TOP - .05), (.17, TOP - .24),
                   (EDGE[-2][1], TOP - .2), (EDGE[-1][1], 2.9))
        verts = [(x + nx * d, y, z + nz * d) for d, y in profile]
        face = tuple(range(len(verts)))
        a, b, c = (Vector(verts[i]) for i in (1, 3, 5))
        out = Vector((nz, 0, -nx)) * -sign
        if (b - a).cross(c - a).dot(out) < 0:
            face = face[::-1]
        g.add(verts, [face], C.GRASS[0])
    return rows[0]


def plateau(g, inner, corner):
    line = [(p[0], p[2]) for p in inner]
    outline = [(-2, -2)] + ([] if corner else [(2, -2)]) + line[::-1]
    surf = C.domain(outline, .55, 311, step=.62)

    def calm(x, z):
        return K.smooth(min(x + 2, 2 - x, z + 2, min(hypot(x - a, z - b) for a, b in line)) / .5)

    def field(p):
        return K.mix(.5, K.fbm(p.x * 1.1, p.z * 1.1, 312), calm(p.x, p.z))
    surf.contour(field, (.4, .62))
    C.lift(surf, lambda x, z: TOP + (K.fbm(x * 1.3, z * 1.3, 313) - .4) * .12 * calm(x, z))
    surf.write(g, lambda c, n: C.GRASS[0] if field(c) < .4 else C.GRASS[2] if field(c) > .62 else C.GRASS[1])


def surf_water(g, frame, stations, rng, reach=1.8):
    """Surf at the foot: foam along the rocks, then the depth steps."""
    rows = [[] for _ in range(6)]
    for i, s in enumerate(stations):
        x, z, nx, nz = frame(s)
        hold = i in (0, len(stations) - 1)
        wave = 0 if hold else (K.rand(i, 4, 303) - .5)
        for k, d in enumerate((.5 if hold else .22, .84 + wave * .2, 1.0 + wave * .28, 1.2 + wave * .18,
                               1.46 + wave * .1, reach)):
            y = C.SEA + (0 if hold or k in (0, 5) else (K.rand(i, k, 304) - .5) * .03)
            rows[k].append((x + nx * d, y, z + nz * d))
    paints = (C.LAGOON[0], C.FOAM, C.LAGOON[0], C.LAGOON[1], C.LAGOON[2])
    surf = K.Surf()
    colors = []
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(len(stations) - 1):
            before = len(surf.t)
            surf.quad(a[i], a[i + 1], b[i + 1], b[i], (0, 1, 0))
            colors += [paints[k]] * (len(surf.t) - before)
    surf.write(g, colors)
    C.walls(g, surf, C.LAGOON[2])


def vine(g, frame, s, drop, rng):
    x, z, nx, nz = frame(s)
    side = Vector((-nz, 0, nx))
    path = []
    for i in range(6):
        t = i / 5
        d = (.13 if i == 0 else .22 + .02 * sin(i * 2.1) + .04 * t)
        p = Vector((x + nx * d, TOP - .12 - drop * t, z + nz * d)) + side * sin(i * 1.7) * .07
        path.append(p)
    surf = K.Surf()
    K.tube(surf, path, [.024, .022, .02, .018, .014, .009], 4)
    surf.write(g, '#3f6a2c')
    for i, p in enumerate(path[1:]):
        flip = 1 if i % 2 else -1
        base = p
        tip = p + side * flip * .15 + Vector((nx * .05, -.05, nz * .05))
        mid = (base + tip) / 2
        verts = [tuple(base), tuple(mid + Vector((0, .055, 0))), tuple(tip), tuple(mid + Vector((0, -.055, 0))),
                 tuple(mid + Vector((nx * .03, 0, nz * .03)))]
        g.add(verts, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)], C.LEAF[1 + i % 3])


def cliff_piece(g, rng, corner):
    radius = .9
    centre = FACE - radius
    first = centre + 2
    arc = radius * pi / 2
    if corner:
        length = first * 2 + arc

        def along(p):
            if p.x <= centre:
                return p.x + 2
            if p.z <= centre:
                return first + arc + centre - p.z
            return first + radius * atan2(p.x - centre, p.z - centre)

        def frame(s):
            if s <= first:
                return -2 + s, FACE, 0.0, 1.0
            if s <= first + arc:
                a = pi / 2 - (s - first) / radius
                return centre + radius * cos(a), centre + radius * sin(a), cos(a), sin(a)
            return FACE, centre - (s - first - arc), 1.0, 0.0
    else:
        length = 4.0

        def along(p):
            return p.x + 2

        def frame(s):
            return -2 + s, FACE, 0.0, 1.0
    count = int(length / .3)
    stations = [length * i / count for i in range(count + 1)]
    rock_face(g, frame, along, length, rng)
    cut_wall(g, (-2, -2), (-2, FACE + BACK_D), (-1, 0, 0), 320)
    if corner:
        cut_wall(g, (-2, -2), (FACE + BACK_D, -2), (0, 0, -1), 320)
    else:
        cut_wall(g, (2, -2), (2, FACE + BACK_D), (1, 0, 0), 320)
        cut_wall(g, (-2, -2), (2, -2), (0, 0, -1), 324, face=False)

    inner = lip(g, frame, stations)
    plateau(g, inner, corner)
    surf_water(g, frame, stations, rng)

    # Fallen blocks at the foot with surf around them.
    spots = ((.55, 1.0, .3), (1.75, 1.22, .19), (length - .8, 1.02, .34))
    if corner:
        spots += ((first + arc * .5, 1.02, .27), (length - 1.75, 1.25, .16))
    for i, (s, d, size) in enumerate(spots):
        x, z, nx, nz = frame(s)
        C.foam_ring(g, x + nx * d, z + nz * d, size * 1.5, 70 + i)
        C.rock(g, x + nx * d, C.SEA - .06, z + nz * d, size, rng, tones=(C.BACK, C.STRATA[2], C.STRATA[0],
                                                                        C.STRATA[3]), count=3, sink=.25)
    for i, s in enumerate((length * .2, length * .53, length * .8)):
        vine(g, frame, s, (1.0, .65, .85)[i], rng)
    if corner:
        C.bush(g, -1.25, TOP - .06, -1.2, .4, rng)
        C.bush(g, -.55, TOP - .06, -1.55, .26, rng)
        greens = ((-.2, .35), (-1.6, .1), (.3, -1.0), (-1.0, -.2), (.45, -.2))
    else:
        C.bush(g, -1.15, TOP - .06, -1.25, .4, rng)
        C.bush(g, -.45, TOP - .06, -1.5, .25, rng)
        C.bush(g, 1.45, TOP - .06, -.85, .3, rng)
        greens = ((-1.6, .2), (-.3, -.1), (.6, .35), (1.55, .3), (.8, -1.45))
    for i, (x, z) in enumerate(greens):
        C.tuft(g, x, TOP - .01, z, .24 - .02 * (i % 3), rng)
        C.tuft(g, x + .16, TOP - .01, z - .07, .15, rng)
        if i % 2 == 0:
            for k in range(3):
                K.flower(g, x - .14 + .09 * k, TOP, z + .12 - .05 * (k % 2), .12, rng,
                         ('#f6e7a0', '#f08a7a', '#ffffff')[(i + k) % 3], r=.04)
    for x, z, size in ((.15, -.75, .17), (-1.45, -.45, .11)):
        C.rock(g, x, TOP - .02, z, size, rng, count=3)


def cliff_straight(g, rng):
    cliff_piece(g, rng, False)


def cliff_corner(g, rng):
    cliff_piece(g, rng, True)


# -- sea cave -------------------------------------------------------------------------

PLAN = ((0, 1.18), (1.15, 1.1), (2.55, .75), (3.2, -.5), (3.05, -2.1), (2.0, -3.2), (.3, -3.55), (-1.5, -3.25), (-2.85, -2.2),
        (-3.15, -.65), (-2.45, .7), (-1.15, 1.1))
MIDDLE = Vector((0, -1.2))


def mouth_arch(x):
    """Lower edge of the rock above the cave mouth."""
    return 2.55 * max(0, 1 - (x / 1.62) ** 2) ** .5


def sea_cave(g, rng):
    look = R.Look(R.sea_field, (.36, 1.1, 1.85, 2.6, 3.4))
    heads = []

    def crown(x, z):
        # The headland climbs towards the back left.
        return .38 * max(0, -z) - .12 * x + .3 * sin(x * 2.1 + z * 1.3)

    def ring(scale, lift, back, sizes, hang):
        frame, length = R.closed_frame([MIDDLE + (Vector(p) - MIDDLE) * scale for p in PLAN])
        u = 0.0
        while u < length - 1e-6:
            x, z = frame(u + .4)[:2]
            over = hang and z > .8 and abs(x) < 1.2
            end = u + (rng.uniform(.55, .85) if over else rng.uniform(*sizes))
            if length - end < .55:
                end = length
            x, z = frame((u + end) / 2)[:2]
            over = hang and z > .85 and abs(x) < 1.25
            top = lift + crown(x, z) * (1.1 if hang else .8) + rng.uniform(-.3, .3)
            if over:
                top = 3.55 - .3 * abs(x) + rng.uniform(-.12, .2)
            elif hang and z > -.6:
                # The shoulders of the mouth stand as high as the brow.
                top = max(top, 3.1 - .35 * max(0, abs(x) - 1.7) + rng.uniform(-.1, .15))
            foot = .2 * sin(x * 2.3 + z * 1.1 + .6) + rng.uniform(-.06, .16) + (.12 if hang else 0)
            base = 2.0 if over else 0 if hang else 1.9
            rows = R.steps(base, top, foot, foot - (.1 if over else .34), rng, 1 if not hang else 2)
            turf = not over and rng.random() < .45
            heads.append((R.pillar(g, frame, u - .05, end + .05, rows, rng, look, back=back, cap=True, turf=turf,
                                   bottom=mouth_arch if over else None), turf))
            u = end
    ring(1.0, 2.7, -1.0, (.85, 1.35), True)
    ring(.58, 3.75, -.6, (.95, 1.4), False)
    # Broken stubs and fallen towers around the foot.
    for x, z, r, top in ((2.35, 1.0, .42, 1.25), (-2.45, .95, .46, 1.65), (-1.75, 1.3, .3, .75),
                         (-3.2, -1.7, .42, 1.3), (2.7, -2.75, .42, 1.1)):
        R.stack(g, x, z, r, 0, top, rng, look, turf=top in (1.25, 1.3))

    # The core fills the ring of pillars and carries the tunnel.
    stations = (0, .9, 1.9, 2.75, 3.5, 4.05, 4.45)
    widths = (.8, .77, .72, .64, .53, .36, .17)
    rings = []
    for y, scale in zip(stations, widths):
        pts = [MIDDLE + (Vector(p) - MIDDLE) * scale * rng.uniform(.88, 1.1) for p in PLAN]
        order = sorted(pts, key=lambda p: -atan2(p.y - MIDDLE.y, p.x - MIDDLE.x))
        rings.append([(p.x, p.y) for p in order])
    core = loft(stations, rings, C.STRATA[0], axis='Y')

    def bore(half, height):
        points = [(-half, -.3), (half, -.3)]
        for i in range(8):
            a = pi * i / 7
            points.append((half * cos(a) * rng.uniform(.93, 1.07),
                           height * .42 + height * .58 * sin(a) * rng.uniform(.94, 1.06)))
        return points
    cutter = loft((-2.7, -1.9, -.8, .3, 1.0, 2.6),
                  [bore(*a) for a in ((.6, 1.3), (1.15, 2.0), (1.45, 2.45), (1.3, 2.25), (1.45, 2.5), (1.7, 2.8))],
                  ['#1c2430', '#283443', '#3d4249', '#5f5149', '#7a6251'], axis='Z')
    core = core.difference(cutter)

    def weather(c, n):
        inside = abs(c.x) < 1.7 and c.y < 2.9 and -2.9 < c.z < 1.3 and n.dot(Vector((-c.x, 1.0 - c.y, 0))) > .05
        if inside:
            return '#7a6251' if c.z > .5 else '#54463f' if c.z > -.4 else '#37343a' if c.z > -1.5 else '#1f2531'
        if n.y > .55 and c.y > 1.0:
            return C.GRASS[1] if c.y > 2.6 else C.STRATA[3]
        return None
    core.paint(weather)
    core.into(g)
    tree = BVHTree.FromPolygons([Vector(v) for v in core.verts], core.faces)

    # Dripstone hanging from the roof.
    for i, (x, z, h) in enumerate(((-.7, .5, .55), (.25, .7, .35), (.8, -.1, .6), (-.25, -.6, .45), (.45, -1.2, .4),
                                   (-.8, -1.1, .3), (-.1, .15, .25))):
        hit = tree.ray_cast(Vector((x, .6, z)), Vector((0, 1, 0)))[0]
        if hit is None:
            continue
        s = K.Surf()
        K.tube(s, [hit + Vector((0, .08, 0)), hit - Vector((0, h * .45, 0)), hit - Vector((0, h, 0))],
               [.14, .07, .008], 6, i)
        s.write(g, lambda c, n: '#8d7562' if c.z > .2 else '#4f4642' if c.z > -.8 else '#343139')

    # Water running into the cave, foam around the foot.
    def water(outline, paint, seed):
        surf = C.domain(outline, .5, seed, step=.5)
        C.lift(surf, lambda x, z: C.SEA + (K.vnoise(x * 2.1, z * 2.1, 331) - .5) * .03)
        surf.write(g, paint)
        C.walls(g, surf, C.LAGOON[2])

    def channel(c, n):
        if c.z > 1.75:
            return C.LAGOON[1]
        if c.z > .8:
            return C.LAGOON[0] if abs(c.x) > .75 else C.LAGOON[1]
        return '#2a8c9c' if c.z > -.2 else '#1e6378' if c.z > -1.3 else '#163f55'
    water([(-1.5, -2.5), (1.5, -2.5), (1.55, .3), (1.6, 1.05), (3.0, 1.0), (3.45, 1.45), (2.3, 2.0), (-2.2, 2.0),
           (-3.4, 1.4), (-2.9, .95), (-1.6, 1.05), (-1.55, .3)], channel, 332)
    rocks = ((-1.75, 1.45, .34), (1.85, 1.4, .3), (-2.85, 1.05, .28), (2.75, 1.25, .24), (-1.05, 1.75, .13),
             (1.15, .9, .16), (-1.2, -.1, .2), (1.15, -1.5, .26))
    for i, (x, z, size) in enumerate(rocks):
        C.foam_ring(g, x, z, size * 1.45, 80 + i)
        C.rock(g, x, C.SEA - .06, z, size, rng, tones=(C.BACK, C.STRATA[2], C.STRATA[0], C.STRATA[3]), sink=.2)

    # A smuggler's ledge with a chest and spilled coin at the back of the tunnel.
    K.stone(g, (-.35, .08, -1.9), (.85, .36, .6), rng, ('#3a3236', '#4a4045', '#5b5052', '#8a7358'), turn=.2,
            floor=-.5)
    g.box((-.45, .5, -1.9), (.62, .32, .42), '#7a4a2a', .03)
    g.cylinder((-.748, .66, -1.9), (-.152, .66, -1.9), .21, '#8c5630', sides=10)
    for x in (-.66, -.24):
        g.cylinder((x - .035, .66, -1.9), (x + .035, .66, -1.9), .235, '#c79b3b', sides=10)
        g.box((x, .5, -1.9), (.078, .34, .452), '#c79b3b', .008)
    g.box((-.45, .6, -1.66), (.09, .12, .05), '#e8c254', .008)
    for i, (x, y, z) in enumerate(((.05, .37, -1.75), (.16, .35, -1.9), (-.02, .36, -1.74), (.12, .36, -1.66),
                                   (.22, .33, -1.73), (.06, .39, -1.82))):
        g.cylinder((x, y - .07, z), (x + .006 * (i % 3), y - .03 + .004 * i, z + .004), .06, '#f2c84b', sides=7)

    # Turf, shrubs and a leaning palm on the crown.
    top = BVHTree.FromPolygons([Vector(v) for v in g.parts['body']['vertices']], g.parts['body']['faces'])

    def on_top(x, z):
        hit = top.ray_cast(Vector((x, 9, z)), Vector((0, -1, 0)))[0]
        return hit.y if hit else 0
    spots = ((-1.3, -1.0, .42), (.9, -2.1, .5), (1.6, -.7, .32), (-.8, -2.4, .3))
    for x, z, size in spots:
        C.bush(g, x, on_top(x, z) - .1, z, size, rng)
    C.palm(g, -.15, on_top(-.15, -1.5) - .02, -1.5, 1.05, .5, 2.6, rng, fronds=7)
    for i, (x, z) in enumerate(((-.6, -.1), (.6, -.6), (1.0, -1.4), (-1.8, -1.7), (.2, -2.7), (1.9, -1.8),
                                (-2.1, -.5), (.1, .2))):
        C.tuft(g, x, on_top(x, z), z, .26 - .03 * (i % 3), rng)
    for i, (s, drop) in enumerate(((-.75, 1.0), (.4, .65), (.95, .8))):
        hit = tree.ray_cast(Vector((s, 2.75, 4)), Vector((0, 0, -1)))[0]
        if hit:
            vine(g, lambda t, x=s, z=hit.z: (x, z - .16, 0.0, 1.0), 0, drop * .8, rng)


DESIGNS = {'cliff-straight': cliff_straight, 'cliff-corner': cliff_corner, 'sea-cave': sea_cave}
