"""Six spaceships, each with its own silhouette (MIT).

Shared kit: lofted hulls with a hard chine, tapered wings, framed canopies, bell
engines with a glowing core. Panels, stripes and windows are cut into the skin.
Sockets (pilot, engine_*, muzzle_*) and moving legs keep their old places.
"""
from math import cos, sin, pi, tau, radians
from mathutils import Matrix, Vector
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, loft, mirrored_ring, superellipse, around, array, tone

DARK, FRAME, METAL, PALE = '#1b2329', '#2c3840', '#8f9ca6', '#c3ccd1'
GLASS, GLOW, LIT = '#1b4152', '#35c9e6', '#ffd9a0'
RED_LAMP = '#e0302a'


# -- kit -------------------------------------------------------------------------

def hull(rows, paint, material=0):
    """Rows (z, bottom y, bottom half width, chine half width, chine y, top half width, top y)."""
    return loft([r[0] for r in rows],
                [mirrored_ring([(wb, yb), (wc, yc), (wt, yt)]) for _, yb, wb, wc, yc, wt, yt in rows], paint, material=material)


def wing(sections, paint):
    """Right-hand wing; sections (x, y, leading z, trailing z, thickness) from root to tip."""
    rings = []
    for _, y, lead, trail, t in sections:
        c = lead - trail
        rings.append([(lead, y), (lead - .24 * c, y + .5 * t), (trail + .26 * c, y + .42 * t), (trail, y + .08 * t),
                      (trail, y - .08 * t), (trail + .26 * c, y - .36 * t), (lead - .24 * c, y - .42 * t)])
    return loft([s[0] for s in sections], rings, paint, axis='X')


def fin(x, y, sections, paint, cant=0.0):
    """Upright wing; sections (height, leading z, trailing z, thickness), cant leans outwards."""
    blade = wing([(h, 0, lead, trail, t) for h, lead, trail, t in sections], paint)
    return blade.rotate(pi / 2 - cant, 'Z').move((x, y, 0))


def canopy(rows, frame=FRAME, width=.016, glass=GLASS):
    """Framed cockpit glass; rows (z, half width, base y, top y)."""
    cage = loft([r[0] for r in rows],
                [mirrored_ring([(w, b), (w * .90, b + (t - b) * .62), (w * .42, t)]) for _, w, b, t in rows], frame)
    cage.inset(lambda c, n: n.y > -.6, width, depth=-width * .35, rim=frame, paint=glass, material=2, individual=True)
    return cage


def engine(x, y, front, back, r, shell, glow=GLOW, sides=12, band=None):
    """Nacelle along Z with a dark bell nozzle and a glowing core."""
    length = front - back
    profile = [(r * .66, front), (r, front - .16 * length), (r * 1.02, back + .42 * length), (r * .90, back + .30 * length),
               (r * .90, back + .26 * length), (r * 1.0, back), (r * .84, back), (r * .60, back + .16 * length), (0, back + .10 * length)]
    paints = [shell, shell, band or shell, FRAME, METAL, PALE, FRAME, glow]
    mats = [0, 0, 0, 0, 1, 1, 0, 3]
    return lathe(profile, sides, paints, axis='Z', center=(x, y, 0), material=mats)


def bolt_on(solid, origin, direction, size, paint, lift=.0, bevel=.01):
    """Small box sitting on the skin where a ray hits it, sunk by half its height."""
    point, _ = solid.hit(origin, direction)
    return box(point - Vector(direction) * lift, size, paint, bevel=bevel)


def plate_line(body, outline, axis, where, width=.007):
    body.inset(body.region(outline, axis, where), width, rim=FRAME)


def lamp(at, r, paint, axis='X', out=1, depth=.02):
    bulb = lathe([(r, 0), (r, depth * .5), (r * .55, depth), (0, depth)], 6, [FRAME, paint, paint], axis=axis, material=[0, 3, 3])
    flip = [-1 if out < 0 and a == axis else 1 for a in 'XYZ']
    return bulb.scale(flip).move(at)


def both(points):
    """Mirror a list of outline points to the other side, keeping the winding."""
    return [(-a, b) for a, b in reversed(points)]


up = lambda c, n: n.y > .35
down = lambda c, n: n.y < -.35
right = lambda c, n: n.x > .3
left = lambda c, n: n.x < -.3


# -- ships -------------------------------------------------------------------------

def scout(entry):
    """Light recon craft: slim body, down-swept wings, dish on one shoulder, probe on the other."""
    g = Mesh(entry['id'])
    paint, trim, pale = '#2f9d94', '#f2c14b', '#e9e6d8'
    body = hull([(-1.72, -.13, .22, .40, .02, .20, .17), (-1.30, -.20, .32, .52, .02, .28, .27), (-.55, -.24, .36, .56, .01, .32, .33),
                 (.20, -.23, .30, .47, -.01, .27, .28), (.85, -.18, .20, .31, -.03, .19, .17), (1.40, -.12, .10, .17, -.045, .10, .06),
                 (1.72, -.075, .03, .06, -.045, .035, -.01)], paint)
    body.cut((0, 0, 1.18), (0, 0, 1))
    body.paint(pale, lambda c, n: c.z > 1.18)
    body.paint(FRAME, lambda c, n: n.y < -.8)
    spine = body.region([(-.14, -1.45), (.14, -1.45), (.14, -.30), (-.14, -.30)], 'Y', up)
    body.inset(spine, .02, depth=-.03, rim=FRAME, paint=FRAME)
    for s in (-1, 1):
        side = right if s > 0 else left
        body.inset(body.region([(-.30, .02), (.12, .02), (.12, .20), (-.30, .20)], 'X', side), .012, rim=FRAME)
        body.inset(body.region([(1.0, -.10), (1.30, -.08), (1.30, -.05), (1.0, -.05)], 'X', side), .008, depth=-.01, rim=FRAME, paint=FRAME)
    body.into(g)
    for k in range(4):
        floor, _ = body.hit((0, 1, -1.32 + .24 * k), (0, -1, 0))
        box(floor + Vector((0, .018, 0)), (.20, .05, .10), METAL, bevel=.012, material=1).into(g)
    canopy([(-.22, .16, .20, .33), (.02, .21, .20, .475), (.36, .20, .17, .50), (.70, .13, .10, .36), (.92, .05, .08, .17)]).into(g)

    blade = wing([(.40, .00, .10, -1.28, .16), (.92, -.06, -.52, -1.36, .10), (1.40, -.13, -1.00, -1.52, .055)], paint)
    blade.cut((1.08, 0, 0), (1, 0, 0))
    blade.cut((1.20, 0, 0), (1, 0, 0))
    blade.paint(trim, lambda c, n: 1.08 < c.x < 1.20)
    flap = blade.region([(.52, -1.24), (.88, -1.28), (.88, -1.12), (.52, -1.05)], 'Y', up)
    blade.inset(flap, .010, rim=FRAME)
    blade.pair().into(g)
    fin(1.385, -.145, [(0, -.96, -1.56, .05), (.34, -1.34, -1.68, .03)], pale, .25).pair().into(g)
    for s in (-1, 1):
        lamp((s * 1.40, -.13, -1.10), .028, RED_LAMP, out=s).into(g)
        engine(s * .408, 0, -.72, -2.01, .235, pale, band=trim).into(g)
        # intake lip in front of each nacelle
        extrude([(s * a, b) for a, b in ((.24, -.14), (.58, -.14), (.61, .10), (.27, .19))][::s], -.86, -.50, paint, axis='Z').inset(
            lambda c, n: n.z > .9, .03, depth=-.10, rim=PALE, paint=DARK).into(g)

    # left shoulder: tilted sensor dish on a turntable
    lathe([(.10, .24), (.10, .37), (.06, .40)], 8, METAL, center=(-.33, 0, -.86), material=1).into(g)
    dish = lathe([(.03, -.05), (.12, -.035), (.215, .03), (.225, .05), (.205, .05), (.11, -.005), (0, -.02)], 14,
                 [FRAME, PALE, PALE, trim, pale, pale])
    mast = tube([(0, -.03, 0), (0, .12, 0)], .011, FRAME, sides=5).add(lathe([(0, .10), (.028, .125), (0, .15)], 6, trim))
    dish.add(mast).rotate(.95, 'X').move((-.33, .455, -.84)).into(g)
    # right shoulder: long probe with collar
    tube([(.50, -.05, -.10), (.66, -.06, .30)], .035, FRAME, sides=6).into(g)
    lathe([(.0, .08), (.052, .10), (.052, .52), (.030, .56), (.022, 1.10), (.012, 1.42), (0, 1.44)], 8,
          [pale, pale, trim, METAL, METAL, METAL], axis='Z', center=(.66, -.06, 0), material=[0, 0, 0, 1, 1, 1]).into(g)
    return finish(g, 1.2, .55, 3.6)


def interceptor(entry):
    """Needle with forward-swept wings, canards and wing-tip guns."""
    g = Mesh(entry['id'])
    paint, trim = '#ece7da', '#c8423a'
    body = hull([(-2.05, -.14, .34, .52, .00, .30, .20), (-1.50, -.22, .40, .62, .00, .34, .28), (-.60, -.24, .34, .54, .00, .29, .29),
                 (.10, -.22, .25, .37, -.01, .22, .25), (.80, -.17, .17, .26, -.03, .16, .16), (1.45, -.12, .10, .16, -.045, .10, .06),
                 (2.10, -.065, .012, .022, -.05, .012, -.035)], paint)
    body.cut((0, 0, 1.52), (0, 0, 1))
    body.cut((0, 0, 1.40), (0, 0, 1))
    body.paint(trim, lambda c, n: c.z > 1.52)
    body.paint(FRAME, lambda c, n: 1.40 < c.z < 1.52)
    body.paint(tone(paint, .62), lambda c, n: n.y < -.8)
    # red dorsal arrow
    arrow = [(-.07, -1.95), (.07, -1.95), (.17, -.55), (.0, -.10), (-.17, -.55)]
    body.paint(trim, body.region(arrow, 'Y', up))
    for s in (-1, 1):
        side = right if s > 0 else left
        for k in range(3):
            z = -1.02 - .15 * k
            slot = [(s * .25, z), (s * .44, z - .03), (s * .44, z - .10), (s * .25, z - .07)]
            body.inset(body.region(slot[::-s], 'Y', up), .008, depth=-.018, rim=FRAME, paint=DARK)
        body.inset(body.region([(.42, -.11), (1.02, -.10), (1.02, -.045), (.42, -.03)], 'X', side), .010, rim=FRAME)
    body.into(g)
    canopy([(-.42, .13, .20, .285), (-.10, .17, .20, .44), (.34, .17, .17, .46), (.80, .12, .10, .31), (1.12, .04, .07, .13)]).into(g)

    # square intakes under the wing roots
    for s in (-1, 1):
        duct = hull([(-1.30, -.19, .13, .16, -.02, .14, .12), (-.60, -.20, .14, .17, -.02, .14, .12), (-.12, -.19, .13, .15, -.02, .12, .11)], paint)
        duct.inset(lambda c, n: n.z > .9, .022, depth=-.12, rim=trim, paint=DARK)
        duct.move((s * .50, 0, 0)).into(g)
        engine(s * .51, 0, -1.10, -2.46, .245, PALE, band=FRAME).into(g)
        lamp((s * 1.72, -.05, -.30), .03, RED_LAMP, out=s).into(g)

    blade = wing([(.42, .00, -.42, -1.72, .15), (1.02, -.02, -.10, -.98, .10), (1.62, -.05, .30, -.36, .06)], paint)
    for x in (1.10, 1.32):
        blade.cut((x, 0, 0), (1, 0, 0))
    blade.paint(trim, lambda c, n: 1.10 < c.x < 1.32)
    blade.inset(blade.region([(.58, -1.40), (.98, -.92), (.98, -.78), (.58, -1.20)], 'Y', up), .010, rim=FRAME)
    blade.pair().into(g)
    wing([(.18, -.04, 1.16, .80, .05), (.62, -.05, .86, .66, .025)], trim).pair().into(g)
    fin(.40, .14, [(0, -1.32, -2.10, .06), (.25, -1.62, -2.18, .045), (.44, -1.86, -2.24, .03)], trim, .42).pair().into(g)

    # wing-tip cannons: housing, cooling collar, barrel, muzzle
    gun = lathe([(.05, -.62), (.085, -.50), (.095, .30), (.075, .46), (.050, .50), (.050, .78), (.062, .80), (.062, 1.02), (.038, 1.04),
                 (.034, 1.74), (.052, 1.76), (.052, 1.96), (.028, 1.96), (.024, 1.86), (0, 1.86)], 8,
                [FRAME, paint, trim, FRAME, METAL, METAL, FRAME, METAL, METAL, FRAME, FRAME, FRAME, DARK, DARK],
                axis='Z', material=[0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 0, 0, 0, 0])
    for s in (-1, 1):
        gun.copy().move((s * 1.65, -.05, 0)).into(g)
        g.socket('muzzle_%d' % s, (s * 1.65, -.05, 1.98))
    return finish(g, 1.5, .5, 4.4)


def heavy_fighter(entry):
    """Broad gunship: armoured pod between two engine booms, dorsal turret, twin-barrel wing guns."""
    g = Mesh(entry['id'])
    paint, dark, trim = '#c9463b', '#333c46', '#e9b44a'
    pod = hull([(-1.90, -.22, .32, .46, .02, .26, .34), (-1.20, -.40, .46, .66, .04, .38, .50), (-.10, -.46, .50, .72, .02, .40, .52),
                (.80, -.44, .44, .62, -.02, .34, .42), (1.55, -.36, .32, .46, -.06, .25, .20), (2.12, -.26, .20, .29, -.09, .16, .02),
                (2.36, -.20, .12, .17, -.10, .10, -.05)], paint)
    pod.cut((0, 0, 1.70), (0, 0, 1))
    pod.paint(dark, lambda c, n: c.z > 1.70 or n.y < -.8)
    # layered armour on the shoulders and a chin sensor window
    for s in (-1, 1):
        for z0, z1 in ((-1.70, -1.08), (-1.02, -.30), (-.24, .46)):
            plate = [(s * .42, z0), (s * .70, z0), (s * .70, z1), (s * .42, z1)]
            pod.inset(pod.region(plate[::s], 'Y', up), .016, depth=.022, rim=dark)
        side = right if s > 0 else left
        pod.inset(pod.region([(.70, -.30), (1.38, -.26), (1.38, -.12), (.70, -.10)], 'X', side), .014, rim=FRAME)
    chin = pod.region([(-.12, 2.0), (.12, 2.0), (.14, 1.60), (-.14, 1.60)], 'Y', down)
    pod.inset(chin, .014, depth=-.02, rim=FRAME, paint=GLASS, material=2)
    pod.into(g)
    canopy([(.02, .22, .34, .54), (.30, .29, .34, .74), (.80, .28, .28, .76), (1.26, .20, .18, .52), (1.62, .08, .12, .26)], width=.022).into(g)

    # booms: intake, armoured trunk, engine, fin
    for s in (-1, 1):
        x = s * .816
        trunk = hull([(-1.75, -.30, .24, .34, .0, .24, .30), (-.40, -.33, .27, .38, .0, .26, .34), (.55, -.31, .26, .36, -.01, .25, .30),
                      (1.05, -.24, .20, .28, -.02, .20, .20)], dark)
        trunk.inset(lambda c, n: n.z > .9, .035, depth=-.16, rim=trim, paint=DARK)
        trunk.cut((0, 0, -.62), (0, 0, 1))
        trunk.cut((0, 0, -.86), (0, 0, 1))
        trunk.paint(trim, lambda c, n: -.86 < c.z < -.62 and n.y > -.5)
        for k in range(3):
            z = -.02 + .17 * k
            trunk.inset(trunk.region([(-.17, z), (.17, z), (.17, z + .10), (-.17, z + .10)], 'Y', up), .010, depth=-.02,
                        rim=FRAME, paint=DARK)
        trunk.move((x, 0, 0)).into(g)
        engine(x, 0, -1.35, -2.79, .37, dark, band=trim, sides=14).into(g)
    fin(.90, .24, [(0, -1.05, -2.00, .09), (.36, -1.50, -2.12, .065), (.68, -1.84, -2.24, .04)], paint, .16).pair().into(g)

    blade = wing([(1.05, .02, .62, -1.30, .24), (1.80, -.01, .14, -1.12, .17), (2.60, -.05, -.24, -.98, .10)], paint)
    for x in (1.98, 2.20):
        blade.cut((x, 0, 0), (1, 0, 0))
    blade.paint(dark, lambda c, n: 1.98 < c.x < 2.20)
    blade.inset(blade.region([(1.25, -1.16), (1.90, -1.04), (1.90, -.80), (1.25, -.86)], 'Y', up), .014, rim=FRAME)
    blade.pair().into(g)

    # wing guns: housing with two barrels, missiles inboard
    for s in (-1, 1):
        x = s * 2.64
        case = hull([(-.98, -.12, .06, .09, -.04, .06, .03), (-.70, -.17, .09, .125, -.05, .09, .08), (.62, -.17, .09, .125, -.05, .09, .08),
                     (.90, -.13, .06, .09, -.05, .06, .03)], dark)
        case.cut((0, 0, .30), (0, 0, 1))
        case.cut((0, 0, .44), (0, 0, 1))
        case.paint(trim, lambda c, n: .30 < c.z < .44)
        case.move((x, 0, 0)).into(g)
        for y in (-.09, -.01):
            lathe([(.032, .84), (.032, 1.96), (.038, 1.98), (.038, 2.24), (.022, 2.24), (.018, 2.12), (0, 2.12)], 7,
                  [METAL, FRAME, FRAME, FRAME, DARK, DARK], axis='Z', center=(x, y, 0), material=[1, 0, 0, 0, 0, 0]).into(g)
        lamp((s * 2.755, -.05, -.4), .032, RED_LAMP, out=s, depth=.024).into(g)
        for mx in (1.38, 1.70):
            box((s * mx, -.14, -.36), (.05, .13, .42), FRAME).into(g)
            missile = lathe([(.0, .42), (.045, .30), (.066, .16), (.066, -.86), (.045, -.90), (0, -.86)], 8,
                            [trim, PALE, PALE, FRAME, DARK], axis='Z', center=(s * mx, -.245, 0))
            missile.into(g)
            around(box((0, .085, -.76), (.012, .09, .16), dark), 4, 'Z', start=pi / 4).move((s * mx, -.245, 0)).into(g)
        g.socket('muzzle_%d' % s, (s * 2.64, -.05, 2.25))

    # dorsal turret behind the cockpit, looking backwards
    lathe([(.29, .46), (.29, .56), (.24, .60)], 12, [FRAME, METAL], center=(0, 0, -.72), material=[0, 1]).into(g)
    head = hull([(-.24, .56, .12, .16, .66, .10, .76), (.0, .56, .18, .22, .67, .14, .80), (.22, .56, .14, .17, .66, .10, .74)], paint)
    head.move((0, 0, -.74)).into(g)
    for x in (-.07, .07):
        lathe([(.03, 0), (.03, -.16), (.02, -.18), (.02, -.58), (.030, -.60), (.030, -.70), (0, -.70)], 6,
              [FRAME, FRAME, METAL, METAL, FRAME, DARK], axis='Z', center=(x, .68, -.92), material=[0, 0, 1, 1, 0, 0]).into(g)
    return finish(g, 2.4, .8, 5)


def shuttle(entry):
    """Lifting-body passenger shuttle: wrap windshield, cabin windows, tiled belly, tall tail."""
    g = Mesh(entry['id'])
    paint, trim, belly = '#efe9dc', '#e07b39', '#2b333b'
    half = lambda w, yb, yt, flat=.70: [(w * flat, yb), (w, yb + min(.16, .3 * (yt - yb))), (w, yb + (yt - yb) * .52), (w * .80, yb + (yt - yb) * .84), (w * .40, yt)]
    rows = [(-2.30, .86, -.40, .62), (-1.90, .98, -.56, .76), (-.90, 1.02, -.62, .82), (.40, 1.00, -.62, .82), (1.02, .92, -.60, .78),
            (1.66, .72, -.52, .30), (2.12, .46, -.40, .06), (2.38, .20, -.27, -.08)]
    body = loft([r[0] for r in rows], [mirrored_ring(half(*r[1:])) for r in rows], paint)
    body.cut((0, -.34, 0), (0, 1, 0))
    body.paint(belly, lambda c, n: c.y < -.34)
    # wrapped windshield on the sloping front of the cabin
    screen = lambda c, n: 1.02 < c.z < 1.66 and c.y > .02 and n.z > .12
    body.cut((0, .30, 0), (0, 1, 0), lambda c, n: .9 < c.z < 1.7)
    body.inset(lambda c, n: screen(c, n) and c.y > .30, .030, depth=-.014, rim=FRAME, paint=GLASS, material=2, individual=True)
    for s in (-1, 1):
        side = right if s > 0 else left
        # orange cheat line, then windows above it
        band = body.region([(-2.28, .00), (1.00, .00), (1.00, .09), (-2.28, .09)], 'X', side)
        body.paint(trim, band)
        first = -1.62 if s > 0 else -1.62
        for k in range(7):
            z = first + .32 * k
            if s < 0 and k in (5, 6):
                continue
            pane = body.region([(z, .20), (z + .19, .20), (z + .19, .40), (z, .40)], 'X', side)
            body.inset(pane, .022, depth=-.016, rim=FRAME, paint=LIT if (k + s) % 3 == 0 else GLASS,
                       material=3 if (k + s) % 3 == 0 else 2)
    door = body.region([(-.04, -.28), (.50, -.28), (.50, .56), (-.04, .56)], 'X', left)
    body.inset(door, .022, depth=0, rim=trim)
    body.inset(lambda c, n: door(c, n) and .0 < c.z < .47 and -.25 < c.y < .53, .012, depth=-.018, rim=FRAME)
    porthole = body.region([(.14, .22), (.32, .22), (.32, .40), (.14, .40)], 'X', left)
    body.inset(porthole, .018, depth=-.012, rim=FRAME, paint=GLASS, material=2)
    # payload doors on the back: three shut lines
    for z0, z1 in ((-1.80, -1.02), (-.98, -.20), (-.16, .62)):
        plate_line(body, [(-.38, z0), (.38, z0), (.38, z1), (-.38, z1)], 'Y', up, .010)
    body.into(g)
    box((-1.0, -.32, .23), (.24, .05, .56), FRAME, bevel=.012).into(g)

    blade = wing([(.86, -.42, .70, -2.20, .20), (1.34, -.40, -.62, -2.22, .15), (2.38, -.36, -1.60, -2.30, .07)], paint)
    blade.cut((0, 0, -1.94), (0, 0, 1))
    blade.paint(trim, lambda c, n: c.z < -1.94)
    blade.paint(belly, down)
    blade.pair().into(g)
    fin(2.33, -.40, [(0, -1.55, -2.34, .06), (.46, -1.98, -2.46, .035)], trim, .12).pair().into(g)
    tail = fin(0, .66, [(0, -.95, -2.30, .15), (.42, -1.45, -2.38, .12), (1.26, -2.02, -2.60, .06)], paint)
    tail.cut((0, 1.36, 0), (0, 1, 0))
    tail.cut((0, 1.56, 0), (0, 1, 0))
    tail.paint(trim, lambda c, n: 1.36 < c.y < 1.56)
    tail.cut((0, 0, -2.16), (0, 0, 1))
    tail.paint(FRAME, lambda c, n: c.z < -2.30)
    tail.into(g)
    lamp((0, 1.90, -2.30), .035, RED_LAMP, axis='Y', depth=.05).into(g)
    for s in (-1, 1):
        engine(s * .714, 0, -1.70, -2.79, .37, trim, band=FRAME, sides=14).into(g)
        # shoulder pods with two control jets
        jet = hull([(-2.42, .42, .10, .15, .52, .10, .62), (-1.60, .40, .12, .17, .52, .12, .66), (-1.20, .48, .05, .08, .54, .05, .60)], belly)
        jet.move((s * .66, 0, 0)).into(g)
    lathe([(.30, -2.24), (.24, -2.36), (.34, -2.66), (.28, -2.66), (.16, -2.42), (0, -2.44)], 12, [FRAME, METAL, PALE, FRAME, GLOW],
          axis='Z', center=(0, .30, 0), material=[0, 1, 1, 0, 3]).into(g)
    return finish(g, 2.1, 1.2, 5)


def container(paint, w=.92, h=.96, l=1.06):
    """Corrugated freight box with corner castings and a door end."""
    core = box((0, 0, 0), (w, h, l), paint)
    core.inset(lambda c, n: abs(n.z) < .5, .045, depth=-.018, rim=tone(paint, .82), individual=True)
    for x in (-1, 1):
        rib = box((x * (w / 2 - .012), 0, 0), (.03, h - .10, .055), tone(paint, .92))
        core.add(array(rib.move((0, 0, -.36)), 5, (0, 0, .18)))
    lid = box((0, h / 2 - .012, 0), (w - .10, .03, .055), tone(paint, .92))
    core.add(array(lid.move((0, 0, -.36)), 5, (0, 0, .18)))
    core.inset(lambda c, n: n.z > .9 and abs(c.z - l / 2) < .01, .05, depth=-.015, rim=tone(paint, .82), paint=tone(paint, 1.08))
    for x in (-.14, .14):
        core.add(tube([(x, -h * .40, l / 2 - .002), (x, h * .40, l / 2 - .002)], .014, PALE, sides=4, material=1))
    return core


def freighter(entry):
    """Deep-space hauler: bridge module, open truss spine, six clamped containers, big engine block."""
    g = Mesh(entry['id'])
    paint, trim, steel = '#3f5f7f', '#e9b44a', '#7c8994'
    # command module
    front = hull([(.42, -.60, .72, .92, -.10, .66, .46), (1.30, -.64, .78, 1.00, -.12, .70, .50), (2.30, -.58, .66, .88, -.14, .58, .32),
                  (3.02, -.44, .42, .58, -.16, .38, .06), (3.32, -.33, .26, .36, -.17, .24, -.06)], paint)
    front.cut((0, 0, 2.48), (0, 0, 1))
    front.cut((0, 0, 2.62), (0, 0, 1))
    front.paint(trim, lambda c, n: 2.48 < c.z < 2.62)
    front.paint('#e8e4d8', lambda c, n: c.z > 2.62)
    front.paint(FRAME, lambda c, n: n.y < -.8)
    for s in (-1, 1):
        side = right if s > 0 else left
        for k in range(4):
            z = .66 + .36 * k
            front.inset(front.region([(z, .06), (z + .18, .06), (z + .18, .20), (z, .20)], 'X', side), .018, depth=-.014,
                        rim=FRAME, paint=LIT, material=3)
        front.inset(front.region([(.70, -.46), (1.36, -.46), (1.36, -.20), (.70, -.20)], 'X', side), .016, rim=FRAME)
        plate_line(front, [(1.55, -.50), (2.26, -.46), (2.26, -.20), (1.55, -.20)], 'X', side, .010)
    front.into(g)
    bridge = hull([(.46, .40, .52, .60, .56, .44, .94), (1.10, .40, .56, .66, .58, .50, .99), (1.52, .40, .54, .62, .54, .42, .88),
                   (1.86, .36, .46, .50, .42, .40, .48)], '#e8e4d8')
    glazing = lambda c, n: 1.10 < c.z < 1.86 and c.y > .52 and n.y < .93
    bridge.inset(glazing, .030, depth=-.014, rim=FRAME, paint=GLASS, material=2, individual=True)
    bridge.into(g)
    tube([(-.30, .92, .66), (-.30, 1.16, .60)], .02, METAL, sides=5, material=1).into(g)
    lathe([(.02, 0), (.10, .03), (.16, .10), (.145, .10), (.08, .045), (0, .035)], 12, [FRAME, PALE, trim, PALE, PALE]).rotate(
        .8, 'X').move((-.30, 1.12, .62)).into(g)
    box((.24, 1.0, .74), (.26, .09, .34), steel, bevel=.02, material=1).into(g)
    lathe([(.30, 3.24), (.30, 3.34), (.22, 3.34), (.22, 3.28), (0, 3.28)], 12, [METAL, PALE, FRAME, DARK], axis='Z',
          center=(0, -.19, 0), material=[1, 1, 0, 0]).into(g)

    # truss spine: four longerons, frames and diagonals
    for x in (-.26, .26):
        for y in (-.36, .28):
            box((x, y, -1.18), (.10, .10, 3.36), steel, material=1).into(g)
    for k in range(4):
        z = .16 - .98 * k
        frame = box((0, -.04, z), (.66, .78, .12), FRAME, bevel=.02)
        frame.into(g)
        # clamp arms reach over and under the containers
        for s in (-1, 1):
            arm = extrude([(s * a, b) for a, b in ((.28, .40), (1.96, .50), (2.40, .44), (2.40, .10), (2.31, .10), (2.31, .37), (1.90, .43),
                                                   (.28, .24))][::s], z - .055, z + .055, trim, axis='Z')
            arm.into(g)
            low = extrude([(s * a, b) for a, b in ((.28, -.46), (1.96, -.60), (2.40, -.55), (2.40, -.20), (2.31, -.20), (2.31, -.48), (1.90, -.53),
                                                   (.28, -.32))][::-s], z - .055, z + .055, steel, axis='Z', material=1)
            low.into(g)
    for k in range(3):
        z = .16 - .98 * k
        for s in (-1, 1):
            a, b = (-.36, .28) if k % 2 else (.28, -.36)
            tube([(s * .26, a, z), (s * .26, b, z - .98)], .035, steel, sides=5, material=1).into(g)
    colours = {(-1, 0): '#d9763a', (-1, 1): '#e6dcc3', (-1, 2): '#3d8f86', (1, 0): '#d9763a', (1, 1): '#3d8f86', (1, 2): '#d9763a'}
    for (s, k), shade in colours.items():
        crate = container(shade, 1.86, .86, .875)
        if s < 0:
            crate.rotate(pi, 'Y')
        crate.move((s * 1.36, -.045, -.33 - .98 * k)).into(g)

    # engine block with radiators
    block = hull([(-3.40, -.46, .92, 1.16, -.02, .84, .40), (-2.95, -.54, 1.02, 1.26, -.02, .92, .50), (-2.745, -.44, .74, .92, -.02, .66, .40)], paint)
    for s in (-1, 1):
        block.inset(block.region([(s * a, b) for a, b in ((.12, -3.34), (.78, -3.34), (.78, -2.98), (.12, -2.98))][::s], 'Y', up),
                    .02, depth=-.03, rim=FRAME, paint=DARK)
    block.into(g)
    for s in (-1, 1):
        for k in range(4):
            box((s * (.23 + .15 * k), .455, -3.16), (.04, .06, .34), steel, material=1).into(g)
        engine(s * 1.088, 0, -2.90, -3.91, .53, steel, band=trim, sides=16).into(g)
        lamp((s * 1.60, -.02, -3.20), .04, RED_LAMP, out=s, depth=.03).into(g)
    engine(0, -.02, -3.10, -3.74, .30, steel, band=FRAME).into(g)
    return finish(g, 3.2, 1.1, 7)


def lander(entry):
    """Industrial moon lander: foil descent stage, faceted crew cabin, four sprung legs."""
    g = Mesh(entry['id'])
    foil, cabin_paint, trim = '#d9a13d', '#e9e6da', '#d8662f'
    octagon = lambda r, squash=1.0: [(r * cos(pi / 8 + tau * i / 8), r * squash * sin(pi / 8 + tau * i / 8)) for i in range(8)]
    stage = loft([-.92, -.84, -.16, -.08], [octagon(1.10), octagon(1.24), octagon(1.24), octagon(1.14)], foil, axis='Y')
    stage.inset(lambda c, n: abs(n.y) < .2, .05, depth=-.03, rim=FRAME, individual=True)
    stage.jitter(.10, where=lambda c, n: abs(n.y) < .3)
    stage.paint(FRAME, lambda c, n: n.y < -.9)
    stage.paint(METAL, lambda c, n: n.y > .9)
    # creased foil: every bay gets a shallow pyramid
    stage.inset(lambda c, n: abs(n.y) < .2 and (c.x ** 2 + c.z ** 2) ** .5 < 1.13 and -.75 < c.y < -.25, .16, depth=.035, individual=True)
    stage.into(g)
    lathe([(.20, -.86), (.20, -1.0), (.44, -1.34), (.38, -1.34), (.16, -1.06), (0, -1.08)], 14, [METAL, METAL, PALE, FRAME, GLOW],
          material=[1, 1, 1, 0, 3]).into(g)

    # crew cabin: faceted block with two triangular windows and a hatch
    cab = hull([(-.86, -.10, .62, .84, .34, .56, .86), (-.30, -.12, .74, .98, .36, .66, 1.00), (.46, -.12, .72, .94, .34, .62, .98),
                (.96, -.10, .52, .66, .26, .40, .66)], cabin_paint)
    front = lambda c, n: n.z > .75
    for s in (-1, 1):
        pane = [(s * .10, .56), (s * .36, .60), (s * .52, .32), (s * .16, .30)]
        cab.inset(cab.region(pane[::-s], 'Z', front), .022, depth=-.02, rim=FRAME, paint=GLASS, material=2)
        side = right if s > 0 else left
        cab.inset(cab.region([(-.62, .02), (.30, .02), (.30, .28), (-.62, .28)], 'X', side), .022, depth=.02, rim=FRAME)
        window = cab.region([(-.12, .52), (.22, .52), (.22, .74), (-.12, .74)], 'X', side)
        cab.inset(window, .022, depth=-.02, rim=FRAME, paint=LIT, material=3)
    hatch = cab.region([(-.20, -.06), (.20, -.06), (.20, .22), (-.20, .22)], 'Z', front)
    cab.inset(hatch, .025, depth=-.03, rim=trim, paint=METAL, material=1)
    cab.paint(trim, cab.region([(-.60, -.72), (.60, -.72), (.60, -.56), (-.60, -.56)], 'Y', up))
    cab.into(g)
    # porch and ladder on the front face
    box((0, -.13, 1.16), (.56, .05, .40), METAL, bevel=.01, material=1).into(g)
    for s in (-1, 1):
        tube([(s * .24, -.12, 1.32), (s * .24, -1.42, 1.50)], .022, PALE, sides=5, material=1).into(g)
        tube([(s * .26, -.12, 1.04), (s * .26, .16, 1.10), (s * .26, .16, 1.32), (s * .26, -.12, 1.34)], .016, trim, sides=5).into(g)
    for k in range(6):
        t = .12 + .165 * k
        box((0, -.12 - 1.30 * t, 1.32 + .18 * t), (.50, .03, .05), PALE, material=1).into(g)
    # roof: docking ring, antenna dish, beacon
    lathe([(.36, .92), (.36, 1.06), (.28, 1.06), (.28, 1.0), (0, 1.0)], 14, [METAL, PALE, FRAME, trim], center=(0, 0, .06),
          material=[1, 1, 0, 0]).into(g)
    tube([(.50, .84, -.52), (.54, 1.06, -.56)], .022, METAL, sides=5, material=1).into(g)
    lathe([(.02, -.02), (.12, .01), (.20, .09), (.185, .09), (.10, .03), (0, .02)], 12, [FRAME, PALE, trim, PALE, PALE]).rotate(
        .7, 'X').move((.54, 1.08, -.55)).into(g)
    tube([(-.52, .84, -.56), (-.52, 1.20, -.60)], .014, METAL, sides=5, material=1).into(g)
    # propulsion pods with tanks
    for s in (-1, 1):
        engine(s * .816, 0, -.70, -1.84, .30, cabin_paint, band=trim).into(g)
        lathe([(0, .52), (.17, .46), (.26, .30), (.26, .0), (.17, -.16), (0, -.22)], 10, [foil, foil, trim, foil, foil],
              center=(s * 1.10, .12, -.12)).into(g)
        # control jet cluster
        box((s * 1.02, .56, .52), (.16, .16, .16), FRAME, bevel=.02).into(g)
        tube([(s * .70, .50, .40), (s * 1.0, .56, .51)], .045, METAL, sides=6, material=1).into(g)
        for axis, sign in (('Y', 1), ('Y', -1), ('Z', 1)):
            cone = lathe([(.022, .06), (.05, .15), (.036, .15), (0, .09)], 7, [PALE, FRAME, DARK], axis=axis)
            if sign < 0:
                cone.scale((1, -1, 1)).recalc()
            cone.move((s * 1.02, .56, .52)).into(g)

    for x in (-1.7, 1.7):
        for z in (-1.3, 1.3):
            leg(g, x, z, foil, trim)
    return finish(g, 2.4, 1.3, 3.3)


def leg(g, x, z, foil, trim):
    """Sprung leg: main strut with piston, two side braces, dished pad."""
    s, t = (1 if x > 0 else -1), (1 if z > 0 else -1)
    g.moving_part('leg_' + str(x) + '_' + str(z), (x * .6, 0, z * .6), 'landing_gear', (1, 0, 0))
    top, foot = Vector((x * .6, -.06, z * .6)), Vector((s * 2.34, -1.60, t * 1.33))
    knee = top.lerp(foot, .60)
    tube([top, knee], .085, foil, sides=8).into(g)
    tube([knee - (foot - top) * .03, knee + (foot - top) * .02], .105, FRAME, sides=8).into(g)
    tube([knee, foot], .048, PALE, sides=8, material=1).into(g)
    for start in ((s * 1.10, -.78, t * .44), (s * .52, -.78, t * 1.08)):
        tube([start, knee], .036, METAL, sides=6, material=1).into(g)
    lathe([(0, .10), (.09, .09), (.12, .02), (.30, -.01), (.37, .05), (.39, .03), (.32, -.09), (0, -.10)], 12,
          [FRAME, FRAME, METAL, METAL, trim, METAL, METAL], center=foot, material=[0, 0, 1, 1, 0, 1, 1]).into(g)
    g.part = 'body'


def finish(g, w, h, l):
    for s in (-1, 1):
        g.socket('engine_' + str(s), (s * w * .34, 0, -l * .57))
    g.socket('pilot', (0, h * .25, l * .14))
    return g


SHIPS = {'scout': scout, 'interceptor': interceptor, 'heavy-fighter': heavy_fighter, 'shuttle': shuttle, 'freighter': freighter,
         'lander': lander}
