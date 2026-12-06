"""Aura Drift life props A: the animated and the small scenery props of the alpine, desert, harbour and salt kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given. They stand on y=0, are centred on their
footprint and face +X like every other scenery prop. ``noria_rotor`` and ``windpump_rotor`` are the
spinning children of ``desert_noria`` and ``salt_windpump``: pivot on the hub, axle along X, so the
runtime spins them about X. ``harbour_cargo_ship`` lies parallel to the road (length along Z) and
floats with its keel on y=0; the runtime sinks it by its draft.
"""

import math

from mathutils import Vector

from . import scenery_a_common as c
from .shapes import box, cylinder, cylinder_x, cylinder_z, extrude_z, loft, prism, revolve, sphere, strut, torus, transform, xf

NORIA_HUB = (0.0, 3.7, 0.8)
WINDPUMP_HUB = (0.8, 7.42, 0.0)
SHIP_FUNNEL = (0.0, 11.8, -15.3)


def facing(points, normal):
    """Single-sided polygon wound so that it faces ``normal`` (door flaps, stripes, sign faces)."""
    a, b, d = Vector(points[0]), Vector(points[1]), Vector(points[2])
    order = tuple(range(len(points)))
    if (b - a).cross(d - a).dot(Vector(normal)) < 0.0:
        order = tuple(reversed(order))
    return [tuple(p) for p in points], [order]


def alpine_campfire(p):
    """Alpine: a mountain camp: ridge tent, stone-ringed fire with glowing flames, two log benches, a kettle on a tripod and a lantern."""
    STONE, STONE_L, WOOD, WOOD_D, ASH = "#6f7890", "#8d96ad", "#7a4e30", "#5c3820", "#33261f"
    TENT, IRON = "#e8672c", "#2f3440"
    fx, tx = 1.8, -2.5   # fire and tent centres; the tent behind the fire balances the footprint
    for k in range(9):
        a = math.tau * k / 9.0
        p.add(c.lump(0.36, 0.27, 0.3, ("camp-stone", k), 6, 3, 0.2, flat_bottom=True), xf((fx + math.cos(a) * 1.05, 0.14, math.sin(a) * 1.05), (0, math.degrees(a) * 1.7, 0)), STONE_L if k % 3 == 0 else STONE, grad=0.4)
    p.add(cylinder(0.86, 0.86, 0.1, 10), xf((fx, 0.05, 0.0)), ASH, grad=0.0, jitter=0.0)
    for a in (25.0, 145.0, 265.0):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        p.add(strut((fx + ca * 0.7, 0.1, sa * 0.7), (fx - ca * 0.2, 0.72, -sa * 0.2), 0.11, 6), None, WOOD_D, grad=0.3)
    p.add_flat(revolve([(0.0, 0.0), (0.44, 0.0), (0.17, 0.55), (0.0, 1.05)], 6), xf((fx, 0.16, 0.0)), "#ffffff", "glow_warm")
    p.add_flat(revolve([(0.0, 0.0), (0.26, 0.0), (0.0, 0.7)], 5), xf((fx + 0.24, 0.18, -0.2), (0, 0, -9)), "#ffffff", "glow_warm")
    p.add_flat(revolve([(0.0, 0.0), (0.22, 0.0), (0.0, 0.58)], 5), xf((fx - 0.22, 0.18, 0.22), (0, 0, 8)), "#ffffff", "glow_warm")
    # kettle on a tripod above the flames
    for k in range(3):
        a = math.tau * k / 3.0 + 0.4
        p.add(strut((fx + math.cos(a) * 1.5, 0.0, math.sin(a) * 1.5), (fx, 2.3, 0.0), 0.04, 4), None, IRON, grad=0.2)
    p.add(strut((fx, 2.3, 0.0), (fx, 1.72, 0.0), 0.02, 4), None, IRON, grad=0.0)
    p.add(revolve([(0.0, 0.0), (0.2, 0.0), (0.31, 0.17), (0.25, 0.4), (0.0, 0.45)], 8), xf((fx, 1.27, 0.0)), IRON, grad=0.3)
    p.add(strut((fx + 0.24, 1.5, 0.0), (fx + 0.47, 1.66, 0.0), 0.04, 5), None, IRON, grad=0.0)
    # log benches around the fire, cut ends lighter
    for a in (62.0, 298.0):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        pos = (fx + ca * 2.35, 0.27, sa * 2.35)
        p.add(cylinder_z(0.27, 0.27, 2.1, 7), xf(pos, (0, -a, 0)), WOOD, grad=0.35)
        p.add(cylinder_z(0.19, 0.19, 2.14, 7), xf(pos, (0, -a, 0)), "#c79a62", grad=0.0, jitter=0.0)
    # ridge tent with its door toward the fire, backpack and bedroll beside it
    p.add(extrude_z([(-1.45, 0.0), (1.45, 0.0), (0.0, 1.9)], -1.55, 1.55), xf((tx, 0.0, 0.0), (0, 90, 0)), TENT, grad=0.45)
    p.add(facing([(tx + 1.57, 0.0, 0.55), (tx + 1.57, 0.0, -0.55), (tx + 1.57, 1.35, 0.0)], (1, 0, 0)), None, "#2a1d18", grad=0.0, jitter=0.0)
    p.add(strut((tx + 1.55, 1.9, 0.0), (tx + 2.15, 0.0, 0.0), 0.025, 4), None, "#e8e2d0", grad=0.0)
    p.add(box(0.55, 0.62, 0.42, 0.06, 1), xf((tx + 1.2, 0.31, -1.95), (0, 20, 0)), "#3f7fd0", grad=0.3)
    p.add(cylinder_x(0.16, 0.16, 0.7, 6), xf((tx + 1.2, 0.74, -1.95), (0, 20, 0)), "#e8262d", grad=0.1)
    # lantern on a pole beside the fire, clear of the road sight line and of the bench
    p.add(strut((0.6, 0.0, 1.9), (0.6, 2.0, 1.9), 0.05, 5), None, WOOD_D, grad=0.3)
    p.add(strut((0.6, 1.95, 1.9), (0.6, 1.95, 1.4), 0.035, 4), None, WOOD_D, grad=0.0)
    p.add_flat(sphere(0.17, 6, 3), xf((0.6, 1.74, 1.4)), "#ffffff", "glow_warm")
    return p


def alpine_signpost(p):
    """Alpine: a timber trail signpost with four painted arrow boards, a yellow hiking shield and a little roof cap."""
    WOOD, WOOD_D = "#7a4a30", "#5c3820"
    p.add(cylinder(0.11, 0.09, 3.6, 6), xf((0.0, 1.8, 0.0)), WOOD, grad=0.45)
    p.add(c.lump(0.5, 0.3, 0.45, "signpost-foot", 6, 3, 0.2, flat_bottom=True), xf((0.0, 0.14, 0.0)), "#8d96ad", grad=0.4)
    for y, yaw, col, length in ((3.3, 0.0, "#ffd23c", 1.55), (2.82, 180.0, "#e8262d", 1.4), (2.34, 90.0, "#2f88f0", 1.3), (1.86, -90.0, "#fff9ee", 1.2)):
        poly = [(-0.12, -0.22), (length - 0.34, -0.22), (length, 0.0), (length - 0.34, 0.22), (-0.12, 0.22)]
        p.add(prism(poly, -0.04, 0.04), xf((0.0, y, 0.0), (0, yaw, 0)), col, grad=0.0, jitter=0.0)
    p.add(box(0.5, 0.42, 0.06), xf((0.0, 3.78, 0.13)), "#ffd23c", grad=0.0, jitter=0.0)
    p.add(box(0.5, 0.42, 0.06), xf((0.0, 3.78, -0.13)), "#ffd23c", grad=0.0, jitter=0.0)
    p.add(revolve([(0.0, 0.0), (0.26, 0.0), (0.0, 0.28)], 4), xf((0.0, 4.0, 0.0), (0, 45, 0)), WOOD_D, grad=0.2)
    return p


def desert_noria(p):
    """Desert: an oasis water wheel on twin timber frames, with a feed trough on stilts, a falling stream and a stone basin."""
    WOOD, WOOD_D, STONE, WATER = "#8a5a36", "#6e472b", "#c9a27a", "#5fc7ff"
    hz = NORIA_HUB[2]
    for sx in (-1.05, 1.05):
        for sz in (-1.6, 1.6):
            p.add(strut((sx, 0.0, hz + sz), (sx, 3.7, hz), 0.14, 6), None, WOOD, grad=0.4)
        p.add(strut((sx, 1.3, hz - 0.95), (sx, 1.3, hz + 0.95), 0.1, 5), None, WOOD_D, grad=0.1)
        p.add(box(0.5, 0.32, 0.5), xf((sx, 3.7, hz)), WOOD_D, grad=0.0)
    p.add(strut((-1.05, 3.7, hz), (1.05, 3.7, hz), 0.13, 6), None, WOOD_D, grad=0.1)
    # feed trough beside the wheel top, sloping toward the basin
    p.add(box(0.85, 0.22, 3.6), xf((0.95, 6.85, hz - 2.8), (4.4, 0, 0)), WOOD, grad=0.2)
    p.add(box(0.6, 0.08, 3.4), xf((0.95, 6.99, hz - 2.8), (4.4, 0, 0)), WATER, grad=0.0, jitter=0.0)
    for z, top in ((hz - 4.2, 7.0), (hz - 2.2, 6.72)):
        p.add(box(0.2, top, 0.2), xf((0.95, top / 2.0, z)), WOOD_D, grad=0.4)
    p.add(strut((0.95, 0.5, hz - 4.2), (0.95, 6.2, hz - 2.2), 0.07, 4), None, WOOD, grad=0.2)
    p.add(strut((0.95, 0.5, hz - 2.2), (0.95, 6.2, hz - 4.2), 0.07, 4), None, WOOD, grad=0.2)
    p.add(strut((0.95, 6.6, hz - 1.05), (0.95, 0.55, hz - 1.0), 0.08, 5), None, WATER, grad=0.0, jitter=0.0)
    p.add(box(1.3, 0.6, 2.0, 0.05, 1), xf((0.95, 0.3, hz - 0.6)), STONE, grad=0.3)
    p.add(box(1.02, 0.06, 1.72), xf((0.95, 0.6, hz - 0.6)), WATER, grad=0.0, jitter=0.0)
    return p


def noria_rotor(p):
    """The wheel of the noria around the origin, in the YZ plane (axle along X): two rims, six spokes, twelve paddles."""
    WOOD, WOOD_D = "#9a6a42", "#6e472b"
    R = 2.9
    for x in (-0.3, 0.3):
        p.add(transform(torus(R, 0.09, 16, 4), xf((x, 0.0, 0.0), (0, 0, 90))), None, WOOD, grad=0.0, jitter=0.0)
    for k in range(6):
        a = math.tau * k / 6.0
        p.add(strut((0.0, 0.0, 0.0), (0.0, R * math.cos(a), R * math.sin(a)), 0.08, 5), None, WOOD_D, grad=0.1)
    for k in range(12):
        a = 30.0 * k
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        p.add(box(0.62, 0.12, 0.5), xf((0.0, 0.0, 0.0), (a, 0, 0)) @ xf((0.0, R - 0.05, 0.0), (0, 0, 25)), WOOD if k % 2 else WOOD_D, grad=0.0)
        p.add(strut((-0.3, R * ca, R * sa), (0.3, R * ca, R * sa), 0.05, 4), None, WOOD_D, grad=0.0)
    p.add(cylinder_x(0.34, 0.34, 0.95, 8), None, WOOD_D, grad=0.2)
    return p


def desert_market_stall(p):
    """Desert: a souk stall with a striped awning, a counter with fruit crates, clay jars, a hanging lantern, a rug and a basket."""
    WOOD, WOOD_D, CLAY = "#8a5a36", "#6e472b", "#c9713f"
    RED, CREAM = "#d8402e", "#fff1d8"
    for sx, h in ((-1.5, 2.95), (1.5, 2.5)):
        for sz in (-1.25, 1.25):
            p.add(box(0.16, h, 0.16), xf((sx, h / 2.0, sz)), WOOD, grad=0.4)
    for k in range(5):
        z = -1.0 + k * 0.5
        p.add(box(3.5, 0.07, 0.5), xf((0.0, 2.72, z), (0, 0, -8.5)), RED if k % 2 == 0 else CREAM, grad=0.0, jitter=0.0)
        p.add(box(0.05, 0.26, 0.5), xf((1.72, 2.33, z)), RED if k % 2 == 0 else CREAM, grad=0.0, jitter=0.0)
    p.add(box(0.9, 0.85, 2.3), xf((1.0, 0.425, 0.0)), WOOD_D, grad=0.3)
    p.add(box(1.05, 0.08, 2.4), xf((1.0, 0.89, 0.0)), WOOD, grad=0.0)
    for i, (z, col) in enumerate(((-0.75, "#ff9a2e"), (0.0, "#e8262d"), (0.75, "#7dc242"))):
        p.add(box(0.75, 0.3, 0.68), xf((1.0, 1.08, z)), "#c79a62", grad=0.2)
        for dx, dz in ((-0.17, -0.15), (0.17, -0.15), (0.0, 0.0), (-0.17, 0.17), (0.17, 0.17)):
            p.add(sphere(0.14, 5, 3), xf((1.0 + dx, 1.3, z + dz)), col, grad=0.0, jitter=0.0)
    jar = [(0.0, 0.0), (0.22, 0.0), (0.4, 0.35), (0.34, 0.7), (0.2, 0.85), (0.26, 0.95), (0.0, 0.95)]
    for i, (x, z, s, col) in enumerate(((-1.1, -0.85, 1.0, CLAY), (-1.15, 0.0, 1.25, "#b85c38"), (-1.05, 0.85, 0.85, "#e0a060"))):
        p.add(revolve(jar, 8), xf((x, 0.0, z), None, s), col, grad=0.35)
    p.add(box(2.2, 0.04, 2.0), xf((-0.1, 0.02, 0.0)), "#8a2f5a", grad=0.0, jitter=0.0)
    p.add(strut((1.5, 2.42, 0.9), (1.5, 2.08, 0.9), 0.02, 4), None, "#3a3f4a", grad=0.0)
    p.add_flat(sphere(0.16, 6, 3), xf((1.5, 1.96, 0.9)), "#ffffff", "glow_warm")
    p.add(cylinder(0.3, 0.36, 0.32, 8), xf((1.85, 0.16, -1.2)), "#c79a62", grad=0.3)
    return p


def harbour_cargo_ship(p):
    """Harbour: a container ship lying parallel to the road: two-tone hull, stacked boxes, a bridge tower, a funnel and mast lights."""
    HULL, HULL_D, DECK, WHITE = "#1f3558", "#8a2f2a", "#39414f", "#e9edf3"
    BOX_COLS = ["#d8402e", "#2f6fd6", "#f2b72d", "#1fa890", "#ff7a2e", "#e9edf3"]

    def hull_colour(x, y, z):
        if y < 1.9:
            return HULL_D
        return "#f2f4f8" if y < 2.3 else HULL

    stations = ((-17.0, 2.6, 5.5), (-15.0, 3.3, 5.25), (-9.0, 3.5, 5.0), (6.0, 3.5, 5.0), (12.0, 2.5, 5.3), (16.0, 0.9, 5.8), (17.4, 0.2, 6.1))
    p.add(loft([[(-hw, top, z), (-hw * 0.96, 2.2, z), (-hw * 0.6, 0.0, z), (hw * 0.6, 0.0, z), (hw * 0.96, 2.2, z), (hw, top, z)] for z, hw, top in stations]), None, hull_colour, grad=0.2)
    p.add(loft([[(-hw * 0.97, top + 0.1, z), (hw * 0.97, top + 0.1, z), (hw * 0.97, top - 0.05, z), (-hw * 0.97, top - 0.05, z)] for z, hw, top in stations]), None, DECK, grad=0.0, jitter=0.0)
    # accommodation block, bridge with a lit window band, funnel and radar mast
    p.add(box(6.0, 3.3, 5.2, 0.15, 1), xf((0.0, 6.75, -12.9)), WHITE, grad=0.3)
    p.add(box(6.8, 1.5, 3.4, 0.1, 1), xf((0.0, 9.15, -12.2)), WHITE, grad=0.2)
    p.add_flat(box(6.86, 0.55, 3.46), xf((0.0, 9.3, -12.2)), "#ffffff", "glow_warm")
    p.add(box(7.0, 0.18, 3.8), xf((0.0, 9.99, -12.2)), "#c9d3e3", grad=0.0)
    for z in (-14.2, -13.2, -12.2, -11.2):
        for sx in (-1, 1):
            p.add_flat(box(0.08, 0.45, 0.5), xf((sx * 3.02, 7.2, z)), "#ffffff", "glow_warm")
    p.add(cylinder(0.95, 0.8, 3.4, 8), xf((0.0, 10.1, SHIP_FUNNEL[2])), HULL_D, grad=0.3)
    p.add(cylinder(0.83, 0.83, 0.45, 8), xf((0.0, 11.3, SHIP_FUNNEL[2])), "#f2f4f8", grad=0.0, jitter=0.0)
    p.add(cylinder(0.09, 0.07, 3.0, 5), xf((0.0, 11.6, -12.2)), "#c9d3e3", grad=0.2)
    p.add(box(1.7, 0.12, 0.3), xf((0.0, 12.3, -12.2)), "#c9d3e3", grad=0.0)
    p.add_flat(sphere(0.22, 6, 3), xf((0.0, 13.2, -12.2)), "#ffffff", "glow_pink")
    # foremast with a green light, lifeboats on both sides
    p.add(cylinder(0.08, 0.06, 4.2, 5), xf((0.0, 8.2, 13.2)), "#c9d3e3", grad=0.2)
    p.add_flat(sphere(0.2, 6, 3), xf((0.0, 10.4, 13.2)), "#ffffff", "glow_green")
    for sx in (-1, 1):
        p.add(revolve([(0.0, -1.25), (0.45, -0.9), (0.5, 0.0), (0.45, 0.9), (0.0, 1.25)], 6), xf((sx * 3.35, 7.0, -12.9), (90, 0, 0)), "#ff7a2e", grad=0.2)
    # container stacks: five bays, three rows, one to three boxes high
    for b, row in enumerate(((2, 3, 2), (3, 2, 3), (2, 2, 3), (3, 3, 2), (2, 3, 1))):
        for r, count in enumerate(row):
            for k in range(count):
                p.add(box(2.05, 1.3, 2.9), xf(((r - 1) * 2.15, 5.75 + k * 1.32, -7.7 + b * 3.05)), BOX_COLS[(b * 3 + r * 2 + k * 5) % len(BOX_COLS)], grad=0.3)
    return p


def harbour_crate_pile(p):
    """Harbour: a pallet of slatted crates, a tarp-covered stack, an oil drum, a rope coil and a mooring bollard."""
    WOOD, WOOD_L, WOOD_D, IRON = "#a8743a", "#c79a62", "#7a4e2d", "#3a4156"
    p.add(box(2.3, 0.14, 1.7), xf((0.0, 0.07, 0.0)), WOOD_D, grad=0.0)
    for x in (-0.9, 0.0, 0.9):
        p.add(box(0.22, 0.14, 1.7), xf((x, 0.21, 0.0)), WOOD_D, grad=0.0)

    def crate(x, y, z, yaw, size=0.95):
        m = xf((x, y + size / 2.0, z), (0, yaw, 0))
        p.add(box(size, size, size, 0.03, 1), m, WOOD, grad=0.3)
        for sy in (-0.28, 0.28):
            p.add(box(size + 0.04, 0.12, size + 0.04), m @ xf((0.0, sy * size, 0.0)), WOOD_L, grad=0.0, jitter=0.0)

    crate(-0.6, 0.28, -0.35, 4.0)
    crate(0.5, 0.28, -0.3, -6.0)
    crate(-0.08, 1.23, -0.32, 9.0)
    crate(0.62, 0.28, 0.42, -3.0, 0.7)
    p.add(c.lump(0.95, 0.8, 0.8, "crate-tarp", 7, 4, 0.12, flat_bottom=True), xf((1.6, 0.44, 0.3)), "#2f6f8f", grad=0.35)
    p.add(torus(0.9, 0.04, 8, 4, y=0.5), xf((1.6, 0.0, 0.3)), "#e8dcc0", grad=0.0)
    p.add(cylinder(0.36, 0.36, 1.0, 8, chamfer=0.04), xf((-1.75, 0.5, 0.45)), "#2f6fd6", grad=0.3)
    for y in (0.3, 0.7):
        p.add(cylinder(0.375, 0.375, 0.06, 8), xf((-1.75, y, 0.45)), IRON, grad=0.0, jitter=0.0)
    p.add(torus(0.32, 0.09, 8, 4, y=0.09), xf((-1.7, 0.0, -0.55)), "#d8c9a0", grad=0.2)
    p.add(cylinder(0.22, 0.26, 0.6, 8), xf((0.3, 0.3, 1.5)), IRON, grad=0.3)
    p.add(cylinder(0.34, 0.34, 0.14, 8), xf((0.3, 0.67, 1.5)), "#ffd21f", grad=0.0, jitter=0.0)
    return p


def salt_windpump(p):
    """Salt flats: a three-leg wind pump with a tail vane, a pump rod, a spout and a briny trough on a salt-crusted pad."""
    WHITE, STEEL, BLUE, DARK, BRINE = "#f4f2ff", "#b8bfce", "#2f7fd8", "#3a4156", "#5fc7ff"
    p.add(cylinder(2.0, 2.2, 0.34, 8), xf((0.0, 0.17, 0.0)), "#e4e6f4", grad=0.3)
    for k in range(5):
        a = math.tau * k / 5.0 + 0.3
        p.add(c.lump(0.5, 0.3, 0.45, ("pump-salt", k), 6, 3, 0.2, flat_bottom=True), xf((math.cos(a) * 2.05, 0.16, math.sin(a) * 2.05)), WHITE, grad=0.3)
    half = lambda y: 1.45 - 1.2 * (y - 0.3) / 6.7
    for k in range(3):
        a = math.tau * k / 3.0 + math.pi / 2.0
        p.add(strut((math.cos(a) * 1.45, 0.3, math.sin(a) * 1.45), (math.cos(a) * 0.25, 7.0, math.sin(a) * 0.25), 0.12, 6), None, STEEL, grad=0.4)
    for y in (2.7, 4.9):
        p.add(torus(half(y), 0.06, 12, 4, y=y), None, BLUE, grad=0.0)
    p.add(box(1.0, 0.12, 1.0), xf((0.0, 7.06, 0.0)), DARK, grad=0.2)
    p.add(box(0.8, 0.6, 0.6, 0.05, 1), xf((0.0, 7.42, 0.0)), BLUE, grad=0.2)
    p.add(strut((-0.4, 7.42, 0.0), (-2.3, 7.42, 0.0), 0.06, 5), None, STEEL, grad=0.1)
    p.add(box(1.1, 0.95, 0.05), xf((-2.6, 7.42, 0.0)), WHITE, grad=0.0, jitter=0.0)
    p.add(box(1.1, 0.2, 0.06), xf((-2.6, 7.42, 0.0)), BLUE, grad=0.0, jitter=0.0)
    p.add(strut((0.0, 7.0, 0.0), (0.0, 1.0, 0.0), 0.05, 4), None, STEEL, grad=0.2)
    p.add(strut((0.0, 1.0, 0.0), (0.0, 0.95, 1.9), 0.07, 5), None, DARK, grad=0.1)
    p.add(strut((0.0, 0.95, 1.9), (0.0, 0.62, 1.95), 0.06, 5), None, BRINE, grad=0.0, jitter=0.0)
    p.add(box(2.2, 0.5, 1.0, 0.05, 1), xf((0.0, 0.25, 2.3)), "#8d96ad", grad=0.3)
    p.add(box(1.9, 0.06, 0.72), xf((0.0, 0.49, 2.3)), BRINE, grad=0.0, jitter=0.0)
    return p


def windpump_rotor(p):
    """Twelve twisted blades and a rim ring around the origin, in the YZ plane (axle along X)."""
    WHITE, BLUE = "#f4f2ff", "#2f7fd8"
    for k in range(12):
        p.add(box(0.05, 1.15, 0.5), xf((0.0, 0.0, 0.0), (30.0 * k, 0, 0)) @ xf((0.0, 1.05, 0.0), (0, 22, 0)), WHITE if k % 2 else BLUE, grad=0.0, jitter=0.0)
    p.add(transform(torus(1.5, 0.04, 16, 4), xf(rot=(0, 0, 90))), None, "#b8bfce", grad=0.0, jitter=0.0)
    p.add(cylinder_x(0.22, 0.22, 0.5, 8), None, "#3a4156", grad=0.2)
    return p


def salt_bag_stack(p):
    """Salt flats: a pallet of salt sacks, a heaped salt pile, a shovel and a bucket."""
    WHITE, SACK, SACK_D = "#f4f2ff", "#e9e2d0", "#cfc4a8"
    p.add(box(2.1, 0.14, 1.5), xf((0.0, 0.07, 0.0)), "#8a5a36", grad=0.0)
    for row, (y, n, off) in enumerate(((0.14, 3, 0.0), (0.5, 3, 0.0), (0.86, 2, 0.25))):
        for k in range(n):
            p.add(box(0.66, 0.34, 1.2, 0.1, 1), xf(((k - (n - 1) / 2.0) * 0.68 + off, y + 0.17, 0.0), (0, (k - 1) * 3.0 + row * 2.0, 0)), SACK if (k + row) % 2 else SACK_D, grad=0.25)
    p.add(c.lump(1.0, 0.55, 0.85, "bag-pile", 7, 4, 0.16, flat_bottom=True), xf((1.45, 0.3, 0.2)), WHITE, grad=0.3)
    p.add(strut((1.2, 0.05, -0.75), (1.7, 1.3, -0.35), 0.035, 5), None, "#8a5a36", grad=0.2)
    p.add(box(0.3, 0.4, 0.05), xf((1.16, 0.16, -0.78), (0, 35, -18)), "#b8bfce", grad=0.1)
    p.add(cylinder(0.2, 0.16, 0.34, 8), xf((-1.7, 0.17, 0.3)), "#2f7fd8", grad=0.3)
    return p
