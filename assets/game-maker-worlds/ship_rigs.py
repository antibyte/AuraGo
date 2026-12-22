"""Masts, yards, sails, standing rigging and flags (MIT).

Sails are thin closed solids with belly, alternating cloth seams, a reef band
and reef points on both faces. All rigging is real geometry: three sided lines.
"""
from math import sin, pi
from mathutils import Vector
from solids import Solid, tone, tube, lathe, box

SPAR, SPAR_DARK, ROPE, ROPE_LIGHT, IRON = '#8a5f3c', '#4e3627', '#40352c', '#8d7656', '#2a3238'


def spar(a, b, r0, r1=None, paint=SPAR, sides=6):
    r1 = r0 if r1 is None else r1
    return tube([a, b], [r0, r1], paint, sides=sides)


def yard(a, b, radius, paint=SPAR):
    """Spar tapered to both ends."""
    a, b = Vector(a), Vector(b)
    return tube([a, a.lerp(b, .2), a.lerp(b, .5), a.lerp(b, .8), b],
                [radius * .55, radius * .86, radius, radius * .86, radius * .55], paint, sides=5)


def line(a, b, radius=.025, paint=ROPE):
    return tube([a, b], radius, paint, sides=3)


def band(center, radius, height, paint=IRON, sides=8):
    x, y, z = center
    return lathe([(radius, 0), (radius, height)], sides, paint, center=(x, y, z))


def mast(z, heel, height, radius, x=0.0, tops=(), paint=SPAR, rake=0.0, cap_paint=SPAR_DARK, platform=None):
    """Stepped mast: a lower mast and thinner upper masts, with fighting tops.

    ``tops`` are heights of the mast joints as shares of the whole height;
    ``rake`` leans the mast aft per metre of height.
    """
    result = Solid()
    at = lambda y: Vector((x, y, z - rake * (y - heel)))
    joints = [heel] + [heel + (height - heel) * t for t in tops] + [height]
    r = radius
    for index, (low, high) in enumerate(zip(joints, joints[1:])):
        start = low - (height - heel) * .045 if index else low
        shift = Vector((0, 0, r * 1.15)) if index else Vector()
        result.add(tube([at(start) + shift, at(high) + shift * (0 if index == len(joints) - 2 else .3)],
                        [r, r * .8], paint, sides=6 if index == 0 else 4))
        if index < len(joints) - 2:
            result.add(band(at(high - r * 2.6) + Vector((0, 0, r * .4)), r * 1.18, r * 1.3, cap_paint))
            if platform and index == 0:
                result.add(top_platform(at(high - r * 1.0), platform, radius))
            else:
                for side in (-1, 1):
                    result.add(box(at(high - r * .9) + Vector((side * r * 1.1, 0, r * .4)),
                                   (r * .5, r * .45, r * 4.2), cap_paint))
                result.add(box(at(high - r * .7) + Vector((0, 0, r * .4)), (r * 7.5, r * .4, r * .7), cap_paint))
        r *= .72
    result.add(lathe([(0, 0), (r * 2.1, r * 1.1), (0, r * 2.4)], 6, cap_paint,
                     center=(x, height - r, z - rake * (height - heel))))
    return result


def top_platform(at, half, radius):
    """D shaped fighting top: flat aft, rounded forward, with a dark rim."""
    x, y, z = at
    outline = [(-half, -half * .55), (half, -half * .55), (half, half * .2), (half * .6, half * .8),
               (0, half), (-half * .6, half * .8), (-half, half * .2)]
    n = len(outline)
    verts = [(x + u, y, z + v) for u, v in outline] + [(x + u * 1.06, y + radius * .7, z + v * 1.06) for u, v in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    paints = [SPAR_DARK, '#b98a57'] + ['#2f251e'] * n
    return Solid(verts, faces, paints).recalc()


# -- sails --------------------------------------------------------------------

class Sail:
    """A four cornered (or, with head0 == head1, three cornered) sail."""

    def __init__(self, foot0, foot1, head1, head0, belly, roach=(0, 0, 0), flat_head=True):
        self.f0, self.f1, self.h1, self.h0 = (Vector(v) for v in (foot0, foot1, head1, head0))
        self.belly, self.roach, self.flat_head = Vector(belly), Vector(roach), flat_head

    def at(self, u, v):
        low = self.f0.lerp(self.f1, u)
        high = self.h0.lerp(self.h1, u)
        p = low.lerp(high, v)
        swell = sin(pi * min(.985, max(.015, u))) ** .75
        swell *= sin(pi * (.12 + v * (.83 if self.flat_head else .76)))
        if (self.h1 - self.h0).length < .01:
            swell *= min(1.0, (1 - v) * 2.6)
        return p + self.belly * swell + self.roach * (sin(pi * u) * max(0.0, 1 - v * 2.2))

    def normal(self, u, v):
        du = self.at(min(1, u + .04), v) - self.at(max(0, u - .04), v)
        dv = self.at(u, min(1, v + .04)) - self.at(u, max(0, v - .04))
        n = du.cross(dv)
        if n.length < 1e-9:
            n = self.belly.copy()
        n.normalize()
        return n if n.dot(self.belly) >= 0 else -n

    def solid(self, nu, nv, paint, thickness=.035):
        """``paint(i, j)`` colours the cell; the two faces and the hem form one shell."""
        verts, faces, paints, index = [], [], [], {}

        def vertex(p):
            key = tuple(round(c, 4) for c in p)
            if key not in index:
                index[key] = len(verts)
                verts.append(p)
            return index[key]

        def face(points, colour):
            ids = []
            for p in points:
                i = vertex(p)
                if i not in ids:
                    ids.append(i)
            if len(ids) >= 3:
                faces.append(ids)
                paints.append(colour)

        front = [[self.at(i / nu, j / nv) for i in range(nu + 1)] for j in range(nv + 1)]
        offset = self.belly.normalized() * thickness
        back = [[p if i in (0, nu) or j in (0, nv) else p - offset for i, p in enumerate(row)]
                for j, row in enumerate(front)]
        for j in range(nv):
            for i in range(nu):
                colour = paint(i, j)
                corner = i in (0, nu - 1) and j in (0, nv - 1)
                for sheet, shade in ((front, 1.0), (back, .9)):
                    quad = [sheet[j][i], sheet[j][i + 1], sheet[j + 1][i + 1], sheet[j + 1][i]]
                    if corner:
                        # The diagonal must run through the inner vertex, or both faces share a triangle.
                        k = (0 if j == 0 else 3) if i == 0 else (1 if j == 0 else 2)
                        quad = quad[k:] + quad[:k]
                        face(quad[:3], tone(colour, shade))
                        face([quad[0], quad[2], quad[3]], tone(colour, shade))
                    else:
                        face(quad, tone(colour, shade))
        return Solid(verts, faces, paints)

    def reef_points(self, v, count, size, paint='#a8926c', thickness=.035, sides=(1, -1)):
        """Short ties hanging from the reef band on both faces."""
        result = Solid()
        for k in range(count):
            u = (k + 1) / (count + 1)
            normal = self.normal(u, v)
            p = self.at(u, v)
            down = (self.at(u, max(0, v - .09)) - p).normalized()
            across = down.cross(normal).normalized()
            for side in sides:
                base = p + normal * (-thickness * .5 + side * thickness * .62)
                tip = base + down * size + normal * (side * size * .12)
                a, b = base + across * size * .16, base - across * size * .16
                c = base + down * size * .2
                result.add(Solid([a, b, c, tip], [(0, 1, 2), (0, 3, 1), (1, 3, 2), (2, 3, 0)], paint))
        return result

    def bolt_rope(self, radius, edges=('left', 'right', 'foot'), steps=5, paint='#9c8766'):
        result = Solid()
        runs = dict(left=[(0, t / steps) for t in range(steps + 1)], right=[(1, t / steps) for t in range(steps + 1)],
                    foot=[(t / steps, 0) for t in range(steps + 1)], head=[(t / steps, 1) for t in range(steps + 1)])
        for edge in edges:
            path = [self.at(u, v) - self.belly.normalized() * .018 for u, v in runs[edge]]
            result.add(tube(path, radius, paint, sides=3))
        return result


def seams(colours, row_shade=None):
    """Paint function: cloths alternate slightly; ``row_shade`` {row: factor}."""
    def paint(i, j):
        colour = colours[i % len(colours)] if isinstance(colours, (list, tuple)) else colours
        factor = 1.0 if i % 2 else .945
        if row_shade and j in row_shade:
            factor *= row_shade[j]
        return tone(colour, factor)
    return paint


# -- standing rigging ---------------------------------------------------------

def shrouds(hull, z, head, side, count=3, spread=1.0, lift=.2, radius=.032, rungs=8, channel_y=None,
            paint=ROPE, channel=True, rung_paint=ROPE_LIGHT, head_x=.14, first=.0):
    """Shrouds from a channel on the hull side to the mast head, with ratlines."""
    result = Solid()
    u = z / hull.length
    y = channel_y if channel_y is not None else hull.rail_y(u) - .3
    feet = []
    for k in range(count):
        at_z = z - first - spread * (k / max(1, count - 1))
        x = hull.side_x(at_z, min(y, hull.rail_y(at_z / hull.length) - .02)) + lift
        feet.append(Vector((side * x, y, at_z)))
    top = Vector((side * head_x, head, z))
    for k, foot in enumerate(feet):
        apex = top + Vector((0, -k * .04, -k * radius * 1.3))
        result.add(line(foot, apex, radius, paint))
        # Deadeye and chain plate.
        r = radius * 3.2
        eye = [foot + Vector(p) for p in ((r * .6, 0, 0), (-r * .6, 0, 0), (0, r, 0), (0, -r, 0), (0, 0, r), (0, 0, -r))]
        result.add(Solid(eye, [(0, 2, 4), (0, 4, 3), (0, 3, 5), (0, 5, 2), (1, 4, 2), (1, 3, 4), (1, 5, 3), (1, 2, 5)],
                         IRON))
    for k in range(1, rungs + 1):
        t = .09 + .74 * k / (rungs + 1)
        a, b = feet[0].lerp(top, t), feet[-1].lerp(top, t)
        result.add(line(a, b, radius * .55, rung_paint))
    if channel:
        za, zb = feet[-1].z - .22, feet[0].z + .22
        xa, xb = hull.side_x(za, y - .1), hull.side_x(zb, y - .1)
        result.add(tube([(side * (xa + lift * .55), y - .09, za), (side * (xb + lift * .55), y - .09, zb)],
                        lift * .62, tone(SPAR_DARK, .9), sides=4, flat=.34))
    return result


def pennant(at, length, height, paint, wave=.14, steps=5, tail=.15, stripe=None, emblem=None):
    """Waving flag flying towards -Z (aft) from the hoist at ``at``."""
    x, y, z = at
    verts, faces, paints = [], [], []
    for side in (-1, 1):
        for i in range(steps + 1):
            t = i / steps
            sway = sin(t * pi * 2.1) * wave * t
            h = height * (1 - t * (1 - tail))
            for k in range(4):
                verts.append((x + sway + side * .012, y - height * .5 * (1 - h / height) - h * k / 3 - t * height * .12,
                              z - t * length))
    n = (steps + 1) * 4
    for side in (0, 1):
        for i in range(steps):
            for k in range(3):
                a = side * n + i * 4 + k
                faces.append((a, a + 4, a + 5, a + 1))
                colour = paint
                if stripe and k == 1:
                    colour = stripe
                if emblem and k == 1 and 1 <= i <= 2:
                    colour = emblem
                paints.append(colour)
    for i in range(steps):
        for k in (0, 3):
            a = i * 4 + k
            faces.append((a, a + n, a + n + 4, a + 4))
            paints.append(paint)
    for k in range(3):
        for i in (0, steps):
            a = i * 4 + k
            faces.append((a, a + 1, a + n + 1, a + n))
            paints.append(paint)
    return Solid(verts, faces, paints).recalc()
