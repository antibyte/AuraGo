"""Frost world props (MIT License, see ../LICENSE).

The frost kit is blue ice and white snow around a dark green pine: a hero
glacier of clear ice, ice spikes and crystals, snow-laden pines, an igloo and
the small ground props that dress a course.

This module holds the hero glacier and the registry; the ice props live in
``props_frost_ice``, the snow props in ``props_frost_snow`` and the shared
builders in ``props_frost_util``.

Every builder returns ONE joined mesh object named ``prop-frost-<name>`` with
its base at z = 0 and its footprint centred on the origin. ``PROPS`` maps the
short name to its builder, ``PROP_META`` holds the placement tags.

Material budget (six datablocks for the whole kit): ``matte`` for the snow,
the ice and the stone, ``satin`` for the polished ice and the sign board,
``metal`` for the iron fittings, ``foliage`` 0.02 for the pine needles,
``glow`` 0.7 for the crystal core and the lantern pane and ``emissive`` 1.0 for
the lantern flame.
"""

import math

from . import shapes
from .palette import mix
from .prop import Prop
from .props_frost_harbour import build_chalet, build_beacon, build_spruce, build_serac
from .props_frost_ice import build_frozenrock, build_icearch, build_icecrystal, build_icicle  # noqa: F401
from .props_frost_snow import (build_igloo, build_lantern, build_pebble, build_pine, build_pine2, build_post,
                                build_sign, build_snowboulder, build_snowdrift, build_snowman)  # noqa: F401
from .props_frost_util import _lift, _offset, _ridge, _seat

WORLD = "frost"


def build_glacier(seed=1):
    """Hero glacier: a wall of clear ice with a snow ridge on top and a glowing core.

    The wall runs along X (about 5.4 m long, 2.8 m wide and 2.5 m high) and
    ends in three peaks; a polished face and a lit core break up the mass.
    """
    p = Prop(WORLD, "glacier", seed)
    rng = p.rng
    pal = p.pal
    off = _offset(rng)

    body = _ridge("glacier-body", 5.4, 2.8, 2.5, 3, rng, sides=30, lean=0.12)
    shapes.recalc_normals(body)

    def ice_colour(x, y, z):
        t = min(1.0, max(0.0, z / 2.5))
        c = mix(pal.c("ice_deep"), pal.c("ice_light"), 0.25 + 0.7 * t)
        k = 1.0 + 0.12 * math.sin(x * 1.7 + y * 2.3 + off.x)
        return (c[0] * k, c[1] * k, c[2] * k, 1.0)

    p.add(body, "matte", "ice", loc=(0, 0, 0), bevel=0, dens=0.2, ao=0.7, smooth_angle=44, fn=ice_colour)

    cap = _ridge("glacier-cap", 4.6, 2.3, 1.05, 3, rng, sides=26, lean=0.1)
    shapes.recalc_normals(cap)
    p.add(cap, "matte", "snow", loc=(0.08, 0.0, 1.36), rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0.16,
          ao=0.6, smooth_angle=48,
          stops=[(0.0, pal.c("snow")), (0.6, pal.c("snow_light")), (1.0, pal.c("snow_light"))])

    face = shapes.blob("glacier-face", 1.05, rng, subdiv=3, amp=0.26, freq=1.1, squash=(1.25, 0.42, 1.05),
                        cuts=4, cut_depth=0.78, flat_bottom=0.4, relax=1)
    p.add(face, "satin", "ice", loc=(-0.55, -1.05, 0.78), rot=(0, 0, rng.uniform(-12, 12)), bevel=0.014,
          segments=2, dens=0, ao=0.6, smooth_angle=46, jitter=0.02,
          stops=[(0.0, pal.c("ice")), (0.6, pal.c("ice_light")), (1.0, pal.c("snow_light"))])

    core = shapes.blob("glacier-core", 0.55, rng, subdiv=2, amp=0.3, freq=1.4, squash=(1.5, 0.6, 1.1),
                        cuts=3, cut_depth=0.8, flat_bottom=0.4, relax=1)
    p.add(core, "glow", ("ice_light", "ice_light"), loc=(0.35, -0.55, 0.85), strength=0.7, bevel=0, dens=0,
          ao=0.0, smooth_angle=60)

    for k in range(6):
        a = rng.uniform(0, math.tau)
        d = rng.uniform(1.4, 2.2)
        chip = shapes.ico_sphere("glacier-chip", rng.uniform(0.06, 0.13), 1)
        p.add(chip, "matte", "snow", loc=(d * math.cos(a) * 1.4, d * math.sin(a) * 0.8, rng.uniform(0.05, 0.3)),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.6, smooth_angle=60)
    return _seat(p.build())


PROPS = {"chalet": build_chalet, "beacon": build_beacon, "spruce": build_spruce, "serac": build_serac,
         "glacier": build_glacier, "icearch": build_icearch, "icecrystal": build_icecrystal,
         "icicle": build_icicle, "frozenrock": build_frozenrock, "igloo": build_igloo,
         "lantern": build_lantern, "pebble": build_pebble, "pine": build_pine, "pine2": build_pine2,
         "post": build_post, "sign": build_sign, "snowboulder": build_snowboulder,
         "snowdrift": build_snowdrift, "snowman": build_snowman}

# Placement tags per prop (hero, tall, scatter, flat, span).
PROP_META = {
    "chalet": {"tags": ["tall"]}, "beacon": {"tags": ["tall"]}, "spruce": {"tags": ["tall"]}, "serac": {"tags": ["tall"]},
    "glacier": {"tags": ["hero"]}, "icearch": {"tags": ["tall"]}, "icecrystal": {"tags": ["scatter"]},
    "icicle": {"tags": ["scatter"]}, "frozenrock": {"tags": []}, "igloo": {"tags": []},
    "lantern": {"tags": ["tall"]}, "pebble": {"tags": ["scatter"]}, "pine": {"tags": ["tall"]},
    "pine2": {"tags": ["tall"]}, "post": {"tags": []}, "sign": {"tags": []},
    "snowboulder": {"tags": []}, "snowdrift": {"tags": ["scatter", "flat"]}, "snowman": {"tags": []},
}
