"""Stairs, ramp, railings, balcony and ladder (MIT).

Iron posts and balusters with a wooden handrail; posts stand on the module
edges, so a run of pieces keeps one rhythm. The post on the low edge is a hair
slimmer than the one on the high edge and hides inside it.
"""
from mathutils import Vector
from solids import box, tone
from buildkit import beam, prism
from modules_kit import (TRIM, PLASTER, STONE, STONE_LIGHT, MORTAR, WOOD, WOOD_DARK, PLANK, IRON,
                         BRASS, HAZARD, DEEP, TEAL, cube, slab, turn, rod)

HAND = '#8c5c3b'
TOP = 1.03


def post(g, x, z, half, y0=0.0, y1=TOP):
    """Square iron post with a shoe and a cap; total height ends at ``y1``."""
    cube(g, x - half * .9, x + half * .9, y0 + .002, y1 - .03, z - half * .9, z + half * .9, IRON, 1)
    cube(g, x - half, x + half, y0, y0 + .035, z - half, z + half, IRON, 1)
    cube(g, x - half, x + half, y1 - .038, y1, z - half, z + half, BRASS, 1)


def fence(g, axis, at, a, b, y0=0.0, balusters=(), rise=0.0):
    """Rails and balusters of a level run along ``axis`` from a to b."""
    def put(u0, u1, v0, v1, w0, w1, paint, material):
        if axis == 'X':
            cube(g, u0, u1, v0, v1, at + w0, at + w1, paint, material)
        else:
            cube(g, at + w0, at + w1, v0, v1, u0, u1, paint, material)
    put(a, b, .928 + rise, .962 + rise, -.03, .03, tone(HAND, .86), 0)
    put(a, b, .962, .995, -.022, .022, HAND, 0)
    put(a, b, y0 + .085, y0 + .125, -.014, .014, IRON, 1)
    for u in balusters:
        put(u - .012, u + .012, y0 + .12, .934, -.012, .012, IRON, 1)
        put(u - .021, u + .021, .55 + y0 * .5, .59 + y0 * .5, -.018, .018, IRON, 1)


def steps(a, b, pitch=.2):
    """Baluster positions strictly between two posts."""
    count = round((b - a) / pitch)
    return [a + (b - a) * i / count for i in range(1, count)]


def railing_run(g):
    fence(g, 'X', .9, -1, 1, balusters=steps(-1, 1))
    post(g, -1, .9, .0215, y1=TOP - .001)
    post(g, 1, .9, .0225)


def newel(g, x, z, y0=0.0):
    cube(g, x - .025, x + .025, y0 + .002, .99, z - .025, z + .025, IRON, 1)
    cube(g, x - .03, x + .03, y0, y0 + .05, z - .03, z + .03, IRON, 1)
    turn(g, [(.03, .985), (.03, .998), (.018, 1.005), (.024, 1.016), (0, TOP)], 8, BRASS, (x, 0, z),
         material=1)


def railing_corner(g):
    newel(g, -.9, .9)
    fence(g, 'X', .9, -1, 1, balusters=steps(-1, 1)[1:])
    fence(g, 'Z', -.9, -1, .888, .0007, steps(-1, 1)[:-1], .0007)
    post(g, -1, .9, .0215, y1=TOP - .001)
    post(g, 1, .9, .0225)
    post(g, -.9, -1, .0225)


def balcony(g):
    """2 x 2 m deck with a moulded stone edge, planks and a three sided rail."""
    cube(g, -.985, .985, 0, .055, -.985, .985, tone(STONE, .86))
    cube(g, -.965, .965, .05, .116, -.965, .965, STONE_LIGHT)
    cube(g, -1, 1, .108, .148, -1, 1, STONE)
    for k in range(10):
        x0 = -1 + .2 * k
        cube(g, x0 + .004, x0 + .196, .142, .16, -.999, .999, tone(PLANK, (1, .93, 1.06, .97, 1.02)[k % 5]))
    top = .16
    for x in (-.9, .9):
        newel(g, x, .9, top)
        fence(g, 'Z', x, -1, .888, top + .0007, steps(-1, 1)[:-1], .0007)
        post(g, x, -1, .0225, top)
    fence(g, 'X', .9, -1, 1, top, steps(-1, 1)[1:-1])
    post(g, -1, .9, .0215, top, TOP - .001)
    post(g, 1, .9, .0225, top)


def sloped_rail(g, x, line, z0, z1, posts):
    """Handrail on a slope: ``line(z)`` is the walking surface."""
    for z in (z0, z1):
        top = line(z) + 1.017
        cube(g, x - .045, x + .045, max(0, line(z) - .12), top - .1, z - .045, z + .045, IRON, 1)
        turn(g, [(.0625, top - .105), (.0625, top - .075), (.035, top - .06), (.048, top - .03), (0, top)],
             8, BRASS, (x, 0, z), material=1)
    for z in posts:
        cube(g, x - .013, x + .013, line(z) - .05, line(z) + .83, z - .013, z + .013, IRON, 1)
    beam(g, (x, line(z0) + .84, z0), (x, line(z1) + .84, z1), .062, HAND, depth=.055)


ASHLAR = ('#b7ad99', '#a89f8e', '#c2b8a3', '#9f9789')


def ashlar_side(g, side, line):
    """Courses of dressed stone on a cheek wall, clipped under ``line(z)``."""
    x0, x1 = sorted((side * .975, side * .998))
    for row in range(9):
        y0, y1 = .02 + .32 * row, .02 + .32 * row + .3
        for i in range(-1, 8):
            za = max(-1.985, -2 + .6 * i + .3 * (row % 2))
            zb = min(1.985, -2 + .6 * i + .3 * (row % 2) + .57)
            start = za
            while start < zb and line(start) < y0 + .05:
                start += .05
            if zb - start < .12 or line(zb) < y0 + .09:
                continue
            top_a, top_b = min(y1, line(start)), min(y1, line(zb))
            outline = [(start, y0), (zb, y0), (zb, top_b)]
            if top_a < y1 - .001 and top_b >= y1 - .001:
                kink = start + (y1 - top_a) / .75
                if start + .01 < kink < zb - .01:
                    outline.append((kink, y1))
            outline.append((start, top_a))
            slab(g, outline, x0, x1, ASHLAR[(row * 3 + i) % 4], 'X')


def ashlar_back(g):
    """The same courses on the high end of the ramp."""
    for row in range(9):
        y0, y1 = .02 + .32 * row, min(2.86, .02 + .32 * row + .3)
        for i in range(-1, 4):
            a = max(-.885, -.9 + .6 * i + .3 * (row % 2))
            b = min(.885, -.9 + .6 * i + .3 * (row % 2) + .57)
            if b - a > .1 and y1 - y0 > .08:
                cube(g, a, b, y0, y1, 1.99, 2.0185, ASHLAR[(row + i) % 4])


def stairs(g):
    """Fifteen 0.2 x 0.27 m steps between closed, panelled side walls."""
    z = [-2.005 + .27 * j for j in range(16)]
    outline = []
    for j in range(15):
        y = (j + 1) * .2
        outline += [(z[j], y - .03), (z[j + 1], y - .03)]
    outline += [(z[15], 0), (z[0], 0)]
    slab(g, outline, -.9, .9, PLASTER, 'X')
    for j in range(15):
        y = (j + 1) * .2
        slab(g, [(z[j] - .0175, y - .045), (z[j] - .0175, y - .008), (z[j] - .004, y + .004),
                 (z[j + 1] + .008, y + .004), (z[j + 1] + .008, y - .045)], -.925, .925,
             tone(WOOD, (1, .95, 1.04)[j % 3]), 'X')
        # Runner with a brass edge up the middle.
        cube(g, -.42, .42, y + .001, y + .012, z[j] + .012, z[j + 1] - .004, '#9b4b43')
        cube(g, -.42, .42, y - .15, y - .044, z[j] - .008, z[j] + .006, '#9b4b43')
        cube(g, -.44, .44, y + .002, y + .017, z[j] - .022, z[j] + .02, BRASS, 1)

    def nose(at):
        return .2 + (at + 2.005) * (.2 / .27)
    for side in (-1, 1):
        x0, x1 = sorted((side * .893, side * .985))
        slab(g, [(-2.0035, 0), (2.046, 0), (2.046, 2.99), (-2.0035, nose(-2.0035) - .06)], x0, x1, TRIM, 'X')
        a, b = sorted((side * .9, side * 1.0))
        slab(g, [(-2.006, nose(-2.006) - .13), (2.046, nose(2.046) - .2), (2.046, 3.075),
                 (1.9, nose(1.9) + .075), (-2.006, nose(-2.006) + .075)], a, b, WOOD_DARK, 'X')
        c, d = sorted((side * .9, side * .998))
        slab(g, [(-2.02, 0), (2.052, 0), (2.052, .1), (-2.02, .1)], c, d, WOOD_DARK, 'X')
        # Raised panels on the closed side.
        e, f = sorted((side * .975, side * .997))
        for z0, z1 in ((-.95, -.05), (.1, 1.0), (1.15, 1.9)):
            slab(g, [(z0, .24), (z1, .24), (z1, nose(z1) - .34), (z0, max(.3, nose(z0) - .34))], e, f,
                 tone('#d8c49a', .98), 'X')
        sloped_rail(g, side * .9375, lambda at: min(3.0, nose(at) - .1), -1.91, 1.93,
                    [z[j] + .14 for j in range(1, 14)])
    # Panelled back of the flight with a cupboard under the landing.
    cube(g, -.9, .9, 0, .12, 2.02, 2.052, WOOD_DARK)
    cube(g, -.9, .9, 2.66, 2.74, 2.02, 2.052, WOOD_DARK)
    for x0, x1 in ((-.8, -.08), (.08, .8)):
        cube(g, x0, x1, 1.98, 2.56, 2.03, 2.05, '#d8c49a')
    cube(g, -.52, .52, .1, 1.86, 2.02, 2.047, WOOD_DARK)
    cube(g, -.45, .45, .16, 1.79, 2.035, 2.0505, TEAL)
    for y0, y1 in ((.3, .9), (1.02, 1.66)):
        cube(g, -.32, .32, y0, y1, 2.04, 2.0525, tone(TEAL, .86))
    turn(g, [(.03, 2.046), (.028, 2.056), (.0, 2.062)], 8, BRASS, (.38, .96, 0), 'Z', 1)
    g.socket('bottom', (0, 0, -2))
    g.socket('top', (0, 3, 2))
    for name, point, normal in (('bottom', (0, 0, -2), (0, 0, -1)), ('top', (0, 3, 2), (0, 0, 1))):
        g.connections.append(dict(id=name, position=list(point), normal=list(normal), width=2))


def ramp(g):
    """Timber decked ramp with anti slip battens between stone cheek walls."""
    def surface(z):
        return .75 * (z + 2)
    slab(g, [(-1.99, 0), (1.999, 0), (1.999, 2.94), (-1.9, 0.015)], -.9, .9, STONE, 'X')
    edges = [-2 + .5 * i for i in range(9)]
    for i, (a, b) in enumerate(zip(edges, edges[1:])):
        low = 0 if i == 0 else surface(a) - .085
        slab(g, [(a + .003, low), (b - .003, surface(b) - .085), (b - .003, surface(b) - .006),
                 (a + .003, max(.012, surface(a) - .006))], -.915, .915, tone(PLANK, (1, .92, 1.06, .96)[i % 4]), 'X')
    for i in range(10):
        a = -1.8 + .4 * i - .035
        slab(g, [(a, surface(a) - .02), (a + .07, surface(a + .07) - .02), (a + .07, surface(a + .07) + .028),
                 (a, surface(a) + .028)], -.86, .86, WOOD_DARK, 'X')
    for side in (-1, 1):
        a, b = sorted((side * .893, side * .985))
        slab(g, [(-1.99, 0), (1.998, 0), (1.998, 2.96), (-1.99, .02)], a, b, tone(STONE, 1.04), 'X')
        c, d = sorted((side * .885, side * 1.0))
        slab(g, [(-2.0, 0), (-1.8, 0), (2.0, 2.85), (2.0, 3.08), (-2.0, .08)], c, d, STONE_LIGHT, 'X')
        ashlar_side(g, side, lambda at: surface(at) - .16)
        sloped_rail(g, side * .9375, lambda at: surface(at) + .03, -1.96, 1.96, [-1.6 + .4 * i for i in range(9)])
    ashlar_back(g)
    g.socket('bottom', (0, 0, -2))
    g.socket('top', (0, 3, 2))
    for name, point, normal in (('bottom', (0, 0, -2), (0, 0, -1)), ('top', (0, 3, 2), (0, 0, 1))):
        g.connections.append(dict(id=name, position=list(point), normal=list(normal), width=2))


def ladder(g):
    """3 m steel ladder on wall brackets; stacks with the same rung spacing."""
    rail, dark = HAZARD, DEEP
    for x in (-.35, .35):
        cube(g, x - .03, x + .03, .002, 2.998, -.022, .028, rail, 1)
        cube(g, x - .0375, x + .0375, 0, .07, -.03, .036, dark, 1)
        cube(g, x - .0375, x + .0375, 2.93, 3, -.03, .036, dark, 1)
        cube(g, x - .0375, x + .0375, 1.44, 1.56, -.03, .036, dark, 1)
        for y in (1.47, 1.53):
            turn(g, [(.012, .034), (.008, .046), (0, .046)], 6, BRASS, (x, y, 0), 'Z', 1)
        for y in (.45, 2.55):
            cube(g, x - .0375, x + .0375, y - .09, y + .09, -.0375, -.018, dark, 1)
            for off in (-.06, .06):
                turn(g, [(.013, .024), (.009, .034), (0, .034)], 6, BRASS, (x, y + off, 0), 'Z', 1)
    for j in range(10):
        y = .15 + .3 * j
        turn(g, [(.028, -.33), (.028, .33)], 8, '#8b9aa2', (0, y, .04), 'X', 1)
        for x in (-.313, .313):
            turn(g, [(.0298, -.02), (.0298, .02)], 8, dark, (x, y, .04), 'X', 1)
        for x in (-.09, 0, .09):
            turn(g, [(.0298, -.014), (.0298, .014)], 8, '#5c6b74', (x, y, .04), 'X', 1)
