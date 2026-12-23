"""Eight aircraft with control surfaces, rotors and landing gear, one construction per type (MIT).

Kit: elliptic fuselage lofts, airfoil wings with separate ailerons that swing on
their real hinge line, twisted propeller blades, wheels with hubs. Node names,
kinds and axes are the public contract; positions follow the model.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Matrix, Vector
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, loft, mirrored_ring, superellipse, around, array, tone
from starships import DARK, FRAME, METAL, PALE, GLASS, LIT, RED_LAMP, hull, lamp, canopy, up, down, right, left

GREEN_LAMP, RUBBER, WHITE = '#2fbf62', '#22282c', '#eef0ec'


# -- kit --------------------------------------------------------------------------

def fuselage(rows, paint, sides=16, power=1.0):
    """Rows (z, half width, half height, centre y)."""
    return loft([r[0] for r in rows], [superellipse(w, h, sides, power, (0, y)) for _, w, h, y in rows], paint)


def airfoil(y, lead, trail, t):
    c = lead - trail
    return [(lead, y), (lead - .07 * c, y + .28 * t), (lead - .30 * c, y + .52 * t), (lead - .66 * c, y + .34 * t), (trail, y + .03 * t),
            (trail, y - .03 * t), (lead - .66 * c, y - .20 * t), (lead - .30 * c, y - .34 * t), (lead - .07 * c, y - .24 * t)]


def wing(sections, paint):
    """Right-hand wing with a cambered airfoil; sections (x, y, leading z, trailing z, thickness)."""
    return loft([s[0] for s in sections], [airfoil(*s[1:]) for s in sections], paint, axis='X')


def between(sections, x):
    for a, b in zip(sections, sections[1:]):
        if a[0] <= x <= b[0]:
            t = (x - a[0]) / (b[0] - a[0])
            return tuple(p + (q - p) * t for p, q in zip(a, b))
    raise ValueError(x)


def with_aileron(sections, x0, x1, paint, colour, share=.28):
    """Cut a control surface out of the trailing edge: (wing, aileron, hinge point)."""
    gap = .018
    a, b = between(sections, x0), between(sections, x1)
    hinge = [s[3] + share * (s[2] - s[3]) for s in (a, b)]
    low, high = min(a[1], b[1]) - 1, max(a[1], b[1]) + 1
    slot = extrude([(x0, hinge[0]), (x1, hinge[1]), (x1, b[3] - .5), (x0, a[3] - .5)], low, high, tone(paint, .72), axis='Y')
    main = wing(sections, paint).difference(slot)
    rings = []
    for s, h in zip((a, b), hinge):
        y, trail, t = s[1], s[3], s[4]
        half = t * (.10 + .24 * share / .34)
        rings.append([(h - gap, y + half * .82), (trail, y + .03 * t), (trail, y - .03 * t), (h - gap, y - half * .55)])
    flap = loft([x0 + gap, x1 - gap], rings, colour, axis='X')
    middle = between(sections, (x0 + x1) / 2)
    return main, flap, Vector(((x0 + x1) / 2, middle[1] + .02 * middle[4], (hinge[0] + hinge[1]) / 2))


def wings(g, sections, ailerons, paint, colour, decorate=None, share=.28):
    """Both wings plus moving ailerons named aileron_-1 / aileron_1."""
    main, flap, hinge = with_aileron(sections, *ailerons, paint, colour, share)
    if decorate:
        decorate(main)
    (both_sides(main) if sections[0][0] == 0 else main.pair()).into(g)
    for s in (-1, 1):
        g.moving_part('aileron_' + str(s), (s * hinge.x, hinge.y, hinge.z), 'control', (1, 0, 0))
        (flap.copy() if s > 0 else flap.mirrored()).into(g)
        g.part = 'body'


def propeller(g, index, at, radius, blades, spinner, paint=RUBBER, tip='#e9b44a', cone=.17, sides=10):
    """Twisted blades on a hub with a pointed spinner."""
    x, y, z = at
    rings = []
    for t, chord, pitch in ((.10, .050, 55), (.28, .105, 44), (.60, .125, 28), (.84, .105, 20), (.86, .103, 20), (1.0, .055, 16)):
        a, r = radians(pitch), t * radius
        chord *= radius
        d, n = Vector((0, cos(a), sin(a))), Vector((0, -sin(a), cos(a)))
        thick = max(.008, .13 * chord)
        rings.append([Vector((r, 0, 0)) + d * (chord * u) + n * (thick * v) for u, v in ((-.5, 0), (.12, -.5), (.5, 0), (.02, .5))])
    blade = Solid([v for ring in rings for v in ring],
                  [(k * 4 + i, k * 4 + (i + 1) % 4, k * 4 + 4 + (i + 1) % 4, k * 4 + 4 + i) for k in range(5) for i in range(4)]
                  + [(3, 2, 1, 0), (20, 21, 22, 23)], paint).recalc()
    blade.paint(tip, lambda c, n: c.x > .855 * radius)
    g.moving_part('propeller_' + str(index), at, 'propeller', (0, 0, 1))
    around(blade, blades, 'Z').rotate(pi / 2, 'Z').move(at).into(g)
    lathe([(cone * .92, -.10), (cone, -.05), (cone * .86, .10), (cone * .48, .24), (0, .32)], sides, [FRAME, spinner, spinner, spinner],
          axis='Z', center=at).into(g)
    g.part = 'body'


def wheel(at, radius, width, hub=PALE, sides=14):
    """Tyre with rounded shoulders and a dished hub on both sides."""
    r, w = radius, width / 2
    tyre = lathe([(r * .56, -w * .8), (r * .86, -w), (r, -w * .55), (r, w * .55), (r * .86, w), (r * .56, w * .8)], sides, RUBBER, axis='X', closed=True)
    rim = lathe([(0, -w * .62), (r * .30, -w * .70), (r * .58, -w * .50), (r * .58, w * .50), (r * .30, w * .70), (0, w * .62)], max(8, sides - 4),
                [METAL, hub, FRAME, hub, METAL], axis='X', material=[1, 0, 0, 0, 1])
    return tyre.add(rim).move(at)


def simple_wheel(at, radius, width):
    """Small bogie wheel: tyre and hub from one profile."""
    r, w = radius, width / 2
    return lathe([(0, -w * .55), (r * .55, -w * .55), (r * .62, -w), (r * .92, -w), (r, -w * .5), (r, w * .5), (r * .92, w), (r * .62, w),
                  (r * .55, w * .55), (0, w * .55)], 10, [PALE, FRAME, RUBBER, RUBBER, RUBBER, RUBBER, RUBBER, FRAME, PALE], axis='X').move(at)


def leg(g, name, top, foot, radius, wheels=1, tyre=.26, width=.15, doors=None, brace=None):
    """Oleo strut with one or two wheels per axle; ``name`` keeps the published node name."""
    top, foot = Vector(top), Vector(foot)
    g.moving_part('gear_' + name, top, 'landing_gear', (1, 0, 0))
    joint = top.lerp(foot, .55)
    tube([top, joint], radius * 1.5, PALE, sides=8).into(g)
    tube([joint - (foot - top) * .04, foot], radius, METAL, sides=8, material=1).into(g)
    if brace:
        tube([brace, joint], radius * .7, FRAME, sides=5).into(g)
    if wheels == 1:
        side = .5 * width + radius * 1.6
        for s in (-1, 1):
            tube([foot + Vector((0, radius, 0)), foot + Vector((s * side, radius * .6, 0)), foot + Vector((s * side, -tyre * .55, 0))],
                 radius * .75, PALE, sides=5).into(g)
        foot = foot + Vector((0, -tyre * .45, 0))
        wheel(foot, tyre, width).into(g)
    else:
        spread = width * .5 + radius * 1.2
        for s in (-1, 1):
            wheel(foot + Vector((s * spread, 0, 0)), tyre, width).into(g)
        tube([foot - Vector((spread, 0, 0)), foot + Vector((spread, 0, 0))], radius * .9, METAL, sides=6, material=1).into(g)
    if doors:
        for at, size in doors:
            box(at, size, tone(WHITE, .9), bevel=.008).into(g)
    g.part = 'body'


def window(body, outline, axis, where, frame=.02, sink=-.012, rim=FRAME, paint=GLASS, material=2):
    body.inset(body.region(outline, axis, where), frame, depth=sink, rim=rim, paint=paint, material=material)


def both_sides(half):
    """Mirror a half that starts on the symmetry plane, without its two root caps."""
    whole = half.pair()
    whole.take(lambda c, n: abs(c.x) < .001 and abs(n.x) > .9)
    return whole.clean()


def nav_lights(g, x, y, z, r=.05):
    for s in (-1, 1):
        lamp((s * x, y, z), r, RED_LAMP if s < 0 else GREEN_LAMP, out=s, depth=r * .8).into(g)


def pilot(g, at):
    g.socket('pilot', at)
    return g


# -- jets --------------------------------------------------------------------------

def airliner(entry):
    """Single-aisle jet: tube fuselage, swept wings with winglets, two turbofans."""
    g = Mesh(entry['id'])
    blue, accent, grey = '#1d5fa6', '#f0a63a', '#aab4ba'
    body = fuselage([(-9.78, .09, .11, .66), (-9.10, .25, .28, .58), (-7.60, .60, .62, .36), (-5.60, .92, .92, .10), (-3.60, 1.0, 1.02, 0),
                     (6.80, 1.0, 1.02, 0), (7.90, .92, .93, -.04), (8.75, .72, .70, -.13), (9.42, .42, .39, -.22), (9.86, .09, .08, -.27)], WHITE)
    body.cut((0, -.56, 0), (0, 1, 0))
    body.paint(grey, lambda c, n: c.y < -.56)
    # blue tail end, set off by two slanted bands
    lean = Vector((0, -.42, 1))
    for z in (-5.15, -5.45, -5.75):
        body.cut((0, 0, z), lean)
    level = lambda c: c.z - .42 * c.y
    body.paint(blue, lambda c, n: level(c) < -5.75 or -5.45 < level(c) < -5.15)
    body.paint(accent, lambda c, n: -5.75 < level(c) < -5.45)
    # visor
    for z in (8.10, 8.66):
        body.cut((0, 0, z), (0, 0, 1), lambda c, n: c.y > 0)
    body.cut((0, .20, 0), (0, 1, 0), lambda c, n: 7.9 < c.z < 8.8)
    body.inset(lambda c, n: 8.10 < c.z < 8.66 and c.y > .20, .035, depth=-.015, rim=FRAME, paint=GLASS, material=2, individual=True)
    for s in (-1, 1):
        side = right if s > 0 else left
        for k in range(16):
            z = 6.10 - .675 * k
            window(body, [(z, .25), (z + .25, .25), (z + .25, .50), (z, .50)], 'X', side, .035)
        for z in (6.95, -4.78):
            body.inset(body.region([(z, -.46), (z + .50, -.46), (z + .50, .56), (z, .56)], 'X', side), .018, rim=FRAME)
    body.into(g)
    # belly fairing carries the wing
    hull([(-2.75, -.98, .30, .55, -.62, .3, -.4), (-1.90, -1.14, .60, 1.05, -.62, .5, -.3), (2.20, -1.14, .60, 1.05, -.62, .5, -.3),
          (3.50, -.98, .30, .55, -.62, .3, -.4)], grey).into(g)

    sections = [(.60, -.62, 3.05, -1.95, .50), (1.35, -.56, 2.62, -1.80, .44), (3.40, -.36, 1.45, -1.45, .30), (9.35, .28, -1.75, -2.72, .11)]

    def livery(main):
        for x in (8.30, 8.62):
            main.cut((x, 0, 0), (1, 0, 0))
        main.paint(blue, lambda c, n: 8.30 < c.x < 8.62)
        main.cut((0, 0, 0), (0, 0, 1), lambda c, n: False)
        spoiler = main.region([(3.7, -.55), (4.9, -.92), (4.9, -.62), (3.7, -.22)], 'Y', up)
        main.inset(spoiler, .02, rim=tone(WHITE, .62))
    wings(g, sections, (5.6, 8.0), WHITE, tone(WHITE, .90), livery)
    fin(g, 9.33, .27, [(0, -1.75, -2.72, .10), (.95, -2.62, -3.02, .05)], blue, .30)
    for s in (-1, 1):
        for x in (2.55, 5.05):
            y, trail = between(sections, x)[1], between(sections, x)[3]
            lathe([(0, .55), (.06, .30), (0, -.32)], 5, grey, axis='Z', center=(s * x, y - .10, trail + .10)).into(g)
        turbofan(g, s, 3.05, -.80, 2.35, blue, accent)
        g.socket('engine_' + str(s * 1.7), (s * 3.05, -.80, -.10))
    # tail
    tail = upright([(0, -6.55, -9.25, .22), (.55, -7.35, -9.36, .19), (2.55, -8.95, -9.88, .10)], blue)
    tail.cut((0, 1.35, 0), (0, 1, .55))
    tail.cut((0, 1.62, 0), (0, 1, .55))
    base = lambda c: c.y + .55 * c.z
    tail.move((0, .74, 0))
    tail.cut((0, 2.05, -8.6), (0, 1, .55))
    tail.cut((0, 2.42, -8.6), (0, 1, .55))
    tail.paint(accent, lambda c, n: 2.05 - 4.73 < base(c) < 2.42 - 4.73)
    tail.into(g)
    wing([(.20, .62, -7.85, -9.45, .18), (3.35, .84, -9.10, -9.80, .08)], WHITE).pair().into(g)
    lathe([(.09, .10), (.07, -.04), (0, -.02)], 8, [METAL, DARK], axis='Z', center=(0, .66, -9.80), material=[1, 0]).into(g)
    nav_lights(g, 9.40, .30, -2.0)
    lamp((0, 1.0, 1.2), .06, RED_LAMP, axis='Y', depth=.06).into(g)
    leg(g, '0', (0, -.80, 6.55), (0, -1.36, 6.62), .045, wheels=2, tyre=.19, width=.11,
        doors=[((-.20, -1.06, 6.55), (.03, .30, .72)), ((.20, -1.06, 6.55), (.03, .30, .72))])
    for s in (-1, 1):
        bogie(g, '%s0.85' % ('-' if s < 0 else ''), s * 1.12, -.60, -.95, -1.32)
    return pilot(g, (0, .32, 7.95))


def bogie(g, name, x, top, z, axle):
    g.moving_part('gear_' + name, (x, top, z), 'landing_gear', (1, 0, 0))
    tube([(x, top, z), (x, axle, z)], .07, METAL, sides=6, material=1).into(g)
    box((x, axle, z), (.08, .08, .56), PALE, bevel=.015).into(g)
    for dz in (-.24, .24):
        tube([(x - .13, axle, z + dz), (x + .13, axle, z + dz)], .035, METAL, sides=5, material=1).into(g)
        for dx in (-.13, .13):
            simple_wheel((x + dx, axle, z + dz), .22, .13).into(g)
    g.part = 'body'


def turbofan(g, s, x, y, front, cowl, accent):
    pod = lathe([(0, front - .42), (.33, front - .42), (.41, front - .06), (.455, front), (.50, front - .06), (.55, front - .42), (.545, front - 1.10),
                 (.44, front - 1.78), (.38, front - 1.55), (.27, front - 1.55), (.22, front - 2.10), (.13, front - 2.08), (0, front - 2.44)],
                16, [DARK, FRAME, PALE, PALE, cowl, cowl, cowl, DARK, DARK, METAL, DARK, METAL], axis='Z',
                material=[0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1])
    pod.move((s * x, y, 0)).into(g)
    blade = Solid([(.09, 0, 0), (.33, -.035, 0), (.33, .055, .05), (.09, .035, .04)], [(0, 1, 2, 3)], METAL, 1).thicken((0, 0, -.012)).recalc()
    around(blade, 10, 'Z').move((s * x, y, front - .37)).into(g)
    lathe([(.105, 0), (.09, .06), (.045, .15), (0, .18)], 10, [accent, WHITE, WHITE], axis='Z', center=(s * x, y, front - .42)).into(g)
    pylon = extrude([(front - .55, y + .48), (front - 1.15, y + .78), (front - 2.55, y + .42), (front - 1.95, y + .20), (front - 1.0, y + .30)],
                    -.07, .07, tone(WHITE, .86), axis='X', bevel=.015)
    pylon.move((s * x, 0, 0)).into(g)


def upright(sections, paint):
    """Vertical tail; sections (height, leading z, trailing z, thickness), symmetric airfoil."""
    rings = []
    for _, lead, trail, t in sections:
        c = lead - trail
        half = [(lead, 0), (lead - .10 * c, .5 * t), (lead - .36 * c, .62 * t), (trail, .06 * t)]
        rings.append([(v, u) for u, v in half] + [(-v, u) for u, v in reversed(half[1:])])
    return loft([s[0] for s in sections], rings, paint, axis='Y')


def fin(g, x, y, sections, paint, cant):
    upright(sections, paint).rotate(-cant, 'Z').move((x, y, 0)).pair().into(g)


def fighter(entry):
    """Twin-engine multirole jet: side intakes, strakes, canted tails, splinter camouflage."""
    g = Mesh(entry['id'])
    light, dark, accent = '#a9b7c1', '#6f8291', '#d8482f'
    patches = [[(-.95, 1.55), (.30, 1.95), (.95, .95), (-.20, .35)], [(-2.6, -.45), (-.55, -.10), (-.35, -1.75), (-2.1, -1.75)],
               [(.75, -.35), (3.1, -.95), (2.7, -1.95), (.55, -1.40)], [(-.95, -2.45), (.45, -2.05), (.98, -3.35), (-.60, -3.75)]]

    def camouflage(part):
        for k, outline in enumerate(patches):
            for s in (1,):
                part.paint(dark, part.region(outline, 'Y', lambda c, n: n.y > .25))

    body = hull([(-4.05, -.40, .50, .84, -.06, .46, .28), (-3.0, -.52, .60, .96, -.05, .54, .40), (-1.0, -.60, .64, 1.00, -.04, .54, .50),
                 (.55, -.60, .58, .90, -.02, .44, .53), (1.55, -.52, .34, .50, -.02, .33, .46), (2.85, -.42, .26, .40, -.04, .26, .33),
                 (3.90, -.29, .16, .26, -.07, .15, .16), (4.92, -.11, .014, .022, -.085, .012, -.06)], light)
    camouflage(body)
    body.cut((0, 0, 3.92), (0, 0, 1))
    body.paint('#5b6a75', lambda c, n: c.z > 3.92)
    body.inset(body.region([(-.16, .02), (.16, .02), (.16, -1.0), (-.16, -1.0)], 'Y', up), .018, rim=tone(dark, .75))
    body.into(g)
    lathe([(.018, 0), (.010, .42), (0, .44)], 5, METAL, axis='Z', center=(0, -.085, 4.88), material=1).into(g)
    canopy([(.62, .16, .42, .56), (1.05, .27, .42, .92), (1.75, .30, .36, 1.02), (2.45, .26, .27, .82), (3.12, .12, .18, .36)], width=.022).into(g)
    for s in (-1, 1):                                   # intakes with splitter plates
        duct = hull([(-1.2, -.54, .15, .17, -.1, .14, .30), (.60, -.56, .17, .19, -.1, .15, .30), (1.28, -.52, .15, .17, -.1, .13, .26)], light)
        duct.inset(lambda c, n: n.z > .9, .028, depth=-.28, rim=PALE, paint=DARK)
        duct.move((s * .80, 0, 0)).into(g)
        box((s * .585, -.12, 1.12), (.035, .72, .66), PALE).into(g)
        # nozzle: petals and glowing core
        lathe([(.36, -3.90), (.40, -4.10), (.36, -4.30), (.27, -4.86), (.23, -4.86), (.26, -4.40), (0, -4.36)], 14,
              [FRAME, METAL, FRAME, PALE, DARK, '#ff8a2a'], axis='Z', center=(s * .43, -.06, 0), material=[0, 1, 0, 0, 0, 3]).into(g)
        g.socket('engine_' + str(s * .4), (s * .43, -.06, -4.88))
    # strakes blend into the wing
    strake = loft([.28, .62, .98], [[(2.95, .10), (.40, .14), (.40, -.02), (2.95, .06)], [(2.10, .08), (.40, .13), (.40, -.03), (2.10, .05)],
                                    [(1.10, .06), (.40, .10), (.40, -.04), (1.10, .03)]], light, axis='X')
    strake.pair().into(g)
    sections = [(.80, .02, 1.12, -2.10, .20), (3.55, -.04, -.78, -1.92, .07)]
    main, flap, hinge = with_aileron(sections, 1.75, 3.10, light, tone(light, .88), .24)
    both = main.pair()
    camouflage(both)
    for x in (3.16, 3.34):
        both.cut((x, 0, 0), (1, 0, 0))
        both.cut((-x, 0, 0), (1, 0, 0))
    both.paint(accent, lambda c, n: 3.16 < abs(c.x) < 3.34)
    both.into(g)
    for s in (-1, 1):
        g.moving_part('aileron_' + str(s), (s * hinge.x, hinge.y, hinge.z), 'control', (1, 0, 0))
        (flap.copy() if s > 0 else flap.mirrored()).into(g)
        g.part = 'body'
        box((s * 3.58, -.03, -1.30), (.07, .08, 1.50), FRAME, bevel=.012).into(g)
        missile(g, s * 3.68, -.03, -1.20, 1.9, .062, PALE, accent)
        box((s * 1.95, -.16, -.80), (.07, .20, .95), FRAME).into(g)
        missile(g, s * 1.95, -.32, -.72, 2.2, .088, PALE, '#e9b44a')
    wing([(.72, -.08, -3.05, -4.40, .10), (2.45, -.14, -4.05, -4.82, .045)], light).pair().into(g)
    fins = upright([(0, -2.15, -4.05, .11), (.45, -2.72, -4.18, .09), (1.42, -3.62, -4.52, .045)], light)
    for y in (1.02, 1.20):
        fins.cut((0, y, 0), (0, 1, 0))
    fins.paint(accent, lambda c, n: 1.02 < c.y < 1.20)
    fins.rotate(-.30, 'Z').move((.62, .28, 0)).pair().into(g)
    nav_lights(g, 3.73, .02, -1.95, .035)
    leg(g, '0', (0, -.46, 2.62), (0, -1.10, 2.70), .038, tyre=.20, width=.11, doors=[((-.15, -.60, 2.62), (.025, .24, .62)), ((.15, -.60, 2.62), (.025, .24, .62))])
    for s in (-1, 1):
        leg(g, '%s0.85' % ('-' if s < 0 else ''), (s * .62, -.50, -1.15), (s * 1.02, -1.06, -1.25), .045, tyre=.25, width=.15,
            brace=(s * .50, -.52, -.75), doors=[((s * .40, -.66, -1.15), (.03, .26, .80))])
    return pilot(g, (0, .62, 1.95))


def missile(g, x, y, z, length, r, paint, band):
    h = length / 2
    lathe([(0, h), (r * .7, h - r * 2.4), (r, h - r * 4), (r, h - r * 6), (r, -h + .02), (r * .8, -h), (0, -h + .03)], 8,
          [FRAME, FRAME, band, paint, FRAME, DARK], axis='Z', center=(x, y, z)).into(g)
    wings4 = around(box((0, r * 1.75, -h + .16), (.012, r * 1.7, .24), FRAME), 4, 'Z', start=pi / 4)
    wings4.add(around(box((0, r * 1.45, h * .42), (.012, r * 1.1, .13), FRAME), 4, 'Z', start=pi / 4))
    wings4.move((x, y, z)).into(g)


def cargo_plane(entry):
    """Tactical transport: shoulder wing, two turboprops, upswept ramp tail, gear pods."""
    g = Mesh(entry['id'])
    paint, belly, accent = '#7c8f63', '#b9c0a4', '#e9b44a'
    body = fuselage([(-7.55, .12, .22, 1.02), (-6.60, .40, .46, .80), (-4.60, .92, .86, .36), (-2.60, 1.18, 1.14, .02), (4.80, 1.20, 1.16, 0),
                     (6.05, 1.10, 1.04, -.06), (6.95, .84, .76, -.20), (7.55, .52, .46, -.32), (7.88, .16, .14, -.38)], paint, power=.86)
    body.cut((0, -.42, 0), (0, 1, .02))
    body.paint(belly, lambda c, n: c.y + .02 * c.z < -.42)
    body.cut((0, 0, 7.22), (0, 0, 1))
    body.paint(FRAME, lambda c, n: c.z > 7.22)
    for z in (-3.9, -3.62):
        body.cut((0, 0, z), (0, 0, 1))
    body.paint(accent, lambda c, n: -3.9 < c.z < -3.62)
    # two rows of flight deck glass
    for z in (6.05, 6.52):
        body.cut((0, 0, z), (0, 0, 1), lambda c, n: c.y > 0)
    body.cut((0, .12, 0), (0, 1, 0), lambda c, n: 5.9 < c.z < 7.0)
    body.inset(lambda c, n: 6.05 < c.z < 6.94 and c.y > .12, .035, depth=-.016, rim=FRAME, paint=GLASS, material=2, individual=True)
    for s in (-1, 1):
        side = right if s > 0 else left
        for z in (3.9, 2.9, 1.9, -1.2, -2.2):
            window(body, [(z + .15 * cos(tau * (i + .5) / 8), .30 + .15 * sin(tau * (i + .5) / 8)) for i in range(8)], 'X', side, .03)
        body.inset(body.region([(4.55, -.75), (5.20, -.75), (5.20, .42), (4.55, .42)], 'X', side), .022, rim=FRAME)
        body.inset(body.region([(-3.45, -.60), (-2.75, -.66), (-2.75, .48), (-3.45, .48)], 'X', side), .022, rim=FRAME)
    ramp = body.region([(-.70, -2.75), (.70, -2.75), (.52, -5.6), (-.52, -5.6)], 'Y', down)
    body.inset(ramp, .03, depth=-.02, rim=FRAME)
    body.into(g)
    # gear pods
    for s in (-1, 1):
        pod = hull([(-3.30, -.98, .06, .10, -.80, .06, -.62), (-2.60, -1.20, .20, .32, -.86, .20, -.46), (-.60, -1.20, .20, .32, -.86, .20, -.46),
                    (.35, -.98, .06, .10, -.80, .06, -.62)], belly)
        pod.move((s * 1.16, 0, 0)).into(g)
        for z in (-1.02, -1.98):
            box((s * 1.20, -1.20, z), (.36, .05, .74), FRAME).into(g)
    sections = [(0, 1.10, 1.30, -1.30, .42), (2.95, 1.08, 1.18, -1.20, .38), (7.75, .92, .55, -.72, .15)]

    def stripes(main):
        for x in (6.95, 7.25):
            main.cut((x, 0, 0), (1, 0, 0))
        main.paint(accent, lambda c, n: 6.95 < c.x < 7.25)
        main.inset(main.region([(1.0, -1.05), (4.6, -.92), (4.6, -.45), (1.0, -.55)], 'Y', up), .02, rim=tone(paint, .7))
    wings(g, sections, (5.0, 6.85), paint, tone(paint, .85), stripes, .26)
    hull([(-1.75, .85, .50, .62, 1.02, .30, 1.14), (-.90, .85, .62, .78, 1.05, .44, 1.34), (.90, .85, .62, .78, 1.05, .44, 1.34),
          (1.75, .85, .50, .62, 1.0, .30, 1.10)], paint).into(g)
    for i, s in enumerate((-1, 1)):
        nacelle = fuselage([(-1.60, .12, .10, 1.00), (-.90, .30, .30, .92), (.60, .38, .42, .78), (1.75, .36, .40, .76), (2.20, .25, .28, .78)], paint, 12)
        nacelle.cut((0, 0, 1.90), (0, 0, 1))
        nacelle.paint(accent, lambda c, n: c.z > 1.90)
        chin = nacelle.region([(-.15, .44), (.15, .44), (.12, .56), (-.12, .56)], 'Z', lambda c, n: n.z > .1 and c.z > 1.8)
        nacelle.inset(chin, .012, depth=-.05, rim=FRAME, paint=DARK)
        nacelle.move((s * 2.95, 0, 0)).into(g)
        tube([(s * 3.22, .86, .30), (s * 3.42, .84, -.10)], .09, METAL, sides=8, material=1).into(g)
        propeller(g, i, (s * 2.95, .78, 2.26), 1.42, 4, accent, cone=.24)
    # swept fin with dorsal fillet, low tailplane
    tail = upright([(0, -4.40, -7.60, .26), (.45, -5.45, -7.66, .22), (1.95, -6.75, -7.95, .12)], paint).move((0, 1.02, 0))
    for y in (2.30, 2.58):
        tail.cut((0, y, 0), (0, 1, 0))
    tail.paint(accent, lambda c, n: 2.30 < c.y < 2.58)
    tail.into(g)
    wing([(.10, 1.02, -5.95, -7.55, .20), (3.05, 1.08, -6.75, -7.72, .09)], paint).pair().into(g)
    nav_lights(g, 7.78, .92, .20)
    lamp((0, -1.17, 1.4), .06, RED_LAMP, axis='Y', out=-1, depth=.06).into(g)
    leg(g, '0', (0, -.95, 5.45), (0, -1.36, 5.50), .05, wheels=2, tyre=.22, width=.13)
    for s in (-1, 1):
        name = '%s0.85' % ('-' if s < 0 else '')
        g.moving_part('gear_' + name, (s * 1.20, -.95, -1.5), 'landing_gear', (1, 0, 0))
        for z in (-1.02, -1.98):
            tube([(s * 1.20, -1.0, z), (s * 1.20, -1.28, z)], .06, METAL, sides=8, material=1).into(g)
            wheel((s * 1.20, -1.29, z), .30, .22).into(g)
        g.part = 'body'
    return pilot(g, (0, .42, 5.7))


# -- light aircraft ------------------------------------------------------------------

def prop_plane(entry):
    """Low-wing sport tourer with a bubble cabin, wheel pants and a two-tone livery."""
    g = Mesh(entry['id'])
    paint, trim, deep = '#f1efe6', '#d23f36', '#27435c'
    body = fuselage([(-3.35, .05, .12, .20), (-2.55, .17, .24, .13), (-1.30, .36, .42, .03), (-.10, .52, .54, 0), (1.55, .55, .55, -.02),
                     (2.35, .52, .50, -.02), (3.05, .47, .44, -.02), (3.34, .36, .33, 0)], paint, 14, .85)
    for y, slope in ((.02, .035), (.12, .035)):
        body.cut((0, y, 0), (0, 1, slope), lambda c, n: abs(n.x) > .3)
    stripe = lambda c: c.y + .035 * c.z
    body.paint(deep, lambda c, n: abs(n.x) > .3 and .02 < stripe(c) < .12)
    body.paint(trim, lambda c, n: stripe(c) < .02 and n.y < .3)
    body.cut((0, 0, 2.50), (0, 0, 1))
    core = body.copy()
    for s in (-1, 1):
        inlet = [(s * a, b) for a, b in ((.13, .04), (.31, .04), (.30, .17), (.14, .17))]
        body.inset(body.region(inlet[::s], 'Z', lambda c, n: n.z > .8), .014, depth=-.06, rim=FRAME, paint=DARK)
        side = right if s > 0 else left
        body.inset(body.region([(.42, -.30), (1.42, -.30), (1.42, .60), (.42, .60)], 'X', side), .012, rim=FRAME)
    body.into(g)
    cabin = loft([-.95, -.35, .55, 1.25, 1.95],
                 [mirrored_ring([(w, .28), (w * .97, .28 + (t - .28) * .48), (w * .66, .28 + (t - .28) * .90), (w * .24, t)])
                  for w, t in ((.26, .47), (.44, .92), (.49, 1.06), (.47, .98), (.40, .44))], paint)
    glaze(cabin, core, lambda c, n: (c.y < 1.0 or 1.25 < c.z) and -.35 < c.z, .035)
    cabin.into(g)
    sections = [(.35, -.40, 1.55, -.52, .26), (.95, -.34, 1.18, -.48, .22), (3.22, -.02, .82, -.38, .13)]

    def tips(main):
        for x in (2.86, 2.96):
            main.cut((x, 0, 0), (1, 0, 0))
        main.paint(deep, lambda c, n: 2.86 < c.x < 2.96)
        main.paint(trim, lambda c, n: c.x > 2.96)
    wings(g, sections, (1.75, 2.80), paint, trim, tips, .26)
    tail = upright([(0, -1.95, -3.28, .12), (.30, -2.55, -3.36, .10), (1.12, -2.95, -3.46, .055)], paint).move((0, .30, 0))
    tail.cut((0, 1.02, 0), (0, 1, .25))
    tail.cut((0, 0, -3.06), (0, -.12, 1))
    tail.paint(trim, lambda c, n: c.y + .25 * c.z > .30 or c.z - .12 * c.y < -3.06 - .10)
    tail.into(g)
    wing([(.08, .20, -2.45, -3.20, .11), (1.22, .24, -2.72, -3.18, .06)], paint).pair().into(g)
    tube([(0, .98, .10), (0, 1.26, -.06)], [.016, .008], METAL, sides=5, material=1).into(g)
    tube([(-.18, -.40, 2.70), (-.18, -.58, 2.52)], .035, METAL, sides=6, material=1).into(g)
    nav_lights(g, 3.24, -.02, .35, .035)
    propeller(g, 0, (0, 0, 3.42), .98, 3, trim, cone=.20)
    pant_gear(g, '0', (0, -.45, 2.45), (0, -1.26, 2.52), .17, trim, paint)
    for s in (-1, 1):
        pant_gear(g, '%s0.85' % ('-' if s < 0 else ''), (s * .62, -.42, .30), (s * .98, -1.24, .24), .20, trim, paint)
    return pilot(g, (-.22, .62, .75))


def glaze(cabin, core, where, frame):
    """Glass panes in a cabin that is trimmed along the fuselage, so every frame follows the seam."""
    cabin.difference(core)
    cabin.take(lambda c, n: core_inside(core, c + n * .01))
    outer = lambda c, n: n.y > -.35 and where(c, n)
    cabin.inset(outer, frame, depth=-.014, rim=FRAME, paint=GLASS, material=2, individual=True)
    return cabin


def core_inside(core, point):
    """Point inside a closed solid: odd number of crossings along one ray."""
    from mathutils.geometry import intersect_ray_tri
    way, count = Vector((.0137, 1, .0091)), 0
    for face in core.faces:
        ring = [core.verts[i] for i in face]
        for a, b in zip(ring[1:-1], ring[2:]):
            if intersect_ray_tri(ring[0], a, b, way, point, True):
                count += 1
                break
    return count % 2 == 1


def pant_gear(g, name, top, foot, r, trim, paint):
    """Fixed spring leg with a streamlined wheel fairing."""
    top, foot = Vector(top), Vector(foot)
    g.moving_part('gear_' + name, top, 'landing_gear', (1, 0, 0))
    tube([top, foot + Vector((0, r * .5, 0))], [.055, .04], paint, sides=6, flat=1.0).into(g)
    pant = loft([-.46, -.30, -.02, .22, .36], [superellipse(w, h, 10, .9, (0, y)) for w, h, y in
                                               ((.02, .03, .08), (.075, .10, .05), (.115, .165, .02), (.10, .135, .0), (.03, .04, -.03))], trim)
    pant.scale((r / .2, r / .2, r / .2)).move(foot).into(g)
    wheel(foot + Vector((0, -r * .30, 0)), r * .92, r * .72).into(g)
    g.part = 'body'


def biplane(entry):
    """Open-cockpit trainer: radial engine, two staggered wings, struts and bracing wires."""
    g = Mesh(entry['id'])
    paint, yellow, trim = '#2f6496', '#f0b93a', '#f1ece0'
    body = fuselage([(-3.30, .05, .14, .16), (-2.40, .18, .26, .08), (-1.10, .36, .42, 0), (.40, .46, .50, -.02), (1.80, .47, .50, -.02),
                     (2.45, .44, .45, -.02), (2.62, .36, .37, -.02)], paint, 14, .88)
    for y in (.02, .13):
        body.cut((0, y, 0), (0, 1, 0), lambda c, n: abs(n.x) > .3)
    body.paint(trim, lambda c, n: abs(n.x) > .3 and .02 < c.y < .13)
    for z in (.62, -.62):                                # two cockpit openings with leather rims
        hole = [(.24 * cos(tau * (i + .5) / 10), z + .34 * sin(tau * (i + .5) / 10)) for i in range(10)]
        body.inset(body.region(hole, 'Y', up), .045, depth=0, rim='#7a4a2c')
        inner = [(.72 * x, z + .82 * (w - z)) for x, w in hole]
        body.inset(lambda c, n, z=z: n.y > .3 and c.y > .2 and (c.x / .20) ** 2 + ((c.z - z) / .29) ** 2 < 1, .004, depth=-.22, rim=DARK, paint=DARK)
    body.into(g)
    for z in (1.04, -.20):                               # windscreens and headrests
        screen = loft([z - .02, z + .20], [[(-.21, .40), (.21, .40), (.17, .66), (-.17, .66)], [(-.24, .38), (.24, .38), (.20, .44), (-.20, .44)]], FRAME)
        screen.inset(lambda c, n: n.z > .2 or abs(n.x) > .5, .018, depth=-.008, rim=FRAME, paint=GLASS, material=2, individual=True)
        screen.into(g)
    for z in (.20, -1.06):
        lathe([(0, .16), (.10, .12), (.13, .0), (.06, -.26), (0, -.34)], 8, '#7a4a2c' if z > 0 else paint, axis='Z', center=(0, .46, z)).into(g)
    # radial engine
    lathe([(.40, 2.40), (.40, 2.56), (.22, 2.74), (.20, 3.02), (.12, 3.16)], 14, [FRAME, FRAME, METAL, METAL], axis='Z',
          center=(0, -.02, 0), material=[0, 0, 1, 1]).into(g)
    cylinder = lathe([(.085, .18), (.085, .22), (.105, .22), (.105, .26), (.085, .26), (.085, .30), (.105, .30), (.105, .34), (.085, .34), (.085, .38),
                      (.10, .38), (.10, .46), (.05, .50)], 8, [FRAME, METAL] * 5 + [PALE, FRAME], material=1)
    pod = around(cylinder.move((0, 0, 2.86)), 7, 'Z').move((0, -.02, 0))
    pod.into(g)
    for k in range(7):
        a = pi / 2 + tau * k / 7
        tube([(.22 * cos(a + .16), .22 * sin(a + .16) - .02, 3.0), (.44 * cos(a + .16), .44 * sin(a + .16) - .02, 2.94)], .014, PALE, sides=4, material=1).into(g)
    ring = lathe([(.48, 2.66), (.51, 2.70), (.49, 2.80), (.46, 2.72)], 21, '#8a5a34', axis='Z', center=(0, -.02, 0), material=1, closed=True)
    ring.into(g)
    tube([(.24, -.40, 2.62), (.30, -.52, 2.40), (.30, -.54, 1.70)], .05, '#8a5a34', sides=7, material=1).into(g)

    lower = [(.30, -.36, 1.10, -.12, .15), (2.52, -.26, 1.02, -.16, .10)]
    upper = [(0, 1.16, 1.72, .46, .15), (.55, 1.16, 1.72, .46, .15), (2.62, 1.24, 1.66, .42, .10)]

    def bands(main):
        for x in (2.02, 2.20):
            main.cut((x, 0, 0), (1, 0, 0))
        main.paint(trim, lambda c, n: 2.02 < c.x < 2.20)
    wings(g, lower, (1.15, 2.35), yellow, tone(yellow, .90), bands, .26)
    top = wing(upper, yellow)
    bands(top)
    both_sides(top).into(g)
    for s in (-1, 1):
        # interplane N-strut, cabane struts, wires
        at = lambda sec, x, f: Vector((s * x, between(sec, x)[1], between(sec, x)[2] - f * (between(sec, x)[2] - between(sec, x)[3])))
        a, b = at(lower, 1.75, .16), at(lower, 1.75, .68)
        c, d = at(upper, 1.85, .16), at(upper, 1.85, .68)
        for p, q in ((a, c), (b, d), (b, c)):
            tube([p, q], .030, trim, sides=6, flat=.6).into(g)
        for z0, z1 in ((1.50, 1.42), (.95, .72)):
            tube([(s * .34, .38, z0), (s * .30, 1.18, z1)], .026, trim, sides=6).into(g)
        inner_low, inner_up = Vector((s * .42, -.34, .50)), Vector((s * .36, 1.14, 1.10))
        for p, q in ((inner_low, (c + d) / 2), (inner_up, (a + b) / 2)):
            tube([p, q], .010, METAL, sides=3, material=1).into(g)
        nav_lights_one(g, s, 2.63, 1.24, 1.0, .03)
    tail = upright([(0, -2.35, -3.30, .09), (.35, -2.62, -3.42, .08), (.78, -2.86, -3.44, .06), (.95, -3.02, -3.36, .03)], paint).move((0, .20, 0))
    tail.cut((0, 0, -3.02), (0, 0, 1))
    for z in (-3.16, -3.30):
        tail.cut((0, 0, z), (0, 0, 1))
    tail.paint(yellow, lambda c, n: c.z < -3.02)
    tail.into(g)
    wing([(.05, .16, -2.45, -3.25, .07), (.85, .16, -2.55, -3.25, .06), (1.12, .16, -2.78, -3.18, .03)], yellow).pair().into(g)
    for s in (-1, 1):
        tube([(s * .10, .02, -2.8), (s * .72, .14, -2.85)], .014, trim, sides=4).into(g)
    propeller(g, 0, (0, -.02, 3.24), 1.08, 2, PALE, paint='#9a6a3c', cone=.11)
    # tail wheel in the middle, main wheels in front
    g.moving_part('gear_0', (0, -.10, -2.62), 'landing_gear', (1, 0, 0))
    tube([(0, -.10, -2.62), (0, -.42, -2.94)], .030, METAL, sides=6, material=1).into(g)
    wheel((0, -.46, -2.98), .13, .08).into(g)
    g.part = 'body'
    for s in (-1, 1):
        top_at, foot = Vector((s * .34, -.44, 1.55)), Vector((s * .86, -1.18, 1.62))
        g.moving_part('gear_%s0.85' % ('-' if s < 0 else ''), top_at, 'landing_gear', (1, 0, 0))
        fairing = tube([top_at, foot], [.085, .06], paint, sides=8, flat=1)
        fairing.into(g)
        tube([(s * .30, -.44, .85), foot], .028, trim, sides=6).into(g)
        wheel(foot + Vector((s * .04, 0, 0)), .30, .17, yellow).into(g)
        g.part = 'body'
    return pilot(g, (0, .46, -.62))


def nav_lights_one(g, s, x, y, z, r):
    lamp((s * x, y, z), r, RED_LAMP if s < 0 else GREEN_LAMP, out=s, depth=r).into(g)


def seaplane(entry):
    """Bush plane on floats: high wing with struts, cowled radial, stepped hulls with rudders."""
    g = Mesh(entry['id'])
    paint, trim, float_paint = '#f0b83c', '#c63d34', '#e8e6dc'
    body = fuselage([(-3.35, .05, .15, .30), (-2.30, .20, .28, .20), (-.90, .42, .50, .08), (.10, .52, .62, .08), (1.70, .52, .60, .06),
                     (2.10, .48, .50, .00), (2.30, .46, .46, 0)], paint, 14, .66)
    for y, slope in ((-.06, -.03), (.03, -.03)):
        body.cut((0, y, 0), (0, 1, slope), lambda c, n: abs(n.x) > .3)
    line = lambda c: c.y - .03 * c.z
    body.paint(trim, lambda c, n: abs(n.x) > .3 and line(c) < .03)
    body.paint(float_paint, lambda c, n: abs(n.x) > .3 and -.06 < line(c) < .03)
    body.paint(trim, lambda c, n: n.y < -.4)
    core = body.copy()
    for s in (-1, 1):
        side = right if s > 0 else left
        for z0, z1 in ((.95, 1.55), (.22, .84), (-.50, .10)):
            window(body, [(z0, .20), (z1, .20), (z1 - (.18 if z1 > 1.5 else 0), .52), (z0, .52)], 'X', side, .03)
        body.inset(body.region([(.88, -.42), (1.62, -.42), (1.62, .60), (.88, .60)], 'X', side), .012, rim=FRAME)
    body.into(g)
    shield = hull([(1.30, .44, .40, .50, .56, .40, .86), (1.62, .40, .40, .50, .54, .36, .78), (2.02, .34, .34, .44, .42, .28, .50)], FRAME)
    glaze(shield, core, lambda c, n: n.z > .3 or abs(n.x) > .6, .028)
    shield.into(g)
    # cowling with cylinders inside
    lathe([(.45, 2.10), (.54, 2.28), (.56, 2.72), (.50, 3.00), (.42, 3.02), (.42, 2.62), (0, 2.62)], 16, [trim, trim, trim, PALE, DARK, DARK], axis='Z').into(g)
    jug = lathe([(.07, .14), (.09, .20), (.07, .24), (.09, .28), (.07, .32), (.085, .36), (.05, .40)], 7, [METAL, FRAME] * 3, material=1)
    around(jug.move((0, 0, 2.80)), 9, 'Z').into(g)
    lathe([(.18, 2.60), (.17, 2.98), (.10, 3.10)], 10, METAL, axis='Z', material=1).into(g)
    tube([(.34, -.36, 2.24), (.40, -.46, 2.00), (.40, -.46, 1.50)], .06, METAL, sides=7, material=1).into(g)

    sections = [(0, .84, 1.40, -.38, .24), (.60, .84, 1.40, -.38, .24), (3.25, .98, 1.22, -.34, .14)]

    def bands(main):
        for x in (2.62, 2.86):
            main.cut((x, 0, 0), (1, 0, 0))
        main.paint(trim, lambda c, n: 2.62 < c.x < 2.86)
    wings(g, sections, (1.75, 2.58), paint, trim, bands, .26)
    for s in (-1, 1):
        for z0, z1 in ((.95, .98), (.10, .12)):
            tube([(s * .48, -.36, z0), (s * 1.72, .86, z1)], .040, float_paint, sides=6, flat=.7).into(g)
    tail = upright([(0, -1.75, -3.25, .13), (.35, -2.45, -3.40, .11), (1.02, -2.80, -3.46, .06), (1.18, -2.98, -3.38, .03)], paint).move((0, .40, 0))
    tail.cut((0, 0, -3.02), (0, 0, 1))
    tail.paint(trim, lambda c, n: c.z < -3.02)
    tail.into(g)
    wing([(.05, .42, -2.35, -3.25, .10), (1.20, .44, -2.60, -3.18, .06)], paint).pair().into(g)

    # floats: keel, chine and step, joined by spreader bars
    for s in (-1, 1):
        # (z, keel y, keel half width, chine half width, chine y, deck half width, deck y)
        pontoon = hull([(-2.75, -1.12, .03, .07, -1.05, .06, -.96), (-1.70, -1.28, .05, .17, -1.18, .14, -.95), (-.12, -1.42, .06, .25, -1.27, .19, -.94),
                        (-.10, -1.56, .06, .27, -1.36, .19, -.94), (1.30, -1.56, .06, .27, -1.36, .19, -.93), (2.20, -1.44, .05, .22, -1.26, .16, -.93),
                        (2.72, -1.16, .02, .07, -1.08, .06, -.96)], float_paint)
        pontoon.cut((0, -1.20, 0), (0, 1, 0))
        pontoon.paint(trim, lambda c, n: c.y < -1.20)
        pontoon.cut((0, 0, 2.05), (0, 0, 1))
        pontoon.paint(trim, lambda c, n: c.z > 2.05)
        for z in (.55, -1.0):
            pontoon.inset(pontoon.region([(-.10, z - .17), (.10, z - .17), (.10, z + .17), (-.10, z + .17)], 'Y', up), .018, rim=FRAME)
        pontoon.move((s * 1.12, 0, 0)).into(g)
        for z, y in ((1.35, -.45), (-.60, -.38)):
            tube([(s * .40, y, z), (s * 1.10, -.95, z + .05)], .036, METAL, sides=6, material=1).into(g)
        tube([(s * .40, -.45, 1.30), (s * 1.10, -.95, -.52)], .022, METAL, sides=5, material=1).into(g)
        box((s * 1.12, -1.18, -2.84), (.025, .34, .20), METAL, bevel=.006, material=1).into(g)
        lathe([(0, .10), (.045, .06), (.045, -.02), (0, -.06)], 6, METAL, center=(s * 1.12, -.90, 2.20), material=1).into(g)
    for z in (1.38, -.56):
        tube([(-1.12, -.98, z), (1.12, -.98, z)], .034, METAL, sides=6, material=1).into(g)
    nav_lights(g, 3.27, .98, .55, .035)
    propeller(g, 0, (0, 0, 3.12), 1.12, 3, PALE, cone=.14)
    return pilot(g, (-.24, .45, 1.15))


# -- rotorcraft ----------------------------------------------------------------------

def helicopter(entry):
    """Light rescue helicopter: glazed nose, four doors, engine deck, tail rotor, skids."""
    g = Mesh(entry['id'])
    paint, trim, pale = '#e2622c', '#24405c', '#f1ece0'
    pod = fuselage([(-1.95, .24, .24, .36), (-1.25, .56, .56, .16), (-.45, .88, .80, .02), (.50, .94, .84, 0), (1.30, .90, .80, -.03),
                    (2.05, .72, .64, -.14), (2.62, .42, .38, -.27), (2.92, .13, .12, -.35)], paint, 16, .84)
    pod.cut((0, -.30, 0), (0, 1, .10))
    level = lambda c: c.y + .10 * c.z
    pod.paint(trim, lambda c, n: level(c) < -.30)
    # wraparound glazing: windshield panes, chin windows
    for z in (1.30, 2.72):
        pod.cut((0, 0, z), (0, 0, 1))
    pod.cut((0, .04, 0), (0, 1, .10), lambda c, n: 1.30 < c.z < 2.72)
    pod.inset(lambda c, n: 1.30 < c.z < 2.72 and level(c) > .04, .032, depth=-.014, rim=FRAME, paint=GLASS, material=2, individual=True)
    pod.inset(lambda c, n: 2.05 < c.z < 2.62 and level(c) < -.30 and n.y > -.93 and abs(c.x) > .1, .04, depth=-.014, rim=trim, paint=GLASS, material=2,
              individual=True)
    for s in (-1, 1):
        side = right if s > 0 else left
        for z0, z1 in ((.36, 1.20), (-.58, .26)):
            pod.inset(pod.region([(z0, -.62), (z1, -.62), (z1, .56), (z0, .56)], 'X', side), .014, rim=FRAME)
            window(pod, [(z0 + .08, .00), (z1 - .08, .00), (z1 - .08, .46), (z0 + .08, .46)], 'X', side, .03)
        band = pod.region([(-1.25, -.16), (-.66, -.16), (-.66, .02), (-1.25, .02)], 'X', side)
        pod.paint(pale, band)
    pod.into(g)
    for s in (-1, 1):
        for z in (.46, -.48):
            box((s * .905, -.14, z + .07), (.07, .035, .15), METAL, bevel=.008, material=1).into(g)
    # engine deck with intakes and exhaust
    deck = hull([(-1.55, .52, .20, .30, .60, .18, .78), (-.90, .60, .40, .52, .76, .36, 1.02), (.55, .62, .42, .55, .80, .38, 1.10),
                 (1.12, .62, .26, .36, .74, .22, .86)], paint)
    for s in (-1, 1):
        side = right if s > 0 else left
        deck.inset(deck.region([(.02, .66), (.46, .66), (.46, .90), (.02, .90)], 'X', side), .025, depth=-.05, rim=FRAME, paint=DARK)
    deck.into(g)
    tube([(.0, .88, -1.05), (.0, .94, -1.45), (.0, 1.04, -1.66)], [.15, .15, .17], METAL, sides=10, material=1).into(g)
    lathe([(.14, 0), (.14, .012)], 10, DARK, axis='Z', center=(0, 1.035, -1.70)).rotate(-.45, 'X', (0, 1.035, -1.70)).into(g)
    # boom, tail surfaces
    boom = lathe([(.27, 1.65), (.25, 1.80), (.12, 4.12), (.08, 4.30)], 12, [paint, paint, paint], axis='Z').rotate(pi, 'Y')
    boom.cut((0, 0, -3.05), (0, 0, 1))
    boom.cut((0, 0, -3.35), (0, 0, 1))
    boom.paint(pale, lambda c, n: -3.35 < c.z < -3.05)
    boom.paint(trim, lambda c, n: c.z < -3.35)
    boom.rotate(.075, 'X').move((0, .28, 0)).into(g)
    wing([(.06, .53, -2.72, -3.12, .06), (.92, .53, -2.78, -3.10, .04)], trim).pair().into(g)
    for s in (-1, 1):
        fin_plate = upright([(0, -2.62, -3.20, .035), (.52, -2.86, -3.24, .025)], paint).move((s * .92, .32, 0))
        fin_plate.into(g)
    tail = upright([(0, -3.55, -4.28, .09), (.62, -3.98, -4.40, .07), (.98, -4.16, -4.44, .04)], trim).move((0, .50, 0))
    tail.into(g)
    lower = upright([(0, -3.78, -4.22, .06), (.62, -4.10, -4.34, .035)], trim)
    lower.scale((1, -1, 1)).recalc().move((0, .58, 0)).into(g)
    lamp((0, 1.46, -4.30), .035, RED_LAMP, axis='Y', depth=.05).into(g)

    # mast, hub and four drooping blades
    lathe([(.20, 1.02), (.13, 1.14), (.07, 1.17), (.07, 1.50), (.05, 1.56)], 10, [FRAME, FRAME, METAL, METAL], center=(0, 0, .55), material=[0, 0, 1, 1]).into(g)
    g.moving_part('main_rotor', (0, 1.48, .55), 'rotor')
    blade = loft([.34, .90, 3.55, 3.70, 3.98],
                 [[(z0, y + .030), (z0 - .16 * (z0 - z1), y + .05), (z1, y + .010), (z1, y - .004), (z0 - .3 * (z0 - z1), y - .012)]
                  for z0, z1, y in ((.05, -.05, 0), (.10, -.18, .0), (.10, -.18, -.10), (.10, -.18, -.107), (.05, -.17, -.125))], RUBBER, axis='X')
    blade.paint('#f0c04a', lambda c, n: 3.55 < c.x < 3.70)
    cuff = tube([(.10, .015, 0), (.62, .012, 0)], .055, METAL, sides=6, flat=.7, material=1)
    link = tube([(.30, .0, .13), (.16, -.20, .11)], .014, PALE, sides=4, material=1)
    rotor = around(blade.add(cuff, link), 4, 'Y')
    rotor.add(lathe([(.17, -.05), (.17, .06), (.10, .12), (0, .14)], 10, [FRAME, METAL, METAL], material=[0, 1, 1]))
    rotor.add(lathe([(.13, -.21), (.18, -.19), (.13, -.16)], 10, FRAME))
    rotor.move((0, 1.48, .55)).into(g)
    g.part = 'body'
    g.moving_part('tail_rotor', (.16, .8, -3.85), 'rotor', (1, 0, 0))
    paddle = box((0, .37, 0), (.022, .52, .12), RUBBER, bevel=.006)
    paddle.cut((0, .53, 0), (0, 1, 0))
    paddle.paint('#f0c04a', lambda c, n: c.y > .53)
    tail_rotor = around(paddle, 2, 'X').add(box((0, 0, 0), (.05, .30, .07), METAL, bevel=.012, material=1))
    tail_rotor.add(lathe([(.055, -.17), (.055, .04), (0, .06)], 8, METAL, axis='X', material=1))
    tail_rotor.move((.18, .8, -3.85)).into(g)
    g.part = 'body'
    # skids with bowed cross tubes, steps
    for s in (-1, 1):
        tube([(s * 1.02, -.86, 2.36), (s * 1.02, -1.08, 2.12), (s * 1.02, -1.10, 1.7), (s * 1.02, -1.10, -1.35)], .045, METAL, sides=8, material=1, smooth=3).into(g)
        box((s * 1.02, -.80, .42), (.16, .03, .60), FRAME).into(g)
        for z in (.22, .62):
            tube([(s * 1.02, -.80, z), (s * 1.02, -1.08, z)], .02, FRAME, sides=5).into(g)
    for z in (1.25, -.85):
        tube([(-1.02, -1.08, z), (-.80, -.82, z), (-.30, -.72, z), (.30, -.72, z), (.80, -.82, z), (1.02, -1.08, z)], .040, METAL, sides=7, smooth=2, material=1).into(g)
    lamp((0, -.80, 1.75), .09, LIT, axis='Y', out=-1, depth=.05).into(g)
    nav_lights(g, .865, -.36, .0, .045)
    tube([(0, -.35, 2.88), (0, -.36, 3.20)], .012, METAL, sides=5, material=1).into(g)
    return pilot(g, (-.36, .10, 1.10))


def quadcopter(entry):
    """Folding camera drone with a stabilised camera, twisted props and status lights."""
    g = Mesh(entry['id'])
    shell, accent, dark = '#eceae2', '#2f9d94', '#2b353d'
    body = hull([(-.50, -.06, .16, .20, .0, .14, .07), (-.38, -.12, .22, .27, .02, .19, .15), (.16, -.13, .22, .28, .02, .18, .17),
                 (.40, -.10, .16, .21, .01, .13, .09), (.50, -.05, .08, .12, .0, .07, .04)], shell)
    battery = body.region([(-.13, -.36), (.13, -.36), (.13, .10), (-.13, .10)], 'Y', up)
    body.inset(battery, .012, depth=.018, rim=dark, paint=accent)
    for s in (-1, 1):
        side = right if s > 0 else left
        body.inset(body.region([(-.30, -.05), (-.04, -.05), (-.04, .0), (-.30, .0)], 'X', side), .008, depth=-.012, rim=dark, paint=DARK)
        eye = [(s * a, b) for a, b in ((.03, -.03), (.10, -.03), (.09, .02), (.03, .02))]
        body.inset(body.region(eye[::s], 'Z', lambda c, n: n.z > .7), .006, depth=-.008, rim=dark, paint=GLASS, material=2)
    body.paint(dark, lambda c, n: n.y < -.9)
    body.into(g)
    for k in range(4):
        box((-.075 + .05 * k, .186, -.27), (.022, .024, .022), '#6cf0a0' if k < 3 else dark, material=3 if k < 3 else 0).into(g)
    for x in (-.8, .8):
        for z in (-.8, .8):
            s, t = (1 if x > 0 else -1), (1 if z > 0 else -1)
            ring = lambda w, h, y: [(-w, y - h), (w, y - h), (w * 1.15, y), (w * .7, y + h), (-w * .7, y + h), (-w * 1.15, y)]
            arm = loft([.18, .42, .46, 1.12], [ring(.074, .056, .02), ring(.062, .050, .03), ring(.052, .040, .03), ring(.040, .030, .035)], dark)
            arm.paint(accent, lambda c, n: .42 < Vector((c.x, 0, c.z)).length < .46)
            arm.rotate(pi / 4 if s * t > 0 else -pi / 4, 'Y')
            if t < 0:
                arm.rotate(pi, 'Y')
            arm.into(g)
            lathe([(.060, -.035), (.078, -.015), (.078, .075), (.068, .080), (.068, .135), (.058, .150), (.022, .152), (.022, .19)], 12,
                  [dark, dark, dark, FRAME, METAL, METAL, METAL], center=(x, 0, z), material=[0, 0, 0, 0, 1, 1, 1]).into(g)
            lamp((x - s * .13, .012, z - t * .13), .030, '#6cf0a0' if t < 0 else RED_LAMP, axis='Y', out=-1, depth=.03).into(g)
            extrude([(z - t * .10, .0), (z + t * .03, .0), (z + t * .05, -.31), (z + t * .02, -.335), (z - t * .005, -.31)][::t], x - .014, x + .014, dark,
                    axis='X', bevel=.005).into(g)
            g.moving_part('rotor_' + str(x) + '_' + str(z), (x, .18, z), 'rotor')
            blades = blade_pair(.505, s * t)
            blades.move((x, .20, z)).into(g)
            g.part = 'body'
    # gimbal: yaw post, roll arm, camera ball
    tube([(0, -.10, .34), (0, -.17, .34)], .034, METAL, sides=8, material=1).into(g)
    box((0, -.175, .34), (.24, .022, .070), dark, bevel=.006).into(g)
    for s in (-1, 1):
        box((s * .100, -.225, .34), (.020, .12, .055), dark, bevel=.006).into(g)
    camera = box((0, -.245, .355), (.155, .125, .145), shell, bevel=.022)
    camera.into(g)
    lathe([(.052, 0), (.052, .035), (.040, .035), (.036, .020), (0, .026)], 12, [dark, dark, FRAME, GLASS], axis='Z', center=(0, -.245, .425),
          material=[0, 0, 0, 2]).into(g)
    return g


def blade_pair(radius, turn):
    rings = []
    for t, chord, pitch in ((.10, .10, 26), (.34, .17, 20), (.78, .12, 12), (.80, .118, 12), (1.0, .055, 8)):
        a = radians(pitch) * turn
        d, n = Vector((0, sin(a), cos(a))), Vector((0, cos(a), -sin(a)))
        c = chord * radius * 1.35
        rings.append([Vector((t * radius, 0, 0)) + d * (c * u) + n * (.10 * c * v) for u, v in ((-.5, 0), (.1, -.5), (.5, 0), (0, .5))])
    blade = Solid([v for r in rings for v in r],
                  [(k * 4 + i, k * 4 + (i + 1) % 4, k * 4 + 4 + (i + 1) % 4, k * 4 + 4 + i) for k in range(4) for i in range(4)]
                  + [(3, 2, 1, 0), (16, 17, 18, 19)], '#3a444c').recalc()
    blade.paint('#f0c04a', lambda c, n: c.x > .79 * radius)
    pair = around(blade, 2, 'Y', start=pi / 4)
    return pair.add(lathe([(.050, -.022), (.050, .016), (.028, .032), (0, .034)], 10, [FRAME, METAL, METAL], material=[0, 1, 1]))


AIRCRAFT = {'airliner': airliner, 'cargo-plane': cargo_plane, 'fighter-jet': fighter, 'prop-plane': prop_plane, 'biplane': biplane,
            'seaplane': seaplane, 'helicopter': helicopter, 'quadcopter': quadcopter}


def aircraft(entry):
    return AIRCRAFT[entry['design']](entry)
