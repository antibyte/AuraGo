"""Deck gear: anchor, capstan, steering wheel, coiled rope, net and buoy (MIT)."""
from math import sin, cos, pi, tau, exp, radians
import bmesh
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude, loft, tone
from gear_common import (AMBER, BLACK, BRASS, BRASS_DARK, BRASS_LIGHT, IRON, IRON_DARK, IRON_LIGHT, LAMP, RED, ROPE,
    SILVER, WOOD, WOOD_DARK, WOOD_LIGHT, aim, chain, hoop, ring_of_rivets, rivet, rope, whipping)


def _fluke(side, at, along):
    """Triangular palm with its bill, sitting on the end of an anchor arm."""
    u = Vector(along).normalized()
    w = Vector((0, 0, 1))
    n = u.cross(w).normalized()
    if n.x * side > 0:          # thickness grows towards the shank
        n = -n
    c = Vector(at)
    face = [u * .215, u * .04 + w * .105, u * -.075 + w * .125, u * -.04, u * -.075 - w * .125, u * .04 - w * .105]
    verts = [c + p + n * .085 for p in face] + [c + p + n * .03 for p in face]
    verts += [c + u * .03 + n * .12, c + u * .03 - n * .005]
    faces = []
    for i in range(6):
        j = (i + 1) % 6
        faces += [(i, j, 12), (6 + j, 6 + i, 13), (j, i, 6 + i, 6 + j)]
    paints = [IRON_LIGHT, IRON_DARK, IRON] * 6
    return Solid(verts, faces, paints, 1).recalc()


def anchor(entry):
    g = Mesh(entry['id'])
    # shank: square-shouldered forging, thicker at the crown
    loft([.07, .2, .9, 1.45, 1.53],
         [_oct(.082), _oct(.07), _oct(.058), _oct(.052), _oct(.066)], IRON, axis='Y', material=1).into(g)
    lathe([(0, .002), (.062, .012), (.108, .07), (.112, .13), (.085, .2), (0, .22)], 8, IRON_DARK,
          material=1).into(g)
    for side in (-1, 1):
        path = [(0, .1, 0), (side * .22, .112, 0), (side * .43, .2, 0), (side * .575, .34, 0),
                (side * .655, .48, 0)]
        tube(path, [.085, .072, .062, .055, .05], IRON, sides=8, smooth=3, material=1).into(g)
        _fluke(side, (side * .668, .505, 0), (side * .5, .87, 0)).into(g)
    # wooden stock at right angles to the arms: two baulks clamped by iron bands
    y = 1.34
    for s in (-1, 1):
        half = loft([-.53, -.47, -.1, .1, .47, .53],
                    [_half(.038, .05, s), _half(.05, .062, s), _half(.072, .092, s), _half(.072, .092, s),
                     _half(.05, .062, s), _half(.038, .05, s)], WOOD if s > 0 else tone(WOOD, .88), axis='Z')
        half.move((0, y, 0)).into(g)
    for z in (-.42, -.25, -.085, .085, .25, .42):
        t = max(0, min(1, (abs(z) - .1) / .37))
        w, h = .072 - .022 * t + .007, .092 - .03 * t + .007
        loft([z - .017, z + .017], [_band(w, h, y)] * 2, IRON_DARK, material=1).into(g)
    # shackle eye and ring
    lathe([(.066, 1.515), (.074, 1.555), (.05, 1.59), (0, 1.6)], 8, IRON_DARK, material=1).into(g)
    ring = [(cos(a) * .12, 1.665 + sin(a) * .12, 0) for a in (tau * i / 12 for i in range(12))]
    tube(ring, .022, IRON_LIGHT, sides=6, closed=True, material=1).into(g)
    # short cable falling from the ring and trailing on the ground
    chain([(.095, 1.71, 0), (.175, 1.6, .02), (.215, 1.2, .07), (.235, .65, .12), (.255, .14, .15),
           (.34, .054, .17), (.52, .054, .19), (.66, .054, .11)], .175, .098, .019, IRON_LIGHT, roll=.6).into(g)
    return g


def _oct(r):
    return [(r * cos(a), r * sin(a)) for a in (tau * (i + .5) / 8 for i in range(8))]


def _half(w, h, s):
    """Half of the stock section on one side of the shank."""
    return [(s * .003, -h), (s * w * .72, -h), (s * w, -h * .7), (s * w, h * .7), (s * w * .72, h), (s * .003, h)]


def _band(w, h, y):
    return [(w, y - h * .72), (w, y + h * .72), (w * .72, y + h), (-w * .72, y + h), (-w, y + h * .72),
            (-w, y - h * .72), (-w * .72, y - h), (w * .72, y - h)]


def capstan(entry):
    g = Mesh(entry['id'])
    # deck plate and toothed pawl rim
    lathe([(.43, 0), (.43, .032), (.405, .05), (.1, .05)], 12, [WOOD_DARK, WOOD_DARK, WOOD_DARK]).into(g)
    for i in range(8):
        a = tau * (i + .5) / 8
        rivet((.385 * cos(a), .051, .385 * sin(a)), (0, 1, 0), .018, IRON_LIGHT).into(g)
    teeth = []
    for i in range(16):
        for share, r in ((0, .305), (.82, .355)):
            a = tau * (i + share) / 16
            teeth.append((r * cos(a), r * sin(a)))
    extrude(teeth, .04, .105, IRON, axis='Y', material=1).into(g)
    lathe([(.11, .09), (.11, .15), (.07, .16)], 8, IRON_DARK, material=1).into(g)

    g.moving_part('wheel', (0, .8, 0), 'rotate', (0, 1, 0))
    lathe([(.285, .118), (.285, .165), (.25, .185), (.155, .19), (.14, .555), (.2, .575)], 16,
          [IRON_DARK, IRON_DARK, WOOD_DARK, WOOD_DARK, WOOD_DARK], material=[1, 1, 0, 0, 0]).into(g)
    # the whelps: eight ribs that give the rope its grip
    rib = [(.12, .17), (.275, .17), (.268, .225), (.205, .29), (.192, .45), (.262, .545), (.262, .585),
           (.12, .585)]
    for i in range(8):
        whelp = extrude([(u, v) for u, v in rib], -.038, .038, WOOD if i % 2 else tone(WOOD, 1.1), axis='Z')
        whelp.rotate(tau * (i + .5) / 8, 'Y').into(g)
    # drop pawls: pinned to the drum ring, their noses resting between the teeth
    for i in range(3):
        a = tau * i / 3 + .2
        dog = extrude([(-.035, .148), (-.022, .172), (.012, .174), (.095, .12), (.092, .098), (.058, .104),
                       (-.012, .14)], .278, .314, IRON_LIGHT, axis='X', material=1)
        dog.add(rivet((.315, .156, -.012), (1, 0, 0), .019, BRASS_LIGHT))
        dog.rotate(a, 'Y').into(g)
    # drumhead with eight square sockets
    head = lathe([(.21, .565), (.285, .595), (.3, .62), (.3, .755), (.28, .778), (.2, .79)], 16,
                 [WOOD_DARK, IRON_DARK, WOOD, IRON_DARK, WOOD_LIGHT], material=[0, 1, 0, 1, 0])
    head.rotate(pi / 16, 'Y')
    holes = []
    for i in range(8):
        holes.append(box((.3, .69, 0), (.18, .078, .078), BLACK).rotate(tau * i / 8, 'Y'))
    head = head.difference(*holes)
    head.into(g)
    lathe([(.105, .775), (.1, .805), (.07, .815), (.045, .842), (0, .852)], 10,
          [BRASS, BRASS, BRASS_LIGHT, BRASS_LIGHT], material=1).into(g)
    for i in range(8):
        a = tau * (i + .5) / 8
        rivet((.215 * cos(a), .786, .215 * sin(a)), (0, 1, 0), .017, BRASS).into(g)
    # four capstan bars shipped, four sockets left open
    for i in range(4):
        bar = loft([.22, .5, .6, .62, .685, .7],
                   [_square(.035), _square(.031), _square(.027), _square(.036), _square(.034), _square(.022)],
                   [WOOD_LIGHT, WOOD_LIGHT, WOOD_DARK, WOOD_DARK, WOOD_DARK], axis='X')
        bar.move((0, .69, 0)).rotate(tau * i / 4, 'Y').into(g)
        band = box((.31, .69, 0), (.026, .086, .086), BRASS_DARK, bevel=.01, material=1)
        band.rotate(tau * i / 4, 'Y').into(g)
    g.part = 'body'
    return g


def _square(h):
    """Chamfered square (z, y) for a loft along X."""
    k = h * .55
    return [(h, -k), (h, k), (k, h), (-k, h), (-h, k), (-h, -k), (-k, -h), (k, -h)]


def ship_wheel(entry):
    g = Mesh(entry['id'])
    hub = .8
    # grated helmsman platform
    for i in range(5):
        x = -.33 + i * .132
        box((x + .066, .024, -.06), (.127, .048, .54 - (.014 if i % 2 else 0)),
            tone(WOOD, (1.0, .9, 1.08, .94, 1.02)[i])).into(g)
    for z in (-.296, .176):
        box((0, .012, z), (.68, .024, .06), WOOD_DARK).into(g)
    # two shaped stanchions carrying the rope drum
    outline = [(-.2, .04), (.2, .04), (.2, .095), (.105, .15), (.072, .3), (.065, .62), (.108, .72),
               (.108, .86), (.06, .94), (-.06, .94), (-.108, .86), (-.108, .72), (-.065, .62), (-.072, .3),
               (-.105, .15), (-.2, .095)]
    for z in (-.23, -.01):
        extrude(outline, z - .036, z + .036, WOOD_DARK, axis='Z').into(g)
        lathe([(.085, -.04), (.085, .04), (.065, .048), (0, .048)], 8, BRASS, axis='Z', center=(0, hub, z),
              material=1).into(g)
        for x in (-.155, .155):
            rivet((x, .096, z), (0, 1, 0), .018, BRASS).into(g)
    lathe([(.075, -.2), (.095, -.19), (.095, -.05), (.075, -.04)], 10, WOOD_LIGHT, axis='Z',
          center=(0, hub, 0)).into(g)
    # tiller ropes: turns round the drum and both falls into the deck blocks
    for z in (-.165, -.128, -.091):
        turn = [(cos(a) * .104, hub + sin(a) * .104, z) for a in (tau * i / 8 for i in range(8))]
        rope(turn, .019, sides=4, closed=True, lay=False, paint=tone(ROPE, 1.0 if z != -.128 else .86)).into(g)
    for s, z in ((-1, -.091), (1, -.165)):
        rope([(s * .108, hub + .01, z), (s * .155, .45, z), (s * .235, .08, z)], .018, sides=4).into(g)
        box((s * .24, .075, z), (.07, .07, .075), WOOD_DARK).into(g)
        rivet((s * .24, .111, z), (0, 1, 0), .018, BRASS).into(g)
    tube([(0, hub, -.02), (0, hub, .21)], .032, IRON, sides=6, material=1).into(g)

    g.moving_part('wheel', (0, hub, 0), 'rotate', (0, 0, 1))
    z = .15
    felloe = [(.455, -.034), (.47, -.046), (.546, -.046), (.562, -.03), (.562, .03), (.53, .046), (.522, .056),
              (.49, .056), (.482, .046), (.455, .034)]
    colours = [WOOD_DARK, WOOD, WOOD_DARK, WOOD_DARK, WOOD, BRASS, BRASS_LIGHT, BRASS, WOOD, WOOD_DARK]
    lathe(felloe, 16, colours, axis='Z', center=(0, hub, z), closed=True,
          material=[0] * 5 + [1] * 3 + [0] * 2).into(g)
    turned_spoke = [(.033, .08), (.044, .18), (.022, .34), (.036, .465), (.022, .59), (.042, .665), (.036, .71),
                    (0, .739)]
    for i in range(8):
        king = i == 2
        spoke = lathe(turned_spoke, 6, [WOOD_LIGHT] * 4 + [BRASS if king else WOOD_DARK] + [
            BRASS_LIGHT if king else WOOD_LIGHT] * 2, axis='X')
        spoke.rotate(tau * i / 8, 'Z').move((0, hub, z)).into(g)
    lathe([(.11, -.062), (.125, -.045), (.125, .045), (.11, .062), (.075, .065), (.07, .09), (.035, .1),
           (.02, .118), (0, .118)], 10, [WOOD_DARK, BRASS_DARK, WOOD_DARK, BRASS, BRASS, BRASS, BRASS_LIGHT,
                                         BRASS_LIGHT], axis='Z', center=(0, hub, z),
          material=[0, 1, 0, 1, 1, 1, 1, 1]).into(g)
    for i in range(8):
        a = tau * (i + .5) / 8
        rivet((.508 * cos(a), hub + .508 * sin(a), z + .055), (0, 0, 1), .016, IRON_DARK).into(g)
    g.part = 'body'
    return g


def rope_coil(entry):
    g = Mesh(entry['id'])
    r = .029
    # flemish coil laid flat, the outer fall running off to a whipped end
    path = []
    start, pitch = .06, .062
    turns = 3.75                              # ends heading +X at the front
    a = 0.0
    while a < turns * tau:
        radius = start + pitch * a / tau
        path.append(Vector((radius * cos(a), r, -radius * sin(a))))
        a += .045 / max(.085, radius)
    end = path[-1]
    tail = [Vector((.09, r, .305)), Vector((.17, r, .352)), Vector((.25, r, .39)),
            Vector((.31, r, .376)), Vector((.335, r, .325))]
    rope(path + tail, r).into(g)
    # the inner end lifts and crosses the first turns
    inner = [path[0], Vector((.035, .046, .03)), Vector((-.03, .048, .066)), Vector((-.102, .048, .052)),
             Vector((-.138, .046, -.02)), Vector((-.122, .044, -.092))]
    rope(inner, r, smooth=3).into(g)
    for a_, b_ in ((inner[-1] + Vector((-.006, 0, .022)), inner[-1] + Vector((.016, -.001, -.042))),
                   (Vector((.33, r, .345)), Vector((.342, r, .292)))):
        whipping(a_, b_, r * 1.12, RED).into(g)
    return g


def _drape(x, z):
    """Height of the net lying in folds over its own bunched middle."""
    def hump(cx, cz, wx, wz, h):
        return h * exp(-(((x - cx) / wx) ** 2 + ((z - cz) / wz) ** 2))
    y = hump(.18, -.12, .34, .5, .25) + hump(-.42, .3, .32, .24, .17) + hump(-.35, -.55, .24, .22, .1)
    y += .035 * max(0, sin(x * 9 + z * 4)) * exp(-(x * x + z * z) * .7)
    return y


def _net_point(u, w):
    """Map the flat square to the slack outline on the deck."""
    x = u * (.955 + .045 * cos(w * 4.2)) + .035 * sin(w * 5.1) * (1 - u * u)
    z = w * (.95 + .05 * cos(u * 3.1 + 1.0)) + .035 * sin(u * 4.3) * (1 - w * w)
    return Vector((max(-1.0, min(1.0, x)), .027 + _drape(x, z), max(-1.0, min(1.0, z))))


def _knot(at, r, paint):
    verts = [(r, -r * .4, 0), (-r * .6, -r * .4, r * .85), (-r * .6, -r * .4, -r * .85), (0, r * .85, 0)]
    faces = [(0, 2, 1), (0, 1, 3), (1, 2, 3), (2, 0, 3)]
    return Solid(verts, faces, paint, 0).move(at)


def net(entry):
    g = Mesh(entry['id'])
    cord, knot = '#4f857c', '#3a665f'
    n = 6                                   # diamond meshes across
    step = 2.0 / n
    # diagonal cords through a lattice of half meshes
    nodes = {(i, j) for i in range(n * 2 + 1) for j in range(n * 2 + 1) if (i + j) % 2 == 0}
    uv = lambda i, j: (-1 + i * step / 2, -1 + j * step / 2)
    for di, dj in ((1, 1), (1, -1)):
        for start in sorted(nodes):
            if (start[0] - di, start[1] - dj) in nodes:
                continue
            line, p = [start], start
            while (p[0] + di, p[1] + dj) in nodes:
                p = (p[0] + di, p[1] + dj)
                line.append(p)
            if len(line) < 2:
                continue
            points = []
            for a, b in zip(line, line[1:]):
                (ua, wa), (ub, wb) = uv(*a), uv(*b)
                points.append(_net_point(ua, wa))
            points.append(_net_point(*uv(*line[-1])))
            tube(points, .017, cord if di == dj else tone(cord, 1.14), sides=3).into(g)
    for i, j in sorted(nodes):
        if 0 < i < n * 2 and 0 < j < n * 2 and i % 2 == j % 2:
            _knot(_net_point(*uv(i, j)), .032, knot).into(g)
    # head rope round the whole edge
    k7 = [-1 + k / 3 for k in range(6)]
    edge = [(t, -1) for t in k7] + [(1, t) for t in k7] + [(-t, 1) for t in k7] + [(-1, -t) for t in k7]
    rope([_net_point(u, w) for u, w in edge], .028, sides=4, closed=True, lay=False).into(g)
    # cork floats on one edge, lead sinkers on the other
    for k, u in enumerate((-.8, -.4, 0, .4, .8)):
        at, to = _net_point(u - .06, 1), _net_point(u + .06, 1)
        mid = (at + to) / 2 + Vector((0, .025, 0))
        axis = (to - at).normalized()
        cork = lathe([(.032, -.075), (.058, -.03), (.058, .03), (.032, .075)], 6, ['#c9854a', RED, '#dc9a5c'],
                     axis='Z')
        aim(cork, axis, mid).into(g)
    for u in (-.5, .5):
        at, to = _net_point(u - .04, -1), _net_point(u + .04, -1)
        aim(lathe([(.02, -.045), (.036, -.02), (.036, .02), (.02, .045)], 6, IRON_LIGHT, axis='Z', material=1),
            to - at, (at + to) / 2 + Vector((0, .016, 0))).into(g)
    # two glass floats in their rope slings on the pile
    for (u, w, r) in ((.34, .02, .1), (.1, -.42, .078)):
        at = _net_point(u, w) + Vector((0, r * .78, 0))
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r)
        bm.verts.index_update()
        ball = Solid([v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], '#3e9a86', 2)
        bm.free()
        ball.move(at).into(g)
        for turn in ((0, pi / 2) if r > .09 else (pi / 4,)):
            loop = [at + Vector((cos(a) * cos(turn), sin(a), cos(a) * sin(turn))) * (r + .004)
                    for a in (tau * i / 8 for i in range(8))]
            tube(loop, .009, ROPE, sides=3, closed=True).into(g)
    return g


def buoy(entry):
    g = Mesh(entry['id'])
    n = 14
    red, white = '#c2412f', '#e8e2cf'
    rows = [(0, 0), (.1, 0), (.135, .03), (.27, .15), (.3, .19), (.3, .235), (.296, .24), (.306, .34),
            (.3, .345), (.29, .43), (.2, .495), (.12, .52), (0, .525)]
    anti = '#7b2d27'
    paints = [anti, IRON_DARK, anti, anti, BLACK, red, white, red, red, red, IRON, IRON]
    paints = [anti, anti, anti, anti, anti, IRON, white, white, red, red, red, IRON]
    lathe(rows, n, paints).into(g)
    hoop(.324, .28, .2, .245, n, IRON_DARK).into(g)
    hoop(.318, .28, .33, .36, n, IRON).into(g)
    ring_of_rivets(14, .324, .222, .014, SILVER, start=pi / 14).into(g)
    ring_of_rivets(7, .302, .4, .016, '#d9806a', start=0).into(g)
    ring_of_rivets(7, .235, .472, .016, SILVER, start=.2).into(g)
    # inspection hatch
    lathe([(.055, 0), (.05, .02), (0, .026)], 8, IRON_LIGHT, material=1).rotate(radians(36), 'X').move(
        (0, .46, .232)).into(g)
    # cage with the lamp
    for i in range(4):
        a = pi / 4 + i * pi / 2
        c, s = cos(a), sin(a)
        tube([(.2 * c, .48, .2 * s), (.19 * c, .6, .19 * s), (.13 * c, .72, .13 * s), (.07 * c, .775, .07 * s)],
             .019, IRON, sides=4, smooth=3, material=1).into(g)
    hoop(.198, .17, .59, .615, 12, IRON_DARK).into(g)
    lathe([(.105, .51), (.095, .555), (.06, .562)], 10, BRASS, material=1).into(g)
    lathe([(.062, .555), (.072, .575), (.072, .655), (.062, .675)], 10, [AMBER, LAMP, AMBER], material=3).into(g)
    lathe([(.084, .67), (.075, .695), (.035, .72), (.022, .735)], 10, BRASS, material=1).into(g)
    tube([(0, .73, 0), (0, .79, 0)], .016, IRON, sides=6, material=1).into(g)
    lathe([(.095, .762), (.095, .787), (.05, .812), (.025, .815)], 10, IRON_DARK, material=1).into(g)
    eye = [(cos(a) * .052, .862 + sin(a) * .052, 0) for a in (tau * i / 10 for i in range(10))]
    tube(eye, .015, IRON_LIGHT, sides=5, closed=True, material=1).into(g)
    return g


DESIGNS = {'anchor': anchor, 'capstan': capstan, 'ship-wheel': ship_wheel, 'rope-coil': rope_coil, 'net': net,
           'buoy': buoy}
