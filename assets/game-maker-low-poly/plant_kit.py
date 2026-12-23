"""Shared modelling parts for plants and reef life (MIT).

Everything is author space (+Y up) and is written straight into a geometry.Mesh.
Every leaf, petal and blade is a closed thin solid, so nothing vanishes from
behind. Colours come from five step ramps (dark underside to lit top) and are
chosen from the facet direction plus a smooth patch field, never per facet at
random.
"""
from math import cos, sin, tau, sqrt
from mathutils import Vector
from solids import spline

FOREST = ['#2a4a30', '#3a6237', '#517c3d', '#709a45', '#98b954']
BIRCH = ['#4f7030', '#6a8c38', '#88a742', '#a7bf4f', '#c4d466']
PINE = ['#1e3b36', '#285041', '#35664a', '#487d52', '#64955a']
SPRUCE = ['#163430', '#1f463b', '#2b5a43', '#3c704b', '#568755']
ACACIA = ['#35502a', '#4a6830', '#637f36', '#82973f', '#a3ac4d']
TROPIC = ['#12503f', '#1a6c47', '#2e8740', '#55a13c', '#88bb42']
HEDGE = ['#234530', '#2f5c35', '#40753a', '#578d40', '#76a54a']
BUSH = ['#294d33', '#37673a', '#4d833f', '#6b9f45', '#93bb52']
ALIEN = ['#352660', '#493a86', '#6550a6', '#3d8f9f', '#63d0c0']
MEADOW = ['#315530', '#467236', '#63903c', '#85ab44', '#aac552']
STRAW = ['#6c7a3c', '#8a9448', '#a9ab55', '#c4bd68', '#dccf86']
SEAWEED = ['#0f4a45', '#166055', '#23785f', '#3c9265', '#66ad6c']
KELP = ['#4a4a1e', '#645f22', '#807526', '#9d8d2e', '#bba73c']

BARK = ['#4a382c', '#5d4737', '#705743', '#83694f', '#97805f']
WOOD = ['#8a6238', '#a57c4a', '#bd965c', '#d2ae72', '#e3c58c']


def V(x=0.0, y=0.0, z=0.0):
    return Vector((x, y, z))


def ray(a, r=1, y=0):
    return Vector((r * cos(a), y, r * sin(a)))


def patch(p, scale=1.0, seed=0.0):
    """Smooth -1..1 field used for colour patches and gnarled surfaces."""
    x, y, z = p[0] * scale, p[1] * scale, p[2] * scale
    return (sin(2.1 * x + 1.3 * z + seed) + sin(2.7 * y - 1.1 * x + 2 * seed)
            + sin(1.9 * z + 1.7 * y + 3 * seed)) / 3


def pick(ramp, k):
    return ramp[min(len(ramp) - 1, max(0, int(round(k))))]


def shade(ramp, center, up, offset=0.0, scale=1.6):
    """Ramp step for a facet: lit from above, broken into natural patches."""
    return pick(ramp, 2 + 1.5 * up + 1.1 * patch(center, scale) + offset)


def normal(a, b, c):
    n = (b - a).cross(c - a)
    return n.normalized() if n.length > 1e-12 else Vector((0, 1, 0))


def put(g, verts, faces, paints, material=0):
    g.add([tuple(v) for v in verts], faces, paints, material=material)


def shell(g, verts, faces, paint, material=0):
    """Add faces; ``paint`` is a colour or a function (center, normal) -> colour."""
    if callable(paint):
        paints = []
        for f in faces:
            c = sum((verts[i] for i in f), Vector()) / len(f)
            paints.append(paint(c, normal(verts[f[0]], verts[f[1]], verts[f[2]])))
    else:
        paints = paint
    put(g, verts, faces, paints, material)


# -- swept shapes -------------------------------------------------------------

def sweep(g, points, radii, paint, sides=7, profile=None, material=0, cap0=True, cap1=True, flat=1.0, roll=0.0):
    """Tube through ``points`` (no smoothing) with one radius per point.

    ``paint`` is a colour or fn(ring, side, center) -> colour. ``profile`` is
    fn(angle, ring) -> radius factor for ribs, gnarls and root flare.
    """
    pts = [Vector(p) for p in points]
    n = len(pts)
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * n
    tangents = []
    for i in range(n):
        t = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        tangents.append(t.normalized() if t.length > 1e-9 else Vector((0, 1, 0)))
    ref = Vector((1, 0, 0)) if abs(tangents[0].x) < .9 else Vector((0, 0, 1))
    side = (ref - tangents[0] * ref.dot(tangents[0])).normalized()
    verts = []
    for i, (p, t) in enumerate(zip(pts, tangents)):
        if i:
            side = tangents[i - 1].rotation_difference(t) @ side
        other = side.cross(t).normalized()
        for k in range(sides):
            a = tau * k / sides + roll
            r = radii[i] * (profile(a, i) if profile else 1)
            verts.append(p + side * (r * cos(a)) + other * (r * flat * sin(a)))
    faces, paints = [], []

    def colour(i, k, face):
        if not callable(paint):
            return paint
        return paint(i, k, sum((verts[v] for v in face), Vector()) / len(face))

    for i in range(n - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            face = (a, b, b + sides, a + sides)
            faces.append(face)
            paints.append(colour(i, k, face))
    if cap0:
        face = tuple(reversed(range(sides)))
        faces.append(face)
        paints.append(colour(0, 0, face))
    if cap1:
        face = tuple(range((n - 1) * sides, n * sides))
        faces.append(face)
        paints.append(colour(n - 1, 0, face))
    put(g, verts, faces, paints, material)


def curve(points, steps=3):
    return spline(points, steps)


def limb(g, path, r0, r1, paint, sides=6, steps=3, cap0=True):
    """Curved, tapering branch through ``path``."""
    pts = spline(path, steps)
    n = len(pts) - 1
    sweep(g, pts, [r0 + (r1 - r0) * (i / n) ** .85 for i in range(n + 1)], paint, sides, cap0=cap0)
    return pts


def bark(ramp=BARK, base=2.0, scale=2.3, stripe=0):
    """Paint function: long vertical streaks and soft patches."""
    def paint(i, k, c):
        k_streak = .8 if stripe and (k % stripe == 0) else -.1
        return pick(ramp, base - k_streak + 1.15 * patch((c.x * 2, c.y * .45, c.z * 2), scale) + .12 * min(c.y, 3))
    return paint


def trunk(g, path, r0, r1, paint, sides=9, flare=.9, flare_height=.45, lobes=5, gnarl=.07, steps=3, seed=0.0):
    """Trunk with a buttressed root flare that stands on the ground (y = 0)."""
    pts = spline(path, steps)
    low = [pts[0].lerp(pts[1], f) for f in (0, .18, .45)] if flare_height else [pts[0]]
    if flare_height:
        first = (pts[1] - pts[0]).length
        if first > flare_height * 1.6:
            low = [pts[0].lerp(pts[1], min(.9, f * flare_height / first)) for f in (0, .22, .55, 1.1)]
    pts = low + pts[1:]
    total = sum((b - a).length for a, b in zip(pts, pts[1:]))
    radii, travelled, previous = [], 0.0, pts[0]
    for p in pts:
        travelled += (p - previous).length
        previous = p
        radii.append(r0 + (r1 - r0) * (travelled / total))

    def profile(a, i):
        p = pts[i]
        f = max(0.0, 1 - p.y / flare_height) ** 2 if flare_height else 0
        lobe = max(0.0, cos(lobes * a + seed)) ** 2
        return 1 + flare * f * (.35 + 1.0 * lobe) + gnarl * sin(3 * a + p.y * 2.3 + seed)

    sweep(g, pts, radii, paint, sides, profile)
    return pts


# -- foliage masses -----------------------------------------------------------

def _icosphere(level):
    t = (1 + sqrt(5)) / 2
    verts = [Vector(v).normalized() for v in
             [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t),
              (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]]
    faces = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
             (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5),
             (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(level):
        cache = {}

        def middle(a, b):
            key = (min(a, b), max(a, b))
            if key not in cache:
                cache[key] = len(verts)
                verts.append((verts[a] + verts[b]).normalized())
            return cache[key]

        new = []
        for a, b, c in faces:
            ab, bc, ca = middle(a, b), middle(b, c), middle(c, a)
            new += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        faces = new
    return verts, faces


ICO = {0: _icosphere(0), 1: _icosphere(1), 2: _icosphere(2), 3: _icosphere(3)}


def lump(g, center, radii, rng, ramp, spikes=24, level=1, under=.55, noise=.2, droop=.35,
         spike=.34, offset=0.0, material=0):
    """One leaf mass: irregular dome with a flatter underside and leaf points.

    ``spikes`` facets are pulled out into drooping points, mostly round the rim
    and underside, which gives the ragged leafy outline.
    """
    center = Vector(center)
    base, faces = ICO[level]
    turn = rng.uniform(0, tau)
    ct, st = cos(turn), sin(turn)
    dirs = [Vector((d.x * ct - d.z * st, d.y, d.x * st + d.z * ct)) for d in base]
    verts = []
    for d in dirs:
        k = 1 + rng.uniform(-noise, noise)
        verts.append(center + Vector((d.x * radii[0] * k, d.y * radii[1] * k * (under if d.y < 0 else 1),
                                      d.z * radii[2] * k)))
    order = sorted(range(len(faces)), key=lambda i: (dirs[faces[i][0]] + dirs[faces[i][1]] + dirs[faces[i][2]]).y / 3
                   + rng.uniform(-1.05, 1.05))
    chosen = set(order[:spikes])
    out_faces, ups = [], []
    size = (radii[0] + radii[2]) / 2
    for i, (a, b, c) in enumerate(faces):
        d = (dirs[a] + dirs[b] + dirs[c]).normalized()
        if i in chosen:
            mid = (verts[a] + verts[b] + verts[c]) / 3
            tip = mid + Vector((d.x, d.y * .5, d.z)) * (size * spike * rng.uniform(.7, 1.25))
            tip.y -= size * spike * droop * rng.uniform(.5, 1.2)
            e = len(verts)
            verts.append(tip)
            out_faces += [(a, b, e), (b, c, e), (c, a, e)]
            ups += [d.y] * 3
        else:
            out_faces.append((a, b, c))
            ups.append(d.y)
    paints = []
    for f, up in zip(out_faces, ups):
        mid = sum((verts[i] for i in f), Vector()) / 3
        n = normal(*(verts[i] for i in f))
        paints.append(shade(ramp, mid, .65 * up + .35 * n.y, offset, 1.4 / max(size, .35)))
    put(g, verts, out_faces, paints, material)


def spindle(g, base, tip, radius, paint, across=None, material=0):
    """Four triangle pointed leaf, needle or spine (closed tetrahedron)."""
    base, tip = Vector(base), Vector(tip)
    axis = tip - base
    side = axis.orthogonal().normalized() if across is None else Vector(across).normalized()
    up = axis.cross(side).normalized()
    verts = [base + side * radius, base - side * radius, base + up * radius * .8, tip]
    put(g, verts, [(0, 2, 1), (0, 1, 3), (1, 2, 3), (2, 0, 3)], paint if isinstance(paint, list) else [paint] * 4, material)


def leaf(g, base, direction, length, width, paint, up=(0, 1, 0), fold=.16, bend=0.0, rib=None, material=0):
    """Pointed leaf or petal: two folded halves on top, a keel below (8 tris)."""
    base = Vector(base)
    d = Vector(direction).normalized()
    up = Vector(up)
    side = d.cross(up)
    if side.length < 1e-4:
        side = d.orthogonal()
    side.normalize()
    lift = side.cross(d).normalized()
    at = lambda t, s, h: base + d * (length * t) + side * (width * .5 * s) + lift * (length * (h + bend * t * t))
    verts = [at(0, 0, 0), at(.45, 1, fold), at(.45, -1, fold), at(1, 0, 0), at(.48, 0, fold * .15), at(.45, 0, -.07)]
    faces = [(0, 1, 4), (4, 1, 3), (0, 4, 2), (4, 3, 2), (0, 5, 1), (5, 3, 1), (0, 2, 5), (5, 2, 3)]
    light = rib or paint
    put(g, verts, faces, [paint, paint, light, light, paint, paint, paint, paint], material)


def blade(g, spine, widths, paint, up=(0, 1, 0), keel=.35, shift=None, side=None, material=0):
    """Bent strip with a triangular section along ``spine``; ends in a point.

    ``widths`` are half widths per spine point (the last one is the tip and is
    ignored). ``shift`` moves the two edge points along the spine (teeth).
    ``paint`` is a colour or fn(t, is_top) -> colour.
    """
    pts = [Vector(p) for p in spine]
    n = len(pts)
    verts = []
    up = Vector(up)
    fixed = Vector(side).normalized() if side is not None else None
    previous = None
    for i in range(n - 1):
        t = (pts[i + 1] - pts[max(i - 1, 0)]).normalized()
        s = fixed if fixed is not None else t.cross(up)
        if s.length < 1e-3:
            s = previous if previous is not None else t.orthogonal()
        s = s.normalized()
        if previous is not None and s.dot(previous) < 0:
            s = -s
        k = s.cross(t).normalized()
        if previous is None and k.dot(up) < 0:
            s, k = -s, -k
        previous = s
        move = t * shift[i] if shift else Vector()
        w = widths[i]
        verts += [pts[i] + s * w + move, pts[i] - s * w + move, pts[i] + k * (w * keel + .002)]
    tip = len(verts)
    verts.append(pts[-1])
    faces, paints = [(0, 1, 2)], []
    colour = paint if callable(paint) else lambda t, top: paint
    paints.append(colour(0, False))
    for i in range(n - 2):
        a, b, t = i * 3, (i + 1) * 3, (i + .5) / (n - 1)
        faces += [(a, a + 2, b + 2, b), (a + 2, a + 1, b + 1, b + 2), (a + 1, a, b, b + 1)]
        paints += [colour(t, True), colour(t, True), colour(t, False)]
    a = (n - 2) * 3
    faces += [(a, a + 2, tip), (a + 2, a + 1, tip), (a + 1, a, tip)]
    paints += [colour(1, True), colour(1, True), colour(1, False)]
    put(g, verts, faces, paints, material)


def disc(g, center, outline, paint, thick=.012, under=None, material=0):
    """Thin closed leaf from an outline around ``center`` (2 tris per point).

    ``center`` is bulged by ``thick`` to both sides along the outline normal.
    """
    center = Vector(center)
    pts = [Vector(p) for p in outline]
    n = len(pts)
    axis = Vector()
    for a, b in zip(pts, pts[1:] + pts[:1]):
        axis += (a - center).cross(b - center)
    axis.normalize()
    if axis.y < 0:
        axis = -axis
        pts.reverse()
    else:
        pts = list(pts)
    verts = pts + [center + axis * thick, center - axis * thick]
    faces = [(i, (i + 1) % n, n) for i in range(n)] + [((i + 1) % n, i, n + 1) for i in range(n)]
    top = paint if isinstance(paint, list) else [paint] * n
    put(g, verts, faces, top + [under or top[0]] * n, material)


# -- ground things ------------------------------------------------------------

def rock(g, center, radii, rng, ramp, level=1, noise=.22, floor=0.0, offset=0.0):
    """Irregular faceted stone, flattened where it sits on the ground."""
    center = Vector(center)
    base, faces = ICO[level]
    verts = []
    for d in base:
        k = 1 + rng.uniform(-noise, noise)
        p = center + Vector((d.x * radii[0] * k, d.y * radii[1] * k, d.z * radii[2] * k))
        if floor is not None:
            p.y = max(floor, p.y)
        verts.append(p)
    keep = [f for f in faces if normal_area(verts, f) > 2e-7]
    shell(g, verts, keep, lambda c, n: shade(ramp, c, .9 * n.y, offset, 2.5))


def normal_area(verts, f):
    return (verts[f[1]] - verts[f[0]]).cross(verts[f[2]] - verts[f[0]]).length


def fit(g, size, ground=True):
    """Scale the finished model to (width x, height y, depth z) metres.

    Keeps the catalogue bounds that games rely on; the trunk stays at the origin.
    """
    every = [Vector(v) for part in g.parts.values() for v in part['vertices']]
    low = [min(v[i] for v in every) for i in range(3)]
    high = [max(v[i] for v in every) for i in range(3)]
    sx = size[0] / (high[0] - low[0])
    sy = size[1] / high[1]
    sz = size[2] / (high[2] - low[2])
    for part in g.parts.values():
        part['vertices'] = [(x * sx, max(0.0, y * sy) if ground else y * sy, z * sz)
                            for x, y, z in part['vertices']]
