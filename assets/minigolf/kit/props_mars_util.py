"""Shared helpers of the Mars prop kit (MIT License, see ../LICENSE).

The small pieces the Mars props are built from: the ``_lift``/``_seat`` pair that keeps a prop based at
z = 0, a faceted rock mass, the profile of a parabolic dish and a strut frame.

Nothing here builds a prop on its own. The props live in ``props_mars`` (the hero lander),
``props_mars_rocks`` and ``props_mars_station``.
"""

from mathutils import Matrix, Vector

from . import shapes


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


def _rock(name, radius, rng, amp=0.26, freq=1.5, squash=(1.0, 1.0, 1.0), cuts=3, cut_depth=0.78):
    """A faceted boulder: a blob with a few flat wind-cut planes."""
    return shapes.blob(name, radius, rng, subdiv=3, amp=amp, freq=freq, squash=squash, cuts=cuts,
                       cut_depth=cut_depth, flat_bottom=0.4, relax=1)


def _dish_profile(radius, depth, steps=10):
    """Profile of a parabolic dish: the rim at ``radius``, the bottom at ``depth``."""
    return [(radius * k / steps, depth * (k / steps) ** 2) for k in range(steps + 1)]
