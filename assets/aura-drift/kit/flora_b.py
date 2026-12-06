"""Aura Drift flora B: the plants of the forest, industry, glacier and metro kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given. They stand on y=0, are centred on their
footprint and face +X like every other scenery prop. Every plant stays inside the ``scatter`` budget
of 450 triangles: blades are three-sided tapered struts, leaf crowns coarse lumps.
``forest_sapling``, ``industry_weed_patch``, ``glacier_snow_grass`` and ``metro_planter_grass`` sway
in the runtime.
"""

import math

from . import scenery_b_common as cb
from .flora_common import blades, seed_heads
from .shapes import box, cylinder, revolve, sphere, strut, xf


def forest_berry_bush(p):
    """Forest: a hazel bush on three woody stems, heavy with red and blue berries."""
    for k in range(3):
        a = math.tau * k / 3.0 + 0.7
        p.add(strut((math.cos(a) * 0.1, 0.0, math.sin(a) * 0.1), (math.cos(a) * 0.5, 0.7, math.sin(a) * 0.5), 0.07, 4, 0.04), None, "#6a4328", grad=0.4)
    crowns = (
        ((0.0, 0.95, 0.0), (0.95, 0.55, 0.9), "#2f7d3a"),
        ((0.7, 0.78, 0.3), (0.66, 0.42, 0.62), "#3a9042"),
        ((-0.66, 0.8, -0.3), (0.68, 0.42, 0.64), "#286e34"),
        ((0.1, 0.74, -0.72), (0.58, 0.38, 0.55), "#34903e"),
        ((-0.15, 0.76, 0.7), (0.58, 0.38, 0.55), "#2c7838"),
    )
    for i, (pos, rad, col) in enumerate(crowns):
        p.add(cb.lump(rad[0], rad[1], rad[2], ("berry-bush", i), 7, 3, 0.2), xf(pos, (0, 47 * i, 0)), col, grad=0.5)
    for k in range(8):
        a = math.tau * k / 8.0 + 0.2
        r = 0.92 + 0.12 * (k % 2)
        p.add(sphere(0.085, 4, 2), xf((math.cos(a) * r, 0.62 + 0.1 * (k % 3), math.sin(a) * r)), "#e8352e" if k % 2 else "#4a6fe0", grad=0.0, jitter=0.0)
    return p


def forest_sapling(p):
    """Forest: a young spruce: a slim trunk under four small skirts, lighter than the grown trees."""
    p.add(cylinder(0.13, 0.09, 1.0, 5), xf((0.0, 0.5, 0.0)), "#7a4a30", grad=0.5)
    y = 0.45
    for i, (h, r, col) in enumerate(((0.95, 0.85, "#2f8f52"), (0.85, 0.68, "#3a9f5a"), (0.75, 0.5, "#48b062"), (0.7, 0.32, "#5cc46c"))):
        p.add(revolve([(0.0, y), (r, y), (r * 0.1, y + h), (0.0, y + h)], 7), xf((0.0, 0.0, 0.0), (0, 23.0 * i, 0)), col, grad=0.45)
        y += h * 0.62
    return p


def industry_weed_patch(p):
    """Industry: weeds and thistles pushing through a cracked slab of concrete, with a little rubble."""
    p.add(box(1.9, 0.12, 1.5), xf((0.0, 0.06, 0.0), (0, 8, 0)), "#7b7f86", grad=0.25)
    for x, z, yaw in ((0.35, 0.2, 30.0), (-0.5, -0.3, -50.0)):
        p.add(box(0.7, 0.05, 0.1), xf((x, 0.125, z), (0, yaw, 0)), "#3f4247", grad=0.0, jitter=0.0)
    blades(p, 14, 0.5, 0.6, 0.4, ["#5f7046", "#78894f", "#4c5c3c"], origin=(0.0, 0.1, 0.0), r0=0.06, r1=0.02)
    for k in range(3):
        a = math.tau * k / 3.0 + 1.1
        x, z = math.cos(a) * 0.3, math.sin(a) * 0.3
        p.add(strut((x, 0.1, z), (x * 1.2, 0.82, z * 1.2), 0.03, 3, 0.02), None, "#6a7a4c", grad=0.3, jitter=0.0)
        p.add(sphere(0.11, 5, 3), xf((x * 1.2, 0.88, z * 1.2)), "#b06fc0", grad=0.3, jitter=0.08)
    for k, (x, z, s) in enumerate(((0.85, -0.55, 0.2), (-0.9, 0.5, 0.17))):
        p.add(cb.lump(s, s * 0.6, s * 0.9, ("weed-rubble", k), 5, 3, 0.22, flat_bottom=True), xf((x, s * 0.3, z)), "#8a8d94", grad=0.3)
    return p


def industry_shrub(p):
    """Industry: a dusty wild shrub with yellow flowers, rooted in a heap of slag."""
    p.add(cb.lump(0.6, 0.2, 0.55, "shrub-slag", 6, 3, 0.2, flat_bottom=True), xf((0.0, 0.09, 0.0)), "#5c5148", grad=0.3)
    for k in range(3):
        a = math.tau * k / 3.0 + 0.2
        p.add(strut((math.cos(a) * 0.1, 0.1, math.sin(a) * 0.1), (math.cos(a) * 0.45, 0.8, math.sin(a) * 0.45), 0.06, 4, 0.035), None, "#5a4a3a", grad=0.4)
    crowns = (
        ((0.0, 1.05, 0.0), (0.8, 0.5, 0.76), "#5f6f45"),
        ((0.6, 0.85, 0.25), (0.55, 0.36, 0.52), "#6c7c4e"),
        ((-0.58, 0.86, -0.25), (0.56, 0.36, 0.52), "#556540"),
        ((0.05, 0.82, -0.6), (0.48, 0.32, 0.46), "#667648"),
    )
    for i, (pos, rad, col) in enumerate(crowns):
        p.add(cb.lump(rad[0], rad[1], rad[2], ("industry-shrub", i), 7, 3, 0.2), xf(pos, (0, 39 * i, 0)), col, grad=0.45)
    for k in range(6):
        a = math.tau * k / 6.0 + 0.4
        r = 0.7 + 0.1 * (k % 2)
        p.add(sphere(0.09, 4, 2), xf((math.cos(a) * r, 0.95 + 0.12 * (k % 3), math.sin(a) * r)), "#f2c230", grad=0.1, jitter=0.0)
    return p


def glacier_snow_grass(p):
    """Glacier: dry grass and seed ears poking through a patch of old snow."""
    p.add(cb.lump(0.95, 0.3, 0.8, "snow-patch", 7, 3, 0.12, flat_bottom=True), xf((0.0, 0.15, 0.0)), "#eef6ff", grad=0.3)
    blades(p, 18, 0.3, 0.8, 0.45, ["#b8a878", "#d6c898", "#8f8a62"], origin=(0.0, 0.12, 0.0), r0=0.04, r1=0.01)
    seed_heads(p, 3, 0.22, 1.0, "#c8ba8c", "#e6dcb8", 0.055, origin=(0.0, 0.12, 0.0))
    return p


def glacier_arctic_willow(p):
    """Glacier: a dwarf willow in autumn colour on a snow mound, with pale catkins."""
    p.add(cb.lump(0.8, 0.26, 0.7, "willow-snow", 7, 3, 0.12, flat_bottom=True), xf((0.0, 0.13, 0.0)), "#eef6ff", grad=0.3)
    for k in range(3):
        a = math.tau * k / 3.0 + 0.9
        p.add(strut((math.cos(a) * 0.08, 0.18, math.sin(a) * 0.08), (math.cos(a) * 0.42, 0.6, math.sin(a) * 0.42), 0.05, 4, 0.03), None, "#5a3a30", grad=0.4)
    crowns = (
        ((0.0, 0.66, 0.0), (0.55, 0.24, 0.5), "#9a5a44"),
        ((0.42, 0.56, 0.18), (0.4, 0.19, 0.36), "#b06a4c"),
        ((-0.4, 0.55, -0.2), (0.42, 0.19, 0.38), "#844c3c"),
        ((0.08, 0.54, -0.42), (0.36, 0.17, 0.34), "#a46248"),
        ((-0.1, 0.55, 0.42), (0.36, 0.17, 0.34), "#8f5440"),
    )
    for i, (pos, rad, col) in enumerate(crowns):
        p.add(cb.lump(rad[0], rad[1], rad[2], ("arctic-willow", i), 6, 3, 0.2), xf(pos, (0, 43 * i, 0)), col, grad=0.4)
    for k in range(5):
        a = math.tau * k / 5.0 + 0.3
        p.add(sphere(0.06, 4, 2), xf((math.cos(a) * 0.52, 0.74, math.sin(a) * 0.52)), "#f0e6d0", grad=0.0, jitter=0.0)
    return p


def metro_planter_grass(p):
    """Metro: a concrete planter with fountain grass: arching blades and pale plumes that catch the neon."""
    p.add(box(1.9, 0.5, 0.9, 0.05, 1), xf((0.0, 0.25, 0.0)), "#8e8d93", grad=0.35)
    p.add(box(1.66, 0.06, 0.66), xf((0.0, 0.51, 0.0)), "#2c2622", grad=0.0, jitter=0.0)
    for k in range(4):
        blades(p, 6, 0.16, 0.95, 0.5, ["#3f7a52", "#5a9a62", "#2f6446"], origin=(-0.6 + 0.4 * k, 0.52, 0.0), r0=0.045, r1=0.01)
    seed_heads(p, 5, 0.6, 1.25, "#7aa878", "#f0e4c8", 0.06, origin=(0.0, 0.52, 0.0))
    return p


def metro_hedge(p):
    """Metro: a clipped hedge block along the kerb, dark below and lit on top, with pink flowers."""
    dark, light = cb.colour("#234a36"), cb.colour("#3f7a4c")

    def leaf(x, y, z):
        t = min(1.0, max(0.0, (y - 0.45) / 0.6))
        return tuple(d + (l - d) * t for d, l in zip(dark, light))

    p.add(box(3.0, 1.05, 0.9, 0.09, 1), xf((0.0, 0.53, 0.0)), leaf, grad=0.15, jitter=0.0)
    for k, (x, y, z) in enumerate(((-1.0, 1.02, 0.1), (0.2, 1.05, -0.12), (1.1, 1.0, 0.15))):
        p.add(cb.lump(0.5, 0.14, 0.36, ("hedge-tuft", k), 6, 3, 0.18), xf((x, y, z), (0, 20 * k, 0)), leaf, grad=0.3)
    for k in range(10):
        side = 1 if k % 2 else -1
        p.add(sphere(0.075, 4, 2), xf((-1.3 + 0.29 * k, 0.5 + 0.15 * ((k * 5) % 3), side * 0.47)), "#ff7ab8" if k % 3 else "#fff0f6", grad=0.0, jitter=0.0)
    return p
