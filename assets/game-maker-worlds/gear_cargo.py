"""Ship's stores: water cask, cargo crate and pirate treasure chest (MIT).

Maritime relatives of the shared storage props (same build: coopered staves,
framed planks, iron bound vault lid) with rope beckets, stencils, brass and a
hoard, inside the tighter triangle budget of the equipment.
"""
from math import sin, cos, pi, tau, sqrt
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude, tone
from gear_common import (BLACK, BRASS, BRASS_DARK, BRASS_LIGHT, IRON, IRON_DARK, IRON_LIGHT, RED, ROPE_DARK, SILVER,
    WOOD, WOOD_DARK, WOOD_LIGHT, aim, plank_drum, rivet, rod, rope)

CASK = '#a5693a'
TONES = (1.0, 1.1, .9, 1.05)


def _anchor_mark(size, thick, paint):
    """Stencilled anchor lying in XY, centred, facing +Z."""
    half = [(.0, -.5), (.24, -.42), (.42, -.1), (.52, -.14), (.46, .1), (.22, -.07), (.33, -.1), (.22, -.28),
            (.07, -.34), (.07, .16), (.26, .16), (.26, .28), (.07, .28), (.14, .38), (.09, .48), (.0, .51)]
    outline = half + [(-x, y) for x, y in reversed(half[1:-1])]
    return extrude([(x * size, y * size) for x, y in outline], -thick / 2, thick / 2, paint, axis='Z')


def _skull(size, thick, paint, dark):
    """Skull over crossed bones in XY, facing +Z."""
    s = size
    out = Solid()
    for turn in (.62, -.62):
        bone = box((0, -.12 * s, -thick * .2), (1.05 * s, .1 * s, thick * .6), paint)
        for x in (-.52, .52):
            bone.add(box((x * s, -.12 * s, -thick * .15), (.12 * s, .2 * s, thick * .7), paint))
        out.add(bone.rotate(turn, 'Z', (0, -.12 * s, 0)))
    head = [(-.15, -.26), (-.16, -.12), (-.29, -.02), (-.28, .2), (-.14, .34), (.14, .34), (.28, .2),
            (.29, -.02), (.16, -.12), (.15, -.26)]
    out.add(extrude([(x * s, y * s) for x, y in head], -thick * .3, thick * .5, paint, axis='Z'))
    for x in (-.125, .125):
        out.add(box((x * s, .06 * s, thick * .45), (.13 * s, .13 * s, thick * .4), dark))
    out.add(box((0, -.09 * s, thick * .45), (.06 * s, .09 * s, thick * .4), dark))
    return out


def _becket(points, r=.02):
    """Rope grip through two wooden cleats."""
    return rope(points, r, smooth=1, sides=5)


def barrel(entry):
    g = Mesh(entry['id'])
    levels = ((0, .318), (.1, .352), (.26, .386), (.43, .398), (.6, .386), (.76, .352), (.86, .318))
    drum = plank_drum(levels, 14, CASK, tone(CASK, .55))
    # open the chime so the head sits sunk inside the staves
    drum = drum.difference(lathe([(.282, .805), (.282, 1.0)], 14, tone(CASK, .7)))
    drum.into(g)
    edge = .295
    cuts = (-edge, -.15, 0, .15, edge)
    for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
        xs = (a + .003, (a + b) / 2, b - .003)
        outline = [(x, -sqrt(max(.0016, edge ** 2 - x ** 2))) for x in xs]
        outline += [(x, -z) for x, z in reversed(outline)]
        extrude(outline, .78, .826, tone(WOOD_LIGHT, TONES[i] * .92), axis='Y').into(g)
    _anchor_mark(.27, .012, IRON_DARK).rotate(-pi / 2, 'X').move((0, .828, .0)).into(g)
    lathe([(.042, .82), (.036, .845), (0, .848)], 6, WOOD_DARK, center=(.17, 0, -.06)).into(g)

    def radius(y):
        for (ya, ra), (yb, rb) in zip(levels, levels[1:]):
            if ya <= y <= yb:
                return ra + (rb - ra) * (y - ya) / (yb - ya)
        return levels[-1][1]
    for low, high in ((.025, .08), (.19, .235), (.625, .67), (.78, .835)):
        lathe([(radius(low) - .018, low), (radius(low) + .01, low), (radius(high) + .01, high),
               (radius(high) - .018, high)], 14, IRON, material=1, closed=True).into(g)
    # brass shield with the fleet's anchor on the belly
    plate = extrude([(-.105, .545), (.105, .545), (.105, .4), (0, .315), (-.105, .4)], .36, .404, BRASS,
                    axis='Z', material=1)
    plate.into(g)
    _anchor_mark(.175, .012, IRON_DARK).move((0, .44, .406)).into(g)
    # wooden tap low in the belly
    tube([(0, .15, .33), (0, .15, .44)], [.032, .024], WOOD_DARK, sides=6).into(g)
    tube([(0, .15, .415), (0, .215, .415)], .012, BRASS, sides=4, material=1).into(g)
    box((0, .22, .415), (.075, .02, .024), BRASS, material=1).into(g)
    # rope beckets to sling the cask
    for s in (-1, 1):
        _becket([(s * .355, .61, -.12), (s * .425, .52, -.075), (s * .438, .48, 0), (s * .425, .52, .075),
                 (s * .355, .61, .12)]).into(g)
        for z in (-.12, .12):
            lathe([(0, -.032), (.034, 0), (0, .036)], 6, ROPE_DARK, center=(s * .36, .615, z)).into(g)
    return g


def crate(entry):
    g = Mesh(entry['id'])
    half, seam, top = .5, .995, 1.105
    wood, frame = WOOD, WOOD_DARK
    box((0, .075, 0), (.93, .07, .93), tone(frame, .8)).into(g)
    # inner walls, then the planking and the frame outside
    for s in (-1, 1):
        box((s * .44, .53, 0), (.04, .9, .86), tone(frame, .75)).into(g)
        box((0, .53, s * .44), (.9, .895, .04), tone(frame, .7)).into(g)
    for x in (-half + .06, half - .06):
        for z in (-half + .06, half - .06):
            box((x, seam / 2, z), (.12, seam, .12), frame, bevel=.018).into(g)
    for face in range(4):
        turn = face * pi / 2
        parts = []
        for i in range(4):
            low = .13 + i * .183
            parts.append(box((0, low + .09, .462), (.79, .176, .042), tone(wood, TONES[(i + face) % 4])))
        for low in (.012, seam - .122):
            parts.append(box((0, low + .058, .488), (.772 + (.004 if face % 2 else 0), .116, .04),
                             tone(frame, 1.14), bevel=.012 if low > .5 else 0))
        if face:
            flip = 1 if face % 2 else -1
            brace = extrude([(-.385 * flip, .12), (-.27 * flip, .12), (.385 * flip, .76),
                             (.385 * flip, seam - .112), (.27 * flip, seam - .112), (-.385 * flip, .23)],
                            .48, .5, tone(WOOD_LIGHT, .98), axis='Z')
            parts.append(brace)
        for part in parts:
            part.rotate(turn, 'Y').into(g)
    # stencilled board nailed across the front
    box((0, .52, .495), (.52, .4, .034), WOOD_LIGHT, bevel=.01).into(g)
    _anchor_mark(.3, .012, IRON_DARK).move((0, .52, .515)).into(g)
    for x in (-.2, .2):
        box((x, .52, .515), (.042, .32, .01), RED).into(g)
        for y in (.35, .69):
            rivet((x, y + (.012 if y > .5 else -.012), .512), (0, 0, 1), .018, IRON_LIGHT).into(g)
    # rope grips on the sides between wooden cleats, brass shoes on the corners
    for s in (-1, 1):
        for z in (-.2, .2):
            box((s * .522, .66, z), (.05, .13, .085), frame).into(g)
        _becket([(s * .535, .66, -.2), (s * .565, .56, -.13), (s * .572, .52, 0), (s * .565, .56, .13),
                 (s * .535, .66, .2)], .024).into(g)
        for z in (-.2, .2):
            lathe([(.034, 0), (0, .036)], 6, ROPE_DARK, axis='X').scale((s, 1, 1)).move((s * .545, .66, z)).into(g)
        for z in (-.44, .44):
            box((s * .447, seam - .062, z), (.126, .085, .126), BRASS_DARK, material=1).into(g)
    # cargo: straw and three corked bottles of rum
    lathe([(.4, .5), (.42, .62), (.3, .68), (0, .7)], 8, ['#c9a650', '#d8b866', '#d8b866']).into(g)
    for x, z in ((-.19, .13), (.2, .16)):
        lathe([(.095, .62), (.1, .8), (.04, .86), (.036, .92), (.044, .945), (0, .95)], 6,
              ['#2f6b4b', '#3f7f5a', '#2f6b4b', WOOD_LIGHT, WOOD_LIGHT], center=(x, 0, z)).into(g)
    for x in (-.28, .28):
        box((x, seam - .07, -.512), (.09, .11, .022), IRON, material=1).into(g)

    g.outward = ('lid',)                                    # hinged at the back, opens upwards
    g.moving_part('lid', (0, 1.0, -.5), 'hinge', (1, 0, 0))
    low, high = seam + .002, top - .022
    for i in range(5):
        x = -.51 + i * .204
        box((x + .102, (low + high) / 2, 0), (.2, high - low, 1.04), tone(WOOD_LIGHT, TONES[i % 4] * .95),
            bevel=.012).into(g)
    for z in (-.44, .44):
        box((0, high + .006, z), (1.05, .032, .13), frame).into(g)
        for x in (-.44, .44):
            rivet((x, high + .024, z), (0, 1, 0), .02, SILVER).into(g)
    # skull branded on the lid
    _skull(.34, .016, IRON_DARK, WOOD_LIGHT).rotate(-pi / 2, 'X').move((0, high + .007, -.02)).into(g)
    box((0, seam + .05, .524), (.13, .09, .02), IRON, material=1).into(g)
    box((0, seam - .012, .532), (.06, .09, .018), IRON, material=1).into(g)
    for x in (-.28, .28):
        box((x, seam + .045, -.516), (.09, .08, .022), IRON, material=1).into(g)
    g.part = 'body'
    return g


def _coin(at, tilt, turn, paint, r=.05):
    return lathe([(r, 0), (r * .86, .017), (0, .02)], 6, paint, material=1).rotate(tilt, 'X').rotate(
        turn, 'Y').move(at)


def treasure_chest(entry):
    g = Mesh(entry['id'])
    seam, hw, hd, rise = .58, .47, .32, .285
    wood, metal, stud = '#84472f', BRASS, BRASS_LIGHT
    for x in (-.44, .44):
        for z in (-.29, .29):
            box((x, .05, z), (.12, .1, .12), tone(wood, .6)).into(g)
    box((0, .11, 0), (2 * hw - .06, .05, 2 * hd - .06), tone(wood, .6)).into(g)
    for i in range(4):
        low = .09 + i * .118
        for z in (-hd + .024, hd - .024):
            box((0, low + .058, z), (2 * hw - .02, .114, .046), tone(wood, TONES[i])).into(g)
        for x in (-hw + .024, hw - .024):
            box((x, low + .06, 0), (.044, .114, 2 * hd - .09), tone(wood, TONES[(i + 1) % 4])).into(g)
    for z in (-hd + .012, hd - .012):
        box((0, seam - .03, z), (2 * hw + .014, .05, .05), metal, material=1).into(g)
    for x in (-hw + .012, hw - .012):
        box((x, seam - .032, 0), (.048, .046, 2 * hd - .045), metal, material=1).into(g)
    for x in (-hw, hw):
        for z in (-hd, hd):
            box((x, .33, z), (.075, .48, .075), IRON, material=1).into(g)
    for x in (-.25, .25):
        for z, out in ((hd + .006, 1), (-hd - .006, -1)):
            box((x, .32, z), (.075, .47, .022), metal, material=1).into(g)
            if out > 0:
                for y in (.15, .46):
                    rivet((x, y, z + .011), (0, 0, 1), .022, stud).into(g)
    plate = extrude([(-.09, .42), (0, .39), (.09, .42), (.09, .55), (-.09, .55)], hd, hd + .032, metal, axis='Z',
                    material=1)
    plate.into(g)
    box((0, .5, hd + .034), (.034, .034, .012), BLACK).into(g)
    box((0, .465, hd + .034), (.016, .044, .01), BLACK).into(g)
    # rope beckets on both ends
    for s in (-1, 1):
        for z in (-.15, .15):
            box((s * .482, .47, z), (.045, .075, .07), WOOD_DARK).into(g)
        _becket([(s * .492, .47, -.15), (s * .515, .37, -.11), (s * .522, .31, 0), (s * .515, .37, .11),
                 (s * .492, .47, .15)], .022).into(g)
    # the hoard: a heap of gold under loose coins, gems, goblet, crown and pearls
    heap = lathe([(.43, .36), (.41, .47), (.3, .525), (.15, .55), (0, .56)], 9,
                 ['#b8862a', '#d9a92f', '#e3b63c', '#d9a92f'], material=1)
    heap.scale((1, 1, .63)).jitter(.1, 5).into(g)
    for k, (x, y, z, tilt, turn) in enumerate((
            (-.34, .495, .1, .5, .3), (-.22, .53, .13, .3, 1.7), (-.3, .50, -.11, -.5, .7), 
            (.02, .552, .1, .25, .9), (.34, .50, -.08, -.4, 1.1), (.33, .50, .13, .45, 2.6),
            (.16, .545, -.08, -.3, .2))):
        _coin((x, y, z), tilt, turn, '#f6d269' if k % 2 else '#e7b437').into(g)
    for x, y, z, paint in ((-.2, .545, .03, '#c23355'), (.11, .575, .03, '#24a37a'), (-.04, .56, .17, '#3a74d0')):
        lathe([(0, -.035), (.055, .005), (.032, .038), (0, .045)], 6, paint, center=(x, y, z), material=1).into(g)
    lathe([(.05, .52), (.016, .545), (.016, .6), (.062, .655), (.066, .7), (.05, .7), (0, .665)], 8,
          ['#f6d269', '#e0ad33', '#e0ad33', '#e0ad33', '#f6d269', '#8a6320'], center=(.25, 0, .02),
          material=1).into(g)
    lathe([(.068, 0), (.072, .045), (.056, .045), (.054, 0)], 7, '#f2c94c', closed=True, material=1).rotate(
        -.25, 'Z').move((-.09, .56, -.07)).into(g)
    for i in range(4):
        a = tau * i / 4 + .4
        point = extrude([(-.024, .04), (.024, .04), (0, .1)], -.006, .006, '#f6d269', axis='Z', material=1)
        point.move((0, 0, .064)).rotate(a, 'Y').rotate(-.25, 'Z').move((-.09, .56, -.07)).into(g)
    path = [Vector(p) for p in ((-.3, .515, .05), (-.25, .54, .12), (-.17, .555, .15), (-.09, .56, .13),
                                (-.05, .565, .07), (-.1, .57, .01), (-.18, .565, .02), (-.22, .55, .07))]
    for p in path:
        lathe([(0, -.022), (.023, 0), (0, .022)], 6, '#efe9dc').move(p).into(g)
    tube(path, .007, '#cfc5ae', sides=3).into(g)

    g.outward = ('lid',)                                    # hinged at the back, opens upwards
    g.moving_part('lid', (0, .6, -.325), 'hinge', (1, 0, 0))
    base, steps = seam + .001, 8

    def arc(sz, sy, i, lift=0.0):
        a = pi * i / steps
        return (-sz * cos(a), base + lift + sy * sin(a))
    for i in range(steps):
        outline = [arc(hd, rise, i), arc(hd, rise, i + 1), arc(hd - .05, rise - .05, i + 1),
                   arc(hd - .05, rise - .05, i)]
        extrude(outline, -hw + .012, hw - .012, tone(wood, TONES[i % 4]), axis='X').into(g)
    for s in (-1, 1):
        end = [arc(hd - .028, rise - .028, i, .002) for i in range(steps + 1)]
        extrude(end, s * (hw - .04), s * (hw - .006), tone(wood, .8), axis='X').into(g)
    for x, width, paint in ((-hw, .07, IRON), (-.25, .075, metal), (.25, .075, metal), (hw, .07, IRON)):
        outline = [arc(hd + .013, rise + .013, i, .002) for i in range(steps + 1)]
        outline += [arc(hd - .018, rise - .018, i, .002) for i in range(steps, -1, -1)]
        extrude(outline, x - width / 2, x + width / 2, paint, axis='X', material=1).into(g)
        if abs(x) < .4:
            for i in (2, 6):
                a = pi * i / steps
                z, y = arc(hd + .012, rise + .012, i)
                n = Vector((0, sin(a) / rise, -cos(a) / hd)).normalized()
                rivet((x, y, z), n, .024, stud).into(g)
    for z in (-hd + .004, hd - .004):
        box((0, base + .019, z), (2 * hw + .01, .044, .042), metal, material=1).into(g)
    box((0, seam + .012, hd + .03), (.06, .085, .018), metal, material=1).into(g)
    # skull and bones on a shield let into the vault
    angle = 2.02
    z, y = -hd * cos(angle), base + rise * sin(angle)
    normal = Vector((0, sin(angle) / rise, -cos(angle) / hd)).normalized()
    medal = lathe([(.122, -.03), (.122, .014), (.1, .024), (0, .024)], 10, [BRASS, BRASS_LIGHT, '#2a1d18'],
                  axis='Z', material=[1, 1, 0])
    medal.add(_skull(.165, .014, '#efe4c4', '#2a1d18').move((0, .002, .03)))
    aim(medal, normal, Vector((0, y, z)) + normal * .004).into(g)
    for x in (-.3, .3):
        rod((x - .06, seam + .008, -hd - .01), (x + .06, seam + .008, -hd - .01), .02, IRON, sides=4).into(g)
    g.part = 'body'
    return g


DESIGNS = {'barrel': barrel, 'crate': crate, 'treasure-chest': treasure_chest}
