"""Mars station props (MIT License, see ../LICENSE).

The working half of the Mars kit: the antenna dish, the comms mast, the radioisotope generator, the
survey marker, the cargo container and the two wayfinding props (sign and marker post) and the small
course flag.

Every builder returns ONE joined mesh object named ``prop-mars-<name>`` with its base at z = 0 and its
footprint centred on the origin. The hero lander lives in ``props_mars`` and the rock props in
``props_mars_station``.
"""

import math

from . import shapes
from .prop import Prop
from .props_mars_util import _dish_profile, _seat

WORLD = "mars"


def build_dish(seed=1):
    """A parabolic antenna dish on a tripod mast, with a feed horn over its mouth."""
    p = Prop(WORLD, "dish", seed)
    rng = p.rng
    pal = p.pal

    dish = shapes.lathe("dish-face", _dish_profile(0.92, 0.34, 9), seg=24)
    shapes.smooth_by_angle(dish.data, 50.0)
    p.add(dish, "satin", ("metal_dark", "metal_light"), loc=(0.0, 0.0, 0.92), rot=(62, 0, 0), bevel=0.012,
          segments=2, dens=0.14, ao=0.6, smooth_angle=50,
          stops=[(0.0, pal.c("metal_dark")), (1.0, pal.c("metal_light"))])

    rim = shapes.torus("dish-rim", 0.92, 0.045, seg=24, rseg=6)
    p.add(rim, "metal", ("metal_dark", "metal_light"), loc=(0.0, -0.79, 1.33), rot=(62, 0, 0), bevel=0, dens=0,
          ao=0.5)

    mast = shapes.cylinder("dish-mast", 0.075, 0.055, 1.0, seg=8)
    p.add(mast, "metal", ("metal_dark", "metal_light"), loc=(0.0, 0.12, 0.0), bevel=0.008, segments=1, dens=0.14, ao=0.6)

    for k in range(3):
        a = math.tau * k / 3 + 0.5
        leg = shapes.cylinder("dish-leg", 0.045, 0.035, 0.72, seg=6)
        p.add(leg, "metal", ("metal_dark", "metal_light"), loc=(0.34 * math.cos(a), 0.34 * math.sin(a), 0.0),
              rot=(12 * math.sin(a), -12 * math.cos(a), 0), bevel=0, dens=0, ao=0.6)

    horn = shapes.cylinder("dish-feed", 0.05, 0.03, 0.36, seg=8)
    p.add(horn, "metal", ("metal_dark", "metal_light"), loc=(0.0, -0.55, 1.28), rot=(-28, 0, 0), bevel=0, dens=0, ao=0.5)

    lamp = shapes.ico_sphere("dish-lamp", 0.055, 1)
    p.add(lamp, "glow", ("amber", "amber_light"), strength=0.7, loc=(0.0, -0.34, 1.72), bevel=0, dens=0, ao=0.0, smooth_angle=60)
    return _seat(p.build())


def build_mast(seed=1):
    """A comms mast: a guyed lattice tower with a beacon on top."""
    p = Prop(WORLD, "mast", seed)

    tower = shapes.cylinder("mast-tower", 0.14, 0.055, 2.6, seg=6)
    p.add(tower, "metal", ("metal_dark", "metal_light"), loc=(0, 0, 0.0), bevel=0.006, segments=1, dens=0.12, ao=0.6)

    for k in range(4):
        z = 0.34 + k * 0.58
        a = math.tau * k / 4 + 0.3
        arm = shapes.cylinder("mast-arm", 0.028, 0.022, 0.42, seg=5)
        p.add(arm, "metal", ("metal_dark", "metal_light"), loc=(0.1 * math.cos(a), 0.1 * math.sin(a), z),
              rot=(28 * math.sin(a), -28 * math.cos(a), 0), bevel=0, dens=0, ao=0.5)

    dish = shapes.cylinder("mast-dish", 0.19, 0.13, 0.09, seg=12)
    p.add(dish, "satin", ("metal_dark", "metal_light"), loc=(0.22, 0.0, 1.62), rot=(0, 72, 0), bevel=0.01, segments=1,
          dens=0, ao=0.5)

    beacon = shapes.ico_sphere("mast-beacon", 0.075, 1)
    p.add(beacon, "glow", ("signal", "signal_dark"), strength=0.7, loc=(0, 0, 2.66), bevel=0, dens=0, ao=0.0, smooth_angle=60)
    return _seat(p.build())


def build_rtg(seed=1):
    """A radioisotope thermoelectric generator: a finned drum with a hot glowing end."""
    p = Prop(WORLD, "rtg", seed)

    body = shapes.cylinder("rtg-body", 0.28, 0.28, 0.92, seg=12)
    p.add(body, "metal", ("metal_dark", "metal_light"), loc=(0, 0, 0.0), rot=(90, 0, 0), bevel=0.01, segments=1,
          dens=0.12, ao=0.65)

    for k in range(8):
        a = math.tau * k / 8
        fin = shapes.box("rtg-fin", (0.03, 0.26, 0.86))
        p.add(fin, "metal", ("metal_dark", "metal_light"),
              loc=(0.3 * math.cos(a), 0.3 * math.sin(a), 0.0), rot=(0, 0, math.degrees(a)), bevel=0.006, segments=1,
              dens=0, ao=0.6)

    hot = shapes.cylinder("rtg-hot", 0.1, 0.07, 0.12, seg=10)
    p.add(hot, "glow", ("amber", "signal"), strength=0.7, loc=(0.0, -0.5, 0.0), rot=(90, 0, 0), bevel=0, dens=0, ao=0.0, smooth_angle=60)
    return _seat(p.build())


def build_marker(seed=1):
    """A survey marker: a steel stake driven into the ground with a numbered plate."""
    p = Prop(WORLD, "marker", seed)
    rng = p.rng
    pal = p.pal

    stake = shapes.cylinder("marker-stake", 0.045, 0.04, 0.62, seg=8)
    p.add(stake, "metal", ("metal_dark", "metal_light"), loc=(0, 0, 0.0), bevel=0.005, segments=1, dens=0.1, ao=0.6)

    plate = shapes.box("marker-plate", (0.2, 0.03, 0.16), base=False)
    p.add(plate, "satin", ("amber_dark", "amber_light"), loc=(0.0, -0.03, 0.5), rot=(0, 0, rng.uniform(-8, 8)),
          bevel=0.012, segments=2, dens=0, ao=0.5)

    band = shapes.cylinder("marker-band", 0.052, 0.052, 0.05, seg=8)
    p.add(band, "glow", ("amber", "amber_light"), strength=0.7, loc=(0, 0, 0.36), bevel=0, dens=0, ao=0.0, smooth_angle=60)
    return _seat(p.build())


def build_container(seed=1):
    """A cargo container: a ribbed box with a hazard stripe and a sealed hatch."""
    p = Prop(WORLD, "container", seed)
    rng = p.rng
    pal = p.pal

    body = shapes.box("container-body", (1.15, 0.62, 0.66), base=True)
    p.add(body, "satin", ("dust_dark", "dust"), loc=(0, 0, 0.0), rot=(0, 0, rng.uniform(-6, 6)), bevel=0.025,
          segments=2, dens=0.1, ao=0.7,
          stops=[(0.0, pal.c("dust_dark")), (0.6, pal.c("dust")), (1.0, pal.c("dust_light"))])

    for k in range(4):
        rib = shapes.box("container-rib", (0.05, 0.66, 0.62), base=True)
        p.add(rib, "metal", ("metal_dark", "metal_light"), loc=(-0.42 + k * 0.28, 0.0, 0.02),
              rot=(0, 0, rng.uniform(-6, 6)), bevel=0.008, segments=1, dens=0, ao=0.6)

    hatch = shapes.cylinder("container-hatch", 0.16, 0.16, 0.04, seg=12)
    p.add(hatch, "metal", ("metal_dark", "metal_light"), loc=(0.28, -0.33, 0.4), rot=(90, 0, 0), bevel=0.008,
          segments=1, dens=0, ao=0.5)
    return _seat(p.build())


def build_post(seed=1):
    """A marker post: a steel tube with a reflector band near the top."""
    p = Prop(WORLD, "post", seed)
    rng = p.rng
    pal = p.pal

    shaft = shapes.lathe("post-shaft", [(0.075, 0.0), (0.072, 0.3), (0.066, 0.66), (0.058, 0.86), (0.03, 0.94), (0.0, 0.96)],
                         seg=10)
    p.add(shaft, "metal", ("metal_dark", "metal_light"), bevel=0.006, segments=1, dens=0.14, ao=0.65,
          stops=[(0.0, pal.c("metal_dark")), (1.0, pal.c("metal_light"))])

    band = shapes.lathe("post-band", [(0.066, 0.66), (0.092, 0.675), (0.092, 0.755), (0.066, 0.77)], seg=10)
    p.add(band, "glow", ("amber", "amber_light"), strength=0.7, bevel=0.004, segments=1, dens=0, ao=0.0, smooth_angle=60)

    foot = shapes.cylinder("post-foot", 0.2, 0.16, 0.07, seg=10)
    p.add(foot, "matte", ("dust_dark", "dust"), loc=(0, 0, 0.0), bevel=0.012, segments=1, dens=0, ao=0.8)
    return _seat(p.build())


def build_sign(seed=1):
    """A sign board on a steel post; the board faces -Y."""
    p = Prop(WORLD, "sign", seed)
    rng = p.rng
    pal = p.pal

    post = shapes.cylinder("sign-post", 0.05, 0.042, 1.1, seg=8)
    p.add(post, "metal", ("metal_dark", "metal_light"), loc=(0, 0, 0.0), bevel=0.006, segments=1, dens=0.14, ao=0.65)

    board = shapes.box("sign-board", (0.66, 0.05, 0.28), base=False)
    p.add(board, "satin", ("amber_dark", "amber_light"), loc=(0.0, -0.02, 0.82), rot=(0, 0, rng.uniform(-3.0, 3.0)),
          bevel=0.018, segments=2, dens=0.08, ao=0.6,
          stops=[(0.0, pal.c("amber_dark")), (1.0, pal.c("amber_light"))])

    arrow = shapes.box("sign-arrow", (0.22, 0.03, 0.06), base=False)
    p.add(arrow, "metal", ("metal_dark", "metal_light"), loc=(0.18, -0.05, 0.82), bevel=0.008, segments=1, dens=0, ao=0.5)

    collar = shapes.cylinder("sign-collar", 0.09, 0.09, 0.06, seg=8)
    p.add(collar, "matte", ("dust_dark", "dust"), loc=(0, 0, 0.0), bevel=0.012, segments=1, dens=0, ao=0.8)
    return _seat(p.build())


def build_flag(seed=1):
    """A course flag: a small triangular pennant on a wire pole."""
    p = Prop(WORLD, "flag", seed)
    rng = p.rng
    pal = p.pal

    pole = shapes.cylinder("flag-pole", 0.022, 0.016, 1.15, seg=8)
    p.add(pole, "metal", ("metal_dark", "metal_light"), loc=(0, 0, 0.0), bevel=0.004, segments=1, dens=0.12, ao=0.6)

    spine = [(0.02 + 0.3 * k / 6, 0.0, 1.02 - 0.14 * (k / 6) ** 2) for k in range(7)]
    widths = [0.17 * (1.0 - 0.85 * (k / 6)) for k in range(7)]
    pennant = shapes.ribbon("flag-pennant", spine, widths, normal_hint=(0, 1, 0), across=2)
    p.add(pennant, "satin", ("signal", "signal_dark"), solidify=0.01, bevel=0, dens=0.08, ao=0.4, mode="x",
          stops=[(0.0, pal.c("signal")), (1.0, pal.c("signal_dark"))])

    weight = shapes.cylinder("flag-weight", 0.09, 0.07, 0.06, seg=8)
    p.add(weight, "matte", ("dust_dark", "dust"), loc=(0, 0, 0.0), bevel=0.012, segments=1, dens=0, ao=0.8)
    return _seat(p.build())


PROPS = {"container": build_container, "dish": build_dish, "flag": build_flag, "marker": build_marker,
         "mast": build_mast, "post": build_post, "rtg": build_rtg, "sign": build_sign}
