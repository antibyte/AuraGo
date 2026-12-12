"""Mars world props (MIT License, see ../LICENSE).

The Mars kit is rust-red dust and basalt around a steel lander: the hero lander of the first base, the
habitat dome, the impact craters, the boulders and the rock arch, the antenna dish, the comms mast, the
radioisotope generator, the survey marker, the cargo container, the wayfinding props (sign, post) and the
little course flag.

This module holds the hero lander and the registry; the rock props live in ``props_mars_rocks``, the
station props in ``props_mars_station`` and the shared builders in ``props_mars_util``.

Every builder returns ONE joined mesh object named ``prop-mars-<name>`` with its base at z = 0 and its
footprint centred on the origin. ``PROPS`` maps the short name to its builder, ``PROP_META`` holds the
placement tags.

Material budget (four datablocks for the whole kit): ``matte`` for the dust, the rock and the ground
props, ``satin`` for the painted panels, ``metal`` for the steel and the antennae, ``glow`` 0.7 for the
lamps and the crystal core of the geode.
"""

import math

from . import shapes
from .prop import Prop
from .props_mars_port import build_rocket, build_hab, build_array, build_butte
from .props_mars_rocks import (build_boulder, build_crater, build_dome, build_geode, build_pebble,  # noqa: F401
                               build_rockarch)
from .props_mars_station import (build_container, build_dish, build_flag, build_marker, build_mast,  # noqa: F401
                                 build_post, build_rtg, build_sign)
from .props_mars_util import _dish_profile, _seat

WORLD = "mars"


def build_lander(seed=1):
    """Hero lander: a steel descent stage on three legs with a faceted hull and a lamp.

    The descent stage is a dusty octagonal frustum (about 2.5 m across), the hull a painted octagonal
    frustum on top of it, the legs three steel struts with foot pads and a small dish antenna on the
    roof. The front (the lamp and the airlock) faces -Y at yaw 0.
    """
    p = Prop(WORLD, "lander", seed)
    rng = p.rng
    pal = p.pal

    stage = shapes.cylinder("lander-stage", 1.28, 1.06, 0.44, seg=8)
    p.add(stage, "matte", ("dust_dark", "dust"), loc=(0, 0, 0.46), rot=(0, 0, rng.uniform(0, 45)), bevel=0.026,
          segments=2, dens=0.14, ao=0.7, smooth_angle=40,
          stops=[(0.0, pal.c("dust_dark")), (0.55, pal.c("dust")), (1.0, pal.c("dust_light"))])

    hull = shapes.cylinder("lander-hull", 0.98, 0.52, 0.92, seg=8)
    p.add(hull, "satin", ("metal_dark", "metal_light"), loc=(0, 0, 0.88), rot=(0, 0, 22.5), bevel=0.02, segments=2,
          dens=0.12, ao=0.65, smooth_angle=40,
          stops=[(0.0, pal.c("metal_dark")), (0.5, pal.c("metal")), (1.0, pal.c("metal_light"))])

    for k in range(3):
        a = math.tau * k / 3 + math.pi / 6
        foot = (1.52 * math.cos(a), 1.52 * math.sin(a), 0.1)
        hip = (0.92 * math.cos(a), 0.92 * math.sin(a), 0.52)
        strut = shapes.tube("lander-leg", [hip, foot], radius=0.055, seg=6)
        p.add(strut, "metal", ("metal_dark", "metal_light"), bevel=0, dens=0, ao=0.6, smooth_angle=50)
        pad = shapes.cylinder("lander-pad", 0.26, 0.2, 0.1, seg=8)
        p.add(pad, "metal", ("metal_dark", "metal_light"), loc=(foot[0], foot[1], 0.0), bevel=0.012, segments=1,
              dens=0, ao=0.7)

    mast = shapes.cylinder("lander-mast", 0.055, 0.04, 0.52, seg=6)
    p.add(mast, "metal", ("metal_dark", "metal_light"), loc=(0.18, 0.12, 1.78), bevel=0, dens=0, ao=0.6)

    dish = shapes.lathe("lander-dish", _dish_profile(0.34, 0.12, 6), seg=14)
    shapes.smooth_by_angle(dish.data, 50.0)
    p.add(dish, "metal", ("metal_dark", "metal_light"), loc=(0.18, 0.12, 2.24), rot=(-40, 0, 0), bevel=0, dens=0,
          ao=0.55, smooth_angle=50)

    lamp = shapes.ico_sphere("lander-lamp", 0.13, 1)
    p.add(lamp, "glow", ("amber", "amber_light"), strength=0.7, loc=(0.0, -0.72, 1.24), bevel=0, dens=0, ao=0.0, smooth_angle=60)
    return _seat(p.build())


PROPS = {"rocket": build_rocket, "hab": build_hab, "array": build_array, "butte": build_butte,
         "lander": build_lander, "dome": build_dome, "crater": build_crater, "boulder": build_boulder,
         "rockarch": build_rockarch, "dish": build_dish, "mast": build_mast, "rtg": build_rtg,
         "geode": build_geode, "marker": build_marker, "container": build_container, "pebble": build_pebble,
         "post": build_post, "sign": build_sign, "flag": build_flag}

# Placement tags per prop (hero, tall, scatter, flat).
PROP_META = {
    "rocket": {"tags": ["tall"]}, "hab": {"tags": ["tall"]}, "array": {"tags": ["tall"]}, "butte": {"tags": ["tall"]},
    "lander": {"tags": ["hero"]}, "dome": {"tags": []}, "crater": {"tags": ["flat"]},
    "boulder": {"tags": []}, "rockarch": {"tags": []}, "dish": {"tags": ["tall"]},
    "mast": {"tags": ["tall"]}, "rtg": {"tags": []}, "geode": {"tags": ["scatter"]},
    "marker": {"tags": []}, "container": {"tags": []}, "pebble": {"tags": ["scatter"]},
    "post": {"tags": []}, "sign": {"tags": []}, "flag": {"tags": ["scatter"]},
}
