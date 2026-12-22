"""Shared parts for fish and sea animals: hulls, fins, mouths and motion (MIT).

Author coordinates, +Y up, +Z forward. Bodies are lofts through (z, top,
bottom, half width, height of the widest line) rows, fins are thin aerofoils
or pleated ray fans, mouths are cut open so the jaw bone can bite.
"""
from math import sin, cos, pi, tau, ceil
import numpy as np
from mathutils import Vector, Matrix
from solids import Solid, loft, extrude, tube, tone
from sculpt import split
import beast_kit as kit
from beast_kit import smooth, bump

SIDES = (('R', 1), ('L', -1))


# -- bodies --------------------------------------------------------------------

def profile(rows):
    """Monotone cubic through (z, value, ...) rows: smooth, never overshoots."""
    rows = sorted(rows)
    x = np.array([r[0] for r in rows], float)
    y = np.array([r[1:] for r in rows], float)
    h = np.diff(x)
    d = np.diff(y, axis=0) / h[:, None]
    slope = np.zeros_like(y)
    slope[0], slope[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
        for k in range(y.shape[1]):
            if d[i - 1, k] * d[i, k] > 0:
                slope[i, k] = (a + b) / (a / d[i - 1, k] + b / d[i, k])

    def at(z):
        z = min(max(z, x[0]), x[-1])
        i = min(int(np.searchsorted(x, z, 'right')) - 1, len(h) - 1)
        t = (z - x[i]) / h[i]
        return (y[i] * (1 + 2 * t) * (1 - t) ** 2 + slope[i] * h[i] * t * (1 - t) ** 2
                + y[i + 1] * t * t * (3 - 2 * t) + slope[i + 1] * h[i] * t * t * (t - 1))
    return at


def hull(rows, step, sides=20, paint='ivory'):
    """Body skin; rows (z, top, bottom, half width, widest y). ``step``: longest facet."""
    at = profile(rows)
    marks = sorted(r[0] for r in rows)
    stations = []
    for a, b in zip(marks, marks[1:]):
        n = max(1, ceil((b - a) / step))
        stations += [a + (b - a) * i / n for i in range(n)]
    stations.append(marks[-1])
    rings = []
    for z in stations:
        top, bottom, half, middle = at(z)
        rings.append([(half * sin(tau * k / sides),
                       middle + (top - middle if cos(tau * k / sides) > 0 else middle - bottom) * cos(tau * k / sides))
                      for k in range(sides)])
    return loft(stations, rings, paint)


def border(points, below=True):
    """Field for a colour border y = f(z); negative below (or above) it."""
    points = sorted(points)
    zs, ys = [p[0] for p in points], [p[1] for p in points]
    sign = 1 if below else -1
    return lambda p: sign * (p[:, 1] - np.interp(p[:, 2], zs, ys))


def stripe(solid, points, half, rim, paint, edge):
    """Upright band z = f(y) with a dark rim; every border is cut on its own."""
    points = sorted(points)
    ys, zs = [p[0] for p in points], [p[1] for p in points]

    def offset(p):
        return p[:, 2] - np.interp(p[:, 1], ys, zs)
    for at in (-half - rim, -half, half, half + rim):
        solid = split(solid, lambda p, at=at: offset(p) - at, snap=.12)
    away = np.abs(offset(np.array([tuple(solid.center(i)) for i in range(len(solid.faces))])))
    for i, (old, material) in enumerate(solid.tags):
        if away[i] < half + rim:
            solid.tags[i] = (paint if away[i] < half else edge, material)
    return solid


def plane(point, normal):
    point, normal = np.array(point, float), np.array(Vector(normal).normalized())
    return lambda p: (p - point) @ normal


# -- fins ------------------------------------------------------------------------

def fin(rows, normal, paint, crest=.32):
    """Aerofoil blade from root to tip. rows: (leading point, trailing point, thickness)."""
    normal = Vector(normal)
    verts, faces = [], []
    section = ((0, 0), (crest, .5), (.72, .28), (1, 0), (.72, -.28), (crest, -.5))
    for i, (lead, trail, thick) in enumerate(rows):
        lead, trail = Vector(lead), Vector(trail)
        a, b = rows[max(0, i - 1)], rows[min(len(rows) - 1, i + 1)]
        span = (Vector(b[0]) + Vector(b[1]) - Vector(a[0]) - Vector(a[1])).normalized()
        across = span.cross((trail - lead).normalized())
        across = across.normalized() if across.length > .05 else normal.normalized()
        if across.dot(normal) < 0:
            across = -across
        verts += [lead.lerp(trail, u) + across * (thick * v) for u, v in section]
    for i in range(len(rows) - 1):
        faces += [(i * 6 + k, i * 6 + (k + 1) % 6, i * 6 + (k + 1) % 6 + 6, i * 6 + k + 6) for k in range(6)]
    faces += [tuple(range(5, -1, -1)), tuple(range(len(verts) - 6, len(verts)))]
    return Solid(verts, faces, paint).clean(1e-5).recalc()


def fan(base, tip, normal, thick, paint, edge=None, edge_at=.84, middle=None, closed=False):
    """Pleated membrane with a fin ray at every second point pair.

    ``base`` and ``tip`` are equally long point rows; ``middle`` lifts the
    half-way row off the straight line (a vector), ``edge`` paints the rim.
    """
    normal = Vector(normal).normalized()
    levels = (0, .5, edge_at, 1) if edge else (0, .55, 1)
    n = len(base)
    front, back = [], []
    for j, t in enumerate(levels):
        for i in range(n):
            p = Vector(base[i]).lerp(Vector(tip[i]), t)
            if middle:
                p += Vector(middle) * (4 * t * (1 - t))
            swell = thick * (1 - .72 * t) * (1 if i % 2 == 0 else .38) / 2
            front.append(p + normal * swell)
            back.append(p - normal * swell)
    count = len(front)
    verts, faces, paints = front + back, [], []
    for j in range(len(levels) - 1):
        colour = edge if edge and j == len(levels) - 2 else paint
        for i in range(n - 1):
            a = j * n + i
            faces.append((a, a + 1, a + 1 + n, a + n))
            faces.append((a + n + count, a + 1 + n + count, a + 1 + count, a + count))
            paints += [colour, colour]
        for i in (0, n - 1):
            a = j * n + i
            faces.append((a, a + n, a + n + count, a + count))
            paints.append(edge or paint)
    for j, colour in ((0, paint), (len(levels) - 1, edge or paint)):
        for i in range(n - 1):
            a = j * n + i
            faces.append((a, a + 1, a + 1 + count, a + count))
            paints.append(colour)
    return Solid(verts, faces, paints).recalc()


def dip(solid, point, normal, paint):
    """Paint everything beyond a plane with a crisp border (fin tips)."""
    return kit.paint_field(solid, plane(point, -Vector(normal)), paint)


def flip(solid):
    return solid.mirrored()


# -- heads ----------------------------------------------------------------------

def mouth(body, line, gap, inside='#8a3440'):
    """Cut a jaw out along the side-view ``line`` [(z, y)...] corner -> snout.

    Returns (head with a palate, separate lower jaw); ``gap`` is the dark lip line.
    """
    low = min(y for _, y in line) - 5
    wedge = list(line) + [(line[-1][0], low), (line[0][0], low)]
    # only a hair of space at the throat: opening turns the back of the jaw into the body
    lower = [(z, y - gap) for z, y in line] + [(line[-1][0], low), (line[0][0], low)]
    lower[0], lower[-1] = (line[0][0] + gap * .2, lower[0][1]), (line[0][0] + gap * .2, low)
    head = body.difference(extrude(wedge, -5, 5, inside))
    jaw = body.intersect(extrude(lower, -5, 5, inside))
    return head, jaw


def teeth(body, line, center, count, spread, size, upper=True, inset=.12, paint='#f7f4ea'):
    """Row of triangular teeth just inside the lip; ``center``: (z) the rays start from."""
    zs, ys = [p[0] for p in line], [p[1] for p in line]
    result = Solid()
    for i in range(count):
        a = spread * (2 * (i + .5) / count - 1)
        way = Vector((sin(a), 0, cos(a)))
        height = float(np.interp(center, zs, ys))
        for _ in range(3):
            point, _n = body.hit(Vector((0, height, center)), way)
            if point is None:
                break
            height = float(np.interp(point.z, zs, ys))
        if point is None:
            continue
        root = Vector((0, height, center)).lerp(Vector((point.x, height, point.z)), 1 - inset)
        along = Vector((way.z, 0, -way.x))
        down = Vector((0, -1 if upper else 1, 0))
        width, tall = size * .8, size * (1.15 if upper else .8)
        base = root - down * size * .25
        verts = [base + along * width / 2, base - along * width / 2, base - way * width * .5,
                 root + down * tall - way * size * .15]
        result.add(Solid(verts, [(0, 1, 2), (0, 1, 3), (1, 2, 3), (2, 0, 3)], paint).recalc())
    return result


def groove(body, points, width, paint='#1f262c', sides=4, side=1, proud=.25):
    """Dark line on the flank through (z, y) points, tapered at both ends."""
    path = []
    for z, y in points:
        point, normal = body.hit(Vector((side * 9, y, z)), Vector((-side, 0, 0)))
        if point is not None:
            path.append(point + normal * width * proud)
    radii = [width * (.3 if i in (0, len(path) - 1) else 1) for i in range(len(path))]
    return tube(path, radii, paint, sides=sides)


def spot(body, start, way, radius, paint, sides=7, rise=.12, stretch=1.0):
    """Flat round marking seated on the skin where the ray lands."""
    point, normal = body.hit(Vector(start), Vector(way))
    if point is None:
        return Solid()
    side = Vector((1, 0, 0)) - normal * normal.x
    side = side.normalized() if side.length > .1 else Vector((0, 0, 1))
    other = normal.cross(side).normalized()
    ring = [point + side * (radius * cos(tau * k / sides)) + other * (radius * stretch * sin(tau * k / sides))
            for k in range(sides)]
    # each rim vertex follows the skin, so the marking bends with the body
    rim = []
    for p in ring:
        q, _n = body.hit(p + normal * radius * 2, -normal)
        rim.append((q if q is not None else p) + normal * radius * .02)
    verts = rim + [p - normal * radius * .25 for p in rim] + [point + normal * radius * rise]
    faces = [(k, (k + 1) % sides, 2 * sides) for k in range(sides)]
    faces += [(k, k + sides, (k + 1) % sides + sides, (k + 1) % sides) for k in range(sides)]
    faces.append(tuple(range(2 * sides - 1, sides - 1, -1)))
    return Solid(verts, faces, paint).recalc()


# -- motion ----------------------------------------------------------------------

def chain(joints, blend):
    """Weights along -Z: joints [(z, bone in front, bone behind)...] from nose to tail."""
    def weights(point):
        result = {joints[0][1]: 1.0}
        for z, ahead, behind in joints:
            k = smooth((z + blend - point.z) / (2 * blend))
            if k <= 0:
                break
            whole = result.get(ahead, 0)
            result[ahead] = whole * (1 - k)
            result[behind] = whole * k
        return {n: w for n, w in result.items() if w > .001}
    return weights


def solve(bones, local, turn=None, shift=(0, 0, 0), about=(0, 0, 0)):
    """Forward kinematics: ``local`` rotations per bone -> points for the exporter."""
    turn = turn or Matrix.Identity(3)
    about, shift = Vector(about), Vector(shift)
    rest = {n: Vector(a) for n, a, b, parent in bones}
    at, rotation, points = {}, {}, {}
    for name, a, b, parent in bones:
        a, b = Vector(a), Vector(b)
        if parent:
            base = rotation[parent]
            at[name] = at[parent] + base @ (a - rest[parent])
        else:
            base = turn
            at[name] = about + turn @ (a - about) + shift
        rotation[name] = base @ local.get(name, Matrix.Identity(3))
        points[name] = (at[name], at[name] + rotation[name] @ (b - a), rotation[name])
    return points


def spin(x=0, y=0, z=0):
    return Matrix.Rotation(y, 3, 'Y') @ Matrix.Rotation(x, 3, 'X') @ Matrix.Rotation(z, 3, 'Z')
