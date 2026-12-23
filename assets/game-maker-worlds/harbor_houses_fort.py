"""Naval quarters: a lime-washed stone fort house with battery and flag (MIT)."""
from math import cos, sin, tau, pi
from mathutils import Vector
from buildkit import prism, Side, wall, T
from solids import Solid
from harbor_kit import STONES, TEAL, TIMBER, TIMBER_LIGHT, cube
from harbor_houses_kit import (BRASS, CREAM, NAVY, beam, bunk, casement, cask, crate, damp, flag, hip_cap, mug,
    patch, plank_floor, plinth, poly, portal, quoins, slate_slope, spin, stool, table, wall_lantern)

LIME = '#e9e0c8'
LIME_IN = '#cbbb96'
LEAD = '#8d9ca8'
BLUE_ROOF = ('#56708a', '#4b647d', '#637d96', '#46607a')


def cannon(g, x, z, y=0.0):
    """Iron gun on a naval carriage, muzzle towards +Z."""
    for sx in (-1, 1):
        cheek = [(z - .48, y + .12), (z + .32, y + .12), (z + .32, y + .44), (z + .08, y + .44),
                 (z + .08, y + .36), (z - .2, y + .36), (z - .2, y + .28), (z - .48, y + .28)]
        poly(g, cheek, x + sx * .2 - .045, x + sx * .2 + .045, '#8a3b30', 'X')
        for dz, r in ((-.33, .13), (.22, .16)):
            spin(g, [(.04, x + sx * .25 - .05), (r, x + sx * .25 - .045), (r, x + sx * .25 + .045),
                     (.04, x + sx * .25 + .05)], 8, TIMBER, (0, y + r, z + dz), 'X')
    for dz, r in ((-.33, .13), (.22, .16)):
        beam(g, (x - .315, y + r, z + dz), (x + .315, y + r, z + dz), .07, TIMBER)
    cube(g, x - .2, x + .2, y + .14, y + .2, z - .42, z + .28, TIMBER)
    spin(g, [(0, -.66), (.05, -.62), (.06, -.55), (.15, -.5), (.17, -.45), (.16, -.4), (.135, -.05), (.145, -.02),
             (.115, .02), (.095, .52), (.12, .56), (.115, .62), (.065, .62), (.06, .45), (0, .45)],
         8, '#343c42', (x, y + .47, z + .02), 'Z', 1)


def merlons(g, side, u0, u1, y, seed):
    """Parapet wall with embrasures and weathered caps."""
    side.box(u0, u1, y, y + .34, -.15, .1, LIME)
    count = max(2, int((u1 - u0) / 1.12))
    step = (u1 - u0) / count
    for i in range(count):
        a, b = u0 + step * i + step * .18, u0 + step * (i + 1) - step * .18
        side.box(a, b, y + .33, y + .72, -.146, .096, LIME)
        side.box(a - .05, b + .05, y + .71, y + .81, -.19, .14, STONES[2] if i % 2 else STONES[0])


def turret(g, x, z, seed):
    """Corbelled sentry turret with a pointed tiled cap."""
    spin(g, [(.12, 2.62), (.36, 2.95), (.44, 3.0), (.44, 3.14), (.58, 3.38), (.58, 3.46), (0, 3.46)], 10,
         [STONES[1], STONES[0], STONES[2], STONES[0], STONES[2], STONES[2]], (x, 0, z))
    spin(g, [(.5, 3.43), (.5, 4.36), (0, 4.36)], 10, LIME, (x, 0, z))
    for k in range(4):
        a = tau * k / 4 + pi / 4
        c = Vector((x + sin(a) * .497, 3.95, z + cos(a) * .497))
        t = Vector((cos(a), 0, -sin(a)))
        n = Vector((sin(a), 0, cos(a)))
        prism(g, [c + t * u + n * -.05 + Vector((0, v, 0)) for u, v in ((-.07, -.2), (.07, -.2), (.07, .2), (-.07, .2))],
              [c + t * u + n * .015 + Vector((0, v, 0)) for u, v in ((-.07, -.2), (.07, -.2), (.07, .2), (-.07, .2))], '#27333b')
    spin(g, [(.56, 4.32), (.6, 4.42), (0, 4.42)], 10, STONES[2], (x, 0, z))
    spin(g, [(.62, 4.4), (.4, 4.75), (.14, 5.18), (0, 5.3)], 10,
         [BLUE_ROOF[0], BLUE_ROOF[2], BLUE_ROOF[1]], (x, 0, z))
    spin(g, [(.06, 5.26), (.04, 5.34), (.08, 5.4), (0, 5.48)], 7, BRASS, (x, 0, z), material=1)


def naval_quarters(g):
    w, zb, zf, high = 8.4, -4.9, 4.6, 3.3
    g.part = 'body'
    plank_floor(g, -w / 2 + .02, w / 2 - .02, zb + .02, zf - .02, .2, .15, 17, .42)
    sides = dict(back=Side(g, 'Z', zb, -1), front=Side(g, 'Z', zf, 1), right=Side(g, 'X', w / 2, 1),
                 left=Side(g, 'X', -w / 2, -1))
    wins = [(-3.1, -2.3, 1.3, 2.35), (2.3, 3.1, 1.3, 2.35)]
    holes = dict(front=wins + [(-.95, .95, -.1, 2.62)], back=wins,
                 right=[(-3.1, -2.3, 1.3, 2.35), (-.55, .25, 1.3, 2.35), (2.0, 2.8, 1.3, 2.35)],
                 left=[(-3.1, -2.3, 1.3, 2.35), (-.55, .25, 1.3, 2.35), (2.0, 2.8, 1.3, 2.35)])
    for n, (name, side) in enumerate(sides.items()):
        g.part = 'front-wall' if name == 'front' else 'body'
        u0, u1 = (-w / 2 - T - .002, w / 2 + T + .002) if name in ('front', 'back') else (zb + T - .004, zf - T + .006)
        top = high if name in ('front', 'back') else high - .002
        foot = .7 if name == 'front' else .52
        wall(side, u0, u1, 0, top, holes[name], out=damp(LIME, foot), inner=LIME_IN, reveal=STONES[2], ybreaks=(foot,))
        for hole in holes[name]:
            if hole[2] > 0:
                casement(g, side, hole, TEAL, CREAM, STONES[2], STONES[0], bars=name == 'front', width=.38)
        gaps = [(-1.22, 1.22)] if name == 'front' else []
        edge = .16 if name in ('front', 'back') else .1
        plinth(g, side, u0 + edge, u1 - edge, foot, 19 * n + 2,
               2 if name == 'front' else 1, gaps=gaps)
        side.box(u0 - .05, u1 + .05, high - .12 - .002 * (n > 1), high + .03 - .002 * (n > 1), T - .03, T + .11, STONES[2])
    for sx in (-1, 1):
        for sz, part in ((-1, 'body'), (1, 'front-wall')):
            g.part = part
            quoins(g, sx * (w / 2 + T), (zf if sz > 0 else zb) + sz * T, sx, sz, 0, 3.15, 5 + sx + 3 * sz)
    for name, u, y, s in (('front', -1.6, 2.75, .8), ('right', 1.25, 2.6, 1.0)):
        g.part = 'front-wall' if name == 'front' else 'body'
        patch(g, sides[name], u, y, int(u * 9) + 30, s)
    # Stone portal with arched head and a crowned crest.
    g.part = 'front-wall'
    front = sides['front']
    portal(g, front, 0, .2, 1.86, 2.42, '#3f5f7d', STONES[2], double=True, angle=60)
    for s in (-1, 1):
        x = s * 1.2
        for i in range(8):
            y = i * .33
            front.box(x - .2 - .02 * (i % 2), x + .2 + .02 * (i % 2), y + .006, y + .324, T - .02,
                      T + .14 + .004 * (i % 2), STONES[0] if i % 2 else STONES[2])
    front.prism([(-1.55, 2.62), (1.55, 2.62), (1.55, 2.86), (.62, 2.86), (0, 3.5), (-.62, 2.86), (-1.55, 2.86)],
                T - .03, T + .15, STONES[2])
    front.prism([(-1.66, 2.85), (-.62, 2.85), (0, 3.47), (.62, 2.85), (1.66, 2.85), (1.66, 2.95), (.66, 2.95),
                 (0, 3.62), (-.66, 2.95), (-1.66, 2.95)], T - .04, T + .2, STONES[0])
    crest = Side(g, 'Z', zf + T + .145, 1)
    crest.prism([(-.25, 3.16), (0, 2.68), (.25, 3.16)], -.02, .045, NAVY)
    crest.prism([(-.25, 3.15), (.25, 3.15), (.25, 3.24), (-.25, 3.24)], -.025, .052, BRASS, 1)
    for a, b, c, d in ((-.022, .022, 2.82, 3.12), (-.11, .11, 3.02, 3.06), (-.13, -.01, 2.85, 2.89), (.01, .13, 2.85, 2.89)):
        crest.box(a, b, c, d, .02, .06 + .002 * (c > 2.9) + .003 * (a > 0) + .005 * (b < 0), BRASS, 1)
    for s in (-1, 1):
        wall_lantern(g, front, s * 1.78, 2.05)
    front.box(-1.2, 1.2, 0, .1, T, T + .5, STONES[1])
    # Battery, shot and sentry gear on the forecourt.
    for x in (-2.35, 2.35):
        cannon(g, x, zf + .72, 0)
    for x in (-3.35, 1.72):
        for i, (dx, dz, y) in enumerate(((0, 0, .09), (.18, 0, .09), (.09, .12, .22))):
            spin(g, [(0, y - .09), (.065, y - .065), (.092, y), (.065, y + .065), (0, y + .09)], 8, '#343c42',
                 (x + dx, 0, zf + .45 + dz), material=1)
    cask(g, 3.55, zf + .5, 0, .3, .8)
    crate(g, -3.9, 0, zf + .46, .55, TIMBER_LIGHT, .15)
    # Flag of the station.
    x, z = 5.36, 3.7
    spin(g, [(.34, 0), (.3, .22), (.16, .26), (.16, .34), (0, .34)], 8, STONES[0], (x, 0, z))
    spin(g, [(.085, .3), (.055, 5.0), (0, 5.02)], 8, TIMBER, (x, 0, z))
    spin(g, [(.05, 4.98), (.085, 5.06), (.05, 5.13), (0, 5.15)], 7, BRASS, (x, 0, z), material=1)
    flag(g, x, 4.92, z - .02, 1.75, 1.05, NAVY, CREAM, (-.15, 0, -1))
    # Roof terrace: parapet, turrets and a low hipped roof; lifts off as one.
    g.part = 'roof'
    cube(g, -w / 2 - .06, w / 2 + .06, high + .008, high + .16, zb - .06, zf + .06, '#a8997c')
    ps = dict(back=Side(g, 'Z', zb, -1), front=Side(g, 'Z', zf, 1), right=Side(g, 'X', w / 2, 1),
              left=Side(g, 'X', -w / 2, -1))
    merlons(g, ps['front'], -w / 2 + .3, w / 2 - .3, high + .02, 1)
    merlons(g, ps['back'], -w / 2 - .12, w / 2 + .12, high + .02, 2)
    merlons(g, ps['right'], zb + .15, zf - .3, high + .024, 3)
    merlons(g, ps['left'], zb + .15, zf - .3, high + .024, 4)
    for sx in (-1, 1):
        turret(g, sx * (w / 2 + .02), zf + .02, 3 + sx)
    # Low hipped slate roof with lead strips behind the parapet.
    ex, z0, z1, base, top = 3.55, zb + .55, zf - .75, high + .14, 4.72
    cz, r = (z0 + z1) / 2, 1.2
    verts = [(-ex, base, z0), (ex, base, z0), (ex, base, z1), (-ex, base, z1), (0, top - .06, cz - r),
             (0, top - .06, cz + r)]
    Solid(verts, [(3, 2, 1, 0), (0, 1, 4), (1, 2, 5, 4), (2, 3, 5), (3, 0, 4, 5)], '#3f566d').recalc().into(g)
    long, short = z1 - z0, 2 * ex
    for sign in (-1, 1):
        corner = Vector((sign * ex, base + .03, z0 if sign > 0 else z1))
        along = Vector((0, 0, 1 if sign > 0 else -1))
        end = long / 2 - r
        slate_slope(g, corner, along, Vector((-sign * ex, top - base - .03, 0)), long, 8, .5, 50 + sign, BLUE_ROOF, end)
        z_eave = z0 if sign < 0 else z1
        corner = Vector((ex if sign < 0 else -ex, base + .03, z_eave))
        slate_slope(g, corner, Vector((-1 if sign < 0 else 1, 0, 0)),
                    Vector((0, top - base - .03, (cz - r if sign < 0 else cz + r) - z_eave)), short, 8, .5, 60 + sign,
                    BLUE_ROOF, short / 2)
    hip_cap(g, (0, top + .04, cz - r - .08), (0, top + .04, cz + r + .08), LEAD, .16)
    for x, z, end_z in ((-ex, z0, cz - r), (ex, z0, cz - r), (-ex, z1, cz + r), (ex, z1, cz + r)):
        hip_cap(g, (x, base + .06, z), (0, top + .05, end_z), LEAD)
    for sz in (-r, r):
        spin(g, [(.1, top + .08), (.06, top + .2), (.1, top + .28), (0, top + .38)], 7, BRASS, (0, 0, cz + sz), material=1)
    # Quarters inside: bunks, arms rack, mess table and sea chests.
    g.part = 'body'
    for i, z in enumerate((-3.7, -1.55, .6)):
        bunk(g, -3.45, z, .19, '#3f5f7d' if i % 2 else '#8a3b32', 1.8, .82)
        cube(g, -3.75, -3.15, .19, .565, z + .98, z + 1.28, TIMBER)
    cube(g, -1.9, 2.5, .19, .208, -2.9, .9, '#8a3b32')
    cube(g, -1.6, 2.2, .196, .214, -2.6, .6, '#3f5f7d')
    table(g, 1.2, -1.2, .19, 1.1, 2.3, .74)
    for z in (-1.8, -.6):
        stool(g, .35, z, .19)
        stool(g, 2.05, z, .19)
        mug(g, 1.2 + .2 * (z > -1), .93, z) if z < -1 else None
    cube(g, 3.82, 4.08, .19, .34, -3.9, -1.7, TIMBER)
    cube(g, 3.9, 4.1, 1.35, 1.45, -3.9, -1.7, TIMBER)
    for i in range(7):
        z = -3.7 + i * .3
        beam(g, (3.86, .33, z), (3.99, 1.62, z), .06, TIMBER_LIGHT)
        beam(g, (3.93, 1.05, z + .035), (4.0, 1.85, z + .035), .026, '#343c42', material=1)
    g.socket('entrance', (0, 0, 5.25))
    g.socket('interior', (0, .2, 0))
