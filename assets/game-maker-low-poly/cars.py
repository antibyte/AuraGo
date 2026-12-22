"""Passenger cars built with the hard-surface toolkit (MIT).

``sedan(entry)`` returns the same Mesh contract as ``vehicles.vehicle(entry)``:
hinge doors ``door_-1``/``door_1``, steer/axle nodes with wheel children and the
sockets driver, passenger, exhaust.

How a car is put together here (copy it for other bodies):
  1. one lofted shell from cross sections with a shoulder crease,
  2. wheel arches cut with exact booleans (cutter paint = dark liner),
  3. greenhouse as its own closed cage, windows cut IN with inset,
  4. shut lines, lamps, grille and plates are insets of cut regions,
  5. doors are the shell's own faces taken out and thickened, the holes closed
     towards the inside so an open door shows a cabin,
  6. wheels are lathed tyre + dished rim + spokes, inside the arches.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Vector, Matrix
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, loft, mirrored_ring, around, tone

PAINT, TRIM, DARK = '#2b8c86', '#27343b', '#161e23'
GLASS, CHROME, RUBBER = '#1d3a4a', '#c4d2d6', '#20282c'
LAMP, TAIL, AMBER, PLATE = '#ffe2ad', '#a8170f', '#c96c0c', '#d8d5c8'
SEAT, LINER = '#8a6648', '#12181c'

AXLES, TRACK, RADIUS = (1.42, -1.38), .80, .34

# z, bottom, sill x, side x, crease y, belt x, belt y, top centre y
SHELL = [
    (-2.31, .44, .66, .71, .71, .66, .845, .872),
    (-2.23, .34, .80, .85, .74, .77, .915, .945),
    (-1.90, .27, .87, .91, .77, .81, .945, .975),
    (-1.38, .25, .89, .935, .775, .81, .95, .98),
    (-.80, .25, .875, .915, .76, .80, .945, .97),
    (.00, .25, .875, .915, .745, .80, .935, .96),
    (.96, .25, .875, .915, .73, .79, .92, .95),
    (1.42, .25, .89, .935, .715, .785, .875, .915),
    (1.98, .28, .87, .90, .68, .75, .805, .85),
    (2.22, .33, .80, .84, .65, .70, .755, .795),
    (2.31, .39, .66, .72, .60, .61, .69, .715),
]


def ring(yb, xs, xw, yc, xt, yt, yd):
    return mirrored_ring([(0, yb), (xs - .1, yb), (xs, yb + .09), (xw, .52), (xw, yc), (xt, yt),
                          (xt - .16, yt + (yd - yt) * .7), (0, yd)])


def shell():
    body = loft([row[0] for row in SHELL], [ring(*row[1:]) for row in SHELL], PAINT)
    for z in AXLES:
        for s in (-1, 1):
            arch = lathe([(.43, .56), (.43, 1.3)], 18, LINER, axis='X', center=(0, RADIUS + .01, z))
            body = body.difference(arch if s > 0 else arch.mirrored())
    return body


def cabin():
    """Greenhouse cage: tumblehome sides, wrapped screens, flat crowned roof."""
    right = dict(a0=(.775, .885, 1.06), b0=(.785, .90, .00), c0=(.785, .91, -.94), d0=(.755, .90, -1.50),
                 f0=(.42, .905, 1.17), r0=(.42, .925, -1.60),
                 a1=(.625, 1.385, .40), b1=(.65, 1.435, -.03), c1=(.635, 1.42, -.62), d1=(.605, 1.375, -.955),
                 f1=(.36, 1.422, .455), m1=(.37, 1.482, -.03), m2=(.36, 1.465, -.62), r1=(.35, 1.40, -.985))
    names = list(right)
    index = {n: i for i, n in enumerate(names)}
    verts = [right[n] for n in names] + [(-right[n][0], right[n][1], right[n][2]) for n in names]
    flip = len(names)
    faces = []
    for spec in ('f0 a0 a1 f1', 'f1 a1 b1 m1', 'm1 b1 c1 m2', 'm2 c1 d1 r1', 'r1 d1 d0 r0',
                 'a0 b0 b1 a1', 'b0 c0 c1 b1', 'c0 d0 d1 c1'):
        half = [index[n] for n in spec.split()]
        faces += [half, [i + flip for i in half][::-1]]
    for low, high in (('f0', 'f1'), ('f1', 'm1'), ('m1', 'm2'), ('m2', 'r1'), ('r1', 'r0')):
        faces.append([index[low] + flip, index[low], index[high], index[high] + flip])
    under = [index[n] for n in ('f0', 'a0', 'b0', 'c0', 'd0', 'r0')]
    faces.append(under[::-1] + [i + flip for i in under])
    return Solid(verts, faces, PAINT).clean().recalc()


def window(glass, where, frame=.042, seal=.018, individual=False):
    """Pillar paint, rubber seal, then dark glass sunk flush inside it.

    The second inset must only see the pane left by the first one: the painted
    frame lies in the same plane, so a position test alone would swallow it.
    """
    mark = '#010203'
    glass.inset(where, frame, paint=mark, individual=individual)
    panes = [glass.center(i) for i, tag in enumerate(glass.tags) if tag[0] == mark]
    inner = lambda c, n: any((c - p).length < 1e-4 for p in panes)
    glass.inset(inner, seal, depth=-.012, rim=DARK, paint=GLASS, material=2, individual=individual)


def wheel(g, name, side, z):
    """Steer/axle node plus the spinning wheel below it."""
    x = side * TRACK
    steer = 'steer_%s_%s' % (name, 'l' if side < 0 else 'r')
    g.moving_part(steer, (x, RADIUS, z), 'steer' if name == 0 else 'axle')
    box((x - side * .08, RADIUS, z), (.1, .11, .11), TRIM).into(g)
    g.moving_part('wheel_' + steer, (x, RADIUS, z), 'wheel', (1, 0, 0), steer)
    tyre = lathe([(.226, -.10), (.30, -.115), (.34, -.078), (.34, .078), (.30, .115), (.226, .10)],
                 18, RUBBER, axis='X', closed=True)
    rim = lathe([(0, -.085), (.228, -.085), (.234, .09), (.222, .112), (.195, .098), (.182, .05), (0, .05)],
                18, [TRIM, TRIM, CHROME, CHROME, CHROME, DARK], axis='X', material=[0, 0, 1, 1, 1, 0])
    spoke = extrude([(-.036, .04), (.036, .04), (.024, .197), (-.024, .197)], .052, .092,
                    CHROME, axis='X', material=1)
    spokes = around(spoke, 5, 'X')
    hub = lathe([(.068, .05), (.06, .10), (.03, .114), (0, .116)], 10, [CHROME, CHROME, TRIM],
                axis='X', material=1)
    for part in (tyre, rim, spokes, hub):
        if side < 0:
            part = part.mirrored()
        part.move((x, RADIUS, z)).into(g)


def sedan(entry):
    g = Mesh(entry['id'])
    body = shell()
    right = lambda c, n: n.x > .45 and c.x > .6
    left = lambda c, n: n.x < -.45 and c.x < -.6
    topside = lambda c, n: n.y > .6 and c.y > .7
    nose = lambda c, n: n.z > .85 and c.z > 2.2
    tail = lambda c, n: n.z < -.85 and c.z < -2.2
    outer = lambda c, n: not (abs(c.x) < .9 and (RADIUS - c.y) ** 2 < .2 and
                              min(abs(c.z - a) for a in AXLES) < .44)

    # dark sill and lower valances: straight cut lines, then paint
    body.cut((0, .385, 0), (0, 1, 0), lambda c, n: c.y < .6 and abs(n.y) < .8)
    body.paint(TRIM, lambda c, n: c.y < .385 and abs(n.y) < .93 and outer(c, n) and c.x ** 2 > .5)
    body.paint(DARK, lambda c, n: n.y < -.9)

    # chrome rubbing strip along the flanks; the doors carry their share of it
    for flank in (right, left):
        strip = body.region([(-.92, .585), (.955, .585), (.955, .622), (-.92, .622)], 'X', flank)
        body.paint(CHROME, strip, material=1)

    # shut lines: hood, boot lid, rear doors, fuel flap
    hood = body.region([(-.66, 1.20), (.66, 1.20), (.56, 2.19), (-.56, 2.19)], 'Y', topside)
    body.inset(hood, .007, rim=DARK)
    boot = body.region([(-.64, -2.20), (.64, -2.20), (.66, -1.68), (-.66, -1.68)], 'Y', topside)
    body.inset(boot, .007, rim=DARK)
    for flank in (right, left):
        rear = body.region([(-.015, .42), (-.015, 1.06), (-1.10, 1.06), (-1.10, .84), (-.93, .72),
                            (-.93, .42)], 'X', flank)
        body.inset(rear, .007, rim=DARK)
    flap = body.region([(-1.95, .80), (-1.73, .80), (-1.73, .91), (-1.95, .91)], 'X', left)
    body.inset(flap, .006, rim=DARK)

    # lamps, grille, intake and number plates cut into nose and tail
    for s in (-1, 1):
        lamp = body.region([(s * x, y) for x, y in ((.37, .57), (.655, .58), (.665, .685), (.385, .67))]
                           [::s], 'Z', nose)
        body.inset(lamp, .016, depth=-.014, rim=DARK, paint=LAMP, material=3)
        rearlamp = body.region([(s * x, y) for x, y in ((.34, .69), (.655, .69), (.655, .815), (.34, .815))]
                               [::s], 'Z', tail)
        body.inset(rearlamp, .016, depth=-.012, rim=DARK, paint=TAIL, material=3)
    grille = body.region([(-.33, .55), (.33, .55), (.36, .685), (-.36, .685)], 'Z', nose)
    body.inset(grille, .018, depth=-.025, rim=CHROME, paint=DARK, rim_material=1)
    intake = body.region([(-.46, .41), (.46, .41), (.42, .475), (-.42, .475)], 'Z', nose)
    body.inset(intake, .012, depth=-.025, rim=TRIM, paint=DARK)
    plate = body.region([(-.25, .675), (.25, .675), (.25, .80), (-.25, .80)], 'Z', tail)
    body.inset(plate, .014, depth=-.012, rim=TRIM, paint=PLATE)

    # front doors: the shell's own skin, taken out and thickened
    doors = {}
    for s, flank in ((-1, left), (1, right)):
        outline = [(.945, .42), (.945, 1.06), (-.015, 1.06), (-.015, .42)]
        opening = body.region(outline, 'X', flank)
        body.inset(opening, .0065, rim=DARK)
        inner = body.region([(.93, .433), (.93, 1.05), (-.002, 1.05), (-.002, .433)], 'X', flank)
        doors[s] = body.take(inner)
        body.open_into('X', s * .30, LINER)
        low, high = doors[s].bounds()
        doors[s].scale((1, .992, .995), about=(low + high) / 2)     # shut gap, no shared planes
    body.into(g)

    glass = cabin()
    side_front = {}
    for s in (-1, 1):
        front_side = lambda c, n, s=s: c.x * s > .5 and .04 < c.z < .8 and abs(n.x) > .7
        side_front[s] = glass.take(front_side)
        glass.open_into('X', s * .22, LINER)
    window(glass, lambda c, n: n.z > .35 and c.z > .5, .05)
    window(glass, lambda c, n: n.z < -.35 and c.z < -1.0, .05)
    window(glass, lambda c, n: abs(n.x) > .7 and -.7 < c.z < -.2, .042, individual=True)
    glass.into(g)

    # wheel arch lips
    for z in AXLES:
        for s in (-1, 1):
            path = []
            for i in range(10):
                a = radians(2 + 176 * i / 9)
                point, _ = body.hit((s * 2, RADIUS + .455 * sin(a), z + .455 * cos(a)), (-s, 0, 0))
                path.append((s * (abs(point.x) + .004 if point else .91), RADIUS + .448 * sin(a), z + .448 * cos(a)))
            tube(path, .020, tone(PAINT, .88), sides=4).into(g)

    # bumpers wrap the corners, a chrome strip on each
    for s in (1, -1):
        low = .515 if s > 0 else .555
        path = []
        for angle in (-68, -58, -44, -22, 0, 22, 44, 58, 68):
            a = radians(angle)
            out = Vector((sin(a), 0, s * cos(a)))
            point, _ = body.hit(Vector((0, low, s * 1.75)) + out * 3, -out)
            path.append(point + out * .012)
        tube(path, [.03, .052, .056, .056, .056, .056, .056, .052, .03], TRIM, sides=6, flat=.8).into(g)
        strip = [p + Vector((p.x * .03, .006, s * .045)) for p in path[2:-2]]
        tube(strip, .014, CHROME, sides=4, material=1).into(g)

    # cabin furniture, visible through open doors
    for s in (-1, 1):
        x = s * .50
        box((x, .50, .16), (.38, .15, .46), SEAT, bevel=.045).into(g)
        box((x, .80, -.12), (.36, .56, .13), SEAT, bevel=.045, rotation=_tilt(-.16)).into(g)
        box((x, 1.14, -.19), (.21, .15, .09), tone(SEAT, .85), bevel=.03).into(g)
        box((x, .40, .16), (.26, .09, .34), DARK).into(g)
    box((0, .86, .80), (1.3, .15, .22), TRIM, bevel=.04).into(g)
    steering = tube([(-.50 + .16 * cos(tau * i / 12), .90 + .15 * sin(tau * i / 12),
                      .57 - .045 * sin(tau * i / 12)) for i in range(12)], .02, DARK, sides=4, closed=True)
    steering.into(g)
    tube([(-.50, .90, .57), (-.50, .84, .76)], .03, DARK, sides=5).into(g)

    # exhaust and a few underside masses
    tube([(-.52, .31, -1.95), (-.52, .31, -2.345)], .05, CHROME, sides=8, material=1).into(g)
    lathe([(.033, 0), (.033, .012)], 8, DARK, axis='Z', center=(-.52, .31, -2.352)).into(g)

    for s, flank in ((-1, left), (1, right)):
        g.moving_part('door_%d' % s, (s * .90, .72, .935), 'hinge', (0, 1, 0))
        skin = doors[s]
        surface = skin.copy()
        skin.thicken((-s * .055, 0, 0), paint=TRIM, rim=PAINT).recalc().into(g)
        pane = side_front[s]
        pane.inset(lambda c, n: True, .042, rim=PAINT)
        pane.inset(lambda c, n: c.y > 1.0 and .1 < c.z < .75 and abs(n.x) > .7 and abs(c.x) > .66,
                   .018, depth=-.01, rim=DARK, paint=GLASS, material=2)
        pane.thicken((-s * .035, 0, 0), paint=TRIM, rim=DARK).recalc().into(g)
        point, _ = surface.hit((s * 2, .86, .17), (-s, 0, 0))
        box((abs(point.x) * s + s * .006, .86, .17), (.028, .032, .15), CHROME, bevel=.008, material=1).into(g)
        # armrest and pocket on the inside
        box((s * .828, .72, .42), (.07, .07, .42), DARK, bevel=.015).into(g)
        # mirror on a short stalk at the front corner of the window
        box((s * .84, .975, .80), (.17, .035, .07), TRIM, rotation=_roll(s * .15)).into(g)
        mirror = loft([.765, .80, .875], [_oval(s * .975, 1.03, .065, .05), _oval(s * .98, 1.035, .1, .075),
                                          _oval(s * .965, 1.03, .085, .06)], PAINT)
        mirror.paint(GLASS, lambda c, n: n.z < -.9, material=2).into(g)
    g.part = 'body'

    for index, z in enumerate(AXLES):
        for side in (-1, 1):
            wheel(g, index, side, z)
    g.part = 'body'

    g.socket('driver', (-.44, .90, -.02))
    g.socket('passenger', (.44, .90, -.02))
    g.socket('exhaust', (-.52, .31, -2.35))
    return g


def _oval(x, y, half_w, half_h, sides=8):
    return [(x + half_w * cos(tau * (i + .5) / sides), y + half_h * sin(tau * (i + .5) / sides))
            for i in range(sides)]


def _tilt(angle):
    return Matrix.Rotation(angle, 3, 'X')


def _roll(angle):
    return Matrix.Rotation(angle, 3, 'Z')
