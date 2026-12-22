"""Six submarines of the maritime pack, one construction per type (MIT).

Public parts: ``propeller`` (rotates around Z) and ``hatch`` (hinged at its front
edge, so the lid swings up and forward). Sockets bow, stern, bubbles, pilot and
torpedo-*; origin is the centre of the pressure hull.
"""
from math import sin, cos, pi, tau, radians
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, loft, superellipse, around, tone
from starships import DARK, FRAME, METAL, PALE, GLASS, LIT, RED_LAMP, hull, lamp, up, right, left
from aircraft import fuselage, wing, upright, both_sides

BRASS, COPPER = '#c39a45', '#96552f'


# -- kit --------------------------------------------------------------------------

def aimed(solid, direction, at):
    """Turn a solid built along +Z into ``direction`` and move it to ``at``."""
    return solid.transform(Vector((0, 0, 1)).rotation_difference(Vector(direction)).to_matrix(), at)


def along(rows, z):
    """Interpolated fuselage row (half width, half height, centre y) at z."""
    for a, b in zip(rows, rows[1:]):
        if a[0] <= z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return tuple(p + (q - p) * t for p, q in zip(a[1:], b[1:]))
    raise ValueError(z)


def skin(rows, power, z, y):
    """Outer x of a superelliptic hull at height y."""
    w, h, cy = along(rows, z)
    v = min(1.0, abs(y - cy) / h) ** (1 / power)
    return w * max(0.0, 1 - v * v) ** (power / 2)


def belt(rows, power, z, width, grow, paint, sides, material=0):
    """Raised band around the hull, following its section."""
    w, h, cy = along(rows, z)
    ring = lambda g: superellipse(w + g, h + g, sides, power, (0, cy))
    return loft([z - width / 2, z - width * .32, z + width * .32, z + width / 2], [ring(-.02), ring(grow), ring(grow), ring(-.02)], paint,
                material=material, caps=False)


def porthole(r, rim=BRASS, bolts=0, sides=12, material=1, depth=.35):
    """Round window looking along +Z: bolted ring with recessed glass."""
    window = lathe([(r * 1.32, -r * depth), (r * 1.32, r * .10), (r * 1.18, r * .22), (r, r * .16), (r * .96, r * .02), (0, r * .08)], sides,
                   [rim, rim, rim, FRAME, GLASS], axis='Z', material=[material, material, material, 0, 2])
    for k in range(bolts):
        a = tau * (k + .5) / bolts
        window.add(box((r * 1.25 * cos(a), r * 1.25 * sin(a), r * .18), (r * .12, r * .12, r * .14), PALE, material=1))
    return window


def set_in(g, item, body, origin, direction, lift=0.0):
    """Put a part built along +Z onto the hull where a ray meets it, facing along the surface normal."""
    point, normal = body.hit(origin, direction)
    aimed(item, normal, point + normal * lift).into(g)


def spotlight(r, shell=FRAME):
    """Lamp housing looking along +Z."""
    return lathe([(0, -r * 1.5), (r * .62, -r * 1.25), (r, -r * .2), (r, r * .25), (r * .84, r * .25), (r * .78, r * .08), (0, r * .14)], 10,
                 [shell, shell, PALE, PALE, FRAME, LIT], axis='Z', material=[0, 0, 1, 1, 0, 3])


def duct(r, length, paint, thick=.12, sides=18, lip=None):
    """Open ring around Z with a rounded inlet, centred on the origin."""
    h, t = length / 2, r * thick
    return lathe([(r, -h), (r + t * .5, -h), (r + t, -h * .1), (r + t, h * .55), (r + t * .55, h), (r + t * .1, h * .8), (r, h * .3)], sides,
                 [paint, paint, paint, lip or paint, lip or paint, FRAME, FRAME], axis='Z', closed=True)


def screw(radius, blades, paint=BRASS, hub=.2, skew=.45, material=1):
    """Marine propeller: broad, skewed blades with real pitch around a coned hub."""
    rings = []
    for t, chord, pitch in ((hub * .8, .34, 62), (.42, .58, 47), (.70, .66, 34), (.90, .46, 27), (1.0, .16, 24)):
        a = radians(pitch)
        d, n = Vector((0, cos(a), -sin(a))), Vector((0, sin(a), cos(a)))
        shift = skew * (t - hub) ** 2
        thick = .028 * (1.25 - t)
        rings.append([Vector((t, 0, 0)) * radius + (d * (chord * u - shift) + n * v) * radius
                      for u, v in ((-.5, 0), (0, -thick), (.5, 0), (0, thick))])
    count = len(rings) - 1
    blade = Solid([v for r in rings for v in r],
                  [(k * 4 + i, k * 4 + (i + 1) % 4, k * 4 + 4 + (i + 1) % 4, k * 4 + 4 + i) for k in range(count) for i in range(4)]
                  + [(3, 2, 1, 0), tuple(count * 4 + i for i in range(4))], paint, material).recalc()
    whole = around(blade, blades, 'Z', start=pi / 2)
    h = hub * radius
    return whole.add(lathe([(h * .8, h * 1.2), (h, h * .7), (h, -h * .8), (h * .6, -h * 1.7), (0, -h * 2.1)], 10, paint, axis='Z', material=material))


def set_propeller(g, z, radius, blades, paint=BRASS, y=0, **more):
    g.moving_part('propeller', (0, y, z), 'rotate', (0, 0, 1))
    screw(radius, blades, paint, **more).move((0, y, z)).into(g)
    g.part = 'body'


def set_hatch(g, y, z, r, paint, trim, height=None):
    """Round lid with a hand wheel over a dark opening; hinged at the front edge."""
    h = height or r * .30
    lathe([(r * 1.16, -h * 1.6), (r * 1.16, -h * .1), (r * 1.06, 0), (r * .82, 0), (r * .82, -h * .5), (0, -h * .5)], 14,
          [trim, trim, FRAME, FRAME, DARK], center=(0, y, z)).into(g)
    for s in (-1, 1):
        box((s * r * .32, y - h * .1, z + r * 1.22), (r * .16, h * .9, r * .30), FRAME, bevel=r * .03).into(g)
    g.moving_part('hatch', (0, y + h * .25, z + r * 1.18), 'hinge', (1, 0, 0))
    lathe([(r * 1.02, .004), (r * 1.06, h * .45), (r * .90, h * .85), (r * .5, h * 1.08), (0, h * 1.12)], 14, [FRAME, paint, paint, paint],
          center=(0, y, z)).into(g)
    box((0, y + h * .32, z + r * 1.06), (r * .44, h * .42, r * .34), FRAME, bevel=r * .03).into(g)
    lathe([(r * .40, h * 1.42), (r * .46, h * 1.52), (r * .40, h * 1.62), (r * .34, h * 1.52)], 12, METAL, center=(0, y, z), material=1, closed=True).into(g)
    box((0, y + h * 1.50, z), (r * .78, h * .16, r * .09), METAL, material=1).into(g)
    box((0, y + h * 1.50, z), (r * .09, h * .13, r * .78), METAL, material=1).into(g)
    lathe([(r * .07, h), (r * .07, h * 1.5)], 6, METAL, center=(0, y, z), material=1).into(g)
    g.part = 'body'


def claw_arm(g, points, r, paint, grip=1.0):
    """Jointed manipulator ending in a two-finger claw."""
    p = [Vector(x) for x in points]
    for a, b in zip(p, p[1:]):
        tube([a, b], [r, r * .8], paint, sides=7).into(g)
    for q in p[:-1]:
        lathe([(0, -r * 1.5), (r * 1.25, -r * 1.3), (r * 1.25, r * 1.3), (0, r * 1.5)], 8, METAL, axis='X', material=1).move(q).into(g)
    way = (p[-1] - p[-2]).normalized()
    side = way.cross(Vector((0, 1, 0))).normalized()
    tip = p[-1]
    aimed(lathe([(r * .9, -r), (r * 1.2, 0), (r * .7, r * .8)], 7, METAL, axis='Z', material=1), way, tip).into(g)
    for s in (-1, 1):
        tube([tip + way * r * .5, tip + side * s * r * 2.0 * grip + way * r * 2.2, tip + side * s * r * .7 + way * r * 4.6], [r * .62, r * .55, r * .22],
             METAL, sides=5, material=1).into(g)


def sockets(g, bow, stern, bubbles, pilot, torpedo):
    g.socket('bow', (0, 0, bow))
    g.socket('stern', (0, 0, stern))
    g.socket('bubbles', (0, 0, bubbles))
    g.socket('pilot', pilot)
    for s in (-1, 1):
        g.socket('torpedo-' + str(s), (s * torpedo[0], torpedo[1], torpedo[2]))
    return g, None, None


# -- small craft --------------------------------------------------------------------

def diving_capsule(entry):
    """One-man bathyscaphe: pressure sphere with a big bolted port, side ballast tanks, skids."""
    g = Mesh(entry['id'])
    paint, cream = '#e2692a', '#f1e7d3'
    lathe([(.36, .815), (.455, .728), (.53, .58), (.56, .40), (.548, .27), (.52, .19), (.50, .13), (.42, -.12), (.40, -.55), (.33, -.86), (.17, -1.06),
           (0, -1.10)], 18, [paint, paint, paint, paint, FRAME, cream, cream, paint, paint, cream, FRAME], axis='Z').into(g)
    porthole(.345, METAL, 12, 18, depth=.3).move((0, 0, .80)).into(g)
    lathe([(.335, .81), (.30, .91), (.20, .99), (0, 1.02)], 18, GLASS, axis='Z', material=2).into(g)
    for s in (-1, 1):
        way = Vector((s * .80, .30, .12)).normalized()
        aimed(porthole(.125, METAL, 6, 10), way, Vector((0, 0, .40)) + way * .555).into(g)
        # ballast tank with straps and brackets
        lathe([(0, .55), (.10, .52), (.165, .42), (.175, .32), (.175, -.62), (.165, -.72), (.10, -.82), (0, -.85)], 12, cream, axis='Z',
              center=(s * .61, .06, 0)).into(g)
        for z in (.18, -.46):
            lathe([(.176, z - .035), (.195, z - .03), (.195, z + .03), (.176, z + .035)], 12, paint, axis='Z', center=(s * .61, .06, 0), closed=True).into(g)
            box((s * .45, .06, z), (.26, .07, .08), FRAME, bevel=.012).into(g)
        lathe([(.035, 0), (.035, .05), (.06, .05), (.06, .075), (0, .08)], 7, RED_LAMP if s < 0 else METAL, center=(s * .61, .22, -.14), material=0).into(g)
        # skid with struts
        tube([(s * .40, -.50, .86), (s * .40, -.625, .68), (s * .40, -.645, .4), (s * .40, -.645, -.86)], .035, METAL, sides=7, material=1, smooth=2).into(g)
        for z0, z1 in ((.42, .36), (-.55, -.45)):
            tube([(s * .40, -.64, z0), (s * .26, -.34, z1)], .026, FRAME, sides=6).into(g)
    for z in (.40, -.60):
        tube([(-.40, -.645, z), (.40, -.645, z)], .024, FRAME, sides=6).into(g)
    # stern: duct on a cross of fins, screw inside
    duct(.27, .24, paint, .14, 16, cream).move((0, 0, -1.17)).into(g)
    around(box((0, .21, -1.04), (.03, .20, .20), FRAME, bevel=.008), 4, 'Z', start=pi / 4).into(g)
    set_propeller(g, -1.19, .245, 3, BRASS)
    # neck, hatch, lifting eye, lamps on a bar over the port
    lathe([(.27, .44), (.25, .60)], 14, paint, center=(0, 0, .36)).into(g)
    set_hatch(g, .625, .36, .20, cream, paint, .055)
    tube([(0, .40, -.18), (0, .60, -.18), (0, .60, -.34), (0, .36, -.36)], .03, METAL, sides=6, smooth=2, material=1).into(g)
    tube([(-.34, .40, .66), (-.30, .52, .78), (.30, .52, .78), (.34, .40, .66)], .022, FRAME, sides=6).into(g)
    for x in (-.22, .22):
        spotlight(.075, paint).move((x, .57, .84)).into(g)
        tube([(x, .52, .78), (x, .57, .78)], .02, FRAME, sides=5).into(g)
    claw_arm(g, [(.32, -.34, .66), (.44, -.47, .86), (.22, -.44, 1.05)], .036, cream)
    return sockets(g, 1.2, -1.2, -1.36, (0, .1, .36), (.375, -.3, .96))


def research_sub(entry):
    """Deep-sea research boat: acrylic dome, two arms, sample basket, sail, ducted thrusters."""
    g = Mesh(entry['id'])
    paint, navy, ivory = '#f2b32b', '#27465f', '#f2ecdc'
    rows = [(-2.42, .26, .28, .10), (-1.75, .60, .60, .05), (-.75, .86, .84, 0), (.95, .92, .88, 0), (1.70, .84, .82, 0), (2.02, .68, .68, 0)]
    power = .72
    body = fuselage(rows, paint, 18, power)
    body.cut((0, -.34, 0), (0, 1, -.05))
    body.paint(navy, lambda c, n: c.y - .05 * c.z < -.34)
    body.cut((0, -.24, 0), (0, 1, -.05))
    body.paint(ivory, lambda c, n: -.34 < c.y - .05 * c.z < -.24)
    for s in (-1, 1):
        side = right if s > 0 else left
        body.inset(body.region([(-1.05, .10), (-.35, .10), (-.35, .52), (-1.05, .52)], 'X', side), .018, rim=FRAME)
    body.into(g)
    lathe([(.655, 1.96), (.72, 1.98), (.735, 2.08), (.69, 2.14), (.625, 2.12)], 20, METAL, axis='Z', material=1, closed=True).into(g)
    around(box((0, .70, 2.12), (.05, .05, .06), PALE, material=1), 16, 'Z').into(g)
    lathe([(.63, 2.08), (.595, 2.27), (.49, 2.45), (.30, 2.58), (0, 2.63)], 20, GLASS, axis='Z', material=2).into(g)
    for s in (-1, 1):
        for z in (.98, .30):
            set_in(g, porthole(.16, METAL, 8, depth=.6), body, (s * 2, .24, z), (-s, 0, 0), .014)
        # thruster pod on a stub wing
        fairing = wing([(.55, .02, -1.02, -1.92, .16), (1.14, .02, -1.12, -1.82, .11)], navy)
        (fairing if s > 0 else fairing.mirrored()).into(g)
        duct(.245, .42, paint, .16, 14, ivory).move((s * 1.20, .02, -1.46)).into(g)
        lathe([(0, .22), (.075, .14), (.085, -.10), (0, -.24)], 8, FRAME, axis='Z', center=(s * 1.20, .02, -1.46)).into(g)
        around(box((0, .16, 0), (.018, .20, .10), METAL, material=1).rotate(.6, 'Y'), 4, 'Z').move((s * 1.20, .02, -1.42)).into(g)
        # landing skid
        tube([(s * .62, -.92, 1.86), (s * .62, -1.11, 1.55), (s * .62, -1.13, 1.1), (s * .62, -1.13, -1.35)], .062, METAL, sides=8, material=1, smooth=2).into(g)
        for z in (1.02, -.75):
            tube([(s * .62, -1.12, z), (s * .46, -.66, z + .05)], .05, navy, sides=6, flat=1.6).into(g)
        claw_arm(g, [(s * .56, -.50, 1.76), (s * .86, -.66, 2.12), (s * .50, -.62, 2.60)], .058, ivory)
    # sample basket under the dome
    for y in (-1.02, -.86):
        for a, b in (((-.42, 2.36), (.42, 2.36)), ((.42, 2.36), (.42, 1.72)), ((.42, 1.72), (-.42, 1.72)), ((-.42, 1.72), (-.42, 2.36))):
            tube([(a[0], y, a[1]), (b[0], y, b[1])], .020, FRAME, sides=4).into(g)
    for x, z in ((-.42, 2.36), (.42, 2.36), (-.42, 1.72), (.42, 1.72), (0, 2.36)):
        tube([(x, -1.03, z), (x, -.84, z)], .020, FRAME, sides=4).into(g)
    box((0, -1.03, 2.04), (.84, .025, .64), navy).into(g)
    for z in (1.76, 1.50):
        tube([(0, -1.02, z), (0, -.72, z - .08)], .045, FRAME, sides=5).into(g)
    lathe([(.07, -1.02), (.07, -.80), (0, -.80)], 8, [ivory, paint], center=(-.24, 0, 2.06)).into(g)
    lathe([(0, -1.02), (.12, -.99), (.10, -.88), (0, -.86)], 6, '#8a7a68', center=(.16, 0, 2.08)).into(g)
    # sail with hatch, mast and lamp bar
    sail = loft([.62, .92, 1.10], [superellipse(w, l, 14, .8, (0, c)) for w, l, c in ((.40, .80, -.18), (.36, .70, -.20), (.31, .62, -.22))], navy, axis='Y')
    sail.cut((0, .98, 0), (0, 1, 0))
    sail.paint(ivory, lambda c, n: c.y > .98)
    sail.into(g)
    set_hatch(g, 1.125, -.06, .215, paint, navy, .06)
    tube([(0, 1.05, -.62), (0, 1.48, -.70)], [.026, .014], METAL, sides=6, material=1).into(g)
    lamp((0, 1.47, -.70), .035, RED_LAMP, axis='Y', depth=.06).into(g)
    tube([(-.52, .62, 1.62), (-.50, .86, 1.80), (.50, .86, 1.80), (.52, .62, 1.62)], .032, FRAME, sides=6).into(g)
    for x in (-.42, -.14, .14, .42):
        spotlight(.085, paint).move((x, .95, 1.86)).into(g)
        box((x, .88, 1.81), (.05, .10, .05), FRAME).into(g)
    # tail: cross fins carry the propeller duct
    fins = upright([(.10, -1.72, -2.62, .10), (.60, -2.16, -2.76, .06)], navy)
    around(fins, 4, 'Z').move((0, .08, 0)).into(g)
    duct(.57, .40, paint, .11, 20, ivory).move((0, .08, -2.66)).into(g)
    set_propeller(g, -2.66, .535, 4, BRASS, y=.08)
    for s, colour in ((1, '#2fbf62'), (-1, RED_LAMP)):
        set_in(g, lamp((0, 0, -.012), .042, colour, axis='Z', depth=.05), body, (s * 2, .02, .66), (-s, 0, 0))
    return sockets(g, 2.8, -2.8, -3.0, (0, .1, 1.6), (.7, -.3, 2.24))


def tandem_sub(entry):
    """Two-seat underwater glider: slim body, two bubble canopies, wings with thrusters."""
    g = Mesh(entry['id'])
    paint, ivory, accent = '#1e9a95', '#f3ede0', '#f0863a'
    rows = [(-2.06, .09, .10, .10), (-1.45, .24, .26, .06), (-.55, .43, .40, .0), (.55, .48, .42, -.02), (1.25, .42, .36, -.05), (1.80, .25, .22, -.10),
            (2.10, .06, .05, -.14)]
    body = fuselage(rows, paint, 16, .85)
    body.cut((0, -.10, 0), (0, 1, .02))
    body.paint(ivory, lambda c, n: c.y + .02 * c.z < -.10)
    body.cut((0, -.04, 0), (0, 1, .02))
    body.paint(accent, lambda c, n: -.10 < c.y + .02 * c.z < -.04)
    body.into(g)
    hull([(-1.30, .05, .10, .16, .16, .06, .22), (-.72, .05, .30, .43, .20, .30, .44), (.12, .05, .34, .46, .20, .32, .44), (.52, .05, .26, .38, .16, .18, .30)],
         paint).into(g)
    for z, y, r in ((.93, .345, .345), (-.20, .455, .37)):       # two seats, the rear one higher
        lathe([(r + .16, y - .27), (r + .10, y - .12), (r + .045, y - .02)], 18, paint, center=(0, 0, z)).into(g)
        lathe([(r + .02, y - .05), (r + .062, y - .02), (r + .062, y + .018), (r + .04, y + .045), (r - .015, y + .045)], 18, ivory, center=(0, 0, z), closed=True).into(g)
        around(box((0, y + .042, r + .024), (.034, .026, .034), METAL, material=1), 12, 'Y').move((0, 0, z)).into(g)
        lathe([(r, y + .02), (r * .985, y + .11), (r * .84, y + .25), (r * .54, y + .35), (.17, y + .39)] + ([(0, y + .40)] if z > 0 else []), 18,
              GLASS, center=(0, 0, z), material=2).into(g)
    set_hatch(g, .870, -.20, .145, accent, ivory, .045)
    # wings with winglets and slung thrusters
    blade = wing([(.30, -.08, .62, -.70, .17), (.72, -.10, .22, -.74, .12), (1.10, -.12, -.18, -.76, .07)], paint)
    for x in (.90, .99):
        blade.cut((x, 0, 0), (1, 0, 0))
    blade.paint(accent, lambda c, n: .90 < c.x < .99)
    flap = blade.region([(.50, -.69), (.86, -.715), (.86, -.56), (.50, -.53)], 'Y', up)
    blade.inset(flap, .012, rim=FRAME)
    blade.pair().into(g)
    upright([(-.20, -.42, -.84, .05), (.0, -.20, -.80, .06), (.26, -.52, -.86, .03)], ivory).move((1.10, -.10, 0)).pair().into(g)
    for s in (-1, 1):
        duct(.145, .30, ivory, .2, 12, accent).move((s * .72, -.34, -.32)).into(g)
        lathe([(0, .15), (.05, .09), (.055, -.08), (0, -.17)], 7, FRAME, axis='Z', center=(s * .72, -.34, -.32)).into(g)
        around(box((0, .095, 0), (.012, .12, .06), METAL, material=1).rotate(.6, 'Y'), 3, 'Z').move((s * .72, -.34, -.29)).into(g)
        box((s * .72, -.145, -.32), (.045, .13, .20), paint, bevel=.012).into(g)
        spotlight(.062, ivory).move((s * .27, -.10, 1.74)).into(g)
        tube([(s * .36, -.70, 1.02), (s * .36, -.86, .80), (s * .36, -.88, .5), (s * .36, -.88, -.80)], .036, METAL, sides=7, material=1, smooth=2).into(g)
        for z in (.42, -.55):
            tube([(s * .36, -.87, z), (s * .27, -.32, z + .04)], .032, ivory, sides=6, flat=1.5).into(g)
        lamp((s * 1.115, -.10, -.36), .028, RED_LAMP if s < 0 else '#2fbf62', out=s, depth=.04).into(g)
    # tail fins and screw
    upright([(0, -1.02, -1.92, .10), (.30, -1.42, -1.98, .08), (.96, -1.80, -2.08, .035)], paint).move((0, .16, 0)).into(g)
    upright([(0, -1.30, -1.92, .08), (.46, -1.66, -2.0, .04)], ivory).scale((1, -1, 1)).move((0, .0, 0)).into(g)
    wing([(.08, .06, -1.22, -1.94, .08), (.62, .06, -1.62, -2.02, .04)], ivory).pair().into(g)
    lathe([(.10, -2.03), (.075, -2.16)], 10, METAL, axis='Z', center=(0, .10, 0), material=1).into(g)
    set_propeller(g, -2.15, .36, 3, BRASS, y=.10)
    return sockets(g, 2.1, -2.1, -2.34, (0, .30, .93), (.55, -.3, 1.68))


# -- large boats --------------------------------------------------------------------

def torpedo_sub(entry):
    """Ocean-going attack boat of the 1940s: saddle tanks, slotted casing, deck gun, periscopes."""
    g = Mesh(entry['id'])
    paint, red, deck, accent = '#33506b', '#8f3d2c', '#3c464c', '#e58a2e'
    rows = [(-6.45, .10, .20, .06), (-5.55, .44, .52, .02), (-3.60, .98, .98, -.04), (-1.0, 1.24, 1.18, -.08), (2.0, 1.24, 1.18, -.08), (4.40, .92, 1.00, -.02),
            (5.70, .50, .78, .08), (6.48, .09, .42, .30)]
    body = fuselage(rows, paint, 18, .95)
    rake(body)
    body.cut((0, -.10, 0), (0, 1, 0))
    body.paint(red, lambda c, n: c.y < -.10)
    body.into(g)
    # saddle tanks
    tank = fuselage([(-3.4, .10, .12, 0), (-2.7, .38, .42, 0), (-1.4, .52, .56, 0), (1.6, .52, .56, 0), (2.9, .36, .40, 0), (3.6, .08, .10, 0)], paint, 12, .95)
    tank.cut((0, .22, 0), (0, 1, 0))
    tank.paint(red, lambda c, n: c.y < .22)
    tank.move((1.10, -.32, 0)).pair().into(g)
    box((0, -1.28, -.3), (.34, .20, 8.2), red, bevel=.04).into(g)
    # deck casing with flood slots and planking
    casing = hull([(-6.30, .10, .06, .10, .22, .09, .44), (-5.2, .20, .26, .36, .62, .32, .74), (-3.4, .50, .50, .60, 1.00, .54, 1.12),
                   (-1.0, .80, .66, .74, 1.12, .68, 1.24), (2.2, .80, .66, .74, 1.14, .68, 1.27), (4.4, .60, .48, .56, 1.12, .50, 1.27),
                   (5.8, .40, .22, .30, 1.10, .26, 1.32), (6.55, .30, .04, .07, 1.10, .06, 1.42)], paint)
    rake(casing)
    for x in (-.48, -.32, -.16, .16, .32, .48):
        casing.cut((x, 0, 0), (1, 0, 0), lambda c, n: n.y > .7)
    casing.paint(deck, lambda c, n: n.y > .7)
    casing.paint(tone(deck, 1.22), lambda c, n: n.y > .7 and (abs(c.x) < .16 or .32 < abs(c.x) < .48))
    for s in (-1, 1):
        side = right if s > 0 else left
        for z in (-3.3, -2.45, 1.75, 2.60, 3.45, 4.30):
            casing.inset(casing.region([(z, .94), (z + .52, .94), (z + .52, 1.05), (z, 1.05)], 'X', side), .012, depth=-.03, rim=paint, paint=DARK)
    casing.into(g)
    for z in (-3.9, -2.6, 1.55, 3.9):
        box((0, casing_top(z) + .015, z), (.46, .05, .46), PALE if z > 3 else FRAME, bevel=.015).into(g)
    # conning tower with bulwark, wintergarten rail and orange band
    plan = lambda w, l, c: superellipse(w, l, 14, .85, (0, c))
    tower = loft([1.15, 1.55, 1.98, 2.10, 2.42, 2.62], [plan(.62, 1.42, -.30), plan(.56, 1.26, -.24), plan(.54, 1.20, -.22), plan(.54, 1.19, -.22),
                                                      plan(.56, 1.18, -.20), plan(.60, 1.22, -.18)], [paint, paint, accent, paint, paint], axis='Y')
    tower.inset(lambda c, n: n.y > .9, .06, depth=-.26, rim=PALE, paint=deck)
    tower.into(g)
    for s in (-1, 1):
        for z in (.30, -.10):
            porthole(.10, METAL, 0, 10).rotate(s * pi / 2, 'Y').move((s * .555, 2.27, z)).into(g)
        tube([(s * .52, 2.62, -1.0), (s * .50, 2.95, -1.08), (s * .30, 2.95, -1.46), (0, 2.95, -1.54)], .026, METAL, sides=5, material=1).into(g)
        tube([(s * .30, 2.95, -1.46), (s * .30, 2.42, -1.30)], .024, METAL, sides=5, material=1).into(g)
        # bow planes, stern planes, net-cable guards
        wing([(.60, -.10, 4.62, 3.72, .14), (2.66, -.10, 4.36, 3.80, .07)], paint).scale((s, 1, 1)).into(g)
        wing([(.20, .04, -4.75, -5.80, .16), (1.72, .04, -5.20, -5.82, .07)], paint).scale((s, 1, 1)).into(g)
        for y, x in ((.10, .43), (-.34, .41)):
            end = 5.42 if y > 0 else 5.12
            lathe([(.17, 4.7), (.17, end), (.125, end), (.125, end - .2), (0, end - .2)], 10, [red if y < 0 else paint, METAL, DARK, DARK], axis='Z',
                  center=(s * x, y, 0), material=[0, 1, 0, 0]).into(g)
        set_in(g, lamp((0, 0, -.015), .055, RED_LAMP if s < 0 else '#2fbf62', axis='Z', depth=.075), tower, (s * 2, 1.86, .30), (-s, 0, 0))
    set_hatch(g, 2.46, -.42, .27, PALE, paint, .075)
    for x, z, h in ((0, .28, 4.05), (0, .62, 3.62)):
        tube([(x, 2.3, z), (x, 3.0, z)], .10, paint, sides=9).into(g)
        tube([(x, 2.95, z), (x, h - .22, z)], .050, METAL, sides=8, material=1).into(g)
        box((x, h - .10, z + .03), (.12, .24, .16), FRAME, bevel=.025).into(g)
        box((x, h - .07, z + .115), (.07, .08, .012), GLASS, material=2).into(g)
    # deck gun
    lathe([(.30, 1.24), (.26, 1.36), (.15, 1.42), (.13, 1.62)], 10, FRAME, center=(0, 0, 2.75)).into(g)
    box((0, 1.70, 2.72), (.26, .24, .62), PALE, bevel=.04).into(g)
    lathe([(.085, 2.95), (.075, 3.35), (.055, 3.38), (.045, 4.18), (.060, 4.20), (.060, 4.30), (.03, 4.30), (.03, 4.2), (0, 4.2)], 9,
          [METAL, METAL, METAL, METAL, FRAME, FRAME, DARK, DARK], axis='Z', center=(0, 1.72, 0), material=[1, 1, 1, 1, 0, 0, 0, 0]).into(g)
    for s in (-1, 1):
        extrude([(2.98, 1.46), (3.06, 1.46), (3.02, 2.02), (2.94, 2.02)], s * .09, s * .36, PALE, axis='X', bevel=.012).into(g)
    # net cutter, jumping wires, rudder, screw
    teeth = [(6.10, 1.34), (6.52, 1.40)]
    for k in range(4):
        teeth += [(6.50 - .11 * k, 1.72 - .035 * k), (6.42 - .11 * k, 1.58 - .03 * k)]
    extrude(teeth, -.028, .028, METAL, axis='X', material=1).into(g)
    tube([(0, 1.60, 6.30), (0, 2.98, .72)], .018, FRAME, sides=4).into(g)
    tube([(0, 2.95, -1.54), (0, .50, -6.12)], .018, FRAME, sides=4).into(g)
    upright([(0, -5.95, -6.62, .14), (1.05, -6.05, -6.50, .08)], red).scale((1, -1, 1)).move((0, -.10, 0)).into(g)
    box((0, -1.12, -5.0), (.16, .16, 2.9), red, bevel=.03).into(g)
    box((0, -.80, -4.4), (.14, .70, .9), red, bevel=.03).into(g)
    upright([(0, -5.5, -6.36, .12), (.62, -5.92, -6.36, .07)], paint).move((0, .36, 0)).into(g)
    set_propeller(g, -6.68, .66, 4, BRASS)
    return sockets(g, 6.5, -6.5, -7.1, (0, 1.9, .3), (.43, .10, 5.7))


def rake(solid):
    """Lean the stem forward and round the forefoot."""
    solid.verts = [Vector((v.x, v.y, v.z + (v.y - 1.42) * .62 * max(0.0, (v.z - 4.2) / 2.3) ** 1.5)) for v in solid.verts]


def casing_top(z):
    """Deck height of the torpedo boat's casing."""
    points = [(-6.3, .44), (-5.2, .74), (-3.4, 1.12), (-1.0, 1.24), (2.2, 1.27), (4.4, 1.27), (5.8, 1.32), (6.55, 1.42)]
    for (z0, y0), (z1, y1) in zip(points, points[1:]):
        if z0 <= z <= z1:
            return y0 + (y1 - y0) * (z - z0) / (z1 - z0)
    raise ValueError(z)


def cargo_sub(entry):
    """Fat freight boat: panoramic bridge, side cargo doors, slung pods, deck hatches, tall sail."""
    g = Mesh(entry['id'])
    paint, teal, yellow = '#dfe1da', '#2b7378', '#f0b22e'
    rows = [(-4.72, .55, .50, .25), (-3.85, 1.55, 1.40, .12), (-2.50, 2.28, 1.92, 0), (2.40, 2.34, 1.96, 0), (3.70, 1.98, 1.66, -.04), (4.45, 1.36, 1.16, -.14),
            (4.96, .56, .48, -.26)]
    power = .60
    body = fuselage(rows, paint, 20, power)
    body.cut((0, -.62, 0), (0, 1, 0))
    body.paint(teal, lambda c, n: c.y < -.62)
    body.cut((0, -.44, 0), (0, 1, 0))
    body.paint(yellow, lambda c, n: -.62 < c.y < -.44)
    # wraparound bridge window
    for y in (.10, .82):
        body.cut((0, y, 0), (0, 1, 0), lambda c, n: 3.2 < c.z < 4.97)
    body.cut((0, 0, 3.42), (0, 0, 1), lambda c, n: c.y > 0)
    body.inset(lambda c, n: 3.42 < c.z < 4.95 and .10 < c.y < .82 and n.z > .05, .05, depth=-.03, rim=FRAME, paint=GLASS, material=2, individual=True)
    for s in (-1, 1):
        side = right if s > 0 else left
        door = body.region([(-1.85, -.36), (1.85, -.36), (1.85, 1.14), (-1.85, 1.14)], 'X', side)
        body.inset(door, .09, depth=-.05, rim=yellow, paint=tone(paint, .86))
    body.into(g)
    for s in (-1, 1):
        for z in (-1.35, -.68, 0, .68, 1.35):
            box((s * (skin(rows, power, 0, .4) - .015), .40, z), (.10, 1.18, .12), tone(paint, .74), bevel=.02).into(g)
        # slung cargo pod with banded ends
        pod = lathe([(0, 2.75), (.46, 2.62), (.72, 2.30), (.80, 1.90), (.80, 1.62), (.80, 1.42), (.80, -1.72), (.80, -1.92), (.80, -2.20), (.72, -2.60), (.46, -2.92),
                     (0, -3.05)], 14, [yellow, teal, teal, teal, yellow, teal, yellow, teal, teal, teal, yellow], axis='Z', center=(s * 3.36, -.72, 0))
        pod.into(g)
        for z in (1.0, -1.3):
            strut = extrude([(z - .42, 0), (z + .42, 0), (z + .28, .20), (z - .28, .20)], 0, 1.25, FRAME, axis='X', bevel=.03)
            strut.scale((s, 1, 1)).rotate(-s * .32, 'Z').move((s * 1.98, -.42, 0)).into(g)
            lathe([(.80, z - .10), (.86, z - .09), (.86, z + .09), (.80, z + .10)], 14, FRAME, axis='Z', center=(s * 3.36, -.72, 0), closed=True).into(g)
        # keel runners
        hull([(-2.9, -2.06, .10, .16, -1.86, .16, -1.5), (-2.5, -2.20, .16, .24, -1.92, .24, -1.5), (2.3, -2.20, .16, .24, -1.92, .24, -1.5),
              (2.9, -2.04, .10, .16, -1.86, .16, -1.5)], FRAME).move((s * 1.10, 0, 0)).into(g)
        set_in(g, porthole(.24, METAL, 8, 12, depth=.7), body, (s * 5, .46, 2.72), (-s, 0, 0), .03)
        point, _ = body.hit((s * .72, -.86, 9), (0, 0, -1))
        spotlight(.21, yellow).move(point + Vector((0, 0, .14))).into(g)
    # deck: two hatch covers with ribs, walkway rail
    for z in (2.05, -2.55):
        top = along(rows, z)[1]
        lid = hull([(z - .72, top - .4, .7, .92, top + .02, .86, top + .16), (z + .72, top - .4, .7, .92, top + .02, .86, top + .16)], yellow)
        lid.into(g)
        for dz in (-.42, 0, .42):
            box((0, top + .17, z + dz), (1.50, .07, .12), tone(yellow, .78), bevel=.02).into(g)
    # sail with bridge windows and planes
    plan = lambda w, l, c: superellipse(w, l, 14, .82, (0, c))
    sail = loft([1.55, 2.25, 3.30, 3.44, 3.80, 3.92], [plan(.86, 1.62, -.35), plan(.70, 1.36, -.30), plan(.64, 1.26, -.28), plan(.64, 1.25, -.28), plan(.62, 1.22, -.28),
                                                     plan(.54, 1.12, -.28)], [teal, paint, yellow, paint, paint], axis='Y')
    sail.cut((0, 2.62, 0), (0, 1, 0))
    sail.cut((0, 3.06, 0), (0, 1, 0))
    sail.inset(lambda c, n: 2.62 < c.y < 3.06 and c.z > .25, .04, depth=-.025, rim=FRAME, paint=GLASS, material=2, individual=True)
    sail.into(g)
    wing([(.45, 2.36, .25, -.75, .16), (1.95, 2.36, -.10, -.76, .08)], teal).pair().into(g)
    set_hatch(g, 3.995, -.22, .34, yellow, paint, .10)
    tube([(0, 3.7, -1.02), (0, 5.55, -1.02)], [.08, .05], METAL, sides=8, material=1).into(g)
    tube([(-.42, 5.0, -1.02), (.42, 5.0, -1.02)], .035, METAL, sides=6, material=1).into(g)
    box((0, 5.34, -1.02), (.70, .15, .12), PALE, bevel=.03).into(g)
    lamp((0, 5.54, -1.02), .07, RED_LAMP, axis='Y', depth=.12).into(g)
    tube([(.20, 3.7, -.78), (.20, 4.85, -.78)], .05, FRAME, sides=7).into(g)
    box((.20, 4.90, -.72), (.14, .20, .24), FRAME, bevel=.03).into(g)
    # tail
    fins = upright([(.3, -3.05, -4.62, .26), (1.05, -3.62, -4.80, .20), (1.72, -4.20, -4.92, .12)], teal)
    around(fins, 4, 'Z').move((0, .22, 0)).into(g)
    lathe([(.52, -4.60), (.36, -5.00)], 12, FRAME, axis='Z', center=(0, .22, 0)).into(g)
    duct(1.16, .62, yellow, .12, 20, paint).move((0, .22, -4.98)).into(g)
    set_propeller(g, -5.02, 1.08, 5, BRASS, y=.22)
    return sockets(g, 5.0, -5.0, -5.5, (0, .6, 3.6), (1.25, -.3, 4.0))


def steampunk_sub(entry):
    """Riveted brass monster in the spirit of 1870: ram, spine, great round windows, fish tail."""
    g = Mesh(entry['id'])
    brass, copper, iron, green = '#c08f3f', '#8d4f2e', '#3b3f43', '#4a8a7c'
    rows = [(-7.10, .16, .40, .10), (-5.90, .62, .92, .06), (-3.60, 1.62, 1.72, 0), (-.80, 2.30, 2.20, 0), (2.00, 2.30, 2.18, 0), (4.40, 1.62, 1.55, 0),
            (6.00, .78, .74, 0), (6.72, .40, .38, 0)]
    power = .97
    body = fuselage(rows, copper, 18, power)
    for y in (-.75,):
        body.cut((0, y, 0), (0, 1, 0))
    body.paint(iron, lambda c, n: c.y < -.75)
    body.into(g)
    stations = (-5.2, -3.6, -2.0, 3.35, 4.95)
    for z in stations:
        belt(rows, power, z, .34, .075, brass, 18, 1).into(g)
        w, h, cy = along(rows, z)
        for k in range(14):                                    # rivets ride on the bands
            a = tau * (k + .5) / 14
            if sin(a) > -.45:
                point = Vector(((w + .068) * cos(a), cy + (h + .068) * sin(a), z))
                normal = Vector((cos(a) / w, sin(a) / h, 0)).normalized()
                stud = Solid([(-.055, -.055, 0), (.055, -.055, 0), (.055, .055, 0), (-.055, .055, 0), (0, 0, .07)],
                             [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], tone(brass, 1.12), 1)
                aimed(stud, normal, point).into(g)
    # ram with spiral collar
    lathe([(.46, 6.55), (.50, 6.68), (.44, 6.80), (.30, 6.86), (.24, 7.10), (.10, 7.62), (0, 7.84)], 12, [brass, brass, brass, METAL, METAL, METAL], axis='Z',
          material=1).into(g)
    for k in range(4):                                          # four-way ram blades
        a = pi / 4 + k * pi / 2
        blade = extrude([(5.2, .62), (6.4, .34), (7.25, .14), (6.5, .62), (5.6, 1.02)], -.05, .05, brass, axis='X', material=1)
        blade.rotate(-a, 'Z').into(g)
    # saw-tooth spine and keel
    spine = [(5.35, 1.02), (4.4, 1.38), (2.0, 2.04), (1.1, 2.08)]
    crest = [(1.1, 2.34), (1.75, 2.72), (1.9, 2.36), (2.6, 2.56), (2.75, 2.16), (3.45, 2.24), (3.6, 1.86), (4.25, 1.84), (4.4, 1.55), (5.0, 1.42)]
    extrude(spine + crest, -.09, .09, green, axis='X', bevel=.02).into(g)
    back = [(-1.9, 2.00), (-3.6, 1.58), (-5.9, .86), (-6.6, .60)]
    ridge = [(-6.2, 1.18), (-5.7, 1.05), (-5.3, 1.62), (-4.8, 1.42), (-4.4, 2.06), (-3.9, 1.80), (-3.5, 2.44), (-3.0, 2.08), (-2.6, 2.74), (-1.9, 2.32)]
    extrude(back + ridge, -.09, .09, green, axis='X', bevel=.02).into(g)
    extrude([(3.6, -1.62), (-3.4, -1.60), (-3.0, -2.36), (2.8, -2.42)], -.24, .24, iron, axis='X', bevel=.05).into(g)
    # great side windows with star frames
    for s in (-1, 1):
        for z, r in ((.72, .92), (-1.02, .40)):
            window = porthole(r, brass, 9 if r > .5 else 6, 18 if r > .5 else 12, depth=.55)
            for k in range(3 if r > .5 else 0):
                window.add(box((0, 0, r * .10), (r * 1.96, r * .085, r * (.09 + .012 * k)), brass, material=1).rotate(k * pi / 3, 'Z'))
            if r > .5:
                window.add(lathe([(r * .30, r * .02), (r * .34, r * .15), (r * .26, r * .17), (r * .22, r * .06)], 12, brass, axis='Z', material=1, closed=True))
            x = skin(rows, power, z, .28)
            window.rotate(s * pi / 2, 'Y').rotate(s * .10, 'Z').move((s * (x + (.02 if r > .5 else .0)), .28, z)).into(g)
        # ribbed diving fins
        fin_rows = [(1.55, -.35, .35, -2.10, .30), (3.10, -.48, -.75, -2.35, .20), (4.62, -.62, -2.05, -2.80, .08)]
        blade = wing(fin_rows, green)
        for t in (0, .5, 1):
            path = [(x, y + .015, lead - (lead - trail) * (.06 + .86 * t)) for x, y, lead, trail, _ in fin_rows]
            blade.add(tube(path, [.13, .10, .05], brass, sides=5, material=1))
        blade.scale((s, 1, 1)).into(g)
    # wheelhouse tower with glowing lantern eyes
    plan = lambda w, l, c: superellipse(w, l, 14, .9, (0, c))
    tower = loft([1.70, 2.35, 3.10, 3.22, 3.90, 4.02, 4.16], [plan(1.05, 1.75, -.35), plan(.80, 1.30, -.30), plan(.74, 1.12, -.26), plan(.86, 1.24, -.26), plan(.84, 1.22, -.26),
                                                            plan(.92, 1.30, -.26), plan(.70, 1.08, -.26)], [copper, copper, brass, copper, brass, iron], axis='Y')
    tower.into(g)
    for s in (-1, 1):
        lantern = lathe([(.34, -.30), (.34, .06), (.28, .12), (.24, .05), (0, .16)], 12, [brass, brass, FRAME, LIT], axis='Z', material=[1, 1, 0, 3])
        for k in range(2):
            lantern.add(box((0, 0, .14), (.54, .045, .05 + .012 * k), brass, material=1).rotate(k * pi / 2, 'Z'))
        aimed(lantern, Vector((s * .52, 0, .85)).normalized(), (s * .50, 3.56, .70)).into(g)
        porthole(.22, brass, 6, 10).rotate(s * pi / 2, 'Y').move((s * .83, 3.56, -.40)).into(g)
        # bent funnels behind the tower
        tube([(s * .42, 1.7, -1.75), (s * .42, 4.35, -1.75), (s * .42, 4.95, -2.02), (s * .42, 5.02, -2.40)], [.20, .20, .21, .25], brass, sides=9, smooth=2, material=1).into(g)
        lathe([(.21, 3.10), (.27, 3.13), (.27, 3.25), (.21, 3.28)], 9, iron, center=(s * .42, 0, -1.75), closed=True).into(g)
        tube([(s * .60, 3.96, .55), (s * .60, 4.45, .55), (s * .60, 4.45, -1.0), (s * .60, 3.96, -1.0)], .035, brass, sides=5, material=1).into(g)
    set_hatch(g, 4.22, -.22, .40, copper, brass, .11)
    tube([(0, 4.0, -1.20), (0, 6.05, -1.26)], [.055, .03], iron, sides=6).into(g)
    lathe([(0, 6.0), (.09, 6.09), (0, 6.2)], 7, brass, center=(0, 0, -1.26), material=1).into(g)
    extrude([(-1.28, 5.86), (-2.30, 5.74), (-1.95, 5.58), (-2.30, 5.40), (-1.28, 5.30)], -.02, .02, '#a63a2e', axis='X').into(g)
    # fish tail: ribbed caudal fins and horizontal planes
    for s in (-1, 1):
        caudal = [(.35, -5.0, -6.95, .22), (1.35, -6.05, -7.25, .15), (2.35, -7.05, -7.62, .06)]
        plate = upright(caudal, green)
        for t in (.0, .5, 1):
            plate.add(tube([(.0, y, lead - (lead - trail) * (.06 + .84 * t)) for y, lead, trail, _ in caudal], [.12, .09, .05], brass, sides=5, material=1))
        plate.scale((1, s, 1)).move((0, .08, 0)).into(g)
        wing([(.25, .08, -5.2, -6.7, .18), (1.75, .08, -6.35, -7.0, .07)], green).scale((s, 1, 1)).into(g)
    lathe([(.34, -6.75), (.27, -7.02), (.27, -7.20)], 10, [brass, iron], axis='Z', center=(0, .08, 0), material=1).into(g)
    set_propeller(g, -7.42, 1.12, 5, brass, y=.08)
    return sockets(g, 7.5, -7.5, -8.1, (0, 3.5, .3), (1.375, -.3, 6.0))


DESIGNS = {'diving-capsule': diving_capsule, 'research-sub': research_sub, 'tandem-sub': tandem_sub, 'torpedo-sub': torpedo_sub, 'cargo-sub': cargo_sub,
           'steampunk-sub': steampunk_sub}


def submarine(entry):
    return DESIGNS[entry['design']](entry)
