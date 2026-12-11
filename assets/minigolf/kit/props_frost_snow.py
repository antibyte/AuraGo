"""Frost snow props (MIT License, see ../LICENSE).

The soft half of the frost kit: the snow-laden pines, the igloo, the snowman,
the drifts and boulders, the two wayfinding props (sign and marker post) and
the lantern that lights the lanes at dusk.

Every builder returns ONE joined mesh object named ``prop-frost-<name>`` with
its base at z = 0 and its footprint centred on the origin. The hero glacier
lives in ``props_frost`` and the ice props in ``props_frost_ice``.
"""

import math

from . import shapes
from .prop import Prop
from .props_frost_util import _arrow, _lift, _seat, _snow_cone

WORLD = "frost"


def build_pine(seed=1):
    """A pine tree: a straight trunk under three layers of dark needles with snow on them."""
    p = Prop(WORLD, "pine", seed)
    rng = p.rng
    pal = p.pal

    trunk = shapes.cylinder("pine-trunk", 0.15, 0.09, 1.55, seg=8)
    p.add(trunk, "matte", "wood", loc=(0, 0, 0.0), bevel=0.01, segments=2, dens=0.16, ao=0.7, smooth_angle=40,
          jitter=0.02)

    needles = _snow_cone("pine-needles", 0.92, 2.45, rings=3, seg=14, twist=0.12)
    p.add(needles, "foliage", "pine", loc=(0, 0, 0.22), sway=0.02, bevel=0, dens=0.18, ao=0.35, smooth_angle=70,
          stops=[(0.0, pal.c("pine_dark")), (0.55, pal.c("pine")), (1.0, pal.c("pine_light"))])

    cap = _snow_cone("pine-snow", 0.62, 1.55, rings=3, seg=14, twist=0.2)
    p.add(cap, "matte", "snow", loc=(0.02, -0.02, 0.52), rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0.14,
          ao=0.4, smooth_angle=70, stops=[(0.0, pal.c("snow")), (1.0, pal.c("snow_light"))])
    return _seat(p.build())


def build_pine2(seed=1):
    """A slim fir: a bare lower trunk, narrow needles and a heavy snow cap."""
    p = Prop(WORLD, "pine2", seed)
    rng = p.rng
    pal = p.pal

    trunk = shapes.cylinder("fir-trunk", 0.11, 0.06, 1.9, seg=8)
    p.add(trunk, "matte", "wood", loc=(0, 0, 0.0), bevel=0.008, segments=2, dens=0.14, ao=0.7, smooth_angle=40,
          jitter=0.02)

    needles = _snow_cone("fir-needles", 0.62, 2.85, rings=4, seg=12, twist=0.18)
    p.add(needles, "foliage", "pine", loc=(0, 0, 0.62), sway=0.02, bevel=0, dens=0.16, ao=0.35, smooth_angle=70,
          stops=[(0.0, pal.c("pine_dark")), (0.6, pal.c("pine")), (1.0, pal.c("pine_light"))])

    cap = _snow_cone("fir-snow", 0.42, 1.35, rings=3, seg=12, twist=0.26)
    p.add(cap, "matte", "snow", loc=(0.02, 0.02, 1.24), rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0.12,
          ao=0.4, smooth_angle=70, stops=[(0.0, pal.c("snow")), (1.0, pal.c("snow_light"))])
    return _seat(p.build())


def build_igloo(seed=1):
    """Igloo: a snow dome with a low entrance tunnel, a metal frame and a warm light inside."""
    p = Prop(WORLD, "igloo", seed)
    rng = p.rng

    dome = shapes.lathe("igloo-dome", [(1.05, 0.0), (1.05, 0.32), (0.97, 0.72), (0.79, 1.04), (0.46, 1.24), (0.0, 1.31)], seg=22)
    p.add(dome, "matte", "snow", loc=(0, 0, 0.0), bevel=0.02, segments=2, dens=0.16, ao=0.7, smooth_angle=44,
          jitter=0.03)

    tunnel = shapes.box("igloo-tunnel", (0.78, 0.62, 0.82), base=True)
    p.add(tunnel, "matte", "snow", loc=(0.0, -0.95, 0.0), rot=(0, 0, rng.uniform(-6, 6)), bevel=0.03, segments=2,
          dens=0, ao=0.7, smooth_angle=44)

    hatch = shapes.box("igloo-hatch", (0.52, 0.1, 0.6), base=True)
    p.add(hatch, "glow", ("lantern", "lantern"), loc=(0.0, -1.22, 0.02), strength=0.7,
          bevel=0, dens=0, ao=0.0)

    for sign in (-1, 1):
        post = shapes.cylinder("igloo-frame", 0.05, 0.05, 0.66, seg=6)
        p.add(post, "metal", "iron", loc=(sign * 0.3, -1.2, 0.0), bevel=0.006, segments=1, dens=0, ao=0.5)
    lintel = shapes.box("igloo-lintel", (0.7, 0.09, 0.09), base=False)
    p.add(lintel, "metal", "iron", loc=(0.0, -1.2, 0.66), bevel=0.012, segments=1, dens=0, ao=0.5)
    return _seat(p.build())


def build_snowman(seed=1):
    """Snowman: three snow balls, coal buttons, a metal nose and two glowing eyes."""
    p = Prop(WORLD, "snowman", seed)
    rng = p.rng
    pal = p.pal

    balls = ((0.0, 0.0, 0.46, 0.44), (0.0, 0.0, 0.32, 0.86), (0.02, 0.0, 0.23, 1.16))
    for x, y, radius, z in balls:
        ball = shapes.blob("snow-ball", radius, rng, subdiv=3, amp=0.14, freq=1.6, squash=(1.0, 0.96, 0.94),
                           cuts=0, relax=1)
        p.add(ball, "matte", "snow", loc=(x, y, z), rot=(0, 0, rng.uniform(0, 360)), bevel=0.012, segments=2,
              dens=0, ao=0.7, smooth_angle=70, jitter=0.02, stops=[(0.0, pal.c("snow_dark")), (1.0, pal.c("snow_light"))])

    for k in range(3):
        button = shapes.ico_sphere("snow-button", 0.055, 1)
        p.add(button, "matte", "stone_dark", loc=(0.0, -0.31, 0.72 + k * 0.17), bevel=0, dens=0, ao=0.5,
              smooth_angle=60)

    nose = shapes.cylinder("snow-nose", 0.055, 0.01, 0.3, seg=6)
    p.add(nose, "metal", "gold", loc=(0.0, -0.34, 1.12), rot=(90, 0, 0), bevel=0, dens=0, ao=0.5)

    for sign in (-1, 1):
        eye = shapes.ico_sphere("snow-eye", 0.045, 1)
        p.add(eye, "glow", ("ice_light", "ice_light"), loc=(sign * 0.09, -0.2, 1.28), strength=0.7, bevel=0,
              dens=0, ao=0.0, smooth_angle=60)

    for sign in (-1, 1):
        arm = shapes.cylinder("snow-arm", 0.035, 0.015, 0.44, seg=5)
        p.add(arm, "matte", "wood", loc=(sign * 0.3, 0.0, 0.92), rot=(0, sign * 62, 0), bevel=0, dens=0, ao=0.5)
    return _seat(p.build())


def build_snowdrift(seed=1):
    """A low drift of wind-driven snow."""
    p = Prop(WORLD, "snowdrift", seed)
    rng = p.rng
    pal = p.pal
    drift = shapes.blob("drift", 0.95, rng, subdiv=3, amp=0.3, freq=1.2, squash=(1.35, 0.72, 0.2), cuts=4,
                         cut_depth=0.7, flat_bottom=0.42, relax=1)
    p.add(drift, "matte", "snow", loc=(0, 0, _lift(drift)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.02,
          segments=2, dens=0.12, ao=0.7, smooth_angle=60, jitter=0.03,
          stops=[(0.0, pal.c("snow_dark")), (0.6, pal.c("snow")), (1.0, pal.c("snow_light"))])
    return _seat(p.build())


def build_snowboulder(seed=1):
    """A rolled snowball: packed snow under a hard rime crust."""
    p = Prop(WORLD, "snowboulder", seed)
    rng = p.rng
    pal = p.pal
    ball = shapes.blob("snow-boulder", 0.72, rng, subdiv=3, amp=0.2, freq=1.5, squash=(1.0, 0.94, 0.86),
                       cuts=0, relax=1)
    p.add(ball, "matte", "snow", loc=(0, 0, _lift(ball)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.016,
          segments=2, dens=0, ao=0.7, smooth_angle=60, jitter=0.03,
          stops=[(0.0, pal.c("snow_dark")), (0.55, pal.c("snow")), (1.0, pal.c("snow_light"))])
    crust = shapes.blob("boulder-crust", 0.74, rng, subdiv=3, amp=0.16, freq=1.7, squash=(1.0, 0.94, 0.86),
                         cuts=0, relax=1)
    p.add(crust, "satin", "ice", loc=(0, 0, _lift(crust)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.01,
          segments=1, dens=0, ao=0.6, smooth_angle=60, jitter=0.02,
          stops=[(0.0, pal.c("ice_deep")), (0.7, pal.c("ice")), (1.0, pal.c("ice_light"))])
    return _seat(p.build())


def build_sign(seed=1):
    """Wooden sign post with an arrow board; the board faces -Y."""
    p = Prop(WORLD, "sign", seed)
    rng = p.rng
    pal = p.pal

    post = shapes.lathe("sign-post", [(0.060, 0.0), (0.058, 0.22), (0.055, 0.45), (0.050, 0.72),
                                       (0.046, 0.95), (0.030, 1.08), (0.0, 1.12)], seg=10)
    p.add(post, "matte", "wood", bevel=0.006, segments=2, dens=0.16, ao=0.7, smooth_angle=38, jitter=0.02,
          stops=[(0.0, pal.c("wood_dark")), (1.0, pal.c("wood"))])

    board = shapes.box("sign-board", (0.58, 0.07, 0.24), base=False)
    p.add(board, "satin", "wood", loc=(0.0, 0.0, 0.86), rot=(0, 0, rng.uniform(-3.0, 3.0)), bevel=0.018,
          segments=2, dens=0.16, ao=0.6, jitter=0.03,
          stops=[(0.0, pal.c("wood")), (1.0, pal.c("wood_light"))])

    arrow = _arrow("sign-arrow", 0.21, 0.17, 0.035)
    p.add(arrow, "metal", "gold", loc=(0.255, -0.045, 0.86), rot=(0, 0, 0), bevel=0.008, segments=2, dens=0, ao=0.5)

    collar = shapes.box("sign-collar", (0.14, 0.14, 0.07), base=True)
    p.add(collar, "matte", "wood", loc=(0.0, 0.0, 0.70), rot=(0, 0, 12), bevel=0.015, segments=2, dens=0, ao=0.6)

    for k in range(3):
        stone = shapes.blob("sign-stone", rng.uniform(0.07, 0.11), rng, subdiv=2, amp=0.28, freq=1.6,
                            squash=(1.0, 0.9, 0.6), cuts=3, cut_depth=0.76, flat_bottom=0.4, relax=1)
        a = math.tau * k / 3 + 0.8
        p.add(stone, "matte", "stone", loc=(0.13 * math.cos(a), 0.13 * math.sin(a), 0.0),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return _seat(p.build())


def build_pebble(seed=1):
    """A single stone half buried in the snow."""
    p = Prop(WORLD, "pebble", seed)
    rng = p.rng
    pal = p.pal
    stone = shapes.blob("pebble", 0.2, rng, subdiv=3, amp=0.26, freq=1.5, squash=(1.0, 0.92, 0.48),
                        cuts=4, cut_depth=0.76, flat_bottom=0.42, relax=1)
    p.add(stone, "matte", "stone", loc=(0, 0, _lift(stone)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.014,
          segments=2, dens=0, ao=0.7, smooth_angle=52, jitter=0.03,
          stops=[(0.0, pal.c("stone_dark")), (0.6, pal.c("stone")), (1.0, pal.c("stone_light"))])
    return p.build()


def build_post(seed=1):
    """Stone marker post with a metal band."""
    p = Prop(WORLD, "post", seed)
    rng = p.rng
    pal = p.pal

    shaft = shapes.lathe("post-shaft", [(0.115, 0.0), (0.112, 0.30), (0.100, 0.62), (0.090, 0.86),
                                        (0.062, 0.92), (0.0, 0.95)], seg=10)
    p.add(shaft, "matte", "stone", bevel=0.008, segments=2, dens=0.16, ao=0.7, smooth_angle=34, jitter=0.02,
          stops=[(0.0, pal.c("stone_dark")), (1.0, pal.c("stone"))])

    band = shapes.lathe("post-band", [(0.088, 0.60), (0.130, 0.615), (0.130, 0.705), (0.088, 0.72)], seg=10)
    p.add(band, "metal", "iron", bevel=0.006, segments=2, dens=0, ao=0.5)

    for k in range(3):
        stone = shapes.blob("post-stone", rng.uniform(0.05, 0.075), rng, subdiv=2, amp=0.28, freq=1.6,
                            squash=(1.0, 0.9, 0.62), cuts=3, cut_depth=0.76, flat_bottom=0.4, relax=1)
        a = math.tau * k / 3 + 0.5
        p.add(stone, "matte", "stone", loc=(0.10 * math.cos(a), 0.10 * math.sin(a), 0.0),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return _seat(p.build())


def build_lantern(seed=1):
    """A lantern on a post: an iron frame, a glowing pane and a small flame."""
    p = Prop(WORLD, "lantern", seed)
    rng = p.rng
    pal = p.pal

    post = shapes.cylinder("lantern-post", 0.065, 0.05, 1.55, seg=8)
    p.add(post, "metal", "iron", loc=(0, 0, 0.0), bevel=0.008, segments=2, dens=0.14, ao=0.6, smooth_angle=40)

    arm = shapes.box("lantern-arm", (0.42, 0.07, 0.07), base=False)
    p.add(arm, "metal", "iron", loc=(0.0, 0.0, 1.52), bevel=0.012, segments=1, dens=0, ao=0.6)

    frame_x = 0.42
    for sign in (-1, 1):
        for dy in (-0.11, 0.11):
            post = shapes.cylinder("lantern-frame", 0.018, 0.018, 0.42, seg=5)
            p.add(post, "metal", "iron", loc=(sign * frame_x / 2, dy, 1.06), bevel=0, dens=0, ao=0.5)

    pane = shapes.box("lantern-pane", (0.34, 0.19, 0.34), base=False)
    p.add(pane, "glow", ("lantern", "lantern"), loc=(0.0, 0.0, 1.28), strength=0.7, bevel=0, dens=0, ao=0.0)

    flame = shapes.flame("lantern-flame", 0.06, 0.16, seg=8)
    p.add(flame, "emissive", ("gold_light", "lantern"), strength=1.0, flicker=0.3, loc=(0.0, 0.0, 1.16), bevel=0,
          dens=0, ao=0.0, smooth_angle=80,
          stops=[(0.0, pal.c("gold_light")), (0.5, pal.c("lantern")), (1.0, pal.c("lantern_dark"))])

    cap = shapes.cylinder("lantern-cap", 0.24, 0.05, 0.12, seg=8)
    p.add(cap, "metal", "iron", loc=(0.0, 0.0, 1.5), bevel=0.01, segments=1, dens=0, ao=0.6)
    return _seat(p.build())


PROPS = {"igloo": build_igloo, "lantern": build_lantern, "pebble": build_pebble, "pine": build_pine,
         "pine2": build_pine2, "post": build_post, "sign": build_sign, "snowboulder": build_snowboulder,
         "snowdrift": build_snowdrift, "snowman": build_snowman}
