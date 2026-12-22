"""Galleon: beakhead, towering gilded sterncastle with galleries and lanterns, lateen mizzen (MIT)."""
from mathutils import Vector
from solids import box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

OAK, TAR, RED, GOLD = '#6b3a28', '#2b1d18', '#9c2f27', '#e8b446'
CREAM, DECK, WOOD, TEAL = '#ecdcb4', '#c69560', '#7c5034', '#24504e'
CANVAS = '#efe2bf'


def galleon(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 2.55), (-.43, 3.2), (-.3, 3.85), (-.1, 4.2), (.1, 4.2), (.22, 3.95), (.32, 3.35),
                 (.39, 2.45), (.43, 1.45), (.47, .75), (.5, .2)],
        keel=[(-.5, -.45), (-.42, -1.0), (.34, -1.0), (.43, -.85), (.5, -.3)],
        decks=[(-.5, 4.3, 5.05), (-.355, 2.55, 3.45), (-.205, .577, 1.72), (.245, 2.0, 2.85), (.395, 1.25, 1.55)],
        strakes=[(.3, 0, OAK), (.45, .09, TAR), (.62, 0, TAR), (1.28, 0, OAK), (1.42, .08, TAR)],
        sheer=(.55, .65), bottom='#d8c59a', boot=TAR, upper=RED, cap=(WOOD, .14), inside=RED, deck=DECK,
        rake=(1.5, 1.2), wall=.2, cap_band=.2, cap_paint=GOLD,
        section=dict(max_y=.45, tumble=.25, tumble_height=4.0, bilge=.36),
        stations=[-.5, -.44, -.28, -.08, .12, .33, .44, .5]))
    s.add(hull.cap_rail(-.497, .497, WOOD))
    s.add(hull.stem(.19, TAR), hull.stem(.16, TAR, stern=True), hull.keel(.13, '#4a332a'))
    deck = s.deck
    q, p, f, b = -.205 * l, -.355 * l, .245 * l, .395 * l

    s.guns(bore=.17, port=dict(w=.66, h=.56, lid=RED, outside=TAR), muzzle=w * .58, breech=w * .28)
    for side in (-1, 1):
        for z, y in ((-11.0, 1.05), (-8.4, 1.0), (9.8, 1.02)):
            s.add(fit.port(hull, z, y, side, .46, .44, outside=TAR, open_lid=False))

    # Castle decoration: a gold moulding and a chain of diamonds on the red works.
    s.add(hull.line(-.49, -.215, lambda u: 2.15 + hull.sheer(u), .085, GOLD, steps=5))
    s.add(hull.line(.26, .39, lambda u: 2.0 + hull.sheer(u), .08, GOLD, steps=3))
    for side in (-1, 1):
        for z in (-12.4, -10.4, -8.4, 8.9, 11.0):
            y = 2.62 + hull.sheer(z / l) if z < 0 else 2.38 + hull.sheer(z / l)
            at, normal = hull.point(z, y, side, .0)
            diamond = extrude([(0, -.34), (.3, 0), (0, .34), (-.3, 0)], -.05, .05, GOLD if int(z * 3) % 2 else CREAM,
                              axis='Z')
            s.add(fit.placed(diamond, at, normal))

    # -- stern ----------------------------------------------------------------
    rail = hull.rail_y(-.5)
    s.stern_windows((-1.56, -.52, .52, 1.56), 2.45, .78, 1.0, GOLD, arch=.18, border=.1)
    s.stern_windows((-1.25, -.42, .42, 1.25), 4.5, .62, .8, GOLD, arch=.16)
    for y, r, paint in ((1.55, .13, GOLD), (3.3, .1, CREAM), (5.12, .1, GOLD), (.75, .08, RED)):
        s.add(hull.transom_bar(y, r, paint, lift=.08))
    # Balcony walk with balusters below the upper windows.
    z, _ = s.stern_face(3.45)
    half = hull.side_x(z + .1, 3.45) + .12
    s.add(box((0, 3.43, z - .26), (half * 2, .17, .86), WOOD, bevel=.04))
    s.add(fit.railing([(-half + .1, 3.5, z + .1), (-half + .1, 3.5, z - .6), (half - .1, 3.5, z - .6),
                       (half - .1, 3.5, z + .1)], .52, 8, rail=GOLD, post=CREAM, radius=.06))
    for x in (-half * .66, 0, half * .66):
        s.add(extrude([(z + .2, 2.95), (z - .62, 3.4), (z + .2, 3.4)], x - .09, x + .09, GOLD, axis='X'))
    # Arched taffrail with carved crest.
    zt, _ = s.stern_face(rail)
    top = hull.side_x(zt + .1, rail - .05)
    crest = [(-top, -.1), (top, -.1), (top * .98, .35), (top * .62, .5), (top * .42, 1.0), (0, 1.28), (-top * .42, 1.0),
             (-top * .62, .5), (-top * .98, .35)]
    s.add(extrude([(x, y + rail) for x, y in crest], zt - .06, zt + .2, RED, axis='Z'))
    s.add(tube([(x, y + rail + .03, zt + .02) for x, y in crest[2:]], .09, GOLD, sides=4))
    s.add(lathe([(.46, -.05), (.4, .06), (.2, .02), (0, .14)], 8, [GOLD, GOLD, RED], axis='Z',
                center=(0, rail + .55, zt - .06)).scale((1, 1, -1), about=(0, 0, zt - .06)))
    for x, size, lift in ((0, .82, 2.0), (-top * .8, .62, 1.05), (top * .8, .62, 1.05)):
        s.add(fit.lantern((x, rail + lift, zt), size, stem=(x, rail + .1, zt + .08)))
    for side in (-1, 1):
        s.quarter_gallery(side, -15.0, -12.2, 2.15, 3.2, .6, RED, GOLD, TEAL, GOLD, windows=2)

    # -- decks ----------------------------------------------------------------
    s.bulkhead(q, 1, door=(.9, 1.35), windows=(-2.3, -1.5, 1.5, 2.3), frame=GOLD)
    s.ladder(-2.55, q, 1, width=.76)
    s.break_rail(q, 1, [(-2.98, -2.12)], rail=GOLD, post=CREAM)
    s.bulkhead(p, 1, door=(.8, 1.2), windows=(-1.3, 1.3), frame=GOLD)
    s.ladder(1.9, p, 1, run=1.25, width=.7)
    s.break_rail(p, 1, [(1.48, 2.32)], rail=GOLD, post=CREAM)
    s.bulkhead(f, -1, door=(.8, 1.0), windows=(-1.8, 1.8), frame=GOLD)
    s.ladder(-1.05, f, -1, run=1.3, width=.72, handrail=False)
    s.break_rail(f, -1, [(-1.5, -.6)], height=.66, rail=GOLD, post=CREAM)
    s.add(fit.helm_wheel(0, deck(-9.6), -9.6, .62))
    s.add(box((0, deck(-13.3) + .28, -13.3), (1.3, .6, 1.0), WOOD, bevel=.08))
    s.add(fit.barrel(-1.6, deck(-14.2), -14.2, .3))
    s.add(fit.grating(0, -2.2, 1.3, 1.4, deck(-2.2)))
    s.add(fit.coaming(-.4, 2.9, 1.7, 2.2, deck(2.9), .2))
    s.add(fit.boat(4.2, 1.5, .7, hull=WOOD, trim=CREAM).rotate(.0, 'Y').move((-.4, deck(2.9) + .2, 2.9)))
    s.add(fit.capstan(0, 5.6, deck(5.6), .38))
    for x, z in ((2.35, 2.4), (-2.75, -1.0)):
        s.add(fit.barrel(x, deck(z), z, .32))

    # -- beakhead: grated platform, headrails and gilded figure ---------------
    stem = hull.end_z(1.5, stern=False)
    for side in (-1, 1):
        for y0, drop, paint, r in ((2.15, .55, GOLD, .11),):
            x0 = hull.side_x(12.4, y0 + .3)
            s.add(tube([(side * x0, y0 + .3, 12.4), (side * 1.35, y0 - drop, 14.4), (side * .38, y0 - drop * .5, stem + .55),
                        (side * .1, y0 + .25, stem + 1.3)], r, paint, sides=4, smooth=2))
    s.add(extrude([(stem - .25, .55), (stem + .7, 1.0), (stem + 1.75, 1.55), (stem + 1.8, 1.9), (stem - .1, 1.6)],
                  -.14, .14, OAK, axis='X'))
    s.add(extrude([(stem + 1.1, 1.55), (stem + 1.85, 1.6), (stem + 2.05, 2.3), (stem + 2.3, 2.55), (stem + 2.0, 2.95),
                   (stem + 1.75, 2.55), (stem + 1.5, 2.3)], -.16, .16, GOLD, axis='X'))
    s.add(lathe([(0, -.22), (.2, -.1), (.22, .08), (.1, .24), (0, .27)], 8, GOLD, center=(0, 3.02, stem + 1.98)))
    # Cathead anchors.
    for side in (-1, 1):
        z = 11.7
        x, y = hull.rail_x(z), hull.rail_y(z / l)
        s.add(tube([(side * (x - .6), y, z - .3), (side * (x + .75), y + .08, z + .25)], .15, TAR, sides=4))
        ax = hull.side_x(11.9, .9) + .24
        s.add(tube([(side * (x + .68), y + .05, z + .22), (side * ax, y - .7, z + .25)], .04, rig.ROPE, sides=3))
        s.add(fit.anchor((side * (ax + .03), y - .6, z + .25), 2.0, normal=(side, 0, .25)))

    # Bowsprit with spritsail.
    root, tip = Vector((0, 2.7, 12.2)), Vector((0, 6.2, 19.5))
    s.add(rig.spar(root, tip, .29, .1))
    s.add(rig.band(root.lerp(tip, .66) + Vector((0, -.2, 0)), .24, .4, rig.SPAR_DARK))
    sprit = root.lerp(tip, .72) + Vector((0, -.22, .05))
    s.add(rig.yard((-2.7, sprit.y, sprit.z), (2.7, sprit.y, sprit.z), .1))
    sail = rig.Sail((-2.25, sprit.y - 2.0, sprit.z + .1), (2.25, sprit.y - 2.0, sprit.z + .1),
                    (2.4, sprit.y - .08, sprit.z + .12), (-2.4, sprit.y - .08, sprit.z + .12), (0, 0, .5),
                    roach=(0, .25, 0))
    s.add(sail.solid(4, 3, rig.seams(CANVAS)))
    for side in (-1, 1):
        s.add(rig.line((side * 2.2, sprit.y - 1.98, sprit.z + .1), (side * hull.rail_x(11.0), hull.rail_y(11.0 / l), 11.0),
                       .025))
    s.stay((0, 1.0, stem + .3), tip, .032)

    # -- masts, square sails with red saltires, lateen ------------------------
    tops = (w * 2.3, w * 2.3 * 1.12, w * 2.3 * .91)
    zs = (-.26 * l, 0.0, .26 * l)

    def saltire(nu, nv):
        def outer(rows):
            def paint(i, j):
                # A broad cross: the middle cloth and one high bar.
                if (i == nu // 2 and 0 < j < nv) or (j == nv - 2 and 0 < i < nu - 1):
                    return tone(RED, 1.0 if i % 2 else .95)
                return tone(CANVAS, 1.0 if i % 2 else .945)
            return paint
        return outer

    for i, (z, h) in enumerate(zip(zs, tops)):
        heel = deck(z) - .06
        radius = (.29, .38, .34)[i]
        s.body()
        s.add(rig.mast(z, heel, h, radius, tops=(.56,) if i != 1 else (.52, .8), platform=(.85, 1.15, 1.0)[i]))
        # Galleon tops are round tubs.
        joint = heel + (h - heel) * ((.56, .52, .56)[i])
        r = (.85, 1.15, 1.0)[i]
        s.add(lathe([(r * .82, 0), (r, .1), (r * 1.14, .62), (r * 1.02, .62), (r * .9, .14)], 8,
                    [GOLD, RED, GOLD, tone(RED, .7), WOOD], center=(0, joint - .52, z), closed=True))
        s.shroud_pair(z, joint - .5, count=3, spread=1.8, lift=.32, rungs=4, channel_y=(3.1, 1.45, 1.75)[i])
    s.body()
    heel = deck(zs[1])
    # Main mast: course, topsail, topgallant.
    for i, levels in ((1, (((10.2, 4.3), 3.9, 4.45), ((15.3, 10.9), 2.9, 3.8), ((19.1, 15.9), 1.9, 2.65))),
                      (2, (((9.0, 4.4), 3.3, 3.85), ((14.5, 9.7), 2.3, 3.2)))):
        z, h = zs[i], tops[i]
        s.sail_part(i, z, h)
        for k, ((yard_y, foot_y), head, foot) in enumerate(levels):
            nu, nv = ((7, 5), (5, 3), (4, 3))[k]
            paint = saltire(nu, nv) if k == 0 else CANVAS
            sheets = None
            if k == 0:
                at = z - 1.8
                sheets = (hull.rail_x(at), hull.rail_y(at / l) + .05, at)
            s.square(z, yard_y, foot_y, head, foot, paint, radius=(.16, .12, .09)[k], nu=nu, nv=nv,
                     offset=(.46, .36, .25)[k], sheets=sheets, reef=3 if k == 1 and i == 1 else None)
        s.body()
    # Lateen mizzen.
    z, h = zs[0], tops[0]
    s.sail_part(0, z, h)
    low, high = Vector((.42, 5.7, z + 4.4)), Vector((.42, 16.6, z - 6.2))
    s.add(rig.yard(low, high, .15))
    clew = Vector((.35, 5.9, z - 6.0))
    lateen = rig.Sail(low.lerp(high, .04), clew, high.lerp(low, .03), high.lerp(low, .03), (1.0, 0, 0),
                      flat_head=False)

    def lateen_paint(i, j):
        return tone(RED if j == 1 else CANVAS, 1.0 if i % 2 else .945)

    s.add(lateen.solid(5, 5, lateen_paint))
    s.body()
    s.add(rig.line(clew, (1.6, hull.deck_at(-14.6) + .8, -14.6), .028))
    # Stays.
    s.stay((0, tops[0] - .4, zs[0]), (0, 9.8, zs[1]), .032)
    s.stay((0, 9.2, zs[0]), (0, deck(-2) + .1, -1.4), .034)
    s.stay((0, tops[1] - .4, zs[1]), (0, 14.3, zs[2]), .032)
    s.stay((0, joint_y(s, zs[1], tops[1]), zs[1]), (0, deck(zs[2] - 1.0) + .1, zs[2] - .6), .04)
    s.stay((0, tops[2] - .4, zs[2]), tip, .032)
    s.stay((0, 8.6, zs[2]), root.lerp(tip, .55), .036)
    # Pennants and ensigns.
    for height, z, length, paint, stripe in ((tops[1], 0.0, 5.2, RED, GOLD),):
        s.add(rig.pennant((0, height + .1, z), length, .65, paint, wave=.34, steps=7, tail=.12, stripe=stripe))
    s.flag(RED, 3.2, 1.8, stripe=GOLD, emblem=CREAM)

    s.hatch(width=1.5, length=2.1)
    fit.rudder(g, hull, -.47 * l, 1.25, 1.5, .26, OAK, TAR)
    s.anchors(helm=deck(-10.3) + .07, helm_z=-10.3)
    fit.damage(g, hull, [(1, -l * .2, .5, .68), (1, l * .15, .42, .55), (-1, -l * .12, .46, .6),
                         (-1, l * .2, .55, .65)])
    return g, None, None


def joint_y(s, z, height):
    heel = s.deck(z)
    return heel + (height - heel) * .52 - .6
