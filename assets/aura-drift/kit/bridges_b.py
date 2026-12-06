"""Aura Drift bridges B: the spanning structures of the forest, industry, glacier and metro kits (MIT, AuraGo contributors).

Each builder fills the scenery ``Piece`` it is given and uses only the materials common to the
scenery kits (``prop`` and the ``glow_*`` tubes). Frame and clearances come from ``bridge_parts``;
call ``piece.bake()`` before exporting.
"""

from . import bridge_parts as b
from .shapes import box, cylinder, cylinder_z, sphere, strut, xf


def forest_bridge(p):
    """Forest: a log trestle bridge with a plank deck, mossy beams, lanterns and a roofed gate at each end."""
    LOG, LOG_D, PLANK, MOSS = "#7a4e2d", "#5c3820", "#a8743a", "#4f8a3c"
    for sign in (-1, 1):
        zc = sign * (b.HALF + b.PIER / 2.0)
        for x in (-2.6, 0.0, 2.6):
            for dz in (-1.6, 1.6):
                p.add(cylinder(0.85, 0.72, b.CLEAR, 7), xf((x, b.CLEAR / 2.0, zc + dz)), LOG, grad=0.45)
        for y in (3.4, 7.0, 10.6):
            for dz in (-1.6, 1.6):
                p.add(box(6.6, 0.5, 0.6), xf((0, y, zc + dz)), LOG_D, grad=0.2)
            for x in (-2.6, 2.6):
                p.add(box(0.5, 0.45, 4.4), xf((x, y + 0.3, zc)), LOG_D, grad=0.2)
        p.add(strut((-2.6, 0.6, zc - 1.6), (0.0, 3.4, zc - 1.6), 0.2, 4), None, LOG_D, grad=0.2)
        p.add(strut((2.6, 0.6, zc + 1.6), (0.0, 3.4, zc + 1.6), 0.2, 4), None, LOG_D, grad=0.2)
        p.add(strut((0.0, 3.9, zc - 1.6), (2.6, 7.0, zc - 1.6), 0.2, 4), None, LOG_D, grad=0.2)
        p.add(strut((-2.6, 3.9, zc + 1.6), (0.0, 7.0, zc + 1.6), 0.2, 4), None, LOG_D, grad=0.2)
        p.add(box(3.2, 0.25, 1.0), xf((1.2, 7.55, zc - 1.6)), MOSS, grad=0.2)
    b.deck(p, PLANK, depth=7.6, over=0.8, thick=0.8)
    y = b.CLEAR + 0.8
    for x in (-3.5, 3.5):
        b.railing(p, x, y, -b.END - 0.6, b.END + 0.6, LOG_D, post=1.3, gap=3.0, r=0.11)
        for z in (-b.END * 0.6, 0.0, b.END * 0.6):
            p.add(strut((x, y + 1.3, z), (x, y + 1.6, z), 0.06, 4), None, LOG_D, grad=0.0)
            b.lamp(p, (x, y + 1.75, z))
    for sign in (-1, 1):
        z = sign * (b.END + 0.2)
        for x in (-3.3, 3.3):
            p.add(cylinder(0.32, 0.28, 4.6, 6), xf((x, y + 2.3, z)), LOG, grad=0.4)
        p.add(box(8.4, 0.5, 0.7), xf((0, y + 4.7, z)), LOG_D, grad=0.2)
        for sx in (-1, 1):
            p.add(box(4.8, 0.26, 2.2, 0.04, 1), xf((sx * 1.95, y + 5.6, z), (0, 0, -sx * 26.0)), "#3f6b4a", grad=0.35)
        p.add(box(0.4, 0.3, 2.4), xf((0, y + 6.6, z)), LOG_D, grad=0.2)
    return p


def pipe_bridge(p):
    """Industrial zone: a steel pipe rack with three coloured pipes, a catwalk and hazard-striped footings."""
    STEEL, STEEL_D, HAZ, CONC = "#5d6b80", "#3f4a5c", "#ffd21f", "#7c8494"
    for sign in (-1, 1):
        zc = sign * (b.HALF + b.PIER / 2.0)
        p.add(b.block(-3.6, 3.6, zc - 2.5, zc + 2.5, 0.0, 0.8), None, CONC, grad=0.3)
        p.add(box(7.3, 0.34, 5.1), xf((0, 0.5, zc)), HAZ, grad=0.0)
        p.add(box(7.3, 0.2, 5.1), xf((0, 1.05, zc)), STEEL_D, grad=0.0)
        for x in (-2.9, 2.9):
            for dz in (-1.9, 1.9):
                p.add(box(0.55, b.CLEAR - 0.8, 0.55), xf((x, 0.8 + (b.CLEAR - 0.8) / 2.0, zc + dz)), STEEL, grad=0.4)
        for y in (4.6, 9.0):
            b.brace_ring(p, y, 2.9, zc, 1.9, STEEL_D, 0.12)
            p.add(strut((-2.9, y, zc - 1.9), (2.9, y, zc + 1.9), 0.1, 4), None, STEEL_D, grad=0.0)
            p.add(strut((-2.9, y, zc + 1.9), (2.9, y, zc - 1.9), 0.1, 4), None, STEEL_D, grad=0.0)
        b.brace_ring(p, b.CLEAR - 0.3, 2.9, zc, 1.9, STEEL, 0.16)
    b.deck(p, STEEL_D, depth=7.4, over=3.0, thick=0.6)
    y = b.CLEAR + 0.6
    for x in (-3.3, 3.3):
        b.truss(p, x, y, y + 2.8, -b.END - 3.0, b.END + 3.0, 12, STEEL, r=0.17)
    for x, col, r in ((-1.9, "#d8402e", 0.62), (0.0, "#ffd21f", 0.48), (1.9, "#3f8fe0", 0.62)):
        p.add(cylinder_z(r, r, 2 * b.END + 6.4, 8), xf((x, y + r + 0.2, 0)), col, grad=0.15)
        for k in range(7):
            p.add(cylinder_z(r + 0.13, r + 0.13, 0.28, 8), xf((x, y + r + 0.2, -b.END - 3.0 + k * (2 * b.END + 6.0) / 6.0)), STEEL_D, grad=0.0)
        for sign in (-1, 1):
            p.add(cylinder(r, r, y + r + 0.2, 8), xf((x, (y + r + 0.2) / 2.0, sign * (b.END + 3.2))), col, grad=0.3)
            p.add(sphere(r * 1.02, 8, 4), xf((x, y + r + 0.2, sign * (b.END + 3.2))), col, grad=0.0)
    b.railing(p, -3.3, y, -b.END - 3.0, b.END + 3.0, HAZ, post=1.1, gap=3.2)
    for x in (-3.0, 3.0):
        for z in (-b.HALF * 0.5, b.HALF * 0.5):
            b.lamp(p, (x, b.CLEAR - 0.45, z), "glow_warm", 0.26)
    return p


def glacier_bridge(p):
    """Glacier: an orange research gantry with a snow-covered deck, an instrument cabin and a red beacon."""
    ORANGE, STEEL, SNOW, DARK = "#ff7a1a", "#8fa0b8", "#f2f7ff", "#2f3a4f"
    for sign in (-1, 1):
        zc = sign * (b.HALF + b.PIER / 2.0)
        p.add(b.block(-3.4, 3.4, zc - 2.6, zc + 2.6, 0.0, 0.7), None, DARK, grad=0.3)
        for x in (-2.4, 2.4):
            p.add(strut((x * 1.2, 0.7, zc), (x, b.CLEAR, zc), 0.46, 6), None, ORANGE, grad=0.4)
        for y in (4.6, 9.0):
            p.add(strut((-2.6, y, zc), (2.6, y, zc), 0.18, 4), None, STEEL, grad=0.0)
        p.add(strut((-2.6, 4.6, zc), (2.5, 9.0, zc), 0.14, 4), None, STEEL, grad=0.0)
        p.add(strut((2.6, 4.6, zc), (-2.5, 9.0, zc), 0.14, 4), None, STEEL, grad=0.0)
        p.add(strut((-2.9, 0.7, zc), (2.5, 4.6, zc), 0.14, 4), None, STEEL, grad=0.0)
        p.add(strut((2.9, 0.7, zc), (-2.5, 4.6, zc), 0.14, 4), None, STEEL, grad=0.0)
        p.add(box(1.6, 0.3, 1.2), xf((0, 9.2, zc)), SNOW, grad=0.1, jitter=0.0)
    p.add(b.block(-3.0, 3.0, -b.END - 1.5, b.END + 1.5, b.CLEAR, b.CLEAR + 0.6), None, STEEL, grad=0.2)
    p.add(box(5.2, 0.3, 2 * b.END + 2.2), xf((0, b.CLEAR + 0.75, 0)), SNOW, grad=0.1, jitter=0.0)
    y = b.CLEAR + 0.6
    for x in (-2.8, 2.8):
        b.truss(p, x, y, y + 2.6, -b.END - 1.5, b.END + 1.5, 12, ORANGE, r=0.15)
    p.add(box(3.2, 2.3, 3.6, 0.1, 1), xf((0, y + 1.15, b.END - 3.0)), DARK, grad=0.3)
    p.add(box(3.6, 0.28, 4.0), xf((0, y + 2.44, b.END - 3.0)), SNOW, grad=0.1, jitter=0.0)
    for x in (-1.63, 1.63):
        p.add_flat(box(0.08, 0.8, 1.8), xf((x, y + 1.4, b.END - 3.0)), "#ffffff", "glow_cyan")
    p.add(cylinder(0.07, 0.07, 2.4, 5), xf((0, y + 3.8, -b.END + 1.0)), STEEL, grad=0.0)
    b.lamp(p, (0, y + 5.2, -b.END + 1.0), "glow_red", 0.3)
    for z in (-b.END - 1.5, b.END + 1.5):
        for x in (-2.8, 2.8):
            b.lamp(p, (x, y + 2.9, z), "glow_red", 0.2)
    return p


def metro_viaduct(p):
    """Big city: an elevated railway with a lit two-car train; neon strips run under the parapet."""
    CONC, CONC_D, STEEL, SLEEPER = "#7c8494", "#5f6676", "#3a4156", "#4a3b32"
    b.piers(p, CONC, depth=6.0, plinth=CONC_D, cap=CONC_D, courses=2, course=CONC_D)
    b.deck(p, CONC, depth=7.6, over=2.0)
    y = b.TOP
    for x in (-3.6, 3.6):
        p.add(box(0.4, 1.0, 2 * b.END + 4.0), xf((x, y + 0.5, 0)), CONC_D, grad=0.2)
        p.add_flat(box(0.12, 0.18, 2 * b.END + 4.0), xf((x * 1.06, b.CLEAR + 0.45, 0)), "#ffffff", "glow_pink")
    for x in (-0.9, 0.9):
        p.add(box(0.16, 0.18, 2 * b.END + 4.0), xf((x, y + 0.2, 0)), STEEL, grad=0.0)
    for k in range(21):
        p.add(box(2.6, 0.12, 0.42), xf((0, y + 0.06, -b.END - 1.6 + k * (2 * b.END + 3.2) / 20.0)), SLEEPER, grad=0.0)
    for k, z in enumerate((-6.2, 6.2)):
        p.add(box(3.0, 3.0, 11.4, 0.3, 1), xf((0, y + 1.8, z)), "#e8ecf4" if k else "#d8402e", grad=0.25)
        p.add(box(3.06, 0.55, 11.46), xf((0, y + 0.5, z)), STEEL, grad=0.1)
        for w in range(5):
            p.add_flat(box(3.1, 0.9, 1.5), xf((0, y + 2.2, z - 4.2 + w * 2.1)), "#ffffff", "glow_warm")
        p.add_flat(box(3.12, 0.14, 11.5), xf((0, y + 3.05, z)), "#ffffff", "glow_cyan")
    for sign in (-1, 1):
        b.lamp(p, (0, y + 4.0, sign * (b.END + 0.6)), "glow_pink", 0.24)
    return p
