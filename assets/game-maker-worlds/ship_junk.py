"""Junk: flat bow transom with painted eyes, high stern with a tiled cabin, three battened lug sails (MIT)."""
from math import sin, pi
from mathutils import Vector
from solids import Solid, box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

TAR, OCHRE, JADE, WHITE = '#2c201c', '#d39a3a', '#2f7a6c', '#ede3c8'
TEAK, DECK, LACQUER, TILE = '#7a3b28', '#bd8d5a', '#a32f22', '#3d5a58'
SAIL, BATTEN = '#b2482c', '#5a3a26'


def lug(s, z, mast_x, foot_y, top_y, fore, aft, panels=5, rise=1.0):
    """Battened lug sail beside the mast; ``fore`` and ``aft`` are its reach along the hull."""
    height = top_y - foot_y
    x = mast_x
    battens = []
    for k in range(panels + 1):
        t = k / panels
        # The leech fans out, the head peaks up towards the stern.
        front = Vector((x, foot_y + height * .78 * t, z + fore * (1 - .16 * t)))
        reach = aft * (1.0 + .16 * sin(pi * t * .85) - .42 * max(0.0, t - .72) / .28)
        back = Vector((x, foot_y + height * .78 * t + rise * (.12 + .88 * t ** 2) + (height * .22 - rise * .12) * t * .4,
                       z - reach))
        if k == panels:
            front = Vector((x, foot_y + height * .8, z + fore * .55))
            back = Vector((x, top_y, z - aft * .52))
        battens.append((front, back))
    for k, ((a0, b0), (a1, b1)) in enumerate(zip(battens, battens[1:])):
        sail = rig.Sail(a0, b0, b1, a1, (.3, 0, 0), flat_head=False)
        colours = (tone(SAIL, 1.0), tone(SAIL, 1.09), tone(SAIL, .93))
        s.add(sail.solid(6, 2, rig.seams(colours), thickness=.045))
    for k, (a, b) in enumerate(battens):
        radius = .085 if k in (0, panels) else .055
        over = (b - a).normalized() * .18
        s.add(tube([a - over, b + over], radius, BATTEN if k < panels else rig.SPAR, sides=4))
    # Multiple sheets from the batten ends to one block.
    return battens


def junk(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 2.15), (-.4, 2.7), (-.2, 3.1), (0, 3.18), (.2, 3.0), (.34, 2.6), (.44, 1.95), (.5, 1.35)],
        keel=[(-.5, -.3), (-.42, -.95), (.3, -.95), (.42, -.6), (.5, -.15)],
        decks=[(-.5, 3.15, 3.85), (-.355, 1.85, 2.6), (-.215, .577, 1.5), (.3, 1.05, 1.8)],
        strakes=[(.26, 0, TEAK), (.4, .08, TAR), (.55, 0, TAR), (.72, 0, TEAK), (.84, .06, TAR), (1.2, 0, OCHRE),
                 (1.3, .055, TAR)],
        sheer=(.95, 1.0), bottom='#d8c7a2', boot=TAR, upper=LACQUER, cap=(TAR, .13), inside=TEAK, deck=DECK,
        rake=(-.0, .0), wall=.16, cap_band=.14, cap_paint=OCHRE,
        section=dict(bilge=.32, waterline=.96, max_y=.6, tumble=.1, fine=.1, keel_width=.5),
        stations=[-.5, -.43, -.28, -.1, .08, .22, .38, .45, .5],
        end_paint=None))
    s.add(hull.cap_rail(-.497, .497, TAR))
    deck = s.deck
    q, p, f = -.215 * l, -.355 * l, .3 * l

    s.guns(bore=.14, port=dict(w=.58, h=.5, lid=JADE, outside=TAR), muzzle=w * .575, breech=w * .26,
           carriage=LACQUER)

    # -- bow transom: painted eyes, windlass, wooden anchor --------------------
    bow = hull.end_z(1.2, stern=False)
    for y, r, paint in ((.45, .1, TAR), (1.15, .09, OCHRE), (1.95, .11, TAR)):
        s.add(hull.transom_bar(y, r, paint, stern=False, lift=.07))
    for side in (-1, 1):
        at, normal = hull.point(9.2, 1.5, side, .02)
        eye = lathe([(.56, -.05), (.56, .04), (.42, .09)], 10, [TAR, WHITE], axis='Z')
        eye.add(lathe([(.21, .06), (.21, .13), (0, .17)], 8, [TAR, TAR], axis='Z'))
        eye.scale((1.25, .85, 1))
        s.add(fit.placed(eye, at, normal))
        s.add(tube([at + Vector((0, .5, -.75)), at + Vector((0, .68, 0)), at + Vector((0, .45, .8))], .08, TAR, sides=4)
              .move((side * .04, 0, 0)))
    s.add(extrude([(-.75, 1.25), (-.4, .72), (.4, .72), (.75, 1.25), (.5, 1.75), (-.5, 1.75)], bow - .05, bow + .1,
                  LACQUER, axis='Z'))
    s.add(lathe([(.34, -.04), (.34, .06), (0, .12)], 8, [OCHRE, OCHRE], axis='Z', center=(0, 1.27, bow + .08)))
    y = hull.rail_y(.47)
    for side in (-1, 1):
        s.add(box((side * 1.05, y - .1, 10.35), (.24, 1.1, .4), TAR, bevel=.04))
    s.add(lathe([(.17, -1.2), (.24, -.9), (.24, .9), (.17, 1.2)], 8, TEAK, axis='X', center=(0, y + .22, 10.35)))
    for side in (-1, 1):
        x = 1.02
        s.add(tube([(side * x, y + .15, 10.5), (side * x, .9, bow + .42)], .035, rig.ROPE, sides=3))
        s.add(tube([(side * x, 1.3, bow + .35), (side * x, .2, bow + .5)], .09, TEAK, sides=4))
        for dz in (-.3, .3):
            s.add(tube([(side * x, .25, bow + .49), (side * x, .75, bow + .5 + dz)], .07, TAR, sides=4))

    # -- stern: broad painted transom -------------------------------------------
    stern = hull.end_z(2.0)
    rail = hull.rail_y(-.5)
    for y, r, paint in ((1.0, .1, TAR), (2.35, .1, OCHRE), (3.55, .08, JADE)):
        s.add(hull.transom_bar(y, r, paint, lift=.07))
    panel = [(-1.45, 2.65), (1.45, 2.65), (1.75, 3.55), (.9, 4.45), (0, 4.75), (-.9, 4.45), (-1.75, 3.55)]
    s.add(extrude(panel, stern - .1, stern + .12, JADE, axis='Z'))
    s.add(tube([(x, y, stern - .08) for x, y in panel + panel[:1]], .075, OCHRE, sides=4))
    for r, paint, dz in ((.72, OCHRE, -.11), (.5, LACQUER, -.15), (.2, WHITE, -.19)):
        s.add(lathe([(r, 0), (r, .05), (0, .06)], 10, paint, axis='Z', center=(0, 3.55, stern + dz)))
    for x in (-1.35, 1.35):
        z, normal = s.stern_face(1.7)
        s.add(fit.placed(fit.window(.7, .56, frame=OCHRE, depth=.1, border=.09), (x, 1.7, z), normal))
    for side in (-1, 1):
        at = (side * 1.95, rail + .35, stern + .2)
        s.add(tube([(side * 1.95, rail - .1, stern + .3), (side * 1.95, rail + 1.05, stern + .2),
                    (side * 1.95, rail + .95, stern - .35)], .06, TAR, sides=4))
        lamp = lathe([(0, -.36), (.18, -.3), (.3, -.02), (.18, .28), (0, .34)], 7, [OCHRE, fit.LAMP, fit.LAMP, OCHRE],
                     material=[0, 3, 3, 0], center=(side * 1.95, rail + .57, stern - .33))
        s.add(lamp)

    # -- cabin with an upswept tiled roof on the poop ------------------------
    za, zb = -9.45, -7.9
    floor = deck(-8.7)
    cabin_top = floor + 1.15
    s.add(box((0, (floor + cabin_top) / 2 - .03, (za + zb) / 2), (2.3, 1.2, zb - za), LACQUER))
    for x in (-.68, .68):
        s.add(fit.placed(fit.window(.56, .52, frame=OCHRE, depth=.09, border=.08), (x, floor + .66, zb), (0, 0, 1)))
    ridge = cabin_top + .75
    mid = (za + zb) / 2
    stations = [za - .4, za + .1, mid, zb - .1, zb + .4]
    lift = lambda z: .22 * (abs(z - mid) / ((zb - za) / 2 + .4)) ** 3
    for side in (-1, 1):
        rows = [(-.04, ridge), (.75, cabin_top + .28), (1.38, cabin_top + .02), (1.75, cabin_top + .18)]
        verts = [(side * x, y + lift(z), z + .003 * side) for z in stations for x, y in rows]
        faces, paints = [], []
        for i in range(len(stations) - 1):
            for k in range(len(rows) - 1):
                a = i * len(rows) + k
                faces.append((a, a + 1, a + 1 + len(rows), a + len(rows)))
                paints.append(tone(TILE, (1.0, 1.13, .9)[(i + k) % 3]))
        sheet = Solid(verts, faces, paints)
        sheet.thicken((0, -.11 - .004 * side, 0))
        s.add(sheet)
    s.add(tube([(0, ridge + .24, za - .45), (0, ridge + .02, za + .3), (0, ridge + .02, zb - .3),
                (0, ridge + .24, zb + .45)], .09, OCHRE, sides=4))

    # -- decks ----------------------------------------------------------------
    s.bulkhead(q, 1, door=(.95, 1.1), windows=(-1.6, 1.6), frame=OCHRE)
    s.ladder(-2.2, q, 1, run=1.2, width=.62)
    s.break_rail(q, 1, [(-2.55, -1.85)], height=.6, rail=LACQUER, post=OCHRE)
    s.bulkhead(p, 1, door=None, windows=(-1.3, 0, 1.3), frame=OCHRE)
    s.ladder(1.75, p, 1, run=1.0, width=.6, handrail=False)
    s.add(tube([(0, deck(-7.1) - .05, -7.1), (.0, deck(-7.1) + .95, -7.1)], .1, TEAK, sides=4))
    s.add(tube([(0, deck(-7.1) + .9, -7.1), (.75, deck(-7.1) + 1.15, -6.4)], .08, TEAK, sides=4))
    s.add(fit.grating(0, -1.9, 1.0, 1.0, deck(-1.9)))
    for x, z, r in ((-2.0, -.6, .4), (-1.3, -.5, .36), (-2.1, .25, .34), (2.0, 4.4, .38)):
        s.add(fit.barrel(x, deck(z), z, r, paint='#8b4a2d'))
    for x, z, a, size in ((-1.6, 3.6, .1, (1.1, .7, .9)), (-.7, 3.9, -.3, (.75, .6, .75)), (1.7, -.4, .4, (.9, .55, .8))):
        s.add(fit.crate(x, deck(z), z, size, angle=a))
    # A sampan on chocks, sweep oar over the quarter, rails on the poop and water jars.
    for z in (2.5, 4.7):
        s.add(box((1.55, deck(z) + .12, z), (1.0, .28, .18), TAR))
    s.add(fit.boat(3.6, 1.25, .6, hull=TEAK, trim=OCHRE).move((1.55, deck(3.6) + .2, 3.6)))
    for side in (-1, 1):
        x = hull.rail_x(-9.0) - .12
        top = hull.rail_y(-9.0 / l)
        s.add(fit.railing([(side * (hull.rail_x(z) - .1), hull.rail_y(z / l), z) for z in (-10.6, -9.4, -8.2)], .5, 6,
                          rail=OCHRE, post=LACQUER))
    y = hull.rail_y(-.42)
    x = hull.rail_x(-9.3)
    s.add(tube([(x - .9, y + .35, -8.6), (x + .2, y + .12, -9.5), (x + .75, -.1, -11.3)], .08, rig.SPAR, sides=5))
    s.add(box((x + .82, -.28, -11.5), (.08, .5, .9), rig.SPAR, rotation=None))
    s.add(box((x - .02, y + .05, -9.3), (.24, .2, .24), TAR))
    for x, z in ((2.2, -1.1), (2.3, -.4), (-2.1, 6.0), (-1.8, 6.6)):
        s.add(lathe([(.2, -.04), (.38, .28), (.34, .58), (.17, .7), (.2, .78), (0, .76)], 8,
                    [JADE, JADE, JADE, TAR, TAR], center=(x, deck(z), z)))
    s.add(fit.coil(1.4, deck(8.0), 8.0, .45), fit.coil(-1.5, deck(2.6), 2.6, .4))
    s.add(fit.grating(0, 7.4, .9, .9, deck(7.4)))

    # -- masts and battened sails ------------------------------------------------
    tops = (w * 1.8, w * 1.8 * 1.12, w * 1.8 * .91)
    zs = (-.26 * l, 0.0, .26 * l)
    specs = ((5.0, 1.0, 2.7, .7), (3.0, 2.2, 5.2, 1.5), (3.0, 1.5, 3.5, 1.1))
    for i, (z, h) in enumerate(zip(zs, tops)):
        heel = deck(z) - .06
        foot, fore, aft, rise = specs[i]
        radius = (.2, .3, .25)[i]
        s.body()
        s.add(rig.mast(z, heel, h + .05, radius, paint='#8a5636'))
        for y in (heel + .12, heel + 1.0):
            s.add(rig.band((0, y, z), radius * 1.3, .16, TAR))
        s.sail_part(i, z, h)
        battens = lug(s, z, radius + .02, foot, h - .65, fore, aft, panels=5, rise=rise)
        block = Vector((radius + .1, battens[0][1].y - .75, battens[0][1].z + .25))
        for k in (0, 2, 4):
            s.add(rig.line(battens[k][1], block, .02))
        s.body()
        s.add(rig.line(block, (1.0, deck(block.z - .5) - .02, block.z - .5), .024))
        s.add(rig.line((0, h - .2, z), (radius + .02, h - 1.4, z - aft * .3), .022))
    s.add(rig.pennant((0, tops[1] + .06, 0), 2.8, .55, OCHRE, wave=.26, steps=6, tail=.15, stripe=LACQUER))
    s.flag(LACQUER, 2.0, 1.3, stripe=OCHRE, emblem=WHITE)

    s.hatch(width=1.2, length=1.8, paint='#8a4a2c', coaming_paint=TEAK)
    fit.rudder(g, hull, -.47 * l, 1.2, 1.3, .22, TEAK, TAR)
    s.anchors(helm=deck(-7.45) + .07, helm_z=-7.45)
    fit.damage(g, hull, [(1, -l * .2, .55, .55), (1, l * .15, .46, .46), (-1, -l * .12, .5, .5),
                         (-1, l * .2, .6, .55)])
    return g, None, None
