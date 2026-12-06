"""Aura Drift bridges A: the spanning structures of the alpine, desert, harbour and salt kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given and uses only the materials common to the
scenery kits (``prop`` and the ``glow_*`` tubes). Frame and clearances come from ``bridge_parts``;
call ``piece.bake()`` before exporting.
"""

from . import bridge_parts as b
from .shapes import box, cylinder, extrude_z, strut, xf

STONE, STONE_D = "#8d90a6", "#6f748c"


def alpine_bridge(p):
    """Alpine: a covered timber bridge on stone piers, red roof loaded with snow, lanterns on the pier faces."""
    TIMBER, ROOF, SNOW = "#8a5a36", "#c8352e", "#f2f7ff"
    b.piers(p, STONE, depth=7.6, plinth=STONE_D, cap=STONE_D, courses=4, course=STONE_D)
    b.deck(p, STONE, depth=8.4)
    y = b.TOP
    for x in (-3.5, 3.5):
        for k in range(9):
            p.add(box(0.34, 3.0, 0.34), xf((x, y + 1.5, -b.END + 0.4 + k * (2 * b.END - 0.8) / 8.0)), TIMBER, grad=0.3)
        p.add(box(0.3, 0.3, 2 * b.END), xf((x, y + 3.0, 0)), TIMBER, grad=0.1)
        b.railing(p, x, y, -b.END, b.END, TIMBER, post=1.1, gap=3.4)
    tilt = 30.0
    for sign in (-1, 1):
        p.add(box(4.9, 0.3, 2 * b.END + 1.2, 0.05, 1), xf((sign * 1.78, y + 4.1, 0), (0, 0, -sign * tilt)), ROOF, grad=0.35)
        p.add(box(2.9, 0.22, 2 * b.END + 0.6), xf((sign * 1.25, y + 4.55, 0), (0, 0, -sign * tilt)), SNOW, grad=0.15, jitter=0.0)
    p.add(box(0.42, 0.36, 2 * b.END + 1.4), xf((0, y + 5.3, 0)), "#7a3b2a", grad=0.2)
    for sign in (-1, 1):
        z = sign * (b.END + 0.25)
        p.add(extrude_z([(-4.0, y), (4.0, y), (4.0, y + 2.9), (0.0, y + 5.1), (-4.0, y + 2.9)], z - 0.16, z + 0.16), None, TIMBER, grad=0.3)
        p.add(box(2.4, 2.6, 0.4), xf((0, y + 1.3, z)), "#4d2e18", grad=0.2)
    for x in (-3.2, 3.2):
        for sign in (-1, 1):
            p.add(strut((x, b.CLEAR - 0.9, sign * b.HALF), (x, b.CLEAR - 0.9, sign * (b.HALF - 0.45)), 0.05, 4), None, STONE_D, grad=0.0)
            b.lamp(p, (x, b.CLEAR - 0.9, sign * (b.HALF - 0.45)))
    return p


def aqueduct(p):
    """Desert: a two-tier sandstone aqueduct; the road passes under the lower arch, water runs in the top channel."""
    SAND, SAND_D, SAND_L, WATER = "#d9a066", "#b97c48", "#e8c08a", "#4fb8e8"
    b.piers(p, SAND, depth=7.0, y1=b.SPRING, plinth=SAND_D, courses=3, course=SAND_D)
    wall = b.arch_wall(-b.END - 0.5, b.END + 0.5, b.SPRING, b.CLEAR + 0.1, b.TOP, open0=-b.HALF, open1=b.HALF)
    p.add(b.elevation(wall, -3.3, 3.3), None, SAND, grad=0.3)
    p.add(b.block(-3.8, 3.8, -b.END - 0.6, b.END + 0.6, b.TOP, b.TOP + 0.45), None, SAND_L, grad=0.2)
    y = b.TOP + 0.45
    p.add(b.elevation(b.arcade(-b.END, b.END, y, y + 2.3, y + 3.6, y + 4.3, 8), -2.7, 2.7), None, SAND, grad=0.3)
    y += 4.3
    p.add(b.block(-3.2, 3.2, -b.END - 0.6, b.END + 0.6, y, y + 0.5), None, SAND_L, grad=0.2)
    for x in (-2.6, 2.6):
        p.add(b.block(x - 0.3, x + 0.3, -b.END - 0.6, b.END + 0.6, y + 0.5, y + 1.5), None, SAND, grad=0.2)
    p.add(box(4.6, 0.5, 2 * b.END + 0.8), xf((0, y + 0.85, 0)), WATER, grad=0.0, jitter=0.0)
    for sign in (-1, 1):
        p.add(box(1.6, 2.6, 0.5), xf((0, y - 0.3, sign * (b.END + 0.8))), WATER, grad=0.1, jitter=0.0)
    return p


def harbour_bridge(p):
    """Harbour: a steel truss bridge with neon strips and a lit control cabin, built for the wet night."""
    CONC, CONC_D, STEEL, STEEL_D = "#5d6678", "#485062", "#3d4a63", "#2a3348"
    b.piers(p, CONC, depth=6.4, plinth=CONC_D, cap=CONC_D)
    b.deck(p, STEEL_D, depth=8.0)
    y = b.TOP
    for x in (-3.6, 3.6):
        for z in b.truss(p, x, y, y + 4.4, -b.END, b.END, 10, STEEL, r=0.2):
            p.add(strut((x, y + 4.4, z), (-x, y + 4.4, z), 0.13, 4), None, STEEL, grad=0.0)
        p.add_flat(box(0.12, 0.2, 2 * b.END), xf((x * 1.13, y - 0.35, 0)), "#ffffff", "glow_pink")
        p.add_flat(box(0.12, 0.16, 2 * b.END - 2.0), xf((x * 1.13, y + 4.4, 0)), "#ffffff", "glow_cyan")
        for k in range(3):
            p.add_flat(box(0.1, 0.5, 2.2 - k * 0.6), xf((x * 1.1, y + 1.0 + k * 0.75, 0)), "#ffffff", "glow_cyan")
        for z in (-b.END, b.END):
            b.lamp(p, (x, y + 4.8, z), "glow_pink", 0.22)
    p.add(b.block(-3.0, 3.0, b.END, b.END + 3.4, b.CLEAR, b.TOP), None, STEEL_D, grad=0.2)
    for x in (-2.6, 2.6):
        p.add(strut((x, b.CLEAR - 3.2, b.END), (x, b.CLEAR, b.END + 3.2), 0.16, 4), None, STEEL, grad=0.0)
    p.add(box(4.6, 2.8, 2.8, 0.1, 1), xf((0, y + 1.4, b.END + 1.8)), "#2f3b55", grad=0.3)
    p.add_flat(box(4.66, 0.9, 2.0), xf((0, y + 1.7, b.END + 1.8)), "#ffffff", "glow_warm")
    p.add(box(5.0, 0.3, 3.2), xf((0, y + 2.95, b.END + 1.8)), STEEL, grad=0.2)
    p.add(cylinder(0.08, 0.08, 2.6, 5), xf((1.8, y + 4.4, b.END + 2.6)), STEEL, grad=0.0)
    b.lamp(p, (1.8, y + 5.8, b.END + 2.6), "glow_pink", 0.26)
    return p


def salt_conveyor(p):
    """Salt flats: a lattice conveyor gallery that carries white salt over the road to a loading house."""
    STEEL, STEEL_L, ORANGE, SALT, BELT = "#c9d3e3", "#e9eef6", "#ff8a1f", "#fbfdff", "#3a4156"
    for sign in (-1, 1):
        zc = sign * (b.HALF + b.PIER / 2.0)
        for sx in (-1, 1):
            for sz in (-1, 1):
                p.add(strut((sx * 3.3, 0.0, zc + sz * 2.2), (sx * 2.2, b.CLEAR, zc + sz * 1.5), 0.26, 6), None, STEEL, grad=0.4)
        for y in (4.5, 9.0):
            hx, hz = 3.3 - 1.1 * y / b.CLEAR, 2.2 - 0.7 * y / b.CLEAR
            b.brace_ring(p, y, hx, zc, hz, STEEL, 0.13)
            p.add(strut((-hx, y, zc - hz), (hx, y, zc + hz), 0.1, 4), None, STEEL_L, grad=0.0)
            p.add(strut((-hx, y, zc + hz), (hx, y, zc - hz), 0.1, 4), None, STEEL_L, grad=0.0)
        p.add(b.block(-2.6, 2.6, zc - 2.6, zc + 2.6, b.CLEAR - 0.5, b.CLEAR), None, STEEL, grad=0.2)
    b.deck(p, BELT, depth=5.2, over=2.0, thick=0.5)
    y = b.CLEAR + 0.5
    for x in (-2.4, 2.4):
        b.truss(p, x, y, y + 3.0, -b.END - 2.0, b.END + 2.0, 12, STEEL_L, r=0.15)
    for k in range(10):
        p.add(cylinder(1.25, 0.45, 0.95, 7), xf((0, y + 0.85, -b.END + 1.0 + k * (2 * b.END - 2.0) / 9.0)), SALT, grad=0.25, jitter=0.0)
    p.add(box(5.6, 4.4, 4.2, 0.1, 1), xf((0, b.CLEAR + 2.2, b.END + 4.4)), ORANGE, grad=0.35)
    p.add(box(6.0, 0.3, 4.6), xf((0, b.CLEAR + 4.55, b.END + 4.4)), BELT, grad=0.2)
    p.add_flat(box(0.1, 1.0, 1.6), xf((-2.84, b.CLEAR + 2.6, b.END + 4.4)), "#ffffff", "glow_warm")
    b.lamp(p, (0, b.CLEAR + 5.1, b.END + 4.4), "glow_pink", 0.28)
    for sx in (-1, 1):
        for z in (b.END + 2.7, b.END + 6.1):
            p.add(strut((sx * 2.4, 0.0, z), (sx * 2.4, b.CLEAR, z), 0.3, 6), None, STEEL, grad=0.4)
        b.lamp(p, (sx * 2.4, b.CLEAR - 0.5, -(b.END + 1.0)), "glow_warm", 0.24)
    return p
