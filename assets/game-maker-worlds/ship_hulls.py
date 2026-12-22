"""Continuous ship hulls: one closed loft with keel, bilge, wales, bulwarks and decks (MIT).

Author coordinates: metres, +Y up, +Z bow, waterline at y = 0. ``u`` is the
position along the ship as a share of its length (-.5 stern, +.5 bow).

A hull is described by a plan form (half beam over u), a keel profile, a sheer
curve and a list of deck levels. Every station is one ring running from the keel
up the outside, over the cap rail, down the inside of the bulwark and across the
cambered deck, so raised quarterdecks and castles are part of the same skin.
"""
from math import sin, pi
from mathutils import Vector
from solids import Solid, tone, tube


def lerp_table(table, u):
    """Piecewise linear value from [(u, value), ...] sorted by u."""
    if u <= table[0][0]:
        return table[0][1]
    for (a, p), (b, q) in zip(table, table[1:]):
        if u <= b:
            return p + (q - p) * (u - a) / (b - a)
    return table[-1][1]


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def jit(i, j, amount=.035):
    return 1 + amount * (((i * 7 + j * 13 + (i * j) % 5) % 3) - 1)


class Hull:
    """One hull. See the module docstring.

    plan     [(u, half beam)] in metres
    keel     [(u, y)] bottom of the hull (negative)
    decks    [(u_from, deck_y, rail_y)] ascending; values before the sheer
    sheer    (rise at the bow, rise at the stern)
    strakes  [(y, out, paint)] topside lines above the boot top; ``paint`` colours
             the band BELOW the line, ``out`` pushes the line proud (wales)
    upper    paint of the band between the last strake and the cap
    """

    def __init__(self, length, plan, keel, decks, strakes, sheer=(.4, .3), bottom='#9a5b3c', boot='#e8dcc0',
                 upper='#7a4a30', cap=('#3a2a22', .14), inside='#8c5f3e', deck='#c89a63', rake=(.0, .0),
                 wall=.14, camber=.03, section=None, stations=None, end_paint=None, step_paint=None,
                 cap_band=.22, cap_paint=None, clinker=0.0, inner=(1.0,),
                 end_drop=.24):
        self.length, self.plan, self.keel_table, self.decks = length, plan, keel, decks
        self.strakes, self.sheer_rise = strakes, sheer
        self.paints = dict(bottom=bottom, boot=boot, upper=upper, inside=inside, deck=deck)
        self.cap_paint, self.cap_radius = cap
        self.rake, self.wall, self.camber = rake, wall, camber
        self.section = dict(bilge=.42, waterline=.93, max_y=.55, tumble=.12, tumble_height=3.0, keel_width=.07,
                            fine=.22, boot=.11)
        self.section.update(section or {})
        self.end_paint, self.step_paint = end_paint, step_paint or tone(upper, .82)
        self.cap_band, self.clinker = cap_band, clinker
        self.inner_shares, self.end_drop = inner, end_drop
        self.top_paint = cap_paint or upper
        self._stations = stations or [-.5, -.485, -.44, -.38, -.31, -.23, -.14, -.05, .05, .14, .22, .29, .35,
                                      .40, .44, .47, .49, .5]
        self._build()

    # -- curves ---------------------------------------------------------------

    def sheer(self, u):
        bow, stern = self.sheer_rise
        return bow * (2 * max(0.0, u)) ** 2.4 + stern * (2 * max(0.0, -u)) ** 2.4

    def _level(self, u, before=False):
        chosen = self.decks[0]
        for entry in self.decks:
            if u > entry[0] + 1e-9 or (not before and u >= entry[0] - 1e-9):
                chosen = entry
        return chosen

    def deck_y(self, u):
        return self._level(u)[1] + self.sheer(u)

    def rail_y(self, u):
        return self._level(u)[2] + self.sheer(u)

    def keel_y(self, u):
        return lerp_table(self.keel_table, u)

    def half_beam(self, u):
        return lerp_table(self.plan, u)

    def x_at(self, u, y):
        """Designed half breadth of the section at u and height y."""
        s, beam, keel = self.section, self.half_beam(u), self.keel_y(u)
        ends = smooth((abs(u) - .2) / .3)
        wl = s['waterline'] - s['fine'] * ends
        kw = min(s['keel_width'], beam * .6)
        if y <= 0:
            t = max(0.0, min(1.0, (y - keel) / max(1e-6, -keel)))
            power = s['bilge'] + .45 * ends
            return kw + max(0.0, beam * wl - kw) * t ** power
        if y <= s['max_y']:
            return beam * (wl + (1 - wl) * sin(pi / 2 * y / s['max_y']))
        t = min(1.4, (y - s['max_y']) / s['tumble_height'])
        flare = 0.0 if u < .25 else (u - .25) * .12
        return beam * (1 - s['tumble'] * t ** 1.3 + flare * t)

    def shift(self, u, y):
        """Fore-aft rake of the stem and the counter at height y."""
        keel, rail = self.keel_y(u), self.rail_y(u)
        h = max(0.0, min(1.0, (y - keel) / max(1e-6, rail - keel)))
        bow, stern = self.rake
        return (-bow * (1 - h) ** 1.7 * smooth((u - .26) / .24)
                + stern * (1 - h) ** 1.5 * smooth((-u - .28) / .22))

    # -- stations -------------------------------------------------------------

    def _outer(self, u, deck, rail):
        """[(y, half breadth, paint of the band below)] from keel to cap."""
        s, keel = self.section, self.keel_y(u)
        p = self.paints
        rows = [(keel, min(s['keel_width'], self.half_beam(u) * .6), None)]
        for share, shade in ((.10, .86), (.45, .97)):
            rows.append((keel * (1 - share), None, tone(p['bottom'], shade)))
        rows.append((-.05, None, tone(p['bottom'], 1.06)))
        rows.append((s['boot'], None, p['boot']))
        sheer = self.sheer(u)
        limit = rail - self.cap_band - .03
        count = len(self.strakes)
        for index, (y, out, paint) in enumerate(self.strakes):
            level = min(y + sheer, limit - (count - index - 1) * .014)
            level = max(level, rows[-1][0] + .012)
            rows.append((level, (None, out), paint))
        top = max(rail - self.cap_band, rows[-1][0] + .012)
        rows.append((top, None, p['upper']))
        rows.append((rail, None, self.top_paint))
        result = []
        for index, (y, x, paint) in enumerate(rows):
            out = 0.0
            if isinstance(x, tuple):
                out, x = x[1], None
            if x is None:
                x = self.x_at(u, y) + out
            if self.clinker and 1 < index < len(rows) - 1:
                x += self.clinker if index % 2 else -self.clinker * .2
            result.append((y, x, paint))
        return result

    def _ring(self, u, deck, rail):
        """Right half from keel centre to deck centre: [(x, y)], [paint]."""
        outer = self._outer(u, deck, rail)
        points = [(0.0, outer[0][0])] + [(x, y) for y, x, _ in outer]
        paints = [self.paints['bottom']] * 2 + [paint for _, _, paint in outer[1:]]
        top = outer[-1][1]
        thickness = min(self.wall, top * .6)
        points.append((top - thickness, rail))
        paints.append(self.cap_paint)
        low = min(deck, rail - .03)
        for share in self.inner_shares:
            y = rail + (low - rail) * share
            x = max(.012, min(self.x_at(u, y), top + .4) - thickness)
            points.append((x, y))
            paints.append(self.paints['inside'])
        edge = points[-1][0]
        for index, share in enumerate((.5, 0.0)):
            points.append((edge * share, low + self.camber * (1 - share)))
            paints.append(tone(self.paints['deck'], (1.0, .94)[index]))
        return points, paints, len(outer)

    def _station_list(self):
        breaks = [d[0] for d in self.decks[1:]]
        half = .014 / self.length
        values = [u for u in self._stations if all(abs(u - b) > .012 for b in breaks)]
        rows = [(u, self.deck_y(u), self.rail_y(u)) for u in values]
        for b in breaks:
            before, after = self._level(b, before=True), self._level(b)
            for u, entry in ((b - half, before), (b + half, after)):
                rows.append((u, entry[1] + self.sheer(u), entry[2] + self.sheer(u)))
        rows.sort()
        # End bulwarks: the first and last station are filled up to the rail.
        first, last = rows[0], rows[-1]
        step = .2 / self.length
        rows = [r for r in rows if first[0] + step < r[0] < last[0] - step]
        head = [(first[0], first[2] - self.end_drop, first[2]),
                (first[0] + step * .7, first[2] - self.end_drop, first[2]),
                (first[0] + step, self.deck_y(first[0] + step), first[2])]
        tail = [(last[0] - step, self.deck_y(last[0] - step), last[2]),
                (last[0] - step * .7, last[2] - self.end_drop, last[2]),
                (last[0], last[2] - self.end_drop, last[2])]
        return head + rows + tail

    def _build(self):
        L = self.length
        self.stations = []
        verts, faces, paints, index = [], [], [], {}

        def vertex(p):
            key = (round(p[0], 4), round(p[1], 4), round(p[2], 4))
            if key not in index:
                index[key] = len(verts)
                verts.append(p)
            return index[key]

        def face(corners, paint):
            ids = []
            for c in corners:
                i = vertex(c)
                if i not in ids:
                    ids.append(i)
            if len(ids) >= 3:
                faces.append(ids)
                paints.append(paint)

        rows = []
        listed = self._station_list()
        for number, (u, deck, rail) in enumerate(listed):
            ring, colours, outer = self._ring(u, deck, rail)
            sink = .015 if number == 0 else -.015 if number == len(listed) - 1 else 0.0
            right = [(x, y, u * L + self.shift(u, y) + (sink if k > outer else 0.0))
                     for k, (x, y) in enumerate(ring)]
            left = [(-x, y, z) for x, y, z in right]
            rows.append((right, left, colours, u, deck, rail, outer))
            self.stations.append((u, [(y, x, u * L + self.shift(u, y)) for x, y in ring[1:1 + outer]]))
        for i, (a, b) in enumerate(zip(rows, rows[1:])):
            colours = a[2]
            step = abs(a[4] - b[4]) > .2 and b[3] - a[3] < .05
            for j in range(1, len(colours)):
                paint = colours[j]
                outer = a[6]
                if j > outer + 1 + len(self.inner_shares):
                    paint = tone(paint, jit(i, j, .02))
                    if step:
                        paint = self.step_paint
                elif 3 < j <= outer:
                    paint = tone(paint, jit(i, j, .018))
                for side in (0, 1):
                    face([a[side][j - 1], a[side][j], b[side][j], b[side][j - 1]], paint)
            # Keel underside.
            face([a[0][0], a[0][1], b[0][1], b[0][0]], colours[1])
            face([a[1][0], a[1][1], b[1][1], b[1][0]], colours[1])
        for row, flip in ((rows[0], False), (rows[-1], True)):
            right, left, colours, outer = row[0], row[1], row[2], row[6]
            face([left[1], left[0], right[1]], colours[1])
            for j in range(2, outer + 1):
                paint = self.end_paint(j, colours[j]) if self.end_paint else colours[j]
                face([left[j - 1], right[j - 1], right[j], left[j]], paint)
            top = right[outer:] + left[outer:][::-1]
            face(top, self.cap_paint)
        solid = Solid(verts, faces, paints)
        self.solid = solid
        self.rows = rows

    # -- queries --------------------------------------------------------------

    def side_x(self, z, y):
        """Half breadth of the built skin at world z and height y."""
        samples = []
        for u, profile in self.stations:
            if y <= profile[0][0]:
                samples.append((profile[0][2], profile[0][1]))
                continue
            chosen = (profile[-1][2], profile[-1][1])
            for (ya, xa, za), (yb, xb, zb) in zip(profile, profile[1:]):
                if ya <= y <= yb and yb > ya:
                    t = (y - ya) / (yb - ya)
                    chosen = (za + (zb - za) * t, xa + (xb - xa) * t)
                    break
            samples.append(chosen)
        if z <= samples[0][0]:
            return samples[0][1]
        for (za, xa), (zb, xb) in zip(samples, samples[1:]):
            if za <= z <= zb:
                return xa + (xb - xa) * (z - za) / max(1e-9, zb - za)
        return samples[-1][1]

    def point(self, z, y, side=1, lift=0.0):
        """Point on the outer skin and its outward normal."""
        h = .12
        x = self.side_x(z, y)
        dz = (self.side_x(z + h, y) - self.side_x(z - h, y)) / (2 * h)
        dy = (self.side_x(z, y + h) - self.side_x(z, y - h)) / (2 * h)
        normal = Vector((1, -dy, -dz)).normalized()
        p = Vector((x, y, z)) + normal * lift
        if side < 0:
            p.x, normal.x = -p.x, -normal.x
        return p, normal

    def end_z(self, y, stern=True):
        """z of the transom / stem at height y."""
        u, profile = self.stations[0 if stern else -1]
        for (ya, _, za), (yb, _, zb) in zip(profile, profile[1:]):
            if ya <= y <= yb and yb > ya:
                return za + (zb - za) * (y - ya) / (yb - ya)
        return profile[0][2] if y < profile[0][0] else profile[-1][2]

    def deck_at(self, z):
        """Deck height (at the bulwark) under world z."""
        u = z / self.length
        return min(self.deck_y(u), self.rail_y(u) - .03) + self.camber * .6

    def inner_x(self, z, y=None):
        u = z / self.length
        if y is None:
            y = self.deck_at(z)
        return max(.02, self.side_x(z, y) - self.wall)

    def rail_x(self, z):
        u = z / self.length
        return max(.02, self.side_x(z, self.rail_y(u) - .02))

    # -- trim -----------------------------------------------------------------

    def line(self, u0, u1, height, radius, paint, lift=0.0, steps=0, sides=3, side=None, flat=1.0, inset=0.0, follow=False):
        """Moulding along the side at ``height(u)`` from u0 to u1, both sides."""
        steps = steps or max(3, int((u1 - u0) * 10) + 2)
        result = Solid()
        for s in ((1, -1) if side is None else (side,)):
            path = []
            samples = [u0 + (u1 - u0) * i / (steps - 1) for i in range(steps)]
            if follow:
                marks = [u for u, _ in self.stations if u0 < u < u1]
                samples = sorted(marks + [u for u in samples if all(abs(u - m) > .02 for m in marks)])
            for u in samples:
                y = height(u) if callable(height) else height
                z = u * self.length + self.shift(u, y)
                x = max(.015, self.side_x(z, min(y, self.rail_y(u) - .01)) + lift - inset)
                path.append((s * x, y, z))
            result.add(tube(path, radius, paint, sides=sides, flat=flat))
        return result

    def cap_rail(self, u0, u1, paint, radius=None, lift=.02):
        """Handrail on top of the bulwark, split at the deck breaks."""
        radius = radius or self.cap_radius
        cuts = [u0] + [d[0] for d in self.decks[1:] if u0 < d[0] < u1] + [u1]
        result = Solid()
        half = .05 / self.length
        for a, b in zip(cuts, cuts[1:]):
            a2, b2 = a + (half if a != u0 else 0), b - (half if b != u1 else 0)
            level = self._level((a + b) / 2)
            result.add(self.line(a2, b2, lambda u, level=level: level[2] + self.sheer(u) + lift, radius, paint,
                                 inset=self.wall / 2))
        return result

    def transom_bar(self, y, radius, paint, stern=True, lift=.02, sides=4):
        """Moulding across the transom at height y."""
        z = self.end_z(y, stern) + (-lift if stern else lift)
        x = self.side_x(self.end_z(y, stern), y)
        return tube([(-x - .02, y, z), (x + .02, y, z)], radius, paint, sides=sides)

    def stem(self, radius, paint, top=0.0, stern=False, head=0.0):
        """Stem or sternpost timber following the raked end."""
        u, profile = self.stations[0 if stern else -1]
        sign = -1 if stern else 1
        path = [(0, y, z + sign * radius * .35) for y, _, z in profile]
        keep = [path[0]]
        for p in path[1:]:
            if p[1] - keep[-1][1] > .12:
                keep.append(p)
        if top or head:
            keep.append((0, path[-1][1] + top, path[-1][2] + sign * head))
        return tube(keep, radius, paint, sides=4, flat=1.0)

    def keel(self, radius, paint):
        path = []
        for u, profile in self.stations:
            y, _, z = profile[0]
            if not path or z - path[-1][2] > .2:
                path.append((0, y - radius * .4, z))
            elif u == self.stations[-1][0]:
                path[-1] = (0, y - radius * .4, z)
        return tube(path, radius, paint, sides=3)
