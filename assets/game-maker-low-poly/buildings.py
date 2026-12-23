"""The complete buildings of the low-poly architecture pack (MIT).

Each design is its own piece of architecture. Colliders, sockets, connections,
the lift door of the works buildings and every walk-through opening are those
of the former generic kit; see ``buildkit.shell_colliders``.
"""
from math import cos, sin, tau, pi
from mathutils import Vector
from geometry import Mesh
from solids import box, tone, noise
from buildkit import (
    T, GLASS, GLASS_HI, LAMP, DARK, STONE, STEEL, WOOD, WOOD_DARK, PLASTER, BLOOM, LEAF,
    shell_colliders, entrance, cube, mesh, prism, beam, pipe, revolve, rect_ring, grid_slab, split,
    floor_slab, sides, spans, wall, window_holes, window, shutters, doorway, lamp, octa, shrub,
    flower_box, planter, ivy, tetra, crate, barrel, downpipe, vent, bricks, plinth_band, profile_roof,
    roof_height, gable, flat_roof, ac_unit, stairs, upper_floor, ceiling_lamp, rails)


def shell(entry, w, d, floors=1, level=3, industrial=False, flat=False):
    g = Mesh(entry['id'])
    shell_colliders(g, w, d, floors, level, industrial, flat)
    entrance(g, w, d, floors, industrial)
    return g


def storeys(g, w, d, floors):
    for floor in range(1, floors):
        upper_floor(g, w, d, floor * 3 + .2)
        stairs(g, w, d, floor * 3 - 2.8, floor == 1)


def corner_posts(g, w, d, y0, y1, paint, size=.2):
    """Trim that wraps the four wall corners."""
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (w / 2 + T), sz * (d / 2 + T)
            cube(g, min(x - sx * size, x + sx * .045), max(x - sx * size, x + sx * .045), y0, y1,
                 min(z - sz * size, z + sz * .045), max(z - sz * size, z + sz * .045), paint)


def gutter(g, x, y, z0, z1, paint=STEEL):
    """Eaves gutter running along Z."""
    s = 1 if x > 0 else -1
    cube(g, x - .09, x + .09, y - .09, y - .05, z0, z1, paint, 1)
    cube(g, x + s * .06 - .025, x + s * .06 + .025, y - .065, y + .025, z0 + .004, z1 - .004, paint, 1)


# -- house -------------------------------------------------------------------

def house(entry):
    """Cosy clapboard cottage: front gable, deep porch, two dormers, chimney."""
    w, d = 6, 8
    g = shell(entry, w, d)
    siding, trim, roof, accent = '#e9cd8b', '#f5efdd', '#ad4f3c', '#3d7a78'
    zf = d / 2
    floor_slab(g, w, d, front=zf + 1.14)
    cube(g, -.85, .85, 0, .11, zf + 1.13, zf + 1.45, STONE)
    S, U = sides(g, w, d), spans(w, d)
    holes = dict(front=window_holes((-1.85, 1.85), .2) + [(-.6, .6, .2, 2.6)],
                 back=window_holes((-2, 0, 2), .2),
                 right=window_holes((-3, -1, 1, 3), .2), left=window_holes((-3, -1, 1, 3), .2))
    for name, side in S.items():
        u0, u1 = U[name]
        wall(side, u0, u1, .197, 3.2, holes[name], siding, '#ead9bc', reveal=trim, lap=.024,
             ubreaks=(-1.4, 1.4) if name in ('front', 'back') else (-2, 0, 2))
        gaps = [(-.68, .68)] if name == 'front' else []
        if name != 'front':
            plinth_band(side, u0, u1, .4, STONE, gaps)
        for hole in holes[name]:
            if hole[3] > 2.58:
                continue
            window(side, hole, trim, trim, cols=2, rows=2, lintel=trim)
            if name != 'back':
                shutters(side, hole, accent)
    corner_posts(g, w, d, .2, 3.21, trim, .17)
    doorway(S['front'], 0, paint=accent, frame=trim)
    lamp(S['front'], .785, 1.85)
    for i, hole in enumerate(holes['front'][:2]):
        flower_box(S['front'], hole[0] - .02, hole[1] + .02, hole[2] - .07, seed=i)
    for name in ('right', 'left'):
        flower_box(S[name], 2.4, 3.6, 1.08, seed=4)
        flower_box(S[name], .4, 1.6, 1.08, seed=2)

    # Main roof, ridge front to back, with shingle gables and attic windows.
    half = [(3.36, 2.95), (0, 5.57)]
    profile_roof(g, half, -zf - .36, zf + .36, roof, cap='#8c3d30', verge=trim, course=.4)
    for name in ('front', 'back'):
        side = S[name]
        gable(side, half, 3.2, 3.09, siding)
        for k in range(1, 8):
            y = 3.2 + k * .25
            width = 3.09 - max(0, (y - 3.14) / .78) - .06
            if width > .2:
                side.box(-width, width, y - .012, y + .012, T - .02, T + .012, tone(siding, .82))
        side.box(-3.12, 3.12, 3.13, 3.27, T - .02, T + .05, trim)
        side.frame(-.5, .5, 3.68, 4.56, .09, T - .03, T + .085, trim)
        side.box(-.43, .43, 3.75, 4.49, T - .02, T + .03, GLASS, 2)
        side.box(-.025, .025, 3.75, 4.49, T + .01, T + .065, trim)
        side.wedge(-.58, .58, 3.6, 3.7, 3.66, T - .02, T + .17, trim)
    # Dormers on both slopes.
    for sign in (-1, 1):
        body = [(sign * 2.5, 3.7), (sign * 2.5, 4.5), (sign * 1.45, 4.5)]
        prism(g, [Vector((x, y, -.55)) for x, y in body], [Vector((x, y, .55)) for x, y in body], siding)
        tri = [(-.55, 4.49), (.55, 4.49), (0, 4.82)]
        prism(g, [Vector((sign * 2.34, y, z)) for z, y in tri], [Vector((sign * 2.496, y, z)) for z, y in tri], siding)
        profile_roof(g, [(.74, 4.4), (0, 4.86)], min(sign * 1.45, sign * 2.72), max(sign * 1.45, sign * 2.72),
                     roof, ridge_axis='X', thick=.08, course=.3, lip=.022, cap='#8c3d30')
        # Valley piece closing the dormer ridge into the main slope, clear of the attic.
        valley = [(sign * 1.51, 4.6, -.42), (sign * 1.51, 4.915, 0), (sign * 1.51, 4.6, .42), (sign * .95, 4.87, 0)]
        mesh(g, [Vector(v) for v in valley], [[0, 1, 2], [0, 3, 1], [1, 3, 2], [0, 2, 3]], '#8c3d30')
        face = S['right' if sign > 0 else 'left']
        n = 2.5 - w / 2
        face.frame(-.37, .37, 3.92, 4.45, .07, n - .03, n + .05, trim)
        face.box(-.31, .31, 3.98, 4.39, n - .02, n + .018, GLASS, 2)
        face.box(-.02, .02, 3.98, 4.39, n, n + .036, trim)
        face.box(-.43, .43, 3.855, 3.93, n - .02, n + .1, trim)

    # Porch: sloped roof on posts, balustrade either side of the step.
    pz = zf + 1.02
    shed = [(zf + .07, 2.93), (zf + 1.26, 2.62), (zf + 1.26, 2.72), (zf + .07, 3.05)]
    prism(g, [Vector((-3.2, y, z)) for z, y in shed], [Vector((3.2, y, z)) for z, y in shed], roof)
    for k, x in enumerate(split(-3.2, 3.2, .8)[:-1]):
        beam(g, (x + .4, 3.052, zf + .12), (x + .4, 2.722, zf + 1.25), .06, tone(roof, .76), depth=.04)
    cube(g, -3.14, 3.14, 2.5, 2.66, pz - .07, pz + .07, trim)
    for x in (-2.98, -.98, .98, 2.98):
        cube(g, x - .065, x + .065, .19, 2.52, pz - .065, pz + .065, trim)
        cube(g, x - .1, x + .1, .2, .375, pz - .1, pz + .1, trim)
        cube(g, x - .09, x + .09, 2.4, 2.47, pz - .09, pz + .09, trim)
    for a, b in ((-2.98, -.98), (.98, 2.98)):
        rails(g, [(a, .2, pz), (b, .2, pz)], .8, trim, spacing=.24, bar=.045, top=.085)
    for sx in (-2.98, 2.98):
        rails(g, [(sx, .2, zf + .16), (sx, .2, pz - .02)], .8, trim, spacing=.28, bar=.045, top=.075)
    planter(g, -1.3, zf + .42, .2, .18, 1)
    planter(g, 1.32, zf + .42, .2, .15, 2)
    # Door mat, bench by the left window.
    cube(g, -.5, .5, .195, .222, zf + .2, zf + .72, '#8a5a3c')
    for y, depth in ((.62, .42), (.98, .06)):
        cube(g, -2.55, -1.55, y, y + .07 if depth > .1 else y + .2, zf + .13, zf + .13 + depth, WOOD)
    for x in (-2.47, -1.63):
        cube(g, x - .04, x + .04, .2, .64, zf + .15, zf + .5, WOOD_DARK)
        cube(g, x - .035, x + .035, .6, 1.12, zf + .137, zf + .182, WOOD_DARK)

    # Chimney with cap and two pots.
    cx, cz = -1.25, -2.3
    stack = [(cx - .32, roof_height(half, cx - .32) + .06), (cx + .32, roof_height(half, cx + .32) + .06),
             (cx + .32, 5.86), (cx - .32, 5.86)]
    prism(g, [Vector((x, y, cz - .32)) for x, y in stack], [Vector((x, y, cz + .32)) for x, y in stack], '#9d5142')
    for k in range(6):
        y = 5.0 + k * .13
        cube(g, cx - .345 + .34 * (k % 2), cx - .005 + .34 * (k % 2), y, y + .09,
             cz - .338, cz + .338 - .002 * k, tone('#9d5142', (.85, 1.14)[k % 2]))
    rect_ring(g, (cx - .42, cx + .42, cz - .42, cz + .42), (cx - .2, cx + .2, cz - .2, cz + .2), 5.82, 5.97, STONE)
    cube(g, cx - .22, cx + .22, 5.83, 5.875, cz - .22, cz + .22, DARK)
    for x in (cx - .13, cx + .13):
        revolve(g, [(.1, 5.84), (.085, 6.1), (.11, 6.1), (.1, 6.13)], 7, '#c66f45', (x, 0, cz))
    # Rainwater: gutters along the eaves, pipes at the back and front corners.
    for sign in (-1, 1):
        gutter(g, sign * 3.43, 2.98, -zf - .33, zf + .33)
        side = S['right' if sign > 0 else 'left']
        downpipe(side, -zf + .22, 2.92)
        pipe(g, [(sign * 3.4, 2.9, -zf + .22), side.p(-zf + .22, 2.82, T + .09)], .045, STEEL)
    vent(S['back'], 0, 2.82, .36, .2)

    # Mailbox at the step.
    cube(g, 3.02, 3.12, 0, .92, zf + 1.3, zf + 1.4, WOOD_DARK)
    box((3.07, 1.04, zf + 1.34), (.3, .26, .42), '#c24b3f', bevel=.07).into(g)
    cube(g, 3.21, 3.235, 1.0, 1.3, zf + 1.28, zf + 1.34, '#e6b84f')
    for k, x in enumerate((-2.7, -2.2, 2.5, -1.6)):
        shrub(g, (x, .235, zf + 1.22 - .02 * (k % 2)), .27, .2, .16, k)
    ivy(S['back'], -2.75, .2, 2.4, .65, seed=3)

    # Inside: tie beams under the open roof, rug, hanging lamp, dresser.
    for z in (-1.6, 1.6):
        cube(g, -w / 2 + .02, w / 2 - .02, 3.08, 3.24, z - .07, z + .07, WOOD_DARK)
        cube(g, -.06, .06, 3.2, 5.55, z - .055, z + .055, WOOD_DARK)
    ceiling_lamp(g, 0, 3.1, -1.6, .45, '#c8784a')
    ceiling_lamp(g, 0, 3.1, 1.6, .45, '#c8784a')
    cube(g, -1.3, 1.3, .196, .216, -2.2, 1.0, '#9c4a44')
    cube(g, -1.05, 1.05, .2, .222, -1.95, .75, '#d9a866')
    cube(g, -2.3, -.5, .19, 1.0, -zf + .08, -zf + .55, WOOD)
    for x in (-1.85, -.95):
        cube(g, x - .4, x + .4, .34, .86, -zf + .52, -zf + .575, WOOD_DARK)
        octa(g, (x, .66, -zf + .59), .04, '#e0b459')
    planter(g, -1.9, -zf + .32, 1.0, .11, 3, height=.2)
    return g


# -- townhouse ---------------------------------------------------------------

def townhouse(entry):
    """Narrow two storey brick house with stepped gables and a two storey bay."""
    w, d = 6, 6
    g = shell(entry, w, d, floors=2)
    brick, stone, slate, door = '#a5523d', '#e4d8bf', '#4b5663', '#2f6152'
    zf = d / 2
    floor_slab(g, w, d, paint='#a8764f', stone='#8d877c')
    cube(g, -.95, .95, 0, .1, zf + .13, zf + .55, stone)
    S, U = sides(g, w, d), spans(w, d)
    ground, upper = window_holes((-1.9,), .2), window_holes((-1.9, 0), 3.2)
    bay_holes = window_holes((2,), .2) + window_holes((2,), 3.2)
    holes = dict(front=ground + upper + [(-.6, .6, .2, 2.6)],
                 back=window_holes((-2, 0, 2), .2) + window_holes((-2, 0, 2), 3.2))
    holes['right'] = holes['left'] = window_holes((-2, 0, 2), .2) + window_holes((-2, 0, 2), 3.2)

    def courses(u, y):
        return tone(brick, (1.0, .955, 1.035, .985)[int(y / .42) % 4])

    def plaster(u, y):
        return '#c6a983' if (y - .2) % 3 < .85 else '#ecdcc0'
    for name, side in S.items():
        u0, u1 = U[name]
        cut = holes[name] + (bay_holes if name == 'front' else [])
        wall(side, u0, u1, .197, 6.2, cut, courses, plaster, reveal=stone,
             ybreaks=[.42 * k for k in range(1, 15)])
        plinth_band(side, u0, u1, .62, '#8d877c', [(-.7, .7), (1.1, 2.9)] if name == 'front' else [])
        for hole in holes[name]:
            if hole[2] < 3:
                continue
            window(side, hole, stone, stone, cols=2, rows=2, lintel=stone)
            u = (hole[0] + hole[1]) / 2
            side.box(u - .09, u + .09, hole[3] - .006, hole[3] + .2, T - .02, T + .055, tone(stone, 1.08))
        bricks(side, u0 + .25, u1 - .25, .75, 5.9, brick, count=20, seed=len(name),
               holes=cut + ([(1.0, 3.0, 0, 6.0)] if name == 'front' else []))
    # Stone string courses and quoins.
    for name, side in S.items():
        u0, u1 = U[name]
        pieces = [(u0 - .018, 1.08), (2.92, u1 + .018)] if name == 'front' else [(u0 - .018, u1 + .018)]
        for a, b in pieces:
            side.box(a, b, 3.08, 3.3, T - .02, T + .05, stone)
    for k in range(14):
        y = .66 + k * .4
        long = .36 if k % 2 else .24
        for sx in (-1, 1):
            for sz in (-1, 1):
                x, z = sx * (w / 2 + T + .03), sz * (d / 2 + T + .03)
                cube(g, min(x, x - sx * long), max(x, x - sx * long), y, y + .3,
                     min(z, z - sz * (.6 - long)), max(z, z - sz * (.6 - long)), tone(stone, (1, .94)[k % 2]))
    for name in ('front', 'right', 'left', 'back'):
        side = S[name]
        if name == 'front':
            for hole in ground:
                window(side, hole, stone, stone, cols=2, rows=2, lintel=stone)
                flower_box(side, hole[0], hole[1], hole[2] - .05, seed=1)
            for i, hole in enumerate(upper):
                flower_box(side, hole[0], hole[1], hole[2] - .05, seed=2 + i)
        else:
            for hole in holes[name]:
                if hole[2] < 2:
                    window(side, hole, stone, stone, cols=2, rows=2, lintel=stone)

    # Bay window: stone aprons, glazed bands, slate cap.
    layers = []

    def bay(y0, y1, grow, paint, material=0):
        layers.append(grow)
        back_z = zf + .07 - .0032 * len(layers)
        plan = [(1.18 - grow, back_z), (1.48 - grow * .4, zf + .56 + grow),
                (2.52 + grow * .4, zf + .56 + grow), (2.82 + grow, back_z)]
        prism(g, [Vector((x, y0, z)) for x, z in plan], [Vector((x, y1, z)) for x, z in plan], paint, material)
        return plan
    bay(.0, .22, .06, '#8d877c')
    for base in (.2, 3.2):
        bay(base + (.015 if base < 1 else -.1), base + .85, .0, brick)
        bay(base + .83, base + .93, .055, stone)
        plan = bay(base + .91, base + 2.38, -.045, GLASS, 2)
        bay(base + 1.86, base + 1.92, -.015, stone)
        bay(base + 2.36, base + 2.52, .055, stone)
        bay(base + 2.5, base + 2.9, .0, brick)
        for x, z in ((1.2, zf + .11), (1.49, zf + .545), (2.0, zf + .55), (2.51, zf + .545), (2.8, zf + .11)):
            cube(g, x - .05, x + .05, base + .9, base + 2.38, z - .05, z + .05, stone)
    bay(6.06, 6.22, .09, stone)
    base_ring = [Vector((x, 6.2, z)) for x, z in ((1.1, zf + .08), (1.44, zf + .64), (2.56, zf + .64), (2.9, zf + .08))]
    top_ring = [Vector((x, 6.66, z)) for x, z in ((1.7, zf + .08), (1.82, zf + .18), (2.18, zf + .18), (2.3, zf + .08))]
    prism(g, base_ring, top_ring, slate)

    doorway(S['front'], 0, paint=door, frame=stone)
    cube(g, -.85, .85, 2.72, 2.84, zf + .06, zf + .5, stone)
    cube(g, -.9, .9, 2.83, 2.92, zf + .06, zf + .55, slate)
    for x in (-.74, .74):
        prism(g, [Vector((x - .05, y, z)) for y, z in ((2.73, zf + .07), (2.73, zf + .4), (2.3, zf + .08))],
              [Vector((x + .05, y, z)) for y, z in ((2.73, zf + .07), (2.73, zf + .4), (2.3, zf + .08))], stone)
    lamp(S['front'], -.92, 1.75)
    rails(g, [(-.98, 0, zf + .2), (-.98, 0, zf + .66)], .95, DARK, spacing=.15)
    rails(g, [(.98, 0, zf + .2), (.98, 0, zf + .66)], .95, DARK, spacing=.15)
    planter(g, -2.65, zf + .42, 0, .2, 2)
    planter(g, 1.03, zf + .9, 0, .13, 4)
    ivy(S['front'], -2.72, .2, 4.4, .6, seed=8)
    ivy(S['left'], 2.82, .2, 2.6, .4, seed=2)

    # Slate roof between stepped gables.
    half = [(3.36, 6.0), (0, 8.22)]
    profile_roof(g, half, -zf + .02, zf - .02, slate, cap='#8c6450', course=.36)
    steps = [(3.14, 6.72), (2.5, 7.2), (1.86, 7.62), (1.22, 8.06), (.58, 8.72)]
    outline = [(3.14, 6.19)]
    for i, (s0, top) in enumerate(steps):
        outline.append((s0, top))
        if i + 1 < len(steps):
            outline.append((steps[i + 1][0], top))
    mirrored = [(-u, y) for u, y in reversed(outline)]
    outline = outline + mirrored
    for name in ('front', 'back'):
        side = S[name]
        side.prism(outline, -T + .002, T - .002, brick)
        for i, (s0, top) in enumerate(steps):
            if i + 1 < len(steps):
                for sign in (-1, 1):
                    a, b = sorted((sign * (s0 + .06), sign * (steps[i + 1][0] - .02)))
                    side.box(a, b, top - .012, top + .1, -T - .05, T + .06, stone)
            else:
                side.box(-s0 - .06, s0 + .06, top - .012, top + .12, -T - .05, T + .06, stone)
        side.box(-3.1, 3.1, 6.12, 6.3, T - .02, T + .05, stone)
        side.frame(-.46, .46, 6.6, 7.62, .1, T - .03, T + .075, stone)
        side.box(-.39, .39, 6.68, 7.54, T - .02, T + .022, GLASS, 2)
        side.box(-.025, .025, 6.68, 7.54, T, T + .055, stone)
        side.box(-.39, .39, 7.1, 7.15, T + .002, T + .05, stone)
        side.wedge(-.55, .55, 6.5, 6.62, 6.57, T - .02, T + .15, stone)
        bricks(side, -2.6, 2.6, 6.38, 7.1, brick, count=12, seed=9, holes=[(-.6, .6, 6.4, 7.7)])
    # Kneeler stones close the eaves against both gables.
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * 3.3, sz * (d / 2)
            cube(g, x - .24, x + .24, 5.98, 6.2, z - .17, z + .17, stone)
            cube(g, x - .17, x + .17, 6.19, 6.36, z - .14, z + .14, stone)
    # Hoist beam with pulley and sack over the gable window.
    front = S['front']
    front.box(-.07, .07, 7.96, 8.1, T - .02, T + .55, WOOD_DARK)
    revolve(g, [(.0, -.035), (.1, -.035), (.1, .035), (.0, .035)], 8, DARK, (0, 7.87, zf + T + .46),
            axis='X', material=1)
    pipe(g, [(0, 7.82, zf + T + .5), (0, 7.62, zf + T + .5)], .012, '#c9ad77', material=0)
    # Chimney on the left slope.
    stack = [(-2.0, roof_height(half, -2.0) + .06), (-1.45, roof_height(half, -1.45) + .06), (-1.45, 8.72), (-2.0, 8.72)]
    prism(g, [Vector((x, y, -1.45)) for x, y in stack], [Vector((x, y, -.7)) for x, y in stack], tone(brick, .9))
    rect_ring(g, (-2.08, -1.37, -1.53, -.62), (-1.86, -1.59, -1.3, -.85), 8.68, 8.84, stone)
    cube(g, -1.9, -1.55, 8.7, 8.73, -1.34, -.81, DARK)
    for z in (-1.23, -.93):
        revolve(g, [(.09, 8.71), (.075, 8.98), (.1, 8.98), (.09, 9.0)], 7, '#c66f45', (-1.72, 0, z))
    for sign in (-1, 1):
        gutter(g, sign * 3.43, 6.04, -zf + .1, zf - .1)
        side = S['right' if sign > 0 else 'left']
        downpipe(side, -zf + .55, 5.98)
        pipe(g, [(sign * 3.42, 5.96, -zf + .55), side.p(-zf + .55, 5.88, T + .09)], .045, STEEL)
    vent(S['back'], 1.0, 3.0 - .35, .4, .24)

    storeys(g, w, d, 2)
    for z in (-1.2, 1.4):
        cube(g, -w / 2 + .02, w / 2 - .02, 6.06, 6.22, z - .07, z + .07, WOOD_DARK)
    ceiling_lamp(g, .5, 6.08, 1.4, .5, '#c8784a')
    cube(g, -.06, .06, 2.86, 3.02, .97, 1.03, DARK)
    ceiling_lamp(g, 0, 3.0, 1.0, .35, '#c8784a')
    cube(g, -.7, 1.8, .196, .214, -1.7, .9, '#3f6b69')
    cube(g, -.45, 1.55, .2, .22, -1.45, .65, '#d9a866')
    cube(g, w / 2 - .5, w / 2 - .08, .19, 1.05, -1.4, -.1, WOOD)
    planter(g, w / 2 - .3, -.45, 1.05, .1, 1, height=.18)
    cube(g, -.5, .7, 3.196, 3.214, -1.2, 1.1, '#9c4a44')
    return g


# -- shop --------------------------------------------------------------------

def shop(entry):
    """Corner store: deep display window, striped awning, sign, glazed door."""
    w, d = 8, 6
    g = shell(entry, w, d, flat=True)
    plaster, trim, green, red = '#dcae6c', '#f3ead3', '#2f6560', '#c2493b'
    zf = d / 2
    floor_slab(g, w, d, paint='#d9c7a4', stone='#8f8a80', kind='tiles')
    cube(g, .1, 1.9, 0, .1, zf + .13, zf + .5, STONE)
    S, U = sides(g, w, d), spans(w, d)
    display = (-3.6, .12, .82, 2.42)
    side_window = window_holes((2.85,), .2)
    holes = dict(front=[display, (.4, 1.6, .2, 2.6)] + side_window,
                 back=window_holes((-3, -1, 1, 3), .2),
                 right=window_holes((-2, 0, 2), .2), left=window_holes((-2, 0, 2), .2))

    def inner(u, y):
        return '#7fa39a' if y < 1.15 else PLASTER
    for name, side in S.items():
        u0, u1 = U[name]
        wall(side, u0, u1, .197, 3.2, holes[name], plaster, inner, reveal=trim,
             ubreaks=(-2, 0, 2))
        plinth_band(side, u0, u1, .6, green, [(.32, 1.68)] if name == 'front' else [], step=.6)
        for hole in holes[name]:
            if hole in (display, (.4, 1.6, .2, 2.6)):
                continue
            window(side, hole, trim, trim, cols=2, rows=2, lintel=trim)
        if name in ('right', 'left'):
            for hole in holes[name]:
                shutters(side, hole, green)
    corner_posts(g, w, d, .2, 3.21, trim, .22)
    front = S['front']
    doorway(front, 1.0, paint=green, frame=trim, glazed=True, angle=68)
    lamp(front, 1.95, 1.72)

    # Display window: a shallow lit case with goods, seen through slim joinery.
    u0, u1, y0, y1 = display
    front.box(u0 - .08, u1 + .08, y0 - .11, y1 + .08, -.54, -.48, '#8c5b3e')
    for a, b in ((u0 - .072, u0 + .005), (u1 - .005, u1 + .072)):
        front.box(a, b, y0 - .06, y1 + .04, -.5, -.06, '#a9774f')
    front.box(u0 - .02, u1 + .02, y0 - .1, y0 + .006, -.5, .06, '#c79a63')
    front.box(u0 - .02, u1 + .02, y1 - .006, y1 + .07, -.5, -.064, '#8c5b3e')
    front.frame(u0 - .04, u1 + .04, y0 - .04, y1 + .04, .11, -.02, T + .045, green)
    for u in (u0 + 1.24, u0 + 2.48):
        front.box(u - .03, u + .03, y0 + .06, y1 - .06, -.01, T + .02, green)
    front.box(u0 + .06, u1 - .06, 2.06, 2.12, -.004, T + .028, green)
    for u in (u0 + .62, u0 + 1.86, u0 + 3.1):
        front.box(u - .3, u + .3, 2.14, 2.34, -.012, .004, GLASS_HI, 2)
    front.wedge(u0 - .14, u1 + .14, y0 - .16, y0 - .02, y0 - .07, T - .03, T + .18, trim)
    front.box(u0 + .1, u1 - .1, 1.52, 1.57, -.49, -.2, '#c79a63')
    z = zf - .3
    for i, x in enumerate(split(-3.3, -2.3, .25)):
        revolve(g, [(.075, 1.57), (.08, 1.78), (.035, 1.84), (.035, 1.9)], 7,
                ('#c24b3f', '#e3b04d', '#5f8f4a')[i % 3], (x, 0, z))
    for i, x in enumerate((-1.75, -1.3, -.85)):
        box((x, .935 + .004 * i, z + .06), (.38, .24, .24), '#c8863f', bevel=.09).into(g)
    crate(g, -.35, .825, z, .4, turn=.25)
    crate(g, -2.95, .825, z, .34, '#b98a55', turn=-.2)
    for i, x in enumerate((-2.35, -2.15, -2.26)):
        octa(g, (x, .93 + (.13 if i == 2 else 0), z + .08), .12, ('#d9533f', '#e78a3c', '#d9533f')[i])
    for x in (-1.5, -.55):
        revolve(g, [(.1, 1.57), (.17, 1.72), (.14, 1.86), (.07, 1.9)], 8, '#e8dcc2', (x, 0, z))

    # Striped awning with a scalloped valance.
    y_wall, y_edge, reach = 2.98, 2.55, zf + 1.08
    xs = split(-3.95, 3.95, .52)
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        colour = red if i % 2 == 0 else trim
        section = [(zf + .06, y_wall - .07), (reach, y_edge - .06), (reach, y_edge + .01), (zf + .06, y_wall + .02)]
        prism(g, [Vector((a, y, z)) for z, y in section], [Vector((b, y, z)) for z, y in section], colour)
        m = (a + b) / 2
        flap = [(a + .004, y_edge - .03), (b - .004, y_edge - .03), (b - .004, y_edge - .2),
                (m + .1, y_edge - .28), (m - .1, y_edge - .28), (a + .004, y_edge - .2)]
        prism(g, [Vector((x, y, reach - .028)) for x, y in flap],
              [Vector((x, y, reach + .002 + .002 * (i % 2))) for x, y in flap], tone(colour, .93))
    for x in (-3.9, 3.9):
        beam(g, (x, 2.3, zf + .08), (x, y_edge - .03, reach - .08), .035, DARK, material=1)

    # Flat roof, raised sign parapet with a basket of fruit as the shop sign.
    flat_roof(g, w, d, 3.2, plaster, trim, height=.45)
    front.box(-2.55, 2.55, 3.18, 4.08, -.02, T + .1, green)
    front.frame(-2.62, 2.62, 3.12, 4.14, .1, -.04, T + .14, '#e2b451', 1)
    cube(g, -2.75, 2.75, 4.12, 4.2, zf - .12, zf + .26, trim)
    n = T + .085
    front.prism([(-.34, 3.5), (.34, 3.5), (.24, 3.28), (-.24, 3.28)], n, n + .06, '#c99253')
    front.box(-.38, .38, 3.48, 3.54, n, n + .075, '#a9713f')
    for u, y, paint, r in ((-.19, 3.62, '#d9533f', .13), (.04, 3.67, '#e9a93f', .14), (.22, 3.61, '#d9533f', .12)):
        ring = [(u + r * cos(tau * i / 8), y + r * sin(tau * i / 8)) for i in range(8)]
        front.prism(ring, n + .005 + r * .05, n + .05 + r * .05, paint)
    front.prism([(.04, 3.8), (.2, 3.94), (.02, 3.96)], n + .01, n + .045, '#6fa34c')
    for sign in (-1, 1):
        for i, length in enumerate((1.25, .95, .65)):
            y = 3.77 - i * .17
            front.box(sign * (.62 if sign > 0 else .62 + length), sign * (.62 + length if sign > 0 else .62),
                      y - .04, y + .025, n, n + .035, trim)
    ac_unit(g, 1.6, 3.4, -.9)
    ac_unit(g, -.2, 3.4, -1.3, w=.8, h=.45, l=.7)
    cube(g, -2.8, -1.6, 3.38, 3.52, -1.9, -.5, DARK, 1)
    for x in split(-2.75, -1.65, .36)[:-1]:
        prism(g, [Vector((x, y, z)) for x_, y, z in ((0, 3.51, -1.84), (0, 3.51, -.56), (0, 3.74, -1.2))],
              [Vector((x + .34, y, z)) for x_, y, z in ((0, 3.51, -1.84), (0, 3.51, -.56), (0, 3.74, -1.2))],
              '#8fb6c2', 2)
    for x, z in ((3.1, -2.2), (-3.3, 1.6)):
        revolve(g, [(.11, 3.38), (.11, 3.86), (.2, 3.9), (.0, 4.0)], 8, STEEL, (x, 0, z), material=1)

    # Street stall in front of the display, bench, barrel; crates at the back.
    cube(g, -3.45, -.25, .42, .5, zf + .2, zf + .72, WOOD)
    for x in (-3.35, -1.85, -.35):
        cube(g, x - .04, x + .04, 0, .44, zf + .25, zf + .67, WOOD_DARK)
    for i, x in enumerate((-3.0, -2.25, -1.45, -.7)):
        rect_ring(g, (x - .33, x + .33, zf + .22, zf + .71), (x - .27, x + .27, zf + .28, zf + .65),
                  .49, .68, '#c99a5f')
        for k in range(6):
            octa(g, (x - .18 + .18 * (k % 3), .61 + .02 * (k % 2), zf + .38 + .19 * (k // 3)), .105,
                 ('#d9533f', '#e78a3c', '#7da548', '#c9416b')[i])
    barrel(g, 3.55, zf + .45, 0, .27, .72)
    planter(g, 2.2, zf + .42, 0, .2, 3)
    back = S['back']
    for u, size, y in ((-2.2, .7, 0), (-1.4, .55, 0), (-2.1, .45, .7)):
        crate(g, u, y, -zf - .5, size, turn=.1 * u)
    vent(back, 2, 2.75, .6, .3)
    downpipe(back, -3.85, 3.3)
    downpipe(back, 3.85, 3.3)
    downpipe(S['right'], -2.7, 3.3)
    ivy(S['left'], 2.6, .2, 2.4, .7, seed=5)

    # Inside: counter with till, shelves with goods, lamps.
    cube(g, -w / 2 + .08, -w / 2 + .9, .19, 1.12, -1.7, .9, green)
    cube(g, -w / 2 + .074, -w / 2 + 1.0, 1.1, 1.18, -1.78, .98, '#c79a63')
    box((-w / 2 + .55, 1.33, -.4), (.42, .3, .5), '#d8d2c2', bevel=.08).into(g)
    cube(g, -w / 2 + .76, -w / 2 + .78, 1.3, 1.44, -.58, -.22, GLASS, 2)
    for y in (.55, .95):
        cube(g, -2.0, 2.4, y, y + .045, -zf + .085, -zf + .46, '#c79a63')
        for i, x in enumerate(split(-1.8, 2.2, .36)):
            if i % 4 == 3:
                continue
            revolve(g, [(.09, y + .043), (.095, y + .23), (.04, y + .28), (.04, y + .31)], 6,
                    ('#c24b3f', '#e3b04d', '#5f8f4a', '#4a7f9e')[(i + int(y * 10)) % 4], (x, 0, -zf + .28))
    for x in (-2.04, .2, 2.44):
        cube(g, x - .04, x + .04, .19, 1.06, -zf + .08, -zf + .48, WOOD_DARK)
    for x, z in ((w / 2 - .55, -zf + .55), (w / 2 - .55, -zf + 1.2)):
        barrel(g, x, z, .19, .26, .7)
    ceiling_lamp(g, -1.8, 3.2, 0, .4, green)
    ceiling_lamp(g, 1.8, 3.2, 0, .4, green)
    return g


# -- office ------------------------------------------------------------------

def office(entry):
    """Three storey glass curtain wall between limestone piers, roof plant."""
    w, d = 8, 8
    g = shell(entry, w, d, floors=3, flat=True)
    lime, mullion, accent = '#e6ddc9', '#38464f', '#d9803f'
    zf = d / 2
    floor_slab(g, w, d, paint='#cfc6b2', stone='#8a8880', kind='tiles')
    cube(g, -.2, 2.2, 0, .1, zf + .13, zf + .55, STONE)
    S, U = sides(g, w, d), spans(w, d)
    bands = [(.55, 2.75), (3.55, 5.75), (6.55, 8.75)]
    piers = w / 2 - .5
    ys = [y for band in bands for y in band] + [2.15, 5.15, 8.15]

    def skin(u, y):
        if abs(u) > piers:
            return tone(lime, (1.0, .96, 1.03)[int(y / .75) % 3])
        if any(a < y < b for a, b in bands):
            column = int((u + 4.5) / 1.0)
            floor = next(i for i, (a, b) in enumerate(bands) if a < y < b)
            top = y > bands[floor][0] + 1.6
            # A few lowered blinds and lit rooms: the house is in use.
            chance = noise((column, floor, 7))
            if top and chance > .66:
                return '#b9c3bd'
            if .46 < chance < .53 and not top:
                return ('#d9b274', 2)
            pane = (column, int(y / 1.6))
            return (('#2f5566', '#376276', '#294a5a', '#40707f')[int(noise((pane[0], pane[1], 1)) * 4) % 4], 2)
        if y < .55:
            return '#8a8880'
        if y > 8.75:
            return lime
        return '#4f7f86'

    def inside(u, y):
        if abs(u) > piers:
            return PLASTER
        if any(a < y < b for a, b in bands):
            return (GLASS_HI, 2)
        return '#d8ccb2'
    mull = [-3.5, -2.5, -1.5, -.5, .5, 1.5, 2.5, 3.5]
    for name, side in S.items():
        u0, u1 = U[name]
        hole = [(.4, 1.6, .2, 2.6)] if name == 'front' else []
        wall(side, u0, u1, .197, 9.2, hole, skin, inside, reveal=lime,
             ubreaks=[*mull, -piers, piers], ybreaks=ys + [.55])
        for u in mull[1:-1]:
            low = 2.68 if name == 'front' and .3 < u < 1.7 else .5
            side.box(u - .028, u + .028, low, 9.0, T - .02, T + .06, mullion, 1)
        for a, b in bands:
            for y in (a, b - .62):
                if name == 'front' and a < 1:
                    side.box(-piers - .012, .34, y - .024, y + .024, T - .02, T + .042, mullion, 1)
                    side.box(1.66, piers + .012, y - .024, y + .024, T - .02, T + .042, mullion, 1)
                else:
                    side.box(-piers - .012, piers + .012, y - .024, y + .024, T - .02, T + .045, mullion, 1)
        for y in (3.2, 6.2):
            side.box(-piers - .02, piers + .02, y - .14, y + .1, T - .02, T + .15, lime)
        corner = w / 2 + T + .13 if name in ('front', 'back') else d / 2 + T - .02
        for a, b in ((-corner, -piers), (piers, corner)):
            side.box(a, b, 0, 8.9, T - .02, T + .13, lime)
            for k in range(1, 12):
                side.box(a + .02, b - .02, k * .75 - .012, k * .75 + .012, T + .11, T + .134, tone(lime, .84))
    edge = w / 2 + T + .17
    rect_ring(g, (-edge, edge, -edge, edge), (-4.02, 4.02, -4.02, 4.02), 8.85, 9.22, lime)
    front = S['front']
    # Accent fin beside the entrance, canopy on tie rods, double glass door.
    front.box(-.08, .1, .2, 9.55, T - .02, T + .42, accent)
    doorway(front, 1.0, paint=mullion, frame=mullion, double=True, glazed=True, angle=74)
    cube(g, .12, 2.55, 2.8, 2.98, zf + .1, zf + 1.05, mullion, 1)
    cube(g, .2, 2.47, 2.775, 2.805, zf + .2, zf + .97, lime)
    for x in (.35, 2.35):
        beam(g, (x, 3.75, zf + .12), (x, 2.96, zf + .92), .035, STEEL, material=1)
    for x in (.6, 2.0):
        cube(g, x - .09, x + .09, 2.755, 2.785, zf + .62, zf + .8, LAMP, 3)
    # Company sign: an abstract mark of three rising bars.
    for i, h in enumerate((.16, .26, .36)):
        front.box(-1.7 + i * .2, -1.55 + i * .2, 2.86, 2.86 + h, T - .012, T + .2, accent)
    for x, seed in ((-.45, 2), (2.45, 4)):
        rect_ring(g, (x - .28, x + .28, zf + .24, zf + .76), (x - .19, x + .19, zf + .33, zf + .67), 0, .55, mullion, 1)
        cube(g, x - .22, x + .22, .02, .48, zf + .29, zf + .71, '#4a3b30')
        shrub(g, (x, .74, zf + .5), .27, .36, .26, seed)
    for x in (-3.1, -2.45, -1.8):
        pipe(g, [(x, 0, zf + .62), (x, .5, zf + .62), (x, .5, zf + .3), (x, 0, zf + .3)], .028, STEEL)

    flat_roof(g, w, d, 9.2, lime, mullion, deck='#6f6c68', height=.55)
    # Plant room / stair head over the stairwell, coolers, ducts, mast.
    cube(g, -3.6, -1.5, 9.38, 10.75, -3.5, -1.3, tone(lime, .93))
    cube(g, -3.7, -1.4, 10.73, 10.86, -3.6, -1.2, mullion, 1)
    cube(g, -2.95, -2.15, 9.39, 10.42, -1.32, -1.26, '#4f7f86')
    cube(g, -2.32, -2.24, 9.86, 9.98, -1.28, -1.22, STEEL, 1)
    for x in (.2, 1.6):
        ac_unit(g, x, 9.4, -2.2, w=1.1, h=.6, l=1.1)
    ac_unit(g, 2.6, 9.4, 1.0, w=1.2, h=.5, l=1.6)
    for k in range(3):
        cube(g, -1.52 + k * 1.02, -.54 + k * 1.02, 9.39 + .002 * k, 9.7 + .002 * k, -.9, -.55, '#b9bfba', 1)
    cube(g, -1.5, -1.17, 9.38, 9.66, -1.45, -.88, '#b9bfba', 1)
    for x in (-1.0, .6):
        cube(g, x - .05, x + .05, 9.38, 9.48, -.8, -.65, DARK, 1)
    for i in range(4):
        x = -2.9 + i * 1.05
        prism(g, [Vector((x, y, z)) for y, z in ((9.46, 1.2), (9.52, 1.2), (9.98, 2.1), (9.92, 2.1))],
              [Vector((x + .92, y, z)) for y, z in ((9.46, 1.2), (9.52, 1.2), (9.98, 2.1), (9.92, 2.1))], '#2d4a78', 2)
        cube(g, x + .42, x + .5, 9.38, 9.96, 1.94, 2.02, STEEL, 1)
        cube(g, x + .42, x + .5, 9.38, 9.56, 1.24, 1.32, STEEL, 1)
    pipe(g, [(-2.0, 10.84, -2.4), (-2.0, 11.2, -2.4)], .04, STEEL)
    for y in (10.98, 11.16):
        cube(g, -2.28, -1.72, y, y + .03, -2.415, -2.385, STEEL, 1)

    back = S['back']
    downpipe(back, -3.72, 8.66, face=T + .123)
    downpipe(back, 3.72, 8.66, face=T + .123)
    storeys(g, w, d, 3)
    # Glazing bars seen from inside, and the lift doors in the lobby.
    for name, side in S.items():
        for low, high in bands:
            for u in (-2.5, -1.5, -.5, .5, 1.5, 2.5):
                if name == 'front' and low < 1 and .3 < u < 1.7:
                    continue
                side.box(u - .03, u + .03, low - .02, high + .02, -T - .035, -T + .02, '#d8ccb2')
    back = S['back']
    back.frame(.15, 1.55, .15, 2.45, .09, -T - .07, -T + .02, mullion, 1)
    for a, b in ((.23, .845), (.855, 1.47)):
        back.box(a, b, .19, 2.37, -T - .045, -T + .02, '#aab4b6', 1)
    back.box(.7, 1.0, 2.52, 2.66, -T - .05, -T + .02, LAMP, 3)
    # Lobby desk and office desks, lit ceilings.
    cube(g, 1.9, 3.2, .19, 1.15, -2.9, -2.3, '#4f7f86')
    cube(g, 1.82, 3.28, 1.13, 1.2, -2.98, -2.22, WOOD)
    planter(g, w / 2 - .45, -.6, .19, .22, 1)
    cube(g, -.2, 2.2, .196, .214, .4, 3.4, '#4f7f86')
    for base in (3.2, 6.2):
        for x in (.2, 2.4):
            cube(g, x - .7, x + .7, base + .73, base + .79, -3.0, -2.2, WOOD)
            for lx in (x - .62, x + .62):
                cube(g, lx - .03, lx + .03, base - .004, base + .74, -2.95, -2.25, mullion, 1)
            cube(g, x - .3, x + .3, base + .88, base + 1.28, -2.82, -2.77, mullion)
            cube(g, x - .27, x + .27, base + .91, base + 1.25, -2.775, -2.755, GLASS_HI, 2)
            cube(g, x - .04, x + .04, base + .78, base + .9, -2.81, -2.78, mullion, 1)
    for top in (3.0, 6.0, 9.196):
        for x, z in ((0, 0), (2.2, 2.0), (2.2, -2.0)):
            cube(g, x - .6, x + .6, top - .04, top + .006, z - .16, z + .16, '#f4ead2')
    return g


# -- apartment ---------------------------------------------------------------

def apartment(entry):
    """Four storey walk-up: balconies with life on them, stair core, roof house."""
    w, d = 10, 8
    g = shell(entry, w, d, floors=4, flat=True)
    render, trim, terra, frame_c, iron = '#dd9a62', '#f1e6cc', '#a9523c', '#fbf6e8', '#2f3b42'
    core = '#efd9ae'
    zf = d / 2
    floor_slab(g, w, d, paint='#c9b28c', stone='#8b8378', kind='tiles', tile=2.0)
    cube(g, -1.0, 1.0, 0, .1, zf + .13, zf + .6, STONE)
    S, U = sides(g, w, d), spans(w, d)
    front_holes, balcony_doors = [], []
    for floor in range(4):
        base = floor * 3 + .2
        front_holes += window_holes((-4.05, 4.05), base)
        if floor:
            front_holes += window_holes((0,), base, width=1.3, sill=.55, head=2.55)
            balcony_doors += [(u - .6, u + .6, base + .06, base + 2.35) for u in (-2.15, 2.15)]
        else:
            front_holes += window_holes((-2.15, 2.15), base)
    holes = dict(front=front_holes + balcony_doors + [(-.6, .6, .2, 2.6)])
    holes['back'] = [h for f in range(4) for h in window_holes((-4, -2, 0, 2, 4), f * 3 + .2)]
    holes['right'] = holes['left'] = [h for f in range(4) for h in window_holes((-3, -1, 1, 3), f * 3 + .2)]

    def skin(u, y, front=False):
        if y < 3.2:
            return terra
        if front and abs(u) < 1.15:
            return core
        return render
    for name, side in S.items():
        u0, u1 = U[name]
        is_front = name == 'front'
        repeated = [h for h in holes[name] if not is_front or (h not in balcony_doors and abs(h[1] - h[0] - 1.2) < .001)]
        repeated = [h for h in repeated if not (is_front and abs(h[0] + h[1]) < .1)]
        wall(side, u0, u1, .197, 12.2, [h for h in holes[name] if h not in repeated],
             lambda u, y, f=is_front: skin(u, y, f), PLASTER, reveal=trim,
             ubreaks=(-1.15, 1.15) if is_front else (), ybreaks=(3.2,),
             blind=repeated, frame=frame_c)
        plinth_band(side, u0, u1, .55, '#8b8378', [(-.7, .7)] if is_front else [], step=2.6)
        side.box(u0 - .036, u1 + .036, 3.06, 3.3, T - .02, T + .075, trim)
        for hole in holes[name]:
            if hole[1] - hole[0] > 1.25 and abs(hole[0] + hole[1]) < .1:
                window(side, hole, frame_c, trim, cols=3, rows=3)
            elif hole in balcony_doors:
                window(side, hole, frame_c, None, cols=2, rows=1)
                side.box(hole[0] + .05, hole[1] - .05, hole[2] + .05, hole[2] + .5, -.014, .02, terra)
                side.box(hole[0] - .1, hole[1] + .1, hole[3] - .004, hole[3] + .14, T - .03, T + .04, trim)
            elif hole != (-.6, .6, .2, 2.6):
                window(side, hole, frame_c, trim if is_front else None, cols=2, rows=1,
                       lintel=trim if is_front else None, blind=True)
        if not is_front:
            # Continuous sill and lintel bands instead of single ones.
            for floor in range(4):
                base = floor * 3 + .2
                side.box(u0 - .035, u1 + .035, base + .87, base + .953, T - .02, T + .065, trim)
                side.box(u0 - .03, u1 + .03, base + 2.347, base + 2.45, T - .02, T + .037, terra if not floor else trim)
    corner_posts(g, w, d, 3.2, 12.21, trim, .26)
    front = S['front']
    for u in (-1.15, 1.15):
        front.box(u - .09, u + .09, 3.28, 12.21, T - .02, T + .12, terra)

    # Balconies: slab, iron railing, and what people keep on them.
    for floor in range(1, 4):
        base = floor * 3 + .2
        for side_sign, x in ((-1, -2.15), (1, 2.15)):
            cube(g, x - .98, x + .98, base - .152, base + .03, zf + .06, zf + .98, trim)
            cube(g, x - .9, x + .9, base - .2, base - .13, zf + .08, zf + .86, tone(trim, .85))
            for bx in (x - .72, x + .72):
                prism(g, [Vector((bx - .05, y, z)) for y, z in ((base - .19, zf + .07), (base - .19, zf + .5), (base - .55, zf + .08))],
                      [Vector((bx + .05, y, z)) for y, z in ((base - .19, zf + .07), (base - .19, zf + .5), (base - .55, zf + .08))], terra)
            rails(g, [(x - .93, base + .03, zf + .1), (x - .93, base + .03, zf + .93),
                      (x + .93, base + .03, zf + .93), (x + .93, base + .03, zf + .1)], .98, iron, spacing=.46)
            kind = (floor + (side_sign > 0)) % 3
            if kind == 0:
                for k, (lx, hang, colour) in enumerate(((-.5, .42, '#4e86a8'), (0, .3, '#f1ece0'), (.48, .5, '#c9574a'))):
                    cube(g, x + lx - .17, x + lx + .17, base + 1.08 - hang, base + 1.1, zf + .925 - .05,
                         zf + .985, colour)
            elif kind == 1:
                for lx in (-.55, .55):
                    planter(g, x + lx, zf + .66, base + .02, .17, floor, height=.28)
            else:
                cube(g, x - .75, x + .75, base + .78, base + .98, zf + .93, zf + 1.08, terra)
                for k in range(5):
                    at = (x - .6 + k * .3, base + 1.02, zf + 1.0)
                    shrub(g, at, .17, .12, .09, k + floor)
                    tetra(g, (at[0], at[1] + .13, at[2] + .03), .065, BLOOM[(k + floor) % 3])
    # Ground floor: flower boxes, double door under a terracotta canopy.
    for i, x in enumerate((-4.05, -2.15, 2.15, 4.05)):
        flower_box(front, x - .6, x + .6, 1.08, seed=i)
    doorway(front, 0, paint='#2f6560', frame=trim, double=True, glazed=True)
    canopy = [(zf + .08, 3.12), (zf + 1.0, 2.84), (zf + 1.0, 2.94), (zf + .08, 3.28)]
    prism(g, [Vector((-1.25, y, z)) for z, y in canopy], [Vector((1.25, y, z)) for z, y in canopy], terra)
    for x in (-1.05, 1.05):
        beam(g, (x, 2.4, zf + .12), (x, 2.9, zf + .8), .05, iron, material=1)
    lamp(front, -.95, 1.8)
    for i in range(3):
        for j in range(2):
            front.box(.85 + i * .19, 1.0 + i * .19, 1.35 + j * .16, 1.47 + j * .16, T - .02, T + .06, STEEL, 1)
    for x, seed in ((-1.3, 1), (1.45, 2)):
        planter(g, x, zf + .45, 0, .24, seed)

    # A few residents have put up cloth awnings on the side walls.
    for name, u, floor, colour in (('right', -1, 1, '#4e86a8'), ('right', 3, 2, '#c9574a'), ('left', 1, 3, '#4e86a8'),
                                   ('left', -3, 1, '#e3b04d')):
        y = floor * 3 + 2.62
        slope = [(T + .03, y - .05), (T + .48, y - .36), (T + .48, y - .29), (T + .03, y + .04)]
        side = S[name]
        prism(g, [side.p(u - .72, h, n) for n, h in slope], [side.p(u + .72, h, n) for n, h in slope], colour)
    flat_roof(g, w, d, 12.2, render, trim, height=.5, strip=3.0)
    # Front pediment over the stair core with a round window.
    front.prism([(-1.3, 12.3), (1.3, 12.3), (1.3, 12.95), (.7, 13.4), (-.7, 13.4), (-1.3, 12.95)], -.06, T + .14, core)
    for a, b, c, e in ((-1.4, 12.93, -.72, 13.4), (.72, 13.4, 1.4, 12.93)):
        front.prism([(a, b), (c, e), (c, e + .12), (a, b + .12)], -.092, T + .182, terra)
    front.box(-.78, .78, 13.39, 13.52, -.1, T + .19, terra)
    ring = [(.33 * cos(tau * i / 10), 12.82 + .33 * sin(tau * i / 10)) for i in range(10)]
    front.prism(ring, T + .12, T + .175, trim)
    front.prism([(u * .72, 12.82 + (y - 12.82) * .72) for u, y in ring], T + .16, T + .195, GLASS, 2)
    # Stair head house over the stairwell.
    cube(g, -4.85, -2.75, 12.38, 13.75, -3.85, -1.2, core)
    profile = [(-3.95, 13.73), (-1.05, 13.73), (-1.05, 13.82), (-3.95, 14.1)]
    prism(g, [Vector((-5.0, y, z)) for z, y in profile], [Vector((-2.6, y, z)) for z, y in profile], terra)
    cube(g, -4.2, -3.4, 12.39, 13.45, -1.22, -1.15, '#2f6560')
    cube(g, -3.55, -3.47, 12.85, 12.97, -1.17, -1.11, STEEL, 1)
    # Water tank on legs, aerials, clothes frame.
    for x in (2.3, 3.7):
        for z in (-3.0, -1.6):
            cube(g, x - .06, x + .06, 12.38, 13.0, z - .06, z + .06, DARK, 1)
    revolve(g, [(.95, 12.96), (1.0, 13.0), (1.0, 13.85), (1.04, 13.9), (.0, 14.22)], 10,
            '#8fa9ad', (3.0, 0, -2.3), material=1)
    for y in (13.18, 13.66):
        revolve(g, [(.99, y), (1.035, y), (1.035, y + .07), (.99, y + .07)], 10, DARK, (3.0, 0, -2.3), material=1)
    for x, z, h in ((1.2, 1.5, 1.5), (-3.2, 2.0, 1.1)):
        pipe(g, [(x, 12.38, z), (x, 12.38 + h, z)], .03, STEEL)
        for k in range(3):
            cube(g, x - .3 + k * .05, x + .3 - k * .05, 12.38 + h - .08 - k * .14, 12.38 + h - .05 - k * .14,
                 z - .015, z + .015, STEEL, 1)
    ac_unit(g, -.4, 12.4, -.6, w=.9, h=.5, l=.8)
    back = S['back']
    for u in (-4.93, 4.93):
        downpipe(back, u, 12.4)
    for floor, u in ((0, 1), (1, -1), (2, 3), (3, -3)):
        back.box(u - .3, u + .3, floor * 3 + 1.0, floor * 3 + 1.5, T - .02, T + .28, '#d9d5c8')
        back.box(u - .22, u + .22, floor * 3 + 1.07, floor * 3 + 1.43, T + .26, T + .295, DARK, 1)

    storeys(g, w, d, 4)
    # Lobby: mail boxes, bench, rug, a lamp on every landing.
    for i in range(4):
        for j in range(3):
            cube(g, 2.4 + i * .34, 2.7 + i * .34, .95 + j * .24, 1.16 + j * .24, -zf + .085, -zf + .2, STEEL, 1)
    cube(g, -.2, 1.6, .64, .72, -zf + .12, -zf + .6, WOOD)
    for x in (0, 1.4):
        cube(g, x - .05, x + .05, .19, .66, -zf + .16, -zf + .55, iron, 1)
    cube(g, -.9, .9, .196, .214, .6, 3.6, '#9c4a44')
    for top in (3.0, 6.0, 9.0):
        ceiling_lamp(g, .6, top, .6, .25, '#c8784a')
    ceiling_lamp(g, .6, 12.2, .6, .35, '#c8784a')
    return g


from buildings_works import WORKS  # noqa: E402  (the works import ``shell``)

DESIGNS = {'house': house, 'townhouse': townhouse, 'shop': shop, 'office': office,
           'apartment': apartment, **WORKS}
