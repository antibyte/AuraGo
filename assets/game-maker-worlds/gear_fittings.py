"""Navigation and signal fittings: compass, spyglass, lantern, flag and bell (MIT)."""
from math import sin, cos, pi, tau, radians
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude
from gear_common import (AMBER, BLACK, BRASS, BRASS_DARK, BRASS_LIGHT, COPPER, IRON, IRON_DARK, IRON_LIGHT, LAMP,
    RED, RED_DARK, ROPE, ROPE_DARK, SILVER, WOOD, WOOD_DARK, hoop, ring_of_rivets, rivet, rope)


def _star(points, long, short, low, high, paint, start=0.0, material=0):
    """Flat compass star around the Y axis."""
    outline = []
    for i in range(points * 2):
        a = start + pi * i / points
        r = long if i % 2 == 0 else short
        outline.append((r * cos(a), -r * sin(a)))
    return extrude(outline, low, high, paint, axis='Y', material=material)


def compass(entry):
    g = Mesh(entry['id'])
    hw = .186
    # shallow mahogany box with an open well
    wood = '#7a3f2a'
    shell = box((0, .027, 0), (2 * hw, .054, 2 * hw), wood, bevel=.012)
    well = lathe([(.158, .018), (.158, .1)], 16, BLACK)
    shell = shell.difference(well)
    shell.into(g)
    # brass corner plates and the front hook
    for sx in (-1, 1):
        for sz in (-1, 1):
            plate = extrude([(sx * .187, sz * .187), (sx * .108, sz * .187), (sx * .187, sz * .108)], .042, .058,
                            BRASS, axis='Y', material=1)
            plate.into(g)
            rivet((sx * .164, .058, sz * .164), (0, 1, 0), .011, BRASS_LIGHT).into(g)
    # gimbal ring pivoted left and right, the bowl pivoted fore and aft
    ring = [(cos(a) * .143, .055, sin(a) * .143) for a in (tau * i / 20 for i in range(20))]
    tube(ring, .0075, BRASS_LIGHT, sides=4, closed=True, material=1).into(g)
    for s in (-1, 1):
        tube([(s * .14, .055, 0), (s * .164, .055, 0)], .009, BRASS_DARK, sides=6, material=1).into(g)
        tube([(0, .055, s * .116), (0, .055, s * .145)], .009, BRASS_DARK, sides=6, material=1).into(g)
    lathe([(0, .016), (.085, .019), (.116, .04), (.125, .067), (.115, .072), (.105, .064), (0, .064)], 20,
          [BRASS_DARK, BRASS, BRASS, BRASS_LIGHT, BRASS_DARK, '#efe4c4'], material=[1, 1, 1, 1, 1, 0]).into(g)
    # the rose: ticks, an eight point star and the red north point
    for i in range(16):
        a = tau * i / 16
        long = i % 4 == 0
        tick = box((.092 if long else .096, .065, 0), (.02 if long else .012, .004, .006), IRON_DARK)
        tick.rotate(a, 'Y').into(g)
    _star(4, .062, .013, .062, .066, IRON, pi / 4).into(g)
    _star(4, .086, .018, .062, .068, '#27506a').into(g)
    extrude([(-.0135, -.0135), (0, -.0865), (.0135, -.0135)], .064, .0695, RED, axis='Y').into(g)
    # needle on its brass cap
    lathe([(.006, .064), (.004, .08)], 6, BRASS_DARK, material=1).into(g)
    for s, paint in ((1, '#b53428'), (-1, SILVER)):
        blade = extrude([(-.012, -s * .002), (0, s * .104), (.012, -s * .002)], .0775, .083, paint, axis='Y', material=1)
        blade.rotate(radians(34), 'Y').into(g)
    lathe([(.017, .076), (.015, .087), (.008, .094), (0, .094)], 8, BRASS_LIGHT, material=1).into(g)
    # hinges and the folding carrying bail lying behind the box
    for x in (-.11, .11):
        lathe([(.012, -.028), (.012, .028)], 6, BRASS_DARK, axis='X', center=(x, .035, -hw - .006),
              material=1).into(g)
    tube([(-.11, .035, -.19), (-.108, .016, -.228), (-.06, .0095, -.262), (0, .0095, -.264), (.06, .0095, -.262),
          (.108, .016, -.228), (.11, .035, -.19)], .0095, BRASS, sides=5, smooth=2, material=1).into(g)
    box((0, .032, hw + .001), (.05, .03, .012), BRASS, bevel=.004, material=1).into(g)
    rivet((0, .034, hw + .007), (0, 0, 1), .01, BRASS_LIGHT).into(g)
    return g


def spyglass(entry):
    g = Mesh(entry['id'])
    n = 14
    leather, stitch = '#6e3b27', '#d8b37a'
    brass, bright, dark = BRASS, BRASS_LIGHT, BRASS_DARK
    # eyepiece, two draws, leather barrel and the objective hood as one telescope
    rows = [(0, -.296), (.026, -.296), (.032, -.3095), (.058, -.3095), (.062, -.298), (.062, -.262),
            (.05, -.252), (.044, -.246), (.044, -.155), (.055, -.152), (.056, -.13), (.05, -.127),
            (.06, -.125), (.06, -.022), (.072, -.019), (.073, .012), (.067, .015),
            (.076, .018), (.08, .04), (.087, .245), (.084, .248), (.094, .252), (.096, .272), (.102, .276),
            (.102, .312), (.094, .3183), (.078, .3183), (.076, .29), (.05, .296), (0, .299)]
    paints = [BLACK, dark, brass, bright, brass, dark, brass, bright, dark, bright, dark, brass,
              brass, dark, bright, dark, brass, leather, leather, dark, brass, bright, brass, brass,
              bright, brass, BLACK, '#2c6378', '#3f8aa0']
    mats = [0] + [1] * 16 + [0, 0] + [1] * 7 + [0, 2, 2]
    lathe(rows, n, paints, axis='Z', material=mats).into(g)
    # leather seam with its stitches along the top, two brass keepers and the strap ring
    for i in range(8):
        z = .058 + i * .025
        radius = .08 + (z - .04) / .205 * .007
        box((0, radius - .001, z), (.022, .005, .008), stitch).into(g)
    for z, r in ((.046, .0806), (.226, .0868)):
        hoop(r + .006, r - .006, z - .007, z + .007, n, bright, axis='Z', chamfer=.003).into(g)
    # engraved grip bands on the middle draw
    for z in (-.1, -.078):
        hoop(.0635, .056, z - .004, z + .004, n, dark, axis='Z', chamfer=.002).into(g)
    for z, r in ((.001, .0725), (.262, .097), (-.141, .055)):
        for k in range(5):
            a = tau * k / 5 + .3
            rivet((r * cos(a), r * sin(a), z), (cos(a), sin(a), 0), .006, bright).into(g)
    # a glint on the object glass
    box((-.018, .022, .2975), (.02, .008, .002), '#cfe9ee', rotation=None, material=2).into(g)
    return g


def lantern(entry):
    g = Mesh(entry['id'])
    n = 6
    frame = '#b8862f'
    def hexring(r, y):
        return [Vector((r * cos(tau * i / n + pi / 2 + pi / n), y, r * sin(tau * i / n + pi / 2 + pi / n)))
                for i in range(n)]
    # weighted foot with three little bun feet
    lathe([(.135, .014), (.17, .024), (.172, .052), (.15, .066), (.12, .075), (.118, .11), (.158, .124),
           (.162, .15), (.14, .16)], 12,
          [BRASS_DARK, BRASS, BRASS_LIGHT, BRASS, IRON, BRASS, BRASS_LIGHT, BRASS], material=1).into(g)
    for i in range(3):
        a = tau * i / 3 + pi / 2
        lathe([(0, 0), (.022, .001), (.026, .014), (.018, .03)], 6, BRASS_DARK,
              center=(.11 * cos(a), 0, .11 * sin(a)), material=1).into(g)
    # six glowing panes, the flame shining through the middle of each
    low, high = .15, .575
    bottom, top = hexring(.152, low), hexring(.152, high)
    for i in range(n):
        a, b = bottom[i], bottom[(i + 1) % n]
        c, d = top[(i + 1) % n], top[i]
        mid = (a + b + c + d) / 4
        u = (b - a) / 2
        flame = [mid + Vector((0, -.12, 0)), mid + u * .42 + Vector((0, -.045, 0)), mid + Vector((0, .15, 0)),
                 mid - u * .42 + Vector((0, -.045, 0))]
        verts = [a, b, c, d] + flame
        faces = [(4, 5, 6, 7), (0, 1, 4), (1, 5, 4), (1, 2, 5), (2, 6, 5), (2, 3, 6), (3, 7, 6), (3, 0, 7),
                 (0, 4, 7)]
        paints = [LAMP, AMBER, AMBER, '#d4761f', AMBER, AMBER, AMBER, '#d4761f', AMBER]
        Solid(verts, faces, paints, 3).into(g)
        # glazing bars
        tube([bottom[i] * 1.0, top[i] * 1.0], .016, frame, sides=4, material=1).into(g)
        for y in (.215, .51):
            ring = hexring(.156, y)
            tube([ring[i], ring[(i + 1) % n]], .0085, frame, sides=4, material=1).into(g)
    # gallery collar, vented cap and chimney
    lathe([(.14, .568), (.176, .578), (.178, .604), (.155, .614)], 12, [IRON, BRASS_LIGHT, BRASS],
          material=1).into(g)
    for y in (.155,):
        ring_of_rivets(6, .162, y - .016, .012, BRASS_LIGHT, start=pi / 2 + pi / n).into(g)
    lathe([(.19, .607), (.214, .622), (.21, .636), (.105, .725), (.09, .73)], 12,
          [IRON_DARK, BRASS, COPPER, BRASS_DARK], material=1).into(g)
    for i in range(6):
        a = tau * i / 6 + pi / 2
        rib = tube([(.2 * cos(a), .636, .2 * sin(a)), (.1 * cos(a), .724, .1 * sin(a))], .012, BRASS_LIGHT,
                   sides=4, material=1)
        rib.into(g)
    lathe([(.082, .722), (.082, .79), (.07, .8)], 12, [BRASS, BRASS_DARK], material=1).into(g)
    for i in range(6):
        a = tau * i / 6 + pi / 3
        box((.082, .756, 0), (.008, .036, .026), BLACK).rotate(a, 'Y').into(g)
    lathe([(.11, .794), (.128, .808), (.118, .822), (.05, .858), (.028, .862), (.026, .885), (0, .89)], 12,
          [BRASS, BRASS_LIGHT, BRASS, BRASS_DARK, BRASS, BRASS_LIGHT], material=1).into(g)
    bail = [(cos(a) * .078, .923 + sin(a) * .066, 0) for a in (tau * i / 14 for i in range(14))]
    tube(bail, .012, BRASS_LIGHT, sides=5, closed=True, material=1).into(g)
    return g


CLOTH_X, CLOTH_Y, CLOTH_W, CLOTH_H = .052, 2.12, 1.148, .74


def _wave(p):
    """Flat cloth point (distance from hoist, height) to the flying flag."""
    s = p.x / CLOTH_W
    x = CLOTH_X + p.x * .992
    y = CLOTH_Y + p.y - .1 * s * s - .028 * sin(s * 9.0) * s
    z = .125 * sin(s * 7.6) * min(1.0, s * 1.9) + .018 * sin(p.y * 7 + s * 5) * s
    return Vector((x, y, z))


def _bone(a, b, width):
    """Outline of one long bone with knobbed ends, in the flat cloth."""
    a, b = Vector((a[0], a[1], 0)), Vector((b[0], b[1], 0))
    u = (b - a).normalized()
    v = Vector((-u.y, u.x, 0))
    k = width * 1.25
    pts = [a + v * width * .5, b + v * width * .5, b + u * k * .7 + v * k, b + u * k * .65,
           b + u * k * .7 - v * k, b - v * width * .5, a - v * width * .5, a - u * k * .7 - v * k,
           a - u * k * .65, a - u * k * .7 + v * k]
    return [(p.x, p.y) for p in pts]


def flag(entry):
    g = Mesh(entry['id'])
    # tapered spar in an iron deck step, with truck, cleat and halyard
    lathe([(.112, 0), (.112, .045), (.075, .06), (.062, .17), (.05, .19)], 8,
          [IRON_DARK, IRON_DARK, IRON, IRON], material=1).into(g)
    for i in range(4):
        a = pi / 4 + i * pi / 2
        rivet((.092 * cos(a), .053, .092 * sin(a)), (0, 1, 0), .016, IRON_LIGHT).into(g)
    lathe([(.045, .12), (.043, 1.4), (.038, 2.2), (.03, 2.91)], 8, [WOOD, WOOD, WOOD]).into(g)
    for y in (.62, 1.9):
        hoop(.05, .036, y, y + .045, 8, IRON).into(g)
    lathe([(.03, 2.89), (.055, 2.905), (.055, 2.93), (.03, 2.94)], 8, [WOOD_DARK] * 3).into(g)
    lathe([(.014, 2.935), (.034, 2.95), (.042, 2.97), (.03, 2.992), (0, 3.0)], 8, BRASS_LIGHT,
          material=1).into(g)
    box((0, 1.02, -.052), (.03, .034, .045), IRON_DARK, material=1).into(g)
    tube([(0, .955, -.075), (0, 1.02, -.07), (0, 1.085, -.075)], .012, IRON, sides=5, smooth=3,
         material=1).into(g)
    rope([(0, 1.03, -.078), (-.012, 1.5, -.068), (-.008, 2.3, -.058), (0, 2.915, -.042)], .009, sides=4,
         lay=False).into(g)
    for dy, r in ((.011, .032),):
        turn = [(cos(a) * r, 1.0 + dy + sin(a) * .012, -.078 + sin(a) * r * .6)
                for a in (tau * i / 8 for i in range(8))]
        tube(turn, .009, ROPE_DARK, sides=3, closed=True).into(g)

    g.moving_part('flag', (0, 2.8, 0), 'sway', (0, 1, 0))
    black, bone, red = '#20252b', '#ece2c6', '#a7322a'
    nu, nv = 11, 4
    verts = [(CLOTH_W * i / nu, CLOTH_H * j / nv, 0) for j in range(nv + 1) for i in range(nu + 1)]
    faces = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)
             for j in range(nv) for i in range(nu)]
    cloth = Solid(verts, faces, black, 0)
    cx, cy = .52, .435
    skull = [(cx - .075, cy - .085), (cx - .08, cy - .04), (cx - .135, cy + .0), (cx - .14, cy + .09),
             (cx - .085, cy + .165), (cx, cy + .19), (cx + .085, cy + .165), (cx + .14, cy + .09),
             (cx + .135, cy), (cx + .08, cy - .04), (cx + .075, cy - .085)]
    cloth.paint(bone, cloth.region(skull, 'Z'))
    for s in (-1, 1):
        eye = [(cx + s * .066 + dx, cy + .045 + dy) for dx, dy in ((-.036, -.02), (.03, -.032),
                                                                   (.032, .022), (-.026, .03))]
        cloth.paint(black, cloth.region(eye, 'Z'))
    cloth.paint(black, cloth.region([(cx - .022, cy - .035), (cx + .022, cy - .035), (cx, cy + .008)], 'Z'))
    for x in (cx,):
        cloth.paint(black, cloth.region([(x - .006, cy - .087), (x + .006, cy - .087), (x + .006, cy - .05),
                                         (x - .006, cy - .05)], 'Z'))
    for a, b in (((cx - .17, .11), (cx + .17, .29)), ((cx - .17, .29), (cx + .17, .11))):
        cloth.paint(bone, cloth.region(_bone(a, b, .038), 'Z'))
    cloth.paint(red, cloth.region([(-.01, -.01), (.055, -.01), (.055, CLOTH_H + .01), (-.01, CLOTH_H + .01)], 'Z'))
    cloth.clean(.0012)
    cloth.verts = [_wave(v) for v in cloth.verts]
    cloth.thicken((0, 0, .008))
    cloth.move((0, 0, -.004)).into(g)
    # hoist rings round the spar and the head of the halyard
    for y in (CLOTH_Y + .05, CLOTH_Y + CLOTH_H / 2, CLOTH_Y + CLOTH_H - .05):
        ring = [(cos(a) * .047, y, sin(a) * .047) for a in (tau * i / 10 for i in range(10))]
        tube(ring, .01, BRASS, sides=4, closed=True, material=1).into(g)
        tube([(.044, y, 0), (CLOTH_X + .012, y, 0)], .012, ROPE_DARK, sides=4, material=0).into(g)
    return g


def ship_bell(entry):
    g = Mesh(entry['id'])
    oak = WOOD_DARK
    # sled foot and two shaped cheeks carrying the headstock
    for x in (-.268, .268):
        foot = extrude([(-.3159, 0), (.3159, 0), (.3159, .045), (.2, .085), (-.2, .085), (-.3159, .045)],
                       x - .056, x + .056, oak, axis='X', bevel=.01)
        foot.into(g)
        post = extrude([(-.085, .07), (.085, .07), (.052, .2), (.042, .64), (.066, .7), (.066, .79), (-.066, .79),
                        (-.066, .7), (-.042, .64), (-.052, .2)], x - .034, x + .034, WOOD, axis='X', bevel=.012)
        post.into(g)
        for z in (-.215, .215):
            rivet((x, .083, z), (0, 1, 0), .022, BRASS).into(g)
        brace = 1 if x < 0 else -1
        tube([(x + brace * .018, .075, 0), (x + brace * .018, .11, 0), (x + brace * .02, .12, 0)], .02,
             IRON, sides=4, material=1).into(g)
        side = 1 if x > 0 else -1
        lathe([(.042, 0), (.042, .014), (.022, .022), (0, .022)], 8, BRASS, axis='X',
              center=(x + (.032 if side > 0 else -.054), .745, 0), material=1).into(g)
    box((0, .11, 0), (.5, .055, .07), oak, bevel=.012).into(g)
    box((0, .745, 0), (.5, .066, .078), oak, bevel=.014).into(g)
    # crowning arch with its finial
    arch = [(-.324, .776), (.324, .776), (.324, .808), (.2, .822), (.11, .855), (0, .868), (-.11, .855),
            (-.2, .822), (-.324, .808)]
    extrude(arch, -.052, .052, WOOD, axis='Z', bevel=.012).into(g)
    lathe([(.032, .862), (.022, .875), (.038, .89), (.028, .909), (0, .917)], 8, BRASS_LIGHT, material=1).into(g)
    for x in (-.235, .235):
        rivet((x, .815, 0), (0, 1, 0), .022, BRASS).into(g)
    # the bell: hung from an iron strap, hollow mouth, bright bands
    for x in (-.07, .07):
        box((x, .745, 0), (.026, .09, .096), IRON, bevel=.006, material=1).into(g)
    lathe([(.035, .655), (.03, .715), (0, .72)], 8, BRASS_DARK, material=1).into(g)
    for s in (-1, 1):
        tube([(0, .662, 0), (s * .045, .695, 0), (s * .07, .712, 0)], .016, BRASS_DARK, sides=5,
             material=1).into(g)
    rows = [(0, .668), (.062, .662), (.108, .64), (.13, .6), (.136, .56), (.146, .555), (.147, .535),
            (.14, .528), (.15, .42), (.17, .355), (.182, .345), (.183, .325), (.18, .318), (.206, .285),
            (.224, .262), (.226, .24), (.21, .232), (.19, .244), (.15, .31), (.122, .45), (.108, .58), (0, .62)]
    paints = [BRASS, BRASS, BRASS, BRASS, BRASS_DARK, BRASS_LIGHT, BRASS_DARK, BRASS, BRASS, BRASS_DARK,
              BRASS_LIGHT, BRASS_DARK, BRASS, BRASS, BRASS_LIGHT, BRASS, '#4a3416', '#4a3416', '#4a3416',
              '#4a3416', '#4a3416']
    lathe(rows, 14, paints, material=1).into(g)
    # clapper with its plaited bell rope and knot
    tube([(0, .61, 0), (0, .25, .0)], .011, IRON_DARK, sides=5, material=1).into(g)
    lathe([(0, .19), (.03, .2), (.042, .225), (.032, .252), (.01, .265)], 8, IRON, material=1).into(g)
    rope([(0, .2, 0), (.004, .16, .02), (0, .115, .055), (0, .075, .075)], .016, sides=5, smooth=3).into(g)
    lathe([(0, .026), (.022, .032), (.034, .056), (.024, .078), (.012, .086)], 8,
          [RED_DARK, RED, RED, RED_DARK], center=(0, 0, .076)).into(g)
    for i in range(4):
        a = pi / 4 + i * pi / 2
        tube([(0, .035, .076), (.02 * cos(a), .012, .076 + .02 * sin(a)),
              (.034 * cos(a), .001 + .006, .076 + .034 * sin(a))], .006, ROPE, sides=3).into(g)
    return g


DESIGNS = {'compass': compass, 'spyglass': spyglass, 'lantern': lantern, 'flag': flag, 'ship-bell': ship_bell}
