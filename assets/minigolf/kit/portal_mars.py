"""Basalt arch tunnel portal of the Mars world (MIT License, see ../LICENSE).

A block of wind-cut basalt, ``2 * PORTAL_HALF`` wide, ``PORTAL_HEIGHT`` high and ``DEPTH`` deep, with a steel
lintel plate over the crown and two clusters of basalt bollards at its foot. The tunnel arch (``tunnel_plan.HALF``
wide, ``CROWN`` high, the same arch as the roof behind it) is cut through the whole body and flares a little
towards the front; a rust-dark lip follows the arch, dust has settled in the face and the cut is dark inside.

``build(seed, index)`` returns one joined mesh in the local portal frame (x right, y forward, z up, the middle of the
arch on the floor at the origin, the body behind it); ``tunnel_parts.place`` moves it onto the lane.
"""

import math
import random

from . import shapes
from .palette import mix
from .prop import Prop
from .props_temple_util import arch_outline, boolean_cut, nz, ring_grid, smoothstep
from .tunnel_plan import CROWN, HALF, PORTAL, PORTAL_HALF, PORTAL_HEIGHT, SPRING

WORLD = "mars"
DEPTH = PORTAL[WORLD][1]
WIDTH, HEIGHT = PORTAL_HALF[WORLD], PORTAL_HEIGHT[WORLD]     # half width, top
DOME = 1.55                                                  # the sides stay straight up to here, then an elliptic dome
EXPONENT = 3.2                                               # plan superellipse (boxier than the skull rock)
FOOT_Z = -0.25
CUT_Z0 = FOOT_Z - 0.3                                        # the cutter reaches below the body
LEVELS = (FOOT_Z, 0.2, 0.6, 1.0, 1.3, DOME, 1.8, 2.05, 2.28, 2.48, 2.64, 2.76, 2.84, HEIGHT)
COLS = 40
# (y, scale) of the cutter rings: the mouth is 12 % wider than the arch at the front and reaches the arch at 1.1 m
CUT_RINGS = ((-1.5, 1.12), (0.0, 1.10), (0.55, 1.04), (1.1, 1.0), (1.65, 1.0), (DEPTH + 1.5, 1.0))
MOUTH = 1.10                                                 # scale of the arch at the face (the lip and the lintel follow it)
BOLLARDS = ((1.74, -0.10, 0.17, 0.95), (1.93, 0.06, 0.15, 1.55), (1.80, 0.22, 0.19, 2.05), (1.99, 0.34, 0.14, 1.25),
             (1.72, 0.44, 0.16, 0.70))                         # (x, y offset from the face, radius, height) of the right cluster


def _shape(z):
    """Scale 0..1 of the cross-section at height ``z`` (nearly straight sides, then an elliptic dome)."""
    if z <= DOME:
        return 0.97 + 0.03 * smoothstep(z, FOOT_Z, DOME)
    t = (z - DOME) / (HEIGHT - DOME)
    return math.sqrt(max(0.0, 1.0 - t * t))


def _theta(j):
    """Column angle, denser at the face (angle -90 degrees looks back along the lane)."""
    u = j / COLS
    return -math.pi / 2 + math.tau * u - 0.35 * math.sin(math.tau * u)


def _front(x, z):
    """Plan ``y`` of the face at ``(x, z)`` without carving (the superellipse of ``_body``)."""
    k = _shape(z)
    rel = min(1.0, abs(x) / (WIDTH * k + 1e-9))
    return DEPTH / 2.0 - (DEPTH / 2.0 + 0.05) * k * (1.0 - rel ** EXPONENT) ** (1.0 / EXPONENT)


def _arch(scale, steps=12):
    """The tunnel arch scaled by ``scale`` about the bottom of the cutter (the opening grows upwards and sideways)."""
    pts = arch_outline(HALF, SPRING, steps=steps, z0=CUT_Z0, rise=CROWN - SPRING)
    return [(x * scale, CUT_Z0 + (z - CUT_Z0) * scale) for x, z in pts]


def _cut_scale(y):
    """Scale of the cut at depth ``y`` (linear between the cutter rings)."""
    for (y0, s0), (y1, s1) in zip(CUT_RINGS, CUT_RINGS[1:]):
        if y <= y1:
            return s0 + (s1 - s0) * max(0.0, (y - y0) / (y1 - y0))
    return CUT_RINGS[-1][1]


def _inside(x, y, z):
    """True for a point on the wall of the cut behind the face."""
    if y < 0.02:
        return False
    scale = _cut_scale(y)
    half = HALF * scale + 0.05
    if abs(x) > half:
        return False
    spring = (SPRING - CUT_Z0) * scale + CUT_Z0
    return z < spring + (CROWN - SPRING) * scale * math.sqrt(max(0.0, 1.0 - (x / half) ** 2)) + 0.05


def _body(off):
    rings = []
    yc = DEPTH / 2.0
    for z in LEVELS:
        k = _shape(z)
        ring = []
        for j in range(COLS):
            a = _theta(j)
            c, s = math.cos(a), math.sin(a)
            x = WIDTH * k * math.copysign(abs(c) ** (2.0 / EXPONENT), c)
            y = yc + (yc + 0.05) * k * math.copysign(abs(s) ** (2.0 / EXPONENT), s)
            lump = 0.06 * nz(x, y, z, off, 1.4) + 0.025 * nz(x, y, z, off, 3.9)
            r = math.hypot(x, y - yc) + 1e-9
            ring.append((x + lump * x / r, y + lump * (y - yc) / r, z))
        rings.append(ring)
    body = ring_grid("basalt-arch", rings, cap_first=True, center=(0.0, yc, 1.0))
    cutter = shapes.loft("arch-cut", [[(x, y, z) for x, z in _arch(scale)] for y, scale in CUT_RINGS], closed=True, recalc=True)
    return boolean_cut(body, cutter)


def _colour(p, off):
    """Basalt with dust settled on the ledges and a faint amber seam where the rock is cracked."""
    pal = p.pal
    lo, hi, dark, dust = pal.c("rock_dark"), pal.c("rock_light"), pal.c("black"), pal.c("dust")

    def fn(x, y, z):
        c = mix(lo, hi, 0.15 + 0.75 * min(1.0, max(0.0, (z + 0.25) / 2.8)))
        k = 1.0 + 0.1 * nz(x, y, z, off, 2.2)
        c = (c[0] * k, c[1] * k, c[2] * k, 1.0)
        # the wind has piled rust dust on the lower ledges of the face
        c = mix(c, dust, 0.45 * (1.0 - smoothstep(z, -0.1, 0.9)))
        seam = max(0.0, nz(x, y, z, off, 1.9) - 0.48) * 2.0                       # thin cracks in the rock
        c = mix(c, pal.c("amber_dark"), min(0.45, seam) * (1.0 - smoothstep(y, 0.2, 0.9)))
        if _inside(x, y, z):
            c = mix(c, dark, 0.94 * smoothstep(y, 0.05, 1.1))
        return c

    return fn


def _lip(p):
    """Rust-dark lip around the flared arch, thicker at the crown."""
    half, spring, rise = HALF * MOUTH, (SPRING - CUT_Z0) * MOUTH + CUT_Z0, (CROWN - SPRING) * MOUTH
    steps = 16
    pts = [(half, -0.1)] + [(half * math.cos(math.pi * k / steps), spring + rise * math.sin(math.pi * k / steps))
                            for k in range(steps + 1)] + [(-half, -0.1)]
    path = [(x, _front(x, z) - 0.06, z) for x, z in pts]
    lip = shapes.tube("lip", path, radius=[0.09 + 0.06 * math.sin(math.pi * k / (len(path) - 1)) for k in range(len(path))], seg=7)
    p.add(lip, "matte", ("rock_deep", "rock_dark"), bevel=0, dens=0, smooth_angle=80, ao=0.55)


def _lintel(p):
    """A steel service lintel over the crown with an amber lamp in it."""
    top = (CROWN - CUT_Z0) * MOUTH + CUT_Z0
    y = _front(0.0, top + 0.2) - 0.1
    plate = shapes.box("lintel", (1.28, 0.3, 0.26), base=False)
    p.add(plate, "metal", ("metal_dark", "metal_light"), loc=(0.0, y, top + 0.18), bevel=0.03, segments=2, dens=0, ao=0.6)
    lamp = shapes.cylinder("lintel-lamp", 0.1, 0.08, 0.08, seg=10, base=False)
    p.add(lamp, "glow", ("amber", "amber_light"), loc=(0.0, y - 0.16, top + 0.18), rot=(90, 0, 0), bevel=0, dens=0,
          ao=0.25, strength=0.7)


def _bollards(p, rng):
    """Two clusters of basalt bollards beside the opening, outside the cut."""
    for sign in (-1, 1):
        for x, dy, radius, height in BOLLARDS:
            face = _front(sign * x, 0.5)
            col = shapes.cylinder("bollard", radius, radius * 0.9, height, seg=6, base=True)
            p.add(col, "matte", ("rock_dark", "rock_light"), loc=(sign * x, face + dy, FOOT_Z),
                  rot=(0, 0, rng.uniform(0, 60)), bevel=0.02, segments=1, dens=0, ao=0.7, smooth_angle=40)
            cap = shapes.cylinder("bollard-lamp", radius * 0.55, radius * 0.5, 0.03, seg=6, base=True)
            p.add(cap, "glow", ("amber", "amber_light"), loc=(sign * x, face + dy, FOOT_Z + height),
                  rot=(0, 0, rng.uniform(0, 60)), bevel=0, dens=0, ao=0.0, strength=0.7)


def build(seed, index):
    """The portal mesh (see the module docstring)."""
    p = Prop(WORLD, "tunnel-portal-%d" % index, seed=seed, full_name="tunnel-portal-%d" % index)
    off = (p.rng.uniform(-30, 30), p.rng.uniform(-30, 30), p.rng.uniform(-30, 30))
    p.add(_body(off), "matte", fn=_colour(p, off), bevel=0, dens=0, smooth_angle=70.0, weighted=False, ao=0.75)
    _lip(p)
    _lintel(p)
    _bollards(p, random.Random(seed + 41 * index))
    return p.build()
