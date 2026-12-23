"""Heads, faces, hair and head shells for the shared people anatomy (MIT).

The head is one ``Surf``; features, hair, beards and caps are built from it, so
they sit on the skull exactly and nothing hovers or cuts into the face.
"""
from math import sin, cos, pi, tau, radians, sqrt
from mathutils import Vector

from solids import tone, noise, lathe, tube, box, extrude, Solid
from anatomy import HEAD_ANGLES, vertical, emit, rigid, interp, shade

HEAD = {'head': 1}
# y: (cz, rx, front, back)
MALE = [(1.522, .036, .032, .052, .022), (1.540, .022, .061, .078, .046), (1.572, .008, .080, .092, .068),
        (1.612, .000, .089, .102, .090), (1.655, -.002, .092, .099, .105), (1.692, -.002, .095, .098, .112),
        (1.712, -.002, .097, .106, .113), (1.750, -.004, .095, .102, .113), (1.780, -.006, .080, .083, .095),
        (1.800, -.008, .048, .050, .060)]
FEMALE = [(1.530, .034, .017, .050, .018), (1.546, .021, .039, .075, .040), (1.575, .007, .062, .090, .064),
          (1.612, .000, .080, .099, .088), (1.655, -.002, .090, .097, .103), (1.692, -.002, .093, .096, .110),
          (1.712, -.002, .095, .102, .111), (1.750, -.004, .093, .100, .111), (1.780, -.006, .078, .081, .093),
          (1.800, -.008, .047, .049, .059)]
CROWN = 1.809


class Head:
    def __init__(self, person, lips=None, iris='#3b2a22', brow=None):
        self.g, self.person = person.g, person
        self.female, self.skin = person.female, person.skin
        self.lips = lips or (mix_hex(self.skin, '#b4463f', .55 if self.female else .3))
        self.iris, self.brow = iris, brow
        table = FEMALE if self.female else MALE
        self.surf = vertical(HEAD_ANGLES, [(y, cz, rx, f, b, HEAD) for y, cz, rx, f, b in table], power=.86)

    def point(self, y, a, off=0.0):
        return self.surf.at(y, a, off)

    def angle(self, x, y):
        """Front-half angle whose surface point has this x."""
        low, high = 0.0, 90.0
        for _ in range(24):
            mid = (low + high) / 2
            if self.surf.point(y, mid).x < abs(x):
                low = mid
            else:
                high = mid
        return low if x >= 0 else -low

    def front(self, x, y, off=0.0):
        a = self.angle(x, y)
        p = self.surf.at(y, a, off)
        if abs(x) < 1e-6:
            p.x = 0
        return p

    # -- the skull and face ------------------------------------------------------

    def skull(self):
        def paint(y, a):
            # A breath of warmth across cheeks and nose.
            if 1.595 < y < 1.66 and (20 < a < 62 or 298 < a < 340):
                return mix_hex(self.skin, '#c4584a', .09)
            return self.skin
        self.surf.mesh(self.g, paint, caps=(True, False), jitter=0)
        top = [self.surf.rings[-1][1][i] for i in range(len(HEAD_ANGLES))]
        n = len(top)
        emit(self.g, top + [Vector((0, CROWN, -.010))],
             [[i, (i + 1) % n, n] for i in range(n)], self.skin, [HEAD] * (n + 1))

    def decal(self, outline, off, paint, sink=.003, walls=True):
        """Thin conforming polygon on the face from (x, y) points."""
        cx = sum(x for x, y in outline) / len(outline)
        cy = sum(y for x, y in outline) / len(outline)
        n = len(outline)
        verts = [self.front(x, y, off) for x, y in outline] + [self.front(cx, cy, off)]
        verts += [self.front(x, y, -sink) for x, y in outline]
        faces = [[i, (i + 1) % n, n] for i in range(n)]
        if walls:
            faces += [[i, n + 1 + i, n + 1 + (i + 1) % n, (i + 1) % n] for i in range(n)]
        else:
            verts = verts[:n + 1]
        emit(self.g, verts, faces, paint, [HEAD] * len(verts))

    def face(self, eye_white='#f4efe6', lashes=None, stubble=None, smile=.0055):
        fem = self.female
        brow = self.brow or '#2e2320'
        lash = lashes or tone(brow, .7)
        for s in (-1, 1):
            cx, cy = s * .0365, 1.6715
            w, h = (.0185, .0122) if fem else (.0176, .0110)

            def eye(points, off, paint, dx=0, dy=0, walls=True):
                pts = [(cx + dx + s * u, cy + dy + v) for u, v in points]
                if s < 0:
                    pts.reverse()
                self.decal(pts, off, paint, walls=walls)

            eye([(-w, -.001), (-w * .55, -h * .85), (w * .5, -h * .88), (w, .001), (w * .55, h),
                 (-w * .5, h * .92)], .0030, eye_white)
            r = .0097 if fem else .0090
            eye([(r * cos(tau * i / 8), r * sin(tau * i / 8)) for i in range(8)], .0048, self.iris, dx=-s * .0006, walls=False)
            eye([(.0045 * cos(tau * i / 6), .0045 * sin(tau * i / 6)) for i in range(6)], .0062, '#14100f',
                dx=-s * .0006, walls=False)
            # one glint on the same side of both eyes
            gx = cx + .0032
            self.decal([(gx - .0022, cy + .0018), (gx, cy + .0005), (gx + .0022, cy + .0026),
                        (gx, cy + .0046)], .0076, '#ffffff', sink=-.0050, walls=False)
            flick = .0058 if fem else .0004
            eye([(-w - .001, .0000), (-w * .5, h * .82), (w * .5, h * .88), (w + flick, .0025),
                 (w * .55, h + (.0042 if fem else .0024)), (-w * .5, h + (.0032 if fem else .0018))],
                .0088 if fem else .0080, lash)
            thick = .0062 if fem else .0090
            lift = .0325 if fem else .0290
            eye([(-.0185, lift - thick * .5), (-.002, lift + .0030 - thick * .5), (.019, lift - .0015 - thick * .35),
                 (.0185, lift - .0015 + thick * .25), (-.002, lift + .0030 + thick * .5),
                 (-.0185, lift + thick * .5)], .0042, brow)
        self.nose()
        self.mouth(smile)
        self.ears()

    def nose(self):
        k = .9 if self.female else 1.1
        tip = 1.6315
        bridge = self.front(0, 1.690, -.002)
        base = self.front(0, 1.622, -.004)
        side = [self.front(s * .0065 * k, 1.675, -.002) for s in (-1, 1)]
        wing = [self.front(s * .019 * k, 1.626, -.003) for s in (-1, 1)]
        z = self.front(0, tip).z + .017 * k
        ridge = Vector((0, 1.646, z - .006))
        point = Vector((0, tip, z))
        under = Vector((0, 1.619, z - .014 * k))
        flare = [Vector((s * .013 * k, 1.628, z - .012 * k)) for s in (-1, 1)]
        verts = [bridge, side[0], side[1], ridge, point, under, flare[0], flare[1], wing[0], wing[1], base]
        B, SL, SR, R, T, U, FL, FR, WL, WR, BA = range(11)
        faces = [[B, SL, R], [B, R, SR], [SL, FL, R], [SR, R, FR], [R, FL, T], [R, T, FR], [T, FL, U], [T, U, FR],
                 [SL, WL, FL], [SR, FR, WR], [FL, WL, U], [FR, U, WR], [WL, BA, U], [WR, U, BA],
                 [B, BA, WL, SL], [B, SR, WR, BA]]
        shade_ = [self.skin] * 6 + [tone(self.skin, .86)] * 2 + [self.skin] * 2 + [tone(self.skin, .86)] * 2 \
            + [tone(self.skin, .84)] * 2 + [self.skin] * 2
        emit(self.g, verts, faces, shade_, [HEAD] * len(verts))

    def mouth(self, smile):
        w = .0245 if self.female else .0275
        y = 1.5905
        upper = [(-w, y + smile), (-w * .45, y + .0042), (0, y + .0026), (w * .45, y + .0042), (w, y + smile),
                 (w * .4, y - .0006), (-w * .4, y - .0006)]
        self.decal(upper, .0036, tone(self.lips, .78))
        lower = [(-w * .82, y + smile - .0028), (0, y - .0030), (w * .82, y + smile - .0028),
                 (w * .42, y - (.0112 if self.female else .0092)), (-w * .42, y - (.0112 if self.female else .0092))]
        self.decal(lower, .0030, mix_hex(self.lips, self.skin, .15))

    def ears(self):
        k = .86 if self.female else 1.0
        for s in (-1, 1):
            a = 94 * s
            anchor = self.point(1.648, a)
            outline = [(.010, -.030), (.020, -.012), (.019, .018), (.004, .030), (-.012, .024), (-.020, .004),
                       (-.010, -.022)]
            verts, faces, paints = [], [], []
            n = len(outline)
            for depth, scale in ((-.010, .9), (.010, 1.0), (.014, .62), (.006, .38)):
                for u, v in outline:
                    # the back of the ear stands further out than its front
                    out = depth + max(0, -u) * .35
                    verts.append(Vector((anchor.x + s * out * k, anchor.y + v * scale * k,
                                         anchor.z - .004 + u * scale * k)))
            for r, colour in enumerate((self.skin, self.skin, tone(self.skin, .82))):
                for i in range(n):
                    faces.append([r * n + i, r * n + (i + 1) % n, r * n + n + (i + 1) % n, r * n + n + i])
                    paints.append(colour)
            faces += [list(range(n)), [3 * n + i for i in range(n)]]
            paints += [self.skin, tone(self.skin, .8)]
            emit(self.g, verts, faces, paints, [HEAD] * len(verts))

    # -- shells: hair, caps, beards ------------------------------------------------

    def shell(self, low, off, paint, top=CROWN, rows=5, columns=None, bone=None, jitter=.05, seed=13,
              sink=.004, weights=None):
        """Closed cap over the skull above the line ``low(signed_angle)``.

        ``off(signed_angle, t)`` is the thickness, t = 0 at the lower edge and
        1 at the crown. ``columns`` (a partial arc of signed angles) makes a
        beard or band instead of a full cap.
        """
        closed = columns is None
        if closed:
            columns = [0, 15, 36, 48, 60, 74, 88, 105, 122, 152, 180, 208, 238, 255, 272, 286, 300, 312, 324, 345]
        n = len(columns)
        verts, weight = [], []
        crown = top >= CROWN - 1e-6
        last = 1.800 if crown else top

        def signed(a):
            a %= 360
            return a - 360 if a > 180 else a

        def place(y, a, depth):
            p = self.surf.point(min(y, 1.800), a)
            normal = self.surf.normal(min(max(y, 1.53), 1.797), a)
            q = p + normal * depth
            if y > 1.750 and depth > 0:
                q.y += depth * min(1, (y - 1.750) / .05) * .55
            return q

        for r in range(rows):
            t = r / (rows - 1)
            for a in columns:
                sa = signed(a)
                y = low(sa) + (last - low(sa)) * t
                verts.append(place(y, a, off(sa, t)))
                weight.append(weights(y, a) if weights else {bone or 'head': 1})
        # Only the lower rim goes back into the skull; the underside is never seen.
        rim = len(verts)
        for a in columns:
            y = low(signed(a))
            verts.append(place(y, a, -sink))
            weight.append(weights(y, a) if weights else {bone or 'head': 1})
        faces, paints = [], []
        wrap = n if closed else n - 1

        def add(face, painted=True):
            faces.append(face)
            centre = sum((verts[i] for i in face), Vector()) / len(face)
            colour = paint(centre) if callable(paint) else paint
            paints.append(shade(colour, centre, jitter if painted else 0, seed))

        for r in range(rows - 1):
            for i in range(wrap):
                j = (i + 1) % n
                add([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i])
        for i in range(wrap):
            j = (i + 1) % n
            add([rim + i, rim + j, j, i])
        if crown:
            base = (rows - 1) * n
            pole = len(verts)
            depth = off(0, 1)
            verts.append(Vector((0, CROWN + (depth * 1.5 if depth > 0 else depth), -.010)))
            weight.append(weight[0] if weights is None else weights(CROWN, 0))
            for i in range(wrap):
                add([base + i, base + (i + 1) % n, pole])
        else:
            back = len(verts)
            for a in columns:
                verts.append(place(last, a, -sink))
                weight.append(weights(last, a) if weights else {bone or 'head': 1})
            for i in range(wrap):
                j = (i + 1) % n
                add([(rows - 1) * n + i, (rows - 1) * n + j, back + j, back + i])
        emit(self.g, verts, faces, paints, weight)

    def hairline(self, front=1.757, temple=1.743, side=1.655, behind=1.672, nape=1.600):
        table = [(0, front), (34, front - .002), (58, temple), (72, temple - .018), (80, side), (86, side),
                 (92, behind + .020), (105, behind), (140, nape + .022), (180, nape)]
        return lambda a: interp(table, abs(a))

    def lock(self, path, radii, paint, flat=.45, off=None, bone='head', sides=5):
        """A tapered strand of hair; path = [(y, angle, off), ...] on the skull or raw points."""
        points = []
        for p in path:
            if isinstance(p, Vector):
                points.append(p)
            else:
                y, a, d = p
                q = self.surf.at(min(y, 1.800), a, d)
                if y > 1.800:
                    q.y += y - 1.800
                points.append(q)
        rigid(self.g, tube(points, radii, paint, sides=sides, smooth=2, flat=flat), bone)

    def hair(self, style, paint, under=False):
        """``under`` = only what shows below a hat: sides, nape and tails."""
        light, dark = tone(paint, 1.16), tone(paint, .86)
        if style == 'bald':
            return
        if under:
            self.shell(self.hairline(1.728, 1.722, 1.655, 1.668, 1.598), lambda a, t: .010 if t > 0 else .005,
                       paint, top=1.738, rows=4)
            self.tail(style, paint, under=True)
            return
        if style == 'buzz':
            self.shell(self.hairline(1.752, 1.738, 1.668, 1.668, 1.605), lambda a, t: .0045, paint, jitter=.07)
            return
        if style in ('crew', 'quiff', 'sidepart', 'curls'):
            def thick(a, t):
                side = .010 + .006 * min(1, t * 1.5)
                top = max(0, (t - .45) / .55)
                value = side + .006 * top
                if style == 'quiff':
                    value += .030 * max(0, 1 - abs(a) / 80) * max(0, min(1, t * 1.8)) * (1 - .55 * t)
                if style == 'sidepart':
                    value += (.012 if a > -28 else .002) * top
                    if -42 < a < -22 and t > .1:
                        value *= .55
                if style == 'curls':
                    value += .014 + .016 * noise((a, t * 90, 0), 4) * min(1, t * 2 + .3)
                return value if t > 0 else .006
            line = self.hairline()
            if style == 'curls':
                line = self.hairline(1.750, 1.736, 1.660, 1.655, 1.595)
            self.shell(line, thick, paint, rows=6, jitter=.09 if style == 'curls' else .05)
            if style == 'quiff':
                for a, b, lift, colour in ((-26, 22, .004, light), (2, 44, 0, paint), (-48, -4, -.006, dark)):
                    self.lock([(1.752, a, .010), (1.800, a * .7 + b * .3, .046 + lift), (1.816, b, .044),
                               (1.790, b * 2.2, .018)], [.012, .026, .022, .006], colour, flat=.55)
            if style == 'sidepart':
                # swept strands running from the parting over to the other temple
                self.lock([(1.766, -30, .010), (1.792, -4, .030), (1.772, 24, .028), (1.740, 50, .018),
                           (1.722, 64, .008)], [.010, .024, .023, .012, .003], light, flat=.42)
                self.lock([(1.796, -34, .012), (1.814, 0, .028), (1.796, 40, .024), (1.756, 70, .012)],
                          [.012, .028, .022, .004], paint, flat=.45)
                self.lock([(1.800, -44, .010), (1.800, -110, .020), (1.766, -150, .018)],
                          [.012, .024, .004], dark, flat=.45)
                self.lock([(1.800, -20, .016), (1.806, 80, .022), (1.770, 130, .018)],
                          [.014, .026, .004], dark, flat=.45)
                self.lock([(1.764, -38, .012), (1.752, -58, .016), (1.722, -70, .008)],
                          [.010, .015, .003], dark, flat=.5)
            if style == 'crew':
                for a in (-30, 0, 30):
                    self.lock([(1.760, a, .010), (1.792, a * .8, .026), (1.806, a * .6, .018)],
                              [.008, .016, .004], light if a == 0 else paint, flat=.5)
            return
        if style in ('ponytail', 'bun', 'braid', 'slick'):
            def thick(a, t):
                value = .008 + .012 * min(1, t * 1.6)
                if -52 < a < -34:
                    value *= .7
                return value if t > 0 else .006
            self.shell(self.hairline(1.755, 1.732, 1.662, 1.665, 1.600), thick, paint, rows=6)
            if style == 'slick':
                return
            # swept fringe across the forehead
            self.lock([(1.792, -40, .020), (1.778, -6, .026), (1.752, 26, .020), (1.718, 56, .012),
                       (1.690, 70, .008)], [.010, .024, .021, .012, .003], light, flat=.4)
            self.lock([(1.785, -46, .016), (1.752, -62, .018), (1.710, -74, .012), (1.664, -74, .008)],
                      [.012, .016, .010, .003], paint, flat=.45)
            self.lock([(1.700, 74, .006), (1.655, 76, .012), (1.600, 70, .012), (1.570, 68, .008)],
                      [.008, .009, .007, .002], dark, flat=.6, sides=5)
        self.tail(style, paint)
        self.loose(style, paint)

    def tail(self, style, paint, under=False):
        light, dark = tone(paint, 1.16), tone(paint, .86)
        if style == 'ponytail':
            root = self.surf.at(1.735, 180, .018)
            tail = [root, root + Vector((0, .012, -.038)), Vector((0, 1.690, -.172)), Vector((.004, 1.615, -.178)),
                    Vector((.012, 1.535, -.166)), Vector((.018, 1.478, -.168))]
            rigid(self.g, tube(tail, [.028, .042, .048, .040, .024, .004], paint, sides=7, smooth=2, flat=.8),
                  'head')
            rigid(self.g, tube([tail[1] + Vector((0, .004, .004)), tail[1] + Vector((0, -.008, -.012))],
                               .040, '#c9503f', sides=8, flat=.85), 'head')
            for dx, colour in ((-.022, light), (.024, dark)):
                self.lock([tail[1] + Vector((dx, .006, -.014)), Vector((dx * 1.6, 1.668, -.188)),
                           Vector((dx, 1.590, -.188)), Vector((dx * .4, 1.520, -.176))],
                          [.010, .014, .010, .002], colour, flat=.6, sides=5)
        if style == 'bun':
            root = self.surf.at(1.672 if under else 1.745, 180, .020)
            rigid(self.g, lathe([(0, -.048), (.040, -.038), (.056, -.008), (.047, .030), (.022, .046), (0, .050)],
                                10, [paint, light, paint, light, paint], axis='Z',
                                center=(0, root.y + .004, root.z - .026)).jitter(.07, 5), 'head')
        if style == 'braid':
            points = [(1.690, -.128), (1.625, -.140), (1.562, -.138), (1.500, -.150), (1.440, -.158),
                      (1.385, -.160)]
            for i, ((y0, z0), (y1, z1)) in enumerate(zip(points, points[1:])):
                bone = {'head': 1} if y0 > 1.60 else {'chest': .5, 'head': .5} if y0 > 1.52 else {'chest': 1}
                dx = .007 if i % 2 else -.007
                rigid(self.g, tube([(0, y0 + .006, z0), (dx, (y0 + y1) / 2, (z0 + z1) / 2 - .006), (0, y1 - .008, z1)],
                                   [.018, .033 - i * .002, .015], paint if i % 2 else light, sides=6, smooth=1 if i % 3 else 2), bone)
            rigid(self.g, tube([(0, 1.386, -.160), (0, 1.335, -.158)], [.014, .020, .004], paint, sides=6),
                  'chest')

    def loose(self, style, paint):
        light, dark = tone(paint, 1.16), tone(paint, .86)
        if style == 'bob':
            def low(a):
                return interp([(0, 1.752), (30, 1.748), (46, 1.705), (58, 1.610), (75, 1.556), (110, 1.548),
                               (180, 1.562)], abs(a))

            def thick(a, t):
                flare = .012 * max(0, 1 - t * 2.6) if abs(a) > 55 else 0
                return (.014 + .012 * min(1, t * 1.4) + flare) * (1 if t > 0 else .7)
            self.shell(low, thick, paint, rows=8)
            self.lock([(1.796, -36, .030), (1.782, 0, .036), (1.755, 30, .030), (1.718, 52, .026)],
                      [.010, .026, .022, .004], light, flat=.4)
            self.lock([(1.792, -40, .028), (1.756, -52, .028), (1.720, -54, .026)], [.014, .018, .003], paint)
        if style == 'long':
            def low(a):
                return interp([(0, 1.752), (34, 1.742), (50, 1.690), (62, 1.590), (80, 1.545), (180, 1.548)], abs(a))

            def thick(a, t):
                return (.015 + .012 * min(1, t * 1.4) + (.01 * noise((a // 30, 1, 0), 2) if t < .5 else 0)) \
                    * (1 if t > 0 else .7)
            self.shell(low, thick, paint, rows=8)
            for dx, colour, length in ((-.062, dark, 1.400), (0, paint, 1.360), (.062, light, 1.405)):
                top = Vector((dx, 1.600, -.108))
                rigid(self.g, tube([top, Vector((dx * 1.15, 1.520, -.138)), Vector((dx * 1.2, 1.450, -.142)),
                                    Vector((dx, length, -.140))], [.030, .040, .030, .006], colour, sides=7,
                                   smooth=3, flat=.55), {'head': .45, 'chest': .55})
            self.lock([(1.800, -30, .028), (1.780, 4, .034), (1.748, 36, .028), (1.690, 56, .022),
                       (1.620, 62, .020)], [.010, .026, .022, .016, .003], light, flat=.4)
        if style == 'afro':
            def thick(a, t):
                bump = .014 * noise((round(a / 24), round(t * 6), 0), 9)
                value = .030 + .030 * sin(pi * min(1, t * .85 + .1)) + bump
                return value if t > 0 else .008
            self.shell(self.hairline(1.752, 1.735, 1.668, 1.660, 1.600), thick, paint, rows=7, jitter=.1)
        if style == 'locs':
            self.shell(self.hairline(), lambda a, t: (.012 + .012 * t) if t > 0 else .006, dark, rows=5)
            for i, a in enumerate((70, 98, 124, 150, 180, 210, 236, 262, 290)):
                start = self.surf.at(1.745, a, .016)
                out = Vector((start.x, 0, start.z)).normalized()
                end = start + out * .040 + Vector((0, -.20 - .03 * (i % 3), -.012))
                rigid(self.g, tube([start, start + out * .030 + Vector((0, -.040, 0)), end],
                                   [.015, .014, .010], paint if i % 2 else light, sides=5, smooth=3), 'head')
            for a in (-40, -12, 16, 44):
                self.lock([(1.765, a, .012), (1.815, a, .030), (1.795, a + (180 - a) * .5, .030)],
                          [.013, .016, .010], paint if a % 3 else light, flat=.8, sides=5)

    def moustache(self, paint, droop=.010, size=1.0):
        for s in (-1, 1):
            p0 = self.front(0, 1.606, .006)
            p1 = self.front(s * .022, 1.604, .010)
            p2 = self.front(s * .040, 1.596 - droop, .006)
            rigid(self.g, tube([p0, p1, p2], [.006 * size, .010 * size, .002], paint, sides=5, smooth=2, flat=.7),
                  'head')

    def beard(self, paint, style='full', length=0.0):
        """Beard shell from sideburn to sideburn, lips kept free."""
        columns = [-92, -78, -62, -46, -32, -18, -7, 0, 7, 18, 32, 46, 62, 78, 92]

        def top(a):
            return interp([(0, 1.575), (7, 1.576), (18, 1.584), (32, 1.601), (46, 1.605), (62, 1.608),
                           (78, 1.640), (92, 1.672)], abs(a))

        low_table = {'full': [(0, 1.512), (32, 1.518), (62, 1.545), (92, 1.640)],
                     'short': [(0, 1.522), (32, 1.530), (62, 1.557), (92, 1.645)],
                     'goatee': [(0, 1.516), (32, 1.530), (46, 1.566)]}[style]
        if style == 'goatee':
            columns = [-34, -24, -12, 0, 12, 24, 34]
        thick = {'full': .022, 'short': .008, 'goatee': .012}[style]

        def low(a):
            return interp(low_table, abs(a))
        n = len(columns)
        rows = 4
        verts, faces, paints = [], [], []
        for layer in (0, 1):
            for r in range(rows):
                t = r / (rows - 1)
                for a in columns:
                    y = low(a) + (top(a) - low(a)) * t
                    edge = .45 if t in (0, 1) else 1
                    depth = thick * edge * (1 - .5 * max(0, abs(a) - 50) / 42) if layer == 0 else -.004
                    p = self.surf.at(max(y, 1.523), a, depth)
                    if y < 1.53:
                        p.y = y
                    if layer == 0 and length and r == 0 and abs(a) < 40:
                        p.y -= length * (1 - abs(a) / 40)
                        p.z += length * .25
                    verts.append(p)

        def add(face, painted):
            faces.append(face)
            centre = sum((verts[i] for i in face), Vector()) / len(face)
            paints.append(shade(paint, centre, .07 if painted else 0, 17))
        for layer in (0, 1):
            base = layer * rows * n
            for r in range(rows - 1):
                for i in range(n - 1):
                    face = [base + r * n + i, base + r * n + i + 1, base + (r + 1) * n + i + 1,
                            base + (r + 1) * n + i]
                    add(face if layer == 0 else face[::-1], layer == 0)
        inner = rows * n
        for i in range(n - 1):
            add([inner + i, inner + i + 1, i + 1, i], True)
            a, b = (rows - 1) * n + i, (rows - 1) * n + i + 1
            add([a, b, inner + b, inner + a], True)
        for i, flip in ((0, True), (n - 1, False)):
            for r in range(rows - 1):
                face = [r * n + i, inner + r * n + i, inner + (r + 1) * n + i, (r + 1) * n + i]
                add(face[::-1] if flip else face, True)
        emit(self.g, verts, faces, paints, [HEAD] * len(verts))


def mix_hex(a, b, t):
    from catalog import PALETTE
    x, y = (PALETTE.get(c, c).lstrip('#') for c in (a, b))
    return '#%02x%02x%02x' % tuple(round(int(x[i:i + 2], 16) * (1 - t) + int(y[i:i + 2], 16) * t)
                                   for i in (0, 2, 4))
