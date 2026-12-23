"""Shared geometry of the landscape tiles: split surfaces, painted carpets, stones (MIT).

Author coordinates as everywhere: metres, +Y up, +Z forward.

``Surf`` is an indexed triangle mesh. ``contour`` cuts it along the iso line of
any scalar field, so colour borders run as clean curves instead of saw teeth.
``carpet`` triangulates a flat outline with further polygons cut INTO it, so
road markings and joints are part of the surface and can never z-fight.
"""
from math import cos, floor, hypot, pi, sin, sqrt, tau
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

# -- the shared landscape palette -------------------------------------------------
GRASS = ('#668f43', '#74a04b', '#83ab52')          # dark, base, light
BLADE = ('#4f7c3a', '#5e8c40', '#8fb457')
SOIL = ('#6b4f3b', '#86654a', '#9a7856')
SAND = ('#cfa468', '#dfbb7e', '#ebce96')
WET = '#b39264'
ROCK = ('#776b65', '#7e726a', '#988b7a', '#b2a48e')  # shadow .. sunlit top
STRATA = ('#87766a', '#a08d75', '#756864', '#ac9779', '#8f7c6b')
SCREE = ('#9f9079', '#b0a088')
SNOW = ('#d3e2ea', '#edf3f3')
WATER = ('#1f6f8c', '#2a8ca2', '#43a9ad', '#6cc3bb')  # deep .. shallow
FOAM = '#c6e6de'


# -- noise ------------------------------------------------------------------------

def rand(i, j=0, seed=0):
    value = sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453
    return value - floor(value)


def vnoise(x, z, seed=0):
    """Smooth deterministic value noise in 0..1."""
    i, j = floor(x), floor(z)
    u, v = x - i, z - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
    a = rand(i, j, seed) * (1 - u) + rand(i + 1, j, seed) * u
    b = rand(i, j + 1, seed) * (1 - u) + rand(i + 1, j + 1, seed) * u
    return a * (1 - v) + b * v


def fbm(x, z, seed=0):
    return .68 * vnoise(x, z, seed) + .32 * vnoise(x * 2.3 + 5.1, z * 2.3 + 1.7, seed + 9)


def smooth(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def edge_blend(x, z, inner, reach=1.5, half=4):
    """A field over an 8 m tile whose border values are the same for every tile.

    Along all four sides (in either direction) the value is one fixed noise of
    the distance from the side's middle, so tiles match however they are turned.
    """
    dx, dz = half - abs(x), half - abs(z)
    border = fbm(abs(z if dx < dz else x) * .8 + 11, .5, 3)
    return mix(border, inner, smooth(min(dx, dz) / reach))


def grass_field(x, z, seed=0):
    return edge_blend(x, z, fbm(x * .55, z * .55, seed + 20))


def grass_paint(value):
    return GRASS[0] if value < .37 else GRASS[2] if value > .62 else GRASS[1]


GRASS_LEVELS = (.37, .62)


def normal(a, b, c):
    return (b - a).cross(c - a).normalized()


# -- split surfaces ---------------------------------------------------------------

class Surf:
    """Indexed triangles with shared vertices."""

    def __init__(self):
        self.v, self.t = [], []
        self._index = {}

    def point(self, p):
        key = (round(p[0], 4), round(p[1], 4), round(p[2], 4))
        if key not in self._index:
            self._index[key] = len(self.v)
            self.v.append(Vector(p))
        return self._index[key]

    def tri(self, a, b, c, up=None):
        """Add a triangle; ``up`` is a direction its normal must lean towards."""
        ids = [self.point(p) for p in (a, b, c)]
        if len(set(ids)) < 3:
            return
        p, q, r = (self.v[i] for i in ids)
        n = (q - p).cross(r - p)
        if n.length < 2e-7:
            return
        if up is not None and n.dot(Vector(up)) < 0:
            ids = ids[::-1]
        self.t.append(tuple(ids))

    def quad(self, a, b, c, d, up=None):
        """a-b-c-d around the quad; splits along the shorter diagonal."""
        if (Vector(a) - Vector(c)).length <= (Vector(b) - Vector(d)).length:
            self.tri(a, b, c, up)
            self.tri(a, c, d, up)
        else:
            self.tri(a, b, d, up)
            self.tri(b, c, d, up)

    def rows(self, rows, up=None, closed=False):
        """Skin consecutive equally long rows of points."""
        for a, b in zip(rows, rows[1:]):
            for i in range(len(a) - (0 if closed else 1)):
                j = (i + 1) % len(a)
                self.quad(a[i], a[j], b[j], b[i], up)

    def contour(self, field, levels):
        """Cut the triangles along ``field(point) == level`` for every level."""
        for level in levels:
            value = [field(p) - level for p in self.v]
            # A crossing close to a corner snaps to it (no needle triangles).
            for tri in self.t:
                for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])):
                    if value[a] * value[b] < 0:
                        f = value[a] / (value[a] - value[b])
                        if f < .14:
                            value[a] = 0
                        elif f > .86:
                            value[b] = 0
            cuts, result = {}, []

            def cut(a, b):
                key = (min(a, b), max(a, b))
                if key not in cuts:
                    i, j = key
                    f = value[i] / (value[i] - value[j])
                    cuts[key] = len(self.v)
                    self.v.append(self.v[i].lerp(self.v[j], f))
                return cuts[key]

            for tri in self.t:
                polygon = []
                crossed = []
                for k in range(3):
                    a, b = tri[k], tri[(k + 1) % 3]
                    polygon.append(a)
                    if value[a] == 0:
                        crossed.append(len(polygon) - 1)
                    if value[a] * value[b] < 0:
                        polygon.append(cut(a, b))
                        crossed.append(len(polygon) - 1)
                if len(crossed) != 2 or len(polygon) == 3:
                    result.append(tri)
                    continue
                i, j = crossed
                for part in (polygon[i:j + 1], polygon[j:] + polygon[:i + 1]):
                    for k in range(1, len(part) - 1):
                        result.append((part[0], part[k], part[k + 1]))
            self.t = result
        return self

    def write(self, g, paint, material=0):
        """``paint`` is a colour or ``paint(centre, normal)``."""
        if not self.t:
            return
        if callable(paint):
            colors = []
            for tri in self.t:
                a, b, c = (self.v[i] for i in tri)
                colors.append(paint((a + b + c) / 3, normal(a, b, c)))
        else:
            colors = paint
        used = sorted({i for tri in self.t for i in tri})
        remap = {old: new for new, old in enumerate(used)}
        g.add([tuple(self.v[i]) for i in used], [tuple(remap[i] for i in tri) for tri in self.t], colors,
              material=material)


# -- carpets (flat surfaces with shapes cut into them) ----------------------------

def inside(polygon, x, y):
    hit = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1]):
        if (ay > y) != (by > y) and x < ax + (y - ay) / (by - ay) * (bx - ax):
            hit = not hit
    return hit


def triangulate(outline, shapes, points=()):
    """2D triangles (counter-clockwise) of ``outline`` with ``shapes`` cut in.

    Returns (vertices, triangles, shape number per triangle; 0 = outline only).
    """
    coords, faces, seen = [], [], {}

    def index(p):
        key = (round(p[0] * 500), round(p[1] * 500))
        if key not in seen:
            seen[key] = len(coords)
            coords.append(Vector((key[0] / 500, key[1] / 500)))
        return seen[key]

    for polygon in [list(outline)] + [list(s[0]) for s in shapes]:
        face = []
        for p in polygon:
            i = index(p)
            if not face or face[-1] != i:
                face.append(i)
        if len(face) > 1 and face[0] == face[-1]:
            face.pop()
        # Only counter-clockwise loops count as faces; clockwise ones cut holes.
        if sum(coords[a].x * coords[b].y - coords[b].x * coords[a].y
               for a, b in zip(face, face[1:] + face[:1])) < 0:
            face.reverse()
        faces.append(face)
    for p in points:
        index(p)
    verts, _, tris, _, _, origin = delaunay_2d_cdt(coords, [], faces, 1, 1e-5)
    result, tags = [], []
    for tri, ids in zip(tris, origin):
        a, b, c = (verts[i] for i in tri)
        area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
        longest = max((b - a).length, (c - b).length, (a - c).length)
        if 0 not in ids or abs(area) < 4e-4 * longest:
            continue
        result.append(tuple(tri) if area > 0 else tuple(tri[::-1]))
        tags.append(max(ids))
    return verts, result, tags


def panel(g, outline, shapes, place, base, out, material=0, points=()):
    """A painted carpet on any surface: ``place(u, v)`` -> 3D, facing ``out``."""
    verts, tris, tags = triangulate(outline, shapes, points)
    used = sorted({i for t in tris for i in t})
    if not used:
        return
    remap = {old: new for new, old in enumerate(used)}
    placed = [Vector(place(verts[i].x, verts[i].y)) for i in used]
    faces, colors = [], []
    flip = None
    for tri, tag in zip(tris, tags):
        ids = [remap[i] for i in tri]
        if flip is None:
            a, b, c = (placed[i] for i in ids)
            flip = (b - a).cross(c - a).dot(Vector(out)) < 0
        faces.append(tuple(ids[::-1] if flip else ids))
        colors.append(base if tag == 0 else shapes[tag - 1][1])
    g.add([tuple(p) for p in placed], faces, colors, material=material)


def carpet(g, outline, shapes, height, base, material=0, points=()):
    """Triangulate ``outline`` (x, z) with the ``shapes`` [(polygon, paint)] cut in.

    ``height(x, z)`` lifts the result; later shapes win where they overlap.
    ``points`` adds free vertices (patch noise needs them for small facets).
    """
    panel(g, outline, shapes, lambda x, z: (x, height(x, z), z), base, (0, 1, 0), material, points)


def circle(cx, cz, rx, rz=None, sides=16, start=0.0, wobble=0, seed=0):
    rz = rx if rz is None else rz
    result = []
    for i in range(sides):
        a = start + tau * i / sides
        k = 1 + wobble * (rand(i, seed) * 2 - 1)
        result.append((cx + rx * k * cos(a), cz + rz * k * sin(a)))
    return result


def rect(x0, x1, z0, z1):
    return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


# -- paths that carry cross sections ----------------------------------------------

class Straight:
    """u across (world x), s along (from z0 towards +z)."""
    curved = False

    def __init__(self, z0, z1):
        self.z0, self.length = z0, z1 - z0

    def pt(self, u, s):
        return (u, self.z0 + s)

    def steps(self, a, b, size=.6):
        return 1


class Arc:
    """Quarter circle that starts heading +z at (u, z0); u points outwards."""
    curved = True

    def __init__(self, cx, cz, radius, sweep=pi / 2):
        self.cx, self.cz, self.r = cx, cz, radius
        self.length = radius * sweep

    def pt(self, u, s):
        a = s / self.r
        return (self.cx + (self.r + u) * cos(a), self.cz + (self.r + u) * sin(a))

    def steps(self, a, b, size=.6):
        return max(1, int((b - a) / size + .99))


def band(path, u0, u1, s0, s1, size=.6):
    """Polygon of a lengthwise strip of a path."""
    n = path.steps(s0, s1, size)
    s = [s0 + (s1 - s0) * i / n for i in range(n + 1)]
    return [path.pt(u0, v) for v in s] + [path.pt(u1, v) for v in reversed(s)]


# -- solid pieces -----------------------------------------------------------------

def inset_polygon(polygon, width):
    """Shrink a convex polygon by ``width`` (mitred)."""
    n = len(polygon)
    area = sum(polygon[i][0] * polygon[(i + 1) % n][1] - polygon[(i + 1) % n][0] * polygon[i][1] for i in range(n))
    sign = 1 if area > 0 else -1
    result = []
    for i in range(n):
        p, a, b = Vector(polygon[i]), Vector(polygon[i - 1]), Vector(polygon[(i + 1) % n])
        e1, e2 = (p - a).normalized(), (b - p).normalized()
        n1, n2 = Vector((-e1.y, e1.x)) * sign, Vector((-e2.y, e2.x)) * sign
        miter = (n1 + n2) / max(.35, 1 + n1.dot(n2))
        result.append(tuple(p + miter * width))
    return result


def slab(g, polygon, y0, y1, paint, bevel=.02, side=None, material=0, height=None):
    """A paving stone, kerb or plank: convex outline, chamfered top, no bottom.

    ``height(x, z)`` is added to both levels (sloped kerbs).
    """
    lift = height or (lambda x, z: 0)
    s = Surf()

    def ring(points, y):
        return [(x, y + lift(x, z), z) for x, z in points]

    top = ring(inset_polygon(polygon, bevel) if bevel else polygon, y1)
    edge = ring(polygon, y1 - bevel)
    bottom = [(x, max(0, y0 + lift(x, z)), z) for x, z in polygon]
    n = len(polygon)
    middle = sum((Vector(p) for p in edge), Vector()) / n
    for i in range(1, n - 1):
        s.tri(top[0], top[i], top[i + 1], (0, 1, 0))
    for low, high in ((bottom, edge), (edge, top)):
        if low is edge and not bevel:
            continue
        for i in range(n):
            j = (i + 1) % n
            out = (Vector(low[i]) + Vector(low[j])) / 2 - middle
            s.quad(low[i], low[j], high[j], high[i], (out.x, .35 * out.length, out.z))
    side = side or paint
    s.write(g, lambda c, m: paint if m.y > .6 else side, material)


_PHI = (1 + sqrt(5)) / 2
_ICO = [Vector(v).normalized() for v in (
    (-1, _PHI, 0), (1, _PHI, 0), (-1, -_PHI, 0), (1, -_PHI, 0), (0, -1, _PHI), (0, 1, _PHI),
    (0, -1, -_PHI), (0, 1, -_PHI), (_PHI, 0, -1), (_PHI, 0, 1), (-_PHI, 0, -1), (-_PHI, 0, 1))]
_FACES = ((0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
          (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5),
          (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1))
TONES = ROCK


def stone(g, at, radii, rng, tones=TONES, turn=None, floor=-.55):
    """Irregular faceted stone, flat underneath; ``at`` is its centre."""
    a = rng.random() * tau if turn is None else turn
    ca, sa = cos(a), sin(a)
    verts = []
    for v in _ICO:
        k = rng.uniform(.74, 1.14)
        x, y, z = v.x * radii[0] * k, max(floor, v.y * k) * radii[1], v.z * radii[2] * k
        verts.append(Vector((at[0] + x * ca - z * sa, max(0, at[1] + y), at[2] + x * sa + z * ca)))
    colors = []
    for f in _FACES:
        n = normal(*(verts[i] for i in f))
        colors.append(tones[3] if n.y > .72 else tones[2] if n.y > .2 else tones[1] if n.y > -.35 else tones[0])
    g.add([tuple(v) for v in verts], list(_FACES), colors)


def stones(g, x, y, z, size, rng, tones=TONES, count=3, sink=.3):
    """A small family: one big stone with smaller ones leaning on it."""
    stone(g, (x, y + size * (.42 - sink), z), (size, size * .72, size * .86), rng, tones)
    a = rng.random() * tau
    for i in range(1, count):
        a += rng.uniform(1.6, 2.6)
        s = size * rng.uniform(.34, .58)
        stone(g, (x + cos(a) * size * 1.02, y + s * (.4 - sink), z + sin(a) * size * .95), (s, s * .7, s * .9), rng,
              tones)


def tuft(g, x, y, z, height, rng, paint=None, blades=4, spread=None):
    """Grass tuft: leaning three-sided blades rooted a little under the surface."""
    spread = max(.05, height * .42) if spread is None else spread
    paint = paint or BLADE[rng.randrange(3)]
    for i in range(blades):
        a = tau * i / blades + rng.uniform(-.4, .4)
        d = spread * (.15 if i == 0 else rng.uniform(.45, 1))
        base = Vector((x + cos(a) * d * .45, max(0, y - .02), z + sin(a) * d * .45))
        tip = base + Vector((cos(a) * d * .9, .02 + height * (1 if i == 0 else rng.uniform(.55, .9)), sin(a) * d * .9))
        w = max(.014, height * .13)
        ring = [base + Vector((cos(a + k * tau / 3) * w, 0, sin(a + k * tau / 3) * w)) for k in range(3)]
        g.add([tuple(v) for v in ring] + [tuple(tip)], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], paint)


def flower(g, x, y, z, height, rng, paint, r=.045):
    """A stalk with a little bright head."""
    top = y + height
    ring = [(x + cos(k * tau / 3) * .016, y - .02, z + sin(k * tau / 3) * .016) for k in range(3)]
    g.add(ring + [(x, top - .02, z)], [(0, 1, 3), (1, 2, 3), (2, 0, 3)], BLADE[0])
    head = [(x + r, top - .02, z), (x, top - .02, z + r), (x - r, top - .02, z), (x, top - .02, z - r),
            (x, top - .02 + r * .7, z), (x, top - .02 - r * .55, z)]
    g.add(head, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)], paint)


def shrub(g, x, y, z, size, rng, paints=('#3f6e39', '#508440', '#66994a')):
    """A round faceted bush made of a few leaf clumps."""
    for i, (dx, dy, dz, r) in enumerate(((0, .55, 0, .78), (.55, .34, .18, .5), (-.48, .3, -.22, .55),
                                         (-.1, .3, .55, .46))):
        stone(g, (x + dx * size, y + dy * size, z + dz * size), (r * size, r * size * .86, r * size), rng,
              (paints[0], paints[0], paints[1], paints[2]), floor=-.75)


def tube(surf, path, radii, sides=6, turn=0.0, cap=True):
    """Ring sweep along 3D points (posts, trunks, pipes) into a Surf."""
    path = [Vector(p) for p in path]
    rows = []
    side = None
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        if side is None:
            side = t.orthogonal().normalized()
        side = (side - t * side.dot(t)).normalized()
        other = t.cross(side)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rows.append([p + (side * cos(turn + tau * k / sides) + other * sin(turn + tau * k / sides)) * r
                     for k in range(sides)])
    for k, (a, b) in enumerate(zip(rows, rows[1:])):
        for i in range(sides):
            j = (i + 1) % sides
            mid = (a[i] + a[j] + b[i] + b[j]) / 4
            surf.quad(a[i], a[j], b[j], b[i], mid - (path[k] + path[k + 1]) / 2)
    if cap:
        for row, out in ((rows[-1], path[-1] - path[-2]), (rows[0], path[0] - path[1])):
            for i in range(1, sides - 1):
                surf.tri(row[0], row[i], row[i + 1], out)


def skirt(g, line, out, paint, levels=(), bottom=0.0):
    """Vertical wall under a tile border ``line`` (3D points), strata cut at ``levels``."""
    s = Surf()
    for a, b in zip(line, line[1:]):
        s.quad((a[0], bottom, a[2]), (b[0], bottom, b[2]), b, a, out)
    if levels:
        s.contour(lambda p: p.y, levels)
    s.write(g, paint)


def lump(cu, cv, ru, rv, seed, sides=7):
    """An irregular polygon for a stone set into a wall or floor."""
    result = []
    for i in range(sides):
        a = tau * (i + (rand(seed, i, 5) - .5) * .5) / sides
        k = .75 + .5 * rand(i, seed, 6)
        result.append((cu + ru * k * cos(a), cv + rv * k * sin(a)))
    return result


def soil_paint(c, n):
    """Earth section under grass: a dark foot, a mid layer, a warm topsoil line."""
    return SOIL[0] if c.y < .05 else SOIL[1]


def perimeter(n=16, half=4.0):
    """4*n points around the tile, counter-clockwise from the (-half,-half) corner."""
    step = 2 * half / n
    sides = ([(-half + i * step, -half) for i in range(n)], [(half, -half + i * step) for i in range(n)],
             [(half - i * step, half) for i in range(n)], [(-half, half - i * step) for i in range(n)])
    return [p for side in sides for p in side]


def borders(n, height, half=4.0):
    """The four tile sides as 3D lines with their outward directions."""
    ring = perimeter(n, half)
    outs = ((0, 0, -1), (1, 0, 0), (0, 0, 1), (-1, 0, 0))
    for k, out in enumerate(outs):
        points = [ring[(k * n + i) % len(ring)] for i in range(n + 1)]
        yield [(x, height(x, z), z) for x, z in points], out


def smin(a, b, k):
    h = max(k - abs(a - b), 0) / k
    return min(a, b) - h * h * k / 4


def dist_segment(x, z, a, b):
    ax, az = a
    dx, dz = b[0] - ax, b[1] - az
    t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz or 1)))
    return hypot(x - ax - dx * t, z - az - dz * t)


def dist_to(line, x, z):
    """Plan distance from (x, z) to a 3D polyline."""
    return min(dist_segment(x, z, (a[0], a[2]), (b[0], b[2])) for a, b in zip(line, line[1:]))
