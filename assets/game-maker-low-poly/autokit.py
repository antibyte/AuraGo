"""Shared parts for the road vehicles (MIT).

Bodies are designed per vehicle; what every vehicle has in common lives here:
wheels, arches, greenhouses, glazing, doors, lamps, bumpers, mirrors, seats.
Author coordinates: metres, +Y up, +Z forward, +X to the side.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Vector, Matrix
from solids import Solid, box, extrude, lathe, tube, loft, mirrored_ring, around, tone

TRIM, DARK = '#27343b', '#161e23'
GLASS, CHROME, RUBBER = '#1d3a4a', '#c4d2d6', '#20282c'
STEEL = '#8a9ba3'
LAMP, TAIL, AMBER, BLUE = '#ffe2ad', '#a8170f', '#c96c0c', '#1a63d8'
PLATE, SEAT, LINER = '#d8d5c8', '#8a6648', '#12181c'

RIGHT, LEFT = 1, -1


def flank(s, depth=.6, facing=.45):
    """Predicate for one side wall of a body."""
    return lambda c, n: n.x * s > facing and c.x * s > depth


def tilt(angle):
    return Matrix.Rotation(angle, 3, 'X')


def yaw(angle):
    return Matrix.Rotation(angle, 3, 'Y')


def roll(angle):
    return Matrix.Rotation(angle, 3, 'Z')


def oval(x, y, half_w, half_h, sides=8):
    return [(x + half_w * cos(tau * (i + .5) / sides), y + half_h * sin(tau * (i + .5) / sides))
            for i in range(sides)]


def put(body, origin, direction, lift=0):
    """Point on the surface, lifted outwards."""
    point, normal = body.hit(origin, direction)
    assert point is not None, ('no surface', origin, direction)
    return point + normal * lift


# -- wheels -------------------------------------------------------------------

def tyre(radius, width, rim, sides, paint=RUBBER):
    return lathe([(rim, -width * .45), (radius * .9, -width * .5), (radius, -width * .34),
                  (radius, width * .34), (radius * .9, width * .5), (rim, width * .43)],
                 sides, paint, axis='X', closed=True)


def rim_disc(rim, width, sides, outer, dish=DARK, face=1):
    """Barrel, lip and recessed dish of a wheel; +X is the outside."""
    return lathe([(0, -width * .37), (rim + .002, -width * .37), (rim + .008, width * .39),
                  (rim - .006, width * .49 * face), (rim * .84, width * .42), (rim * .77, width * .2),
                  (0, width * .2)], sides, [TRIM, TRIM, outer, outer, outer, dish], axis='X',
                 material=[0, 0, 1, 1, 1, 0])


def _spokes(rim, width, count, paint, inner, outer):
    inner = min(inner, .034 * pi / count)
    spoke = extrude([(-inner, .04), (inner, .04), (outer, rim * .87), (-outer, rim * .87)],
                    width * .2, width * .4, paint, axis='X', material=1)
    return around(spoke, count, 'X')


def wheel_parts(radius, width, style, sides, paint, rim_ratio=None):
    """Tyre, rim and face of one wheel around the origin, outside towards +X."""
    w = width
    if style == 'spoke5':            # the sedan wheel
        parts = [lathe([(.226, -.10), (.30, -.115), (.34, -.078), (.34, .078), (.30, .115), (.226, .10)],
                       18, RUBBER, axis='X', closed=True)]
        parts.append(lathe([(0, -.085), (.228, -.085), (.234, .09), (.222, .112), (.195, .098),
                            (.182, .05), (0, .05)], 18, [TRIM, TRIM, CHROME, CHROME, CHROME, DARK],
                           axis='X', material=[0, 0, 1, 1, 1, 0]))
        spoke = extrude([(-.036, .04), (.036, .04), (.024, .197), (-.024, .197)], .052, .092,
                        CHROME, axis='X', material=1)
        parts.append(around(spoke, 5, 'X'))
        parts.append(lathe([(.068, .05), (.06, .10), (.03, .114), (0, .116)], 10, [CHROME, CHROME, TRIM],
                           axis='X', material=1))
        return parts
    rim = radius * (rim_ratio or .66)
    if style == 'offroad':
        rim = radius * .6
        out, inside = radius - .022, w * .47
        parts = [lathe([(rim, -inside * .9), (out, -inside * .8), (out, inside * .8), (rim, inside * .9)],
                       sides, RUBBER, axis='X', closed=True)]
        block = box((0, -out, 0), (w * .84, .044, radius * .24), RUBBER)
        parts.append(around(block, 10, 'X'))
        parts.append(lathe([(rim + .004, -w * .36), (rim + .008, w * .42), (rim * .8, w * .42),
                            (rim * .72, w * .2), (0, w * .2)], sides, [TRIM, paint, paint, DARK], axis='X',
                           material=[0, 1, 1, 0]))
        parts.append(_spokes(rim, w, 6, paint, .05, .036))
        return parts
    parts = [tyre(radius, w, rim, sides)]
    if style == 'alloy':             # many thin spokes
        parts.append(rim_disc(rim, w, sides, paint))
        parts.append(_spokes(rim, w, 9, paint, .022, .014))
        parts.append(lathe([(.062, w * .2), (.05, w * .44), (0, w * .46)], 10, [paint, TRIM], axis='X', material=1))
    elif style == 'rally':           # broad six-spoke competition wheel
        parts.append(rim_disc(rim, w, sides, paint))
        parts.append(_spokes(rim, w, 6, paint, .03, .048))
        parts.append(lathe([(.07, w * .2), (.055, w * .46), (0, w * .5)], 8, [paint, CHROME], axis='X', material=1))
    elif style == 'hubcap':          # white wall and a domed chrome cap
        parts.append(lathe([(rim - .004, w * .36), (rim * 1.2, w * .36), (rim * 1.22, w * .51),
                            (rim - .004, w * .47)], sides, '#e7e3d6', axis='X', closed=True))
        parts.append(rim_disc(rim, w, sides, paint, paint))
        parts.append(lathe([(rim * .66, w * .2), (rim * .58, w * .4), (rim * .34, w * .5), (0, w * .55)],
                           12, CHROME, axis='X', material=1))
    elif style in ('steel', 'police'):
        parts.append(rim_disc(rim, w, sides, paint, TRIM if style == 'police' else paint))
        cap = .5 if style == 'police' else .36
        parts.append(lathe([(rim * cap, w * .2), (rim * cap * .9, w * .42), (0, w * .48)], 10, CHROME,
                           axis='X', material=1))
        hole = box((w * .2, rim * .66, 0), (.02, rim * .16, rim * .26), DARK)
        parts.append(around(hole, 6, 'X'))
    elif style == 'truck':           # dished steel wheel with a proud hub and bolts
        parts.append(lathe([(rim + .004, -w * .36), (rim + .008, w * .44), (rim * .8, w * .42),
                            (rim * .74, w * .2), (0, w * .2)], sides, [TRIM, paint, paint, paint], axis='X',
                           material=[0, 1, 1, 1]))
        parts.append(lathe([(rim * .46, w * .2), (rim * .32, w * .42), (rim * .18, w * .56), (0, w * .58)], 8,
                           [paint, CHROME, CHROME], axis='X', material=1))
        bolt = box((w * .22, rim * .62, 0), (.03, rim * .13, rim * .13), DARK)
        parts.append(around(bolt, 6, 'X'))
    return parts


def wheel(g, index, side, z, x, radius, width=.23, style='spoke5', paint=CHROME, sides=18,
          dual=False, stub=True, rim_ratio=None):
    """Steer/axle node ``index`` with its spinning wheel; ``x`` is the half track."""
    at = (side * x, radius, z)
    steer = 'steer_%s_%s' % (index, 'l' if side < 0 else 'r')
    g.moving_part(steer, at, 'steer' if index == 0 else 'axle')
    if stub:
        box((at[0] - side * .08, radius, z), (.1, .11, .11), TRIM).into(g)
    g.moving_part('wheel_' + steer, at, 'wheel', (1, 0, 0), steer)
    parts = wheel_parts(radius, width, style, sides, paint, rim_ratio)
    if dual:
        parts = [p.move((width * .53, 0, 0)) for p in parts]
        rim = radius * (rim_ratio or .66)
        parts.append(tyre(radius, width, rim, sides).move((-width * .53, 0, 0)))
        parts.append(lathe([(0, -width * .8), (rim + .006, -width * .8), (rim + .006, width * .3),
                            (0, width * .3)], sides, TRIM, axis='X'))
    for part in parts:
        if side < 0:
            part = part.mirrored()
        part.move(at).into(g)
    g.part = 'body'


def wheels(g, axles, x, radius, **style):
    """Both wheels of every axle; ``axles`` lists z in node order."""
    for index, z in enumerate(axles):
        for side in (-1, 1):
            wheel(g, index, side, z, x, radius, **style)


def open_edges(body):
    bm, _ = body.to_bm()
    count = sum(len(e.link_faces) != 2 for e in bm.edges)
    bm.free()
    return count


def arches(body, axles, radius, inner, clearance=.09, paint=LINER, sides=18):
    """Exact wheel wells; ``inner`` is the half width of the liner wall.

    All wells are cut in one boolean (a second one would damage the slivers of
    the first). ``radius``, ``inner`` and ``clearance`` may be tuples per axle.

    Where a cutter edge grazes a body edge the boolean leaves an open seam, so
    the radius is nudged by a few millimetres until the shell stays closed.
    """
    for nudge in (0, .004, -.004, .007, -.007, .011, -.011, .016, -.016):
        cutter = Solid()
        for i, z in enumerate(axles):
            r, wall, gap = (v[i] if isinstance(v, tuple) else v for v in (radius, inner, clearance))
            arch = lathe([(r + gap + nudge, wall + nudge * 3), (r + gap + nudge, 1.7)], sides, paint, axis='X',
                         center=(0, r + .01, z))
            cutter.add(arch, arch.mirrored())
        result = body.difference(cutter)
        if not open_edges(result):
            return result
    raise AssertionError(('wheel arches leave the body open', axles, radius))


def arch_lips(g, body, axles, radius, paint, gap=.115, thick=.02, fallback=.9, steps=10):
    """Rolled lip around every wheel well, seated on the body side."""
    for z in axles:
        for s in (-1, 1):
            path = []
            for i in range(steps):
                a = radians(2 + 176 * i / (steps - 1))
                point, _ = body.hit((s * 3, radius + (radius + gap + .007) * sin(a),
                                     z + (radius + gap + .007) * cos(a)), (-s, 0, 0))
                path.append((s * (abs(point.x) + .004 if point else fallback),
                             radius + (radius + gap) * sin(a), z + (radius + gap) * cos(a)))
            tube(path, thick, paint, sides=4).into(g)


def flare(x0, x1, z, y, inner, thick, paint, start=0, end=180, steps=8, material=0):
    """Arc-shaped fender or box flare: an annular sector between two x planes."""
    angles = [radians(start + (end - start) * i / steps) for i in range(steps + 1)]
    outline = [(z + (inner + thick) * cos(a), y + (inner + thick) * sin(a)) for a in angles]
    outline += [(z + inner * cos(a), y + inner * sin(a)) for a in reversed(angles)]
    return extrude(outline, x0, x1, paint, axis='X', material=material)


def pair_flare(g, x0, x1, z, y, inner, thick, paint, **kw):
    part = flare(x0, x1, z, y, inner, thick, paint, **kw)
    part.copy().into(g)
    part.mirrored().into(g)


# -- glass --------------------------------------------------------------------

def window(glass, where, frame=.042, seal=.018, individual=False, paint=GLASS):
    """Pillar paint, rubber seal, then dark glass sunk flush inside it.

    The second inset must only see the pane left by the first one: the painted
    frame lies in the same plane, so a position test alone would swallow it.
    """
    mark = '#010203'
    before = [(i, tag) for i, tag in enumerate(glass.tags) if where(glass.center(i), glass.normal(i))]
    assert before, 'window selects nothing'
    original = before[0][1][0]
    glass.inset(where, frame, paint=mark, individual=individual)
    panes = [glass.center(i) for i, tag in enumerate(glass.tags) if tag[0] == mark]
    assert panes, (original, 'pane lost')
    inner = lambda c, n: any((c - p).length < 1e-4 for p in panes)
    glass.inset(inner, seal, depth=-.012, rim=DARK, paint=paint, material=2, individual=individual)
    return glass


def marked(solid, mark):
    """Predicate for the faces currently painted ``mark``."""
    centres = [solid.center(i) for i, tag in enumerate(solid.tags) if tag[0] == mark]
    return lambda c, n: any((c - p).length < 1e-4 for p in centres)


def unmark(solid, paint, prefix='#0100'):
    solid.tags = [(paint if tag[0].startswith(prefix) else tag[0], tag[1]) for tag in solid.tags]
    return solid


FRONT, REAR, ROOF = '#010001', '#010002', '#010003'


def side_mark(i):
    return '#0100%02x' % (16 + i)


def greenhouse(base, top, crown, front, rear):
    """Glasshouse cage from right-hand pillar points, front to back.

    ``base``/``top`` are the lower and upper ends of the pillar lines,
    ``crown`` the roof crease above each top point, ``front``/``rear`` the
    centre points of the screen bases. Faces come back marked so ``glaze`` can
    find them; finish with ``unmark``.
    """
    count = len(base)
    right = list(base) + list(top) + list(crown) + [front, rear]
    size = len(right)
    verts = [tuple(v) for v in right] + [(-v[0], v[1], v[2]) for v in right]
    b, t, m = range(0, count), range(count, 2 * count), range(2 * count, 3 * count)
    f, r = 3 * count, 3 * count + 1
    faces, paints = [], []

    def half(face, paint):
        faces.append(face)
        paints.append(paint)
        faces.append([i + size for i in face][::-1])
        paints.append(paint)

    def middle(low, high, paint):
        faces.append([low + size, low, high, high + size])
        paints.append(paint)

    half([f, b[0], t[0], m[0]], FRONT)
    middle(f, m[0], FRONT)
    for i in range(count - 1):
        half([m[i], t[i], t[i + 1], m[i + 1]], ROOF)
        middle(m[i], m[i + 1], ROOF)
        half([b[i], b[i + 1], t[i + 1], t[i]], side_mark(i))
    half([m[-1], t[-1], b[-1], r], REAR)
    middle(m[-1], r, REAR)
    under = [f] + list(b) + [r]
    faces.append(under[::-1] + [i + size for i in under])
    paints.append(ROOF)
    return Solid(verts, faces, paints).clean().recalc()


def glaze(cage, mark, frame=.045, seal=.018, individual=False):
    return window(cage, marked(cage, mark), frame, seal, individual)


def door_pane(cage, segment, s, inner):
    """Take one side window out of the cage and close the hole behind it."""
    mine = marked(cage, side_mark(segment))
    pane = cage.take(lambda c, n: c.x * s > 0 and mine(c, n))
    cage.open_into('X', s * inner, LINER)
    return pane


# -- doors --------------------------------------------------------------------

def cut_door(body, s, front, back, low, high, inner, depth=.6, gap=.0065, facing=.45, liner=LINER,
             slant=None):
    """Shut line, then take the door skin out and close the opening inwards.

    ``slant`` = (kink height, z at the top) lets the front edge follow an A pillar.
    """
    side = flank(s, depth, facing)

    def shape(f, b, lo, hi):
        front_edge = [(f, lo), (f, hi)] if slant is None else [(f, lo), (f, slant[0]), (slant[1] + f - front, hi)]
        return front_edge + [(b, hi), (b, lo)]

    opening = body.region(shape(front, back, low, high), 'X', side)
    body.inset(opening, gap, rim=DARK)
    bm, _ = body.to_bm()
    holes = [tuple(round(v, 3) for v in e.verts[0].co) for e in bm.edges if e.is_boundary]
    bm.free()
    assert not holes, ('open body before door cut', len(holes), holes[:4])
    door = body.region(shape(front - gap * 2, back + gap * 2, low + gap * 2, high - gap), 'X', side)
    skin = body.take(door)
    body.open_into('X', s * inner, liner)
    a, b = skin.bounds()
    skin.scale((1, .992, .995), about=(a + b) / 2)
    return skin


def hang_door(g, s, skin, pivot, paint, pane=None, thickness=.055, handle=None, frame=.042,
              armrest=None, inner=TRIM, handle_paint=CHROME):
    """Thicken the skin into a door on its hinge, with window, handle and armrest."""
    g.moving_part('door_%d' % s, pivot, 'hinge', (0, 1, 0))
    surface = skin.copy()
    skin.thicken((-s * thickness, 0, 0), paint=inner, rim=paint).recalc().into(g)
    if pane is not None:
        pane.paint('#010031')
        pane.inset(lambda c, n: True, frame, rim=paint, paint='#010032')
        unmark(pane, paint, '#010031')
        pane.inset(marked(pane, '#010032'), .018, depth=-.01, rim=DARK, paint=GLASS, material=2)
        pane.thicken((-s * .035, 0, 0), paint=inner, rim=DARK).recalc().into(g)
    if handle:
        y, z = handle
        point, _ = surface.hit((s * 3, y, z), (-s, 0, 0))
        box((point.x + s * .006, y, z), (.028, .032, .15), handle_paint, bevel=.008, material=1).into(g)
    if armrest:
        y, z = armrest
        point, _ = surface.hit((s * 3, y, z), (-s, 0, 0))
        box((point.x - s * (thickness + .025), y, z), (.07, .07, .4), DARK, bevel=.015).into(g)
    return surface


def car_mirror(g, x, y, z, s, paint, stalk=TRIM):
    """Wing mirror on a short stalk; ``x`` is the body side it grows from."""
    box((s * (x + .06), y - .045, z), (.17, .035, .07), stalk, rotation=roll(s * .15)).into(g)
    mirror = loft([z - .035, z, z + .075],
                  [oval(s * (x + .195), y + .01, .065, .05), oval(s * (x + .2), y + .015, .1, .075),
                   oval(s * (x + .185), y + .01, .085, .06)], paint)
    mirror.paint(GLASS, lambda c, n: n.z < -.9, material=2).into(g)


def truck_mirror(g, s, x, y, z, reach, height=.42, paint=TRIM, drop=.28, soft=.025):
    """Tall mirror on two tube arms from the cab front corner; ``reach`` is its x."""
    for dy in (height * .42, -height * .42):
        tube([(s * x, y + dy * .6, z - .12), (s * (reach - .04), y + dy, z + .03)], .022, TRIM, sides=5).into(g)
    head = box((s * reach, y, z + .04), (.15, height, .08), paint, bevel=soft)
    head.paint(GLASS, lambda c, n: n.z < -.9, material=2).into(g)
    if drop:
        low = box((s * reach, y - height / 2 - .09, z + .04), (.13, .14, .08), paint, bevel=.02)
        low.paint(GLASS, lambda c, n: n.z < -.9, material=2).into(g)
        tube([(s * reach, y - height / 2 + .02, z + .04), (s * reach, y - height / 2 - .05, z + .04)],
             .02, TRIM, sides=5).into(g)


# -- lamps, plates, bumpers -----------------------------------------------------

def lamp(body, outline, where, paint=LAMP, both=True, width=.016, depth=-.014, rim=DARK,
         material=3, axis='Z'):
    """Lamp cut into the skin; ``outline`` is the right-hand one, mirrored if ``both``."""
    for s in ((1, -1) if both else (1,)):
        points = [(s * u, v) for u, v in outline][::s]
        region = body.region(points, axis, where)
        body.inset(region, width, depth=depth, rim=rim, paint=paint, material=material)
    return body


def rect(x0, x1, y0, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def panel(body, outline, where, paint, axis='Z', width=.014, depth=-.012, rim=TRIM, material=0,
          rim_material=None):
    region = body.region(outline, axis, where)
    body.inset(region, width, depth=depth, rim=rim, paint=paint, material=material,
               rim_material=rim_material)
    return body


def disc_lamp(at, radius, paint=LAMP, facing=1, bezel=CHROME, sides=8, depth=.05):
    """Round lamp bowl looking along +Z or -Z, its rear sunk into the body."""
    part = lathe([(0, -depth), (radius * 1.22, -depth), (radius * 1.25, .012), (radius * 1.03, .022),
                  (radius * .9, .012), (0, .026)], sides, [bezel, bezel, bezel, bezel, paint], axis='Z',
                 material=[1, 1, 1, 1, 3])
    if facing < 0:
        part.scale((1, 1, -1))
    return part.move(at)


def bumper(g, body, s, y, radius, paint=TRIM, lift=.012, angles=(-68, -58, -44, -22, 0, 22, 44, 58, 68),
           reach=1.75, chrome=True, flat=.8, sides=6):
    """Bumper wrapped round one end of the body by ray casting."""
    path = []
    for angle in angles:
        a = radians(angle)
        out = Vector((sin(a), 0, s * cos(a)))
        point, _ = body.hit(Vector((0, y, s * reach)) + out * 3, -out)
        assert point is not None, ('bumper misses', angle)
        path.append(point + out * lift)
    radii = [radius * .55] + [radius * .93] + [radius] * (len(path) - 4) + [radius * .93, radius * .55]
    tube(path, radii, paint, sides=sides, flat=flat).into(g)
    if chrome:
        strip = [p + Vector((p.x * .03, .006, s * radius * .8)) for p in path[2:-2]]
        tube(strip, radius * .25, CHROME, sides=4, material=1).into(g)
    return path


def wiper(g, body, start, end, front=4.0):
    """Wiper arm and blade lying on the windscreen; points are (x, y)."""
    points = [put(body, (x, y, front), (0, 0, -1), .016) for x, y in (start, end)]
    tube(points, .011, DARK, sides=4).into(g)
    mid = points[0].lerp(points[1], .72)
    along = (points[1] - points[0]).normalized()
    tube([mid - along * .2, mid + along * .16], .016, DARK, sides=4).into(g)


# -- cabin ----------------------------------------------------------------------

def seats(g, x, base, z, paint=SEAT, width=.38, back=.56, headrest=True, soft=.045):
    """A pair of bucket seats; ``base`` is the floor under them."""
    for s in (-1, 1):
        box((s * x, base + .1, z), (width, .15, .46), paint, bevel=soft).into(g)
        box((s * x, base + .1 + back * .55, z - .28), (width * .95, back, .13), paint, bevel=soft,
            rotation=tilt(-.16)).into(g)
        if headrest:
            box((s * x, base + .14 + back * 1.1, z - .35), (.21, .15, .09), tone(paint, .85), bevel=soft * .7).into(g)
        box((s * x, base, z), (width * .7, .09, .34), DARK).into(g)


def dashboard(g, width, y, z, wheel_x=-.5, floor=None):
    """Dash across the cab with a steering wheel on the driver's side."""
    box((0, y - .04, z), (width, .15, .22), TRIM, bevel=.04).into(g)
    rim = [(wheel_x + .16 * cos(tau * i / 8), y + .15 * sin(tau * i / 8), z - .23 - .045 * sin(tau * i / 8))
           for i in range(8)]
    tube(rim, .02, DARK, sides=4, closed=True).into(g)
    tube([(wheel_x, y, z - .23), (wheel_x, y - .06, z - .04)], .03, DARK, sides=5).into(g)


def exhaust(g, x, y, z0, z1, radius=.05, paint=CHROME):
    """Tail pipe from z0 (hidden) to the outlet z1."""
    tube([(x, y, z0), (x, y, z1)], radius, paint, sides=8, material=1).into(g)
    lathe([(radius * .66, 0), (radius * .66, .012)], 8, DARK, axis='Z', center=(x, y, z1 - .007)).into(g)


def squash(g, above, factor):
    """Lower everything over ``above`` to keep a design inside its old height."""
    def low(v):
        return (v[0], above + (v[1] - above) * factor, v[2]) if v[1] > above else tuple(v)
    for part in g.parts.values():
        part['vertices'] = [low(v) for v in part['vertices']]
    g.pivots = {k: (low(p), parent) for k, (p, parent) in g.pivots.items()}


def people_sockets(g, x, y, z):
    g.socket('driver', (-x, y, z))
    g.socket('passenger', (x, y, z))
