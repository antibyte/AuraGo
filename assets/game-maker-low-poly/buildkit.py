"""Construction kit of the twelve complete buildings (MIT).

Author coordinates: metres, +Y up, +Z forward (the entrance side). Walls are
single watertight shells with real openings (reveals), joinery sits inside
them, roofs are closed profiles with stepped tile courses. Separate solids
interpenetrate by a few millimetres so that no two faces share a plane.

``shell_colliders`` reproduces the collider set games already rely on.
"""
from math import cos, sin, tau, pi, radians
from mathutils import Vector
from geometry import Mesh
from solids import Solid, box, extrude, lathe, tube, tone, noise

T = .09                      # half wall thickness
GLASS = '#2f4d61'
GLASS_HI = '#426479'
LAMP = '#ffcd85'
DARK = '#2b343a'
STONE = '#9a968c'
STEEL = '#6f7f88'
WOOD = '#a8774d'
WOOD_DARK = '#6e4b35'
PLASTER = '#e7dac0'
LEAF = ('#5f8f4a', '#76a455', '#4a7848')
BLOOM = ('#d8574a', '#e9b64a', '#d77c9a', '#f0e6d2')
SNOW = '#e4eef0'


# -- colliders ----------------------------------------------------------------

def _solid(g, at, size):
    g.colliders.append(dict(type='box', center=list(at), size=list(size)))


def _panel(g, at, width, height, opening, axis):
    x, y, z = at

    def block(dx, dy, w, h):
        center = (x + dx, y + dy, z) if axis == 'X' else (x, y + dy, z + dx)
        _solid(g, center, (w, h, .18) if axis == 'X' else (.18, h, w))
    if opening:
        ow = min(1.2, width - .4)
        bottom = 0 if opening == 'door' else .95
        top = 2.4 if opening == 'door' else 2.35
        block(-(width + ow) / 4, height / 2, (width - ow) / 2, height)
        block((width + ow) / 4, height / 2, (width - ow) / 2, height)
        block(0, (top + height) / 2, ow, height - top)
        if bottom:
            block(0, bottom / 2, ow, bottom)
    else:
        block(0, height / 2, width, height)


def shell_colliders(g, w, d, floors, level, industrial, flat_roof):
    """Floor slabs, stair steps, wall pieces and flat roof, as games know them."""
    _solid(g, (0, .1, 0), (w, .2, d))
    for floor in range(floors):
        base = floor * 3 + .2
        if floor:
            _solid(g, (1, base - .1, 0), (w - 2, .2, d))
            if d > 4:
                _solid(g, (-w / 2 + 1, base - .1, (d - 4) / 2), (2, .2, d - 4))
            for j in range(15):
                _solid(g, (-w / 2 + 1, base - 3 + (j + 1) * .1, -d / 2 + .14 + j * .27),
                       (2, (j + 1) * .2, .27))
        for z in (-d / 2, d / 2):
            for k in range(int(w / 2)):
                x = -w / 2 + 1 + k * 2
                front = z > 0
                opening = 'window'
                if industrial and front and abs(x) < w * .32:
                    continue
                if floor == 0 and front and k == int(w / 4):
                    opening = 'door'
                _panel(g, (x, base, z), 2, level, opening, 'X')
        for x in (-w / 2, w / 2):
            for k in range(int(d / 2)):
                _panel(g, (x, base, -d / 2 + 1 + k * 2), 2, level,
                       'window' if not industrial else None, 'Z')
    if flat_roof:
        _solid(g, (0, level * floors + .3, 0), (w + .25, .2, d + .25))


def connect(g, name, at, width):
    g.socket(name, at)
    g.connections.append(dict(id=name, position=list(at), normal=[0, 0, 1], width=width))


def entrance(g, w, d, floors, industrial):
    """Level and entrance sockets of the old kit."""
    for floor in range(1, floors):
        connect(g, 'level-' + str(floor), (-w / 2 + 1, floor * 3 + .2, -d / 2 + 4.1), 2)
    x = 0 if industrial else -w / 2 + 1 + int(w / 4) * 2
    connect(g, 'entrance', (x, .2, d / 2), 4 if industrial else 1.2)


# -- generic solids -----------------------------------------------------------

def cube(g, x0, x1, y0, y1, z0, z1, paint, material=0, bevel=0):
    part = box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0),
               paint, bevel=bevel, material=material)
    part.into(g)
    return part


def mesh(g, verts, faces, paints, mats=0):
    part = Solid(verts, faces, paints, mats)
    part.into(g)
    return part


def prism(g, points_a, points_b, paint, material=0):
    """Closed prism between two equally long loops of 3D points."""
    n = len(points_a)
    faces = [list(range(n))[::-1], list(range(n, 2 * n))]
    faces += [[i, (i + 1) % n, (i + 1) % n + n, i + n] for i in range(n)]
    part = Solid(list(points_a) + list(points_b), faces, paint, material).recalc()
    part.into(g)
    return part


def beam(g, a, b, width, paint, depth=None, material=0):
    """Square section bar from a to b."""
    a, b = Vector(a), Vector(b)
    rot = (b - a).to_track_quat('Z', 'Y').to_matrix()
    part = box((0, 0, 0), (width, depth or width, (b - a).length), paint, material=material)
    part.transform(rot, (a + b) / 2)
    part.into(g)
    return part


def pipe(g, path, radius, paint, sides=6, material=1, smooth=1):
    tube(path, radius, paint, sides=sides, material=material, smooth=smooth).into(g)


def revolve(g, profile, sides, paint, at, axis='Y', material=0):
    lathe(profile, sides, paint, axis=axis, center=at, material=material).into(g)


def rect_ring(g, outer, inner, y0, y1, paint, material=0):
    """Closed rectangular frame in plan view; rects are (x0, x1, z0, z1)."""
    def loop(r, y):
        x0, x1, z0, z1 = r
        return [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    verts = loop(outer, y0) + loop(inner, y0) + loop(outer, y1) + loop(inner, y1)
    faces, paints = [], []
    for i in range(4):
        j = (i + 1) % 4
        faces += [[i, j, j + 4, i + 4], [8 + i, 8 + j, 12 + j, 12 + i],
                  [i, j, 8 + j, 8 + i], [4 + i, 4 + j, 12 + j, 12 + i]]
    mesh(g, verts, faces, paint, material)


def grid_slab(g, xs, zs, y0, y1, top, side, bottom=None):
    """Closed slab whose top is split along ``xs``/``zs``; ``top(i, k)`` paints."""
    verts, index, faces, paints = [], {}, [], []

    def v(x, y, z):
        key = (round(x, 4), round(y, 4), round(z, 4))
        if key not in index:
            index[key] = len(verts)
            verts.append(key)
        return index[key]
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        for k, (c, d) in enumerate(zip(zs, zs[1:])):
            faces.append([v(a, y1, c), v(a, y1, d), v(b, y1, d), v(b, y1, c)])
            paints.append(top(i, k))
            faces.append([v(a, y0, c), v(b, y0, c), v(b, y0, d), v(a, y0, d)])
            paints.append(bottom or side)
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        for z in (zs[0], zs[-1]):
            faces.append([v(a, y0, z), v(b, y0, z), v(b, y1, z), v(a, y1, z)])
            paints.append(tone(side, (.94, 1, 1.05)[i % 3]))
    for k, (c, d) in enumerate(zip(zs, zs[1:])):
        for x in (xs[0], xs[-1]):
            faces.append([v(x, y0, c), v(x, y0, d), v(x, y1, d), v(x, y1, c)])
            paints.append(tone(side, (1.04, .95, 1)[k % 3]))
    mesh(g, verts, faces, paints)


def split(a, b, step):
    count = max(1, round((b - a) / step))
    return [a + (b - a) * i / count for i in range(count + 1)]


def floor_slab(g, w, d, paint='#b98a5c', stone=STONE, margin=.14, front=None, kind='planks', tile=1.0):
    """Plinth and ground floor in one: top at y 0.2. ``front`` extends a porch."""
    x0, x1 = -w / 2 - margin, w / 2 + margin
    z0, z1 = -d / 2 - margin, front or d / 2 + margin
    if kind == 'planks':
        xs, zs = split(x0, x1, .42), split(z0, z1, 2.6)

        def top(i, k):
            return tone(paint, (1, .93, 1.05, .97, 1.02)[(i * 3 + k) % 5])
    else:
        xs, zs = split(x0, x1, tile), split(z0, z1, tile)

        def top(i, k):
            return tone(paint, (1.04, .96)[(i + k) % 2])
    grid_slab(g, xs, zs, 0, .2, top, stone)


# -- facade frame -------------------------------------------------------------

class Side:
    """One outer wall: u runs along it, n points outwards from its centre line."""

    def __init__(self, g, axis, at, sign):
        self.g, self.axis, self.at, self.sign = g, axis, at, sign

    def p(self, u, y, n):
        c = self.at + self.sign * n
        return Vector((u, y, c)) if self.axis == 'Z' else Vector((c, y, u))

    def prism(self, outline, n0, n1, paint, material=0):
        return prism(self.g, [self.p(u, y, n0) for u, y in outline],
                     [self.p(u, y, n1) for u, y in outline], paint, material)

    def box(self, u0, u1, y0, y1, n0, n1, paint, material=0):
        return self.prism([(u0, y0), (u1, y0), (u1, y1), (u0, y1)], n0, n1, paint, material)

    def wedge(self, u0, u1, y0, y1, y2, n0, n1, paint, material=0):
        """Sill or cap: full height y0..y1 at the back, sloping to y2 in front."""
        return prism(self.g, [self.p(u0, y0, n0), self.p(u0, y1, n0), self.p(u0, y2, n1), self.p(u0, y0, n1)],
                     [self.p(u1, y0, n0), self.p(u1, y1, n0), self.p(u1, y2, n1), self.p(u1, y0, n1)],
                     paint, material)

    def frame(self, u0, u1, y0, y1, width, n0, n1, paint, material=0):
        """Picture frame: one closed ring around a rectangle."""
        outer = [(u0, y0), (u1, y0), (u1, y1), (u0, y1)]
        inner = [(u0 + width, y0 + width), (u1 - width, y0 + width),
                 (u1 - width, y1 - width), (u0 + width, y1 - width)]
        verts = [self.p(u, y, n) for n in (n0, n1) for u, y in outer + inner]
        faces = []
        for i in range(4):
            j = (i + 1) % 4
            faces += [[i, j, 4 + j, 4 + i], [8 + i, 12 + i, 12 + j, 8 + j],
                      [i, 8 + i, 8 + j, j], [4 + i, 4 + j, 12 + j, 12 + i]]
        mesh(self.g, verts, faces, paint, material)


def sides(g, w, d):
    return dict(front=Side(g, 'Z', d / 2, 1), back=Side(g, 'Z', -d / 2, -1),
                right=Side(g, 'X', w / 2, 1), left=Side(g, 'X', -w / 2, -1))


def spans(w, d):
    """u range of each wall: front and back own the corners."""
    return dict(front=(-w / 2 - T, w / 2 + T), back=(-w / 2 - T, w / 2 + T),
                right=(-d / 2 + T, d / 2 - T), left=(-d / 2 + T, d / 2 - T))


def wall(side, u0, u1, y0, y1, holes=(), out='#d9bd8d', inner=PLASTER, reveal=None,
         ubreaks=(), ybreaks=(), lap=0, board=.25,
         blind=(), bar=.07, frame='#fbf6e8', glass=GLASS):
    """Watertight wall with rectangular openings.

    ``blind`` rectangles are windows built into the shell itself: a reveal down
    to a dark pane in a painted frame (cheap, for many repeated windows).

    ``out``/``inner`` are a paint or a function (u, y) -> paint or (paint,
    material). ``lap`` turns the outer face into overlapping boards.
    """
    holes = [h for h in holes if h[1] > u0 and h[0] < u1 and h[3] > y0 and h[2] < y1]
    boards = []
    if lap:
        count = max(1, round((y1 - y0) / board))
        board = (y1 - y0) / count
        boards = [y0 + board * i for i in range(count + 1)]

    def merge(values, low, high):
        result = []
        for v in sorted(values):
            if low - 1e-6 <= v <= high + 1e-6 and (not result or v - result[-1] > .012):
                result.append(v)
        result[-1] = high
        return result
    blind = [h for h in blind if h[1] > u0 and h[0] < u1 and h[3] > y0 and h[2] < y1]
    us = merge([u0, u1, *ubreaks, *[h[i] for h in holes + blind for i in (0, 1)],
                *[v for h in blind for v in (h[0] + bar, h[1] - bar, (h[0] + h[1]) / 2 - .025,
                                             (h[0] + h[1]) / 2 + .025)]], u0, u1)
    ys = merge([y0, y1, *[h[i] for h in holes + blind for i in (2, 3)], *ybreaks, *boards,
                *[v for h in blind for v in (h[2] + bar, h[3] - bar)]], y0, y1)

    def pane_of(i, j):
        if i < 0 or j < 0 or i >= len(us) - 1 or j >= len(ys) - 1:
            return None
        cu, cy = (us[i] + us[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
        return next((h for h in blind if h[0] < cu < h[1] and h[2] < cy < h[3]), None)

    def open_cell(i, j):
        if i < 0 or j < 0 or i >= len(us) - 1 or j >= len(ys) - 1:
            return True
        cu, cy = (us[i] + us[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
        return any(h[0] < cu < h[1] and h[2] < cy < h[3] for h in holes)

    def depth(y, above):
        """Outer offset at height y, seen from the cell above or below the line."""
        if not lap:
            return T
        probe = y + (.001 if above else -.001)
        k = int((probe - y0) / board)
        frac = min(1, max(0, (y - (y0 + k * board)) / board))
        return T + lap * (1 - frac)

    verts, index, faces, paints, mats = [], {}, [], [], []

    def v(u, y, n):
        key = (round(u, 4), round(y, 4), round(n, 4))
        if key not in index:
            index[key] = len(verts)
            verts.append(side.p(u, y, n))
        return index[key]

    def add(face, paint, material=0):
        face = list(dict.fromkeys(face))
        if len(face) > 2:
            faces.append(face)
            paints.append(paint)
            mats.append(material)

    def tag(source, u, y):
        value = source(u, y) if callable(source) else source
        return value if isinstance(value, tuple) else (value, 0)

    for i in range(len(us) - 1):
        for j in range(len(ys) - 1):
            if open_cell(i, j):
                continue
            a, b, c, d = us[i], us[i + 1], ys[j], ys[j + 1]
            hole = pane_of(i, j)
            if hole:
                nc = nd = .0
                cu, cy = (a + b) / 2, (c + d) / 2
                inside = (hole[0] + bar < cu < hole[1] - bar and hole[2] + bar < cy < hole[3] - bar
                          and abs(cu - (hole[0] + hole[1]) / 2) > .025)
                front = (glass, 2) if inside else (frame, 0)
            else:
                nc, nd = depth(c, True), depth(d, False)
                front = tag(out, (a + b) / 2, (c + d) / 2)
            add([v(a, c, nc), v(b, c, nc), v(b, d, nd), v(a, d, nd)], *front)
            add([v(a, c, -T), v(a, d, -T), v(b, d, -T), v(b, c, -T)],
                *((glass, 2) if hole else tag(inner, (a + b) / 2, (c + d) / 2)))
            edge = reveal or front[0]
            if not hole:
                # Reveal of a blind window: from the wall face down to the pane.
                if pane_of(i - 1, j):
                    add([v(a, c, nc), v(a, d, nd), v(a, d, 0), v(a, c, 0)], edge)
                if pane_of(i + 1, j):
                    add([v(b, c, nc), v(b, c, 0), v(b, d, 0), v(b, d, nd)], edge)
                if pane_of(i, j - 1):
                    add([v(a, c, nc), v(a, c, 0), v(b, c, 0), v(b, c, nc)], edge)
                if pane_of(i, j + 1):
                    add([v(a, d, nd), v(b, d, nd), v(b, d, 0), v(a, d, 0)], edge)
            if open_cell(i - 1, j):
                add([v(a, c, nc), v(a, d, nd), v(a, d, -T), v(a, c, -T)], edge)
            if open_cell(i + 1, j):
                add([v(b, c, nc), v(b, c, -T), v(b, d, -T), v(b, d, nd)], edge)
            if open_cell(i, j - 1):
                add([v(a, c, nc), v(a, c, -T), v(b, c, -T), v(b, c, nc)], edge)
            if open_cell(i, j + 1):
                add([v(a, d, nd), v(b, d, nd), v(b, d, -T), v(a, d, -T)], edge)
            elif lap and not hole and not pane_of(i, j + 1) and abs(depth(d, True) - nd) > 1e-4:
                up = depth(d, True)
                add([v(a, d, nd), v(b, d, nd), v(b, d, up), v(a, d, up)], tone(front[0], .78))
                if open_cell(i - 1, j):
                    add([v(a, d, nd), v(a, d, up), v(a, d, -T)], edge)
                if open_cell(i + 1, j):
                    add([v(b, d, nd), v(b, d, -T), v(b, d, up)], edge)
    part = Solid(verts, faces, paints, mats)
    if not lap:
        part.clean(1e-5, flat=1)     # merge coplanar cells of one colour
    part.into(side.g)


def pane(side, u0, u1, y0, y1, bar, frame, glass, n0=-.04, n1=.045, sink=-.004):
    """One closed shell: a frame proud of a sunk dark pane, both faces done."""
    outer = [(u0, y0), (u1, y0), (u1, y1), (u0, y1)]
    inner = [(u0 + bar, y0 + bar), (u1 - bar, y0 + bar), (u1 - bar, y1 - bar), (u0 + bar, y1 - bar)]
    verts = [side.p(u, y, n1) for u, y in outer + inner]          # 0..7 front
    verts += [side.p(u, y, sink) for u, y in inner]               # 8..11 pane
    verts += [side.p(u, y, n0) for u, y in outer + inner]         # 12..19 back
    faces, paints, mats = [], [], []
    for i in range(4):
        j = (i + 1) % 4
        faces += [[i, j, 4 + j, 4 + i], [4 + i, 4 + j, 8 + j, 8 + i],
                  [12 + i, 16 + i, 16 + j, 12 + j], [i, 12 + i, 12 + j, j]]
        paints += [frame] * 4
        mats += [0] * 4
    faces += [[8, 9, 10, 11], [16, 19, 18, 17]]
    paints += [glass, glass]
    mats += [2, 2]
    mesh(side.g, verts, faces, paints, mats)


def window_holes(u_centres, base, width=1.2, sill=.95, head=2.35):
    return [(u - width / 2, u + width / 2, base + sill, base + head) for u in u_centres]


def window(side, hole, frame='#f1ead8', sill=STONE, cols=2, rows=1, lintel=None, glass=GLASS,
           face=T, bar=.07, blind=False):
    """Joinery set back in a wall opening, with dark sunk glass and a sloped sill."""
    u0, u1, y0, y1 = hole
    if not blind:
        pane(side, u0 - .004, u1 + .004, y0 - .004, y1 + .004, bar, frame, glass)
    for i in range(1, 1 if blind else cols):
        u = u0 + (u1 - u0) * i / cols
        side.box(u - .022, u + .022, y0 + bar - .01, y1 - bar + .01, -.012, .028, frame)
    for i in range(1, 1 if blind else rows):
        y = y0 + (y1 - y0) * (i / rows if rows > 2 else .66)
        side.box(u0 + bar - .01, u1 - bar + .01, y - .02, y + .02, -.012, .024, frame)
    if sill:
        side.wedge(u0 - .09, u1 + .09, y0 - .075, y0 + .022, y0 - .022, .02, face + .085, sill)
    if lintel:
        side.box(u0 - .1, u1 + .1, y1 - .004, y1 + .15, face - .03, face + .035, lintel)


def shutters(side, hole, paint, face=T):
    u0, u1, y0, y1 = hole
    for a, b in ((u0 - .36, u0 - .045), (u1 + .045, u1 + .36)):
        side.box(a, b, y0 + .02, y1, face - .015, face + .04, paint)
        for k in range(3):
            y = y0 + .16 + k * (y1 - y0 - .24) / 2.7
            side.box(a + .04, b - .04, y, y + .16, face + .025, face + .062, tone(paint, 1.14))


def leaf(side, hinge_u, direction, y0, width, height, angle, paint, glazed=False, metal='#d9b45a'):
    """Door leaf swung ``angle`` degrees inwards around its hinge edge."""
    g = side.g
    a = radians(angle)
    along = (direction * cos(a), -sin(a))
    across = (direction * sin(a), cos(a))

    def p(s, y, t):
        return side.p(hinge_u + along[0] * s + across[0] * t, y, -.03 + along[1] * s + across[1] * t)

    def slab(s0, s1, h0, h1, t0, t1, colour, material=0):
        outline = [(s0, h0), (s1, h0), (s1, h1), (s0, h1)]
        prism(g, [p(s, h, t0) for s, h in outline], [p(s, h, t1) for s, h in outline], colour, material)
    slab(0, width, y0 + .012, y0 + height, -.028, .028, paint)
    if glazed:
        slab(.11, width - .11, y0 + .55, y0 + height - .14, -.038, .038, GLASS, 2)
        slab(.11, width - .11, y0 + .16, y0 + .4, -.04, .04, tone(paint, .84))
    else:
        for h0, h1 in ((.17, .83), (.96, 1.45), (1.58, height - .13)):
            slab(.14, width - .14, y0 + h0, y0 + h1, -.04, .04, tone(paint, .84))
    slab(width - .13, width - .07, y0 + .97, y0 + 1.13, -.075, .075, metal, 1)


def doorway(side, u, y0=.2, paint='#3f7f7c', frame='#f1ead8', angle=72, double=False, glazed=False,
            face=T, transom=True, head=2.4):
    """The 1.2 x 2.4 m door opening: lining, transom light, open leaf, threshold."""
    u0, u1, top = u - .6, u + .6, y0 + head
    for a, b in ((u0 - .075, u0 + .085), (u1 - .085, u1 + .075)):
        side.box(a, b, y0 - .006, top + .02, -T - .03, face + .045, frame)
    side.box(u0 - .078, u1 + .078, top - .08, top + .085, -T - .033, face + .048, frame)
    if transom:
        side.box(u0 + .08, u1 - .08, y0 + 2.11, y0 + 2.17, -.06, .06, frame)
        side.box(u0 + .08, u1 - .08, y0 + 2.165, top - .075, -.02, 0, GLASS_HI, 2)
    height = 2.1 if transom else head - .1
    if double:
        leaf(side, u0 + .085, 1, y0, .5, height, angle, paint, glazed)
        leaf(side, u1 - .085, -1, y0, .5, height, angle, paint, glazed)
    else:
        leaf(side, u0 + .085, 1, y0, 1.0, height, angle, paint, glazed)
    side.box(u0 + .06, u1 - .06, y0 - .01, y0 + .018, -T - .045, face + .07, '#b7b2a6')


def lamp(side, u, y, face=T):
    """Wall lantern with a warm light."""
    side.box(u - .06, u + .06, y - .02, y + .18, face - .03, face + .03, DARK, 1)
    side.box(u - .022, u + .022, y + .1, y + .13, face + .02, face + .14, DARK, 1)
    g = side.g
    at = side.p(u, 0, face + .15)
    revolve(g, [(.035, y - .1), (.075, y + .04), (.06, y + .08)], 6, LAMP, (at.x, 0, at.z), material=3)
    revolve(g, [(.105, y + .075), (.0, y + .17)], 6, DARK, (at.x, 0, at.z), material=1)
    revolve(g, [(.0, y - .13), (.05, y - .095)], 6, DARK, (at.x, 0, at.z), material=1)


def octa(g, at, r, paint, squash=(1, 1, 1), material=0, turn=0.0, axis='Z'):
    x, y, z = at
    sx, sy, sz = (r * s for s in squash)
    v = [(x + sx, y, z), (x - sx, y, z), (x, y + sy, z), (x, y - sy, z), (x, y, z + sz), (x, y, z - sz)]
    f = [(2, 4, 0), (2, 1, 4), (2, 5, 1), (2, 0, 5), (3, 0, 4), (3, 4, 1), (3, 1, 5), (3, 5, 0)]
    if turn:
        part = Solid(v, f, paint, material)
        part.rotate(turn, axis, at).into(g)
        return
    mesh(g, v, f, paint, material)


def tetra(g, at, r, paint):
    """Four faced blossom."""
    x, y, z = at
    v = [(x + r, y + r * .6, z + r), (x - r, y + r * .6, z - r), (x - r, y - r * .6, z + r), (x + r, y - r * .6, z - r)]
    mesh(g, v, [(0, 1, 2), (0, 3, 1), (0, 2, 3), (1, 3, 2)], paint)


def shrub(g, at, rx, ry, rz, seed=0, paint=None):
    """Faceted leaf mass: jittered icosahedron, lighter on top."""
    t = 1.618
    raw = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
           (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    faces = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4),
             (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8),
             (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    verts = []
    for i, v in enumerate(raw):
        v = Vector(v).normalized() * (.86 + .3 * noise((i, seed, at[0]), seed))
        verts.append((at[0] + v.x * rx, at[1] + v.y * ry, at[2] + v.z * rz))
    colour = paint or LEAF[seed % 3]
    paints = [tone(colour, 1.13 if sum(verts[i][1] for i in f) / 3 > at[1] + ry * .3 else
                   .86 if sum(verts[i][1] for i in f) / 3 < at[1] - ry * .3 else 1) for f in faces]
    mesh(g, verts, faces, paints)


def flower_box(side, u0, u1, y, face=T, paint=WOOD_DARK, seed=0):
    """Box under a window with leaves and blossoms."""
    side.box(u0, u1, y - .2, y - .03, face - .02, face + .2, paint)
    count = max(3, int((u1 - u0) / .3))
    for i in range(count):
        u = u0 + (i + .5) * (u1 - u0) / count
        at = side.p(u, y - .02, face + .11)
        shrub(side.g, at, .13, .09, .1, seed + i)
        top = side.p(u + .03 * ((i % 3) - 1), y + .07, face + .13 + .02 * (i % 2))
        tetra(side.g, top, .05, BLOOM[(seed + i) % 3])


def planter(g, x, z, y=.0, r=.22, seed=0, paint='#b56a48', height=.36):
    revolve(g, [(r * .7, y), (r, y + height * .85), (r * 1.12, y + height * .85), (r * 1.1, y + height)],
            7, paint, (x, 0, z))
    shrub(g, (x, y + height + r * .7, z), r * 1.1, r * 1.15, r * 1.1, seed)
    for k in range(3):
        tetra(g, (x + r * .75 * cos(k * 2.1 + seed), y + height + r * (.85 + .25 * k), z + r * .8 * sin(k * 2.1 + seed)),
             .05, BLOOM[seed % 3])


def ivy(side, u, y0, height, spread, face=T, seed=0):
    """A climbing patch of small flat leaf clusters on a stem."""
    count = int(height * spread * 13) + 6
    for i in range(count):
        a, b = noise((i, seed, 1)), noise((i, seed, 7))
        h = a ** 1.3 * height
        wide = spread * (1 - .65 * h / height)
        at = side.p(u + (b - .5) * wide + .06 * sin(h * 4 + seed), y0 + .05 + h, face + .012)
        squash = (1, .85, .45) if side.axis == 'Z' else (.45, .85, 1)
        octa(side.g, at, .125 + .06 * noise((i, seed, 3)), LEAF[i % 3], squash, turn=.11 + 1.4 * noise((i, seed, 11)), axis='Z' if side.axis == 'Z' else 'X')


def crate(g, x, y, z, size, paint=WOOD, turn=0.0):
    core = box((0, 0, 0), (size, size, size), paint, bevel=size * .06)
    core.rotate(turn).move((x, y + size / 2, z)).into(g)
    for h in (.1, .9):
        band = box((0, 0, 0), (size * 1.04, size * .13, size * 1.04), tone(paint, .76))
        band.rotate(turn).move((x, y + size * h, z)).into(g)


def barrel(g, x, z, y=0, r=.3, h=.8, paint=WOOD, band=DARK):
    revolve(g, [(r * .82, y), (r, y + h * .2), (r * 1.05, y + h * .26), (r * 1.08, y + h * .5),
                (r * 1.05, y + h * .74), (r, y + h * .8), (r * .82, y + h)], 9,
            [paint, band, paint, paint, band, paint], (x, 0, z))


def tyre(g, at, r=.33, axis='Y', paint='#2c3236'):
    w = r * .36
    lathe([(r * .55, -w), (r * .92, -w), (r, -w * .6), (r, w * .6), (r * .92, w), (r * .55, w)], 10,
          paint, axis=axis, center=at, closed=True).into(g)


def downpipe(side, u, y_top, y_bottom=.06, face=T, paint=STEEL):
    """Gutter hopper, pipe, brackets and shoe."""
    n = face + .085
    pipe(side.g, [side.p(u, y_top, n), side.p(u, y_bottom + .16, n), side.p(u, y_bottom, n + .12)],
         .045, paint)
    side.box(u - .085, u + .085, y_top - .06, y_top + .12, face - .02, face + .16, paint, 1)
    for y in (y_bottom + .7, (y_bottom + y_top) / 2 + .3, y_top - .45):
        side.box(u - .07, u + .07, y, y + .05, face - .02, face + .11, DARK, 1)


def vent(side, u, y, w=.4, h=.3, face=T, paint=STEEL):
    side.box(u - w / 2, u + w / 2, y - h / 2, y + h / 2, face - .02, face + .045, paint, 1)
    for k in range(3):
        at = y - h * .28 + k * h * .28
        side.wedge(u - w * .4, u + w * .4, at - .03, at + .035, at - .012, face + .03, face + .085, DARK, 1)


def bricks(side, u0, u1, y0, y1, paint, face=T, count=30, seed=0, holes=(), size=(.34, .11)):
    """A few proud bricks that sell the masonry, never crossing an opening."""
    bw, bh = size
    made, i = 0, 0
    taken = []
    while made < count and i < count * 12:
        i += 1
        row = int(noise((i, seed, 2)) * ((y1 - y0 - bh) / (bh + .03)))
        u = u0 + noise((i, seed, 5)) * (u1 - u0 - bw * 2.1)
        y = y0 + row * (bh + .03)
        length = bw * (2.05 if i % 4 == 0 else 1)
        rect = (u - .03, u + length + .03, y - .02, y + bh + .02)
        if any(rect[0] < h[1] + .2 and rect[1] > h[0] - .2 and rect[2] < h[3] + .2 and rect[3] > h[2] - .2
               for h in holes):
            continue
        if any(rect[0] < t[1] and rect[1] > t[0] and rect[2] < t[3] and rect[3] > t[2] for t in taken):
            continue
        taken.append(rect)
        shade = tone(paint, (.86, 1.12, .93, 1.07)[i % 4])
        side.box(u, u + bw, y, y + bh, face - .02, face + .022 + .002 * (i % 3), shade)
        if length > bw * 1.5:
            side.box(u + bw + .03, u + length, y, y + bh, face - .02, face + .02, tone(paint, .97))
        made += 1


def ribs(side, u0, u1, y0, y1, step, width, paint, face=T, depth=.028, holes=(), material=0, clear=.08):
    """Vertical ribs or battens, interrupted around openings."""
    count = max(1, int((u1 - u0) / step))
    for i in range(count):
        u = u0 + (i + .5) * (u1 - u0) / count
        cuts = sorted((h[2] - clear, h[3] + clear) for h in holes
                      if h[0] - clear < u + width / 2 and h[1] + clear > u - width / 2)
        low = y0
        for a, b in cuts + [(y1, y1)]:
            if min(a, y1) - low > .06:
                side.box(u - width / 2, u + width / 2, low, min(a, y1), face - .02, face + depth,
                         tone(paint, (1, .95, 1.04)[i % 3]), material)
            low = max(low, b)


def plinth_band(side, u0, u1, y1, paint, gaps=(), face=T, y0=.02, depth=.04, step=.8):
    """Stone base course around the wall, broken at doors."""
    low = u0
    pieces = []
    for a, b in sorted(gaps) + [(u1, u1)]:
        if a - low > .1:
            pieces.append((low, a))
        low = max(low, b)
    for a, b in pieces:
        xs = split(a, b, step)
        for i, (c, e) in enumerate(zip(xs, xs[1:])):
            side.box(c + .006, e - .006, y0, y1 + .003 * (i % 2), face - .025, face + depth,
                     tone(paint, (1, .92, 1.07)[i % 3]))
        side.box(a + .003, b - .003, y0 + .004, y1 - .03, face - .04, face + depth - .018, tone(paint, .72))


# -- roofs --------------------------------------------------------------------

def profile_roof(g, half, z0, z1, paint, under=WOOD, ridge_axis='Z', thick=.13, course=.42,
                 lip=.035, cap=None, verge=None, centre=0.0):
    """Symmetric roof from its right half ``[(s, y), ...]`` (eave ... ridge).

    The profile is the underside; the top gets stepped tile courses. The ridge
    runs along Z (s = x) or X (s = z) from z0 to z1.
    """
    def place(s, y, t):
        return Vector((s, y, t)) if ridge_axis == 'Z' else Vector((t, y, s))
    full = [(s, y) for s, y in half] + [(-s, y) for s, y in reversed(half[:-1])]
    top, shades = [], []
    for seg, ((s0, y0), (s1, y1)) in enumerate(zip(half, half[1:])):
        length = ((s1 - s0) ** 2 + (y1 - y0) ** 2) ** .5
        count = max(1, round(length / course))
        nx, ny = (y1 - y0) / length, (s0 - s1) / length   # outward normal of the slope
        for i in range(count):
            a, b = i / count, (i + 1) / count
            top.append((s0 + (s1 - s0) * a + nx * (thick + lip), y0 + (y1 - y0) * a + ny * (thick + lip)))
            top.append((s0 + (s1 - s0) * b + nx * thick, y0 + (y1 - y0) * b + ny * thick))
    # The two slopes meet in one ridge point.
    s_last, y_last = half[-1]
    s_prev, y_prev = half[-2]
    slope = (y_last - y_prev) / (s_prev - s_last)
    peak = (0, top[-1][1] + top[-1][0] * slope)
    right = top[:-1] + [peak]
    left = [(-s, y) for s, y in reversed(right[:-1])]
    outline = full[::-1] + right + left
    n = len(outline)
    verts = [place(centre + s, y, t) for t in (z0, z1) for s, y in outline]
    faces = [list(range(n))[::-1], list(range(n, 2 * n))]
    paints = [under, under]
    first_top = len(full)
    top_count = len(right) + len(left)
    for i in range(n):
        j = (i + 1) % n
        faces.append([i, j, j + n, i + n])
        k = i - first_top
        if i < first_top - 1:
            paints.append(under)
        elif 0 <= k < top_count - 1:
            mirrored = min(k, top_count - 2 - k)
            if mirrored % 2 == 1:
                paints.append(tone(paint, .72))
            else:
                paints.append(tone(paint, (1.05, .95, 1.0, .91, 1.09)[(mirrored // 2) % 5]))
        else:
            paints.append(tone(paint, .8))
    part = Solid(verts, faces, paints).recalc()
    part.paint(under, lambda c, n: abs(n.z if ridge_axis == 'Z' else n.x) > .9)
    part.into(g)
    if verge:
        for t, out in ((z0, -1), (z1, 1)):
            board = [(s, y + thick * .75) for s, y in full]
            outline2 = [(s, y - .11) for s, y in board] + [(s, y + .09) for s, y in reversed(board)]
            prism(g, [place(centre + s, y, t - out * .04) for s, y in outline2],
                  [place(centre + s, y, t + out * .045) for s, y in outline2], verge)
    if cap:
        y = peak[1]
        ring = [(-.14, y - .1), (.14, y - .1), (.085, y + .055), (-.085, y + .055)]
        xs = split(z0 - .06, z1 + .06, .5)
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            prism(g, [place(centre + s, h + .004 * (i % 2), a - .004) for s, h in ring],
                  [place(centre + s, h + .004 * (i % 2), b + .004) for s, h in ring],
                  tone(cap, (1, .9)[i % 2]))
    return peak[1]


def roof_height(half, s):
    """Underside height of a profile roof at offset s."""
    s = abs(s)
    for (s0, y0), (s1, y1) in zip(half, half[1:]):
        if s1 <= s <= s0:
            return y0 + (y1 - y0) * (s0 - s) / (s0 - s1)
    return half[0][1]


def gable(side, half, y0, width, paint, inner=None, holes=(), t=T - .002):
    """Wall triangle (or gambrel end) under a profile roof; ``width`` half span."""
    y0 -= .004
    points = [(width, y0)]
    points += [(width, roof_height(half, width) + .03)]
    points += [(s, y + .03) for s, y in half[1:] if s < width - .01]
    points += [(-s, y + .03) for s, y in reversed(half[1:-1]) if s < width - .01]
    points += [(-width, roof_height(half, width) + .03), (-width, y0)]
    part = side.prism(points, -t, t, paint)
    return part


# -- flat roofs and interiors --------------------------------------------------

def flat_roof(g, w, d, y, wall_paint, coping, deck='#77706a', height=.42, strip=1.4):
    """Slab at the collider height with a parapet ring and coping."""
    xs, zs = split(-w / 2 - .122, w / 2 + .122, strip), split(-d / 2 - .122, d / 2 + .122, strip)
    grid_slab(g, xs, zs, y - .004, y + .2, lambda i, k: tone(deck, (1.04, .96, 1)[(i * 2 + k) % 3]),
              tone(wall_paint, .9), bottom=PLASTER)
    x, z = w / 2 + .15, d / 2 + .15
    rect_ring(g, (-x, x, -z, z), (-x + .2, x - .2, -z + .2, z - .2), y + .16, y + height, wall_paint)
    rect_ring(g, (-x - .05, x + .05, -z - .05, z + .05), (-x + .25, x - .25, -z + .25, z - .25),
              y + height - .012, y + height + .09, coping)


def ac_unit(g, x, y, z, paint='#c9cdc8', w=1.1, h=.6, l=.9):
    cube(g, x - w / 2 - .06, x + w / 2 + .06, y - .02, y + .1, z - l / 2 - .06, z + l / 2 + .06, DARK, 1)
    box((x, y + .09 + h / 2, z), (w, h, l), paint, bevel=.06, material=1).into(g)
    revolve(g, [(.0, y + h + .07), (.3, y + h + .07), (.33, y + h + .14), (.25, y + h + .14), (.0, y + h + .11)],
            10, DARK, (x - w * .18, 0, z), material=1)
    for k in range(max(2, int((h - .12) / .11))):
        at = y + .18 + k * .11
        cube(g, x - w / 2 + .12, x + w / 2 - .12, at, at + .045, z + l / 2 - .02, z + l / 2 + .025, STEEL, 1)


def stairs(g, w, d, base, ground, tread='#a9764c', riser='#e2d3b6', rail=DARK):
    """A flight matching the fifteen 0.2 x 0.27 m collider steps."""
    x0, x1 = -w / 2 + .094, -w / 2 + 1.97
    z = [-d / 2 + .094] + [min(-d / 2 + .005 + .27 * j, -d / 2 + 3.998) for j in range(1, 16)]
    profile = []
    for j in range(15):
        y = base + (j + 1) * .2
        profile += [(z[j], y), (z[j + 1], y)]
    if ground:
        low = [(z[15], base - .006), (z[0], base - .006)]
    else:
        low = [(z[15], base + 2.7), (z[1] + .1, base - .1), (z[0], base - .1)]
    outline = profile + low
    part = prism(g, [(x0, y, zz) for zz, y in outline], [(x1, y, zz) for zz, y in outline], riser)
    for j in range(15):
        y = base + (j + 1) * .2
        cube(g, x0 + .01, x1 + .025, y - .045, y + .012, z[j] - .035 + (.04 if j == 0 else 0), z[j + 1] - .005, tread)
    xr = x1 - .04
    for j in (0, 4, 9, 14):
        y = base + (j + 1) * .2
        zc = (z[j] + z[j + 1]) / 2
        cube(g, xr - .025, xr + .025, y, y + .92, zc - .025, zc + .025, rail, 1)
    beam(g, (xr, base + 1.12, (z[0] + z[1]) / 2 - .05), (xr, base + 3.92, (z[14] + z[15]) / 2 + .03), .07, tread)


def upper_floor(g, w, d, base, paint='#b98a5c', rail=DARK):
    """L shaped storey slab around the 2 x 4 m stairwell, with its guard rail."""
    x0, x1, z0, z1 = -w / 2 + T - .003, w / 2 - T + .003, -d / 2 + T - .003, d / 2 - T + .003
    xs = [x0, *split(-w / 2 + 2, x1, .6)]
    zs = [z0, -d / 2 + 4, z1]
    verts, index, faces, paints = [], {}, [], []

    def v(x, y, z):
        key = (round(x, 4), round(y, 4), round(z, 4))
        if key not in index:
            index[key] = len(verts)
            verts.append(key)
        return index[key]
    cells = {(i, k) for i in range(len(xs) - 1) for k in range(2) if not (i == 0 and k == 0)}
    y0, y1 = base - .2, base
    for i, k in sorted(cells):
        a, b, c, e = xs[i], xs[i + 1], zs[k], zs[k + 1]
        faces += [[v(a, y1, c), v(a, y1, e), v(b, y1, e), v(b, y1, c)],
                  [v(a, y0, c), v(b, y0, c), v(b, y0, e), v(a, y0, e)]]
        paints += [tone(paint, (1, .93, 1.05, .97)[i % 4]), PLASTER]
        for di, dk, p, q in ((-1, 0, (a, c), (a, e)), (1, 0, (b, c), (b, e)),
                             (0, -1, (a, c), (b, c)), (0, 1, (a, e), (b, e))):
            if (i + di, k + dk) not in cells:
                faces.append([v(p[0], y0, p[1]), v(q[0], y0, q[1]), v(q[0], y1, q[1]), v(p[0], y1, p[1])])
                paints.append(WOOD_DARK)
    mesh(g, verts, faces, paints)
    x = -w / 2 + 2.04
    for k in range(6):
        z = -d / 2 + .3 + k * .66
        cube(g, x - .025, x + .025, base - .003, base + .95, z - .025, z + .025, rail, 1)
    cube(g, x - .04, x + .04, base + .93, base + 1.0, -d / 2 + .09, -d / 2 + 3.65, WOOD_DARK)


def ceiling_lamp(g, x, y, z, drop=.35, shade=DARK):
    pipe(g, [(x, y + .03, z), (x, y - drop, z)], .012, DARK, sides=5)
    revolve(g, [(.05, y - drop + .06), (.2, y - drop - .08), (.15, y - drop - .08), (.04, y - drop + .01)],
            8, shade, (x, 0, z), material=1)
    octa(g, (x, y - drop - .06, z), .07, LAMP, material=3)


def rails(g, points, height, paint=DARK, spacing=.22, base_overlap=.01, bar=.03, top=.055):
    """Balustrade along a polyline of (x, y, z) floor points."""
    for leg, (a, b) in enumerate(zip(points, points[1:])):
        a, b = Vector(a), Vector(b)
        lift = Vector((0, .0016 * (leg % 2), 0))
        count = max(1, round((b - a).length / spacing))
        for i in range(0 if a == Vector(points[0]) else 1, count + 1):
            p = a + (b - a) * i / count
            r = bar / 2
            ring = [(-r, -r), (r, -r), (r, r), (-r, r)]
            verts = [(p.x + a_, h, p.z + b_) for h in (max(0, p.y - base_overlap), p.y + height - .02) for a_, b_ in ring]
            mesh(g, verts, [(k, (k + 1) % 4, (k + 1) % 4 + 4, k + 4) for k in range(4)], paint, 1)
        beam(g, a + lift + Vector((0, height, 0)), b + lift + Vector((0, height, 0)), top, paint, material=1)
        beam(g, a + lift + Vector((0, .14, 0)), b + lift + Vector((0, .14, 0)), bar * .9, paint, material=1)
