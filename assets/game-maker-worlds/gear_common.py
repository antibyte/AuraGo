"""Shared colours and small parts for the maritime equipment (MIT).

Author coordinates: metres, +Y up, +Z forward. Separate solids always bite a few
millimetres into each other, so nothing floats and nothing shares a plane.
"""
from math import sin, cos, pi, tau
from mathutils import Vector, Matrix
from solids import Solid, lathe, tube, loft, tone

IRON, IRON_DARK, IRON_LIGHT = '#3a454d', '#232b31', '#56656e'
BRASS, BRASS_LIGHT, BRASS_DARK = '#d09c3e', '#e8bd5c', '#9a7030'
COPPER, COPPER_DARK = '#b8663c', '#8a4a2e'
STEEL, SILVER = '#8b9ca6', '#c2ccd0'
WOOD, WOOD_DARK, WOOD_LIGHT = '#a9713f', '#6b4630', '#c89d6b'
RED, RED_DARK, CREAM = '#a93a2e', '#6f2622', '#e9dcb8'
ROPE, ROPE_DARK = '#c7a56e', '#8f7047'
BLACK = '#14181b'
LAMP, AMBER = '#ffd27a', '#e58a2c'


def aim(solid, direction, at=(0, 0, 0)):
    """Turn a solid built along +Z into ``direction`` and move it to ``at``."""
    return solid.transform(Vector((0, 0, 1)).rotation_difference(Vector(direction).normalized()).to_matrix(), at)


def rivet(at, normal, r=.014, paint=STEEL, sides=4):
    """Low pyramid rivet standing on a surface."""
    head = lathe([(r, -r * .5), (r * .7, r * .35), (0, r * .7)], sides, paint, axis='Z', material=1)
    return aim(head, normal, at)


def ring_of_rivets(count, radius, height, r=.014, paint=STEEL, axis='Y', start=0.0, center=(0, 0, 0), sides=4):
    """Rivets around a drum of ``radius`` at ``height`` along ``axis``."""
    out = Solid()
    c = Vector(center)
    for i in range(count):
        a = start + tau * i / count
        u, v = cos(a), sin(a)
        n = {'Y': Vector((u, 0, v)), 'Z': Vector((u, v, 0)), 'X': Vector((0, u, v))}[axis]
        k = Vector((1 if axis == 'X' else 0, 1 if axis == 'Y' else 0, 1 if axis == 'Z' else 0))
        out.add(rivet(c + n * radius + k * height, n, r, paint, sides))
    return out


def turned(profile, sides, paint, axis='Y', center=(0, 0, 0), material=0, closed=False):
    """Shorthand for a lathe."""
    return lathe(profile, sides, paint, axis=axis, center=center, material=material, closed=closed)


def hoop(radius, inner, low, high, sides, paint, axis='Y', center=(0, 0, 0), material=1, chamfer=.006):
    """Flat band around a drum with chamfered outer edges."""
    c = min(chamfer, (high - low) * .3, (radius - inner) * .6)
    profile = [(inner, low), (radius - c, low), (radius, low + c), (radius, high - c), (radius - c, high),
               (inner, high)]
    return lathe(profile, sides, paint, axis=axis, center=center, material=material, closed=True)


def rod(a, b, r, paint, sides=6, material=1):
    return tube([a, b], r, paint, sides=sides, material=material)


def resample(points, step):
    """Even spacing along a polyline."""
    pts = [Vector(p) for p in points]
    out, carry = [pts[0]], 0.0
    for a, b in zip(pts, pts[1:]):
        length = (b - a).length
        d = step - carry
        while d < length:
            out.append(a.lerp(b, d / length))
            d += step
        carry = (carry + length) % step
    if (out[-1] - pts[-1]).length > step * .35:
        out.append(pts[-1])
    else:
        out[-1] = pts[-1]
    return out


def rope(path, r, paint=ROPE, dark=ROPE_DARK, sides=6, smooth=1, closed=False, lay=True):
    """Laid rope: a tube whose ring turns a little at every station, so the
    two-tone faces run round it as twisted strands."""
    cord = tube(path, r, paint, sides=sides, smooth=smooth, closed=closed)
    if not lay:
        return cord
    rings = len(cord.verts) // sides
    centres = [sum(cord.verts[i * sides:(i + 1) * sides], Vector()) / sides for i in range(rings)]
    # a closed loop must come back onto itself after a whole number of faces
    step = (round(rings * .09) * tau / sides / rings) if closed else .52
    for i in range(rings):
        ahead = centres[(i + 1) % rings] if closed or i < rings - 1 else centres[i]
        behind = centres[(i - 1) % rings] if closed or i else centres[i]
        turn = Matrix.Rotation(step * i, 3, (ahead - behind).normalized())
        for k in range(i * sides, (i + 1) * sides):
            cord.verts[k] = centres[i] + turn @ (cord.verts[k] - centres[i])
    mid = tone(paint, .76)
    for f in range(len(cord.faces) - (0 if closed else 2)):
        if f % sides % 2:
            cord.tags[f] = (mid, 0)
    return cord


def whipping(a, b, r, paint=ROPE_DARK):
    """Binding around a rope end."""
    return tube([a, b], r, paint, sides=6)


def link(center, along, side, length, width, wire, paint=IRON, sides=4):
    """One stadium shaped chain link lying in the plane (along, side)."""
    c, u = Vector(center), Vector(along).normalized()
    v = Vector(side)
    v = (v - u * v.dot(u)).normalized()
    a, b = length / 2 - width / 2, width / 2 - wire
    path = [c + u * a + v * b, c + u * (a + b), c + u * a - v * b,
            c - u * a - v * b, c - u * (a + b), c - u * a + v * b]
    return tube(path, wire, paint, sides=sides, closed=True, material=1)


def chain(path, length=.12, width=.075, wire=.016, paint=IRON, roll=0.0):
    """Interlocked links along a polyline, every second one turned 90 degrees."""
    points = resample(path, length - wire * 3.0)
    out = Solid()
    for i, (a, b) in enumerate(zip(points, points[1:])):
        u = (b - a).normalized()
        side = u.orthogonal().normalized()
        if abs(u.y) < .9:
            side = u.cross(Vector((0, 1, 0))).normalized()
        other = u.cross(side).normalized()
        angle = roll + (pi / 2 if i % 2 else 0)
        out.add(link((a + b) / 2, u, side * cos(angle) + other * sin(angle), length, width, wire,
                     tone(paint, 1.12 if i % 2 else 1.0)))
    return out


def plank_drum(levels, staves, paint, seam, axis='Y', tones=(1.0, 1.1, .9, 1.05)):
    """Coopered body: ``levels`` = [(height, radius)], grooves between staves."""
    stations, rings = [], []
    for y, r in levels:
        outline = []
        for i in range(staves):
            for share, k in ((.05, 1.0), (.95, 1.0), (1.0, .965)):
                a = tau * (i + share) / staves
                outline.append((r * k * cos(a), r * k * sin(a)))
        stations.append(y)
        rings.append(outline)
    drum = loft(stations, rings, paint, axis=axis)
    for f in range((len(levels) - 1) * staves * 3):
        i, k = (f % (staves * 3)) // 3, f % 3
        drum.tags[f] = (seam if k else tone(paint, tones[i % len(tones)]), 0)
    return drum
