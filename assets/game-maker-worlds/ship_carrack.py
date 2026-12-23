"""Carrack: round belly, overhanging triangular forecastle, shield rails, striped awning, lateen mizzen (MIT)."""
from mathutils import Vector
from solids import Solid, box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

OAK, TAR, GREEN, GOLD = '#a06a38', '#33241b', '#2f6450', '#e2ab42'
CREAM, DECK, WOOD, RED = '#ecdcb4', '#c29260', '#70472c', '#a8392c'
CANVAS = '#eee0bd'


def shield(at, normal, r, paint, boss):
    disc = lathe([(0, -.03), (r, -.03), (r * .82, .07), (0, .15)], 6, [TAR, paint, boss], axis='Z')
    return fit.placed(disc, at, normal)


def carrack(entry):
    s = Ship(entry)
    l, w, g = s.l, s.w, s.g
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 2.1), (-.44, 3.45), (-.3, 4.35), (-.05, 4.6), (.14, 4.5), (.28, 3.95), (.38, 3.0),
                 (.45, 1.75), (.5, .3)],
        keel=[(-.5, -.45), (-.4, -1.0), (.34, -1.0), (.44, -.82), (.5, -.3)],
        decks=[(-.5, 4.45, 5.3), (-.35, 2.75, 3.65), (-.205, .577, 1.76), (.245, 2.3, 3.2)],
        strakes=[(.22, 0, OAK), (.34, .1, TAR), (.52, 0, TAR), (1.22, 0, OAK), (1.38, .1, TAR), (1.52, 0, TAR)],
        sheer=(.55, .6), bottom='#4d3a2c', boot='#d9c79c', upper=GREEN, cap=(WOOD, .14), inside=WOOD, deck=DECK,
        rake=(2.2, 1.0), wall=.2, cap_band=.18, cap_paint=CREAM,
        section=dict(max_y=.4, tumble=.25, tumble_height=3.6, bilge=.3, waterline=.95),
        stations=[-.5, -.44, -.28, -.08, .12, .33, .43, .5]))
    s.add(hull.cap_rail(-.497, .497, WOOD))
    s.add(hull.stem(.2, TAR), hull.stem(.17, TAR, stern=True), hull.keel(.13, TAR))
    deck = s.deck
    q, p, f = -.205 * l, -.35 * l, .245 * l

    s.guns(bore=.18, port=dict(w=.66, h=.56, lid=RED, outside=TAR, hole='#150f0c'), muzzle=w * .575, breech=w * .29,
           carriage='#6b4630')
    # Vertical skids: the ribs that armoured a carrack's belly.
    for side in (-1, 1):
        for z in (-9.6, -7.0, -3.5, 0.0, 3.5, 7.0):
            path = []
            for y in (-.1, .6, 1.52):
                at, normal = hull.point(z, y, side, .1)
                path.append(at)
            s.add(tube(path, .12, WOOD, sides=4))
    for side in (-1, 1):
        for z in (-9.8, 8.9):
            s.add(fit.port(hull, z, 1.0, side, .48, .44, outside=TAR, open_lid=False))

    # Painted shields along the castle rails.
    colours = (RED, CREAM, GOLD, GREEN)
    for side in (-1, 1):
        for k, z in enumerate((-13.6, -12.2, -10.8, -9.2, -7.9, -6.6)):
            y = hull.rail_y(z / l) - .5
            at, normal = hull.point(z, y, side, .05)
            s.add(shield(at, normal, .44, colours[k % 4], GOLD if k % 4 != 2 else RED))

    # -- stern ----------------------------------------------------------------
    rail = hull.rail_y(-.5)
    s.stern_windows((-1.0, 0, 1.0), 4.55, .68, .72, GOLD, arch=.2)
    s.stern_windows((-.9, .9), 2.6, .7, .6, CREAM, arch=.12)
    for y, r, paint in ((1.45, .13, TAR), (3.65, .12, CREAM), (5.55, .09, GOLD)):
        s.add(hull.transom_bar(y, r, paint, lift=.08))
    zt, _ = s.stern_face(rail)
    s.add(fit.lantern((0, rail + 1.05, zt + .05), .8, stem=(0, rail - .05, zt + .1)))
    s.add(shield((0, 3.05, hull.end_z(3.05) - .06), (0, -.1, -1), .62, GOLD, RED))

    # Striped awning over the poop.
    za, zb, eave, ridge = -13.7, -10.7, rail + 1.25, rail + 1.9
    halves = (hull.rail_x(za) - .25, hull.rail_x(zb) - .25)
    for z, half in zip((za, zb), halves):
        for side in (-1, 1):
            s.add(tube([(side * half, deck(z) - .05, z), (side * half, eave + .05, z)], .08, WOOD, sides=4))
        s.add(tube([(0, deck(z) - .05, z), (0, ridge + .05, z)], .07, WOOD, sides=4))
    cloth = 6
    for k in range(cloth):
        a, b = za - .25 + (zb - za + .5) * k / cloth, za - .25 + (zb - za + .5) * (k + 1) / cloth
        half = halves[0] + (halves[1] - halves[0]) * (k + .5) / cloth + .2
        sheet = Solid([(-half, eave, a), (0, ridge, a), (half, eave, a), (half, eave, b), (0, ridge, b), (-half, eave, b)],
                      [(0, 1, 4, 5), (1, 2, 3, 4)], CANVAS if k % 2 else RED)
        sheet.thicken((0, -.07, 0))
        s.add(sheet)
    s.add(tube([(0, ridge + .04, za - .3), (0, ridge + .04, zb + .3)], .07, GOLD, sides=4))

    # -- forecastle: a triangle jutting over the stem --------------------------
    z0, z1 = f - .1, l * .575
    base, top = 3.25, 4.25
    half = hull.rail_x(z0) + .28
    plan = [(-half, z0), (half, z0), (half * .86, l * .37), (.85, z1), (-.85, z1), (-half * .86, l * .37)]
    core = [(x * .97, z - .05 if z > z0 else z + .05) for x, z in plan]
    s.add(extrude(core, base, base + .22, TAR, axis='Y'))
    s.add(extrude([(x * .985, z - .02 if z > z0 else z + .02) for x, z in core], base + .19, base + .27, DECK, axis='Y'))
    ring = plan[1:] + plan[:1]
    for i, ((xa, za2), (xb, zb2)) in enumerate(zip(ring, ring[1:])):
        a, b = Vector((xa, 0, za2)), Vector((xb, 0, zb2))
        along = (b - a).normalized()
        inward = Vector((-along.z, 0, along.x))
        if inward.dot(Vector((0, 0, l * .36)) - a) < 0:
            inward = -inward
        wall = [(a.x, a.z), (b.x, b.z), (b.x + inward.x * .18, b.z + inward.z * .18),
                (a.x + inward.x * .18, a.z + inward.z * .18)]
        s.add(extrude(wall, base + .17 - .006 * i, top + .006 * i, GREEN, axis='Y'))
        tip_a, tip_b = a - along * (.04 + .006 * i), b + along * (.05 + .006 * i)
        s.add(tube([(tip_a.x + inward.x * .09, top + .03 + .006 * i, tip_a.z + inward.z * .09),
                    (tip_b.x + inward.x * .09, top + .03 + .006 * i, tip_b.z + inward.z * .09)], .12, WOOD, sides=4))
        s.add(tube([(tip_a.x, base + .12, tip_a.z), (tip_b.x, base + .12, tip_b.z)], .11, CREAM, sides=4))
        length = (b - a).length
        count = int(length / 1.4)
        for k in range(count):
            p0 = a.lerp(b, (k + .5) / count)
            normal = -inward
            s.add(shield((p0.x - inward.x * .02, base + .68, p0.z - inward.z * .02), normal, .36,
                         colours[(i + k) % 4], GOLD if (i + k) % 4 != 2 else RED))
    # Fittings on the forecastle deck.
    floor = base + .25
    s.add(fit.coaming(0, 10.4, 1.3, 1.3, floor, .14), fit.coil(1.5, floor, 9.0, .42), fit.coil(-1.4, floor, 12.0, .36))
    s.add(fit.barrel(-2.3, floor, 8.2, .32))
    # Braces carrying the overhang down to the stem.
    stem = hull.end_z(2.2, stern=False)
    for side in (-1, 1):
        s.add(tube([(side * .1, 1.3, hull.end_z(1.3, stern=False) - .15), (side * .45, 2.5, stem + .75),
                    (side * .65, base + .1, z1 - .55)], .15, TAR, sides=4, smooth=2))
        s.add(tube([(side * (hull.side_x(10.6, 2.2) - .1), 2.2, 10.6), (side * (half * .8), base + .1, 11.3)], .14, TAR,
                   sides=4))

    # -- decks ----------------------------------------------------------------
    s.bulkhead(q, 1, door=(.95, 1.4), windows=(-2.4, -1.5, 1.5, 2.4), frame=GOLD)
    s.ladder(-2.6, q, 1, width=.78)
    s.ladder(2.6, q, 1, width=.78, handrail=False, run=1.3)
    s.break_rail(q, 1, [(-3.05, -2.15), (2.15, 3.05)], rail=GOLD, post=CREAM)
    s.bulkhead(p, 1, door=(.8, 1.2), windows=(-1.35, 1.35), frame=GOLD)
    s.ladder(1.9, p, 1, run=1.2, width=.7)
    s.break_rail(p, 1, [(1.48, 2.32)], rail=GOLD, post=CREAM)
    s.bulkhead(f, -1, door=(1.0, 1.2), windows=(-2.0, 2.0), frame=CREAM)
    s.add(fit.helm_wheel(0, deck(-8.6), -8.6, .62))
    s.add(box((0, deck(-12.4) + .26, -12.4), (1.4, .55, 1.0), WOOD, bevel=.07))
    s.add(fit.grating(0, -2.0, 1.4, 1.4, deck(-2.0)))
    s.add(fit.coaming(-.2, 2.8, 1.8, 2.0, deck(2.8), .24))
    for x, z, r in ((2.6, 2.6, .36), (-2.9, -.4, .34)):
        s.add(fit.barrel(x, deck(z), z, r))
    s.add(fit.crate(2.5, deck(-.5), -.5, (.9, .7, .9), angle=.25))
    s.add(fit.capstan(0, 5.3, deck(5.3), .4))
    for side in (-1, 1):
        z = 8.6
        ax = hull.side_x(z, 1.3) + .28
        x, y = hull.rail_x(z), hull.rail_y(z / l)
        s.add(tube([(side * (x - .3), y - .15, z), (side * (ax + .1), y - .2, z)], .13, TAR, sides=4))
        s.add(fit.anchor((side * (ax + .02), y - .35, z), 2.2, normal=(side, 0, 0)))

    # Bowsprit over the forecastle.
    root, tip = Vector((0, 3.9, 11.6)), Vector((0, 7.4, 19.0))
    s.add(rig.spar(root, tip, .3, .11))
    s.add(rig.band(root.lerp(tip, .72) + Vector((0, -.2, 0)), .24, .4, rig.SPAR_DARK))

    # -- rig -------------------------------------------------------------------
    tops = (w * 2.3, w * 2.3 * 1.12, w * 2.3 * .91)
    zs = (-.26 * l, 0.0, .26 * l)

    def tub(z, y, r):
        s.add(lathe([(r * .8, 0), (r, .1), (r * 1.18, .8), (r * 1.05, .8), (r * .9, .15)], 8,
                    [CREAM, GREEN, GOLD, tone(GREEN, .7), WOOD], center=(0, y, z), closed=True))

    for i, (z, h) in enumerate(zip(zs, tops)):
        heel = deck(z) - .06
        if i == 2:
            heel = base + .035
        radius = (.3, .46, .34)[i]
        joint_share = (.6, .62, .6)[i]
        s.body()
        s.add(rig.mast(z, heel, h, radius, tops=(joint_share,), platform=(.9, 1.35, 1.0)[i]))
        joint = heel + (h - heel) * joint_share
        tub(z, joint - .65, (.85, 1.3, .95)[i])
        low = (2.9, 1.45, 4.0)[i]
        s.shroud_pair(z, joint - .6, count=3, spread=(1.8, 2.3, 1.5)[i], lift=.3, rungs=5, channel_y=low,
                      channel=i != 2)

    def stripes(rows):
        def paint(i, j):
            return tone(GREEN if i % 3 == 1 else CANVAS, 1.0 if i % 2 else .95)
        return paint

    # Main mast: one huge course and a small topsail.
    z = zs[1]
    s.sail_part(1, z, tops[1])
    at = z - 2.4
    s.square(z, 12.6, 4.6, 4.55, 4.95, stripes, radius=.2, nu=9, nv=5, offset=.56, belly=1.7,
             sheets=(hull.rail_x(at), hull.rail_y(at / l) + .05, at), reef=1)
    s.square(z, 19.9, 16.3, 2.0, 2.8, CANVAS, radius=.1, nu=5, nv=3, offset=.3)
    s.body()
    z = zs[2]
    s.sail_part(2, z, tops[2])
    s.square(z, 11.4, 6.2, 2.8, 3.25, stripes, radius=.14, nu=6, nv=4, offset=.45)
    s.square(z, 17.6, 14.4, 1.45, 2.0, CANVAS, radius=.08, nu=4, nv=3, offset=.24)
    s.body()
    z = zs[0]
    s.sail_part(0, z, tops[0])
    low, high = Vector((.45, 6.6, z + 4.8)), Vector((.45, 17.8, z - 5.6))
    s.add(rig.yard(low, high, .16))
    clew = Vector((.4, 7.0, z - 5.8))
    lateen = rig.Sail(low.lerp(high, .04), clew, high.lerp(low, .03), high.lerp(low, .03), (1.1, 0, 0),
                      flat_head=False)
    s.add(lateen.solid(5, 5, rig.seams(CANVAS, {2: .82})))
    s.body()
    s.add(rig.line(clew, (1.8, deck(-14.0) + .8, -14.0), .028))
    s.stay((0, tops[0] - .4, zs[0]), (0, 11.8, zs[1]), .032)
    s.stay((0, 10.0, zs[0]), (0, deck(-2) + .1, -1.6), .036)
    s.stay((0, tops[1] - .4, zs[1]), (0, 16.0, zs[2]), .032)
    s.stay((0, 13.2, zs[1]), (0, top, zs[2] - .9), .046)
    s.stay((0, tops[2] - .4, zs[2]), tip, .032)
    s.stay((0, 11.0, zs[2]), root.lerp(tip, .66), .038)
    s.stay((0, 1.0, stem + .1), tip, .034)
    for height, z, length in ((tops[1], 0.0, 4.8),):
        s.add(rig.pennant((0, height + .1, z), length, .75, GREEN, wave=.34, steps=6, tail=.12, stripe=CREAM))
    s.flag(CREAM, 3.0, 1.9, stripe=GREEN, emblem=RED)

    s.hatch(width=1.6, length=2.0)
    fit.rudder(g, hull, -.47 * l, 1.3, 1.6, .28, OAK, TAR)
    s.anchors(helm=deck(-9.4) + .07, helm_z=-9.4)
    fit.damage(g, hull, [(1, -l * .2, .6, .7), (1, l * .15, .6, .58), (-1, -l * .12, .66, .62),
                         (-1, l * .2, .72, .66)])
    return g, None, None
