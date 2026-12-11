"""Shared helpers of the frost prop kit (MIT License, see ../LICENSE).

The small pieces the frost props are built from: a jagged ice ridge, a snow
cone for the pines, an arrow head and the ``_lift``/``_seat`` pair that keeps a
prop based at z = 0.

Nothing here builds a prop on its own. The props live in ``props_frost`` (the
hero glacier), ``props_frost_ice`` and ``props_frost_snow``.
"""

import math

from mathutils import Matrix, Vector

from . import shapes


def _smooth(x, lo, hi):
    t = min(1.0, max(0.0, (x - lo) / (hi - lo)))
    return t * t * (3.0 - 2.0 * t)


def _offset(rng):
    return Vector((rng.uniform(-60, 60), rng.uniform(-60, 60), rng.uniform(-60, 60)))


def _lift(obj):
    """Height that puts the lowest vertex of ``obj`` at z = 0."""
    return -min(v.co.z for v in obj.data.vertices)


def _seat(obj):
    """Lift a finished prop so its lowest vertex sits exactly at z = 0."""
    z = min(v.co.z for v in obj.data.vertices)
    if z < 0.0:
        obj.data.transform(Matrix.Translation((0.0, 0.0, -z)))
    return obj


def _arrow(name, length, height, thick):
    """Flat arrow head pointing +X (a triangular prism)."""
    pts = [(-length / 2, -height / 2), (length / 2, 0.0), (-length / 2, height / 2)]
    verts = [(x, -thick / 2, z) for x, z in pts] + [(x, thick / 2, z) for x, z in pts]
    faces = [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)]
    obj = shapes.make_object(name, verts, faces, smooth=False)
    return shapes.recalc_normals(obj)


def _ridge(name, length, width, height, peaks, rng, sides=28, lean=0.0):
    """A jagged ice ridge.

    Four closed rings of a lens-shaped plan outline shrink towards the top; the
    top ring rides a cosine wave, so the ridge ends in a few peaks instead of a
    flat lid.
    """
    plan = [(math.cos(math.tau * i / sides) * length / 2, math.sin(math.tau * i / sides) * width / 2) for i in range(sides)]
    rings = []
    for level, scale in ((0.0, 1.0), (0.40, 0.94), (0.72, 0.72), (1.0, 0.36)):
        ring = []
        for i, (px, py) in enumerate(plan):
            a = math.tau * i / sides
            wave = math.cos(peaks * a)
            peak = 1.0 + 0.14 * wave
            x = px * scale * peak + lean * level
            y = py * scale * (1.0 + 0.10 * math.cos(peaks * a + 1.1))
            z = height * level + 0.16 * height * math.cos(peaks * a + 0.4) * level
            ring.append((x, y, z))
        rings.append(ring)
    return shapes.loft(name, rings, closed=True, cap_start=True, cap_end=True, recalc=True)


def _spike(name, radius, height, seg=7, twist=0.0):
    """A tapering ice spike (a hexagonal cone with a rounded tip)."""
    rings = []
    for level, scale in ((0.0, 1.0), (0.45, 0.74), (0.78, 0.42), (1.0, 0.0)):
        ring = []
        for i in range(seg):
            a = math.tau * i / seg + twist * level
            ring.append((radius * scale * math.cos(a), radius * scale * math.sin(a), height * level))
        rings.append(ring)
    return shapes.loft(name, rings, closed=True, cap_start=True, cap_end=False, recalc=True)


def _snow_cone(name, radius, height, rings=3, seg=14, twist=0.0):
    """A cone of snow-laden branches: a lathe with a rippled skirt and a rounded tip."""
    profile = [(0.0, 0.0), (radius, 0.05), (radius * 0.82, height * 0.18)]
    for k in range(1, rings):
        t = k / rings
        profile.append((radius * (1.0 - 0.78 * t), height * (0.18 + 0.72 * t)))
    profile.append((0.0, height))
    cone = shapes.lathe(name, profile, seg=seg)
    if twist:
        for v in cone.data.vertices:
            a = twist * v.co.z
            x, y = v.co.x, v.co.y
            v.co.x = x * math.cos(a) - y * math.sin(a)
            v.co.y = x * math.sin(a) + y * math.cos(a)
    return cone
