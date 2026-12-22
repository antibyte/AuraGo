"""Flat roof, slope, ridge and gable (MIT).

One pitch for all (0.5 m per metre): a slope climbs 1 m over its 2 m, the ridge
piece set on top of it closes two mirrored slopes, the gable closes the end.
Tiles end exactly on the X edges; only the ridge tiles and gutters lap into the
next piece, the low end nested inside the high end.
"""
from solids import box, tone
from modules_kit import (TRIM, SIDING, STONE, WOOD, WOOD_DARK, ROOF, ROOF_DARK, ZINC, IRON, GLASS,
                         cube, slab, turn)

SHADES = (1, .9, 1.07, .95, 1.03, .92, 1.05, .97)


def tiles(g, profile, rows, lip=None):
    """Courses of overlapping tiles. ``rows`` are (z low, z high) from the eave up,
    ``profile(z)`` is the underside of the roof. ``lip`` = (z, y low, y high)
    replaces the eave edge of the first course."""
    for r, (z0, z1) in enumerate(rows):
        high = profile(z1)
        end = z1 + (.0006 if z0 > z1 else -.0006) if abs(z1) < .999 else z1 - .0015
        outline = [(z0, profile(z0) + .07), (z0, profile(z0) + .15), (end, high + .11), (end, high + .07)]
        if lip and r == 0:
            side = 1 if z0 > 0 else -1
            outline[:2] = [(side * lip[0], lip[1]), (side * lip[0], lip[2])]
        if z1 >= .999:                        # the top course ends flush at full height
            outline[2:] = [(z1, high + .15), (z1, high + .07)]
        shift = .125 if r % 2 else 0
        for k in range(9 if shift else 8):
            a, b = -1 + .25 * k - shift, -1 + .25 * (k + 1) - shift
            a, b = max(a, -1), min(b, 1)
            paint = tone(ROOF, SHADES[(k + r * 3) % 8] if not shift else SHADES[(k % 8 + r * 3) % 8])
            slab(g, outline, a + (0 if a <= -1 else .005), b - (0 if b >= 1 else .005), paint, 'X')


def gutter(g, z, outward, y=0.0, low=-1.0, high=1.0, nested=False, depth=1.0):
    """Half round zinc gutter; its front lip is ``z + outward * .1``."""
    k = .93 if nested else 1.0
    section = [(0, .02), (.02, 0), (.078, 0), (.1, .022), (.1, .086), (.086, .086), (.082, .034),
               (.068, .016), (.03, .016), (.016, .034), (.014, .086), (0, .086)]
    outline = [(z + outward * (.05 + (n - .05) * k), y + (.043 + (h - .043) * k) * depth) for n, h in section]
    slab(g, outline, low, high, ZINC, 'X', 1)


def roof_slope(g):
    def under(z):
        return .5 * (z + 1)
    slab(g, [(-.93, under(-.93)), (.998, .999), (.998, 1.089), (-.93, under(-.93) + .09)], -.998, .998, WOOD, 'X')
    cube(g, -.997, .997, 0, .09, -.935, -.875, WOOD_DARK)
    gutter(g, -.9, -1)
    step = 1.92 / 6
    tiles(g, under, [(-.92 + step * i, -.92 + step * (i + 1)) for i in range(6)])
    for x in (-.75, -.25, .25, .75):
        slab(g, [(-.88, under(-.88) - .058), (.98, .932), (.98, 1.03), (-.88, under(-.88) + .04)],
             x - .045, x + .045, WOOD_DARK, 'X')
    for z in (-.45, .3):
        slab(g, [(z, under(z) - .035), (z + .11, under(z + .11) - .035), (z + .11, under(z + .11) + .012),
                 (z, under(z) + .012)], -.996, .996, WOOD, 'X')


def roof_ridge(g):
    def under(z):
        return .5 * (1 - abs(z))
    slab(g, [(-1, 0), (0, .5), (1, 0), (1, .085), (0, .585), (-1, .085)], -.998, .998, WOOD, 'X')
    # Rafters and purlins show from inside the attic.
    for x in (-.75, -.25, .25, .75):
        slab(g, [(-.9, .006), (0, .456), (.9, .006), (.9, .08), (0, .53), (-.9, .08)],
             x - .045, x + .045, WOOD_DARK, 'X')
    for z in (-.55, .44):
        slab(g, [(z, under(z) - .035), (z + .11, under(z + .11) - .035), (z + .11, under(z + .11) + .012),
                 (z, under(z) + .012)], -.996, .996, WOOD, 'X')
    for side in (-1, 1):
        third = 1 / 3
        tiles(g, under, [(side * (1 - third * i), side * (1 - third * (i + 1)) if i < 2 else 0.0)
                         for i in range(3)], lip=(1.092, .034, .118))
        # Eave: fascia board and gutter beyond the module line.
        a, b = sorted((side * .985, side * 1.03))
        cube(g, -.996, .996, 0, .1, a, b, WOOD_DARK)
        gutter(g, side * 1.0228, side, low=-1.0, high=1.0, depth=.6)
        for low, high in ((.999, 1.155), (-1.155, -.999)):      # hides in the neighbour
            gutter(g, side * 1.0228, side, low=low, high=high, nested=True, depth=.6)
        cube(g, -.045, .045, .012, .09, *sorted((side * .99, side * 1.045)), IRON, 1)
    # Ridge tiles lap one another; the last one reaches over into the neighbour.
    ring = [(-.135, .56), (-.092, .728), (0, .775), (.092, .728), (.135, .56), (0, .6)]
    length = 2.31 / 6
    for i in range(6):
        a = -1.155 + length * i
        k = .9 if i == 0 else 1.0
        slab(g, [(z * k, .62 + (y - .62) * k) for z, y in ring], a, a + length - .012,
             tone(ROOF_DARK, (1, 1.1)[i % 2]), 'X')
        collar = [(z * 1.09 * k, .62 + (y - .62) * 1.0 * k + .012 * k) for z, y in ring]
        slab(g, collar, a + length - .075, a + length, tone(ROOF_DARK, .86), 'X')
    for x in (-.4, .4):
        turn(g, [(.03, .77), (.02, .8), (.028, .8105), (0, .8125)], 6, ROOF_DARK, (x, 0, 0))


def roof_gable(g):
    """End wall under the ridge piece: boarded triangle, vent, barge boards."""
    def under(z):
        return .5 * (1 - abs(z))
    slab(g, [(-.989, .001), (.989, .001), (0, .4955)], -.05, .05, SIDING, 'X')
    for i in range(3):
        y0 = .02 + .14 * i
        y1 = y0 + .14
        w0, w1 = 1 - 2 * y0 - .04, max(.02, 1 - 2 * y1 - .04)
        for side in (-1, 1):
            a, b = sorted((side * .045, side * .064))
            slab(g, [(-w0, y0), (w0, y0), (w1, y1 - .012), (-w1, y1 - .012)], a, b,
                 tone(SIDING, (1, 1.06, .95)[i]), 'X')
    turn(g, [(.075, -.074), (.11, -.074), (.11, .074), (.075, .074)], 8, TRIM, (0, .2, 0), 'X', closed=True)
    turn(g, [(.0, -.066), (.08, -.066), (.08, .066), (0, .066)], 8, GLASS, (0, .2, 0), 'X', material=2)
    cube(g, -.071, .071, .193, .207, -.08, .08, TRIM)
    slab(g, [(-1.0849, 0), (-.99, 0), (0, .495), (.99, 0), (1.0849, 0), (1.0849, .095), (.975, .2025),
             (0, .69), (-.975, .2025), (-1.0849, .095)], -.09, .09, TRIM, 'X')
    slab(g, [(-1.0849, .095), (-.975, .2025), (0, .69), (.975, .2025), (1.0849, .095), (1.0849, .12),
             (.975, .235), (0, .722), (-.975, .235), (-1.0849, .12)], -.082, .082, ROOF_DARK, 'X')
    cube(g, -.078, .078, 0, .075, -1.04, 1.04, WOOD_DARK)
    box((0, .77, 0), (.172, .2, .11), WOOD_DARK, bevel=.02).into(g)
    box((0, .94, 0), (.07, .2, .06), WOOD_DARK, bevel=.01).into(g)
    box((0, 1.045, 0), (.18, .05, .12), TRIM, bevel=.012).into(g)
    turn(g, [(.03, 1.065), (.062, 1.11), (0, 1.1697)], 8, BRASS_TONE, (0, 0, 0), material=1)


BRASS_TONE = '#d7ab4e'


def roof_flat(g):
    """Zinc standing seam deck; seams keep their pitch across the module edge."""
    cube(g, -1, 1, 0, .045, -1, 1, tone(STONE, .8))
    cube(g, -.988, .988, .04, .16, -.988, .988, STONE)
    cube(g, -1, 1, .15, .2, -1, 1, '#59666e')
    for k in range(6):
        x0 = -1 + k / 3
        cube(g, x0 + .002, x0 + 1 / 3 - .002, .196, .206, -.999, .999,
             tone(ZINC, (1, .94, 1.05, .97, 1.03, .92)[k]))
        x = x0 + 1 / 6
        slab(g, [(x - .022, .2), (x + .022, .2), (x + .012, .2385), (x - .012, .2385)], -1, 1,
             tone(ZINC, 1.16), 'Z', 1)
