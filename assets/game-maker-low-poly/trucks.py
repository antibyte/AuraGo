"""Heavy vehicles: box truck, tractor unit, trailer, tanker, tipper, fire engine (MIT).

Every truck stands on a ladder frame that is visible from below, carries twin
tyres at the back and has its own cab.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, loft, mirrored_ring, tone
import autokit as kit
from autokit import TRIM, DARK, CHROME, LAMP, TAIL, AMBER, BLUE, PLATE, STEEL, RUBBER, GLASS
from vans import slab, seam, pane, side_box, WHITE

FRAME = '#283239'
RADIUS = .50


# -- running gear ----------------------------------------------------------------

def rails(g, front, rear, y=.82, half=.46, deep=.22):
    """Ladder frame: two channel rails and their cross members."""
    for s in (-1, 1):
        box((s * half, y, (front + rear) / 2), (.11, deep, front - rear), FRAME).into(g)
    count = max(2, int((front - rear) / 1.3) + 1)
    for i in range(count):
        z = rear + .12 + (front - rear - .24) * i / (count - 1)
        box((0, y - .02, z), (half * 2, deep * .55, .09), FRAME).into(g)


def axle(g, z, radius=RADIUS, width=1.9, frame=.82, drive=True, half=.46):
    """Beam axle with differential and leaf springs up into the frame."""
    box((0, radius, z), (width, .12, .12), TRIM).into(g)
    if drive:
        lathe([(0, -.19), (.17, -.12), (.17, .12), (0, .19)], 8, TRIM, axis='X', center=(0, radius, z)).into(g)
    for s in (-1, 1):
        box((s * half, (radius + frame - .1) / 2, z), (.08, frame - radius - .06, .13), DARK).into(g)
        tube([(s * half, frame - .10, z + .42), (s * half, radius + .09, z), (s * half, frame - .10, z - .42)],
             .028, DARK, sides=4).into(g)


def running_gear(g, front, rears, radius=RADIUS, paint='#c9d1d2'):
    """Single steered front wheels and twin rear wheels, nodes in contract order."""
    for side in (-1, 1):
        kit.wheel(g, 0, side, front, 1.07, radius, style='truck', paint=paint, width=.34, sides=10)
    for index, z in enumerate(rears, 1):
        for side in (-1, 1):
            kit.wheel(g, index, side, z, .97, radius, style='truck', paint=paint, width=.27, sides=10, dual=True)


def fuel_tank(g, s, z, length, y=.74, radius=.29, paint=CHROME, x=.86):
    lathe([(0, -length / 2), (radius * .88, -length / 2), (radius, -length / 2 + .05),
           (radius, length / 2 - .05), (radius * .88, length / 2), (0, length / 2)], 12, paint, axis='Z',
          center=(s * x, y, z), material=1).into(g)
    for dz in (-length * .3, length * .3):
        lathe([(radius + .012, -.03), (radius + .012, .03)], 12, TRIM, axis='Z', center=(s * x, y, z + dz)).into(g)
        box((s * (x - .3), y + .12, z + dz), (.34, .07, .07), FRAME).into(g)
    lathe([(.05, 0), (.05, .07), (0, .07)], 8, DARK, center=(s * x, y + radius - .02, z + length * .15)).into(g)


def tail_end(g, z, y=.70, lamp_x=.92, guard=True, plate=True):
    """Lamp bar, under-run guard and plate at the back of a frame."""
    box((0, y + .03, z + .05), (2.24, .12, .10), FRAME).into(g)
    for s in (-1, 1):
        side_box(g, s, lamp_x, y + .03, z - .01, (.34, .16, .05), DARK)
        side_box(g, s, lamp_x + .08, y + .03, z - .042, (.13, .11, .022), TAIL, 3)
        side_box(g, s, lamp_x - .08, y + .03, z - .042, (.13, .11, .022), AMBER, 1)
        if guard:
            side_box(g, s, .62, y - .16, z + .09, (.09, .30, .08), FRAME)
    if guard:
        box((0, y - .30, z + .07), (2.20, .11, .09), STEEL, material=1).into(g)
    if plate:
        box((0, y + .03, z - .012), (.46, .13, .025), PLATE).into(g)


def mudflaps(g, z, y=.66, x=.98, width=.56):
    for s in (-1, 1):
        side_box(g, s, x, y - .10, z, (width, .52, .035), DARK)
        side_box(g, s, x, y + .19, z, (width + .04, .07, .06), STEEL, 1)
        side_box(g, s, .62, y + .19, z, (.26, .06, .044), FRAME)


def side_guards(g, z0, z1, x=1.20):
    for s in (-1, 1):
        for y in (.56, .80):
            side_box(g, s, x, y, (z0 + z1) / 2, (.045, .09, z0 - z1), STEEL, 1)
        for z in (z0 - .12, (z0 + z1) / 2, z1 + .12):
            side_box(g, s, x - .04, .72, z, (.06, .42, .06), FRAME)
            tube([(s * (x - .04), .86, z), (s * .46, .84, z)], .028, FRAME, sides=4).into(g)


def arched(cab, z, radius=RADIUS):
    return kit.arches(cab, (z,), radius, .72, clearance=.10, sides=14)


def fender(g, z, radius, x0, x1, paint=TRIM, start=10, end=170, gap=.085):
    kit.pair_flare(g, x0, x1, z, radius + .01, radius + gap, .08, paint, start=start, end=end, steps=6)


def cab_front(g, z, y, half=1.18, paint=FRAME, lamps=True, lamp_x=.86):
    """Deep front bumper with headlamps, indicators and number plate."""
    box((0, y, z), (half * 2, .30, .24), paint, bevel=.06).into(g)
    for s in (-1, 1):
        if lamps:
            side_box(g, s, lamp_x, y + .02, z + .125, (.34, .15, .025), CHROME, 1)
            side_box(g, s, lamp_x + .055, y + .02, z + .143, (.16, .10, .022), LAMP, 3)
            side_box(g, s, lamp_x - .10, y + .02, z + .143, (.09, .10, .022), AMBER, 1)
    box((0, y - .03, z + .13), (.46, .12, .025), PLATE).into(g)


def cab_door(cab, s, z0, z1, y0, y1, window, frame=.02):
    """Door shut line with its window, both cut into the cab wall."""
    side = kit.flank(s, .7)
    pane(cab, window, 'X', side, frame, .03)
    seam(cab, kit.rect(z0, z1, y0, y1), 'X', side, .008)


def steps_and_handles(g, s, z, x=1.16, y=.62, handle=(1.20, 1.52, 0.0)):
    for dy, dx in ((0, .02), (-.26, .05)):
        side_box(g, s, x + dx - .04, y + dy, z, (.22, .05, .42), STEEL, 1)
    side_box(g, s, x - .12, y - .12, z, (.06, .36, .36), FRAME)
    if handle:
        side_box(g, s, handle[0], handle[1], handle[2], (.03, .05, .18), DARK)


# -- box truck: cab over engine with a freight body ------------------------------------

def box_truck(entry):
    g = Mesh(entry['id'])
    paint, cream, accent = '#284a82', '#ece6d3', '#e87b25'
    front, rears = 2.55, (-2.36, -1.30)
    cab = slab([(3.64, .72), (3.72, 1.34), (3.55, 2.34), (3.30, 2.52), (1.98, 2.52), (1.86, 2.40), (1.86, .72)],
               1.14, paint, .12, belt=1.55, lean=.07)
    cab = arched(cab, front)
    cab.paint(DARK, lambda c, n: n.y < -.9)
    face = lambda c, n: n.z > .5 and c.z > 3.2
    pane(cab, kit.rect(-.98, .98, 1.62, 2.28), 'Z', face, .02, .04)
    kit.panel(cab, [(-.70, .98), (.70, .98), (.78, 1.40), (-.78, 1.40)], face, DARK, width=.035, depth=-.035)
    for s in (-1, 1):
        cab_door(cab, s, 2.14, 3.36, .84, 2.36, [(3.30, 1.62), (3.20, 2.25), (2.32, 2.25), (2.32, 1.62)])
        stripe = cab.region(kit.rect(1.80, 3.80, 1.28, 1.42), 'X', kit.flank(s, .7))
        cab.paint(accent, stripe)
    cab.into(g)
    for y in (1.08, 1.19, 1.30):
        box((0, y, 3.675), (1.20, .035, .045), CHROME, material=1).into(g)
    cab_front(g, 3.66, .76)
    fender(g, front, RADIUS, 1.02, 1.21)
    # roof air deflector sweeping up to the box, and a sun visor
    extrude([(3.02, 2.50), (1.90, 2.93), (1.82, 2.89), (1.95, 2.48)], -.98, .98, paint, bevel=.035).into(g)
    extrude([(3.44, 2.34), (3.66, 2.27), (3.67, 2.31), (3.46, 2.43)], -1.0, 1.0, DARK).into(g)
    for s in (-1, 1):
        kit.truck_mirror(g, s, 1.06, 1.84, 3.38, 1.40, height=.46)
        steps_and_handles(g, s, 3.34, y=.64, handle=(1.145, 1.50, 2.30))
    kit.wiper(g, cab, (-.66, 1.68), (-.10, 1.90), front=5)
    kit.wiper(g, cab, (.16, 1.68), (.72, 1.88), front=5)

    # freight body
    body = box((0, 2.03, -1.02), (2.46, 1.82, 5.46), cream, bevel=.05)
    back = lambda c, n: n.z < -.9 and c.z < -3.6
    opening = body.region(kit.rect(-1.10, 1.10, 1.22, 2.83), 'Z', back)
    body.inset(opening, .012, rim=DARK)
    door = body.take(body.region(kit.rect(-1.076, 1.076, 1.244, 2.806), 'Z', back))
    body.open_into('Z', 1.55, '#b79a6e')
    for s in (-1, 1):
        side = kit.flank(s, 1.0)
        for z0, z1, y0, y1 in ((-3.9, 1.9, 1.38, 1.56), (-3.9, 1.9, 1.62, 1.68)):
            body.paint(accent, body.region(kit.rect(z0, z1, y0, y1), 'X', side))
    body.into(g)
    for s in (-1, 1):
        side_box(g, s, 1.235, 1.17, -1.02, (.05, .11, 5.48), STEEL, 1)
        side_box(g, s, 1.235, 2.89, -1.02, (.045, .07, 5.40), STEEL, 1)
        for z in (-3.69, 1.65):
            side_box(g, s, 1.222, 2.03, z, (.055, 1.82, .09), STEEL, 1)
        for i in range(3):                                   # fast-freight chevrons
            z = -.90 + i * .42
            extrude([(z, 1.90), (z + .24, 1.90), (z + .52, 2.24), (z + .24, 2.58), (z, 2.58), (z + .28, 2.24)],
                    *sorted((s * 1.22, s * 1.242)), accent if i % 2 == 0 else paint).into(g)
        for z in (.85, -.0, -1.7, -2.6):
            side_box(g, s, 1.262, 1.17, z, (.022, .055, .12), AMBER, 1)
    # cargo seen through the open door
    for x, y, z, size, colour in ((-.55, 1.50, -.9, (.8, .6, .8), '#a8763c'), (.45, 1.42, -1.4, (.72, .44, .9), '#c18e50'),
                                  (-.50, 2.02, -.95, (.6, .44, .6), '#c18e50'), (.50, 1.44, -.4, (.7, .48, .7), '#8f6a3d')):
        box((x, y + .0, z), size, colour, bevel=.025).into(g)
        box((x, y, z), (size[0] * .16, size[1] + .012, size[2] + .012), '#d9c79a').into(g)

    rails(g, 2.9, -3.70, y=.88)
    for x in (-.46, .46):
        box((x, 1.05, -1.0), (.12, .16, 5.2), FRAME).into(g)
    box((0, 1.05, 1.80), (1.0, .3, .2), FRAME).into(g)
    axle(g, front, frame=.88, drive=False)
    for z in rears:
        axle(g, z, frame=.88)
    fuel_tank(g, -1, .55, 1.05)
    box((.82, .72, .60), (.66, .46, .80), FRAME, bevel=.04).into(g)        # battery and tool box
    box((1.155, .80, .60), (.02, .08, .30), STEEL, material=1).into(g)
    side_guards(g, -.02, -.62, x=1.18)
    mudflaps(g, -3.02)
    tail_end(g, -3.74, y=.82)
    kit.exhaust(g, -.66, .62, -.2, -3.2, .06, STEEL)

    g.moving_part('cargo_door', (1.10, 1.22, -3.75), 'hinge', (0, 1, 0))
    door.thicken((0, 0, .05), paint='#c9bfa3', rim=STEEL).recalc().into(g)
    for x in (-.70, -.22, .22, .70):                         # lock rods
        box((x, 2.02, -3.761), (.035, 1.50, .03), STEEL, material=1).into(g)
        for y in (1.36, 2.68):
            box((x, y, -3.761), (.09, .06, .036), TRIM).into(g)
    for x in (-.46, .46):
        box((x, 1.62, -3.781), (.30, .05, .035), TRIM).into(g)
    box((0, 1.40, -3.757), (2.06, .10, .02), accent).into(g)
    g.part = 'body'

    running_gear(g, front, rears)
    kit.people_sockets(g, .55, 1.45, 2.75)
    g.socket('exhaust', (-.66, .62, -3.2))
    return g


# -- tractor unit: long nose with sleeper cab ------------------------------------------

def tractor_truck(entry):
    g = Mesh(entry['id'])
    paint, cream = '#8d2435', '#efdfb6'
    front, rear = 2.12, -1.60
    hood = loft([1.30, 1.55, 2.72, 2.86],
                [mirrored_ring([(0, .875), (w, .875), (w, y1), (w - .10, y2), (w * .45, y2 + .07), (0, y2 + .08)])
                 for w, y1, y2 in ((.82, 1.56, 1.74), (.72, 1.54, 1.70), (.62, 1.46, 1.60), (.57, 1.40, 1.52))], paint)
    hood = kit.arches(hood, (front,), RADIUS, .50, clearance=.10, sides=14)
    for s in (-1, 1):
        stripe = hood.region(kit.rect(1.2, 2.9, 1.30, 1.37), 'X', lambda c, n, s=s: n.x * s > .5)
        hood.paint(cream, stripe)
    face = lambda c, n: n.z > .9 and c.z > 2.8
    kit.panel(hood, [(-.46, .92), (.46, .92), (.46, 1.44), (-.46, 1.44)], face, DARK, width=.05, depth=-.035,
              rim=CHROME, rim_material=1)
    hood.into(g)
    for i in range(7):
        box((-.33 + i * .11, 1.18, 2.838), (.035, .46, .03), CHROME, material=1).into(g)
    tube([(0, 1.57, 2.70), (0, 1.70, 2.74)], .022, CHROME, sides=5, material=1).into(g)

    for s in (-1, 1):                                        # separate flowing front fenders
        profile = [(2.86, .86), (2.78, 1.12), (2.48, 1.28), (1.80, 1.28), (1.45, 1.02), (1.30, .66),
                   (1.45, .66), (1.56, .95), (1.86, 1.14), (2.40, 1.14), (2.66, 1.0), (2.72, .86)]
        extrude(profile, *sorted((s * .60, s * 1.23)), paint, bevel=.035).into(g)
        side_box(g, s, .93, 1.30, 2.45, (.26, .20, .24), paint, 0, .05)
        side_box(g, s, .93, 1.31, 2.575, (.17, .12, .025), LAMP, 3)
        side_box(g, s, 1.07, 1.29, 2.45, (.025, .07, .10), AMBER, 1)
        lathe([(0, -.26), (.105, -.22), (.105, .22), (0, .26)], 10, CHROME, axis='Z', center=(s * .80, 1.47, 1.52),
              material=1).into(g)

    cab = slab([(1.44, .86), (1.44, 1.74), (1.24, 2.50), (1.06, 2.62), (-.04, 2.62), (-.04, .86)],
               1.10, paint, .09, belt=1.72, lean=.08)
    front_face = lambda c, n: n.z > .5 and c.z > .9 and c.y > 1.75
    for x0, x1 in ((.04, .88), (-.88, -.04)):
        pane(cab, kit.rect(x0, x1, 1.82, 2.42), 'Z', front_face, .015, .035)
    for s in (-1, 1):
        cab_door(cab, s, .14, 1.30, 1.0, 2.50, [(1.28, 1.80), (1.13, 2.38), (.30, 2.38), (.30, 1.80)])
        stripe = cab.region(kit.rect(-.2, 1.6, 1.30, 1.37), 'X', kit.flank(s, .7))
        cab.paint(cream, stripe)
    cab.into(g)

    sleeper = slab([(.02, .98), (.02, 2.80), (-.18, 2.96), (-.77, 2.96), (-.90, 2.82), (-.90, .98)],
                   1.16, paint, .09, belt=1.72, lean=.055)
    for s in (-1, 1):
        side = kit.flank(s, .8)
        pane(sleeper, kit.rect(-.64, -.24, 1.92, 2.34), 'X', side, .02, .04)
        for y0, y1 in ((1.30, 1.37), (1.45, 1.49)):
            sleeper.paint(cream, sleeper.region(kit.rect(-1.0, .1, y0, y1), 'X', side))
    sleeper.into(g)
    extrude([(.62, 2.60), (.0, 2.99), (-.12, 2.96), (-.02, 2.58)], -.92, .92, paint, bevel=.035).into(g)
    extrude([(1.23, 2.44), (1.50, 2.37), (1.51, 2.42), (1.24, 2.55)], -1.02, 1.02, DARK).into(g)
    for x in (-.70, -.35, 0, .35, .70):
        box((x, 2.64, 1.02), (.09, .06, .08), AMBER, material=1).into(g)
    for s in (-1, 1):
        kit.truck_mirror(g, s, 1.04, 2.02, 1.34, 1.40, height=.50, paint=CHROME)
        side_box(g, s, 1.095, 1.62, .34, (.03, .05, .18), CHROME, 1)
        # twin chrome stacks with heat shields behind the sleeper
        tube([(s * .66, .95, -.98), (s * 1.02, 1.12, -1.0), (s * 1.02, 2.95, -1.0), (s * 1.06, 3.08, -1.06)],
             .085, CHROME, sides=10, material=1).into(g)
        lathe([(.11, -.45), (.11, .45)], 10, STEEL, center=(s * 1.02, 2.10, -1.0), material=1).into(g)
        side_box(g, s, .99, 2.60, -.92, (.12, .06, .14), FRAME)
        fuel_tank(g, s, .50, 1.20, y=.72, radius=.32, x=.90)
        side_box(g, s, 1.14, .38, .50, (.20, .05, .92), STEEL, 1)
        for z in (.15, .85):
            side_box(g, s, 1.06, .46, z, (.08, .18, .05), FRAME)
    kit.wiper(g, cab, (-.62, 1.86), (-.14, 2.04), front=4)
    kit.wiper(g, cab, (.20, 1.86), (.70, 2.02), front=4)

    cab_front(g, 2.93, .66, half=1.22, paint=CHROME, lamps=False)
    for x in (-.85, .85):
        box((x, .66, 3.055), (.20, .11, .025), LAMP, material=3).into(g)
    rails(g, 2.9, -2.86, y=.80)
    axle(g, front, frame=.80, drive=False)
    axle(g, rear, frame=.80)
    box((0, .94, .45), (1.0, .14, 1.9), FRAME).into(g)
    # fifth wheel with its throat, deck plate and air lines
    box((0, .93, -1.50), (1.05, .10, .50), FRAME).into(g)
    plate = extrude([(-.56, -1.06), (.56, -1.06), (.62, -1.55), (.46, -2.02), (.10, -2.02), (.07, -1.56),
                     (-.07, -1.56), (-.10, -2.02), (-.46, -2.02), (-.62, -1.55)], .975, 1.055, STEEL, axis='Y',
                    material=1, bevel=.012)
    plate.into(g)
    box((0, .93, -.55), (1.7, .06, .62), STEEL, material=1).into(g)
    for x, colour in ((-.20, TAIL), (.20, BLUE)):
        tube([(x, 1.55, -.88), (x * 1.6, 1.05, -1.02), (x * 1.3, 1.24, -1.18), (x, .97, -.85)], .02,
             '#a8382c' if x < 0 else '#2c5f9e', sides=4, smooth=3).into(g)
    fender(g, rear, RADIUS, .74, 1.24, paint, start=15, end=165, gap=.08)
    for s in (-1, 1):
        side_box(g, s, .58, 1.04, rear, (.36, .09, .14), FRAME)
    mudflaps(g, -2.42)
    tail_end(g, -2.90, y=.78, lamp_x=.72, guard=False)

    running_gear(g, front, (rear,), paint='#dfe6e8')
    kit.people_sockets(g, .55, 1.65, .75)
    g.socket('exhaust', (-1.06, 3.08, -1.06))
    g.socket('hitch', (0, 1.05, -1.5))
    return g


# -- trailer: drop-side semi trailer on a converter dolly ------------------------------

def trailer(entry):
    g = Mesh(entry['id'])
    boards, frame, red = '#cf7a2c', '#2e4a52', '#b9362a'
    front, rears, radius = 2.50, (-2.48, -1.37), .48
    # main beams with a raised neck over the dolly
    for s in (-1, 1):
        extrude([(3.55, 1.02), (3.55, 1.16), (-3.86, 1.16), (-3.86, .94), (.9, .94), (1.6, 1.02)],
                s * .46 - .055, s * .46 + .055, frame).into(g)
    for z in (3.45, 1.85, .60, -.55, -1.92, -3.0, -3.78):
        box((0, 1.09, z), (2.20, .11, .10), frame).into(g)
    for s in (-1, 1):
        side_box(g, s, 1.14, 1.09, -.16, (.08, .13, 7.46), frame)
        for z in (3.2, 1.9, .7, -.5, -2.9, -3.7):
            side_box(g, s, 1.19, 1.08, z, (.025, .06, .11), AMBER, 1)
    # landing legs, raised
    for s in (-1, 1):
        side_box(g, s, .72, .78, 1.20, (.14, .50, .14), frame)
        side_box(g, s, .72, .46, 1.20, (.09, .24, .09), STEEL, 1)
        side_box(g, s, .72, .33, 1.20, (.30, .05, .30), STEEL, 1)
        tube([(s * .72, .72, 1.20), (s * .46, 1.02, .62)], .032, frame, sides=4).into(g)
    tube([(-.72, .62, 1.20), (.72, .62, 1.20)], .028, frame, sides=4).into(g)
    # converter dolly: turntable, short frame, drawbar with towing eye
    lathe([(.48, -.04), (.62, -.04), (.62, .04), (.48, .04)], 14, STEEL, center=(0, .98, front), material=1,
          closed=True).into(g)
    for s in (-1, 1):
        side_box(g, s, .50, .80, front, (.11, .14, 1.20), frame)
        side_box(g, s, .50, .63, front, (.08, .24, .13), DARK)
        side_box(g, s, .50, .91, front, (.09, .09, .16), frame)
        tube([(s * .50, .76, front + .55), (s * .10, .62, 3.66)], .055, frame, sides=6).into(g)
    for dz in (-.52, .52):
        box((0, .80, front + dz), (1.0, .11, .09), frame).into(g)
    box((0, radius, front), (1.95, .09, .09), TRIM).into(g)
    tube([(0, .62, 3.60), (0, .60, 3.86)], .06, STEEL, sides=8, material=1).into(g)
    tube([(.085 * cos(tau * i / 10), .60, 3.93 + .085 * sin(tau * i / 10)) for i in range(10)], .028, STEEL,
         sides=5, material=1, closed=True).into(g)
    box((0, .62, 3.62), (.30, .12, .12), frame).into(g)
    for z in rears:
        box((0, radius, z), (1.9, .11, .11), TRIM).into(g)
        for s in (-1, 1):
            side_box(g, s, .46, .74, z, (.09, .46, .14), DARK)
    fender_args = dict(start=23, end=157, steps=5)
    for z in rears:
        kit.pair_flare(g, .70, 1.27, z, radius + .01, radius + .055, .05, frame, **fender_args)
        for s in (-1, 1):
            side_box(g, s, .60, 1.03, z, (.22, .12, .10), frame)
    mudflaps(g, -3.10, y=.74)
    side_guards(g, .60, -.72, x=1.19)
    box((.62, .80, -.10), (.55, .36, .9), frame, bevel=.04).into(g)          # pallet box
    for x, z in ((-.62, .05),):                                              # spare wheel under the deck
        lathe([(0, -.12), (.34, -.12), (.44, -.07), (.44, .07), (.34, .12), (0, .12)], 12,
              [TRIM, RUBBER, RUBBER, RUBBER, TRIM], center=(x, .85, z)).into(g)
        box((x, .98, z), (.12, .16, .12), frame).into(g)
    tail_end(g, -3.92, y=.82, lamp_x=.86)
    for s in (-1, 1):
        side_box(g, s, .46, .93, -3.825, (.09, .12, .06), frame)

    g.moving_part('bed', (0, .83, -3.90), 'tip', (1, 0, 0))
    box((0, 1.19, -.17), (2.38, .075, 7.52), '#8a6240').into(g)
    for s in (-1, 1):                                        # three hinged drop sides between stakes
        for z0, z1 in ((3.50, 1.12), (1.03, -1.33), (-1.42, -3.86)):
            wall = box((s * 1.22, 1.46, (z0 + z1) / 2), (.07, .48, z0 - z1), boards, bevel=.015)
            field = wall.region(kit.rect(z1 + .12, z0 - .12, 1.31, 1.61), 'X', lambda c, n, s=s: n.x * s > .9)
            wall.inset(field, .02, depth=-.018, rim=tone(boards, .8))
            wall.into(g)
            for z in (z0 - .35, z1 + .35):
                side_box(g, s, 1.262, 1.25, z, (.025, .09, .16), TRIM)
        for z in (3.54, 1.075, -1.375, -3.885):
            side_box(g, s, 1.23, 1.48, z, (.12, .60, .10), STEEL, 1)
    wall = box((0, 1.56, 3.55), (2.40, .72, .09), boards, bevel=.015)
    field = wall.region(kit.rect(-1.0, 1.0, 1.34, 1.80), 'Z', lambda c, n: n.z > .9)
    wall.inset(field, .025, depth=-.018, rim=tone(boards, .8))
    wall.into(g)
    box((0, 1.945, 3.55), (2.46, .07, .12), STEEL, material=1).into(g)
    for x in (-1.16, -.40, .40, 1.16):
        box((x, 1.565, 3.615), (.09, .76, .06), STEEL, material=1).into(g)
    # load: two bundles of sawn timber and a row of drums, strapped down
    for z, length in ((1.85, 2.5), (-.55, 1.9)):
        for level, count in ((0, 4), (1, 4), (2, 3)):
            for i in range(count):
                x = (i - (count - 1) / 2) * .46
                box((x, 1.30 + level * .145, z), (.43, .13, length), tone('#d9b472', 1 - .08 * ((i + level) % 3))).into(g)
        for dz in (-length * .3, length * .3):
            box((0, 1.665, z + dz), (1.50, .025, .09), red).into(g)
            for s in (-1, 1):
                tube([(s * .74, 1.665, z + dz), (s * 1.17, 1.26, z + dz)], .018, red, sides=4).into(g)
    for x, z, colour in ((-.52, -2.35, '#2f6f8f'), (.52, -2.35, '#2f6f8f'), (-.52, -3.10, red), (.30, -3.14, '#2f6f8f')):
        lathe([(0, 0), (.30, 0), (.32, .02), (.32, .60), (.30, .62), (0, .62)], 12, colour, center=(x, 1.22, z),
              material=1).into(g)
        for y in (.18, .44):
            lathe([(.332, -.018), (.332, .018)], 12, TRIM, center=(x, 1.22 + y, z)).into(g)

    g.moving_part('tailgate', (.0001, 1.18, -3.93), 'hinge', (1, 0, 0), 'bed')
    gate = box((0, 1.46, -3.945), (2.32, .48, .06), boards, bevel=.015)
    field = gate.region(kit.rect(-1.0, 1.0, 1.31, 1.61), 'Z', lambda c, n: n.z < -.9)
    gate.inset(field, .02, depth=-.018, rim=tone(boards, .8))
    gate.into(g)
    for x in (-.8, .8):
        box((x, 1.21, -3.982), (.18, .10, .025), TRIM).into(g)
    g.part = 'body'

    for side in (-1, 1):
        kit.wheel(g, 0, side, front, 1.05, radius, style='truck', paint='#c9d1d2', width=.30, sides=12)
    for index, z in enumerate(rears, 1):
        for side in (-1, 1):
            kit.wheel(g, index, side, z, .95, radius, style='truck', paint='#c9d1d2', width=.27, sides=12, dual=True)
    g.socket('hitch', (0, .60, 3.93))
    return g


# -- tanker: cab over with an elliptical tank ------------------------------------------

def tanker(entry):
    g = Mesh(entry['id'])
    paint, silver, amber = '#1e7568', '#d3dde0', '#e9a425'
    front, rears = 2.95, (-2.62, -1.52)
    cab = slab([(4.04, .72), (4.13, 1.28), (4.00, 2.18), (3.70, 2.50), (3.20, 2.62), (2.55, 2.62), (2.28, 2.46),
                (2.28, .72)], 1.15, paint, .12, belt=1.50, lean=.085)
    cab = arched(cab, front)
    cab.paint(DARK, lambda c, n: n.y < -.9)
    face = lambda c, n: n.z > .6 and c.z > 3.7
    pane(cab, kit.rect(-.94, .94, 1.55, 2.14), 'Z', face, .02, .045)
    kit.panel(cab, kit.rect(-.72, .72, .98, 1.34), face, DARK, width=.035, depth=-.035, rim=CHROME, rim_material=1)
    for s in (-1, 1):
        cab_door(cab, s, 2.52, 3.72, .84, 2.34, [(3.74, 1.55), (3.62, 2.12), (2.68, 2.12), (2.68, 1.55)])
        for y0, y1 in ((1.26, 1.40), (1.12, 1.18)):
            cab.paint(amber, cab.region(kit.rect(2.2, 4.3, y0, y1), 'X', kit.flank(s, .7)))
    cab.into(g)
    for x in (-.45, -.15, .15, .45):
        box((x, 1.16, 4.09), (.07, .26, .04), CHROME, material=1).into(g)
    cab_front(g, 4.04, .76)
    fender(g, front, RADIUS, 1.02, 1.21)
    extrude([(3.86, 2.27), (4.16, 2.17), (4.18, 2.23), (3.86, 2.40)], -1.02, 1.02, amber).into(g)   # sun visor
    box((0, 2.66, 2.85), (.55, .09, .22), DARK, bevel=.025).into(g)
    for x in (-.19, .19):
        box((x, 2.70, 2.85), (.15, .09, .18), AMBER, material=3).into(g)
    for s in (-1, 1):
        kit.truck_mirror(g, s, 1.06, 1.80, 3.80, 1.40, height=.46)
        steps_and_handles(g, s, 3.74, y=.64, handle=(1.155, 1.42, 2.70))
    kit.wiper(g, cab, (-.62, 1.62), (-.08, 1.82), front=6)
    kit.wiper(g, cab, (.18, 1.62), (.72, 1.80), front=6)

    def ring(k, grow=0.0):
        return [(x, y) for x, y in ((cos(tau * (i + .5) / 16) * (1.13 * k + grow),
                                     1.92 + sin(tau * (i + .5) / 16) * (.77 * k + grow)) for i in range(16))]
    stations = [(-3.92, .50), (-3.82, .84), (-3.62, 1.0), (1.72, 1.0), (1.92, .84), (2.02, .50)]
    loft([z for z, _ in stations], [ring(k) for _, k in stations], silver, material=1).into(g)
    for z in (-3.30, -1.98, -.66, .66, 1.50):                 # hoops
        loft([z - .055, z + .055], [ring(1, .022), ring(1, .022)], '#8fa0a8', material=1, caps=False).into(g)
    for s in (-1, 1):                                        # livery band along the flank
        side_box(g, s, 1.13, 1.92, -.95, (.03, .24, 5.34), amber)
        side_box(g, s, 1.142, 2.075, -.95, (.014, .045, 5.34), paint)
    for z in (-3.0, -.95, 1.15):                             # saddles
        for s in (-1, 1):
            side_box(g, s, .50, 1.11, z, (.26, .40, .34), FRAME)
        box((0, 1.04, z), (1.4, .14, .36), FRAME).into(g)
    # catwalk, hatches, guard rail and rear ladder
    box((0, 2.705, -1.0), (.72, .045, 4.9), STEEL, material=1).into(g)
    for z in (-2.66, -.90, .90):
        lathe([(.23, -.04), (.23, .07), (.18, .10), (0, .11)], 8, CHROME, center=(0, 2.73, z), material=1).into(g)
        lathe([(.035, 0), (.035, .06), (0, .06)], 6, TAIL, center=(.11, 2.83, z)).into(g)
    for s in (-1, 1):
        tube([(s * .40, 2.70, 1.40), (s * .40, 2.98, 1.30), (s * .40, 2.98, -3.30), (s * .40, 2.70, -3.40)], .022,
             CHROME, sides=5, material=1).into(g)
        for z in (.2, -1.0, -2.2):
            tube([(s * .40, 2.70, z), (s * .40, 2.98, z)], .02, CHROME, sides=4, material=1).into(g)
    for x in (.42, .74):
        tube([(x, .92, -4.0), (x, 2.45, -3.95), (x * .7, 2.86, -3.56), (x * .55, 2.72, -3.3)], .028, STEEL,
             sides=5, material=1).into(g)
    for y in (1.12, 1.52, 1.92, 2.32):
        tube([(.42, y, -3.99), (.74, y, -3.99)], .02, STEEL, sides=4, material=1).into(g)
    box((-.55, 1.72, -3.935), (.56, .34, .03), '#e8801c').into(g)          # hazard plate, no lettering
    box((-.55, 1.72, -3.955), (.50, .025, .012), DARK).into(g)

    rails(g, 3.3, -3.90, y=.82)
    axle(g, front, drive=False)
    for z in rears:
        axle(g, z)
    for s in (-1, 1):                                        # hose trays with coiled delivery hoses
        side_box(g, s, 1.05, 1.03, .20, (.36, .05, 2.30), STEEL, 1)
        side_box(g, s, 1.215, 1.11, .20, (.035, .14, 2.27), STEEL, 1)
        for x, y in ((.97, 1.135), (1.15, 1.135), (1.06, 1.27)):
            tube([(s * x, y, -.95), (s * x, y, 1.30)], .068, '#2b2f33', sides=6).into(g)
            for z in (-.98, 1.33):
                lathe([(0, -.05), (.076, -.05), (.076, .05), (0, .05)], 6, amber, axis='Z', center=(s * x, y, z),
                      material=1).into(g)
        for z in (-.7, 1.05):
            side_box(g, s, .74, .94, z, (.48, .07, .08), FRAME)
    fuel_tank(g, -1, 1.55, .72, y=.70, radius=.28)
    box((.81, .66, 1.55), (.66, .48, .66), FRAME, bevel=.04).into(g)
    box((.81, .66, -.05), (.68, .48, 1.0), silver, bevel=.04, material=1).into(g)      # valve cabinet
    for z in (-.32, 0, .32):
        lathe([(.085, 0), (.085, .09), (.055, .11), (0, .11)], 8, TRIM, axis='X', center=(1.135, .64, z),
              material=1).into(g)
    mudflaps(g, -3.26)
    for z in rears:
        fender(g, z, RADIUS, .78, 1.22, FRAME, start=38, end=142)
    for z in rears:
        for s in (-1, 1):
            side_box(g, s, .62, 1.02, z, (.38, .09, .12), FRAME)
    tail_end(g, -4.02, y=.76)
    kit.exhaust(g, -.66, .56, 1.0, -3.4, .065, STEEL)

    running_gear(g, front, rears)
    kit.people_sockets(g, .55, 1.40, 3.1)
    g.socket('exhaust', (-.66, .56, -3.4))
    return g


# -- tipper: construction truck with a dump body ---------------------------------------

def tipper(entry):
    g = Mesh(entry['id'])
    paint, dark_paint, inside = '#eeae1c', '#c4860f', '#6c6259'
    front, rears = 2.45, (-2.20, -1.10)
    cab = slab([(3.38, .80), (3.42, 1.42), (3.34, 2.30), (3.18, 2.44), (1.86, 2.44), (1.74, 2.32), (1.74, .80)],
               1.13, paint, .08, belt=1.55, lean=.055)
    cab = arched(cab, front)
    cab.paint(DARK, lambda c, n: n.y < -.9)
    face = lambda c, n: n.z > .7 and c.z > 3.1
    for x0, x1 in ((.035, .97), (-.97, -.035)):
        pane(cab, kit.rect(x0, x1, 1.62, 2.22), 'Z', face, .02, .04)
    kit.panel(cab, kit.rect(-.64, .64, 1.02, 1.44), face, DARK, width=.035, depth=-.035)
    for s in (-1, 1):
        cab_door(cab, s, 1.98, 3.16, .92, 2.32, kit.rect(2.14, 3.08, 1.62, 2.18))
    cab.into(g)
    for y in (1.10, 1.22, 1.34):
        box((0, y, 3.375), (1.10, .045, .045), STEEL, material=1).into(g)
    cab_front(g, 3.38, .80, paint='#30383d')
    for s in (-1, 1):                                        # warning stripes on the bumper ends
        for i in range(3):
            x = s * (1.02 + i * .065)
            extrude([(x - .03, .66), (x + .005, .66), (x + .045, .94), (x + .01, .94)], 3.505, 3.518, paint, axis='Z').into(g)
    fender(g, front, RADIUS, 1.02, 1.22)
    for s in (-1, 1):
        kit.truck_mirror(g, s, 1.04, 1.86, 3.22, 1.40, height=.44)
        steps_and_handles(g, s, 3.20, y=.66, handle=(1.135, 1.48, 2.12))
        tube([(s * .72, 2.44, 3.0), (s * .72, 2.54, 3.0)], .03, DARK, sides=5).into(g)
        lathe([(.09, 0), (.08, .09), (0, .11)], 8, AMBER, center=(s * .72, 2.52, 3.0), material=3).into(g)
    kit.wiper(g, cab, (-.66, 1.68), (-.14, 1.92), front=5)
    kit.wiper(g, cab, (.18, 1.68), (.72, 1.90), front=5)

    rails(g, 2.9, -3.22, y=.84)
    axle(g, front, frame=.84, drive=False)
    for z in rears:
        axle(g, z, frame=.84)
    box((0, 1.02, .95), (1.1, .16, .5), FRAME).into(g)
    lathe([(.16, -.16), (.16, .28), (.11, .30), (0, .30)], 10, FRAME, center=(0, 1.04, .95)).into(g)
    fuel_tank(g, -1, .65, .95, y=.74, radius=.30)
    box((.81, .71, .30), (.68, .46, .60), FRAME, bevel=.04).into(g)
    # stack up the back of the cab
    tube([(-.80, .66, 1.30), (-.92, .90, 1.56), (-.92, 2.42, 1.56), (-.92, 2.52, 1.46)], .09, STEEL, sides=10,
         material=1).into(g)
    side_box(g, -1, .92, 1.6, 1.66, (.08, .10, .14), FRAME)
    mudflaps(g, -2.84)
    for s in (-1, 1):
        side_box(g, s, .46, .72, -3.14, (.18, .24, .22), FRAME)
    tail_end(g, -3.24, y=.62, lamp_x=.80, guard=False)

    g.moving_part('bed', (0, .83, -3.15), 'tip', (1, 0, 0))
    for s in (-1, 1):
        box((s * .46, 1.07, -1.18), (.14, .16, 4.0), FRAME).into(g)
    box((0, 1.19, -1.09), (2.30, .10, 4.36), dark_paint).into(g)
    box((0, 1.245, -1.09), (2.12, .022, 4.20), inside, material=1).into(g)
    for s in (-1, 1):
        wall = extrude([(1.09, 1.20), (1.09, 2.20), (-3.20, 2.02), (-3.27, 1.20)], *sorted((s * 1.08, s * 1.20)),
                       paint, bevel=.025)
        wall.into(g)
        tube([(s * 1.14, 2.23, 1.10), (s * 1.14, 2.05, -3.20)], .06, dark_paint, sides=6).into(g)
        for z in (.72, -.16, -1.04, -1.92, -2.80):            # ribs
            top = 2.02 + .18 * (z + 3.2) / 4.3
            side_box(g, s, 1.215, (1.14 + top - .10) / 2, z, (.06, top - 1.24, .13), dark_paint)
        side_box(g, s, 1.19, 1.20, -1.09, (.07, .10, 4.30), FRAME)
    box((0, 1.74, 1.13), (2.38, 1.08, .11), paint, bevel=.025).into(g)
    # cab guard reaching over the roof
    extrude([(1.08, 2.22), (1.14, 2.50), (1.36, 2.60), (2.02, 2.60), (2.02, 2.53), (1.42, 2.52), (1.19, 2.22)],
            -1.06, 1.06, paint, bevel=.015).into(g)
    # heap of gravel
    widths = [(-2.80, .55, .02), (-2.25, .99, .28), (-1.45, 1.06, .52), (-.55, 1.06, .76), (.30, 1.02, .58),
              (.98, .80, .22)]
    heap = loft([z for z, _, _ in widths],
                [[(-w, 1.25), (-w * .72, 1.26 + h * .75), (-w * .28, 1.30 + h), (w * .2, 1.33 + h * .93),
                  (w * .68, 1.28 + h * .7), (w, 1.25)] for _, w, h in widths], '#999083')
    heap.jitter(.07, seed=4)
    heap.into(g)
    def surface(x, z):                                       # height of the heap under a stone
        for (z0, w0, h0), (z1, w1, h1) in zip(widths, widths[1:]):
            if z0 <= z <= z1:
                t = (z - z0) / (z1 - z0)
                w, h = w0 + (w1 - w0) * t, h0 + (h1 - h0) * t
                return 1.25 + (.05 + h) * max(0, 1 - (abs(x) / w) ** 2) ** .8
        return 1.25
    for i in range(22):                                      # loose chippings in two tones
        z = -2.55 + (i * 1.37) % 3.3
        x = ((i * .618) % 1 - .5) * 1.45
        r = .055 + .03 * ((i * 7) % 5) / 4
        rock = lathe([(0, -r * .6), (r, 0), (0, r * .75)], 4 + i % 2, '#c3bbac' if i % 3 else '#7d756a',
                     center=(x, surface(x, z) - r * .15, z))
        rock.jitter(r * .5, seed=i + 1)
        rock.into(g)

    g.moving_part('tailgate', (.0001, 1.19, -3.29), 'hinge', (1, 0, 0), 'bed')
    gate = box((0, 1.62, -3.30), (2.36, .84, .10), paint, bevel=.025)
    field = gate.region(kit.rect(-.98, .98, 1.33, 1.90), 'Z', lambda c, n: n.z < -.9)
    gate.inset(field, .03, depth=-.02, rim=dark_paint)
    gate.into(g)
    for x in (-.5, .5):
        box((x, 1.62, -3.345), (.11, .60, .05), dark_paint).into(g)
    for x in (-.9, .9):
        box((x, 1.24, -3.36), (.20, .12, .05), FRAME).into(g)
    g.part = 'body'

    running_gear(g, front, rears, paint='#e4e0d2')
    kit.people_sockets(g, .55, 1.45, 2.55)
    g.socket('exhaust', (-.92, 2.52, 1.46))
    return g


# -- fire engine: crew cab, locker body, turntable ladder ------------------------------

def shutter(body, z0, z1, y0, y1, side):
    """Roller shutter: sunk silver field with slat grooves and a lift bar."""
    field = body.region(kit.rect(z0, z1, y0, y1), 'X', side)
    body.inset(field, .035, depth=-.025, rim=TRIM, paint='#c3ccd0', material=1)
    y = y0 + .20
    while y < y1 - .10:
        groove = body.region(kit.rect(z0 + .04, z1 - .04, y, y + .022), 'X', side)
        body.paint('#76848c', groove)
        y += .37


def fire_engine(entry):
    g = Mesh(entry['id'])
    red, white, yellow = '#c4261f', '#ecebe4', '#e9c232'
    front, rears = 2.48, (-2.26, -1.14)
    cab = slab([(3.52, .66), (3.60, 1.30), (3.50, 2.24), (3.28, 2.46), (.80, 2.46), (.70, 2.36), (.70, .80),
                (1.6, .66)], 1.17, red, .10, belt=1.55, lean=.05)
    cab = arched(cab, front)
    cab.cut((0, 2.27, 0), (0, 1, 0), lambda c, n: abs(n.y) < .8)
    cab.paint(white, lambda c, n: c.y > 2.27 and n.z < .5)
    cab.paint(DARK, lambda c, n: n.y < -.9)
    face = lambda c, n: n.z > .6 and c.z > 3.2
    pane(cab, kit.rect(-1.02, 1.02, 1.54, 2.18), 'Z', face, .02, .04)
    kit.panel(cab, kit.rect(-.62, .62, 1.00, 1.34), face, DARK, width=.035, depth=-.035, rim=CHROME, rim_material=1)
    for s in (-1, 1):
        side = kit.flank(s, .7)
        cab_door(cab, s, 2.02, 3.26, .84, 2.20, [(3.30, 1.52), (3.22, 2.08), (2.18, 2.08), (2.18, 1.52)])
        cab_door(cab, s, .92, 1.90, .84, 2.20, kit.rect(1.04, 1.78, 1.52, 2.08))
        cab.paint(white, cab.region(kit.rect(.60, 3.70, 1.24, 1.42), 'X', side))
    cab.into(g)
    cab_front(g, 3.54, .72, paint=white)
    for y in (1.10, 1.24):
        box((0, y, 3.565), (1.04, .045, .06), STEEL, material=1).into(g)
    for i in range(7):
        x = -.66 + i * .22
        if abs(x) > .25:
            extrude([(x - .07, .58), (x + .02, .58), (x + .08, .86), (x - .01, .86)], 3.657, 3.672, red, axis='Z').into(g)
    fender(g, front, RADIUS, 1.05, 1.24, start=18, end=162)
    for s in (-1, 1):
        kit.truck_mirror(g, s, 1.10, 1.78, 3.30, 1.42, height=.44, paint=CHROME, drop=0, soft=0)
        steps_and_handles(g, s, 1.42, x=1.18, y=.66, handle=(1.175, 1.40, 2.20))
        side_box(g, s, 1.175, 1.40, 1.06, (.03, .05, .18), DARK)
    kit.wiper(g, cab, (-.68, 1.60), (-.10, 1.84), front=5)
    kit.wiper(g, cab, (.18, 1.60), (.78, 1.82), front=5)
    box((0, 2.49, 2.95), (1.90, .08, .32), DARK, bevel=.02).into(g)
    for s, colour in ((-1, TAIL), (1, BLUE)):
        side_box(g, s, .66, 2.58, 2.95, (.54, .13, .28), colour, 3)
        side_box(g, s, .24, 2.565, 2.95, (.20, .10, .24), colour, 3)
    body = box((0, 1.67, -1.42), (2.38, 1.30, 4.14), red, bevel=.06)
    body = kit.arches(body, rears, RADIUS, .66, clearance=.09, sides=12)
    for s in (-1, 1):
        side = kit.flank(s, .9)
        shutter(body, -.42, .50, 1.14, 2.14, side)
        shutter(body, -1.45, -.52, 1.55, 2.14, side)
        shutter(body, -2.62, -1.55, 1.55, 2.14, side)
        shutter(body, -3.38, -2.74, 1.14, 2.14, side)
    rear_face = lambda c, n: n.z < -.9 and c.z < -3.4
    field = body.region(kit.rect(-.92, .92, 1.16, 2.16), 'Z', rear_face)
    body.inset(field, .04, depth=-.03, rim=TRIM, paint='#aab5ba', material=1)
    body.into(g)
    box((0, 2.345, -1.42), (2.20, .06, 3.96), STEEL, material=1).into(g)
    for s in (-1, 1):
        side_box(g, s, 1.20, 1.07, -1.42, (.05, .08, 4.12), white)
        for z in (-3.0, -.9, .35):
            side_box(g, s, 1.195, 2.27, z, (.025, .07, .16), AMBER, 1)
        side_box(g, s, 1.14, 2.36, -3.40, (.14, .14, .18), BLUE, 3)
    # pump panel gauges and hose couplings on the left
    for y, z, r in ((1.36, -.78, .12), (1.36, -1.12, .12), (1.34, -1.40, .075)):
        lathe([(r, 0), (r, .035), (r * .8, .045), (0, .045)], 8, [CHROME, CHROME, white], axis='X',
              center=(1.19, y, z), material=[1, 1, 0]).into(g)
        box((1.24, y + r * .25, z), (.006, r * .8, .014), DARK).into(g)
    for z, colour in ((-.70, yellow), (-.98, BLUE), (-1.26, yellow)):
        lathe([(.09, 0), (.09, .09), (.06, .12), (0, .12)], 6, '#2c5f9e' if colour == BLUE else colour, axis='X',
              center=(1.19, 1.14, z), material=1).into(g)
    # hose reel on the tail
    for x in (-.42, .42):
        lathe([(0, -.025), (.36, -.025), (.36, .025), (0, .025)], 10, CHROME, axis='X', center=(x, 1.66, -3.68),
              material=1).into(g)
        box((x * 1.12, 1.66, -3.55), (.06, .12, .30), FRAME).into(g)
    lathe([(.14, -.42), (.27, -.40), (.29, 0), (.27, .40), (.14, .42)], 10, '#d8d3c4', axis='X',
          center=(0, 1.66, -3.68)).into(g)
    # turntable ladder lying forward over the cab
    lathe([(.56, 0), (.56, .09), (.44, .12), (0, .12)], 12, DARK, center=(0, 2.36, -2.45)).into(g)
    for s in (-1, 1):
        side_box(g, s, .40, 2.57, -2.45, (.12, .26, .46), white)
    for x, y, z0, z1 in ((.40, 2.62, -3.15, 1.35), (.30, 2.73, -1.80, 2.35)):
        for s in (-1, 1):
            box((s * x, y, (z0 + z1) / 2), (.065, .09, z1 - z0), CHROME, material=1).into(g)
            box((s * x, y + .15, (z0 + z1) / 2), (.035, .035, z1 - z0 - .10), CHROME, material=1).into(g)
            z = z0 + .10
            while z < z1:
                box((s * x, y + .075, z), (.028, .14, .028), CHROME, material=1).into(g)
                z += 1.9
        z = z0 + .14
        while z < z1 - .05:
            box((0, y, z), (x * 2, .035, .06), CHROME, material=1).into(g)
            z += .56
    for s in (-1, 1):
        side_box(g, s, .30, 2.55, 1.05, (.10, .28, .12), DARK)
    box((0, 2.73, 2.38), (.68, .12, .10), red).into(g)

    rails(g, 2.9, -3.40, y=.84)
    box((0, 1.0, -1.5), (1.0, .14, 3.9), FRAME).into(g)
    axle(g, front, frame=.84, drive=False)
    for z in rears:
        axle(g, z, frame=.84)
    fuel_tank(g, -1, -.02, .90, y=.74, radius=.28)
    box((.86, .76, -.02), (.62, .50, .96), red, bevel=.04).into(g)
    box((1.18, .84, -.02), (.02, .06, .40), CHROME, material=1).into(g)
    mudflaps(g, -2.92)
    box((0, .84, -3.60), (2.34, .12, .36), STEEL, bevel=.02, material=1).into(g)        # tail step
    for s in (-1, 1):
        side_box(g, s, .98, .98, -3.50, (.22, .24, .05), DARK)
        side_box(g, s, .98, 1.04, -3.53, (.15, .09, .02), TAIL, 3)
        side_box(g, s, .98, .94, -3.53, (.15, .07, .02), AMBER, 1)
    for i in range(7):
        x = -.99 + i * .33
        extrude([(x - .07, .785), (x + .02, .785), (x + .07, .895), (x - .02, .895)], -3.80, -3.785,
                yellow if i % 2 else red, axis='Z').into(g)
    kit.exhaust(g, -.66, .58, 1.0, -3.0, .065, STEEL)

    running_gear(g, front, rears, paint='#dfe6e8')
    kit.people_sockets(g, .55, 1.35, 2.5)
    g.socket('exhaust', (-.66, .58, -3.0))
    return g
