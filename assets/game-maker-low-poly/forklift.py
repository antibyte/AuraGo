"""Counterweight forklift: mast, carriage and forks, overhead guard, side gates (MIT).

Sized like the real machine (about 1.3 x 2.6 x 3.5 m). The carriage and forks
are the ``forks`` lift node; the side gates keep the two hinged door nodes.
"""
from math import cos, sin, tau
from geometry import Mesh
from solids import box, extrude, lathe, tube, tone
import autokit as kit
from autokit import TRIM, DARK, CHROME, LAMP, TAIL, AMBER, STEEL, RUBBER

YELLOW, MAST, SEAT = '#eda21d', '#2b363c', '#35414a'
FRONT, REAR = .58, -.92


def forklift(entry):
    g = Mesh(entry['id'])
    # counterweight: rounded in plan, sloping top, wells for the steering wheels
    weight = extrude([(-.64, -.50), (-.64, -1.10), (-.55, -1.32), (-.36, -1.43), (.36, -1.43), (.55, -1.32),
                      (.64, -1.10), (.64, -.50)], .24, 1.22, YELLOW, axis='Y', bevel=.055)
    weight = kit.arches(weight, (REAR,), .245, .24, clearance=.065, sides=14)
    weight.paint(DARK, lambda c, n: n.y < -.9)
    face = lambda c, n: n.z < -.9 and c.z < -1.38
    band = weight.region(kit.rect(-.36, .36, .34, .60), 'Z', face)
    weight.paint(MAST, band)
    grille = weight.region(kit.rect(-.26, .26, .74, 1.04), 'Z', face)
    weight.inset(grille, .02, depth=-.03, paint=DARK, rim=MAST)
    weight.into(g)
    for i in range(5):                                        # hazard stripes on the tail
        x = -.30 + i * .15
        extrude([(x - .06, .355), (x + .015, .355), (x + .075, .585), (x, .585)], -1.447, -1.425, YELLOW,
                axis='Z').into(g)
    for y in (.82, .89, .96):
        box((0, y, -1.405), (.46, .028, .02), STEEL, material=1).into(g)
    for s in (-1, 1):
        box((s * .47, 1.02, -1.385), (.11, .20, .06), DARK, bevel=.012).into(g)
        box((s * .47, 1.06, -1.418), (.07, .07, .02), TAIL, material=3).into(g)
        box((s * .47, .975, -1.418), (.07, .06, .02), AMBER, material=1).into(g)
    tube([(0, .46, -1.42), (0, .46, -1.52)], .05, DARK, sides=8).into(g)          # tow pin
    lathe([(.035, -.08), (.035, .08)], 8, STEEL, center=(0, .46, -1.515), material=1).into(g)

    # side tanks and frame between the axles, with a low step plate
    for s in (-1, 1):
        side = extrude([(-.56, .28), (-.56, 1.10), (-.14, 1.10), (-.02, .66), (.16, .50), (.16, .28)],
                       *sorted((s * .36, s * .62)), YELLOW, axis='X', bevel=.03)
        side.into(g)
        box((s * .56, .26, .0), (.20, .08, .42), STEEL, bevel=.012, material=1).into(g)
        front = extrude([(.14, .30), (.14, .62), (.90, .62), (.90, .30)], *sorted((s * .28, s * .40)), MAST,
                        axis='X', bevel=.02)
        front.into(g)
        # front fender arching over the drive wheel
        kit.flare(*sorted((s * .38, s * .68)), FRONT, .36, .40, .07, YELLOW, start=18, end=168, steps=6).into(g)
        box((s * .42, .66, .18), (.11, .24, .10), YELLOW, bevel=.02).into(g)
    box((0, .46, .04), (.76, .10, 1.18), MAST).into(g)                          # operator floor
    for z in (-.10, .06, .22, .38):
        box((0, .515, z), (.62, .016, .07), STEEL, material=1).into(g)
    box((0, .80, -.40), (.76, .62, .34), YELLOW, bevel=.04).into(g)             # engine hood under the seat
    box((0, .80, .66), (.74, .52, .14), MAST, bevel=.035).into(g)               # dash cowl
    box((0, .36, FRONT), (.84, .14, .14), TRIM).into(g)
    box((0, .245, REAR), (.66, .09, .09), TRIM).into(g)
    box((0, .34, REAR), (.20, .12, .20), TRIM).into(g)

    # seat, wheel, levers
    box((0, 1.16, -.34), (.46, .11, .44), SEAT, bevel=.045).into(g)
    box((0, 1.44, -.56), (.44, .52, .12), SEAT, bevel=.045, rotation=kit.tilt(-.14)).into(g)
    for s in (-1, 1):
        box((s * .27, 1.28, -.34), (.07, .06, .34), DARK, bevel=.012).into(g)
        box((s * .27, 1.19, -.42), (.05, .14, .07), DARK).into(g)
    tube([(0, .96, .62), (0, 1.24, .29)], .035, DARK, sides=6).into(g)
    ring = [(.17 * cos(tau * i / 10), 1.24 + .09 * sin(tau * i / 10), .29 + .12 * sin(tau * i / 10))
            for i in range(10)]
    tube(ring, .022, DARK, sides=5, closed=True).into(g)
    for a, b in ((ring[0], ring[5]), (ring[2], ring[7])):
        tube([a, b], .013, DARK, sides=4).into(g)
    for x in (.18, .28):
        tube([(x, 1.02, .66), (x, 1.28, .56)], .016, STEEL, sides=5, material=1).into(g)
        lathe([(0, -.035), (.035, 0), (0, .035)], 7, TAIL if x < .2 else '#22282c', center=(x, 1.30, .55)).into(g)

    # overhead guard
    for s in (-1, 1):
        tube([(s * .53, .58, .72), (s * .55, 1.30, .72), (s * .52, 2.12, .46)], .042, MAST, sides=6).into(g)
        tube([(s * .55, 1.10, -.60), (s * .52, 2.12, -.66)], .042, MAST, sides=6).into(g)
        box((s * .52, 2.15, -.11), (.09, .09, 1.24), MAST, bevel=.02).into(g)
        # work lamps on the front posts
        box((s * .63, 1.86, .60), (.13, .13, .11), DARK, bevel=.02).into(g)
        box((s * .63, 1.86, .662), (.09, .09, .02), LAMP, material=3).into(g)
        tube([(s * .53, 1.86, .57), (s * .62, 1.86, .59)], .02, DARK, sides=4).into(g)
    for z in (.48, -.70):
        box((0, 2.15, z), (1.06, .085, .09), MAST, bevel=.02).into(g)
    for x in (-.30, -.10, .10, .30):
        box((x, 2.165, -.11), (.07, .035, 1.16), MAST).into(g)
    lathe([(.09, 0), (.09, .03), (0, .03)], 10, DARK, center=(.30, 2.18, -.62)).into(g)
    lathe([(.07, 0), (.065, .09), (.04, .125), (0, .13)], 10, AMBER, center=(.30, 2.205, -.62), material=3).into(g)

    # mast: outer channels, nested inner stage, crossheads, chains and cylinders
    for s in (-1, 1):
        box((s * .42, 1.33, .965), (.10, 2.46, .13), MAST, bevel=.018).into(g)
        box((s * .34, 1.40, 1.01), (.07, 2.50, .08), '#56656d', material=1).into(g)
        tube([(s * .30, .50, .32), (s * .42, .95, .93)], .045, MAST, sides=7).into(g)
        tube([(s * .36, .72, .63), (s * .42, .95, .93)], .027, CHROME, sides=7, material=1).into(g)
        box((s * .45, .34, .86), (.14, .18, .22), MAST).into(g)
        for z in (.945, 1.035):                             # chains running over their sheaves
            tube([(s * .17, 2.32 if z < 1 else 1.0, z), (s * .17, 2.68, z)], .016, '#171d20', sides=4).into(g)
        lathe([(0, -.03), (.07, -.03), (.07, .03), (0, .03)], 10, STEEL, axis='X', center=(s * .17, 2.66, .99),
              material=1).into(g)
    for y, z, size in ((.22, .96, .20), (1.30, .93, .10), (2.48, .93, .14)):
        box((0, y, z), (.80, size, .08), MAST, bevel=.015).into(g)
    box((0, 2.60, .99), (.74, .09, .08), MAST, bevel=.015).into(g)
    tube([(0, .25, .90), (0, 1.75, .90)], .075, MAST, sides=10).into(g)
    tube([(0, 1.72, .90), (0, 2.46, .90)], .048, CHROME, sides=8, material=1).into(g)
    tube([(.09, .7, .86), (.12, 1.5, .84), (.09, 2.2, .87)], .018, '#171d20', sides=4, smooth=3).into(g)

    for s in (-1, 1):                                        # half-height side gates
        g.moving_part('door_%d' % s, (s * .60, 1.20, .70), 'hinge', (0, 1, 0))
        frame = [(s * .605, .99, .68), (s * .605, 1.48, .68), (s * .605, 1.48, -.02), (s * .605, 1.30, -.13),
                 (s * .605, .99, -.13)]
        tube(frame, .025, YELLOW, sides=5, closed=True).into(g)
        box((s * .605, 1.10, .275), (.022, .20, .80), YELLOW).into(g)
        for z in (.45, .27, .09):
            box((s * .605, 1.34, z), (.018, .30, .022), DARK).into(g)
        for y in (1.08, 1.40):
            tube([(s * .54, y, .715), (s * .615, y, .68)], .024, DARK, sides=6).into(g)
        box((s * .63, 1.36, -.07), (.03, .09, .05), DARK).into(g)
    g.part = 'body'

    g.moving_part('forks', (0, .20, 1.20), 'lift')
    for y in (.24, .58):
        box((0, y, 1.085), (.98, .11, .05), MAST, bevel=.012).into(g)
    for x in (-.42, .42):
        box((x, .44, 1.075), (.07, .56, .045), MAST).into(g)
    for x in (-.45, -.15, .15, .45):                         # load backrest
        box((x, .84, 1.085), (.035, .46, .03), MAST).into(g)
    box((0, 1.07, 1.085), (.95, .055, .04), MAST).into(g)
    for x in (-.27, .27):
        fork = extrude([(1.11, .015), (2.10, .015), (2.10, .035), (1.80, .085), (1.175, .085), (1.175, .66),
                        (1.11, .66)], x - .065, x + .065, '#98a5ab', axis='X', material=1, bevel=.008)
        fork.into(g)
        box((x, .60, 1.115), (.15, .09, .045), DARK).into(g)
    g.part = 'body'

    for side in (-1, 1):
        kit.wheel(g, 0, side, FRONT, .55, .36, style='steel', paint=YELLOW, width=.27, sides=16, rim_ratio=.55)
    for side in (-1, 1):
        kit.wheel(g, 1, side, REAR, .44, .245, style='steel', paint=YELLOW, width=.20, sides=14, rim_ratio=.55)
    g.socket('driver', (0, 1.30, -.36))
    g.socket('passenger', (.30, 1.30, -.36))
    kit.exhaust(g, -.40, .34, -1.20, -1.46, .045, STEEL)
    g.socket('exhaust', (-.40, .34, -1.46))
    return g
