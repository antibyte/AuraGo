"""The twelve people of the maritime pack on the shared humanoid skeleton (MIT).

Anatomy, heads and clothing builders come from the low-poly pack
(anatomy.py, heads.py, wardrobe.py); every costume here is its own design.
"""
from math import sin, cos, pi, tau, radians
from mathutils import Vector, Matrix

from geometry import Mesh
from characters import humanoid_bones, human_pose, two_bone
from solids import Solid, tone, box, lathe, tube, extrude, loft
from anatomy import Person, rigid, blend, emit, interp
from heads import Head, mix_hex
import wardrobe as w

SKIN = {'porcelain': '#efc6a8', 'fair': '#dfa882', 'tan': '#c58b63', 'olive': '#b17e53',
        'brown': '#94603f', 'deep': '#6e452f'}
HEAD = {'head': 1}
CHEST = {'chest': 1}
GOLD, BRASS, STEEL, LEATHER = '#dcae45', '#c9973f', '#aeb8bd', '#6b4229'


def face(person, iris='#3d2a1e', brow='#2a1c14', lips=None, **options):
    head = Head(person, iris=iris, brow=brow, lips=lips)
    head.skull()
    head.face(**options)
    return head


# -- hats -------------------------------------------------------------------------

def tricorn(head, paint, trim, feather=None):
    g = head.g
    n = 18
    z = -.006
    rings = [[], [], [], [], []]
    for i in range(n):
        a = tau * i / n
        corner = ((cos(3 * a) + 1) / 2) ** 1.4
        reach = .158 + .070 * corner
        lift = .012 + .078 * (1 - corner)
        for k, (r, dy) in enumerate(((.108, .000), (reach * .84, lift * .30), (reach, lift),
                                     (reach - .010, lift + .016), (.104, .020))):
            rings[k].append(Vector((r * sin(a), 1.748 + dy, z + r * cos(a) * 1.06)))
    verts = [v for ring in rings for v in ring]
    faces, paints = [], []
    for k, colour in enumerate((paint, paint, trim, paint, paint)):
        j = (k + 1) % 5
        for i in range(n):
            faces.append([k * n + i, k * n + (i + 1) % n, j * n + (i + 1) % n, j * n + i])
            paints.append(colour)
    emit(g, verts, faces, paints, [HEAD] * len(verts))
    dome = lathe([(.110, .004), (.112, .050), (.098, .086), (.056, .104), (0, .108)], 10, paint, axis='Y')
    dome.scale((1, 1, 1.08)).move((0, 1.752, z))
    rigid(g, dome, HEAD)
    if feather:
        base = Vector((.085, 1.820, .050))
        rigid(g, tube([base, base + Vector((.060, .075, -.040)), base + Vector((.050, .100, -.145)),
                       base + Vector((.015, .055, -.230))], [.006, .030, .026, .003], feather, sides=4, smooth=2,
                      flat=.34), HEAD)
        rigid(g, lathe([(0, -.008), (.022, 0), (.014, .010), (0, .012)], 8, GOLD, axis='X',
                       center=(.104, 1.810, .048), material=1), HEAD)


def bicorne(head, paint, trim):
    g = head.g
    stations = [-.215, -.175, -.115, -.050, .050, .115, .175, .215]
    rings, crest = [], []
    for x in stations:
        t = abs(x) / .222
        depth = .122 * (1 - t ** 2.2) + .006
        high = .156 * (1 - t ** 1.7) + .012
        base = 1.748 + .020 * t * t
        rings.append([(depth, base), (depth * .86, base + high * .62), (depth * .25, base + high),
                      (-depth * .25, base + high), (-depth * .86, base + high * .62), (-depth, base)])
        crest.append(Vector((x, base + high + .002, 0)))
    shell = loft(stations, [[(z - .006, y) for z, y in ring] for ring in rings], paint, axis='X')
    rigid(g, shell, HEAD)
    for side in (1, -1):
        edge = [Vector((p.x, p.y - .004, -.006 + side * (.122 * (1 - (abs(p.x) / .222) ** 2.2) * .25 + .004)))
                for p in crest]
        rigid(g, tube(edge, .009, trim, sides=4, material=1), HEAD)
    rigid(g, lathe([(0, -.004), (.030, .000), (.026, .012), (0, .016)], 10, ['#b7362f', '#e9e4d8', '#b7362f'],
                   axis='Z', center=(.048, 1.815, .100)), HEAD)
    rigid(g, tube([(.048, 1.815, .112), (.075, 1.878, .070)], [.007, .006], trim, sides=4, material=1), HEAD)


def shako(head, paint, plate, plume):
    g = head.g
    z = -.008
    body = lathe([(.103, 0), (.105, .028), (.116, .130), (.104, .142), (0, .140)], 14,
                 [plate, paint, tone(paint, .8), tone(paint, .8)], axis='Y')
    body.scale((1, 1, 1.12)).rotate(-.06, 'X').move((0, 1.742, z))
    rigid(g, body, HEAD)
    rigid(g, extrude([(-.080, z + .098), (-.050, z + .158), (0, z + .175), (.050, z + .158), (.080, z + .098)],
                     1.740, 1.750, '#15171b', axis='Y'), HEAD)
    rigid(g, lathe([(0, -.008), (.036, -.002), (.026, .008), (0, .012)], 8, plate, axis='Z',
                   center=(0, 1.805, z + .124), material=1), HEAD)
    rigid(g, lathe([(0, 0), (.026, .014), (.034, .052), (.022, .090), (0, .104)], 8, plume, center=(0, 1.876, z + .090)
                   ).jitter(.08, 3), HEAD)
    rigid(g, tube([(.108, 1.745, z), (.098, 1.640, z + .045), (.050, 1.522, z + .098), (0, 1.505, z + .108),
                   (-.050, 1.522, z + .098), (-.098, 1.640, z + .045), (-.108, 1.745, z)], .004, '#2b2119', sides=4,
                  smooth=2), HEAD)


def top_hat(head, paint, band):
    g = head.g
    z = -.008
    brim = lathe([(.104, 0), (.166, .000), (.170, .010), (.104, .014)], 16, paint, closed=True)
    for v in brim.verts:
        v.y += .020 * (abs(v.x) / .17) ** 4
    brim.scale((1, 1, 1.08)).rotate(-.05, 'X').move((0, 1.752, z))
    rigid(g, brim, HEAD)
    crown = lathe([(.106, .008), (.105, .052), (.103, .060), (.114, .180), (.104, .188), (0, .184)], 16,
                  [band, band, paint, paint, tone(paint, 1.2)])
    crown.scale((1, 1, 1.08)).rotate(-.05, 'X').move((0, 1.752, z))
    rigid(g, crown, HEAD)


def sailor_hat(head, paint, band, ribbon):
    g = head.g
    z = -.008
    hat = lathe([(.103, 0), (.160, .006), (.162, .018), (.116, .020), (.116, .058), (.110, .070), (.098, .074),
                 (0, .078)], 18, [paint, paint, paint, band, paint, paint, paint])
    hat.scale((1.03, 1, 1.10)).rotate(-.15, 'X').move((0, 1.734, z))
    rigid(g, hat, HEAD)
    for s in (-1, 1):
        rigid(g, tube([(s * .030, 1.775, z - .118), (s * .048, 1.712, z - .150), (s * .058, 1.628, z - .146)],
                      [.014, .016, .012], ribbon, sides=4, smooth=2, flat=.3), HEAD)


def knit_cap(head, paint, cuff):
    g = head.g

    def low(a):
        return interp([(0, 1.732), (60, 1.718), (100, 1.690), (180, 1.668)], abs(a))
    head.shell(low, lambda a, t: .019 + .016 * max(0, sin(pi * t)) + (.030 * max(0, t - .5) if abs(a) > 90 else 0),
               paint, rows=5, jitter=.07, sink=-.004)
    pts = [head.surf.at(low(a if a <= 180 else 360 - a) + .014, a, .022) for a in (0, 30, 60, 90, 125, 180, 235, 270, 300, 330)]
    rigid(g, tube(pts, .014, cuff, sides=5, closed=True, flat=1.5), HEAD)


def souwester(head, paint):
    g = head.g

    def low(a):
        return interp([(0, 1.736), (55, 1.718), (85, 1.665), (180, 1.640)], abs(a))
    head.shell(low, lambda a, t: .022 + .006 * sin(pi * t), paint, rows=5, jitter=.02, sink=-.004)
    angles = [0, 30, 60, 90, 125, 155, 180, 205, 235, 270, 300, 330]
    inner, outer = [], []
    for a in angles:
        back = max(0.0, -cos(radians(a)))
        side = abs(sin(radians(a)))
        p = head.surf.at(low(a if a <= 180 else 360 - a) + .010, a, .016)
        out = Vector((sin(radians(a)), 0, cos(radians(a))))
        inner.append(p)
        outer.append(p + out * (.044 + .050 * back + .010 * side) + Vector((0, -.020 - .052 * back, 0)))
    n = len(angles)
    under = Vector((0, -.012, 0))
    verts = inner + outer + [v + under for v in outer] + [v + under for v in inner]
    faces, paints = [], []
    for k, colour in enumerate((paint, tone(paint, 1.1), tone(paint, .7))):
        for i in range(n):
            faces.append([k * n + i, k * n + (i + 1) % n, k * n + n + (i + 1) % n, k * n + n + i])
            paints.append(colour)
    emit(g, verts, faces, paints, [HEAD] * len(verts))
    for s in (-1, 1):
        rigid(g, tube([head.point(1.665, s * 90, .024), head.point(1.570, s * 62, .020),
                       head.point(1.522, s * 14, .022)], .006, LEATHER, sides=4, smooth=2), HEAD)


# -- gear -----------------------------------------------------------------------------

def epaulette(g, side, paint=GOLD):
    s = 1 if side == 'R' else -1
    weights = blend(('chest', .5), ('upper_arm_' + side, .5))
    pad = lathe([(.062, -.008), (.058, .010), (.040, .020), (0, .024)], 8, [paint, paint, tone(paint, 1.15)],
                material=1)
    pad.scale((1.0, 1, .86)).rotate(-s * .36, 'Z').move((s * .232, 1.425, 0))
    rigid(g, pad, weights)
    for i in range(5):
        a = radians(-68 + 34 * i)
        root = Vector((s * (.232 + .056 * cos(a)), 1.425 - .022 * cos(a), .050 * sin(a)))
        rigid(g, tube([root, root + Vector((s * .016, -.050, .002 * sin(a)))], [.010, .008], paint, sides=4,
                      material=1), weights)


def sabre(g, person, side=-1, drop=.0, gold=GOLD, leather='#3a241a'):
    x = person.hips.point(1.040, 90 if side > 0 else 270).x + side * .024
    thigh = 'thigh_L' if side < 0 else 'thigh_R'
    weights = blend(('pelvis', .62), (thigh, .38))
    path = [(x, 1.035, .020), (x + side * .028, .900, -.060), (x + side * .050, .720, -.165),
            (x + side * .060, .555 - drop, -.250)]
    rigid(g, tube(path, [.024, .022, .018, .007], leather, sides=5, smooth=2, flat=.5), weights)
    rigid(g, tube([(x + side * .050, .600, -.222), (x + side * .060, .555 - drop, -.250)], [.022, .010], gold,
                  sides=6, flat=.6, material=1), weights)
    grip = [Vector((x, 1.030, .022)), Vector((x - side * .006, 1.110, .074))]
    rigid(g, tube(grip, [.015, .014], '#2a1c16', sides=6), weights)
    rigid(g, lathe([(0, -.018), (.022, -.008), (.018, .012), (0, .018)], 8, gold, material=1,
                   center=(x - side * .009, 1.122, .082)), weights)
    rigid(g, tube([(x + side * .004, 1.035, .066), (x + side * .034, 1.070, .082), (x - side * .004, 1.112, .100)],
                  .007, gold, sides=4, smooth=2, material=1), weights)
    rigid(g, box((x, 1.034, .026), (.030, .016, .095), gold, .004, material=1), weights)


def pistol(g, person, a, y=1.025):
    n = person.hips.normal(y, a)
    p = person.hips.point(y, a) + n * .030
    turn = w.facing(n)
    side = turn @ Vector((1, 0, 0))
    weights = {'pelvis': 1}
    rigid(g, tube([p - side * .020, p + side * .105 + Vector((0, -.040, 0))], [.016, .012], '#8d979d', sides=6,
                  material=1), weights)
    rigid(g, tube([p + side * .030 + Vector((0, -.014, 0)), p - side * .030 + Vector((0, .010, 0)),
                   p - side * .060 + Vector((0, .060, 0))], [.016, .020, .022], '#7a4526', sides=6, smooth=2,
                  flat=.7), weights)


def hoop(g, x=.100, y=1.622):
    pts = [(x, y + .022 * cos(a) - .022, -.004 + .019 * sin(a)) for a in (tau * i / 8 for i in range(8))]
    rigid(g, tube(pts, .0042, GOLD, sides=4, closed=True, material=1), HEAD)


def cuffs(person, paint, y=.945, depth=.085, buttons=GOLD):
    """Deep turned-back coat cuffs."""
    for side in 'RL':
        arm = person.arms[side]
        arm.band(person.g, y, y + depth, paint, off=.014)
        if not buttons:
            continue
        for dy in (.022, .058):
            arm.disc(person.g, y + dy, 45, .010, buttons, off=.022)


def button_row(person, angle, ys, paint=GOLD, off=.012):
    for y in ys:
        for s in (-1, 1):
            w.button(person, person.torso_surf, y, s * angle, paint, off=off)


def cravat(person, paint):
    surf = person.torso_surf
    surf.patch(person.g, [(1.330, -5, 5), (1.400, -17, 17), (1.445, -12, 12), (1.492, -28, 28)], paint, off=.014)
    surf.patch(person.g, [(1.350, -3, 3), (1.405, -9, 9), (1.440, -5, 5)], tone(paint, .92), off=.022)


# -- pirates --------------------------------------------------------------------------

def pirate_captain(g):
    p = Person(g, skin=SKIN['tan'], bulk=1.10)
    coat, lining, shirt, black, sash = '#8f2432', '#4a1a22', '#efe6d0', '#22232a', '#d29a2e'
    torso = p.torso(coat, sleeve='long', grow=.006, sleeve_grow=.004)
    p.pants('#2b2f3c', boot=black, boot_top=.46, boot_grow=.016, cuff=tone(black, 1.7), waist=sash)
    p.neck()
    torso.patch(g, [(1.095, -20, 20), (1.19, -20, 20), (1.37, -20, 20), (1.445, -28, 28), (1.492, -36, 36)],
                '#2b2f3c', off=.005)
    torso.patch(g, [(1.330, -5, 5), (1.400, -17, 17), (1.445, -12, 12), (1.492, -28, 28)], shirt, off=.014)
    for s in (-1, 1):
        torso.strap(g, [(1.095, s * 23), (1.37, s * 24), (1.45, s * 34), (1.488, s * 44)], .046, coat, off=.012)
        torso.strap(g, [(1.095, s * 31), (1.37, s * 33), (1.45, s * 43), (1.488, s * 52)], .012, GOLD, off=.020)
    button_row(p, 42, (1.160, 1.245, 1.330), off=.016)
    w.skirt(p, coat, hem=.57, opening=28, flare=.040, top=1.080, lining=lining, trim=GOLD)
    p.hips.band(g, 1.040, 1.112, sash, off=.018)
    rigid(g, tube([(.090, 1.060, .125), (.120, .955, .150), (.128, .860, .140)], [.028, .032, .024], sash, sides=5,
                  smooth=2, flat=.4), blend(('pelvis', .6), ('thigh_R', .4)))
    w.belt(p, black, buckle=GOLD, y=1.052, height=.038, off=.028)
    sabre(g, p, side=-1)
    p.collar(coat, opening=44, top=1.530, tip=1.418, reach=.006, under=lining)
    cuffs(p, tone(coat, .7), y=.950, depth=.095, buttons=None)
    for side in 'RL':
        epaulette(g, side)
    p.hands()
    for side in 'RL':
        p.arms[side].band(g, .928, .958, shirt, off=.010)
    p.shoes('boot', black, '#141418', black)
    head = face(p, iris='#2a1a10', brow='#14100e', lips='#8c4a40')
    head.hair('crew', '#1d1718', under=True)
    rigid(g, tube([(0, 1.690, -.100), (0, 1.585, -.132), (0, 1.430, -.140)], [.062, .082, .008], '#1d1718',
                  sides=6, smooth=2, flat=.42), {'head': .5, 'chest': .5})
    head.beard('#221b1c', 'full', length=.050)
    head.moustache('#1a1415', droop=.020, size=1.35)
    tricorn(head, black, GOLD, feather='#c8342c')
    p.sockets()


def pirate_gunner(g):
    p = Person(g, skin=SKIN['deep'], bulk=1.16)
    vest_paint, sash, trousers, red = '#34465a', '#a8332b', '#6c6f66', '#c1392d'
    torso = p.torso(p.skin, sleeve='bare', tuck=True, jitter=0)
    p.pants(trousers, width=1.10, short=.42, cuff=tone(trousers, 1.2), waist=sash)
    p.neck()
    w.vest(p, vest_paint, opening=26, bottom=1.090, off=.012, trim=tone(vest_paint, 1.4))
    for s in (-1, 1):
        torso.patch(g, [(1.392, s * 16 - 13, s * 16 + 13), (1.404, s * 16 - 11, s * 16 + 11)],
                    tone(p.skin, .82), off=.0035)
    torso.strap(g, [(1.392, 0), (1.280, 0)], .006, tone(p.skin, .78), off=.003)
    # bandolier with wooden powder charges
    path = [(1.470, 62), (1.420, 34), (1.340, 4), (1.250, -26), (1.160, -52), (1.100, -78)]
    torso.strap(g, path, .050, '#33261d', off=.024)
    for y, a in ((1.428, 38), (1.372, 17), (1.312, -6), (1.252, -27), (1.194, -44)):
        at = torso.at(y, a, .044)
        rigid(g, lathe([(0, -.036), (.017, -.032), (.017, .022), (.020, .026), (.020, .040), (0, .044)], 6,
                       ['#b08049', '#b08049', '#3a2a1e', '#3a2a1e', '#3a2a1e'], center=at), torso.weights(y, a))
    torso.strap(g, [(1.470, 118), (1.34, 165), (1.16, 222), (1.10, 282)], .050, '#33261d', off=.022)
    p.hips.band(g, 1.035, 1.115, sash, off=.020)
    rigid(g, tube([(-.120, 1.055, .120), (-.152, .945, .140), (-.150, .850, .125)], [.030, .034, .024], sash,
                  sides=6, smooth=3, flat=.4), blend(('pelvis', .6), ('thigh_L', .4)))
    w.pouch(g, p.hips, .995, 75, (.085, .105, .055), '#4a3324', off=.014)
    # priming horn on the back of the belt
    z = p.hips.point(1.0, 205).z - .030
    rigid(g, tube([(-.10, 1.035, z + .012), (-.04, .985, z - .012), (.035, .985, z - .004)], [.008, .024, .038],
                  '#d8c49a', sides=7, smooth=3), {'pelvis': 1})
    for side in 'RL':
        p.arms[side].band(g, .975, 1.070, '#4a3324', off=.008)
    p.arms['L'].band(g, 1.268, 1.284, '#2d4a52', off=.0025)
    p.arms['L'].band(g, 1.296, 1.304, '#2d4a52', off=.0025)
    p.hands()
    p.shoes('shoe', '#3b2a20', '#211913', BRASS)
    head = face(p, iris='#1f130c', brow='#120d0b', lips='#7a3a35')
    head.beard('#171112', 'short')
    head.shell(lambda a: interp([(0, 1.738), (60, 1.728), (95, 1.694), (180, 1.660)], abs(a)),
               lambda a, t: .014 + .006 * t, red, rows=5, jitter=.05, sink=-.003)
    knot = head.point(1.700, 165, .030)
    rigid(g, lathe([(0, -.022), (.030, -.006), (.022, .018), (0, .024)], 7, tone(red, .85), center=knot), HEAD)
    for s, length in ((-1, .13), (1, .10)):
        rigid(g, tube([knot, knot + Vector((s * .040, -.045, -.026)), knot + Vector((s * .052, -length, -.014))],
                      [.016, .024, .006], red, sides=4, smooth=3, flat=.3), HEAD)
    hoop(g, x=-.100)
    p.sockets()


def pirate_swashbuckler(g):
    p = Person(g, skin=SKIN['olive'])
    shirt, sash, trousers, boot, baldric = '#f0eadb', '#7b3f8c', '#3a3450', '#7a4b2b', '#8a2f2a'
    torso = p.torso(shirt, sleeve='long', tuck=True, sleeve_grow=.012, cuff=tone(shirt, .86))
    p.pants(trousers, width=1.04, boot=boot, boot_top=.42, boot_grow=.012, cuff=tone(boot, 1.45), waist=sash)
    p.neck()
    # open neckline with lacing
    torso.patch(g, [(1.290, -3, 3), (1.380, -13, 13), (1.445, -26, 26), (1.492, -38, 38)], p.skin, off=.004)
    for s in (-1, 1):
        torso.strap(g, [(1.285, s * 2), (1.380, s * 15), (1.445, s * 29), (1.490, s * 42)], .024,
                    tone(shirt, .92), off=.009)
    for y in (1.315, 1.345, 1.375):
        half = interp([(1.29, 3), (1.38, 13)], y)
        torso.strap(g, [(y, -half - 2), (y + .014, half + 2)], .006, LEATHER, off=.012)
    torso.strap(g, [(1.482, 70), (1.40, 34), (1.28, -8), (1.16, -52), (1.11, -84)], .048, baldric, off=.014)
    torso.strap(g, [(1.482, 108), (1.36, 160), (1.20, 220), (1.11, 276)], .048, baldric, off=.014)
    torso.disc(g, 1.308, 2, .024, GOLD, off=.022, sides=4, material=1, squash=1.2)
    p.hips.band(g, 1.030, 1.118, sash, off=.020)
    rigid(g, tube([(.140, 1.055, .085), (.180, .930, .110), (.186, .805, .095)], [.030, .038, .030], sash, sides=6,
                  smooth=3, flat=.35), blend(('pelvis', .55), ('thigh_R', .45)))
    rigid(g, tube([(.140, 1.050, .082), (.200, .985, .045), (.205, .900, .020)], [.024, .030, .022],
                  tone(sash, .8), sides=5, smooth=3, flat=.35), blend(('pelvis', .6), ('thigh_R', .4)))
    sabre(g, p, side=-1)
    for side in 'RL':
        leg = p.legs[side]
        leg.patch(g, [(.365, -0, 359.9), (.425, -0, 359.9)], tone(boot, 1.3), off=.030)
        p.arms[side].band(g, .955, .975, tone(shirt, .8), off=.012)
    p.hands()
    p.shoes('boot', boot, '#2a1c12', boot)
    head = face(p, iris='#2e1c10', brow='#2a1a12', lips='#9a4f43')
    head.hair('long', '#4a2a1a')
    head.moustache('#3a2013', droop=-.004, size=.8)
    head.beard('#3a2013', 'goatee')
    band = [head.point(1.738, a, .027) for a in (0, 30, 60, 90, 125, 180, 235, 270, 300, 330)]
    rigid(g, tube(band, .008, '#b83a30', sides=4, closed=True, flat=1.8), HEAD)
    hoop(g, x=.101)
    p.sockets()


def pirate_scout(g):
    p = Person(g, female=True, skin=SKIN['fair'])
    jacket, blouse, corset, breeches, boot = '#22695f', '#efe4cc', '#5b3522', '#4a4438', '#3b2619'
    torso = p.torso(jacket, sleeve='long', cuff=tone(jacket, .72), grow=.004)
    p.pants(breeches, width=1.03, boot=boot, boot_top=.56, boot_grow=.010, cuff=tone(boot, 1.6), waist=corset)
    p.neck()
    torso.patch(g, [(1.095, -34, 34), (1.190, -28, 28), (1.29, -18, 18), (1.37, -22, 22), (1.445, -30, 30),
                    (1.492, -40, 40)], blouse, off=.006)
    torso.band(g, 1.095, 1.215, corset, off=.016)
    for y in (1.115, 1.150, 1.185):
        torso.strap(g, [(y - .010, -9), (y + .012, 9)], .007, '#d6b072', off=.022)
        torso.strap(g, [(y + .012, -9), (y - .010, 9)], .007, '#d6b072', off=.026)
    for s in (-1, 1):
        torso.strap(g, [(1.215, s * 30), (1.29, s * 22), (1.37, s * 27), (1.445, s * 36), (1.488, s * 48)], .030,
                    tone(jacket, 1.3), off=.012)
    w.scarf(p, '#c4452f', tail=False)
    w.belt(p, '#2a1b12', buckle=BRASS, y=1.030, height=.040, off=.014)
    n = p.hips.normal(1.0, 125)
    base = p.hips.point(1.0, 125) + n * .030
    rigid(g, lathe([(0, -.105), (.024, -.103), (.024, -.020), (.030, -.016), (.030, .070), (.022, .074),
                    (.022, .088), (0, .090)], 8, [BRASS, LEATHER, BRASS, BRASS, BRASS, BRASS, '#3f6c7a'],
                   center=(base.x, base.y - .055, base.z), material=1), blend(('pelvis', .7), ('thigh_R', .3)))
    w.pouch(g, p.hips, .985, 105, (.080, .095, .048), LEATHER, off=.008)
    sabre(g, p, side=-1, gold='#c9d0d4', leather='#2a1b12')
    for side in 'RL':
        leg = p.legs[side]
        leg.band(g, .590, .612, BRASS, off=.014)
        p.arms[side].band(g, 1.010, 1.085, '#5b3522', off=.008)
    w.skirt(p, jacket, hem=.80, opening=80, flare=.015, top=1.085, trim=tone(jacket, 1.35))
    p.hands()
    p.shoes('boot', boot, '#1f140d', boot)
    head = face(p, iris='#3f7e62', brow='#8a3d1c', lips='#bd5a55')
    head.hair('braid', '#a84a20', under=True)
    head.shell(head.hairline(1.740, 1.728, 1.660, 1.668, 1.600), lambda a, t: .011 if t > 0 else .006,
               '#a84a20', top=1.770, rows=4)
    head.lock([(1.752, -30, .016), (1.738, -58, .024), (1.690, -72, .020), (1.620, -70, .018),
               (1.572, -64, .014)], [.016, .020, .016, .012, .003], '#b9572a', flat=.5)
    w.brim_hat(head, '#4b2f20', '#c4452f', brim=.185, crown=.086, pinch=False, droop=.022, tilt=-.14, y=1.752,
               feather='#e8dcc0')
    hoop(g, x=.096, y=1.628)
    p.sockets()


# -- navy -----------------------------------------------------------------------------

def naval_officer(g):
    p = Person(g, skin=SKIN['porcelain'], bulk=1.02)
    navy, white, black = '#1f2f55', '#e9e6da', '#17191f'
    torso = p.torso(navy, sleeve='long', grow=.006)
    p.pants(white, width=.98, boot='#dcd9ce', boot_top=.50, boot_grow=.002, cuff=GOLD, waist=white)
    p.neck()
    torso.patch(g, [(1.095, -19, 19), (1.19, -17, 17), (1.37, -15, 15), (1.445, -24, 24), (1.492, -34, 34)],
                white, off=.005)
    cravat(p, '#ffffff')
    for y in (1.135, 1.200, 1.265):
        w.button(p, torso, y, 0, GOLD, radius=.008, off=.011)
    for s in (-1, 1):
        def span(y, a, b):
            return (y, a, b) if s > 0 else (y, -b, -a)
        torso.patch(g, [span(1.110, 20, 34), span(1.29, 17, 46), span(1.405, 17, 56), span(1.448, 28, 50)],
                    tone(navy, 1.35), off=.012)
        for y, a in ((1.140, 29), (1.215, 33), (1.290, 37), (1.365, 41)):
            w.button(p, torso, y, s * a, GOLD, radius=.012, off=.017)
    w.skirt(p, navy, hem=.62, opening=74, flare=.028, top=1.082, lining=white, trim=GOLD, back_vent=1.0)
    p.hips.band(g, 1.050, 1.092, GOLD, off=.014)
    w.mounted(g, p.hips, 1.071, 0, (.052, .046, .014), '#f2d98a', off=.013)
    # high standing collar with gold edge
    r = p.shape['neck'] * p.bulk
    angles = [28, 55, 90, 135, 180, 225, 270, 305, 332]
    pts = [Vector((r * 1.20 * sin(radians(a)), 1.512, r * 1.20 * cos(radians(a)) - .004)) for a in angles]
    rigid(g, tube(pts, .016, navy, sides=4, flat=2.0), blend(('neck', .55), ('chest', .45)))
    rigid(g, tube([v + Vector((0, .032, 0)) for v in pts], .006, GOLD, sides=4, material=1), {'neck': 1})
    cuffs(p, tone(navy, .72), y=.948, depth=.078)
    for side in 'RL':
        p.arms[side].band(g, 1.028, 1.044, GOLD, off=.018)
        epaulette(g, side)
    sabre(g, p, side=-1, gold='#e8c25c', leather='#15171c')
    p.hands('#ece9df')
    p.shoes('shoe', black, '#0d0e12', GOLD)
    for side, s in (('R', 1), ('L', -1)):
        rigid(g, box((s * .115, .100, .088), (.044, .020, .034), GOLD, .004, material=1), {'foot_' + side: 1})
    head = face(p, iris='#47688a', brow='#8c8a86', lips='#b06a5e')
    head.hair('crew', '#b9b6b0', under=True)
    for s in (-1, 1):
        rigid(g, tube([head.point(1.690, s * 76, .006), head.point(1.645, s * 72, .008),
                       head.point(1.615, s * 62, .005)], [.012, .013, .005], '#b9b6b0', sides=5, smooth=2,
                      flat=.5), HEAD)
    bicorne(head, black, GOLD)
    p.sockets()


def naval_gunner(g):
    p = Person(g, skin=SKIN['brown'], bulk=1.12, belly=.010)
    shirt, jacket, apron, canvas, red = '#d9d3c2', '#3d6391', '#7b4a2a', '#b7ab8c', '#b9382e'
    torso = p.torso(jacket, sleeve='rolled', cuff=shirt, tuck=True)
    p.pants(canvas, width=1.14, flare=.018, waist='#3a2b20')
    p.neck()
    torso.patch(g, [(1.095, -13, 13), (1.37, -15, 15), (1.445, -26, 26), (1.492, -40, 40)], shirt, off=.005)
    for s in (-1, 1):
        torso.strap(g, [(1.095, s * 17), (1.37, s * 20), (1.445, s * 32), (1.488, s * 46)], .026,
                    tone(jacket, 1.2), off=.011)
        for y in (1.170, 1.255, 1.340):
            w.button(p, torso, y, s * 27, '#e0c070', radius=.010, off=.010)
    w.scarf(p, red, tail=True)
    # leather apron: bib and a split skirt that follows the legs
    torso.patch(g, [(1.095, -46, 46), (1.190, -40, 40), (1.290, -24, 24)], apron, off=.024)
    for s in (-1, 1):
        torso.strap(g, [(1.285, s * 22), (1.40, s * 34), (1.482, s * 62)], .022, tone(apron, .8), off=.024)
    front = p.hips.point(.99, 0).z
    for s, side in ((1, 'R'), (-1, 'L')):
        rows = [(1.085, .108, front + .034, 0), (.975, .124, front + .036, .3), (.840, .132, front + .040, .85),
                (.660, .136, front + .034, 1)]
        verts, weights = [], []
        for y, half, z, t in rows:
            for x, dz in ((.0012, 0), (half * .55, -.004), (half, -.030)):
                verts += [Vector((s * x, y, z + dz)), Vector((s * x, y, z + dz - .012))]
                weights += [blend(('pelvis', 1 - t), ('thigh_' + side, t))] * 2
        faces = []
        for r in range(3):
            for c in range(2):
                a = r * 6 + c * 2
                quad = [a, a + 2, a + 8, a + 6]
                back = [a + 1, a + 7, a + 9, a + 3]
                faces += [quad if s < 0 else quad[::-1], back if s < 0 else back[::-1]]
            for c, flip in ((2, True),):
                a = r * 6 + c * 2
                edge = [a, a + 6, a + 7, a + 1]
                faces.append(edge if (s < 0) != flip else edge[::-1])
        for r, flip in ((0, True), (3, False)):
            for c in range(2):
                a = r * 6 + c * 2
                edge = [a, a + 1, a + 3, a + 2]
                faces.append(edge if (s < 0) == flip else edge[::-1])
        emit(g, verts, faces, apron, weights)
    w.belt(p, '#33241a', buckle=BRASS, y=1.050, height=.042, off=.030)
    w.pouch(g, p.hips, .990, 98, (.090, .115, .060), '#33241a', off=.016)
    rigid(g, lathe([(0, -.050), (.042, -.046), (.048, 0), (.042, .046), (0, .050)], 9, ['#8a5a34'] * 4,
                   center=(p.hips.point(1.0, 262).x - .048, .975, 0)), {'pelvis': 1})
    for side in 'RL':
        p.arms[side].band(g, .940, .972, '#3a2b20', off=.008)
    p.hands()
    p.shoes('shoe', '#2b211a', '#17110d', '#8d979d')
    head = face(p, iris='#24150c', brow='#171010', lips='#82433a')
    head.hair('crew', '#221a19', under=True)
    for s in (-1, 1):
        rigid(g, tube([head.point(1.680, s * 78, .008), head.point(1.610, s * 66, .012),
                       head.point(1.570, s * 40, .012)], [.014, .026, .012], '#1d1615', sides=6, smooth=2,
                      flat=.55), HEAD)
    head.moustache('#1d1615', droop=.008, size=1.1)
    knit_cap(head, red, '#e6dcc3')
    rigid(g, lathe([(0, -.030), (.028, -.018), (.033, .006), (.020, .028), (0, .034)], 8, '#e6dcc3',
                   center=(0, 1.846, -.030)).jitter(.10, 7), HEAD)
    p.sockets()


def naval_marine(g):
    p = Person(g, skin=SKIN['fair'], bulk=1.03)
    red, white, black = '#b5302f', '#ecebe3', '#1a1d22'
    torso = p.torso(red, hem=(1.000, .008), sleeve='long', grow=.004, lining='#e6e2d4')
    p.pants(white, width=.98, boot=black, boot_top=.52, boot_grow=.006, cuff=white, waist=white)
    p.neck()
    torso.strap(g, [(1.468, 66), (1.40, 34), (1.30, 4), (1.20, -28), (1.105, -62)], .046, white, off=.014)
    torso.strap(g, [(1.468, -66), (1.40, -34), (1.30, -4), (1.20, 28), (1.105, 62)], .046, white, off=.020)
    torso.strap(g, [(1.468, 114), (1.34, 160), (1.17, 214), (1.105, 250)], .046, white, off=.014)
    torso.strap(g, [(1.468, 246), (1.34, 200), (1.17, 146), (1.105, 110)], .046, white, off=.020)
    torso.disc(g, 1.305, 0, .032, BRASS, off=.030, sides=8, material=1)
    torso.disc(g, 1.305, 0, .013, '#f1d27c', off=.037, sides=8)
    button_row(p, 14, (1.150, 1.215), off=.012)
    button_row(p, 24, (1.385,), off=.012)
    w.belt(p, white, buckle=BRASS, y=1.055, height=.040, off=.022)
    z = p.hips.point(1.0, 180).z - .010
    rigid(g, box((.050, .985, z), (.135, .105, .044), black, .012), {'pelvis': 1})
    rigid(g, box((.050, 1.012, z - .001), (.145, .060, .044), tone(black, 1.5), .008), {'pelvis': 1})
    rigid(g, lathe([(0, -.004), (.018, 0), (0, .006)], 6, BRASS, axis='Z', center=(.050, 1.000, z - .024),
                   material=1), {'pelvis': 1})
    x = p.hips.point(1.050, 270).x - .022
    rigid(g, tube([(x, 1.050, -.030), (x - .030, .760, -.105)], [.018, .008], black, sides=6, flat=.6),
          blend(('pelvis', .6), ('thigh_L', .4)))
    rigid(g, tube([(x + .006, 1.035, -.026), (x + .002, 1.110, -.004)], [.012, .014], BRASS, sides=6, material=1),
          blend(('pelvis', .6), ('thigh_L', .4)))
    w.skirt(p, red, hem=.82, opening=68, flare=.001, top=1.078, lining=white, trim=white, off=.008, back_vent=3.0)
    p.collar(white, opening=22, top=1.522, tip=1.468, under='#c9c6bb')
    for side in 'RL':
        p.arms[side].band(g, .948, 1.005, '#e8e4d2', off=.012)
        p.arms[side].disc(g, .978, 45, .010, BRASS, off=.022)
        p.arms[side].band(g, 1.365, 1.383, white, off=.012)
        for y in (.20, .29, .38, .47):
            p.legs[side].disc(g, y, 90, .010, BRASS, off=.010)
    p.hands('#ecebe3')
    p.shoes('shoe', black, '#0d0f12', BRASS)
    head = face(p, iris='#3d6b8c', brow='#8a6428', lips='#b4645a')
    freckle = '#c58664'
    for x_, y_ in ((.034, 1.642), (.046, 1.648), (.040, 1.634)):
        for s in (-1, 1):
            head.decal([(s * x_ - .0028, y_), (s * x_, y_ - .0028), (s * x_ + .0028, y_), (s * x_, y_ + .0028)],
                       .0022, freckle, walls=False)
    head.hair('crew', '#c99a48', under=True)
    shako(head, black, BRASS, '#e8e4d8')
    p.sockets()


def naval_sailor(g):
    p = Person(g, skin=SKIN['deep'], bulk=.99)
    white, blue, navy, black = '#eeeee6', '#2f5f93', '#23345a', '#16181d'
    torso = p.torso(white, sleeve='long', tuck=True, sleeve_grow=.004, cuff=navy)
    p.pants(white if False else '#e4e0d0', width=1.10, flare=.036, waist=black)
    p.neck()
    for y in (1.130, 1.185, 1.240, 1.295):
        torso.band(g, y, y + .024, blue, off=.0035)
    for side in 'RL':
        for y in (1.030, 1.130, 1.230, 1.310):
            p.arms[side].band(g, y, y + .026, blue, off=.0035)
    # square sailor collar: a flap on the back and two tails to the knot
    torso.patch(g, [(1.300, 132, 228), (1.430, 120, 240), (1.492, 112, 248)], navy, off=.016)
    for off_y in (1.318, 1.342):
        torso.strap(g, [(off_y, 138), (off_y, 222)], .008, white, off=.022)
    for s in (-1, 1):
        torso.strap(g, [(1.494, s * 110), (1.480, s * 62), (1.420, s * 30), (1.335, s * 4)], .046, navy, off=.017)
        torso.strap(g, [(1.492, s * 100), (1.474, s * 60), (1.420, s * 36), (1.345, s * 12)], .007, white,
                    off=.024)
    knot = torso.at(1.325, 0, .034)
    rigid(g, lathe([(0, -.022), (.026, -.008), (.022, .014), (0, .022)], 7, '#c23b32', center=knot), CHEST)
    for s in (-1, 1):
        rigid(g, tube([knot, knot + Vector((s * .020, -.050, .004)), knot + Vector((s * .040, -.105, -.004))],
                      [.016, .024, .012], '#c23b32', sides=4, smooth=2, flat=.35), CHEST)
    w.belt(p, black, buckle=STEEL, y=1.048, height=.042, off=.012)
    edge = p.hips.point(1.060, 90).x + .014
    rigid(g, tube([(edge, 1.070, .020), (edge + .016, .940, .030)], [.016, .010], LEATHER, sides=6),
          blend(('pelvis', .7), ('thigh_R', .3)))
    p.hands()
    p.shoes('shoe', black, '#0c0d10', '#3a3f48')
    head = face(p, iris='#20130b', brow='#110c0a', lips='#85453b', smile=.009)
    head.hair('crew', '#171112', under=True)
    sailor_hat(head, '#eae3c8', black, black)
    p.sockets()


# -- divers, fisherman, merchant ------------------------------------------------------

def diver_brass(g):
    p = Person(g, skin=SKIN['tan'], bulk=1.20)
    canvas, patch, brass, copper, lead, rubber = '#a8956b', '#8d7a54', '#c59a45', '#a9643a', '#59636b', '#2c2f33'
    torso = p.torso(canvas, sleeve='long', grow=.010, sleeve_grow=.010, cuff=rubber, tuck=True)
    p.pants(canvas, width=1.20, flare=.012, waist=canvas)
    p.neck(canvas)
    for side in 'RL':
        p.legs[side].patch(g, [(.515, 40, 140), (.625, 40, 140)], patch, off=.010)
        p.arms[side].patch(g, [(1.120, -130, -20), (1.180, -130, -20)], patch, off=.008)
        p.arms[side].band(g, .955, .990, rubber, off=.012)
    # corselet: breast plate over the shoulders, clamped with bolts
    torso.band(g, 1.355, 1.440, brass, off=.030, material=1)
    torso.band(g, 1.340, 1.362, copper, off=.042, material=1)
    collar = lathe([(.205, -.052), (.192, -.020), (.150, .010), (.122, .030), (.112, .060)], 16,
                   [brass, brass, brass, copper], material=1)
    collar.scale((1.18, 1, .86)).move((0, 1.470, -.006))
    rigid(g, collar, CHEST)
    for a in (-150, -105, -62, -22, 22, 62, 105, 150):
        torso.disc(g, 1.352, a, .016, '#e8c570', off=.056, sides=6, material=1)
    # helmet
    center = Vector((0, 1.668, -.004))
    profile = [(.112, -.160), (.120, -.140), (.152, -.085), (.166, -.010), (.156, .066), (.118, .128),
               (.062, .158), (0, .166)]
    sphere = lathe(profile, 16, [copper] + [brass] * 6, material=1)
    rigid(g, sphere.move(center), CHEST)

    def port(axis, at, radius, flip=1):
        ring = lathe([(radius * .80, -.030), (radius * 1.20, -.024), (radius * 1.18, .012), (radius * .98, .020),
                      (radius * .84, .012)], 12, [copper, copper, '#e8c570', '#e8c570'], axis=axis, material=1)
        glass = lathe([(0, -.004), (radius * .86, .002), (radius * .55, .016), (0, .020)], 12, '#23495a', axis=axis,
                      material=2)
        for part in (ring, glass):
            scale = {'Z': (1, 1, flip), 'X': (flip, 1, 1), 'Y': (1, flip, 1)}[axis]
            rigid(g, part.scale(scale).move(at), CHEST)

    port('Z', center + Vector((0, -.004, .160)), .072)
    for s in (-1, 1):
        port('X', center + Vector((s * .156, .006, .014)), .048, s)
        for dy in (-.022, .022):
            rigid(g, tube([center + Vector((s * .178, dy, -.042)), center + Vector((s * .190, dy, .014)),
                           center + Vector((s * .178, dy, .070))], .005, '#e8c570', sides=4, smooth=2,
                          material=1), CHEST)
    for dx in (-.026, .026):
        rigid(g, tube([center + Vector((dx, -.076, .178)), center + Vector((dx, -.004, .196)),
                       center + Vector((dx, .068, .178))], .005, '#e8c570', sides=4, smooth=2, material=1), CHEST)
    port('Y', center + Vector((0, .160, -.004)), .040)
    for s in (-1, 1):
        port('Z', center + Vector((s * .088, .104, .112)), .020)
    # air hose from the back of the helmet down to the belt
    hose = [center + Vector((.030, .055, -.150)), Vector((.120, 1.690, -.245)), Vector((.205, 1.470, -.230)),
            Vector((.245, 1.180, -.170)), Vector((.205, 1.045, -.100))]
    rigid(g, tube(hose, .022, rubber, sides=7, smooth=3), CHEST)
    rigid(g, lathe([(0, -.030), (.034, -.022), (.034, .022), (0, .030)], 8, brass, material=1,
                   center=hose[0]), CHEST)
    # breast and back weights on their ropes
    for side, depth in ((0, 1), (180, -1)):
        center_w = torso.at(1.235, side, .046)
        rigid(g, box(center_w, (.150, .135, .062), lead, .028, material=1), CHEST)
        for s in (-1, 1):
            rigid(g, tube([center_w + Vector((s * .050, .060, 0)),
                           torso.at(1.385, (s * 34) if depth > 0 else 180 - s * 34, .048)], .009, '#5a4630',
                          sides=4), CHEST)
    w.belt(p, '#4a3222', buckle=brass, y=1.040, height=.070, off=.020)
    for a in (48, 132, 228, 312):
        w.mounted(g, p.hips, 1.015, a, (.072, .085, .046), lead, off=.022, weights={'pelvis': 1}, material=1)
    w.mounted(g, p.legs['R'], .690, 92, (.048, .185, .032), '#3f2b1d', off=.006, weights={'thigh_R': 1})
    w.mounted(g, p.legs['R'], .806, 92, (.026, .070, .028), brass, off=.006, weights={'thigh_R': 1})
    p.hands()
    p.shoes('heavy', '#4d565e', '#2b3035', brass)
    for side, s in (('R', 1), ('L', -1)):
        foot = {'foot_' + side: 1}
        rigid(g, box((s * .115, .064, .152), (.150, .086, .086), brass, .034, material=1), foot)
        rigid(g, box((s * .115, .025, .050), (.170, .047, .318), lead, .016, material=1), foot)
        for z in (.010, .085):
            rigid(g, box((s * .115, .100, z), (.146, .052, .030), LEATHER, .012), foot)
    p.sockets()


def diver_light(g):
    p = Person(g, female=True, skin=SKIN['olive'])
    suit, stripe, black, tank, yellow = '#232c36', '#17a2a0', '#15181d', '#d9dee0', '#e9bf32'
    torso = p.torso(suit, sleeve='long', cuff=stripe, tuck=True)
    p.pants(suit, width=.98, cuff=stripe, waist=suit)
    p.neck(suit)
    torso.patch(g, [(1.095, 62, 112), (1.29, 62, 104), (1.37, 56, 80)], stripe, off=.004)
    torso.patch(g, [(1.095, 248, 298), (1.29, 256, 298), (1.37, 280, 304)], stripe, off=.004)
    zipper_line = [(1.14, 0), (1.470, 0)]
    torso.strap(g, zipper_line, .012, stripe, off=.006)
    for side, s in (('R', 1), ('L', -1)):
        p.legs[side].patch(g, [(.20, 70, 110), (.50, 70, 110), (.84, 68, 112)], stripe, off=.005)
        p.arms[side].patch(g, [(1.04, -18, 18), (1.34, -18, 18)], stripe, off=.005)
    # harness, weight belt and one tank
    for s in (-1, 1):
        torso.strap(g, [(1.14, s * 60), (1.29, s * 40), (1.43, s * 36), (1.490, s * 70), (1.480, s * 122),
                        (1.38, s * 150)], .038, black, off=.012)
    torso.band(g, 1.255, 1.285, black, off=.014)
    torso.disc(g, 1.270, 0, .020, yellow, off=.020, sides=4)
    w.belt(p, black, buckle=STEEL, y=1.030, height=.048, off=.016)
    for a in (70, 290, 140, 220):
        w.mounted(g, p.hips, 1.052, a, (.058, .068, .036), yellow, off=.014, weights={'pelvis': 1})
    z = torso.point(1.28, 180).z - .080
    rigid(g, lathe([(0, -.195), (.060, -.188), (.070, -.165), (.070, .140), (.052, .185), (.024, .205),
                    (0, .208)], 12, [black, black, tank, tank, tank, STEEL], center=(0, 1.270, z), material=1), CHEST)
    rigid(g, box((0, 1.490, z), (.085, .034, .036), black, .010), CHEST)
    for y in (1.190, 1.345):
        rigid(g, lathe([(.073, -.014), (.073, .014)], 12, black, center=(0, y, z)), CHEST)
    # regulator hose over the shoulder to the chest
    mouth = torso.at(1.315, -24, .040)
    rigid(g, tube([Vector((-.030, 1.492, z)), Vector((-.135, 1.580, z + .050)), Vector((-.140, 1.520, .040)),
                   mouth], .012, black, sides=5, smooth=3), CHEST)
    rigid(g, lathe([(0, -.016), (.028, -.006), (.028, .010), (0, .018)], 8, ['#2b3138', yellow, yellow], axis='Z',
                   center=mouth), CHEST)
    # knife strapped to the calf
    for y in (.300, .395):
        p.legs['R'].band(g, y, y + .022, black, off=.008)
    w.mounted(g, p.legs['R'], .350, 90, (.036, .135, .026), '#3b4249', off=.010, weights={'shin_R': 1})
    w.mounted(g, p.legs['R'], .442, 90, (.022, .058, .024), yellow, off=.010, weights={'shin_R': 1})
    p.hands()
    # open heel fins on neoprene boots
    p.shoes('shoe', black, black, stripe)
    for side, s in (('R', 1), ('L', -1)):
        foot = {'foot_' + side: 1}
        x = s * .115
        outline = [(x - .052, .040), (x + .052, .040), (x + .068, .200), (x + .100 + s * .012, .425),
                   (x + .040, .405), (x, .420), (x - .040, .405), (x - .100 + s * .012, .425), (x - .068, .200)]
        rigid(g, extrude(outline, .004, .022, stripe, axis='Y'), foot)
        for dx in (-.040, .040):
            rigid(g, tube([(x + dx, .030, .170), (x + dx * 1.7, .026, .385)], [.008, .007], black, sides=4), foot)
        rigid(g, box((x, .052, .150), (.118, .060, .085), black, .022), foot)
    head = face(p, iris='#2c6170', brow='#2a1a14', lips='#a8504c')
    head.hair('bun', '#31201a')
    # mask pushed up onto the forehead, with strap and snorkel
    pane = [(-.068, 1.740), (-.064, 1.792), (-.018, 1.798), (0, 1.780), (.018, 1.798), (.064, 1.792), (.068, 1.740),
            (.020, 1.734), (0, 1.750), (-.020, 1.734)]
    frame = extrude(pane, .108, .140, stripe, axis='Z', bevel=.006)
    rigid(g, frame, HEAD)
    for s in (-1, 1):
        lens = extrude([(s * .012, 1.750), (s * .016, 1.784), (s * .058, 1.782), (s * .060, 1.748)], .136, .146,
                       '#2b5566', axis='Z', material=2)
        rigid(g, lens, HEAD)
    strap = [(.068, 1.766, .112)] + [head.point(1.760, a, .030) for a in (60, 100, 150, 180, 210, 260, 300)] \
        + [(-.068, 1.766, .112)]
    rigid(g, tube(strap, .009, black, sides=4, flat=2.0), HEAD)
    rigid(g, tube([(-.118, 1.610, .050), (-.132, 1.700, .044), (-.134, 1.815, .010), (-.122, 1.885, -.030)],
                  .014, yellow, sides=6, smooth=3), HEAD)
    rigid(g, tube([(-.118, 1.612, .050), head.front(-.030, 1.584, .012)], [.014, .012], black, sides=6, smooth=2), HEAD)
    p.sockets()


def fisherman(g):
    p = Person(g, skin=SKIN['porcelain'], bulk=1.12, belly=.014)
    oil, sweater, boot, wool = '#e3ae23', '#2f4468', '#2d3a33', '#d7d2c4'
    torso = p.torso(oil, sleeve='long', grow=.012, sleeve_grow=.010, cuff=tone(oil, .72))
    p.pants('#3d4a55', width=1.10, boot=boot, boot_top=.52, boot_grow=.020, cuff=tone(boot, 1.5), waist=oil)
    p.neck()
    # roll neck of the knitted sweater
    r = p.shape['neck'] * p.bulk
    for y, grow, paint in ((1.500, 1.32, sweater), (1.524, 1.20, tone(sweater, 1.2))):
        pts = [Vector((r * grow * sin(radians(a)), y, r * grow * cos(radians(a)) - .004)) for a in range(0, 360, 36)]
        rigid(g, tube(pts, .017, paint, sides=5, closed=True), blend(('neck', .6), ('chest', .4)))
    torso.strap(g, [(1.10, 2), (1.475, 2)], .030, tone(oil, .84), off=.008)
    for y in (1.145, 1.230, 1.315, 1.400):
        w.button(p, torso, y, 4, '#4a3a22', radius=.014, off=.012)
    for s in (-1, 1):
        w.pocket(p, torso, 1.105, s * 44 - 15, s * 44 + 15, .085, tone(oil, .93), tone(oil, .8), off=.010)
    w.skirt(p, oil, hem=.69, opening=5, flare=.035, top=1.085, lining=tone(oil, .6), trim=tone(oil, .8))
    w.belt(p, '#6d4a2c', buckle=STEEL, y=1.048, height=.042, off=.020)
    # wicker creel behind the left hip (clear of the hanging arm) with its strap, one fish looking out
    torso.strap(g, [(1.11, -130), (1.22, -40), (1.34, 4), (1.44, 44), (1.490, 84), (1.470, 130), (1.34, 178),
                    (1.20, 226), (1.11, 232)], .030, '#6d4a2c', off=.026)
    x = -.150
    back = p.hips.point(1.0, 180).z - .068
    weights = blend(('pelvis', .78), ('spine', .22))
    creel = lathe([(0, -.095), (.072, -.090), (.088, -.045), (.092, .010), (.086, .060), (.094, .072),
                   (.080, .082), (0, .074)], 10, ['#9b7440', '#b98d50', '#9b7440', '#b98d50', '#7e5b31', '#7e5b31',
                                                 '#4f3a20'])
    creel.scale((1.05, 1, .72)).move((x, .985, back))
    rigid(g, creel.jitter(.07, 5), weights)
    rigid(g, tube([(x + .004, 1.040, back), (x - .022, 1.110, back - .006), (x - .044, 1.150, back - .010)],
                  [.028, .022, .012], '#8fa9b5', sides=7, smooth=2, flat=.45), weights)
    for s in (-1, 1):
        rigid(g, tube([(x - .040, 1.142, back - .010), (x - .056 + s * .026, 1.188, back - .012)], [.010, .014],
                      '#6d8894', sides=4, flat=.3), weights)
    for dx, a in ((-.050, 232), (.050, 205)):
        rigid(g, tube([torso.at(1.11, a, .024), Vector((x + dx, 1.055, back))], .010, '#6d4a2c', sides=4,
                      flat=1.6), weights)
    p.hands()
    p.shoes('heavy', boot, '#1b211d', boot)
    head = face(p, iris='#4f7688', brow='#b8b4ac', lips='#ab6a5c')
    head.hair('crew', '#c3c0b8', under=True)
    head.beard('#cbc8c0', 'full', length=.030)
    head.moustache('#d8d5ce', droop=.014, size=1.25)
    souwester(head, '#e8b62a')
    # a short pipe in the corner of the mouth
    rigid(g, tube([head.front(.018, 1.588, .002), (.040, 1.572, .140), (.052, 1.574, .158)], .006, '#2c1e14',
                  sides=5), HEAD)
    rigid(g, lathe([(0, -.016), (.014, -.012), (.017, .014), (.012, .016), (0, .008)], 8,
                   ['#5a3820', '#5a3820', '#5a3820', '#f08030'], center=(.053, 1.586, .162)), HEAD)
    p.sockets()


def merchant(g):
    p = Person(g, skin=SKIN['tan'], bulk=1.12, belly=.062)
    coat, waistcoat, shirt, trousers, black = '#2e5c48', '#a8383f', '#f2ecdd', '#6f6a63', '#1e1c20'
    torso = p.torso(coat, sleeve='long', grow=.004, cuff=tone(coat, .7))
    p.pants(trousers, width=1.08, boot=shirt, boot_top=.17, boot_grow=.006, cuff=tone(trousers, .8),
            waist=trousers)
    p.neck()
    torso.patch(g, [(1.095, -40, 40), (1.19, -38, 38), (1.29, -26, 26), (1.37, -20, 20), (1.43, -16, 16)],
                waistcoat, off=.006)
    torso.patch(g, [(1.375, -8, 8), (1.445, -26, 26), (1.492, -36, 36)], shirt, off=.010)
    cravat(p, '#e8e1cf')
    for y in (1.135, 1.195, 1.255, 1.315):
        w.button(p, torso, y, 0, GOLD, radius=.010, off=.012)
    # watch chain across the belly
    pts = [torso.at(y, a, .016) for y, a in ((1.180, 0), (1.140, 12), (1.142, 24), (1.170, 36))]
    rigid(g, tube(pts, .0055, GOLD, sides=4, smooth=3, material=1), {'spine': 1})
    for s in (-1, 1):
        torso.strap(g, [(1.095, s * 44), (1.19, s * 42), (1.29, s * 31), (1.37, s * 27), (1.445, s * 36),
                        (1.488, s * 48)], .038, tone(coat, 1.22), off=.013)
    w.skirt(p, coat, hem=.60, opening=66, flare=.026, top=1.082, lining='#d8b66a', back_vent=.8)
    w.belt(p, black, buckle=GOLD, y=1.038, height=.038, off=.012)
    x = p.hips.point(1.0, 58)
    n = p.hips.normal(1.0, 58)
    at = x + n * .050
    bag = lathe([(0, -.062), (.040, -.056), (.058, -.022), (.046, .022), (.018, .044), (.028, .066), (0, .058)], 9,
                ['#8a5d34', '#9a6b3c', '#9a6b3c', '#8a5d34', '#7a5230', '#7a5230'],
                center=(at.x, .965, at.z))
    rigid(g, bag, {'pelvis': 1})
    rigid(g, lathe([(.022, -.008), (.022, .008)], 9, GOLD, center=(at.x, 1.010, at.z), material=1), {'pelvis': 1})
    rigid(g, tube([(at.x, 1.028, at.z), x + n * .014 + Vector((0, .055, 0))], .007, black, sides=4), {'pelvis': 1})
    p.collar(coat, opening=52, top=1.528, tip=1.425, reach=.004, under=tone(coat, .7))
    p.hands()
    p.shoes('shoe', black, '#0f0e11', GOLD)
    for side in 'RL':
        p.arms[side].band(g, .926, .950, shirt, off=.010)
        for y in (.075, .120):
            p.legs[side].disc(g, y + .030, 90, .009, black, off=.008)
    head = face(p, iris='#33210f', brow='#4a2f1c', lips='#a05548', smile=.008)
    head.hair('crew', '#5a3a22', under=True)
    head.moustache('#5a3a22', droop=-.006, size=1.3)
    for s in (-1, 1):
        rigid(g, tube([head.point(1.690, s * 76, .006), head.point(1.625, s * 68, .010),
                       head.point(1.590, s * 50, .006)], [.012, .018, .005], '#5a3a22', sides=5, smooth=2,
                      flat=.5), HEAD)
    w.glasses(head, frame='#c9a24c')
    top_hat(head, black, '#8f2f38')
    p.sockets()


DESIGNS = {
    'pirate-captain': pirate_captain, 'pirate-gunner': pirate_gunner, 'pirate-swashbuckler': pirate_swashbuckler,
    'pirate-scout': pirate_scout, 'naval-officer': naval_officer, 'naval-gunner': naval_gunner,
    'naval-marine': naval_marine, 'naval-sailor': naval_sailor, 'diver-brass': diver_brass,
    'diver-light': diver_light, 'fisherman': fisherman, 'merchant': merchant}


def person(entry):
    g = Mesh(entry['id'])
    DESIGNS[entry['design']](g)
    g.bone = None
    return g, humanoid_bones(), marine_pose


def marine_pose(bones,action,t):
    aliases={'crouch':'crouch_idle','jump':'jump_start','land':'jump_land','saber_attack':'punch','block':'rifle_idle','pistol_fire':'rifle_fire','pistol_reload':'rifle_reload','cannon_operate':'push'}
    points=human_pose(bones,aliases.get(action,action),t)
    if action not in ('swim','tread_water','dive'):return points
    for side,s in [('L',-1),('R',1)]:
        phase=t*tau+(pi if s==1 else 0)
        shoulder=Vector((s*.255,1.415,0));hand=Vector((s*(.3+.14*sin(phase)),1.35+.3*cos(phase),.22*sin(phase)))
        elbow,hand=two_bone(shoulder,hand,.271,.222,(s,0,-1))
        points['upper_arm_'+side]=(shoulder,elbow);points['forearm_'+side]=(elbow,hand);points['hand_'+side]=(hand,hand+Vector((0,-.09,0)))
        hip=Vector((s*.108,.98,0));ankle=Vector((s*.12,.18,.18*sin(phase)))
        knee,ankle=two_bone(hip,ankle,.43,.43,(0,0,1))
        points['thigh_'+side]=(hip,knee);points['shin_'+side]=(knee,ankle);points['foot_'+side]=(ankle,ankle+Vector((0,-.05,.17)))
    if action in ('swim','dive'):
        rotation=Matrix.Rotation(pi/2 if action=='swim' else pi*.72,3,'X');origin=Vector((0,.95,0))
        points={n:(rotation@(a-origin)+origin,rotation@(b-origin)+origin) for n,(a,b) in points.items()}
    return points
