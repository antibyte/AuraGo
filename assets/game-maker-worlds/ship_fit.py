"""Deck fittings shared by the ships: guns, ports, hatches, windows, boats, damage (MIT).

Every piece sinks a little into what carries it; nothing lies in the same plane.
"""
from math import sin, cos, pi
from mathutils import Vector, Matrix
from solids import Solid, box, lathe, tube, extrude, tone, loft

IRON, IRON_DARK, BRASS = '#3a454d', '#232b31', '#d9a441'
GLASS, LAMP = '#24485a', '#ffd488'
ROPE = '#b59a6b'


def facing(normal, up=(0, 1, 0)):
    """Rotation whose local +Z is ``normal`` and whose local +Y stays upright."""
    z = Vector(normal).normalized()
    x = Vector(up).cross(z)
    if x.length < 1e-6:
        x = Vector((1, 0, 0))
    x.normalize()
    y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def placed(solid, at, normal):
    """A solid authored in the XY plane (front +Z) set onto a surface."""
    return solid.transform(facing(normal), at)


def slab(w, h, depth, paint, bevel=0, offset=(0, 0, 0)):
    return box(offset, (w, h, depth), paint, bevel=bevel)


def window(w, h, frame='#d9a441', glass=GLASS, depth=.1, border=.11, mullion=True, arch=0.0):
    """Framed pane with a real reveal; authored in XY, front +Z, back at z = 0."""
    hw, hh = w / 2, h / 2
    iw, ih = hw - border, hh - border
    outer = [(-hw, -hh), (hw, -hh), (hw, hh), (0, hh + arch), (-hw, hh)]
    inner = [(-iw, -ih), (iw, -ih), (iw, ih), (0, ih + arch), (-iw, ih)]
    verts = [(x, y, 0) for x, y in outer] + [(x, y, depth) for x, y in outer]
    verts += [(x, y, depth) for x, y in inner] + [(x, y, depth * .35) for x, y in inner]
    faces, paints = [], []
    for k, (a, b) in enumerate(((0, 1), (1, 2), (2, 3), (3, 4), (4, 0))):
        faces.append((a, b, b + 5, a + 5))
        faces.append((a + 5, b + 5, b + 10, a + 10))
        faces.append((a + 10, b + 10, b + 15, a + 15))
        paints += [tone(frame, .8), frame, tone(frame, .55)]
    faces.append((15, 16, 17, 18, 19))
    faces.append((4, 3, 2, 1, 0))
    paints += [glass, frame]
    mats = [0] * (len(faces) - 2) + [2, 0]
    result = Solid(verts, faces, paints, mats)
    if mullion:
        result.add(box((0, 0, depth * .45), (border * .5, ih * 2 + .02, depth * .45), tone(frame, .9)))
    return result


def lantern(at, size, stem=None):
    """Six sided stern lantern with a warm glass body."""
    s = size
    body = lathe([(0, -s * .62), (s * .34, -s * .34), (s * .48, s * .34), (s * .64, s * .38), (s * .16, s * .72),
                  (0, s * .95)], 6, [BRASS, LAMP, BRASS, BRASS, BRASS], material=[1, 3, 1, 1, 1]).move(at)
    if stem:
        body.add(tube([stem, (at[0], at[1] - s * .5, at[2])], s * .09, IRON_DARK, sides=4))
    return body


# -- guns ---------------------------------------------------------------------

def gun(x_breech, x_muzzle, y, deck_y, bore=.15, carriage='#8d2f27', barrel=IRON):
    """Cannon on a truck carriage firing towards +X (authored at z = 0)."""
    length = x_muzzle - x_breech
    r = bore
    b = lathe([(0, -r * 1.3), (r * 1.18, 0), (r * .76, length * .84), (r * 1.04, length * .92), (r * 1.0, length),
               (0, length - r * .8)], 6, [barrel, tone(barrel, 1.2), barrel, barrel, '#0c1013'],
              axis='X', material=[1] * 4 + [0]).move((x_breech, y, 0))
    base = deck_y - .03
    top = y - r * .2
    cheek = [(x_breech + .02, base + .08), (x_breech + length * .52, base + .08), (x_breech + length * .52, top),
             (x_breech + length * .2, top), (x_breech + length * .2, top - r), (x_breech + .02, top - r)]
    b.add(extrude(cheek, -r * 1.35, r * 1.35, carriage, axis='Z'))
    for wx in (x_breech + length * .1, x_breech + length * .42):
        b.add(box((wx, base + r * .75, 0), (r * 1.5, r * 1.5, r * 4.2), '#4a3428'))
    return b


def port(hull, z, y, side, w, h, lid='#b23a2e', outside='#252220', frame='#d8a84a', open_lid=True, hole='#0d0f11'):
    """Gun port seated on the skin: framed dark opening, the lid triced up above."""
    p, normal = hull.point(z, y, side)
    rot = facing(normal)
    result = Solid()
    if open_lid:
        result.add(box((0, 0, -.02), (w, h, .09), hole))
        flap = box((0, -h * .5, 0), (w * 1.04, h * .96, .055), lid)
        flap.paint(outside, lambda c, n: n.z > .5)
        flap.rotate(-1.15, 'X').move((0, h * .54, .05))
        result.add(flap)
    else:
        result.add(box((0, 0, 0), (w, h, .09), outside))
        result.add(box((0, h * .3, .045), (w * .86, h * .1, .045), IRON_DARK))
    # Mirrored ports stay upright on both sides.
    return result.transform(rot, p)


# -- deck ---------------------------------------------------------------------

def coaming(x, z, w, length, deck_y, height, paint='#6b4630', inner='#14100e', bars=True):
    """Static hatch surround with a dark hold and a grating."""
    result = Solid()
    t = min(w, length) * .09
    low, high = deck_y - .04, deck_y + height
    mid, size = (low + high) / 2, high - low
    result.add(box((x - w / 2 + t / 2, mid, z), (t, size, length), paint))
    result.add(box((x + w / 2 - t / 2, mid, z), (t, size, length), paint))
    result.add(box((x, mid - .002, z - length / 2 + t / 2 + .004), (w - t * 2 + .006, size - .006, t), paint))
    result.add(box((x, mid - .002, z + length / 2 - t / 2 - .004), (w - t * 2 + .006, size - .006, t), paint))
    result.add(box((x, deck_y + .012, z), (w - t * 1.3, .05, length - t * 1.3), inner))
    if bars:
        count = 3
        for i in range(1, count):
            result.add(box((x - w / 2 + w * i / count, deck_y + .046, z), (t * .5, .03, length - t * 1.5), paint))
        for i in range(1, count):
            result.add(box((x, deck_y + .056, z - length / 2 + length * i / count), (w - t * 1.5, .022, t * .5), paint))
    return result


def grating(x, z, w, length, deck_y, paint='#8a5d3b'):
    return coaming(x, z, w, length, deck_y, .12, paint)


def lid(x, hinge_z, w, length, y, paint='#7a5033', strap=IRON_DARK):
    """Hatch cover lying aft of its hinge (opens upwards around +X)."""
    result = box((x, y, hinge_z - length / 2), (w, .09, length), paint, bevel=.02)
    for s in (-.3, .3):
        result.add(box((x + s * w, y + .048, hinge_z - length * .48), (w * .08, .028, length * .96), strap))
    result.add(lathe([(.05, 0), (.075, .025), (.05, .05)], 6, BRASS, axis='Y',
                     center=(x, y + .04, hinge_z - length * .82), material=1))
    return result


def capstan(x, z, deck_y, r, paint='#8a5d3b', bars=True):
    result = lathe([(r * 1.05, -.03), (r * 1.05, r * .28), (r * .62, r * .45), (r * .55, r * 1.45),
                    (r * .95, r * 1.6), (r * .95, r * 2.05), (r * .6, r * 2.2), (0, r * 2.22)], 8,
                   [IRON_DARK, paint, paint, paint, IRON_DARK, paint, BRASS], center=(x, deck_y, z))
    if bars:
        for k in range(2):
            a = k * pi / 2 + .5
            d = Vector((cos(a), 0, sin(a))) * r * 2.3
            c = Vector((x, deck_y + r * 1.82, z))
            result.add(tube([c - d, c + d], r * .12, '#c09058', sides=4))
    return result


def helm_wheel(x, y, z, r, paint='#9a6a3c'):
    """Spoked steering wheel on a pedestal; ``y`` is the deck."""
    hub = y + r * 1.2
    result = lathe([(r * .9, -.035), (r, -.035), (r, .035), (r * .9, .035)], 8, paint, axis='Z',
                   center=(x, hub, z), closed=True)
    for k in range(4):
        a = k * pi / 4
        d = Vector((cos(a), sin(a), 0)) * r * 1.28
        c = Vector((x, hub, z))
        result.add(tube([c - d, c + d], r * .06, paint, sides=4))
    result.add(lathe([(r * .2, -.09), (r * .2, .09)], 8, BRASS, axis='Z', center=(x, hub, z), material=1))
    result.add(box((x, y + r * .6, z + .13), (r * .5, r * 1.3, .16), '#5a3c28', bevel=.02))
    result.add(box((x, hub, z + .07), (r * .16, r * .16, .1), IRON_DARK))
    return result


def stairs(x, z_foot, z_head, y_foot, y_head, width, paint='#a9784a', rail='#5a3c28', handrail=True):
    """Companion ladder with stringers, treads and rails."""
    result = Solid()
    steps = max(3, int(round((y_head - y_foot) / .4)))
    for i in range(steps):
        t = (i + .7) / steps
        y = y_foot + (y_head - y_foot) * t - .03
        z = z_foot + (z_head - z_foot) * (i + .5) / steps
        result.add(box((x, y, z), (width, .07, abs(z_head - z_foot) / steps * 1.15), paint))
    for s in (-1, 1):
        a = Vector((x + s * width * .52, y_foot, z_foot))
        b = Vector((x + s * width * .52, y_head, z_head))
        result.add(tube([a, b], .07, rail, sides=4))
        if handrail:
            up = Vector((0, .62, 0))
            result.add(tube([a + up, b + up], .045, rail, sides=4))
            result.add(tube([a, a + up * 1.03], .05, rail, sides=4))
            result.add(tube([b - up * .03, b + up * 1.03], .05, rail, sides=4))
    return result


def railing(path, height, posts, rail='#d9bd8d', post=None, radius=.055, sink=.04, mid=False):
    """Open balustrade along a polyline of deck or rail points."""
    result = Solid()
    points = [Vector(p) for p in path]
    lengths = [(b - a).length for a, b in zip(points, points[1:])]
    total = sum(lengths)

    def along(distance):
        for (a, b), size in zip(zip(points, points[1:]), lengths):
            if distance <= size + 1e-6:
                return a.lerp(b, distance / max(size, 1e-6))
            distance -= size
        return points[-1]

    for i in range(posts):
        p = along(total * i / max(1, posts - 1))
        result.add(tube([p - Vector((0, sink, 0)), p + Vector((0, height, 0))], radius * .72, post or rail, sides=4))
    up = Vector((0, height, 0))
    result.add(tube([p + up for p in points], radius, rail, sides=4))
    if mid:
        result.add(tube([p + up * .52 for p in points], radius * .5, post or rail, sides=3))
    return result


def barrel(x, y, z, r, paint='#a9713f', hoop=IRON_DARK, sides=6):
    return lathe([(r * .78, -.02), (r * .97, r * .5), (r * 1.05, r * .72), (r * 1.05, r * 1.55), (r * .97, r * 1.78),
                  (r * .8, r * 2.3), (r * .66, r * 2.26)], sides,
                 [paint, hoop, tone(paint, 1.07), hoop, paint, tone(paint, .7)], center=(x, y, z))


def crate(x, y, z, size, paint='#b98a52', angle=0.0):
    w, h, d = size
    result = box((0, h / 2 - .02, 0), (w, h, d), paint, bevel=min(size) * .08)
    result.add(box((0, h / 2 - .02, 0), (w * 1.035, h * .14, d * 1.035), tone(paint, .72)))
    return result.rotate(angle, 'Y').move((x, y, z))


def coil(x, y, z, r, paint=ROPE):
    result = lathe([(r, 0), (r * .84, r * .42), (r * .62, r * .24), (r * .4, r * .46), (r * .18, 0)], 7, paint, center=(x, y - .015, z))
    return result


def anchor(at, size, normal=(1, 0, 0), stock='#6b4630', iron=IRON_DARK):
    """Admiralty anchor hanging flat against the skin (top at the origin)."""
    s = size
    result = tube([(0, 0, 0), (0, -s, 0)], s * .045, iron, sides=4)
    result.add(tube([(-s * .34, -s * .68, 0), (-s * .2, -s * .9, 0), (0, -s * 1.0, 0), (s * .2, -s * .9, 0),
                     (s * .34, -s * .68, 0)], s * .045, iron, sides=4))
    for side in (-1, 1):
        result.add(extrude([(side * s * .43, -s * .74), (side * s * .33, -s * .56), (side * s * .25, -s * .73)],
                           -s * .03, s * .03, iron, axis='Z'))
    result.add(box((0, -s * .14, 0), (s * .62, s * .085, s * .085), stock))
    result.add(box((0, s * .03, 0), (s * .16, s * .09, s * .05), iron))
    return placed(result, at, normal)


def boat(length, beam, depth, hull='#e7ddc6', trim='#8a5d3b', inside='#b98a57', cover=None):
    """Small ship's boat, keel on y = 0, centred, bow towards +Z."""
    stations = [-.5, -.34, -.08, .18, .36, .5]
    widths = [.62, .9, 1.0, .86, .55, .06]
    rings = []
    for t, w in zip(stations, widths):
        x = beam / 2 * w
        lift = depth * .35 * (abs(t) * 2) ** 3
        half = [(0, lift), (x * .62, lift + depth * .14), (x * .95, depth * .55), (x, depth + lift * .5),
                (x * .84, depth + lift * .5 + .01), (x * .66, depth * .62 + lift * .3), (0, depth * .55)]
        rings.append(half + [(-a, b) for a, b in reversed(half[1:-1])])
    result = loft([t * length for t in stations], rings, hull)
    top = lambda c, n: c.y > depth * .95 and n.y > .7
    result.paint(trim, top)
    result.paint(cover or inside, lambda c, n: n.y > .35 and c.y > depth * .5 and not top(c, n))
    result.paint(tone(hull, .75), lambda c, n: c.y < depth * .3)
    if not cover:
        for t in (-.22, .14):
            result.add(box((0, depth * .76, t * length), (beam * .78, depth * .12, length * .075), trim))
    return result


def cowl(at, height, r, paint='#e7ddc6', mouth='#a8322a'):
    """Bent ventilator with a flared mouth looking forward."""
    x, y, z = at
    result = tube([(x, y - .05, z), (x, y + height * .66, z), (x, y + height * .9, z + r * .45),
                   (x, y + height, z + r * 1.5)], [r, r, r * 1.12, r * 1.6], paint, sides=6, caps=False)
    result.add(lathe([(r * 1.6, 0), (r * 1.05, -r * .55), (0, -r * .75)], 8, [mouth, mouth], axis='Z',
                     center=(x, y + height, z + r * 1.5)))
    return result


# -- damage -------------------------------------------------------------------

def damage(g, hull, spots, splinter='#c79a63', hole='#17100c'):
    """Shot holes with splintered planks, hidden until the damaged clip."""
    g.moving_part('damage', (0, 0, 0), 'damage')
    for index, (side, z, y, r) in enumerate(spots):
        p, normal = hull.point(z, y, side)
        ring = [(.95, .05), (.42, .34), (.3, .98), (-.16, .46), (-.82, .62), (-.55, .02), (-.98, -.5),
                (-.22, -.4), (.05, -1.0), (.36, -.38), (.9, -.55), (.55, -.12)]
        outline = [(a * r, b * r * .8) for a, b in ring]
        patch = extrude(outline, -.05, .045, hole, axis='Z')
        for k, angle in enumerate((.7, 2.3, 4.0, 5.5)):
            d = Vector((cos(angle + index), sin(angle + index), 0))
            side_d = Vector((-d.y, d.x, 0))
            base = d * r * .55
            tip = d * r * (1.15 + .15 * (k % 2))
            verts = [base + side_d * r * .14 + Vector((0, 0, .02)), base - side_d * r * .14 + Vector((0, 0, .02)),
                     base + Vector((0, 0, .085)), tip + Vector((0, 0, .1))]
            patch.add(Solid(verts, [(0, 1, 2), (0, 3, 1), (1, 3, 2), (2, 3, 0)], splinter))
        placed(patch, p, normal).into(g)
    g.part = 'body'


def rudder(g, hull, pivot_z, top, width, thickness, paint, edge, iron=IRON_DARK, pivot_y=-.3):
    """Rudder blade hung on the sternpost, its head running up into the counter."""
    bottom = hull.keel_y(-.47) + .02
    g.moving_part('rudder', (0, pivot_y, pivot_z), 'rotate', (0, 1, 0))
    heights = [bottom, bottom * .5, -.05, top * .55, top]
    front = [hull.end_z(y) + thickness * .15 for y in heights]
    outline = [(front[4], top), (front[3], top * .55), (front[2], -.05), (front[1], bottom * .5), (front[0], bottom),
               (front[0] - width * .84, bottom + .04), (front[1] - width, bottom * .5),
               (front[2] - width * .72, -.05), (front[3] - width * .38, top * .55), (front[4] - width * .22, top)]
    extrude(outline, -thickness / 2, thickness / 2, paint, axis='X').into(g)
    for k, y in ((1, bottom * .5), (3, top * .55)):
        box((0, y, front[k] - width * .2), (thickness * 1.5, .08, width * .5), iron).into(g)
    g.part = 'body'
