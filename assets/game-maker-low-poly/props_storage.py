"""Storage props: wooden crate, supply case, barrels, pallet, chest, container (MIT)."""
from math import cos, sin, pi, tau, atan2, sqrt
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude, loft, tone
from props_kit import *


# -- wooden crate -------------------------------------------------------------

def crate_wood(entry):
    g = Mesh(entry['id'])
    half, seam, top = .535, .94, 1.105
    wall = .47                       # inner liner, the planks sit on it
    liner = block(-wall, wall, .05, seam - .012, -wall, wall, tone(WOOD_DARK, .9))
    liner = liner.difference(block(-wall + .05, wall - .05, .13, seam + .1, -wall + .05, wall - .05,
                                   tone(WOOD_DARK, .72)))
    liner.into(g)
    post = .13
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * (half - post / 2), sz * (half - post / 2)
            box((x, seam / 2, z), (post, seam, post), WOOD_DARK, bevel=.018).into(g)
            box((x + sx * .004, .06, z + sz * .004), (post + .014, .12, post + .014), IRON,
                material=1).into(g)
    tones = (1.0, 1.08, .93, 1.03)
    for face in range(4):
        turn = face * pi / 2
        parts = []
        for i in range(4):
            low = .135 + i * .171
            parts.append(box((0, low + .082, .488), (.83, .164, .046), tone(WOOD, tones[(i + face) % 4])))
        for low in (.022, seam - .128):
            parts.append(box((0, low + .058, .508), (.832, .118, .044), tone(WOOD_DARK, 1.08), bevel=.012))
        # one diagonal brace per face, running between the two rails
        flip = 1 if face % 2 == 0 else -1
        brace = extrude([(-.405, .132), (-.29, .132), (.405, .7), (.405, seam - .12), (.29, seam - .12),
                         (-.405, .25)], .505, .527, tone(WOOD_LIGHT, .98), axis='Z')
        if flip < 0:
            brace.scale((-1, 1, 1))
        parts.append(brace)
        for x in (-.35, .35):
            for y in (seam - .07,):
                parts.append(bolt((x, y, .53), '+z', .017, .009, SILVER))
        for part in parts:
            part.rotate(turn, 'Y').into(g)
    # contents: straw and three green bottles
    straw = cushion((0, .62, 0), (.82, .16, .82), '#d6b866', crown=.05, pinch=.95)
    straw.jitter(.09, 3).into(g)
    for x, z in ((-.2, .14), (.2, .16), (.02, -.2)):
        lathe([(.105, .6), (.11, .8), (.05, .84), (.04, .89), (.052, .9), (.05, .92)], 6,
              ['#3f7558', '#3f7558', '#3f7558', CREAM, CREAM], center=(x, 0, z)).into(g)
    # hinges on the body
    for x in (-.3, .3):
        box((x, seam - .075, -.54), (.09, .12, .024), IRON, material=1).into(g)

    g.moving_part('lid', (.0001, seam + .004, -half - .016), 'hinge', (1, 0, 0))
    low, high = seam, top - .025
    for i in range(5):
        x = -.5 + i * .2
        box((x + .1, (low + high) / 2, 0), (.197, high - low, 1.066), tone(WOOD_LIGHT, tones[i % 4] * .96),
            bevel=.013).into(g)
    for z in (-.47, .47):
        box((0, high + .006, z), (1.082, .038, .14), WOOD_DARK, bevel=.011).into(g)
        for x in (-.46, .46):
            bolt((x, high + .025, z), '+y', .016, .009, SILVER).into(g)
    for x in (-.47, .47):
        box((x, high + .004, 0), (.14, .034, .81), WOOD_DARK, bevel=.01).into(g)
    brace = extrude([(-.405, -.41), (-.29, -.41), (.405, .3), (.405, .41), (.29, .41), (-.405, -.3)],
                    high - .006, high + .02, tone(WOOD_DARK, 1.12), axis='Y')
    brace.into(g)
    # iron hasp on the front edge of the lid
    box((0, seam + .06, half + .006), (.14, .1, .02), IRON, material=1).into(g)
    box((0, seam - .01, half + .017), (.07, .1, .018), IRON, material=1).into(g)
    bolt((0, seam - .03, half + .026), '+z', .022, .012, SILVER).into(g)
    for x in (-.3, .3):
        box((x, seam + .045, -half - .006), (.09, .09, .024), IRON, material=1).into(g)
        rod((x - .065, seam + .004, -half - .016), (x + .065, seam + .004, -half - .016), .022, STEEL,
            material=1).into(g)
    g.part = 'body'
    return g


# -- rugged supply case -------------------------------------------------------

def _case_ring(hw, hd, chamfer):
    return [(hw, -hd + chamfer), (hw, hd - chamfer), (hw - chamfer, hd), (-hw + chamfer, hd),
            (-hw, hd - chamfer), (-hw, -hd + chamfer), (-hw + chamfer, -hd), (hw - chamfer, -hd)]


def supply_case(entry):
    g = Mesh(entry['id'])
    shell, trim = '#c9833a', '#2b363c'
    seam, top = .33, .49
    body = loft([.035, .075, seam - .05, seam - .048, seam - .006],
                [_case_ring(.38, .25, .07), _case_ring(.41, .28, .08), _case_ring(.41, .28, .08),
                 _case_ring(.422, .292, .082), _case_ring(.422, .292, .082)],
                [shell, shell, trim, trim], axis='Y')
    body = body.difference(block(-.36, .36, .1, .6, -.23, .23, trim))
    body.into(g)
    for x in (-.3, .3):
        for z in (-.19, .19):
            box((x, .025, z), (.12, .05, .1), trim, bevel=.014).into(g)
    # front: recessed carry handle and two over-centre latches
    for x in (-.08, .08):
        box((x, .2, .288), (.035, .05, .03), trim).into(g)
    tube([(-.08, .2, .29), (-.08, .19, .32), (0, .188, .325), (.08, .19, .32), (.08, .2, .29)], .017,
         BLACK, sides=6).into(g)
    for x in (-.25, .25):
        box((x, seam - .07, .286), (.105, .1, .03), IRON, bevel=.008, material=1).into(g)
        box((x, seam - .012, .31), (.075, .09, .026), BLACK, bevel=.008).into(g)
    # side grips and vent ribs
    for s in (-1, 1):
        for z in (-.12, 0, .12):
            box((s * .412, .17, z), (.026, .16, .055), tone(shell, .88), bevel=.008).into(g)
    for x in (-.22, .22):
        box((x, seam - .05, -.29), (.1, .06, .024), trim).into(g)
    # contents: grey foam with a torch, a radio and a medical tin
    foam = block(-.368, .368, .095, .265, -.238, .238, '#46555d')
    foam = foam.difference(block(-.31, -.13, .2, .4, -.17, .17, BLACK),
                           block(-.07, .1, .2, .4, -.17, .17, BLACK),
                           block(.15, .32, .2, .4, -.17, .17, BLACK))
    foam.into(g)
    lathe([(0, -.15), (.042, -.15), (.042, .05), (.062, .09), (.062, .15), (.05, .155), (0, .155)], 8,
          [STEEL, IRON, IRON, STEEL, STEEL, LAMP], axis='Z', material=[1, 0, 0, 1, 1, 3],
          center=(-.22, .235, 0)).into(g)
    block(-.05, .08, .19, .27, -.15, .09, '#39473f', .012).into(g)
    rod((-.03, .24, -.13), (-.03, .29, -.2), .011, BLACK).into(g)
    block(-.02, .05, .265, .277, -.02, .05, CYAN, material=3).into(g)
    block(.162, .308, .19, .27, -.155, .155, WHITE, .012).into(g)
    cross = extrude([(-.018, -.055), (.018, -.055), (.018, -.018), (.055, -.018), (.055, .018), (.018, .018),
                     (.018, .055), (-.018, .055), (-.018, .018), (-.055, .018), (-.055, -.018),
                     (-.018, -.018)], .265, .278, '#2f9e5f', axis='Y')
    cross.move((.235, 0, 0)).into(g)

    g.moving_part('lid', (.0001, seam, -.302), 'hinge', (1, 0, 0))
    lid = loft([seam, seam + .042, seam + .044, top - .04, top],
               [_case_ring(.424, .294, .083), _case_ring(.424, .294, .083), _case_ring(.412, .282, .08),
                _case_ring(.412, .282, .08), _case_ring(.37, .24, .07)],
               [trim, trim, shell, shell], axis='Y')
    lid = lid.difference(block(-.36, .36, seam - .1, seam + .09, -.23, .23, '#46555d'))
    lid.into(g)
    for x in (-.25, .25):
        box((x, top + .004, 0), (.11, .03, .4), tone(shell, 1.08), bevel=.012).into(g)
    star = [((.125 if i % 2 == 0 else .052) * cos(pi / 2 + i * pi / 5),
             -(.125 if i % 2 == 0 else .052) * sin(pi / 2 + i * pi / 5)) for i in range(10)]
    extrude(star, top - .006, top + .014, WHITE, axis='Y').into(g)
    for x in (-.25, .25):
        box((x, seam + .037, .3), (.09, .05, .028), IRON, material=1).into(g)
        rod((x - .07, seam, -.3), (x + .07, seam, -.3), .019, STEEL, material=1).into(g)
        box((x, seam + .035, -.29), (.09, .06, .022), trim).into(g)
    g.part = 'body'
    return g


# -- barrels ------------------------------------------------------------------

def barrel_wood(entry):
    g = Mesh(entry['id'])
    staves = 16
    levels = ((0, .318), (.09, .343), (.24, .374), (.445, .392), (.65, .374), (.8, .343), (.89, .318))
    stations, rings = [], []
    for y, r in levels:
        outline = []
        for i in range(staves):
            for share, k in ((.04, 1.0), (.96, 1.0), (1.0, .972)):
                a = tau * (i + share) / staves
                outline.append((r * k * cos(a), r * k * sin(a)))
        stations.append(y)
        rings.append(outline)
    shell = loft(stations, rings, WOOD, axis='Y')
    tones = (1.0, 1.16, .86, 1.07, .93, 1.12)

    def stave(c, n):
        turn = (atan2(c.z, c.x) % tau) / tau * staves
        if turn % 1 < .03 or turn % 1 > .95:
            return tone(WOOD_DARK, .8)
        return tone(WOOD, tones[int(turn) % len(tones)])
    shell.paint(stave, lambda c, n: abs(n.y) < .5)
    shell = shell.difference(lathe([(.282, .815), (.282, 1.0)], staves, tone(WOOD_DARK, .85)))
    shell.into(g)
    # head boards, sunk inside the chime
    edge = .29
    cuts = (-edge, -.15, 0, .15, edge)
    for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
        outline = []
        for x in (a + .003, (a + b) / 2, b - .003):
            outline.append((x, -sqrt(max(.0016, edge ** 2 - x ** 2))))
        outline += [(x, -z) for x, z in reversed(outline)]
        extrude(outline, .79, .838, tone(WOOD_LIGHT, tones[i] * .9), axis='Y').into(g)
    lathe([(.034, .836), (.03, .856)], 8, WOOD_DARK, center=(.07, 0, .12)).into(g)

    def radius(y):
        for (ya, ra), (yb, rb) in zip(levels, levels[1:]):
            if ya <= y <= yb:
                return ra + (rb - ra) * (y - ya) / (yb - ya)
        return levels[-1][1]
    for low, high in ((.028, .082), (.205, .255), (.635, .685), (.808, .862)):
        lathe([(radius(low) - .016, low), (radius(low) + .011, low), (radius(high) + .011, high),
               (radius(high) - .016, high)], 16, IRON, material=1, closed=True).into(g)
    for y in (.055, .23, .66, .835):
        for s in (-1, 1):
            bolt((s * .05, y, radius(y) + .009), '+z', .012, .008, SILVER, 5).into(g)
    # bung in the belly
    lathe([(.042, .372), (.036, .402)], 8, WOOD_DARK, axis='Z', center=(0, .445, 0)).into(g)
    lathe([(.022, .39), (.016, .414)], 8, BLACK, axis='Z', center=(0, .445, 0)).into(g)
    return g


def barrel_metal(entry):
    g = Mesh(entry['id'])
    paint, dark = RED, tone(RED, .72)
    profile = [(.34, .004), (.388, .012), (.388, .05), (.368, .062), (.368, .27), (.392, .286), (.392, .318),
               (.368, .334), (.368, .556), (.392, .572), (.392, .604), (.368, .62), (.368, .828), (.388, .84),
               (.388, .884), (.362, .89), (.352, .852), (0, .852)]
    colours = [dark, dark, dark, paint, dark, dark, dark, paint, dark, dark, dark, paint, dark, dark,
               STEEL, dark, tone(paint, .92)]
    drum = lathe(profile, 20, colours, material=0)
    # hazard diamond on the front, cut into the sheet
    front = lambda c, n: n.z > .75 and .335 < c.y < .555
    diamond = drum.region([(0, .34), (.11, .445), (0, .55), (-.11, .445)], 'Z', front)
    drum.paint(YELLOW, diamond)
    flame = drum.region([(0, .372), (.045, .39), (.052, .43), (.03, .455), (.022, .437), (.012, .48),
                         (-.01, .515), (-.018, .47), (-.043, .45), (-.05, .41), (-.033, .385)], 'Z', front)
    drum.paint(BLACK, flame)
    drum.into(g)
    lathe([(.075, .84), (.072, .874), (.05, .874), (.048, .862), (0, .862)], 10,
          [SILVER, SILVER, SILVER, IRON], center=(.19, 0, .1), material=1).into(g)
    bolt((.19, .866, .1), '+y', .028, .016, IRON).into(g)
    lathe([(.04, .844), (.036, .868)], 8, IRON, center=(-.2, 0, -.1), material=1).into(g)
    for z in (-.2, .2):
        box((0, .856, z), (.38, .016, .03), dark).into(g)
    return g


# -- pallet -------------------------------------------------------------------

def pallet(entry):
    g = Mesh(entry['id'])
    tones = (1.0, 1.09, .92, 1.04, .96, 1.07)
    for i, z in enumerate((-.45, 0, .45)):
        box((0, .022, z), (1.2, .044, .14 if z else .16), tone(WOOD, .88 + .05 * i), bevel=.01).into(g)
        for j, x in enumerate((-.525, 0, .525)):
            box((x, .105, z), (.15 if x == 0 else .145, .128, .132), tone(WOOD_DARK, tones[(i + j) % 6] * 1.08),
                bevel=.012).into(g)
    for i, x in enumerate((-.525, 0, .525)):
        box((x, .184, 0), (.146, .038, 1.056), tone(WOOD, tones[(i + 2) % 6] * .93), bevel=.008).into(g)
    widths = (.165, .125, .125, .125, .125, .165)
    z = -.53
    gap = (1.06 - sum(widths)) / 5
    for i, w in enumerate(widths):
        board = box((0, .222, z + w / 2), (1.2 - (.006 if i % 2 else 0), .044, w), tone(WOOD_LIGHT, tones[i]),
                    bevel=.009)
        board.into(g)
        for x in (-.525, 0, .525):
            for dz in (-.03, .03):
                bolt((x + dz * .4, .244, z + w / 2 + dz), '+y', .012, .004, IRON, 4).into(g)
        z += w + gap
    return g


# -- treasure chest -----------------------------------------------------------

def chest(entry):
    pirate = entry['id'].startswith('equipment-')
    metal = '#c99a3d' if pirate else STEEL
    wood = '#8e4f33' if pirate else WOOD
    stud = '#f0cf72' if pirate else SILVER
    g = Mesh(entry['id'])
    seam, hw, hd = .545, .47, .31
    tones = (1.0, 1.1, .9, 1.04)
    core = block(-hw + .03, hw - .03, .09, seam - .012, -hd + .03, hd - .03, tone(wood, .7))
    core = core.difference(block(-hw + .08, hw - .08, .16, 1.0, -hd + .08, hd - .08, '#4a2c22'))
    core.into(g)
    for i in range(4):
        low = .1 + i * .108
        for z in (-hd + .02, hd - .02):
            box((0, low + .053, z), (2 * hw - .02, .103, .042), tone(wood, tones[i])).into(g)
        for x in (-hw + .02, hw - .02):
            box((x, low + .053, 0), (.042, .103, 2 * hd - .09), tone(wood, tones[(i + 1) % 4])).into(g)
    for x in (-.45, .45):
        for z in (-.29, .29):
            box((x, .05, z), (.12, .1, .12), tone(wood, .62)).into(g)
    # rim and corner irons
    for z in (-hd + .012, hd - .012):
        box((0, seam - .033, z), (2 * hw + .014, .05, .05), metal, material=1).into(g)
    for x in (-hw + .012, hw - .012):
        box((x, seam - .035, 0), (.05, .048, 2 * hd - .04), metal, material=1).into(g)
    for x in (-hw, hw):
        for z in (-hd, hd):
            box((x, .31, z), (.078, .45, .078), metal, material=1).into(g)
    for x in (-.25, .25):
        for z, facing in ((hd + .006, '+z'), (-hd - .006, '-z')):
            box((x, .31, z), (.076, .445, .022), metal, material=1).into(g)
            for y in (.16, .44) if facing == '+z' else ():
                bolt((x, y, z + .01), facing, .019, .012, stud).into(g)
    # ring handles
    for s in (-1, 1):
        box((s * (hw + .006), .38, 0), (.02, .08, .14), metal, material=1).into(g)
        tube([(s * (hw + .014), .39, -.055), (s * (hw + .022), .31, -.055), (s * (hw + .024), .285, 0),
              (s * (hw + .022), .31, .055), (s * (hw + .014), .39, .055)], .015, IRON, sides=6,
             material=1).into(g)
    # lock plate
    plate = extrude([(-.085, .42), (.085, .42), (.085, .52), (0, .545), (-.085, .52)], hd, hd + .03, metal,
                    axis='Z', material=1, bevel=.008)
    plate.into(g)
    lathe([(.02, hd + .02), (.02, hd + .037)], 8, BLACK, axis='Z', center=(0, .488, 0)).into(g)
    box((0, .462, hd + .03), (.017, .04, .012), BLACK).into(g)
    # treasure
    heap = cushion((0, .38, 0), (.8, .12, .48), '#d9a92f', crown=.09, pinch=.95)
    heap.jitter(.1, 5).into(g)
    for i in range(9):
        a = i * 2.4
        r = .06 + .033 * i
        x, z = r * cos(a) * 1.1, r * sin(a) * .55
        y = .485 - (x / .5) ** 2 * .07 - (z / .3) ** 2 * .06
        lathe([(.048, 0), (.04, .022)], 6, '#f2c94c' if i % 3 else '#e2ae36', material=1).rotate(
            .35 * sin(i * 3), 'X').rotate(.35 * cos(i * 5), 'Z').move((x, y - .012, z)).into(g)
    for x, z, paint in ((-.2, .06, '#c4475a'), (.17, -.07, '#2fa07c'), (.05, .09, '#3f78c4')):
        lathe([(0, -.04), (.052, .005), (.03, .035), (0, .042)], 6, paint, center=(x, .515, z), material=1).into(g)

    g.moving_part('lid', (.0001, seam + .008, -hd - .022), 'hinge', (1, 0, 0))
    base, rise, steps = seam + .004, .3, 8

    def arc(scale_z, scale_y, i, lift=0):
        a = pi * i / steps
        return (-scale_z * cos(a), base + lift + scale_y * sin(a))
    for i in range(steps):
        outline = [arc(hd, rise, i), arc(hd, rise, i + 1), arc(hd - .055, rise - .055, i + 1),
                   arc(hd - .055, rise - .055, i)]
        extrude(outline, -hw + .012, hw - .012, tone(wood, tones[i % 4]), axis='X').into(g)
    for s in (-1, 1):
        end = [arc(hd - .03, rise - .03, i, .002) for i in range(steps + 1)]
        extrude(end, s * (hw - .045), s * (hw - .005), tone(wood, .82), axis='X').into(g)
    for x, width in ((-hw, .07), (-.25, .076), (.25, .076), (hw, .07)):
        outline = [arc(hd + .014, rise + .014, i, .004) for i in range(steps + 1)]
        outline += [arc(hd - .02, rise - .02, i, .004) for i in range(steps, -1, -1)]
        extrude(outline, x - width / 2, x + width / 2, metal, axis='X', material=1).into(g)
        if abs(x) < .4:
            for i in (1.5, 6.5):
                a = pi * i / steps
                z, y = arc(hd + .008, rise + .008, i)
                lathe([(.018, -.006), (.012, .014)], 6, stud, material=1).rotate(
                    a - pi / 2, 'X').move((x, y, z)).into(g)
    for z in (-hd, hd):
        box((0, base + .024, z), (2 * hw + .012, .046, .04), metal, material=1).into(g)
    box((0, base + .045, hd + .024), (.09, .08, .022), metal, bevel=.008, material=1).into(g)
    box((0, seam - .004, hd + .037), (.05, .07, .016), metal, material=1).into(g)
    for x in (-.3, .3):
        rod((x - .06, seam + .006, -hd - .022), (x + .06, seam + .006, -hd - .022), .02, IRON, material=1).into(g)
    g.part = 'body'
    return g


# -- shipping container -------------------------------------------------------

def _corrugated(start, end, periods, outer, inner, depth):
    """Zig-zag strip outline in (u, v): u runs along the wall, v across it."""
    step = (end - start) / periods
    face = []
    for i in range(periods):
        u = start + i * step
        face += [(u, outer), (u + step * .3, outer), (u + step * .5, outer - depth), (u + step * .8, outer - depth)]
    face.append((end, outer))
    return face + [(end, inner), (start, inner)]


def container(entry):
    g = Mesh(entry['id'])
    paint, frame, deep = '#3d80a8', '#2c4658', '#2f6888'
    for s in (-1, 1):                                   # corrugated side walls (outline in x, z)
        outline = [(s * v, u) for u, v in _corrugated(-2.97, 2.97, 13, 1.235, 1.155, .05)]
        extrude(outline, .14, 2.49, paint, axis='Y').into(g)
    back = [(u, -v) for u, v in _corrugated(-1.16, 1.16, 5, 3.02, 2.95, .045)]
    extrude(back, .14, 2.49, paint, axis='Y').into(g)
    roof = [(u, v) for u, v in _corrugated(-2.94, 2.94, 9, 2.595, 2.54, .035)]
    extrude(roof, -1.19, 1.19, tone(paint, 1.06), axis='X').into(g)
    block(-1.2, 1.2, .03, .13, -2.98, 2.98, IRON).into(g)
    for i in range(4):
        x = -1.155 + i * .5775
        block(x + .006, x + .572, .11, .155, -2.95, 2.97, tone(WOOD, (.8, .88, .74, .83)[i])).into(g)
    # frame: rails, posts and corner castings
    for s in (-1, 1):
        box((s * 1.2, .09, 0), (.14, .17, 5.96), frame).into(g)
        box((s * 1.2, 2.54, 0), (.13, .12, 5.96), frame).into(g)
        for z in (-2.99, 2.99):
            box((s * 1.206, 1.31, z), (.135, 2.46, .12), frame, bevel=.022).into(g)
    for z in (-2.99, 2.99):
        box((0, .09, z), (2.36, .16, .11), frame).into(g)
        box((0, 2.54, z), (2.36, .115, .11), frame).into(g)
    for x in (-1.21, 1.21):
        for y in (.095, 2.535):
            for z in (-2.985, 2.985):
                casting = box((x, y, z), (.175, .19, .175), '#22333f')
                casting.into(g)
                box((x + (.09 if x > 0 else -.09), y, z), (.012, .075, .1), BLACK).into(g)
    # forklift pockets and markings
    for s in (-1, 1):
        for z in (-1.0, 1.0):
            box((s * 1.268, .085, z), (.016, .09, .36), BLACK).into(g)
        block(s * 1.228 - .012, s * 1.228 + .012, 1.66, 2.16, 1.3, 2.5, WHITE).into(g)
        for y, z0, z1 in ((2.02, 1.38, 2.42), (1.87, 1.38, 2.1), (1.74, 1.38, 2.28)):
            block(s * 1.242 - .006, s * 1.242 + .006, y - .035, y + .035, z0, z1, frame).into(g)
        block(s * 1.228 - .012, s * 1.228 + .012, .56, .72, -2.97, 2.97, ORANGE).into(g)

    g.outward = {'door_-1', 'door_1'}                    # the open clip swings the leaves out
    for s in (-1, 1):
        g.moving_part('door_' + str(s), (s * 1.172, 0, 3.055), 'hinge')
        leaf = block(.012, 1.135, .185, 2.45, 3.015, 3.075, paint, .012)
        for low, high in ((.3, 2.33),):
            panel = leaf.region([(.1, low), (1.05, low), (1.05, high), (.1, high)], 'Z', lambda c, n: n.z > .9)
            leaf.inset(panel, .04, depth=-.022, paint=deep, rim=frame)
        leaf.scale((s, 1, 1)).into(g)
        for x in (.27, .78):
            rod((s * x, .12, 3.102), (s * x, 2.52, 3.102), .022, SILVER, 4, 1).into(g)
            for y in (.2, 2.43):
                block(s * x - .045, s * x + .045, y - .03, y + .03, 3.06, 3.12, IRON, material=1).into(g)
            reach = .27 if x < .5 else -.27                  # handle swings off the rod
            low, high = sorted((s * (x - .02 * reach / .27), s * (x + reach)))
            block(low, high, 1.02 if x < .5 else 1.12, 1.07 if x < .5 else 1.17, 3.108, 3.14,
                  SILVER, material=1).into(g)
        for y in (.45, 1.32, 2.22):
            rod((s * 1.172, y - .09, 3.055), (s * 1.172, y + .09, 3.055), .033, IRON, 4, 1).into(g)
            block(s * 1.09 - .06, s * 1.09 + .06, y - .035, y + .035, 3.062, 3.09, IRON, material=1).into(g)
    g.part = 'body'
    for at, size in [((-1.22, 1.3, 0), (.08, 2.6, 6.06)), ((1.22, 1.3, 0), (.08, 2.6, 6.06)),
                     ((0, .05, 0), (2.44, .1, 6.06)), ((0, 2.55, 0), (2.44, .1, 6.06)),
                     ((0, 1.3, -3), (2.44, 2.6, .08))]:
        g.colliders.append(dict(type='box', center=list(at), size=list(size)))
    return g


DESIGNS = {'crate-wood': crate_wood, 'supply-case': supply_case, 'barrel-wood': barrel_wood,
           'barrel-metal': barrel_metal, 'pallet': pallet, 'chest': chest, 'container': container}
