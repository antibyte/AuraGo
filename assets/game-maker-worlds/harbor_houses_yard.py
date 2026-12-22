"""Shipyard: a hull in frames on its slipway, timber crane and workshop (MIT).

The hull lines come from ship_hulls.Hull, the loft of the sailing ships.
"""
from math import cos, sin, tau
from mathutils import Vector
from buildkit import prism, Side, wall, T
from solids import tone, Solid
from ship_hulls import Hull
from harbor_kit import IRON, PLASTER, ROPE, STONES, TEAL, TEAL_DARK, TIMBER, TIMBER_LIGHT, cube, pick, rnd
from harbor_houses_kit import (BRASS, CREAM, beam, casement, cask, coil, cord, damp, gable_roof, lantern,
    plank_floor, plinth, poly, portal, quoins, spin, wall_lantern)

FRESH = ('#c29362', '#b08256', '#cba06c', '#a5784e')
OAK = '#8d6240'
SAND = '#c4aa7c'
LENGTH = 7.4
CENTRE = (-2.3, .45)


def lines():
    return Hull(LENGTH, plan=[(-.5, .62), (-.4, .98), (-.2, 1.28), (.02, 1.36), (.2, 1.2), (.33, .9), (.43, .5), (.5, .05)],
                keel=[(-.5, -.75), (-.38, -1.12), (.28, -1.12), (.42, -.85), (.5, -.25)], decks=[(-.5, .55, 1.0)],
                strakes=[(.3, 0, OAK), (.55, 0, OAK)], sheer=(.5, .42), rake=(.55, .2))


def slip(z):
    """Lift of the launching ways at z: the stern lies higher than the bow."""
    return (CENTRE[1] - z) * .065


def hull_point(hull, u, y, side, out=0.0):
    x = hull.x_at(u, y) + out
    z = CENTRE[1] + u * LENGTH + hull.shift(u, y)
    return Vector((CENTRE[0] + side * x, y + 2.02 + slip(z), z))


def height(hull, u, share):
    keel = hull.keel_y(u)
    return keel + (hull.rail_y(u) - keel) * share


def strake(g, hull, side, f0, f1, stations, paint, out=.04, thick=.052):
    verts, faces = [], []
    for u in stations:
        for share, o in ((f0, out + thick), (f1, out + thick), (f1, out), (f0, out)):
            verts.append(hull_point(hull, u, height(hull, u, share), side, o))
    n = len(stations)
    faces.append([3, 2, 1, 0])
    faces.append([(n - 1) * 4 + k for k in range(4)])
    for i in range(n - 1):
        a, b = i * 4, i * 4 + 4
        faces += [[a + k, a + (k + 1) % 4, b + (k + 1) % 4, b + k] for k in range(4)]
    Solid(verts, faces, paint).recalc().into(g)


def framed_hull(g):
    hull = lines()
    stations = [-.47, -.4, -.33, -.26, -.19, -.12, -.05, .02, .09, .16, .23, .3, .37, .43]
    shares = (0, .06, .16, .32, .52, .76, 1.0)
    for i, u in enumerate(stations):
        top = 1.03 + .035 * rnd(3, i)
        port = [hull_point(hull, u, height(hull, u, s * top), -1) for s in reversed(shares[1:])]
        keel = [hull_point(hull, u, height(hull, u, 0), 0)]
        keel[0].x = CENTRE[0]
        right = [hull_point(hull, u, height(hull, u, s * top), 1) for s in shares[1:]]
        cord(g, port + keel + right, .066, pick(('#9d704a', '#8d6240', '#a87a52'), 5, i), 4)
    dense = [-.498, -.47, -.4, -.3, -.19, -.05, .09, .23, .33, .4, .45, .48]
    # Planking climbs strake by strake; the landward side is further along.
    for side, rows in ((-1, 7), (1, 4)):
        for k in range(rows):
            f0 = .03 + k * .09
            strake(g, hull, side, f0, f0 + .083, dense, FRESH[(k * 3 + (side > 0)) % 4],
                   thick=.052 + .002 * (k % 2))
    strake(g, hull, 1, .64, .72, dense, '#6e4b33', .05, .06)
    for side in (-1, 1):
        strake(g, hull, side, .9, .935, dense, TIMBER, .055, .04)
    # A loose plank being fitted: its aft end still springs off the frames.
    verts = []
    for u, gap in ((-.3, .34), (-.12, .2), (.06, .06), (.23, .04)):
        for share, o in ((.4, .09), (.483, .09), (.483, .04), (.4, .04)):
            verts.append(hull_point(hull, u, height(hull, u, share), 1, o + gap))
    faces = [[3, 2, 1, 0], [12, 13, 14, 15]]
    for i in range(3):
        a, b = i * 4, i * 4 + 4
        faces += [[a + k, a + (k + 1) % 4, b + (k + 1) % 4, b + k] for k in range(4)]
    Solid(verts, faces, FRESH[2]).recalc().into(g)
    # Keel, stem, sternpost and deck beams.
    def centre(u, y):
        p = hull_point(hull, u, y, 0)
        p.x = CENTRE[0]
        return p
    us = (-.5, -.38, -.2, 0, .2, .32, .42, .47, .5)
    cord(g, [centre(u, hull.keel_y(u) - .07) for u in us], .12, TIMBER, 4)
    for u, extra in ((.5, .35), (-.5, .25)):
        y0, y1 = hull.keel_y(u), hull.rail_y(u) + extra
        cord(g, [centre(u, y0 - .1 + (y1 - y0 + .1) * t) for t in (0, .2, .45, .72, 1)], .11, TIMBER, 4)
    for y in (.25, .75, 1.15):
        a, b = hull_point(hull, -.485, y, -1, .06), hull_point(hull, -.485, y, 1, .06)
        beam(g, a, b, .11, OAK, .09)
    for u in (-.33, -.12, .09, .3):
        y = height(hull, u, .72)
        beam(g, hull_point(hull, u, y, -1), hull_point(hull, u, y, 1), .09, OAK, .11)
    # Keel blocks and the shores that hold her upright.
    for i, u in enumerate((-.38, -.22, -.06, .1, .26)):
        z = CENTRE[1] + u * LENGTH
        top = centre(u, hull.keel_y(u) - .07).y - .08
        low = .2 + max(0.0, .32 + slip(z) * 1.1 - .2) * .0
        y, k = low - .004, 0
        while y < top - .01:
            h = min(.17, top - y)
            wide = (.62, .5)[k % 2]
            deep = (.34, .46)[k % 2]
            cube(g, CENTRE[0] - wide / 2, CENTRE[0] + wide / 2, y, min(top + .03, y + h + .006),
                 z - deep / 2, z + deep / 2, pick((TIMBER, TIMBER_LIGHT, OAK), i, k))
            y += h
            k += 1
    for u in (-.33, -.05, .23):
        for side in (-1, 1):
            share = .5 if side < 0 else .3
            head = hull_point(hull, u, height(hull, u, share), side, .08)
            foot = Vector((CENTRE[0] + side * (1.92 if side < 0 else 1.62), .2, head.z + .12))
            beam(g, foot + Vector((0, .02, 0)), head, .11, TIMBER_LIGHT)
            cube(g, foot.x - .14, foot.x + .14, .19, .27, foot.z - .14, foot.z + .14, TIMBER)


def slipway(g):
    for side in (-1, 1):
        x = CENTRE[0] + side * .72
        beam(g, (x, .47 + slip(-4.2), -4.2), (x, .47 + slip(5.6), 5.6), .2, TIMBER, .18)
        beam(g, (x, .47 + slip(5.6), 5.55), (x, .13, 6.95), .19, TIMBER, .165)
    for i in range(14):
        z = -4.0 + i * .73
        top = max(.11, .4 + slip(z))
        cube(g, CENTRE[0] - 1.15, CENTRE[0] + 1.15, max(0.0, top - .16), top, z - .11, z + .11,
             OAK if i % 2 else TIMBER)
        if top - .16 > .21 and z <= 5.2:
            for side in (-1, 1):
                x = CENTRE[0] + side * .9
                cube(g, x - .12, x + .12, .19, top - .145, z - .1, z + .1, TIMBER_LIGHT)


def crane(g):
    x, z = 3.55, 2.75
    for a, b in (((x - .9, z), (x + .9, z)), ((x, z - .9), (x, z + .9))):
        beam(g, (a[0], .28 + .004 * (a[1] != z), a[1]), (b[0], .28 + .004 * (a[1] != z), b[1]), .2, TIMBER, .17)
    beam(g, (x, .2, z), (x, 5.9, z), .26, OAK, bevel=.03)
    for dx, dz in ((.8, 0), (-.8, 0), (0, .8), (0, -.8)):
        beam(g, (x + dx, .32, z + dz), (x + dx * .1, 2.1, z + dz * .1), .13, TIMBER)
    tip = Vector((-1.35, 5.75, 1.55))
    root = Vector((x, 3.55, z))
    beam(g, root, tip, .17, OAK, .2)
    beam(g, (x, 2.5, z), root.lerp(tip, .34), .12, TIMBER)
    spin(g, [(.19, 5.82), (.21, 5.92), (.1, 6.05), (0, 6.07)], 8, IRON, (x, 0, z), material=1)
    cord(g, [(x, 5.9, z), tuple(tip + Vector((0, .09, 0)))], .028)
    cord(g, [(x, 5.9, z), (x + .95, .3, z - .7)], .024)
    spin(g, [(.05, -.09), (.17, -.07), (.11, 0), (.17, .07), (.05, .09)], 10, TIMBER_LIGHT,
         tuple(tip + Vector((0, -.1, 0))), 'Z')
    # A new frame timber hanging over the hull.
    hook = Vector((tip.x - .16, 4.55, tip.z))
    cord(g, [tuple(tip + Vector((-.16, -.1, 0))), tuple(hook)], .022)
    for dx in (-.55, .55):
        cord(g, [tuple(hook + Vector((0, .02, 0))), (hook.x + dx, 4.02 + abs(dx) * .12, hook.z)], .018)
    cord(g, [(hook.x + dx, y, hook.z) for dx, y in ((-.95, 4.4), (-.6, 4.06), (0, 3.93), (.6, 4.06), (.95, 4.4))],
         .1, FRESH[0], 4, 2)
    # Fall to the winch and the treadwheel that drives it.
    cord(g, [tuple(tip + Vector((.17, -.1, 0))), (x - .16, 3.75, z), (x - .17, 1.35, z + .06)], .022)
    spin(g, [(.14, -.52), (.14, .6), (0, .6)], 10, TIMBER_LIGHT, (x - .02, 1.3, z), 'X')
    for k in range(5):
        spin(g, [(.165, -.42 + k * .07), (.17, -.385 + k * .07), (.145, -.355 + k * .07)], 10, ROPE, (x - .02, 1.3, z), 'X')
    cx, cy, radius = x + .62, 1.3, 1.02
    for dx in (-.19, .19):
        cord(g, [(cx + dx, cy + radius * sin(tau * k / 14), z + radius * cos(tau * k / 14)) for k in range(14)],
             .07, OAK, 4, closed=True)
        for k in range(4):
            a = tau * k / 8 + .2
            beam(g, (cx + dx * (1.05 + .03 * k), cy + radius * sin(a), z + radius * cos(a)),
                 (cx + dx * (1.05 + .03 * k), cy - radius * sin(a), z - radius * cos(a)), .075, TIMBER_LIGHT, .06)
    for k in range(14):
        a = tau * (k + .5) / 14
        y, dz = cy + radius * .985 * sin(a), z + radius * .985 * cos(a)
        beam(g, (cx - .25, y, dz), (cx + .25, y, dz), .09, FRESH[k % 4], .05)
    spin(g, [(.09, cx - .34), (.12, cx - .3), (.12, cx + .3), (.09, cx + .34), (0, cx + .34)], 8, IRON,
         (0, cy, z), 'X', 1)
    for dz in (-.45, .45):
        beam(g, (cx + .3, .2, z + dz), (cx + .3 + .008 * (dz > 0), cy + .04, z + dz * .08), .11, TIMBER)


def workshop(g):
    x0, x1, z0, z1, high = 1.35, 4.3, -5.0, -1.05, 2.55
    cx = (x0 + x1) / 2
    plank_floor(g, x0 + .02, x1 - .02, z0 + .02, z1 - .02, .232, .06, 23, .38)
    back, right, front = Side(g, 'Z', z0, -1), Side(g, 'X', x1, 1), Side(g, 'Z', z1, 1)

    def boards(u, y):
        return ('#b99a70', '#ad8d63', '#c4a57a')[int(u * 4.1 + 40) % 3]
    g.part = 'body'
    wall(back, x0 - T - .002, x1 + T + .002, 0, high, [(2.35, 3.25, 1.25, 2.05)], out=damp(PLASTER, .55), ybreaks=(.55,), inner=boards,
         reveal=CREAM, ubreaks=[x0 + .25 * i for i in range(1, 12)])
    casement(g, back, (2.35, 3.25, 1.25, 2.05), TEAL, CREAM, STONES[2], TIMBER, width=.36)
    plinth(g, back, x0 + .12, x1 - .12, .55, 61, 1)
    wall(right, z0 + T - .004, z1 - T + .006, 0, high - .002, [(-3.6, -2.7, 1.25, 2.05)], out=damp(PLASTER, .55), ybreaks=(.55,), inner=boards,
         reveal=CREAM)
    casement(g, right, (-3.6, -2.7, 1.25, 2.05), TEAL, CREAM, STONES[2], TIMBER, width=.36)
    plinth(g, right, z0 + .1, z1 - .1, .55, 77, 1)
    for x, z in ((x0, z0 + .2), (x0, (z0 + z1) / 2), (x0, z1 - .2)):
        beam(g, (x, .2, z), (x, high, z), .17, TIMBER, bevel=.02)
        beam(g, (x, 1.95, z), (x, high - .04, z + (.45 if z < -4 else -.45)), .09, TIMBER)
    beam(g, (x0, high - .03, z0 - .1), (x0, high - .03, z1 + .1), .16, TIMBER)
    for sz in (z0, z1):
        quoins(g, x1 + T, sz + (T if sz == z1 else -T), 1, 1 if sz == z1 else -1, 0, high - .06, 3, h=.36)
    g.part = 'front-wall'
    wall(front, x0 - T, x1 + T + .002, 0, high, [(1.75, 2.85, -.1, 2.25), (3.3, 3.95, 1.25, 2.0)], out=damp(PLASTER, .55), ybreaks=(.55,),
         inner=boards, reveal=CREAM)
    portal(g, front, 2.3, .24, 1.08, 2.0, TEAL, TIMBER, angle=70, step=False)
    casement(g, front, (3.3, 3.95, 1.25, 2.0), None, CREAM, STONES[2], TIMBER)
    wall_lantern(g, front, 3.08, 1.75)
    plinth(g, front, x0, x1 - .12, .55, 83, 1, gaps=[(1.62, 2.98)])
    g.part = 'roof'
    gable_roof(g, 'Z', (cx, (z0 + z1) / 2), z1 - z0 + .55, 1.78, high + .04, 3.95, 31, col=.44, row=.6,
               rafters=False)
    for z, out in ((z0, -1), (z1, 1)):
        side = Side(g, 'Z', z, out)
        side.prism([(x0 - .05, high - .03), (x1 + .05, high - .03), (cx, 3.84)], -T + .004, T - .002, '#a98a62')
        for k, u in enumerate((-.8, -.4, 0, .4, .8)):
            top = 3.84 - abs(u) * (3.84 - high) / 1.52 - .07
            side.box(cx + u - .035, cx + u + .035, high, top, T - .02, T + .02 + .002 * k, TIMBER)
        side.box(x0 - .1, x1 + .1, high - .1, high + .06, -T - .02, T + .05, TIMBER)
    for z in (-3.9, -2.2):
        beam(g, (x0, high + .02, z), (x1, high + .02, z), .13, TIMBER)
    # Bench, tools, forge stock.
    g.part = 'body'
    cube(g, 3.55, 4.15, .95, 1.05, -4.7, -2.1, TIMBER_LIGHT, bevel=.015)
    for z in (-4.55, -3.4, -2.25):
        for x in (3.62, 4.08):
            beam(g, (x, .23, z), (x, .97, z), .09, TIMBER)
    for i, z in enumerate((-4.4, -3.9, -3.45)):
        cube(g, 3.75, 3.95, 1.04, 1.14 + .03 * i, z - .09, z + .09, (IRON, TIMBER, BRASS)[i], 1 if i != 1 else 0)
    for z in (-2.35, -1.95):
        prism(g, [Vector(p) for p in ((4.2, 2.1, z), (4.2, 1.95, z), (4.2, 1.3, z + .24), (4.2, 1.4, z + .28))],
              [Vector(p) for p in ((4.215, 2.1, z), (4.215, 1.95, z), (4.215, 1.3, z + .24), (4.215, 1.4, z + .28))],
              '#8b979d', 1)
        cube(g, 4.17, 4.23, 2.03, 2.2, z - .1, z + .06, TIMBER)
    cask(g, 1.75, -4.55, .23, .3, .8)
    cask(g, 2.4, -4.6, .23, .27, .66)
    coil(g, 1.9, -3.7, .24, .3)


def shipyard(g):
    g.part = 'body'
    # Yard: packed sand inside a stone kerb, a plank way from the gate.
    cube(g, -4.42, 4.42, 0, .17, -5.17, 5.17, SAND)
    for side, u0, u1 in ((Side(g, 'Z', 5.17, 1), -4.5, 4.5), (Side(g, 'Z', -5.17, -1), -4.5, 4.5),
                         (Side(g, 'X', 4.42, 1), -5.02, 5.02), (Side(g, 'X', -4.42, -1), -5.02, 5.02)):
        count = int((u1 - u0) / 1.05)
        step = (u1 - u0) / count
        for i in range(count):
            a = u0 + step * i
            if side.axis == 'Z' and side.sign > 0 and -3.6 < a + step / 2 < -1.0:
                continue
            side.box(a + .008, a + step - .008, 0, .19 + .006 * (i % 2), -.14, .09, pick(STONES, i, int(u0)))
    plank_floor(g, -.72, .9, -.6, 5.3, .2, .05, 31, .33)
    for x, z, r in ((.55, -1.9, .5), (-4.0, -4.5, .35), (.2, -4.2, .6), (4.0, 4.6, .4), (-3.9, 3.9, .3)):
        spin(g, [(r, .165), (r * .6, .192), (0, .2)], 7, tone(SAND, .9), (x, 0, z))
    slipway(g)
    framed_hull(g)
    crane(g)
    workshop(g)
    g.part = 'body'
    # Scaffold and ladder on the seaward side of the hull.
    for z in (-1.7, .3, 2.0):
        for x in (-4.3, -3.95):
            beam(g, (x, .17, z), (x, 2.0, z), .1, TIMBER)
        beam(g, (-4.38, 1.6, z), (-3.82, 1.6, z), .09, TIMBER_LIGHT)
    for k, x in enumerate((-4.24, -3.96)):
        beam(g, (x, 1.67 + .003 * k, -2.0), (x, 1.67 + .003 * k, 2.3), .27, FRESH[k], .06)
    for z in (.9, 1.3):
        beam(g, (-4.42, .17, z), (-4.2, 1.95, z), .06, TIMBER_LIGHT)
    for i in range(5):
        y = .45 + i * .3
        x = -4.42 + (y - .17) / 1.78 * .22
        beam(g, (x, y, .876), (x, y, 1.324), .045, TIMBER_LIGHT)
    cask(g, -4.1, -.6, 1.68, .17, .4)
    coil(g, -4.1, 1.75, 1.7, .2)
    # Seasoned planks, a log on trestles with the saw in it.
    for i in range(10):
        layer, k = divmod(i, 4)
        x = 1.45 + k * .36 + .05 * layer
        for_z = .1 * rnd(i, 1)
        cube(g, x, x + .32, .17 + layer * .13, .28 + layer * .13, -.5 + for_z, 1.55 + for_z, FRESH[(i * 3) % 4])
    for z in (3.95, 5.0):
        for dx in (-.3, .3):
            beam(g, (2.2 + dx, .17, z), (2.2 - dx * .1, .82, z + .006 * (dx > 0)), .09, TIMBER)
        beam(g, (1.85, .7, z + .03), (2.55, .7, z + .03), .07, TIMBER)
    spin(g, [(0, 3.6), (.2, 3.61), (.23, 3.66), (.21, 5.35), (.18, 5.39), (0, 5.4)], 9,
         [FRESH[2], '#6e4b33', '#7b5b43', '#6e4b33', FRESH[2]], (2.2, .98, 0), 'Z')
    cube(g, 2.185, 2.215, .86, 1.5, 4.3, 4.72, '#8b979d', 1)
    for z in (4.26, 4.76):
        beam(g, (2.2, 1.32, z), (2.2, 1.68, z), .055, TIMBER)
    # Tar cauldron over a small fire.
    for k in range(7):
        a = tau * k / 7
        spin(g, [(.09, .16), (.11, .24), (0, .31)], 5, pick(STONES, 2, k), (.95 + .4 * cos(a), 0, -3.0 + .4 * sin(a)))
    for k in range(3):
        a = tau * k / 3 + .5
        beam(g, (.95 + .3 * cos(a), .21, -3.0 + .3 * sin(a)), (.95 - .12 * cos(a), .34, -3.0 - .12 * sin(a)), .07, TIMBER)
        spin(g, [(.07, .22), (.05, .36), (0, .52 + .05 * k)], 5, ('#ff9a3c', '#ffc156', '#ff7a30')[k],
             (.95 + .13 * cos(a + 1), 0, -3.0 + .13 * sin(a + 1)), material=3)
        beam(g, (.95 + .46 * cos(a), .17, -3.0 + .46 * sin(a)), (.95, 1.32, -3.0), .045, IRON, material=1)
    spin(g, [(.12, .5), (.29, .58), (.33, .76), (.3, .9), (.33, .92), (.33, .95), (.26, .95), (.25, .85), (0, .85)],
         10, ['#343c42', '#343c42', '#343c42', '#343c42', IRON, IRON, '#1d1a18', '#1d1a18'], (.95, 0, -3.0), material=1)
    cord(g, [(.95, 1.32, -3.0), (.95, .94, -3.0)], .012, IRON, material=1)
    cask(g, 1.0, -1.7, .17, .24, .6, '#4b3a30')
    # Spare anchor and blocks by the gate.
    beam(g, (3.0, .26, 3.9), (4.1, .26, 4.8), .1, IRON, .09, 1)
    cord(g, [(3.6, .24, 4.85), (4.0, .25, 4.95), (4.18, .25, 4.85), (4.3, .25, 4.45)], .055, IRON, 5, 2, 1)
    beam(g, (2.98, .25, 4.22), (3.34, .25, 3.62), .09, TIMBER)
    cord(g, [(3.0 + .09 * cos(tau * k / 8), .25, 3.9 + .09 * sin(tau * k / 8)) for k in range(8)], .025, IRON, 4,
         material=1, closed=True)
    # Yard gate with the builder's sign.
    g.part = 'front-wall'
    for x in (-1.02, 1.12):
        spin(g, [(.22, .15), (.2, .4), (.13, .42), (0, .42)], 8, STONES[0], (x, 0, 5.02))
        beam(g, (x, .38, 5.02), (x, 3.3, 5.02), .19, TIMBER, bevel=.025)
        spin(g, [(.15, 3.28), (.11, 3.4), (0, 3.52)], 8, BRASS, (x, 0, 5.02), material=1)
        lantern(g, (x, 2.3, 5.29), 0)
        beam(g, (x, 2.49, 5.0), (x, 2.49, 5.33), .045, IRON, material=1)
    beam(g, (-1.3, 3.02, 5.02), (1.4, 3.02, 5.02), .15, OAK, .17)
    for x in (-.45, .55):
        cord(g, [(x, 2.98, 5.02), (x, 2.72, 5.02)], .014, IRON, material=1)
    cube(g, -.66, .76, 2.14, 2.75, 4.985, 5.055, TEAL_DARK)
    for y0, y1 in ((2.12, 2.18), (2.71, 2.77)):
        cube(g, -.69, .79, y0, y1, 4.97, 5.07, CREAM)
    for face, s in ((5.055, 1), (4.985, -1)):
        def plate(outline, paint, depth):
            a, b = sorted((face - s * .012, face + s * depth))
            poly(g, outline, a, b, paint, 'Z', 1)
        plate([(-.4, 2.38), (.48, 2.38), (.32, 2.26), (-.27, 2.26)], BRASS, .03)
        plate([(.02, 2.37), (.055, 2.37), (.055, 2.67), (.02, 2.67)], BRASS, .024)
        plate([(.075, 2.63), (.36, 2.42), (.075, 2.42)], CREAM, .02)
        plate([(.005, 2.6), (-.24, 2.42), (.005, 2.42)], CREAM, .018)
    for x0, x1 in ((1.24, 2.5), (-4.3, -3.75)):
        for y in (.62, .95):
            beam(g, (x0 - .1, y, 5.02), (x1, y, 5.02), .08, TIMBER_LIGHT)
        for k in range(int((x1 - x0) / .6) + 1):
            x = x0 + k * .6
            beam(g, (x, .16, 5.02), (x, 1.12, 5.02), .1, TIMBER)
    g.socket('entrance', (0, 0, 5.25))
    g.socket('interior', (0, .2, 0))
