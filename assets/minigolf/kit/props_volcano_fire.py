"""Volcano fire props (MIT License, see ../LICENSE).

The warm half of the volcano kit: the geyser vent, the stone brazier, the
fumarole, the torch, the ember cluster and the two wayfinding props (sign and
marker post).

Every builder returns ONE joined mesh object named ``prop-volcano-<name>`` with
its base at z = 0 and its footprint centred on the origin. The hero cone lives
in ``props_volcano`` and the rock props in ``props_volcano_rocks``.
"""

import math

from . import shapes
from .prop import Prop
from .props_volcano_util import _arrow, _block_ring, _flame, _lift, _puff, _seat

WORLD = "volcano"


def build_geyser(seed=1):
    """Geyser vent: a ring of hot stones with a steam column."""
    p = Prop(WORLD, "geyser", seed)
    rng = p.rng

    ring = _block_ring("geyser-ring", 0.66, 12, 0.35, 0.26, rng, tilt=7.0)
    p.add(ring, "matte", "basalt", bevel=0.05, segments=2, dens=0, ao=0.7, smooth_angle=44, jitter=0.03)

    jet = shapes.lathe("geyser-jet", [(0.0, 0.0), (0.20, 0.16), (0.17, 0.52), (0.21, 0.82),
                                      (0.14, 1.08), (0.17, 1.30), (0.09, 1.50), (0.0, 1.56)], seg=18)
    p.add(jet, "glow", "steam", strength=0.3, bevel=0, dens=0.16, ao=0.25, smooth_angle=60,
          stops=[(0.0, p.pal.c("steam_dark")), (0.45, p.pal.c("steam_dark")), (1.0, p.pal.c("steam"))])

    for k in range(6):
        a = math.tau * k / 6 + 0.6
        d = rng.uniform(0.08, 0.26)
        puff, z = _puff("geyser-puff", rng.uniform(0.15, 0.24), 1.40 + rng.uniform(0.0, 0.22), rng)
        p.add(puff, "glow", "steam", strength=0.3, loc=(d * math.cos(a), d * math.sin(a), z),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0.14, ao=0.2, smooth_angle=60)
    return _seat(p.build())


def build_brazier(seed=1):
    """Stone fire bowl on a stem, opening towards -Y, with stylised flames."""
    p = Prop(WORLD, "brazier", seed)
    rng = p.rng
    pal = p.pal

    base = shapes.lathe("brazier-base", [(0.0, 0.0), (0.32, 0.0), (0.30, 0.09), (0.24, 0.13), (0.0, 0.13)], seg=24)
    p.add(base, "matte", "basalt", bevel=0.03, segments=2, dens=0, ao=0.7, smooth_angle=44)

    stem = shapes.lathe("brazier-stem", [(0.16, 0.10), (0.13, 0.28), (0.10, 0.50), (0.0, 0.52)], seg=16)
    p.add(stem, "matte", "basalt", loc=(0, -0.05, 0.0), bevel=0.02, segments=2, dens=0, ao=0.65,
          stops=[(0.0, pal.c("basalt_deep")), (1.0, pal.c("basalt"))])

    bowl = shapes.lathe("brazier-bowl", [(0.0, 0.0), (0.16, 0.0), (0.30, 0.07), (0.40, 0.22), (0.40, 0.28),
                                         (0.34, 0.26), (0.26, 0.13), (0.13, 0.05), (0.0, 0.05)], seg=16)
    p.add(bowl, "matte", "basalt", loc=(0.0, -0.06, 0.50), rot=(55, 0, 0), bevel=0.016, segments=2, dens=0,
          ao=0.6, smooth_angle=30, stops=[(0.0, pal.c("basalt_dark")), (1.0, pal.c("basalt_light"))])

    rim = shapes.torus("brazier-rim", 0.375, 0.028, seg=28, rseg=7)
    p.add(rim, "metal", "iron", loc=(0.0, -0.06, 0.50), rot=(55, 0, 0), bevel=0, dens=0, ao=0.5)

    for k in range(4):
        a = math.tau * k / 4 + 0.5
        stone = shapes.blob("brazier-stone", rng.uniform(0.08, 0.13), rng, subdiv=2, amp=0.3, freq=1.6,
                            squash=(1.0, 0.9, 0.6), cuts=4, cut_depth=0.76, flat_bottom=0.4, relax=1)
        p.add(stone, "matte", "basalt", loc=(0.28 * math.cos(a), 0.28 * math.sin(a), 0.0),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)

    for k, (dx, dy, h, r) in enumerate(((0.0, -0.28, 0.40, 0.125), (0.12, -0.24, 0.30, 0.08),
                                        (-0.10, -0.25, 0.25, 0.065))):
        flame, loc = _flame("brazier-flame", r, h, (dx, dy, 0.64))
        p.add(flame, "emissive", "lava", strength=1.0, flicker=0.35, loc=loc, bevel=0, dens=0, ao=0.0,
              smooth_angle=80, stops=[(0.0, pal.c("foam")), (0.08, pal.c("lava_light")), (0.3, pal.c("lava")),
                                      (0.62, pal.c("ember")), (1.0, pal.c("ember_dark"))])
    return _seat(p.build())


def build_ember(seed=1):
    """A small cluster of glowing embers lying on the ground."""
    p = Prop(WORLD, "ember", seed)
    rng = p.rng
    pal = p.pal

    crust = shapes.blob("ember-crust", 0.17, rng, subdiv=3, amp=0.24, freq=1.8, squash=(1.0, 0.92, 0.16),
                         cuts=3, cut_depth=0.7, flat_bottom=0.4, relax=1)
    p.add(crust, "matte", "ash", loc=(0, 0, _lift(crust)), bevel=0.010, segments=1, dens=0, ao=0.7, smooth_angle=60,
          stops=[(0.0, pal.c("basalt_deep")), (1.0, pal.c("ash_dark"))])

    for k in range(5):
        a = math.tau * k / 5 + rng.uniform(-0.3, 0.3)
        d = rng.uniform(0.07, 0.18)
        size = rng.uniform(0.06, 0.095)
        chunk = shapes.blob("ember-chunk", size, rng, subdiv=2, amp=0.3, freq=1.6,
                            squash=(1.0, 0.95, 0.55), cuts=0, relax=1)
        p.add(chunk, "emissive", "lava", strength=1.0, loc=(d * math.cos(a), d * math.sin(a), _lift(chunk) + 0.005),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.0, mode="z",
              stops=[(0.0, pal.c("ember_dark")), (1.0, pal.c("lava_light"))])
    return _seat(p.build())


def build_vent(seed=1):
    """Fumarole: a low ring of stones around a glowing hole with a little steam."""
    p = Prop(WORLD, "vent", seed)
    rng = p.rng
    pal = p.pal

    ring = _block_ring("vent-ring", 0.42, 8, 0.35, 0.20, rng, tilt=9.0)
    p.add(ring, "matte", "basalt", bevel=0.04, segments=2, dens=0, ao=0.7, smooth_angle=44, jitter=0.03)

    hole = shapes.lathe("vent-hole", [(0.18, 0.024), (0.10, 0.032), (0.0, 0.035)], seg=28)
    shapes.recalc_normals(hole)
    p.add(hole, "emissive", "lava", strength=1.0, bevel=0, dens=0, ao=0.0, mode="radial", center=(0.0, 0.0),
          stops=[(0.0, pal.c("lava_light")), (0.45, pal.c("lava")), (1.0, pal.c("lava_deep"))])

    for k in range(5):
        a = math.tau * k / 5 + 0.4
        d = rng.uniform(0.03, 0.15)
        puff, z = _puff("vent-puff", rng.uniform(0.09, 0.14), 0.155 + k * 0.065, rng)
        p.add(puff, "glow", "steam", strength=0.3, loc=(d * math.cos(a), d * math.sin(a), z),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0.05, ao=0.2, smooth_angle=60)
    return _seat(p.build())


def build_torch(seed=1):
    """Stone torch with a flame; the bowl leans towards -Y."""
    p = Prop(WORLD, "torch", seed)
    rng = p.rng
    pal = p.pal

    base = shapes.box("torch-base", (0.30, 0.30, 0.14), base=True)
    p.add(base, "matte", "basalt", bevel=0.04, segments=3, dens=0, ao=0.7, smooth_angle=44, jitter=0.03)

    shaft = shapes.lathe("torch-shaft", [(0.098, 0.12), (0.094, 0.36), (0.090, 0.50), (0.082, 0.72),
                                         (0.078, 0.92), (0.060, 1.02), (0.0, 1.06)], seg=10)
    p.add(shaft, "matte", "basalt", loc=(0, 0, 0.0), bevel=0.006, segments=2, dens=0.18, ao=0.65, smooth_angle=36,
          stops=[(0.0, pal.c("basalt_deep")), (1.0, pal.c("basalt"))])

    collar = shapes.lathe("torch-collar", [(0.070, 0.94), (0.104, 0.96), (0.104, 1.00), (0.070, 1.02)], seg=10)
    p.add(collar, "metal", "iron", bevel=0, dens=0, ao=0.5)

    cup = shapes.lathe("torch-cup", [(0.0, 0.0), (0.10, 0.0), (0.17, 0.06), (0.18, 0.15), (0.14, 0.15),
                                     (0.11, 0.07), (0.06, 0.04), (0.0, 0.04)], seg=16)
    p.add(cup, "matte", "basalt", loc=(0.0, -0.02, 0.99), rot=(32, 0, 0), bevel=0.01, segments=2, dens=0,
          ao=0.6, smooth_angle=30)

    flame, _loc = _flame("torch-flame", 0.085, 0.44, (0, 0, 0))
    p.add(flame, "emissive", "lava", strength=1.0, flicker=0.35, loc=(0.0, -0.07, 1.05), bevel=0, dens=0, ao=0.0,
          smooth_angle=80, stops=[(0.0, pal.c("foam")), (0.08, pal.c("lava_light")), (0.3, pal.c("lava")),
                                  (0.62, pal.c("ember")), (1.0, pal.c("ember_dark"))])

    for k in range(3):
        a = math.tau * k / 3 + 0.9
        stone = shapes.blob("torch-stone", rng.uniform(0.05, 0.08), rng, subdiv=2, amp=0.28, freq=1.6,
                            squash=(1.0, 0.9, 0.62), cuts=3, cut_depth=0.76, flat_bottom=0.4, relax=1)
        p.add(stone, "matte", "basalt", loc=(0.13 * math.cos(a), 0.13 * math.sin(a), 0.0),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return _seat(p.build())


def build_sign(seed=1):
    """Stone sign post with an arrow board; the board faces -Y."""
    p = Prop(WORLD, "sign", seed)
    rng = p.rng
    pal = p.pal

    post = shapes.lathe("sign-post", [(0.060, 0.0), (0.058, 0.22), (0.055, 0.45), (0.050, 0.72),
                                       (0.046, 0.95), (0.030, 1.08), (0.0, 1.12)], seg=10)
    p.add(post, "matte", "basalt", bevel=0.006, segments=2, dens=0.18, ao=0.7, smooth_angle=38, jitter=0.02,
          stops=[(0.0, pal.c("basalt_deep")), (1.0, pal.c("basalt"))])

    board = shapes.box("sign-board", (0.58, 0.07, 0.24), base=False)
    p.add(board, "satin", "ash", loc=(0.0, 0.0, 0.86), rot=(0, 0, rng.uniform(-3.0, 3.0)), bevel=0.018,
          segments=2, dens=0.18, ao=0.6, jitter=0.03,
          stops=[(0.0, p.pal.c("ash_dark")), (1.0, p.pal.c("ash"))])

    arrow = _arrow("sign-arrow", 0.21, 0.17, 0.035)
    p.add(arrow, "metal", "gold", loc=(0.255, -0.045, 0.86), rot=(0, 0, 0), bevel=0.008, segments=2, dens=0, ao=0.5)

    collar = shapes.box("sign-collar", (0.14, 0.14, 0.07), base=True)
    p.add(collar, "matte", "basalt", loc=(0.0, 0.0, 0.70), rot=(0, 0, 12), bevel=0.015, segments=2, dens=0, ao=0.6)

    for k in range(3):
        a = math.tau * k / 3 + 0.8
        stone = shapes.blob("sign-stone", rng.uniform(0.07, 0.11), rng, subdiv=2, amp=0.28, freq=1.6,
                            squash=(1.0, 0.9, 0.6), cuts=3, cut_depth=0.76, flat_bottom=0.4, relax=1)
        p.add(stone, "matte", "basalt", loc=(0.13 * math.cos(a), 0.13 * math.sin(a), 0.0),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return _seat(p.build())


def build_post(seed=1):
    """Basalt marker post with a glowing band."""
    p = Prop(WORLD, "post", seed)
    rng = p.rng
    pal = p.pal

    shaft = shapes.lathe("post-shaft", [(0.115, 0.0), (0.112, 0.30), (0.100, 0.62), (0.090, 0.86),
                                        (0.062, 0.92), (0.0, 0.95)], seg=10)
    p.add(shaft, "matte", "basalt", bevel=0.008, segments=2, dens=0.18, ao=0.7, smooth_angle=34, jitter=0.02,
          stops=[(0.0, pal.c("basalt_deep")), (1.0, pal.c("basalt"))])

    band = shapes.lathe("post-band", [(0.088, 0.60), (0.130, 0.615), (0.130, 0.705), (0.088, 0.72)], seg=10)
    p.add(band, "emissive", "lava", strength=1.0, bevel=0.006, segments=2, dens=0, ao=0.0, mode="z",
          stops=[(0.0, pal.c("ember_dark")), (0.5, pal.c("ember")), (1.0, pal.c("lava"))])

    for k in range(3):
        a = math.tau * k / 3 + 0.5
        stone = shapes.blob("post-stone", rng.uniform(0.05, 0.075), rng, subdiv=2, amp=0.28, freq=1.6,
                            squash=(1.0, 0.9, 0.62), cuts=3, cut_depth=0.76, flat_bottom=0.4, relax=1)
        p.add(stone, "matte", "basalt", loc=(0.10 * math.cos(a), 0.10 * math.sin(a), 0.0),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return _seat(p.build())
