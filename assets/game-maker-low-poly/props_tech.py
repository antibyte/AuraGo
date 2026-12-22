"""Industry and gameplay: tank, generator, pipes, valve, console, mast, pads, crystal, keycard (MIT).

Pipe, elbow and valve share one flange and bore, so they join exactly.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, lathe, tube, extrude, loft, tone
from props_kit import *

BORE, FLANGE, THICK, SIDES = .18, .245, .08, 16
PIPE, PIPE_FLANGE = '#8296a1', '#47596a'


# -- pipe system --------------------------------------------------------------

def _flange(at, facing):
    """Bolted flange whose outer face sits exactly on ``at``, looking towards ``facing``.

    Built around +Y and turned, so two neighbouring pieces share the bolt circle.
    """
    part = lathe([(0, -THICK), (FLANGE - .012, -THICK), (FLANGE, -THICK + .012), (FLANGE, -.014),
                  (FLANGE - .014, 0), (.135, 0), (.135, -.03), (0, -.03)],
                 SIDES, [PIPE_FLANGE] * 5 + [BLACK] * 2, material=1)
    for i in range(8):
        a = tau * (i + .5) / 8
        part.add(bolt((.214 * cos(a), -THICK + .002, .214 * sin(a)), '-y', .022, .022, SILVER))
    turn = {'+y': None, '-y': (pi, 'X'), '-x': (pi / 2, 'Z'), '+x': (-pi / 2, 'Z')}[facing]
    if turn:
        part.rotate(*turn)
    return part.move(at)


def pipe(entry):
    g = Mesh(entry['id'])
    lathe([(BORE, .07), (BORE, .92), (.198, .94), (.198, 1.06), (BORE, 1.08), (BORE, 1.93)], SIDES,
          [PIPE, SILVER, PIPE_FLANGE, SILVER, PIPE], material=1).into(g)
    for low, paint in ((.42, ORANGE), (1.5, ORANGE)):
        ring(BORE + .007, BORE - .006, low, low + .09, SIDES, paint).into(g)
    _flange((0, 2, 0), '+y').into(g)
    _flange((0, 0, 0), '-y').into(g)
    for y in (.955, 1.045):
        ring(.212, .19, y - .012, y + .012, SIDES, SILVER, material=1).into(g)
    return g


def pipe_elbow(entry):
    g = Mesh(entry['id'])
    # quarter bend of radius 1 around the origin, from (1,0,0) to (0,1,0)
    start = .07

    def sweep(radius, a, b, steps, paint):
        rows = []
        verts = []
        for i in range(steps + 1):
            t = a + (b - a) * i / steps
            centre = Vector((cos(t), sin(t), 0))
            for k in range(SIDES):
                v = tau * k / SIDES
                verts.append(centre * (1 + radius * cos(v)) + Vector((0, 0, radius * sin(v))))
        faces = [(i * SIDES + k, i * SIDES + (k + 1) % SIDES, (i + 1) * SIDES + (k + 1) % SIDES,
                  (i + 1) * SIDES + k) for i in range(steps) for k in range(SIDES)]
        faces += [tuple(range(SIDES))[::-1], tuple(range(steps * SIDES, (steps + 1) * SIDES))]
        return Solid(verts, faces, paint, 1).recalc()
    sweep(BORE, start, pi / 2 - start, 10, PIPE).into(g)
    quarter = pi / 2
    for share, width, radius, paint in ((.16, .055, .188, ORANGE), (.5, .09, .2, PIPE_FLANGE),
                                        (.463, .024, .212, SILVER), (.537, .024, .212, SILVER),
                                        (.84, .055, .188, ORANGE)):
        sweep(radius, quarter * share - width / 2, quarter * share + width / 2, 1, paint).into(g)
    _flange((1, 0, 0), '-y').into(g)
    _flange((0, 1, 0), '-x').into(g)
    return g


def valve(entry):
    g = Mesh(entry['id'])
    y = .3
    run = lathe([(BORE, -.43), (BORE, .43)], SIDES, PIPE, axis='X', center=(0, y, 0), material=1)
    run.into(g)
    for x, facing in ((-.508, '-x'), (.508, '+x')):
        _flange((x, y, 0), facing).into(g)
    dim = tone(TEAL, .72)
    body = lathe([(.19, -.232), (.236, -.226), (.236, -.19), (.212, -.182), (.215, -.17), (.245, -.09),
                  (.25, 0), (.245, .09), (.215, .17), (.212, .182), (.236, .19), (.236, .226), (.19, .232)],
                 SIDES, [dim] * 3 + [TEAL] * 6 + [dim] * 3, axis='X', center=(0, y, 0))
    body.into(g)
    # bonnet with bolted flange, gland, stem and handwheel
    lathe([(.14, .42), (.13, .55), (.17, .555), (.17, .6), (.1, .605), (.075, .65), (0, .65)], 12,
          [TEAL, tone(TEAL, .72), tone(TEAL, .72), tone(TEAL, .72), TEAL, TEAL]).into(g)
    for i in range(6):
        a = tau * (i + .5) / 6
        bolt((.14 * cos(a), .598, .14 * sin(a)), '+y', .02, .02, SILVER, 6).into(g)
    lathe([(.033, .63), (.033, .76), (0, .76)], 8, SILVER, material=1).into(g)
    red = '#c2463a'
    wheel = [(.3 * cos(tau * i / 14), .708, .3 * sin(tau * i / 14)) for i in range(14)]
    tube(wheel, .026, red, sides=6, closed=True).into(g)
    for i in range(5):
        a = tau * i / 5 + pi / 2
        rod((0, .712, 0), (.29 * cos(a), .708, .29 * sin(a)), .019, red).into(g)
    lathe([(.065, .68), (.065, .735), (.038, .75), (0, .75)], 8, red).into(g)
    bolt((0, .76, 0), '+y', .022, .016, SILVER, 6).into(g)
    # concrete saddle under the body
    saddle = extrude([(-.17, 0), (.17, 0), (.17, .1), (.1, .1), (.06, .075), (-.06, .075), (-.1, .1),
                      (-.17, .1)], -.13, .13, '#8c9493', axis='X', bevel=.012)
    saddle.into(g)
    return g


# -- fuel tank ----------------------------------------------------------------

def fuel_tank(entry):
    g = Mesh(entry['id'])
    shell, dark, y, r = '#e3dcc6', '#566570', 1.06, .78
    profile = [(0, -1.69), (.34, -1.665), (.6, -1.6), (.74, -1.5), (r, -1.4), (r, -.66), (r, -.56), (r, .56),
               (r, .66), (r, 1.4), (.74, 1.5), (.6, 1.6), (.34, 1.665), (0, 1.69)]
    colours = [shell, shell, shell, tone(shell, .93), shell, '#c8503e', shell, '#c8503e', shell,
               tone(shell, .93), shell, shell, shell]
    lathe(profile, 18, colours, axis='Z', center=(0, y, 0)).into(g)
    # saddles with footings and hold-down straps
    for z in (-1.05, 1.05):
        outline = [(-.82, .1), (.82, .1), (.82, .62)]
        for i in range(7):
            a = radians(-35 - i * 110 / 6)
            outline.append((r * .98 * cos(a), y + r * .98 * sin(a)))
        outline.append((-.82, .62))
        extrude(outline, z - .16, z + .16, dark, axis='Z', bevel=.018).into(g)
        box((0, .065, z), (1.8, .13, .46), '#8c9493', bevel=.022).into(g)
        lathe([(r + .022, z - .06), (r + .022, z + .06), (r - .02, z + .06), (r - .02, z - .06)], 18,
              IRON, axis='Z', center=(0, y, 0), material=1, closed=True).into(g)
        for x in (-.74, .74):
            bolt((x, .128, z + .17), '+y', .035, .03, SILVER, 6).into(g)
    # manhole and vent on top
    lathe([(.3, y + r - .06), (.3, y + r + .085), (.34, y + r + .087), (.34, y + r + .125),
           (.12, y + r + .15), (0, y + r + .15)], 12, [dark, IRON, IRON, IRON, IRON], center=(0, 0, .25),
          material=1).into(g)
    for i in range(8):
        a = tau * i / 8
        bolt((.29 * cos(a), y + r + .128, .25 + .29 * sin(a)), '+y', .022, .018, SILVER).into(g)
    tube([(0, y + r - .02, -.7), (0, y + r + .18, -.7), (0, y + r + .24, -.78), (0, y + r + .17, -.86)],
         .045, STEEL, sides=6, material=1).into(g)
    # outlet with valve wheel at the front end
    lathe([(.14, 1.66), (.14, 1.72), (.085, 1.72), (.085, 1.75)], 10, IRON, axis='Z', center=(0, .68, 0),
          material=1).into(g)
    tube([(0, .68, 1.72), (0, .68, 1.8), (0, .6, 1.83), (0, .42, 1.83)], .055, STEEL, sides=8, material=1).into(g)
    rod((0, .73, 1.8), (0, .87, 1.8), .02, SILVER, material=1).into(g)
    hand = [(.11 * cos(tau * i / 10), .87, 1.8 + .11 * sin(tau * i / 10)) for i in range(10)]
    tube(hand, .018, RED, sides=4, closed=True).into(g)
    for i in range(3):
        a = tau * i / 3
        rod((0, .87, 1.8), (.11 * cos(a), .87, 1.8 + .11 * sin(a)), .012, RED, 4).into(g)
    lathe([(.075, .38), (.075, .43)], 8, IRON, center=(0, 0, 1.83), material=1).into(g)
    # ladder up the side
    for z in (-.53, -.17):
        tube([(.87, 0, z), (.87, 1.5, z), (.66, 1.93, z), (.45, 1.99, z), (.4, 1.73, z)], .024, ORANGE,
             sides=4).into(g)
    for i in range(6):
        yy = .24 + i * .27
        rod((.87, yy, -.53), (.87, yy, -.17), .018, ORANGE, 4).into(g)
    for yy in (.62, 1.36):
        for z in (-.53, -.17):
            rod((.72, yy, z), (.87, yy, z), .016, IRON, 4).into(g)
    # hazard diamonds on both flanks
    for s in (-1, 1):
        diamond = extrude([(.45 - .25, 1.06), (.45, 1.06 - .25), (.45 + .25, 1.06), (.45, 1.06 + .25)],
                          s * .74, s * .793, ORANGE, axis='X')
        diamond.into(g)
        flame = extrude([(.37, .95), (.45, .91), (.54, .96), (.55, 1.05), (.5, 1.02), (.47, 1.19),
                         (.41, 1.08), (.37, 1.1), (.35, 1.02)], s * .77, s * .805, BLACK, axis='X')
        flame.into(g)
    return g


# -- generator ----------------------------------------------------------------

def generator(entry):
    g = Mesh(entry['id'])
    yellow, frame, engine = '#e2a92e', '#2b363d', '#72838d'
    # tubular roll cage on rubber feet
    for z in (-.45, .45):
        tube([(-.78, .09, z), (-.78, .8, z), (-.7, .862, z), (.7, .862, z), (.78, .8, z), (.78, .09, z),
              (.7, .075, z), (-.7, .075, z)], .032, frame, sides=6, closed=True, material=1).into(g)
        for x in (-.62, .62):
            box((x, .024, z), (.2, .048, .1), BLACK, bevel=.012).into(g)
    for x in (-.78, .78):
        for y in (.11, .8):
            rod((x, y, -.45), (x, y, .45), .028, frame, 6, 1).into(g)
    box((0, .1, 0), (1.5, .045, .84), IRON, material=1).into(g)
    # engine block with cooling fins and cylinder head
    box((-.2, .32, -.02), (.5, .4, .5), engine, bevel=.05).into(g)
    for i in range(5):
        box((-.2, .29 + i * .055, -.02), (.55, .022, .57), tone(engine, 1.22)).into(g)
    lathe([(.12, 0), (.12, .06), (.09, .09), (0, .09)], 10, RED, axis='Z', center=(-.2, .34, .26)).into(g)
    lathe([(.05, .08), (.03, .11), (0, .11)], 6, BLACK, axis='Z', center=(-.2, .34, .26)).into(g)
    # alternator drum
    lathe([(0, .04), (.17, .04), (.19, .08), (.19, .38), (.16, .41), (.08, .43), (0, .43)], 12,
          [STEEL, STEEL, yellow, STEEL, IRON, IRON], axis='X', center=(0, .31, -.02), material=1).into(g)
    # radiator on the -X end with grille and fan
    box((-.66, .39, 0), (.16, .56, .7), frame, bevel=.025).into(g)
    for i in range(8):
        block(-.753, -.732, .16 + i * .062, .185 + i * .062, -.3, .3, SILVER, material=1).into(g)
    box((-.66, .69, 0), (.12, .05, .5), IRON, material=1).into(g)
    rod((-.62, .56, .1), (-.4, .46, .08), .045, BLACK).into(g)
    # fuel tank on top
    tank = box((-.1, .68, 0), (.92, .2, .66), yellow, bevel=.06)
    tank.into(g)
    lathe([(.075, .765), (.085, .8), (.085, .84), (.04, .855), (0, .855)], 10, [frame, RED, RED, RED],
          center=(.13, 0, .1)).into(g)
    block(-.5, -.42, .772, .792, -.13, .13, BLACK).into(g)
    for x in (-.44, .24):
        block(x - .03, x + .03, .5, .6, -.26, .26, frame).into(g)
    # muffler and exhaust stack
    lathe([(0, -.3), (.09, -.3), (.105, -.27), (.105, .03), (.09, .06), (0, .06)], 10,
          [IRON, STEEL, STEEL, STEEL, IRON], axis='X', center=(0, .42, -.33), material=1).into(g)
    tube([(.03, .42, -.33), (.17, .45, -.34), (.2, .62, -.38), (.2, .835, -.38), (.27, .87, -.38)], .038,
         IRON, sides=6, material=1).into(g)
    rod((-.26, .42, -.33), (-.26, .42, -.2), .035, IRON, material=1).into(g)
    # control panel towards the front
    box((.55, .46, .34), (.4, .52, .18), yellow, bevel=.028).into(g)
    block(.39, .71, .24, .68, .42, .442, frame).into(g)
    block(.42, .68, .56, .65, .436, .452, CYAN, material=3).into(g)
    for x, paint in ((.46, '#2e9e62'), (.55, ALARM), (.64, AMBER)):
        lathe([(.028, .435), (.022, .462), (0, .465)], 8, paint, axis='Z', center=(x, .49, 0),
              material=3 if paint != '#2e9e62' else 0).into(g)
    for x in (.48, .62):
        lathe([(.05, .435), (.05, .458), (.032, .458), (.03, .448), (0, .448)], 8, [SILVER, SILVER, SILVER, BLACK],
              axis='Z', center=(x, .37, 0)).into(g)
    for x in (.45, .55, .65):
        block(x - .022, x + .022, .265, .295, .435, .46, CREAM).into(g)
    rod((.55, .1, .34), (.55, .22, .34), .04, frame).into(g)
    return g


# -- console ------------------------------------------------------------------

def console(entry):
    g = Mesh(entry['id'])
    hull, dark, trim = '#6c7f8d', '#2a3944', '#c4cfd3'
    box((0, .05, .01), (1.14, .1, .66), dark, bevel=.022).into(g)
    core = extrude([(-.29, .09), (.24, .09), (.21, .68), (.34, .76), (.34, .8), (-.29, .97)], -.5, .5,
                   hull, axis='X', bevel=.015)
    core.into(g)
    for s in (-1, 1):
        cheek = extrude([(-.33, .08), (.32, .08), (.27, .66), (.383, .75), (.383, .83), (-.2, 1.035),
                         (-.33, 1.035)], s * .49, s * .6, trim, axis='X', bevel=.025)
        cheek.into(g)
        block(s * .598 - .006, s * .598 + .006, .28, .62, -.22, .16, dark).into(g)
        block(s * .604 - .004, s * .604 + .004, .5, .53, -.18, .12, CYAN, material=3).into(g)
    # front: recessed service hatch, vents and a light strip
    hatch = block(-.39, .39, .18, .6, .2, .256, dark, .014)
    hatch.into(g)
    for i in range(6):
        block(-.33, -.05, .24 + i * .055, .265 + i * .055, .245, .268, BLACK).into(g)
    block(.06, .33, .26, .52, .245, .266, hull, .007).into(g)
    block(.1, .29, .44, .47, .258, .273, AMBER, material=3).into(g)
    for x in (.09, .3):
        for y in (.29, .4):
            bolt((x, y, .268), '+z', .012, .008, SILVER, 4).into(g)
    block(-.44, .44, .12, .145, .215, .25, CYAN, material=3).into(g)

    # sloping dark glass desk with lit graphics, built flat then tilted
    slope = .292
    centre = Vector((0, .884, .02))

    def lay(solid):
        solid.rotate(slope, 'X').move(centre).into(g)

    def flat(x0, x1, z0, z1, paint, lift=.0, material=3):
        lay(block(x0, x1, .02, .031 + lift, z0, z1, paint, material=material))
    lay(block(-.48, .48, -.02, .024, -.285, .29, BLACK, .01))
    lay(block(-.455, .455, .012, .029, -.265, .185, GLASS, material=2))
    # radar rings on the left
    for radius, width in ((.135, .014), (.082, .012)):
        lay(ring(radius, radius - width, .022, .034, 16, CYAN, center=(-.29, 0, -.04), material=3))
    flat(-.296, -.284, -.17, .09, CYAN, .001)
    flat(-.42, -.16, -.046, -.034, CYAN, .002)
    flat(-.26, -.235, -.11, -.085, AMBER, .004)
    # bar chart in the middle
    for i, h in enumerate((.09, .17, .12, .23, .15, .19)):
        flat(-.11 + i * .042, -.082 + i * .042, .1 - h, .1, AMBER if i == 3 else CYAN)
    flat(-.11, .14, .125, .14, CYAN)
    # text rows and warning block on the right
    for i, length in enumerate((.24, .17, .21, .12)):
        flat(.18, .18 + length, -.22 + i * .048, -.2 + i * .048, AMBER if i == 2 else CYAN)
    flat(.18, .42, .01, .13, ALARM)
    flat(.285, .315, .03, .08, BLACK, .003, 0)
    flat(.285, .315, .095, .115, BLACK, .003, 0)
    flat(-.11, .14, -.22, -.17, '#2a6276', 0, 0)
    # key row on the desk lip
    for i in range(10):
        x = -.42 + i * .075
        paint, material = (ALARM, 3) if i == 0 else (AMBER, 3) if i == 1 else (trim, 0)
        lay(block(x, x + .056, .01, .046, .21, .265, paint, material=material))
    lay(lathe([(.04, .02), (.035, .065), (0, .072)], 8, ORANGE, center=(.4, 0, .237)))
    # upright status screen at the back
    box((0, 1.0, -.3), (.98, .1, .07), dark, bevel=.014).into(g)
    block(-.42, .42, .99, 1.1, -.325, -.27, BLACK, .012).into(g)
    block(-.39, .39, 1.035, 1.078, -.28, -.264, GLASS, material=2).into(g)
    for i in range(12):
        x = -.36 + i * .062
        paint = CYAN if i < 8 else AMBER if i < 10 else ALARM
        block(x, x + .04, 1.043, 1.068, -.268, -.259, paint, material=3).into(g)
    # back panel
    block(-.36, .36, .2, .72, -.31, -.27, dark, .012).into(g)
    for i in range(5):
        block(-.25, .25, .3 + i * .05, .322 + i * .05, -.322, -.3, BLACK).into(g)
    return g


# -- antenna mast -------------------------------------------------------------

def antenna(entry):
    g = Mesh(entry['id'])
    paint_a, paint_b = '#c94f3f', '#e8e6dc'
    box((0, .05, 0), (.68, .1, .68), '#8c9493', bevel=.024).into(g)
    levels = (.09, .62, 1.15, 1.68, 2.18)

    def half(y):
        return .27 + (.075 - .27) * (y - .09) / (2.35 - .09)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box((sx * .27, .115, sz * .27), (.1, .05, .1), IRON, material=1).into(g)
    for i, (low, high) in enumerate(zip(levels, levels[1:] + (2.35,))):
        paint = paint_b if i % 2 else paint_a
        a, b = half(low), half(high)
        for sx in (-1, 1):
            for sz in (-1, 1):
                rod((sx * a, low, sz * a), (sx * b, high, sz * b), .024, paint, 4, 1).into(g)
        for s in (-1, 1):
            rod((-a, low, s * a), (b, high, s * b), .011, paint, 4, 1).into(g)
            rod((s * a, low, a), (s * b, high, -b), .011, paint, 4, 1).into(g)
            rod((-b, high, s * b), (b, high, s * b), .012, paint, 4, 1).into(g)
            rod((s * b, high, -b), (s * b, high, b), .012, paint, 4, 1).into(g)
    # top platform, mast and beacon
    box((0, 2.36, 0), (.24, .045, .24), IRON, bevel=.008, material=1).into(g)
    lathe([(.035, 2.35), (.026, 2.9)], 6, STEEL, material=1).into(g)
    lathe([(.052, 2.88), (.052, 2.92), (.04, 2.93), (.04, 2.975), (.02, 3.003), (0, 3.005)], 8,
          [IRON, IRON, ALARM, ALARM, ALARM], material=[1, 1, 3, 3, 3]).into(g)
    # two Yagi arrays
    for y, width in ((2.58, .76), (2.8, .56)):
        rod((-width, y, 0), (width, y, 0), .018, SILVER, 6, 1).into(g)
        for k, f in enumerate((-.97, -.62, -.3, .3, .62, .97)):
            length = .34 - abs(f) * .14
            rod((f * width, y, -length), (f * width, y, length), .012, SILVER, 4, 1).into(g)
    # microwave dish on the front, aimed forward and a little up
    dish = lathe([(0, 0), (.13, .02), (.23, .065), (.29, .13), (.27, .14), (.2, .085), (.11, .05), (0, .035)],
                 14, [STEEL, STEEL, STEEL, IRON, WHITE, WHITE, WHITE], axis='Z')
    for i in range(3):
        a = tau * i / 3 + pi / 2
        dish.add(rod((.25 * cos(a), .25 * sin(a), .12), (0, 0, .28), .007, IRON, 4, 1))
    dish.add(lathe([(.03, .26), (.035, .31), (0, .32)], 6, ORANGE, axis='Z'))
    dish.rotate(-.18, 'X').move((0, 1.7, .11)).into(g)
    rod((0, 1.68, -.02), (0, 1.7, .14), .035, IRON, 6, 1).into(g)
    rod((-half(1.68), 1.68, 0), (half(1.68), 1.68, 0), .022, IRON, 4, 1).into(g)
    # equipment cabinet and cable
    box((0, .34, 0), (.24, .36, .2), '#8ea0a8', bevel=.018).into(g)
    block(-.085, .085, .24, .44, .09, .108, IRON, .005).into(g)
    block(-.05, -.02, .39, .41, .103, .115, CYAN, material=3).into(g)
    rod((-half(.34), .34, 0), (half(.34), .34, 0), .018, IRON, 4, 1).into(g)
    tube([(0, .5, 0), (.02, .9, .05), (.0, 1.4, .02), (0, 1.68, .03)], .014, BLACK, sides=4, smooth=3).into(g)
    return g


# -- gameplay pads ------------------------------------------------------------

def jump_pad(entry):
    g = Mesh(entry['id'])
    hull, deck = '#34495c', '#4d6375'
    lathe([(1.1, 0), (1.1, .07), (1.03, .14), (.93, .165), (.9, .165), (.9, .13), (.7, .13), (.7, .175),
           (.66, .19), (.62, .19), (.62, .155), (.53, .155), (.53, .2), (.5, .215), (0, .225)], 24,
          [hull, hull, hull, IRON, BLACK, CYAN, BLACK, STEEL, STEEL, BLACK, AMBER, BLACK, deck, deck],
          material=[0, 1, 1, 1, 0, 3, 0, 1, 1, 0, 3, 0, 0, 0]).into(g)
    # one bold arrow pointing forward
    arrow = [(-.1, -.37), (.1, -.37), (.1, -.02), (.29, -.02), (0, .39), (-.29, -.02), (-.1, -.02)]
    extrude(arrow, .2, .262, YELLOW, axis='Y', bevel=.012).into(g)
    for z in (-.33, -.25):
        block(-.075, .075, .25, .272, z, z + .045, ORANGE).into(g)
    # four launcher blocks around the rim
    for i in range(4):
        turn = tau * i / 4 + pi / 4
        foot = box((0, .115, .99), (.34, .23, .2), STEEL, bevel=.045)
        foot.rotate(turn).into(g)
        slit = block(-.1, .1, .215, .245, .95, 1.02, CYAN, material=3)
        slit.rotate(turn).into(g)
        for x in (-.125, .125):
            bolt((x, .232, .99), '+y', .022, .016, SILVER, 6).rotate(turn).into(g)
    for i in range(12):
        if i % 3:
            a = tau * i / 12 + pi / 4
            block(-.07, .07, .02, .09, 1.075, 1.115, BLACK).rotate(a).into(g)
    return g


def teleporter(entry):
    g = Mesh(entry['id'])
    hull, deck, violet = '#3b4a5e', '#56687c', '#8a4fe0'
    lathe([(1.1, 0), (1.1, .08), (1.02, .14), (.86, .15), (.84, .125), (.74, .125), (.72, .17), (.54, .175),
           (.52, .15), (.42, .15), (.4, .18), (.2, .19), (.0, .19)], 20,
          [hull, hull, STEEL, BLACK, violet, BLACK, deck, BLACK, CYAN, BLACK, deck, CYAN],
          material=[0, 1, 1, 0, 3, 0, 0, 0, 3, 0, 0, 3]).into(g)
    # three curved pylons (both sides and the back) hold the emitter ring
    profile = [(1.04, .1), (1.11, .75), (1.11, 1.55), (.98, 2.1), (.72, 2.4)]
    for turn in (pi / 2, -pi / 2, pi):
        arm = tube([(0, y, r) for r, y in profile], [.13, .11, .095, .085, .065], '#8798a6', sides=6,
                   smooth=2, material=1)
        arm.rotate(turn).into(g)
        strip = tube([(0, y, r - off) for r, y, off in ((1.07, .5, .09), (1.11, .95, .09), (1.11, 1.5, .08),
                                                        (1.0, 2.0, .07))], .032, violet, sides=4, smooth=2,
                     material=3)
        strip.rotate(turn).into(g)
        box((0, .2, 1.0), (.36, .24, .24), hull, bevel=.05).rotate(turn).into(g)
        box((0, 1.25, 1.12), (.25, .2, .17), hull).rotate(turn).into(g)
        block(-.07, .07, 1.2, 1.3, 1.19, 1.215, CYAN, material=3).rotate(turn).into(g)
        box((0, 2.41, .7), (.2, .17, .24), hull, bevel=.04).rotate(turn).into(g)
    ring(.75, .56, 2.34, 2.47, 16, hull, chamfer=.03).into(g)
    ring(.71, .6, 2.315, 2.35, 16, violet, material=3).into(g)
    ring(.69, .62, 2.46, 2.5, 16, STEEL, material=1).into(g)
    ring(.55, .5, 2.38, 2.42, 16, CYAN, material=3).into(g)
    for i in range(3):
        a = tau * i / 3 + pi / 3
        rod((.52 * cos(a), 2.4, .52 * sin(a)), (.59 * cos(a), 2.4, .59 * sin(a)), .024, STEEL, 4, 1).into(g)
    return g


# -- crystal ------------------------------------------------------------------

def crystal(entry):
    g = Mesh(entry['id'])
    rock = lathe([(.0, 0), (.36, 0), (.4, .07), (.3, .17), (.14, .22), (0, .23)], 9, '#66707a')
    for i, v in enumerate(rock.verts):
        if v.y > .01:
            k = 1 + .14 * sin(i * 7.3)
            v.x *= k
            v.z *= k
            v.y += .025 * sin(i * 4.1)
    rock.jitter(.09, 2).into(g)
    shards = (((0, .1, -.02), (.06, 1.39, -.08), .15, '#35b7bd'),
              ((-.12, .1, .03), (-.38, .98, .05), .115, '#8b6fd6'),
              ((.13, .1, .04), (.39, .87, .12), .105, '#8b6fd6'),
              ((.02, .1, .14), (-.05, .7, .31), .095, '#4fd0d2'),
              ((.08, .1, -.14), (.27, .75, -.34), .085, '#4fd0d2'),
              ((-.1, .08, -.12), (-.27, .57, -.35), .08, '#a98be8'),
              ((-.2, .07, .16), (-.34, .42, .28), .06, '#35b7bd'),
              ((.22, .07, -.02), (.4, .36, -.04), .055, '#a98be8'))
    for index, (base, tip, radius, paint) in enumerate(shards):
        a, b = Vector(base), Vector(tip)
        axis = (b - a).normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        length = (b - a).length
        verts = []
        for share, k in ((0, .78), (.72, 1.0)):
            for i in range(6):
                angle = tau * i / 6 + index * .4
                verts.append(a + axis * length * share + (u * cos(angle) + v * sin(angle)) * radius * k)
        verts.append(b + u * radius * .18)
        verts.append(a)
        faces = [(i, (i + 1) % 6, (i + 1) % 6 + 6, i + 6) for i in range(6)]
        faces += [(i + 6, (i + 1) % 6 + 6, 12) for i in range(6)]
        faces += [((i + 1) % 6, i, 13) for i in range(6)]
        shard = Solid(verts, faces, paint, 1).recalc()
        for i, (old, mat) in enumerate(shard.tags):
            n, c = shard.normal(i), shard.center(i)
            side = int((n.x * 2.3 + n.z * 3.1 + 7) * 2) % 3
            factor = (.82, 1.0, 1.16)[side] * (1.14 if (c - a).dot(axis) > length * .72 else 1)
            shard.tags[i] = (tone(paint, factor), mat)
        shard.into(g)
    # glowing seeds at the foot
    for x, z, h in ((.24, .22, .27), (-.28, -.03, .25), (.06, -.3, .22)):
        lathe([(0, .08), (.045, .16), (0, h + .06)], 5, CYAN, center=(x, 0, z), material=3).into(g)
    return g


# -- keycard ------------------------------------------------------------------

def keycard(entry):
    g = Mesh(entry['id'])
    outline = [(-.037, -.075), (.037, -.075), (.045, -.067), (.045, .067), (.037, .075), (-.037, .075),
               (-.045, .067), (-.045, -.067)]
    card = extrude(outline, 0, .01, WHITE, axis='Y')
    top = lambda c, n: n.y > .9

    def area(points, paint, material=0):
        inside = card.region(points, 'Y', top)
        card.paint(paint, inside, material=material)

    def rect(x0, x1, z0, z1, paint, material=0):
        area([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], paint, material)
    rect(-.038, .038, .034, .067, '#2b7f86')                      # header band
    rect(-.015, .015, .057, .063, BLACK)                          # lanyard slot
    rect(-.028, .028, .041, .048, WHITE)
    rect(-.035, -.004, -.014, .025, '#9fc4d0')                    # photo
    area([(-.031, -.014), (-.008, -.014), (-.012, -.002), (-.019, .0), (-.027, -.002)], '#31475f')
    area([(-.024, .002), (-.015, .002), (-.014, .012), (-.019, .017), (-.025, .012)], '#d9a37c')
    for z, x1, paint in ((.015, .036, '#31475f'), (.003, .028, STEEL), (-.009, .033, STEEL)):
        rect(.006, x1, z, z + .006, paint)
    rect(-.035, -.007, -.049, -.027, '#e0ae3c', 1)                # contact chip
    rect(-.022, -.02, -.049, -.027, '#8d6a1e', 1)
    rect(-.035, -.007, -.039, -.037, '#8d6a1e', 1)
    rect(.008, .034, -.045, -.031, CYAN, 3)                       # access light
    x = -.035
    for w in (.004, .002, .006, .002, .003, .007, .002, .004, .002, .005):
        rect(x, x + w, -.069, -.056, BLACK)
        x += w + .0032
    card.into(g)
    return g


DESIGNS = {'pipe': pipe, 'pipe-elbow': pipe_elbow, 'valve': valve, 'fuel-tank': fuel_tank,
           'generator': generator, 'console': console, 'antenna': antenna, 'jump-pad': jump_pad,
           'teleporter': teleporter, 'crystal': crystal, 'keycard': keycard}
