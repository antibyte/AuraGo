"""Science fiction set: corridors, room, airlock, doors and lift (MIT).

One cross section for all: deck with a grated walkway, hull walls with panels,
a light strip, a cable tray and a sloped cove, portal ribs at every open end.
Two open ends meet as one rib.
"""
from math import cos, sin, tau
from mathutils import Vector
from solids import box, tone, lathe
from buildkit import prism
from modules_kit import (HULL, HULL_SHADE, FRAME, DEEP, NAVY, DECK, ORANGE, HAZARD, CYAN, WARM, AMBER,
                         GLASS, OPENINGS, Run, cube, slab, turn, rod, stripes)

PIT = '#1d272e'
BOLT = '#93a4ad'
# name: (run axis, side of the cell, name of the neighbour side at the low and high end)
WALLS = {'north': ('Z', 1, 'west', 'east'), 'south': ('Z', -1, 'west', 'east'),
         'east': ('X', 1, 'south', 'north'), 'west': ('X', -1, 'south', 'north')}


def octagon(u0, u1, y0, y1, cut):
    return [(u0 + cut, y0), (u1 - cut, y0), (u1, y0 + cut), (u1, y1 - cut), (u1 - cut, y1),
            (u0 + cut, y1), (u0, y1 - cut), (u0, y0 + cut)]


def wall_run(g, name, size, openings):
    """The run of one closed side, mitred into closed neighbours."""
    axis, sign, low, high = WALLS[name]
    half = size / 2
    skew = .0007 if axis == 'X' else 0.0

    def end(neighbour, direction):
        if neighbour in openings:
            return direction * half
        return lambda n: direction * (half + n - skew)
    return Run(g, axis, sign * half, sign, end(low, -1), end(high, 1))


def plate(run, u0, u1, y0, y1, n0, n1, paint, cut=.07, material=0):
    run.face(octagon(u0, u1, y0, y1, cut), *sorted((n0, n1)), paint, material)


def screws(run, u0, u1, y0, y1, n, depth):
    for u in (u0, u1):
        for y in (y0, y1):
            run.box(u - .016, u + .016, y - .016, y + .016, *sorted((n, n + depth)), BOLT, 1)


def vent(run, u, y, n, direction, width=.4):
    run.box(u - width / 2, u + width / 2, y, y + .26, *sorted((n, n + direction * .014)), FRAME)
    for i in range(4):
        run.box(u - width / 2 + .03, u + width / 2 - .03, y + .03 + .058 * i, y + .06 + .058 * i,
                *sorted((n + direction * .008, n + direction * .024)), HULL_SHADE, 1)


def screen(run, u, y, width, height):
    """Wall terminal inside the room."""
    run.box(u - width / 2, u + width / 2, y, y + height, -.105, -.06, DEEP)
    run.box(u - width / 2 + .035, u + width / 2 - .035, y + .035, y + height - .035, -.112, -.1, '#16323c', 2)
    for i in range(int((height - .12) / .075)):
        length = (width - .16) * (.9, .55, .75, .4, .65)[i % 5]
        yy = y + height - .09 - .075 * i
        run.box(u - width / 2 + .08, u - width / 2 + .08 + length, yy, yy + .022, -.117, -.108, CYAN, 3)


def hull_wall(g, name, size, openings, style):
    """One closed side: interior at negative n, hull outside."""
    run = wall_run(g, name, size, openings)
    half = size / 2
    centres = [-half + .5 + i for i in range(size)]
    run.strip([(.2, -.06), (2.6808, -.06), (2.68, .06), (.2, .06)], HULL_SHADE, inset=.001)
    # -- interior ---------------------------------------------------------------
    run.strip([(.2, -.0595), (.2, -.095), (.46, -.095), (.53, -.07), (.53, -.0595)], FRAME)
    run.strip([(.955, -.0595), (.955, -.082), (.975, -.09), (1.02, -.09), (1.04, -.082), (1.04, -.0595)], NAVY)
    accent = ORANGE if style == 'airlock' else '#d9e0e1'
    for i, u in enumerate(centres):
        plate(run, u - .44, u + .44, .6, .9, -.055, -.076, HULL, .05)
        window = style == 'room' and name == 'north' and abs(u) < 1
        locker = style == 'room' and name == 'west'
        terminal = style == 'room' and name == 'east' and abs(u) < 1
        if not (window or locker or terminal):
            plate(run, u - .44, u + .44, 1.1, 2.18, -.055, -.078, accent, .1)
            screws(run, u - .37, u + .37, 1.18, 2.1, -.078, -.01)
            if (i + (name in ('east', 'north'))) % 2:
                vent(run, u, 1.24, -.078, -1)
                run.box(u - .2, u + .2, 1.95, 1.99, -.09, -.07, FRAME)
            else:
                plate(run, u - .25, u + .25, 1.48, 1.98, -.075, -.092, HULL, .06)
                run.box(u - .17, u + .02, 1.33, 1.38, -.09, -.07, NAVY)
                run.box(u + .08, u + .14, 1.33, 1.38, -.092, -.07, AMBER, 3)
        if locker:
            for a in (u - .44, u + .01):
                plate(run, a, a + .43, 1.1, 2.18, -.055, -.1, HULL, .04)
                run.box(a + .31, a + .36, 1.52, 1.72, -.125, -.095, FRAME, 1)
                for k in range(3):
                    run.box(a + .08, a + .28, 1.98 - .06 * k, 2.01 - .06 * k, -.106, -.096, DEEP)
        # Exterior hull plates; only a sill plate under the room viewport.
        if window:
            plate(run, u - .45, u + .45, .54, 1.12, .06, .08, HULL, .1)
            vent(run, u, .68, .08, 1, .46)
            continue
        plate(run, u - .45, u + .45, .54, 2.36, .06, .08, HULL, .12)
        screws(run, u - .37, u + .37, .64, 2.26, .08, .01)
        if i % 2 == (0 if name in ('east', 'north') else 1):
            vent(run, u, .72, .08, 1, .46)
            run.box(u - .26, u + .26, 2.02, 2.08, .07, .09, NAVY)
        else:
            plate(run, u - .27, u + .27, 1.3, 1.95, .075, .09, HULL_SHADE, .09)
            run.box(u - .09, u + .09, 1.56, 1.66, .085, .097, FRAME, 1)
    if style == 'room' and name == 'north':
        run.ring(-1.0, 1.0, 1.1, 2.2, .09, -.112, -.05, FRAME)
        run.box(-.92, .92, 1.18, 2.12, -.085, -.06, '#16323c', 2)
        for u in (-.32, .32):
            run.box(u - .03, u + .03, 1.18, 2.12, -.105, -.06, FRAME)
        for u in (-.8, -.16, .48):
            run.face([(u, 1.3), (u + .09, 1.3), (u + .34, 2.0), (u + .25, 2.0)], -.09, -.07, '#5d8398', 2)
    if style == 'room' and name == 'north':
        # The same viewport seen from outside.
        run.ring(-.8, .8, 1.2, 2.1, .08, .05, .097, FRAME)
        run.box(-.73, .73, 1.27, 2.03, .06, .085, '#16323c', 2)
        run.box(-.025, .025, 1.27, 2.03, .06, .092, FRAME)
        for u in (-.62, .18):
            run.face([(u, 1.4), (u + .08, 1.4), (u + .3, 1.9), (u + .22, 1.9)], .07, .089, '#5d8398', 2)
    if style == 'room' and name == 'east':
        screen(run, -.5, 1.14, .9, 1.02)
        screen(run, .52, 1.42, .86, .74)
        run.box(.12, .92, 1.14, 1.3, -.09, -.05, FRAME)
        for k in range(5):
            run.box(.19 + .14 * k, .27 + .14 * k, 1.18, 1.26, -.105, -.08,
                    (AMBER, BOLT, BOLT, CYAN, BOLT)[k], 3 if k in (0, 3) else 1)
    # Light strip and cable tray.
    run.strip([(2.24, -.0595), (2.24, -.084), (2.36, -.084), (2.36, -.0595)], FRAME)
    run.strip([(2.275, -.0843), (2.275, -.094), (2.325, -.094), (2.325, -.0843)], CYAN, 3)
    run.strip([(2.42, -.0595), (2.42, -.12), (2.44, -.12), (2.44, -.066), (2.66, -.066), (2.66, -.0595)], FRAME, inset=.002)
    for y, radius, paint, n in ((2.475, .032, ORANGE, -.094), (2.542, .03, DEEP, -.092), (2.6, .022, BOLT, -.085)):
        outline = [(y + radius * sin(tau * k / 6), n + radius * cos(tau * k / 6)) for k in range(6)]
        run.strip(outline, paint, 0)
    for u in centres:
        for offset in (-.3, .3):
            run.box(u + offset - .022, u + offset + .022, 2.44, 2.64, -.132, -.06, BOLT, 1)
    run.strip([(2.72, -.0605), (2.72, -.082), (2.998, -.21), (2.998, -.0605)], FRAME)
    for u in centres:
        run.box(u - .03, u + .03, 2.83, 2.89, -.155, -.09, BOLT, 1)
    # -- exterior -------------------------------------------------------------
    run.strip([(0, -.003), (0, .097), (.36, .097), (.46, .062), (.46, -.003)], FRAME)
    run.strip([(2.42, .0595), (2.42, .082), (2.46, .09), (2.56, .09), (2.6, .082), (2.6, .0595)], NAVY)
    run.strip([(2.6808, -.06), (2.68, .07), (2.77, .097), (3.07, .097), (3.197, .05), (3.197, -.06)], FRAME)
    for u in centres:
        run.box(u - .34, u + .34, 2.84, 3.0, .09, .0985, NAVY)
        run.box(u - .03, u + .03, .14, .24, .09, .0985, HAZARD)


def portal(g, name, size):
    """Half rib at an open side; the neighbour supplies the other half."""
    axis, sign, _, _ = WALLS[name]
    half = size / 2
    run = Run(g, axis, sign * half, sign, -half, half)
    inner = half - .163
    run.box(-inner - .004, inner + .004, 2.76, 2.997, -.12, -.0015, FRAME)
    for s in (-1, 1):
        run.face([(s * (inner + .003), 2.42), (s * (inner + .003), 2.775), (s * (inner - .34), 2.775),
                  (s * (inner - .34), 2.74), (s * (inner - .05), 2.45)], -.1, -.004, NAVY)
        run.box(s * .42 - .14, s * .42 + .14, 2.84, 2.9, -.132, -.11, HULL)
    run.box(-.12, .12, 2.83, 2.91, -.138, -.11, DEEP)
    run.box(-.085, .085, 2.852, 2.888, -.146, -.134, CYAN, 3)
    # Outer seam collar on the roof.
    run.box(-inner, inner, 3.17, 3.2105, -.11, -.0015, FRAME)
    if name in ('north', 'south'):
        for u in (-.5, .5):       # locating pins, hidden in the neighbour's rib
            run.box(u - .03, u + .03, 2.95, 2.99, -.02, .0165, BOLT, 1)


def column(g, sx, sz, size):
    half = size / 2
    x0, x1 = sorted((sx * (half - .165), sx * (half - .003)))
    z0, z1 = sorted((sz * (half - .165), sz * (half - .003)))
    cube(g, x0, x1, .14, 2.998, z0, z1, FRAME)
    cube(g, x0 + .012, x1 - .012, 2.99, 3.195, z0 + .012, z1 - .012, FRAME)
    for y in (.2, 2.6):
        cube(g, x0 - .008 if sx > 0 else x0 + .003, x1 + .008 if sx < 0 else x1 - .003, y, y + .12,
             z0 - .008 if sz > 0 else z0 + .003, z1 + .008 if sz < 0 else z1 - .003, NAVY)
    # Light slots on the two faces that look into the cell.
    face_x, face_z = sx * (half - .165), sz * (half - .165)
    cube(g, *sorted((face_x - sx * .006, face_x + sx * .01)), 1.12, 2.0, *sorted((sz * (half - .11), sz * (half - .065))),
         CYAN, 3)
    cube(g, *sorted((sx * (half - .11), sx * (half - .065))), 1.12, 2.0, *sorted((face_z - sz * .006, face_z + sz * .01)),
         CYAN, 3)


def core(g, half, openings, y0, y1, paint):
    """Cell slab, lipped to the edge on open sides so that neighbours close up."""
    cube(g, -half + .001, half - .001, y0, y1, -half + .001, half - .001, paint)
    for name in openings:
        sign = 1 if name in ('north', 'east') else -1
        a, b = sorted((sign * (half - .02), sign * half))
        x0, x1, z0, z1 = (-.6, .6, a, b) if name in ('north', 'south') else (a, b, -.6, .6)
        cube(g, x0, x1, y0 + .002, y1 - .002, z0, z1, paint)


def deck(g, size, openings):
    """Deck plates with a grated walkway towards every open side."""
    half = size / 2
    way = .5
    core(g, half, openings, 0, .142, DEEP)
    gap = way + .0006
    arms = {'north': (-way, way, gap, half), 'south': (-way, way, -half, -gap),
            'east': (gap, half, -way, way), 'west': (-half, -gap, -way, way)}

    def plates(x0, x1, z0, z1):
        nx, nz = max(1, round((x1 - x0) / .5)), max(1, round((z1 - z0) / .5))
        for i in range(nx):
            for k in range(nz):
                a, b = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
                c, d = z0 + (z1 - z0) * k / nz, z0 + (z1 - z0) * (k + 1) / nz
                cube(g, a + .005, b - .005, .138, .2, c + .005, d - .005,
                     DECK if (i + k) % 2 == 0 else tone(DECK, 1.09))

    def grate(x0, x1, z0, z1, along):
        cube(g, x0, x1, .14, .15, z0, z1, PIT)
        low, high = (z0, z1) if along == 'z' else (x0, x1)
        count = max(1, round((high - low) / .125))
        for i in range(count):
            a = low + (high - low) * i / count + .022
            b = low + (high - low) * (i + 1) / count - .022
            if along == 'z':
                cube(g, x0 + .03, x1 - .03, .146, .2, a, b, '#8d9ca5', 1)
            else:
                cube(g, a, b, .146, .2, z0 + .03, z1 - .03, '#8d9ca5', 1)
        for side in (0, 1):
            if along == 'z':
                x = x0 + .001 if side == 0 else x1 - .037
                cube(g, x, x + .036, .147, .1995, z0 + .001, z1 - .001, FRAME, 1)
            else:
                z = z0 + .001 if side == 0 else z1 - .037
                cube(g, x0 + .001, x1 - .001, .147, .1995, z, z + .036, FRAME, 1)

    for name, (x0, x1, z0, z1) in arms.items():
        if name in openings:
            along = 'z' if name in ('north', 'south') else 'x'
            grate(x0, x1, z0, z1, along)
            for side in (-1, 1):
                if along == 'z':
                    cube(g, *sorted((side * (way + .03), side * (way + .058))), .19, .2032, z0 + .03, z1, CYAN, 3)
                else:
                    cube(g, x0 + .03 if x0 > 0 else x0, x1 if x0 > 0 else x1 - .03, .19, .2025,
                         *sorted((side * (way + .03), side * (way + .058))), CYAN, 3)
        else:
            plates(x0, x1, z0, z1)
    for sx in (-1, 1):
        for sz in (-1, 1):
            plates(*sorted((sx * way, sx * half)), *sorted((sz * way, sz * half)))
    grate(-way, way, -way, way, 'z' if 'east' not in openings or 'north' in openings and 'south' in openings
          else 'x')


def band(g, inner, outer, y0, y1, paint, material=0):
    """Closed octagonal ring lying flat."""
    profile = [(inner, y0), (outer, y0), (outer, y1), (inner, y1)]
    lathe(profile, 8, paint, material=material, closed=True).rotate(tau / 16).into(g)


def overhead(g, size, openings):
    """Ceiling with lamps inside; plates, conduits and a hatch on the roof."""
    half = size / 2
    core(g, half, openings, 3.0, 3.18, HULL_SHADE)
    cube(g, -half + .004, half - .004, 3.172, 3.2, -half + .004, half - .004, FRAME)
    for i in range(size):
        for k in range(size):
            x, z = -half + .5 + i, -half + .5 + k
            box((x, 3.195, z), (.9, .016, .9), HULL, bevel=.006).into(g)
    reach = .9 if size == 4 else .36
    ring = [(reach * cos(tau * (i + .5) / 8), reach * sin(tau * (i + .5) / 8)) for i in range(8)]
    if size == 4:
        band(g, reach * .84, reach * 1.12, 2.95, 3.01, FRAME)
        band(g, reach * .91, reach * 1.05, 2.94, 2.96, WARM, 3)
        slab(g, [(x * .45, z * .45) for x, z in ring], 2.965, 3.01, FRAME, 'Y')
        slab(g, [(x * .36, z * .36) for x, z in ring], 2.955, 2.98, WARM, 'Y', 3)
    else:
        slab(g, [(x * 1.18, z * 1.18) for x, z in ring], 2.955, 3.01, FRAME, 'Y')
        slab(g, ring, 2.938, 2.97, WARM, 'Y', 3)
    for name in openings:
        axis, sign, _, _ = WALLS[name]
        run = Run(g, axis, 0, sign, -.07, .07)
        start = reach * 1.2 + .06
        # A short lamp bar from the centre towards each open side.
        run.box(-.075, .075, 2.966, 3.01, start, half - .2, FRAME)
        run.box(-.04, .04, 2.95, 2.975, start + .04, half - .24, WARM, 3)
        for u in (-.62, .62):
            # The east and west rails stop where a north or south rail runs.
            if name in ('east', 'west') and ('north' if run.p(u, 0, 0)[2] > 0 else 'south') in openings:
                continue
            run.box(u - .055, u + .055, 3.19, 3.2105 if axis == 'X' else 3.208, reach + .1, half - .12, FRAME, 1)
    box((0, 3.19, 0), (.74 if size == 2 else 1.4, .03, .74 if size == 2 else 1.4), NAVY, bevel=.01).into(g)
    turn(g, [(.2, 3.2), (.2, 3.2105), (.15, 3.2105), (.15, 3.2)], 8, BOLT, (0, 0, 0), material=1, closed=True)


def cell(g, design):
    """A corridor, room or airlock cell."""
    size = 4 if design == 'room' else 2
    openings = OPENINGS[design]
    deck(g, size, openings)
    overhead(g, size, openings)
    for name in WALLS:
        if name in openings:
            portal(g, name, size)
        else:
            hull_wall(g, name, size, openings, design)
    for sx in (-1, 1):
        for sz in (-1, 1):
            if ('east' if sx > 0 else 'west') in openings or ('north' if sz > 0 else 'south') in openings:
                column(g, sx, sz, size)
    half = size / 2
    for name, normal in (('north', (0, 0, 1)), ('south', (0, 0, -1)), ('east', (1, 0, 0)), ('west', (-1, 0, 0))):
        if name in openings:
            at = (normal[0] * half, .2, normal[2] * half)
            g.socket(name, at)
            g.connections.append(dict(id=name, position=list(at), normal=list(normal), width=size))


def corridor(g):
    cell(g, 'corridor')


def corridor_corner(g):
    cell(g, 'corridor-corner')


def corridor_tee(g):
    cell(g, 'corridor-tee')


def corridor_cross(g):
    cell(g, 'corridor-cross')


def room(g):
    cell(g, 'room')


# -- doors --------------------------------------------------------------------

def slide_frame(g, y, z):
    """Door frame 1.42 x 2.55 x 0.26 m with status lamps on both faces."""
    for s in (-1, 1):
        slab(g, [(s * .59, y), (s * .71, y), (s * .71, y + 2.44), (s * .66, y + 2.52), (s * .59, y + 2.52)],
             z - .13, z + .13, FRAME, 'Z')
        for n in (-1, 1):
            a, b = sorted((s * .628, s * .672))
            cube(g, a - .012, b + .012, y + .9, y + 1.72, *sorted((z + n * .122, z + n * .131)), DEEP)
            cube(g, a + .006, b - .006, y + .94, y + 1.68, *sorted((z + n * .125, z + n * .1325)), CYAN, 3)
            cube(g, *sorted((s * .605, s * .698)), y + .12, y + .42, *sorted((z + n * .12, z + n * .1315)), NAVY)
    cube(g, -.6, .6, y + 2.385, y + 2.55, z - .12, z + .12, FRAME)
    for n in (-1, 1):
        cube(g, -.42, .42, y + 2.41, y + 2.53, *sorted((z + n * .11, z + n * .128)), NAVY)
        cube(g, -.11, .11, y + 2.445, y + 2.495, *sorted((z + n * .12, z + n * .1315)), AMBER, 3)
    cube(g, -.6, .6, y + .001, y + .035, z - .122, z + .122, DEEP, 1)


def slide_leaf(g, y, z):
    """Sliding leaf: thin enough to vanish into a wall."""
    run = Run(g, 'Z', z, 1)
    run.box(-.586, .586, y + .036, y + 2.388, -.035, .035, HULL_SHADE)
    for n in (-1, 1):
        def both(n0, n1):
            return sorted((n * n0, n * n1))
        run.face(octagon(-.5, .5, y + .82, y + 2.28, .16), *both(.03, .052), HULL)
        run.face(octagon(-.5, .5, y + .09, y + .5, .09), *both(.03, .048), HULL)
        run.box(-.585, .585, y + .55, y + .75, *both(.03, .044), DEEP)
        stripes(run, -.584, .584, y + .565, y + .735, *both(.04, .05))
        run.face(octagon(-.19, .19, y + 1.36, y + 2.06, .12), *both(.045, .062), FRAME)
        run.face(octagon(-.13, .13, y + 1.42, y + 2.0, .08), *both(.055, .067), GLASS, 2)
        run.face([(-.09, y + 1.55), (-.04, y + 1.55), (.09, y + 1.86), (.04, y + 1.86)], *both(.06, .069),
                 '#5d8398', 2)
        run.box(.3, .42, y + .96, y + 1.24, *both(.045, .064), FRAME, 1)
        run.box(.33, .39, y + 1.0, y + 1.2, *both(.06, .072), BOLT, 1)
        for u in (-.4, .4):
            for h in (.92, 2.17):
                run.box(u - .018, u + .018, y + h - .018, y + h + .018, *both(.048, .06), BOLT, 1)


def door_sliding(g):
    slide_frame(g, 0, 0)
    g.moving_part('door', (0, 0, 0), 'slide', (1, 0, 0))
    slide_leaf(g, 0, 0)
    g.part = 'body'
    g.socket('doorway', (0, 0, 0))


def bulkhead(g):
    """Pressure door: octagonal coaming, locking wheel and dog bars."""
    outer = [(-.55, 0), (.55, 0), (.71, .16), (.71, 2.34), (.5, 2.55), (-.5, 2.55), (-.71, 2.34), (-.71, .16)]

    def inner(shrink):
        return octagon(-.56 + shrink, .56 - shrink, .09 + shrink, 2.35 - shrink, .2)

    def ring(a, b, z0, z1, paint, material=0):
        for i in range(8):
            j = (i + 1) % 8
            slab(g, [a[i], a[j], b[j], b[i]], z0, z1, paint, 'Z', material)
    ring(outer, inner(0), -.11, .11, FRAME)
    ring(inner(-.075), inner(.002), -.13, .13, HULL_SHADE, 1)
    for x, y in ((-.61, .35), (.61, .35), (-.64, 1.0), (.64, 1.0), (-.64, 1.65), (.64, 1.65), (-.6, 2.28),
                 (.6, 2.28), (-.3, 2.46), (.3, 2.46)):
        for n in (-1, 1):
            turn(g, [(.038, -.004), (.026, .018), (0, .018)] if n > 0 else
                 [(0, -.018), (.026, -.018), (.038, .004)], 6, BOLT, (x, y, n * .11), 'Z', 1)
    for n in (-1, 1):
        cube(g, -.1, .1, 2.43, 2.49, *sorted((n * .1, n * .122)), DEEP)
        cube(g, -.07, .07, 2.444, 2.476, *sorted((n * .11, n * .128)), AMBER, 3)
    g.moving_part('door', (0, 0, 0), 'slide', (1, 0, 0))
    run = Run(g, 'Z', 0, 1)
    run.face(inner(.003), -.05, .05, NAVY)
    for n in (-1, 1):
        def both(n0, n1):
            return sorted((n * n0, n * n1))
        run.face(octagon(-.44, .44, .24, 2.2, .18), *both(.04, .066), HULL_SHADE)
        stripes(run, -.4, .4, .34, .5, *both(.06, .074))
        run.face(octagon(-.2, .2, 1.56, 1.98, .12), *both(.06, .088), FRAME)
        run.face(octagon(-.13, .13, 1.63, 1.91, .08), *both(.08, .094), GLASS, 2)
        for y in (.68, 1.4):
            run.box(-.553, .48, y - .04, y + .04, *both(.055, .09), FRAME, 1)
            for u in (-.5, .42):
                run.box(u - .045, u + .045, y - .065, y + .065, *both(.05, .1), BOLT, 1)
        z = n * .11
        points = [(.21 * cos(tau * i / 10), 1.04 + .21 * sin(tau * i / 10), z) for i in range(10)]
        rod(g, points, .027, ORANGE, 6, 0, closed=True)
        for i in range(3):
            a = tau * i / 3 + .5
            d = z + n * .0007 * i
            rod(g, [(0, 1.04, d), (.21 * cos(a), 1.04 + .21 * sin(a), d)], .018, BOLT)
        turn(g, [(.062, 0), (.062, n * .05), (.035, n * .06), (0, n * .06)] if n > 0 else
             [(0, -.06), (.035, -.06), (.062, -.05), (.062, 0)], 8, DEEP, (0, 1.04, n * .06), 'Z', 1)
    g.part = 'body'
    g.socket('doorway', (0, 0, 0))


def airlock(g):
    cell(g, 'airlock')
    run = Run(g, 'Z', .95, 1)
    for s in (-1, 1):
        run.box(*sorted((s * .6, s * .912)), .14, 3.0, -.055, .055, HULL)
        run.box(*sorted((s * .73, s * .9)), .5, 2.3, -.075, .075, HULL_SHADE)
        stripes(run, *sorted((s * .73, s * .9)), .24, .44, -.082, .082)
    run.box(-.605, .605, 2.72, 2.999, -.0542, .0542, HULL)
    # Control panel beside the door, on the cell side.
    run.box(-.875, -.745, 1.2, 1.6, -.11, -.05, DEEP)
    run.box(-.855, -.765, 1.45, 1.56, -.118, -.1, CYAN, 3)
    for k, paint in enumerate((AMBER, BOLT, BOLT)):
        run.box(-.85, -.77, 1.25 + .06 * k, 1.29 + .06 * k, -.122, -.1, paint, 3 if paint == AMBER else 1)
    stripes_floor(g)
    slide_frame(g, .2, .95)
    g.moving_part('door', (0, .2, .95), 'slide', (1, 0, 0))
    slide_leaf(g, .2, .95)
    g.part = 'body'
    g.socket('doorway', (0, .2, .95))


def stripes_floor(g):
    """Warning band on the deck in front of the airlock door."""
    for i in range(10):
        x = -.6 + .12 * i
        slab(g, [(x, .62), (x + .12, .62), (min(.6, x + .2), .77), (min(.6, x + .08), .77)], .19, .2046,
             HAZARD if i % 2 else DEEP, 'Y')


# -- lift ---------------------------------------------------------------------

def lift(g):
    """Freight platform riding on two guide masts at the back."""
    for s in (-1, 1):
        outline = [(.9, -1.04), (1.015, -1.04), (1.015, -1.012), (.975, -1.012), (.975, -.938),
                   (1.015, -.938), (1.015, -.91), (.9, -.91), (.9, -.938), (.94, -.938), (.94, -1.012),
                   (.9, -1.012)]
        slab(g, [(s * x, z) for x, z in outline], 0, 3.0, FRAME, 'Y', 1)
        a, b = sorted((s * .885, s * 1.015))
        cube(g, a, b, 0, .07, -1.04, -.895, DEEP, 1)
        cube(g, a, b, 2.93, 3.0, -1.04, -.895, DEEP, 1)
        turn(g, [(.018, 0), (.018, 2.8)], 6, BOLT, (s * .55, 0, -.975), material=1)
        for y in (.75, 1.5, 2.25):
            cube(g, *sorted((s * .935, s * .968)), y - .035, y + .035, -.915, -.9, HAZARD)
    for y in (.38, 1.5):
        cube(g, -.95, .95, y, y + .09, -1.02, -.955, FRAME, 1)
    for s in (-1, 1):
        rod(g, [(s * .93, .45, -.995), (-s * .93, 1.52, -.995 - .004 * s)], .022, DEEP, 4)
        rod(g, [(s * .93, 1.57, -.998), (-s * .93, 2.66, -.998 + .004 * s)], .022, DEEP, 4)
    cube(g, -.95, .95, 2.62, 2.9, -1.03, -.93, NAVY, 0, .015)
    cube(g, -.4, .4, 2.66, 2.86, -.94, -.915, FRAME, 1)
    cube(g, -.28, -.08, 2.73, 2.79, -.92, -.9, AMBER, 3)
    cube(g, .08, .28, 2.73, 2.79, -.92, -.9, CYAN, 3)

    g.moving_part('platform', (0, 0, 0), 'lift', (0, 1, 0))
    cube(g, -.99, .99, 0, .2, -.885, .99, FRAME)
    cube(g, -1.0, 1.0, .14, .215, -.893, 1.0, DEEP, 1)
    for i in range(4):
        for k in range(4):
            x0, z0 = -.86 + .43 * i, -.8 + .42 * k
            cube(g, x0 + .012, x0 + .418, .205, .232, z0 + .012, z0 + .408, DECK, 1)
            for n in range(3):
                z = z0 + .09 + .11 * n
                cube(g, x0 + .06, x0 + .37, .228, .24, z, z + .035, tone(DECK, 1.3), 1)
    front = Run(g, 'Z', .985, 1)
    stripes(front, -.96, .96, .03, .165, -.01, .012)
    for z0, z1 in ((.9, .985), (-.88, -.815)):
        deck_run = Run(g, 'Z', 0, 1)
        for i in range(16):
            x = -.96 + .12 * i
            slab(g, [(x, z0), (x + .12, z0), (min(.96, x + .18), z1), (min(.96, x + .06), z1)], .2, .2355,
                 HAZARD if i % 2 else DEEP, 'Y')
    for s in (-1, 1):
        cube(g, *sorted((s * .915, s * .985)), .02, .22, -.925, -.87, BOLT, 1)
        x = s * .945
        for z in (-.82, -.27, .27, .82):
            cube(g, x - .025, x + .025, .2, 1.22, z - .025, z + .025, FRAME, 1)
            cube(g, x - .045, x + .045, .2, .26, z - .045, z + .045, DEEP, 1)
        rod(g, [(x, 1.225, -.86), (x, 1.225, .86)], .034, ORANGE, 8, 0)
        rod(g, [(x, .74, -.82), (x, .74, .82)], .022, BOLT)
        cube(g, x - .012, x + .012, .22, .36, -.82, .82, NAVY)
    cube(g, .8, .93, .24, 1.12, -.66, -.54, FRAME, 1)
    box((.84, 1.22, -.6), (.2, .26, .2), NAVY, bevel=.025).into(g)
    cube(g, .725, .745, 1.2, 1.31, -.66, -.54, CYAN, 3)
    for k, paint in enumerate((AMBER, BOLT)):
        cube(g, .722, .745, 1.12, 1.17, -.66 + .065 * k, -.615 + .065 * k, paint, 3 if paint == AMBER else 1)
    g.part = 'body'
    g.socket('floor', (0, .24, 0), 'platform')
