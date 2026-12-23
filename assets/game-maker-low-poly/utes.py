"""Working passenger vehicles: off-roader, pickup, police cruiser (MIT)."""
from math import cos, sin, pi, radians
from mathutils import Vector
from geometry import Mesh
from solids import box, extrude, lathe, tube
import autokit as kit
from autokit import TRIM, DARK, CHROME, LAMP, TAIL, AMBER, BLUE, PLATE, STEEL, RUBBER
from coupes import car_shell, sill, topside, nose_face, tail_face


def spare_wheel(g, at, radius, width, paint):
    """A carried wheel lying against the tail, face towards -Z."""
    for part in kit.wheel_parts(radius, width, 'offroad', 10, paint):
        part.rotate(pi / 2, 'Y').move(at).into(g)


# -- suv: upright expedition off-roader ------------------------------------------------

def suv(entry):
    g = Mesh(entry['id'])
    paint, cream, flare = '#5c7243', '#e8dfc4', '#232b2e'
    axles, radius = (1.40, -1.36), .41
    body = extrude([(2.10, .50), (2.19, .64), (2.17, 1.08), (2.04, 1.16), (1.04, 1.22), (.80, 1.81), (.68, 1.89),
                    (-2.04, 1.91), (-2.16, 1.81), (-2.19, .56), (-2.09, .47), (2.0, .47)],
                   -.90, .90, paint, axis='X', bevel=.05)
    body.cut((0, 1.22, 0), (0, 1, 0))
    body.verts = [Vector((v.x * (1 - .10 * max(0, v.y - 1.22) / .68), v.y, v.z)) for v in body.verts]
    body = kit.arches(body, axles, radius, .56, clearance=.09, sides=16)

    # pale roof above a gutter line
    body.cut((0, 1.775, 0), (0, 1, 0), lambda c, n: c.y > 1.5)
    body.paint(cream, lambda c, n: c.y > 1.775 and n.z < .3)
    body.paint(DARK, lambda c, n: n.y < -.9)

    for s in (-1, 1):
        side = kit.flank(s)
        for outline in ([(.90, 1.29), (.74, 1.71), (.0, 1.71), (.0, 1.29)],
                        kit.rect(-1.05, -.22, 1.29, 1.71),
                        kit.rect(-1.98, -1.20, 1.29, 1.71)):
            kit.window(body, body.region(outline, 'X', side), .02, .022)
        rear_door = body.region(kit.rect(-1.10, -.14, .56, 1.75), 'X', side)
        body.inset(rear_door, .007, rim=DARK)
    front = lambda c, n: n.z > .3 and c.z > .7 and c.y > 1.2
    for x0, x1 in ((.035, .72), (-.72, -.035)):
        kit.window(body, body.region(kit.rect(x0, x1, 1.29, 1.745), 'Z', front), .018, .025)
    back = lambda c, n: n.z < -.8 and c.z < -2.0
    kit.window(body, body.region(kit.rect(-.45, .45, 1.29, 1.70), 'Z', back), .02, .025)
    hatch = body.region(kit.rect(-.58, .58, .66, 1.77), 'Z', back)
    body.inset(hatch, .008, rim=DARK)
    hood = body.region([(-.66, 1.12), (.66, 1.12), (.66, 2.0), (-.66, 2.0)], 'Y', topside(1.05))
    body.inset(hood, .008, rim=DARK)

    nose = lambda c, n: n.z > .9 and c.z > 2.1
    kit.panel(body, kit.rect(-.42, .42, .72, 1.06), nose, DARK, width=.015, depth=-.035)
    for s in (-1, 1):
        kit.panel(body, kit.rect(*sorted((s * .46, s * .80)), .74, 1.05), nose, cream, width=.02, depth=-.012)
        box((s * .72, .93, -2.19), (.14, .26, .05), DARK, bevel=.012).into(g)
        box((s * .72, .985, -2.215), (.10, .10, .025), TAIL, material=3).into(g)
        box((s * .72, .865, -2.215), (.10, .08, .025), AMBER, material=1).into(g)

    doors = {s: kit.cut_door(body, s, .98, -.10, .56, 1.75, .48, slant=(1.22, .74)) for s in (-1, 1)}
    body.into(g)

    for x in (.63, -.63):
        kit.disc_lamp((x, .895, 2.19), .105).into(g)
        kit.disc_lamp((x * 1.02, .66, 2.19), .045, AMBER, bezel=DARK, depth=.04).into(g)
    for y in (.80, .89, .98):
        box((0, y, 2.158), (.74, .028, .022), STEEL, material=1).into(g)
    # steel bumper, winch drum and bull bar
    box((0, .535, 2.22), (1.90, .17, .17), flare, bevel=.035).into(g)
    lathe([(.075, -.2), (.075, .2)], 8, STEEL, axis='X', center=(0, .66, 2.24), material=1).into(g)
    for s in (-1, 1):
        box((s * .23, .65, 2.23), (.07, .17, .13), DARK).into(g)
        tube([(s * .50, .56, 2.30), (s * .50, 1.05, 2.34), (s * .40, 1.13, 2.33)], .036, DARK, sides=6).into(g)
    tube([(-.43, 1.13, 2.33), (.43, 1.13, 2.33)], .036, DARK, sides=6).into(g)
    tube([(-.50, .86, 2.34), (.50, .86, 2.34)], .028, DARK, sides=6).into(g)
    box((0, .545, -2.23), (1.90, .15, .15), flare, bevel=.03).into(g)
    box((0, .66, 2.315), (.34, .11, .02), PLATE).into(g)

    for z in axles:
        kit.pair_flare(g, .84, 1.03, z, radius + .01, radius + .085, .085, flare, start=8, end=172, steps=5)
    for s in (-1, 1):                                      # side step and sills
        box((s * .96, .46, .02), (.19, .07, 1.65), STEEL, material=1).into(g)
        for z in (-.55, .6):
            box((s * .86, .50, z), (.16, .05, .07), DARK).into(g)
        for y in (.80, 1.12):                              # exposed door hinges
            box((s * .905, y, .99), (.03, .05, .12), DARK).into(g)

    # snorkel up the right-hand A pillar
    tube([(-.88, .98, 1.30), (-.97, 1.08, 1.17), (-.96, 1.34, 1.04), (-.88, 1.80, .86), (-.87, 1.97, .84)],
         .055, DARK, sides=8).into(g)
    box((-.87, 1.99, .88), (.14, .12, .17), DARK, bevel=.025).into(g)

    # roof rack with jerry cans, a bedroll and a crate
    for s in (-1, 1):
        tube([(s * .74, 2.01, .42), (s * .74, 2.01, -1.90)], .025, DARK, sides=4).into(g)
        for z in (.30, -.75, -1.75):
            tube([(s * .74, 2.01, z), (s * .72, 1.885, z)], .022, DARK, sides=4).into(g)
    for z in (.42, -.20, -.95, -1.52, -1.90):
        tube([(-.74, 2.0, z), (.74, 2.0, z)], .02, DARK, sides=4).into(g)
    for x in (-.50, -.29):
        box((x, 2.10, -1.52), (.18, .16, .42), '#a5442c').into(g)
        box((x, 2.19, -1.38), (.05, .03, .09), DARK).into(g)
    lathe([(0, -.55), (.10, -.55), (.10, .55), (0, .55)], 9, '#b99a62', axis='X', center=(0, 2.11, -.95)).into(g)
    for x in (-.35, .35):
        lathe([(.106, -.03), (.106, .03)], 9, '#5a4632', axis='X', center=(x, 2.11, -.95)).into(g)
    box((.28, 2.11, -.20), (.66, .18, .52), '#8a6b40').into(g)
    for x in (.08, .48):
        box((x, 2.11, -.20), (.07, .192, .532), '#5a4632').into(g)

    spare_wheel(g, (.10, 1.02, -2.31), .39, .25, '#cfd6d6')
    for x in (-.80, -.64):                                # rear ladder
        tube([(x, .62, -2.27), (x, 1.86, -2.27), (x + .03, 1.99, -1.92)], .018, DARK, sides=5).into(g)
    for y in (.85, 1.20, 1.55):
        tube([(-.80, y, -2.27), (-.64, y, -2.27)], .016, DARK, sides=4).into(g)
    for y in (.70, 1.35):
        tube([(-.72, y, -2.17), (-.72, y, -2.27)], .016, DARK, sides=4).into(g)

    kit.seats(g, .42, .66, .18, paint='#a0703f', soft=0)
    kit.dashboard(g, 1.45, 1.16, .84, wheel_x=-.44)
    kit.exhaust(g, -.55, .43, -1.8, -2.30, .05, STEEL)

    for s in (-1, 1):
        kit.hang_door(g, s, doors[s], (s * .90, 1.0, .98), paint, handle=(1.14, .06), armrest=(1.04, .45),
                      handle_paint=DARK)
        kit.truck_mirror(g, s, .85, 1.42, .99, 1.05, height=.24, drop=0)
    g.part = 'body'
    kit.wheels(g, axles, .87, radius, style='offroad', paint='#d5d0bd', width=.29, sides=12)
    kit.squash(g, 1.22, .86)
    kit.people_sockets(g, .42, 1.20, .05)
    g.socket('exhaust', (-.55, .43, -2.30))
    return g


# -- pickup: single cab with a tipping bed ---------------------------------------------

def pickup(entry):
    g = Mesh(entry['id'])
    paint, cream = '#2f6690', '#e9e0c8'
    axles, radius = (1.70, -1.52), .41
    body = car_shell([
        (-.66, .52, .82, .90, .90, .90, 1.19, 1.20),
        (-.10, .50, .84, .93, .90, .90, 1.19, 1.20),
        (.96, .50, .84, .93, .90, .90, 1.20, 1.22),
        (1.20, .50, .85, .96, .93, .87, 1.17, 1.27),
        (2.28, .53, .85, .96, .92, .85, 1.13, 1.22),
        (2.46, .58, .80, .90, .87, .80, 1.05, 1.13),
    ], paint)
    body = kit.arches(body, (axles[0],), radius, .60, clearance=.09, sides=16)
    body.cut((0, .72, 0), (0, 1, 0), lambda c, n: c.y < .9 and abs(n.y) < .8)
    body.paint(cream, lambda c, n: c.y < .72 and abs(n.y) < .9 and abs(c.x) > .6)
    body.paint(DARK, lambda c, n: n.y < -.9)
    hood = body.region([(-.60, 1.14), (.60, 1.14), (.58, 2.34), (-.58, 2.34)], 'Y', topside(1.0))
    body.inset(hood, .008, rim=DARK)

    nose = nose_face(2.3)
    kit.panel(body, kit.rect(-.50, .50, .70, 1.07), nose, DARK, width=.04, depth=-.035, rim=CHROME, rim_material=1)
    kit.lamp(body, kit.rect(.57, .78, .87, 1.02), nose)
    kit.lamp(body, kit.rect(.57, .78, .78, .845), nose, AMBER)

    doors = {s: kit.cut_door(body, s, .92, -.14, .58, 1.40, .40) for s in (-1, 1)}
    body.into(g)

    glass = kit.greenhouse(
        base=[(.865, 1.16, .96), (.875, 1.165, -.10), (.86, 1.17, -.56)],
        top=[(.70, 1.76, .52), (.72, 1.81, .02), (.705, 1.78, -.52)],
        crown=[(.42, 1.80, .57), (.43, 1.865, .02), (.42, 1.82, -.56)],
        front=(0, 1.19, 1.10), rear=(0, 1.19, -.66))
    panes = {s: kit.door_pane(glass, 0, s, .30) for s in (-1, 1)}
    kit.glaze(glass, kit.FRONT, .055)
    kit.glaze(glass, kit.REAR, .09)
    kit.glaze(glass, kit.side_mark(1), .055, individual=True)
    kit.unmark(glass, paint)
    glass.paint(cream, lambda c, n: n.y > .8)
    glass.into(g)

    for x in (-.45, -.15, .15, .45):                      # amber cab marker lamps
        point = kit.put(glass, (x, 1.795, 3), (0, 0, -1))
        box((x, point.y, point.z), (.09, .045, .06), AMBER, material=1).into(g)
    for y in (.80, .89, .98):
        box((0, y, 2.435), (.90, .03, .025), CHROME, material=1).into(g)
    lathe([(.075, -.012), (.075, .012), (.045, .022), (0, .022)], 10, [CHROME, CHROME, paint], axis='Z',
          center=(0, .89, 2.458), material=[1, 1, 0]).into(g)
    box((0, .615, 2.48), (1.88, .19, .17), CHROME, bevel=.05, material=1).into(g)
    box((0, .50, 2.46), (1.2, .08, .10), TRIM, bevel=.02).into(g)
    for x in (-.55, .55):
        box((x, .615, 2.575), (.07, .11, .05), RUBBER, bevel=.012).into(g)

    kit.pair_flare(g, .88, 1.02, axles[0], radius + .01, radius + .085, .07, TRIM, start=6, end=174, steps=7)
    for s in (-1, 1):
        box((s * .92, .50, .10), (.20, .06, 1.50), STEEL, bevel=.02, material=1).into(g)
        for z in (-.45, .65):
            box((s * .82, .53, z), (.16, .05, .08), DARK).into(g)

    # ladder frame under the bed
    for s in (-1, 1):
        box((s * .46, .66, -1.55), (.09, .15, 1.95), DARK).into(g)
    for z in (-.80, -2.30):
        box((0, .73, z), (.95, .21, .10), DARK).into(g)
    box((0, .60, axles[1]), (1.5, .11, .11), TRIM).into(g)
    lathe([(0, -.14), (.14, -.1), (.14, .1), (0, .14)], 10, TRIM, axis='X', center=(0, .52, axles[1])).into(g)
    box((0, .59, -2.53), (1.70, .13, .16), CHROME, bevel=.04, material=1).into(g)
    for s in (-1, 1):
        box((s * .46, .63, -2.46), (.12, .11, .16), DARK).into(g)
    box((0, .59, -2.625), (.34, .12, .03), DARK).into(g)     # tow plate
    box((0, .555, -2.66), (.09, .06, .09), STEEL, material=1).into(g)
    kit.exhaust(g, -.66, .50, -1.95, -2.62, .055, STEEL)

    # the bed: tipping tub inside the body line
    g.moving_part('bed', (0, .83, -2.45), 'tip', (1, 0, 0))
    notch = [(axles[1] + (radius + .085) * cos(radians(a)), radius + .03 + (radius + .085) * sin(radians(a)))
             for a in (25, 50, 70, 90, 110, 130, 155)]
    profile = [(-.70, .60)] + notch + [(-2.54, .60), (-2.56, .68), (-2.56, 1.22), (-.70, 1.22)]
    for s in (-1, 1):
        wall = extrude(profile, .80, .935, paint, axis='X', bevel=.018)
        band = wall.region(kit.rect(-2.7, -.6, .60, .72), 'X', lambda c, n: n.x > .7)
        wall.paint(cream, band)
        if s < 0:
            wall = wall.mirrored()
        wall.into(g)
        box((s * .868, 1.235, -1.63), (.15, .045, 1.87), TRIM, bevel=.012).into(g)
        box((s * .868, 1.03, -2.565), (.085, .30, .035), TAIL, material=3).into(g)
        box((s * .868, .80, -2.565), (.085, .09, .035), AMBER, material=1).into(g)
    kit.pair_flare(g, .90, 1.02, axles[1], radius + .01, radius + .085, .07, TRIM, start=14, end=166, steps=7)
    box((0, .86, -1.62), (1.64, .07, 1.86), DARK).into(g)
    for x in (-.60, -.36, -.12, .12, .36, .60):              # ribbed floor liner
        box((x, .902, -1.63), (.10, .022, 1.70), TRIM).into(g)
    box((0, 1.04, -.72), (1.64, .36, .08), paint, bevel=.015).into(g)
    box((0, 1.228, -.72), (1.64, .045, .10), TRIM).into(g)
    # sports bar behind the cab
    tube([(-.82, 1.24, -.88), (-.74, 1.62, -.84), (-.60, 1.70, -.82), (.60, 1.70, -.82), (.74, 1.62, -.84),
          (.82, 1.24, -.88)], .045, DARK, sides=6).into(g)
    for s in (-1, 1):
        tube([(s * .74, 1.58, -.85), (s * .82, 1.24, -1.30)], .032, DARK, sides=5).into(g)
    # a spare and some cargo lying in the bed
    for part in kit.wheel_parts(.35, .22, 'steel', 10, '#cfd6d6'):
        part.rotate(pi / 2, 'Z').move((-.34, 1.02, -1.12)).into(g)
    box((.38, 1.05, -1.20), (.46, .28, .58), '#8a6b40', bevel=.025).into(g)
    for z in (-1.36, -1.04):
        box((.38, 1.05, z), (.475, .292, .06), '#5a4632').into(g)

    g.moving_part('tailgate', (.0001, .87, -2.52), 'hinge', (1, 0, 0), 'bed')
    gate = box((0, 1.055, -2.525), (1.592, .37, .075), paint, bevel=.015)
    plate = gate.region(kit.rect(-.66, .66, .93, 1.17), 'Z', lambda c, n: n.z < -.9)
    gate.inset(plate, .03, depth=-.015, rim=paint)
    gate.into(g)
    box((0, 1.19, -2.57), (.22, .045, .03), CHROME, material=1).into(g)
    box((0, 1.03, -2.552), (.36, .13, .022), PLATE).into(g)
    g.part = 'body'

    kit.seats(g, .42, .62, .10, soft=0)
    kit.dashboard(g, 1.5, 1.14, .80, wheel_x=-.44)
    for s in (-1, 1):
        kit.hang_door(g, s, doors[s], (s * .92, .90, .92), paint, panes[s], handle=(1.06, .02),
                      armrest=(.96, .30))
        kit.truck_mirror(g, s, .76, 1.36, .90, 1.08, height=.24, drop=0, paint=CHROME)
    g.part = 'body'
    kit.wheels(g, axles, .875, radius, style='alloy', paint='#cdd7da', width=.29, sides=12)
    kit.squash(g, 1.20, .90)
    kit.people_sockets(g, .42, 1.15, .0)
    g.socket('exhaust', (-.66, .50, -2.62))
    return g


# -- police: long interceptor saloon ---------------------------------------------------

def police(entry):
    g = Mesh(entry['id'])
    paint, white, gold = '#1d2d4c', '#ecece4', '#e0ad3a'
    axles, radius = (1.45, -1.40), .345
    body = car_shell([
        (-2.34, .47, .70, .78, .73, .74, .94, .955),
        (-2.27, .35, .83, .88, .78, .83, 1.015, 1.03),
        (-1.45, .27, .88, .93, .79, .84, 1.03, 1.04),
        (-.60, .27, .87, .92, .77, .83, .99, 1.0),
        (.95, .27, .87, .92, .76, .83, .965, .985),
        (1.50, .28, .88, .93, .75, .82, .94, .965),
        (2.22, .33, .86, .91, .73, .80, .90, .92),
        (2.32, .42, .76, .82, .69, .75, .85, .865),
    ], paint)
    body = kit.arches(body, axles, radius, .56)
    sill(body, .40)
    for s in (-1, 1):
        rear_door = body.region([(-.06, .43), (-.06, 1.10), (-1.12, 1.10), (-1.12, .86), (-.95, .74), (-.95, .43)],
                                'X', kit.flank(s))
        body.inset(rear_door, .007, rim=DARK, paint=white)
    hood = body.region([(-.66, 1.20), (.66, 1.20), (.60, 2.20), (-.60, 2.20)], 'Y', topside(.8))
    body.inset(hood, .007, rim=DARK)
    boot = body.region([(-.66, -2.24), (.66, -2.24), (.68, -1.66), (-.68, -1.66)], 'Y', topside(.8))
    body.inset(boot, .007, rim=DARK)

    nose, tail = nose_face(2.2), tail_face(-2.22)
    kit.panel(body, kit.rect(-.36, .36, .59, .76), nose, DARK, width=.02, depth=-.03, rim=CHROME, rim_material=1)
    kit.lamp(body, kit.rect(.41, .70, .63, .75), nose)
    kit.lamp(body, kit.rect(.34, .70, .76, .895), tail, TAIL)
    kit.panel(body, kit.rect(-.26, .26, .73, .87), tail, PLATE)

    doors = {s: kit.cut_door(body, s, .98, -.06, .43, 1.12, .30) for s in (-1, 1)}
    for s in (-1, 1):
        doors[s].paint(white)
    body.into(g)

    glass = kit.greenhouse(
        base=[(.79, .93, .99), (.805, .945, -.04), (.80, .96, -.96), (.775, .975, -1.34)],
        top=[(.635, 1.455, .42), (.66, 1.50, -.06), (.645, 1.48, -.86), (.61, 1.455, -1.02)],
        crown=[(.38, 1.495, .46), (.40, 1.55, -.06), (.39, 1.525, -.86), (.37, 1.50, -1.05)],
        front=(0, .965, 1.11), rear=(0, .995, -1.56))
    panes = {s: kit.door_pane(glass, 0, s, .26) for s in (-1, 1)}
    kit.glaze(glass, kit.FRONT, .05)
    kit.glaze(glass, kit.REAR, .06)
    for i in (1, 2):
        kit.glaze(glass, kit.side_mark(i), .045, individual=True)
    kit.unmark(glass, white)
    glass.into(g)

    for x in (.56, -.56):
        box((x, .555, 2.33), (.13, .05, .03), AMBER, material=1).into(g)
    # light bar: red on one side, blue on the other, clear lamp between
    for x in (-.45, .45):
        box((x, 1.545, -.10), (.09, .10, .14), DARK).into(g)
    box((0, 1.605, -.10), (1.24, .05, .34), DARK, bevel=.012).into(g)
    for s, colour in ((-1, TAIL), (1, BLUE)):
        box((s * .39, 1.68, -.10), (.44, .12, .28), colour, bevel=.045, material=3).into(g)
        box((s * .105, 1.67, -.10), (.11, .095, .24), colour, bevel=.02, material=3).into(g)
    box((0, 1.675, -.10), (.085, .11, .26), LAMP, bevel=.02, material=3).into(g)
    # push bar
    for s in (-1, 1):
        tube([(s * .36, .42, 2.30), (s * .36, .50, 2.45), (s * .36, .86, 2.45), (s * .30, .90, 2.38)], .036, DARK,
             sides=6).into(g)
        box((s * .36, .68, 2.49), (.075, .28, .05), RUBBER, bevel=.015).into(g)
        tube([(s * .36, .62, 2.44), (s * .72, .62, 2.36), (s * .78, .62, 2.24)], .026, DARK, sides=5).into(g)
    for y in (.56, .80):
        tube([(-.40, y, 2.45), (.40, y, 2.45)], .026, DARK, sides=6).into(g)
    for s in (1, -1):
        kit.bumper(g, body, s, .50, .06, TRIM, chrome=False, flat=.95)
    # spotlight on the left A pillar, two whip aerials, cage behind the front seats
    tube([(.80, .98, .96), (.88, 1.08, .93)], .022, DARK, sides=5).into(g)
    lathe([(0, -.07), (.065, -.04), (.075, .035), (.055, .05), (0, .05)], 10,
          [CHROME, CHROME, CHROME, LAMP], axis='Z', center=(.88, 1.11, .94), material=[1, 1, 1, 3]).into(g)
    for x in (-.45, .45):
        tube([(x, 1.02, -2.02), (x * 1.04, 1.40, -2.10), (x * 1.08, 1.74, -2.26)], [.016, .01, .005], DARK,
             sides=4).into(g)
    for x in (-.60, -.30, 0, .30, .60):
        box((x, 1.08, -.36), (.024, .36, .024), STEEL, material=1).into(g)
    box((0, .72, -.37), (1.62, .40, .05), TRIM).into(g)
    box((0, 1.25, -.36), (1.40, .03, .035), STEEL, material=1).into(g)

    kit.wiper(g, glass, (-.54, 1.01), (.02, 1.12))
    kit.wiper(g, glass, (.10, 1.01), (.56, 1.10))
    kit.seats(g, .46, .43, .16, paint='#3a4247')
    kit.seats(g, .46, .46, -.82, paint='#3a4247', back=.46, headrest=False)
    kit.dashboard(g, 1.35, .90, .82, wheel_x=-.48)
    kit.exhaust(g, -.52, .32, -1.95, -2.39, .05)

    for s in (-1, 1):
        skin = doors[s]
        point, _ = skin.hit((s * 3, .74, .30), (-s, 0, 0))
        shield = [(.30 + u, .74 + v) for u, v in ((0, -.16), (.13, -.07), (.14, .10), (0, .14), (-.14, .10),
                                                  (-.13, -.07))]
        badge = extrude(shield, -.012, .012, gold, axis='X', material=1).move((point.x + s * .002, 0, 0))
        star = lathe([(0, -.016), (.055, -.016), (.055, .016), (0, .016)], 6, paint, axis='X',
                     center=(point.x + s * .006, .745, .30))
        kit.hang_door(g, s, skin, (s * .90, .72, .97), white, panes[s], handle=(.90, .10), armrest=(.74, .45),
                      handle_paint=DARK)
        badge.into(g)
        star.into(g)
        kit.car_mirror(g, .80, 1.0, .82, s, paint)
    g.part = 'body'
    kit.wheels(g, axles, .80, radius, style='police', paint='#252d33', width=.23, sides=14)
    kit.people_sockets(g, .46, .92, .0)
    g.socket('exhaust', (-.52, .32, -2.39))
    return g
