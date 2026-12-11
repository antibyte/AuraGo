"""Volcano rock props (MIT License, see ../LICENSE).

The cold half of the volcano kit: basalt columns with lava in the cracks, an
angular lava boulder, obsidian shards, pumice, craters, pebbles and the charred
ash bush.

Every builder returns ONE joined mesh object named ``prop-volcano-<name>`` with
its base at z = 0 and its footprint centred on the origin. The hero cone lives
in ``props_volcano`` and the fire props in ``props_volcano_fire``.
"""

import math

from mathutils import Vector, noise

from . import shapes
from .prop import Prop
from .props_volcano_util import _hex_column, _lift, _offset, _seat

WORLD = "volcano"


def build_basalt(seed=1):
    """Cluster of hexagonal basalt columns with lava glowing in the gaps."""
    p = Prop(WORLD, "basalt", seed)
    rng = p.rng

    columns = [(0.0, 0.0, 0.24, 1.16)]
    for k in range(6):
        a = math.tau * k / 6
        columns.append((0.46 * math.cos(a), 0.46 * math.sin(a), 0.20, rng.uniform(0.58, 1.04)))
    for a in (0.0, math.pi):
        columns.append((0.86 * math.cos(a), 0.86 * math.sin(a), 0.17, rng.uniform(0.52, 0.78)))

    for k, (x, y, r, h) in enumerate(columns):
        ang = math.atan2(y, x)
        col = _hex_column("basalt-col", r, h, sides=6, twist=math.radians(30.0),
                          lean=rng.uniform(-0.02, 0.02))
        p.add(col, "matte", "basalt", loc=(x, y, 0.0), rot=(0, 0, math.degrees(ang)),
              bevel=0.016, segments=1, dens=0, ao=0.7, smooth_angle=40, jitter=0.02, noise_amp=0.08)

    # lava in the gaps between the columns
    for k in range(len(columns)):
        x0, y0, r0, h0 = columns[k]
        for l in range(k + 1, len(columns)):
            x1, y1, r1, h1 = columns[l]
            d = math.hypot(x1 - x0, y1 - y0)
            if d > 0.95:
                continue
            gap = d - (r0 + r1) * 0.866
            if gap < 0.03:
                continue
            mx, my = (x0 + x1) / 2, (y0 + y1) / 2
            seam = shapes.box("basalt-seam", (gap * 0.30, 0.13, min(h0, h1) * 0.80), base=True)
            shapes.transform(seam, loc=(mx, my, 0.0), rot=(0, 0, math.degrees(math.atan2(y1 - y0, x1 - x0))))
            p.add(seam, "emissive", "lava", strength=1.0, loc=(0, 0, 0), bevel=0.006, segments=2, dens=0, ao=0.0,
                  mode="z", stops=[(0.0, p.pal.c("ember_dark")), (0.45, p.pal.c("ember")), (1.0, p.pal.c("lava"))])
    return p.build()


def build_lavarock(seed=1):
    """Angular lava rock: faceted basalt boulders split by glowing cracks."""
    p = Prop(WORLD, "lavarock", seed)
    rng = p.rng
    pal = p.pal

    rocks = ((-0.24, -0.08, 0.50, 0.50), (0.34, 0.16, 0.34, 0.54))
    for k, (x, y, r, sq) in enumerate(rocks):
        chunk = shapes.blob("lava-chunk", r, rng, subdiv=3, amp=0.26, freq=1.2,
                            squash=(1.0, 0.92, sq), cuts=5, cut_depth=0.74, flat_bottom=0.45, relax=1)
        cz = _lift(chunk)
        p.add(chunk, "matte", "basalt", loc=(x, y, cz), rot=(0, 0, rng.uniform(0, 360)),
              bevel=0.022, segments=2, dens=0, ao=0.7, smooth_angle=42, jitter=0.03,
              stops=[(0.0, pal.c("basalt_deep")), (0.55, pal.c("basalt_dark")), (1.0, pal.c("basalt"))])
        if k:
            continue
        # glowing cracks sunk into the shoulder of the big boulder
        for j in range(5):
            a = rng.uniform(0, math.tau)
            d = rng.uniform(0.06, 0.30)
            px, py = x + d * math.cos(a), y + d * math.sin(a)
            rad = r * 1.18
            k2 = 1.0 - ((px - x) / rad) ** 2 - ((py - y) / rad) ** 2
            z = cz + 1.26 * sq * r * math.sqrt(max(k2, 0.0)) - 0.012
            crack = shapes.blob("lava-crack", rng.uniform(0.05, 0.10), rng, subdiv=2, amp=0.22, freq=1.8,
                                squash=(1.0, 0.5, 0.18), cuts=0, relax=1)
            p.add(crack, "emissive", "lava", strength=1.0, loc=(px, py, z),
                  rot=(rng.uniform(-14, 14), rng.uniform(-14, 14), rng.uniform(0, 360)),
                  bevel=0, dens=0, ao=0.0, mode="z",
                  stops=[(0.0, pal.c("ember_dark")), (1.0, pal.c("lava_light"))])

    for k in range(4):
        a = rng.uniform(0, math.tau)
        d = rng.uniform(0.18, 0.40)
        chip = shapes.ico_sphere("lava-chip", rng.uniform(0.03, 0.055), 2)
        p.add(chip, "emissive", "lava", strength=1.0, loc=(d * math.cos(a), d * math.sin(a), rng.uniform(0.04, 0.10)),
              bevel=0, dens=0, ao=0.0, mode="z", stops=[(0.0, pal.c("ember")), (1.0, pal.c("lava_light"))])
    return _seat(p.build())


def build_obsidian(seed=1):
    """Tall matte black obsidian shards."""
    p = Prop(WORLD, "obsidian", seed)
    rng = p.rng
    pal = p.pal

    shards = ((0.05, 0.0, 0.34, 2.22, 0.10), (-0.30, 0.10, 0.15, 1.16, -0.12), (0.34, -0.12, 0.13, 0.86, 0.14))
    for k, (x, y, r, h, dx) in enumerate(shards):
        sides = 6 + (k % 2)
        rings = []
        for j, (rad, z, off) in enumerate(((r, 0.0, 0.0), (r * 0.95, h * 0.2, dx * 0.15),
                                          (r * 0.9, h * 0.4, dx * 0.32), (r * 0.8, h * 0.58, dx * 0.5),
                                          (r * 0.72, h * 0.72, dx * 0.66), (r * 0.55, h * 0.85, dx * 0.82),
                                          (r * 0.38, h * 0.93, dx * 0.93), (r * 0.12, h, dx))):
            rings.append([(x + off + rad * math.cos(math.tau * i / sides + 0.4 + j * 0.12),
                           y + rad * math.sin(math.tau * i / sides + 0.4 + j * 0.12), z) for i in range(sides)])
        shard = shapes.loft("obsidian-shard", rings, closed=True, recalc=True)
        p.add(shard, "matte", "obsidian", bevel=0.009, segments=1, dens=0.16, ao=0.6, smooth_angle=12,
              jitter=0.02, stops=[(0.0, pal.c("black")), (0.72, pal.c("black")), (1.0, pal.c("basalt"))])
    return p.build()


def build_pumice(seed=1):
    """A small pile of light pumice stones."""
    p = Prop(WORLD, "pumice", seed)
    rng = p.rng

    # a bottom ring of stones with a smaller heap on top
    spots = []
    for k in range(9):
        a = math.tau * k / 9 + rng.uniform(-0.2, 0.2)
        d = rng.uniform(0.24, 0.46)
        spots.append((d * math.cos(a), d * math.sin(a), rng.uniform(0.13, 0.18), 0.0))
    for k in range(5):
        a = math.tau * k / 5 + 0.6
        d = rng.uniform(0.05, 0.26)
        spots.append((d * math.cos(a), d * math.sin(a), rng.uniform(0.10, 0.14), 0.18))
    spots.append((0.0, 0.0, 0.17, 0.16))
    for x, y, r, z in spots:
        stone = shapes.blob("pumice-stone", r, rng, subdiv=2, amp=0.34, freq=1.9,
                            squash=(1.0, rng.uniform(0.85, 1.0), rng.uniform(0.66, 0.88)), cuts=5, cut_depth=0.72,
                            flat_bottom=0.4, relax=1)
        p.add(stone, "satin", "pumice", loc=(x, y, z), rot=(0, 0, rng.uniform(0, 360)), bevel=0.014, segments=1,
              dens=0, ao=0.7, smooth_angle=70, jitter=0.03)
    return _seat(p.build())


def build_crater(seed=1):
    """Small crater: a raised basalt rim around a glowing lava centre."""
    p = Prop(WORLD, "crater", seed)
    rng = p.rng
    pal = p.pal
    off = _offset(rng)

    def rim_radius(a):
        c, s = math.cos(a), math.sin(a)
        return 1.0 + 0.07 * noise.noise(Vector((c * 1.4, s * 1.4, 0.0)) + off)

    def rim_height(a):
        return 0.155 * (1.0 + 0.42 * noise.noise(Vector((math.cos(a) * 1.8, math.sin(a) * 1.8, 0.0)) + off))

    us = (0.30, 0.42, 0.56, 0.70, 0.82, 0.92, 0.96)
    weights = (0.0, 0.30, 0.72, 1.0, 0.72, 0.28, 0.0)
    verts, faces = [], []
    seg = 56
    for u, w in zip(us, weights):
        for i in range(seg):
            a = math.tau * i / seg
            r = u * 0.95 * rim_radius(a)
            verts.append((r * math.cos(a), r * math.sin(a), rim_height(a) * w))
    for k in range(len(us) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((k * seg + i, (k + 1) * seg + i, (k + 1) * seg + j, k * seg + j))
    rim = shapes.make_object("crater-rim", verts, faces)
    p.add(rim, "matte", "basalt", bevel=0, dens=0.12, ao=0.6, smooth_angle=60,
          stops=[(0.0, pal.c("basalt_deep")), (0.5, pal.c("basalt_dark")), (1.0, pal.c("basalt"))])

    core = shapes.lathe("crater-core", [(0.38, 0.016), (0.30, 0.024), (0.16, 0.030), (0.0, 0.032)], seg=32)
    shapes.recalc_normals(core)
    p.add(core, "emissive", "lava", strength=1.0, bevel=0, dens=0, ao=0.0, mode="radial", center=(0.0, 0.0),
          stops=[(0.0, pal.c("lava_light")), (0.4, pal.c("lava")), (1.0, pal.c("lava_deep"))])

    for k in range(10):
        a = rng.uniform(0, math.tau)
        u = rng.uniform(0.6, 0.9)
        r = u * 0.95 * rim_radius(a)
        size = rng.uniform(0.05, 0.09)
        stone = shapes.blob("crater-stone", size, rng, subdiv=2, amp=0.3, freq=1.6,
                            squash=(1.0, 0.9, 0.62), cuts=3, cut_depth=0.76, flat_bottom=0.4, relax=1)
        w = 0.72 if u < 0.56 else (1.0 if u < 0.70 else 0.72)
        z = rim_height(a) * w
        p.add(stone, "matte", "basalt", loc=(r * math.cos(a), r * math.sin(a), z - size * 0.3),
              rot=(0, 0, rng.uniform(0, 360)), bevel=0, dens=0, ao=0.7, smooth_angle=60, jitter=0.03)
    return p.build()


def build_pebble(seed=1):
    """A single basalt pebble."""
    p = Prop(WORLD, "pebble", seed)
    rng = p.rng
    pal = p.pal
    stone = shapes.blob("pebble", 0.18, rng, subdiv=3, amp=0.26, freq=1.5, squash=(1.0, 0.92, 0.41),
                        cuts=4, cut_depth=0.76, flat_bottom=0.42, relax=1)
    p.add(stone, "matte", "basalt", loc=(0, 0, _lift(stone)), rot=(0, 0, rng.uniform(0, 360)), bevel=0.014,
          segments=2, dens=0, ao=0.7, smooth_angle=52, jitter=0.03,
          stops=[(0.0, pal.c("basalt_deep")), (0.6, pal.c("basalt_dark")), (1.0, pal.c("basalt"))])
    return p.build()


def build_ashbush(seed=1):
    """Charred bush: black branches, ash-dusted foliage and ember dots."""
    p = Prop(WORLD, "ashbush", seed)
    rng = p.rng
    pal = p.pal

    branches = []
    for k in range(6):
        a = math.tau * k / 6 + rng.uniform(-0.4, 0.4)
        lean = rng.uniform(0.26, 0.50)
        h = rng.uniform(0.30, 0.50)
        pts = [(0.0, 0.0, 0.0),
               (math.cos(a) * lean * 0.38, math.sin(a) * lean * 0.38, h * 0.6),
               (math.cos(a) * lean, math.sin(a) * lean, h)]
        branches.append(shapes.tube("ash-branch", pts, radius=[0.032, 0.022, 0.010], seg=7))
    p.add(shapes.join("ash-wood", branches), "matte", "basalt_deep", bevel=0, dens=0, ao=0.6, smooth_angle=40)

    cards = []
    for k in range(20):
        a = rng.uniform(0, math.tau)
        lean = rng.uniform(0.24, 0.50)
        z0 = rng.uniform(0.16, 0.42)
        spine = [(math.cos(a) * lean * t, math.sin(a) * lean * t, z0 + 0.24 * t - 0.08 * t * t)
                 for t in (0.0, 0.35, 0.7, 1.0)]
        cards.append(shapes.ribbon("ash-leaf", spine, [0.012, 0.058, 0.044, 0.0], fold=0.4, across=4))
    p.add(shapes.join("ash-leaves", cards), "foliage", "basalt", sway=0.02, bevel=0, dens=0, ao=0.35,
          smooth_angle=70, stops=[(0.0, pal.c("black")), (1.0, pal.c("basalt_dark"))])

    for k in range(7):
        a = rng.uniform(0, math.tau)
        d = rng.uniform(0.06, 0.32)
        dot = shapes.ico_sphere("ash-ember", rng.uniform(0.018, 0.030), 2)
        p.add(dot, "emissive", "ember", strength=1.0, loc=(d * math.cos(a), d * math.sin(a), rng.uniform(0.16, 0.48)),
              bevel=0, dens=0, ao=0.0, mode="z", stops=[(0.0, pal.c("ember_dark")), (1.0, pal.c("lava_light"))])
    return _seat(p.build())
