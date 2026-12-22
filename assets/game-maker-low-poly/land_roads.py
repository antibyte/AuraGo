"""Road pieces with one shared cross section, so every joint runs through (MIT).

8 m wide, asphalt at .12 m: two lanes with worn wheel tracks and a dashed
centre line, white edge lines at 3.28-3.40 m from the middle, a gutter and a
low stone kerb on the outer 34 cm. All markings are cut into the surface.
Junction kerbs turn the corners with the same offsets.
"""
from math import atan2, cos, pi, radians, sin, tau
from mathutils import Vector
import land_kit as K
from architecture import connection
from solids import extrude, lathe

Y, TOP = .12, .145
ASPHALT, TRACK, PATCH, TAR, EDGE_DARK = '#545e68', '#515a63', '#4a535d', '#394148', '#343d45'
LINE, GUTTER = '#e9e4d1', '#787d80'
KERB = ('#c2bcae', '#b2ac9f', '#bab4a7')
JOINT = '#5f5c57'
STONE = ('#a39a8b', '#91897c', '#b0a796')
STEEL, STEEL_DARK = '#8b9aa3', '#53636d'


def flat(x, z):
    return Y


# -- cross section along a path ---------------------------------------------------

def lane_shapes(path, a, b, edges=(-1, 1)):
    shapes = []
    for side in (-1, 1):
        for centre in (.95, 2.45):
            shapes.append((K.band(path, side * centre - .2, side * centre + .2, a, b, .9), TRACK))
    for side in edges:
        shapes.append((K.band(path, side * 3.50, side * 3.66, a, b, .9), GUTTER))
        shapes.append((K.band(path, side * 3.28, side * 3.40, a, b, .9), LINE))
    return shapes


def dash_shapes(path, spans):
    return [(K.band(path, -.07, .07, a, b, .5), LINE) for a, b in spans]


def kerb_run(g, path, side, joints, height=None, y0=0.0, top=TOP):
    """Kerb stones between consecutive joints along one side of a path."""
    for i, (a, b) in enumerate(zip(joints, joints[1:])):
        a2 = a + (.008 if i else 0)
        b2 = b - (.008 if i < len(joints) - 2 else 0)
        outline = K.band(path, side * 3.66, side * 4.0, a2, b2, 1.2)
        K.slab(g, outline, y0, top, KERB[i % 3], bevel=.022, side=KERB[(i + 1) % 3], height=height)


def half_joints(length, stone=1.0):
    """Half a stone at both ends, so two pieces make a whole one."""
    count = max(1, round(length / stone))
    step = length / count
    return [0] + [step * (i + .5) for i in range(count)] + [length]


def edge_skirt(g, a, b, out, height=None):
    height = height or flat
    K.skirt(g, [(a[0], height(*a), a[1]), (b[0], height(*b), b[1])], out, EDGE_DARK)


# -- details ----------------------------------------------------------------------

def manhole(x, z, r=.4):
    shapes = [(K.circle(x, z, r + .06, sides=14), TAR), (K.circle(x, z, r, sides=14), '#767d82'),
              (K.circle(x, z, r - .09, sides=12), '#666d73')]
    for i in (-1, 0, 1):
        shapes.append((K.rect(x - (.2 if i else .25), x + (.2 if i else .25), z + i * .12 - .022,
                              z + i * .12 + .022), TAR))
    return shapes


def drain(x, z, along='z'):
    """Grate in the gutter, long side along the road."""
    def box(du0, du1, ds0, ds1):
        return K.rect(x + du0, x + du1, z + ds0, z + ds1) if along == 'z' else \
            K.rect(x + ds0, x + ds1, z + du0, z + du1)
    return [(box(-.13, .13, -.34, .34), '#8d9396')] + \
        [(box(-.095, .095, -.3 + i * .13, -.23 + i * .13), '#252d33') for i in range(5)]


def repair(cx, cz, w, d, seed):
    def ring(grow):
        points = [(-w, -d), (0, -d * 1.04), (w, -d), (w * 1.03, 0), (w, d), (0, d * .97), (-w, d), (-w * .98, 0)]
        return [(cx + x + (K.rand(i, seed) - .5) * .08 + (grow if x > 0 else -grow if x < 0 else 0),
                 cz + z + (K.rand(seed, i) - .5) * .08 + (grow if z > 0 else -grow if z < 0 else 0))
                for i, (x, z) in enumerate(points)]
    return [(ring(.035), TAR), (ring(0), PATCH)]


def crack(points, width=.018):
    left, right = [], []
    for i, (x, z) in enumerate(points):
        a, b = Vector(points[max(i - 1, 0)]), Vector(points[min(i + 1, len(points) - 1)])
        t = (b - a).normalized()
        w = width * (1 if 0 < i < len(points) - 1 else .25)
        left.append((x - t.y * w, z + t.x * w))
        right.append((x + t.y * w, z - t.x * w))
    return [(left + right[::-1], TAR)]


# -- straight based pieces --------------------------------------------------------

def surfaced(g, path, shapes, height=flat):
    K.carpet(g, K.rect(-4, 4, -4, 4), shapes, height, ASPHALT)


def straight_body(g, extra=()):
    path = K.Straight(-4, 4)
    shapes = lane_shapes(path, 0, 8) + dash_shapes(path, ((.5, 1.5), (2.5, 3.5), (4.5, 5.5), (6.5, 7.5)))
    surfaced(g, path, shapes + list(extra))
    for side in (-1, 1):
        kerb_run(g, path, side, half_joints(8))
        K.skirt(g, [(side * 3.99, Y, -4), (side * 3.99, Y, 4)], (side, 0, 0), JOINT)
    edge_skirt(g, (-3.66, -4), (3.66, -4), (0, 0, -1))
    edge_skirt(g, (-3.66, 4), (3.66, 4), (0, 0, 1))


def box_collider(g):
    g.colliders.append(dict(type='box', center=[0, Y - .1, 0], size=[8, .2, 8]))


def straight(g, rng):
    straight_body(g, repair(1.7, 1.9, .65, .8, 1) + manhole(-1.75, -.9) + drain(3.53, -2.0) + drain(-3.53, 2.0) +
                  crack([(-3.2, 1.2), (-2.55, 1.45), (-2.2, 1.35), (-1.6, 1.75), (-1.25, 1.7)]))
    connection(g, 'entry', (0, Y, -4), (0, 0, -1), 8)
    connection(g, 'exit', (0, Y, 4), (0, 0, 1), 8)
    box_collider(g)


def curve(g, rng):
    path = K.Arc(-8, -8, 8)
    length = path.length
    period = length / 6
    shapes = lane_shapes(path, 0, length) + \
        dash_shapes(path, [(period * (i + .25), period * (i + .75)) for i in range(6)])
    at = path.pt
    shapes += repair(*at(1.7, 3.5), .55, .55, 3) + manhole(*at(-1.75, 8.4)) + \
        crack([at(2.9, 7.4), at(2.3, 7.8), at(2.2, 8.3), at(1.5, 8.7)])
    K.carpet(g, K.band(path, -4, 4, 0, length, .78), shapes, flat, ASPHALT)
    for side in (-1, 1):
        kerb_run(g, path, side, half_joints(length, 1.04 if side < 0 else 1.55))
        n = 20
        line = [at(side * 3.99, length * i / n) for i in range(n + 1)]
        wall = K.Surf()
        for p, q in zip(line, line[1:]):
            out = (side * (p[0] + 8), 0, side * (p[1] + 8))
            wall.quad((p[0], 0, p[1]), (q[0], 0, q[1]), (q[0], Y, q[1]), (p[0], Y, p[1]), out)
        wall.write(g, JOINT)
    edge_skirt(g, at(-3.66, 0), at(3.66, 0), (0, 0, -1))
    edge_skirt(g, at(-3.66, length), at(3.66, length), (-1, 0, 0))
    connection(g, 'entry', (0, Y, -8), (0, 0, -1), 8)
    connection(g, 'exit', (-8, Y, 0), (-1, 0, 0), 8)


# -- junctions --------------------------------------------------------------------

ARMS = {'south': lambda u, t: (u, -t), 'north': lambda u, t: (-u, t),
        'east': lambda u, t: (t, u), 'west': lambda u, t: (-t, -u)}


def arm_shapes(arm):
    at = ARMS[arm]

    def quad(u0, u1, t0, t1):
        return [at(u0, t0), at(u1, t0), at(u1, t1), at(u0, t1)]
    shapes = []
    for side in (-1, 1):
        for centre in (.95, 2.45):
            shapes.append((quad(side * centre - .2, side * centre + .2, 3.62, 4.0), TRACK))
    for i in range(7):
        u = -1.95 + i * .6
        shapes.append((quad(u, u + .3, 2.3, 3.2), LINE))
    shapes.append((quad(-2.9, -.12, 3.45, 3.68), LINE))
    return shapes


def quarter(cx, cz, r0, r1, a0, steps=6, a_from=0.0, a_to=1.0):
    """Ring sector around a tile corner, swept from angle a0 through 90 degrees."""
    angles = [a0 + (pi / 2) * (a_from + (a_to - a_from) * i / steps) for i in range(steps + 1)]
    outer = [(cx + r1 * cos(a), cz + r1 * sin(a)) for a in angles]
    if r0 <= 0:
        return [(cx, cz)] + outer
    return outer + [(cx + r0 * cos(a), cz + r0 * sin(a)) for a in reversed(angles)]


CORNERS = ((4, 4, pi), (-4, 4, -pi / 2), (-4, -4, 0.0), (4, -4, pi / 2))


def junction(g, arms, extra):
    shapes = []
    for arm in arms:
        shapes += arm_shapes(arm)
    closed_north = 'north' not in arms
    corners = [c for c in CORNERS if not (closed_north and c[1] > 0)]
    for cx, cz, a0 in corners:
        shapes += [(quarter(cx, cz, .34, .50, a0), GUTTER), (quarter(cx, cz, .60, .72, a0), LINE)]
    if closed_north:
        side = [(-4, 3.50), (4, 3.50), (4, 3.66), (-4, 3.66)]
        line = [(-4, 3.28), (4, 3.28), (4, 3.40), (-4, 3.40)]
        shapes += [(side, GUTTER), (line, LINE)]
    K.carpet(g, K.rect(-4, 4, -4, 4), shapes + extra, flat, ASPHALT)
    for cx, cz, a0 in corners:
        for k in range(2):
            outline = quarter(cx, cz, 0, .34, a0, 2, k * .5 + (.012 if k else 0), k * .5 + .5 - (0 if k else .012))
            K.slab(g, outline, 0, TOP, KERB[k], bevel=.022)
    if closed_north:
        joints = half_joints(8)
        for i, (a, b) in enumerate(zip(joints, joints[1:])):
            outline = K.rect(-4 + a + (.008 if i else 0), -4 + b - (.008 if i < 8 else 0), 3.66, 4.0)
            K.slab(g, outline, 0, TOP, KERB[i % 3], bevel=.022, side=KERB[(i + 1) % 3])
        K.skirt(g, [(-4, Y, 3.99), (4, Y, 3.99)], (0, 0, 1), JOINT)
    for arm in arms:
        at = ARMS[arm]
        p, q = at(-3.66, 4), at(3.66, 4)
        out = at(0, 1)
        edge_skirt(g, p, q, (out[0], 0, out[1]))
    for arm in arms:
        x, z = ARMS[arm](0, 4)
        name = {'south': 'entry', 'north': 'exit', 'east': 'side-4', 'west': 'side--4'}[arm]
        # The frozen contract keeps these normals as floats.
        g.connections.append(dict(id=name, position=[x, Y, z],
                                  normal=[0, 0, z / 4] if x == 0 else [x / 4, 0, 0], width=8))
    box_collider(g)


def ordered(g, names):
    """Sockets and connections in the order of the frozen contract."""
    by_id = {c['id']: c for c in g.connections}
    g.connections = [by_id[n] for n in names]
    for n in names:
        g.socket(n, tuple(by_id[n]['position']))


def tee(g, rng):
    junction(g, ('south', 'east', 'west'),
             manhole(.95, .55) + repair(-1.3, -.6, .8, .6, 5) + drain(-1.9, 3.55, 'x') + drain(1.9, 3.55, 'x') +
             crack([(.4, -1.7), (1.0, -1.35), (1.55, -1.45), (2.0, -.85)]))
    ordered(g, ('side--4', 'side-4', 'entry'))


def cross(g, rng):
    junction(g, ('south', 'north', 'east', 'west'),
             manhole(-.8, .85) + repair(1.0, -.9, .7, .75, 7) +
             crack([(-1.8, -1.6), (-1.15, -1.2), (-1.05, -.65), (-.4, -.3)]) +
             crack([(.5, 1.0), (1.1, 1.45), (1.8, 1.35)]))
    ordered(g, ('side--4', 'side-4', 'entry', 'exit'))


# -- dead end ---------------------------------------------------------------------

def board(g, z, y0, y1, shift):
    """A barrier plank with slanted warning stripes."""
    cuts = [-3.75 + .5 * i for i in range(16)]
    for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
        lean = .2
        outline = [(max(-3.75, a - (lean if i else 0)), y0), (max(-3.75, b - lean), y0),
                   (b if i < 14 else 3.75, y1), (a if i else -3.75, y1)]
        extrude(outline, z - .06, z + .06, '#c9483c' if (i + shift) % 2 else '#ece7da', axis='Z').into(g)


def road_end(g, rng):
    path = K.Straight(-4, 4)
    stop = [(K.rect(-3.2, 3.2, 2.45, 2.75), LINE)]
    shapes = lane_shapes(path, 0, 7.66) + dash_shapes(path, ((.5, 1.5), (2.5, 3.5), (4.5, 5.5)))
    shapes += [(K.rect(-3.66, 3.66, 3.50, 3.66), GUTTER)]
    surfaced(g, path, shapes + stop + manhole(1.75, -.7) + repair(-1.6, .9, .6, .7, 9) + drain(-3.53, .6))
    for side in (-1, 1):
        kerb_run(g, path, side, half_joints(8)[:-2] + [7.66])
        K.skirt(g, [(side * 3.99, Y, -4), (side * 3.99, Y, 4)], (side, 0, 0), JOINT)
    for i in range(8):
        K.slab(g, K.rect(-4 + i + (.008 if i else 0), -3 + i - (.008 if i < 7 else 0), 3.66, 4.0), 0, TOP,
               KERB[i % 3], bevel=.022, side=KERB[(i + 1) % 3])
    edge_skirt(g, (-3.66, -4), (3.66, -4), (0, 0, -1))
    K.skirt(g, [(-4, Y, 3.99), (4, Y, 3.99)], (0, 0, 1), JOINT)
    for x in (-3.55, -1.2, 1.2, 3.55):
        K.slab(g, K.rect(x - .2, x + .2, 2.95, 3.55), .06, .18, '#8f8b83', bevel=.03)
        extrude([(x - .055, .14), (x + .055, .14), (x + .055, .86), (x - .055, .86)], 3.2, 3.3,
                STEEL_DARK, axis='Z').into(g)
    board(g, 3.155, .58, .83, 0)
    board(g, 3.155, .27, .45, 1)
    for x in (-3.55, 3.55):
        lathe([(.075, 0), (.075, .03), (.052, .032)], 8, STEEL_DARK, center=(x, .85, 3.22)).into(g)
        lathe([(.052, 0), (.045, .045), (0, .07)], 8, '#e08a14', center=(x, .875, 3.22), material=3).into(g)
    connection(g, 'entry', (0, Y, -4), (0, 0, -1), 8)
    box_collider(g)


# -- ramp -------------------------------------------------------------------------

def below(polygon, line):
    """Clip a (u, y) polygon to y <= line(u) for a straight line."""
    result = []
    for p, q in zip(polygon, polygon[1:] + polygon[:1]):
        a, b = p[1] - line(p[0]), q[1] - line(q[0])
        if a <= 0:
            result.append(p)
        if a * b < 0:
            f = a / (a - b)
            result.append((p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f))
    return result


def masonry(low, high, roof):
    """Ashlar blocks in staggered courses, clipped under ``roof(u)``."""
    shapes = []
    for row in range(7):
        y0, y1 = row * .44 + .03, row * .44 + .44
        start = low + .06 - (.6 if row % 2 else 0)
        i = 0
        while start + i * 1.2 < high:
            a, b = max(low + .06, start + i * 1.2 + .025), min(high - .06, start + (i + 1) * 1.2 - .025)
            i += 1
            if b - a < .12:
                continue
            polygon = below([(a, y0), (b, y0), (b, y1 - .03), (a, y1 - .03)], lambda u: roof(u) - .07)
            if len(polygon) > 2:
                area = sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(polygon, polygon[1:] + polygon[:1]))
                if abs(area) > .03:
                    shapes.append((polygon, STONE[(row * 2 + i) % 3]))
    return shapes


def ramp(g, rng):
    path = K.Straight(-4, 4)

    def h(x, z):
        return (z + 4) * .375
    shapes = lane_shapes(path, 0, 8) + dash_shapes(path, ((.5, 1.5), (2.5, 3.5), (4.5, 5.5), (6.5, 7.5)))
    surfaced(g, path, shapes + drain(3.53, -1.2) + repair(-1.7, .4, .6, .75, 11), h)
    for side in (-1, 1):
        kerb_run(g, path, side, half_joints(8), height=h, y0=-.05, top=.025)
        roof = lambda z: (z + 4) * .375
        K.panel(g, [(-4, 0), (4, 0), (4, 3)], masonry(-4, 4, roof), lambda z, y, side=side: (side * 3.99, y, z),
                JOINT, (side, 0, 0))
    K.panel(g, [(-3.99, 0), (3.99, 0), (3.99, 3), (-3.99, 3)],
            masonry(-3.99, 3.99, lambda u: 2.96) + [(K.circle(0, .5, .34, sides=10), STEEL_DARK),
                                                    (K.circle(0, .5, .25, sides=10), '#1e252b')],
            lambda x, y: (x, y, 3.99), JOINT, (0, 0, 1))
    connection(g, 'entry', (0, 0, -4), (0, 0, -1), 8)
    connection(g, 'exit', (0, 3, 4), (0, 0, 1), 8)
    g.colliders.append(dict(type='ramp', center=[0, 1.4, 0], size=[8, 3, 8]))


# -- bridge -----------------------------------------------------------------------

def beam(g, x0, x1, y0, y1, z0, z1, paint, material=0, bevel=0):
    extrude([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], z0, z1, paint, axis='Z', material=material,
            bevel=bevel).into(g)


def bridge(g, rng):
    path = K.Straight(-4, 4)

    def h(x, z):
        return 3.0
    shapes = lane_shapes(path, 0, 8) + dash_shapes(path, ((.5, 1.5), (2.5, 3.5), (4.5, 5.5), (6.5, 7.5)))
    joints = [(K.rect(-3.66, 3.66, z - .09, z + .09), STEEL_DARK) for z in (-3.2, 3.2)]
    surfaced(g, path, shapes + joints + drain(3.53, 0) + drain(-3.53, 0), h)
    for side in (-1, 1):
        kerb_run(g, path, side, half_joints(8), height=lambda x, z: 2.88, y0=0, top=TOP)
        # Edge beam with drip lip; it carries the guard rail.
        outline = [(3.9, 2.56), (4.2, 2.62), (4.28, 2.72), (4.28, 2.985), (3.9, 2.985)]
        extrude([(side * x, y) for x, y in outline], -3.995, 3.995, '#b4aea2', axis='Z').into(g)
        beam(g, side * 4.268 - .025, side * 4.268 + .025, 2.78, 2.9, -3.99, 3.99, '#8f8a80')
        x = side * 4.15
        for i in range(9):
            z = -4 + i
            beam(g, x - .0225, x + .0225, 2.95, 4.2, z - .0225, z + .0225, STEEL, 1)
            beam(g, x - .06, x + .06, 2.975, 3.02, max(-3.99, z - .06), min(3.99, z + .06), STEEL_DARK, 1)
        for y, r in ((4.2, .034), (3.72, .022), (3.4, .022)):
            beam(g, x - r, x + r, y - r, y + r, -4.0, 4.0, STEEL, 1)
    beam(g, -3.95, 3.95, 2.74, 2.992, -3.99, 3.99, '#8d887e')
    for x in (-2.6, 0, 2.6):
        girder = [(-.24, 2.2), (.24, 2.2), (.24, 2.28), (.07, 2.3), (.07, 2.68), (.22, 2.7), (.22, 2.76),
                  (-.22, 2.76), (-.22, 2.7), (-.07, 2.68), (-.07, 2.3), (-.24, 2.28)]
        extrude([(x + u, y) for u, y in girder], -3.985, 3.985, '#4f7183', axis='Z').into(g)
        for z in (-1.6, 0, 1.6):
            for s in (-1, 1):
                beam(g, x + s * .11 - .07, x + s * .11 + .07, 2.28, 2.71, z - .02, z + .02, '#5d8294')
    for z in (-1.6, 1.6):
        beam(g, -2.55, 2.55, 2.42, 2.56, z - .045, z + .045, '#456374')
    for z in (-3.2, 3.2):
        # Bent: footings, octagonal columns, hammerhead cap and bearings.
        cap = [(-4.47, 2.08), (-3.85, 1.82), (3.85, 1.82), (4.47, 2.08), (4.47, 2.17), (-4.47, 2.17)]
        extrude(cap, z - .4, z + .4, '#aaa497', axis='Z', bevel=.035).into(g)
        for x in (-2.6, 0, 2.6):
            beam(g, x - .17, x + .17, 2.15, 2.22, z - .2, z + .2, '#39464f')
        for x in (-3.0, 3.0):
            lathe([(.43, 0), (.36, 1.55), (.5, 1.68), (.5, 1.86)], 8, '#a29c8f', center=(x, .22, z)).into(g)
            extrude(K.rect(x - .72, x + .72, z - .62, z + .62), 0, .28, '#8c877c', axis='Y', bevel=.05).into(g)
        beam(g, -2.7, 2.7, .95, 1.2, z - .1, z + .1, '#999387')
    connection(g, 'entry', (0, 3, -4), (0, 0, -1), 8)
    connection(g, 'exit', (0, 3, 4), (0, 0, 1), 8)
    g.colliders.append(dict(type='box', center=[0, 2.9, 0], size=[8, .2, 8]))


# -- roundabout -------------------------------------------------------------------

def arm_point(k, r, v):
    a = k * pi / 2
    return (r * cos(a) - v * sin(a), r * sin(a) + v * cos(a))


def flare(k, side):
    """From the mouth corner (13 m out, 4 m aside) back onto the circle."""
    p0 = Vector(arm_point(k, 13, side * 4))
    p1 = Vector(arm_point(k, 12.2, side * 4.3))
    a = k * pi / 2 + side * radians(27)
    p2 = Vector((13 * cos(a), 13 * sin(a)))
    return [tuple(p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t) for t in (0, .33, .67, 1)]


def rim(k):
    """Outer boundary from mouth k to the next one."""
    a0, a1 = k * pi / 2 + radians(27), k * pi / 2 + radians(63)
    arc = [(13 * cos(a0 + (a1 - a0) * i / 5), 13 * sin(a0 + (a1 - a0) * i / 5)) for i in range(1, 5)]
    return flare(k, 1) + arc + flare(k + 1, -1)[::-1]


def offset_in(line, d):
    """Parallel curve towards the centre of the roundabout."""
    result = []
    for i, p in enumerate(line):
        a, b = Vector(line[max(i - 1, 0)]), Vector(line[min(i + 1, len(line) - 1)])
        t = (b - a).normalized()
        if i == 0 or i == len(line) - 1:
            # The ends lie on a mouth edge: leave radially, like the joining road.
            axis = max((Vector(arm_point(k, 1, 0)) for k in range(4)), key=lambda v: v.dot(Vector(p)))
            t = -axis if i == 0 else axis
        n = Vector((-t.y, t.x))
        if n.dot(Vector(p)) > 0:
            n = -n
        result.append((p[0] + n.x * d, p[1] + n.y * d))
    return result


def along(line, count):
    """``count + 1`` points evenly spaced on a polyline."""
    lengths = [0]
    for a, b in zip(line, line[1:]):
        lengths.append(lengths[-1] + (Vector(b) - Vector(a)).length)
    result = []
    for i in range(count + 1):
        s = lengths[-1] * i / count
        j = next((j for j in range(1, len(lengths)) if lengths[j] >= s - 1e-9), len(lengths) - 1)
        f = (s - lengths[j - 1]) / (lengths[j] - lengths[j - 1] or 1)
        result.append(tuple(Vector(line[j - 1]).lerp(Vector(line[j]), f)))
    return result


def sector(r0, r1, a0, a1, steps):
    angles = [a0 + (a1 - a0) * i / steps for i in range(steps + 1)]
    outer = [(r1 * cos(a), r1 * sin(a)) for a in angles]
    return outer + [(r0 * cos(a), r0 * sin(a)) for a in reversed(angles)]


def roundabout(g, rng):
    outline, shapes = [], []
    for k in range(4):
        edge = [arm_point(k, 13, v) for v in (-3.66, 0, 3.66)]
        line = rim(k)
        # The asphalt ends on the same chords as the six kerb stones.
        outline += edge + along(line, 6)
        for d0, d1, paint in ((.34, .50, GUTTER), (.60, .72, LINE)):
            shapes.append((offset_in(line, d0) + offset_in(line, d1)[::-1], paint))
    for i in range(20):
        a = tau * (i + .25) / 20
        shapes.append((sector(8.93, 9.07, a, a + tau / 40, 1), LINE))
    for i in range(4):
        shapes.append((sector(5.45, 5.57, tau * i / 4, tau * (i + 1) / 4, 6), LINE))
    for k in range(4):
        for j in range(3):
            v = -2.9 + j * 1.05
            shapes.append(([arm_point(k, 12.15, v), arm_point(k, 12.45, v), arm_point(k, 12.45, v + .6),
                            arm_point(k, 12.15, v + .6)], LINE))
    for x, z, k in ((7.2, 4.4, 1),):
        shapes += repair(x, z, .75, .65, 20 + k)
    K.carpet(g, outline, shapes, flat, ASPHALT)

    for k in range(4):
        line = rim(k)
        inner = offset_in(line, .34)
        count = 6
        outer_points, inner_points = along(line, count), along(inner, count)
        for i in range(count):
            a, b = Vector(outer_points[i]), Vector(outer_points[i + 1])
            c, d = Vector(inner_points[i + 1]), Vector(inner_points[i])
            gap_a, gap_b = (.008 if i else 0), (.008 if i < count - 1 else 0)
            quad = [a.lerp(b, gap_a), b.lerp(a, gap_b), c.lerp(d, gap_b), d.lerp(c, gap_a)]
            K.slab(g, [tuple(p) for p in quad], 0, TOP, KERB[i % 3], bevel=.022)
        wall = K.Surf()
        for a, b in zip(outer_points, outer_points[1:]):
            p, q = Vector(a) * .998, Vector(b) * .998
            wall.quad((p.x, 0, p.y), (q.x, 0, q.y), (q.x, Y, q.y), (p.x, Y, p.y), (p.x, 0, p.y))
        wall.write(g, JOINT)
        p, q = arm_point(k, 13, -3.66), arm_point(k, 13, 3.66)
        out = arm_point(k, 1, 0)
        edge_skirt(g, p, q, (out[0], 0, out[1]))
        # Splitter island between entry and exit.
        wedge = [arm_point(k, 12.6, -.34), arm_point(k, 12.6, .34), arm_point(k, 11.0, .07), arm_point(k, 11.0, -.07)]
        K.slab(g, wedge, .05, TOP, KERB[1], bevel=.03)
    island(g, rng)
    for k in range(4):
        a = k * pi / 2
        connection(g, 'lane-' + str(k), (13 * cos(a), Y, 13 * sin(a)), (cos(a), 0, sin(a)), 8)


def island(g, rng):
    """Kerbed roundabout centre: cobbled apron, mound, flower beds and a tree."""
    kerb = lathe([(5.02, .02), (5.02, .175), (4.97, .2), (4.79, .2), (4.74, .14)], 24, KERB[0])
    kerb.paint(lambda c, n: KERB[int((atan2(c.z, c.x) + pi) / tau * 24) % 3])
    kerb.into(g)
    apron = lathe([(4.77, .09), (4.66, .155), (4.15, .165)], 24, STONE[0])
    apron.paint(lambda c, n: STONE[int((atan2(c.z, c.x) + pi) / tau * 24) % 3])
    apron.into(g)
    mound = lathe([(4.22, .08), (4.14, .19), (3.3, .33), (2.1, .44), (0, .52)], 14, K.GRASS[1])
    mound.paint(lambda c, n: K.GRASS[0] if K.fbm(c.x * .8, c.z * .8, 141) < .38 else
                K.GRASS[2] if K.fbm(c.x * .8, c.z * .8, 141) > .6 else K.GRASS[1])
    mound.into(g)
    soil = lathe([(2.62, .3), (2.55, .43), (1.95, .48), (1.85, .36)], 16, '#7a573c', closed=True)
    soil.into(g)
    for i in range(10):
        a = tau * (i + .5) / 10
        x, z = 2.25 * cos(a), 2.25 * sin(a)
        K.flower(g, x, .47, z, .22, rng, ('#d9594b', '#efc14f', '#f1ead8')[(i // 2) % 3], r=.17)
    for i in range(3):
        a = tau * i / 3 + .8
        K.shrub(g, 3.25 * cos(a), .26, 3.25 * sin(a), .55, rng)
    trunk = K.Surf()
    K.tube(trunk, [(0, .4, 0), (.02, .7, .01), (0, .92, 0)], [.17, .11, .09], 6)
    trunk.write(g, '#7d5c3f')
    for x, y, z, r in ((0, .97, 0, .66), (.5, .82, .24, .4), (-.46, .84, -.2, .42), (.06, .82, -.55, .35),
                       (-.2, .8, .5, .33)):
        K.stone(g, (x, y, z), (r, r * .36 if r > .5 else r * .5, r), rng,
                ('#3d6b37', '#46793a', '#578c41', '#6da04c'), floor=-.9)


DESIGNS = {'road-straight': straight, 'road-curve': curve, 'road-tee': tee, 'road-cross': cross,
           'road-end': road_end, 'road-ramp': ramp, 'road-bridge': bridge, 'road-roundabout': roundabout}
