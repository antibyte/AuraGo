"""Lacquered shrines, ember maples and columnar basalt (MIT License)."""

import math

from .landmark_parts import Landmark

RED = "781833/ff4920"
TILE = "16142d/43507a"
BRASS = "a14119/ffcf54"
LIGHT = "ff5a0e/ffdf77"


def build_pagoda(seed=1):
    p = Landmark("volcano", "pagoda", seed)
    p.box("292441/877da0", (0, 0, .17), (2.12, 2.12, .34), bevel=.07)
    for i in range(3):
        p.box(TILE, (0, -1.32 + .15*i, .055 + .105*i), (1.06, .23, .11), bevel=.02)
    # The eaves sweep up near the hip rafters, with a second gold lip under the tiles.
    for story in range(3):
        w = 1 - .13*story
        z = .35 + 1.48*story
        p.box(RED, (0, 0, z+.07), (2.06*w, 2.06*w, .15), bevel=.03)
        p.box("351529/8d2230", (0, 0, z+.64), (1.49*w, 1.49*w, 1.06))
        for side in (-1, 1):
            for x in (-1, 1):
                p.turn(RED, [(.102, 0), (.088, 1.11)], (.83*x*w, .83*side*w, z+.11), sides=8)
                p.turn(BRASS, [(.119, 0), (.119, .12)], (.83*x*w, .83*side*w, z+.12), sides=8)
            for x in (-.46, 0, .46):
                p.box(LIGHT, (x*w, side*.75*w, z+.68), (.34*w, .03, .55), lit=True)
                p.box(LIGHT, (side*.75*w, x*w, z+.68), (.03, .34*w, .55), lit=True)
            p.box(RED, (0, .78*side*w, z+.68), (1.55*w, .055, .05))
            p.box(RED, (.78*side*w, 0, z+.68), (.055, 1.55*w, .05))
        outline = [(1, -1), (1, -.6), (1, 0), (1, .6), (1, 1), (.6, 1), (0, 1), (-.6, 1),
                   (-1, 1), (-1, .6), (-1, 0), (-1, -.6), (-1, -1), (-.6, -1), (0, -1), (.6, -1)]

        def eaves(r, h, curl):
            return [(x*r*w, y*r*w, z+h+curl*(x*y)**4) for x, y in outline]

        p.rings(BRASS, [eaves(1.34, 1.05, .24), eaves(1.42, 1.12, .24)])
        p.rings(TILE, [eaves(1.45, 1.12, .24), eaves(1.45, 1.21, .24),
                       eaves(.98, 1.32, .09), eaves(.12 if story == 2 else .62, 1.58, 0)])
        for x in (-1, 1):
            for y in (-1, 1):
                p.rod(BRASS, [(x*w*a, y*w*a, z+b) for a, b in ((1.46, 1.47), (1, 1.42), (.15 if story == 2 else .63, 1.59))], .034)
                p.stone("ff390d/ffac39", (1.16*x*w, 1.16*y*w, z+.95), (.098, .098, .16), lit=True)
    p.turn(BRASS, [(.25, 4.86), (.14, 5.1), (.08, 5.2), (.15, 5.32), (.06, 5.4), (0, 5.93)])
    return p.build()


def build_torii(seed=1):
    p = Landmark("volcano", "torii", seed)
    for x in (-1, 1):
        p.turn(TILE, [(.34, 0), (.32, .23), (.22, .42), (.2, .8)], (x, 0, 0), sides=8)
        p.turn(RED, [(.164, .7), (.14, 2.9)], (x, 0, 0))
        for z in (.73, 2.26, 2.68):
            p.turn(BRASS, [(.184, z), (.184, z+.08)], (x, 0, 0))
        p.turn(LIGHT, [(.08, 1.52), (.18, 1.61), (.18, 1.92), (.085, 2.0)], (x, -.23, 0), lit=True)
    p.box(RED, (0, 0, 2.39), (2.97, .21, .17), bevel=.022)
    p.box(BRASS, (0, -.02, 2.63), (.41, .32, .51), bevel=.026)
    p.box("1b1430", (0, -.195, 2.63), (.31, .05, .4))
    p.box(LIGHT, (0, -.226, 2.63), (.16, .025, .16), rot=(0, 45, 0), lit=True)
    for color, z, width in ((RED, 2.82, 1.57), (TILE, 3.0, 1.74), (BRASS, 3.1, 1.8)):
        p.rings(color, [[(i*width/4, y, z + .185*(i/4)**4 + dz) for y, dz in
                         ((-.22, -.076), (.22, -.076), (.22, .076), (-.22, .076))] for i in range(-4, 5)])
    p.rod(BRASS, [(i*.25, 0, 2.03+.016*i*i) for i in range(-4, 5)], .043)
    for i in range(-2, 3):
        p.box("ff8748/ffefbf", (.295*i, 0, 1.927+.024*i*i), (.08, .036, .22), rot=(0, 15, 0))
    return p.build()


def build_maple(seed=1):
    p = Landmark("volcano", "maple", seed)
    p.rod("241c39/643045", [(0, 0, 0), (.07, 0, .59), (-.11, 0, 1.02), (.04, 0, 1.72)], .118)
    for i in range(8):
        a = i * 2.4
        x, y = (.79-.071*i)*math.cos(a), (.79-.071*i)*math.sin(a)
        z = 1.34+.127*i
        p.rod("492238", [(-.03, 0, .65+.129*i), (.82*x, .82*y, z-.32), (x, y, z)], .058)
        for j in range(3):
            p.stone(("a2183e/ff4931", "f22d28/ff9941", "bb163c/ff6230")[j],
                    (x+.18*math.cos(j*2.1), y+.18*math.sin(j*2.1), z+.072*j), (.52, .47, .28),
                    rot=(4, 11, i*59+j*67), smooth=12)
    return p.build()


def build_columns(seed=1):
    p = Landmark("volcano", "columns", seed)
    for i, h in enumerate((3.45, 2.82, 1.93, 2.42, 1.03, 1.61, 2.02)):
        a = math.tau*i/6
        at = (.79*math.cos(a), .79*math.sin(a), 0) if i else (0, 0, 0)
        rot = (0, 0, 30)
        p.turn("231e3e/61537a", [(.446, 0), (.44, h-.35), (.423, h-.2)], at, sides=6, rot=rot)
        p.turn("ff3413/ff9e22", [(.403, h-.22), (.402, h-.145)], at, sides=6, rot=rot, lit=True)
        p.turn("312842/85759a", [(.434, h-.15), (.438, h-.055), (.377, h)], at, sides=6, rot=rot)
    return p.build()
