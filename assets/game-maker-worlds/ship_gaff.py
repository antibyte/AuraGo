"""Gaff rigged craft: pilot cutter, Bermuda sloop and topsail schooner (MIT)."""
from mathutils import Vector
from solids import box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit


def gaff_sail(s, mast, radius, tack_y, throat_y, boom_end, peak, paint, belly=.45, nu=6, nv=5, boom_r=.1):
    """Boom, gaff and the four cornered sail between them; ``mast(y)`` is the mast z."""
    z_tack, z_throat = mast(tack_y) - radius - .06, mast(throat_y) - radius - .06
    boom_a, boom_b = Vector((0, tack_y - .16, z_tack + .06)), Vector((0, boom_end[0], boom_end[1]))
    gaff_a, gaff_b = Vector((0, throat_y + .08, z_throat + .06)), Vector((0, peak[0], peak[1]))
    s.add(rig.yard(boom_a, boom_b + (boom_b - boom_a) * .05, boom_r))
    s.add(rig.yard(gaff_a, gaff_b + (gaff_b - gaff_a) * .06, boom_r * .85))
    sail = rig.Sail((0, tack_y, z_tack - .02), boom_b + Vector((0, .14, .14)), gaff_b + Vector((0, -.14, .1)),
                    (0, throat_y - .04, z_throat - .02), (belly, 0, 0), flat_head=False)
    s.add(sail.solid(nu, nv, paint))
    return sail, boom_b, gaff_b


def triangle_sail(s, tack, head, clew, paint, belly=.35, n=5):
    tack, head, clew = Vector(tack), Vector(head), Vector(clew)
    sail = rig.Sail(tack, clew, head, head, (belly, 0, 0), flat_head=False)
    s.add(sail.solid(n, n, paint))
    return sail


def skylight(s, x, z, w, length, deck, paint):
    s.add(box((x, deck + .14, z), (w, .34, length), paint, bevel=.04))
    for side in (-1, 1):
        s.add(box((x + side * w * .23, deck + .32, z), (w * .36, .05, length * .8), fit.GLASS, material=2))


def tiller(s, hull, y, aft, fore, paint):
    """Tiller from the rudder head over the taffrail."""
    s.g.part = 'rudder'
    s.add(tube([(0, y - .45, aft - .02), (0, y, aft + .12), (0, y - .08, fore)], .065, paint, sides=5))
    s.body()


def cutter(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    black, white, red, wood = '#283038', '#ece6d4', '#a4432f', '#7c5234'
    tan, deck_paint = '#a4502f', '#c79b68'
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 1.1), (-.4, 1.45), (-.22, 1.72), (0, 1.8), (.18, 1.68), (.32, 1.3), (.43, .72), (.5, .08)],
        keel=[(-.5, -.3), (-.4, -.9), (.2, -1.02), (.42, -.95), (.5, -.75)],
        decks=[(-.5, .577, 1.08)],
        strakes=[(.26, 0, black), (.38, .045, black), (.62, 0, black), (.72, 0, white)],
        sheer=(.42, .14), bottom=red, boot=white, upper=black, cap=(wood, .075), inside='#d9cba6', deck=deck_paint,
        rake=(.25, .85), wall=.11, camber=.035, cap_band=.1, cap_paint=black, end_drop=.2,
        section=dict(bilge=.55, waterline=.9, max_y=.45, tumble=.06, fine=.3, keel_width=.05),
        stations=[-.5, -.44, -.34, -.2, -.05, .1, .24, .34, .42, .47, .5]))
    s.add(hull.cap_rail(-.495, .495, wood))
    s.add(hull.stem(.09, black, top=.12), hull.stem(.08, black, stern=True), hull.keel(.11, '#5c2b22'))
    deck = s.deck

    top = w * 2.3
    heel = deck(0) - .05
    za = lambda y: -.012 * (y - heel)
    s.add(rig.mast(0, heel, top, .17, tops=(.69,), rake=.012))
    s.add(rig.band((0, heel + .05, 0), .26, .2, rig.SPAR_DARK))
    s.shroud_pair(za(5.2), 5.35, count=3, spread=.8, lift=.16, rungs=6, channel_y=.8, radius=.022)
    s.sail_part(0, 0, top)
    main, boom_end, peak = gaff_sail(s, za, .17, 1.72, 4.9, (1.95, -5.45), (6.3, -3.05), rig.seams(tan, {1: .84}),
                                     belly=.5, nu=7, nv=6)
    s.add(main.reef_points(1 / 6, 6, .2))
    s.add(main.bolt_rope(.02, edges=('right', 'foot'), steps=4))
    # Jackyard topsail filling the space above the gaff.
    triangle_sail(s, (0, 5.08, za(5.1) - .25), (0, top - .95, za(top - .95) - .14), peak + Vector((0, .14, .02)),
                  rig.seams(tone(tan, 1.14)), belly=.22, n=4)
    s.body()
    s.add(rig.line(boom_end, (0, hull.rail_y(-.46) - .06, -4.55), .024))
    s.add(rig.line(peak, (0, 5.5, za(5.5)), .014),
          rig.line(boom_end + Vector((.05, .1, 0)), (.05, top - .5, za(top)), .014))
    # Long running bowsprit with staysail and jib.
    stem = hull.end_z(1.0, stern=False)
    root, tip = Vector((.14, 1.12, 3.55)), Vector((.14, 1.62, 6.45))
    s.add(rig.spar(root, tip, .11, .06))
    for z in (3.7, 4.5):
        s.add(box((.14, deck(z) + .26, z), (.3, .52 if z < 4 else .7, .14), wood))
    s.add(rig.line((0, .28, stem - .1), tip, .018))
    head = Vector((0, 5.25, za(5.25) + .2))
    triangle_sail(s, (0, 1.42, stem - .1), head.lerp(Vector((0, 1.42, stem - .1)), .05), (.12, 1.62, 1.0),
                  rig.seams(tone(tan, .86)), belly=.14)
    s.add(rig.line(head, (0, 1.3, stem - .05), .018))
    mast_head = Vector((0, top - .45, za(top) + .1))
    triangle_sail(s, tip + Vector((-.1, .08, -.05)), mast_head.lerp(tip, .08), (.36, 2.45, 2.0),
                  rig.seams(tone(tan, 1.2)), belly=.55)
    s.add(rig.line(mast_head, tip, .016))
    for side in (-1, 1):
        s.add(rig.line(tip + Vector((0, 0, -.12)), (side * (hull.rail_x(3.6) - .03), hull.rail_y(.36), 3.6), .014))
    s.add(rig.line((.1, 1.62, 1.0), (hull.rail_x(-.4) - .05, hull.rail_y(-.04), -.4), .016, '#b59a6b'))

    # -- deck -----------------------------------------------------------------
    skylight(s, 0, -2.45, .9, .8, deck(-2.45), wood)
    tiller(s, hull, 1.5, hull.end_z(1.2) - .02, -3.35, wood)
    # Punt turned over on the foredeck, pilot style.
    punt = fit.boat(2.2, .95, .42, hull=white, trim=wood, cover=white)
    punt.scale((1, -1, 1)).move((-.95, deck(1.6) + .47, 1.55))
    s.add(punt.recalc())
    s.add(box((0, deck(3.0) + .14, 3.0), (.9, .32, .18), wood, bevel=.03))
    s.add(lathe([(.1, -.55), (.15, -.42), (.15, .42), (.1, .55)], 8, '#9c6b42', axis='X', center=(0, deck(3.0) + .34, 3.0)))
    s.add(fit.barrel(1.1, deck(-.7), -.7, .2), fit.barrel(1.15, deck(-.25), -.25, .19))
    s.add(fit.coil(-1.05, deck(-3.3), -3.3, .24), fit.coil(.9, deck(2.0), 2.0, .24))
    s.add(fit.crate(-1.1, deck(-1.5), -1.5, (.55, .42, .55), angle=.25))
    s.add(fit.coaming(.75, 1.0, .5, .5, deck(1.0), .14))
    # Cowl vent and navigation lamps.
    s.add(fit.cowl((-.7, deck(.9), .9), .5, .09, paint=white, mouth=red))
    for side, lamp_colour in ((-1, '#c8382c'), (1, '#2ea45c')):
        z = 2.4
        x = hull.rail_x(z) - .08
        y = hull.rail_y(z / l)
        s.add(box((side * x, y + .11, z), (.14, .24, .28), black))
        s.add(box((side * (x + .06), y + .12, z), (.06, .14, .18), lamp_colour, material=3))
    ax = hull.side_x(3.9, .8) + .1
    s.add(fit.anchor((ax, hull.rail_y(.39) + .02, 3.9), .85, normal=(1, 0, .4)))
    zt = hull.end_z(.66)
    s.add(fit.placed(fit.window(.9, .24, frame='#d8a84a', glass='#2e4a6b', depth=.07, border=.05, mullion=False),
                     (0, .68, zt), (0, -.5, -1)))

    s.hatch(width=.75, length=.85, coaming_paint=wood)
    s.flag(white, 1.25, .7, stripe=red, emblem=black)
    fit.rudder(g, hull, -.47 * l, .62, .85, .12, red, black)
    s.anchors()
    fit.damage(g, hull, [(1, -2.2, .34, .32), (1, 1.4, .3, .27), (-1, -1.1, .34, .3), (-1, 2.0, .4, .3)])
    return g, None, None


def sloop(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    ox, cream, gold, wood = '#8c3229', '#ecdfb8', '#d7a13f', '#70482e'
    canvas, dark, deck_paint = '#f3ecd6', '#2e2420', '#c99a66'
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 1.45), (-.42, 1.75), (-.24, 2.05), (0, 2.12), (.17, 1.98), (.3, 1.58), (.41, .92), (.5, .09)],
        keel=[(-.5, -.45), (-.4, -.92), (.25, -.96), (.42, -.8), (.5, -.35)],
        decks=[(-.5, 1.12, 1.68), (-.29, .577, 1.36)],
        strakes=[(.24, 0, ox), (.36, .055, dark), (.5, 0, dark), (.6, 0, ox), (1.2, 0, ox), (1.28, 0, cream)],
        sheer=(.5, .28), bottom='#d9c9a2', boot=dark, upper=ox, cap=(wood, .085), inside='#b0523c', deck=deck_paint,
        rake=(1.15, .85), wall=.13, camber=.035, cap_band=.1, cap_paint=cream,
        section=dict(bilge=.5, waterline=.9, max_y=.55, tumble=.09, fine=.28, keel_width=.05),
        stations=[-.5, -.44, -.36, -.19, -.04, .12, .25, .35, .43, .5]))
    s.add(hull.cap_rail(-.495, .495, wood))
    s.add(hull.stem(.11, dark, top=.1), hull.stem(.09, dark, stern=True), hull.keel(.11, '#6b5a40'))
    deck = s.deck
    q = -.29 * l

    s.guns(bore=.11, port=dict(w=.48, h=.44, lid=ox, outside=dark), muzzle=w * .585, breech=w * .26,
           carriage='#32523f')

    mz = 1.0
    top = w * 2.3
    heel = deck(mz) - .05
    za = lambda y: mz - .09 * (y - heel)
    s.add(rig.mast(mz, heel, top, .2, tops=(.66,), rake=.09, platform=.42))
    s.add(rig.band((0, heel + .05, mz), .3, .2, rig.SPAR_DARK))
    s.shroud_pair(za(5.4), 5.6, count=3, spread=1.2, lift=.2, rungs=6, channel_y=1.02, radius=.025)
    s.sail_part(0, 0, top)
    main, boom_end, peak = gaff_sail(s, za, .2, 2.35, 5.3, (2.7, -7.85), (7.8, -5.0), rig.seams(canvas, {1: .86}),
                                     belly=.65, nu=8, nv=6, boom_r=.13)
    s.add(main.reef_points(1 / 6, 7, .24))
    s.add(main.bolt_rope(.022, edges=('right', 'foot'), steps=4))
    # Square topsail on the topmast, the mark of a Bermuda sloop.
    s.square(za(7.9) + .02, 8.45, 6.35, 1.75, 2.45, tone(canvas, .97), radius=.085, nu=6, nv=4, offset=.14,
             roach=.25, belly=.55)
    s.add(rig.yard((-2.55, 6.22, za(6.3) + .2), (2.55, 6.22, za(6.3) + .2), .07))
    s.body()
    s.add(rig.line(boom_end, (0, hull.rail_y(-.47) - .08, -6.5), .026))
    s.add(rig.line(peak, (0, top - .6, za(top - .6)), .016))
    for side in (-1, 1):
        s.add(rig.line((side * 2.45, 6.22, za(6.3) + .2), (side * (hull.rail_x(-1.6) - .05), hull.rail_y(-1.6 / l), -1.6),
                       .016))
    stem = hull.end_z(1.4, stern=False)
    root, tip = Vector((0, 1.62, 5.3)), Vector((0, 3.0, 9.05))
    s.add(rig.spar(root, tip, .17, .06))
    s.add(rig.band(root.lerp(tip, .62) + Vector((0, -.12, 0)), .14, .24, rig.SPAR_DARK))
    s.add(rig.line((0, .35, stem - .45), tip, .022))
    low, high = Vector((0, 6.0, za(6.0) + .2)), Vector((0, top - .35, za(top) + .12))
    mid = root.lerp(tip, .45) + Vector((0, .12, 0))
    triangle_sail(s, mid, low.lerp(mid, .05), (.14, 2.45, 2.0), rig.seams(canvas), belly=.22, n=6)
    s.add(rig.line(low, mid, .02))
    triangle_sail(s, tip + Vector((0, .06, -.15)), high.lerp(tip, .09), (.5, 3.6, 3.4), rig.seams(tone(canvas, .95)),
                  belly=.66)
    s.add(rig.line(high, tip, .018))
    s.add(rig.line((.2, 2.45, 2.0), (hull.rail_x(.2) - .05, hull.rail_y(.2 / l), .2), .018, '#b59a6b'))

    # -- decks ----------------------------------------------------------------
    s.bulkhead(q, 1, door=(.6, .5), windows=(), frame=gold)
    s.ladder(-.9, q, 1, run=.7, width=.55, handrail=False)
    s.break_rail(q, 1, [(-1.22, -.58)], height=.52, rail=wood, post=cream)
    s.add(fit.helm_wheel(0, deck(-5.0), -5.0, .42))
    s.stern_windows((-.55, .55), 1.12, .55, .46, gold, arch=.08)
    rail = hull.rail_y(-.5)
    for y, r, paint in ((.76, .06, cream), (1.55, .06, gold)):
        s.add(hull.transom_bar(y, r, paint, lift=.04))
    zt, _ = s.stern_face(rail)
    s.add(fit.lantern((0, rail + .55, zt + .08), .36, stem=(0, rail - .08, zt + .14)))
    skylight(s, .0, -.4, .85, .9, deck(-.4), wood)
    s.add(fit.grating(0, 2.6, .8, .9, deck(2.6)))
    s.add(fit.boat(2.6, 1.0, .45, hull=cream, trim=ox).move((-.7, deck(3.9) + .1, 3.7)))
    s.add(box((-.7, deck(3.9) + .03, 3.9), (.7, .18, .16), wood))
    s.add(fit.capstan(.35, 4.7, deck(4.7), .2, bars=False))
    for x, z, r in ((1.3, .3, .22), (1.35, .82, .2), (-1.45, -3.0, .22)):
        s.add(fit.barrel(x, deck(z), z, r))
    s.add(fit.crate(1.15, deck(-3.2), -3.2, (.55, .45, .55), angle=.3))
    s.add(fit.coil(.8, deck(5.4), 5.4, .3), fit.coil(-.9, deck(-5.9), -5.9, .26))
    for side in (-1, 1):
        z = 5.2
        x, y = hull.rail_x(z), hull.rail_y(z / l)
        s.add(tube([(side * (x - .35), y, z - .18), (side * (x + .34), y + .04, z + .1)], .07, dark, sides=4))
        ax = hull.side_x(5.3, .8) + .12
        s.add(tube([(side * (x + .3), y, z + .08), (side * ax, y - .32, z + .1)], .025, rig.ROPE, sides=3))
        s.add(fit.anchor((side * (ax + .01), y - .27, z + .1), .95, normal=(side, 0, .3)))

    s.hatch(width=.9, length=1.2, coaming_paint=wood)
    s.add(rig.pennant((0, top + .02, za(top)), 2.6, .26, gold, wave=.2, steps=6, tail=.1))
    s.flag(ox, 1.6, .9, z=za(8.9), y=8.9, stripe=cream)
    fit.rudder(g, hull, -.47 * l, .85, .95, .15, dark, dark)
    s.anchors(helm=deck(-5.6) + .07, helm_z=-5.6)
    fit.damage(g, hull, [(1, -l * .2, .4, .4), (1, l * .15, .36, .33), (-1, -l * .12, .4, .37),
                         (-1, l * .2, .48, .38)])
    return g, None, None


def schooner(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    green, white, gold, wood = '#1f5446', '#f0ead8', '#d8a947', '#7a5034'
    canvas, dark, deck_paint = '#f5f1e2', '#1c2a27', '#cda271'
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 1.4), (-.42, 1.9), (-.24, 2.34), (-.02, 2.45), (.15, 2.3), (.28, 1.86), (.39, 1.18),
                 (.46, .6), (.5, .08)],
        keel=[(-.5, -.5), (-.4, -1.0), (.24, -1.0), (.4, -.85), (.5, -.4)],
        decks=[(-.5, .9, 1.55), (-.33, .577, 1.32)],
        strakes=[(.26, 0, green), (.46, 0, green), (.54, .035, gold), (.62, .035, gold), (.7, 0, green),
                 (1.14, 0, green)],
        sheer=(.62, .26), bottom='#b86a48', boot=white, upper=green, cap=(wood, .085), inside=white, deck=deck_paint,
        rake=(2.3, 1.25), wall=.13, camber=.035, cap_band=.11, cap_paint=white,
        section=dict(bilge=.55, waterline=.88, max_y=.55, tumble=.08, fine=.34, keel_width=.05),
        stations=[-.5, -.45, -.38, -.22, -.05, .12, .26, .36, .43, .47, .5]))
    s.add(hull.cap_rail(-.495, .495, wood))
    s.add(hull.stem(.11, green, top=.14, head=.1), hull.stem(.09, green, stern=True), hull.keel(.11, '#5e3426'))
    deck = s.deck
    q = -.33 * l

    s.guns(bore=.12, port=dict(w=.52, h=.46, lid=white, outside=green), muzzle=w * .585, breech=w * .26,
           carriage='#8d2f27')

    zs = (-.13 * l, .13 * l)
    tops = (w * 2.3 * 1.12, w * 2.3)
    rake = .11
    fns = []
    for i, (z, h) in enumerate(zip(zs, tops)):
        heel = deck(z) - .05
        za = lambda y, z=z, heel=heel: z - rake * (y - heel)
        fns.append(za)
        s.body()
        s.add(rig.mast(z, heel, h, .21, tops=(.64,), rake=rake, platform=.46 if i else 0))
        s.add(rig.band((0, heel + .05, z), .31, .2, rig.SPAR_DARK))
        joint = heel + (h - heel) * .64
        s.shroud_pair(za(joint - .7), joint - .45, count=3, spread=1.1, lift=.2, rungs=5, channel_y=1.0, radius=.025)
    a, f = fns
    # Main (aft) mast: gaff main and gaff topsail.
    s.sail_part(0, zs[0], tops[0])
    main, boom_end, peak = gaff_sail(s, a, .21, 2.3, 6.9, (2.7, -10.6), (9.2, -8.5), rig.seams(canvas, {1: .86}),
                                     belly=.6, nu=7, nv=6, boom_r=.13)
    s.add(main.reef_points(1 / 6, 6, .24))
    triangle_sail(s, (0, 7.15, a(7.2) - .3), (0, tops[0] - .3, a(tops[0]) - .18), peak + Vector((0, .2, 0)),
                  rig.seams(tone(canvas, .96)), belly=.3, n=4)
    s.body()
    s.add(rig.line(boom_end, (0, hull.rail_y(-.47) - .08, -8.9), .028))
    # Fore mast: gaff foresail below two square topsails.
    s.sail_part(1, zs[1], tops[1])
    gaff_sail(s, f, .21, 2.45, 5.7, (2.65, -1.95), (7.0, -1.75), rig.seams(canvas), belly=.45, nu=5, nv=5)
    s.square(f(7.4) + .06, 8.0, 5.95, 2.35, 2.95, canvas, radius=.09, nu=7, nv=4, offset=.34, roach=.36, belly=.7,
             reef=3)
    s.square(f(9.1) + .06, 9.9, 8.3, 1.6, 2.2, tone(canvas, .97), radius=.065, nu=5, nv=3, offset=.24, roach=.2)
    s.add(rig.yard((-3.15, 5.78, f(5.8) + .28), (3.15, 5.78, f(5.8) + .28), .09))
    s.body()
    for side in (-1, 1):
        s.add(rig.line((side * 3.0, 5.78, f(5.8) + .28), (side * (hull.rail_x(0) - .05), hull.rail_y(0), 0), .018))
    # Bowsprit, jibboom and three headsails.
    stem = hull.end_z(1.5, stern=False)
    root, tip = Vector((0, 1.85, 7.2)), Vector((0, 3.55, 12.3))
    s.add(rig.spar(root, root.lerp(tip, .68), .19, .12))
    s.add(rig.spar(root.lerp(tip, .5) + Vector((0, .15, 0)), tip, .1, .045))
    s.add(rig.band(root.lerp(tip, .58) + Vector((0, -.1, 0)), .2, .3, rig.SPAR_DARK))
    s.add(rig.line((0, .35, stem - .5), tip, .024))
    for low_y, share, clew, shade in ((6.7, .3, (.12, 2.55, 3.9), 1.0), (8.6, .66, (.32, 3.3, 5.0), .96),
                                      (10.2, 1.0, (.56, 4.6, 6.3), .92)):
        foot = root.lerp(tip, share) + Vector((0, .14, -.05))
        head = Vector((0, low_y, f(low_y) + .24))
        triangle_sail(s, foot, head.lerp(foot, .06), clew, rig.seams(tone(canvas, shade)), belly={.3: .16, .66: .4, 1.0: .66}[share],
                      n=5 if share < .5 else 4)
        s.add(rig.line(head, foot + Vector((0, -.1, 0)), .018))
    s.add(rig.line((.2, 2.55, 3.9), (hull.rail_x(2.2) - .05, hull.rail_y(2.2 / l), 2.2), .018, '#b59a6b'))
    s.stay((0, tops[0] - .35, a(tops[0])), (0, tops[1] - .35, f(tops[1])), .02)
    s.stay((0, 7.2, a(7.2)), (0, deck(.8) + .05, .9), .03)

    # Gilded billethead and trailboards.
    s.add(extrude([(stem - .1, 1.25), (stem + .5, 1.6), (stem + .85, 2.15), (stem + .62, 2.38), (stem + .42, 2.1),
                   (stem - .08, 1.8)], -.085, .085, gold, axis='X'))
    for side in (-1, 1):
        s.add(tube([(side * (hull.side_x(7.4, 1.72) - .01), 1.72, 7.4), (side * .24, 1.62, stem - .05),
                    (side * .07, 1.95, stem + .45)], .055, gold, sides=4, smooth=2))

    # -- deck -----------------------------------------------------------------
    s.ladder(-.5, q, 1, run=.55, width=.6, handrail=False)
    s.add(box((0, deck(-7.7) + .34, -7.7), (1.6, .74, 1.5), wood, bevel=.08))
    s.add(box((0, deck(-7.7) + .76, -7.7), (1.8, .12, 1.7), white, bevel=.04))
    for x in (-.45, .45):
        s.add(fit.placed(fit.window(.44, .34, frame=gold, depth=.07, border=.06, mullion=False),
                         (x, deck(-7.7) + .4, -6.96), (0, 0, 1)))
    s.add(fit.helm_wheel(0, deck(-9.0), -9.0, .4))
    s.stern_windows((-.5, .5), 1.0, .5, .42, gold, arch=.08)
    for y, r, paint in ((.66, .06, gold), (1.4, .06, white)):
        s.add(hull.transom_bar(y, r, paint, lift=.04))
    skylight(s, 0, .9, .9, 1.0, deck(.9), wood)
    s.add(fit.grating(0, 4.0, .9, 1.0, deck(4.0)))
    s.add(fit.boat(3.0, 1.1, .5, hull=white, trim=green).move((-.95, deck(.2) + .16, .1)))
    s.add(box((-.95, deck(.2) + .06, .1), (.8, .22, .16), wood))
    s.add(fit.capstan(0, 6.3, deck(6.3), .26))
    for x, z, r in ((1.6, .2, .24), (1.65, .75, .22), (-1.7, -3.1, .24)):
        s.add(fit.barrel(x, deck(z), z, r))
    s.add(fit.coil(1.3, deck(5.2), 5.2, .34), fit.coil(-.75, deck(7.6), 7.6, .28))
    for side in (-1, 1):
        z = 7.4
        x, y = hull.rail_x(z), hull.rail_y(z / l)
        s.add(tube([(side * (x - .4), y, z - .2), (side * (x + .38), y + .04, z + .12)], .08, dark, sides=4))
        ax = hull.side_x(7.5, .85) + .14
        s.add(tube([(side * (x + .33), y, z + .1), (side * ax, y - .34, z + .12)], .025, rig.ROPE, sides=3))
        s.add(fit.anchor((side * (ax + .01), y - .29, z + .12), 1.1, normal=(side, 0, .3)))

    s.hatch(width=1.0, length=1.4, coaming_paint=wood)
    s.add(rig.pennant((0, tops[0] + .02, a(tops[0])), 3.2, .3, green, wave=.24, steps=6, tail=.1, stripe=gold))
    # The ensign flies from the peak of the main gaff, clear of the gaff topsail.
    s.flag(white, 1.9, 1.15, y=peak.y + .72, z=peak.z - .04, staff=(0, peak.y - .06, peak.z - .04), stripe=green,
           emblem=gold)
    fit.rudder(g, hull, -.47 * l, .8, 1.05, .16, green, dark)
    s.anchors(helm=deck(-9.6) + .07, helm_z=-9.6)
    fit.damage(g, hull, [(1, -l * .2, .42, .46), (1, l * .15, .38, .38), (-1, -l * .12, .42, .42),
                         (-1, l * .2, .5, .44)])
    return g, None, None
