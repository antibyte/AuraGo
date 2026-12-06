"""Aura Drift flora A: the plants of the alpine, desert, harbour and salt kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given. They stand on y=0, are centred on their
footprint and face +X like every other scenery prop. Every plant stays inside the ``scatter`` budget
of 450 triangles: blades are three-sided tapered struts, leaf crowns coarse lumps.
``alpine_meadow_clump``, ``desert_grass_tussock``, ``harbour_reed_clump``, ``harbour_planter_palm``
and ``salt_dry_tuft`` sway in the runtime.
"""

import math

from . import scenery_a_common as c
from .flora_common import blades, flowers, seed_heads
from .shapes import box, cylinder, ellipsoid, strut, xf


def alpine_meadow_clump(p):
    """Alpine: a tall meadow clump of grass with oat ears, white daisies and blue gentians."""
    blades(p, 22, 0.34, 1.15, 0.42, ["#4f8f3c", "#6aa844", "#86bb4e"], r0=0.055)
    seed_heads(p, 5, 0.3, 1.45, "#9fb060", "#e2cf8e", 0.075)
    flowers(p, 4, 0.42, 0.95, "#5f9a44", ["#fff6dc", "#5f8fe8", "#fff6dc", "#ffd84a"], size=0.11)
    return p


def alpine_dwarf_pine(p):
    """Alpine: a wind-bent mountain pine (Krummholz) growing beside a boulder: low, wide and dark."""
    p.add(c.lump(0.62, 0.34, 0.5, "dwarf-pine-rock", 6, 3, 0.2, flat_bottom=True), xf((-0.55, 0.17, 0.35)), "#8d96ad", grad=0.4)
    p.add(strut((0.0, 0.0, 0.0), (0.18, 0.75, 0.05), 0.17, 5, 0.12), None, "#6e4429", grad=0.5)
    crowns = (
        ((0.2, 0.95, 0.05), (1.0, 0.42, 0.9), "#1f6a4a"),
        ((-0.45, 0.78, -0.35), (0.75, 0.34, 0.7), "#1a5a42"),
        ((0.75, 0.8, -0.3), (0.7, 0.32, 0.62), "#267a52"),
        ((0.1, 1.32, 0.1), (0.62, 0.34, 0.58), "#2f8f5a"),
        ((-0.1, 1.05, 0.6), (0.55, 0.28, 0.5), "#23704c"),
    )
    for i, (pos, rad, col) in enumerate(crowns):
        p.add(c.lump(rad[0], rad[1], rad[2], ("dwarf-pine", i), 7, 3, 0.2), xf(pos, (0, 41 * i, 0)), col, grad=0.5)
    return p


def desert_sagebrush(p):
    """Desert: a grey-green sagebrush: woody stems under a crown of soft, dusty leaf domes."""
    for k in range(4):
        a = math.tau * k / 4.0 + 0.4
        p.add(strut((math.cos(a) * 0.12, 0.0, math.sin(a) * 0.12), (math.cos(a) * 0.55, 0.55, math.sin(a) * 0.55), 0.06, 4, 0.035), None, "#7a5a40", grad=0.4)
    domes = (
        ((0.0, 0.72, 0.0), (0.72, 0.4, 0.7), "#8f9c7a"),
        ((0.55, 0.62, 0.25), (0.5, 0.3, 0.46), "#a3ad8a"),
        ((-0.5, 0.6, -0.3), (0.52, 0.3, 0.48), "#7f8d6c"),
        ((0.1, 0.58, -0.58), (0.45, 0.27, 0.42), "#98a482"),
        ((-0.2, 0.6, 0.55), (0.44, 0.27, 0.42), "#879578"),
        ((0.05, 1.0, 0.05), (0.42, 0.26, 0.4), "#b0b998"),
    )
    for i, (pos, rad, col) in enumerate(domes):
        p.add(c.lump(rad[0], rad[1], rad[2], ("sage", i), 7, 3, 0.18), xf(pos, (0, 29 * i, 0)), col, grad=0.45)
    return p


def desert_grass_tussock(p):
    """Desert: a bunch-grass tussock of dry straw blades with seed spikes, on a low sand mound."""
    p.add(c.lump(0.55, 0.16, 0.5, "tussock-mound", 6, 3, 0.14, flat_bottom=True), xf((0.0, 0.07, 0.0)), "#d9b074", grad=0.3)
    blades(p, 26, 0.3, 0.85, 0.55, ["#b89a52", "#d2b96e", "#9a8a48"], r0=0.045, r1=0.01)
    seed_heads(p, 4, 0.25, 1.05, "#c9b06a", "#e8d49a", 0.06)
    return p


def harbour_reed_clump(p):
    """Harbour: a clump of reeds with brown cattail heads, rooted in a little mud bank."""
    p.add(c.lump(0.6, 0.18, 0.55, "reed-mud", 6, 3, 0.16, flat_bottom=True), xf((0.0, 0.08, 0.0)), "#4a4438", grad=0.3)
    blades(p, 18, 0.32, 1.75, 0.3, ["#4f6a4a", "#6a8656", "#3f5a44"], r0=0.045, r1=0.01)
    for k in range(5):
        a = math.tau * (k + p.rng.uniform(-0.2, 0.2)) / 5.0 + 0.3
        x, z = math.cos(a) * 0.22, math.sin(a) * 0.22
        h = 1.6 + p.rng.uniform(-0.15, 0.3)
        p.add(strut((x, 0.0, z), (x * 1.3, h, z * 1.3), 0.022, 3, 0.016), None, "#7a8a58", grad=0.3, jitter=0.0)
        p.add(cylinder(0.055, 0.055, 0.34, 5), xf((x * 1.3, h + 0.02, z * 1.3)), "#6a4a30", grad=0.2, jitter=0.05)
    return p


def harbour_planter_palm(p):
    """Harbour: a square concrete planter with a small wind-bent palm and bedding plants in pink and yellow."""
    p.add(box(1.7, 0.62, 1.7, 0.05, 1), xf((0.0, 0.31, 0.0)), "#8a93a3", grad=0.35)
    p.add(box(1.46, 0.06, 1.46), xf((0.0, 0.63, 0.0)), "#3a3028", grad=0.0, jitter=0.0)
    joints = [(0.0, 0.62, 0.0), (0.12, 1.5, 0.04), (0.3, 2.35, 0.1), (0.42, 3.0, 0.14)]
    for a, b, r0, r1 in zip(joints, joints[1:], (0.17, 0.14, 0.115), (0.14, 0.115, 0.095)):
        p.add(strut(a, b, r0, 5, r1), None, "#8a6a48", grad=0.3)
    top = joints[-1]
    for k in range(7):
        droop = -24.0 - 10.0 * (k % 2)
        # Yaw about the vertical axis, then droop about the frond's own flat axis, then push it out along it.
        p.add(ellipsoid(0.95, 0.05, 0.24, 5, 3), xf(top, (0, 360.0 * k / 7.0, 0)) @ xf((0.0, 0.0, 0.0), (0.0, 0.0, droop)) @ xf((0.85, 0.0, 0.0)), "#2f8f5a" if k % 2 else "#3fa868", grad=0.35, jitter=0.06)
    for k in range(6):
        a = math.tau * (k + 0.5) / 6.0
        p.add(c.lump(0.2, 0.13, 0.2, ("palm-bed", k), 5, 3, 0.18), xf((math.cos(a) * 0.52, 0.7, math.sin(a) * 0.52)), "#ff5fa2" if k % 2 else "#ffd84a", grad=0.2)
    return p


def salt_samphire(p):
    """Salt flats: a low cushion of samphire: grey-green domes with red tips and a few upright spikes."""
    green, red = c.colour("#7f9a6a"), c.colour("#c8504a")

    def tip(x, y, z):
        t = min(1.0, max(0.0, (y - 0.17) / 0.12))
        return tuple(g + (r - g) * t for g, r in zip(green, red))

    cushions = (((0.0, 0.09, 0.0), (0.5, 0.2, 0.46)), ((0.42, 0.06, 0.2), (0.36, 0.15, 0.34)), ((-0.4, 0.06, -0.18), (0.38, 0.15, 0.34)),
                ((0.05, 0.05, -0.42), (0.3, 0.13, 0.3)), ((-0.12, 0.05, 0.42), (0.3, 0.13, 0.28)))
    for i, (pos, rad) in enumerate(cushions):
        p.add(c.lump(rad[0], rad[1], rad[2], ("samphire", i), 7, 3, 0.16, flat_bottom=True), xf(pos, (0, 33 * i, 0)), tip, grad=0.2, jitter=0.06)
    for k in range(6):
        a = math.tau * k / 6.0 + 0.5
        x, z = math.cos(a) * 0.3, math.sin(a) * 0.3
        p.add(strut((x, 0.2, z), (x * 1.25, 0.52, z * 1.25), 0.035, 3, 0.012), None, "#b85a4a", grad=0.4, jitter=0.08)
    return p


def salt_dry_tuft(p):
    """Salt flats: a bleached bunch of dry grass on a crust of salt."""
    p.add(c.lump(0.5, 0.14, 0.46, "salt-crust", 6, 3, 0.14, flat_bottom=True), xf((0.0, 0.06, 0.0)), "#f1eee6", grad=0.25)
    blades(p, 20, 0.26, 0.75, 0.5, ["#c9b98a", "#e0d3a8", "#a89a6e"], r0=0.04, r1=0.01)
    seed_heads(p, 3, 0.2, 0.95, "#d2c49a", "#efe6c8", 0.055)
    return p
