"""Small fast cars: compact hatchback, mid-engine coupe, rally hot hatch (MIT).

Each body has its own cross sections and greenhouse; shared parts come from
``autokit``.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, loft, mirrored_ring, around, array, tone
import autokit as kit
from autokit import TRIM, DARK, CHROME, LAMP, TAIL, AMBER, PLATE, LINER, GLASS, STEEL


def ring(yb, xs, xw, yc, xt, yt, yd, mid=None):
    """Right-hand car section: floor, sill, waist, shoulder crease, belt, deck."""
    mid = (yb + .09 + yc) / 2 if mid is None else mid
    return mirrored_ring([(0, yb), (xs - .1, yb), (xs, yb + .09), (xw, mid), (xw, yc), (xt, yt),
                          (xt - .16, yt + (yd - yt) * .7), (0, yd)])


def car_shell(table, paint):
    return loft([row[0] for row in table], [ring(*row[1:]) for row in table], paint)


def sill(body, y, paint=TRIM, side=.5):
    """Straight dark sill line cut into the body, and a dark floor."""
    body.cut((0, y, 0), (0, 1, 0), lambda c, n: c.y < y + .25 and abs(n.y) < .8)
    body.paint(paint, lambda c, n: c.y < y and abs(n.y) < .93 and abs(c.x) > side)
    body.paint(DARK, lambda c, n: n.y < -.9)


def topside(height):
    return lambda c, n: n.y > .6 and c.y > height


def nose_face(z):
    return lambda c, n: n.z > .8 and c.z > z


def tail_face(z):
    return lambda c, n: n.z < -.8 and c.z < z


def finish_doors(g, doors, panes, pivot_x, pivot_y, pivot_z, paint, handle, mirror, armrest, thickness=.055):
    for s in (-1, 1):
        kit.hang_door(g, s, doors[s], (s * pivot_x, pivot_y, pivot_z), paint, panes[s],
                      handle=handle, armrest=armrest, thickness=thickness)
        x, y, z = mirror
        kit.car_mirror(g, x, y, z, s, paint)
    g.part = 'body'


# -- compact: upright two-box hatchback ----------------------------------------------

def compact(entry):
    g = Mesh(entry['id'])
    paint, roof_paint = '#d8492c', '#eee3c8'
    axles, radius = (1.17, -1.08), .32
    body = car_shell([
        (-1.68, .44, .68, .74, .66, .72, .88, .895),
        (-1.62, .32, .78, .84, .73, .79, .945, .955),
        (-1.30, .26, .81, .87, .76, .80, .955, .97),
        (-.55, .25, .81, .85, .75, .79, .955, .97),
        (.78, .25, .81, .85, .74, .79, .935, .96),
        (1.22, .26, .82, .87, .73, .78, .89, .93),
        (1.68, .30, .80, .84, .70, .76, .835, .87),
        (1.78, .40, .72, .78, .66, .72, .79, .815),
    ], paint)
    body = kit.arches(body, axles, radius, .54)
    sill(body, .395)
    for s in (-1, 1):
        stripe = body.region(kit.rect(-.66, .70, .555, .635), 'X', kit.flank(s))
        body.paint(DARK, stripe)

    hood = body.region([(-.62, 1.02), (.62, 1.02), (.54, 1.70), (-.54, 1.70)], 'Y', topside(.7))
    body.inset(hood, .007, rim=DARK)
    flap = body.region(kit.rect(-1.52, -1.36, .80, .91), 'X', kit.flank(-1))
    body.inset(flap, .006, rim=DARK)

    # black grille band with round headlamps, the face of the original hot hatch
    kit.panel(body, kit.rect(-.68, .68, .545, .775), nose_face(1.69), DARK, width=.02, depth=-.02)
    hatch = body.region(kit.rect(-.55, .55, .45, .92), 'Z', tail_face(-1.62))
    body.inset(hatch, .008, rim=DARK)
    kit.lamp(body, kit.rect(.56, .72, .63, .85), tail_face(-1.62), TAIL)
    kit.lamp(body, kit.rect(.56, .72, .565, .625), tail_face(-1.62), AMBER)
    kit.panel(body, kit.rect(-.25, .25, .66, .78), tail_face(-1.62), PLATE)

    doors = {s: kit.cut_door(body, s, .78, -.16, .41, 1.08, .29) for s in (-1, 1)}
    body.into(g)

    glass = kit.greenhouse(
        base=[(.775, .895, .80), (.79, .92, -.14), (.79, .93, -1.02), (.775, .93, -1.36)],
        top=[(.645, 1.43, .34), (.665, 1.475, -.14), (.66, 1.475, -.94), (.63, 1.45, -1.40)],
        crown=[(.38, 1.47, .385), (.39, 1.525, -.14), (.39, 1.525, -.94), (.37, 1.50, -1.455)],
        front=(0, .93, .93), rear=(0, .925, -1.665))
    panes = {s: kit.door_pane(glass, 0, s, .25) for s in (-1, 1)}
    kit.glaze(glass, kit.FRONT, .05)
    kit.glaze(glass, kit.REAR, .075)
    for part in (1, 2):                               # rear door window and quarter light
        kit.glaze(glass, kit.side_mark(part), .05, individual=True)
    kit.unmark(glass, paint)
    glass.paint(roof_paint, lambda c, n: n.y > .8)
    glass.into(g)

    kit.arch_lips(g, body, axles, radius, TRIM, gap=.1, thick=.02, steps=8)
    extrude([(-1.34, 1.485), (-1.55, 1.44), (-1.56, 1.475), (-1.36, 1.525)], -.58, .58, DARK).into(g)
    for s in (1, -1):
        kit.bumper(g, body, s, .47, .068, DARK, chrome=s > 0, sides=6, flat=.95)
    for x in (.52, -.52):
        kit.disc_lamp((x, .66, 1.775), .092).into(g)
        kit.disc_lamp((x * .5, .40, 1.795), .038, AMBER, bezel=DARK, depth=.03).into(g)
    for y in (.615, .675, .735):                       # grille slats
        box((0, y, 1.774), (.66, .018, .024), CHROME, material=1).into(g)
    lathe([(.052, -.014), (.052, .012), (.03, .018), (0, .018)], 8, [CHROME, CHROME, paint], axis='Z',
          center=(0, .675, 1.792), material=[1, 1, 0]).into(g)

    kit.wiper(g, glass, (-.52, .99), (.02, 1.10))
    kit.wiper(g, glass, (.10, .99), (.55, 1.08))
    # hatch: rear wiper, handle, roof aerial
    point = kit.put(glass, (-.1, 1.0, -4), (0, 0, 1), .014)
    tube([point, point + Vector((.34, .08, .045))], .012, DARK, sides=4).into(g)
    point = kit.put(body, (0, .86, -4), (0, 0, 1), .008)
    box(point, (.22, .035, .03), CHROME, bevel=.008, material=1).into(g)
    tube([(.3, 1.49, -1.10), (.3, 1.53, -1.16), (.3, 1.60, -1.30)], [.018, .01, .006], DARK, sides=4).into(g)

    kit.seats(g, .42, .40, .14)
    kit.seats(g, .42, .44, -.80, back=.48, headrest=False)
    kit.dashboard(g, 1.3, .87, .68, wheel_x=-.44)
    kit.exhaust(g, -.46, .30, -1.40, -1.725, .042)

    finish_doors(g, doors, panes, .83, .72, .78, paint, (.86, .02), (.79, .98, .60), (.70, .30))
    kit.wheels(g, axles, .755, radius, style='alloy', paint='#d5dcdc', width=.22, sides=14)
    kit.people_sockets(g, .42, .90, -.08)
    g.socket('exhaust', (-.46, .30, -1.725))
    return g


# -- sports: low mid-engine wedge ------------------------------------------------------

def sports(entry):
    g = Mesh(entry['id'])
    paint, black = '#ee8a12', '#20262b'
    front, rear = 1.40, -1.30
    body = car_shell([
        (-2.25, .46, .74, .82, .70, .80, .835, .80),
        (-2.14, .33, .88, .96, .74, .90, .955, .875),
        (-1.90, .24, .93, 1.00, .73, .91, .915, .855),
        (-1.32, .20, .95, 1.03, .76, .89, .975, .875),
        (-.66, .20, .91, .96, .66, .82, .885, .84),
        (.10, .20, .87, .90, .59, .79, .80, .80),
        (.90, .20, .88, .92, .60, .79, .79, .775),
        (1.40, .20, .91, .96, .61, .82, .80, .745),
        (1.92, .21, .89, .93, .50, .79, .65, .575),
        (2.25, .27, .72, .80, .37, .66, .43, .42),
    ], paint)
    body = kit.arches(body, (front, rear), (.32, .36), (.60, .52), clearance=(.055, .07))
    sill(body, .345, black)

    # side intakes feeding the engine
    for s in (-1, 1):
        intake = body.region([(-.34, .40), (-.34, .62), (-.80, .70), (-.78, .42)], 'X', kit.flank(s))
        body.inset(intake, .03, depth=-.09, rim=black, paint=DARK)
    hood = body.region([(-.55, 1.12), (.55, 1.12), (.42, 2.06), (-.42, 2.06)], 'Y', topside(.4))
    body.inset(hood, .007, rim=DARK)
    engine = body.region([(-.50, -1.02), (.50, -1.02), (.44, -1.98), (-.44, -1.98)], 'Y', topside(.7))
    body.inset(engine, .03, depth=-.02, rim=black, paint=black)

    for s in (1, -1):
        lamp = body.region([(s * x, z) for x, z in ((.44, 1.80), (.72, 1.74), (.70, 2.08), (.50, 2.14))][::s],
                           'Y', topside(.4))
        body.inset(lamp, .022, depth=-.018, rim=black, paint=LAMP, material=3)
    kit.panel(body, [(-.42, .30), (.42, .30), (.34, .40), (-.34, .40)], nose_face(2.2), DARK, depth=-.04, rim=black)
    kit.panel(body, kit.rect(-.82, .82, .60, .80), tail_face(-2.1), black, depth=-.018, rim=black)
    kit.lamp(body, [(.30, .675), (.74, .675), (.76, .745), (.30, .745)], tail_face(-2.08), TAIL)
    kit.panel(body, kit.rect(-.22, .22, .62, .74), tail_face(-2.08), PLATE, width=.012)

    doors = {s: kit.cut_door(body, s, .80, -.30, .34, .77, .34) for s in (-1, 1)}
    body.into(g)

    glass = kit.greenhouse(
        base=[(.72, .745, .92), (.76, .79, .02), (.73, .83, -.52)],
        top=[(.52, 1.155, .22), (.555, 1.205, -.10), (.51, 1.16, -.46)],
        crown=[(.30, 1.19, .265), (.32, 1.245, -.10), (.29, 1.195, -.51)],
        front=(0, .765, 1.08), rear=(0, .85, -1.02))
    panes = {s: kit.door_pane(glass, 0, s, .22) for s in (-1, 1)}
    kit.glaze(glass, kit.FRONT, .04)
    kit.glaze(glass, kit.REAR, .07)
    kit.glaze(glass, kit.side_mark(1), .05, individual=True)
    kit.unmark(glass, paint)
    glass.paint(black, lambda c, n: n.y > .6 and abs(n.x) < .4 and c.y > 1.12)
    glass.into(g)

    for z, r in ((front, .32), (rear, .36)):
        kit.arch_lips(g, body, (z,), r, black, gap=.072 if z > 0 else .085, thick=.02, fallback=.93, steps=8)
    # louvres over the engine
    for i in range(5):
        z = -1.20 - .15 * i
        point = kit.put(body, (0, 2, z), (0, -1, 0), .012)
        box((0, point.y, z), (.76, .024, .065), STEEL, bevel=.006, material=1, rotation=kit.tilt(.35)).into(g)
    # ducktail wing on two feet
    for x in (.62, -.62):
        extrude([(-1.98, .84), (-2.16, .84), (-2.20, 1.05), (-2.10, 1.05)], x - .03, x + .03, black).into(g)
    extrude([(-2.02, 1.035), (-2.25, 1.075), (-2.27, 1.12), (-2.06, 1.085)], -.90, .90, black).into(g)
    # front splitter, side skirts, rear diffuser
    extrude([(.60, 2.02), (.30, 2.335), (-.30, 2.335), (-.60, 2.02)], .255, .30, black, axis='Y').into(g)
    for s in (-1, 1):
        box((s * .905, .235, .05), (.09, .08, 1.85), black, bevel=.02).into(g)
    box((0, .31, -2.13), (1.36, .16, .14), black, bevel=.03).into(g)
    for x in (-.42, -.14, .14, .42):
        box((x, .27, -2.18), (.035, .13, .16), DARK).into(g)
    for x in (.24, -.24):
        kit.exhaust(g, x, .44, -2.0, -2.275, .065)
    kit.wiper(g, glass, (-.30, .83), (.30, .97))

    kit.seats(g, .40, .28, .02, paint='#2e3438', back=.48)
    kit.dashboard(g, 1.25, .70, .68, wheel_x=-.40)

    finish_doors(g, doors, panes, .90, .62, .80, paint, (.71, -.14), (.74, .87, .70), (.56, .22), thickness=.17)
    kit.wheels(g, (front,), .815, .32, style='alloy', paint='#59666e', width=.27, sides=16)
    for side in (-1, 1):
        kit.wheel(g, 1, side, rear, .84, .36, style='alloy', paint='#59666e', width=.32, sides=16)
    kit.people_sockets(g, .40, .66, -.10)
    g.socket('exhaust', (-.24, .44, -2.275))
    return g


# -- rally: hot hatch with box arches ----------------------------------------------------

def rally(entry):
    g = Mesh(entry['id'])
    paint, white, gold, red = '#2159b3', '#e9e6da', '#d9a62e', '#c2301f'
    axles, radius = (1.26, -1.20), .345
    body = car_shell([
        (-1.93, .50, .66, .72, .70, .69, .90, .91),
        (-1.86, .40, .76, .83, .76, .77, .965, .975),
        (-1.40, .33, .80, .86, .79, .79, .99, 1.0),
        (-.55, .32, .80, .85, .78, .78, .985, .995),
        (.72, .32, .80, .85, .76, .78, .96, .985),
        (1.28, .33, .81, .86, .75, .78, .93, .97),
        (1.90, .36, .79, .83, .72, .76, .875, .91),
        (2.02, .46, .70, .76, .68, .70, .815, .84),
    ], paint)
    body = kit.arches(body, axles, radius, .54, clearance=.085, sides=14)
    sill(body, .46, TRIM)
    for s in (-1, 1):
        stripe = body.region(kit.rect(-.82, .84, .60, .685), 'X', kit.flank(s))
        body.paint(white, stripe)
    for x0, x1 in ((.14, .34), (-.34, -.14)):
        stripe = body.region(kit.rect(x0, x1, .80, 2.3), 'Y', topside(.7))
        body.paint(white, stripe)
    hood = body.region([(-.62, .98), (.62, .98), (.56, 1.90), (-.56, 1.90)], 'Y', topside(.7))
    body.inset(hood, .007, rim=DARK)
    # hood vents
    for s in (-1, 1):
        vent = body.region([(s * x, z) for x, z in ((.40, 1.25), (.54, 1.25), (.52, 1.55), (.40, 1.55))][::s],
                           'Y', topside(.7))
        body.inset(vent, .012, depth=-.025, rim=paint, paint=DARK)

    kit.panel(body, kit.rect(-.70, .70, .585, .79), nose_face(1.92), DARK, depth=-.025)
    kit.lamp(body, kit.rect(.43, .66, .63, .755), nose_face(1.9), LAMP)
    kit.lamp(body, kit.rect(.52, .74, .68, .86), tail_face(-1.84), TAIL)
    kit.panel(body, kit.rect(-.27, .27, .68, .82), tail_face(-1.84), PLATE)

    doors = {s: kit.cut_door(body, s, .72, -.30, .47, 1.12, .29) for s in (-1, 1)}

    body.into(g)
    glass = kit.greenhouse(
        base=[(.77, .925, .74), (.79, .95, -.26), (.785, .96, -.98), (.77, .965, -1.46)],
        top=[(.635, 1.45, .16), (.655, 1.485, -.26), (.645, 1.48, -.90), (.615, 1.45, -1.40)],
        crown=[(.37, 1.49, .20), (.39, 1.535, -.26), (.39, 1.53, -.90), (.37, 1.50, -1.455)],
        front=(0, .96, .88), rear=(0, .96, -1.84))
    panes = {s: kit.door_pane(glass, 0, s, .25) for s in (-1, 1)}
    kit.glaze(glass, kit.FRONT, .05)
    kit.glaze(glass, kit.REAR, .08)
    kit.glaze(glass, kit.side_mark(1), .05, individual=True)
    kit.unmark(glass, paint)
    glass.paint(white, lambda c, n: n.y > .85 and c.y > 1.4)
    glass.into(g)

    # bolted box arches over wide wheels
    for z in axles:
        outline = [(.51, .40), (.45, .66), (.24, .775), (-.24, .775), (-.45, .66), (-.51, .40)]
        inner = [(-.43, .40), (-.39, .60), (-.23, .725), (.23, .725), (.39, .60), (.43, .40)]
        part = extrude([(z + u, v) for u, v in outline] + [(z + u, v) for u, v in inner],
                       .80, .985, paint, axis='X')
        part.copy().into(g)
        part.mirrored().into(g)
        for dz, dy in ((-.34, .665), (.34, .665)):
            for s in (-1, 1):
                box((s * .985, dy, z + dz), (.02, .035, .035), DARK).into(g)
    for s in (-1, 1):
        box((s * .86, .40, .03), (.13, .11, 1.62), TRIM, bevel=.03).into(g)
        for z in (.74, -1.72):                            # red mud flaps behind each wheel
            box((s * .84, .275, z), (.27, .33, .035), red, bevel=.008).into(g)
            box((s * .84, .435, z + .03), (.2, .05, .07), DARK).into(g)

    # start number roundels and a white tablet, no lettering
    roundels = {}
    for s in (-1, 1):
        point, _ = doors[s].hit((s * 3, .79, .18), (-s, 0, 0))
        roundel = lathe([(0, -.02), (.175, -.02), (.175, .008), (.15, .012), (0, .012)], 12,
                        [white, white, DARK, white], axis='X')
        if s < 0:
            roundel = roundel.mirrored()
        roundels[s] = roundel.move((point.x, .79, .18))

    for s in (1, -1):
        kit.bumper(g, body, s, .50, .072, TRIM, chrome=False, flat=.95)
    # light pod: four round lamps on a bar ahead of the grille
    tube([(-.62, .80, 2.01), (-.3, .80, 2.08), (.3, .80, 2.08), (.62, .80, 2.01)], .03, DARK, sides=6).into(g)
    for x, z in ((-.50, 2.08), (-.17, 2.115), (.17, 2.115), (.50, 2.08)):
        lathe([(0, -.085), (.142, -.01), (.142, .035), (.12, .045)], 8, DARK, axis='Z',
              center=(x, .835, z)).into(g)
        kit.disc_lamp((x, .835, z + .035), .098, bezel=CHROME, depth=.025, sides=8).into(g)
    # skid plate
    extrude([(1.78, .36), (2.04, .36), (2.09, .43), (1.95, .43)], -.56, .56, STEEL, material=1).into(g)
    # roof scoop and roof spoiler at the top of the hatch
    extrude([(.12, 1.505), (-.36, 1.515), (-.12, 1.66), (.10, 1.63)], -.20, .20, white).into(g)
    box((0, 1.575, .106), (.30, .07, .025), DARK).into(g)
    wing = extrude([(-1.34, 1.455), (-1.40, 1.515), (-1.90, 1.47), (-1.90, 1.43), (-1.45, 1.44)], -.70, .70, DARK,
)
    wing.into(g)
    for s in (-1, 1):
        extrude([(-1.62, 1.36), (-1.93, 1.40), (-1.93, 1.53), (-1.68, 1.50)], s * .70 - .025, s * .70 + .025,
                white).into(g)

    kit.wiper(g, glass, (-.52, 1.02), (.02, 1.13))
    kit.wiper(g, glass, (.10, 1.02), (.55, 1.11))
    # roll cage behind the seats
    for s in (-1, 1):
        tube([(s * .60, .50, -.42), (s * .57, 1.20, -.44), (s * .45, 1.40, -.44)], .03, white, sides=6).into(g)
    tube([(-.45, 1.40, -.44), (.45, 1.40, -.44)], .03, white, sides=6).into(g)
    kit.seats(g, .40, .47, .08, paint=red, back=.55)
    kit.dashboard(g, 1.3, .91, .64, wheel_x=-.42)
    kit.exhaust(g, -.50, .38, -1.65, -2.02, .062)

    for s in (-1, 1):
        kit.hang_door(g, s, doors[s], (s * .83, .75, .72), paint, panes[s], handle=(.90, -.14),
                      armrest=(.74, .25))
        roundels[s].into(g)
        kit.car_mirror(g, .785, 1.02, .55, s, white)
    g.part = 'body'
    kit.wheels(g, axles, .815, radius, style='rally', paint=gold, width=.27, sides=14)
    kit.people_sockets(g, .40, .95, -.10)
    g.socket('exhaust', (-.50, .38, -2.02))
    return g
