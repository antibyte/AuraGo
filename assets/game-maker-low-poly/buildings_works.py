"""Works buildings of the architecture pack: sheds, towers and the outpost (MIT).

The five industrial designs share one game contract (a lift door in front of the
walk-through opening) but nothing of their silhouette.
"""
from math import cos, sin, tau, pi, atan2
from mathutils import Vector, Matrix
from solids import Solid, box, lathe, tone, noise
from buildkit import (
    T, GLASS, GLASS_HI, LAMP, DARK, STONE, STEEL, WOOD, WOOD_DARK, PLASTER, SNOW,
    cube, mesh, prism, beam, pipe, revolve, rect_ring, grid_slab, split, floor_slab, sides, spans,
    wall, window_holes, window, doorway, lamp, octa, shrub, crate, barrel, tyre, downpipe, vent,
    bricks, ribs, plinth_band, profile_roof, roof_height, gable, flat_roof, ac_unit, ceiling_lamp, rails)
from buildings import shell

CYAN = '#19b8c9'
BEACON = '#a8170f'
CONCRETE = '#a7a295'
HAY = '#dcb556'


def lift_door(g, side, half, top, paint, rows, decorate=None, rail_top=None, rail=DARK):
    """The single lift part in front of the wall with its fixed guide channels.

    It hangs in front of every trim of the facade (n >= .215) so that the
    shared 2.4 m open clip never drags it through the building.
    """
    for s in (-1, 1):
        a, b = sorted((s * (half - .03), s * (half + .2)))
        side.box(a, b, 0, rail_top or top + .5, T - .03, .42, rail, 1)
        side.box(a - .03, b + .03, (rail_top or top + .5) - .01, (rail_top or top + .5) + .1, T - .035, .44, STEEL, 1)
    g.moving_part('loading_door', (0, side.lift_height, side.at), 'lift', (0, 1, 0))
    low = .212
    height = (top - low) / rows
    for j in range(rows):
        a = low + j * height
        depth = .355 if j % 2 else .345
        side.box(-half, half, a + (.0 if not j else -.008), a + height + .004, .262 - .004 * (j % 2), depth, paint if j % 2 else tone(paint, .93), 1)
    side.box(-half - .004, half + .004, low - .006, low + .11, .256, .372, DARK, 1)
    if decorate:
        decorate(side, depth)
    g.part = 'body'


def hazard(side, u, y0, y1, n, width=.16):
    """Yellow and black blocks on a jamb."""
    count = int((y1 - y0) / .22)
    for i in range(count):
        side.box(u - width / 2, u + width / 2, y0 + i * .22, y0 + (i + 1) * .22 - .004, n - .03, n + .002 * (i % 2),
                 '#e6b23c' if i % 2 == 0 else DARK)


def rack(g, x0, x1, z, depth, y=.19, seed=0):
    """Storage rack against a wall, loaded with boxes."""
    for x in split(x0, x1, 1.6):
        for dz in (0, depth):
            cube(g, x - .035, x + .035, y, y + 2.2, z + dz - .035, z + dz + .035, '#3f6f8c', 1)
    for level, at in enumerate((.55, 1.35, 2.12)):
        cube(g, x0 - .05, x1 + .05, y + at - .06, y + at, z - .06, z + depth + .06, '#d98a3f', 1)
        if level < 2:
            x = x0 + .3
            i = 0
            while x < x1 - .3:
                size = .34 + .2 * noise((x, level, seed))
                if noise((x, level, seed + 3)) > .22:
                    cube(g, x, x + size, y + at - .004, y + at + size * .85, z + .02, z + depth - .02 - .01 * (i % 2),
                         ('#c49a62', '#b0834f', '#d2ae77')[i % 3])
                    cube(g, x + size * .42, x + size * .58, y + at + size * .85 - .006, y + at + size * .85 + .006,
                         z + .03, z + depth - .04, '#e6d5ad')
                x += size + .12
                i += 1


def pallet(g, x, y, z, w=1.0, turn=0):
    for k in range(5):
        a = box((0, 0, 0), (w, .045, min(.13, (w - .18) / 4 - .014)), '#bf935c')
        a.move((0, .13, -w / 2 + .09 + k * (w - .18) / 4)).rotate(turn).move((x, y, z)).into(g)
    for k in (-1, 0, 1):
        a = box((0, 0, 0), (.11, .11, w - .02), '#9d7446')
        a.move((k * (w / 2 - .08), .057, 0)).rotate(turn).move((x, y, z)).into(g)


def concrete_floor(g, w, d, margin=.14, front=None):
    floor_slab(g, w, d, paint=CONCRETE, stone='#8b877d', margin=margin, front=front, kind='tiles', tile=2.0)


def disc(side, u, y, r, n0, n1, paint, count=12, material=0):
    side.prism([(u + r * cos(tau * i / count), y + r * sin(tau * i / count)) for i in range(count)],
               n0, n1, paint, material)


# -- warehouse ---------------------------------------------------------------

def warehouse(entry):
    """Corrugated goods shed on a brick base: dock side, roof lights, big door."""
    w, d = 12, 10
    g = shell(entry, w, d, industrial=True, flat=True)
    sheet, base, trim, door = '#4f8a84', '#a65a44', '#e8dfc8', '#d9863d'
    zf = d / 2
    concrete_floor(g, w, d)
    S, U = sides(g, w, d), spans(w, d)
    holes = dict(front=window_holes((-5, 5), .2) + [(-4, 4, .2, 2.78)],
                 back=window_holes((-5, -3, -1, 1, 3, 5), .2), right=[], left=[])

    def inner(u, y):
        return '#d9a441' if y < .45 else '#9fb4ae' if y < 1.5 else '#d8d6c8'
    for name, side in S.items():
        u0, u1 = U[name]
        wall(side, u0, u1, .197, 3.2, holes[name], lambda u, y: base if y < 1.05 else sheet, inner,
             reveal=trim, ubreaks=split(u0, u1, 2)[1:-1], ybreaks=(.45, 1.05, 1.5))
        front = name == 'front'
        cut = holes[name] + ([(-4.25, 4.25, 0, 3.3)] if front else [])
        ribs(side, u0 + .08, u1 - .08, 1.1, 3.16, .34, .12, sheet, holes=cut, material=1)
        bricks(side, u0 + .1, u1 - .1, .26, .98, base, count=10 if front else 24, seed=len(name), holes=cut)
        pieces = [(u0 - .04, -4.19), (4.19, u1 + .04)] if front else [(u0 - .04, u1 + .04)]
        for a, b in pieces:
            side.box(a, b, 1.02, 1.12, T - .02, T + .062, trim)
        for hole in holes[name]:
            if hole[1] - hole[0] < 2:
                window(side, hole, trim, trim, cols=3, rows=2, lintel=door)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 + T), sz * (d / 2 + T)
            cube(g, min(x - sx * .16, x + sx * .075), max(x - sx * .16, x + sx * .075), .02, 3.21,
                 min(z - sz * .16, z + sz * .075), max(z - sz * .16, z + sz * .075), door, 1)

    front = S['front']
    front.lift_height = 3.0

    def stripes(side, n):
        for u in (-2.0, 2.0):
            side.frame(u - .85, u + .85, 1.55, 2.05, .07, n - .02, n + .028, trim)
            side.box(u - .8, u + .8, 1.6, 2.0, n - .02, n + .008, GLASS, 2)
            side.box(u - .025, u + .025, 1.6, 2.0, n - .015, n + .02, trim)
        side.box(-.3, .3, .5, .6, n - .02, n + .05, DARK, 1)
    lift_door(g, front, 4.02, 2.82, door, 8, stripes, rail_top=3.5)
    for s in (-1, 1):
        hazard(front, s * 4.33, .2, 1.3, T + .065)
        lamp(front, s * 4.52, 2.25)

    flat_roof(g, w, d, 3.2, sheet, trim, deck='#7b766d', height=.4, strip=2.0)
    # Ridge roof lights, turbine vents, ducts.
    for x in (-3.6, 0, 3.6):
        cube(g, x - .6, x + .6, 3.39, 3.56, -3.2, 3.2, trim)
        tri = [(x - .52, 3.55), (x + .52, 3.55), (x, 3.98)]
        prism(g, [Vector((a, y, -3.08)) for a, y in tri], [Vector((a, y, 3.08)) for a, y in tri], '#8cc0cc', 2)
        for z in split(-3.08, 3.08, 1.0):
            for a in (-1, 1):
                beam(g, (x + a * .545, 3.56, z), (x, 4.005, z), .06, trim, depth=.05)
        beam(g, (x, 4.01, -3.14), (x, 4.01, 3.14), .09, trim, depth=.08, material=1)
    for x, z in ((-1.8, -3.9), (1.8, -3.9), (-1.8, 3.6)):
        revolve(g, [(.2, 3.38), (.16, 3.62), (.3, 3.7), (.34, 3.86), (.22, 3.98), (.0, 4.02)], 10, '#aab7b6',
                (x, 0, z), material=1)
    ac_unit(g, 1.8, 3.4, 3.7, w=1.0, h=.4, l=.8)

    # Sign: a parcel on a disc, over the door.
    front.box(-1.0, 1.0, 2.9, 3.56, T - .02, T + .1, trim)
    front.frame(-1.06, 1.06, 2.84, 3.62, .08, T - .03, T + .115, DARK, 1)
    front.prism([(-.3, 2.97), (.1, 2.97), (.1, 3.34), (-.3, 3.34)], T + .08, T + .14, '#c49a62')
    front.prism([(.1, 2.97), (.34, 3.1), (.34, 3.47), (.1, 3.34)], T + .082, T + .138, '#a57c48')
    front.prism([(-.3, 3.34), (.1, 3.34), (.34, 3.47), (-.06, 3.47)], T + .084, T + .136, '#dcb47c')
    front.box(-.14, -.06, 2.96, 3.342, T + .1, T + .148, '#d9573f')

    # Loading dock along the right wall with two shuttered dock doors.
    right = S['right']
    cube(g, w / 2 + .09, w / 2 + .78, 0, .42, -4.6, 4.2, CONCRETE)
    cube(g, w / 2 + .72, w / 2 + .8, .33, .435, -4.57, 4.17, '#e6b23c')
    cube(g, w / 2 + .2, w / 2 + .75, 0, .22, 4.19, 4.75, '#8b877d')
    for u in (-2.4, 1.6):
        right.frame(u - 1.0, u + 1.0, .35, 2.5, .12, T - .03, T + .09, trim)
        for k in range(8):
            y = .46 + k * .235
            right.box(u - .9, u + .9, y, y + .24, T - .02, T + .035 + .012 * (k % 2), tone(door, (.92, 1.04)[k % 2]), 1)
        right.box(u - .12, u + .12, .62, .68, T + .02, T + .08, DARK, 1)
        for b in (-1.2, 1.2):
            right.box(u + b - .08, u + b + .08, .1, .55, T + .66, T + .75, '#262c30')
        lamp(right, u - 1.3, 2.0)
    slope = [(w / 2 + .07, 2.88), (w / 2 + .84, 2.66), (w / 2 + .84, 2.74), (w / 2 + .07, 2.98)]
    prism(g, [Vector((x, y, -3.7)) for x, y in slope], [Vector((x, y, 2.9)) for x, y in slope], '#3f5a60', 1)
    for z in (-3.6, -.4, 2.8):
        beam(g, (w / 2 + .1, 2.3, z), (w / 2 + .7, 2.72, z), .06, DARK, material=1)
    pallet(g, w / 2 + .46, .41, 3.55, .66)
    crate(g, w / 2 + .46, .55, 3.55, .48, turn=.12)
    crate(g, w / 2 + .44, .41, -4.2, .55, '#b98a55', turn=-.1)
    crate(g, w / 2 + .44, .96, -4.2, .36, turn=.3)

    left = S['left']
    for u in (-3.2, -.2, 2.8):
        vent(left, u, 2.55, .9, .45, face=T + .03)
    for u in (-4.8, 4.8):
        downpipe(left, u, 3.3, face=T + .075)
    downpipe(S['back'], -1.9 * 0 + 0, 3.3, face=T + .03)
    for x, z in ((-6.0, -5.44), (-5.3, -5.46)):
        barrel(g, x, z, 0, .29, .85, '#3f6f8c')
    pallet(g, 3.6, 0, -5.45, .8, .2)
    for i in range(3):
        pallet(g, -5.0, i * .152, 5.5, .72, .08 * i)
    barrel(g, 5.5, 5.45, 0, .28, .82, '#c0503f')
    barrel(g, 4.85, 5.48, 0, .28, .82, '#3f6f8c')

    rack(g, -5.5, -1.0, -zf + .2, .65, seed=2)
    rack(g, 1.0, 5.5, -zf + .2, .65, seed=7)
    for x in (-4.3, 4.3):
        cube(g, x - .05, x + .05, .196, .214, -3.6, zf - .2, '#e6b23c')
    pallet(g, -4.9, .2, -.6, .9)
    crate(g, -4.9, .34, -.6, .66, turn=.15)
    crate(g, -5.2, .2, .7, .55, '#b98a55', turn=-.2)
    pallet(g, 4.9, .2, .8, .9, .1)
    for i, x in enumerate((4.7, 5.15)):
        barrel(g, x, .8, .34, .24, .7, '#3f6f8c' if i else '#c0503f')
    for x in (-3.0, 0, 3.0):
        ceiling_lamp(g, x, 3.2, 0, .35, '#4f8a84')
    return g


# -- hangar ------------------------------------------------------------------

def hangar(entry):
    """Barrel vaulted aircraft shed with a lift door in a gantry frame."""
    w, d = 16, 16
    g = shell(entry, w, d, level=6, industrial=True)
    sheet, roof, trim, door, accent = '#c9c2ae', '#5f7f8c', '#eee7d3', '#d4a23f', '#c4503c'
    zf = d / 2
    concrete_floor(g, w, d)
    S, U = sides(g, w, d), spans(w, d)
    holes = dict(front=window_holes((-7, 7), .2) + [(-6, 6, .2, 6.02)],
                 back=window_holes((-7, -5, -3, -1, 1, 3, 5, 7), .2), right=[], left=[])

    def skin(u, y):
        return '#7d6a58' if y < 1.0 else accent if 5.2 < y < 5.65 else sheet

    def inner(u, y):
        return '#d9a441' if y < .45 else '#8fa6a3' if y < 2.4 else '#d5d2c2'
    for name, side in S.items():
        u0, u1 = U[name]
        wall(side, u0, u1, .197, 6.2, holes[name], skin, inner, reveal=trim,
             ubreaks=split(u0, u1, 2)[1:-1], ybreaks=(.45, 1.0, 2.4, 3.6, 5.2, 5.65))
        front = name == 'front'
        cut = holes[name] + ([(-6.6, 6.6, 0, 7)] if front else [])
        if name in ('right', 'left'):
            cut += [(u - .9, u + .9, 3.5, 4.6) for u in (-4.4, 0, 4.4)]
        if name == 'right':
            cut += [(3.0, 5.1, 0, 2.5), (-5.1, -3.7, 1.3, 2.1)]
        ribs(side, u0 + .1, u1 - .1, 1.05, 5.17, .52, .16, sheet, holes=cut, material=1, depth=.029)
        for hole in holes[name]:
            if hole[1] - hole[0] < 2:
                window(side, hole, trim, trim, cols=2, rows=2, lintel=accent)
        if not front:
            side.box(u0 - .03, u1 + .03, .96, 1.06, T - .02, T + .06, trim)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 + T), sz * (d / 2 + T)
            cube(g, min(x - sx * .22, x + sx * .08), max(x - sx * .22, x + sx * .08), .02, 6.22,
                 min(z - sz * .22, z + sz * .08), max(z - sz * .22, z + sz * .08), trim, 1)

    # Barrel vault: metal bays, two strips of roof glass, proud arch ribs.
    half = [(8.42, 6.08)] + [(8.42 * cos(a), 6.08 + 3.0 * sin(a)) for a in (pi * .09, pi * .19, pi * .30, pi * .405)] \
        + [(0, 9.08)]
    z0, z1 = -zf - .34, zf + .13
    edges = [z0, -5.7, -4.6, -2.0, .2, 2.2, 3.3, 5.5, z1]
    for i, (a, b) in enumerate(zip(edges, edges[1:])):
        glass = i in (1, 5)
        profile_roof(g, half, a + .002, b - .002, '#9fc4cc' if glass else roof, under='#b8c6c4' if glass else '#8b9996',
                     course=1.1, thick=.12 if not glass else .1, lip=.03)
    for z in (z0 + .08, -5.7, -4.6, -2.0, .2, 2.2, 3.3, 5.5, z1 - .09):
        profile_roof(g, [(s, y - .025) for s, y in half], z - .075, z + .075, trim, under=trim, course=9, thick=.215, lip=.004)
    for name in ('front', 'back'):
        side = S[name]
        gable(side, half, 6.2, 8.09, sheet)
        for k in range(-7, 8):
            u = k * 1.02
            top = roof_height(half, abs(u) + .1) - .02
            top = min(top, 8.97)
            if top > 6.35:
                side.box(u - .07, u + .07, 6.18, top, T - .02, T + .028, tone(sheet, (1, .94)[k % 2]), 1)
        side.box(-8.12, 8.12, 6.1, 6.3, T - .02, T + .06, trim)
    back = S['back']
    disc(back, 0, 7.55, .72, T - .02, T + .075, trim, 14)
    disc(back, 0, 7.55, .58, T + .05, T + .095, GLASS, 14, 2)
    for a, b in ((.6, .05), (.05, .6)):
        back.box(-a, a, 7.55 - b, 7.55 + b, T + .08, T + .115 + b * .05, trim)

    front = S['front']
    front.lift_height = 6.0

    def markings(side, n):
        for u in split(-6, 6, 2.0)[1:-1]:
            side.box(u - .06, u + .06, .32, 5.98, n - .02, n + .03, tone(door, .78), 1)
        for u in (-3.0, -1.0, 1.0, 3.0):
            side.frame(u - .62, u + .62, 3.4, 4.1, .08, n - .02, n + .045, trim)
            side.box(u - .57, u + .57, 3.45, 4.05, n - .02, n + .018, GLASS, 2)
        for i in range(24):
            u = -6 + i * .5
            side.prism([(u + .02, .33), (u + .27, .33), (u + .48, .72), (u + .23, .72)], n - .02,
                       n + .022 + .002 * (i % 2), DARK)
    lift_door(g, front, 6.02, 6.06, door, 14, markings, rail_top=8.72)
    for s in (-1, 1):
        a, b = sorted((s * 6.2, s * 6.75))
        front.box(a, b, 0, 8.68, T - .02, .3, trim, 1)
        front.box(a - .06, b + .06, 0, .5, T - .03, .4, '#7d6a58')
        hazard(front, s * 6.475, .5, 1.9, .335, .3)
        lamp(front, s * 6.47, 3.1, face=.276)
        revolve(g, [(.14, 9.0), (.14, 9.16), (.09, 9.26), (0, 9.29)], 8, BEACON,
                (s * 6.47, 0, zf + .28), material=3)
        front.box(s * 6.47 - .2, s * 6.47 + .2, 8.9, 9.02, .1, .46, DARK, 1)
        front.box(s * 6.47 - .08, s * 6.47 + .08, 8.672, 8.92, .2, .36, DARK, 1)
    front.box(-6.72, 6.72, 8.66, 9.0, T - .032, .455, accent, 1)
    for i in range(12):
        u = -5.9 + i * 1.07
        front.box(u - .09, u + .09, 8.74, 8.92, .43, .48, trim)
    # Emblem: a winged roundel above the door box.
    disc(front, 0, 9.12, .42, .36, .47, trim, 14)
    disc(front, 0, 9.12, .25, .44, .5, '#3d6f94', 14)
    for s in (-1, 1):
        for k, (length, y) in enumerate(((1.5, 9.22), (1.15, 9.08), (.8, 8.96))):
            front.prism([(s * .36, y - .045), (s * (.36 + length), y + .015), (s * (.36 + length - .12), y + .085),
                         (s * .36, y + .055)], .38 + k * .004, .43 + k * .004, trim)

    # Personnel door (closed) and services on the solid side walls.
    for name in ('right', 'left'):
        side = S[name]
        for u in (-6.6, -2.2, 2.2, 6.6):
            side.box(u - .14, u + .14, .02, 6.15, T - .02, T + .12, '#8c9b9c', 1)
            side.box(u - .24, u + .24, 0, .3, T - .03, T + .2, CONCRETE)
        for u in (-4.4, 0, 4.4):
            side.frame(u - .9, u + .9, 3.5, 4.6, .1, T - .03, T + .09, trim)
            side.box(u - .83, u + .83, 3.57, 4.53, T - .02, T + .035, GLASS, 2)
            for off in (-.3, .3):
                side.box(u + off - .025, u + off + .025, 3.57, 4.53, T + .02, T + .065, trim)
        for u in (-7.6, 7.6):
            downpipe(side, u, 6.0, face=T + .05)
    right = S['right']
    right.frame(3.6, 4.9, .1, 2.45, .11, T - .03, T + .1, trim)
    right.box(3.68, 4.82, .15, 2.37, T - .02, T + .05, '#3d6f94', 1)
    right.box(3.85, 4.65, 1.45, 2.1, T + .03, T + .065, GLASS, 2)
    right.box(4.55, 4.68, 1.05, 1.13, T + .03, T + .12, '#e6d5ad', 1)
    lamp(right, 3.35, 2.2)
    vent(right, -4.4, 1.7, 1.2, .7, face=T + .02)
    for i, z in enumerate((-4.4, -3.7, -3.0)):
        barrel(g, w / 2 + .55, z, 0, .3, .88, ('#c0503f', '#3f6f8c', '#d4a23f')[i])

    # Inside: steel frames, floor markings, tools and drums along the walls.
    for z in (-4.0, 0.0, 4.0):
        for s in (-1, 1):
            cube(g, s * 7.8 - .11, s * 7.8 + .11, .19, 6.2, z - .1, z + .1, '#7f8f92', 1)
            beam(g, (s * 7.75, 4.9, z), (s * 6.0, 6.55, z), .12, '#7f8f92', material=1)
        points = [(x, y - .13, z) for x, y in [(s, y) for s, y in half[::-1]]]
        points = [(-x, y, z) for x, y, _ in points[::-1]][:-1] + points
        for i, (a, b) in enumerate(zip(points, points[1:])):
            beam(g, a, b, .14, '#7f8f92', depth=.12 + .004 * (i % 2), material=1)
        cube(g, -7.8, 7.8, 6.2, 6.34, z - .048, z + .048, '#7f8f92', 1)
        for x in (-3.0, 3.0):
            ceiling_lamp(g, x, 6.24, z, .5, '#4f8a84')
    cube(g, -.09, .09, .196, .214, -6.2, zf - .1, '#e6b23c')
    cube(g, -1.6, 1.6, .198, .218, -3.0, -2.82, '#e6b23c')
    for s in (-1, 1):
        cube(g, s * 5.6 - .06, s * 5.6 + .06, .196, .214, -6.4, 6.4, '#e6b23c')
    for i, x in enumerate((-6.6, -5.4, -4.2)):
        cube(g, x - .5, x + .5, .19, 1.35, -zf + .1, -zf + .72, '#c0503f', 1)
        for y in (.5, .85, 1.15):
            cube(g, x - .42, x + .42, y, y + .05, -zf + .7, -zf + .75, '#e8e2d0', 1)
    rack(g, 2.0, 6.8, -zf + .25, .7, seed=4)
    for i, (x, z) in enumerate(((-7.2, 2.0), (-6.6, 2.3), (-7.1, 2.75))):
        barrel(g, x, z, .19, .28, .85, ('#3f6f8c', '#c0503f', '#3f6f8c')[i])
    crate(g, 6.9, .19, 1.5, .9, turn=.1)
    crate(g, 7.0, 1.09, 1.55, .6, '#b98a55', turn=-.25)
    crate(g, 6.8, .19, 2.7, .7, turn=-.15)
    return g


# -- garage ------------------------------------------------------------------

def garage(entry):
    """Old service garage: arched parapet front, roller door, pump and lift."""
    w, d = 6, 6
    g = shell(entry, w, d, industrial=True)
    stucco, trim, red, roof = '#e6d4ad', '#f3ead3', '#b9473a', '#4f7f7a'
    zf = d / 2
    concrete_floor(g, w, d)
    S, U = sides(g, w, d), spans(w, d)
    holes = dict(front=window_holes((-2.15, 2.15), .2) + [(-1.02, 1.02, .2, 2.72)],
                 back=window_holes((-2, 0, 2), .2), right=[], left=[])

    def inner(u, y):
        return '#8d5248' if y < .95 else '#ded8c6'
    for name, side in S.items():
        u0, u1 = U[name]
        wall(side, u0, u1, .197, 3.2, holes[name], lambda u, y: red if y < .75 else stucco, inner,
             reveal=trim, ubreaks=(), ybreaks=(.75, .95))
        front = name == 'front'
        for a, b in ([(u0 - .03, -1.24), (1.24, u1 + .03)] if front else [(u0 - .03, u1 + .03)]):
            side.box(a, b, .72, .84, T - .02, T + .05, trim)
            side.box(a + .006, b - .006, 0, .18, T - .03, T + .042, '#8b877d')
        for hole in holes[name]:
            if hole[1] - hole[0] < 2:
                window(side, hole, '#2f5f5c', trim, cols=3, rows=3, lintel=red)
        if name in ('right', 'left'):
            for u in (-1.35, 1.35):
                side.frame(u - .65, u + .65, 1.25, 2.45, .09, T - .03, T + .07, '#2f5f5c')
                side.box(u - .58, u + .58, 1.32, 2.38, T - .02, T + .02, GLASS, 2)
                side.box(u - .022, u + .022, 1.32, 2.38, T + .005, T + .05, '#2f5f5c')
                side.box(u - .58, u + .58, 1.98, 2.025, T + .007, T + .044, '#2f5f5c')
                side.wedge(u - .76, u + .76, 1.14, 1.27, 1.2, T - .02, T + .16, trim)
                side.box(u - .75, u + .75, 2.44, 2.6, T - .025, T + .06, red)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 + T), sz * (d / 2 + T)
            a = (min(x - sx * .22, x + sx * .08), max(x - sx * .22, x + sx * .08))
            b = (min(z - sz * .22, z + sz * .08), max(z - sz * .22, z + sz * .08))
            top = 3.93 if sz > 0 else 2.98
            cube(g, *a, .02, top, *b, stucco)
            cube(g, a[0] - .05, a[1] + .05, top - .006, top + .12, b[0] - .05, b[1] + .05, red)

    # Low tin roof behind a curved show front.
    half = [(3.3, 3.12), (0, 4.0)]
    profile_roof(g, half, -zf - .3, zf - .04, roof, cap=trim, course=.55, thick=.11)
    back = S['back']
    gable(back, half, 3.2, 3.09, stucco)
    back.box(-3.1, 3.1, 3.14, 3.26, T - .02, T + .045, trim)
    vent(back, 0, 3.55, .7, .34)
    front = S['front']
    arch = [(2.2 * cos(a), 3.95 + .72 * sin(a)) for a in [pi * i / 10 for i in range(11)]]
    outline = [(-3.09, 3.19), (3.09, 3.19), (3.09, 3.95)] + arch + [(-3.09, 3.95)]
    front.prism(outline, -T + .002, T - .002, stucco)
    rim = [(-3.09, 3.95)] + arch[::-1] + [(3.09, 3.95)]
    for (a, ya), (b, yb) in zip(rim, rim[1:]):
        front.prism([(a, ya - .015), (b, yb - .015), (b, yb + .12), (a, ya + .12)], -T - .05, T + .08, red)
    front.box(-3.13, 3.13, 3.14, 3.3, T - .02, T + .075, red)
    # Emblem: a spanner across a tyre.
    disc(front, 0, 3.93, .5, T - .02, T + .06, trim, 14)
    disc(front, 0, 3.93, .4, T + .04, T + .085, '#2c3236', 14)
    disc(front, 0, 3.93, .26, T + .07, T + .1, red, 14)
    c, s = cos(.62), sin(.62)

    def turned(points):
        return [(u * c - v * s, 3.93 + u * s + v * c) for u, v in points]
    front.prism(turned([(-.42, -.055), (.3, -.055), (.3, .055), (-.42, .055)]), T + .09, T + .15, '#dfe4e2', 1)
    front.prism(turned([(.26, -.13), (.5, -.15), (.5, -.06), (.36, -.05), (.36, .05), (.5, .06), (.5, .15), (.26, .13)]),
                T + .092, T + .148, '#dfe4e2', 1)
    disc(front, turned([(-.45, 0)])[0][0], turned([(-.45, 0)])[0][1], .12, T + .093, T + .147, '#dfe4e2', 8, 1)
    for u in (-1.9, 1.9):
        for k in range(3):
            front.box(u - .55 + k * .09, u + .55 - k * .09, 3.38 + k * .13, 3.44 + k * .13, T - .02, T + .045, '#2f5f5c')

    front.lift_height = 3.0

    def slots(side, n):
        for u in (-.55, 0, .55):
            side.frame(u - .2, u + .2, 1.62, 1.9, .045, n - .02, n + .03, trim)
            side.box(u - .17, u + .17, 1.65, 1.87, n - .02, n + .008, GLASS, 2)
        side.box(-.16, .16, .55, .62, n - .02, n + .05, DARK, 1)
    lift_door(g, front, 1.04, 2.76, red, 11, slots, rail_top=3.0)
    for u in (-1.38, 1.38):
        lamp(front, u, 2.45)

    # Forecourt: petrol pump, tyre stack, drum, hose reel.
    px, pz = -2.25, zf + .5
    cube(g, px - .34, px + .34, 0, .12, pz - .26, pz + .26, CONCRETE)
    box((px, .66, pz), (.42, 1.1, .3), red, bevel=.07).into(g)
    cube(g, px - .15, px + .15, .78, 1.1, pz + .13, pz + .175, trim)
    cube(g, px - .1, px + .1, .9, 1.02, pz + .165, pz + .185, GLASS, 2)
    revolve(g, [(.11, 1.19), (.09, 1.3), (.17, 1.34), (.19, 1.48), (.12, 1.58), (0, 1.6)], 10, trim, (px, 0, pz))
    pipe(g, [(px + .2, .95, pz), (px + .42, .62, pz + .1), (px + .36, .3, pz + .16), (px + .22, .5, pz + .14),
             (px + .2, .86, pz + .08)], .022, DARK, smooth=3, material=0)
    for k in range(3):
        tyre(g, (2.55 + .02 * k, .12 + k * .235, zf + .43 - .007 * k), .33)
    tyre(g, (2.02, .34, zf + .3), .33, axis='Z')
    barrel(g, w / 2 + .32, .9, 0, .27, .86, '#3f6f8c')
    barrel(g, w / 2 + .32, .2, 0, .27, .86, '#c0503f')
    left = S['left']
    for k in range(3):
        tyre(g, (-w / 2 - .33, .12 + .235 * k, -1.6), .31)
    vent(left, 0, 2.2, .7, .4)
    for u, side in ((-2.6, left), (2.6, S['right'])):
        downpipe(side, u if side is left else -2.6, 3.06, face=T + .0)
    crate(g, w / 2 + .32, 0, -1.6, .46, turn=.1)
    crate(g, -1.6, 0, -zf - .34, .46, '#b98a55', turn=-.1)

    # Workshop bay: two post lift, bench, tool board, shelf.
    for s in (-1, 1):
        x = s * 1.5
        cube(g, x - .11, x + .11, .19, 2.5, -.75, -.53, '#d99a35', 1)
        cube(g, x - .24, x + .24, .19, .25, -.9, -.38, DARK, 1)
        cube(g, min(x, x - s * .09), max(x, x - s * .09), 1.0, 1.3, -.76, -.52, DARK, 1)
        for dz in (-.45, .45):
            beam(g, (x - s * .06, 1.08, -.64), (x - s * .78, 1.08, -.64 + dz), .09, '#d99a35', depth=.07, material=1)
            revolve(g, [(.09, 1.1), (.09, 1.17), (0, 1.17)], 8, DARK, (x - s * .76, 0, -.64 + dz * .97), material=1)
    cube(g, -1.7, 1.7, 2.42, 2.52, -.69, -.59, '#d99a35', 1)
    cube(g, -2.6, .2, 1.02, 1.1, -zf + .09, -zf + .72, WOOD)
    for x in (-2.52, -1.2, .12):
        cube(g, x - .05, x + .05, .19, 1.04, -zf + .14, -zf + .66, DARK, 1)
    box((-.35, 1.22, -zf + .5), (.34, .24, .22), '#3f6f8c', bevel=.05, material=1).into(g)
    box((-1.9, 1.22, -zf + .4), (.6, .26, .3), red, bevel=.05).into(g)
    cube(g, -w / 2 + .08, -w / 2 + .14, 1.25, 2.4, .2, 2.2, '#8a6a48')
    for i, z in enumerate((.45, .75, 1.05, 1.35, 1.65, 1.95)):
        h = .55 + .25 * ((i * 5) % 3) / 2
        cube(g, -w / 2 + .135, -w / 2 + .17, 2.2 - h, 2.2, z - .025, z + .025, '#cfd6d4', 1)
        cube(g, -w / 2 + .133, -w / 2 + .18, 2.14, 2.3, z - .07, z + .07, '#cfd6d4', 1)
    for k, y in enumerate((.9, 1.6)):
        cube(g, w / 2 - .55, w / 2 - .085, y, y + .05, -2.6, -1.2, DARK, 1)
        for i, z in enumerate((-2.35, -1.9, -1.45)):
            revolve(g, [(.14, y + .045), (.14, y + .36), (.1, y + .4)], 8, ('#c0503f', '#d99a35', '#3f6f8c')[(i + k) % 3],
                    (w / 2 - .32, 0, z), material=1)
    for z in (-2.55, -1.25):
        cube(g, w / 2 - .12, w / 2 - .085, .19, 1.66, z - .03, z + .03, DARK, 1)
    for x in (-1.2, 1.2):
        cube(g, x - .5, x + .5, 3.14, 3.2, -.1, .1, '#f4ead2')
        cube(g, x - .03, x + .03, 3.17, roof_height(half, x) + .03, -.03, .03, DARK, 1)
    cube(g, -3.05, 3.05, 3.16, 3.28, -1.9, -1.76, WOOD_DARK)
    cube(g, -3.05, 3.05, 3.16, 3.28, 1.5, 1.64, WOOD_DARK)
    return g


# -- workshop ----------------------------------------------------------------

def workshop(entry):
    """Brick works with a three tooth saw-tooth roof and north lights."""
    w, d = 10, 8
    g = shell(entry, w, d, industrial=True)
    brick, stone, roof, frame, door = '#b0644a', '#ddd2bb', '#55606a', '#2f4b46', '#3f7a67'
    zf = d / 2
    concrete_floor(g, w, d)
    S, U = sides(g, w, d), spans(w, d)
    holes = dict(front=window_holes((-4.05, 4.05), .2) + [(-3, 3, .2, 2.75)],
                 back=window_holes((-4, -2, 0, 2, 4), .2), right=[], left=[])

    def courses(u, y):
        return tone(brick, (1.0, .95, 1.04, .98)[int(y / .5) % 4])

    def inner(u, y):
        return '#7f9a8c' if y < 1.3 else '#e0d5bf'
    for name, side in S.items():
        u0, u1 = U[name]
        wall(side, u0, u1, .197, 3.2, holes[name], courses, inner, reveal=stone,
             ybreaks=(.5, 1.0, 1.3, 1.5, 2.0, 2.5, 3.0))
        front = name == 'front'
        for a, b in ([(u0 - .03, -3.22), (3.22, u1 + .03)] if front else [(u0 - .03, u1 + .03)]):
            plinth_band(side, a, b, .45, '#8b877d', step=1.2)
            side.box(a - .006, b + .006, 3.06, 3.24, T - .02, T + .07, stone)
        for hole in holes[name]:
            if hole[1] - hole[0] < 2:
                window(side, hole, frame, stone, cols=3, rows=3, lintel=stone)
        cut = holes[name] + ([(-3.35, 3.35, 0, 3.3)] if front else [])
        if name in ('right', 'left'):
            cut += [(u - .7, u + .7, 1.15, 2.65) for u in (-2.67, 0.0, 2.67)] + [(u - .2, u + .2, 0, 3.1) for u in (-4.0, -1.34, 1.34, 4.0)]
        bricks(side, u0 + .25, u1 - .25, .55, 2.9, brick, count=8 if front else 18, seed=len(name) + 1, holes=cut)
    # Buttress piers on the long solid walls.
    for name in ('right', 'left'):
        side = S[name]
        for u in (-4.0, -1.34, 1.34, 4.0):
            side.box(u - .2, u + .2, .0, 2.85, T - .03, T + .13, tone(brick, .9))
            side.wedge(u - .23, u + .23, 2.84, 3.05, 2.88, T - .022, T + .17, stone)
        for u in (-2.67, 0.0, 2.67):
            side.frame(u - .66, u + .66, 1.3, 2.45, .08, T - .03, T + .07, frame)
            side.box(u - .59, u + .59, 1.37, 2.38, T - .02, T + .02, GLASS, 2)
            for k in (-1, 1):
                side.box(u + k * .2 - .018, u + k * .2 + .018, 1.37, 2.38, T + .005, T + .048, frame)
            side.box(u - .59, u + .59, 1.86, 1.9, T + .007, T + .042, frame)
            side.wedge(u - .76, u + .76, 1.19, 1.32, 1.25, T - .022, T + .16, stone)
            side.box(u - .76, u + .76, 2.44, 2.62, T - .025, T + .079, stone)

    # Saw-tooth roof: every tooth glazed towards -X.
    teeth = split(-5.13, 5.13, 3.42)
    front_z, back_z = zf + .17, -zf - .17
    for i, (a, b) in enumerate(zip(teeth, teeth[1:])):
        slope = [(a - .14, 4.78), (b + .03, 3.24), (b + .03, 3.4), (a - .14, 4.94)]
        courses_n = 5
        for k in range(courses_n):
            p = Vector((a - .14, 4.78)).lerp(Vector((b + .03, 3.24)), k / courses_n)
            q = Vector((a - .14, 4.78)).lerp(Vector((b + .03, 3.24)), (k + 1) / courses_n)
            part = [(p.x, p.y), (q.x, q.y), (q.x, q.y + .15), (p.x, p.y + .11)]
            solid = prism(g, [Vector((x, y, back_z)) for x, y in part], [Vector((x, y, front_z)) for x, y in part],
                          tone(roof, (1.06, .94, 1.0, .9, 1.04)[(k + i) % 5]), 1)
        for z in (back_z - .02, front_z + .02):
            beam(g, (a - .17, 4.93, z), (b + .06, 3.36, z), .12, stone, depth=.07)
        # North light.
        cube(g, a - .02, a + .06, 3.19, 4.74, -zf + .06, zf - .06, '#9fc9d2', 2)
        for z in split(-zf + .06, zf - .06, .98):
            cube(g, a - .065, a + .09, 3.195, 4.77, z - .035, z + .035, stone)
        cube(g, a - .09, a + .11, 4.72, 4.84, back_z + .05, front_z - .05, stone)
        cube(g, a - .1, a + .12, 3.18, 3.34, -zf + .04, zf - .04, stone)
        for name in ('front', 'back'):
            side = S[name]
            tri = [(a, 3.196), (b, 3.196), (b, 3.3), (a, 4.82)]
            side.prism(tri, -T + .002, T - .002, tone(brick, (1.0, .95)[i % 2]))
            side.box(a - .075, a + .075, 3.22, 4.86, T - .03, T + .055, stone)
            if i != 1 or name == 'back':
                disc(side, a + .85, 3.72, .3, T - .02, T + .06, stone, 10)
                disc(side, a + .85, 3.72, .21, T + .04, T + .085, GLASS, 10, 2)

    front = S['front']
    front.lift_height = 3.0

    def panes(side, n):
        for k in range(6):
            u = -2.5 + k
            side.frame(u - .36, u + .36, 1.75, 2.3, .06, n - .02, n + .03, stone)
            side.box(u - .32, u + .32, 1.79, 2.26, n - .02, n + .008, GLASS, 2)
        for u in (-1.5, 1.5):
            side.prism([(u - 1.3, .45), (u - 1.12, .45), (u + 1.3, 1.42), (u + 1.12, 1.42)], n - .02, n + .026, tone(door, .72))
        side.box(-.03, .03, .32, 2.7, n - .02, n + .034, DARK, 1)
    lift_door(g, front, 3.02, 2.79, door, 8, panes, rail_top=3.35)
    for s in (-1, 1):
        lamp(front, s * 3.42, 2.3)
    # Sign over the door: a cog wheel.
    front.box(-.62, .62, 2.93, 3.82, T - .02, T + .09, stone)
    front.frame(-.68, .68, 2.87, 3.88, .08, T - .03, T + .11, frame)
    teeth_n = 9
    ring = []
    for k in range(teeth_n * 4):
        a = tau * k / (teeth_n * 4)
        r = .36 if k % 4 < 2 else .27
        ring.append((r * cos(a), 3.375 + r * sin(a)))
    front.prism(ring, T + .07, T + .14, '#d9863d', 1)
    disc(front, 0, 3.375, .12, T + .12, T + .165, frame, 10, 1)

    # Chimney stack at the back, stove pipe, timber rack and yard things.
    cx, cz = 3.7, -zf - .42
    cube(g, cx - .34, cx + .34, 0, 5.3, cz - .34, cz + .34, tone(brick, .88))
    for y in (.0, 3.3, 5.0):
        rect_ring(g, (cx - .4, cx + .4, cz - .4, cz + .4), (cx - .3, cx + .3, cz - .3, cz + .3), y, y + .14, stone)
    rect_ring(g, (cx - .42, cx + .42, cz - .42, cz + .42), (cx - .2, cx + .2, cz - .2, cz + .2), 5.28, 5.46, stone)
    cube(g, cx - .22, cx + .22, 5.29, 5.33, cz - .22, cz + .22, DARK)
    for name in ('right', 'left'):
        downpipe(S[name], 3.6 if name == 'left' else -3.6, 3.05, face=T + .02)
    left = -w / 2 - .09
    for z in (-2.6, -.9):
        for y in (.0, 1.1):
            cube(g, left - .55, left + .01, y + .05, y + .14, z - .05, z + .05, DARK, 1)
        cube(g, left - .56, left - .48, 0, 1.45, z - .045, z + .045, DARK, 1)
    for row, y in enumerate((.14, 1.19)):
        for i in range(4 - row):
            cube(g, left - .5 + i * .13, left - .39 + i * .13, y - .004, y + .12 + .02 * (i % 2), -3.1 - .08 * row, -.5 + .1 * (i % 2),
                 ('#c99a62', '#b98a55', '#d8ad76')[i % 3])
    for i, (x, z) in enumerate(((5.55, 1.4), (5.55, .7), (5.6, 2.1))):
        barrel(g, x, z, 0, .29, .86, ('#3f6f8c', '#d99a35', '#3f6f8c')[i])
    crate(g, -4.2, 0, zf + .55, .62, turn=.12)
    crate(g, -4.15, .62, zf + .55, .42, '#b98a55', turn=-.2)
    barrel(g, 4.6, zf + .5, 0, .28, .8)

    # Inside: long benches, machines, tool board, timber on trestles.
    for x0, x1 in ((-4.6, -1.6), (1.4, 4.4)):
        cube(g, x0, x1, 1.0, 1.1, -zf + .09, -zf + .85, WOOD)
        for x in split(x0 + .1, x1 - .1, 1.4):
            cube(g, x - .06, x + .06, .19, 1.02, -zf + .14, -zf + .78, DARK, 1)
    box((-2.2, 1.24, -zf + .6), (.3, .3, .26), '#3f6f8c', bevel=.05, material=1).into(g)
    cube(g, -4.2, -3.5, 1.09, 1.34, -zf + .2, -zf + .55, '#c0503f')
    for x in (2.0, 2.4, 2.8):
        revolve(g, [(.11, 1.095), (.11, 1.4), (.06, 1.46)], 8, '#d99a35', (x, 0, -zf + .42))
    cube(g, -1.1, -.6, .19, .34, -zf + .15, -zf + .75, DARK, 1)
    revolve(g, [(.07, .3), (.07, 1.85)], 10, '#aab4b6', (-.85, 0, -zf + .35), material=1)
    cube(g, -1.02, -.68, .95, 1.03, -zf + .34, -zf + .82, '#aab4b6', 1)
    box((-.85, 1.92, -zf + .48), (.34, .34, .66), '#3f7a67', bevel=.07).into(g)
    pipe(g, [(-.85, 1.76, -zf + .72), (-.85, 1.35, -zf + .72)], .03, STEEL)
    for side_x in (-w / 2, w / 2):
        s = 1 if side_x > 0 else -1
        cube(g, side_x - s * .08 - .03, side_x - s * .08 + .03, 1.4, 2.5, -1.6, 1.0, '#8a6a48')
        for i in range(6):
            z = -1.35 + i * .42
            h = .4 + .12 * ((i * 7) % 4)
            x = side_x - s * .12
            cube(g, x - .018, x + .018, 2.35 - h, 2.35, z - .025, z + .025, '#cfd6d4', 1)
            cube(g, x - .024, x + .024, 2.28, 2.44, z - .08, z + .08, DARK, 1)
    for z in (1.2, 2.6):
        for x in (-4.5, -3.9):
            beam(g, (x, .19, z), (-4.2, .9, z), .09, WOOD_DARK)
        cube(g, -4.78, -3.75, .8, .87, z - .06, z + .06, WOOD_DARK)
    for i in range(3):
        cube(g, -4.75 + i * .34, -4.46 + i * .34, .86, .96 + .004 * i, .7, 3.0 - .2 * i, ('#d8ad76', '#c99a62', '#d8ad76')[i])
    crate(g, 4.3, .19, 1.6, .7, turn=.2)
    crate(g, 4.35, .19, 2.55, .55, '#b98a55', turn=-.1)
    for x in (-1.71, 1.71):
        cube(g, x - .06, x + .06, 3.06, 3.22, -zf + .06, zf - .06, '#7f8f92', 1)
        for z in (-1.6, 1.6):
            ceiling_lamp(g, x, 3.08, z, .3, '#3f7a67')
    return g


# -- barn --------------------------------------------------------------------

def barn(entry):
    """Red board and batten barn under a gambrel roof with a hay loft."""
    w, d = 10, 12
    g = shell(entry, w, d, industrial=True)
    red, white, roof, stone = '#a9443a', '#f1e7d0', '#6a5a55', '#938b7e'
    zf = d / 2
    floor_slab(g, w, d, paint='#9a7450', stone=stone)
    S, U = sides(g, w, d), spans(w, d)
    holes = dict(front=window_holes((-4.05, 4.05), .2) + [(-3, 3, .2, 2.75)],
                 back=window_holes((-4, -2, 0, 2, 4), .2), right=[], left=[])

    def boards(u, y):
        return tone(red, (1.0, .93, 1.05)[int((u + 10) / .45) % 3])

    def inner(u, y):
        return tone('#b98d60', (1.0, .92, 1.06)[int((u + 10) / .5) % 3])
    for name, side in S.items():
        u0, u1 = U[name]
        breaks = [u0 + .45 * k for k in range(1, int((u1 - u0) / .45) + 1)]
        wall(side, u0, u1, .197, 3.2, holes[name], boards, inner, reveal=white, ubreaks=breaks)
        front = name == 'front'
        cut = holes[name] + ([(-3.3, 3.3, 0, 3.3)] if front else [])
        if name in ('right', 'left'):
            cut += [(u - .62, u + .62, 1.08, 2.42) for u in (-3.6, 0, 3.6)]
        ribs(side, u0 + .1, u1 - .1, .42, 3.074, .45, .06, tone(red, .86), holes=cut, depth=.03, clear=.09)
        for a, b in ([(u0 - .03, -3.22), (3.22, u1 + .03)] if front else [(u0 - .03, u1 + .03)]):
            plinth_band(side, a, b, .45, stone, step=1.1, depth=.043)
            side.box(a - .006, b + .006, 3.07, 3.22, T - .028, T + .075, white)
        for hole in holes[name]:
            if hole[1] - hole[0] < 2:
                window(side, hole, white, white, cols=2, rows=2, lintel=white)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 + T), sz * (d / 2 + T)
            cube(g, min(x - sx * .14, x + sx * .085), max(x - sx * .14, x + sx * .085), .02, 3.21,
                 min(z - sz * .14, z + sz * .085), max(z - sz * .14, z + sz * .085), white)

    half = [(5.45, 3.02), (4.05, 4.72), (0, 5.76)]
    profile_roof(g, half, -zf - .34, zf + .34, roof, under='#8a6a48', cap='#4c403d', course=.45, thick=.12, verge=white)
    for name in ('front', 'back'):
        side = S[name]
        gable(side, half, 3.2, 5.09, red)
        for k in range(-11, 12):
            u = k * .43
            top = min(roof_height(half, abs(u) - .04), roof_height(half, abs(u) + .04)) - .03
            if top > 3.4 and not (abs(u) < 1.02 and name == 'front'):
                side.box(u - .03, u + .03, 3.19, top, T - .02, T + .026, tone(red, .86))
    # Hay loft door with hoist beam above the big door.
    front = S['front']
    front.frame(-.98, .98, 3.34, 4.86, .12, T - .03, T + .09, white)
    for s in (-1, 1):
        a, b = sorted((s * .03, s * .88))
        front.box(a, b, 3.44, 4.76, T - .02, T + .04, tone(red, .9))
        front.frame(a + .004, b - .004, 3.444, 4.756, .08, T + .02, T + .062, white)
        front.prism([(a + .03, 3.5), (a + .13, 3.47), (b - .03, 4.7), (b - .13, 4.73)], T + .02, T + .056, white)
        front.prism([(b - .03, 3.5), (b - .13, 3.47), (a + .03, 4.7), (a + .13, 4.73)], T + .022, T + .05, white)
    front.box(-.09, .09, 5.02, 5.2, T - .02, T + .58, WOOD_DARK)
    revolve(g, [(.0, -.04), (.11, -.04), (.11, .04), (.0, .04)], 8, DARK, (0, 4.92, zf + T + .48), axis='X', material=1)
    pipe(g, [(0, 4.86, zf + T + .5), (0, 4.72, zf + T + .5)], .012, '#cdb078', material=0)
    for i in range(9):
        at = front.p(-.7 + i * .17, 3.34 + .04 * (i % 3), T + .09)
        octa(g, at, .13 + .02 * (i % 2), tone(HAY, (1, 1.08, .92)[i % 3]), (1, .55, .7), turn=i * .7, axis='Y')

    def buried(y):
        # Dormer parts end inside the roof slab, not in the loft below it.
        return max(4.08, 4.1 + (4.72 - y) / 1.214)

    for sx in (-1, 1):
        for zc in (-2.6, 2.2):
            body = [(sx * 5.06, 3.52), (sx * 5.06, 4.34), (sx * 4.36, 4.345)]
            prism(g, [Vector((x, y, zc - .48)) for x, y in body], [Vector((x, y, zc + .48)) for x, y in body], red)
            roof_shape = [(zc - .66, 4.28), (zc, 4.74), (zc + .66, 4.28), (zc + .66, 4.4), (zc, 4.87), (zc - .66, 4.4)]
            prism(g, [Vector((sx * buried(y), y, z)) for z, y in roof_shape], [Vector((sx * 5.2, y, z)) for z, y in roof_shape], '#4c403d')
            infill = [(zc - .46, 4.32), (zc + .46, 4.32), (zc, 4.66)]
            prism(g, [Vector((sx * buried(y), y, z)) for z, y in infill], [Vector((sx * 5.045, y, z)) for z, y in infill], tone(red, .93))
            xs = sorted((sx * 5.03, sx * 5.1))
            cube(g, *xs, 3.66, 4.29, zc - .36, zc + .36, white)
            xs = sorted((sx * 5.08, sx * 5.115))
            cube(g, *xs, 3.73, 4.22, zc - .29, zc + .29, GLASS, 2)
            xs = sorted((sx * 5.1, sx * 5.135))
            cube(g, *xs, 3.72, 4.23, zc - .022, zc + .022, white)
    front.lift_height = 3.0

    def braces(side, n):
        for a, b in ((-2.96, -.05), (.05, 2.96)):
            side.frame(a, b, .34, 2.7, .15, n - .02, n + .03, white)
            side.prism([(a + .08, .43), (a + .28, .4), (b - .08, 2.62), (b - .28, 2.65)], n - .02, n + .024, white)
            side.prism([(b - .08, .43), (b - .28, .4), (a + .08, 2.62), (a + .28, 2.65)], n - .022, n + .018, white)
            side.box(a + .06, b - .06, 1.47, 1.6, n - .02, n + .036, white)
        for u in (-.3, .3):
            side.box(u - .04, u + .04, 1.2, 1.5, n, n + .09, DARK, 1)
    lift_door(g, front, 3.02, 2.78, tone(red, 1.06), 6, braces, rail_top=3.06, rail=WOOD_DARK)
    for s in (-1, 1):
        lamp(front, s * 3.42, 2.3)

    # Solid long walls: stall shutters, ventilation slats.
    for name in ('right', 'left'):
        side = S[name]
        for u in (-3.6, 0, 3.6):
            side.box(u - .55, u + .55, 1.15, 2.35, T - .02, T + .048, tone(red, .8))
            side.frame(u - .62, u + .62, 1.08, 2.42, .1, T - .03, T + .085, white)
            side.prism([(u - .52, 1.18), (u - .4, 1.18), (u + .52, 2.32), (u + .4, 2.32)], T + .02, T + .07, white)
            side.prism([(u + .52, 1.18), (u + .4, 1.18), (u - .52, 2.32), (u - .4, 2.32)], T + .022, T + .064, white)
    for name in ('right', 'left'):
        downpipe(S[name], 5.4 if name == 'right' else -5.4, 3.0, face=T + .04)

    # Farm yard: stacked bales, trough, milk churns, cart wheel.
    def bale(x, y, z, turn=0):
        box((0, 0, 0), (.86, .46, .5), HAY, bevel=.08).rotate(turn).move((x, y + .23, z)).into(g)
        for off in (-.22, .22):
            box((0, 0, 0), (.05, .478, .52), '#a9772f').move((off, 0, 0)).rotate(turn).move((x, y + .24, z)).into(g)
    bale(-4.55, 0, zf + .5, .06)
    bale(-3.66, 0, zf + .45, -.08)
    bale(-4.12, .455, zf + .46, .1)
    cube(g, 3.55, 4.85, .0, .16, zf + .25, zf + .75, WOOD_DARK)
    rect_ring(g, (3.5, 4.9, zf + .2, zf + .8), (3.6, 4.8, zf + .3, zf + .7), .12, .55, WOOD)
    cube(g, 3.58, 4.82, .14, .44, zf + .28, zf + .72, '#4d8fa6', 2)
    for x, z in ((-w / 2 - .4, 3.6), (-w / 2 - .45, 3.0)):
        revolve(g, [(.2, 0), (.22, .5), (.12, .65), (.11, .78), (.15, .8), (0, .84)], 9, '#bfc8c9', (x, 0, z), material=1)
    hub = (w / 2 + .24, .56, -2.0)
    lathe([(.46, -.045), (.56, -.045), (.56, .045), (.46, .045)], 14, WOOD_DARK, axis='X', center=hub, closed=True).into(g)
    revolve(g, [(0, -.09), (.11, -.09), (.11, .09), (0, .09)], 8, DARK, hub, axis='X', material=1)
    for i in range(4):
        a = i * pi / 4 + .2
        beam(g, (hub[0], hub[1] - .5 * sin(a), hub[2] - .5 * cos(a)), (hub[0], hub[1] + .5 * sin(a), hub[2] + .5 * cos(a)),
             .06, WOOD, depth=.045 + .002 * i)

    # Inside: stalls, hay stacks, loft joists, lanterns.
    for s in (-1, 1):
        for z in (-3.0, -.2, 2.6):
            for x in (s * 4.85, s * 2.9):
                cube(g, x - .07, x + .07, .19, 1.55, z - .07, z + .07, WOOD_DARK)
            for y in (.55, .95, 1.3):
                cube(g, min(s * 4.9, s * 2.9), max(s * 4.9, s * 2.9), y, y + .16, z - .035, z + .035, WOOD)
    for x, y, z, turn in ((-4.3, .19, -5.3, 0), (-3.35, .19, -5.35, .05), (-2.4, .19, -5.3, -.04), (-3.9, .65, -5.32, .08),
                          (-2.85, .65, -5.3, -.06), (-3.4, 1.11, -5.3, 0), (3.6, .19, -5.3, .1), (4.4, .19, -4.4, 1.5),
                          (-4.3, .19, -1.6, 1.62), (4.3, .19, 1.2, 1.5)):
        bale(x, y, z, turn)
    for z in (-4.0, -1.3, 1.4, 4.1):
        cube(g, -w / 2 + .06, w / 2 - .06, 3.04, 3.22, z - .08, z + .08, WOOD_DARK)
        for s in (-1, 1):
            beam(g, (s * 4.85, 2.4, z), (s * 4.2, 3.08, z), .1, WOOD_DARK)
            cube(g, s * 2.2 - .06, s * 2.2 + .06, 3.18, roof_height(half, 2.2) + .03, z - .06, z + .06, WOOD_DARK)
    cube(g, -w / 2 + .1, w / 2 - .1, 3.19, 3.27, -zf + .1, -2.6, '#a97f55')
    for x, z in ((-3.2, -4.6), (-1.8, -5.1), (2.4, -4.4), (3.5, -5.0), (.4, -5.2)):
        octa(g, (x, 3.45, z), .7, tone(HAY, 1.04), (1, .55, .85), turn=x, axis='Y')
    for x, z in ((0, -1.3), (0, 2.75)):
        ceiling_lamp(g, x, 3.1 if z < 0 else 5.78, z, .35 if z < 0 else 2.9, '#8a3d35')
    return g


# -- water tower -------------------------------------------------------------

def water_tower(entry):
    """Riveted steel tank on a braced lattice tower with a caged ladder."""
    from geometry import Mesh
    g = Mesh(entry['id'])
    leg, brace, tank, band, roof, pale = '#5c6b73', '#728089', '#4f8f8c', '#35464d', '#b4533f', '#e9e1cb'

    def foot(sx, sz, y):
        r = 1.72 - .42 * y / 5.9
        return Vector((sx * r, y, sz * r))
    corners = [(1, 1), (1, -1), (-1, -1), (-1, 1)]
    for sx, sz in corners:
        x, z = sx * 1.72, sz * 1.72
        box((x, .2, z), (.62, .4, .62), '#a39d90', bevel=.08).into(g)
        cube(g, x - .2, x + .2, .39, .47, z - .2, z + .2, band, 1)
        beam(g, foot(sx, sz, .42), foot(sx, sz, 5.93), .19, leg, material=1)
    levels = [.75, 2.45, 4.1, 5.65]
    for i, (a, b) in enumerate(zip(corners, corners[1:] + corners[:1])):
        for low, high in zip(levels, levels[1:]):
            beam(g, foot(*a, low), foot(*b, high), .055, brace, material=1)
            beam(g, foot(*b, low), foot(*a, high), .045, brace, material=1)
        for y in levels[1:]:
            beam(g, foot(*a, y + .002 * i), foot(*b, y + .002 * i), .1, leg, material=1)
    for x in (-.9, .9):
        cube(g, x - .09, x + .09, 5.86, 6.02, -1.5, 1.5, leg, 1)
    for z in (-1.32, 1.32):
        cube(g, -1.5, 1.5, 5.84, 6.0, z - .09, z + .09, leg, 1)
    # Catwalk with grating and railing.
    n = 16
    revolve(g, [(1.55, 6.0), (2.24, 6.0), (2.24, 6.09), (1.55, 6.09)], n, band, (0, 0, 0), material=1)
    ring = [(2.17 * cos(tau * i / n), 6.09, 2.17 * sin(tau * i / n)) for i in range(n + 1)]
    for i, (a, b) in enumerate(zip(ring, ring[1:])):
        a, b = Vector(a), Vector(b)
        if i != 3:
            beam(g, a + Vector((0, .9, 0)), b + Vector((0, .9, 0)), .055 + .003 * (i % 2), leg, depth=.05 + .003 * (i % 2), material=1)
            beam(g, a + Vector((0, .46, 0)), b + Vector((0, .46, 0)), .035 + .003 * (i % 2), leg, depth=.03 + .003 * (i % 2), material=1)
        cube(g, a.x - .03, a.x + .03, 6.07, 6.99, a.z - .03, a.z + .03, leg, 1)
    # The tank: dished bottom, stave shades, riveted hoops and a conical cap.
    shades = []
    profile = [(.0, 6.02), (1.2, 6.1), (1.78, 6.4), (1.8, 7.3), (1.8, 8.25)]
    body = lathe(profile, n, tank, material=1)
    body.paint(lambda c, nn: tone(tank, (1.0, .9, 1.07, .95)[int((atan2(c.z, c.x) + pi) / (tau / n)) % 4]))
    body.into(g)
    for y in (6.38, 7.02, 7.66, 8.2):
        revolve(g, [(1.77, y), (1.845, y + .01), (1.845, y + .09), (1.77, y + .1)], n, band, (0, 0, 0), material=1)
        for i in range(n * 2):
            a = tau * (i + .5) / (n * 2)
            r = 1.84 * cos(tau / n / 2) / cos((a % (tau / n)) - tau / n / 2)
            octa(g, (r * cos(a), y + .05, r * sin(a)), .032, '#c3ccca', material=1)
    revolve(g, [(1.72, 8.28), (2.06, 8.3), (2.06, 8.38), (.16, 9.36), (.0, 9.38)], n, roof, (0, 0, 0))
    for i in range(n):
        a = tau * i / n
        beam(g, (2.0 * cos(a), 8.43, 2.0 * sin(a)), (.17 * cos(a), 9.37, .17 * sin(a)), .05, tone(roof, .76))
    revolve(g, [(.24, 9.3), (.24, 9.46), (.34, 9.5), (.1, 9.62), (.0, 9.64)], 8, band, (0, 0, 0), material=1)
    # Painted gauge board on the tank.
    cube(g, -.95, -.45, 6.6, 8.0, 1.66, 1.82, pale)
    cube(g, -.73, -.67, 6.72, 7.88, 1.8, 1.84, band)
    for k in range(6):
        cube(g, -.88, -.76, 6.8 + k * .2, 6.83 + k * .2, 1.8, 1.838, band)
    cube(g, -.67, -.52, 7.42, 7.52, 1.8, 1.85, '#d9903a')
    # Ladder with safety cage on the front, up to the catwalk.
    z = 2.3
    for x in (-.26, .26):
        cube(g, x - .03, x + .03, 0, 7.05, z - .03, z + .03, pale, 1)
        for y in (1.6, 3.7, 5.75):
            beam(g, (x, y, z), (x, y + .02, 1.42 if y < 5 else 1.9), .045, leg, material=1)
    for k in range(20):
        y = .28 + k * .3
        if y < 6.1:
            cube(g, -.25, .25, y - .018, y + .018, z - .02, z + .02, pale, 1)
    hoops = [2.3 + .62 * k for k in range(7)]
    arc = [(.4 * cos(a), .46 * sin(a)) for a in [pi * i / 6 for i in range(7)]]
    for y in hoops:
        pipe(g, [(-.26, y, z)] + [(x, y, z + .03 + dz) for x, dz in arc[::-1]] + [(.26, y, z)], .022, pale, sides=4)
    for x, dz in (arc[1], arc[3], arc[5]):
        cube(g, x - .016, x + .016, hoops[0] - .01, hoops[-1] + .01, z + .03 + dz - .016, z + .03 + dz + .016, pale, 1)
    # Down pipe with flange, hand wheel and spout.
    pipe(g, [(0, 6.1, -.1), (0, .9, -.1)], .14, '#8d9a9e', sides=8)
    pipe(g, [(0, 1.0, -.1), (0, .66, -.1), (.2, .55, -.1), (1.1, .55, -.1), (1.25, .42, -.1)], .12, '#8d9a9e', sides=8)
    for y in (1.2, 3.3, 5.4):
        revolve(g, [(.13, y), (.2, y), (.2, y + .1), (.13, y + .1)], 8, band, (0, 0, -.1), material=1)
    cube(g, -.1, .1, 0, .7, -.2, 0, '#a39d90')
    pipe(g, [(.55, .65, -.1), (.55, .92, -.1)], .03, band)
    wheel = [(.55 + .2 * cos(tau * i / 8), .92, -.1 + .2 * sin(tau * i / 8)) for i in range(9)]
    pipe(g, wheel, .028, '#c0503f', sides=5)
    for a, b in ((0, 4), (2, 6)):
        beam(g, wheel[a], wheel[b], .03, '#c0503f', depth=.025, material=1)
    return g


# -- outpost -----------------------------------------------------------------

def outpost(entry):
    """Arctic field station: insulated module on jacks, dish, mast and snow."""
    w, d = 8, 8
    g = shell(entry, w, d, flat=True)
    orange, white, navy, grey = '#d9783a', '#e7ecea', '#32485f', '#8f9da3'
    zf = d / 2
    floor_slab(g, w, d, paint='#6f7d84', stone=navy, kind='tiles', tile=.8, margin=.2)
    cube(g, .1, 1.9, 0, .1, zf + .19, zf + .75, grey, 1)
    for k in range(5):
        cube(g, .18, 1.82, .09, .115, zf + .28 + k * .1, zf + .32 + k * .1, navy, 1)
    S, U = sides(g, w, d), spans(w, d)
    holes = dict(front=window_holes((-3, -1, 3), .2) + [(.4, 1.6, .2, 2.6)],
                 back=window_holes((-3, -1, 1, 3), .2),
                 right=window_holes((-3, -1, 1, 3), .2), left=window_holes((-3, -1, 1, 3), .2))

    def skin(u, y):
        if y < .62:
            return navy
        if 2.62 < y < 2.82:
            return white
        return orange

    def inner(u, y):
        return navy if y < .5 else '#c5d0d2' if y < 2.7 else white
    for name, side in S.items():
        u0, u1 = U[name]
        wall(side, u0, u1, .197, 3.2, holes[name], skin, inner, reveal=white,
             ubreaks=(-2, 0, 2), ybreaks=(.5, .62, 2.62, 2.82))
        # Insulated panel joints.
        for u in (-2.0, 0.0, 2.0):
            if name == 'front' and u == 2.0:
                u = 2.05
            side.box(u - .045, u + .045, .24, 3.16, T - .02, T + .045, grey, 1)
            for y in (.45, 2.95):
                disc(side, u, y, .03, T + .02, T + .065, navy, 6, 1)
        for hole in holes[name]:
            if hole[1] - hole[0] < 1.25 and hole[2] > 1:
                u0_, u1_, y0, y1 = hole
                window(side, hole, navy, None, cols=2, rows=1, bar=.1)
                # Octagonal pressure frame around the pane.
                c = .22
                outer = [(u0_ - .13 + c, y0 - .13), (u1_ + .13 - c, y0 - .13), (u1_ + .13, y0 - .13 + c),
                         (u1_ + .13, y1 + .13 - c), (u1_ + .13 - c, y1 + .13), (u0_ - .13 + c, y1 + .13),
                         (u0_ - .13, y1 + .13 - c), (u0_ - .13, y0 - .13 + c)]
                inner_ = [(u0_ - .006 + c * .55, y0 - .006), (u1_ + .006 - c * .55, y0 - .006), (u1_ + .006, y0 - .006 + c * .55),
                          (u1_ + .006, y1 + .006 - c * .55), (u1_ + .006 - c * .55, y1 + .006), (u0_ - .006 + c * .55, y1 + .006),
                          (u0_ - .006, y1 + .006 - c * .55), (u0_ - .006, y0 - .006 + c * .55)]
                verts = [side.p(u, y, n) for n in (T - .02, T + .075) for u, y in outer + inner_]
                faces = []
                for i in range(8):
                    j = (i + 1) % 8
                    faces += [[i, j, 8 + j, 8 + i], [16 + i, 24 + i, 24 + j, 16 + j],
                              [i, 16 + i, 16 + j, j], [8 + i, 8 + j, 24 + j, 24 + i]]
                mesh(g, verts, faces, white)
    # Chamfered corner columns.
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * w / 2, sz * d / 2
            plan = [(-.2, .24), (.12, .24), (.24, .12), (.24, -.2), (-.2, -.2)]
            pts = [(x + sx * a, z + sz * b) for a, b in plan]
            prism(g, [Vector((px, .18, pz)) for px, pz in pts], [Vector((px, 3.3, pz)) for px, pz in pts], navy, 1)
            # Jacks with footplates and struts.
            jx, jz = sx * (w / 2 + .515), sz * (d / 2 + .5)
            revolve(g, [(.3, 0), (.3, .08), (.17, .16), (0, .17)], 10, grey, (jx, 0, jz), material=1)
            revolve(g, [(.11, .1), (.11, .72)], 8, white, (jx, 0, jz), material=1)
            revolve(g, [(.15, .48), (.15, .66), (0, .68)], 8, navy, (jx, 0, jz), material=1)
            beam(g, (jx, .62, jz), (sx * (w / 2 + .18), 1.45, sz * (d / 2 + .16)), .11, grey, material=1)
            beam(g, (jx, .2, jz), (sx * (w / 2 + .14), .14, sz * (d / 2 + .14)), .1, grey, material=1)
            cube(g, x + sx * .235 - .02, x + sx * .235 + .02, 1.3, 2.5, z - sz * .05 - .06, z - sz * .05 + .06, CYAN, 3)

    front = S['front']
    doorway(front, 1.0, paint='#8f9da3', frame=navy, glazed=True, angle=72, transom=True)
    # Airlock hood with chevrons and status lamps.
    hood = [(zf + .08, 2.86), (zf + .72, 2.72), (zf + .72, 2.88), (zf + .08, 3.06)]
    prism(g, [Vector((.15, y, z)) for z, y in hood], [Vector((1.85, y, z)) for z, y in hood], white)
    for x in (.22, 1.78):
        side_ = [(zf + .07, 2.3), (zf + .2, 2.3), (zf + .66, 2.76), (zf + .07, 2.9)]
        prism(g, [Vector((x - .05, y, z)) for z, y in side_], [Vector((x + .05, y, z)) for z, y in side_], navy, 1)
    for i in range(6):
        u = .28 + i * .25
        front.prism([(u, 2.7), (u + .12, 2.7), (u + .2, 2.83), (u + .08, 2.83)], .68, .725 + .002 * (i % 2), '#e9b64a')
    front.box(.88, 1.12, 2.66, 2.72, .5, .64, LAMP, 3)
    front.box(1.83, 1.97, 1.2, 1.55, T - .02, T + .06, navy, 1)
    front.box(1.86, 1.94, 1.43, 1.5, T + .04, T + .075, CYAN, 3)
    front.box(1.86, 1.94, 1.27, 1.37, T + .04, T + .072, white)
    vent(S['back'], 2.0, 2.99, .6, .22, face=T + .03)
    for u, name in ((-2.0, 'right'), (2.0, 'left')):
        side = S[name]
        pipe(g, [side.p(u - .3, .5, T + .14), side.p(u - .3, 2.45, T + .14), side.p(u + .3, 2.45, T + .14),
                 side.p(u + .3, 3.25, T + .14)], .07, white, sides=8)
    back = S['back']
    back.box(-.9, .9, .35, 1.0, T - .02, T + .42, white, 1)
    back.box(-.8, .8, .45, .9, T + .4, T + .45, navy, 1)
    for k in range(6):
        back.box(-.7 + k * .26, -.55 + k * .26, .52, .83, T + .43, T + .47, grey, 1)
    for i, u in enumerate((-2.7, -2.15)):
        barrel(g, u, -zf - .5, 0, .24, .8, CYAN if False else '#c0503f' if i else '#e9b64a')

    flat_roof(g, w, d, 3.2, white, navy, deck='#aab9bd', height=.36, strip=2.0)

    # Snow drifted against the jacks.
    def drift(x, y, z, rx, ry, rz, seed):
        rings = []
        for k, (f, h) in enumerate(((1.0, 0), (.86, .5), (.55, .86))):
            rings.append([Vector((x + rx * f * cos(tau * i / 14) * (.9 + .2 * noise((i // 2, seed, 1))), y + ry * h,
                                  z + rz * f * sin(tau * i / 14) * (.9 + .2 * noise((i // 2, seed, 1))))) for i in range(14)])
        verts = [v for ring in rings for v in ring] + [Vector((x, y + ry, z))]
        faces = [list(range(14))]
        for k in range(2):
            faces += [[k * 14 + i, k * 14 + 14 + i, k * 14 + 14 + (i + 1) % 14, k * 14 + (i + 1) % 14] for i in range(14)]
        faces += [[28 + i, 42, 28 + (i + 1) % 14] for i in range(14)]
        mesh(g, verts, faces, SNOW)
    drift(-3.94, 0, -2.6, .66, .42, 1.3, 5)
    drift(4.1, 0, 1.8, .55, .3, 1.0, 6)
    drift(-3.1, 0, 4.4, 1.0, .32, .5, 7)
    drift(3.3, 0, -4.4, 1.0, .5, .55, 8)

    # Satellite dish, mast, solar panel, roof hatch.
    at = Vector((-2.0, 4.28, -1.9))
    revolve(g, [(.38, 3.38), (.3, 3.55), (.16, 3.6), (.13, 4.25), (0, 4.27)], 8, grey, (at.x, 0, at.z), material=1)
    bowl = lathe([(.0, 0), (.45, .06), (.82, .2), (1.04, .4), (.98, .42), (.78, .25), (.42, .12), (.0, .07)], 14,
                 [white, white, white, navy, grey, grey, grey], material=0)
    turn = Matrix.Rotation(.62, 3, 'Y') @ Matrix.Rotation(.78, 3, 'X')
    bowl.transform(turn, at).into(g)
    tip = at + turn @ Vector((0, .8, 0))
    for a in (0, 2.1, 4.2):
        beam(g, at + turn @ Vector((.9 * cos(a), .32, .9 * sin(a))), tip, .035, navy, material=1)
    revolve(g, [(0, -.1), (.1, -.06), (.1, .06), (0, .1)], 6, navy, tip, material=1)
    hub = box((0, -.04, 0), (.34, .16, .34), navy, bevel=.04)
    hub.transform(turn, at).into(g)
    mx, mz = 2.4, -2.1
    pipe(g, [(mx, 3.38, mz), (mx, 5.5, mz)], .055, grey)
    revolve(g, [(.2, 3.38), (.16, 3.5), (0, 3.52)], 8, navy, (mx, 0, mz), material=1)
    for y, r in ((4.7, .42), (5.05, .32), (5.36, .22)):
        cube(g, mx - r, mx + r, y, y + .035, mz - .018, mz + .018, grey, 1)
        for s in (-1, 1):
            cube(g, mx + s * r - .02, mx + s * r + .02, y - .1, y + .13, mz - .022, mz + .022, white, 1)
    revolve(g, [(.08, 5.48), (.09, 5.58), (0, 5.63)], 8, BEACON, (mx, 0, mz), material=3)
    for gx, gz in ((-1.0, -1.0), (1.0, -.9), (.2, 1.2)):
        pipe(g, [(mx, 4.6, mz), (mx + gx, 3.39, mz + gz)], .012, navy, sides=4)
    for x in (-.4, .75, 1.9):
        prism(g, [Vector((x, y, z)) for y, z in ((3.55, 1.2), (3.61, 1.2), (4.14, 2.25), (4.08, 2.25))],
              [Vector((x + 1.02, y, z)) for y, z in ((3.55, 1.2), (3.61, 1.2), (4.14, 2.25), (4.08, 2.25))], '#2d4a78', 2)
        for dx in (.0, .5, 1.0):
            beam(g, (x + dx + .01, 3.615, 1.2), (x + dx + .01, 4.145, 2.25), .03, white, depth=.02, material=1)
        for z, top in ((1.35, 3.64), (2.15, 4.05)):
            cube(g, x + .46, x + .56, 3.38, top, z - .04, z + .04, grey, 1)
    cube(g, -.9, .1, 3.38, 3.62, -.9, .1, navy, 1)
    # Round access hatch and two goose neck vents.
    revolve(g, [(.55, 3.38), (.55, 3.52), (.46, 3.56), (0, 3.57)], 14, grey, (2.2, 0, .1), material=1)
    revolve(g, [(.32, 3.54), (.3, 3.62), (0, 3.66)], 12, orange, (2.2, 0, .1))
    for x, z in ((-2.6, -.1), (-1.9, .45)):
        pipe(g, [(x, 3.38, z), (x, 3.86, z), (x, 3.96, z + .14), (x, 3.9, z + .3)], .09, white, sides=8)
    box((-.4, 3.68, -.4), (.82, .14, .82), orange, bevel=.04).into(g)

    # Inside: bunk, console desk with screens, lockers, lamps.
    for y in (.55, 1.65):
        cube(g, -w / 2 + .1, -w / 2 + 1.0, y, y + .1, -3.8, -1.7, navy, 1)
        box((-w / 2 + .55, y + .19, -2.75), (.84, .2, 1.95), '#c0503f' if y < 1 else CYAN and '#4f8a84', bevel=.07).into(g)
        box((-w / 2 + .55, y + .34, -3.5), (.66, .13, .34), white, bevel=.05).into(g)
    for z in (-3.78, -1.72):
        cube(g, -w / 2 + .95, -w / 2 + 1.02, .19, 1.95, z - .035, z + .035, grey, 1)
    cube(g, -1.8, 1.8, .95, 1.02, -zf + .09, -zf + .85, white)
    for x in (-1.7, 0, 1.7):
        cube(g, x - .06, x + .06, .19, .97, -zf + .14, -zf + .78, navy, 1)
    for x in (-1.1, 0, 1.1):
        cube(g, x - .42, x + .42, 1.14, 1.66, -zf + .24, -zf + .34, navy, 1)
        cube(g, x - .35, x + .35, 1.21, 1.59, -zf + .325, -zf + .355, CYAN, 3)
        cube(g, x - .07, x + .07, 1.0, 1.16, -zf + .26, -zf + .31, grey, 1)
        cube(g, x - .28, x + .28, 1.015, 1.05, -zf + .5, -zf + .72, grey, 1)
    for i in range(4):
        x = w / 2 - .55
        z = -3.4 + i * .62
        cube(g, x, w / 2 - .085, .19, 2.15, z, z + .59, grey if i % 2 else '#a9b6ba', 1)
        cube(g, x - .02, x + .005, 1.2, 1.4, z + .46, z + .5, navy, 1)
    cube(g, -.9, .9, .196, .214, 1.2, 3.4, orange)
    for x, z in ((-1.8, 0), (1.8, 0)):
        cube(g, x - .5, x + .5, 3.15, 3.206, z - .9, z + .9, '#f4ead2')
    return g


WORKS = {'warehouse': warehouse, 'hangar': hangar, 'garage': garage, 'workshop': workshop,
         'barn': barn, 'water-tower': water_tower, 'outpost': outpost}
