"""Guns, shot and submarine weapons of the maritime equipment (MIT).

The iron and the red carriage paint match the guns of the ships: one foundry.
"""
from math import sin, cos, pi, tau
import bmesh
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude, loft, tone
from gear_common import (BLACK, BRASS, BRASS_DARK, BRASS_LIGHT, IRON, IRON_DARK, IRON_LIGHT, RED, ROPE, ROPE_DARK,
    SILVER, STEEL, WOOD, WOOD_DARK, WOOD_LIGHT, hoop, ring_of_rivets, rivet, rope)

CARRIAGE = '#8d2f27'
BARREL = '#39444c'


def _side(item):
    """A part authored on +X together with its mirror image."""
    return item.pair()


def _barrel(rows, sides, paints, y):
    """Cast gun tube along Z: ``rows`` = (radius, z); the bore is the last bands."""
    return lathe(rows, sides, paints, axis='Z', center=(0, y, 0), material=1)


def cannon(entry):
    g = Mesh(entry['id'])
    y = .65
    red, trim = CARRIAGE, tone(CARRIAGE, .72)
    # stepped cheeks, arched underneath
    cheek = [(.44, .25), (.44, .55), (.39, .615), (-.31, .615), (-.325, .545), (-.40, .545), (-.415, .475),
             (-.47, .475), (-.47, .25), (-.24, .25), (-.18, .31), (.13, .31), (.19, .25)]
    side = extrude(cheek, .178, .282, red, axis='X', bevel=.012)
    # iron bands let into the cheeks, bolts on their heads
    for z, top in ((.33, .615), (-.105, .615), (-.405, .475)):
        side.add(box((.23, (top + .30) / 2, z), (.116, top - .30 + .014, .038), IRON_DARK, material=1))
        side.add(rivet((.289, .355, z), (1, 0, 0), .018))
        side.add(rivet((.289, top - .05, z), (1, 0, 0), .018))
    # eye bolts for the tackles
    for z in (-.03, -.27):
        side.add(tube([(.283, .42, z - .03), (.318, .43, z), (.283, .42, z + .03)], .011, IRON, sides=4,
                      smooth=3, material=1))
    _side(side).into(g)
    # transoms and the bed under the breech
    box((0, .40, .37), (.37, .2, .07), trim, bevel=.012).into(g)
    box((0, .345, -.29), (.37, .09, .30), WOOD_DARK, bevel=.012).into(g)
    # quoin with its handle
    extrude([(-.455, .385), (-.17, .385), (-.17, .418), (-.455, .474)], -.085, .085, WOOD_LIGHT, axis='X',
            bevel=.008).into(g)
    tube([(0, .43, -.44), (0, .433, -.515)], [.022, .03], WOOD, sides=6).into(g)
    # axle trees and solid elm trucks with linch pins
    for z, r in ((.28, .19), (-.32, .16)):
        box((0, max(r, .2), z), (.66, .12, .12), WOOD_DARK, bevel=.014).into(g)
        truck = lathe([(.05, .30), (r * .82, .30), (r, .318), (r, .392), (r * .82, .41), (r * .5, .41),
                       (r * .44, .43), (.05, .43)], 12,
                      [WOOD, tone(WOOD, .82), tone(WOOD, .82), tone(WOOD, .82), WOOD, WOOD_DARK, WOOD_DARK],
                      axis='X', center=(0, r, z))
        truck.add(lathe([(.048, .42), (.048, .49), (.03, .505), (0, .505)], 8, IRON, axis='X',
                        center=(0, r, z), material=1))
        truck.add(box((.487, r + .02, z), (.024, .12, .026), BRASS, bevel=.006, material=1))
        for k in range(4):
            a = pi / 4 + k * pi / 2
            truck.add(rivet((.41, r + r * .66 * sin(a), z + r * .66 * cos(a)), (1, 0, 0), .014, IRON))
        _side(truck).into(g)
    # slack side tackle lying on the deck behind the carriage
    path = [(.30, .42, -.03), (.305, .25, -.07), (.25, .04, -.13), (.22, .032, -.34), (.19, .032, -.49),
            (0, .032, -.505), (-.19, .032, -.49), (-.22, .032, -.34), (-.25, .04, -.13), (-.305, .25, -.07),
            (-.30, .42, -.03)]
    rope(path, .022, smooth=2).into(g)

    # -- the gun ----------------------------------------------------------
    g.recoil = .16
    g.moving_part('barrel', (0, y, 0), 'recoil', (0, 0, 1))
    ring, iron = tone(BARREL, 1.28), BARREL
    rows = [(0, -.54), (.042, -.535), (.056, -.508), (.032, -.478), (.062, -.462), (.135, -.452), (.178, -.428),
            (.178, -.39), (.162, -.378), (.156, -.215), (.172, -.203), (.172, -.165), (.148, -.153),
            (.14, .095), (.154, .108), (.154, .142), (.128, .155), (.108, .60), (.122, .612), (.122, .636),
            (.104, .65), (.102, .695), (.14, .742), (.144, .772), (.13, .80), (.088, .80), (.074, .782),
            (.07, .42), (0, .42)]
    paints = [iron] * (len(rows) - 1)
    for i in (5, 6, 7, 10, 14, 18, 22, 23):
        paints[i] = ring
    paints[-4] = tone(BARREL, 1.6)
    for i in (-3, -2, -1):
        paints[i] = BLACK
    _barrel(rows, 12, paints, y).into(g)
    # vent boss and breeching loop
    lathe([(.028, y + .14), (.022, y + .185), (0, y + .185)], 8, BRASS, center=(0, 0, -.31), material=1).into(g)
    tube([(0, y + .03, -.49), (0, y + .095, -.515), (0, y + .12, -.478), (0, y + .095, -.44), (0, y + .05, -.44)],
         .018, ring, sides=6, smooth=3, material=1).into(g)
    # trunnions with their cap squares
    lathe([(0, -.318), (.052, -.318), (.058, -.305), (.058, .305), (.052, .318), (0, .318)], 10, ring,
          axis='X', center=(0, .63, 0), material=1).into(g)
    arch = [(cos(a) * .088, .63 + sin(a) * .088) for a in (i * pi / 6 for i in range(7))]
    arch = [(.125, .608), (.125, .632)] + arch + [(-.125, .632), (-.125, .608), (-.05, .608)]
    arch += [(cos(a) * .05, .63 + sin(a) * .05) for a in (pi - i * pi / 4 for i in range(5))]
    arch += [(.05, .608)]
    cap = extrude(arch, .186, .272, BRASS, axis='X', material=1)
    for z in (-.104, .104):
        cap.add(rivet((.229, .632, z), (0, 1, 0), .016, IRON_DARK))
    _side(cap).into(g)
    g.socket('muzzle', (0, y, .82), g.part)
    g.part = 'body'
    return g


def _slide(g, rail_low, rail_high, top):
    """Swivel head with a dovetail rail on which the gun recoils (body)."""
    box((0, top - .048, -.02), (.13, .075, .2), IRON, bevel=.016, material=1).into(g)
    mid, length = (rail_low + rail_high) / 2, rail_high - rail_low
    box((0, top, mid), (.075, .034, length), IRON_DARK, bevel=.007, material=1).into(g)
    for z in (rail_low + .012, rail_high - .012):
        box((0, top + .016, z), (.096, .052, .026), BRASS, bevel=.006, material=1).into(g)


def _post(g, radius, low, top, paint):
    """Turned oak post in an iron deck socket."""
    lathe([(radius, low), (radius, low + .03), (radius - .025, low + .05), (.13, low + .055),
           (.12, low + .1), (.082, low + .105)], 8, [IRON_DARK, IRON_DARK, IRON, IRON, IRON_DARK],
          material=1).into(g)
    for i in range(4):
        a = pi / 4 + i * pi / 2
        rivet(((radius - .055) * cos(a), low + .052, (radius - .055) * sin(a)), (0, 1, 0), .022).into(g)
    lathe([(.08, low + .095), (.098, low + .13), (.072, low + .19), (.068, top - .075), (.095, top - .05),
           (.095, top - .01)], 10, paint).into(g)
    lathe([(.108, top - .022), (.108, top + .004), (.07, top + .014)], 10, [BRASS, BRASS], material=1).into(g)


def swivel_gun(entry):
    g = Mesh(entry['id'])
    y = .65
    _post(g, .272, 0, .43, WOOD)
    lathe([(.06, .435), (.05, .49)], 8, IRON, material=1).into(g)
    _slide(g, -.40, .15, .50)
    g.recoil = .07
    g.moving_part('barrel', (0, y, 0), 'recoil', (0, 0, 1))
    box((0, .532, 0), (.122, .05, .15), IRON, bevel=.01, material=1).into(g)
    # yoke: one forged U around the gun
    yoke = [(-.152, .682), (-.114, .682), (-.114, .575), (-.072, .545), (.072, .545), (.114, .575), (.114, .682),
            (.152, .682), (.152, .56), (.09, .515), (-.09, .515), (-.152, .56)]
    extrude(yoke, -.038, .038, IRON_DARK, axis='Z', material=1, bevel=.008).into(g)
    lathe([(0, -.182), (.03, -.182), (.036, -.168), (.036, .168), (.03, .182), (0, .182)], 8, BRASS, axis='X',
          center=(0, y, 0), material=1).into(g)
    ring, iron = tone(BARREL, 1.28), BARREL
    rows = [(0, -.245), (.03, -.24), (.04, -.215), (.026, -.2), (.082, -.19), (.104, -.17), (.104, -.13),
            (.092, -.12), (.089, .055), (.1, .066), (.1, .1), (.082, .11), (.064, .68), (.072, .69), (.063, .705),
            (.064, .735), (.089, .765), (.092, .785), (.082, .80), (.05, .80), (.04, .785), (.036, .5), (0, .5)]
    paints = [iron] * (len(rows) - 1)
    for i in (4, 5, 9, 12, 16, 17):
        paints[i] = ring
    paints[-4] = tone(BARREL, 1.6)
    for i in (-3, -2, -1):
        paints[i] = BLACK
    _barrel(rows, 12, paints, y).into(g)
    # tiller with wooden grip
    tube([(0, y, -.225), (0, y - .012, -.28), (0, y - .065, -.345)], [.022, .019], IRON, sides=6, smooth=4,
         material=1).into(g)
    tube([(0, y - .055, -.335), (0, y - .08, -.358), (0, y - .1, -.378), (0, y - .112, -.392)],
         [.022, .036, .034, .014], WOOD, sides=8).into(g)
    # vent, sights
    lathe([(.022, y + .08), (.018, y + .118), (0, y + .118)], 6, BRASS, center=(0, 0, -.1), material=1).into(g)
    box((0, y + .11, .77), (.018, .06, .026), BRASS, bevel=.004, material=1).into(g)
    g.socket('muzzle', (0, y, .82), g.part)
    g.part = 'body'
    return g


def _head_outline(tip, length):
    """Two-flue harpoon head in (z, x) seen from above."""
    base = tip - length
    return [(0, tip), (.045, tip - length * .42), (.115, base - .005), (.066, base + .038), (.026, base + .075),
            (.022, base - .03), (-.022, base - .03), (-.026, base + .075), (-.066, base + .038),
            (-.115, base - .005), (-.045, tip - length * .42)]


def _harpoon(y, start, tip, head=.25):
    """Shaft with a barbed forged head, lying along +Z."""
    out = tube([(0, y, start), (0, y, tip - head)], [.024, .019], IRON_LIGHT, sides=6, material=1)
    blade = extrude(_head_outline(tip, head), y - .012, y + .012, SILVER, axis='Y', material=1)
    out.add(blade)
    out.add(extrude([(tip - head - .02, y), (tip - head * .55, y + .038), (tip - .02, y), (tip - head * .55, y - .038)],
                    -.007, .007, STEEL, axis='X', material=1))
    out.add(lathe([(.02, tip - head - .045), (.033, tip - head - .02), (.022, tip - head + .06)], 6, IRON,
                  axis='Z', center=(0, y, 0), material=1))
    return out


def harpoon(entry):
    g = Mesh(entry['id'])
    y = .65
    # planked gun platform
    widths = (.212, .212, .212, .212, .212)
    for i, w in enumerate(widths):
        x = -.53 + i * .212
        box((x + w / 2, .032, -.02), (w - .006, .064, .9 - (.018 if i % 2 else 0)),
            tone(WOOD, (1.0, .9, 1.08, .94, 1.02)[i]), bevel=.012).into(g)
        for z in (-.39, .35):
            rivet((x + w / 2, .065, z), (0, 1, 0), .016, IRON_DARK).into(g)
    for z in (-.3, .26):
        box((0, .012, z), (1.02, .024, .09), WOOD_DARK).into(g)
    _post(g, .235, .06, .46, WOOD_DARK)
    _slide(g, -.40, .17, .52)
    # line tub with the neatly coiled whale line
    tx, tz = -.365, -.16
    tub = lathe([(0, .06), (.132, .06), (.15, .235), (.13, .235), (.12, .1), (0, .1)], 12,
                [WOOD_DARK, WOOD, WOOD_LIGHT, WOOD_DARK, WOOD_DARK], center=(tx, 0, tz))
    tub.into(g)
    for low, high in ((.085, .11), (.19, .215)):
        hoop(.153, .132, low, high, 12, IRON_DARK, center=(tx, 0, tz)).into(g)
    lathe([(0, .098), (.122, .098), (.122, .19), (0, .2)], 10, ROPE_DARK, center=(tx, 0, tz)).into(g)
    for radius, height, shade in ((.104, .208, 1.0), (.064, .224, .9), (.026, .232, 1.08)):
        rope([(tx + radius * cos(tau * i / 9), height, tz + radius * sin(tau * i / 9)) for i in range(9)],
             .021, tone(ROPE, shade), sides=5, closed=True).into(g)
    rope([(tx + .07, .2, tz + .06), (tx + .11, .26, tz + .1), (tx + .13, .235, tz + .15), (tx + .12, .09, tz + .19),
          (tx + .08, .08, tz + .3)], .018, smooth=4).into(g)
    # spare harpoon in two chocks
    for z in (-.27, .2):
        box((.38, .1, z), (.12, .08, .07), WOOD_DARK, bevel=.012).into(g)
    _harpoon(.148, -.45, .46, .2).move((.38, 0, 0)).into(g)
    lathe([(0, -.5), (.035, -.49), (.035, -.44), (.022, -.43)], 6, WOOD_LIGHT, axis='Z',
          center=(.38, .148, 0)).into(g)

    g.recoil = .09
    g.moving_part('barrel', (0, y, 0), 'recoil', (0, 0, 1))
    box((0, .555, -.01), (.118, .06, .17), IRON, bevel=.01, material=1).into(g)
    box((0, .585, 0), (.074, .07, .11), IRON_DARK, bevel=.01, material=1).into(g)
    iron, ring = BARREL, BRASS
    rows = [(0, -.185), (.075, -.185), (.098, -.165), (.098, -.02), (.088, -.008), (.081, .17), (.094, .178),
            (.094, .205), (.078, .214), (.065, .70), (.076, .71), (.076, .735), (.066, .745), (.07, .775),
            (.088, .795), (.088, .82), (.052, .82), (.044, .80), (.04, .55), (0, .55)]
    paints = [iron] * (len(rows) - 1)
    for i in (1, 2, 6, 10, 13, 14):
        paints[i] = ring
    paints[-4] = BRASS_LIGHT
    for i in (-3, -2, -1):
        paints[i] = BLACK
    _barrel(rows, 8, paints, y).into(g)
    # lock: hammer, trigger guard, grip and shoulder stock
    box((0, y + .097, -.11), (.06, .035, .08), BRASS, bevel=.008, material=1).into(g)
    tube([(0, y + .09, -.13), (0, y + .14, -.15), (0, y + .145, -.11)], .017, IRON_DARK, sides=5, smooth=3,
         material=1).into(g)
    stock = extrude([(-.17, .70), (-.30, .66), (-.43, .665), (-.54, .655), (-.54, .515), (-.485, .505),
                     (-.40, .575), (-.34, .565), (-.315, .47), (-.255, .47), (-.235, .585), (-.17, .60)],
                    -.034, .034, WOOD, axis='X', bevel=.012)
    stock.into(g)
    box((0, .585, -.539), (.074, .15, .022), BRASS, bevel=.005, material=1).into(g)
    tube([(0, .60, -.19), (0, .545, -.18), (0, .54, -.13), (0, .575, -.1)], .01, BRASS, sides=4, smooth=3,
         material=1).into(g)
    # the loaded harpoon and its forerunner flaked into the line pan
    _harpoon(y, .56, 1.5, .29).into(g)
    hoop(.04, .016, .88, .91, 8, BRASS, axis='Z', center=(0, y, 0)).into(g)
    box((0, .527, .26), (.07, .03, .42), IRON, material=1).into(g)
    box((0, .49, .42), (.035, .075, .035), IRON, material=1).into(g)
    pan = lathe([(0, .435), (.078, .435), (.105, .475), (.088, .475), (.07, .452), (0, .452)], 10,
                BRASS_DARK, center=(0, 0, .42), material=1)
    pan.into(g)
    lathe([(.02, .448), (.076, .462), (.076, .478), (.052, .492), (.03, .478), (0, .49)], 8,
          [ROPE, ROPE_DARK, ROPE, ROPE_DARK, ROPE], center=(0, 0, .42)).into(g)
    rope([(0, y - .035, .895), (-.045, .59, .86), (-.075, .50, .74), (-.082, .49, .60), (-.062, .485, .49),
          (-.03, .478, .45)], .0135, smooth=5).into(g)
    g.socket('muzzle', (0, y, .82), g.part)
    g.part = 'body'
    return g


def _ball(at, r, paint, turn):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
    bm.verts.index_update()
    ball = Solid([v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], paint, 1)
    bm.free()
    return ball.rotate(turn, 'Y').rotate(turn * .7, 'X').move(at)


def cannonballs(entry):
    g = Mesh(entry['id'])
    cz = -.025
    # planked bed with a chamfered garland around the lowest course
    for i, z in enumerate((-.22, 0, .22)):
        box((0, .03, cz + z), (.70, .06, .216), tone(WOOD, (1.0, .9, 1.07)[i]), bevel=.012).into(g)
    for s in (-1, 1):
        box((s * .34, .075, cz), (.06, .085, .665), CARRIAGE, bevel=.016).into(g)
        box((0, .072, cz + s * .3125), (.64, .079, .05), tone(CARRIAGE, .88), bevel=.014).into(g)
        for z in (-.22, 0, .22):
            rivet((s * .37, .078, cz + z), (s, 0, 0), .02, BRASS).into(g)
        for x in (-.2, .2):
            rivet((x, .075, cz + s * .337), (0, 0, s), .02, BRASS).into(g)
    # brass corner posts with knobs
    for sx in (-1, 1):
        for sz in (-1, 1):
            lathe([(.042, .0), (.042, .125), (.03, .14), (.02, .15), (.038, .172), (.033, .198), (0, .212)], 8,
                  BRASS, center=(sx * .328, 0, cz + sz * .295), material=1).into(g)
    r, d = .104, .201
    paint = ('#343f47', '#2b343b', '#3b474f')
    n = 0
    for level, count in enumerate((3, 2, 1)):
        y = .058 + r + level * d * .712
        for i in range(count):
            for j in range(count):
                x = (i - (count - 1) / 2) * d
                z = cz + (j - (count - 1) / 2) * d
                _ball((x, y, z), r, paint[(i + j * 2 + level) % 3], .4 + n * 1.3).into(g)
                n += 1
    return g


def torpedo(entry):
    g = Mesh(entry['id'])
    brass, steel = BRASS, '#6f828d'
    rows = [(0, -.93), (.045, -.92), (.06, -.84), (.105, -.70), (.157, -.52), (.17, -.505), (.17, -.475),
            (.176, -.46), (.186, -.2), (.186, .22), (.196, .235), (.196, .275), (.186, .29), (.184, .54),
            (.192, .555), (.192, .595), (.182, .61), (.17, .70), (.138, .82), (.09, .91), (.036, .962), (0, .97)]
    paints = [steel] * (len(rows) - 1)
    for i in range(5):
        paints[i] = tone(steel, .8)
    paints[5] = brass
    paints[10] = paints[9] = paints[11] = RED
    paints[9] = steel
    paints[13] = IRON_LIGHT
    paints[14] = IRON_LIGHT
    paints[15] = IRON_LIGHT
    for i in range(16, len(paints)):
        paints[i] = brass
    lathe(rows, 16, paints, axis='Z', material=1).into(g)
    for z, rad in ((-.49, .172), (.575, .194), (.0, .187)):
        ring_of_rivets(10, rad, z, .013, SILVER, axis='Z', start=.2).into(g)
    # hand hole plates on the flank
    for z in (-.25, .12):
        lathe([(.06, .172), (.06, .19), (.048, .197), (0, .199)], 8, tone(steel, .82), center=(0, 0, z),
              material=1).into(g)
        for k in range(4):
            a = pi / 4 + k * pi / 2
            rivet((.037 * cos(a), .197, z + .037 * sin(a)), (0, 1, 0), .009, BRASS_LIGHT).into(g)
    # exploder pin with its whiskers
    tube([(0, 0, .95), (0, 0, 1.0)], .014, SILVER, sides=6, material=1).into(g)
    box((0, 0, .985), (.11, .013, .016), SILVER, material=1).into(g)
    box((0, 0, .985), (.013, .11, .016), SILVER, material=1).into(g)
    # cruciform tail: fins with rudder flaps and the outer tail band
    for k in range(4):
        fin = extrude([(-.82, .05), (-.56, .14), (-.62, .292), (-.79, .292)], -.011, .011, IRON, axis='X',
                      material=1, bevel=.004)
        flap = extrude([(-.868, .062), (-.828, .062), (-.798, .288), (-.858, .288)], -.009, .009, brass,
                       axis='X', material=1)
        fin.add(flap)
        fin.add(box((0, .288, -.73), (.034, .024, .17), IRON_DARK, material=1))
        fin.add(box((0, .17, -.825), (.012, .022, .03), IRON_DARK, material=1))
        fin.rotate(k * pi / 2, 'Z').into(g)
    # contra rotating screws
    for z, hand, phase in ((-.905, 1, pi / 4), (-.968, -1, 0.0)):
        lathe([(.034, z - .024), (.05, z - .012), (.05, z + .014), (.03, z + .026)], 8, BRASS_DARK, axis='Z',
              material=1).into(g)
        for k in range(4):
            blade = Solid([(-.016, .035, -.012 * hand), (.016, .035, .012 * hand), (.05, .13, .024 * hand),
                           (.022, .165, .012 * hand), (-.034, .15, -.016 * hand), (-.038, .095, -.022 * hand)],
                          [(0, 1, 2, 3, 4, 5)], BRASS_LIGHT, 1)
            blade.thicken((0, 0, .011)).recalc()
            blade.rotate(phase + k * pi / 2, 'Z').move((0, 0, z - .005)).into(g)
    lathe([(.032, -.985), (.018, -1.0), (0, -1.0)], 8, brass, axis='Z', material=1).into(g)
    lathe([(.026, -.955), (.026, -.92)], 8, IRON_DARK, axis='Z', material=1).into(g)
    return g


def depth_charge(entry):
    g = Mesh(entry['id'])
    body, dark = '#4b5f66', '#33434a'
    n, r = 16, .216
    # drum ends: rim, recessed head, raised boss
    for s in (-1, 1):
        lathe([(r, s * .06), (r, s * .262), (r - .012, s * .278), (r - .042, s * .278), (r - .055, s * .25),
               (.085, s * .25), (.08, s * .266), (0, s * .266)], n,
              [body, dark, dark, dark, tone(body, 1.08), dark, dark], axis='Z', material=1).into(g)
        hoop(.244, r - .008, s * .165 - .026, s * .165 + .026, n, IRON_DARK, axis='Z',
             center=(0, 0, 0)).into(g)
        ring_of_rivets(10, r, s * .228, .014, SILVER, axis='Z', start=.15 * s).into(g)
    # diagonal warning band
    # five rings with a half step of twist each, so the stripes never sag into the drum
    stations = [-.072, -.036, 0, .036, .072]
    rings = [[((r + .006) * cos(tau * (i + k * .5) / n), (r + .006) * sin(tau * (i + k * .5) / n))
              for i in range(n)] for k in range(5)]
    band = loft(stations, rings, YELLOW_PAINT, caps=False)
    for f in range(len(band.tags)):
        band.tags[f] = ((YELLOW_PAINT if f % n % 2 else BLACK), 0)
    band.into(g)
    for z in (-.074, .074):
        hoop(r + .012, r - .006, z - .011, z + .011, n, IRON_DARK, axis='Z').into(g)
    # hydrostatic pistol in front, filling plug aft
    lathe([(.07, .26), (.07, .286), (.05, .29), (.046, .3), (.022, .302), (.022, .308), (0, .308)], 8,
          [BRASS, BRASS, BRASS_DARK, BRASS, RED, RED], axis='Z', material=1).into(g)
    for k in range(6):
        a = k * tau / 6
        rivet((.105 * cos(a), .105 * sin(a), .252), (0, 0, 1), .014, BRASS).into(g)
    lathe([(.052, -.258), (.052, -.284), (.036, -.29), (0, -.29)], 6, IRON, axis='Z', material=1).into(g)
    box((0, 0, -.296), (.08, .022, .016), BRASS, material=1).into(g)
    for s in (-1, 1):
        rivet((s * .14, 0, -.25), (0, 0, -1), .022, IRON).into(g)
    return g


YELLOW_PAINT = '#e0ac35'

DESIGNS = {'cannon': cannon, 'swivel-gun': swivel_gun, 'harpoon': harpoon, 'cannonballs': cannonballs,
           'torpedo': torpedo, 'depth-charge': depth_charge}
