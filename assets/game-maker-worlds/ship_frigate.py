"""Frigate: black sides with an ochre gun stripe, quarterdeck, stern gallery, three masts (MIT)."""
from mathutils import Vector
from solids import box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

BLACK, DARK, OCHRE, GOLD = '#262b30', '#1d2125', '#d99f45', '#e3b04c'
COPPER, CREAM, OXBLOOD, DECK, WOOD = '#b06a47', '#e9ddbd', '#8d2f27', '#c99b66', '#7a5238'


def frigate(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 2.25), (-.44, 2.9), (-.32, 3.45), (-.12, 3.68), (.1, 3.68), (.24, 3.45), (.33, 2.95),
                 (.41, 2.1), (.47, 1.1), (.5, .14)],
        keel=[(-.5, -.5), (-.42, -1.0), (.36, -1.0), (.45, -.82), (.5, -.45)],
        decks=[(-.5, 2.3, 3.1), (-.25, .577, 1.66), (.245, 1.75, 2.5)],
        strakes=[(.34, 0, COPPER), (.36, .085, '#3a2a24'), (.5, 0, '#3a2a24'),
                 (.66, 0, DARK), (1.30, 0, OCHRE), (1.38, .05, DARK)],
        sheer=(.5, .42), bottom=COPPER, boot=CREAM, upper=BLACK, cap=(WOOD, .12), inside=OXBLOOD, deck=DECK,
        rake=(1.9, 1.15), wall=.17, camber=.03, cap_band=.16, cap_paint=OCHRE,
        stations=[-.5, -.45, -.37, -.18, -.02, .14, .33, .4, .45, .5]))
    s.add(hull.cap_rail(-.497, .497, WOOD))
    s.add(hull.stem(.17, DARK, top=.1), hull.stem(.14, DARK, stern=True), hull.keel(.12, '#4a332a'))
    deck = s.deck

    # -- guns, ports and chequer ---------------------------------------------------
    lids = dict(w=.62, h=.54, lid=OXBLOOD, outside=DARK, frame='#3a2d22')
    s.guns(bore=.16, port=lids, muzzle=w * .575, breech=w * .28)
    for side in (-1, 1):
        for z in (-11.4, -9.3):
            s.add(fit.port(hull, z, 1.0, side, .46, .42, outside=DARK, open_lid=False, frame=OCHRE))
        for z in (0.0, 3.6, 8.4):
            s.add(fit.port(hull, z, .98, side, .5, .46, outside=DARK, open_lid=False))

    # -- stern: two galleries, taffrail, lanterns -----------------------------
    def stern_face(y):
        z = hull.end_z(y)
        slope = (hull.end_z(y + .2) - hull.end_z(y - .2)) / .4
        return z, Vector((0, slope, -1)).normalized()

    for k, x in enumerate((-1.44, -.72, 0, .72, 1.44)):
        z, normal = stern_face(2.02)
        s.add(fit.placed(fit.window(.52, .76, frame=GOLD, arch=.1, depth=.11, border=.085, mullion=False), (x, 2.02, z), normal))
    for y, r, paint in ((1.46, .11, OCHRE), (2.63, .09, GOLD), (.95, .07, OCHRE)):
        s.add(hull.transom_bar(y, r, paint, lift=.06))
    z_top, normal = stern_face(3.1)
    top_x = hull.side_x(z_top, 3.3)
    crest = [(-top_x, -.08), (top_x, -.08), (top_x * .96, .22), (top_x * .55, .34), (.5, .6), (0, .72), (-.5, .6),
             (-top_x * .55, .34), (-top_x * .96, .22)]
    s.add(extrude([(x, y + hull.rail_y(-.5)) for x, y in crest], z_top - .02, z_top + .16, BLACK, axis='Z'))
    s.add(tube([(x, y + hull.rail_y(-.5) + .03, z_top + .06) for x, y in crest[2:]], .065, GOLD, sides=4))
    s.add(lathe([(.34, 0), (.3, .07), (0, .09)], 8, GOLD, axis='Z', center=(0, hull.rail_y(-.5) + .25, z_top - .08))
          .scale((1, 1, -1), about=(0, 0, z_top - .08)).move((0, 0, -.02)))
    rail_top = hull.rail_y(-.5)
    for x, size, lift in ((0, .55, 1.25), (-1.45, .44, .78), (1.45, .44, .78)):
        s.add(fit.lantern((x, rail_top + lift, z_top + .05), size, stem=(x, rail_top + .2, z_top + .08)))

    # Quarter galleries: bayed windows at the corners of the stern.
    for side in (-1, 1):
        za, zb = -13.85, -11.9
        xa, xb = hull.side_x(za, 2.0), hull.side_x(zb, 2.0)
        bay = [(xa - .25, za), (xa + .26, za + .14), (xb + .34, zb - .5), (xb - .2, zb + .15)]
        outline = bay if side > 0 else [(-x, z) for x, z in bay]
        s.add(extrude(outline, 1.55, 2.62, BLACK, axis='Y'))
        for low, high, grow, paint in ((1.42, 1.58, 1.06, OCHRE), (2.6, 2.78, 1.08, GOLD)):
            s.add(extrude([(x * grow, z) for x, z in outline], low, high, paint, axis='Y'))
        s.add(extrude([(x * .93, z) for x, z in outline], 2.75, 2.98, tone(BLACK, 1.2), axis='Y'))
        s.add(extrude([(x * .9, z) for x, z in outline], 1.2, 1.45, BLACK, axis='Y'))
        a, b = Vector((bay[1][0], 0, bay[1][1])), Vector((bay[2][0], 0, bay[2][1]))
        out = Vector(((b - a).z, 0, -(b - a).x)).normalized()
        if out.x < 0:
            out = -out
        for t in (.28, .72):
            p = a.lerp(b, t)
            s.add(fit.placed(fit.window(.46, .7, frame=GOLD, depth=.09, border=.08),
                             (side * p.x - side * out.x * .02, 2.08, p.z), (side * out.x, 0, out.z)))

    # -- decks ----------------------------------------------------------------
    q = -.25 * l
    f = .245 * l
    # Break of the quarterdeck: door, ladders, rail.
    s.add(fit.placed(fit.window(.85, 1.3, frame=OCHRE, glass='#3c2a20', depth=.1, border=.1), (0, deck(q + .3) + .66,
                                                                                               q + .015), (0, 0, 1)))
    for x in (-2.05, 2.05):
        s.add(fit.placed(fit.window(.66, .56, frame=OCHRE, depth=.09, border=.08), (x, deck(q + .3) + .78, q + .015),
                         (0, 0, 1)))
    for x in (-1.08, 1.08):
        s.add(fit.stairs(x, q + 1.45, q - .02, deck(q + 1.4), deck(q - .3) + .02, .82, handrail=x < 0))
    top = deck(q - .2)
    half = hull.inner_x(q - .15, top) + .04
    for a, b, n in ((-half, -1.62, 2), (-.55, .55, 2), (1.62, half, 2)):
        s.add(fit.railing([(a, top, q - .09), (b, top, q - .09)], .72, n, rail=WOOD, post=CREAM))
    top = deck(f + .25)
    half = hull.inner_x(f + .2, top) + .04
    for a, b, n in ((-half, -1.45, 2), (-.6, .6, 2), (1.45, half, 2)):
        s.add(fit.railing([(a, top, f + .1), (b, top, f + .1)], .66, n, rail=WOOD, post=CREAM))
    for x in (-1.02, 1.02):
        s.add(fit.stairs(x, f - 1.25, f + .02, deck(f - 1.25), deck(f + .3) + .02, .72, handrail=False))
    s.add(fit.placed(fit.window(.7, .9, frame=OCHRE, glass='#3c2a20', depth=.09, border=.09), (0, deck(f - .3) + .48,
                                                                                              f - .015), (0, 0, -1)))
    # Quarterdeck: wheel, binnacle, skylight, capstan.
    s.add(fit.helm_wheel(0, deck(-10.0), -10.0, .62))
    s.add(box((0, deck(-9.2) + .3, -9.2), (.6, .66, .5), '#8a5d3b', bevel=.08))
    s.add(box((0, deck(-12.4) + .2, -12.4), (1.5, .46, 1.35), '#8a5d3b', bevel=.06))
    for x in (-.36, .36):
        s.add(box((x, deck(-12.4) + .44, -12.4), (.58, .07, 1.1), fit.GLASS, material=2))
    # Waist: grating, boat on skids, capstan, shot racks.
    s.add(fit.grating(0, -2.0, 1.2, 1.3, deck(-2.0)))
    for z in (2.0, 4.6):
        s.add(box((0, 1.72, z), (hull.rail_x(z) * 2 - .1, .16, .2), '#5d3f2b', bevel=.02))
        for x in (-1.6, 1.6):
            s.add(box((x, (deck(z) + 1.7) / 2, z), (.16, 1.72 - deck(z), .16), '#5d3f2b'))
    s.add(fit.boat(4.6, 1.55, .72, hull=CREAM, trim=OXBLOOD).move((0, 1.78, 3.35)))
    s.add(fit.coaming(0, 3.4, 1.5, 2.0, deck(3.4), .16))
    for x, z in ((-2.3, -.6), (2.3, 4.6)):
        s.add(fit.barrel(x, deck(z), z, .3))
    s.add(fit.capstan(0, 6.4, deck(6.4), .34))
    # Forecastle: bell, capstan, cables, chimney of the galley.
    for x in (-.42, .42):
        s.add(tube([(x, deck(8.2) - .05, 8.2), (x, deck(8.2) + .9, 8.2)], .07, WOOD, sides=4))
    s.add(box((0, deck(8.2) + .94, 8.2), (1.05, .12, .16), WOOD))
    s.add(lathe([(.23, 0), (.17, .08), (.13, .28), (0, .34)], 8, fit.BRASS, center=(0, deck(8.2) + .56, 8.2),
                material=1))
    s.add(lathe([(.17, -.04), (.17, .62), (.23, .66), (.23, .76), (.12, .75)], 8, fit.IRON_DARK,
                center=(.85, deck(9.3), 9.3)))
    s.add(fit.grating(-.4, 10.4, 1.0, 1.0, deck(10.4)))
    s.add(fit.coil(1.0, deck(10.7), 10.7, .4))
    # Catheads with anchors.
    for side in (-1, 1):
        z = 11.7
        x = hull.rail_x(z)
        y = hull.rail_y(z / l) + .04
        s.add(tube([(side * (x - .7), y, z - .35), (side * (x + .62), y + .06, z + .2)], .13, DARK, sides=4))
        ax = hull.side_x(11.9, .8) + .2
        s.add(tube([(side * (x + .55), y, z + .18), (side * ax, y - .55, z + .2)], .035, rig.ROPE, sides=3))
        s.add(fit.anchor((side * (ax + .02), y - .45, z + .2), 1.75, normal=(side, 0, .22)))

    # -- head: rails, figure, bowsprit ----------------------------------------
    stem_z = hull.end_z(2.0, stern=False)
    for side in (-1, 1):
        for y0, y1, r in ((2.12, 2.55, .09),):
            z0 = 12.3
            x0 = hull.side_x(z0, y0)
            path = [(side * (x0 - .02), y0, z0), (side * (x0 * .62 + .16), y0 - .28, 13.9),
                    (side * .2, y1 - .18, stem_z + .55), (side * .08, y1 + .2, stem_z + .95)]
            s.add(tube(path, r, OCHRE if r > .075 else CREAM, sides=4, smooth=2))
    s.add(extrude([(stem_z - .2, 1.2), (stem_z + .5, 1.55), (stem_z + 1.15, 2.2), (stem_z + 1.25, 2.75),
                   (stem_z + .95, 2.85), (stem_z + .9, 2.45), (stem_z + .55, 2.1), (stem_z - .05, 2.05)], -.11, .11,
                  GOLD, axis='X'))
    s.add(lathe([(0, -.2), (.17, -.1), (.2, .08), (.1, .22), (0, .25)], 8, GOLD, center=(0, 2.95, stem_z + 1.05)))
    root, tip = Vector((0, 2.35, 12.6)), Vector((0, 4.75, 18.55))
    s.add(rig.spar(root, root.lerp(tip, .66), .26, .17))
    s.add(rig.spar(root.lerp(tip, .52) + Vector((0, .2, 0)), tip, .14, .07))
    s.add(rig.band(root.lerp(tip, .58) + Vector((0, -.12, 0)), .27, .42, rig.SPAR_DARK))
    s.stay((0, .5, stem_z - .45), tip, .03)

    # -- masts and sails --------------------------------------------------------
    tops = (w * 2.3, w * 2.3 * 1.12, w * 2.3 * .91)
    zs = (-.26 * l, 0.0, .26 * l)
    canvas, cloth = '#f1e7cb', '#e6d9b8'
    for i, (z, h) in enumerate(zip(zs, tops)):
        heel = deck(z) - .05
        s.body()
        s.add(rig.mast(z, heel, h, (.27, .34, .31)[i], tops=(.5, .76), platform=(.82, 1.02, .92)[i]))
        low = heel + (h - heel) * .5 - (.36, .42, .39)[i]
        mid = heel + (h - heel) * .76
        head = h - .55
        s.shroud_pair(z, low + .1, count=3, spread=1.7, lift=.3, rungs=4, channel_y=(2.55, 1.32, 1.45)[i])
        s.top_shrouds(z, low + .2, mid + .1, (.82, 1.02, .92)[i], rungs=0)
    main_top = heel_main = None
    m = (.8, 1.0, .9)
    levels = []
    for i, (z, h) in enumerate(zip(zs, tops)):
        heel = deck(z) - .05
        height = h - heel
        course = heel + height * (.455, .455, .455)[i]
        topsail = heel + height * .725
        gallant = heel + height * .925
        levels.append((course, topsail, gallant))
        s.sail_part(i, z, h)
        lee = (w * .5 + .5) * m[i]
        if i:
            foot = (3.5, 3.55)[i - 1]
            s.square(z, course, foot, 3.55 * m[i], 3.95 * m[i], canvas, radius=.15, nu=5, nv=4, offset=.42,
                     sheets=(hull.rail_x(z - 1.6), hull.rail_y((z - 1.6) / l) + .05, z - 1.6))
        else:
            s.add(rig.yard((-3.0, course, z + .36), (3.0, course, z + .36), .12))
        s.square(z, topsail, course + .42, 2.65 * m[i], 3.35 * m[i], cloth, radius=.11, nu=5, nv=3, offset=.36,
                 reef=1 if i == 1 else None)
        s.square(z, gallant, topsail + .34, 1.85 * m[i], 2.45 * m[i], canvas, radius=.085, nu=4, nv=3, offset=.24,
                 roach=.2)
        if i == 0:
            # Spanker: gaff sail aft of the mizzen with its boom over the taffrail.
            boom_a, boom_b = Vector((0, 4.45, z - .3)), Vector((0, 5.0, -15.3))
            gaff_a, gaff_b = Vector((0, course - .9, z - .3)), Vector((0, course + 1.5, -12.6))
            s.add(rig.yard(boom_a, boom_b + (boom_b - boom_a) * .04, .13), rig.yard(gaff_a, gaff_b, .11))
            spanker = rig.Sail(boom_a + Vector((0, .2, -.15)), boom_b + Vector((0, .14, .25)),
                               gaff_b + Vector((0, -.14, .12)), gaff_a + Vector((0, -.14, -.12)), (.55, 0, 0),
                               flat_head=False)
            s.add(spanker.solid(5, 4, rig.seams(cloth)))
        s.body()
    # Stays run down and forward.
    bow_a, bow_b = root.lerp(tip, .62), tip
    for i in range(2):
        z, fore = zs[i], zs[i + 1]
        s.stay((0, tops[i] - .4, z), (0, levels[i + 1][0] - .4, fore), .03)
        s.stay((0, levels[i][0] - .2, z), (0, deck(fore - 1.2) + .1 if i == 0 else 2.0, fore - .6), .034)
    s.stay((0, tops[2] - .4, zs[2]), tip, .03)
    s.stay((0, levels[2][1] - .2, zs[2]), root.lerp(tip, .72), .03)
    s.stay((0, tops[1] - .5, 0), (0, levels[2][1], zs[2]), .025)
    # Jibs on their stays.
    fore_low, fore_top = levels[2][1] - .2, tops[2] - .4
    for a, b, foot_share, size in ((root.lerp(tip, .72), Vector((0, fore_low, zs[2])), .1, .86),
                                   (tip, Vector((0, fore_top, zs[2])), .08, .66)):
        tack = a.lerp(b, .05)
        head = a.lerp(b, size)
        clew = Vector((0, max(3.9, tack.y - .5) + (.0 if a != tip else 1.5), zs[2] + (3.0 if a != tip else 4.2)))
        jib = rig.Sail(tack, clew, head, head, (.5, 0, 0), flat_head=False)
        s.add(jib.solid(4, 4, rig.seams(canvas)))
        s.add(rig.line(clew, (hull.rail_x(10.0) - .05, hull.rail_y(10.0 / l), 10.0), .022))
    # Long masthead pennant and ensign.
    s.add(rig.pennant((0, tops[1] + .1, 0), 4.6, .42, OXBLOOD, wave=.3, steps=9, tail=.1))
    s.flag(CREAM, 2.9, 1.55, stripe=OXBLOOD)

    s.hatch(width=1.45, length=2.0)
    rudder_top = 1.0
    fit.rudder(g, hull, -.47 * l, rudder_top, 1.35, .22, COPPER, DARK)
    helm_y = deck(-10.9) + .07
    s.anchors(helm=helm_y, helm_z=-10.9)
    fit.damage(g, hull, [(1, -l * .2, .5, .62), (1, l * .15, .42, .5), (-1, -l * .12, .46, .55),
                         (-1, l * .2, .55, .6)])
    return g, None, None
