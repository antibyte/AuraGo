"""Street furniture: lamp, bin, hydrant, cone, barrier, sign, fence, checkpoint (MIT)."""
from math import cos, sin, pi, tau
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude, loft, tone
from props_kit import *


def street_lamp(entry):
    g = Mesh(entry['id'])
    post, trim = '#2f4a4c', '#22373a'
    # stepped cast base and fluted pedestal
    box((0, .05, 0), (.3, .1, .3), STONE, bevel=.022).into(g)
    lathe([(.145, .095), (.14, .15), (.105, .19), (.092, .66), (.122, .7), (.12, .75), (.078, .8)], 8,
          [trim, trim, post, trim, trim, trim], center=(0, 0, 0)).into(g)
    box((0, .42, .09), (.07, .26, .025), trim, bevel=.007).into(g)
    bolt((0, .42, .103), '+z', .014, .008, SILVER).into(g)
    lathe([(.066, .78), (.046, 3.72), (.064, 3.74), (.064, 3.8), (.044, 3.82), (.04, 3.96), (.062, 3.99),
           (.034, 4.03), (.012, 4.04), (0, 4.1)], 8, post).into(g)
    for y in (1.5, 3.3):
        lathe([(.075, y), (.075, y + .06)], 8, trim).into(g)
    # swan-neck arm with a scroll brace underneath
    tube([(0, 3.76, 0), (.12, 4.0, 0), (.38, 4.075, 0), (.64, 4.03, 0), (.76, 3.95, 0)], [.038, .032, .028],
         post, sides=6, smooth=3).into(g)
    tube([(.03, 3.45, 0), (.17, 3.62, 0), (.22, 3.84, 0), (.36, 3.99, 0), (.45, 4.055, 0)], .017, trim,
         sides=4, smooth=3).into(g)
    tube([(.2, 3.79, 0), (.3, 3.78, 0), (.33, 3.86, 0), (.27, 3.9, 0), (.235, 3.85, 0)], .013, trim,
         sides=4, smooth=2).into(g)
    # lantern head
    lathe([(.045, 3.985), (.07, 3.96), (.17, 3.915), (.2, 3.87), (.2, 3.85), (.16, 3.845)], 10, post,
          center=(.78, 0, 0)).into(g)
    lathe([(.165, 3.86), (.15, 3.8), (.095, 3.74), (.035, 3.715), (0, 3.71)], 10, LAMP, material=3,
          center=(.78, 0, 0)).into(g)
    ring(.172, .148, 3.836, 3.862, 10, trim, center=(.78, 0, 0)).into(g)
    lathe([(.03, 3.705), (.02, 3.69), (0, 3.668)], 6, trim, center=(.78, 0, 0)).into(g)
    g.socket('light', (.75, 3.85, 0))
    return g


STONE = '#8c9493'


def litter_bin(entry):
    g = Mesh(entry['id'])
    paint, groove = '#2f7f6e', '#1f594f'
    ribs = 14
    levels = ((.07, .29), (.1, .305), (.68, .352))
    stations, rings = [], []
    for y, r in levels:
        outline = []
        for i in range(ribs):
            for share, k in ((0, .93), (.14, 1.0), (.86, 1.0)):
                a = tau * (i + share) / ribs
                outline.append((r * k * cos(a), r * k * sin(a)))
        stations.append(y)
        rings.append(outline)
    drum = loft(stations, rings, paint, axis='Y')
    for i, (old, mat) in enumerate(drum.tags):
        c = drum.center(i)
        from math import atan2
        share = (atan2(c.z, c.x) % tau) / tau * ribs % 1
        if share < .13 or share > .87:
            drum.tags[i] = (groove, mat)
    drum.into(g)
    lathe([(.3, .004), (.33, .02), (.33, .065), (.29, .085)], 14, DARK).into(g)
    lathe([(.34, .665), (.378, .68), (.378, .725), (.345, .74)], 14, SILVER, material=1).into(g)
    # domed hood with a dark throw-in opening on two sides
    lathe([(.368, .73), (.372, .755), (.352, .84), (.285, .91), (.17, .955), (0, .97)], 14,
          [paint, paint, paint, paint, paint]).into(g)
    for turn in (0, pi):
        hood = box((0, .835, .345), (.28, .125, .09), groove, bevel=.022)
        hood = hood.difference(box((0, .832, .4), (.22, .075, .08), BLACK))
        hood.rotate(turn).into(g)
    lathe([(.05, .962), (.04, .985), (0, .99)], 8, SILVER, material=1).into(g)
    # recycling badge
    badge = lathe([(.085, .0), (.078, .016), (0, .016)], 12, WHITE, axis='Z', center=(0, .43, .326))
    badge.into(g)
    for i in range(3):
        arrow = extrude([(-.038, .018), (.012, .018), (.012, .004), (.043, .027), (.012, .05), (.012, .037),
                         (-.028, .037)], .338, .349 + .0012 * i, GREEN, axis='Z')
        arrow.rotate(tau * i / 3, 'Z').move((0, .43, 0)).into(g)
    return g


def hydrant(entry):
    g = Mesh(entry['id'])
    red, dark, cap = '#c0453a', '#963529', YELLOW
    lathe([(.215, 0), (.23, .015), (.23, .06), (.2, .075)], 12, dark).into(g)
    for i in range(6):
        a = tau * (i + .5) / 6
        bolt((.195 * cos(a), .072, .195 * sin(a)), '+y', .022, .018, SILVER, 6).into(g)
    lathe([(.155, .065), (.135, .13), (.135, .37), (.165, .39), (.165, .43), (.14, .45), (.14, .68),
           (.19, .7), (.19, .755), (.17, .765)], 12,
          [red, red, dark, dark, dark, red, dark, dark, dark]).into(g)
    lathe([(.16, .755), (.152, .82), (.12, .875), (.065, .915), (.06, .935), (0, .935)], 12, cap).into(g)
    lathe([(.052, .93), (.046, .995), (.03, 1.01), (0, 1.022)], 5, dark).into(g)
    # two hose outlets and the large pumper outlet at the front
    for s in (-1, 1):
        lathe([(.082, s * .1), (.082, s * .24), (.108, s * .245), (.108, s * .3), (.082, s * .305)], 10,
              [red, red, dark, cap], axis='X', center=(0, .565, 0)).into(g)
        lathe([(.034, s * .3), (.028, s * .34)], 5, dark, axis='X', center=(0, .565, 0)).into(g)
        # cap chain
        tube([(s * .275, .47, .02), (s * .2, .4, .07), (s * .115, .42, .09)], .009, STEEL, sides=4,
             smooth=4, material=1).into(g)
    lathe([(.11, .09), (.11, .2), (.138, .205), (.138, .262), (.11, .268)], 12, [red, red, dark, cap],
          axis='Z', center=(0, .545, 0)).into(g)
    lathe([(.05, .26), (.042, .302)], 5, dark, axis='Z', center=(0, .545, 0)).into(g)
    for i in range(6):
        a = tau * i / 6 + .2
        bolt((.122 * cos(a), .545 + .122 * sin(a), .262), '+z', .013, .01, SILVER).into(g)
    return g


def cone(entry):
    g = Mesh(entry['id'])
    orange, white = '#e0672a', '#eeeee6'
    base = extrude([(-.25, -.19), (-.19, -.25), (.19, -.25), (.25, -.19), (.25, .19), (.19, .25),
                    (-.19, .25), (-.25, .19)], 0, .055, '#2b3236', axis='Y', bevel=.012)
    base.into(g)
    for x in (-.175, .175):
        for z in (-.175, .175):
            block(x - .035, x + .035, .05, .064, z - .035, z + .035, IRON, .006).into(g)

    def radius(y):
        return .185 + (.042 - .185) * (y - .07) / (.69 - .07)
    ys = (.07, .26, .37, .45, .53, .69)
    profile = [(.205, .048), (.2, .072)] + [(radius(y), y) for y in ys]
    profile += [(.033, .7), (.026, .69), (.022, .62), (0, .62)]
    colours = [orange, orange, orange, white, orange, white, orange, orange, orange, '#8a3d17', '#8a3d17']
    lathe(profile, 16, colours).into(g)
    return g


def barrier(entry):
    g = Mesh(entry['id'])
    white, orange = '#eceae0', '#df682b'
    for s in (-1, 1):
        x = s * .85
        for side in (-1, 1):
            leg = tube([(x, .03, side * .21), (x, .8, side * .035)], .034, IRON, sides=4, material=1)
            leg.into(g)
            box((x, .022, side * .214), (.14, .044, .072), BLACK, bevel=.012).into(g)
        rod((x, .28, -.155), (x, .28, .155), .018, IRON, material=1).into(g)
        box((x, .59, .0), (.075, .46, .09), STEEL, bevel=.012, material=1).into(g)
        # warning lamp on top
        box((x, .835, 0), (.11, .05, .1), BLACK, bevel=.01).into(g)
        lathe([(.062, .855), (.062, .89), (.048, .925), (.022, .945), (0, .948)], 10, AMBER, material=3,
              center=(x, 0, 0)).into(g)
    for low, high, depth in ((.63, .81, .066), (.35, .49, .08)):
        board = box((0, (low + high) / 2, 0), (1.98, high - low, depth), white, bevel=.014)
        for face in (1, -1):
            where = lambda c, n, face=face: n.z * face > .9 and abs(c.x) < .99
            diagonal_stripes(board, low + .012, high - .012, -.93, .93, .36, orange, where)
        board.into(g)
        for s in (-1, 1):
            for face in (-1, 1):
                bolt((s * .85, (low + high) / 2, face * (depth / 2 + .002)), '+z' if face > 0 else '-z',
                     .017, .01, IRON).into(g)
    return g


def sign(entry):
    g = Mesh(entry['id'])
    blue, white = '#2f6fa8', '#eeeee4'
    lathe([(.055, 0), (.055, .025), (.045, .04), (.042, .1)], 8, STONE).into(g)
    lathe([(.033, .03), (.033, 2.075), (.042, 2.08), (.036, 2.095), (0, 2.102)], 8, STEEL, material=1).into(g)

    def plate(x0, x1, y0, y1, c=.05):
        outline = [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1),
                   (x0, y1 - c), (x0, y0 + c)]
        return extrude(outline, .026, .068, white, axis='Z', bevel=.008)

    main = plate(-.5, .5, 1.49, 2.03, .06)
    face = lambda c, n: n.z > .9
    field = main.region([(-.465, 1.525), (.465, 1.525), (.465, 1.995), (-.465, 1.995)], 'Z', face)
    main.paint(blue, field)
    arrow = main.region([(-.33, 1.7), (.06, 1.7), (.06, 1.6), (.36, 1.76), (.06, 1.92), (.06, 1.82),
                         (-.33, 1.82)], 'Z', face)
    main.paint(white, arrow)
    main.paint(tone(STEEL, .9), lambda c, n: n.z < -.9)
    main.into(g)
    lower = plate(-.33, .33, 1.24, 1.45, .03)
    field = lower.region([(-.305, 1.265), (.305, 1.265), (.305, 1.425), (-.305, 1.425)], 'Z', face)
    lower.paint(blue, field)
    for x0, x1 in ((-.25, -.07), (-.035, .085), (.12, .25)):
        word = lower.region([(x0, 1.322), (x1, 1.322), (x1, 1.37), (x0, 1.37)], 'Z', face)
        lower.paint(white, word)
    lower.paint(tone(STEEL, .9), lambda c, n: n.z < -.9)
    lower.into(g)
    for y in (1.3, 1.39, 1.62, 1.9):
        box((0, y, -.006), (.12, .045, .07), IRON, bevel=.008, material=1).into(g)
        for x in (-.04, .04):
            bolt((x, y, -.042), '-z', .012, .008, SILVER).into(g)
    return g


def fence(entry):
    g = Mesh(entry['id'])
    tones = (1.0, 1.08, .92, 1.03, .95, 1.06)
    for x in (-1.0, 1.0):
        box((x, .66, -.02), (.12, 1.32, .12), WOOD_DARK, bevel=.018).into(g)
        lathe([(.092, 1.31), (.092, 1.335), (0, 1.4)], 4, tone(WOOD_DARK, 1.12), center=(x, 0, -.02)).rotate(
            pi / 4, 'Y', (x, 0, -.02)).into(g)
    heights = (1.2, 1.25, 1.18, 1.23, 1.27, 1.21, 1.24, 1.19, 1.22)
    for i, top in enumerate(heights):
        x = -.84 + i * .21
        picket = extrude([(x - .068, .09 + .012 * (i % 3)), (x + .068, .09 + .012 * (i % 3)),
                          (x + .068, top - .09), (x, top), (x - .068, top - .09)], .0, .042,
                         tone(WOOD_LIGHT, tones[i % 6] * .95), axis='Z', bevel=.008)
        picket.into(g)
        for y in (.33, 1.0):
            bolt((x, y, .043), '+z', .012, .007, IRON, 4).into(g)
    for y in (.33, 1.0):
        box((0, y, -.028), (1.9, .1, .062), WOOD, bevel=.012).into(g)
    brace = extrude([(-.93, .375), (-.83, .375), (.93, .955), (.83, .955)], -.048, -.012, tone(WOOD, .9),
                    axis='Z')
    brace.into(g)
    return g


def checkpoint(entry):
    g = Mesh(entry['id'])
    frame, deep = '#43586b', '#2b3a48'
    for s in (-1, 1):
        x = s * 3.0
        # concrete foot with hazard stripes
        foot = box((x, .28, 0), (.66, .56, .797), YELLOW, bevel=.05)
        for face in (1, -1):
            where = lambda c, n, face=face: n.z * face > .9 and abs(c.x - x) < .33
            diagonal_stripes(foot, .09, .47, x - .28, x + .28, .26, BLACK, where)
        foot.into(g)
        box((x, .6, 0), (.5, .1, .6), deep, bevel=.02).into(g)
        # lattice pylon
        for dx in (-.15, .15):
            for dz in (-.15, .15):
                rod((x + dx, .6, dz), (x + dx, 4.5, dz), .036, frame, 4, 1).into(g)
        levels = (.75, 1.45, 2.15, 2.85, 3.55)
        for i, y in enumerate(levels):
            flip = 1 if i % 2 else -1
            for dz in (-.155, .155):
                rod((x - .15 * flip, y, dz), (x + .15 * flip, y + .7, dz), .018, SILVER, 4, 1).into(g)
            for dx in (-.155, .155):
                rod((x + dx, y, -.15 * flip), (x + dx, y + .7, .15 * flip), .018, SILVER, 4, 1).into(g)
        # start lamps facing the track
        box((x - s * .02, 3.15, .2), (.24, .66, .09), BLACK, bevel=.02).into(g)
        for y, paint, material in ((3.36, ALARM, 3), (3.15, '#5a4520', 0), (2.94, '#19c870', 3)):
            lathe([(.075, .23), (.062, .27), (0, .285)], 10, paint, axis='Z', center=(x - s * .02, y, 0),
                  material=material).into(g)
        # pennant on the pylon head
        rod((x + s * .15, 4.43, .15), (x + s * .15, 4.55, .15), .018, SILVER, 4, 1).into(g)
        flag = extrude([(x + s * .16, 4.54), (x + s * .338, 4.47), (x + s * .16, 4.4)], .138, .162, ORANGE,
                       axis='Z')
        flag.into(g)
        rod((x - s * .15, 3.25, 0), (x - s * .85, 3.86, 0), .045, frame, 4, 1).into(g)
    # top truss with the chequered banner
    for y in (3.86, 4.42):
        for z in (-.15, .15):
            rod((-3.16, y, z), (3.16, y, z), .04, frame, 4, 1).into(g)
    banner = box((0, 4.14, .175), (5.5, .5, .07), WHITE)
    for i in range(1, 22):
        banner.cut((-2.75 + i * .25, 0, 0), (1, 0, 0))
    banner.cut((0, 4.14, 0), (0, 1, 0))
    banner.paint(BLACK, lambda c, n: abs(n.z) > .9 and (int((c.x + 2.75) / .25) + int(c.y > 4.14)) % 2 == 0)
    banner.into(g)
    for y in (3.88, 4.4):
        box((0, y, .175), (5.56, .05, .095), RED).into(g)
    for i in range(9):
        x = -2.7 + i * .6
        rod((x, 3.86, -.15), (x + .6, 4.42, -.15), .02, SILVER, 4, 1).into(g)
    for x in (-1.6, 0, 1.6):
        box((x, 3.83, .12), (.34, .09, .16), deep, bevel=.02).into(g)
        block(x - .13, x + .13, 3.775, 3.795, .07, .17, CYAN, material=3).into(g)
    return g


DESIGNS = {'street-lamp': street_lamp, 'bin': litter_bin, 'hydrant': hydrant, 'cone': cone,
           'barrier': barrier, 'sign': sign, 'fence': fence, 'checkpoint': checkpoint}
