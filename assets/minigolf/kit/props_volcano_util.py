"""Shared helpers of the volcano prop kit (MIT License, see ../LICENSE).

The small pieces the volcano props are built from: a broken ring of stone
blocks, a hexagonal basalt column, an arrow head, a steam puff and a flame
body, plus the ``_lift``/``_seat`` pair that keeps a prop based at z = 0.

Nothing here builds a prop on its own. The props live in ``props_volcano``
(the hero cone), ``props_volcano_rocks`` and ``props_volcano_fire``.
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


def _block_ring(name, radius, count, size, height, rng, tilt=0.0):
    """Chunky stone blocks set in a circle: a broken ring of volcanic rock."""
    blocks = []
    for k in range(count):
        a = math.tau * k / count + rng.uniform(-0.09, 0.09)
        r = radius + rng.uniform(-0.03, 0.03)
        blk = shapes.box(name, (size * rng.uniform(0.85, 1.15), size * rng.uniform(0.78, 1.0), height * rng.uniform(0.9, 1.1)),
                         base=True)
        shapes.transform(blk, loc=(r * math.cos(a), r * math.sin(a), 0.0),
                         rot=(rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), -a + math.pi / 2))
        blocks.append(blk)
    return shapes.join(name, blocks)


def _hex_column(name, r, height, sides=6, twist=0.0, lean=0.0):
    """Hexagonal basalt column: straight shaft, chipped top face."""
    def ring(rad, z, dx):
        return [(dx + rad * math.cos(math.tau * k / sides + twist),
                 rad * math.sin(math.tau * k / sides + twist), z) for k in range(sides)]

    lean_x = lean * height
    rings = [ring(r, 0.0, 0.0), ring(r * 0.99, height * 0.30, lean_x * 0.16),
             ring(r * 0.97, height * 0.58, lean_x * 0.36), ring(r * 0.92, height * 0.80, lean_x * 0.60),
             ring(r * 0.86, height * 0.93, lean_x * 0.82), ring(r * 0.74, height, lean_x)]
    return shapes.loft(name, rings, closed=True, recalc=True)


def _arrow(name, length, height, thick):
    """Flat arrow head pointing +X (a triangular prism)."""
    pts = [(-length / 2, -height / 2), (length / 2, 0.0), (-length / 2, height / 2)]
    verts = [(x, -thick / 2, z) for x, z in pts] + [(x, thick / 2, z) for x, z in pts]
    faces = [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)]
    obj = shapes.make_object(name, verts, faces, smooth=False)
    return shapes.recalc_normals(obj)


def _puff(name, r, z, rng, squash=0.72):
    """A soft steam blob."""
    puff = shapes.blob(name, r, rng, subdiv=2, amp=0.22, freq=1.5, squash=(1.0, 0.94, squash), cuts=0, relax=2)
    return puff, _lift(puff) + z


def _flame(name, r, h, loc, tilt=(0.0, 0.0, 0.0)):
    """Stylised flame body (emissive, with flicker)."""
    return shapes.flame(name, r, h, seg=9), loc
