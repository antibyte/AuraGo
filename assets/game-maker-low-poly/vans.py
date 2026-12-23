"""Tall bodies: panel van, split-screen minibus, city bus, box ambulance (MIT)."""
from math import cos, sin, pi, radians
from mathutils import Vector
from geometry import Mesh
from solids import box, extrude, lathe, tube, loft
import autokit as kit
from autokit import TRIM, DARK, CHROME, LAMP, TAIL, AMBER, BLUE, PLATE, STEEL, RUBBER, GLASS

WHITE = '#ecece5'


def slab(outline, half, paint, bevel, belt=None, lean=0.0):
    """Body from its side profile (z, y); above ``belt`` the walls lean in by ``lean`` per metre."""
    body = extrude(outline, -half, half, paint, axis='X', bevel=bevel)
    if belt is not None:
        body.cut((0, belt, 0), (0, 1, 0))
        body.verts = [Vector((v.x * (1 - lean * max(0, v.y - belt)), v.y, v.z)) for v in body.verts]
    return body


def seam(body, outline, axis, where, width=.007):
    """Shut line around a region."""
    body.inset(body.region(outline, axis, where), width, rim=DARK)


def pane(body, outline, axis, where, frame=.02, seal=.025):
    kit.window(body, body.region(outline, axis, where), frame, seal)


def side_box(g, s, x, y, z, size, paint, material=0, bevel=0):
    box((s * x, y, z), size, paint, material=material, bevel=bevel).into(g)


# -- van: panel van with short nose and sliding door ------------------------------------

def van(entry):
    g = Mesh(entry['id'])
    paint, stripe = '#64489a', '#f2b134'
    axles, radius = (1.72, -1.52), .37
    body = slab([(2.56, .48), (2.67, .62), (2.64, .98), (2.44, 1.13), (1.90, 1.29), (1.20, 2.13), (.92, 2.31),
                 (-2.50, 2.33), (-2.61, 2.23), (-2.63, .54), (-2.53, .46)], .98, paint, .09, belt=1.30, lean=.085)
    body = kit.arches(body, axles, radius, .60, sides=14)
    body.cut((0, .66, 0), (0, 1, 0), lambda c, n: c.y < 1.0 and abs(n.y) < .8)
    body.paint(TRIM, lambda c, n: c.y < .66 and abs(n.y) < .93 and abs(c.x) > .6)
    body.paint(DARK, lambda c, n: n.y < -.9)

    for s in (-1, 1):
        side = kit.flank(s)
        band = body.region([(-2.70, .86), (.55, .86), (1.20, 1.16), (-2.70, 1.16)], 'X', side)
        body.paint(stripe, band)
        pane(body, [(1.72, 1.39), (1.22, 2.02), (.82, 2.02), (.82, 1.39)], 'X', side, .015, .03)
        seam(body, [(1.90, .70), (1.90, 1.34), (1.32, 2.10), (.74, 2.10), (.74, .70)], 'X', side)
    seam(body, kit.rect(-.66, .60, .66, 2.14), 'X', kit.flank(-1))
    front = lambda c, n: n.z > .4 and 1.0 < c.z and c.y > 1.3
    pane(body, [(-.84, 1.38), (.84, 1.38), (.78, 2.05), (-.78, 2.05)], 'Z', front, .02, .035)
    back = lambda c, n: n.z < -.8 and c.z < -2.45
    for x0, x1 in ((.0, .84), (-.84, .0)):
        seam(body, kit.rect(x0, x1, .66, 2.14), 'Z', back)
    for x0, x1 in ((.10, .72), (-.72, -.10)):
        pane(body, kit.rect(x0, x1, 1.52, 1.96), 'Z', back, .015, .03)

    nose = lambda c, n: n.z > .75 and c.z > 2.3
    kit.panel(body, [(-.46, .72), (.46, .72), (.52, .98), (-.52, .98)], nose, DARK, width=.02, depth=-.035)
    kit.lamp(body, [(.57, .80), (.85, .80), (.85, .97), (.62, .97)], nose)
    body.into(g)

    for y in (.79, .87):
        box((0, y, 2.63), (.82, .03, .035), CHROME, material=1).into(g)
    box((0, .575, 2.66), (1.96, .24, .17), TRIM, bevel=.05).into(g)
    box((0, .575, -2.63), (1.96, .2, .17), TRIM, bevel=.05).into(g)
    box((0, .43, -2.66), (1.1, .07, .2), STEEL, material=1).into(g)          # loading step
    box((0, .585, 2.75), (.38, .11, .02), PLATE).into(g)
    box((0, .97, -2.632), (.38, .13, .02), PLATE).into(g)
    for s in (-1, 1):
        side_box(g, s, .66, .555, 2.745, (.2, .07, .02), DARK)
        side_box(g, s, .86, 1.35, -2.615, (.12, .52, .045), DARK)
        side_box(g, s, .86, 1.43, -2.642, (.09, .30, .022), TAIL, 3)
        side_box(g, s, .86, 1.18, -2.642, (.09, .14, .022), AMBER, 1)
        for y in (.9, 1.9):                                               # rear door hinges
            side_box(g, s, .80, y, -2.64, (.14, .06, .04), DARK)
        side_box(g, s, .998, 1.22, .86, (.03, .045, .17), DARK)          # cab handle
        side_box(g, s, .98, .76, -.20, (.04, .07, .72), TRIM)     # rubbing strips
    box((-.06, 1.35, -2.645), (.06, .24, .03), DARK).into(g)
    # sliding door: handle, upper track and runner
    side_box(g, -1, .998, 1.22, .42, (.035, .045, .17), DARK)
    side_box(g, -1, .985, 1.27, -1.44, (.035, .055, 1.55), DARK)
    side_box(g, -1, .995, 1.27, -.74, (.055, .085, .12), STEEL, 1)
    # roof: ladder rack with two conduit tubes
    for z in (.45, -.80, -2.05):
        box((0, 2.43, z), (1.78, .05, .09), STEEL, material=1).into(g)
        for s in (-1, 1):
            side_box(g, s, .80, 2.37, z, (.07, .10, .07), DARK)
    for x, colour in ((-.55, '#d8d5c8'), (-.32, '#d8d5c8')):
        lathe([(0, -1.6), (.085, -1.6), (.085, 1.6), (0, 1.6)], 8, colour, axis='Z', center=(x, 2.535, -.80)).into(g)
        for z in (-2.42, .82):
            lathe([(.095, -.04), (.095, .04)], 8, TRIM, axis='Z', center=(x, 2.535, z)).into(g)
    for s in (-1, 1):                                                     # ladder
        tube([(.30 + s * .2, 2.48, -2.20), (.30 + s * .2, 2.48, .60)], .026, stripe, sides=4).into(g)
    for i in range(7):
        box((.30, 2.48, -2.0 + i * .42), (.40, .025, .045), stripe).into(g)

    for s in (-1, 1):
        kit.truck_mirror(g, s, .93, 1.50, 1.66, 1.17, height=.34, drop=0)
    kit.wiper(g, body, (-.55, 1.45), (.02, 1.62))
    kit.wiper(g, body, (.14, 1.45), (.66, 1.60))
    kit.exhaust(g, -.62, .40, -2.0, -2.66, .05, STEEL)
    g.part = 'body'
    kit.wheels(g, axles, .87, radius, style='steel', paint='#cdd5d8', width=.26, sides=14)
    kit.people_sockets(g, .45, 1.15, 1.0)
    g.socket('exhaust', (-.62, .40, -2.66))
    return g


# -- minibus: rounded two-tone split screen --------------------------------------------

def plan(half, front, back, corner):
    """Plan view ring of a rounded bus with a slightly V-shaped face."""
    return [(0, front + .06), (half - corner, front), (half, front - corner), (half, back + corner),
            (half - corner, back), (0, back - .02), (corner - half, back), (-half, back + corner),
            (-half, front - corner), (corner - half, front)]


def minibus(entry):
    g = Mesh(entry['id'])
    paint, cream = '#b64455', '#f0e6c8'
    axles, radius = (1.82, -1.74), .38
    levels = [(.42, .93, 2.55, -2.56, .22), (.56, 1.02, 2.68, -2.68, .26), (1.22, 1.03, 2.70, -2.70, .28),
              (1.38, 1.02, 2.68, -2.69, .28), (2.02, .965, 2.55, -2.62, .28), (2.21, .87, 2.38, -2.50, .28),
              (2.31, .64, 2.10, -2.28, .24)]
    body = loft([row[0] for row in levels], [plan(*row[1:]) for row in levels],
                [paint, paint, paint, cream, cream, cream], axis='Y')
    body = kit.arches(body, axles, radius, .62, sides=14)
    body.paint(DARK, lambda c, n: n.y < -.9)
    face = lambda c, n: n.z > .7 and c.z > 2.4
    vee = body.region([(-1.0, 1.40), (-.12, .74), (.12, .74), (1.0, 1.40)], 'Z', face)
    body.paint(cream, vee)
    for x0, x1 in ((.055, .76), (-.76, -.055)):
        pane(body, kit.rect(x0, x1, 1.47, 1.96), 'Z', face, .012, .035)

    for s in (-1, 1):
        side = kit.flank(s)
        for z0, z1 in ((1.30, 2.22), (.38, 1.14), (-.54, .22), (-1.46, -.70), (-2.30, -1.62)):
            pane(body, kit.rect(z0, z1, 1.47, 1.94), 'X', side, .012, .035)
        seam(body, kit.rect(1.22, 2.30, .62, 2.03), 'X', side)
        for y in (.99, 1.07, 1.15):                  # engine air slots
            slot = body.region(kit.rect(-2.30, -1.98, y, y + .035), 'X', side)
            body.paint(DARK, slot)
    for z0, z1 in ((.30, 1.22), (-.62, .30)):        # double side doors
        seam(body, kit.rect(z0, z1, .62, 2.03), 'X', kit.flank(-1))
    back = lambda c, n: n.z < -.8 and c.z < -2.45
    pane(body, kit.rect(-.64, .64, 1.52, 1.93), 'Z', back, .015, .035)
    seam(body, kit.rect(-.62, .62, .66, 1.26), 'Z', back)
    body.into(g)

    for x in (.62, -.62):
        kit.disc_lamp((x, 1.00, 2.735), .135, sides=10).into(g)
        kit.disc_lamp((x * 1.2, .72, 2.70), .055, AMBER, depth=.06).into(g)
    lathe([(.14, -.03), (.14, .012), (.11, .022), (.085, .008), (0, .022)], 12, [CHROME, CHROME, CHROME, paint],
          axis='Z', center=(0, 1.16, 2.755), material=[1, 1, 1, 0]).into(g)
    for s in (1, -1):
        kit.bumper(g, body, s, .60, .082, cream, chrome=False, reach=1.9, sides=6)
        side_box(g, s, .78, .98, -2.715, (.15, .24, .035), DARK)
        side_box(g, s, .78, 1.02, -2.737, (.10, .11, .02), TAIL, 3)
        side_box(g, s, .78, .92, -2.737, (.10, .07, .02), AMBER, 1)
    box((0, .60, 2.80), (.40, .12, .03), PLATE).into(g)
    box((0, .93, -2.725), (.40, .12, .025), PLATE).into(g)
    box((0, 1.20, -2.735), (.18, .045, .04), CHROME, material=1).into(g)
    for s in (-1, 1):
        side_box(g, s, 1.035, 1.26, 1.36, (.035, .045, .16), CHROME, 1)
        tube([(s * .95, 1.42, 2.38), (s * 1.16, 1.50, 2.50)], .022, CHROME, sides=5, material=1).into(g)
        head = lathe([(0, -.05), (.10, -.035), (.11, .025), (.09, .03), (0, .03)], 10,
                     [CHROME, CHROME, CHROME, GLASS], axis='Z', center=(s * 1.19, 1.53, 2.50),
                     material=[1, 1, 1, 2])
        head.scale((1, 1, -1), about=(0, 0, 2.50)).into(g)
        side_box(g, s, 1.028, 1.30, -.30, (.012, .028, 4.4), CHROME, 1)
    side_box(g, -1, 1.035, 1.26, .22, (.035, .045, .14), CHROME, 1)
    side_box(g, -1, 1.035, 1.26, .38, (.035, .045, .14), CHROME, 1)

    # roof rack piled with holiday luggage and a surfboard
    for s in (-1, 1):
        tube([(s * .66, 2.43, 1.45), (s * .66, 2.43, -1.75)], .025, CHROME, sides=5, material=1).into(g)
        for z in (1.40, -.15, -1.70):
            tube([(s * .66, 2.43, z), (s * .62, 2.27, z)], .02, CHROME, sides=4, material=1).into(g)
    for z in (1.45, .55, -.35, -.85, -1.45, -1.75):
        tube([(-.66, 2.42, z), (.66, 2.42, z)], .022, CHROME, sides=4, material=1).into(g)
    for x, z, size, colour in ((-.28, -.85, (.66, .24, .62), '#9a6a3a'), (.34, -1.45, (.5, .2, .5), '#3f7a6d'),
                               (-.24, -.83, (.50, .14, .46), '#d9a441')):
        top = 2.55 if size[1] > .15 else 2.73
        box((x, top, z), size, colour, bevel=.035).into(g)
        for dz in (-.14, .14):
            box((x, top, z + dz), (size[0] + .012, size[1] + .012, .05), '#4a3526').into(g)
    board = loft([-1.0, -.6, .3, 1.1, 1.5],
                 [kit.oval(.28, 2.475, w, h, 8) for w, h in ((.03, .012), (.2, .03), (.27, .035), (.17, .03),
                                                            (.02, .012))], '#f2efe2')
    board.paint('#2f9aa6', lambda c, n: abs(c.x - .28) < .09 and n.y > .5)
    board.into(g)

    kit.wiper(g, body, (-.60, 1.50), (-.12, 1.68))
    kit.wiper(g, body, (.12, 1.50), (.60, 1.68))
    kit.exhaust(g, -.55, .40, -2.2, -2.74, .05)
    kit.wheels(g, axles, .87, radius, style='hubcap', paint=cream, width=.24, sides=14)
    kit.squash(g, 2.40, .55)
    kit.people_sockets(g, .45, 1.20, 1.6)
    g.socket('exhaust', (-.55, .40, -2.74))
    return g


# -- bus: low-floor city bus -----------------------------------------------------------

def bus(entry):
    g = Mesh(entry['id'])
    paint, white = '#2c9460', '#e9ebe2'
    axles, radius = (2.92, -2.62), .50
    body = slab([(4.60, .40), (4.72, .56), (4.72, 1.20), (4.62, 2.42), (4.45, 2.62), (4.20, 2.68),
                 (-4.52, 2.68), (-4.69, 2.52), (-4.72, .56), (-4.58, .38)], 1.24, paint, .11)
    body = kit.arches(body, axles, radius, .68, clearance=.085, sides=14)
    for y in (.62, 2.40):
        body.cut((0, y, 0), (0, 1, 0), lambda c, n: abs(n.y) < .8)
    body.paint(TRIM, lambda c, n: c.y < .62 and abs(n.y) < .93 and abs(c.x) > .8)
    body.paint(white, lambda c, n: c.y > 2.40 and abs(c.z) < 4.8)
    body.paint(DARK, lambda c, n: n.y < -.9)

    doors = ((3.42, 4.46), (-.62, .62))
    for s in (-1, 1):
        side = kit.flank(s, .9)
        windows = [(2.22, 3.30), (1.04, 2.12), (-.14, .94), (-1.32, -.24), (-2.50, -1.42), (-3.68, -2.60),
                   (-4.50, -3.78)]
        if s > 0:
            windows.append((3.40, 4.44))
        else:
            windows = [w for w in windows if w != (-.14, .94)]
            windows.append((.72, .98))
        for z0, z1 in windows:
            pane(body, kit.rect(z0, z1, 1.34, 2.27), 'X', side, .012, .03)
        band = body.region(kit.rect(-4.75, 3.30 if s < 0 else 4.75, 1.14, 1.23), 'X', side)
        body.paint(white, band)
    for z0, z1 in doors:                                  # glazed double doors, kerb side
        side = kit.flank(-1, .9)
        seam(body, kit.rect(z0, z1, .52, 2.34), 'X', side, .03)
        middle = (z0 + z1) / 2
        for a, b in ((z0 + .08, middle - .025), (middle + .025, z1 - .08)):
            pane(body, kit.rect(a, b, .72, 2.26), 'X', side, .025, .03)
    face = lambda c, n: n.z > .85 and c.z > 4.4
    pane(body, kit.rect(-1.08, 1.08, 1.02, 2.20), 'Z', face, .025, .04)
    kit.panel(body, kit.rect(-.86, .86, 2.27, 2.53), lambda c, n: n.z > .6 and c.z > 4.3, DARK, width=.03,
              depth=-.02, rim=TRIM)
    back = lambda c, n: n.z < -.8 and c.z < -4.5
    pane(body, kit.rect(-.96, .96, 1.62, 2.26), 'Z', back, .02, .04)
    kit.panel(body, kit.rect(-.92, .92, .82, 1.42), back, DARK, width=.035, depth=-.035)
    kit.lamp(body, kit.rect(.72, 1.06, .76, .92), face)
    body.into(g)

    for x, w in ((-.56, .20), (-.30, .10), (-.02, .26), (.28, .12), (.52, .18)):
        box((x, 2.40, 4.615), (w, .09, .03), LAMP, material=3).into(g)   # route display, no lettering
    for y in (.93, 1.05, 1.17, 1.29):
        box((0, y, -4.69), (1.70, .045, .03), STEEL, material=1).into(g)
    for z, depth in ((4.73, .14), (-4.73, .14)):
        box((0, .56, z), (2.40, .22, depth), TRIM, bevel=.045).into(g)
    box((0, .58, 4.805), (.44, .12, .02), PLATE).into(g)
    box((0, 1.52, -4.73), (.44, .12, .02), PLATE).into(g)
    for s in (-1, 1):
        side_box(g, s, .90, .93, -4.715, (.20, .38, .04), DARK)
        side_box(g, s, .90, 1.02, -4.74, (.13, .14, .02), TAIL, 3)
        side_box(g, s, .90, .84, -4.74, (.13, .12, .02), AMBER, 1)
        side_box(g, s, .62, .76, 4.72, (.12, .10, .04), AMBER, 1)
        side_box(g, s, .90, 2.55, -4.66, (.14, .07, .06), TAIL, 3)
        for z in (-3.6, -1.6, 1.4):
            side_box(g, s, 1.243, .78, z, (.025, .07, .13), AMBER, 1)
        for z in (-3.72, -1.48, .0, 1.62):               # skirt flap seams
            side_box(g, s, 1.245, .52, z, (.014, .19, .02), DARK)
        kit.truck_mirror(g, s, 1.12, 2.06, 4.52, 1.42, height=.40, drop=.2)
    box((0, 1.02, 4.73), (.26, .05, .02), CHROME, material=1).into(g)
    # roof equipment: two air-conditioning pods, gas tank housing and hatches
    for z, length in ((1.9, 1.7), (-2.6, 2.4)):
        box((0, 2.73, z), (1.70, .14, length), white, bevel=.05).into(g)
        for i in range(int(length / .28) - 1):
            box((0, 2.80, z - length / 2 + .34 + i * .28), (1.25, .025, .09), DARK).into(g)
    for z in (.2, 3.4):
        box((0, 2.69, z), (.7, .06, .7), STEEL, bevel=.02, material=1).into(g)

    kit.wiper(g, body, (-.75, 1.08), (-.20, 1.55), front=6)
    kit.wiper(g, body, (.20, 1.08), (.75, 1.55), front=6)
    box((0, 1.60, 4.655), (.035, 1.12, .03), DARK).into(g)          # split screen pillar
    kit.exhaust(g, -.90, .44, -4.0, -4.82, .07, STEEL)
    kit.wheels(g, axles[:1], 1.09, radius, style='truck', paint='#c9d1d2', width=.34, sides=14)
    for s in (-1, 1):
        kit.wheel(g, 1, s, axles[1], .97, radius, style='truck', paint='#c9d1d2', width=.27, sides=14, dual=True)
    kit.people_sockets(g, .62, 1.20, 3.7)
    g.socket('exhaust', (-.90, .44, -4.82))
    return g


# -- ambulance: cab and box body -------------------------------------------------------

def ambulance(entry):
    g = Mesh(entry['id'])
    red, yellow, emblem = '#c62f27', '#e2cf2d', '#2559b8'
    axles, radius = (1.82, -1.60), .40
    cab = slab([(2.74, .50), (2.86, .64), (2.83, 1.02), (2.64, 1.17), (2.04, 1.32), (1.48, 2.12), (1.24, 2.28),
                (.56, 2.30), (.56, .50)], .97, WHITE, .08, belt=1.32, lean=.08)
    cab = kit.arches(cab, axles[:1], radius, .60, sides=14)
    cab.paint(DARK, lambda c, n: n.y < -.9)
    for s in (-1, 1):
        side = kit.flank(s)
        band = cab.region(kit.rect(.40, 3.0, 1.00, 1.20), 'X', side)
        cab.paint(red, band)
        pane(cab, [(1.86, 1.40), (1.44, 2.02), (.86, 2.02), (.86, 1.40)], 'X', side, .015, .03)
        seam(cab, [(2.02, .72), (2.02, 1.36), (1.50, 2.10), (.76, 2.10), (.76, .72)], 'X', side)
    front = lambda c, n: n.z > .4 and 1.3 < c.z and c.y > 1.32
    pane(cab, [(-.82, 1.40), (.82, 1.40), (.76, 2.04), (-.76, 2.04)], 'Z', front, .02, .035)
    nose = lambda c, n: n.z > .75 and c.z > 2.5
    kit.panel(cab, [(-.44, .74), (.44, .74), (.50, 1.00), (-.50, 1.00)], nose, DARK, width=.02, depth=-.035)
    kit.lamp(cab, [(.55, .82), (.84, .82), (.84, .99), (.60, .99)], nose)
    cab.into(g)

    shell = slab([(.62, .66), (.62, 2.50), (.45, 2.62), (-2.72, 2.62), (-2.76, 2.56), (-2.76, .66)],
                 1.08, WHITE, .05)
    shell = kit.arches(shell, axles[1:], radius, .66, sides=14)
    shell.paint(DARK, lambda c, n: n.y < -.9)
    for s in (-1, 1):
        side = kit.flank(s, .8)
        for y0, y1, colour in ((1.00, 1.20, red), (1.24, 1.30, yellow)):
            shell.paint(colour, shell.region(kit.rect(-2.9, .80, y0, y1), 'X', side))
    side = kit.flank(-1, .8)
    seam(shell, kit.rect(-.58, .36, .72, 2.36), 'X', side, .012)
    pane(shell, kit.rect(-.42, .20, 1.60, 2.14), 'X', side, .02, .03)
    pane(shell, kit.rect(-2.30, -1.55, 1.82, 2.22), 'X', kit.flank(1, .8), .02, .03)

    back = lambda c, n: n.z < -.9 and c.z < -2.7
    opening = shell.region(kit.rect(-.90, .90, .80, 2.40), 'Z', back)
    shell.inset(opening, .008, rim=DARK)
    inner = shell.region(kit.rect(-.884, .884, .816, 2.392), 'Z', back)
    door = shell.take(inner)
    shell.open_into('Z', -.20, '#9fc3c4')
    shell.into(g)

    # blue cross on both sides of the box (the red cross is a protected emblem)
    cross = [(u * 1.0 - 1.12, v + 1.82) for u, v in ((-.11, .36), (.11, .36), (.11, .11), (.36, .11),
             (.36, -.11), (.11, -.11), (.11, -.36), (-.11, -.36), (-.11, -.11), (-.36, -.11), (-.36, .11),
             (-.11, .11))]
    for s in (-1, 1):
        extrude(cross, *sorted((s * 1.07, s * 1.094)), emblem, axis='X').into(g)
        side_box(g, s, 1.0, 2.62, -2.55, (.12, .11, .22), BLUE, 3, .025)
        side_box(g, s, 1.0, 2.62, .28, (.12, .11, .22), BLUE, 3, .025)
        side_box(g, s, 1.09, .74, -.90, (.05, .10, .62), STEEL, 1)            # locker step
        for z in (-2.45, .25):
            side_box(g, s, 1.085, 2.40, z, (.02, .07, .16), AMBER, 1)
        kit.truck_mirror(g, s, .93, 1.52, 1.82, 1.20, height=.34, drop=0)
        side_box(g, s, .985, 1.30, .98, (.03, .045, .17), DARK)
    side_box(g, -1, 1.09, 1.40, -.45, (.03, .20, .045), DARK)

    # interior: stretcher, bench and cabinet seen through the open rear door
    box((-.30, 1.16, -1.55), (.62, .10, 1.85), '#2f4a68', bevel=.025).into(g)
    box((-.30, 1.25, -.80), (.50, .10, .34), WHITE, bevel=.03).into(g)
    for z in (-2.30, -.85):
        for x in (-.55, -.05):
            box((x, .97, z), (.04, .34, .05), STEEL, material=1).into(g)
    for x in (-.60, .0):
        tube([(x, 1.16, -2.45), (x, 1.16, -.65)], .02, CHROME, sides=4, material=1).into(g)
    box((.66, 1.02, -1.45), (.45, .45, 1.9), '#c8ced0', bevel=.02).into(g)
    box((.66, 1.29, -1.45), (.42, .10, 1.8), '#2f4a68', bevel=.02).into(g)
    box((.55, 1.95, -.32), (.66, .55, .26), '#e4e7e4', bevel=.02).into(g)
    box((.55, 1.95, -.455), (.30, .09, .02), emblem).into(g)
    box((.55, 1.95, -.457), (.09, .30, .02), emblem).into(g)
    box((-.45, 1.90, -.24), (.45, .34, .08), '#202a30', bevel=.02).into(g)
    box((-.45, 1.91, -.285), (.30, .06, .014), LAMP, material=3).into(g)

    # front light bar and siren speaker
    box((0, 2.325, 1.02), (1.50, .07, .30), DARK, bevel=.015).into(g)
    for s, colour in ((-1, TAIL), (1, BLUE)):
        side_box(g, s, .48, 2.41, 1.02, (.50, .11, .26), colour, 3, .035)
        side_box(g, s, .12, 2.40, 1.02, (.16, .085, .22), colour, 3, .015)
    for x in (-.70, .70):
        box((x, 2.62, -2.70), (.22, .09, .10), TAIL, material=3).into(g)
    for y in (.79, .88):
        box((0, y, 2.82), (.80, .03, .035), CHROME, material=1).into(g)
    box((0, .59, 2.86), (1.96, .24, .17), TRIM, bevel=.05).into(g)
    box((0, .59, 2.95), (.40, .12, .02), PLATE).into(g)
    # rear step with warning chevrons and tail lamps
    box((0, .60, -2.83), (2.14, .18, .18), TRIM, bevel=.025).into(g)
    box((0, .48, -2.90), (1.30, .06, .22), STEEL, material=1).into(g)
    for i in range(6):
        x = -.80 + i * .32
        extrude([(x - .085, .53), (x + .015, .53), (x + .085, .67), (x - .015, .67)], -2.935, -2.915,
                yellow if i % 2 else red, axis='Z').into(g)
    for s in (-1, 1):
        side_box(g, s, .99, .96, -2.775, (.11, .30, .035), DARK)
        side_box(g, s, .99, 1.02, -2.80, (.08, .13, .02), TAIL, 3)
        side_box(g, s, .99, .89, -2.80, (.08, .09, .02), AMBER, 1)

    kit.wiper(g, cab, (-.55, 1.46), (.02, 1.63))
    kit.wiper(g, cab, (.14, 1.46), (.66, 1.62))
    box((0, .56, -.60), (.9, .26, 3.2), DARK).into(g)                 # chassis under the box
    kit.seats(g, .45, .70, 1.05, paint='#31454f', back=.5, soft=0)
    kit.exhaust(g, -.66, .42, -2.0, -2.84, .055, STEEL)

    g.moving_part('cargo_door', (.89, 1.0, -2.76), 'hinge', (0, 1, 0))
    door.thicken((0, 0, .06), paint='#c3d3d4', rim=WHITE).recalc().into(g)
    for s in (-1, 1):
        box((s * .42, 1.96, -2.768), (.52, .44, .022), GLASS, material=2).into(g)
    box((0, 1.10, -2.767), (1.74, .20, .016), red).into(g)
    box((0, 1.45, -2.769), (.44, .13, .02), emblem).into(g)
    box((0, 1.45, -2.771), (.13, .44, .02), emblem).into(g)
    box((-.68, 1.45, -2.785), (.05, .26, .05), CHROME, bevel=.012, material=1).into(g)
    g.part = 'body'

    kit.wheels(g, axles, .88, radius, style='steel', paint='#cdd5d8', width=.28, sides=14)
    kit.people_sockets(g, .45, 1.15, 1.1)
    g.socket('exhaust', (-.66, .42, -2.84))
    return g
