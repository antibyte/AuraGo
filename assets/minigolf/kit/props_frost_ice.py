"""Frost ice props (MIT License, see ../LICENSE).

The glassy half of the frost kit: the ice spikes frozen into the ground, the
crystal clusters, the natural arch and the rock caught in a block of ice.

Every builder returns ONE joined mesh object named ``prop-frost-<name>`` with
its base at z = 0 and its footprint centred on the origin. The hero glacier
lives in ``props_frost`` and the snow props in ``props_frost_snow``.
"""

import math

from . import shapes
from .prop import Prop
from .props_frost_util import _lift, _offset, _ridge, _seat, _spike

WORLD = "frost"


def build_icicle(seed=1):
    """Three ice spikes frozen into the snow, their tips polished."""
    p = Prop(WORLD, "icicle", seed)
    rng = p.rng

    base = shapes.blob("icicle-base", 0.42, rng, subdiv=2, amp=0.3, freq=1.6, squash=(1.0, 0.92, 0.34),
                       cuts=4, cut_depth=0.74, flat_bottom=0.4, relax=1)
    p.add(base, "matte", "snow", loc=(0, 0, _lift(base)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.014,
          segments=1, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)

    spikes = ((0.0, 0.0, 0.26, 1.05), (0.34, 0.18, 0.17, 0.62), (-0.28, -0.22, 0.14, 0.44))
    for k, (x, y, radius, height) in enumerate(spikes):
        spike = _spike("icicle-spike", radius, height, seg=7, twist=0.12 * k)
        p.add(spike, "matte", "ice", loc=(x, y, 0.05), rot=(rng.uniform(-8, 8), rng.uniform(-8, 8), rng.uniform(0, 360)),
              bevel=0.012, segments=1, dens=0, ao=0.7, smooth_angle=46, jitter=0.02)

    tips = shapes.blob("icicle-tip", 0.075, rng, subdiv=2, amp=0.2, freq=1.8, squash=(1.0, 1.0, 1.5), cuts=0, relax=1)
    p.add(tips, "satin", "ice", loc=(0.0, 0.0, 1.02), rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.5,
          smooth_angle=60)
    return _seat(p.build())


def build_icecrystal(seed=1):
    """A cluster of faceted crystals that glow from the inside."""
    p = Prop(WORLD, "icecrystal", seed)
    rng = p.rng
    pal = p.pal
    off = _offset(rng)

    shards = ((0.0, 0.0, 0.20, 0.78, 0.0), (0.26, 0.14, 0.13, 0.46, 0.5), (-0.22, -0.18, 0.11, 0.34, -0.6))
    for k, (x, y, radius, height, tilt) in enumerate(shards):
        shard = _spike("crystal-shard", radius, height, seg=5 + (k % 2), twist=0.2 * k)
        p.add(shard, "satin", "ice", loc=(x, y, 0.0), rot=(tilt * 22, -tilt * 16, rng.uniform(0, 360)),
              bevel=0.006, segments=1, dens=0, ao=0.6, smooth_angle=18,
              stops=[(0.0, pal.c("ice_deep")), (0.55, pal.c("ice")), (1.0, pal.c("ice_light"))])

    core = shapes.ico_sphere("crystal-core", 0.16, 2)
    for v in core.data.vertices:
        k = 1.0 + 0.12 * off.x * 0.0
        v.co *= k
    p.add(core, "glow", ("ice_light", "ice_light"), loc=(0.0, 0.0, 0.22), strength=0.7, bevel=0, dens=0, ao=0.0,
          smooth_angle=60)
    return _seat(p.build())


def build_icearch(seed=1):
    """Natural ice arch: a frozen wave over the ground with a polished inner face."""
    p = Prop(WORLD, "icearch", seed)
    rng = p.rng
    span, rise = 2.3, 1.6
    steps = 13
    pts = [(math.cos(math.pi * k / (steps - 1)) * span / 2, 0.0, math.sin(math.pi * k / (steps - 1)) * rise) for k in range(steps)]
    radii = [0.27 - 0.07 * math.sin(math.pi * k / (steps - 1)) for k in range(steps)]
    tube = shapes.tube("arch-span", pts, radius=radii, seg=9)
    p.add(tube, "matte", "ice", bevel=0, dens=0.14, ao=0.7, smooth_angle=60)

    inner = [(x, y - 0.06, z - 0.05) for x, y, z in pts]
    face = shapes.tube("arch-face", inner, radius=[r * 0.62 for r in radii], seg=7)
    p.add(face, "satin", "ice_light", bevel=0, dens=0, ao=0.5, smooth_angle=60)

    for sign in (-1, 1):
        foot = shapes.blob("arch-foot", 0.36, rng, subdiv=2, amp=0.3, freq=1.5, squash=(1.0, 0.9, 0.5),
                           cuts=4, cut_depth=0.74, flat_bottom=0.4, relax=1)
        p.add(foot, "matte", "snow", loc=(sign * span / 2, 0.0, _lift(foot)), rot=(0, 0, rng.uniform(0, 360)),
              bevel=0.014, segments=1, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return _seat(p.build())


def build_frozenrock(seed=1):
    """A stone caught in a block of ice: the rock shows through a clear crust."""
    p = Prop(WORLD, "frozenrock", seed)
    rng = p.rng
    pal = p.pal

    rock = shapes.blob("frozen-rock", 0.42, rng, subdiv=3, amp=0.3, freq=1.3, squash=(1.0, 0.9, 0.72),
                        cuts=5, cut_depth=0.74, flat_bottom=0.44, relax=1)
    p.add(rock, "matte", "stone", loc=(0, 0, _lift(rock)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.02,
          segments=2, dens=0, ao=0.7, smooth_angle=42, jitter=0.03,
          stops=[(0.0, pal.c("stone_dark")), (0.6, pal.c("stone")), (1.0, pal.c("stone_light"))])

    crust = shapes.blob("frozen-crust", 0.52, rng, subdiv=3, amp=0.26, freq=1.4, squash=(1.0, 0.94, 0.66),
                         cuts=5, cut_depth=0.8, flat_bottom=0.46, relax=1)
    p.add(crust, "satin", "ice", loc=(0, 0, _lift(crust)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.012,
          segments=1, dens=0, ao=0.6, smooth_angle=60, jitter=0.02,
          stops=[(0.0, pal.c("ice_deep")), (0.6, pal.c("ice")), (1.0, pal.c("ice_light"))])

    for k in range(4):
        a = rng.uniform(0, math.tau)
        d = rng.uniform(0.18, 0.34)
        chip = shapes.ico_sphere("frozen-chip", rng.uniform(0.035, 0.06), 1)
        p.add(chip, "matte", "snow", loc=(d * math.cos(a), d * math.sin(a), rng.uniform(0.12, 0.26)),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.6, smooth_angle=60)
    return _seat(p.build())


PROPS = {"icearch": build_icearch, "icecrystal": build_icecrystal, "icicle": build_icicle,
         "frozenrock": build_frozenrock}
