"""Aura Drift roadside structures A: the tall scenery props of the alpine, desert, harbour and salt kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given. They stand on y=0, are centred on their
footprint and face +X like every other scenery prop. ``wind_rotor`` is the spinning child of
``wind_turbine``: pivot on the hub, axle along X.
"""

from . import scenery_a_common as c
from .shapes import box, cylinder, cylinder_x, extrude_z, sphere, strut, torus, xf

SNOW = "#f2f7ff"


def summit_cross(p):
    """Alpine: a timber summit cross on a snow-capped rock, with a bench, a lantern and a red flag."""
    ROCK, ROCK_L, WOOD = "#4f5a7c", "#626f96", "#7a4a30"
    for i, (pos, rad) in enumerate([((0.0, 0.0, 0.0), (2.6, 2.3, 2.4)), ((2.1, 0.0, 1.3), (1.5, 1.5, 1.4)), ((-1.7, 0.0, -1.5), (1.3, 1.2, 1.3))]):
        rock, snow, line = c.colour(ROCK_L if i == 1 else ROCK), c.colour(SNOW), rad[1] * 0.62

        def tint(x, y, z, rock=rock, snow=snow, line=line):
            t = min(1.0, max(0.0, (y - line) / 0.7))
            return tuple(a * (1 - t) + b * t for a, b in zip(rock, snow))

        p.add(c.lump(rad[0], rad[1], rad[2], ("summit", i), 8, 5, 0.24, flat_bottom=True), xf((pos[0], 0.5 * rad[1], pos[2]), (0, 33.0 * i, 0)), tint, grad=0.45)
    y = 2.0
    p.add(box(0.55, 9.4, 0.55, 0.05, 1), xf((0, y + 4.7, 0)), WOOD, grad=0.4)
    p.add(box(0.5, 0.5, 4.4, 0.05, 1), xf((0, y + 6.9, 0)), WOOD, grad=0.3)
    for sx in (-1, 1):
        p.add(box(1.5, 0.16, 1.1, 0.03, 1), xf((sx * 0.6, y + 9.75, 0), (0, 0, -sx * 32.0)), "#5a3a26", grad=0.2)
    p.add(box(1.0, 0.14, 0.8), xf((0, y + 10.0, 0)), SNOW, grad=0.1, jitter=0.0)
    p.add(box(0.5, 0.14, 2.2), xf((1.9, 0.62, -0.6)), WOOD, grad=0.2)
    for z in (-1.5, 0.3):
        p.add(box(0.4, 0.6, 0.16), xf((1.9, 0.3, z)), WOOD, grad=0.2)
    p.add(cylinder(0.07, 0.07, 5.0, 5), xf((-2.0, 2.6, 1.6)), "#c9d3e3", grad=0.2)
    p.add(extrude_z([(0.0, 0.0), (0.0, 1.0), (1.7, 0.5)], -0.03, 0.03), xf((-2.0, 4.5, 1.6), (0, 90, 0)), "#e8262d", grad=0.0)
    p.add_flat(sphere(0.2, 6, 3), xf((0.4, y + 6.3, 0.5)), "#ffffff", "glow_warm")
    return p


def adobe_house(p):
    """Desert: a stepped adobe pueblo with roof beams, a ladder, glowing windows and a rooftop water tank."""
    A, A_D, A_L, WOOD = "#d98b5a", "#b86c42", "#e8a878", "#7a4e2d"
    for cx, cy, cz, sx, sy, sz, col in ((0.0, 2.2, 0.0, 9.4, 4.4, 7.2, A), (-1.3, 6.2, 0.5, 6.2, 3.6, 5.8, A_L), (-2.0, 9.5, 0.8, 3.4, 3.0, 3.8, A)):
        p.add(box(sx, sy, sz, 0.3, 1), xf((cx, cy, cz)), col, grad=0.4)
        top = cy + sy / 2.0
        for sign in (-1, 1):
            p.add(box(sx + 0.2, 0.5, 0.35), xf((cx, top + 0.25, cz + sign * sz / 2.0)), A_D, grad=0.2)
            p.add(box(0.35, 0.5, sz + 0.2), xf((cx + sign * sx / 2.0, top + 0.25, cz)), A_D, grad=0.2)
    for k in range(6):
        p.add(cylinder_x(0.15, 0.15, 1.3, 5), xf((4.9, 3.7, -2.7 + k * 1.08)), WOOD, grad=0.2)
    p.add(box(0.2, 2.3, 1.3, 0.04, 1), xf((4.72, 1.15, -1.6)), "#5a3a26", grad=0.3)
    for z in (0.9, 2.4):
        p.add_flat(box(0.12, 0.8, 0.8), xf((4.72, 2.6, z)), "#ffffff", "glow_warm")
    for z in (-1.4, 1.0):
        p.add_flat(box(0.12, 0.8, 0.8), xf((1.82, 6.5, z)), "#ffffff", "glow_warm")
    p.add_flat(box(0.12, 0.7, 0.8), xf((-0.28, 9.8, 0.8)), "#ffffff", "glow_warm")
    for x in (2.6, 3.4):
        p.add(strut((x, 0.0, 3.2), (x, 5.0, 2.9), 0.07, 4), None, WOOD, grad=0.2)
    for k in range(6):
        y = 0.6 + k * 0.75
        p.add(strut((2.6, y, 3.2 - 0.06 * k), (3.4, y, 3.2 - 0.06 * k), 0.05, 4), None, WOOD, grad=0.0)
    p.add(cylinder(0.9, 0.9, 1.5, 8), xf((-2.0, 12.2, 0.8)), "#8fa0b8", grad=0.3)
    p.add(cylinder(1.0, 1.0, 0.12, 8), xf((-2.0, 13.0, 0.8)), "#6f7c90", grad=0.0)
    p.add(box(0.7, 1.6, 0.7, 0.05, 1), xf((0.6, 8.8, -1.4)), A_D, grad=0.3)
    return p


def harbour_tower(p):
    """Harbour: a control tower with a glowing glass cabin, a radar bar and a beacon, lit for the night shift."""
    CONC, CONC_D, STEEL = "#6b7688", "#4f596b", "#8fa0b8"
    p.add(box(7.4, 3.4, 6.2, 0.12, 1), xf((0, 1.7, 0)), CONC_D, grad=0.4)
    p.add(box(7.8, 0.3, 6.6), xf((0, 3.55, 0)), CONC, grad=0.2)
    for x in (-2.2, 0.0, 2.2):
        p.add_flat(box(1.2, 0.9, 0.1), xf((x, 2.0, 3.14)), "#ffffff", "glow_warm")
    p.add(cylinder(2.1, 1.7, 15.0, 8), xf((0, 11.2, 0)), CONC, grad=0.4)
    p.add(cylinder(3.3, 3.9, 1.0, 8), xf((0, 19.2, 0)), CONC_D, grad=0.2)
    p.add(torus(4.0, 0.1, 12, 4, y=19.75), None, STEEL, grad=0.0)
    p.add_flat(cylinder(3.4, 3.9, 2.3, 8), xf((0, 20.85, 0)), "#ffffff", "glow_cyan")
    p.add(cylinder(4.2, 3.6, 0.8, 8), xf((0, 22.4, 0)), CONC_D, grad=0.2)
    p.add(box(4.0, 0.3, 0.5), xf((0, 23.1, 0)), STEEL, grad=0.1)
    p.add(cylinder(0.1, 0.1, 3.2, 5), xf((0.8, 24.4, 0)), STEEL, grad=0.0)
    p.add_flat(sphere(0.34, 6, 3), xf((0.8, 26.1, 0)), "#ffffff", "glow_pink")
    return p


def wind_turbine(p):
    """Salt flats: a white wind turbine; its three blades are the ``rotor`` child."""
    WHITE, GREY = "#f4f7fb", "#c9d3e3"
    p.add(cylinder(2.2, 2.2, 0.8, 8), xf((0, 0.4, 0)), GREY, grad=0.3)
    p.add(cylinder(1.25, 0.75, 28.0, 8), xf((0, 14.4, 0)), WHITE, grad=0.35)
    p.add(box(4.6, 1.6, 1.7, 0.3, 1), xf((0.5, 28.9, 0)), WHITE, grad=0.2)
    p.add(box(0.5, 0.9, 0.12), xf((1.26, 1.3, 0)), GREY, grad=0.1)
    for y in (9.0, 18.0):
        p.add(cylinder(1.0 - 0.5 * y / 28.0, 0.96 - 0.5 * y / 28.0, 0.5, 8), xf((0, y, 0)), "#e8262d", grad=0.0)
    p.add_flat(sphere(0.28, 6, 3), xf((-1.5, 29.95, 0)), "#ffffff", "glow_pink")
    return p


def wind_rotor(p):
    """Three blades around the origin in the YZ plane (axle along X); the runtime spins it about X."""
    WHITE, GREY = "#f4f7fb", "#c9d3e3"
    for k in range(3):
        p.add(box(0.24, 12.6, 1.35, 0.08, 1), xf((0, 0, 0), (120.0 * k + 30.0, 0, 0)) @ xf((0, 7.7, 0)), WHITE, grad=0.1, jitter=0.0)
    p.add(cylinder_x(0.95, 0.0, 1.7, 8), xf((0.45, 0, 0)), GREY, grad=0.2)
    return p
