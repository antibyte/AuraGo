"""Mars rock props (MIT License, see ../LICENSE).

The natural half of the Mars kit: the habitat dome, the impact craters, the boulders, the rock arch,
the split geode and the loose pebbles that scatter over the rust-red dust.

Every builder returns ONE joined mesh object named ``prop-mars-<name>`` with its base at z = 0 and its
footprint centred on the origin. The hero lander lives in ``props_mars`` and the station props in
``props_mars_station``.
"""

import math

from mathutils import Matrix

from . import shapes
from .prop import Prop
from .props_mars_util import _lift, _rock, _seat

WORLD = "mars"


def build_dome(seed=1):
    """Habitat dome: a dust-worn half sphere on a rock footing with a metal airlock."""
    p = Prop(WORLD, "dome", seed)
    rng = p.rng
    pal = p.pal

    dome = shapes.lathe("dome-shell", [(1.15, 0.0), (1.14, 0.28), (1.02, 0.62), (0.78, 0.92), (0.42, 1.12), (0.0, 1.19)],
                        seg=22)
    shapes.smooth_by_angle(dome.data, 50.0)
    p.add(dome, "satin", ("metal_dark", "metal_light"), loc=(0, 0, 0.18), bevel=0.02, segments=2, dens=0.16, ao=0.7,
          smooth_angle=50, stops=[(0.0, pal.c("metal_dark")), (0.55, pal.c("metal")), (1.0, pal.c("metal_light"))])

    skirt = shapes.lathe("dome-skirt", [(1.22, 0.0), (1.26, 0.12), (1.2, 0.22), (1.05, 0.26)], seg=22)
    p.add(skirt, "matte", ("dust_dark", "dust"), loc=(0, 0, 0.0), bevel=0.02, segments=2, dens=0.1, ao=0.8,
          stops=[(0.0, pal.c("dust_dark")), (1.0, pal.c("dust"))])

    hatch = shapes.cylinder("dome-hatch", 0.34, 0.34, 0.1, seg=12)
    p.add(hatch, "metal", ("metal_dark", "metal_light"), loc=(0.0, -1.02, 0.2), rot=(90, 0, 0), bevel=0.012,
          segments=1, dens=0, ao=0.5)
    return _seat(p.build())


def build_crater(seed=1):
    """An impact crater: a bowl pressed into the dust with a raised, wind-carved rim."""
    p = Prop(WORLD, "crater", seed)
    rng = p.rng
    pal = p.pal

    profile = [(1.28, 0.16), (1.16, 0.05), (0.98, -0.02), (0.74, -0.12), (0.46, -0.2), (0.18, -0.24), (0.0, -0.25)]
    bowl = shapes.lathe("crater-bowl", profile, seg=26)
    p.add(bowl, "matte", ("dust_dark", "dust"), loc=(0, 0, 0.0), bevel=0, dens=0.12, ao=0.85, smooth_angle=60,
          stops=[(0.0, pal.c("dust_dark")), (0.6, pal.c("dust")), (1.0, pal.c("dust_light"))])

    rim = shapes.lathe("crater-rim", [(1.22, 0.02), (1.34, 0.2), (1.46, 0.12), (1.5, -0.02), (1.38, -0.06)], seg=26)
    p.add(rim, "matte", ("dust", "dust_light"), loc=(0, 0, 0.0), rot=(0, 0, rng.uniform(0, 360)), bevel=0.03,
          segments=2, dens=0.08, ao=0.8, smooth_angle=60,
          stops=[(0.0, pal.c("dust")), (1.0, pal.c("dust_light"))])

    for k in range(3):
        a = math.tau * k / 3 + 0.7
        chip = _rock("crater-chip", rng.uniform(0.07, 0.12), rng, amp=0.3, freq=1.8, squash=(1.0, 0.9, 0.6))
        p.add(chip, "matte", ("rock_dark", "rock"), loc=(1.15 * math.cos(a), 1.15 * math.sin(a), 0.02),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60)
    return _seat(p.build())


def build_boulder(seed=1):
    """A wind-polished boulder of basalt, half sunk in the dust."""
    p = Prop(WORLD, "boulder", seed)
    rng = p.rng
    pal = p.pal

    stone = _rock("boulder", 0.72, rng, amp=0.22, freq=1.4, squash=(1.05, 0.92, 0.82), cuts=3)
    p.add(stone, "matte", ("rock_dark", "rock_light"), loc=(0, 0, _lift(stone)), rot=(0, 0, rng.uniform(0, 360)),
          bevel=0.016, segments=2, dens=0, ao=0.75, smooth_angle=56,
          stops=[(0.0, pal.c("rock_dark")), (0.55, pal.c("rock")), (1.0, pal.c("rock_light"))])

    crust = _rock("boulder-crust", 0.74, rng, amp=0.16, freq=1.9, squash=(1.05, 0.92, 0.82), cuts=3)
    p.add(crust, "matte", ("rock", "dust"), loc=(0, 0, _lift(crust)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.01,
          segments=1, dens=0, ao=0.7, smooth_angle=56,
          stops=[(0.0, pal.c("rock")), (1.0, pal.c("dust"))])
    return _seat(p.build())


def build_rockarch(seed=1):
    """A natural rock arch: two eroded legs under a weathered span."""
    p = Prop(WORLD, "rockarch", seed)
    rng = p.rng
    pal = p.pal

    for sign in (-1, 1):
        leg = _rock("arch-leg", 0.62, rng, amp=0.24, freq=1.3, squash=(0.72, 0.8, 1.35), cuts=3)
        p.add(leg, "matte", ("rock_dark", "rock"), loc=(sign * 0.62, 0.0, 0.62), rot=(0, sign * -7, rng.uniform(0, 360)),
              bevel=0.016, segments=2, dens=0, ao=0.75, smooth_angle=56,
              stops=[(0.0, pal.c("rock_dark")), (1.0, pal.c("rock"))])

    span = shapes.torus("arch-span", 0.68, 0.26, seg=16, rseg=8)
    span.data.transform(Matrix.Rotation(math.pi / 2, 4, "X"))
    p.add(span, "matte", ("rock", "rock_light"), loc=(0, 0, 1.28), rot=(0, 0, rng.uniform(-12, 12)), bevel=0.014,
          segments=2, dens=0, ao=0.7, smooth_angle=56,
          stops=[(0.0, pal.c("rock")), (1.0, pal.c("rock_light"))])
    return _seat(p.build())


def build_geode(seed=1):
    """A split geode: a dark shell around a glowing crystal core."""
    p = Prop(WORLD, "geode", seed)
    rng = p.rng
    pal = p.pal

    shell = _rock("geode-shell", 0.46, rng, amp=0.3, freq=1.6, squash=(1.0, 0.95, 0.9), cuts=4, cut_depth=0.8)
    p.add(shell, "matte", ("rock_dark", "rock"), loc=(0, 0, _lift(shell)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.01,
          segments=1, dens=0, ao=0.75, smooth_angle=56,
          stops=[(0.0, pal.c("rock_dark")), (1.0, pal.c("rock"))])

    for k in range(4):
        a = math.tau * k / 4 + 0.4
        shard = shapes.ico_sphere("geode-crystal", rng.uniform(0.11, 0.17), 1)
        shard.data.transform(Matrix.Diagonal((0.6, 0.6, 1.5, 1.0)))
        p.add(shard, "glow", ("amber", "amber_light"), strength=0.7, loc=(0.14 * math.cos(a), 0.14 * math.sin(a), 0.36),
              rot=(18 * math.cos(a), 18 * math.sin(a), rng.uniform(0, 360)), bevel=0, dens=0, ao=0.0, smooth_angle=60)
    return _seat(p.build())


def build_pebble(seed=1):
    """A single stone half buried in the dust."""
    p = Prop(WORLD, "pebble", seed)
    rng = p.rng
    pal = p.pal

    stone = _rock("pebble", 0.2, rng, amp=0.28, freq=1.6, squash=(1.0, 0.92, 0.52), cuts=4, cut_depth=0.76)
    p.add(stone, "matte", ("rock_dark", "rock_light"), loc=(0, 0, _lift(stone)), rot=(0, 0, rng.uniform(0, 360)),
          bevel=0.012, segments=2, dens=0, ao=0.75, smooth_angle=52,
          stops=[(0.0, pal.c("rock_dark")), (0.6, pal.c("rock")), (1.0, pal.c("rock_light"))])
    return p.build()


PROPS = {"boulder": build_boulder, "crater": build_crater, "dome": build_dome, "geode": build_geode,
         "pebble": build_pebble, "rockarch": build_rockarch}
