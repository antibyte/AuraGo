"""Brig: low black hull with a white gun band, two raked square rigged masts, spanker and staysails (MIT)."""
from mathutils import Vector
from solids import box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

BLACK, WHITE, VERDIGRIS, BUFF = '#24292e', '#ece8da', '#5f9480', '#dca646'
DECK, WOOD, BLUE = '#c99d6a', '#6e4a33', '#2e4a6b'
CANVAS, CLOTH = '#f0e6c8', '#e5d6b2'


def brig(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 1.6), (-.42, 2.25), (-.25, 2.72), (-.02, 2.86), (.15, 2.72), (.28, 2.3), (.38, 1.6),
                 (.45, .85), (.5, .1)],
        keel=[(-.5, -.55), (-.4, -1.05), (.3, -1.0), (.43, -.82), (.5, -.35)],
        decks=[(-.5, 1.5, 2.25), (-.255, .577, 1.52), (.335, .95, 1.72)],
        strakes=[(.3, 0, VERDIGRIS), (.42, .06, BLACK), (.56, 0, BLACK), (.68, 0, BLACK), (1.26, 0, WHITE),
                 (1.34, .045, BLACK)],
        sheer=(.55, .35), bottom=VERDIGRIS, boot=WHITE, upper=BLACK, cap=(WOOD, .1), inside=WHITE, deck=DECK,
        rake=(1.7, .9), wall=.15, cap_band=.13, cap_paint=BUFF,
        section=dict(bilge=.55, waterline=.9, max_y=.6, tumble=.09, fine=.3),
        stations=[-.5, -.45, -.36, -.18, -.02, .14, .26, .4, .46, .5]))
    s.add(hull.cap_rail(-.497, .497, WOOD))
    s.add(hull.stem(.13, BLACK, top=.1), hull.stem(.11, BLACK, stern=True), hull.keel(.1, '#33483f'))
    deck = s.deck
    q = -.255 * l

    s.guns(bore=.14, port=dict(w=.58, h=.52, lid=BLACK, outside=BLACK), muzzle=w * .585, breech=w * .25,
           carriage=BLUE)
    for side in (-1, 1):
        for z in (-4.0 if False else 0.0, 4.6):
            s.add(fit.port(hull, z, .96, side, .46, .42, outside=BLACK, open_lid=False))

    # -- stern ---------------------------------------------------------------
    rail = hull.rail_y(-.5)
    s.stern_windows((-.86, 0, .86), 1.55, .6, .62, BUFF, arch=.08)
    for y, r, paint in ((1.02, .085, WHITE), (2.08, .075, BUFF)):
        s.add(hull.transom_bar(y, r, paint, lift=.05))
    zt, _ = s.stern_face(rail)
    s.add(fit.lantern((0, rail + .68, zt + .06), .45, stem=(0, rail - .05, zt + .1)))
    # Name board.
    z, normal = s.stern_face(.62)
    s.add(fit.placed(fit.window(1.5, .34, frame=BUFF, glass=BLUE, depth=.08, border=.07, mullion=False),
                     (0, .66, z), normal))

    # -- decks ----------------------------------------------------------------
    s.bulkhead(q, 1, door=(.66, .82), windows=(), frame=BUFF)
    s.ladder(-1.2, q, 1, run=1.05, width=.66)
    s.ladder(1.45, q, 1, run=1.05, width=.6, handrail=False)
    s.break_rail(q, 1, [(-1.55, -.85), (1.12, 1.78)], height=.6, rail=WOOD, post=WHITE)
    s.add(fit.helm_wheel(0, deck(-8.0), -8.0, .52))
    s.add(box((0, deck(-9.5) + .24, -9.5), (1.1, .5, .9), WOOD, bevel=.06))
    for x in (-.27, .27):
        s.add(box((x, deck(-9.5) + .485, -9.5), (.42, .06, .66), fit.GLASS, material=2))
    s.add(fit.coil(-1.35, deck(-7.3), -7.3, .3), fit.coil(1.4, deck(-9.0), -9.0, .26))
    s.add(fit.grating(0, -1.0, 1.0, 1.1, deck(-1.0)))
    s.add(fit.boat(3.7, 1.35, .62, hull=WHITE, trim=BLUE).move((0, deck(.9) + .26, .9)))
    for z in (0.0, 1.9):
        s.add(box((0, deck(z) + .14, z), (1.5, .34, .2), WOOD))
    s.add(fit.capstan(0, 4.6, deck(4.6), .32))
    for x, z, r in ((-1.9, .3, .28), (-1.95, 1.0, .26), (1.95, 3.4, .28)):
        s.add(fit.barrel(x, deck(z), z, r))
    s.add(fit.crate(1.8, deck(-.3), -.3, (.62, .52, .62), angle=.35))
    s.add(fit.grating(0, 6.9, .8, .8, deck(6.9)))
    s.add(lathe([(.15, -.04), (.15, .62), (.21, .66), (.21, .76), (.1, .75)], 6, fit.IRON_DARK,
                center=(.6, deck(7.8), 7.8)))
    for side in (-1, 1):
        z = 8.7
        x, y = hull.rail_x(z), hull.rail_y(z / l)
        s.add(tube([(side * (x - .5), y, z - .25), (side * (x + .5), y + .05, z + .15)], .1, BLACK, sides=4))
        ax = hull.side_x(8.9, .9) + .18
        s.add(tube([(side * (x + .42), y, z + .13), (side * ax, y - .45, z + .16)], .03, rig.ROPE, sides=3))
        s.add(fit.anchor((side * (ax + .02), y - .38, z + .16), 1.35, normal=(side, 0, .25)))

    # Hammocks stowed in netting along the waist, the mark of a man of war.
    for side in (-1, 1):
        for k in range(17):
            z = -5.0 + k * .7
            if -3.1 < z < -1.2 or 1.3 < z < 3.0:
                continue  # the shrouds come inboard here
            x, y = hull.rail_x(z) - .08, hull.rail_y(z / l)
            s.add(box((side * x, y + .2, z), (.26, .26, .6), tone(WHITE, 1.0 if k % 2 else .86), bevel=.07))
        for z in (-9.8, -7.4):
            y = hull.rail_y(z / l)
            x = hull.rail_x(z) - .1
            s.add(tube([(side * x, y - .05, z), (side * x, y + .34, z)], .06, fit.BRASS, sides=4))
            s.add(tube([(side * (x - .32), y + .34, z + .05), (side * (x + .3), y + .38, z - .02)], [.11, .06],
                       fit.IRON_DARK, sides=6))
    # Stern davits with a jolly boat.
    zt, _ = s.stern_face(rail)
    for x in (-.85, .85):
        s.add(tube([(x, rail - .34, zt + .35), (x, rail + .42, zt - .05), (x, rail + .35, zt - .75)], .07, WOOD, sides=4,
                   smooth=2))
        s.add(rig.line((x, rail + .35, zt - .7), (x, rail - .52, zt - .7), .025))
    s.add(fit.boat(2.3, .9, .42, hull=WHITE, trim=WOOD).rotate(1.5708, 'Y').move((0, rail - .72, zt - .7)))

    # -- head -----------------------------------------------------------------
    stem = hull.end_z(1.7, stern=False)
    for side in (-1, 1):
        s.add(tube([(side * (hull.side_x(9.4, 1.7) - .02), 1.7, 9.4), (side * .3, 1.42, stem + .2),
                    (side * .06, 1.85, stem + .7)], .07, BUFF, sides=4, smooth=2))
    s.add(extrude([(stem - .15, 1.15), (stem + .75, 1.75), (stem + .85, 2.25), (stem + .55, 2.2), (stem - .05, 1.75)],
                  -.09, .09, WHITE, axis='X'))
    root, tip = Vector((0, 2.05, 9.4)), Vector((0, 3.9, 14.0))
    s.add(rig.spar(root, root.lerp(tip, .66), .2, .13))
    s.add(rig.spar(root.lerp(tip, .5) + Vector((0, .16, 0)), tip, .11, .055))
    s.add(rig.band(root.lerp(tip, .57) + Vector((0, -.1, 0)), .21, .32, rig.SPAR_DARK))
    s.stay((0, .35, stem - .4), tip, .026)

    # -- rig -----------------------------------------------------------------
    tops = (w * 2.3, w * 2.3 * 1.12)
    zs = (-.13 * l, .13 * l)
    rake = .06
    joints = []
    for i, (z, h) in enumerate(zip(zs, tops)):
        heel = deck(z) - .05
        height = h - heel
        za = lambda y, z=z, heel=heel: z - rake * (y - heel)
        radius = (.24, .25)[i]
        s.body()
        s.add(rig.mast(z, heel, h, radius, tops=(.5, .76), platform=.72, rake=rake))
        low = heel + height * .5 - .32
        mid = heel + height * .76
        s.shroud_pair(za(low), low + .1, count=3, spread=1.3, lift=.24, rungs=5, channel_y=(1.3, 1.35)[i])
        s.top_shrouds(za(low + .3), low + .25, mid + .05, .72, rungs=2)
        course, topsail, gallant = heel + height * .455, heel + height * .725, heel + height * .93
        joints.append((course, topsail, gallant, za))
        m = (1.0, .95)[i]
        s.sail_part(i, z, h)
        s.square(za(course - 1.5), course, (3.1, 3.0)[i], 2.75 * m, 3.05 * m, CANVAS, radius=.12, nu=8, nv=5,
                 offset=.4, reef=3 if i else None, sheets=(hull.rail_x(z - 1.4), hull.rail_y((z - 1.4) / l) + .05, z - 1.4))
        s.square(za(topsail - 1.2), topsail, course + .36, 2.05 * m, 2.6 * m, CLOTH, radius=.09, nu=7, nv=4,
                 offset=.32, reef=2)
        s.square(za(gallant - .7), gallant, topsail + .3, 1.4 * m, 1.9 * m, CANVAS, radius=.07, nu=5, nv=3,
                 offset=.22, roach=.18)
        if i == 0:
            boom_a = Vector((0, 3.0, za(3.0) - .25))
            boom_b = Vector((0, 3.55, -12.3))
            gaff_a = Vector((0, course - .7, za(course - .7) - .25))
            gaff_b = Vector((0, course + 1.4, -9.6))
            s.add(rig.yard(boom_a, boom_b + (boom_b - boom_a) * .04, .11), rig.yard(gaff_a, gaff_b, .09))
            spanker = rig.Sail(boom_a + Vector((0, .16, -.1)), boom_b + Vector((0, .12, .25)),
                               gaff_b + Vector((0, -.12, .12)), gaff_a + Vector((0, -.12, -.1)), (.5, 0, 0),
                               flat_head=False)
            s.add(spanker.solid(7, 6, rig.seams(CLOTH, {1: .86})))
            gaff_end = gaff_b
        s.body()
    (course0, topsail0, gallant0, z0), (course1, topsail1, gallant1, z1) = joints
    # Stays and the three fore-and-aft staysails.
    s.stay((0, tops[1] - .4, z1(tops[1])), tip, .028)
    s.stay((0, topsail1, z1(topsail1)), root.lerp(tip, .7), .028)
    s.stay((0, course1 - .2, z1(course1)), root.lerp(tip, .35), .034)
    s.stay((0, tops[0] - .4, z0(tops[0])), (0, course1 - .3, z1(course1)), .026)
    s.stay((0, course0 - .2, z0(course0)), (0, deck(zs[1] - 1.0) + .1, zs[1] - .7), .032)
    top1 = Vector((0, topsail1, z1(topsail1)))
    for a, b, clew in ((root.lerp(tip, .7), top1, Vector((0, 3.7, 6.3))),
                       (tip, Vector((0, tops[1] - .4, z1(tops[1]))), Vector((0, 5.2, 8.0)))):
        jib = rig.Sail(a.lerp(b, .06), clew, a.lerp(b, .8), a.lerp(b, .8), (.42, 0, 0), flat_head=False)
        s.add(jib.solid(5, 5, rig.seams(CANVAS)))
        s.add(rig.line(clew, (hull.rail_x(7.4) - .05, hull.rail_y(7.4 / l), 7.4), .02))
    s.add(rig.pennant((0, tops[1] + .08, z1(tops[1])), 3.6, .34, BUFF, wave=.26, steps=6, tail=.1))
    s.flag(BLUE, 2.2, 1.2, z=zs[0] - rake * (tops[0] - deck(zs[0])), stripe=WHITE, emblem=BUFF)
    # The ensign at the peak of the spanker gaff.
    s.add(rig.pennant((0, gaff_end.y + .08, gaff_end.z), 1.7, 1.05, WHITE, wave=.16, steps=5, tail=.8,
                      stripe=BLUE, emblem=BUFF))

    s.hatch(width=1.2, length=1.7)
    fit.rudder(g, hull, -.47 * l, .9, 1.05, .18, VERDIGRIS, BLACK)
    s.anchors(helm=deck(-8.7) + .07, helm_z=-8.7)
    fit.damage(g, hull, [(1, -l * .2, .48, .5), (1, l * .15, .42, .42), (-1, -l * .12, .46, .46),
                         (-1, l * .2, .55, .5)])
    return g, None, None
