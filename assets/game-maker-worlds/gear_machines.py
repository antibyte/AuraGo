"""Steam and dive machinery: diving bell, boiler and hand pump (MIT)."""
from math import sin, cos, pi, tau, radians
from mathutils import Vector
from geometry import Mesh
from solids import box, lathe, tube, extrude, tone
from gear_common import (BLACK, BRASS, BRASS_DARK, BRASS_LIGHT, COPPER, COPPER_DARK, IRON, IRON_DARK, IRON_LIGHT,
    RED, SILVER, WOOD, WOOD_DARK, WOOD_LIGHT, aim, chain, ring_of_rivets, rivet, rod, rope)

GLASS = '#1f4a5e'
EMBER, FLAME = '#e8641c', '#ffb648'


def _bezel(radius, inner, direction, at, sides=8, bolts=4, glass=GLASS):
    """Bolted round window looking along ``direction``."""
    ring = lathe([(radius * 1.36, -radius * .5), (radius * 1.36, radius * .1), (radius * 1.2, radius * .26),
                  (radius, radius * .2), (radius * .94, radius * .04), (0, radius * .12)], sides,
                 [BRASS_DARK, BRASS, BRASS_LIGHT, BRASS_DARK, glass], axis='Z', material=[1, 1, 1, 1, 2])
    for i in range(bolts):
        a = tau * (i + .5) / bolts
        ring.add(rivet((radius * 1.19 * cos(a), radius * 1.19 * sin(a), radius * .24), (0, 0, 1), radius * .11,
                       BRASS_LIGHT, 3))
    return aim(ring, direction, at)


def _handwheel(center, radius, paint, spokes=4):
    """Valve wheel in the XY plane."""
    c = Vector(center)
    rim = [c + Vector((cos(a) * radius, sin(a) * radius, 0)) for a in (tau * i / 10 for i in range(10))]
    out = tube(rim, radius * .14, paint, sides=4, closed=True, material=1)
    for i in range(spokes):
        a = tau * i / spokes + pi / 4
        out.add(tube([c + Vector((cos(a), sin(a), 0)) * radius * .12, c + Vector((cos(a) * radius, sin(a) * radius, 0))], radius * .085, paint, sides=4,
                     material=1))
    out.add(lathe([(radius * .24, -radius * .16), (radius * .24, radius * .16), (0, radius * .26)], 6, BRASS, axis='Z', center=tuple(c), material=1))
    return out


def _band(radius, inner, low, high, sides, paint, center=(0, 0, 0)):
    """Raised seam strap: only the faces that can be seen."""
    return lathe([(inner, low), (radius, low + .012), (radius, high - .012), (inner, high)], sides, paint,
                 center=center, material=1)


def _gauge(radius, direction, at):
    dial = lathe([(radius, -radius * .6), (radius * 1.1, radius * .15), (radius * .92, radius * .3),
                  (radius * .82, radius * .16), (0, radius * .18)], 10,
                 [BRASS_DARK, BRASS, BRASS_LIGHT, '#efe8d0'], axis='Z', material=[1, 1, 1, 0])
    needle = extrude([(-radius * .08, -radius * .12), (radius * .5, radius * .5), (radius * .06, -radius * .14)],
                     radius * .14, radius * .24, RED, axis='Z')
    dial.add(needle)
    return aim(dial, direction, at)


def diving_bell(entry):
    g = Mesh(entry['id'])
    iron, band, lead = '#48606a', '#2c3b43', '#6f7c84'
    # hanging footboard: the bell stands on it, the mouth stays open above
    lathe([(.62, 0), (.64, .04), (.58, .075), (0, .075)], 10, [IRON_DARK, IRON, WOOD]).into(g)
    for x in (-.3, 0, .3):
        box((x, .078, 0), (.24, .02, 2 * (.55 - abs(x) * .42)), WOOD_LIGHT if x else WOOD).into(g)
    for i in range(4):
        a = pi / 4 + i * pi / 2
        c, s = cos(a), sin(a)
        rod((.585 * c, .05, .585 * s), (.8 * c, .46, .8 * s), .03, IRON, sides=4).into(g)
    # ballast ring with its lead pigs
    lathe([(.8, .37), (.972, .4), (.972, .54), (.8, .575)], 14, [lead, lead, lead, IRON_DARK], material=1,
          closed=True).into(g)
    ring_of_rivets(5, .972 * cos(pi / 14), .47, .028, SILVER, start=pi / 14, sides=3).into(g)
    for i in range(6):
        a = tau * (i + .5) / 6
        pig = box((.875, .6, 0), (.12, .09, .24), lead, material=1)
        pig.rotate(a, 'Y').into(g)
    # the riveted iron bell, open below, with its inner skin
    shell = [(.86, .42), (.875, .5), (.8, .64), (.765, 1.18), (.715, 1.72), (.62, 2.04), (.43, 2.24),
             (.2, 2.33), (0, 2.345), (0, 2.27), (.55, 1.99), (.72, .64), (.77, .42)]
    dark = '#1e2b31'
    paints = [band, tone(iron, .9), iron, tone(iron, 1.1), tone(iron, 1.04), iron, iron, iron, dark, dark,
              dark, dark, band]
    lathe(shell, 14, paints, material=1, closed=True).into(g)
    for y, r in ((1.14, .767), (1.8, .692)):
        _band(r + .034, r - .03, y - .062, y + .062, 14, '#a4653f').into(g)
        ring_of_rivets(8, (r + .034) * cos(pi / 14) - .002, y, .036, BRASS_LIGHT, start=pi / 14 * (3 if y > 1.5 else 1),
                       sides=3).into(g)
    # three windows
    for a in (0, -radians(100), radians(100)):
        n = Vector((sin(a), .06, cos(a))).normalized()
        _bezel(.175, .1, n, Vector((sin(a) * .735, 1.47, cos(a) * .735))).into(g)
        for bar in (box((0, 0, 0), (.33, .024, .02), BRASS, material=1), box((0, 0, 0), (.024, .33, .032), BRASS, material=1)):
            aim(bar, n, Vector((sin(a) * .735, 1.47, cos(a) * .735)) + n * .036).into(g)
    # bench for the divers, on brackets inside the mouth
    lathe([(.52, .8), (.735, .8), (.735, .855), (.52, .855)], 14, [WOOD_DARK, WOOD_DARK, WOOD_LIGHT, WOOD],
          closed=True).into(g)
    for i in range(4):
        a = i * pi / 2
        box((.66, .77, 0), (.18, .07, .05), IRON_DARK).rotate(a, 'Y').into(g)
    # lifting eye, shackle and the first links of the chain
    lathe([(.17, 2.29), (.15, 2.37), (0, 2.4)], 8, [band, BRASS], material=1).into(g)
    eye = [(cos(a) * .095, 2.47 + sin(a) * .095, 0) for a in (tau * i / 8 for i in range(8))]
    tube(eye, .032, IRON_LIGHT, sides=5, closed=True, material=1).into(g)
    chain([(0, 2.53, 0), (0, 2.76, 0)], .19, .12, .028, IRON_LIGHT).into(g)
    # air cock with its red lever and the leather hose running down the back
    lathe([(.09, 2.12), (.09, 2.27), (0, 2.31)], 8, [BRASS, BRASS], center=(0, 0, -.42), material=1).into(g)
    box((.07, 2.31, -.42), (.24, .035, .045), RED).into(g)
    hose = '#2e2b2a'
    rope([(0, 2.2, -.47), (.05, 2.2, -.72), (.17, 1.82, -.9), (.3, 1.2, -.91), (.41, .56, -.945),
          (.5, .17, -.89), (.62, .058, -.7)], .052, hose, '#6a5a4c', sides=6, smooth=3, lay=False).into(g)
    lathe([(.062, -.05), (.062, .06), (0, .07)], 6, BRASS, axis='X', center=(.63, .062, -.69), material=1).into(g)
    return g


def boiler(entry):
    g = Mesh(entry['id'])
    shell, dark = '#3b6b5e', '#2c5148'
    # riveted iron firebox on its plate
    lathe([(.64, 0), (.64, .05), (.6, .075)], 12, [IRON_DARK, IRON], material=1).into(g)
    lathe([(.565, .07), (.565, .6), (.53, .66)], 12, [IRON, IRON_LIGHT], material=1).into(g)
    ring_of_rivets(8, .556, .55, .026, SILVER, start=0, sides=3).into(g)
    # fire door: arched frame, glowing bed behind the grate bars
    arch = [(-.23, .1), (.23, .1), (.23, .42), (.17, .52), (.07, .575), (-.07, .575), (-.17, .52), (-.23, .42)]
    frame = extrude(arch, .46, .625, BRASS_DARK, axis='Z', material=1)
    mouth = [(-.165, .155), (.165, .155), (.165, .4), (.12, .47), (.05, .51), (-.05, .51), (-.12, .47),
             (-.165, .4)]
    frame = frame.difference(extrude(mouth, .575, .7, IRON_DARK, axis='Z'))
    frame.into(g)
    glow = extrude([(-.17, .15), (.17, .15), (.17, .28), (-.17, .28)], .56, .582, EMBER, axis='Z', material=3)
    glow.add(extrude([(-.17, .277), (.17, .277), (.17, .4), (.05, .515), (-.05, .515), (-.17, .4)], .558,
                     .578, '#8c2c12', axis='Z'))
    for x, h, y0, z in ((-.1, .36, .24, .589), (.0, .43, .225, .593), (.095, .34, .234, .587)):
        glow.add(extrude([(x - .05, y0), (x + .05, y0), (x + .012, h)], .575, z, FLAME, axis='Z', material=3))
    glow.into(g)
    for x in (-.11, -.037, .037, .11):
        box((x, .3, .605), (.022, .38, .02), IRON_DARK, material=1).into(g)
    box((0, .235, .607), (.35, .028, .022), IRON_DARK, material=1).into(g)
    for y in (.19, .41):
        box((-.235, y, .615), (.07, .045, .035), IRON, material=1).into(g)
    # the shell with its brass bands, dome and chimney
    lathe([(.5, .65), (.5, 1.6), (.47, 1.68), (.36, 1.8), (.2, 1.87), (0, 1.885)], 14,
          [shell, dark, tone(shell, 1.08), tone(shell, 1.14), tone(shell, 1.14)], material=1).into(g)
    for y in (.69, 1.57):
        _band(.53, .48, y - .045, y + .045, 14, BRASS).into(g)
        ring_of_rivets(10, .528 * cos(pi / 14), y, .024, BRASS_LIGHT, start=pi / 14, sides=3).into(g)
    lathe([(.19, 1.84), (.185, 1.9), (.12, 1.93), (.115, 2.08), (.17, 2.1), (.17, 2.2), (.1, 2.2),
           (.09, 2.1), (0, 2.1)], 10,
          [BRASS, BRASS, IRON_DARK, IRON_DARK, BRASS, BRASS_LIGHT, BRASS_DARK, BLACK], material=1).into(g)
    g.socket('steam', (0, 2.2, 0))
    # pressure gauge, safety valve with its weight, water sight glass
    a = radians(38)
    n = Vector((sin(a), 0, cos(a)))
    _gauge(.115, n, n * .545 + Vector((0, 1.34, 0))).into(g)
    lathe([(.07, 1.74), (.055, 1.82), (.055, 1.95), (.08, 1.97), (.08, 2.0), (0, 2.02)], 8, BRASS,
          center=(-.3, 0, 0), material=1).into(g)
    box((-.36, 2.03, 0), (.34, .035, .045), IRON_LIGHT, material=1).into(g)
    lathe([(0, 1.93), (.075, 1.955), (.075, 2.02), (0, 2.05)], 8, RED, center=(-.505, 0, 0), material=1).into(g)
    a = radians(-40)
    n = Vector((sin(a), 0, cos(a)))
    for y in (.93, 1.34):
        rod(n * .48 + Vector((0, y, 0)), n * .585 + Vector((0, y, 0)), .032, BRASS).into(g)
        lathe([(.045, -.035), (.045, .035)], 6, BRASS_LIGHT, center=tuple(n * .575 + Vector((0, y, 0))),
              material=1).into(g)
    lathe([(.022, .95), (.022, 1.32)], 6, '#9fd2dc', center=tuple(n * .575), material=2).into(g)
    # feed pipe rising on the right with its flanges
    tube([(.46, .88, 0), (.68, .88, 0), (.765, .91, 0), (.79, .99, 0), (.79, 1.84, 0)], .075, COPPER, sides=8,
         material=1).into(g)
    for y in (1.12, 1.6):
        _band(.105, .06, y - .035, y + .035, 8, BRASS, center=(.79, 0, 0)).into(g)
    lathe([(.128, 1.81), (.128, 1.87), (.06, 1.89), (0, 1.89)], 8, [BRASS, BRASS, BRASS_DARK],
          center=(.79, 0, 0), material=1).into(g)
    lathe([(.11, -.03), (.11, .03)], 8, BRASS, axis='X', center=(.515, .88, 0), material=1).into(g)
    # valve stem (static) and its red wheel
    rod((0, 1.0, .48), (0, 1.0, .615), .032, BRASS).into(g)
    lathe([(.085, .475), (.085, .525), (.05, .545)], 8, BRASS_DARK, axis='Z', center=(0, 1.0, 0),
          material=1).into(g)
    g.moving_part('valve', (0, 1.0, .6), 'rotate', (0, 0, 1))
    _handwheel((0, 1.0, .615), .2, RED, 5).into(g)
    g.part = 'body'
    return g


def pump(entry):
    g = Mesh(entry['id'])
    px = -.65
    # oak skid with iron cross plates
    for z in (-.36, -.12, .12, .36):
        box((-.05, .05, z), (1.52, .09, .233), tone(WOOD, 1.0 if z in (-.36, .12) else .9)).into(g)
    for x in (-.68, .57):
        box((x, .094, 0), (.14, .022, .98), IRON, material=1).into(g)
        for z in (-.43, .43):
            rivet((x, .106, z), (0, 1, 0), .024, SILVER).into(g)
    # copper air vessel with brass seams, dome and outlet
    lathe([(.43, .09), (.43, .16), (.37, .19), (.39, .5), (.39, 1.2), (.34, 1.45), (.22, 1.62), (.11, 1.69),
           (0, 1.7)], 14, [IRON_DARK, IRON, COPPER_DARK, COPPER, COPPER_DARK, COPPER, tone(COPPER, 1.14),
                           tone(COPPER, 1.14)], material=1).into(g)
    for y, r in ((.5, .39), (1.2, .39)):
        _band(r + .026, r - .03, y - .04, y + .04, 14, BRASS).into(g)
        ring_of_rivets(7, (r + .024) * cos(pi / 14), y, .023, BRASS_LIGHT, start=pi / 14, sides=3).into(g)
    lathe([(.14, 1.65), (.13, 1.72), (.085, 1.75), (.085, 2.1), (.14, 2.13), (.14, 2.2), (.06, 2.2),
           (.055, 2.12), (0, 2.12)], 8,
          [BRASS, BRASS, COPPER, BRASS, BRASS_LIGHT, BRASS_LIGHT, BRASS_DARK, BLACK], material=1).into(g)
    g.socket('steam', (0, 2.2, 0))
    _gauge(.1, (0, .25, 1), (0, 1.37, .4)).into(g)
    # valve chest in front with the stem for the wheel
    box((0, 1.0, .41), (.2, .2, .15), BRASS_DARK, bevel=.03, material=1).into(g)
    rod((0, 1.0, .47), (0, 1.0, .615), .032, BRASS).into(g)
    # pump barrel with flanges and the pipe into the vessel
    lathe([(.19, .09), (.19, .15), (.135, .17), (.135, .68), (.18, .7), (.18, .76), (.06, .79), (.05, .82),
           (0, .82)], 10, [IRON_DARK, IRON, BRASS, BRASS_DARK, BRASS_LIGHT, BRASS, BRASS_DARK, BRASS],
          center=(px, 0, 0), material=1).into(g)
    _band(.158, .12, .39, .46, 10, BRASS_LIGHT, center=(px, 0, 0)).into(g)
    tube([(px + .1, .3, 0), (-.34, .3, 0)], .075, COPPER, sides=6, material=1).into(g)
    lathe([(.105, -.025), (.105, .025)], 6, BRASS, axis='X', center=(-.49, .3, 0), material=1).into(g)
    # piston rod and the fulcrum cheeks up to the pin
    rod((px, .8, 0), (px, 1.1, 0), .03, SILVER, sides=8).into(g)
    cheek = [(px - .1, .73), (px + .1, .73), (px + .045, 1.2), (px + .03, 1.245), (px - .03, 1.245),
             (px - .045, 1.2)]
    for s in (-1, 1):
        extrude(cheek, s * .052, s * .088, IRON, axis='Z', material=1).into(g)
    lathe([(0, -.115), (.03, -.11), (.036, -.092), (.036, .092), (.03, .11), (0, .115)], 8, BRASS_LIGHT,
          axis='Z', center=(px, 1.2, 0), material=1).into(g)
    # suction pipe on the right ending in a strainer foot
    tube([(.33, .34, 0), (.62, .34, 0), (.74, .32, 0), (.79, .25, 0), (.79, .13, 0)], .08, COPPER, sides=6,
         material=1).into(g)
    lathe([(.128, .09), (.128, .13), (.1, .15), (.1, .21), (.07, .23)], 8,
          [BRASS, BRASS, IRON_DARK, BRASS], center=(.79, 0, 0), material=1).into(g)
    lathe([(.11, -.025), (.11, .025)], 6, BRASS, axis='X', center=(.47, .34, 0), material=1).into(g)

    g.moving_part('valve', (0, 1.0, .6), 'rotate', (0, 0, 1))
    _handwheel((0, 1.0, .615), .2, RED, 5).into(g)

    g.moving_part('handle', (px, 1.2, 0), 'hinge', (0, 0, 1))
    pivot = Vector((px, 1.2, 0))
    end = Vector((-1.055, 1.56, 0))
    tail = Vector((-.525, 1.095, 0))
    tube([tail, pivot, pivot.lerp(end, .45) + Vector((-.012, -.012, 0)), end], [.04, .05, .034, .028], IRON_LIGHT,
         sides=6, material=1).into(g)
    lathe([(.058, -.045), (.058, .045)], 10, IRON, axis='Z', center=tuple(pivot), material=1).into(g)
    lathe([(0, -.062), (.044, -.042), (.058, 0), (.044, .042), (0, .062)], 8, IRON_DARK, axis='Z',
          center=tuple(tail), material=1).into(g)
    lathe([(0, -.17), (.035, -.168), (.048, -.13), (.04, -.04), (.04, .04), (.048, .13), (.035, .168),
           (0, .17)], 6, [WOOD_DARK, WOOD, WOOD_LIGHT, WOOD_LIGHT, WOOD_LIGHT, WOOD, WOOD_DARK], axis='Z',
          center=tuple(end)).into(g)
    lathe([(.052, -.02), (.052, .02)], 8, BRASS, axis='Z', center=tuple(end), material=1).into(g)
    g.part = 'body'
    return g


DESIGNS = {'diving-bell': diving_bell, 'boiler': boiler, 'pump': pump}
