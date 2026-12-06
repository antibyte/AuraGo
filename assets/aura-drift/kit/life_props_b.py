"""Aura Drift life props B: the animated and the small scenery props of the forest, industry, glacier and metro kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given. They stand on y=0, are centred on their
footprint and face +X like every other scenery prop. ``sawmill_rotor`` and ``mixer_rotor`` are the
spinning children of ``forest_sawmill`` and ``industry_mixer``: pivot on the hub, axle along X, so the
runtime spins them about X. ``flag_markers`` starts with ``flag``, so the runtime sways it like a flag.
"""

import math

from . import scenery_b_common as cb
from .shapes import box, cylinder, cylinder_x, cylinder_z, extrude_z, revolve, revolve_x, sphere, strut, transform, xf

SAWMILL_HUB = (0.7, 1.7, 0.5)
MIXER_HUB = (0.0, 2.85, 0.0)
PARTY = ["#ff4d6d", "#ffd166", "#06d6a0", "#4cc9f0", "#ff9a3c"]


def forest_sawmill(p):
    """Forest: a timber sawmill shed with a log on the carriage, a big circular saw, a lumber stack and a lantern."""
    LOG, LOG_D, PLANK, ROOF, MOSS, DARK = "#8a5a36", "#5c3820", "#b98a52", "#4a3b32", "#4f8a3c", "#3a3f4a"
    for x in (-3.1, -0.4, 2.2):
        for z in (-3.4, 3.4):
            p.add(box(0.26, 3.5, 0.26), xf((x, 1.75, z)), LOG_D, grad=0.4)
    p.add(box(0.18, 3.3, 6.9), xf((-3.2, 1.75, 0.0)), LOG, grad=0.35)
    for z in (-3.5, 3.5):
        p.add(box(5.3, 3.3, 0.18), xf((-0.55, 1.75, z)), LOG, grad=0.35)
    p.add(box(0.24, 0.24, 7.1), xf((2.2, 3.5, 0.0)), LOG_D, grad=0.2)
    def roof_patch(sign, lx, lz, yaw):
        """A slab lying on a roof panel: lx along the slope, lz along the ridge, yaw about the panel normal."""
        a = math.radians(-sign * 30.0)
        return xf((-0.45 + sign * 1.6 + lx * math.cos(a) - 0.14 * math.sin(a), 4.35 + lx * math.sin(a) + 0.14 * math.cos(a), lz), (0, yaw, -sign * 30.0))

    for sign in (1, -1):
        p.add(box(3.9, 0.22, 8.0, 0.04, 1), xf((-0.45 + sign * 1.6, 4.35, 0.0), (0, 0, -sign * 30.0)), ROOF, grad=0.35)
        p.add(box(1.9, 0.14, 3.0), roof_patch(sign, -sign * 0.45, sign * 1.5, 7.0), MOSS, grad=0.2)
        p.add(box(1.2, 0.14, 1.7), roof_patch(sign, sign * 0.55, -sign * 2.7, -12.0), "#437a34", grad=0.2)
    p.add(box(0.4, 0.3, 8.1), xf((-0.45, 5.32, 0.0)), LOG_D, grad=0.2)
    # carriage with the log, arbor pedestal, sawdust under the blade
    for x in (0.25, 1.55):
        for z in (-2.3, 2.3):
            p.add(box(0.2, 0.9, 0.2), xf((x, 0.45, z)), LOG_D, grad=0.3)
    p.add(box(1.7, 0.26, 5.2, 0.03, 1), xf((0.9, 1.03, 0.0)), PLANK, grad=0.25)
    p.add(cylinder_z(0.42, 0.38, 4.6, 8), xf((0.95, 1.58, 0.0)), LOG, grad=0.3)
    p.add(cylinder_z(0.33, 0.33, 4.64, 8), xf((0.95, 1.58, 0.0)), "#d9b27c", grad=0.0, jitter=0.0)
    p.add(box(0.3, 1.95, 0.6), xf((1.6, 0.975, SAWMILL_HUB[2])), DARK, grad=0.3)
    p.add(cb.lump(0.85, 0.5, 0.95, "sawdust", 7, 3, 0.14, flat_bottom=True), xf((0.9, 0.24, SAWMILL_HUB[2])), "#e2c48c", grad=0.25)
    # lumber stack in front, log pile against the back wall, lantern under the front beam
    for k in range(4):
        p.add(box(0.34, 0.14, 3.2), xf((2.75, 0.2 + k * 0.16, -1.9), (0, 2.0 * (k % 2), 0)), PLANK if k % 2 else "#c9a06a", grad=0.2)
    for z in (-3.1, -0.7):
        p.add(box(0.4, 0.2, 0.2), xf((2.75, 0.1, z)), LOG_D, grad=0.0)
    for y, z in ((0.4, -0.5), (0.4, 0.4), (0.4, 1.3), (1.05, -0.05), (1.05, 0.85)):
        p.add(cylinder_z(0.4, 0.4, 2.6, 7), xf((-2.3, y, z)), LOG, grad=0.3)
        p.add(cylinder_z(0.3, 0.3, 2.64, 7), xf((-2.3, y, z)), "#d9b27c", grad=0.0, jitter=0.0)
    p.add(strut((1.6, 3.6, 1.6), (1.6, 3.12, 1.6), 0.02, 4), None, DARK, grad=0.0)
    p.add_flat(sphere(0.18, 6, 3), xf((1.6, 3.0, 1.6)), "#ffffff", "glow_warm")
    return p


def sawmill_rotor(p):
    """The circular saw blade of the sawmill: twenty teeth around the origin in the YZ plane, on its arbor (axle along X)."""
    STEEL, DARK, R = "#c9d0dc", "#3a3f4a", 1.45
    poly = []
    for k in range(20):
        a0, a1 = math.tau * k / 20.0, math.tau * (k + 0.6) / 20.0
        poly.append((R * math.cos(a0), R * math.sin(a0)))
        poly.append(((R - 0.22) * math.cos(a1), (R - 0.22) * math.sin(a1)))
    p.add(transform(extrude_z(poly, -0.035, 0.035), xf(rot=(0, -90, 0))), None, STEEL, grad=0.0, jitter=0.0)
    for k in range(4):
        p.add(box(0.1, 0.55, 0.1), xf((0.0, 0.0, 0.0), (90.0 * k + 45.0, 0, 0)) @ xf((0.0, 0.85, 0.0)), DARK, grad=0.0, jitter=0.0)
    p.add(cylinder_x(0.3, 0.3, 0.2, 8), None, DARK, grad=0.2)
    p.add(cylinder_x(0.09, 0.09, 1.3, 6), xf((0.55, 0.0, 0.0)), DARK, grad=0.1)
    return p


def forest_woodcart(p):
    """Forest: a two-wheeled timber cart loaded with logs, a chopping block with an axe and a small stack of firewood."""
    LOG, LOG_D, PLANK, DARK = "#8a5a36", "#5c3820", "#b98a52", "#3a3f4a"
    ox = -0.6
    p.add(box(2.7, 0.14, 1.5), xf((ox, 0.98, 0.0)), PLANK, grad=0.25)
    for z in (-0.72, 0.72):
        p.add(box(2.7, 0.34, 0.08), xf((ox, 1.2, z)), LOG_D, grad=0.2)
        p.add(strut((ox + 1.35, 0.98, z * 0.8), (ox + 2.6, 0.3, z * 0.7), 0.06, 5), None, LOG_D, grad=0.2)
        p.add(strut((ox + 1.2, 0.95, z * 0.8), (ox + 1.2, 0.0, z * 0.8), 0.06, 4), None, LOG_D, grad=0.2)
        p.add(box(0.3, 0.3, 0.3), xf((ox + 0.1, 0.78, z * 0.8)), LOG_D, grad=0.0)
    for z in (-0.88, 0.88):
        cb.wheel(p, ox + 0.1, 0.62, z, 0.62, 0.2, detail=0)
    p.add(strut((ox + 0.1, 0.62, -0.88), (ox + 0.1, 0.62, 0.88), 0.07, 5), None, DARK, grad=0.0)
    for y, z in ((1.3, -0.3), (1.3, 0.3), (1.72, 0.0)):
        p.add(cylinder_x(0.27, 0.25, 2.4, 7), xf((ox - 0.05, y, z)), LOG, grad=0.3)
        p.add(cylinder_x(0.19, 0.19, 2.44, 7), xf((ox - 0.05, y, z)), "#d9b27c", grad=0.0, jitter=0.0)
    p.add(cylinder(0.38, 0.34, 0.5, 8), xf((ox + 1.5, 0.25, 2.0)), LOG, grad=0.3)
    p.add(cylinder(0.3, 0.3, 0.52, 8), xf((ox + 1.5, 0.25, 2.0)), "#d9b27c", grad=0.0, jitter=0.0)
    p.add(strut((ox + 1.5, 0.5, 2.0), (ox + 1.78, 1.25, 2.15), 0.035, 5), None, PLANK, grad=0.1)
    p.add(box(0.3, 0.22, 0.05), xf((ox + 1.74, 1.14, 2.14), (0, 0, 32)), "#b8bfce", grad=0.1)
    for y, z in ((0.2, -1.7), (0.2, -2.15), (0.56, -1.92)):
        p.add(cylinder_z(0.2, 0.2, 1.2, 6), xf((ox - 1.0, y, z)), LOG, grad=0.3)
    return p


def industry_mixer(p):
    """Industrial zone: a stationary concrete mixer: drum on a steel frame, feed hopper, discharge chute, water tank, control box and cement bags."""
    STEEL, STEEL_D, HAZ, TANK = "#5d6b80", "#3f4a5c", "#ffd21f", "#2f6fd6"
    for sx in (-1.5, 1.5):
        for sz in (-1.15, 1.15):
            p.add(box(0.28, 1.6, 0.28), xf((sx, 0.8, sz)), STEEL, grad=0.4)
        p.add(box(0.24, 0.24, 2.3), xf((sx, 1.72, 0.0)), STEEL, grad=0.2)
        p.add(box(0.2, 1.0, 1.7), xf((sx * 0.85, 2.2, 0.0)), STEEL_D, grad=0.3)
        p.add(strut((sx * 1.5, 0.2, -1.15), (sx * 1.5, 1.5, 1.15), 0.07, 4), None, HAZ, grad=0.1)
    for sz in (-1.15, 1.15):
        p.add(box(3.3, 0.24, 0.24), xf((0.0, 1.72, sz)), STEEL, grad=0.2)
    # feed hopper over the drum's rear cone, discharge chute at the front
    p.add(cylinder(0.35, 1.05, 1.2, 8), xf((-2.1, 3.5, 0.0)), HAZ, grad=0.3)
    p.add(strut((-2.1, 2.95, 0.0), (-1.45, 2.85, 0.0), 0.3, 6), None, STEEL_D, grad=0.0)
    for sz in (-1, 1):
        p.add(strut((-1.5, 1.84, sz * 1.15), (-2.1, 3.3, sz * 0.7), 0.07, 4), None, STEEL, grad=0.2)
    p.add(box(1.6, 0.1, 0.9), xf((2.5, 1.9, 0.0), (0, 0, -22)), HAZ, grad=0.1)
    p.add(strut((1.5, 1.84, 0.0), (2.9, 1.62, 0.0), 0.06, 4), None, STEEL, grad=0.1)
    # water tank on legs behind the frame, control box with three lamps, cement bags
    p.add(cylinder_x(0.5, 0.5, 2.0, 8), xf((0.0, 2.2, -1.9)), TANK, grad=0.3)
    for sx in (-0.7, 0.7):
        p.add(box(0.16, 1.7, 0.16), xf((sx, 0.85, -1.9)), STEEL, grad=0.3)
    p.add(strut((0.0, 2.6, -1.5), (-1.9, 3.9, -0.4), 0.06, 4), None, STEEL, grad=0.1)
    p.add(box(0.7, 1.0, 0.45, 0.04, 1), xf((1.3, 1.1, 1.65)), "#e4e8f2", grad=0.3)
    for x, mat in ((1.1, "glow_red"), (1.3, "glow_amber"), (1.5, "glow_green")):
        p.add_flat(sphere(0.08, 5, 3), xf((x, 1.42, 1.9)), "#ffffff", mat)
    for i, (x, y, z) in enumerate(((-0.9, 0.15, 1.75), (-0.92, 0.46, 1.78), (-0.85, 0.15, 2.38))):
        p.add(box(0.9, 0.3, 0.6, 0.08, 1), xf((x, y, z), (0, 6.0 * i - 5.0, 0)), "#d8d2c2" if i == 1 else "#b9b3a4", grad=0.25)
    return p


def mixer_rotor(p):
    """The mixing drum around the origin, axle along X: a barrel with a spiral stripe and a ring gear."""
    BODY, HAZ, DARK = "#e4e8f2", "#ffd21f", "#3f4a5c"
    p.add(revolve_x([(0.0, -1.7), (0.6, -1.7), (1.3, -0.75), (1.3, 0.75), (0.62, 1.7), (0.0, 1.7)], 12), None, BODY, grad=0.25)
    for k in range(12):
        p.add(box(0.2, 0.08, 0.62), xf((-0.66 + 0.12 * k, 0.0, 0.0), (30.0 * k, 0, 0)) @ xf((0.0, 1.31, 0.0)), HAZ if k % 2 == 0 else DARK, grad=0.0, jitter=0.0)
    p.add(cylinder_x(1.42, 1.42, 0.2, 12), xf((-0.95, 0.0, 0.0)), DARK, grad=0.1)
    return p


def industry_barrel_stack(p):
    """Industrial zone: a pyramid of oil drums on a pallet (broad side to the road), one drum on its side in a drip tray and a hazard sign."""
    DARK, HAZ, PALLET = "#2a2f3a", "#ffd21f", "#8a5a36"
    px, pz = -1.0, -0.2   # pallet centre; the lying drum and the sign balance the footprint
    p.add(box(1.5, 0.14, 2.6), xf((px, 0.07, pz)), PALLET, grad=0.0)
    for z in (-1.0, 0.0, 1.0):
        p.add(box(1.5, 0.12, 0.2), xf((px, 0.2, pz + z)), PALLET, grad=0.0)

    def drum(x, y, z, col, rot=None):
        m = xf((x, y, z), rot)
        p.add(cylinder(0.4, 0.4, 1.0, 8, chamfer=0.04), m, col, grad=0.3)
        p.add(cylinder(0.415, 0.415, 0.1, 8), m, DARK, grad=0.0, jitter=0.0)

    for i, (z, y) in enumerate(((-0.84, 0.76), (0.0, 0.76), (0.84, 0.76), (-0.42, 1.78), (0.42, 1.78), (0.0, 2.8))):
        drum(px, y, pz + z, ("#2f6fd6", "#d8402e", "#f2b72d")[i % 3])
    drum(1.15, 0.46, -1.65, "#1fa890", (0, 0, 90))
    p.add(box(1.3, 0.06, 1.1), xf((1.15, 0.03, -1.65)), DARK, grad=0.0)
    p.add(box(0.1, 1.9, 0.1), xf((-0.6, 0.95, 1.75)), DARK, grad=0.3)
    p.add(box(0.06, 0.6, 0.8), xf((-0.55, 1.7, 1.75)), HAZ, grad=0.0, jitter=0.0)
    p.add(box(0.07, 0.14, 0.8), xf((-0.54, 1.7, 1.75)), DARK, grad=0.0, jitter=0.0)
    return p


def glacier_hot_spring(p):
    """Glacier: a steaming, softly glowing turquoise hot spring with a snow-capped stone rim, a timber deck with a lantern and a warning sign."""
    ROCK, SNOW, WOOD, WOOD_D = "#5d6a8e", "#f2f7ff", "#8a5a36", "#5c3820"
    # The water glows softly (``glow_water``) and sits 0.30 m deep, so the pool still reads as water at night and from the road.
    p.add(cylinder(3.0, 3.0, 0.3, 16), xf((0.0, 0.15, 0.0)), "#17978c", "glow_water", grad=0.0, jitter=0.0)
    p.add(cylinder(1.7, 1.7, 0.06, 12), xf((0.0, 0.29, 0.0)), "#58cdbd", "glow_water", grad=0.0, jitter=0.0)
    rock, snow = cb.colour(ROCK), cb.colour(SNOW)

    def tint(x, y, z):
        t = min(1.0, max(0.0, (y - 0.46) / 0.25))  # rock stays visible above the water line, snow caps the tops
        return tuple(u * (1 - t) + v * t for u, v in zip(rock, snow))

    for k in range(14):
        a = math.tau * k / 14.0
        p.add(cb.lump(0.75, 0.5, 0.7, ("spring-rim", k), 6, 3, 0.2, flat_bottom=True), xf((3.25 * math.cos(a), 0.26, 3.25 * math.sin(a)), (0, math.degrees(a) * 2.3, 0)), tint, grad=0.4)
    for i, a in enumerate((60.0, 250.0, 320.0)):
        p.add(cb.lump(1.1, 0.5, 1.0, ("spring-snow", i), 7, 3, 0.16, flat_bottom=True), xf((4.2 * math.cos(math.radians(a)), 0.26, 4.2 * math.sin(math.radians(a)))), SNOW, grad=0.3)
    p.add(box(2.0, 0.14, 2.6), xf((-4.3, 0.42, 0.0)), WOOD, grad=0.25)
    for x in (-5.1, -3.5):
        for z in (-1.1, 1.1):
            p.add(box(0.16, 0.42, 0.16), xf((x, 0.21, z)), WOOD_D, grad=0.2)
    p.add(box(0.5, 0.25, 0.7, 0.06, 1), xf((-4.4, 0.62, 0.5)), "#e8262d", grad=0.2)
    p.add(strut((-5.0, 0.42, -1.1), (-5.0, 1.9, -1.1), 0.05, 5), None, WOOD_D, grad=0.3)
    p.add_flat(sphere(0.18, 6, 3), xf((-5.0, 2.0, -1.1)), "#ffffff", "glow_warm")
    p.add(box(0.1, 1.3, 0.1), xf((-3.3, 0.65, 1.9)), WOOD_D, grad=0.3)
    p.add(box(0.08, 0.5, 0.8), xf((-3.3, 1.25, 1.9)), "#ffd21f", grad=0.0, jitter=0.0)
    p.add(box(0.09, 0.12, 0.8), xf((-3.3, 1.25, 1.9)), "#e8262d", grad=0.0, jitter=0.0)
    return p


def flag_markers(p):
    """Glacier: a row of five bamboo route markers with pennants and prayer-flag squares strung between them; the runtime sways it."""
    p.add(cb.lump(0.75, 0.3, 2.9, "markers-snow", 7, 3, 0.14, flat_bottom=True), xf((0.0, 0.15, 0.0)), "#f2f7ff", grad=0.3)
    tops = []
    for k in range(5):
        z = -2.4 + k * 1.2
        top = (0.14 * (k % 2 - 0.5), 4.3 + 0.15 * (k % 3), z + 0.06 * ((k * 37) % 7 - 3))
        p.add(strut((0.0, 0.1, z), top, 0.055, 5, 0.035), None, "#c9a86a", grad=0.35)
        tops.append(top)
        p.add(transform(extrude_z([(0.0, 0.0), (0.9, -0.28), (0.0, -0.55)], -0.015, 0.015), xf((top[0], top[1] - 0.1, top[2]), (0, -90, 0))), None, PARTY[k], grad=0.0, jitter=0.0)
    for k in range(4):
        a, b = tops[k], tops[k + 1]
        y0, y1 = a[1] * 0.76, b[1] * 0.76
        p.add(strut((0.03, y0, a[2] + 0.04), (0.03, y1, b[2] - 0.04), 0.015, 4), None, "#e8e2d0", grad=0.0)
        for j in (0.3, 0.7):
            p.add(box(0.02, 0.36, 0.3), xf((0.03, y0 + (y1 - y0) * j - 0.2, a[2] + (b[2] - a[2]) * j)), PARTY[(k * 2 + int(j * 10)) % 5], grad=0.0, jitter=0.0)
    return p


def metro_steam_vent(p):
    """Big city: a striped street steam stack on a manhole, a low vent pipe, a sawhorse barrier and a traffic cone."""
    ORANGE, WHITE, DARK = "#ff7a1a", "#f2f4f8", "#3a4156"
    p.add(cylinder(0.8, 0.8, 0.12, 10), xf((0.0, 0.06, 0.0)), DARK, grad=0.1)
    for k in range(5):
        p.add(cylinder(0.42, 0.42, 0.6, 10), xf((0.0, 0.42 + k * 0.6, 0.0)), ORANGE if k % 2 == 0 else WHITE, grad=0.0, jitter=0.0)
    p.add(cylinder(0.5, 0.5, 0.12, 10), xf((0.0, 3.18, 0.0)), DARK, grad=0.0)
    p.add(box(0.8, 0.1, 0.8), xf((1.25, 0.05, 0.55)), DARK, grad=0.0)
    p.add(cylinder(0.2, 0.2, 0.9, 8), xf((1.25, 0.5, 0.55)), "#8fa0b8", grad=0.3)
    p.add(cylinder(0.27, 0.27, 0.1, 8), xf((1.25, 0.98, 0.55)), DARK, grad=0.0)
    for sx in (-0.6, 0.6):
        p.add(strut((1.2 + sx, 0.0, -0.95), (1.2 + sx * 0.8, 0.95, -0.95), 0.04, 4), None, DARK, grad=0.2)
    for k in range(3):
        p.add(box(0.46, 0.18, 0.07), xf((0.72 + k * 0.48, 0.85, -0.95)), ORANGE if k % 2 == 0 else WHITE, grad=0.0, jitter=0.0)
    p.add(box(0.5, 0.06, 0.5), xf((-1.2, 0.03, -0.6)), DARK, grad=0.0)
    p.add(cylinder(0.22, 0.04, 0.62, 8), xf((-1.2, 0.37, -0.6)), ORANGE, grad=0.3)
    p.add(cylinder(0.13, 0.1, 0.1, 8), xf((-1.2, 0.42, -0.6)), WHITE, grad=0.0, jitter=0.0)
    return p


def metro_bus_stop(p):
    """Big city: a bus shelter with a lit back wall, a bench, a route sign with a glowing display, a litter bin and a kerb."""
    STEEL, DARK, GLASS = "#8a93a8", "#283044", "#3d4a66"
    for z in (-2.2, 2.2):
        p.add(box(0.14, 2.7, 0.14), xf((-0.9, 1.35, z)), STEEL, grad=0.3)
    p.add(box(0.08, 2.0, 4.3), xf((-0.9, 1.4, 0.0)), GLASS, grad=0.2)
    p.add_flat(cb.wall_quad((-0.85, 1.45, -1.05), (1, 0, 0), 1.5, 1.5), None, "#ffffff", "glow_pink")
    p.add_flat(box(0.1, 0.12, 4.3), xf((-0.9, 2.36, 0.0)), "#ffffff", "glow_cyan")
    p.add(box(1.9, 0.14, 4.8, 0.03, 1), xf((0.0, 2.77, 0.0)), DARK, grad=0.2)
    p.add_flat(box(0.08, 0.08, 4.8), xf((0.95, 2.68, 0.0)), "#ffffff", "glow_cyan")
    p.add(box(0.5, 0.1, 3.0), xf((-0.55, 0.55, -0.4)), "#c9d3e3", grad=0.2)
    for z in (-1.7, 0.9):
        p.add(box(0.4, 0.5, 0.1), xf((-0.55, 0.25, z)), DARK, grad=0.2)
    p.add(cylinder(0.06, 0.06, 3.2, 6), xf((0.9, 1.6, 2.6)), STEEL, grad=0.3)
    p.add(cylinder_x(0.42, 0.42, 0.08, 12), xf((0.9, 3.1, 2.6)), "#ffd23c", grad=0.0, jitter=0.0)
    p.add(cylinder_x(0.3, 0.3, 0.1, 12), xf((0.9, 3.1, 2.6)), "#2f9e54", grad=0.0, jitter=0.0)
    p.add_flat(box(0.9, 0.34, 0.08), xf((0.9, 2.45, 2.6)), "#ffffff", "glow_amber")
    p.add(cylinder(0.28, 0.24, 0.8, 8), xf((0.6, 0.4, -2.5)), "#2f9e54", grad=0.3)
    p.add(cylinder(0.3, 0.3, 0.08, 8), xf((0.6, 0.84, -2.5)), DARK, grad=0.0)
    p.add(box(3.2, 0.12, 0.5), xf((0.2, 0.06, 3.3)), "#7c8494", grad=0.2)
    return p
