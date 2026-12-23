"""Open boats: the clinker built rowboat and the spritsail dinghy (MIT)."""
from mathutils import Vector, Matrix
from solids import box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

GREEN, CREAM, WOOD, PALE = '#2d5a48', '#e8dcb6', '#8a5a36', '#c79c66'
DARK, ROPE = '#33261d', '#b59a6b'


def ribs(s, zs, floor, paint, radius=.028, inset=.015):
    """Bent frames lying against the inside of the planking."""
    hull = s.hull
    for z in zs:
        rail = hull.rail_y(z / hull.length)
        for side in (-1, 1):
            path = []
            for t in (0.0, .5, 1.0):
                y = floor + (rail - .02 - floor) * t
                top_x = hull.rail_x(z) - hull.wall
                low_x = max(.02, min(hull.side_x(z, floor), hull.rail_x(z) + .4) - hull.wall)
                x = low_x + (top_x - low_x) * t
                path.append((side * (x - inset), y + (.02 if t == 0 else 0), z))
            s.add(tube(path, radius, paint, sides=4))


def thwart(s, z, y, width, paint=PALE, thickness=.06):
    hull = s.hull
    half = hull.inner_x(z, y) + .022
    s.add(box((0, y, z), (half * 2, thickness, width), paint, bevel=.014))


def oar(s, side):
    """Oar resting in its rowlock: grip inboard, broad blade just above the water."""
    g = s.g
    pivot = Vector((side * .688, .7, 0))
    g.moving_part('oar-%d' % side, tuple(pivot), 'rotate', (0, 1, 0))
    grip = Vector((side * .06, .78, .14))
    tip = Vector((side * 2.34, .34, -.54))
    neck = grip.lerp(tip, .76)
    direction = (tip - grip).normalized()
    s.add(tube([grip, grip.lerp(tip, .09), grip.lerp(tip, .11), neck], [.026, .026, .038, .032], PALE, sides=6))
    s.add(tube([pivot - direction * .09, pivot + direction * .09], .048, DARK, sides=6))
    across = Vector((0, 1, 0)).cross(direction).normalized()
    rot = Matrix((direction, direction.cross(Vector((0, 1, 0))).normalized(), across.cross(direction).normalized())) \
        .transposed()
    length = (tip - neck).length
    outline = [(-.05, -.028), (length * .34, -.11), (length * .92, -.12), (length, -.06), (length, .06),
               (length * .92, .12), (length * .34, .11), (-.05, .028)]
    blade = extrude(outline, -.014, .014, PALE, axis='Y')
    blade.paint('#a93a2c', lambda c, n: c.x > length * .45)
    blade.cut((length * .62, 0, 0), (1, 0, 0))
    blade.paint(CREAM, lambda c, n: length * .62 < c.x < length * .86)
    blade.cut((length * .86, 0, 0), (1, 0, 0))
    blade.paint(CREAM, lambda c, n: length * .62 < c.x < length * .86)
    blade.transform(rot, neck).into(g)
    g.part = 'body'


def rowboat(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    floor = .07
    hull = s.build_hull(Hull(
        l, plan=[(-.5, .42), (-.4, .62), (-.22, .77), (0, .82), (.18, .76), (.32, .56), (.43, .3), (.5, .045)],
        keel=[(-.5, -.3), (-.4, -.42), (.3, -.4), (.43, -.3), (.5, -.1)],
        decks=[(-.5, floor, .6)],
        strakes=[(.21, 0, GREEN), (.32, 0, tone(GREEN, 1.14)), (.43, 0, GREEN)],
        sheer=(.24, .12), bottom='#a8432f', boot=CREAM, upper=CREAM, cap=(WOOD, .04), inside='#b98b58',
        deck='#a67c4e', rake=(.34, .1), wall=.055, camber=.0, cap_band=.085, cap_paint=CREAM, clinker=.022,
        inner=(.42, .72, 1.0), end_drop=.16,
        section=dict(bilge=.45, waterline=.9, max_y=.46, tumble=.0, fine=.28, keel_width=.03, boot=.09),
        stations=[-.5, -.42, -.31, -.18, -.04, .1, .22, .32, .4, .46, .5]))
    s.add(hull.cap_rail(-.492, .492, WOOD, radius=.042, lift=.012))
    s.add(hull.line(-.49, .49, lambda u: .435 + hull.sheer(u), .022, WOOD, lift=.012, steps=11, follow=True))
    s.add(hull.stem(.052, WOOD, top=.09, head=.02), hull.stem(.045, WOOD, stern=True), hull.keel(.045, WOOD))

    ribs(s, (-1.5, -1.0, -.45, .1, .65, 1.15, 1.55), floor, WOOD)
    for x in (-.17, 0, .17):
        s.add(box((x, floor + .012, -.15), (.14, .03, 2.5), PALE if x else tone(PALE, .9)))
    thwart(s, -.55, .4, .26)
    thwart(s, .45, .4, .26)
    # Stern sheets and bow bench.
    for z0, z1, y in ((-1.93, -1.3, .42), (1.22, 1.68, .5)):
        xa, xb = hull.inner_x(z0, y) + .018, hull.inner_x(z1, y) + .018
        s.add(extrude([(-xa, z0), (xa, z0), (xb, z1), (-xb, z1)], y - .035, y + .02, PALE, axis='Y'))
    for side in (-1, 1):
        x = hull.rail_x(0) + .005
        y = hull.rail_y(0)
        s.add(box((side * x, y + .015, 0), (.1, .07, .3), WOOD, bevel=.015))
        for z in (-.055, .055):
            s.add(tube([(side * x, y, z), (side * .692, .72, z), (side * .7, .775, z * 1.5)], .017, fit.BRASS, sides=4))
    for side in (-1, 1):
        oar(s, side)
    # Gear: coiled painter, water keg, bailer and a small grapnel.
    s.add(fit.coil(.0, .52, 1.45, .17))
    s.add(lathe([(.1, -.17), (.14, -.06), (.14, .06), (.1, .17), (0, .17)], 8,
                ['#a9713f', fit.IRON_DARK, '#a9713f', '#7a4f30'], axis='X', center=(-.28, floor + .15, -.95)))
    s.add(lathe([(.08, 0), (.12, .15), (.1, .15), (.07, .03)], 7, ['#9aa6ad'] * 3, center=(.33, floor - .01, -1.0),
                material=1))
    ring = hull.end_z(.55, stern=False)
    s.add(lathe([(.045, -.012), (.072, -.012), (.072, .012), (.045, .012)], 8, fit.IRON_DARK, axis='X',
                center=(0, .6, ring + .05), closed=True))

    s.locker(.19, -1.34, .3, .38, .44, frame=WOOD)
    fit.rudder(g, hull, -.47 * l, .5, .36, .055, WOOD, DARK)
    g.part = 'body'
    stern = hull.end_z(.6)
    g.part = 'rudder'
    s.add(tube([(0, .46, stern - .08), (0, .72, stern + .05), (0, .72, stern + .62)], .026, PALE, sides=5))
    s.body()
    s.flag('#a8332b', .52, .33, staff=(0, .08, -1.28), stripe=CREAM)
    s.anchors()
    fit.damage(g, hull, [(1, -.8, .26, .17), (1, .6, .24, .14), (-1, -.45, .24, .15), (-1, .8, .3, .15)])
    return g, None, None


def dinghy(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    floor = .09
    blue, white = '#3a7fb0', '#f0ece0'
    hull = s.build_hull(Hull(
        l, plan=[(-.5, .66), (-.4, .86), (-.2, 1.03), (.02, 1.07), (.2, .94), (.33, .7), (.43, .4), (.5, .05)],
        keel=[(-.5, -.18), (-.38, -.45), (.28, -.45), (.42, -.34), (.5, -.1)],
        decks=[(-.5, floor, .6), (.17, .56, .68)],
        strakes=[(.26, 0, blue), (.42, .025, blue), (.46, 0, white)],
        sheer=(.22, .1), bottom='#b4452f', boot=white, upper=blue, cap=(WOOD, .045), inside='#e4d6b4',
        deck='#c39763', rake=(.4, .16), wall=.07, camber=.03, cap_band=.08, cap_paint=white,
        inner=(.5, 1.0), end_drop=.15,
        section=dict(bilge=.42, waterline=.92, max_y=.46, tumble=.0, fine=.26, keel_width=.035),
        stations=[-.5, -.42, -.3, -.15, .0, .12, .26, .36, .44, .5]))
    s.add(hull.cap_rail(-.492, .492, WOOD, radius=.048, lift=.012))
    s.add(hull.stem(.06, WOOD, top=.08), hull.stem(.05, WOOD, stern=True), hull.keel(.06, WOOD))
    s.add(hull.line(-.49, .497, lambda u: .36 + hull.sheer(u), .032, WOOD, lift=.016, steps=11, follow=True))
    # Forefoot knee closing the joint between keel and stem.
    (y0, _, z0), (y1, _, z1) = hull.stations[-1][1][0], hull.stations[-1][1][2]
    s.add(tube([(0, y0 - .026, z0 - .14), (0, y0, z0 + .02), (0, y1, z1 + .02)], .052, WOOD, sides=4))

    ribs(s, (-1.85, -1.35, -.8, -.25, .35), floor, WOOD, radius=.03)
    for x in (-.45, .45):
        s.add(box((x, floor + .015, -.75), (.34, .03, 2.6), '#a67c4e'))
    # Centreboard case, thwarts and stern bench.
    s.add(box((0, floor + .22, -.05), (.17, .48, 1.25), '#8f6540', bevel=.025))
    s.add(box((0, floor + .465, -.05), (.07, .03, 1.1), DARK))
    s.add(box((0, floor + .56, -.3), (.04, .24, .28), '#7a828a'))
    thwart(s, .06, .5, .24)
    thwart(s, -1.05, .44, .28)
    xa, xb = hull.inner_x(-2.42, .46) + .05, hull.inner_x(-1.95, .46) + .05
    s.add(extrude([(-xa, -2.42), (xa, -2.42), (xb, -1.95), (-xb, -1.95)], .43, .49, PALE, axis='Y'))
    for side in (-1, 1):
        # Side benches along the cockpit.
        za, zb = -1.93, -.55
        a, b = hull.inner_x(za, .42), hull.inner_x(zb, .42)
        s.add(extrude([(side * (a + .05), za), (side * (b + .05), zb), (side * (b - .24), zb), (side * (a - .2), za)],
                      .38, .43, PALE, axis='Y'))
        z = -.35
        x, y = hull.rail_x(z), hull.rail_y(z / l)
        s.add(tube([(side * x, y - .03, z), (side * x, y + .11, z), (side * (x + .03), y + .14, z + .07)], .018,
                   fit.BRASS, sides=4))

    # -- spritsail rig ----------------------------------------------------------
    top = w * 2.3
    s.add(tube([(0, floor - .03, 0), (0, 2.6, 0), (0, top + .03, 0)], [.085, .065, .038], rig.SPAR, sides=8))
    s.add(box((0, .56, .0), (hull.inner_x(.0, .52) * 2 + .06, .07, .2), WOOD, bevel=.015))
    s.add(lathe([(0, 0), (.065, .05), (0, .12)], 6, fit.BRASS, center=(0, top + .01, 0)))
    s.sail_part(0, 0, top)
    tack, throat = Vector((.05, 1.05, -.09)), Vector((.05, 3.55, -.08))
    clew, peak = Vector((.12, 1.18, -2.3)), Vector((.12, 4.42, -1.72))
    main = rig.Sail(tack, clew, peak, throat, (.34, 0, 0), flat_head=False)

    def paint(i, j):
        base = '#c8452f' if j == 4 else '#f3ead1'
        return tone(base, 1.0 if i % 2 else .945)

    s.add(main.solid(6, 6, paint, thickness=.025))
    s.add(main.bolt_rope(.014, edges=('right', 'foot', 'head'), steps=4))
    s.add(rig.yard((.075, 1.2, -.06), peak + Vector((-.02, .05, -.04)), .038))
    s.add(main.reef_points(1 / 3, 5, .11, thickness=.025))
    s.body()
    s.add(rig.line(clew, (0, .5, -2.3), .014, ROPE))
    stem = hull.end_z(.68, stern=False)
    head, foot = Vector((0, 3.75, .05)), Vector((0, .86, stem - .14))
    jib = rig.Sail(foot, Vector((.1, 1.0, .34)), head.lerp(foot, .06), head.lerp(foot, .06), (.26, 0, 0),
                   flat_head=False)
    s.add(jib.solid(4, 4, rig.seams('#f3ead1'), thickness=.02))
    s.add(rig.line((0, top - .25, .03), foot + Vector((0, -.14, .05)), .016))
    s.add(rig.line((.1, 1.0, .34), (.72, hull.rail_y(-.06), -.3), .012, ROPE))
    for side in (-1, 1):
        z = -.4
        s.add(rig.line((0, 3.7, 0), (side * (hull.rail_x(z) - .03), hull.rail_y(z / l), z), .014))

    s.add(fit.coil(.46, .11, -.95, .2))
    s.add(box((-.5, floor + .14, -1.55), (.34, .3, .4), '#9a6d42', bevel=.03))
    s.locker(.24, 1.6, .4, .44, .6, frame=WOOD)
    fit.rudder(g, hull, -.47 * l, .66, .46, .068, WOOD, DARK)
    stern = hull.end_z(.66)
    g.part = 'rudder'
    s.add(tube([(0, .6, stern - .1), (0, .84, stern + .02), (0, .8, stern + 1.0)], .03, PALE, sides=5))
    s.body()
    s.flag('#c8452f', .72, .4, stripe=white)
    s.anchors()
    fit.damage(g, hull, [(1, -1.0, .26, .22), (1, .7, .24, .18), (-1, -.6, .24, .2), (-1, 1.0, .3, .19)])
    return g, None, None
