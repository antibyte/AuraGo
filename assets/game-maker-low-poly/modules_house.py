"""Floor, ceiling, walls, corners, pillar, beam, doors and window (MIT).

Walls: clapboard over a stone plinth outside (+Z), panelled wainscot under
plaster inside (-Z), a common cap. Every course sits at a fixed height, so it
runs on into the neighbouring piece.
"""
from mathutils import Vector
from solids import box, tone
from modules_kit import (TRIM, PLASTER, SIDING, STONE, STONE_LIGHT, MORTAR, WOOD, WOOD_DARK, PLANK,
                         TEAL, IRON, BRASS, GLASS, Run, cube, slab, turn, rod)

FACE = .097                 # outermost wall surface
BOARD = .2                  # clapboard pitch


def wall(run, opening=None, corner=False, plinth_from=None):
    """One wall on ``run``. ``opening`` = (y0, y1) of a 1.2 m wide hole.

    ``corner`` leaves the cap short of the corner, where a cap block sits.
    """
    y_low, y_high = opening if opening else (9, 9)

    def spans(y0, y1, clear):
        """The run of one course, interrupted by the opening."""
        if y1 <= y_low + .05 or y0 >= y_high - .05:
            return [(None, None)]
        return [(None, -clear), (clear, None)]

    def course(outline, paint, clear=.65, material=0, inset=0.0):
        low, high = min(y for y, _ in outline), max(y for y, _ in outline)
        # Courses sink half a millimetre into the core and leave a hair between
        # each other: contact faces never share a plane.
        section = [(y + .0006 if y == low and y > 0 else y - .0006 if y == high else y,
                    n - .0005 if n == .07 else n + .0005 if n == -.07 else n) for y, n in outline]
        for a, b in spans(low, high, clear):
            run.strip(section, paint, material, a, b, inset)

    # Core: its inner face is the plaster above the wainscot.
    def core(u0, u1, y0, y1):
        run.strip([(y0, -.07), (y1, -.07), (y1, .07), (y0, .07)], PLASTER, 0, u0, u1, .001)
    if opening:
        core(None, -.598, 0, 2.87)
        core(.598, None, 0, 2.87)
        run.box(-.598, .598, y_high - .002, 2.87, -.07, .07, PLASTER)
        if y_low > 0:
            run.box(-.598, .598, 0, y_low + .002, -.07, .07, PLASTER)
    else:
        core(None, None, 0, 2.87)

    # -- outside: plinth, clapboards, frieze -----------------------------------
    course([(0, .07), (.335, .07), (.335, .08), (0, .08)], MORTAR, inset=.002)
    shades = (1, .9, 1.08, .95)
    for k in range(5):
        a, b = max(-1.25 + .5 * k + .006, -1.0), min(-1.25 + .5 * k + .494, 1.0)
        paint = tone(STONE, shades[k % 4])
        outline = [(0, .0695), (.32, .0695), (.32, .091), (.29, .095), (0, .095)]
        parts = [(a, b)]
        if opening and y_low < .3:
            parts = [(a, min(b, -.65)), (max(a, .65), b)]
        for c, d in parts:
            if run.mitre:
                if d <= run.low(.095) + .05:
                    continue
                c = None if c <= run.low(.095) + .02 else c
            if c is None or d - c > .03:
                run.strip(outline, paint, 0, c, d)
    course([(.335, .07), (.362, .07), (.362, .095), (.335, .095)], STONE_LIGHT)
    for i in range(12):
        y = .362 + BOARD * i
        paint = tone(SIDING, (1, 1.05, .96, 1.02)[i % 4])
        course([(y, .07), (y, .093), (y + BOARD, .077), (y + BOARD, .07)], paint)
    course([(2.762, .07), (2.87, .07), (2.87, .09), (2.79, .09), (2.762, .082)], TRIM)

    # -- inside: skirting, wainscot, rail --------------------------------------
    course([(0, -.07), (0, -.094), (.33, -.094), (.36, -.082), (.36, -.07)], WOOD_DARK)
    for k in range(10):
        a, b = -1 + BOARD * k, -1 + BOARD * (k + 1)
        if opening and y_low < .8 and b > -.64 and a < .64:
            if a < -.64:
                b = -.645
            elif b > .64:
                a = .645
            else:
                continue
        if run.mitre and b - .02 <= run.low(-.07):
            continue
        run.upright([(a + .004, -.0695), (a + .004, -.074), (a + .016, -.082),
                     (b - .016, -.082), (b - .004, -.074), (b - .004, -.0695)],
                    .3606, .8494, tone('#d8c49a', (1, .95)[k % 2]))
    course([(.85, -.07), (.85, -.088), (.872, -.094), (.91, -.094), (.925, -.084), (.925, -.07)], WOOD)

    # Picture rail and cornice break up the plaster.
    course([(2.55, -.07), (2.55, -.083), (2.566, -.089), (2.59, -.083), (2.596, -.07)], WOOD)
    course([(2.76, -.07), (2.79, -.077), (2.87, -.093), (2.87, -.07)], TRIM)

    # -- cap on both faces -----------------------------------------------------
    cap = [(2.868, -.07), (2.9, -FACE), (3.0, -FACE), (3.0, FACE), (2.9, FACE), (2.868, .07)]
    run.strip(cap, TRIM, 0, -.813 if corner else None, None)


def window_unit(g, y):
    """Casement window filling a 1.2 x 1.4 m opening, finished on both faces."""
    run = Run(g, 'Z', 0, 1)
    run.ring(-.6, .6, y, y + 1.4, .075, -.075, .075, TRIM)
    for a, b in ((-.53, .012), (-.012, .53)):
        run.ring(a, b, y + .068, y + 1.332, .055, -.04, .04, TEAL)
    run.box(-.022, .022, y + .07, y + 1.33, -.052, .052, TRIM)
    for a, b in ((-.48, -.038), (.038, .48)):
        run.box(a - .006, b + .006, y + .117, y + 1.283, -.011, .011, GLASS, 2)
        run.box(a - .006, b + .006, y + .9, y + .94, -.026, .026, TEAL)
        # A pale glint breaks the dark pane.
        run.face([(a + .05, y + 1.02), (a + .12, y + 1.02), (a + .26, y + 1.21), (a + .19, y + 1.21)],
                 -.015, .015, '#5d8398', 2)
    for side in (-1, 1):
        run.box(-.05, -.02, y + .62, y + .7, *sorted((side * .045, side * .075)), BRASS, 1)
    # Sill outside, stool inside.
    run.strip([(y + .001, .03), (y + .098, .03), (y + .062, .115), (y + .001, .115)], STONE_LIGHT, 0, -.598, .598)
    run.strip([(y + .025, -.03), (y + .095, -.03), (y + .095, -.115), (y + .045, -.115)], WOOD, 0, -.598, .598)


def straight(g):
    wall(Run(g, 'Z', 0, 1))


def wall_window(g):
    run = Run(g, 'Z', 0, 1)
    wall(run, opening=(.95, 2.35))
    window_unit(g, .95)
    for side in (1, -1):
        n0, n1 = sorted((side * .06, side * FACE))
        for a, b in ((-.69, -.592), (.592, .69)):
            run.box(a, b, .956, 2.342, n0, n1, TRIM)
        run.box(-.73, .73, 2.342, 2.47, n0, n1, TRIM)
        run.box(-.66, .66, .83, .956, n0, n1, TRIM)


def wall_door(g):
    run = Run(g, 'Z', 0, 1)
    wall(run, opening=(0, 2.4))
    for side in (1, -1):
        n0, n1 = sorted((side * .06, side * FACE))
        for a, b in ((-.69, -.595), (.595, .69)):
            run.box(a, b, 0, 2.395, n0, n1, TRIM)
            plinth = sorted((side * .062, side * (FACE - .0005)))
            run.box(a - .012 if a < 0 else a - .002, b + .002 if a < 0 else b + .012, 0, .37,
                    plinth[0], plinth[1], STONE_LIGHT)
        run.box(-.72, .72, 2.395, 2.52, n0, n1, TRIM)


def corner(g, outer):
    sign = -1 if outer else 1
    for axis, gap in (('Z', 0.0), ('X', .0008)):
        run = Run(g, axis, -.91, sign, mitre=True, gap=gap)
        wall(run, corner=True)
    if outer:
        low = -1.087
        cube(g, low, -.813, 2.86, 3.0, low, -.813, TRIM)
        cube(g, low, -.845, 0, .322, low, -.845, tone(STONE, .93))
        cube(g, low + .012, -.85, .318, .37, low + .012, -.85, STONE_LIGHT)
        for i in range(12):
            y = .362 + BOARD * i
            long, short = .44, .238
            lx, lz = (long, short) if i % 2 == 0 else (short, long)
            box((low + lx / 2, y + .098, low + lz / 2), (lx, .188, lz),
                tone(STONE_LIGHT, (1, .95)[i % 2]), bevel=.018).into(g)
        cube(g, -1.03, -.846, .36, 2.87, -1.03, -.846, MORTAR)
        cube(g, -1.05, -.843, 2.763, 2.872, -1.05, -.843, TRIM)
        cube(g, -.84, -.79, .1, 2.875, -.84, -.79, WOOD)
    else:
        # The cap has no block here; close it and mask the re-entrant angle.
        cube(g, -1.0082, -.8125, 2.872, 2.998, -1.0082, -.8125, TRIM)
        cube(g, -.85, -.77, .33, 2.874, -.85, -.77, TRIM)
        cube(g, -.86, -.76, 0, .37, -.86, -.76, STONE_LIGHT)
        cube(g, -1.0, -.96, .1, 2.875, -1.0, -.96, WOOD)


def corner_outer(g):
    corner(g, True)


def corner_inner(g):
    corner(g, False)


def floor(g):
    """Plank floor: rows continue over the X seam, grooves match over Z."""
    cube(g, -1, 1, 0, .075, -1, 1, STONE)
    cube(g, -.999, .999, .07, .196, -.999, .999, MORTAR)
    joints = (-.55, .3, -.15, .65, -.75, .1, -.35, .5)
    shades = (1, .91, 1.07, .96, 1.03, .88, 1.01, .94)
    for row in range(8):
        z0, z1 = -1 + .25 * row + .004, -1 + .25 * (row + 1) - .004
        a, b = sorted((joints[row], joints[row] + (1 if joints[row] < 0 else -1)))
        # The first and last piece are one board cut by the module edge.
        for x0, x1, paint in ((-1, a - .004, shades[row]), (a + .004, b - .004, shades[(row + 3) % 8]),
                              (b + .004, 1, shades[row])):
            slab(g, [(z0, .17), (z1, .17), (z1, .214), (z1 - .012, .222), (z0 + .012, .222), (z0, .214)],
                 x0, x1, tone(PLANK, paint), 'X')
        for joint in (a, b):
            for x in (joint - .045, joint + .045):
                for z in (z0 + .06, z1 - .06):
                    turn(g, [(.011, .218), (.009, .224), (0, .224)], 5, IRON, (x, 0, z), material=1)


def ceiling(g):
    """Coffered ceiling seen from below, attic boards on top."""
    cube(g, -.999, .999, .085, .185, -.999, .999, PLASTER)
    shades = (1, .91, 1.07, .96, 1.03, .9, 1.05, .95)
    for row in range(8):
        z0, z1 = -1 + .25 * row + .004, -1 + .25 * (row + 1) - .004
        joint = (-.55, .3, -.15, .65, -.75, .1, -.35, .5)[row]
        for x0, x1, shade in ((-1, joint - .004, row), (joint + .004, 1, (row + 3) % 8)):
            cube(g, x0, x1, .185, .215, z0, z1, tone(PLANK, shades[shade]))
        for x in (joint - .045, joint + .045):
            turn(g, [(.012, .214), (.008, .2185), (0, .2185)], 6, IRON, (x, 0, (z0 + z1) / 2), material=1)
    for side in (-1, 1):
        a, b = sorted((side * .915, side * 1.0))
        cube(g, a, b, 0, .085, -1, 1, WOOD_DARK)
        cube(g, -.917, .917, .002, .083, *sorted((side * .915, side * .9992)), WOOD_DARK)
    cube(g, -.06, .06, .006, .086, -.918, .918, WOOD_DARK)
    for a, b in ((-.918, -.058), (.058, .918)):
        cube(g, a, b, .008, .084, -.06, .06, WOOD_DARK)
    for x in (-.49, .49):
        for z in (-.49, .49):
            box((x, .081, z), (.66, .03, .66), TRIM, bevel=.012).into(g)
    turn(g, [(.105, .001), (.135, .001), (.19, .012), (.205, .03), (.105, .03)], 8, BRASS, (0, -.001, 0),
         material=1, closed=True)
    turn(g, [(0, .004), (.112, .004), (.112, .02), (0, .02)], 8, '#ffe2ad', (0, 0, 0), material=3)


def pillar(g):
    box((0, .09, 0), (.44, .18, .44), STONE, bevel=.025).into(g)
    turn(g, [(.2, .17), (.2, .23), (.165, .27), (.18, .3), (.18, .34), (.155, .37)], 8, STONE_LIGHT, (0, 0, 0))
    turn(g, [(.152, .36), (.15, 1.2), (.132, 2.68)], 8, tone(STONE_LIGHT, .95), (0, 0, 0))
    turn(g, [(.135, 2.66), (.16, 2.69), (.16, 2.73), (.142, 2.75), (.16, 2.8), (.2, 2.86)], 8, STONE_LIGHT,
         (0, 0, 0))
    box((0, 2.925, 0), (.44, .15, .44), STONE, bevel=.025).into(g)


def beam(g):
    """Squared oak beam with iron straps; ends butt onto the next one."""
    slab(g, [(-.115, .006), (.115, .006), (.15, .04), (.15, .265), (.115, .3), (-.115, .3), (-.15, .265),
             (-.15, .04)], -1, 1, WOOD, 'X')
    for y, z, a, b in ((.11, .15, -.62, .15), (.2, .15, -.1, .66), (.13, -.15, -.2, .6), (.215, -.15, -.66, -.1)):
        cube(g, a, b, y, y + .012, *sorted((z - .006 * (1 if z > 0 else -1), z + .002 * (1 if z > 0 else -1))),
             tone(WOOD, .72))
    for z, a, b in ((-.06, -.62, .05), (.035, -.2, .66), (.08, -.66, -.35)):
        cube(g, a, b, .298, .303, z - .006, z + .006, tone(WOOD, .72))
    for s in (-1, 1):
        for size, paint, depth in ((.085, tone(PLANK, 1.08), .0012), (.045, tone(WOOD, .85), .0024)):
            a, b = sorted((s * .996, s * (1 + depth)))
            slab(g, [(-size, .153 - size * .6), (-size * .6, .153 - size), (size * .6, .153 - size),
                     (size, .153 - size * .6), (size, .153 + size * .6), (size * .6, .153 + size),
                     (-size * .6, .153 + size), (-size, .153 + size * .6)], a, b, paint, 'X')
    for x in (-.8, .8):
        slab(g, [(-.125, 0), (.125, 0), (.162, .037), (.162, .278), (.125, .314), (-.125, .314), (-.162, .278),
                 (-.162, .037)], x - .065, x + .065, IRON, 'X', 1)
        for side in (-1, 1):
            for y in (.09, .215):
                turn(g, [(.026, 0), (.018, .0115), (0, .0115)] if side > 0 else
                     [(0, -.0115), (.018, -.0115), (.026, 0)], 6, ZINC_BOLT, (x, y, side * .162), 'Z', 1)
        turn(g, [(.026, .312), (.018, .317), (0, .317)], 6, ZINC_BOLT, (x, 0, 0), material=1)


ZINC_BOLT = '#7d8b93'


def door_frame(g):
    """Casing of the hinged door, 1.42 x 2.55 m, covering a wall opening."""
    run = Run(g, 'Z', 0, 1)
    for side in (-1, 1):
        a, b = sorted((side * .59, side * .69))
        cube(g, a, b, 0, 2.442, -.11, .11, TRIM)
        c, d = sorted((side * .625, side * .71))
        cube(g, c, d, .24, 2.44, -.126, .126, tone(TRIM, .93))
        e, f = sorted((side * .598, side * .71))
        cube(g, e, f, 0, .24, -.13, .13, STONE_LIGHT)
    run.box(-.705, .705, 2.388, 2.5, -.12, .12, TRIM)
    run.box(-.71, .71, 2.49, 2.55, -.13, .13, TRIM)
    cube(g, -.592, .592, 0, .03, -.122, .122, STONE)


def door_hinged(g):
    door_frame(g)
    g.moving_part('door', (-.6, 0, 0), 'hinge', (0, 1, 0))
    run = Run(g, 'Z', 0, 1)
    run.box(-.584, .58, .037, 2.382, -.028, .028, TEAL)
    # Stiles and rails proud of the panels.
    for a, b in ((-.586, -.43), (.43, .582)):
        run.box(a, b, .036, 2.383, -.042, .042, tone(TEAL, 1.06))
    for y0, y1 in ((.036, .25), (.93, 1.11), (1.59, 1.7), (2.24, 2.383)):
        run.box(-.43, .43, y0, y1, -.0415, .0415, tone(TEAL, 1.06))
    run.box(-.05, .05, .248, .932, -.041, .041, tone(TEAL, 1.06))
    for n in (-1, 1):
        for a, b, y0, y1 in ((-.38, -.1, .31, .87), (.1, .38, .31, .87), (-.37, .37, 1.17, 1.53)):
            box(((a + b) / 2, (y0 + y1) / 2, n * .031), (b - a, y1 - y0, .02), tone(TEAL, .88), bevel=.008).into(g)
    run.ring(-.432, .432, 1.698, 2.242, .045, -.036, .036, TRIM)
    run.box(-.392, .392, 1.74, 2.2, -.012, .012, GLASS, 2)
    run.box(-.012, .012, 1.74, 2.2, -.026, .026, TRIM)
    run.box(-.392, .392, 1.958, 1.982, -.0255, .0255, TRIM)
    for n in (-1, 1):
        box((.5, 1.03, n * .048), (.075, .2, .016), BRASS, bevel=.006, material=1).into(g)
        rod(g, [(.5, 1.07, n * .048), (.5, 1.07, n * .092), (.37, 1.07, n * .095)], .016, BRASS)
    for y in (.3, 1.2, 2.1):
        turn(g, [(0, y - .09), (.017, y - .08), (.017, y + .08), (0, y + .09)], 6, IRON, (-.584, 0, .044),
             material=1)
        cube(g, -.584, -.4, y - .035, y + .035, .036, .048, IRON, 1)
    g.part = 'body'
    g.socket('doorway', (0, 0, 0))


def window(g):
    window_unit(g, 0)
