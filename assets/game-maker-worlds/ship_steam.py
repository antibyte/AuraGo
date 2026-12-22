"""Steam: a river paddle steamer, a two funnel liner of 1900 and a casemate ironclad (MIT)."""
from math import sin, cos, pi, tau
from mathutils import Vector
from solids import Solid, box, extrude, lathe, tube, tone
from ship_hulls import Hull
from ship_common import Ship
import ship_rigs as rig
import ship_fit as fit

WHITE, CREAM, RED, BLACK = '#efece2', '#e6d8b4', '#b0382c', '#22282d'
BUFF, GOLD, STEEL, WOOD = '#e0a84a', '#d8a63c', '#7f8d95', '#8a5c3a'
DECK, TEAK = '#c9a36e', '#9a6b43'


def pane(at, normal, w, h, frame=BLACK, depth=.07):
    return fit.placed(fit.window(w, h, frame=frame, depth=depth, border=min(w, h) * .14, mullion=False), at, normal)


def porthole(hull, z, y, side, r=.17, rim=fit.BRASS):
    at, normal = hull.point(z, y, side)
    ring = lathe([(r, -.04), (r, .05), (r * .68, .05), (0, .025)], 5, [rim, rim, fit.GLASS], axis='Z',
                 material=[1, 1, 2])
    return fit.placed(ring, at, normal)


def funnel(x, z, foot, top, r, rake, body=BUFF, cap=BLACK, bands=()):
    """Raked stack with a dark throat; returns the solid and the centre of its mouth."""
    height = top - foot
    profile = [(r * 1.14, 0), (r * 1.14, .22), (r, .26)]
    paints = [BLACK, BLACK]
    levels = [.26]
    for low, high, paint in bands:
        profile += [(r, height * low), (r * 1.04, height * low + .02), (r * 1.04, height * high), (r, height * high + .02)]
        paints += [body, paint, paint, paint]
    profile += [(r, height * .78), (r * 1.06, height * .79), (r * 1.06, height), (r * .84, height), (r * .8, height - .3),
                (0, height - .3)]
    paints += [body, cap, cap, cap, '#0b0d0e', '#0b0d0e']
    paints = (paints + [cap] * len(profile))[:len(profile) - 1]
    solid = lathe(profile, 10, paints, center=(x, foot, z))
    lean = lambda v: Vector((v.x, v.y, v.z - rake * (v.y - foot)))
    solid.verts = [lean(v) for v in solid.verts]
    return solid, Vector((x, top, z - rake * height))


def rails(s, points, height=.62, posts=8, rail=TEAK, post=WHITE, radius=.045, mid=True):
    s.add(fit.railing(points, height, posts, rail=rail, post=post, radius=radius, mid=mid))


def screw(g, at, r):
    """The published propeller: a hub with three twisted blades around Z."""
    g.moving_part('propeller', at, 'rotate', (0, 0, 1))
    hub = lathe([(0, -.45), (r * .17, -.22), (r * .17, .34)], 8, fit.BRASS, axis='Z', center=at, material=1)
    hub.into(g)
    outline = [(-.08, .08), (-.33, r * .5), (-.3, r * .86), (-.08, r), (.2, r * .92), (.34, r * .66), (.18, r * .34),
               (.08, .08)]
    for k in range(3):
        blade = extrude(outline, -.035, .035, GOLD, axis='Z', material=1)
        blade.verts = [Vector((v.x, v.y, v.z + v.x * .5)) for v in blade.verts]
        blade.rotate(k * tau / 3, 'Z').move(at).into(g)
    g.part = 'body'


def boat_on_davits(s, side, x, deck_y, z, length=2.7):
    s.add(fit.boat(length, .95, .46, hull=WHITE, trim=TEAK, cover='#d8cfb4').move((side * x, deck_y + .34, z)))
    for dz in (-length * .33, length * .33):
        s.add(box((side * x, deck_y + .17, z + dz), (.62, .4, .14), BLACK))
        s.add(tube([(side * (x - .62), deck_y - .05, z + dz), (side * (x - .62), deck_y + .98, z + dz),
                    (side * (x - .2), deck_y + 1.14, z + dz), (side * x, deck_y + .72, z + dz)], .055, WHITE, sides=4))


# -- paddle steamer -------------------------------------------------------------

def paddle_wheel(g, side, x, width, r):
    g.moving_part('paddle-%d' % side, (side * x, .3, 0), 'rotate', (1, 0, 0))
    axle = lathe([(.3, -width * .62), (.3, width * .62)], 8, fit.IRON_DARK, axis='X', center=(side * x, .3, 0))
    axle.into(g)
    for face in (-1, 1):
        at = side * x + face * width * .46
        for radius, thick in ((r * .93, .1),):
            lathe([(radius - thick, -.05), (radius, -.05), (radius, .05), (radius - thick, .05)], 12, RED, axis='X',
                  center=(at, .3, 0), closed=True).into(g)
        for k in range(5):
            a = k * pi / 5 + pi / 20
            arm = box((0, 0, 0), (.07, .1, r * 1.92), CREAM)
            arm.rotate(a, 'X').move((at + face * .002 * k, .3, 0)).into(g)
    for k in range(10):
        a = k * tau / 10 + pi / 20
        board = box((0, 0, r * .92), (width * 1.04, .07, .42), WOOD)
        board.rotate(a, 'X').move((side * x, .3, 0)).into(g)
    g.part = 'body'


def paddle_box(s, side, inner, outer, r):
    """Half drum over the wheel with a sunburst face."""
    steps = 10
    arc = [(cos(pi * k / steps), sin(pi * k / steps)) for k in range(steps + 1)]
    cover = [(c * r, .3 + q * r) for c, q in arc] + [(c * (r - .12), .3 + q * (r - .12)) for c, q in reversed(arc)]
    s.add(extrude(cover, side * inner, side * outer, WHITE, axis='X'))
    rim = [(c * (r + .06), .3 + q * (r + .06)) for c, q in arc] + [(c * (r - .2), .33 + q * (r - .2))
                                                                  for c, q in reversed(arc)]
    s.add(extrude(rim, side * (outer - .06), side * (outer + .06), RED, axis='X'))
    for k in range(1, 8):
        a = pi * k / 8
        blade = box((0, 0, r * .56), (.06, .1 + .02 * (k % 2), r * .72), WHITE)
        blade.rotate(-a, 'X').move((side * outer, .3, 0))
        s.add(blade)
    hub = [(c * .55, .3 + q * .55) for c, q in arc] + [(-.55, .1), (.55, .1)]
    s.add(extrude(hub, side * (outer - .01), side * (outer + .11), RED, axis='X'))
    sun = [(c * .3, .34 + q * .3) for c, q in arc]
    s.add(extrude(sun, side * (outer + .09), side * (outer + .15), GOLD, axis='X'))
    s.add(box((side * (inner - .02), .9, 0), (.1, 1.2, r * 1.7), WHITE))


def paddle_steamer(s):
    g, l, w = s.g, s.l, s.w
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 1.3), (-.45, 1.9), (-.34, 2.35), (-.15, 2.55), (.12, 2.55), (.27, 2.25), (.38, 1.6), (.45, .9),
                 (.5, .09)],
        keel=[(-.5, -.3), (-.4, -.95), (.3, -1.0), (.44, -.9), (.5, -.6)],
        decks=[(-.5, .577, 1.0)],
        strakes=[(.26, 0, WHITE), (.52, 0, WHITE), (.58, .045, RED), (.66, .045, RED)],
        sheer=(.55, .2), bottom=RED, boot=BLACK, upper=WHITE, cap=(TEAK, .08), inside=WHITE, deck=DECK,
        rake=(.9, .6), wall=.12, camber=.04, cap_band=.09, cap_paint=GOLD,
        section=dict(bilge=.3, waterline=.95, max_y=.5, tumble=.0, fine=.3, keel_width=.1),
        stations=[-.5, -.46, -.38, -.26, -.1, .08, .22, .32, .4, .46, .5]))
    s.add(hull.cap_rail(-.495, .495, TEAK))
    s.add(hull.stem(.09, WHITE, top=.2, head=.1), hull.stem(.08, BLACK, stern=True), hull.keel(.1, '#6e2a20'))
    deck = s.deck
    # Sponsons: the guard decks that carry the paddle boxes.
    for side in (-1, 1):
        plan = [(side * 2.3, -6.6), (side * 3.3, -2.0), (side * 3.3, 2.0), (side * 2.2, 6.4)]
        inner = [(side * 2.2, 6.4), (side * 2.2, -6.6)]
        outline = plan + [(side * 2.3, -6.6)][:0] + [(side * 2.05, 6.0), (side * 2.05, -6.4)]
        s.add(extrude(outline, .36, .5, BLACK, axis='Y'))
        for z in (-4.0, -2.6, 2.6, 4.0):
            x = 3.3 - max(0, abs(z) - 2.0) * .24
            s.add(tube([(side * 2.4, -.15, z), (side * (x - .1), .4, z)], .08, BLACK, sides=4))
    s.guns(bore=.13, carriage=RED, breech=w * .28, muzzle=lambda z: 3.05 if abs(z) < 2 else 3.55,
           port=None)

    for side in (-1, 1):
        paddle_box(s, side, 3.2, 3.9, 1.62)
        paddle_wheel(g, side, w * .55, .5, 1.35)

    # -- saloon, forward deckhouse and promenade deck --------------------------
    def house(za, zb, half, top, windows):
        floor = deck((za + zb) / 2) - .08
        mid, length = (za + zb) / 2, zb - za
        s.add(box((0, (floor + top) / 2, mid), (half * 2, top - floor, length), WHITE))
        s.add(box((0, floor + .2, mid), (half * 2 + .07, .3, length + .07), RED))
        for side in (-1, 1):
            for k in range(windows):
                z = za + length * (k + .5) / windows
                s.add(fit.placed(fit.window(length / windows * .58, .72, frame=RED, depth=.08, border=.07,
                                            mullion=False), (side * (half - .02), floor + 1.02, z), (side, 0, 0)))
        for end, normal in ((za, -1), (zb, 1)):
            for x in (-half * .5, half * .5):
                s.add(pane((x, floor + 1.0, end - normal * .02), (0, 0, normal), .6, .72, RED, .08))
            s.add(fit.placed(fit.window(.55, 1.25, frame=GOLD, glass='#5a3624', depth=.09, border=.08, mullion=False),
                             (0, floor + .72, end - normal * .02), (0, 0, normal)))

    house(-9.8, -5.75, 1.55, 2.22, 6)
    house(1.95, 4.6, 1.3, 2.22, 4)
    upper = [(-2.0, -11.2), (2.0, -11.2), (2.55, -8.0), (3.0, -2.0), (3.0, 2.0), (2.2, 5.4), (1.3, 6.1), (-1.3, 6.1),
             (-2.2, 5.4), (-3.0, 2.0), (-3.0, -2.0), (-2.55, -8.0)]
    s.add(extrude(upper, 2.18, 2.34, WHITE, axis='Y'))
    s.add(extrude([(x * 1.02, z * 1.008) for x, z in upper], 2.13, 2.22, GOLD, axis='Y'))
    s.add(extrude([(x * .93, z * .97) for x, z in upper], 2.32, 2.37, DECK, axis='Y'))
    for side in (-1, 1):
        for z, x in ((-10.8, 1.85), (-5.2, 2.55), (-3.6, 2.5), (5.6, 1.6)):
            s.add(tube([(side * x, deck(z) - .05, z), (side * x, 2.2, z)], .06, WHITE, sides=4))
        rails(s, [(side * x * .97, 2.34, z * .985) for x, z in ((1.9, -11.2), (2.55, -8.0), (3.0, -2.0), (3.0, 2.0),
                                                                (2.2, 5.4), (1.3, 6.1))], .56, 11)
    rails(s, [(-1.7, 2.34, -11.03), (1.7, 2.34, -11.03)], .56, 4)
    rails(s, [(-1.14, 2.34, 6.0), (1.14, 2.34, 6.0)], .56, 3)
    # Skylight roof over the saloon.
    s.add(box((0, 2.56, -7.6), (1.7, .42, 3.4), WHITE))
    s.add(box((0, 2.82, -7.6), (2.0, .12, 3.7), RED, bevel=.03))
    for side in (-1, 1):
        for k in range(5):
            s.add(pane((side * .83, 2.57, -9.0 + k * .7), (side, 0, 0), .46, .24, RED, .06))
    # Pilot house with a domed cap.
    z = .2
    s.add(box((0, 2.82, z), (1.9, .98, 1.75), WHITE))
    for side in (-1, 1):
        for dz in (-.4, .4):
            s.add(pane((side * .93, 2.93, z + dz), (side, 0, 0), .66, .56, RED))
    for x in (-.58, 0, .58):
        s.add(pane((x, 2.93, z + .855), (0, 0, 1), .54, .56, RED))
    s.add(pane((0, 2.86, z - .855), (0, 0, -1), .6, .78, GOLD))
    s.add(extrude([(-1.18, z - 1.1), (1.18, z - 1.1), (1.18, z + .85), (.7, z + 1.22), (-.7, z + 1.22),
                   (-1.18, z + .85)], 3.29, 3.44, RED, axis='Y'))
    s.add(lathe([(1.0, 0), (.88, .22), (.55, .42), (.14, .5), (.1, .62), (0, .72)], 8,
                [WHITE, WHITE, WHITE, GOLD, GOLD], center=(0, 3.43, z)))

    # Tall stack with a flared crown.
    stack, mouth = funnel(0, 3.0, 2.3, 5.25, .46, .0, body=BLACK, cap=BLACK, bands=((.38, .48, RED), (.55, .6, GOLD)))
    s.add(stack)
    crown = lathe([(.47, -.3), (.66, .06), (.62, .1), (.46, -.14)], 10, [GOLD, GOLD, GOLD, BLACK], center=(0, 5.25, 3.0),
                  closed=True)
    s.add(crown)
    s.add(lathe([(.62, 2.34), (.5, 2.66), (.45, 2.66)], 10, [WHITE, BLACK], center=(0, 0, 3.0)))
    g.socket('smoke-' + str(l * .12), (0, 5.45, 3.0))
    for side in (-1, 1):
        s.add(rig.line((0, 4.7, 3.0), (side * 1.6, 2.36, 4.9), .022))
    for x, z in ((-1.0, 4.3), (1.0, 4.3), (-1.55, -4.4), (1.55, -4.4)):
        s.add(fit.cowl((x, 2.34, z), .68, .14, paint=WHITE, mouth=RED))
    for side in (-1, 1):
        boat_on_davits(s, side, 1.75, 2.34, -3.6, 2.2)

    # -- fore and after decks --------------------------------------------------
    mast_top = 5.1
    s.add(tube([(0, deck(8.6) - .05, 8.6), (0, mast_top, 8.6)], [.11, .05], WOOD, sides=8))
    s.add(lathe([(0, 0), (.08, .06), (0, .14)], 6, fit.BRASS, center=(0, mast_top - .03, 8.6)))
    s.add(rig.yard((-1.1, 4.0, 8.6), (1.1, 4.0, 8.6), .045))
    s.stay((0, mast_top - .1, 8.6), (0, hull.rail_y(.49), 12.3), .02)
    for side in (-1, 1):
        s.add(rig.line((0, mast_top - .2, 8.6), (side * (hull.rail_x(7.2) - .05), hull.rail_y(.288), 7.2), .02))
    s.add(tube([(0, 1.3, 8.6), (0, 2.6, 11.0)], [.07, .04], WOOD, sides=6))
    s.add(rig.line((0, mast_top - .4, 8.6), (0, 2.6, 11.0), .016))
    s.add(fit.coaming(0, 7.2, 1.4, 1.5, deck(7.2), .22))
    s.add(fit.capstan(0, 9.9, deck(9.9), .26))
    for x, z in ((-1.25, 6.9), (1.3, 7.5)):
        s.add(fit.crate(x, deck(z), z, (.65, .52, .65), angle=.3))
    s.add(fit.barrel(1.4, deck(6.6), 6.6, .25), fit.coil(-.8, deck(10.4), 10.4, .3))
    for side in (-1, 1):
        ax = hull.side_x(10.9, .7) + .1
        s.add(fit.anchor((side * ax, hull.rail_y(.436) - .08, 10.9), .85, normal=(side, 0, .35)))
    for side in (-1, 1):
        rails(s, [(side * (hull.rail_x(z) - .06), hull.rail_y(z / l), z) for z in (-12.1, -10.6, -8.4)], .5, 5,
              rail=TEAK, post=WHITE, radius=.04)
    for side in (-1, 1):
        for z in (-8.6, 6.2, 9.2):
            s.add(porthole(hull, z, .42, side, .14))

    s.hatch(width=1.2, length=1.4)
    s.flag(RED, 2.1, 1.25, staff=(0, deck(-8.0) + 1.9, -8.0), stripe=WHITE, emblem=GOLD)
    s.add(tube([(0, 2.7, -8.0), (0, 3.2, -8.0)], .07, fit.BRASS, sides=5))
    fit.rudder(g, hull, -.47 * l, .7, 1.2, .16, RED, BLACK)
    s.anchors(helm=2.42, helm_z=.2)
    fit.damage(g, hull, [(1, -l * .3, .3, .36), (1, l * .25, .34, .34), (-1, -l * .28, .32, .36),
                         (-1, l * .3, .36, .34)])


# -- ocean steamer ---------------------------------------------------------------

def ocean_steamer(s):
    g, l, w = s.g, s.l, s.w
    hull = s.build_hull(Hull(
        l, plan=[(-.5, .8), (-.47, 2.0), (-.4, 3.0), (-.26, 3.72), (-.08, 3.95), (.14, 3.95), (.28, 3.45),
                 (.38, 2.45), (.45, 1.3), (.5, .1)],
        keel=[(-.5, -.1), (-.45, -.6), (-.4, -1.0), (.35, -1.02), (.47, -.95), (.5, -.8)],
        decks=[(-.5, 1.45, 2.05), (-.355, .577, 1.5), (.31, 1.6, 2.2)],
        strakes=[(.3, 0, BLACK), (.62, 0, BLACK), (1.2, 0, BLACK), (1.3, .03, GOLD)],
        sheer=(.75, .35), bottom='#a63a2c', boot=WHITE, upper=BLACK, cap=(TEAK, .09), inside=WHITE, deck=DECK,
        rake=(.55, 2.4), wall=.14, camber=.05, cap_band=.11, cap_paint=WHITE,
        section=dict(bilge=.28, waterline=.96, max_y=.6, tumble=.02, fine=.26, keel_width=.1),
        stations=[-.5, -.47, -.4, -.3, -.16, .04, .22, .37, .43, .47, .5]))
    s.add(hull.cap_rail(-.497, .497, TEAK))
    s.add(hull.stem(.12, BLACK, top=.12), hull.keel(.1, '#6e2a20'))
    deck = s.deck
    s.guns(bore=.15, carriage='#46555f', breech=w * .29, muzzle=w * .575,
           port=dict(w=.6, h=.54, lid=BLACK, outside=BLACK))
    for side in (-1, 1):
        for z in (-14.8, -11.6, -4.6, 4.4, 10.2, 13.4):
            s.add(porthole(hull, z, .72, side, .2))

    def tier(za, zb, half, low, high, windows, w_h=.56, ends=(-.62, 0, .62)):
        mid, length = (za + zb) / 2, zb - za
        s.add(box((0, (low + high) / 2, mid), (half * 2, high - low, length), WHITE, bevel=.05))
        for side in (-1, 1):
            for k in range(windows):
                z = za + length * (k + .5) / windows
                s.add(pane((side * (half - .02), low + (high - low) * .55, z), (side, 0, 0), min(.66, length / windows * .66),
                           w_h, '#4a5358', .06))
        for end, normal in ((za, -1), (zb, 1)):
            for x in [half * e for e in ends]:
                s.add(pane((x, low + (high - low) * .55, end - normal * .02), (0, 0, normal), .55, w_h, '#4a5358', .06))

    floor = deck(2.0) - .1
    tier(-4.5, 9.4, 1.95, floor, 1.92, 10)
    s.add(box((0, 1.99, 2.45), (6.0, .15, 14.6), WHITE))
    s.add(box((0, 2.06, 2.45), (5.8, .05, 14.3), DECK))
    for side in (-1, 1):
        for z in (-4.3, 0.2, 4.7, 9.2):
            s.add(tube([(side * 2.82, deck(z) - .05, z), (side * 2.82, 1.95, z)], .05, WHITE, sides=4))
        rails(s, [(side * 2.9, 2.06, -4.75), (side * 2.9, 2.06, 9.65)], .52, 9, radius=.04)
    rails(s, [(-2.74, 2.06, -4.75), (2.74, 2.06, -4.75)], .52, 4, radius=.04)
    tier(-4.2, 7.8, 1.45, 2.05, 3.0, 6, .46, ends=(-.55, .55))
    s.add(box((0, 3.05, 1.8), (3.3, .13, 12.4), RED, bevel=.03))
    # Navigating bridge with open wings, wheelhouse on top.
    s.add(box((0, 3.14, 8.3), (6.4, .13, 1.3), WHITE))
    for side in (-1, 1):
        s.add(tube([(side * 3.0, 2.04, 8.3), (side * 3.0, 3.1, 8.3)], .06, WHITE, sides=4))
        s.add(box((side * 3.14, 3.52, 8.3), (.09, .66, 1.22), WHITE))
        s.add(box((side * 3.14, 3.34, 8.99), (.18, .22, .09), BLACK))
        s.add(box((side * 3.14, 3.34, 9.05), (.1, .13, .06), '#d03a2e' if side < 0 else '#2ea45c', material=3))
    s.add(box((0, 3.5, 8.94), (6.3, .6, .08), WHITE))
    s.add(tube([(-3.18, 3.84, 8.96), (3.18, 3.84, 8.96)], .06, TEAK, sides=4))
    s.add(box((0, 3.72, 7.95), (2.1, 1.05, 1.1), WHITE))
    for x in (-.68, 0, .68):
        s.add(pane((x, 3.86, 8.51), (0, 0, 1), .6, .5, TEAK))
    for side in (-1, 1):
        s.add(pane((side * 1.03, 3.86, 7.95), (side, 0, 0), .7, .5, TEAK))
    s.add(box((0, 4.31, 7.95), (2.35, .13, 1.36), RED, bevel=.04))

    for z, key in ((0, 'smoke-0'), (l * .16, 'smoke-' + str(l * .16))):
        stack, mouth = funnel(0, z, 3.08, 6.5, .88, .09)
        s.add(stack)
        s.add(tube([(0, 3.05, z + 1.05), (0, 5.6, z + .62)], .08, BLACK, sides=5))
        g.socket(key, tuple(mouth))
        for side in (-1, 1):
            for dz in (-.6,):
                s.add(rig.line((side * .68, 5.3, z - .2), (side * 1.42, 3.1, z + dz), .022))
    for x, z in ((-1.0, 2.7), (1.0, 2.7), (1.05, -2.1)):
        s.add(fit.cowl((x, 3.1, z), .72, .17, paint=WHITE, mouth=RED))
    for side in (-1, 1):
        for z in (-1.3, 3.0):
            boat_on_davits(s, side, 2.25, 2.06, z, 3.3)

    # -- well decks, forecastle and poop -----------------------------------------
    for z, facing in ((-.355 * l, 1), (.31 * l, -1)):
        s.bulkhead(z, facing, door=(.7, .8), windows=(-1.8, 1.8), frame=TEAK, wood='#5a3624')
        s.ladder(-2.55, z, facing, run=1.0, width=.6, handrail=False)
        s.break_rail(z, facing, [(-2.88, -2.22)], height=.55, rail=TEAK, post=WHITE)
    after = deck(-9.3) - .1
    tier(-11.2, -7.6, 1.55, after, after + 1.2, 3, .5, ends=(0,))
    s.add(box((0, after + 1.25, -9.4), (3.5, .13, 4.0), RED, bevel=.03))
    s.add(box((0, after + 1.5, -9.4), (1.3, .4, 1.6), WHITE, bevel=.05))
    s.add(box((0, after + 1.74, -9.4), (1.5, .1, 1.8), TEAK))
    s.add(fit.coaming(0, 10.9, 1.8, 1.6, deck(10.9), .3, '#4c5a62', bars=False))
    for z in (-10.0, 12.4):
        s.add(box((0, deck(z) + .22, z), (.9, .46, .5), '#46555f', bevel=.04))
        s.add(lathe([(.16, -.75), (.22, -.6), (.22, .6), (.16, .75)], 8, STEEL, axis='X',
                    center=(0, deck(z) + .48, z), material=1))
    for mz, forward in ((13.2, -1), (-12.6, 1)):
        heel = deck(mz) - .06
        s.add(tube([(0, heel, mz), (0, 6.3, mz - .18)], [.16, .06], WOOD, sides=8))
        s.add(lathe([(0, 0), (.09, .07), (0, .17)], 6, fit.BRASS, center=(0, 6.25, mz - .18)))
        s.add(rig.yard((-1.3, 5.2, mz - .12), (1.3, 5.2, mz - .12), .05))
        for side in (-1, 1):
            s.add(rig.line((0, 5.7, mz - .15), (side * (hull.rail_x(mz - 1.2) - .06), hull.rail_y((mz - 1.2) / l),
                                                mz - 1.2), .022))
            s.add(tube([(side * .2, heel + .7, mz), (side * 1.6, 3.3, mz + forward * 2.2)], [.08, .05], BUFF, sides=5))
            s.add(rig.line((0, 4.9, mz - .12), (side * 1.6, 3.3, mz + forward * 2.2), .018))
    s.stay((0, 6.2, 13.02), (0, hull.rail_y(.49), 18.6), .028)
    s.stay((0, 6.2, 13.02), (0, 6.2, -12.78), .022)
    s.stay((0, 6.2, -12.78), (0, hull.rail_y(-.47) + .1, -17.9), .028)
    # Signal hoist dressing the fore stay.
    for k, colour in enumerate((RED, WHITE, BUFF, '#2e5c9a', RED)):
        t = .16 + k * .135
        p = Vector((0, 6.2, 13.02)).lerp(Vector((0, hull.rail_y(.49), 18.6)), t)
        flag = extrude([(p.z - .02, p.y), (p.z - .52, p.y - .06), (p.z - .34, p.y - .4), (p.z + .14, p.y - .42)], -.018,
                       .018, colour, axis='X')
        s.add(flag)
    for side in (-1, 1):
        rails(s, [(side * (hull.rail_x(z) - .07), hull.rail_y(z / l), z) for z in (12.6, 14.6, 16.6)], .5, 3,
              post=WHITE, radius=.04, mid=False)
        rails(s, [(side * (hull.rail_x(z) - .07), hull.rail_y(z / l), z) for z in (-17.8, -16.0, -13.9)], .5, 3,
              post=WHITE, radius=.04, mid=False)
        ax = hull.side_x(16.4, 1.5) + .14
        s.add(fit.anchor((side * ax, 2.3, 16.4), 1.3, normal=(side, 0, .28)))
    s.add(fit.capstan(0, -16.0, deck(-16.0), .3, bars=False))

    s.hatch(width=1.4, length=2.0)
    s.flag(RED, 2.6, 1.5, staff=(0, deck(-l * .32), -l * .32), stripe=WHITE, emblem=GOLD)
    screw(g, (0, -.6, -l * .462), .55)
    fit.rudder(g, hull, -.492 * l, .55, 1.3, .2, '#a63a2c', BLACK)
    s.add(tube([(0, -.6, -l * .44), (0, -.6, -l * .462)], .12, fit.IRON_DARK, sides=6))
    s.add(tube([(0, -.98, -l * .43), (0, -1.0, -l * .497)], .08, fit.IRON_DARK, sides=4))
    s.anchors(helm=3.2, helm_z=7.9)
    fit.damage(g, hull, [(1, -l * .28, .42, .62), (1, l * .15, .4, .52), (-1, -l * .12, .42, .56),
                         (-1, l * .26, .5, .55)])


# -- ironclad -------------------------------------------------------------------

def casemate(s, low, high, base, top, paint):
    """Sloped armour box: two octagonal outlines joined by plate after plate."""
    def split(outline, step):
        result = []
        for (ax, az), (bx, bz) in zip(outline, outline[1:] + outline[:1]):
            result.append(((ax, az), (bx, bz), step))
        return result

    faces, verts, paints = [], [], []
    count = len(low)
    for i in range(count):
        a0, b0 = Vector((low[i][0], base, low[i][1])), Vector((low[(i + 1) % count][0], base, low[(i + 1) % count][1]))
        a1, b1 = Vector((high[i][0], top, high[i][1])), Vector((high[(i + 1) % count][0], top, high[(i + 1) % count][1]))
        plates = max(1, round((b0 - a0).length / 1.7))
        for k in range(plates):
            corners = [a0.lerp(b0, k / plates), a0.lerp(b0, (k + 1) / plates), a1.lerp(b1, (k + 1) / plates),
                       a1.lerp(b1, k / plates)]
            start = len(verts)
            verts += corners
            faces.append(tuple(range(start, start + 4)))
            paints.append(tone(paint, (1.0, 1.09, .93)[(k + i) % 3]))
    for outline, y, colour, flip in ((high, top, tone(paint, .82), False), (low, base, tone(paint, .7), True)):
        start = len(verts)
        ring = []
        for i in range(count):
            a, b = Vector((outline[i][0], y, outline[i][1])), Vector((outline[(i + 1) % count][0], y,
                                                                      outline[(i + 1) % count][1]))
            plates = max(1, round((Vector((low[(i + 1) % count][0], 0, low[(i + 1) % count][1]))
                                   - Vector((low[i][0], 0, low[i][1]))).length / 1.7))
            ring += [a.lerp(b, k / plates) for k in range(plates)]
        verts += ring
        order = list(range(start, start + len(ring)))
        faces.append(tuple(order if flip else order[::-1]))
        paints.append(colour)
    return Solid(verts, faces, paints).clean(.001).recalc()


def rivet(at, normal, r, paint):
    n = Vector(normal).normalized()
    a = n.orthogonal().normalized()
    b = n.cross(a)
    base = Vector(at) - n * r * .2
    points = [base + a * r, base + b * r, base - a * r, base - b * r, base + n * r * .9]
    return Solid(points, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)], paint, 1)


def ironclad(s):
    g, l, w = s.g, s.l, s.w
    iron, seam, brass, rust = '#66767f', '#2c353b', '#d0a44a', '#9c4a34'
    planks = '#a08260'
    hull = s.build_hull(Hull(
        l, plan=[(-.5, 1.5), (-.44, 2.6), (-.32, 3.35), (-.12, 3.62), (.14, 3.62), (.3, 3.2), (.4, 2.3), (.46, 1.35),
                 (.5, .14)],
        keel=[(-.5, -.35), (-.42, -1.0), (.36, -1.04), (.45, -1.0), (.5, -.9)],
        decks=[(-.5, .577, .92)],
        strakes=[(.24, 0, iron), (.38, .09, seam), (.56, .09, seam), (.62, 0, seam)],
        sheer=(.42, .14), bottom=rust, boot=seam, upper=iron, cap=(seam, .09), inside=tone(iron, .82),
        deck=planks, rake=(-.5, 1.0), wall=.13, camber=.05, cap_band=.1, cap_paint=brass,
        section=dict(bilge=.26, waterline=.97, max_y=.4, tumble=.03, fine=.22, keel_width=.12),
        stations=[-.5, -.47, -.41, -.3, -.12, .08, .24, .34, .42, .47, .5]))
    s.add(hull.cap_rail(-.495, .495, seam))
    s.add(hull.stem(.13, seam, top=.1), hull.stem(.1, seam, stern=True), hull.keel(.11, '#5c2a1f'))
    deck = s.deck
    # The ram: a long iron beak just under the water.
    s.add(extrude([(12.4, -1.0), (15.0, -.45), (12.9, .05), (12.4, .1)], -.16, .16, seam, axis='X'))
    s.add(extrude([(13.0, -.72), (15.15, -.45), (13.0, -.18)], -.24, .24, '#2a3035', axis='X'))

    base, top = .5, 2.55
    low = [(-2.2, -9.0), (2.2, -9.0), (3.42, -7.0), (3.42, 6.6), (2.1, 8.9), (-2.1, 8.9), (-3.42, 6.6), (-3.42, -7.0)]
    high = [(-1.25, -7.7), (1.25, -7.7), (2.1, -6.4), (2.1, 6.0), (1.2, 7.4), (-1.2, 7.4), (-2.1, 6.0), (-2.1, -6.4)]
    s.add(casemate(s, low, high, base, top, iron))
    # Belts and rivet rows.
    for outline_low, outline_high in ((low, high),):
        for t, r, paint in ((.0, .13, seam), (1.0, .11, brass)):
            ring = [(a[0] + (b[0] - a[0]) * t, base + (top - base) * t + (.12 if t == 0 else 0),
                     a[1] + (b[1] - a[1]) * t) for a, b in zip(outline_low, outline_high)]
            for p, q in zip(ring, ring[1:] + ring[:1]):
                s.add(tube([p, q], r, paint, sides=4))
    slope = Vector((top - base, 3.42 - 2.1, 0)).normalized()
    for side in (-1, 1):
        normal = (side * slope.x, slope.y, 0)
        for y, step in ((.78, .62), (2.3, .62)):
            x = 3.42 - (y - base) * (3.42 - 2.1) / (top - base)
            count = 21
            for k in range(count):
                z = -6.3 + k * step
                s.add(rivet((side * x, y, z), normal, .075, brass if y > 2 else STEEL))
    # Gun ports with their shutters triced up.
    for side in (-1, 1):
        normal = Vector((side * slope.x, slope.y, 0))
        for i in range(4):
            z = (i - 1.5) * l * .12
            y = 1.05
            x = 3.42 - (y - base) * (3.42 - 2.1) / (top - base)
            frame = fit.window(.95, .82, frame=seam, glass='#0b0e10', depth=.1, border=.16, mullion=False)
            frame.move((0, 0, .025))
            flap = box((0, -.36, 0), (.96, .7, .09), tone(iron, .9))
            flap.rotate(-1.25, 'X').move((0, .45, .08))
            frame.add(flap, box((0, .42, .06), (1.1, .13, .16), seam))
            s.add(fit.placed(frame, (side * x, y, z), normal))
    # Stern scuttles in the after face of the casemate.
    for x in (-1.25, 1.25):
        s.add(porthole_flat((x, 1.5, -8.38), (0, .5, -1), .2, brass))
    s.guns(bore=.17, carriage='#3c474d', breech=w * .27, muzzle=w * .575, port=None)

    # -- casemate roof ----------------------------------------------------------
    roof = top
    s.add(box((0, roof + .03, -.2), (3.3, .09, 12.0), planks))
    for z in (-5.2, -1.4, 5.0):
        s.add(fit.coaming(0, z, 1.5, 1.3, roof + .06, .18, seam, bars=True))
    rail_points = [(-1.95, roof, -6.3), (-1.95, roof, 5.85), (-1.1, roof, 7.2), (1.1, roof, 7.2), (1.95, roof, 5.85),
                   (1.95, roof, -6.3), (1.2, roof, -7.5), (-1.2, roof, -7.5), (-1.9, roof, -6.45)]
    s.add(fit.railing(rail_points, .55, 22, rail=brass, post=seam, radius=.04, sink=.06))
    # Pilot house with vision slits.
    s.add(lathe([(.98, 0), (.86, .85), (.98, .9), (.98, 1.02), (.66, 1.3), (0, 1.38)], 8,
                [iron, brass, seam, tone(iron, 1.1), tone(iron, 1.1)], center=(0, roof, 6.1)))
    for k in range(8):
        a = tau * (k + .5) / 8
        normal = Vector((cos(a), .12, -sin(a)))
        s.add(fit.placed(box((0, 0, 0), (.42, .14, .09), '#0b0e10'), (cos(a) * .85, roof + .55, 6.1 - sin(a) * .85),
                         normal))
    stack, mouth = funnel(0, l * .12, roof, 5.55, .72, .0, body=BLACK, cap=BLACK, bands=((.5, .62, RED),))
    s.add(stack)
    s.add(lathe([(1.05, 0), (1.0, .16), (.76, .5), (.73, .5)], 10, [seam, seam, brass], center=(0, roof, l * .12)))
    g.socket('smoke-' + str(l * .12), tuple(mouth))
    for side in (-1, 1):
        for dz in (-1.7, 1.5):
            s.add(rig.line((side * .68, 4.7, l * .12), (side * 1.85, roof + .05, l * .12 + dz), .026))
    for x, z in ((-1.3, 2.0), (1.3, 2.0), (-1.3, -3.3)):
        s.add(fit.cowl((x, roof + .03, z), .9, .2, paint=iron, mouth=RED))
    for side in (-1, 1):
        s.add(fit.boat(3.0, 1.0, .5, hull=WHITE, trim=WOOD, cover='#d8cfb4').move((side * 2.55, 2.62, -2.9)))
        for dz in (-1.0, 1.0):
            s.add(tube([(side * 1.8, roof - .1, -2.9 + dz), (side * 1.95, 3.4, -2.9 + dz),
                        (side * 2.6, 3.55, -2.9 + dz), (side * 2.6, 3.1, -2.9 + dz)], .07, seam, sides=4))
    s.add(fit.barrel(-1.2, roof + .05, -6.6, .25), fit.barrel(1.2, roof + .05, -6.6, .25))

    # -- foredeck turret and after deck -------------------------------------------
    y = deck(10.4) - .04
    s.add(lathe([(1.18, 0), (1.18, .16), (1.02, .18), (1.02, .92), (.86, 1.12), (0, 1.2)], 12,
                [seam, seam, iron, brass, tone(iron, 1.1)], center=(0, y, 10.4)))
    for x in (-.32, .32):
        s.add(lathe([(.15, 0), (.11, 1.3), (.16, 1.36), (.16, 1.5), (.08, 1.5), (0, 1.3)], 8,
                    [fit.IRON_DARK] * 4 + ['#0b0e10'], axis='Z', center=(x, y + .6, 11.05), material=[1, 1, 1, 1, 0]))
    s.add(fit.capstan(0, -10.7, deck(-10.7), .32))
    for side in (-1, 1):
        for z in (-11.7, -10.2, 9.3, 11.7):
            x = hull.rail_x(z) - .28
            s.add(lathe([(.12, -.03), (.1, .24), (.16, .3), (0, .34)], 6, fit.IRON_DARK, center=(side * x, deck(z), z)))
        ax = hull.side_x(11.4, .55) + .08
        s.add(fit.anchor((side * ax, hull.rail_y(.42) + .02, 11.4), 1.0, normal=(side, .2, .4)))
    s.add(fit.coil(1.4, deck(-10.0), -10.0, .4), fit.coil(-1.3, deck(9.6), 9.6, .34))
    for side in (-1, 1):
        for k in range(14):
            z = -10.6 + k * 1.65
            at, normal = hull.point(z, .47, side, .09)
            s.add(rivet(at, normal, .085, STEEL))

    roof_hatch = roof + .2
    s.locker(.84, -3.51, 1.0, 1.1, roof_hatch, paint=tone(iron, 1.15), frame=seam)
    s.flag(RED, 2.2, 1.3, staff=(0, deck(-8.64), -l * .32 - .5), z=-l * .32, stripe=WHITE, emblem=GOLD)
    screw(g, (0, -.6, -l * .452), .7)
    fit.rudder(g, hull, -.487 * l, .25, 1.15, .2, rust, seam)
    s.add(tube([(0, -.6, -l * .425), (0, -.6, -l * .452)], .12, fit.IRON_DARK, sides=6))
    s.add(tube([(0, -.98, -l * .41), (0, -1.0, -l * .492)], .08, fit.IRON_DARK, sides=4))
    s.anchors(helm=roof + .12, helm_z=4.6)
    fit.damage(g, hull, [(1, -l * .32, .34, .4), (1, l * .3, .34, .4), (-1, -l * .28, .34, .42),
                         (-1, l * .34, .4, .4)])


def porthole_flat(at, normal, r, rim):
    ring = lathe([(r, -.06), (r, .06), (r * .66, .06), (0, .03)], 6, [rim, rim, fit.GLASS], axis='Z', material=[1, 1, 2])
    return fit.placed(ring, at, normal)


def steamer(entry):
    s = Ship(entry)
    {'paddle-steamer': paddle_steamer, 'ocean-steamer': ocean_steamer, 'ironclad': ironclad}[s.design](s)
    return s.g, None, None
