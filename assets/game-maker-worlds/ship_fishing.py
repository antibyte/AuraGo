"""Motor beam trawler: flared bow, aft wheelhouse, derrick booms with their nets, stern gallows (MIT)."""
from math import sin, cos, tau
from mathutils import Vector
from solids import Solid, box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

TEAL, WHITE, RED, BLACK = '#23707c', '#eceade', '#a8432f', '#252c31'
ORANGE, NET, STEEL, DECK = '#e07a2c', '#4f6a45', '#8a979e', '#b59a72'
WOOD, YELLOW = '#86603e', '#e2b23c'


def tyre(at, normal, r=.3):
    ring = lathe([(r * .55, -.07), (r * .86, -.12), (r, 0), (r * .86, .12), (r * .55, .07)], 8, BLACK, axis='Z',
                 closed=True)
    return fit.placed(ring, at, normal)


def trawl(side, tip):
    """A beam trawl hanging from a boom tip: chain bridle, iron beam with shoes and the gathered net."""
    result = Solid()
    x = tip.x
    beam_y, beam_z = 2.12, tip.z
    for dz in (-.8, .8):
        result.add(rig.line(tip, (x, beam_y, beam_z + dz), .022, BLACK))
    result.add(tube([(x, beam_y, beam_z - .95), (x, beam_y, beam_z + .95)], .07, fit.IRON_DARK, sides=6))
    for dz in (-.9, .9):
        result.add(extrude([(beam_z + dz - .17, beam_y - .36), (beam_z + dz + .17, beam_y - .36),
                            (beam_z + dz + .06, beam_y + .04), (beam_z + dz - .06, beam_y + .04)], x - .07, x + .07,
                           RED, axis='X'))
    # The net: a flattened bag gathered to its cod end.
    rows = [(beam_y - .02, .07, .9), (beam_y - .4, .24, .72), (beam_y - .8, .29, .5), (beam_y - 1.2, .2, .3),
            (beam_y - 1.45, .05, .08)]
    sides = 8
    verts = [(x + a * cos(tau * k / sides), y, beam_z + b * sin(tau * k / sides)) for y, a, b in rows
             for k in range(sides)]
    faces, paints = [], []
    for i in range(len(rows) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
            paints.append(tone(ORANGE if i == 3 else NET, 1.12 if (i + k) % 2 else .9))
    faces += [tuple(range(sides))[::-1], tuple(range(len(verts) - sides, len(verts)))]
    paints += [NET, ORANGE]
    result.add(Solid(verts, faces, paints).recalc())
    for dz in (-.6, 0, .6):
        result.add(lathe([(0, -.11), (.1, -.05), (.1, .05), (0, .11)], 6, ORANGE, center=(x, beam_y + .12, beam_z + dz)))
    return result


def fish_crate(x, y, z, angle=0.0):
    result = box((0, .14, 0), (.7, .3, .5), '#2f6fb0', bevel=.03)
    result.add(box((0, .29, 0), (.6, .03, .4), '#cfe3ea'))
    for k, (dx, dz, turn) in enumerate(((-.15, -.08, .2), (.08, .06, -.3), (.18, -.1, .5))):
        fish = lathe([(0, -.17), (.035, -.09), (.055, .02), (.02, .12), (.06, .19), (0, .16)], 4,
                     tone('#8fa6b4', 1.0 + .1 * (k - 1)), axis='X', material=1)
        fish.rotate(turn).move((dx, .32, dz))
        result.add(fish)
    return result.rotate(angle).move((x, y - .02, z))


def fishing_boat(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 1.3), (-.4, 1.62), (-.22, 1.8), (0, 1.86), (.18, 1.8), (.32, 1.52), (.43, .96), (.5, .1)],
        keel=[(-.5, -.3), (-.4, -.9), (.25, -.96), (.42, -.86), (.5, -.55)],
        decks=[(-.5, .577, 1.3), (.2, 1.3, 1.92)],
        strakes=[(.24, 0, TEAL), (.56, 0, TEAL), (.66, .05, WHITE), (.78, .05, WHITE), (.86, 0, TEAL)],
        sheer=(.72, .12), bottom=RED, boot=WHITE, upper=TEAL, cap=(BLACK, .09), inside=WHITE, deck=DECK,
        rake=(1.2, .35), wall=.13, camber=.035, cap_band=.13, cap_paint=WHITE,
        section=dict(bilge=.4, waterline=.94, max_y=.6, tumble=.02, fine=.3, keel_width=.06),
        stations=[-.5, -.44, -.3, -.12, .04, .26, .36, .43, .47, .5]))
    s.add(hull.cap_rail(-.495, .495, BLACK))
    s.add(hull.stem(.09, BLACK, top=.14), hull.stem(.08, BLACK, stern=True), hull.keel(.1, '#6e2f23'))
    deck = s.deck
    for side in (-1, 1):
        for z, y in ((-2.9, .72), (-.9, .72), (1.0, .74)):
            at, normal = hull.point(z, y, side, .09)
            s.add(tyre(at, normal))
            s.add(rig.line(at + Vector((0, .26, 0)), (side * hull.rail_x(z), hull.rail_y(z / l), z), .02, '#b59a6b'))
    # Registration plate on each bow.
    for side in (-1, 1):
        at, normal = hull.point(3.45, 1.3, side, -.02)
        s.add(fit.placed(fit.window(.85, .34, frame=BLACK, glass=WHITE, depth=.07, border=.05, mullion=False), at,
                         normal))

    # -- wheelhouse -------------------------------------------------------------
    za, zb, half = -3.95, -2.45, .98
    floor = deck(-3.2) - .06
    s.add(box((0, floor + .52, (za + zb) / 2), (half * 2, 1.04, zb - za), WHITE, bevel=.05))
    s.add(box((0, floor + .14, (za + zb) / 2), (half * 2 + .06, .2, zb - za + .06), TEAL, bevel=.02))
    house = extrude([(za + .02, floor + 1.0), (zb, floor + 1.0), (zb + .2, floor + 1.78), (za + .02, floor + 1.78)],
                    -half + .02, half - .02, WHITE, axis='X')
    s.add(house)
    lean = Vector((0, -.2, .78)).normalized()
    for x in (-.6, 0, .6):
        s.add(fit.placed(fit.window(.52, .56, frame=BLACK, depth=.08, border=.05, mullion=False),
                         (x, floor + 1.42, zb + .08), lean))
    for side in (-1, 1):
        for z in (-3.55, -2.88):
            s.add(fit.placed(fit.window(.54, .5, frame=BLACK, depth=.08, border=.05, mullion=False),
                             (side * (half - .045), floor + 1.42, z), (side, 0, 0)))
    s.add(fit.placed(fit.window(.56, 1.34, frame=TEAL, glass='#d6d2c4', depth=.09, border=.08), (.3, floor + .75, za + .02),
                     (0, 0, -1)))
    s.add(box((0, floor + 1.83, (za + zb) / 2 + .08), (half * 2 + .28, .13, zb - za + .46), RED, bevel=.04))
    roof = floor + 1.89
    s.add(box((0, roof + .06, -3.1), (.8, .12, .62), WHITE, bevel=.03))
    # Radar mast, exhaust, searchlight, liferaft and lamps.
    s.add(tube([(0, roof - .02, -3.3), (0, roof + .72, -3.3)], .045, STEEL, sides=5))
    s.add(box((0, roof + .75, -3.3), (.95, .08, .13), WHITE, bevel=.02))
    s.add(lathe([(.13, -.05), (.13, .9), (.16, .94), (.16, 1.05), (.1, 1.04)], 8, [BLACK, BLACK, RED, BLACK],
                center=(-.66, roof, -3.72)))
    s.add(lathe([(.13, -.09), (.13, .09), (0, .1)], 7, ['#3a444a', '#ffd488'], axis='Z', center=(.55, roof + .15, -2.5),
                material=[1, 3]))
    s.add(box((.55, roof + .04, -2.52), (.07, .14, .07), STEEL))
    s.add(lathe([(.2, -.36), (.25, -.27), (.25, .27), (.2, .36)], 8, ORANGE, axis='X', center=(.3, roof + .19, -3.72)))
    for side, colour in ((-1, '#d03a2e'), (1, '#2ea45c')):
        s.add(box((side * (half + .05), roof - .26, -2.75), (.12, .2, .3), BLACK))
        s.add(box((side * (half + .1), roof - .26, -2.74), (.05, .12, .18), colour, material=3))
    for side in (-1, 1):
        ring = lathe([(.15, -.05), (.25, -.05), (.25, .05), (.15, .05)], 10, [ORANGE, WHITE, ORANGE, WHITE], axis='X',
                     center=(side * (half + .02), floor + .6, -3.3), closed=True)
        s.add(ring)

    # -- mast, derricks and trawls ------------------------------------------------
    top = w * 2.3
    heel = deck(.0) - .05
    s.add(rig.mast(0, heel, top, .15, tops=(.7,), paint='#d9d4c6', cap_paint=BLACK))
    s.add(box((0, 5.3, .0), (1.0, .09, .12), BLACK))
    s.add(box((0, heel + .32, 0), (.6, .66, .6), TEAL, bevel=.05))
    head = Vector((0, 6.1, 0))
    for side in (-1, 1):
        root, tip = Vector((side * .16, 1.55, .12)), Vector((side * 2.5, 4.0, .5))
        s.add(tube([root, root.lerp(tip, .5), tip], [.085, .1, .06], YELLOW, sides=6))
        s.add(rig.line(head, tip, .022, BLACK))
        s.add(rig.line(tip, (side * (hull.rail_x(2.0) - .06), hull.rail_y(.2), 2.0), .016, BLACK))
        s.add(trawl(side, tip))
    s.stay((0, top - .3, 0), (0, hull.rail_y(.49) + .05, 4.75), .02)
    for side in (-1, 1):
        s.add(rig.line((0, 5.25, 0), (side * (hull.rail_x(-1.0) - .06), hull.rail_y(-.1), -1.0), .02, BLACK))
    # Steadying sail.
    s.sail_part(0, 0, top)
    boom_a, boom_b = Vector((0, 2.5, -.08)), Vector((0, 2.66, -2.15))
    s.add(rig.yard(boom_a, boom_b, .06))
    sail = rig.Sail((0, 2.62, -.11), boom_b + Vector((0, .1, .08)), (0, 6.0, -.11), (0, 6.0, -.11), (.3, 0, 0),
                    flat_head=False)
    s.add(sail.solid(5, 5, rig.seams('#a9532f', {1: .84})))
    s.body()
    s.add(rig.line(boom_b, (0, roof + .08, -2.6), .015))

    # -- working deck -------------------------------------------------------------
    s.add(box((0, deck(1.3) + .3, 1.25), (1.5, .62, .45), STEEL, bevel=.05))
    s.add(lathe([(.34, -.56), (.34, -.46), (.22, -.44), (.22, .44), (.34, .46), (.34, .56)], 8,
                [RED, RED, '#b59a6b', RED, RED], axis='X', center=(0, deck(1.3) + .66, 1.25)))
    s.add(fish_crate(-1.05, deck(-.9), -.9, .15), fish_crate(-1.1, deck(-1.55), -1.55, -.1))
    s.add(fish_crate(-.35, deck(-1.1), -1.1, .4))
    for x, z, r, colour in ((1.35, .5, .24, ORANGE), (1.42, 1.0, .2, YELLOW), (.95, .72, .19, ORANGE),
                            (-1.4, .7, .22, ORANGE)):
        s.add(lathe([(0, -.02), (r * .8, r * .35), (r, r), (r * .8, r * 1.65), (r * .2, r * 2.0), (0, r * 2.02)], 7,
                    colour, center=(x, deck(z), z)))
    s.add(fit.coil(-1.15, deck(.0), .05, .3))
    # Foredeck: break bulkhead with a door, windlass, bollards, anchor.
    q = .2 * l
    s.bulkhead(q, -1, door=(.6, .62), windows=(), frame=WHITE, wood=TEAL)
    s.add(lathe([(.14, -.45), (.2, -.36), (.2, .36), (.14, .45)], 8, STEEL, axis='X', center=(0, deck(3.0) + .28, 3.0),
                material=1))
    for x in (-.4, .4):
        s.add(box((x, deck(3.0) + .14, 3.0), (.12, .34, .3), BLACK))
    for x in (-.75, .75):
        s.add(lathe([(.09, -.03), (.08, .22), (.12, .26), (0, .3)], 6, BLACK, center=(x, deck(3.6), 3.6)))
    s.add(fit.cowl((-.8, deck(2.55), 2.55), .55, .1, paint=WHITE, mouth=RED))
    s.add(fit.cowl((.8, deck(2.55), 2.55), .55, .1, paint=WHITE, mouth=RED))
    ax = hull.side_x(4.0, 1.4) + .14
    s.add(fit.anchor((ax, 1.82, 4.0), .9, normal=(1, 0, .45)))
    top_rail = [(side * (hull.rail_x(z) - .08), hull.rail_y(z / l), z) for side in (-1,) for z in (2.3, 3.4, 4.4)]
    for side in (-1, 1):
        s.add(fit.railing([(side * (hull.rail_x(z) - .07), hull.rail_y(z / l), z) for z in (2.35, 3.4, 4.45)], .46, 4,
                          rail=STEEL, post=STEEL, radius=.038))

    # -- stern gallows and net drum -------------------------------------------------
    z = -4.55
    base = deck(z)
    for side in (-1, 1):
        s.add(tube([(side * 1.25, base - .05, z + .28), (side * 1.02, base + 2.0, z - .12),
                    (side * 1.25, base - .05, z - .3)], .09, ORANGE, sides=4))
    s.add(tube([(-1.12, base + 1.98, z - .12), (1.12, base + 1.98, z - .12)], .1, ORANGE, sides=6))
    s.add(lathe([(.46, -1.06), (.46, -.94), (.24, -.92), (.38, -.55), (.3, 0), (.4, .55), (.24, .92), (.46, .94),
                 (.46, 1.06)], 10, [STEEL, STEEL, NET, tone(NET, 1.14), tone(NET, .88), tone(NET, 1.1), STEEL, STEEL],
                axis='X', center=(0, base + .72, z - .02)))
    s.add(rig.line((0, base + 1.96, z - .12), (0, base + 1.0, z - .1), .03, BLACK))

    s.hatch(width=.85, length=1.0, paint=TEAL, coaming_paint=BLACK)
    s.flag(RED, 1.1, .65, stripe=WHITE)
    fit.rudder(g, hull, -.47 * l, .5, .7, .13, RED, BLACK)
    s.anchors()
    fit.damage(g, hull, [(1, -l * .2, .34, .32), (1, l * .15, .32, .27), (-1, -l * .12, .34, .3),
                         (-1, l * .2, .4, .3)])
    return g, None, None
