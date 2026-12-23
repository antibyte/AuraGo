"""Shared helpers, palette and frozen colliders of the modular building set (MIT).

Author coordinates: metres, +Y up, +Z forward. Pieces join on a 2 m grid with
3 m storeys. Whatever crosses or touches a module boundary is built the same on
both sides of the piece, so neighbours continue it without a step.
"""
from mathutils import Vector
from buildkit import prism
from solids import box, extrude, lathe, tube, tone

# -- building set -------------------------------------------------------------
TRIM = '#f4eedc'
PLASTER = '#e6d9bd'
SIDING = '#d8a95f'
STONE = '#9b958a'
STONE_LIGHT = '#d9ceb4'
MORTAR = '#6d675f'
WOOD = '#a9774c'
WOOD_DARK = '#6e4a34'
PLANK = '#b4855a'
TEAL = '#3d7a78'
ROOF = '#b0533f'
ROOF_DARK = '#87402f'
IRON = '#36434c'
ZINC = '#7a8c95'
BRASS = '#d7ab4e'
GLASS = '#2f4d61'

# -- science fiction set ------------------------------------------------------
HULL = '#c9d2d4'
HULL_SHADE = '#aab8be'
FRAME = '#3a4a55'
DEEP = '#2b3943'
NAVY = '#3b5774'
DECK = '#71828b'
ORANGE = '#d9873a'
HAZARD = '#e3b53f'
CYAN = '#19b8c9'
WARM = '#ffe2ad'
AMBER = '#c96c0c'


def cube(g, x0, x1, y0, y1, z0, z1, paint, material=0, bevel=0):
    """Box between two corners, written into the current part."""
    box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0),
        paint, bevel=bevel, material=material).into(g)


def slab(g, outline, low, high, paint, axis='X', material=0, bevel=0):
    """Extruded outline. axis 'X': (z, y); 'Y': (x, z); 'Z': (x, y)."""
    extrude(outline, low, high, paint, axis, material, bevel).into(g)


def turn(g, profile, sides, paint, at, axis='Y', material=0, closed=False):
    lathe(profile, sides, paint, axis=axis, center=at, material=material, closed=closed).into(g)


def rod(g, path, radius, paint, sides=6, material=1, smooth=1, closed=False):
    tube(path, radius, paint, sides=sides, material=material, smooth=smooth, closed=closed).into(g)


class Run:
    """A straight wall line. ``u`` runs along it, ``n`` points out of the face.

    ``axis`` 'Z': u is x and the line lies at z = ``at``; 'X': u is z, line at
    x = ``at``. With ``mitre`` the low end is cut at 45 degrees towards the
    corner, where the other arm of a corner piece takes over.
    """

    def __init__(self, g, axis='Z', at=0.0, sign=1, u0=-1.0, u1=1.0, mitre=False, gap=0.0):
        self.g, self.axis, self.at, self.sign = g, axis, at, sign
        self.u0, self.u1, self.mitre, self.gap = u0, u1, mitre, gap

    def p(self, u, y, n):
        c = self.at + self.sign * n
        return Vector((u, y, c)) if self.axis == 'Z' else Vector((c, y, u))

    def low(self, n):
        if self.mitre:
            return self.at + self.sign * n + self.gap
        return self.u0(n) if callable(self.u0) else self.u0

    def strip(self, outline, paint, material=0, u0=None, u1=None, inset=0.0):
        """Extrude a (y, n) section along the line, from the low end to the high.

        An end may be a function of ``n``, which mitres it.
        """
        def end(value, n):
            return value(n) if callable(value) else value
        a = [self.p((self.low(n) if u0 is None else end(u0, n)) + inset, y, n) for y, n in outline]
        b = [self.p(end(self.u1 if u1 is None else u1, n) - inset, y, n) for y, n in outline]
        prism(self.g, a, b, paint, material)

    def box(self, u0, u1, y0, y1, n0, n1, paint, material=0, inset=0.0):
        self.strip([(y0, n0), (y1, n0), (y1, n1), (y0, n1)], paint, material, u0, u1, inset)

    def upright(self, outline, y0, y1, paint, material=0):
        """Extrude a (u, n) section upwards, clipped to the mitre."""
        points = [(max(u, self.low(n)), n) for u, n in outline]
        prism(self.g, [self.p(u, y0, n) for u, n in points], [self.p(u, y1, n) for u, n in points],
              paint, material)

    def face(self, outline, n0, n1, paint, material=0):
        """Extrude a (u, y) outline through the wall."""
        prism(self.g, [self.p(u, y, n0) for u, y in outline], [self.p(u, y, n1) for u, y in outline],
              paint, material)

    def ring(self, u0, u1, y0, y1, width, n0, n1, paint, material=0):
        """Picture frame: four mitred bars around a rectangle."""
        outer = [(u0, y0), (u1, y0), (u1, y1), (u0, y1)]
        inner = [(u0 + width, y0 + width), (u1 - width, y0 + width),
                 (u1 - width, y1 - width), (u0 + width, y1 - width)]
        verts = [self.p(u, y, n) for n in (n0, n1) for u, y in outer + inner]
        faces = []
        for i in range(4):
            j = (i + 1) % 4
            faces += [[i, j, 4 + j, 4 + i], [8 + i, 12 + i, 12 + j, 8 + j],
                      [i, 8 + i, 8 + j, j], [4 + i, 4 + j, 12 + j, 12 + i]]
        from buildkit import mesh
        mesh(self.g, verts, faces, paint, material)


def stripes(run, u0, u1, y0, y1, n0, n1, pitch=.16, dark=DEEP, light=HAZARD):
    """Diagonal warning band as one row of alternating slanted pieces."""
    height = y1 - y0
    count = max(1, round((u1 - u0 + height) / (pitch / 2)))
    step = (u1 - u0 + height) / count
    for i in range(count):
        a, b = u0 - height + i * step, u0 - height + (i + 1) * step
        # A slanted strip clipped to the band.
        points = [(a, y0), (b, y0), (b + height, y1), (a + height, y1)]
        for edge, keep in ((u0, 1), (u1, -1)):
            clipped = []
            for k, (pu, py) in enumerate(points):
                qu, qy = points[(k + 1) % len(points)]
                inside, other = (pu - edge) * keep >= 0, (qu - edge) * keep >= 0
                if inside:
                    clipped.append((pu, py))
                if inside != other:
                    clipped.append((edge, py + (qy - py) * (edge - pu) / (qu - pu)))
            points = clipped
            if not points:
                break
        tidy = []
        for point in points:
            if not tidy or abs(point[0] - tidy[-1][0]) + abs(point[1] - tidy[-1][1]) > .002:
                tidy.append(point)
        if len(tidy) > 2:
            run.face(tidy, n0, n1, light if i % 2 else dark)


# -- colliders ----------------------------------------------------------------
# Games rely on these exact boxes; they do not follow the modelled details.

def _box(at, size):
    return dict(type='box', center=list(at), size=list(size))


def _panel(at, width=2, height=3, opening=None, axis='X'):
    x, y, z = at

    def block(dx, dy, w, h):
        center = (x + dx, y + dy, z) if axis == 'X' else (x, y + dy, z + dx)
        return _box(center, (w, h, .18) if axis == 'X' else (.18, h, w))
    if not opening:
        return [block(0, height / 2, width, height)]
    ow = min(1.2, width - .4)
    bottom = 0 if opening == 'door' else .95
    top = 2.4 if opening == 'door' else 2.35
    result = [block(-(width + ow) / 4, height / 2, (width - ow) / 2, height),
              block((width + ow) / 4, height / 2, (width - ow) / 2, height),
              block(0, (top + height) / 2, ow, height - top)]
    if bottom:
        result.append(block(0, bottom / 2, ow, bottom))
    return result


OPENINGS = {'corridor': ('north', 'south'), 'corridor-corner': ('north', 'east'),
            'corridor-tee': ('north', 'east', 'west'),
            'corridor-cross': ('north', 'south', 'east', 'west'),
            'room': ('south',), 'airlock': ('north', 'south')}
SIDES = (('north', 'X', 0, 1), ('south', 'X', 0, -1), ('east', 'Z', 1, 0), ('west', 'Z', -1, 0))


def colliders(design):
    slab_box = [_box((0, .1, 0), (2, .2, 2))]
    if design in ('floor', 'ceiling', 'roof-flat'):
        return slab_box
    if design in ('wall', 'wall-window', 'wall-door'):
        return _panel((0, 0, 0), opening={'wall-window': 'window', 'wall-door': 'door'}.get(design))
    if design in ('corner-inner', 'corner-outer'):
        return _panel((0, 0, -.91)) + _panel((-.91, 0, 0), axis='Z')
    if design == 'pillar':
        return [_box((0, 1.5, 0), (.3, 3, .3))]
    if design == 'beam':
        return [_box((0, .15, 0), (2, .3, .3))]
    if design == 'stairs':
        return [_box((0, (j + 1) * .1, -1.87 + j * .27), (2, (j + 1) * .2, .27)) for j in range(15)]
    if design == 'ramp':
        return [dict(type='ramp', size=[2, 3, 4], center=[0, 1.5, 0])]
    if design == 'balcony':
        return [_box((0, .08, 0), (2, .16, 2))]
    if design in OPENINGS:
        size = 4 if design == 'room' else 2
        result = [_box((0, .1, 0), (size, .2, size)), _box((0, 3.1, 0), (size, .2, size))]
        for name, axis, sx, sz in SIDES:
            if name not in OPENINGS[design]:
                result += _panel((sx * size / 2, .2, sz * size / 2), size, 2.8, axis=axis)
        return result
    return []
