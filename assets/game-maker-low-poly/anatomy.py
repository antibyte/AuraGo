"""Skinned low-poly human anatomy shared by the people of both 3D packs (MIT).

Everything is authored for the ``humanoid-v1`` rest pose (metres, +Y up, +Z
forward, +X = the ``_R`` side) with explicit, smoothly blended bone weights.

A body part is a ``Surf``: rings of points around an axis. The same object that
builds the mesh can answer "where is the surface at (height, angle)", so
pockets, lapels, belts, faces and hair sit exactly on the body and bend with it.
"""
from math import sin, cos, pi, tau, sqrt, atan2, radians
from mathutils import Vector

from solids import Solid, tone, noise, loft, lathe, tube, extrude, box, superellipse


def blend(*pairs):
    """blend(('spine', .4), ('chest', .6)) -> normalised weight dict."""
    result = {}
    for bone, weight in pairs:
        if weight > 0:
            result[bone] = result.get(bone, 0) + weight
    total = sum(result.values())
    return {b: w / total for b, w in result.items()}


def mix(a, b, t):
    return blend(*([(k, v * (1 - t)) for k, v in a.items()] + [(k, v * t) for k, v in b.items()]))


def interp(table, x):
    """Piecewise linear lookup in [(x, y), ...] sorted by x."""
    if x <= table[0][0]:
        return table[0][1]
    for (a, ya), (b, yb) in zip(table, table[1:]):
        if x <= b:
            return ya + (yb - ya) * (x - a) / (b - a) if b > a else yb
    return table[-1][1]


def shaped(angle, rx, front, back, power):
    """Point of a squarish ring: angle 0 = front (+z), 90 = +x."""
    s, c = sin(radians(angle)), cos(radians(angle))

    def p(v):
        return (-1 if v < 0 else 1) * abs(v) ** power
    return rx * p(s), (front if c >= 0 else back) * p(c)


def emit(g, verts, faces, paints, weights, material=0):
    """Add one explicit piece with per-vertex weights to the body."""
    if isinstance(paints, str):
        paints = [paints] * len(faces)
    Solid(verts, faces, paints, material, weights).into(g)


def rigid(g, solid, bone):
    """Write a solid that follows exactly one bone."""
    weights = bone if isinstance(bone, dict) else {bone: 1}
    solid.weights = [dict(weights) for _ in solid.verts]
    solid.into(g)
    return solid


def mirror_weights(weights):
    swap = {'_L': '_R', '_R': '_L'}
    return {(k[:-2] + swap[k[-2:]] if k[-2:] in swap else k): v for k, v in weights.items()}


class Surf:
    """Closed rings stacked along a parameter ``v`` (usually the height)."""

    def __init__(self, angles, rings):
        self.angles = list(angles)
        self.rings = rings   # [(v, [Vector], weights)]
        if rings[0][0] > rings[-1][0]:
            self.rings = rings[::-1]

    def _rows(self, v):
        r = self.rings
        if v <= r[0][0]:
            return 0, 1, 0.0
        for k in range(len(r) - 1):
            if v <= r[k + 1][0]:
                span = r[k + 1][0] - r[k][0]
                return k, k + 1, (v - r[k][0]) / span if span else 0.0
        return len(r) - 2, len(r) - 1, 1.0

    def _cols(self, a):
        a %= 360
        angles = self.angles
        n = len(angles)
        for i in range(n):
            lo = angles[i]
            hi = angles[(i + 1) % n] + (360 if i == n - 1 else 0)
            x = a + (360 if a < lo and i == n - 1 else 0)
            if lo <= x <= hi:
                return i, (i + 1) % n, (x - lo) / (hi - lo)
        return n - 1, 0, (a + 360 - angles[-1]) / (angles[0] + 360 - angles[-1])

    def point(self, v, a):
        k, l, t = self._rows(v)
        i, j, u = self._cols(a)
        p, q = self.rings[k][1], self.rings[l][1]
        return p[i].lerp(p[j], u).lerp(q[i].lerp(q[j], u), t)

    def weights(self, v, a=0):
        k, l, t = self._rows(v)
        return mix(self.rings[k][2], self.rings[l][2], t)

    def center(self, v):
        k, l, t = self._rows(v)
        a = sum(self.rings[k][1], Vector()) / len(self.angles)
        b = sum(self.rings[l][1], Vector()) / len(self.angles)
        return a.lerp(b, t)

    def normal(self, v, a):
        total = Vector()
        for da, dv in ((3, .004), (-3, .004), (3, -.004), (-3, -.004)):
            x = min(max(v + dv, self.rings[0][0]), self.rings[-1][0])
            p = self.point(x, a + da)
            along_a = self.point(x, a + da + 1) - self.point(x, a + da - 1)
            y0, y1 = max(self.rings[0][0], x - .003), min(self.rings[-1][0], x + .003)
            along_v = self.point(y1, a + da) - self.point(y0, a + da)
            n = along_a.cross(along_v)
            if n.length < 1e-12:
                continue
            n.normalize()
            if n.dot(p - self.center(x)) < 0:
                n = -n
            total += n
        if total.length < 1e-9:
            total = self.point(v, a) - self.center(v)
        return total.normalized()

    def at(self, v, a, off=0.0):
        return self.point(v, a) + self.normal(v, a) * off if off else self.point(v, a)

    def mesh(self, g, paint, caps=(False, False), jitter=.022, seed=1, material=0):
        """Write the whole surface; ``paint`` is a colour or f(v, angle)."""
        n = len(self.angles)
        verts, weights = [], []
        for v, pts, w in self.rings:
            verts += pts
            weights += [w] * n
        faces, paints = [], []
        for k in range(len(self.rings) - 1):
            v = (self.rings[k][0] + self.rings[k + 1][0]) / 2
            for i in range(n):
                j = (i + 1) % n
                hi = self.angles[j] + (360 if j == 0 else 0)
                a = (self.angles[i] + hi) / 2
                face = [k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i]
                faces.append(face)
                colour = paint(v, a % 360) if callable(paint) else paint
                paints.append(shade(colour, sum((verts[x] for x in face), Vector()) / 4, jitter, seed))
        flip = False
        probe = faces[0]
        p, q, r = (verts[probe[0]], verts[probe[1]], verts[probe[2]])
        if (q - p).cross(r - p).dot((p + q + r) / 3 - self.center(self.rings[0][0])) < 0:
            flip = True
            faces = [f[::-1] for f in faces]
        for end, row in ((0, 0), (1, len(self.rings) - 1)):
            if caps[end]:
                loop = [row * n + i for i in range(n)]
                if (end == 0) != flip:
                    loop.reverse()
                faces.append(loop)
                v = self.rings[row][0]
                colour = paint(v, 0) if callable(paint) else paint
                paints.append(colour)
        emit(g, verts, faces, paints, weights, material)
        return self

    # -- things that sit on the surface -----------------------------------------

    def patch(self, g, rows, paint, off=.006, sink=.004, material=0, weights=None):
        """Raised slab following the surface.

        ``rows`` = [(v, angle_from, angle_to), ...] in increasing v; the slab is
        subdivided at every facet edge it crosses so it never dips into the body.
        """
        # Insert rows where the surface has a ring between two given rows.
        low, high = self.rings[0][0], self.rings[-1][0]
        clamped = []
        for v, a, b in rows:
            v = min(max(v, low), high)
            if clamped and v - clamped[-1][0] < .004:
                clamped[-1] = (v, a, b)
            else:
                clamped.append((v, a, b))
        rows = clamped
        full = []
        for (v0, a0, b0), (v1, a1, b1) in zip(rows, rows[1:]):
            full.append((v0, a0, b0))
            for ring in self.rings:
                if v0 + .006 < ring[0] < v1 - .006:
                    t = (ring[0] - v0) / (v1 - v0)
                    full.append((ring[0], a0 + (a1 - a0) * t, b0 + (b1 - b0) * t))
        full.append(rows[-1])
        lines = []
        for v, a, b in full:
            edges = []
            for base in (-360, 0, 360):
                edges += [x + base for x in self.angles if a + 3 < x + base < b - 3]
            lines.append((v, [a] + sorted(edges) + [b], a, b))
        verts, weight = [], []
        outer, inner = [], []
        for v, angles, a, b in lines:
            for layer, store, depth in ((0, outer, off), (1, inner, -sink)):
                row = []
                for x in angles:
                    row.append(len(verts))
                    verts.append(self.point(v, x) + self.normal(v, x) * depth)
                    weight.append(weights or self.weights(v, x))
                store.append(row)
        faces = []

        def zipper(low, high, low_t, high_t, reverse):
            i = k = 0
            while i < len(low) - 1 or k < len(high) - 1:
                if i < len(low) - 1 and k < len(high) - 1 and abs(low_t[i + 1] - high_t[k + 1]) < .02:
                    face = [low[i], low[i + 1], high[k + 1], high[k]]
                    i, k = i + 1, k + 1
                elif k >= len(high) - 1 or (i < len(low) - 1 and low_t[i + 1] <= high_t[k + 1]):
                    face = [low[i], low[i + 1], high[k]]
                    i += 1
                else:
                    face = [low[i], high[k + 1], high[k]]
                    k += 1
                faces.append(face[::-1] if reverse else face)

        def params(line):
            v, angles, a, b = line
            return [(x - a) / (b - a) if b > a else 0 for x in angles]

        for n in range(len(lines) - 1):
            p, q = params(lines[n]), params(lines[n + 1])
            zipper(outer[n], outer[n + 1], p, q, False)
            faces.append([inner[n][0], outer[n][0], outer[n + 1][0], inner[n + 1][0]])
            faces.append([outer[n][-1], inner[n][-1], inner[n + 1][-1], outer[n + 1][-1]])
        for n, flip in ((0, False), (len(lines) - 1, True)):
            for i in range(len(outer[n]) - 1):
                face = [inner[n][i], inner[n][i + 1], outer[n][i + 1], outer[n][i]]
                faces.append(face[::-1] if flip else face)
        emit(g, verts, faces, paint, weight, material)

    def band(self, g, v0, v1, paint, off=.007, material=0, angles=None, tilt=0):
        """Closed belt / hem / strap around the whole surface."""
        angles = angles or self.angles
        n = len(angles)
        verts, weights = [], []
        for v, depth in ((v0, -.004), (v0, off), (v1, off), (v1, -.004)):
            for a in angles:
                y = v + tilt * cos(radians(a))
                verts.append(self.point(y, a) + self.normal(y, a) * depth)
                weights.append(self.weights(y, a))
        faces = []
        for k in range(3):
            faces += [[k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i]
                      for i in range(n)]
        emit(g, verts, faces, paint, weights, material)

    def strap(self, g, path, width, paint, off=.009, material=0):
        """Flat strap along [(v, angle), ...] lying on the surface."""
        dense = []
        for (v0, a0), (v1, a1) in zip(path, path[1:]):
            steps = max(1, int(max(abs(v1 - v0) / .060, abs(a1 - a0) / 26)) + 1)
            dense += [(v0 + (v1 - v0) * i / steps, a0 + (a1 - a0) * i / steps) for i in range(steps)]
        dense.append(path[-1])
        points = [self.point(v, a) for v, a in dense]
        normals = [self.normal(v, a) for v, a in dense]
        verts, weights = [], []
        for i, (p, n) in enumerate(zip(points, normals)):
            along = points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]
            side = n.cross(along).normalized() * (width / 2)
            v, a = dense[i]
            for offset in (side * 1.0 + n * off, -side + n * off, -side - n * .004, side - n * .004):
                verts.append(p + offset)
                weights.append(self.weights(v, a))
        faces = []
        for i in range(len(dense) - 1):
            faces += [[i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k] for k in (0, 1, 3)]
        faces += [[3, 2, 1, 0], [len(verts) - 4 + k for k in range(4)]]
        emit(g, verts, faces, paint, weights, material)

    def disc(self, g, v, a, radius, paint, off=.008, sides=6, material=0, squash=1):
        """Button, rivet, badge: a shallow puck on the surface."""
        n = self.normal(v, a)
        p = self.point(v, a)
        side = Vector((0, 1, 0)).cross(n)
        side = side.normalized() if side.length > 1e-6 else Vector((1, 0, 0))
        up = n.cross(side).normalized()
        verts = []
        for depth, scale in ((-.004, 1), (off, .82)):
            verts += [p + n * depth + side * (radius * scale * cos(tau * i / sides))
                      + up * (radius * squash * scale * sin(tau * i / sides)) for i in range(sides)]
        faces = [[i, (i + 1) % sides, sides + (i + 1) % sides, sides + i] for i in range(sides)]
        faces += [list(range(sides, 2 * sides))]
        emit(g, verts, faces, paint, [self.weights(v, a)] * len(verts), material)


def shade(paint, centre, amount, seed):
    if not amount:
        return paint
    return tone(paint, (1 - amount, 1, 1 + amount)[int(noise(centre, seed) * 3) % 3])


def vertical(angles, stations, center_x=0.0, power=.82, bumps=None):
    """Surf from (y, cz, rx, front, back, weights[, cx]) stations."""
    rings = []
    for s in stations:
        y, cz, rx, front, back, weights = s[:6]
        cx = s[6] if len(s) > 6 else center_x
        pts = []
        for i, a in enumerate(angles):
            x, z = shaped(a, rx, front, back, power)
            point = Vector((cx + x, y, cz + z))
            if bumps:
                point += Vector(bumps(y, a))
            pts.append(point)
        rings.append((y, pts, weights))
    return Surf(angles, rings)


# -- proportions ------------------------------------------------------------------

TORSO_ANGLES = [i * 30 for i in range(12)]
LEG_ANGLES = [15, 50, 90, 130, 165, 210, 245, 270, 295, 330]
HEAD_ANGLES = [0, 15, 36, 60, 88, 122, 152, 180, 208, 238, 272, 300, 324, 345]

SHAPES = {
    # y: (rx, front, back) of the trunk; arm = (x, y, z, radius_out, radius_front)
    False: dict(
        torso={1.09: (.142, .102, .098), 1.19: (.151, .115, .104), 1.29: (.171, .130, .116),
               1.365: (.188, .136, .124), 1.43: (.193, .112, .118), 1.468: (.142, .082, .096),
               1.497: (.078, .065, .070)},
        hips={1.105: (.145, .104, .102), 1.045: (.159, .112, .118), .975: (.172, .110, .130)},
        neck=.058, arm=1.14, shoulder=0.0, thigh=1.08, calf=1.08),
    True: dict(
        torso={1.09: (.110, .082, .080), 1.19: (.116, .094, .084), 1.29: (.136, .112, .095),
               1.365: (.154, .112, .104), 1.43: (.162, .092, .098), 1.468: (.118, .068, .080),
               1.497: (.062, .052, .058)},
        hips={1.105: (.122, .088, .090), 1.045: (.154, .100, .116), .975: (.174, .100, .134)},
        neck=.047, arm=.91, shoulder=-.014, thigh=1.06, calf=.97),
}

TORSO_WEIGHTS = {
    1.09: blend(('pelvis', .55), ('spine', .45)), 1.19: {'spine': 1}, 1.29: blend(('spine', .35), ('chest', .65)),
    1.365: {'chest': 1}, 1.43: {'chest': 1}, 1.468: {'chest': 1}, 1.497: blend(('chest', .65), ('neck', .35))}


class Person:
    """One character: proportions, skin and the surfaces clothing attaches to."""

    def __init__(self, g, female=False, skin='#c89870', bulk=1.0, belly=0.0):
        self.g, self.female, self.skin = g, female, skin
        self.shape = SHAPES[female]
        self.bulk, self.belly = bulk, belly
        self.torso_surf = self.hips = None
        self.legs, self.arms = {}, {}
        g.bone = None

    # -- trunk -------------------------------------------------------------------

    def trunk_station(self, y, grow=0.0):
        rx, front, back = self.shape['torso'][y]
        wide = 1 + (self.bulk - 1) * (.6 if y > 1.4 else 1)
        if y < 1.4:
            front += self.belly * max(0, 1 - abs(y - 1.17) / .2)
        cz = -.006 if y > 1.45 else 0.0
        return (y, cz, rx * wide + grow, front * wide + grow, back * wide + grow, TORSO_WEIGHTS[y])

    def torso(self, paint, sleeve_paint=None, hem=None, grow=0.0, sleeve='long', cuff=None,
              sleeve_grow=0.0, lining=None, jitter=.022, tuck=False):
        """Trunk and both arms as one welded skin.

        ``paint(y, angle)`` or a colour for the trunk; ``hem`` = (y, flare) lets
        a jacket hang over the hips. ``sleeve``: long, short, rolled, bare or none.
        """
        g = self.g
        stations = []
        if hem:
            y, flare = hem
            rx, front, back = self.shape['hips'][.975]
            low = (y, 0, rx * self.bulk + .006 + flare + grow, front * self.bulk + .010 + flare + grow,
                   back * self.bulk + .006 + flare + grow, blend(('pelvis', 1)))
            stations.append(low)
            if y < 1.02:
                rx, front, back = self.shape['hips'][1.045]
                stations.append((1.045, 0, rx * self.bulk + .007 + grow, front * self.bulk + .009 + grow,
                                 back * self.bulk + .005 + grow, {'pelvis': 1}))
            start = self.trunk_station(1.09, grow + .006)
            hip = self.shape['hips'][1.105]
            start = start[:2] + tuple(max(start[2 + i], hip[i] * self.bulk + .009 + grow
                                          + (self.belly * .5 if i == 1 else 0)) for i in range(3)) + start[5:]
        else:
            start = self.trunk_station(1.09, grow - (.004 if tuck else 0))
        stations.append(start)
        stations += [self.trunk_station(y, grow) for y in (1.19, 1.29, 1.365, 1.43, 1.468, 1.497)]
        bumps = None
        if self.female:
            def bumps(y, a):
                front = {0: .5, 30: 1, 330: 1}.get(a, 0)
                amount = {1.29: .022, 1.365: .024}.get(round(y, 3), 0)
                return (0, 0, amount * front)
        surf = vertical(TORSO_ANGLES, stations, bumps=bumps)
        self.torso_surf = surf
        colour = paint if callable(paint) else (lambda y, a, c=paint: c)

        n = 12
        verts, weights = [], []
        for y, pts, w in surf.rings:
            verts += [p.copy() for p in pts]
            weights += [w] * n
        rows = [r[0] for r in surf.rings]
        first = rows.index(1.29)
        holes = set()
        for k in (first, first + 1):
            holes |= {(k, j) for j in (2, 3, 8, 9)}
        faces, paints = [], []
        for k in range(len(rows) - 1):
            for i in range(n):
                if (k, i) in holes:
                    continue
                j = (i + 1) % n
                face = [k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i]
                y = (rows[k] + rows[k + 1]) / 2
                faces.append(face)
                paints.append(shade(colour(y, (i * 30 + 15) % 360), sum((verts[x] for x in face), Vector()) / 4,
                                    jitter, 3))
        arm_colour = sleeve_paint or colour(1.4, 90)
        for s, side in ((1, 'R'), (-1, 'L')):
            self._arm(s, side, verts, weights, faces, paints, first, arm_colour, sleeve, cuff,
                      sleeve_grow + grow, jitter)
        # Arm vertices moved to the middle of the armhole are unused.
        emit(g, verts, faces, paints, weights)
        # Inner lip so that an open hem never shows the back faces.
        y, pts, w = surf.rings[0]
        if hem:
            lip = [Vector((p.x * .84, y + .040, p.z * .82)) for p in pts]
            emit(g, pts + lip, [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)],
                 lining or tone(colour(y + .02, 0), .6), [w] * (2 * n))
        return surf

    def _arm(self, s, side, verts, weights, faces, paints, first, colour, sleeve, cuff, grow, jitter):
        g = self.g
        r = self.shape['arm'] * (1 + (self.bulk - 1) * 1.2)
        dx = self.shape['shoulder']
        upper, fore, hand = 'upper_arm_' + side, 'forearm_' + side, 'hand_' + side
        chest = blend(('chest', .5), (upper, .5))
        # (x, y, z, radius outward, radius front, weights)
        line = [
            (.214 + dx, 1.368, 0, .055 * r, .062 * r, blend(('chest', .3), (upper, .7))),
            (.232 + dx, 1.322, 0, .052 * r, .058 * r, {upper: 1}),
            (.249 + dx * .7, 1.255, 0, .047 * r, .051 * r, {upper: 1}),
            (.270 + dx * .4, 1.190, 0, .040 * r, .044 * r, blend((upper, .85), (fore, .15))),
            (.282 + dx * .2, 1.150, 0, .040 * r, .042 * r, blend((upper, .5), (fore, .5))),
            (.289, 1.112, .002, .043 * r, .043 * r, blend((upper, .15), (fore, .85))),
            (.299, 1.055, .008, .042 * r, .041 * r, {fore: 1}),
            (.317, .972, .019, .030 * r, .028 * r, {fore: 1}),
            (.326, .936, .025, .027 * r, .024 * r, blend((fore, .6), (hand, .4))),
        ]
        line = [list(e) for e in line]
        skin_from = 99
        if sleeve in ('long', 'none'):
            for entry in line:
                entry[3] += grow
                entry[4] += grow
            line[7][3:5] = [.033 * r + grow, .031 * r + grow]
            line[8][3:5] = [.035 * r + grow, .032 * r + grow]   # cuff
        elif sleeve == 'short':
            for i, entry in enumerate(line[:4]):
                entry[3] += grow + .002
                entry[4] += grow + .002
            end = line[3]
            line.insert(4, [end[0] + .001, end[1] - .004, 0, .034 * r, .037 * r, end[5]])
            skin_from = 4
        elif sleeve == 'rolled':
            for entry in line[:4]:
                entry[3] += grow
                entry[4] += grow
            line[3][3:5] = [.050 * r + grow, .052 * r + grow]
            roll = line[4]
            line[4] = [roll[0], roll[1], 0, .051 * r + grow, .052 * r + grow, roll[5]]
            line.insert(5, [roll[0] + .001, roll[1] - .006, 0, .037 * r, .039 * r, roll[5]])
            skin_from = 5
        elif sleeve == 'bare':
            skin_from = 0
            line[0][3:5] = [.052 * r, .059 * r]
            line[2][3:5] = [.049 * r, .051 * r]   # biceps
        base = len(verts)
        angles = (135, 180, 225, 270, 315, 0, 45, 90)
        centres = [Vector((s * e[0], e[1], e[2])) for e in line]
        surf_rings = []
        for i, entry in enumerate(line):
            a = centres[max(i - 1, 0)] if i else Vector((s * (.19 + dx), 1.41, 0))
            b = centres[min(i + 1, len(line) - 1)]
            d = (b - a).normalized()
            out = Vector((-d.y * s, d.x * s, 0))
            if out.x * s < 0:
                out = -out
            out.normalize()
            front = d.cross(out)
            if front.z < 0:
                front = -front
            front.normalize()
            pts = [centres[i] + out * (entry[3] * cos(radians(a_))) + front * (entry[4] * sin(radians(a_)))
                   for a_ in angles]
            surf_rings.append((entry[1], pts, entry[5]))
            verts += pts
            weights += [entry[5]] * 8
        # Armhole boundary of the trunk, in the same order as the arm ring.
        cols = (2, 3, 4) if s > 0 else (10, 9, 8)
        k = first
        loop = [k * 12 + cols[0], k * 12 + cols[1], k * 12 + cols[2], (k + 1) * 12 + cols[2],
                (k + 2) * 12 + cols[2], (k + 2) * 12 + cols[1], (k + 2) * 12 + cols[0], (k + 1) * 12 + cols[0]]
        for i, index in enumerate(loop):
            share = (.12, .15, .12, .22, .38, .45, .38, .22)[i]
            weights[index] = blend(('chest', 1 - share), (upper, share))
        rings = [loop] + [[base + k * 8 + i for i in range(8)] for k in range(len(line))]
        for k in range(len(rings) - 1):
            paint = colour
            if k > skin_from:
                paint = self.skin
            if cuff and sleeve == 'long' and k == len(rings) - 2:
                paint = cuff
            if cuff and sleeve == 'short' and k == 3:
                paint = cuff
            if cuff and sleeve == 'rolled' and k == 4:
                paint = cuff
            if sleeve == 'none' and k > 2:
                paint = self.skin
            for i in range(8):
                j = (i + 1) % 8
                face = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]
                if s < 0:
                    face = face[::-1]
                faces.append(face)
                amount = 0 if paint == self.skin else jitter
                paints.append(shade(paint, sum((verts[x] for x in face), Vector()) / 4, amount, 5))
        end = rings[-1]
        faces.append(end if s > 0 else end[::-1])
        paints.append(tone(colour, .6))
        self.arms[side] = Surf(angles_sorted(), [(v, [pts[i] for i in (5, 6, 7, 0, 1, 2, 3, 4)], w)
                                                 for v, pts, w in surf_rings])

    # -- legs ----------------------------------------------------------------------

    def pants(self, paint, width=1.0, flare=0.0, hem_y=.098, boot=None, boot_top=.34, boot_grow=.009,
              cuff=None, short=None, jitter=.022, waist=None):
        """Hips and both legs as one welded skin.

        ``boot`` paints (and thickens) everything below ``boot_top``; ``flare``
        widens the trouser ends; ``short`` = y where bare skin starts.
        """
        g = self.g
        hips = self.shape['hips']
        b = self.bulk
        stations = [(y, 0, hips[y][0] * b, hips[y][1] * b + (self.belly * .5 if y > 1.02 else 0),
                     hips[y][2] * b, {'pelvis': 1}) for y in (.975, 1.045, 1.105)]
        surf = vertical(TORSO_ANGLES, stations)
        self.hips = surf
        colour = paint if callable(paint) else (lambda y, a, c=paint: c)
        n = 12
        verts, weights = [], []
        for y, pts, w in surf.rings:
            verts += [p.copy() for p in pts]
            weights += [w] * n
        faces, paints = [], []

        def face(indices, y, a, paint=None, amount=jitter):
            faces.append(indices)
            paints.append(shade(paint or colour(y, a), sum((verts[x] for x in indices), Vector()) / len(indices),
                                amount, 7))

        for k in range(2):
            for i in range(n):
                j = (i + 1) % n
                face([k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i],
                     (surf.rings[k][0] + surf.rings[k + 1][0]) / 2, i * 30 + 15, waist if k == 1 else None)
        # Crotch points shared by both legs.
        crotch = []
        for x, y, z in ((0, .905, -hips[.975][2] * .62), (0, .882, -.005), (0, .912, hips[.975][1] * .66)):
            crotch.append(len(verts))
            verts.append(Vector((x, y, z)))
            weights.append({'pelvis': 1})
        t, c = self.shape['thigh'] * (1 + (b - 1) * 1.3), self.shape['calf'] * (1 + (b - 1))
        for s, side in ((1, 'R'), (-1, 'L')):
            thigh, shin, foot = 'thigh_' + side, 'shin_' + side, 'foot_' + side
            # (y, cx, cz, rx, front, back, weights)
            line = [
                [.850, .100, .000, .084 * t, .086 * t, .098 * t, blend(('pelvis', .3), (thigh, .7))],
                [.740, .111, .002, .074 * t, .077 * t, .078 * t, {thigh: 1}],
                [.625, .114, .008, .060 * t, .064 * t, .058 * t, blend((thigh, .9), (shin, .1))],
                [.560, .115, .014, .056 * t, .064 * t, .050 * t, blend((thigh, .5), (shin, .5))],
                [.495, .115, .010, .057 * c, .055 * c, .057 * c, blend((thigh, .1), (shin, .9))],
                [.400, .115, .000, .060 * c, .053 * c, .070 * c, {shin: 1}],
                [boot_top + .012, .115, .000, .056 * c, .052 * c, .062 * c, {shin: 1}],
                [boot_top - .012, .115, .000, .055 * c, .052 * c, .060 * c, {shin: 1}],
                [.190, .115, .000, .046 * c, .048 * c, .050 * c, {shin: 1}],
                [hem_y, .115, .000, .048 * c, .053 * c, .052 * c, blend((shin, .7), (foot, .3))],
            ]
            for entry in line:
                y = entry[0]
                w = interp([(.0, width + flare), (.19, width + flare * .7), (.55, width), (.74, width),
                            (.9, 1 + (width - 1) * .5)], y)
                for i in (3, 4, 5):
                    entry[i] *= w
                if not boot and y <= .2:
                    for i in (3, 4, 5):
                        entry[i] += .006 if y > .15 else .008
                if boot and y < boot_top:
                    for i in (3, 4, 5):
                        entry[i] = max(entry[i] / (w if y < .5 else 1), .05 * c) + boot_grow
                elif boot and y < boot_top + .02:
                    for i in (3, 4, 5):
                        entry[i] *= .96
            base = len(verts)
            leg_rings = []
            for entry in line:
                y, cx, cz, rx, front, back, w = entry
                pts = []
                for a in LEG_ANGLES:
                    x, z = shaped(a, rx, front, back, .9)
                    pts.append(Vector((s * max(cx + x, .0022), y, cz + z)))
                leg_rings.append((y, pts, w if s > 0 else w))
                verts += pts
                weights += [w] * len(LEG_ANGLES)
            hip_cols = [0, 1, 2, 3, 4, 5, 6] if s > 0 else [0, 11, 10, 9, 8, 7, 6]
            top = hip_cols + crotch
            rings = [top] + [[base + k * 10 + i for i in range(10)] for k in range(len(line))]
            ys = [.97] + [e[0] for e in line]
            for k in range(len(rings) - 1):
                y = (ys[k] + ys[k + 1]) / 2
                tint = None
                amount = jitter
                if short is not None and y < short:
                    tint, amount = self.skin, 0
                if boot and y < boot_top:
                    tint = boot
                if cuff and k == len(rings) - 2 and not boot:
                    tint = cuff
                for i in range(10):
                    j = (i + 1) % 10
                    quad = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]
                    quad = quad[::-1] if s > 0 else quad
                    a = (LEG_ANGLES[i] + (LEG_ANGLES[(i + 1) % 10] - LEG_ANGLES[i]) % 360 / 2) % 360
                    face(quad, y, a if s > 0 else 360 - a, tint, amount)
            end = rings[-1]
            faces.append(end[::-1] if s > 0 else end)
            paints.append(tone(boot or colour(.12, 0), .55))
            angles = LEG_ANGLES if s > 0 else sorted((360 - a) % 360 for a in LEG_ANGLES)
            order = list(range(10)) if s > 0 else sorted(range(10), key=lambda i: (360 - LEG_ANGLES[i]) % 360)
            self.legs[side] = Surf(angles, [(y, [pts[i] for i in order], w) for y, pts, w in leg_rings])
        emit(g, verts, faces, paints, weights)
        if boot:
            for side in 'RL':
                self.legs[side].band(g, boot_top - .040, boot_top - .006, cuff or tone(boot, 1.25), off=.009)
        return surf

    # -- neck, hands, shoes ----------------------------------------------------------

    def neck(self, paint=None):
        r = self.shape['neck'] * self.bulk
        # meet the collar opening of the garment actually worn
        top = self.torso_surf.rings[-1][1]
        cz = -.006
        rx, front, back = top[3].x - .001, top[0].z - cz - .001, cz - top[6].z - .001
        surf = vertical(TORSO_ANGLES, [
            (1.458, -.008, r * 1.24, r * 1.12, r * 1.3, blend(('chest', .8), ('neck', .2))),
            (1.495, cz, rx, front, back, blend(('chest', .65), ('neck', .35))),
            (1.512, -.004, r * 1.02, r, r * 1.05, {'neck': 1}),
            (1.562, .000, r * .98, r * 1.02, r, blend(('neck', .35), ('head', .65)))], power=.9)
        surf.mesh(self.g, paint or self.skin, jitter=0)
        return surf

    def hands(self, paint=None, cuff=None):
        g = self.g
        paint = paint or self.skin
        k = 1.0 if self.female else 1.13
        for s, side in ((1, 'R'), (-1, 'L')):
            hand = 'hand_' + side
            rings = []
            # palm: (y, cx, cz, half width, half thickness)
            palm = [(.945, .327, .025, .022 * k, .020 * k), (.918, .332, .030, .030 * k, .017),
                    (.885, .334, .034, .0340, .0135), (.862, .334, .035, .0350, .0100)]
            verts, weights = [], []
            for y, cx, cz, w, t in palm:
                for u, v in superellipse(w, t, 8, .7):
                    verts.append(Vector((s * (cx + u), y, cz + v)))
                    weights.append({hand: 1})
            faces = []
            for r in range(len(palm) - 1):
                for i in range(8):
                    quad = [r * 8 + i, r * 8 + (i + 1) % 8, r * 8 + 8 + (i + 1) % 8, r * 8 + 8 + i]
                    faces.append(quad[::-1] if s > 0 else quad)
            end = [(len(palm) - 1) * 8 + i for i in range(8)]
            faces.append(end if s < 0 else end[::-1])
            start = list(range(8))
            faces.append(start if s > 0 else start[::-1])
            emit(g, verts, faces, paint, weights)
            for f in range(5):
                if f:
                    # Index, middle, ring, little: unequal lengths, closing slightly towards the palm.
                    x = .294 + f * .016
                    joint = (.813, .807, .811, .823)[f - 1]
                    curl = .038 + .0015 * f
                    path = [(x, .876, .034), (x, joint, curl),
                            (x + (.334 - x) * .10, joint - (.031, .035, .032, .025)[f - 1], curl + .008)]
                    radii = [.0094, .0092, .0066]
                else:
                    path = [(.312, .922, .034), (.294, .884, .054), (.292, .846, .061)]
                    radii = [.0125, .0100, .0072]
                verts, weights, faces = [], [], []
                bones = [{'finger_%d_%s' % (f, side): 1},
                         blend(('finger_%d_%s' % (f, side), .5), ('tip_%d_%s' % (f, side), .5)),
                         {'tip_%d_%s' % (f, side): 1}]
                for (px, py, pz), radius, weight in zip(path, radii, bones):
                    for i in range(4):
                        a = tau * i / 4 + pi / 4
                        verts.append(Vector((s * (px + radius * 1.12 * cos(a)), py, pz + radius * 1.2 * sin(a))))
                        weights.append(weight)
                for r in range(2):
                    for i in range(4):
                        quad = [r * 4 + i, r * 4 + (i + 1) % 4, r * 4 + 4 + (i + 1) % 4, r * 4 + 4 + i]
                        faces.append(quad[::-1] if s > 0 else quad)
                top, bottom = list(range(4)), list(range(8, 12))
                faces.append(top if s > 0 else top[::-1])
                faces.append(bottom if s < 0 else bottom[::-1])
                emit(g, verts, faces, paint, weights)
            self.g.socket(hand, ((-.33 if s < 0 else .33), .93, .025), hand)

    def shoes(self, style='sneaker', paint='#e4d5b6', sole='#ecede5', accent='#c65b4e'):
        """Shoes (and the foot part of boots) with a separate sole."""
        g = self.g
        boot = style in ('boot', 'heavy')
        heavy = style == 'heavy'
        k = .93 if self.female else 1.0
        for s, side in ((1, 'R'), (-1, 'L')):
            foot, shin = 'foot_' + side, 'shin_' + side
            # (z, half width, bottom, top)
            line = [(-.070, .033, .030, .086), (-.056, .050, .022, .112), (-.014, .056, .020, .132 if boot else .120),
                    (.030, .055, .020, .112), (.080, .058, .022, .083), (.135, .059, .022, .070),
                    (.170, .048, .026, .060), (.186, .026, .032, .048)]
            if heavy:
                line = [(z * .99, w * 1.16, b + .018, t + .012) for z, w, b, t in line]
            z_off = 0
            verts, weights = [], []
            for z, w, bottom, top in line:
                for u, v in superellipse(w * k * 1.08, (top - bottom) / 2, 8, .66):
                    y = (top + bottom) / 2 + v
                    verts.append(Vector((s * .115 + u, y, z + z_off)))
                    weights.append(blend((foot, .7), (shin, .3)) if y > .105 and z < .04 else {foot: 1})
            faces, paints = [], []
            for r in range(len(line) - 1):
                for i in range(8):
                    quad = [r * 8 + i, r * 8 + (i + 1) % 8, r * 8 + 8 + (i + 1) % 8, r * 8 + 8 + i]
                    centre = sum((verts[x] for x in quad), Vector()) / 4
                    faces.append(quad)
                    colour = paint
                    if style == 'sneaker' and (r >= 5 or r == 0):
                        colour = accent
                    if boot and r >= 5:
                        colour = tone(paint, 1.22)
                    paints.append(shade(colour, centre, .02, 11))
            faces += [list(range(8))[::-1], [(len(line) - 1) * 8 + i for i in range(8)]]
            paints += [accent if style == 'sneaker' else paint] * 2
            emit(g, verts, faces, paints, weights)
            # sole
            outline = [(z, w * k * 1.08 + (.007 if not heavy else .012)) for z, w, b, t in line]
            outline[0] = (line[0][0] - .006, outline[0][1])
            outline[-1] = (line[-1][0] + .007, outline[-1][1])
            thick = .052 if heavy else .030 if style == 'sneaker' else .028
            ring = [(s * .115 + w, z) for z, w in outline] + [(s * .115 - w, z) for z, w in outline[::-1]]
            rigid(g, extrude(ring, .003, thick, sole, axis='Y'), foot)
            if style == 'sneaker':
                for i, z in enumerate((.052, .082, .112)):
                    top = interp([(z_, t) for z_, w, b, t in line], z)
                    rigid(g, box((s * .115, top - .001, z), (.046, .007, .012), '#ecede5'), foot)
            elif style == 'shoe':
                rigid(g, box((s * .115, .076, .092), (.05, .016, .022), accent, rotation=None), foot)

    # -- garments ----------------------------------------------------------------

    def collar(self, paint, opening=24, top=1.522, tip=1.440, reach=0.0, under=None):
        """Turned-down collar that lies on the shoulders and opens at the front."""
        g = self.g
        r = self.shape['neck'] * self.bulk
        angles = [opening] + [a for a in (45, 70, 100, 140, 180, 220, 260, 290, 315) if a > opening] \
            + [360 - opening]
        verts, weights = [], []
        for a in angles:
            front = max(0.0, cos(radians(a)))
            end = 1.487 - (1.487 - tip) * front ** 3
            x, z = shaped(a, r, r, r * 1.05, 1)
            ring = [Vector((x * 1.02, 1.482, z * 1.02 - .004)),
                    Vector((x * 1.18, top - .006 * front, z * 1.18 - .004)),
                    Vector((x * 1.42, top - .012 - .012 * front, z * 1.42 - .004)),
                    self.torso_surf.at(end, a, .012 + reach * front)]
            verts += ring
            weights += [blend(('chest', .6), ('neck', .4)), blend(('chest', .3), ('neck', .7)),
                        blend(('chest', .45), ('neck', .55)), self.torso_surf.weights(end, a)]
        faces, paints = [], []
        inner = under or tone(paint, .8)
        for i in range(len(angles) - 1):
            for k, colour in zip(range(4), (inner, paint, paint, inner)):
                faces.append([i * 4 + k, i * 4 + (k + 1) % 4, i * 4 + 4 + (k + 1) % 4, i * 4 + 4 + k])
                paints.append(colour)
        faces += [[0, 1, 2, 3], [len(verts) - 4 + k for k in (3, 2, 1, 0)]]
        paints += [paint, paint]
        emit(g, verts, faces, paints, weights)

    # -- finishing ---------------------------------------------------------------

    def sockets(self):
        self.g.socket('back', (0, 1.3, -.18), 'chest')
        self.g.socket('head', (0, 1.82, 0), 'head')
        self.g.bone = None


def angles_sorted():
    return [0, 45, 90, 135, 180, 225, 270, 315]
