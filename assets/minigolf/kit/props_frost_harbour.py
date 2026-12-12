"""Snowbound harbour, chalets and wind-cut ice pinnacles (MIT License)."""

import math

from .landmark_parts import Landmark

WOOD = "4c2132/ab5135"
ROOF = "203050/495989"
SNOW = "95cbee/fffafa"
LIGHT = "ff8221/fff399"
RED = "a41e3e/f54b36"


def build_chalet(seed=1):
    p = Landmark("frost", "chalet", seed)
    p.box(ROOF, (0, 0, .15), (2.76, 2.26, .3), bevel=.06)
    p.box(WOOD, (0, 0, .94), (2.6, 2.11, 1.48), bevel=.03)
    # Gable and generous overhang with two layers of snow, warm fascia and cross beams.
    p.rings(WOOD, [[(-1.3, y, 1.6), (0, y, 2.82), (1.3, y, 1.6)] for y in (-1.05, 1.05)])
    for side in (-1, 1):
        for z, paint, width, thick in ((2.13, RED, 2.18, .16), (2.255, SNOW, 2.26, .21)):
            p.box(paint, (side*.752, 0, z), (width, 2.67, thick), rot=(0, side*43, 0), bevel=.058)
        p.box(WOOD, (side*1.25, 0, 1.35), (.16, 2.65, .21), bevel=.018)
        p.box("f69645/ffedac", (0, side*1.072, 1.592), (2.58, .065, .085))
        for x in (-1.23, -.41, .41, 1.23):
            p.box("5e2330/da7444", (x, side*1.085, .88), (.116, .121, 1.52))
        for x, z, w in ((-.81, .95, .53), (.81, .95, .53), (0, 2.06, .48)):
            p.box(LIGHT, (x, side*1.083, z), (w, .072, .53), lit=True)
            p.box(WOOD, (x, side*1.132, z), (.045, .045, .58))
            p.box(WOOD, (x, side*1.132, z), (w+.06, .052, .045))
            p.box(SNOW, (x, side*1.151, z-.29), (w+.12, .185, .09), bevel=.025)
        for y in (-.44, .44):
            p.box(LIGHT, (side*1.31, y, .89), (.035, .56, .55), lit=True)
            p.box(WOOD, (side*1.345, y, .89), (.052, .06, .55))
        p.box("184453/248482", (0, side*1.09, .78), (.54, .12, 1.11), bevel=.02)
        p.box(LIGHT, (0, side*1.155, 1.06), (.28, .035, .3), lit=True)
        for i in range(-4, 5):
            p.stone(SNOW, (side*1.53, .282*i, 1.54), (.16, .225, p.rng.uniform(.09, .18)))
    p.box("814440/b2614b", (.76, .42, 2.57), (.38, .4, 1.21), bevel=.024)
    p.box(ROOF, (.76, .42, 3.12), (.48, .51, .12))
    p.box(SNOW, (.76, .42, 3.22), (.51, .55, .13), bevel=.044)
    for i in range(2):
        p.box(WOOD, (0, -1.54+i*.19, .074+i*.12), (1.16, .34, .148), bevel=.025)
    return p.build()


def build_beacon(seed=1):
    p = Landmark("frost", "beacon", seed)
    p.turn(ROOF, [(1.02, 0), (1.02, .24), (.86, .43)])
    for i in range(5):
        r = .847-i*.062
        p.turn(RED if i%2 else SNOW, [(r, .41+i*.72), (r-.061, 1.13+i*.72)], sides=16, smooth=38)
    for z, r in ((.8, .825), (2.18, .69), (3.53, .58)):
        p.box(ROOF, (0, -r, z), (.32, .15, .55), bevel=.036)
        p.box(LIGHT, (0, -r-.08, z), (.197, .035, .38), lit=True)
    p.turn(ROOF, [(.57, 3.95), (.94, 4.12), (.94, 4.26), (.56, 4.28)])
    p.turn(LIGHT, [(.49, 4.23), (.49, 5.09)], lit=True)
    for i in range(12):
        a = i * math.tau/12
        x, y = math.cos(a), math.sin(a)
        p.turn(ROOF, [(.026, 4.23), (.026, 4.65)], (.89*x, .89*y, 0), sides=6)
        if i%2 == 0:
            p.turn(ROOF, [(.054, 4.23), (.054, 5.09)], (.49*x, .49*y, 0), sides=6)
    p.rod(ROOF, [(.89*math.cos(i*math.tau/12), .89*math.sin(i*math.tau/12), 4.65) for i in range(13)], .036)
    p.turn(RED, [(.69, 5.01), (.72, 5.14), (.055, 5.72)])
    p.turn(SNOW, [(.52, 5.35), (.14, 5.71), (0, 5.78)])
    p.turn(ROOF, [(.064, 5.68), (.024, 6.19)], sides=6)
    p.box(RED, (.27, 0, 6.04), (.55, .042, .26))
    return p.build()


def build_spruce(seed=1):
    p = Landmark("frost", "spruce", seed)
    p.turn(WOOD, [(.127, 0), (.062, 2.9)], sides=7)
    for tier in range(5):
        radius, z = 1.04-.146*tier, .41+.567*tier
        skirt = [(math.cos(i*math.tau/14), math.sin(i*math.tau/14), p.rng.uniform(.84, 1.06) if i%2 else .63)
                 for i in range(14)]

        def needles(r, h, jag):
            return [(x*s*radius*r, y*s*radius*r, z+h+(1-s)*jag) for x, y, s in skirt]

        p.rings("0c334b/20917b", [needles(.59, .08, .3), needles(1, 0, .49), needles(.057, 1.08, 0)])
        p.rings(SNOW, [needles(.91, .158, .57), needles(.95, .236, .48), needles(.11, 1.1, 0)])
    return p.build()


def build_serac(seed=1):
    p = Landmark("frost", "serac", seed)
    for i, (x, y, h, width) in enumerate(((0, .26, 4.36, .86), (-.95, .01, 3.17, .67),
                                          (.86, 0, 2.78, .81), (-.31, -.66, 1.86, .62), (1.21, -.47, 1.39, .53))):
        outline = [(math.cos(a), math.sin(a), p.rng.uniform(-.135, .12)) for a in
                   (j*math.tau/6+i*.4 for j in range(6))]
        tilt = p.rng.uniform(-.39, .39)

        def ring(r, t):
            return [(x+dx*r*width+tilt*t, y+dy*r*width+.16*t, t*h*(1+dz)) for dx, dy, dz in outline]

        p.rings("155899/60f5ff", [ring(1.16, 0), ring(.92, .35), ring(.82, .96)])
        p.rings(SNOW, [ring(.85, .91), ring(.87, .963), ring(.71, 1)])
    return p.build()
