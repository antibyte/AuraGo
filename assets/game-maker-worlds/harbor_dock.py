"""Stairs, ramp, piers, railings, mooring post and dock ladder (MIT).

Pier decks top out at 12 cm like the floor piece; piles reach -0.94 and stand
in the water. Rails and rope swags pass the module edge at a fixed height.
"""
from math import cos, sin, tau
from mathutils import Vector
from buildkit import beam
from solids import box, tone
from harbor_walls import brick_patch, worn, moss
from harbor_kit import (PLASTER, MORTAR, STONES, TIMBER, TIMBER_LIGHT, PLANKS, TAR, ROPE, ROPE_SHADE, MOSS,
    MOSS_DARK, BARNACLE, TEAL, IRON, rnd, pick, cube, slab, turn, rope, nail, rubble, stone, planks_x, planks_z,
    pile, lashing)


# -- stairs and ramp ----------------------------------------------------------

def stringer(g, x0, x1, top, bottom, low_z=-1.0617, paint=TIMBER):
    """Sloped timber along a flight rising 1.5 m per metre."""
    def line(z, offset):
        return 1.5 * (z + 1) + offset
    outline = [(low_z, -.018), ((-.018 - bottom) / 1.5 - 1, -.018), (1.0072, line(1.0072, bottom)),
               (1.0072, 3.0), ((3.0 - top) / 1.5 - 1, 3.0), (low_z, line(low_z, top))]
    slab(g, outline, x0, x1, paint, 'X')


def stairs(g):
    for side in (-1, 1):
        a, b = sorted((side * .875, side * 1.0))
        stringer(g, *sorted((side * .875, side * .9965)), .14, -.2)
        # Posts carry the upper end; a brace ties them.
        a, b = sorted((side * .79, side * .9))
        cube(g, a, b, 0, 2.66, .87, .985, TIMBER_LIGHT)
        cube(g, a + .005, b - .005, 0, 1.12, .0, .1, TIMBER_LIGHT)
        beam(g, (side * .845, .12, .05), (side * .845, 1.9, .92), .075, TIMBER, .06)
        for x, z in ((side * .845, .93), (side * .845, .05)):
            cube(g, x - .085, x + .085, -.012, .09, z - .085, z + .085, STONES[1], bevel=.02)
        for y in (.45, 1.2, 1.95, 2.7):
            z = y / 1.5 - 1 - .01
            turn(g, [(.026, .985), (.018, 1.0), (0, 1.0)] if side > 0 else
                 [(0, -1.0), (.018, -1.0), (.026, -.985)], 6, IRON, (0, y, z), 'X', 1)
    cube(g, -.85, .85, 1.95, 2.07, .89, .965, TIMBER)
    for i in range(12):
        y = (i + 1) * .25
        z0 = -1 + i / 6
        paint = pick(PLANKS, 71, i)
        cube(g, -.9, .9, y - .065, y - .001 * (i % 2), z0 - .03 if i else z0, min(1.0, z0 + .185), paint)
        for x in (-.8, .8):
            nail(g, x, y - .001 * (i % 2), z0 + .08)


def ramp(g):
    """Loading ramp: plank deck on a stone and plaster wedge."""
    def surface(z):
        return 1.5 * (z + 1)

    slab(g, [(-.88, 0), (.96, 0), (.96, 2.8), (-.88, .07)], -.9, .9, PLASTER, 'X')
    # Deck boards follow the slope; battens give the carts grip.
    for i in range(12):
        z0, z1 = -1 + i / 6 + .004, -1 + (i + 1) / 6 - .004
        low = [(z0, max(0, surface(z0) - .14)), (z1, max(0, surface(z1) - .14)), (z1, surface(z1) - .012),
               (z0, max(.001, surface(z0) - .012))]
        if i == 0:
            low = [(-1, 0), (z1, .02), (z1, surface(z1) - .012), (-.999, .002)]
        slab(g, low, -.93, .93, pick(PLANKS, 81, i), 'X')
        if 0 < i < 11 and i % 2:
            za, zb = z0 + .05, z0 + .11
            slab(g, [(za, surface(za) - .03), (zb, surface(zb) - .03), (zb, surface(zb) + .02),
                     (za, surface(za) + .02)], -.905, .905, TIMBER_LIGHT, 'X')
    for side in (-1, 1):
        a, b = sorted((side * .9, side * 1.0))
        slab(g, [(-1, 0), (-.8, 0), (1.0, 2.7), (1.0, 3.0)], a, b, TIMBER, 'X')

        def face(u, y, n):
            return Vector((side * n, y, u))
        slab(g, [(-.62, .0006), (.905, .0006), (.905, .6), (-.22, .6)], *sorted((side * .87, side * .908)),
             MORTAR, 'X')
        cube(g, *sorted((side * .885, side * .946)), .585, .655, -.24, .91, TIMBER_LIGHT)
        # Stone courses, stepped under the slope.
        for row, start in enumerate((-.66, -.4, -.14)):
            at, k = start, 0
            while at < .97:
                w = .4 + .24 * rnd(90 + row, k)
                if .97 - at - w < .24:
                    w = .97 - at
                stone(g, face, at + .006, at + w - .006, row * .2 + .001, row * .2 + .196, .885,
                      .955 - .02 * rnd(91 + row, k), pick(STONES, 92 + row, k), row * 11 + k)
                at += w
                k += 1
        cube(g, *sorted((side * .89, side * .985)), 0, 2.75, .9, .999, TIMBER)
        slab(g, [(-.02, .57), (.09, .57), (.91, 1.85), (.91, 2.02)], *sorted((side * .89, side * .925)),
             TIMBER_LIGHT, 'X')
    # The high end is a wall with its own stone foot and a store hatch.
    rubble(g, lambda u, y, n: Vector((u, y, n)), -.9, .9, 0, .6, .945, .999, 95, rows=2, seam=False, mossy=.3)
    cube(g, -.899, .899, .001, .595, .93, .963, MORTAR)
    cube(g, -.9, .9, .59, .67, .945, .998, TIMBER_LIGHT)
    brick_patch(g, -.54, 2.3, 61, .9, .961)
    worn(g, .42, 2.3, .55, .4, 63, at=.961)
    worn(g, -.62, 1.15, .36, .4, 64, at=.961)
    worn(g, .64, 1.0, .28, .26, 66, at=.961)
    moss(g, .35, .001, .998, .6, 65)
    # Timber rail over the hatch and a short king post split the gable.
    cube(g, -.905, .905, 1.77, 1.86, .945, .975, TIMBER_LIGHT)
    cube(g, -.055, .055, 1.85, 2.69, .944, .972, TIMBER_LIGHT)
    cube(g, -.9, .9, 2.68, 2.86, .94, .997, TIMBER)
    cube(g, -.38, .38, .66, 1.72, .945, .98, TIMBER)
    for k in range(3):
        cube(g, -.31 + .21 * k, -.11 + .21 * k, .7, 1.66, .965, .99 - .002 * (k % 2), tone(TEAL, (1, .9, 1.06)[k]))
    for y in (.84, 1.46):
        cube(g, -.3, .2, y, y + .055, .982, 1.0, IRON, 1)
    cube(g, .2, .26, 1.14, 1.2, .982, 1.0, IRON, 1)


# -- piers --------------------------------------------------------------------

def bay(g, seed):
    """The 2 x 2 m pier square: piles, caps, stringers, braces and deck."""
    for x in (-.87, .87):
        for z in (-.715, .715):
            pile(g, x, z, .108, -.94, .235, seed + int(x * 3 + z * 7), sides=7)
        cube(g, x - .065, x + .065, -.055, .065, -.99, .99, TIMBER)
    for z in (-.715, .715):
        cube(g, -.95, .95, -.15, -.04, z - .06, z + .06, TIMBER_LIGHT)
        beam(g, (-.84, -.66, z + .025), (.84, -.14, z + .025), .065, TAR, .045)
        beam(g, (.84, -.66, z - .025), (-.84, -.14, z - .025), .065, TAR, .045)
    planks_x(g, -1, 1, -.999, .999, .12, .062, seed, joints=False, ragged=.035)


def gangway(g, x0, x1, z0, z1, seed):
    """Side arm one metre wide, boards across the direction of travel."""
    side = 1 if x0 > 0 else -1
    for z in (z0 + .12, z1 - .12):
        cube(g, *sorted((side * .9, side * (abs(x1 if side > 0 else x0) - .02))), -.055, .066, z - .055,
             z + .055, TIMBER)
    planks_z(g, x0, x1, z0, z1, .12, .06, seed, nails=False)


def pier(g):
    bay(g, 101)


def pier_corner(g):
    bay(g, 111)
    gangway(g, 1.006, 2.0, -.995, -.005, 112)
    for z in (-.875, -.125):
        pile(g, 1.87, z, .085, -.94, .075, int(z * 10), coils=False, sides=6)
    cube(g, 1.8, 1.94, -.15, -.05, -.9, -.1, TIMBER_LIGHT)
    beam(g, (1.87, -.66, -.85), (1.87, -.13, -.15), .06, TAR, .045)


def pier_cross(g):
    bay(g, 121)
    for side in (-1, 1):
        a, b = sorted((side * 1.006, side * 1.55))
        gangway(g, a, b, -.5, .5, 122 + side)
        for z in (-.38, .38):
            # Knee braces carry the short arm from the piles.
            beam(g, (side * .9, -.52, z), (side * 1.42, -.03, z), .085, TIMBER_LIGHT, .07)


# -- railings -----------------------------------------------------------------

def post(g, x, z):
    cube(g, x - .05, x + .05, 0, .99, z - .05, z + .05, TIMBER)
    box((x, 1.02, z), (.12, .08, .12), TIMBER_LIGHT, bevel=.024).into(g)
    cube(g, x - .058, x + .058, 0, .07, z - .058, z + .058, IRON, 1)
    lashing(g, x, z, .053, .555, 2, .038, 6)


def swag(points):
    """Rope control points: high at the posts, low between them."""
    return [(x, y, z) for x, y, z in points]


def railing(g):
    for x in (-.5, .5):
        post(g, x, 0)
    cube(g, -1, 1, .9, .975, -.042, .042, TIMBER_LIGHT)
    cube(g, -.999, .999, .13, .19, -.028, .028, TIMBER)
    rope(g, swag([(-1, .45, 0), (-.75, .495, 0), (-.5, .6, 0), (-.25, .495, 0), (0, .45, 0), (.25, .495, 0),
                  (.5, .6, 0), (.75, .495, 0), (1, .45, 0)]), .022, smooth=2)


def railing_corner(g):
    for x, z in ((-.5, 0), (.9, 0), (.9, .9), (.9, 1.755)):
        post(g, x, z)
    cube(g, -1, .995, .9, .975, -.042, .042, TIMBER_LIGHT)
    cube(g, .858, .942, .901, .974, .0, 1.813, TIMBER_LIGHT)
    cube(g, -.999, .9, .13, .19, -.028, .028, TIMBER)
    cube(g, .872, .928, .131, .189, .0, 1.812, TIMBER)
    rope(g, [(-1, .45, 0), (-.75, .495, 0), (-.5, .6, 0), (-.15, .47, 0), (.2, .43, 0), (.55, .47, 0),
             (.9, .6, 0)], .022, smooth=2)
    rope(g, [(.9, .6, 0), (.9, .47, .45), (.9, .6, .9), (.9, .47, 1.33), (.9, .6, 1.755)], .022, smooth=4)


# -- fittings -----------------------------------------------------------------

def mooring_post(g):
    """Tarred bollard pile on a stone collar, with a hawser made fast."""
    for i in range(7):
        a0, a1 = tau * i / 7 + .02, tau * (i + 1) / 7 - .02
        outer, inner = .25 - .012 * rnd(130, i), .12
        outline = [(cos(a) * r, sin(a) * r) for r, a in
                   ((inner, a0), (outer, a0), (outer, (a0 + a1) / 2), (outer, a1), (inner, a1))]
        high = .085 + .03 * rnd(131, i)
        slab(g, outline, 0, high, MOSS if i == 2 else pick(STONES, 132, i), 'Y')
    turn(g, [(.19, .03), (.2, .12), (.184, .26)], 10, MOSS_DARK)
    turn(g, [(.182, .255), (.158, .96), (.163, .99)], 10, TAR)
    turn(g, [(.176, .97), (.178, 1.035), (.15, 1.075), (.07, 1.11), (0, 1.123)], 10, IRON, material=1)
    for y in (.33, .88):
        turn(g, [(.17, y), (.19, y + .012), (.188, y + .05), (.165, y + .062)], 10, IRON, material=1)
    lashing(g, 0, 0, .172, .5, 5, .048, 10)
    # Iron pin through the head of the pile.
    turn(g, [(0, -.346), (.042, -.34), (.042, -.305), (.03, -.3), (.03, .3), (.042, .305), (.042, .34), (0, .346)],
         8, IRON, (0, .8, 0), 'X', 1)
    rope(g, [(.1, .66, .165), (.14, .5, .19), (.1, .25, .215), (.02, .12, .225), (-.1, .105, .215)], .024, smooth=3)
    for i in range(6):
        a = tau * i / 6 + .4
        turn(g, [(.024, .15 + .05 * rnd(133, i)), (.012, .215), (0, .2)], 5, BARNACLE,
             (cos(a) * .19, 0, sin(a) * .19))


def dock_ladder(g):
    for x in (-.35, .35):
        cube(g, x - .038, x + .038, .26, 3.0, -.038, .038, TIMBER)
        cube(g, x - .0389, x + .0389, -.04, .28, -.0389, .0389, MOSS_DARK)
        cube(g, x - .04, x + .04, .275, .33, -.04, .04, MOSS)
        for y in (.0, .17):
            turn(g, [(.016, .034), (.009, .042), (0, .04)], 5, BARNACLE, (x + .01, y, 0), 'Z')
        for y in (1.5, 2.86):
            for k in range(3):
                cube(g, x - .04, x + .04, y + .03 * k, y + .024 + .03 * k, -.0405, .0405, ROPE if k % 2 == 0 else ROPE_SHADE)
        # Iron cap with a strap down the front.
        cube(g, x - .04, x + .04, 2.95, 3.0005, -.0402, .0402, IRON, 1)
    for i in range(10):
        y = .1 + .29 * i
        turn(g, [(.022, -.335), (.022, .335)], 8, IRON if i > 0 else MOSS, (0, y, 0), 'X', 1)
        for x in (-.35, .35):
            cube(g, x - .0395, x + .0395, y - .045, y + .045, -.0395, .0395, TAR)
