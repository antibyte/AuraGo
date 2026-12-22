"""Clothing add-ons, hats and equipment for the shared people anatomy (MIT)."""
from math import sin, cos, pi, tau, radians, atan2
from mathutils import Vector, Matrix

from solids import Solid, tone, box, lathe, tube, extrude
from anatomy import emit, rigid, blend, shaped, mix, interp, shade, TORSO_ANGLES
from heads import CROWN

HEAD = {'head': 1}
CHEST = {'chest': 1}


def facing(normal):
    """Rotation that turns +Z into the horizontal direction of ``normal``."""
    return Matrix.Rotation(atan2(normal.x, normal.z), 3, 'Y')


def mounted(g, surf, v, a, size, paint, off=0.0, bevel=.008, weights=None, material=0):
    """A box sitting on the surface, its +Z along the surface normal."""
    n = surf.normal(v, a)
    center = surf.point(v, a) + n * (size[2] / 2 - .006 + off)
    solid = box(center, size, paint, min(bevel, min(size) * .3), rotation=facing(n), material=material)
    rigid(g, solid, weights or surf.weights(v, a))
    return center, n


def pouch(g, surf, v, a, size, paint, flap=None, off=0.0, weights=None):
    center, n = mounted(g, surf, v, a, size, paint, off, weights=weights)
    w, h, d = size
    top = center + Vector((0, h * .29, 0)) + n * .009
    rigid(g, box(top, (w * 1.12, h * .34, d * .94), flap or tone(paint, .8), .004, rotation=facing(n)),
          weights or surf.weights(v, a))


def belt(person, paint, buckle='#cfa45a', y=1.062, height=.040, off=.008):
    surf = person.hips
    surf.band(person.g, y, y + height, paint, off=off)
    mounted(person.g, surf, y + height / 2, 0, (.056, .046, .014), buckle, off=off - .001, bevel=.006)


def pocket(person, surf, v, a0, a1, height, paint, flap=None, off=.007):
    """Patch pocket with a flap."""
    surf.patch(person.g, [(v, a0, a1), (v + height, a0, a1)], paint, off=off)
    if flap is not False:
        surf.patch(person.g, [(v + height * .72, a0 - 1.5, a1 + 1.5), (v + height * 1.10, a0 - 1.5, a1 + 1.5)],
                   flap or tone(paint, .82), off=off + .005)


def vest(person, paint, opening=14, bottom=1.075, off=.011, trim=None):
    """Sleeveless vest: a lower wrap and two shoulder pieces that leave the arms free."""
    g, surf = person.g, person.torso_surf
    trim = trim or tone(paint, .75)
    bottom = max(bottom, surf.rings[0][0])
    surf.patch(g, [(bottom, opening, 360 - opening), (1.19, opening, 360 - opening),
                   (1.285, opening + 1, 359 - opening)], paint, off=off)
    for s in (1, -1):
        def span(y, a, b):
            return (y, a, b) if s > 0 else (y, 360 - b, 360 - a)
        surf.patch(g, [span(1.285, opening + 1, 52), span(1.365, opening + 6, 50), span(1.43, opening + 16, 50),
                       span(1.468, 34, 58)], paint, off=off)
        surf.strap(g, [(1.462, s * 46), (1.488, s * 75), (1.488, s * 108), (1.460, s * 138)], .040, paint,
                   off=off)
        surf.strap(g, [(bottom + .008, s * (opening + 1.5)), (1.285, s * (opening + 2.5)), (1.43, s * (opening + 17)),
                       (1.466, s * 36)], .012, trim, off=off + .004)
    surf.patch(g, [(1.285, 130, 230), (1.365, 126, 234), (1.468, 132, 228)], paint, off=off)


def skirt(person, paint, hem=.60, opening=16, flare=.0, top=1.075, lining=None, trim=None, off=0.0,
          back_vent=1.5, double=None, sides=(1, -1)):
    """Coat tails / trench skirt in two panels, each following its own leg."""
    g = person.g
    hips = person.shape['hips']
    b = person.bulk
    rows = [top, .975, .86, .74, hem] if top < 1.09 else [top, 1.045, .975, .86, .74, hem]
    lining = lining or tone(paint, .62)
    if trim:
        rows.insert(-1, hem + .028)   # braid woven along the lower edge

    def radii(y):
        base = hips[.975]
        if y > 1.09:
            torso = person.torso_surf
            return (torso.point(y, 90).x + .007 + off, torso.point(y, 0).z + .007 + off,
                    -torso.point(y, 180).z + .007 + off)
        high = min(top, 1.075)
        rx = interp([(hem, base[0] * b + .030 + flare), (.975, base[0] * b + .018), (high, hips[1.045][0] * b + .012)], y)
        rf = interp([(hem, base[1] * b + .036 + flare), (.975, base[1] * b + .022), (high, hips[1.045][1] * b + .014)], y)
        rb = interp([(hem, base[2] * b + .034 + flare), (.975, base[2] * b + .020), (high, hips[1.045][2] * b + .012)], y)
        return rx + off, rf + off, rb + off

    for s, side in ((1, 'R'), (-1, 'L')):
        if s not in sides:
            continue
        thigh = 'thigh_' + side
        share = {top: 0, 1.045: .04, .975: .22, .86: .80, .74: 1}
        angles = [opening, 40, 72, 110, 146, 180 - back_vent]
        angles = [opening] + [a for a in angles[1:] if a > opening + 8]
        # Wide panels are built in two halves: Blender's normal repair guesses wrong on a deeply curved shell.
        parts = [angles]
        if angles[-1] - angles[0] > 55:
            cut = len(angles) // 2
            parts = [angles[:cut + 1], [angles[cut] + .5] + angles[cut + 1:]]
        for half, part in enumerate(parts):
            n = len(part)
            verts, weights = [], []
            for layer in (0, 1):
                for y in rows:
                    rx, rf, rb = radii(y)
                    w = share.get(y, 1)
                    for i, a in enumerate(part):
                        if i == 0 and half == 0:
                            a = opening + (opening * .6 * (top - y) / (top - hem) if opening > 8 else 0)
                        x, z = shaped(a, rx, rf, rb, .82)
                        if layer:
                            x, z = x * .955, z * .945
                        verts.append(Vector((s * x, y, z)))
                        weights.append(blend(('pelvis', 1 - w), (thigh, w)))
            faces, paints = [], []
            rows_n = len(rows)
            for layer in (0, 1):
                base = layer * rows_n * n
                for r in range(rows_n - 1):
                    for i in range(n - 1):
                        face = [base + r * n + i, base + r * n + i + 1, base + (r + 1) * n + i + 1,
                                base + (r + 1) * n + i]
                        colour = paint if layer == 0 else lining
                        if layer == 0 and trim and r == rows_n - 2:
                            colour = trim
                        faces.append(face if (layer == 0) == (s < 0) else face[::-1])
                        paints.append(shade(colour, sum((verts[k] for k in face), Vector()) / 4, .022, 19))
            inner = rows_n * n
            edge = trim or tone(paint, .8)
            for r in range(rows_n - 1):
                for i in (0, n - 1):
                    a, c = r * n + i, (r + 1) * n + i
                    face = [a, inner + a, inner + c, c]
                    faces.append(face if (i == 0) != (s < 0) else face[::-1])
                    paints.append(edge)
            for i in range(n - 1):
                for r, flip in ((0, False), (rows_n - 1, True)):
                    a = r * n + i
                    face = [a, a + 1, inner + a + 1, inner + a]
                    faces.append(face if flip == (s < 0) else face[::-1])
                    paints.append(edge)
            emit(g, verts, faces, paints, weights)
        if double:
            # a row of buttons down the front edge
            for y in double:
                rx, rf, rb = radii(y)
                x, z = shaped(opening + 6, rx, rf, rb, .82)
                w = share.get(y, .8)
                rigid(g, lathe([(0, -.004), (.011, 0), (.008, .008), (0, .010)], 6, trim or '#d9b35a', axis='Z',
                               center=(s * x, y, z - .002)), blend(('pelvis', 1 - w), (thigh, w)))


def button(person, surf, v, a, paint='#d9b35a', radius=.0105, off=.012):
    surf.disc(person.g, v, a, radius, paint, off=off)


# -- headwear -------------------------------------------------------------------

def peaked_cap(head, crown, band, visor, badge=None, height=.052, spread=.012):
    """Officer / police style cap with a stiff crown wider than the head."""
    g = head.g
    z = -.008
    body = lathe([(.103, 0), (.106, .032), (.106 + spread, height + .012), (.104 + spread, height + .022),
                  (.060, height + .030), (0, height + .028)], 14, [band, crown, crown, crown, crown], axis='Y')
    body.scale((1.0, 1, 1.12)).rotate(-.07, 'X').move((0, 1.738, z))
    rigid(g, body, HEAD)
    brim = []
    for k, (r0, r1, y) in enumerate([(1, 1, 0)]):
        angles = [-62, -40, -18, 0, 18, 40, 62]
        inner = [Vector((.106 * sin(radians(a)), 1.747, z + .117 * cos(radians(a)))) for a in angles]
        outer = [Vector((.118 * sin(radians(a)), 1.730, z + .117 * cos(radians(a)) + .052 * cos(radians(a))))
                 for a in angles]
        n = len(angles)
        verts = inner + outer + [v + Vector((0, -.008, 0)) for v in inner] + [v + Vector((0, -.008, 0)) for v in outer]
        faces = []
        for i in range(n - 1):
            faces += [[i, i + 1, n + i + 1, n + i], [2 * n + i + 1, 2 * n + i, 3 * n + i, 3 * n + i + 1],
                      [n + i, n + i + 1, 3 * n + i + 1, 3 * n + i], [i + 1, i, 2 * n + i, 2 * n + i + 1]]
        faces += [[0, n, 3 * n, 2 * n], [2 * n - 1, n - 1, 3 * n - 1, 4 * n - 1]]
        emit(g, verts, faces, visor, [HEAD] * len(verts))
    if badge:
        rigid(g, lathe([(0, -.006), (.019, -.002), (.015, .006), (0, .009)], 6, badge, axis='Z',
                       center=(0, 1.762, z + .120), material=1), HEAD)


def ball_cap(head, paint, front=None, button_paint=None, turned=False):
    """Soft cap with a curved peak; ``turned`` wears it backwards."""
    g = head.g

    def low(a):
        return interp([(0, 1.733), (60, 1.722), (100, 1.705), (180, 1.680)], abs(a))
    head.shell(low, lambda a, t: .019 + .006 * sin(pi * min(1, t * 1.15)), paint, rows=5, jitter=.02, sink=-.004)
    s = -1 if turned else 1
    angles = [-52, -30, -10, 10, 30, 52]
    n = len(angles)
    inner, outer = [], []
    for a in angles:
        p = head.surf.point(1.733 if not turned else 1.690, a if not turned else 180 + a)
        c = cos(radians(a))
        inner.append(p + Vector((p.x * .10, 0, s * .014)))
        outer.append(Vector((p.x * 1.18, p.y - .012 + .006 * c, p.z + s * (.040 + .042 * c))))
    verts = inner + outer + [v - Vector((0, .009, 0)) for v in inner] + [v - Vector((0, .009, 0)) for v in outer]
    faces = []
    for i in range(n - 1):
        faces += [[i, i + 1, n + i + 1, n + i], [2 * n + i + 1, 2 * n + i, 3 * n + i, 3 * n + i + 1],
                  [n + i, n + i + 1, 3 * n + i + 1, 3 * n + i], [i + 1, i, 2 * n + i, 2 * n + i + 1]]
    faces += [[0, n, 3 * n, 2 * n], [2 * n - 1, n - 1, 3 * n - 1, 4 * n - 1]]
    emit(g, verts, faces, front or tone(paint, .82), [HEAD] * len(verts))
    top = head.surf.point(1.800, 0)
    rigid(g, lathe([(.016, -.004), (.010, .010), (0, .012)], 6, button_paint or tone(paint, .8),
                   center=(0, CROWN + .026, -.010)), HEAD)


def brim_hat(head, paint, band, brim=.195, crown=.100, pinch=True, droop=.010, tilt=-.08, y=1.742,
             feather=None):
    """Fedora / explorer hat."""
    g = head.g
    z = -.008
    n = 18
    verts, faces, paints = [], [], []
    rings = [(.106, .000, band), (brim * .80, -droop * .4, paint), (brim, -droop, paint), (brim * .985, -droop + .009,
             tone(paint, 1.12)), (brim * .78, -droop * .4 + .011, paint), (.106, .014, paint)]
    for k, (r, dy, _) in enumerate(rings):
        for i in range(n):
            a = tau * i / n
            side = abs(sin(a)) ** 3
            lift = side * .022 if 1 <= k <= 4 and r > .12 else 0
            verts.append(Vector((r * sin(a) * .98, dy + lift, r * cos(a) * 1.08)))
    for k in range(len(rings)):
        j = (k + 1) % len(rings)
        for i in range(n):
            faces.append([k * n + i, k * n + (i + 1) % n, j * n + (i + 1) % n, j * n + i])
            paints.append(shade(rings[j][2] if k else paint, verts[k * n + i], .03, 23))
    disc = Solid(verts, faces, paints)
    disc.rotate(tilt, 'X').move((0, y, z))
    rigid(g, disc, HEAD)
    dome = lathe([(.108, .006), (.107, .040), (.102, .046), (.088, crown), (.058, crown + .020),
                  (0, crown - (.006 if pinch else -.022))], 14,
                 [band, paint, paint, paint, tone(paint, .9)], axis='Y')
    if pinch:
        for v in dome.verts:
            if v.y > crown * .7 and v.z > 0:
                v.x *= .72
    dome.scale((.99, 1, 1.09)).rotate(tilt, 'X').move((0, y, z))
    rigid(g, dome, HEAD)
    if feather:
        rigid(g, tube([(.108, y + .025, 0), (.125, y + .085, -.04), (.130, y + .120, -.11)], [.006, .022, .003],
                      feather, sides=5, smooth=3, flat=.35), HEAD)


def headset(head, shell='#2a3138', pad='#c9a03c', mic=True):
    g = head.g
    for s in (-1, 1):
        rigid(g, lathe([(0, -.004), (.040, 0), (.044, .016), (.030, .034), (0, .036)], 10,
                       [pad, shell, shell, shell], axis='X', center=(0, 0, 0)).scale((s, 1.12, 1)).move(
            (s * .098, 1.650, -.006)), HEAD)
    path = [(-.120, 1.670, -.010), (-.122, 1.770, -.012), (-.075, 1.842, -.014), (0, 1.858, -.014),
            (.075, 1.842, -.014), (.122, 1.770, -.012), (.120, 1.670, -.010)]
    rigid(g, tube(path, .011, shell, sides=6, smooth=3, flat=1.6), HEAD)
    if mic:
        rigid(g, tube([(-.126, 1.640, .000), (-.118, 1.595, .070), (-.070, 1.578, .122), (-.030, 1.578, .128)],
                      [.006, .005, .005], shell, sides=5, smooth=3), HEAD)
        rigid(g, box((-.026, 1.578, .128), (.030, .018, .018), shell, .005), HEAD)


def goggles(head, frame='#3a3f45', glass='#2f5d6e', y=1.752, up=True, strap='#59422f'):
    g = head.g
    for s in (-1, 1):
        a = s * 22
        p = head.surf.at(y, a, .030 if up else .012)
        n = head.surf.normal(y, a)
        turn = Matrix.Rotation(atan2(n.x, n.z), 3, 'Y') @ Matrix.Rotation(-.35 if up else 0, 3, 'X')
        ring = lathe([(.012, -.014), (.033, -.012), (.033, .008), (.025, .012)], 10, frame, axis='Z')
        lens = lathe([(0, .006), (.026, .007), (.018, .015), (0, .017)], 10, glass, axis='Z', material=2)
        for part in (ring, lens):
            part.scale((1.12, 1, 1)).transform(turn, p)
            rigid(g, part, HEAD)
    head.shell(lambda a: interp([(0, y - .008), (90, y - .022), (180, y - .052)], abs(a)),
               lambda a, t: .026 if abs(a) > 40 else .012, strap,
               top=None or y + .014, rows=2, jitter=0, sink=-.010) if False else None
    pts = [head.surf.at(interp([(30, y), (100, y - .030), (180, y - .058)], min(a, 360 - a)), a, .026)
           for a in (38, 70, 110, 145, 180, 215, 250, 290, 322)]
    rigid(g, tube(pts, .009, strap, sides=4, smooth=2, flat=1.7), HEAD)
    bridge = head.surf.at(y, 0, .034 if up else .016)
    rigid(g, box(bridge, (.022, .012, .012), frame, .003), HEAD)


def glasses(head, frame='#3b2f28', y=1.6715):
    g = head.g
    for s in (-1, 1):
        cx = s * .0385
        pts = [head.front(cx + s * u, y + v, .014) for u, v in
               ((-.022, -.010), (-.014, -.017), (.012, -.017), (.022, -.006), (.020, .014), (-.018, .016))]
        rigid(g, tube(pts, .0028, frame, sides=4, closed=True), HEAD)
        rigid(g, tube([head.front(s * .060, y + .006, .014), head.point(y + .004, s * 68, .012),
                       head.point(y - .012, s * 92, .016)], .0030, frame, sides=4), HEAD)
    rigid(g, tube([head.front(-.017, y + .006, .016), head.front(0, y + .012, .020), head.front(.017, y + .006, .016)],
                  .0026, frame, sides=4, smooth=2), HEAD)


def eye_patch(head, side=1, paint='#1c1b1f'):
    cx, cy = side * .0368, 1.671
    head.decal([(cx - .024, cy + .012), (cx - .014, cy - .018), (cx + .012, cy - .020), (cx + .024, cy + .006),
                (cx + .008, cy + .019)], .014, paint, sink=.002)
    rigid(head.g, tube([head.front(cx + side * .018, cy + .012, .010), head.point(1.720, side * 62, .024),
                        head.point(1.735, side * 120, .024), head.point(1.720, side * 180, .026)], .0045, paint,
                       sides=4, smooth=3), HEAD)
    rigid(head.g, tube([head.front(cx - side * .016, cy + .012, .012), head.point(1.722, -side * 20, .020),
                        head.point(1.752, -side * 80, .024), head.point(1.735, -side * 150, .026),
                        head.point(1.720, side * 180, .026)], .0045, paint, sides=4, smooth=3), HEAD)


# -- carried things ---------------------------------------------------------------

def backpack(person, paint, flap, roll=None, width=.29, height=.34, depth=.14, y=1.285, strap='#3c2f26'):
    g, surf = person.g, person.torso_surf
    back = surf.point(y, 180).z
    z = back - depth / 2 + .016
    body = box((0, y, z), (width, height, depth), paint, .045)
    rigid(g, body, CHEST)
    rigid(g, box((0, y + height / 2 - .055, z - .006), (width + .016, .13, depth + .006), flap, .03), CHEST)
    rigid(g, box((0, y - .075, z - depth / 2 - .012), (width * .66, .13, .045), tone(paint, .86), .016), CHEST)
    for s in (-1, 1):
        rigid(g, box((s * width * .24, y + height / 2 - .12, z - depth / 2 - .008), (.022, .075, .012), '#caa35b',
                     .003), CHEST)
        surf.strap(g, [(1.19, s * 140), (1.36, s * 142), (1.472, s * 118), (1.490, s * 80), (1.445, s * 42),
                       (1.33, s * 38), (1.20, s * 56), (1.15, s * 100)], .032, strap, off=.016)
    if roll:
        top = y + height / 2 + .045
        rigid(g, lathe([(0, -.185), (.048, -.180), (.060, -.150), (.060, .150), (.048, .180), (0, .185)], 10,
                       [tone(roll, .8), roll, roll, roll, tone(roll, .8)], axis='X', center=(0, top, z - .004)), CHEST)
        for s in (-1, 1):
            rigid(g, lathe([(.064, -.012), (.064, .012)], 10, strap, axis='X',
                           center=(s * .095, top, z - .004)), CHEST)


def shoulder_bag(person, paint, strap=None, side=-1, y=.99):
    g, surf = person.g, person.torso_surf
    strap = strap or tone(paint, .8)
    surf.strap(g, [(1.13, side * 100), (1.22, side * 42), (1.34, 0), (1.44, -side * 40),
                   (1.490, -side * 80), (1.470, -side * 130), (1.34, -side * 180), (1.20, -side * 228),
                   (1.13, -side * 260)], .026, strap, off=.019)
    x = side * (person.shape['hips'][.975][0] * person.bulk + .075)
    weights = blend(('pelvis', .75), ('spine', .25))
    rigid(g, box((x, y, .000), (.085, .175, .215), paint, .03), weights)
    rigid(g, box((x + side * .010, y + .040, .000), (.082, .10, .222), tone(paint, 1.14), .02), weights)
    rigid(g, box((x + side * .056, y + .002, .000), (.012, .030, .040), '#d0ab5f', .004), weights)
    top = surf.at(1.13, side * 100, .012)
    for z in (-.07, .07):
        rigid(g, tube([top, Vector((x - side * .010, y + .085, z))], .010, strap, sides=4, flat=1.6), weights)


def scarf(person, paint, tail=True):
    """Knotted neckerchief."""
    g = person.g
    r = person.shape['neck'] * person.bulk
    pts = [Vector((r * 1.22 * sin(radians(a)), 1.505 - .016 * max(0, cos(radians(a))),
                   r * 1.22 * cos(radians(a)) - .004)) for a in range(0, 360, 40)]
    rigid(g, tube(pts, .021, paint, sides=5, closed=True, flat=.8), blend(('neck', .5), ('chest', .5)))
    if tail:
        surf = person.torso_surf
        surf.patch(g, [(1.34, -4, 4), (1.41, -15, 15), (1.478, -24, 24)], paint, off=.022, sink=.0)
        rigid(g, box(surf.at(1.462, 0, .030), (.038, .032, .030), tone(paint, .85), .01), CHEST)


def armband(person, side, y, paint, angles=(-70, 70), height=.050):
    person.arms[side].band(person.g, y, y + height, paint, off=.008)
