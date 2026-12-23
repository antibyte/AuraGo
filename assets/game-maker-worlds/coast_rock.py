"""Weathered sea rock: jointed pillars that share one set of strata (MIT).

A rock face is a row of overlapping pillars standing along a path. Every pillar
has its own ledges and leaning breaks; the wavy strata run through all of them,
so the face reads as one body of rock and not as masonry.
"""
from math import cos, sin, tau
from mathutils import Vector
import land_kit as K
import coast_kit as C
from solids import tone

WET = '#694b3e'
TONES = (WET,) + C.STRATA
LEDGE = '#d3ab78'


class Look:
    """Colouring of a rock body: ``field(p)`` is the height within the strata."""

    def __init__(self, field, levels, tones=TONES, ledge=LEDGE):
        self.field, self.levels, self.tones, self.ledge = field, levels, tones, ledge

    def write(self, g, surf, shade=1.0, turf=None):
        """``turf`` is the height above which level faces carry grass."""
        surf.contour(self.field, self.levels)

        def paint(c, n):
            if n.y > .5:
                if turf is not None and n.y > .6 and c.y > turf:
                    return C.GRASS[2] if n.y > .93 else C.GRASS[1]
                return tone(self.ledge, .97 if n.y < .8 else 1.04)
            k = sum(self.field(c) > level for level in self.levels)
            return tone(self.tones[k % len(self.tones)], shade * (.84 if n.y < -.4 else 1))
        surf.write(g, paint)


def closed_frame(points):
    """Path round a closed outline: u -> (x, z, nx, nz) with rounded normals."""
    pts = [Vector(p) for p in points]
    n = len(pts)
    middle = sum(pts, Vector((0, 0))) / n
    lengths = [0]
    for i in range(n):
        lengths.append(lengths[-1] + (pts[(i + 1) % n] - pts[i]).length)

    def normal(i):
        t = pts[(i + 1) % n] - pts[i - 1]
        out = Vector((t.y, -t.x)).normalized()
        return out if out.dot(pts[i % n] - middle) > 0 else -out

    def frame(u):
        u %= lengths[-1]
        i = next((i for i in range(1, n + 1) if lengths[i] >= u - 1e-9), n)
        f = (u - lengths[i - 1]) / (lengths[i] - lengths[i - 1])
        p = pts[i - 1].lerp(pts[i % n], f)
        out = normal(i - 1).lerp(normal(i % n), f).normalized()
        return p.x, p.y, out.x, out.y
    return frame, lengths[-1]


def steps(y0, y1, foot, crown, rng, parts):
    """Profile rows (y, d): risers that step back at every break."""
    ys = [y0] + [K.mix(y0, y1, (i + rng.uniform(-.24, .24)) / parts) for i in range(1, parts)] + [y1]
    rows = []
    for i in range(parts):
        d = K.mix(foot, crown, i / max(1, parts - 1)) + (rng.uniform(-.05, .05) if i else 0)
        rows += [(ys[i] + (.045 if i else 0), d), (ys[i + 1], d - (foot - crown) / parts * .4 - .015)]
    return rows


def pillar(g, frame, u0, u1, rows, rng, look, back=-.35, cap=False, turf=False, edge=None, ends=(False, False),
           bottom=None):
    """One jointed pillar between the path positions ``u0`` and ``u1``.

    ``rows`` is its profile from the foot up. ``edge`` is the fixed profile that
    a tile border keeps (``ends`` says on which side). ``bottom(x)`` lifts the
    foot of a pillar that hangs over an opening.
    """
    width = u1 - u0
    ts = (0, rng.uniform(.2, .36), rng.uniform(.62, .8), 1)
    sink = (-rng.uniform(.1, .2), rng.uniform(0, .06), rng.uniform(-.07, .04), -rng.uniform(.1, .2))
    slants = [0] + [rng.uniform(-.3, .3) for _ in range(len(rows) // 2 + 1)]
    lean = [[rng.uniform(-.025, .025) for _ in ts] for _ in range(len(rows) // 2 + 2)]

    def at(u, d, y):
        x, z, nx, nz = frame(u)
        return x + nx * d, y, z + nz * d
    rings = []
    top = len(rows) - 1
    for k, (y, d) in enumerate(rows):
        p = (k + 1) // 2
        slant = 0 if k == top and not cap else slants[p]
        ring = []
        for i, t in enumerate(ts):
            if edge and ((i == 0 and ends[0]) or (i == 3 and ends[1])):
                ring.append(at(u0 + t * width, edge[k][1], edge[k][0]))
                continue
            h = y + (slant * (t - .5) * width + lean[p][i] if k else 0)
            if k == 0 and bottom:
                h = max(h, bottom(at(u0 + t * width, 0, 0)[0]))
            ring.append(at(u0 + t * width, d + sink[i] * (1 if k < top or not cap else .9) + lean[p][i], h))
        low, high = ring[0][1], ring[3][1]
        rings.append([at(u0, back, low)] + ring + [at(u1, back, high)])
    if cap:
        # A worn shoulder closes the head.
        y, d = rows[-1]
        ring = []
        for i, t in enumerate(ts):
            h = rings[-1][i + 1][1] + .055
            s = K.mix(.08, .92, t)
            ring.append(at(u0 + s * width, d + sink[i] - .085, h))
        rings.append([at(u0 + .08 * width, back, ring[0][1])] + ring + [at(u1 - .08 * width, back, ring[3][1])])
    surf = K.Surf()
    x, z, nx, nz = frame((u0 + u1) / 2)
    for k, (a, b) in enumerate(zip(rings, rings[1:])):
        d = (rows[min(k, top)][1] + back) / 2
        core = Vector((x + nx * d, 0, z + nz * d))
        for i in range(5):
            mid = (Vector(a[i]) + Vector(a[i + 1]) + Vector(b[i]) + Vector(b[i + 1])) / 4
            surf.quad(a[i], a[i + 1], b[i + 1], b[i], Vector((mid.x - core.x, .02, mid.z - core.z)))
    if cap:
        for a, b in zip(rings, rings[1:]):
            surf.quad(a[0], a[5], b[5], b[0], (-nx, 0, -nz))
    for ring, up, want in ((rings[-1], 1, cap), (rings[0], -1, bottom)):
        if want:
            for i in range(1, 5):
                surf.tri(ring[0], ring[i], ring[i + 1], (0, up, 0))
    look.write(g, surf, rng.choice((.92, 1.0, 1.0, 1.07)), min(p[1] for p in rings[-2]) - .01 if turf else None)
    return Vector(rings[-1][2]).lerp(Vector(rings[-1][3]), .5) - Vector((nx, 0, nz)) * .12


def stack(g, x, z, r, y0, y1, rng, look, lean=(0, 0), parts=2, sides=6, turf=False, squash=1.0):
    """A free standing rock tower with ledges and a slanting head."""
    turn = rng.random() * tau
    shape = [rng.uniform(.8, 1.15) for _ in range(sides)]
    head = rng.random() * tau
    rows = steps(y0, y1, 0, -r * .42, rng, parts)
    rows.append((y1 + .06, rows[-1][1] - r * .16))
    surf = K.Surf()
    rings = []
    for k, (y, d) in enumerate(rows):
        t = (y - y0) / (y1 - y0)
        p = (k + 1) // 2
        ring = []
        for i in range(sides):
            a = turn + tau * i / sides + p * .07
            rr = r * shape[i] + d
            tilt = cos(a - head - p * 1.9) * r * (.3 if k >= len(rows) - 2 else .16) * (k > 0)
            ring.append((x + lean[0] * t + cos(a) * rr, max(y0, y + tilt), z + lean[1] * t + sin(a) * rr * squash))
        rings.append(ring)
    for k, (a, b) in enumerate(zip(rings, rings[1:])):
        t = (rows[k][0] - y0) / (y1 - y0)
        for i in range(sides):
            j = (i + 1) % sides
            mid = (Vector(a[i]) + Vector(a[j]) + Vector(b[i]) + Vector(b[j])) / 4
            surf.quad(a[i], a[j], b[j], b[i], (mid.x - x - lean[0] * t, .02, mid.z - z - lean[1] * t))
    for i in range(1, sides - 1):
        surf.tri(rings[-1][0], rings[-1][i], rings[-1][i + 1], (0, 1, 0))
    look.write(g, surf, rng.choice((.94, 1.0, 1.06)), min(p[1] for p in rings[-2]) - .01 if turf else None)
    middle = sum((Vector(p) for p in rings[-1]), Vector()) / sides
    return middle


def arch(g, spine, rng, look, sides=8):
    """A natural bow of rock; ``spine`` holds (x, y, z, half thickness, half depth)."""
    first, last = Vector(spine[0][:3]), Vector(spine[-1][:3])
    side = Vector((first.z - last.z, 0, last.x - first.x)).normalized()
    rows = []
    for k, (x, y, z, thick, deep) in enumerate(spine):
        a, b = Vector(spine[max(0, k - 1)][:3]), Vector(spine[min(len(spine) - 1, k + 1)][:3])
        out = (b - a).normalized().cross(side).normalized()
        row = []
        for i in range(sides):
            angle = tau * (i + .5) / sides
            p = Vector((x, y, z)) + out * cos(angle) * thick * rng.uniform(.86, 1.14) + \
                side * sin(angle) * deep * rng.uniform(.86, 1.14)
            if k in (0, len(spine) - 1):
                p.y = 0
            row.append(Vector((p.x, max(0, p.y), p.z)))
        rows.append(row)
    surf = K.Surf()
    for a, b, p, q in zip(rows, rows[1:], spine, spine[1:]):
        core = (Vector(p[:3]) + Vector(q[:3])) / 2
        for i in range(sides):
            j = (i + 1) % sides
            surf.quad(a[i], a[j], b[j], b[i], (a[i] + a[j] + b[i] + b[j]) / 4 - core)
    look.write(g, surf)


def sea_field(p):
    """Strata of a free standing rock: gently folded and dipping."""
    return p.y + .16 * sin(p.x * .85 + p.z * .5) + .07 * sin(p.z * 1.9 - p.x)
