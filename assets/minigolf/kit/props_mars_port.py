"""The Tharsis launch site, observatory and eroded sandstone (MIT License)."""

import math

from .landmark_parts import Landmark

HULL = "98aac6/fff8e4"
NAVY = "162043/344d71"
VERMILION = "9c1231/ff5318"
GLASS = "114e84/28dfea"
LIGHT = "23afff/96ffff"


def build_rocket(seed=1):
    p = Landmark("mars", "rocket", seed)
    p.turn(NAVY, [(1.52, 0), (1.52, .18), (1.39, .33)], sides=12)
    p.turn(HULL, [(1.27, .33), (1.22, .39)], sides=12)
    p.turn(NAVY, [(.64, .4), (.44, .99), (.66, 1.16), (.68, 1.46)])
    p.turn(VERMILION, [(.65, 1.24), (.76, 1.82), (.78, 2.08)], sides=20)
    p.turn(HULL, [(.78, 2.08), (.81, 2.85), (.77, 3.9), (.67, 4.38)], sides=20)
    p.turn(NAVY, [(.68, 4.36), (.64, 4.58)], sides=20)
    p.turn(VERMILION, [(.643, 4.57), (.52, 4.96), (.32, 5.34), (.065, 5.7), (0, 5.78)], sides=20)
    p.turn(HULL, [(.038, 5.7), (.017, 6.26)], sides=6)
    p.stone("ff3c20", (0, 0, 6.25), (.069,)*3, lit=True)
    for i in range(4):
        a = i*math.pi/2
        x, y = math.sin(a), -math.cos(a)
        for paint, d, rad in [(NAVY, .739, .376), (HULL, .795, .318), (GLASS, .834, .263)]:
            p.turn(paint, [(rad, 0), (rad, .065)], (x*d, y*d, 3.52), sides=16, rot=(90, 0, i*90), bevel=.013)
        p.box(LIGHT, (.796*x, .796*y, 2.42), (.38, .081, .085), rot=(0, 0, i*90), lit=True)
        a += math.pi/4
        x, y = math.sin(a), -math.cos(a)
        # One swept landing fin and a lit foot per quadrant.
        p.rings(VERMILION, [[(x*r-y*t, y*r+x*t, z) for r, t in
                             ((inner, -.115), (outer, -.115), (outer, .115), (inner, .115))]
                            for z, inner, outer in [(.42, 1, 1.31), (1, .53, 1.26), (1.72, .62, 1.08), (2.43, .724, .805)]])
        p.turn(NAVY, [(.223, .33), (.21, .53)], (1.16*x, 1.16*y, 0), sides=8)
        p.turn(LIGHT, [(.217, .455), (.217, .5)], (1.16*x, 1.16*y, 0), sides=8, lit=True)
    for i in range(12):
        a = math.tau*i/12
        p.box(LIGHT, (1.423*math.cos(a), 1.423*math.sin(a), .286), (.08, .27, .071), rot=(0, 0, i*30), lit=True)
    return p.build()


def build_hab(seed=1):
    p = Landmark("mars", "hab", seed)
    p.turn(NAVY, [(1.46, 0), (1.56, .26), (1.46, .83)], sides=16)
    p.turn(HULL, [(1.53, .34), (1.52, .65), (1.6, .85), (1.59, .93)], sides=16)
    p.turn("092256/36e6eb", [(1.45*math.cos(a), .9+1.32*math.sin(a)) for a in
                             (i*math.pi/14 for i in range(8))], sides=24)
    for i in range(12):
        x, y = math.cos(i*math.tau/12), math.sin(i*math.tau/12)
        p.rod(HULL, [(1.46*x*math.cos(a), 1.46*y*math.cos(a), .92+1.32*math.sin(a)) for a in
                     (j*math.pi/14 for j in range(8))], .045)
        p.turn(LIGHT, [(.055, .38), (.055, .71)], (1.525*x, 1.525*y, 0), sides=6, lit=True)
    for z, r in ((1.39, 1.36), (1.81, 1.075), (2.097, .675)):
        p.turn(HULL, [(r+.023, z-.036), (r, z+.03)], sides=24)
    p.turn(VERMILION, [(.37, 2.19), (.32, 2.3), (.16, 2.35)])
    p.box(VERMILION, (0, -1.397, .605), (.97, .68, 1.21), bevel=.118)
    p.box(NAVY, (0, -1.74, .53), (.65, .054, .98), bevel=.026)
    p.box(LIGHT, (0, -1.77, .77), (.47, .031, .172), lit=True)
    return p.build()


def build_array(seed=1):
    p = Landmark("mars", "array", seed)
    for x in (-.81, .81):
        p.turn(HULL, [(.224, 0), (.224, .155), (.076, .21), (.076, .87)], (x, 0, 0), sides=8)
        p.box(VERMILION, (x, 0, .66), (.172, .176, .131))
    p.box(HULL, (0, 0, .92), (2.7, 1.52, .095), rot=(28, 0, 0), bevel=.023)
    for i in range(6):
        for j in range(4):
            y = (j-1.5)*.359
            p.box("102059/416ee9", ((i-2.5)*.438, y*.883-.033, .978+y*.469), (.414, .334, .047), rot=(28, 0, 0))
    return p.build()


def build_butte(seed=1):
    p = Landmark("mars", "butte", seed)
    for x, y, h, width in ((-.37, .1, 4.72, .95), (.68, .15, 2.96, .72), (-.08, -.71, 1.2, .53)):
        outline = [(math.cos(a)*p.rng.uniform(.85, 1.13), math.sin(a)*p.rng.uniform(.75, 1.14),
                    p.rng.uniform(-.041, .041)) for a in (i*math.tau/9 for i in range(9))]

        def ring(r, t):
            return [(x+dx*r*width+.131*t, y+dy*r*width, h*t*(1+dz)) for dx, dy, dz in outline]

        p.rings("742f3a/c8603c", [ring(1.35, 0), ring(1.03, .17), ring(.886, .38), ring(.81, .65)])
        p.rings("dc643b/ffb65f", [ring(.86, .63), ring(.84, .71)])
        p.rings("8e3438/d76a41", [ring(.82, .7), ring(.731, .82), ring(.789, .94)])
        p.rings("af443a/fb904d", [ring(.84, .9), ring(.874, .962), ring(.798, 1)])
    return p.build()
