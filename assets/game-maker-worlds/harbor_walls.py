"""Floor, walls, doorway, door and roofs of the harbour set (MIT).

Walls face +Z outside (rubble foot, lime plaster, timber frame) and -Z inside
(plank wainscot). A half post closes each end: two pieces side by side make
one full post. Courses keep fixed heights and run on into the neighbour.
"""
from math import cos, sin
from mathutils import Vector
from buildkit import prism
from solids import box, tone, tube
from harbor_kit import (PLASTER, PLASTER_SHADE, MORTAR, STONES, BRICK, TIMBER, TIMBER_LIGHT, PLANKS, TEAL,
    TEAL_DARK, TILES, TILE_DEEP, IRON, GLASS, MOSS, MOSS_DARK, rnd, pick, cube, slab, turn, rubble, planks_x)

FOOT = .6                       # top of the stone foot


def outside(u, y, n):
    return Vector((u, y, n))


def brick_patch(g, x, y, seed, scale=1.0, at=.06):
    """Fallen plaster: a ragged opening with a broken lip over coursed brick."""
    ragged = [(-.27, -.04), (-.23, -.14), (-.08, -.16), (.03, -.18), (.14, -.14), (.24, -.12), (.27, .0),
              (.22, .09), (.19, .15), (.06, .15), (-.04, .18), (-.13, .12), (-.23, .12), (-.25, .04)]
    flip = -1 if rnd(seed, 1) < .5 else 1
    points = [(x + u * scale * flip, y + v * scale) for u, v in ragged]
    lip = [(x + u * scale * flip * 1.16, y + v * scale * 1.2) for u, v in ragged]
    slab(g, lip, at - .005, at + .0028, PLASTER_SHADE, 'Z')
    slab(g, points, at - .0062, at + .0045, MORTAR, 'Z')
    for row, spans in enumerate((((-.14, -.01), (.01, .12)), ((-.19, -.07), (-.055, .09), (.105, .21)),
                                 ((-.17, -.02), (0, .14), (.155, .2)), ((-.1, .02), (.035, .09)))):
        v = y + (-.13 + .068 * row) * scale
        for k, (lo, hi) in enumerate(spans):
            c, d = sorted((x + lo * flip * scale, x + hi * flip * scale))
            cube(g, c, d, v, v + .056 * scale, at - .002, at + .0105 + .002 * rnd(seed, row * 3 + k), pick(BRICK, seed + row, k))


def worn(g, x, y, width, height, seed, inside=False, at=.06):
    """A patch of newer or damp plaster."""
    outline = []
    for i in range(9):
        a = 6.283 * i / 9
        r = .75 + .4 * rnd(seed, i)
        outline.append((x + cos(a) * width / 2 * r, y + sin(a) * height / 2 * r))
    z0, z1 = (-.0568, -.0505) if inside else (at - .005, at + .0015)
    slab(g, outline, z0, z1, PLASTER_SHADE, 'Z')


def moss(g, x, y, z, width, seed):
    """Tufts creeping up from the ground in front of the foot."""
    for i in range(3):
        cx = x + (i - 1) * width * .34
        w, h = width * (.3 + .12 * rnd(seed, i)), .05 + .07 * rnd(seed, i + 3)
        outline = [(-.5, 0), (-.34, .7), (-.18, .35), (0, 1.0), (.16, .4), (.36, .65), (.5, 0)]
        slab(g, [(cx + u * w, y - .001 + v * h) for u, v in outline], z - .03 - .002 * i, z - .002 * i,
             MOSS if i % 2 else MOSS_DARK, 'Z')


def foot(g, x0, x1, seed, seam_low=True, seam_high=True, front=.172):
    """Stone foot with a timber sill along the top, outside face."""
    cube(g, x0 + .0012, x1 - .0012, 0, FOOT - .01, .05, .108, MORTAR)
    rubble(g, outside, x0, x1, 0, FOOT, .095, front, seed, mossy=.4, seam=seam_low and seam_high)
    cube(g, x0 + .0016, x1 - .0016, FOOT - .016, FOOT + .07, .04, front - .022, TIMBER_LIGHT)


def wainscot(g, x0, x1):
    """Inside face: upright boards under a rail."""
    count = max(1, round((x1 - x0) / .2))
    step = (x1 - x0) / count
    for k in range(count):
        cube(g, x0 + step * k + .005, x0 + step * (k + 1) - .005, .001, .9, -.067 - .002 * (k % 2), -.05,
             pick(PLANKS, 41, k))
    cube(g, x0, x1, .885, .97, -.0712, -.0491, TIMBER_LIGHT)


def posts(g):
    for side in (-1, 1):
        a, b = sorted((side * .9, side * 1.0))
        cube(g, a, b, .002, 2.83, -.0743, .092, TIMBER)
        for y in (1.2, 2.62):
            x = side * .95
            turn(g, [(.026, .084), (.018, .104), (0, .104)], 6, TIMBER_LIGHT, (x, y, 0), 'Z')


def head(g, reach, corbels=(-.5, .5)):
    """Wall plate with the ends of the floor joists resting on it."""
    cube(g, -.999, .999, 2.82, 2.999, -.075, .11, TIMBER)
    cube(g, -.998, .998, 2.965, 3.0, -.0742, .128, TIMBER_LIGHT)
    for x in corbels:
        slab(g, [(.09, 2.85), (reach - .03, 2.85), (reach, 2.89), (reach, 2.96), (.09, 2.96)],
             x - .065, x + .065, TIMBER_LIGHT, 'X')
        cube(g, x - .04, x + .04, 2.875, 2.935, reach - .02, reach - .001, tone(TIMBER, .8))


def core(g, holes=()):
    """Plaster body as upright strips around the opening (no long slivers)."""
    z0, z1 = -.055, .06
    if not holes:
        cube(g, -.998, .998, 0, 2.9, z0, z1, PLASTER)
        return
    (x0, x1, y0, y1), = holes
    # Full-width bands above and below the opening; a rail covers each joint.
    bottom = max(y0, 0)
    if bottom:
        # Two pieces with the joint inside the sill, so the visible part is not
        # shaded from corners buried behind the foot.
        cube(g, -.9973, .9973, 0, .645, z0 + .0008, z1 - .0008, PLASTER)
        cube(g, -.998, .998, .63, bottom, z0, z1, PLASTER)
    cube(g, -.998, x0, bottom, y1, z0, z1, PLASTER)
    cube(g, x1, .998, bottom, y1, z0, z1, PLASTER)
    cube(g, -.998, .998, y1, 2.9, z0, z1, PLASTER)
    for y in ((bottom, y1) if bottom else (y1,)):
        for left, right in ((-.915, x0 - .012), (x1 + .012, .915)):
            cube(g, left, right, y - .035, y + .045, .0436, .0775, TIMBER)
            cube(g, left, right, max(y - .035, .975), y + .045, -.068, -.045, TIMBER_LIGHT)


def wall(g):
    core(g)
    posts(g)
    head(g, .194)
    foot(g, -.999, .999, 5)
    wainscot(g, -.899, .899)
    # A brace and a mid rail split the front into uneven bays.
    cube(g, -.92, .92, 1.78, 1.87, .045, .0855, TIMBER)
    prism(g, [Vector(p) for p in ((.93, .66, .05), (.8, .66, .05), (.14, 1.8, .05), (.27, 1.8, .05))],
          [Vector(p) for p in ((.93, .66, .082), (.8, .66, .082), (.14, 1.8, .082), (.27, 1.8, .082))], TIMBER)
    cube(g, -.06, .05, 1.85, 2.83, .045, .084, TIMBER)
    brick_patch(g, -.5, 1.18, 3, 1.15)
    brick_patch(g, .54, 2.38, 8, .85)
    worn(g, .5, 1.05, .46, .3, 4)
    worn(g, -.45, 2.3, .4, .52, 9)
    moss(g, -.5, .001, .176 - .004, .55, 2)
    # Inside: a brace and a patch keep the plaster from reading as a slab.
    prism(g, [Vector(p) for p in ((-.92, .94, -.05), (-.8, .94, -.05), (-.14, 2.84, -.05), (-.26, 2.84, -.05))],
          [Vector(p) for p in ((-.92, .94, -.072), (-.8, .94, -.072), (-.14, 2.84, -.072), (-.26, 2.84, -.072))],
          TIMBER_LIGHT)
    worn(g, .38, 1.55, .55, .42, 14, True)


def shutter(g, hinge, side):
    """Open louvred shutter lying back against the plaster."""
    a, b = sorted((hinge, hinge + side * .42))
    for x0, x1 in ((a, a + .065), (b - .065, b)):
        cube(g, x0, x1, 1.17, 2.33, .058, .112, TEAL)
    for i, y in enumerate((1.171, 1.72, 2.255)):
        cube(g, a + .05, b - .05, y, y + .074, .0585, .106, TEAL_DARK)
    for k in range(9):
        y = 1.26 + .11 * k
        if 1.66 < y < 1.79:
            continue
        slab(g, [(.062, y + .055), (.078, y + .07), (.104, y + .015), (.088, y)], a + .055, b - .055, TEAL, 'X')
    for y in (1.35, 2.16):
        c, d = sorted((hinge - side * .05, hinge + side * .2))
        cube(g, c, d, y, y + .045, .1, .1165, IRON, 1)


def window_wall(g):
    core(g, [(-.43, .43, 1.15, 2.35)])
    posts(g)
    head(g, .19)
    foot(g, -.999, .999, 11)
    wainscot(g, -.899, .899)
    # Casement: frame, two leaves, dark panes.
    for x0, x1 in ((-.47, -.39), (.39, .47)):
        cube(g, x0, x1, 1.13, 2.37, -.0745, .095, TIMBER)
    cube(g, -.4, .4, 2.31, 2.368, -.072, .093, TIMBER)
    cube(g, -.4, .4, 1.132, 1.19, -.072, .093, TIMBER)
    cube(g, -.4, .4, 1.18, 2.32, -.016, .012, GLASS, 2)
    cube(g, -.028, .028, 1.18, 2.32, -.036, .036, TIMBER_LIGHT)
    for y in (1.55, 1.93):
        cube(g, -.395, .395, y, y + .035, -.03, .03, TIMBER_LIGHT)
    for x in (-.33, .09):
        prism(g, [Vector((x + d, y, .008)) for d, y in ((0, 1.98), (.06, 1.98), (.2, 2.24), (.14, 2.24))],
              [Vector((x + d, y, .0165)) for d, y in ((0, 1.98), (.06, 1.98), (.2, 2.24), (.14, 2.24))],
              '#5f8290', 2)
    # Sill and lintel.
    slab(g, [(.04, 1.06), (.19, 1.06), (.19, 1.11), (.16, 1.145), (.04, 1.145)], -.56, .56, TIMBER_LIGHT, 'X')
    for x in (-.45, .45):
        slab(g, [(.05, .93), (.15, 1.065), (.05, 1.065)], x - .04, x + .04, TIMBER, 'X')
    cube(g, -.58, .58, 2.36, 2.5, .045, .128, TIMBER)
    cube(g, -.066, .066, 2.49, 2.83, .0442, .085, TIMBER)
    shutter(g, -.47, -1)
    shutter(g, .47, 1)
    brick_patch(g, .6, .9, 21, .7)
    worn(g, -.55, .88, .45, .26, 22)
    worn(g, .1, 2.66, .34, .18, 23)
    moss(g, .5, .001, .172, .5, 4)


def doorway(g):
    core(g, [(-.602, .602, -.2, 2.442)])
    posts(g)
    head(g, .148, (-.5, 0, .5))
    for side in (-1, 1):
        a, b = sorted((side * .72, side * .999))
        # Dressed blocks frame the door instead of loose rubble.
        cube(g, a + .0012, b - .0012, 0, FOOT - .01, .05, .108, MORTAR)
        for i, (low, high) in enumerate(((0, .19), (.206, .39), (.406, .584))):
            split = a + (b - a) * (.42 if (i + (side > 0)) % 2 else .6)
            for k, (u0, u1) in enumerate(((a + .002, split - .007), (split + .007, b - .0006))):
                cube(g, u0, u1, low, high, .095, .14 - .007 * ((i + k) % 2),
                     pick(STONES, 40 + side + i, k), 0, .016)
        cube(g, a + .0016, b - .0016, FOOT - .016, FOOT + .07, .04, .126, TIMBER_LIGHT)
        a, b = sorted((side * .71, side * .899))
        wainscot(g, a, b)
        a, b = sorted((side * .6, side * .735))
        cube(g, a, b, .0, 2.41, -.0744, .137, TIMBER)
        # Stone block the jamb stands on.
        a, b = sorted((side * .602, side * .765))
        box(((a + b) / 2, .09, .045), (b - a, .18, .2), STONES[2], bevel=.025).into(g)
        for y in (.55, 1.5, 2.2):
            turn(g, [(.02, .13), (.014, .146), (0, .146)], 6, IRON, (side * .668, y, 0), 'Z', 1)
    slab(g, [(-.8, 2.4), (.8, 2.4), (.8, 2.57), (.62, 2.63), (-.62, 2.63), (-.8, 2.57)], -.0764, .148,
         TIMBER_LIGHT, 'Z')
    cube(g, -.075, .075, 2.62, 2.83, .045, .086, TIMBER)
    worn(g, -.42, 2.73, .34, .15, 31)
    worn(g, .5, 2.72, .36, .14, 32)
    worn(g, .815, 1.35, .14, .5, 33)
    worn(g, -.815, .95, .15, .34, 34)


def door(g):
    g.moving_part('door', (-.6, 0, 0), 'hinge')
    edges = (-.6, -.37, -.11, .12, .37, .6)
    for k, (a, b) in enumerate(zip(edges, edges[1:])):
        cube(g, a + (.004 if k else 0), b - (.004 if k < 4 else 0), 0, 2.4 - .003 * (k % 2),
             -.032 - .002 * (k % 2), .032 + .002 * (k % 2), tone(TEAL, (1, .9, 1.08, .95, 1.03)[k]))
    cube(g, -.597, .597, .003, 2.39, -.02, .02, TEAL_DARK)          # backs the grooves
    # Back: two ledges and a brace.
    for y in (.2, 2.0):
        cube(g, -.56, .56, y, y + .17, -.06, -.02, TIMBER_LIGHT)
    prism(g, [Vector(p) for p in ((-.54, .36, -.055), (-.36, .36, -.055), (.54, 2.01, -.055), (.36, 2.01, -.055))],
          [Vector(p) for p in ((-.54, .36, -.02), (-.36, .36, -.02), (.54, 2.01, -.02), (.36, 2.01, -.02))],
          TIMBER_LIGHT)
    # Front: forged strap hinges, studs, a barred peephole and a ring pull.
    for y in (.34, 1.92):
        slab(g, [(-.598, y), (.2, y + .025), (.31, y + .06), (.2, y + .095), (-.598, y + .12)], .025, .052, IRON,
             'Z', 1)
        turn(g, [(.034, y - .02), (.034, y + .14)], 8, IRON, (-.566, 0, .03), 'Y', 1)
        for x in (-.46, -.22, .02):
            turn(g, [(.018, .046), (.012, .062), (0, .062)], 6, '#59636a', (x, y + .06, 0), 'Z', 1)
    for y in (.72, 1.16):
        for x in (-.49, -.24, .005, .245):
            turn(g, [(.016, .03), (.011, .045), (0, .045)], 6, IRON, (x, y, 0), 'Z', 1)
    cube(g, -.2, .2, 1.45, 1.8, .025, .044, TIMBER)
    cube(g, -.155, .155, 1.495, 1.755, .03, .048, '#1f2a2c')
    for x in (-.08, 0, .08):
        cube(g, x - .011, x + .011, 1.48, 1.77, .038, .06, IRON, 1)
    cube(g, .34, .5, 1.02, 1.24, .025, .05, IRON, 1)
    turn(g, [(.034, .045), (.024, .1), (.03, .118), (0, .118)], 8, '#b98f43', (.42, 1.17, 0), 'Z', 1)
    tube([(.42 + .075 * x, 1.09 + .08 * y, z) for x, y, z in
          ((0, 1, .12), (.87, .5, .128), (.87, -.5, .134), (0, -1, .132), (-.87, -.5, .134), (-.87, .5, .128))],
         .015, '#b98f43', sides=6, smooth=2, closed=True, material=1).into(g)


def floor(g):
    for x in (-.72, 0, .72):
        cube(g, x - .07, x + .07, 0, .065, -.985, .985, tone(TIMBER, .9))
    planks_x(g, -1, 1, -.995, .995, .12, .062, 61)


# -- roofs --------------------------------------------------------------------

def tile(g, x, half, low, high, paint, clip=(-1.0, 1.0)):
    """One barrel tile between two points (z, y) of a slope, crown along X = x."""
    section = [(-half, 0), (-half * .62, .056), (0, .078), (half * .62, .056), (half, 0)]
    cut = []
    for u, v in section:
        cut.append((min(clip[1], max(clip[0], x + u)), v))
    cut = [p for i, p in enumerate(cut) if i == 0 or p != cut[i - 1]]
    if len(cut) < 3 or cut[0][0] == cut[-1][0]:
        return
    a, b = Vector((0, low[1], low[0])), Vector((0, high[1], high[0]))
    along = (b - a).normalized()
    up = along.cross(Vector((1, 0, 0)))
    if up.y < 0:
        up = -up
    prism(g, [a + Vector((u, 0, 0)) + up * v for u, v in cut],
          [b + Vector((u, 0, 0)) + up * (v * .86) for u, v in cut], paint)


def pitched_roof(g):
    g.part = 'roof'

    def under(z):
        return 1.385 * (1 - abs(z) / 1.0)

    for side in (-1, 1):
        # Deck of the slope, then lapped tile columns; half columns at the ends.
        slab(g, [(side * .995, -.00095), (side * .001, 1.38), (side * .001, 1.445), (side * .995, .069)], -.9948, .9948, TILE_DEEP, 'X')
        for k in range(7):
            x = -1 + k / 3
            for row in range(4):
                t0, t1 = row / 4, (row + 1) / 4 + (.05 if row < 3 else 0)
                z0, z1 = side * (.966 - .966 * t0), side * max(.004, .966 - .966 * t1)
                lift = .03
                tile(g, x, .142, (z0, under(abs(z0)) + .045 + lift),
                     (z1, under(abs(z1)) + .048), pick(TILES, 5 + k + side * 9, row), clip=(-1 + .0008 * row, 1 - .0008 * row))
        # Rafter ends under the eave.
        for x in (-.78, -.26, .26, .78):
            slab(g, [(side * 1.0235, -.00095), (side * .86, -.00095), (side * .66, .27), (side * 1.0235, .03)],
                 x - .045, x + .045, TIMBER, 'X')
    # Ridge tiles.
    for k in range(5):
        a = -.997 + .3988 * k
        turn(g, [(.092, a), (.082, a + .385), (.082, a + .4)], 8, pick(TILES, 77, k), (0, 1.455, 0), 'X')
        turn(g, [(.102, a + .34), (.1, a + .398)], 8, TILE_DEEP, (0, 1.455, 0), 'X')
    # Gable ends, set back so that neighbours in a row never share a face.
    for side in (-1, 1):
        a, b = sorted((side * .9, side * .962))
        slab(g, [(-.96, .018), (.96, .018), (0, 1.385)], a, b, PLASTER, 'X')

        def on(u, v, n):
            return Vector((side * n, v, u))
        for depth, outline in zip((.985, .9835, .982, .9805), (((-.9, .022), (.9, .022), (.9, .1), (-.9, .1)),
                        ((-.045, .08), (.045, .08), (.045, 1.28), (-.045, 1.28)),
                        ((-.56, .08), (-.47, .08), (-.04, .7), (-.04, .83)),
                        ((.47, .08), (.56, .08), (.04, .83), (.04, .7)))):
            prism(g, [on(u, v, .955) for u, v in outline], [on(u, v, depth) for u, v in outline], TIMBER)


def flat_roof(g):
    """Low tiled deck; joist ends show at the sides, tiles lap over the ends."""
    g.part = 'roof'
    cube(g, -.998, .998, .055, .14, -.998, .998, PLASTER)
    cube(g, -.999, .999, .132, .162, -.999, .999, TILE_DEEP)
    for side, offsets in ((-1, (-.66, .04, .7)), (1, (-.42, .3, .84))):
        for z in offsets:
            a, b = sorted((side * .9, side * 1.08))
            cube(g, a, b, 0, .095, z - .06, z + .06, TIMBER)
    for z in (-.9, .9):
        cube(g, -.997, .997, .0, .062, z - .075, z + .075, TIMBER_LIGHT)
    for k in range(7):
        x = -1 + k / 3
        for row in range(4):
            z0 = -1.075 + .5 * row
            z1 = z0 + (.65 if row == 3 else .57)
            tile(g, x, .142, (z0, .1975), (z1, .165), pick(TILES, 15 + k, row), clip=(-1 + .0008 * row, 1 - .0008 * row))
