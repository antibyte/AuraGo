"""Satellites and station modules (MIT).

Sockets (dock, port_*) and moving nodes (solar_*, hangar_door) keep their old
places, so existing games keep docking and animating them.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, loft, around, array, tone
from starships import DARK, FRAME, METAL, PALE, GLASS, GLOW, LIT, RED_LAMP, hull, lamp, container

FOIL, CELL, WHITE, ACCENT = '#cf9a3c', '#23467e', '#e9e6da', '#e08a3c'


def solar_panel(x0, x1, z0, z1, columns, rows, y=0.0, thick=.05):
    """Framed cell field on the sunny side, ribbed carrier on the back."""
    panel = box(((x0 + x1) / 2, y, (z0 + z1) / 2), (abs(x1 - x0), thick, abs(z1 - z0)), PALE)
    upper = lambda c, n: n.y > .9
    for i in range(1, columns):
        panel.cut((x0 + (x1 - x0) * i / columns, 0, 0), (1, 0, 0), upper)
    for i in range(1, rows):
        panel.cut((0, 0, z0 + (z1 - z0) * i / rows), (0, 0, 1), upper)
    panel.inset(upper, .016, depth=-.006, paint=CELL, material=2, individual=True)
    panel.inset(lambda c, n: n.y < -.9, .05, depth=-.012, paint='#59636d')
    return panel


def dish(r, depth, rim=ACCENT, sides=16, feed=True):
    """Deep parabolic dish looking along +Y, vertex at the origin, feed on three struts."""
    steps = (.28, .62, 1.0)
    outside = [(0, -.05 * r)] + [(r * t, depth * t * t - .035 * r) for t in steps]
    inside = [(r * 1.0, depth + .02 * r)] + [(r * t * .97, depth * t * t + .005) for t in (.62, .28)] + [(0, .004)]
    bowl = lathe(outside + inside, sides, [FRAME, METAL, METAL, rim, WHITE, WHITE, WHITE])
    if feed:
        focus = depth + r * .52
        for i in range(3):
            a = tau * i / 3 + pi / 2
            bowl.add(tube([(r * .80 * cos(a), depth * .60, r * .80 * sin(a)), (0, focus, 0)], .014 * (r / .7) ** .5, METAL, sides=4, material=1))
        bowl.add(lathe([(0, focus - .07 * r), (.09 * r, focus - .05 * r), (.11 * r, focus + .06 * r), (0, focus + .10 * r)], 8, [FRAME, rim, FRAME]))
    return bowl


def satellite(entry):
    g = Mesh(entry['id'])
    comms = entry['design'].endswith('comms')
    for s in (-1, 1):
        g.moving_part('solar_' + str(s), (s * .8, 0, 0), 'solar', (1, 0, 0))
        lathe([(.10, .52), (.10, .84), (.07, .88), (.07, .96)], 8, [FRAME, METAL, METAL], axis='X', material=[0, 1, 1]).scale(
            (s, 1, 1)).recalc().into(g)
        for z in (-.62, .62):
            tube([(s * .86, 0, 0), (s * 1.12, 0, z)], .022, METAL, sides=5, material=1).into(g)
        box((s * 1.13, 0, 0), (.06, .07, 1.72), FRAME).into(g)
        for a, b in ((1.15, 2.19), (2.25, 3.30)):
            x0, x1 = (a, b) if s > 0 else (-b, -a)
            solar_panel(x0, x1, -1.05, 1.05, 3, 6).into(g)
        for z in (-.6, .6):
            box((s * 2.22, 0, z), (.10, .07, .12), FRAME).into(g)
    g.part = 'body'
    if comms:
        comms_body(g)
    else:
        telescope(g)
    return g


def foil_box(size, bevel=.07):
    """Bus wrapped in creased gold foil between dark edge rails."""
    body = box((0, 0, 0), size, FRAME, bevel=bevel)
    big = lambda c, n: max(abs(n.x), abs(n.y), abs(n.z)) > .99
    body.inset(big, .035, depth=-.012, paint=FOIL, individual=True)
    return body


def comms_body(g):
    body = foil_box((1.16, 1.44, 1.16))
    front = lambda c, n: n.z > .9
    back = lambda c, n: n.z < -.9
    body.cut((0, .02, 0), (0, 1, 0), lambda c, n: abs(n.x) > .9 or abs(n.z) > .9)
    body.jitter(.10, where=lambda c, n: abs(n.y) < .3)
    for where, flip in ((front, 1), (back, -1)):        # radiator with louvres
        radiator = body.region([(x * flip, y) for x, y in ((-.40, -.52), (.40, -.52), (.40, -.10), (-.40, -.10))][::flip], 'Z', where)
        body.inset(radiator, .03, depth=.01, rim=FRAME, paint=WHITE)
    body.into(g)
    for s in (-1, 1):
        array(box((0, -.45, s * .583), (.70, .028, .03), PALE, material=1), 5, (0, .068, 0)).into(g)
    # two spot-beam antennas on the front, folded arms on the back
    for s in (-1, 1):
        tube([(s * .30, .30, .50), (s * .30, .30, .70)], .04, METAL, sides=6, material=1).into(g)
        dish(.23, .07, sides=12, feed=False).rotate(pi / 2 - .15, 'X').move((s * .30, .30, .70)).into(g)
        lathe([(.0, .60), (.018, .60), (.018, .84), (.034, .85), (0, .92)], 6, [FRAME, METAL, ACCENT, ACCENT], axis='Z',
              center=(s * .30, .30, .10)).into(g)
    # apogee engine and tank below
    lathe([(.20, -.66), (.20, -.76), (.09, -.80), (.20, -.95), (.17, -.95), (0, -.84)], 12, [FRAME, METAL, METAL, FRAME, DARK],
          material=[0, 1, 1, 0, 0]).into(g)
    # main reflector on a gimbal
    lathe([(.24, .66), (.24, .80), (.13, .90)], 10, [FRAME, METAL], material=[0, 1]).into(g)
    tube([(0, .84, 0), (0, 1.02, .04)], .07, FRAME, sides=8).into(g)
    dish(.78, .30, sides=18).rotate(.42, 'X').move((0, 1.03, .04)).into(g)
    for x, h in ((-.44, 1.30), (.44, 1.16)):
        tube([(x, .66, -.42), (x * 1.12, h, -.52)], .016, METAL, sides=5, material=1).into(g)
        lathe([(0, h - .02), (.035, h), (.035, h + .07), (0, h + .10)], 6, ACCENT, center=(x * 1.12, 0, -.52)).into(g)
    lamp((0, .47, .585), .035, RED_LAMP, axis='Z', depth=.03).into(g)


def telescope(g):
    """Space telescope: equipment ring, long light-tight tube, open aperture door."""
    tube_body = lathe([(.42, -.86), (.60, -.80), (.60, .30), (.50, .36), (.50, 2.10), (.54, 2.12), (.54, 2.20), (.46, 2.20), (.46, .60), (0, .60)],
                      16, [FRAME, PALE, FRAME, FOIL, FRAME, ACCENT, FRAME, DARK, '#5d86a8'], axis='Z', material=[0, 1, 0, 0, 0, 0, 0, 0, 2])
    outer = lambda c, n: n.z ** 2 < .05 and c.x ** 2 + c.y ** 2 > .2
    for z in (-.42, -.06):
        tube_body.cut((0, 0, z), (0, 0, 1), lambda c, n: outer(c, n) and c.z < .3)
    for z in (.78, 1.22, 1.66):
        tube_body.cut((0, 0, z), (0, 0, 1), lambda c, n: outer(c, n) and c.z > .3 and n.x * c.x + n.y * c.y > 0)
    bus = lambda c, n: outer(c, n) and c.z < .30 and n.x * c.x + n.y * c.y > 0
    tube_body.inset(bus, .022, depth=-.012, rim=FRAME, individual=True)
    tube_body.jitter(.07, where=lambda c, n: outer(c, n) and c.z > .36 and n.x * c.x + n.y * c.y > 0)
    tube_body.into(g)
    for z in (.78, 1.22, 1.66):
        lathe([(.49, z - .02), (.518, z - .02), (.518, z + .02), (.49, z + .02)], 16, FRAME, axis='Z', closed=True).into(g)
    # secondary mirror on a spider
    lathe([(0, 1.80), (.11, 1.80), (.11, 1.92), (0, 1.95)], 10, [DARK, METAL, METAL], axis='Z', material=[0, 1, 1]).into(g)
    for i in range(4):
        a = tau * (i + .5) / 4
        tube([(.08 * cos(a), .08 * sin(a), 1.86), (.47 * cos(a), .47 * sin(a), 1.86)], .012, FRAME, sides=4).into(g)
    # aperture door, hinged open above the tube
    lid = lathe([(0, 0), (.50, 0), (.54, .03), (.50, .06), (0, .05)], 16, [DARK, ACCENT, ACCENT, WHITE])
    lid.move((0, 0, .54)).rotate(-1.05, 'X').move((0, .55, 2.12))
    lid.into(g)
    box((0, .545, 2.13), (.22, .07, .10), FRAME, bevel=.012).into(g)
    # handrails, star trackers, two steerable antennas
    for s in (-1, 1):
        tube([(s * .30, .50, -.70), (s * .32, .60, -.66), (s * .32, .60, .10), (s * .30, .50, .14)], .016, ACCENT, sides=5).into(g)
        lathe([(.075, 0), (.075, .22), (.10, .30), (.08, .30), (0, .18)], 8, [WHITE, WHITE, FRAME, DARK]).rotate(s * -.5, 'Z').rotate(
            -.5, 'X').move((s * .20, .44, -.62)).into(g)
    tube([(0, .52, -.20), (0, 1.24, -.34)], .026, METAL, sides=6, material=1).into(g)
    dish(.36, .13, sides=14).rotate(.62, 'X').move((0, 1.25, -.34)).into(g)
    tube([(0, -.52, -.20), (0, -.72, -.24)], .03, METAL, sides=6, material=1).into(g)
    box((0, -.74, -.24), (.34, .10, .30), WHITE, bevel=.02).into(g)
    lathe([(.24, -.84), (.24, -.92), (.15, -.96), (0, -.96)], 12, [METAL, FRAME, DARK], axis='Z', material=[1, 0, 0]).into(g)


# -- stations ----------------------------------------------------------------------

def collar(r, depth=.38):
    """Docking adapter along +Z; its lip ends at z = 0, dark hatch inside, four guide petals."""
    ring = lathe([(r * .78, -depth), (r * .80, -depth * .62), (r * 1.10, -depth * .56), (r * 1.10, -.05), (r, 0), (r * .84, 0), (r * .80, -.09), (0, -.09)],
                 16, [WHITE, FRAME, METAL, ACCENT, PALE, FRAME, '#3a4650'], axis='Z', material=[0, 0, 1, 0, 1, 0, 0])
    hatch = lambda c, n: n.z > .9 and c.x ** 2 + c.y ** 2 < (r * .7) ** 2
    ring.inset(hatch, r * .10, depth=.02, rim=METAL, paint='#56636e')
    wheel = tube([(r * .20 * cos(tau * i / 8), r * .20 * sin(tau * i / 8), -.045) for i in range(8)], r * .035, ACCENT, sides=4, closed=True)
    spokes = box((0, 0, -.045), (r * .40, r * .05, .03), ACCENT).add(box((0, 0, -.047), (r * .05, r * .40, .03), ACCENT))
    return ring.add(wheel, spokes)


def lit_windows(body, where, width, every=2, paint=LIT):
    """Sink windows into a ring of faces, lighting only some of them."""
    chosen = sorted((i for i in range(len(body.faces)) if where(body.center(i), body.normal(i))),
                    key=lambda i: Vector((0, 1, 0)).cross(body.center(i)).x * 1e3 + body.center(i).x)
    lights = [body.center(i).copy() for k, i in enumerate(chosen) if k % every == 0]
    body.inset(where, width, depth=-.016, rim=FRAME, paint=GLASS, material=2, individual=True)
    body.paint(paint, lambda c, n: any((c - p).length < .03 for p in lights), material=3)


def station_hub(entry):
    """Core with cupola, habitat ring and four docking arms."""
    g = Mesh(entry['id'])
    core = lathe([(0, -.80), (.62, -.80), (.92, -.66), (1.22, -.62), (1.30, -.50), (1.30, -.16), (1.30, .16), (1.30, .46), (1.18, .62), (.98, .66),
                  (.98, .86), (.86, .92), (0, .92)], 16,
                 [FRAME, FRAME, METAL, FRAME, WHITE, WHITE, WHITE, ACCENT, WHITE, WHITE, FRAME, METAL], material=[0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1])
    side = lambda c, n: abs(n.y) < .1
    core.inset(lambda c, n: side(c, n) and (.18 < abs(c.y) < .48), .030, depth=-.014, rim='#cfcabb', individual=True)
    core.inset(lambda c, n: side(c, n) and .67 < c.y < .85, .034, depth=-.014, rim=FRAME, paint=LIT, material=3, individual=True)
    core.into(g)
    # glazed cupola
    dome = lathe([(.74, .90), (.74, 1.06), (.66, 1.32), (.42, 1.54), (.16, 1.62), (0, 1.62)], 12, [FRAME, FRAME, FRAME, FRAME, METAL], material=0)
    dome.inset(lambda c, n: c.y > 1.0 and .0 < n.y < .95, .026, depth=-.012, rim=FRAME, paint=GLASS, material=2, individual=True)
    dome.into(g)
    tube([(0, 1.58, 0), (0, 2.0, 0)], [.035, .014], METAL, sides=6, material=1).into(g)
    lamp((0, 1.99, 0), .035, RED_LAMP, axis='Y', depth=.05).into(g)

    # habitat ring: outer windows, orange line on top
    ring = lathe([(1.94, -.22), (2.30, -.22), (2.44, -.10), (2.44, .12), (2.30, .24), (2.20, .26), (2.04, .26), (1.94, .24)], 32,
                 ['#8c969d', WHITE, WHITE, WHITE, WHITE, ACCENT, WHITE, '#b9bcb7'], closed=True)
    outward = lambda c, n: abs(n.y) < .1 and n.x * c.x + n.z * c.z > 0 and not (min(abs(c.x), abs(c.z)) < .55)
    ring.inset(outward, .045, depth=-.016, rim=FRAME, paint=LIT, material=3, individual=True)
    ring.into(g)
    for k in range(4):                                   # braces between core and ring
        a = pi / 4 + k * pi / 2
        for y in (-.09, .13):
            tube([(1.24 * cos(a), y * 2.6, 1.24 * sin(a)), (1.98 * cos(a), y, 1.98 * sin(a))], .05, METAL, sides=6, material=1).into(g)
        # radiators outside the ring
        fin = box((2.80, .02, 0), (.62, .035, .78), WHITE)
        fin.inset(lambda c, n: abs(n.y) > .9, .035, depth=-.008, rim=METAL, individual=True)
        fin.add(tube([(2.38, .02, 0), (2.56, .02, 0)], .05, FRAME, sides=6))
        fin.rotate(-a, 'Y').into(g)
    # docking arms
    for k in range(4):
        a = k * pi / 2
        arm = lathe([(.40, 1.16), (.40, 1.80), (.46, 1.84), (.46, 2.52), (.40, 2.58), (.40, 2.70)], 12, [WHITE, FRAME, WHITE, FRAME, WHITE], axis='Z')
        arm.add(collar(.50).move((0, 0, 3.0)))
        for s in (-1, 1):
            arm.add(box((s * .42, .32, 2.80), (.07, .07, .26), ACCENT, bevel=.012))
        arm.rotate(pi / 2 - a, 'Y').into(g)
        g.socket('port_' + str(k), (round(cos(a) * 3, 9), 0, round(sin(a) * 3, 9)))
    # antennas on the shoulder
    for a in (.8, 2.6, 4.3):
        p = Vector((1.08 * cos(a), .60, 1.08 * sin(a)))
        tube([p, p + Vector((0, .34, 0))], .025, METAL, sides=5, material=1).into(g)
        dish(.17, .06, sides=10, feed=False).rotate(.7, 'X').rotate(pi / 2 - a, 'Y').move(p + Vector((0, .34, 0))).into(g)
    lathe([(.36, -.78), (.36, -.92), (.28, -.92), (0, -.88)], 14, [METAL, FRAME, DARK], material=[1, 0, 0]).into(g)
    g.socket('dock', (0, 0, 3))
    return g


def station_habitat(entry):
    """Pressurised module with windows, truss-mounted solar wings, radiators and a robot arm."""
    g = Mesh(entry['id'])
    module = lathe([(.62, -2.52), (1.02, -2.30), (1.12, -2.16), (1.12, -1.10), (1.17, -1.06), (1.17, -.94), (1.12, -.90), (1.12, .90), (1.17, .94), (1.17, 1.06),
                    (1.12, 1.10), (1.12, 2.16), (1.02, 2.30), (.62, 2.52)], 16,
                   ['#b9bcb7', FRAME, WHITE, FRAME, ACCENT, FRAME, WHITE, FRAME, ACCENT, FRAME, WHITE, FRAME, '#b9bcb7'], axis='Z')
    skin = lambda c, n: abs(n.z) < .1 and c.x ** 2 + c.y ** 2 > 1
    for z in (-.30, .30):
        module.cut((0, 0, z), (0, 0, 1), lambda c, n: skin(c, n) and abs(c.z) < .9)
    module.inset(lambda c, n: skin(c, n) and (abs(c.z) < .88 or 1.12 < abs(c.z) < 2.14), .030, depth=-.012, rim='#cfcabb', individual=True)
    # portholes along both flanks
    for s in (-1, 1):
        for k, z in enumerate((-1.63, -.60, 0, .60, 1.63)):
            flank = lambda c, n, s=s: n.x * s > .85
            pane = module.region([(z + .15 * cos(tau * (i + .5) / 8), .15 * sin(tau * (i + .5) / 8) + .22) for i in range(8)], 'X', flank)
            module.inset(pane, .035, depth=-.03, rim=METAL, paint=LIT if k % 2 == 0 else GLASS, material=3 if k % 2 == 0 else 2)
    module.into(g)
    for s in (-1, 1):
        cone = lathe([(.66, 2.44), (.66, 2.70), (.56, 2.78), (.56, 2.86)], 14, [WHITE, FRAME, WHITE], axis='Z')
        cone.add(collar(.68, .40).move((0, 0, 3.14)))
        if s < 0:
            cone.rotate(pi, 'Y')
        cone.into(g)

    # solar wings on box trusses
    for s in (-1, 1):
        for y in (-.09, .09):
            for z in (-.09, .09):
                box((s * 2.55, y, z), (3.0, .035, .035), METAL, material=1).into(g)
        for k in range(6):
            x = s * (1.32 + .52 * k)
            box((x, 0, 0), (.05, .24, .24), FRAME).into(g)
            if k < 5:
                tube([(x, -.09, .09), (x + s * .52, .09, .09)], .016, METAL, sides=4, material=1).into(g)
        lathe([(.24, 1.02), (.24, 1.22), (.17, 1.26), (.17, 1.34)], 10, [FRAME, ACCENT, METAL], axis='X').scale((s, 1, 1)).recalc().into(g)
        for z0, z1 in ((.17, 2.10), (-2.10, -.17)):
            for a, b in ((1.62, 2.86), (2.94, 4.20)):
                x0, x1 = (a, b) if s > 0 else (-b, -a)
                solar_panel(x0, x1, z0, z1, 3, 5, y=.02, thick=.045).into(g)
            for x in (1.70, 2.90, 4.10):
                sign = 1 if z0 > 0 else -1
                box((s * x, .02, sign * .14), (.07, .06, .14), FRAME).into(g)

    # radiators below, equipment and robot arm above
    for z in (-1.45, 0, 1.45):
        blade = box((0, -1.36, z), (.045, .52, 1.10), WHITE)
        blade.inset(lambda c, n: abs(n.x) > .9, .04, depth=-.008, rim=METAL, individual=True)
        blade.into(g)
    deck = box((0, 1.12, -1.55), (.70, .16, .74), FRAME, bevel=.025)
    deck.into(g)
    box((-.16, 1.25, -1.62), (.28, .16, .40), FOIL, bevel=.02).into(g)
    dish(.26, .09, sides=12).rotate(-.35, 'X').move((.20, 1.22, -1.40)).into(g)
    lathe([(.17, 1.06), (.17, 1.20), (.12, 1.26)], 10, [FRAME, METAL], center=(0, 0, .15), material=[0, 1]).into(g)
    joints = [Vector((0, 1.24, .15)), Vector((.10, 1.44, .95)), Vector((.34, 1.36, 1.80)), Vector((.42, 1.20, 2.08))]
    for a, b, r in zip(joints, joints[1:], (.062, .052, .04)):
        tube([a, b], r, WHITE, sides=6).into(g)
    for p, r in zip(joints, (.10, .09, .08, .06)):
        box(p, (r * 1.6, r * 1.6, r * 1.6), ACCENT).into(g)
    for s in (-1, 1):
        tube([joints[3], joints[3] + Vector((s * .07, -.08, .10)), joints[3] + Vector((s * .03, -.14, .18))], .018, FRAME, sides=5).into(g)
    for s in (-1, 1):                                     # handrails
        tube([(s * .52, .98, 1.18), (s * .55, 1.06, 1.24), (s * .55, 1.06, 2.02), (s * .52, .98, 2.08)], .018, ACCENT, sides=4).into(g)
        lamp((s * .975, .48, 2.10), .04, RED_LAMP if s < 0 else '#35d07a', out=s, depth=.05).into(g)
    g.socket('dock', (0, 0, 3))
    return g


def station_hangar(entry):
    """Drive-through bay: sliding front door, open rear, landing pad and control cabin on the roof."""
    g = Mesh(entry['id'])
    wall, inner, rib_paint = '#cdd2d3', '#6d7a84', '#55636f'
    outline = [(-2.95, -1.12), (2.95, -1.12), (3.22, -.80), (3.22, 1.05), (2.62, 1.72), (-2.62, 1.72), (-3.22, 1.05), (-3.22, -.80)]
    shell = extrude(outline, -3.0, 3.0, wall, axis='Z')
    shell = shell.difference(box((0, .32, -.30), (5.30, 2.34, 5.80), inner))           # bay, open at the back
    shell = shell.difference(box((0, -.225, 2.9), (4.70, 1.25, .8), FRAME))               # door opening
    shell.paint('#46525c', lambda c, n: n.y > .9 and c.y < -.7 and abs(c.x) < 2.66)
    shell.paint(FRAME, lambda c, n: n.y < -.9 and c.y < -1.0)
    # hull panels and side windows
    for s in (-1, 1):
        flank = lambda c, n, s=s: n.x * s > .9 and abs(c.x) > 3.1
        slope = lambda c, n, s=s: n.x * s > .5 and n.y > .5
        for k in range(4):
            z = -2.80 + 1.42 * k
            shell.inset(shell.region([(z, -.66), (z + 1.28, -.66), (z + 1.28, .22), (z, .22)], 'X', flank), .03, depth=-.03, rim=FRAME,
                        paint='#3f6d8c' if k in (0, 3) else '#c9c5b7')
            shell.inset(shell.region([(z + .10, .44), (z + 1.18, .44), (z + 1.18, .78), (z + .10, .78)], 'X', flank), .035, depth=-.03,
                        rim=FRAME, paint=LIT if k % 2 else GLASS, material=3 if k % 2 else 2)
        stripe = shell.region([(-3.0, .90), (3.0, .90), (3.0, 1.05), (-3.0, 1.05)], 'X', flank)
        shell.paint(ACCENT, stripe)
    # header window of the flight control, hazard frame around the door
    face = lambda c, n: n.z > .9 and c.z > 2.9
    for x0, x1 in ((-1.9, -.68), (-.60, .60), (.68, 1.9)):
        shell.inset(shell.region([(x0, .86), (x1, .86), (x1, 1.30), (x0, 1.30)], 'Z', face), .035, depth=-.03, rim=FRAME, paint=GLASS, material=2)
    # roof plating between the ribs
    roof = lambda c, n: n.y > .9 and c.y > 1.6
    for z0, z1 in ((-2.80, -1.55), (-1.35, -.13), (.07, 1.29), (1.49, 2.80)):
        for x0, x1 in ((-2.50, -.06), (.06, 2.50)):
            shell.inset(shell.region([(x0, z0), (x1, z0), (x1, z1), (x0, z1)], 'Y', roof), .035, depth=-.02, rim=tone(wall, .72), paint=tone(wall, .92))
    shell.into(g)
    # load-bearing ribs wrap the whole hull
    outer = [(x * 1.028, y + (.06 if y > 0 else -.03)) for x, y in outline]
    core = extrude([(x * .985, y * .985) for x, y in outline], -3.2, 3.2, rib_paint, axis='Z')
    for z in (-2.90, -1.45, -.03, 1.39, 2.90):
        rib = extrude(outer, z - .085, z + .085, rib_paint, axis='Z').difference(core)
        rib.into(g)
    frame = box((0, -.225, 3.02), (4.98, 1.53, .14), '#e2b13c').difference(box((0, -.225, 3.02), (4.66, 1.21, .4), FRAME))
    for s in (-1, 1):
        for k in range(5):
            y = -.86 + .30 * k
            stripe = [(s * a, b) for a, b in ((2.32, y), (2.50, y + .14), (2.50, y + .28), (2.32, y + .14))]
            frame.paint(FRAME, frame.region(stripe[::s], 'Z', lambda c, n: n.z > .9))
    frame.into(g)
    for s in (-1, 1):
        box((s * 2.62, .62, 3.03), (.12, .10, .12), FRAME, bevel=.015).into(g)
        lamp((s * 2.62, .62, 3.085), .045, RED_LAMP, axis='Z', depth=.04).into(g)

    # apron with guide lights in front of the door
    apron = extrude([(-2.60, 2.96), (2.60, 2.96), (2.20, 3.72), (-2.20, 3.72)], -1.08, -.862, '#46525c', axis='Y', bevel=.03)
    top = lambda c, n: n.y > .9
    for s in (-1, 1):
        mark = [(s * 1.50, 3.06), (s * 1.64, 3.06), (s * 1.44, 3.62), (s * 1.30, 3.62)]
        apron.paint('#e2b13c', apron.region(mark[::s], 'Y', top))
    apron.paint(WHITE, apron.region([(-.05, 3.06), (.05, 3.06), (.05, 3.62), (-.05, 3.62)], 'Y', top))
    apron.into(g)
    for s in (-1, 1):
        for k in range(3):
            lamp((s * (2.36 - .13 * k), -.868, 3.12 + .22 * k), .045, GLOW, axis='Y', depth=.035).into(g)

    # inside: light rails, floor marking, consoles, freight
    for s in (-1, 1):
        rail = box((s * 1.20, 1.46, -.40), (.20, .07, 4.70), FRAME)
        rail.inset(lambda c, n: n.y < -.9, .03, depth=-.012, paint=LIT, material=3)
        rail.into(g)
        for z in (-2.55, -1.10, .35, 1.80):
            rib = extrude([(s * a, b) for a, b in ((2.67, -.86), (2.52, -.86), (2.52, .90), (2.05, 1.40), (2.05, 1.52), (2.67, 1.52))][::-s],
                          z - .07, z + .07, '#8b979f', axis='Z')
            rib.into(g)
        box((s * 1.72, -.846, -.35), (.10, .02, 5.0), '#e2b13c').into(g)
    for x, z, paint, turn in ((-2.12, -1.80, '#d9763a', 0), (-2.12, -.40, '#3d8f86', 0), (2.12, .98, '#e6dcc3', 0)):
        container(paint, .66, .62, .92).move((x, -.545, z)).into(g)
    desk = box((2.24, -.50, -1.75), (.46, .72, .90), WHITE, bevel=.03)
    desk.into(g)
    screen = box((2.30, .06, -1.75), (.08, .42, .74), FRAME)
    screen.inset(lambda c, n: n.x < -.9, .03, depth=-.012, paint=GLOW, material=3)
    screen.into(g)
    # rear edge light
    for s in (-1, 1):
        strip = box((s * 2.80, .30, -3.01), (.09, 1.90, .06), FRAME)
        strip.inset(lambda c, n: n.z < -.9, .02, depth=-.008, paint=GLOW, material=3)
        strip.into(g)

    # roof: landing pad, control cabin, vents
    pad = lathe([(1.30, 1.70), (1.30, 1.79), (1.22, 1.82), (1.02, 1.82), (.94, 1.82), (0, 1.82)], 24, [FRAME, METAL, '#46525c', '#e2b13c', '#46525c'],
                center=(-.70, 0, -.62), material=[0, 1, 0, 0, 0])
    middle = lambda c, n: n.y > .9 and (c.x + .70) ** 2 + (c.z + .62) ** 2 < .8
    for bar in ([(-1.08, -1.06), (-.92, -1.06), (-.92, -.18), (-1.08, -.18)], [(-.48, -1.06), (-.32, -1.06), (-.32, -.18), (-.48, -.18)],
                [(-.92, -.70), (-.48, -.70), (-.48, -.54), (-.92, -.54)]):
        pad.paint(WHITE, pad.region(bar, 'Y', middle))
    pad.into(g)
    for k in range(6):
        a = tau * k / 6
        lamp((-.70 + 1.26 * cos(a), 1.80, -.62 + 1.26 * sin(a)), .045, GLOW, axis='Y', depth=.04).into(g)
    cabin = hull([(1.20, 1.66, .56, .62, 1.96, .50, 2.24), (2.30, 1.66, .56, .62, 1.96, .50, 2.24)], wall)
    cabin.inset(lambda c, n: c.y > 1.98 and n.y < .9, .035, depth=-.016, rim=FRAME, paint=GLASS, material=2, individual=True)
    cabin.move((1.45, 0, 0)).into(g)
    tube([(1.70, 2.18, 1.50), (1.70, 2.27, 1.50)], .025, METAL, sides=5, material=1).into(g)
    dish(.18, .06, sides=12, feed=False).rotate(.35, 'X').move((1.70, 2.265, 1.50)).into(g)
    vent = box((1.62, 1.76, -1.55), (1.10, .16, 1.50), '#8b979f', bevel=.025)
    vent.inset(lambda c, n: n.y > .9, .06, depth=-.05, paint=DARK)
    vent.into(g)
    array(box((1.62, 1.815, -2.10), (.98, .03, .10), METAL, material=1), 6, (0, 0, .22)).into(g)

    # the door: five ribbed sections, slides up behind the header
    g.moving_part('hangar_door', (0, 1.6, 3), 'slide')
    door = box((0, -.218, 2.80), (4.80, 1.286, .12), '#3f6d8c')
    front = lambda c, n: abs(n.z) > .9
    for k in range(1, 4):
        door.cut((0, -.861 + .3215 * k, 0), (0, 1, 0), front)
    for x in (-1.2, 0, 1.2):
        door.cut((x, 0, 0), (1, 0, 0), front)
    door.inset(front, .022, depth=-.018, rim=FRAME, individual=True)
    door.inset(lambda c, n: n.z > .9 and -.21 < c.y < .10 and c.z > 2.8, .06, depth=-.012, rim='#3f6d8c', paint=LIT, material=3, individual=True)
    door.paint('#e2b13c', lambda c, n: n.z > .9 and c.y < -.56)
    door.into(g)
    g.part = 'body'
    g.socket('dock', (0, 0, 3))
    return g


STATIONS = {'satellite-comms': satellite, 'satellite-science': satellite, 'station-hub': station_hub,
            'station-habitat': station_habitat, 'station-hangar': station_hangar}
