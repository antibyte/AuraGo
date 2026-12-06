"""Aura Drift roadside structures B: the tall scenery props of the forest, industry, glacier and metro kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given. They stand on y=0, are centred on their
footprint and face +X like every other scenery prop.
"""

import math

from .shapes import box, cylinder, cylinder_x, revolve, sphere, strut, torus, xf

SNOW = "#f2f7ff"
PARTY = ["#ff4d6d", "#ffd166", "#06d6a0", "#4cc9f0"]


def lattice(p, half0, half1, y0, y1, levels, colour, other, r=0.12, leg=0.2):
    """Four legs converging from half0 at y0 to half1 at y1, with rings and X bracing at ``levels``."""
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.add(strut((sx * half0, y0, sz * half0), (sx * half1, y1, sz * half1), leg, 6), None, colour, grad=0.4)
    half = lambda y: half0 + (half1 - half0) * (y - y0) / (y1 - y0)
    for i, y in enumerate(levels):
        h = half(y)
        for a, b in (((h, y, h), (h, y, -h)), ((h, y, -h), (-h, y, -h)), ((-h, y, -h), (-h, y, h)), ((-h, y, h), (h, y, h))):
            p.add(strut(a, b, r, 4), None, other if i % 2 else colour, grad=0.0)
    for ya, yb in zip(levels, levels[1:]):
        ha, hb = half(ya), half(yb)
        for s in (-1, 1):
            p.add(strut((s * ha, ya, ha), (s * hb, yb, -hb), r * 0.8, 4), None, colour, grad=0.1)
            p.add(strut((s * ha, ya, -ha), (s * hb, yb, hb), r * 0.8, 4), None, colour, grad=0.1)
            p.add(strut((ha, ya, s * ha), (-hb, yb, s * hb), r * 0.8, 4), None, colour, grad=0.1)
            p.add(strut((-ha, ya, s * ha), (hb, yb, s * hb), r * 0.8, 4), None, colour, grad=0.1)


def lookout_tower(p):
    """Forest: a wooden lookout tower with a roofed cabin, glowing windows, a ladder and a lantern."""
    WOOD, WOOD_D, ROOF = "#8a5a36", "#6e472b", "#3f6b4a"
    H = 11.0
    lattice(p, 2.6, 1.7, 0.0, H, [0.4, 3.8, 7.4, H], WOOD, WOOD_D, r=0.12, leg=0.24)
    p.add(box(4.8, 0.3, 4.8, 0.05, 1), xf((0, H + 0.15, 0)), WOOD, grad=0.2)
    p.add(box(3.4, 2.4, 3.4, 0.06, 1), xf((0, H + 1.5, 0)), WOOD, grad=0.3)
    for x, z, sx, sz in ((1.72, 0.0, 0.08, 1.8), (-1.72, 0.0, 0.08, 1.8), (0.0, 1.72, 1.8, 0.08), (0.0, -1.72, 1.8, 0.08)):
        p.add_flat(box(sx, 0.9, sz), xf((x, H + 1.7, z)), "#ffffff", "glow_warm")
    p.add(revolve([(0.0, 0.0), (3.3, 0.0), (0.0, 2.1)], 4), xf((0, H + 2.7, 0), (0, 45, 0)), ROOF, grad=0.35)
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.add(strut((sx * 2.2, H + 0.3, sz * 2.2), (sx * 2.2, H + 1.3, sz * 2.2), 0.08, 4), None, WOOD_D, grad=0.1)
    for s in (-1, 1):
        p.add(strut((s * 2.2, H + 1.3, 2.2), (s * 2.2, H + 1.3, -2.2), 0.08, 4), None, WOOD_D, grad=0.0)
        p.add(strut((2.2, H + 1.3, s * 2.2), (-2.2, H + 1.3, s * 2.2), 0.08, 4), None, WOOD_D, grad=0.0)
    for z in (-0.35, 0.35):
        p.add(strut((2.75, 0.0, z), (1.95, H, z), 0.07, 4), None, WOOD_D, grad=0.2)
    for k in range(12):
        y = 0.7 + k * 0.85
        x = 2.75 - 0.8 * y / H
        p.add(strut((x, y, -0.35), (x, y, 0.35), 0.05, 4), None, WOOD_D, grad=0.0)
    p.add_flat(sphere(0.24, 6, 3), xf((2.3, H + 2.3, 2.3)), "#ffffff", "glow_warm")
    return p


def gasometer(p):
    """Industrial zone: a gasometer with a domed tank inside a lattice frame, a ladder and a red beacon."""
    STEEL, STEEL_D, TANK = "#7c8aa0", "#4f5a6c", "#aeb9c9"
    R, H = 8.0, 11.0
    p.add(cylinder(R + 0.6, R + 0.6, 0.5, 12), xf((0, 0.25, 0)), STEEL_D, grad=0.3)
    p.add(cylinder(R, R, H, 12), xf((0, H / 2.0, 0)), TANK, grad=0.4)
    p.add(revolve([(0.0, 0.0), (R, 0.0), (R * 0.62, 1.3), (0.0, 1.8)], 12), xf((0, H, 0)), TANK, grad=0.2)
    for k in range(3):
        p.add(cylinder(R + 0.06, R + 0.06, 0.3, 12), xf((0, 2.8 + k * 2.8, 0)), STEEL, grad=0.0)
    for k in range(12):
        a = math.tau * k / 12
        x, z = math.cos(a) * (R + 0.8), math.sin(a) * (R + 0.8)
        p.add(box(0.4, H + 3.2, 0.4), xf((x, (H + 3.2) / 2.0, z), (0, -math.degrees(a), 0)), STEEL, grad=0.4)
        b = math.tau * (k + 1) / 12
        for y0, y1 in ((0.6, 5.2), (5.2, 9.8), (9.8, H + 3.0)):
            p.add(strut((x, y0, z), (math.cos(b) * (R + 0.8), y1, math.sin(b) * (R + 0.8)), 0.09, 4), None, STEEL_D, grad=0.0)
    for y in (5.2, 9.8, H + 3.0):
        p.add(torus(R + 0.8, 0.15, 12, 4, y=y), None, STEEL, grad=0.0)
    for z in (-0.3, 0.3):
        p.add(strut((R + 0.25, 0.5, z), (R + 0.25, H, z), 0.06, 4), None, STEEL_D, grad=0.1)
    for k in range(14):
        p.add(strut((R + 0.25, 0.9 + k * 0.72, -0.3), (R + 0.25, 0.9 + k * 0.72, 0.3), 0.045, 4), None, STEEL_D, grad=0.0)
    p.add(cylinder_x(0.5, 0.5, 2.6, 8), xf((R + 1.0, 1.6, 3.0)), "#d8402e", grad=0.2)
    p.add(cylinder(0.1, 0.1, 2.4, 5), xf((0, H + 3.0, 0)), STEEL, grad=0.0)
    p.add_flat(sphere(0.36, 6, 3), xf((0, H + 4.4, 0)), "#ffffff", "glow_red")
    return p


def radio_mast(p):
    """Glacier: a red-and-white radio mast with guy wires, two beacons and a snow-capped equipment hut."""
    STEEL, RED, HUT = "#e9eef6", "#e8262d", "#d8402e"
    H = 24.0
    lattice(p, 1.5, 0.35, 0.0, H, [0.3, 4.0, 8.0, 12.0, 16.0, 20.0, H], RED, STEEL, r=0.1, leg=0.14)
    p.add(box(3.6, 0.5, 3.6), xf((0, 0.25, 0)), "#5d6678", grad=0.3)
    for k in range(3):
        a = math.tau * k / 3 + 0.5
        p.add(strut((0, H * 0.74, 0), (math.cos(a) * 9.5, 0.0, math.sin(a) * 9.5), 0.05, 4), None, STEEL, grad=0.0)
    for y in (H * 0.5, H + 0.5):
        p.add_flat(sphere(0.36, 6, 3), xf((0, y, 0)), "#ffffff", "glow_red")
    for y, yaw in ((H * 0.62, 20.0), (H * 0.8, 200.0)):
        p.add(cylinder_x(0.9, 0.3, 0.5, 8), xf((0.9, y, 0), (0, yaw, 0)), STEEL, grad=0.2)
    p.add(box(3.4, 2.6, 2.8, 0.08, 1), xf((3.8, 1.3, 0.4)), HUT, grad=0.3)
    p.add(box(3.9, 0.34, 3.3), xf((3.8, 2.77, 0.4)), SNOW, grad=0.1, jitter=0.0)
    p.add_flat(box(0.1, 0.8, 1.2), xf((5.53, 1.5, 0.4)), "#ffffff", "glow_warm")
    p.add(cylinder_x(0.12, 0.12, 1.6, 5), xf((2.9, 0.6, 0.4)), STEEL, grad=0.0)
    return p


def ferris_wheel(p):
    """Big city: a Ferris wheel with twelve gondolas, a neon rim and a glowing hub."""
    STEEL, DARK = "#8a93a8", "#5a6072"
    R, CY = 9.5, 12.0
    for x in (-1.7, 1.7):
        for s in (-1, 1):
            p.add(strut((x, 0.0, s * 5.4), (x, CY, 0.0), 0.3, 6), None, STEEL, grad=0.4)
        p.add(strut((x, 4.4, -3.4), (x, 4.4, 3.4), 0.16, 4), None, DARK, grad=0.0)
    p.add(box(4.6, 0.5, 12.0), xf((0, 0.25, 0)), DARK, grad=0.3)
    p.add(cylinder_x(0.95, 0.95, 4.2, 8), xf((0, CY, 0)), DARK, grad=0.2)
    p.add_flat(cylinder_x(0.55, 0.55, 4.4, 8), xf((0, CY, 0)), "#ffffff", "glow_cyan")
    for x in (-1.2, 1.2):
        p.add(torus(R, 0.17, 16, 4), xf((x, CY, 0), (0, 0, 90)), STEEL, grad=0.0)
        p.add_flat(torus(R - 0.5, 0.09, 16, 4), xf((x * 1.12, CY, 0), (0, 0, 90)), "#ffffff", "glow_pink")
        for k in range(8):
            a = math.tau * k / 8
            p.add(strut((x, CY, 0.0), (x, CY + R * math.cos(a), R * math.sin(a)), 0.09, 4), None, STEEL, grad=0.0)
    for k in range(12):
        a = math.tau * k / 12
        y, z = CY + R * math.cos(a), R * math.sin(a)
        p.add(strut((-1.2, y, z), (1.2, y, z), 0.08, 4), None, DARK, grad=0.0)
        p.add(box(1.9, 1.5, 1.5, 0.12, 1), xf((0, y - 1.05, z)), PARTY[k % 4], grad=0.2)
        p.add_flat(box(1.94, 0.5, 1.54), xf((0, y - 0.8, z)), "#ffffff", "glow_warm")
    return p
