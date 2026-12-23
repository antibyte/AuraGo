"""Timber watchtower on a stone base and the tapered lighthouse (MIT)."""
from math import cos, sin, tau, pi
from mathutils import Vector
from buildkit import prism, Side, wall, T
from solids import box, tone, Solid
from harbor_kit import GLASS, IRON, PLANKS, STONES, TEAL, TIMBER, TIMBER_LIGHT, cube, pick
from harbor_houses_kit import (BRASS, CREAM, LAMP, RED, beam, casement, cask, coil, cord, flag, lantern, masonry,
    plank_floor, portal, quoins, ridge_tiles, slope_tiles, spin, wall_lantern)


# -- watchtower ---------------------------------------------------------------

def watchtower(g):
    half, top = 1.42, 2.95
    g.part = 'body'
    plank_floor(g, -half + .04, half - .04, -half + .04, half - .04, .2, .14, 5, .34)
    sides = dict(back=Side(g, 'Z', -half, -1), front=Side(g, 'Z', half, 1), right=Side(g, 'X', half, 1),
                 left=Side(g, 'X', -half, -1))
    slit = [(-.13, .13, 1.55, 2.3)]
    holes = dict(front=[(-.58, .58, -.1, 2.3)], back=slit, right=slit, left=slit)
    for n, (name, side) in enumerate(sides.items()):
        g.part = 'front-wall' if name == 'front' else 'body'
        u0, u1 = (-half - T - .002, half + T + .002) if name in ('front', 'back') else (-half + T - .004, half - T + .004)
        wall(side, u0, u1, 0, top if name in ('front', 'back') else top - .002, holes[name], out='#cdbd97',
             inner='#bda882', reveal=STONES[2])
        if name == 'front':
            masonry(g, side.p, -half - .02, -.78, 0, 2.3, T - .03, T + .06, 3, 7, mossy=.12)
            masonry(g, side.p, .78, half + .02, 0, 2.3, T - .03, T + .06, 9, 7, mossy=.12)
        else:
            u = half + .02 if name == 'back' else half - .1
            for a, b, k in ((-u, -.3, 0), (.3, u, 1)):
                masonry(g, side.p, a, b, 0, 2.3, T - .03, T + .06, 17 * n + k, 7, mossy=.12)
            casement(g, side, slit[0], None, STONES[2], STONES[2], STONES[0], bars=True)
            masonry(g, side.p, -.3, .3, 0, 1.33, T - .03, T + .06, 17 * n + 2, 4, mossy=.2)
    for sx in (-1, 1):
        for sz in (-1, 1):
            g.part = 'front-wall' if sz > 0 else 'body'
            quoins(g, sx * (half + T), sz * (half + T), sx, sz, 0, 2.6, 4 + sx + 3 * sz)
    g.part = 'front-wall'
    front = sides['front']
    portal(g, front, 0, .2, 1.14, 2.08, TEAL, STONES[2], angle=62)
    wall_lantern(g, front, .95, 1.9)
    front.box(-.75, .75, 2.34, 2.56, T - .03, T + .1, STONES[2])
    # Stone cornice and the lower deck of the tower.
    g.part = 'body'
    reach = half + T + .09
    for x0, x1, z0, z1 in ((-reach, reach, reach - .24, reach), (-reach, reach, -reach, -reach + .24),
                           (-reach + .005, -reach + .24, -reach + .23, reach - .23), (reach - .24, reach - .005, -reach + .23, reach - .23)):
        cube(g, x0, x1, 2.76 if x1 - x0 > 1 else 2.765, 3.02 if x1 - x0 > 1 else 3.015, z0, z1, STONES[1] if x1 - x0 > 1 else STONES[0])
    plank_floor(g, -half + .02, half - .02, -half + .02, half - .02, 2.99, .12, 8, .34)
    # Splayed timber legs with cross braces up to the lookout deck.
    deck = 5.85

    def leg(sx, sz, y):
        k = (y - 2.9) / (deck - 2.9)
        r = 1.36 - .2 * k
        return Vector((sx * r, y, sz * r))
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam(g, leg(sx, sz, 2.9), leg(sx, sz, deck), .2, TIMBER)
            box((sx * 1.36, 3.06, sz * 1.36), (.3, .16, .3), IRON, material=1).into(g)
    for y0, y1 in ((3.1, 4.4), (4.4, 5.7)):
        for i, (a, b) in enumerate((((-1, 1), (1, 1)), ((1, 1), (1, -1)), ((1, -1), (-1, -1)), ((-1, -1), (-1, 1)))):
            beam(g, leg(*a, y0), leg(*b, y1), .09, TIMBER_LIGHT, .07)
            beam(g, leg(*b, y0), leg(*a, y1), .07, TIMBER_LIGHT, .09)
            beam(g, leg(*a, y1), leg(*b, y1), .12 + .002 * i, TIMBER)
    # Ladder up the back.
    for x in (-.26, .26):
        beam(g, (x, 3.0, -1.05), (x, deck + .05, -.82), .07, TIMBER_LIGHT)
    for i in range(10):
        y = 3.2 + i * .27
        z = -1.05 + (y - 3.0) / (deck - 3.0) * .23
        beam(g, (-.3, y, z), (.3, y, z), .05, TIMBER_LIGHT)
    # Lookout deck and rail.
    e = 1.78
    for z in (-1.45, -.5, .5, 1.45):
        beam(g, (-e - .008, deck - .07, z), (e + .008, deck - .07, z), .15, TIMBER, .17)
    plank_floor(g, -e - .02, e + .02, -e - .02, e + .02, deck + .12, .1, 12, .33)
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam(g, leg(sx, sz, 4.95), (sx * 1.72, deck - .06, sz * 1.45), .1, TIMBER)
    for i, (x, z) in enumerate([(sx * e, sz * e) for sx in (-1, 1) for sz in (-1, 1)]
                               + [(0, -e), (0, e), (-e, 0), (e, 0)]):
        box((x * .97, deck + .57, z * .97), (.12, .98, .12), TIMBER_LIGHT, bevel=.02).into(g)
    r = e * .97
    for y, s in ((deck + 1.04, .11), (deck + .6, .07)):
        for k, (a, b) in enumerate((((-r, -r), (r, -r)), ((r, -r), (r, r)), ((r, r), (-r, r)), ((-r, r), (-r, -r)))):
            beam(g, (a[0], y + .003 * (k % 2), a[1]), (b[0], y + .003 * (k % 2), b[1]), s, TIMBER)
    for side in range(4):
        for i in range(1, 10):
            t = -r + 2 * r * i / 10
            x, z = ((t, -r), (r, t), (t, r), (-r, t))[side]
            if abs(t) > .08:
                box((x, deck + .59, z), (.045, .92, .045), CREAM).into(g)
    # Signal lantern at the light socket.
    spin(g, [(.3, deck + .1), (.16, deck + .2), (.1, deck + .3)], 8, IRON, (0, 0, 0), material=1)
    spin(g, [(.2, 6.14), (.27, 6.22), (.27, 6.27), (.2, 6.3)], 8, IRON, (0, 0, 0), material=1)
    spin(g, [(.19, 6.29), (.23, 6.45), (.2, 6.6)], 8, LAMP, (0, 0, 0), material=3)
    spin(g, [(.3, 6.58), (.2, 6.66), (.05, 6.76), (0, 6.77)], 8, IRON, (0, 0, 0), material=1)
    for k in range(4):
        a = tau * k / 4 + .4
        beam(g, (cos(a) * .25, 6.25, sin(a) * .25), (cos(a) * .25, 6.62, sin(a) * .25), .035, IRON, material=1)
    # Look-out gear: spyglass on a stand, bell and a barrel.
    beam(g, (.95, deck + .1, 1.0), (.95, deck + .98, 1.0), .08, TIMBER)
    spin(g, [(.05, .72), (.06, 1.05), (.075, 1.06), (.08, 1.42), (.06, 1.43), (0, 1.43)], 8,
         [BRASS, TIMBER, BRASS, BRASS, GLASS], (.95, deck + 1.04, 0), 'Z', 1)
    cask(g, -1.15, -1.1, deck + .11, .25, .6)
    coil(g, -1.15, 1.1, deck + .12, .24)
    # Posts, bell and pyramid roof.
    g.part = 'roof'
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam(g, (sx * 1.14, deck + .1, sz * 1.14), (sx * 1.14, 7.5, sz * 1.14), .15, TIMBER)
            beam(g, (sx * 1.14, 6.95, sz * 1.14), (sx * .65, 7.42, sz * 1.14), .08, TIMBER)
            beam(g, (sx * 1.14, 6.95, sz * 1.14), (sx * 1.14, 7.42, sz * .65), .085, TIMBER)
    for k, (a, b) in enumerate((((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1)))):
        beam(g, (a[0] * 1.2, 7.46 + .003 * (k % 2), a[1] * 1.2), (b[0] * 1.2, 7.46 + .003 * (k % 2), b[1] * 1.2), .14, TIMBER)
    beam(g, (-1.2, 7.36, .55), (1.2, 7.36, .55), .1, TIMBER)
    spin(g, [(.04, 7.33), (.11, 7.25), (.13, 7.05), (.19, 6.95), (.165, 6.93), (0, 6.95)], 9, BRASS, (.5, 0, .55),
         material=1)
    cord(g, [(.5, 6.97, .55), (.5, 6.72, .55)], .012)
    ex, base, apex = 1.72, 7.46, 8.55
    verts = [(-ex, base, -ex), (ex, base, -ex), (ex, base, ex), (-ex, base, ex), (-ex, base + .09, -ex),
             (ex, base + .09, -ex), (ex, base + .09, ex), (-ex, base + .09, ex), (0, apex, 0)]
    faces = [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 8), (5, 6, 8),
             (6, 7, 8), (7, 4, 8)]
    Solid(verts, faces, TIMBER).recalc().into(g)
    shingles = ('#4f7f78', '#457069', '#5b8c83')
    for corner, along, inward in (((-ex, -ex), (1, 0, 0), (0, 1)), ((ex, -ex), (0, 0, 1), (-1, 0)),
                                  ((ex, ex), (-1, 0, 0), (0, -1)), ((-ex, ex), (0, 0, -1), (1, 0))):
        c = Vector((corner[0], base + .1, corner[1]))
        rise = Vector((inward[0] * ex + along[0] * ex, apex - base - .09, inward[1] * ex + along[2] * ex))
        rise = Vector((inward[0] * ex, apex - base - .09, inward[1] * ex))
        slope_tiles(g, c, Vector(along), rise, 2 * ex, 9, 4, int(corner[0] + corner[1] * 3) + 9, shingles,
                    reach=lambda t: min(1.0, min(t, 2 * ex - t) / ex))
    for sx in (-1, 1):
        for sz in (-1, 1):
            ridge_tiles(g, (sx * ex, base + .17, sz * ex), (0, apex + .08, 0), .085, sx + 2 * sz + 4,
                        ('#2f5650', '#376058'), size=.55)
    spin(g, [(.12, apex + .02), (.07, apex + .14), (.11, apex + .22), (0, apex + .3)], 8, BRASS, (0, 0, 0), material=1)
    beam(g, (0, apex + .2, 0), (0, 9.25, 0), .045, TIMBER)
    flag(g, 0, 9.22, -.02, 1.0, .5, RED, CREAM)
    g.socket('entrance', (0, 0, 1.75))
    g.socket('interior', (0, .2, 0))
    g.socket('light', (0, 6.4, 0))


# -- lighthouse ---------------------------------------------------------------

SIDES = 16
STEP = tau / SIDES
RED_BAND = '#b4483a'
WHITE = '#efe8d6'


def arc(g, a0, a1, count, rings, paint_of, inner_paint='#c6b48c'):
    """Closed curved shell between angles a0..a1; rings = [(y, outer, inner)].

    Angle 0 looks along +Z. ``paint_of(band)`` colours the outer faces.
    """
    verts, faces, paints = [], [], []
    for y, ro, ri in rings:
        for i in range(count + 1):
            a = a0 + (a1 - a0) * i / count
            verts += [(sin(a) * ro, y, cos(a) * ro), (sin(a) * ri, y, cos(a) * ri)]
    row = (count + 1) * 2

    def v(band, i, inner):
        return band * row + i * 2 + inner
    for band in range(len(rings) - 1):
        for i in range(count):
            faces.append((v(band, i, 0), v(band, i + 1, 0), v(band + 1, i + 1, 0), v(band + 1, i, 0)))
            paints.append(paint_of(band))
            faces.append((v(band, i, 1), v(band + 1, i, 1), v(band + 1, i + 1, 1), v(band, i + 1, 1)))
            paints.append(inner_paint)
        for i in (0, count):
            face = (v(band, i, 0), v(band + 1, i, 0), v(band + 1, i, 1), v(band, i, 1))
            faces.append(face if i == 0 else face[::-1])
            paints.append(paint_of(band))
    top = len(rings) - 1
    for i in range(count):
        faces.append((v(0, i, 0), v(0, i, 1), v(0, i + 1, 1), v(0, i + 1, 0)))
        paints.append(paint_of(0))
        faces.append((v(top, i, 0), v(top, i + 1, 0), v(top, i + 1, 1), v(top, i, 1)))
        paints.append(STONES[2])
    Solid(verts, faces, paints).recalc().into(g)


def radius(y):
    """Outer radius of the tapered shaft."""
    return 1.72 - (y - .9) * (1.72 - 1.18) / (8.2 - .9)


def radial(a, r, y):
    return Vector((sin(a) * r, y, cos(a) * r))


def lighthouse(g):
    g.part = 'body'
    spin(g, [(1.6, .04), (1.6, .2), (0, .2)], SIDES, PLANKS[1])
    heights = [.0, 2.55, 3.6, 5.0, 6.4, 7.4, 8.25]
    colours = [WHITE, WHITE, RED_BAND, WHITE, RED_BAND, WHITE]

    def rings(ys):
        return [(y, radius(max(.9, y)), radius(max(.9, y)) - .24) for y in ys]
    front = 2 * STEP
    arc(g, front + .002, tau - front - .002, 12, rings(heights), lambda b: colours[b])
    g.part = 'front-wall'
    # Jambs beside the door, then the wall above it.
    for a0, a1 in ((-front, -STEP * 1.05), (STEP * 1.05, front)):
        arc(g, a0, a1, 1, rings(heights[:2]), lambda b: WHITE)
    arc(g, -front, front, 4, rings(heights[1:]), lambda b: colours[b + 1])
    # Door frame, leaf and stone arch at the foot.
    door = Side(g, 'Z', radius(.9) * cos(STEP) - .08, 1)
    for x0, x1 in ((-.74, -.52), (.52, .74)):
        door.box(x0, x1, 0, 2.36, -.16, .17, STONES[2])
    for i in range(7):
        a0, a1 = pi * i / 7, pi * (i + .94) / 7
        door.prism([(cos(a) * r, 2.3 + sin(a) * r * .6) for a, r in ((a0, .5), (a0, .8), (a1, .8), (a1, .5))],
                   -.15, .2 + .004 * (i % 2), STONES[i % 3])
    from buildkit import leaf
    leaf(door, -.53, 1, .2, .98, 2.14, 70, TEAL, metal=IRON)
    door.box(-.6, .6, .0, .21, -.2, .26, STONES[1])
    door.box(-.72, .72, .0, .1, .2, .5, STONES[0])
    for s in (-1, 1):
        lantern(g, (s * .94, 1.95, 1.72), 0)
        beam(g, (s * .94, 2.125, 1.06), (s * .94, 2.125, 1.75), .045, IRON, material=1)
    # Rubble plinth round the foot, with moss.
    for k in range(SIDES):
        a = k * STEP + STEP / 2
        if abs(((a + pi) % tau) - pi) < front:
            continue
        g.part = 'front-wall' if cos(a) > .55 else 'body'
        chord = 2 * 1.93 * sin(STEP / 2)
        tangent = Vector((cos(a), 0, -sin(a)))
        out = radial(a, 1, 0)
        foot = radial(a, 1.82, 0)

        def place(u, y, n, foot=foot, tangent=tangent, out=out):
            return foot + tangent * u + out * n + Vector((0, y, 0))
        masonry(g, place, -chord / 2 - .012, chord / 2 + .012, 0, .82, -.17, .12 + .006 * (k % 2), 40 + k, 2)
        prism(g, [place(u, .8 + .005 * (k % 2), n) for u, n in ((-chord / 2, -.34), (chord / 2, -.34), (chord / 2 + .03, .12), (-chord / 2 - .03, .12))],
              [place(u, .94 + .004 * (k % 2), n) for u, n in ((-chord / 2, -.34), (chord / 2, -.34), (chord / 2, .04), (-chord / 2, .04))],
              STONES[2] if k % 2 else STONES[0])
    # String courses between the painted bands.
    for y in (3.6, 6.4):
        for part, a0, a1, n in (('body', front + .004, tau - front - .004, 12), ('front-wall', -front + .001, front - .001, 4)):
            g.part = part
            r = radius(y)
            arc(g, a0, a1, n, [(y - .09, r + .055, r - .1), (y + .07, r + .045, r - .1)], lambda b: STONES[2])
    # Windows climbing round the shaft.
    for a, y in ((0, 4.25), (pi / 2, 2.4), (pi, 4.3), (-pi / 2, 5.7), (0, 7.0), (pi / 2, 6.95)):
        a += STEP / 2
        g.part = 'front-wall' if abs(a) < front else 'body'
        r = radius(y) * cos(STEP / 2)
        tangent = Vector((cos(a), 0, -sin(a)))
        out = radial(a, 1, 0)
        centre = radial(a, r, 0)

        def part(u0, u1, y0, y1, n0, n1, paint, material=0, centre=centre, tangent=tangent, out=out):
            prism(g, [centre + tangent * u + out * n0 + Vector((0, v, 0)) for u, v in ((u0, y0), (u1, y0), (u1, y1), (u0, y1))],
                  [centre + tangent * u + out * n1 + Vector((0, v, 0)) for u, v in ((u0, y0), (u1, y0), (u1, y1), (u0, y1))],
                  paint, material)
        part(-.21, .21, y - .36, y + .36, -.08, .06, STONES[2])
        part(-.14, .14, y - .28, y + .28, -.02, .075, GLASS, 2)
        part(-.018, .018, y - .3, y + .3, .05, .09, CREAM)
        part(-.15, .15, y - .02, y + .02, .05, .086, CREAM)
        part(-.28, .28, y - .45, y - .35, -.06, .13, STONES[0])
        part(-.26, .26, y + .35, y + .45, -.06, .11, STONES[0])
    # Spiral stair inside.
    g.part = 'body'
    spin(g, [(.14, .18), (.13, 8.25), (0, 8.25)], 8, TIMBER)
    for i in range(30):
        a = pi + i * .42
        y = .42 + i * .26
        out = radius(max(.9, y)) - .2
        tangent = Vector((cos(a), 0, -sin(a)))
        d = radial(a, 1, 0)
        base = Vector((0, y, 0))
        prism(g, [base + d * q + tangent * w for q, w in ((.08, -.07), (out, -.2), (out, .2), (.08, .07))],
              [base + d * q + tangent * w + Vector((0, .07, 0)) for q, w in ((.08, -.07), (out, -.2), (out, .2), (.08, .07))],
              pick(PLANKS, 6, i))
    # Gallery on corbels.
    for k in range(SIDES):
        a = k * STEP
        g.part = 'front-wall' if abs(((a + pi) % tau) - pi) < front - .01 else 'body'
        tangent = Vector((cos(a), 0, -sin(a)))
        d = radial(a, 1, 0)
        shape = [(1.05, 7.72), (1.34, 7.95), (1.86, 8.22), (1.86, 8.3), (1.05, 8.3)]
        prism(g, [d * q + Vector((0, y, 0)) - tangent * .075 for q, y in shape],
              [d * q + Vector((0, y, 0)) + tangent * .075 for q, y in shape], STONES[2])
    g.part = 'body'
    spin(g, [(1.0, 8.22), (2.02, 8.24), (2.06, 8.34), (2.02, 8.44), (0, 8.44)], SIDES, STONES[1])
    for k in range(SIDES):
        a = k * STEP
        beam(g, radial(a, 1.93, 8.42), radial(a, 1.93, 9.33), .06, IRON, material=1)
        beam(g, radial(a + STEP / 2, 1.93, 8.42), radial(a + STEP / 2, 1.93, 9.3), .03, IRON, material=1)
    for y, r in ((9.34, .04), (8.6, .025)):
        cord(g, [radial(k * STEP, 1.93, y) for k in range(SIDES)], r, IRON, 5, material=1, closed=True)
    # Lantern room, lens and cap lift off with the roof.
    g.part = 'roof'
    spin(g, [(1.14, 8.42), (1.14, 8.82), (1.2, 8.84), (1.2, 8.9), (0, 8.9)], 12, WHITE)
    for k in range(12):
        a = k * tau / 12
        beam(g, radial(a, 1.08, 8.86), radial(a, 1.08, 9.98), .07, IRON, material=1)
    for y, r in ((9.45, .022), (9.92, .045)):
        cord(g, [radial(k * tau / 12, 1.09, y) for k in range(12)], r, IRON, 4, material=1, closed=True)
    spin(g, [(.34, 8.88), (.2, 9.02), (.16, 9.1)], 10, BRASS, material=1)
    spin(g, [(.2, 9.08), (.36, 9.22), (.4, 9.4), (.36, 9.58), (.2, 9.72)], 10, LAMP, material=3)
    for y in (9.2, 9.4, 9.6):
        cord(g, [radial(k * tau / 10, .4 if y == 9.4 else .355, y) for k in range(10)], .028, BRASS, 4, material=1,
             closed=True)
    spin(g, [(.22, 9.7), (.14, 9.8), (.05, 9.98), (0, 9.99)], 10, BRASS, material=1)
    spin(g, [(1.0, 9.94), (1.42, 9.95), (1.45, 10.03), (1.28, 10.12), (.9, 10.5), (.42, 10.78), (.2, 10.86),
             (0, 10.87)], 12, [RED_BAND, RED_BAND, tone(RED_BAND, 1.08), RED_BAND, tone(RED_BAND, .92), RED_BAND, RED_BAND])
    for k in range(12):
        a = k * tau / 12
        cord(g, [radial(a, 1.29, 10.14), radial(a, .91, 10.52), radial(a, .43, 10.8), radial(a, .18, 10.87)],
             .035, tone(RED_BAND, .75), 4)
    spin(g, [(.16, 10.83), (.14, 10.98), (.2, 11.0), (.11, 11.08), (0, 11.1)], 8, BRASS, material=1)
    beam(g, (0, 11.05, 0), (0, 11.5, 0), .035, IRON, material=1)
    # Weathervane: a pennant plate and a counterweight.
    prism(g, [Vector(p) for p in ((.01, 11.24, -.008), (.34, 11.3, -.008), (.34, 11.4, -.008), (.01, 11.4, -.008))],
          [Vector(p) for p in ((.01, 11.24, .008), (.34, 11.3, .008), (.34, 11.4, .008), (.01, 11.4, .008))], BRASS, 1)
    beam(g, (-.26, 11.32, 0), (.02, 11.32, 0), .028, IRON, material=1)
    g.socket('entrance', (0, 0, 1.75))
    g.socket('interior', (0, .2, 0))
    g.socket('light', (0, 9.4, 0))
