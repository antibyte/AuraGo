"""Volcano world props (MIT License, see ../LICENSE).

The volcano kit is dark basalt and ash around glowing lava: a hero cone with a
molten crater, basalt columns with lava in the cracks, obsidian shards, steam
vents and the small ground props that dress a course.

This module holds the hero cone and the registry; the rock props live in
``props_volcano_rocks``, the fire props in ``props_volcano_fire`` and the
shared builders in ``props_volcano_util``.

Every builder returns ONE joined mesh object named ``prop-volcano-<name>`` with
its base at z = 0 and its footprint centred on the origin. ``PROPS`` maps the
short name to its builder, ``PROP_META`` holds the placement tags.

Material budget (seven datablocks for the whole kit): ``matte`` for the stone,
``satin`` for the pumice and the sign board, ``metal`` for the iron fittings,
``emissive`` 1.0 for the lava, the same with flicker for the flames, ``glow``
0.3 for the steam and ``foliage`` for the ash bush.
"""

import math

from mathutils import Vector, noise

from . import shapes
from .palette import mix
from .prop import Prop
from .props_volcano_shrine import build_pagoda, build_torii, build_maple, build_columns
from .props_volcano_fire import (build_brazier, build_ember, build_geyser, build_post, build_sign, build_torch,
                                 build_vent)  # noqa: F401
from .props_volcano_rocks import (build_ashbush, build_basalt, build_crater, build_lavarock, build_obsidian,
                                  build_pebble, build_pumice)  # noqa: F401
from .props_volcano_util import _smooth

WORLD = "volcano"


# --------------------------------------------------------------------------
# Hero: the volcano cone
# --------------------------------------------------------------------------

# Outer slope of the cone, from the foot up to the rim, then the crater bowl.
_CONE = [(2.30, 0.00), (2.18, 0.34), (2.00, 0.70), (1.76, 1.12), (1.50, 1.54),
         (1.26, 1.94), (1.08, 2.26), (0.98, 2.50), (0.90, 2.68), (0.84, 2.82),
         (0.76, 2.88), (0.70, 2.83), (0.66, 2.70), (0.58, 2.56), (0.44, 2.46),
         (0.24, 2.40), (0.00, 2.38)]


def _slope_z(radius):
    """Height of the outer slope of the cone at ``radius``."""
    for (r0, z0), (r1, z1) in zip(_CONE, _CONE[1:]):
        if r1 <= radius <= r0:
            t = (r0 - radius) / max(r0 - r1, 1e-6)
            return z0 + (z1 - z0) * t
    return 0.0


def build_cone(seed=1):
    """Hero volcano cone: ash-dusted basalt slope, molten crater and a short lava spill.

    The cone is a lathe with a crater bowl bitten out of the top; the lava
    spills down the -Y side and stops at the foot, so the footprint stays a
    circle of about 2.3 m.
    """
    p = Prop(WORLD, "cone", seed)
    rng = p.rng
    pal = p.pal

    body = shapes.lathe("cone-body", _CONE, seg=64)
    shapes.recalc_normals(body)

    def gullies(x, y, z):
        """Vertical erosion gullies down the cone's slope."""
        a = math.atan2(y, x)
        g = noise.noise(Vector((math.cos(a) * 2.4, math.sin(a) * 2.4, z * 0.2)) + Vector((11.0, 5.0, 3.0)))
        return 0.84 + 0.30 * (g * 0.5 + 0.5)

    p.add(body, "matte", "basalt", loc=(0, 0, 0), bevel=0, dens=0.24, ao=0.7, smooth_angle=42, pattern=gullies,
          stops=[(0.0, pal.c("basalt_deep")), (0.3, pal.c("basalt_dark")), (0.62, pal.c("basalt")),
                 (0.85, pal.c("ash_dark")), (1.0, pal.c("ash"))])

    # molten pool in the crater
    pool = shapes.lathe("cone-pool", [(0.72, 2.60), (0.64, 2.72), (0.52, 2.76), (0.28, 2.78), (0.0, 2.79)], seg=44)
    shapes.recalc_normals(pool)
    for v in pool.data.vertices:
        if v.co.z > 2.70:
            k = 1.0 + 0.05 * noise.noise(Vector((v.co.x, v.co.y, 0.0)) * 9.0)
            v.co.x *= k
            v.co.y *= k

    def pool_colour(x, y, z):
        t = min(1.0, math.hypot(x, y) / 0.66)
        return mix(pal.c("lava_light"), pal.c("lava_deep"), t * t)

    p.add(pool, "emissive", "lava", strength=1.0, fn=pool_colour, ao=0.0, bevel=0, dens=0, smooth_angle=70)

    # white hot heart of the crater
    heart = shapes.lathe("cone-heart", [(0.22, 2.775), (0.17, 2.812), (0.09, 2.836), (0.0, 2.846)], seg=32)
    shapes.recalc_normals(heart)

    def heart_colour(x, y, z):
        t = min(1.0, math.hypot(x, y) / 0.22)
        return mix(pal.c("foam"), pal.c("lava_light"), t)

    p.add(heart, "emissive", "lava", strength=1.0, fn=heart_colour, ao=0.0, bevel=0, dens=0, smooth_angle=70)

    # short lava spill down the -Y side, following the slope
    path = [(0.74, 2.895, 0.10)]
    for r in (0.84, 0.90, 0.98, 1.08, 1.26, 1.50, 1.76, 2.00, 2.18, 2.30):
        path.append((r, _slope_z(r) + 0.02, 0.11 + 0.09 * (r - 0.84) / 1.46))
    path.append((2.34, 0.012, 0.15))
    rings = []
    for k, (r, z, half) in enumerate(path):
        alpha = min(0.5, half / max(r, 0.25)) * (0.78 + 0.34 * (0.5 + 0.5 * math.sin(k * 1.7)))
        centre = -math.pi / 2 + 0.05 * math.sin(k * 1.3)
        rr = r * 1.012
        rings.append([(rr * math.cos(centre + a), rr * math.sin(centre + a),
                       z + 0.04 * (1.0 - (a / alpha) ** 2))
                      for a in [-alpha + 2.0 * alpha * k / 8.0 for k in range(9)]])
    spill = shapes.loft("cone-spill", rings, closed=False, cap_start=False, cap_end=False)
    shapes.recalc_normals(spill)

    def spill_colour(x, y, z):
        across = min(1.0, abs(x) / 0.17)
        hot = mix(pal.c("lava_light"), pal.c("lava_crust"), across * across)
        return mix(hot, pal.c("lava"), 0.35 * (1.0 - _smooth(z, 0.05, 2.9)))

    p.add(spill, "emissive", "lava", strength=1.0, fn=spill_colour, ao=0.0, bevel=0, dens=0, smooth_angle=70)

    # boulders on the lower slope
    for k in range(18):
        a = rng.uniform(0, math.tau)
        d = rng.uniform(1.42, 2.02)
        size = rng.uniform(0.10, 0.26)
        rock = shapes.blob("cone-rock", size, rng, subdiv=3 if k % 4 else 2, amp=0.3, freq=1.3,
                           squash=(1.0, rng.uniform(0.75, 1.0), rng.uniform(0.6, 0.85)),
                           cuts=rng.choice((3, 4)), cut_depth=0.76, flat_bottom=0.4, relax=1)
        z = _slope_z(d) - size * 0.35
        p.add(rock, "matte", "basalt", loc=(d * math.cos(a), d * math.sin(a), z),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return p.build()


PROPS = {"pagoda": build_pagoda, "torii": build_torii, "maple": build_maple, "columns": build_columns,
         "ashbush": build_ashbush, "basalt": build_basalt, "brazier": build_brazier, "cone": build_cone,
         "crater": build_crater, "ember": build_ember, "geyser": build_geyser, "lavarock": build_lavarock,
         "obsidian": build_obsidian, "pebble": build_pebble, "post": build_post, "pumice": build_pumice,
         "sign": build_sign, "torch": build_torch, "vent": build_vent}

# Placement tags per prop (hero, tall, scatter, flat, span).
PROP_META = {
    "pagoda": {"tags": ["tall"]}, "torii": {"tags": ["tall"]}, "maple": {"tags": ["tall"]}, "columns": {"tags": ["tall"]},
    "cone": {"tags": ["hero"]}, "basalt": {"tags": []}, "lavarock": {"tags": []},
    "obsidian": {"tags": ["tall"]}, "geyser": {"tags": ["tall"]}, "brazier": {"tags": []},
    "ashbush": {"tags": ["scatter"]}, "pumice": {"tags": []}, "ember": {"tags": ["scatter", "flat"]},
    "sign": {"tags": []}, "vent": {"tags": []}, "crater": {"tags": ["scatter", "flat"]},
    "pebble": {"tags": ["scatter"]}, "post": {"tags": []}, "torch": {"tags": []},
}
