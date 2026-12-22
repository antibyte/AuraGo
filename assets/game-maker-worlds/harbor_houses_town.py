"""Warehouse with a Dutch gable and crooked half-timbered tavern (MIT)."""
from math import cos, sin, pi
from buildkit import Side, wall, T
from solids import box
from harbor_kit import BRICK, IRON, PLANKS, PLASTER, STONES, TEAL, TEAL_DARK, TILES, TIMBER, TIMBER_LIGHT, cube, pick
from harbor_houses_kit import (BRASS, CREAM, RED, beam, casement, cask, cask_lying, cord, crate, damp, gable_roof,
    mug, patch, plank_floor, plinth, portal, quoins, sack, spin, stool, wall_lantern)

OCHRE = '#d8a85c'
OCHRE_IN = '#c9a877'


# -- warehouse ----------------------------------------------------------------

GABLE = [(4.34, 3.02), (4.34, 3.46), (3.8, 3.52), (3.62, 3.67), (3.0, 3.74), (2.45, 3.9), (2.12, 4.22),
         (1.35, 4.34), (1.16, 4.58), (.72, 4.77), (0, 4.86)]


def dutch_gable(g, side, seed):
    outline = [(x, y) for x, y in GABLE] + [(-x, y) for x, y in reversed(GABLE[:-1])]
    side.prism(outline, -T - .006, T + .004, OCHRE)
    # Lime-white coping following the curves.
    pts = [(x, y) for x, y in reversed(outline)]
    for i, ((u0, y0), (u1, y1)) in enumerate(zip(pts[1:-2], pts[2:-1])):
        beam(g, side.p(u0, y0 + .015, 0), side.p(u1, y1 + .015, 0), .25 + .004 * (i % 3), CREAM, .12 + .003 * (i % 2))
    for x in (-4.32, 4.32):
        side.box(x - .2, x + .2, 3.4, 3.6, -T - .06, T + .06, CREAM)
    side.box(-.14, .14, 4.8, 5.0, -T - .05, T + .05, STONES[2])
    side.box(-4.42, 4.42, 2.98, 3.14, T - .03, T + .08, CREAM)


def warehouse(g):
    w, zb, zf, high = 8.4, -4.9, 4.9, 3.1
    g.part = 'body'
    plank_floor(g, -w / 2 + .02, w / 2 - .02, zb + .02, zf - .02, .2, .15, 7, .42)
    sides = dict(back=Side(g, 'Z', zb, -1), front=Side(g, 'Z', zf, 1), right=Side(g, 'X', w / 2, 1),
                 left=Side(g, 'X', -w / 2, -1))
    wins = [(-3.35, -2.45, 1.25, 2.35), (2.45, 3.35, 1.25, 2.35)]
    holes = dict(front=wins + [(-1.35, 1.35, -.1, 2.72)], back=wins,
                 right=[(-3.2, -2.3, 1.25, 2.35), (-.45, .45, 1.25, 2.35), (2.3, 3.2, 1.25, 2.35)],
                 left=[(-3.2, -2.3, 1.25, 2.35), (-.45, .45, 1.25, 2.35), (2.3, 3.2, 1.25, 2.35)])
    for n, (name, side) in enumerate(sides.items()):
        g.part = 'front-wall' if name == 'front' else 'body'
        u0, u1 = (-w / 2 - T - .002, w / 2 + T + .002) if name in ('front', 'back') else (zb + T - .004, zf - T + .006)
        wall(side, u0, u1, 0, high, holes[name], out=damp(OCHRE, .72 if name == 'front' else .5), inner=OCHRE_IN, reveal=CREAM,
             ybreaks=(.72 if name == 'front' else .5,))
        for hole in holes[name]:
            if hole[2] > 0:
                casement(g, side, hole, TEAL, CREAM, STONES[2], TIMBER, bars=name == 'front', width=.45)
        gaps = [(-1.55, 1.55)] if name == 'front' else []
        edge = .16 if name in ('front', 'back') else .1
        plinth(g, side, u0 + edge, u1 - edge, .72 if name == 'front' else .5, 11 * n + 3, 2 if name == 'front' else 1,
               gaps=gaps)
    for sx in (-1, 1):
        for sz, part in ((-1, 'body'), (1, 'front-wall')):
            g.part = part
            quoins(g, sx * (w / 2 + T), (zf if sz > 0 else zb) + sz * T, sx, sz, 0, 2.98, 5 + sx + 3 * sz, h=.27)
    g.part = 'front-wall'
    front = sides['front']
    portal(g, front, 0, .2, 2.7, 2.52, '#7a5238', TIMBER, double=True, angle=58)
    # Stone arch over the great door.
    for i in range(9):
        a0, a1 = pi * (i / 9), pi * ((i + .93) / 9)
        out = 1.72 + .03 * (i % 2)
        front.prism([(cos(a) * r, 2.52 + sin(a) * r * .34) for a, r in ((a0, 1.48), (a0, out), (a1, out), (a1, 1.48))],
                    T - .02, T + .085 + .004 * (i % 2), STONES[2] if i % 2 else STONES[0])
    dutch_gable(g, front, 1)
    # Loft hatch, open leaf and hoist.
    front.box(-.62, .62, 3.28, 4.1, T - .02, T + .012, '#2c211b')
    front.frame(-.72, .72, 3.18, 4.2, .12, T - .02, T + .075, CREAM)
    for k in range(3):
        front.box(-.6 + k * .2, -.42 + k * .2, 3.3, 4.08, T + .004, T + .05 + .004 * k, pick(PLANKS, 2, k))
    front.box(-.62, .0, 3.45, 3.54, T + .03, T + .068, IRON, 1)
    front.box(-.62, .0, 3.84, 3.93, T + .03, T + .068, IRON, 1)
    beam(g, (0, 4.42, zf - .1), (0, 4.42, zf + 1.02), .17, TIMBER, .19, bevel=.02)
    beam(g, (0, 3.84, zf + .06), (0, 4.36, zf + .62), .1, TIMBER)
    spin(g, [(.06, -.05), (.15, -.04), (.11, 0), (.15, .04), (.06, .05)], 10, TIMBER_LIGHT, (0, 4.19, zf + .88), 'X')
    for x in (-.07, .07):
        box((x, 4.26, zf + .88), (.025, .22, .09), IRON, material=1).into(g)
    cord(g, [(0, 4.19, zf + 1.04), (0, 3.45, zf + 1.04)], .022)
    cord(g, [(0, 4.19, zf + .72), (.3, 3.4, zf + .3), (.55, 2.95, zf + .14)], .022)
    front.box(.5, .62, 2.9, 3.0, T - .02, T + .09, IRON, 1)
    for dx in (-.24, .24):
        for dz in (-.2, .2):
            cord(g, [(0, 3.47, zf + 1.04), (dx, 3.14, zf + 1.04 + dz)], .013)
    crate(g, 0, 2.68, zf + 1.04, .5, TIMBER_LIGHT, .35)
    for x in (-1.85, 1.85):
        wall_lantern(g, front, x, 2.3)
    # Painted board with an anchor between door and hatch.
    g.part = 'front-wall'
    for x in (-3.0, 3.0):
        front.box(x - .34, x + .34, 2.52, 2.92, T - .02, T + .05, TEAL_DARK)
        front.frame(x - .4, x + .4, 2.48, 2.96, .06, T - .02, T + .075, CREAM)
        for a, b, c, d in ((-.025, .025, 2.56, 2.88), (-.15, .15, 2.78, 2.83), (-.2, -.02, 2.58, 2.63),
                           (.02, .2, 2.58, 2.63)):
            front.box(x + a, x + b, c, d, T + .03, T + .066 + .002 * (c > 2.7) + .002 * (b < 0) + .004 * (a > 0), BRASS, 1)
    for name, u, y, s in (('front', -3.6, 2.2, .8), ('right', 1.3, 2.4, 1.0)):
        g.part = 'front-wall' if name == 'front' else 'body'
        patch(g, sides[name], u, y, int(u * 7) + 9, s)
    # Back gable and loading door.
    g.part = 'body'
    back = sides['back']
    dutch_gable(g, back, 2)
    back.frame(-.6, .6, 3.24, 4.1, .1, T - .02, T + .07, CREAM)
    back.box(-.52, .52, 3.32, 4.02, T - .02, T + .02, TEAL_DARK)
    for k in range(5):
        back.box(-.48 + k * .2, -.33 + k * .2, 3.34, 4.0, T + .005, T + .045, TEAL)
    g.part = 'roof'
    gable_roof(g, 'Z', (0, 0), 9.62, 4.52, 3.0, 4.45, 3, col=.6, row=.9, rafters=False)
    for z in (-2.6, 0, 2.6):
        beam(g, (-4.2, 3.06, z), (4.2, 3.06, z), .14, TIMBER, .16)
        beam(g, (0, 3.1, z), (0, 4.38, z), .13, TIMBER)
    for sx in (-1, 1):
        box((sx * 4.3, 3.05, 0), (.16, .14, 9.55), TIMBER).into(g)
    # Stock.
    g.part = 'body'
    for x in (-2.0, 2.0):
        for z in (-2.6, .9):
            box((x, 1.6, z), (.2, 2.82, .2), TIMBER, bevel=.025).into(g)
            for d in (-1, 1):
                beam(g, (x, 2.3, z), (x + d * .55, 2.95, z), .1, TIMBER_LIGHT)
        beam(g, (x, 2.97, -4.82), (x, 2.97, 4.8), .14, TIMBER, .14)
    for i, (x, z) in enumerate(((-3.6, -4.2), (-2.9, -4.3), (-3.55, -3.45), (3.6, 1.7), (3.0, 1.75))):
        cask(g, x, z, .19, .32, .8)
    for i, (x, z, s, y) in enumerate(((3.55, -4.2, .8, .19), (2.65, -4.3, .7, .19), (3.6, -3.3, .7, .19),
                                      (3.55, -4.2, .55, .985), (3.62, -1.0, .75, .19), (-3.6, 1.6, .8, .19),
                                      (-3.6, 2.5, .7, .19))):
        crate(g, x, y, z, s, TIMBER_LIGHT if i % 2 else '#9a7a52', .08 * i)
    for i, (x, z) in enumerate(((-.9, -4.4), (-.25, -4.45), (-.55, -3.85))):
        sack(g, x, z, .19, .27, i)
    g.part = 'front-wall'
    cask(g, -2.1, zf + .48, 0, .32, .82)
    cask(g, -2.75, zf + .5, 0, .28, .72)
    cask_lying(g, -3.6, .33, zf + .46, .3, .8)
    crate(g, 2.2, 0, zf + .5, .68, TIMBER_LIGHT, .1)
    crate(g, 2.9, 0, zf + .46, .55, '#9a7a52', -.2)
    crate(g, 2.3, .675, zf + .5, .42, '#9a7a52', .4)
    for i, x in enumerate((3.55, 3.98)):
        sack(g, x, zf + .42, 0, .22, i)
    g.socket('entrance', (0, 0, 5.25))
    g.socket('interior', (0, .2, 0))


# -- tavern -------------------------------------------------------------------

def timber(g, side, a, b, width=.13, out=.035, paint=TIMBER):
    """Frame timber lying in a wall face; a and b are (u, y)."""
    beam(g, side.p(a[0], a[1], T), side.p(b[0], b[1], T), width, paint, out * 2 + .001 * (width * 100 % 3))


def tavern(g):
    w, zb, zf = 3.9, -2.4, 2.3
    g.part = 'body'
    plank_floor(g, -w / 2 + .02, w / 2 - .02, zb + .02, zf - .02, .2, .15, 11, .36)
    sides = dict(back=Side(g, 'Z', zb, -1), front=Side(g, 'Z', zf, 1), right=Side(g, 'X', w / 2, 1),
                 left=Side(g, 'X', -w / 2, -1))
    holes = dict(front=[(-1.6, -1.0, 1.05, 2.1), (1.0, 1.6, 1.05, 2.1), (-.62, .62, -.1, 2.37)],
                 back=[(-.45, .45, 1.15, 2.1)], right=[(.5, 1.4, 1.1, 2.1)], left=[(-1.5, -.6, 1.1, 2.1), (.5, 1.4, 1.1, 2.1)])
    for n, (name, side) in enumerate(sides.items()):
        g.part = 'front-wall' if name == 'front' else 'body'
        u0, u1 = (-w / 2 - T - .002, w / 2 + T + .002) if name in ('front', 'back') else (zb + T - .004, zf - T + .006)
        wall(side, u0, u1, 0, 2.74, holes[name], out=PLASTER, inner=OCHRE_IN, reveal=CREAM)
        for hole in holes[name]:
            if hole[2] > 0:
                casement(g, side, hole, RED, CREAM, STONES[2], TIMBER, width=.16 if name == 'front' else .42)
        edge = .16 if name in ('front', 'back') else .1
        plinth(g, side, u0 + edge, u1 - edge, .72, 13 * n + 5, 2, gaps=[(-.78, .78)] if name == 'front' else [])
    for sx in (-1, 1):
        for z, sz, part in ((zb, -1, 'body'), (zf, 1, 'front-wall')):
            g.part = part
            quoins(g, sx * (w / 2 + T), z + sz * T, sx, sz, 0, 2.7, 9 + sx + 3 * sz, h=.27)
    g.part = 'front-wall'
    front = sides['front']
    portal(g, front, 0, .2, 1.24, 2.16, '#8a3b32', TIMBER, angle=64)
    wall_lantern(g, front, -.82, 1.85)
    wall_lantern(g, front, .82, 1.85)
    # Sign on a wrought bracket.
    y = 2.52
    beam(g, (1.9, y, zf + .14), (2.98, y, zf + .14), .08, IRON, material=1)
    cord(g, [(1.98, y - .62, zf + .14), (2.3, y - .36, zf + .14), (2.62, y - .04, zf + .14)], .028, IRON, material=1)
    for x in (2.28, 2.78):
        cord(g, [(x, y, zf + .14), (x, y - .2, zf + .14)], .012, IRON, material=1)
    cube(g, 2.16, 2.9, y - .76, y - .18, zf + .11, zf + .17, TIMBER_LIGHT)
    for z, s in ((zf + .17, 1), (zf + .11, -1)):
        def plate(x0, x1, y0, y1, paint, depth, material=0):
            a, b = sorted((z - s * .012, z + s * depth))
            cube(g, x0, x1, y0, y1, a, b, paint, material)
        for x0, x1, y0, y1 in ((2.19, 2.87, y - .22, y - .17), (2.19, 2.87, y - .77, y - .72)):
            plate(x0, x1, y0, y1, TIMBER, .02)
        plate(2.36, 2.62, y - .66, y - .36, BRASS, .03, 1)
        plate(2.6, 2.72, y - .46, y - .41, BRASS, .026, 1)
        plate(2.6, 2.72, y - .61, y - .56, BRASS, .026, 1)
        plate(2.68, 2.73, y - .59, y - .43, BRASS, .028, 1)
        plate(2.34, 2.64, y - .38, y - .3, CREAM, .036)
    # Bench, casks and a keg table out front.
    g.part = 'front-wall'
    cube(g, .88, 1.95, .46, .54, zf + .3, zf + .66, TIMBER_LIGHT, bevel=.015)
    for x in (.98, 1.82):
        cube(g, x - .05, x + .05, 0, .475, zf + .34, zf + .62, TIMBER)
    mug(g, 1.62, .545, zf + .48)
    cask(g, -1.35, zf + .72, 0, .34, .8)
    mug(g, -1.42, .81, zf + .72)
    mug(g, -1.22, .81, zf + .86)
    stool(g, -1.95, zf + 1.02, 0)
    stool(g, -.82, zf + 1.18, 0)
    g.part = 'body'
    cask_lying(g, 2.32, .33, -1.35, .3, .82, 'Z')
    cask_lying(g, 2.32, .33, -.48, .3, .82, 'Z')
    cask_lying(g, 2.3, .85, -.9, .27, .8, 'Z')
    for z in (-1.62, -1.1, -.7, -.2):
        cube(g, 2.06, 2.58, 0, .08, z - .06, z + .06, TIMBER)
    patch(g, sides['right'], -1.5, 1.7, 4, .9)
    patch(g, sides['back'], 1.1, 1.3, 8, 1.1)
    # Taproom.
    cube(g, -1.82, .5, .19, 1.1, -1.5, -1.12, TIMBER)
    cube(g, -1.86, .58, 1.08, 1.18, -1.56, -1.02, TIMBER_LIGHT, bevel=.015)
    for x in (-1.5, -.9, -.3, .2):
        cube(g, x - .2, x + .2, .34, .96, -1.135, -1.095, TIMBER_LIGHT)
    for y in (1.35, 1.85):
        cube(g, -1.72, .2, y, y + .06, -2.33, -2.06, TIMBER_LIGHT)
        for i in range(7):
            x = -1.55 + i * .26
            spin(g, [(.06, y + .05), (.065, y + .25), (.025, y + .31), (.028, y + .39), (0, y + .39)], 6,
                 pick(('#3f6b4a', '#6b3f2e', '#8a6a34'), int(y * 3), i), (x, 0, -2.19), material=2)
    cask_lying(g, 1.25, .55, -1.95, .34, .72)
    cube(g, .98, 1.52, .19, .34, -2.2, -1.7, TIMBER)
    for x, z in ((-.95, .7), (.9, -.1)):
        spin(g, [(.3, .19), (.07, .28), (.06, .85), (.5, .88), (.52, .95), (0, .96)], 9, TIMBER_LIGHT, (x, 0, z))
        mug(g, x + .15, .955, z + .1)
        for dx, dz in ((-.68, .1), (.45, .55)):
            stool(g, x + dx, z + dz, .19)
    for i in range(3):
        stool(g, -1.45 + i * .7, -.75, .19, .62)
    # Upper storey (lifts off with the roof).
    g.part = 'roof'
    uw, uz0, uz1, y0, y1 = 4.2, -2.52, 2.56, 2.72, 3.88
    cube(g, -uw / 2 - .032, uw / 2 + .032, y0, y0 + .17, uz0 - .02, uz1 + .02, TIMBER)
    for i in range(8):
        x = -1.82 + i * .52
        cube(g, x - .07, x + .07, y0 - .11, y0 + .015, uz1 - .12, uz1 + .13, TIMBER_LIGHT)
    for x in (-1.82, -.6, .6, 1.82):
        beam(g, (x, 2.32, zf + .06), (x, 2.74, uz1 - .02), .1, TIMBER)
    upper = dict(back=Side(g, 'Z', uz0 + T, -1), front=Side(g, 'Z', uz1 - T, 1),
                 right=Side(g, 'X', uw / 2 - T, 1), left=Side(g, 'X', -uw / 2 + T, -1))
    uholes = dict(front=[(-1.3, -.55, 3.08, 3.62), (.55, 1.3, 3.08, 3.62)], back=[(-.4, .4, 3.08, 3.62)],
                  right=[(-.4, .4, 3.08, 3.62)], left=[(-.4, .4, 3.08, 3.62)])
    for name, side in upper.items():
        u0, u1 = (-uw / 2 - .003, uw / 2 + .003) if name in ('front', 'back') else (uz0 + 2 * T - .004, uz1 - 2 * T + .004)
        wall(side, u0, u1, y0 + .15, y1 if name in ('front', 'back') else y1 - .002, uholes[name], out='#e0b56c', inner=OCHRE_IN, reveal=CREAM)
        for hole in uholes[name]:
            casement(g, side, hole, RED if name == 'front' else None, CREAM, TIMBER_LIGHT, None, width=.22)
        a, b = u0 + .08, u1 - .08
        end = .05 if name in ('front', 'back') else .08
        timber(g, side, (a - end, y1 - .06), (b + end, y1 - .06), .14, .04)
        timber(g, side, (a - end, y0 + .22), (b + end, y0 + .22), .13, .045)
        posts = [a, b] + [h[0] - .09 for h in uholes[name]] + [h[1] + .09 for h in uholes[name]]
        for i, u in enumerate(sorted(posts)):
            timber(g, side, (u + .015 * (i % 2), y0 + .2), (u - .012 * (i % 3), y1 - .08), .11, .03 + .002 * (i % 2))
        if name in ('front', 'back'):
            timber(g, side, (a + .05, y0 + .25), (a + .62, y1 - .1), .1, .024)
            timber(g, side, (b - .05, y0 + .25), (b - .66, y1 - .1), .1, .024)
        else:
            for s, u in ((1, a + .1), (-1, b - .1)):
                timber(g, side, (u, y0 + .25), (u + s * 1.35, y1 - .12), .1, .024)
                timber(g, side, (u + s * .1, y1 - .14), (u + s * 1.25, y0 + .28), .09, .022)
    # Gables with their own frame.
    ridge, eave, half = 5.3, 3.84, 2.44
    for z, out in ((uz0 + T, -1), (uz1 - T, 1)):
        side = Side(g, 'Z', z, out)
        side.prism([(-uw / 2, y1 - .03), (uw / 2, y1 - .03), (0, ridge - .12)], -T + .004, T - .002, '#e0b56c')
        timber(g, side, (-1.9, y1 + .03), (1.9, y1 + .03), .12, .036)
        timber(g, side, (0, y1), (.04, ridge - .3), .12, .03)
        timber(g, side, (-1.0, y1), (-.08, y1 + .72), .1, .024)
        timber(g, side, (1.06, y1), (.12, y1 + .72), .1, .022)
        timber(g, side, (-.72, y1 + .72), (.74, y1 + .78), .09, .042)
    gable_roof(g, 'Z', (0, .02), 5.6, half, eave, ridge, 21, paints=TILES, sag_depth=.14, col=.37, row=.55)
    # Crooked chimney.
    for i in range(6):
        y = 4.0 + i * .27
        cube(g, -1.5 - .012 * i, -.92 - .012 * i, y, y + .282, -1.5 + .008 * i, -.94 + .008 * i,
             pick(BRICK, 4, i), bevel=.018)
    cube(g, -1.66, -.9, 5.6, 5.72, -1.52, -.82, STONES[1], bevel=.02)
    spin(g, [(.13, 5.7), (.1, 5.9), (.075, 5.9), (.075, 5.74)], 8, TILES[1], (-1.28, 0, -1.17))
    # The whole upper house leans a little.
    part = g.parts['roof']
    part['vertices'] = [(x + .045 * (y - y0) if y > y0 else x, y, z) for x, y, z in part['vertices']]
    g.socket('entrance', (0, 0, 2.75))
    g.socket('interior', (0, .2, 0))
