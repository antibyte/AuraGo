"""Shared coast pieces: tropical palette, shore surfaces, palms and flotsam (MIT).

Coordinates: metres, +Y up, +Z forward (seaward on the tiles). Water lies at
``SEA``; every model stands on y = 0.
"""
import random
from math import cos, hypot, pi, sin, tau
from mathutils import Vector
import land_kit as K
from solids import Solid
from plant_kit import blade, sweep

SEA = .10
DRY = ('#e3c78b', '#ecd49a', '#f3e0ad')
DAMP = '#d9bb80'
WET = '#c0a06a'
FOAM = '#eef7ef'
LAGOON = ('#8fe0cc', '#55c8c2', '#2fa6b7', '#22819f')       # shallow .. deep
ROCK = ('#6b5a50', '#857063', '#a08975', '#bca58a')          # shadow .. sunlit
STRATA = ('#8f6047', '#b3835a', '#96684f', '#c29a69', '#a97b58')
BACK = '#5c4439'
GRASS = ('#5c8f3c', '#70a443', '#8ab94d')
LEAF = ('#2f7a3b', '#469340', '#6dab42', '#93bf4a')
TRUNK = ('#7a5c3c', '#96744a', '#b0905c')
DRIFT = ('#9c866c', '#b7a187', '#cdbb9f')
SHELLS = ('#f4ead8', '#f0b9a2', '#e8a35c', '#f2d7b0')
STARS = ('#e8693a', '#d8475a', '#f0a32f')


# -- surfaces ---------------------------------------------------------------------

def walls(g, surf, paint, bottom=0.0):
    """Close the rim of a height surface down to ``bottom``."""
    edges = {}
    for tri in surf.t:
        for k in range(3):
            a, b, c = tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]
            key = (min(a, b), max(a, b))
            edges[key] = None if key in edges else (a, b, c)
    side = K.Surf()
    for found in edges.values():
        if not found:
            continue
        a, b, c = (surf.v[i] for i in found)
        along = Vector((b.x - a.x, 0, b.z - a.z))
        out = Vector((along.z, 0, -along.x))
        if out.dot(c - a) > 0:
            out = -out
        side.quad((a.x, bottom, a.z), (b.x, bottom, b.z), tuple(b), tuple(a), out)
    side.write(g, paint)


def border_points(outline, step=.4):
    """The outline resampled so no edge is longer than ``step``."""
    result = []
    for a, b in zip(outline, outline[1:] + outline[:1]):
        n = max(1, int(hypot(b[0] - a[0], b[1] - a[1]) / step + .999))
        result += [(K.mix(a[0], b[0], i / n), K.mix(a[1], b[1], i / n)) for i in range(n)]
    return result


def domain(outline, spacing, seed, step=.4):
    """Jittered triangle surface (y = 0) over a plan outline."""
    outline = border_points(outline, step)
    lo = [min(p[i] for p in outline) for i in (0, 1)]
    hi = [max(p[i] for p in outline) for i in (0, 1)]
    points = []
    for i in range(1, int((hi[0] - lo[0]) / spacing) + 1):
        for j in range(1, int((hi[1] - lo[1]) / spacing) + 1):
            x = lo[0] + i * spacing + (K.rand(i, j, seed) - .5) * spacing * .55
            z = lo[1] + j * spacing + (K.rand(j, i, seed + 1) - .5) * spacing * .55
            if K.inside(outline, x, z) and all(K.dist_segment(x, z, a, b) > spacing * .42
                                               for a, b in zip(outline, outline[1:] + outline[:1])):
                points.append((x, z))
    verts, tris, _ = K.triangulate(outline, [], points)
    surf = K.Surf()
    for t in tris:
        surf.tri(*[(verts[i].x, 0, verts[i].y) for i in t], up=(0, 1, 0))
    return surf


def lift(surf, height):
    """Set every vertex height from ``height(x, z)``."""
    for v in surf.v:
        v.y = height(v.x, v.z)


def write(g, surf, paint):
    """Like ``Surf.write`` but ``paint`` returns (colour, material)."""
    used = sorted({i for t in surf.t for i in t})
    remap = {old: new for new, old in enumerate(used)}
    colors, materials = [], []
    for t in surf.t:
        a, b, c = (surf.v[i] for i in t)
        colour, material = paint((a + b + c) / 3, K.normal(a, b, c))
        colors.append(colour)
        materials.append(material)
    g.add([tuple(surf.v[i]) for i in used], [tuple(remap[i] for i in t) for t in surf.t], colors, material=materials)


def hull(g, verts, quads, paint):
    """A closed solid with outward winding; ``paint`` is colour or fn(c, n)."""
    s = Solid([tuple(v) for v in verts], quads, ROCK[1]).recalc()
    s.paint(paint if callable(paint) else (lambda c, n: paint))
    s.into(g)


# -- stones and flotsam -------------------------------------------------------------

def rock(g, x, y, z, size, rng, tones=ROCK, count=3, sink=.3):
    K.stones(g, x, y, z, size, rng, tones, count, sink)


def foam_ring(g, x, z, r, seed, sides=11):
    """White water around a rock standing in the sea."""
    outline = K.circle(x, z, r, r * .86, sides, K.rand(seed, 1) * tau, .07, seed)
    K.slab(g, outline, SEA - .012, SEA + .014, FOAM, bevel=0)


def driftwood(g, x, y, z, length, turn, radius, rng):
    """A bleached log with two broken branches."""
    d = Vector((cos(turn), 0, sin(turn)))
    side = Vector((-d.z, 0, d.x))
    start = Vector((x, y + radius * .7, z)) - d * length / 2
    path = [start + d * length * t + side * sin(t * 4.3) * radius * .9 + Vector((0, sin(t * 3.1) * radius * .5, 0))
            for t in (0, .22, .48, .74, 1)]
    s = K.Surf()
    K.tube(s, path, [radius * 1.15, radius, radius * .92, radius * .8, radius * .55], 6, rng.random())
    for at, k, up in ((1, .8, .28), (3, -.6, .2)):
        a = path[at]
        K.tube(s, [a, a + side * k * radius * 3.4 + d * radius * 2 + Vector((0, up, 0))], [radius * .55, radius * .18], 5)
    s.write(g, lambda c, n: DRIFT[2] if n.y > .65 else DRIFT[1] if n.y > -.2 else DRIFT[0])


def starfish(g, x, y, z, r, turn, colour):
    """Five tapered arms with a domed middle, resting on the sand."""
    ring = []
    for i in range(10):
        a = turn + tau * i / 10
        k = r if i % 2 == 0 else r * .36
        ring.append((x + cos(a) * k, y - .006, z + sin(a) * k))
    top = [(x, y + r * .3, z)]
    g.add(ring + top, [(i, 10, (i + 1) % 10) for i in range(10)],
          [colour if i % 2 else '#f6a760' if colour != STARS[2] else '#ffd06a' for i in range(10)])


def shell(g, x, y, z, r, turn, colour):
    """A ribbed scallop, slightly domed."""
    hinge = Vector((x, y + r * .12, z))
    d = Vector((cos(turn), 0, sin(turn)))
    side = Vector((-d.z, 0, d.x))
    rim = []
    for i in range(8):
        a = (i / 7 - .5) * 2.1
        k = r * (1.0 if i % 2 else .9)
        rim.append(hinge + d * cos(a) * k + side * sin(a) * k + Vector((0, -r * .14 + (.1 * r if i % 2 else 0), 0)))
    belly = hinge + d * r * .5 + Vector((0, r * .34, 0))
    verts = [tuple(hinge - Vector((0, r * .1, 0)))] + [tuple(p) for p in rim] + [tuple(belly)]
    tris = [(9, i, i + 1) for i in range(1, 8)] + [(0, 1, 9), (8, 0, 9)]
    g.add(verts, tris, [colour if i % 2 else SHELLS[0] for i in range(len(tris))])


def cone_shell(g, x, y, z, r, turn, colour):
    d = Vector((cos(turn), 0, sin(turn)))
    s = K.Surf()
    base = Vector((x, y + r * .42, z))
    K.tube(s, [base - d * r * .7, base - d * r * .2, base + d * r * .4, base + d * r * 1.3],
           [r * .22, r * .55, r * .4, r * .03], 7, .3)
    s.write(g, lambda c, n: colour if int((c - base).dot(d) / r * 3.4 + 9) % 2 else SHELLS[0])


def tuft(g, x, y, z, height, rng, paint=None):
    K.tuft(g, x, y, z, height, rng, paint or LEAF[1 + rng.randrange(3)], blades=5)


def bush(g, x, y, z, size, rng):
    K.shrub(g, x, y, z, size, rng, ('#2f6e38', '#468a3c', '#67a444'))


# -- palms --------------------------------------------------------------------------

def frond(g, hub, a, length, rise, fall, width, colour, rng):
    """One feather leaf: an arching toothed blade."""
    out = Vector((cos(a), 0, sin(a)))
    spine, widths, shift = [], [], []
    for i in range(9):
        t = i / 8
        spine.append(hub + out * length * t * (1 - .14 * t) + Vector((0, length * (rise * t - fall * t * t), 0)))
        w = width * sin(pi * min(.96, t * .86 + .08))
        widths.append(w * (1.25 if i % 2 else .55))
        shift.append(.16 * length / 8 if i % 2 else -.04)
    blade(g, spine, widths, lambda t, top: colour if top else LEAF[0], keel=.28, shift=shift)


def palm(g, x, y, z, height, lean, a, rng, fronds=8):
    """Light scenery palm: ringed curved trunk, nuts and a crown of fronds."""
    d = Vector((cos(a), 0, sin(a)))
    foot = Vector((x, y - .12, z))
    path, radii = [], []
    n = 9
    for i in range(n + 1):
        t = i / n
        p = foot + d * lean * t * t + Vector((0, height * (t * .82 + .18 * sin(t * pi / 2)), 0))
        r = .19 - .085 * t + (.07 if i == 0 else 0)
        path.append(p)
        radii.append(r)
        if i < n:
            q = foot + d * lean * (t + .82 / n) ** 2 + Vector((0, height * ((t + .82 / n) * .82 +
                                                                          .18 * sin((t + .82 / n) * pi / 2)), 0))
            path.append(q)
            radii.append(r * .86 - .006)
    sweep(g, path, radii, lambda i, k, c: TRUNK[2] if i % 2 == 0 else TRUNK[0], 6)
    top = path[-1] + Vector((0, .08, 0))
    sweep(g, [top - Vector((0, .2, 0)), top, top + Vector((0, .28, 0))], [.12, .17, .03], LEAF[1], 6)
    scale = height / 3.2
    for i in range(fronds):
        angle = a + i * 2.39996 + rng.uniform(-.15, .15)
        rise, fall = ((1.05, .95), (.7, 1.0), (.3, .9))[i % 3]
        frond(g, top + Vector((cos(angle) * .06, .04 * (2 - i % 3), sin(angle) * .06)), angle,
              1.75 * scale * rng.uniform(.9, 1.12), rise, fall, .3 * scale, LEAF[3 - i % 3], rng)
    for i in range(3):
        angle = a + i * 2.2
        K.stone(g, (top.x + cos(angle) * .17, top.y - .16, top.z + sin(angle) * .17), (.12, .14, .12), rng,
                ('#5a3f26', '#6f5030', '#86643a', '#9c7a48'), floor=-1)


# -- small life and wreckage --------------------------------------------------------

def crab(g, x, y, z, r, turn):
    """A red shore crab: shell, eyes, two claws and six legs."""
    f = Vector((cos(turn), 0, sin(turn)))
    s = Vector((-f.z, 0, f.x))
    c = Vector((x, y + r * .62, z))
    K.stone(g, tuple(c), (r, r * .5, r * .8), random.Random(int(x * 97 + z * 31)),
            ('#8f2f24', '#b33c2a', '#d4532f', '#ea7440'), turn=turn, floor=-.6)
    legs = K.Surf()
    for side in (-1, 1):
        for k in range(3):
            root = c + s * side * r * .6 + f * (k - 1) * r * .42
            knee = c + s * side * r * 1.35 + f * (k - 1.1) * r * .62 + Vector((0, r * .28, 0))
            tip = c + s * side * r * 1.7 + f * (k - 1.2) * r * .8 - Vector((0, r * .72, 0))
            K.tube(legs, [root, knee, tip], [r * .13, r * .11, r * .04], 4)
        claw = c + f * r * 1.25 + s * side * r * .8 + Vector((0, r * .05, 0))
        K.tube(legs, [c + s * side * r * .55 + f * r * .4, claw], [r * .14, r * .16], 4)
        K.tube(legs, [claw - f * r * .1, claw + f * r * .35, claw + f * r * .62 - s * side * r * .12],
               [r * .2, r * .26, r * .03], 5)
        eye = c + f * r * .62 + s * side * r * .25
        K.tube(legs, [eye, eye + Vector((0, r * .62, 0))], [r * .07, r * .1], 4)
    legs.write(g, lambda p, n: '#c44a2c')


def bottle(g, x, y, z, turn, scale=1.0):
    """A corked bottle lying half sunk in the sand."""
    d = Vector((cos(turn), .12, sin(turn))).normalized()
    a = Vector((x, y + .045 * scale, z))
    s = K.Surf()
    K.tube(s, [a, a + d * .24 * scale, a + d * .31 * scale, a + d * .42 * scale],
           [.085 * scale, .085 * scale, .032 * scale, .03 * scale], 8)
    s.write(g, lambda c, n: '#7fc0a0' if n.y > .5 else '#4d8f78')
    cork = K.Surf()
    K.tube(cork, [a + d * .40 * scale, a + d * .47 * scale], [.033 * scale, .038 * scale], 6)
    cork.write(g, '#a5774a')


def plank(g, x, y, z, turn, length, width, rng):
    """A splintered wreck plank with two nails."""
    f = Vector((cos(turn), 0, sin(turn)))
    s = Vector((-f.z, 0, f.x))
    c = Vector((x, y + .018, z))
    outline = [(-.5, -.5), (.32, -.5), (.5, -.2), (.38, .05), (.47, .5), (-.42, .5), (-.5, .12), (-.4, -.1)]
    lower = [c + f * u * length + s * v * width + Vector((0, -.035, 0)) for u, v in outline]
    upper = [p + Vector((0, .07 + u * .02, 0)) for p, (u, v) in zip(lower, outline)]
    n = len(outline)
    quads = [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    quads += [tuple(range(n))[::-1], tuple(range(n, 2 * n))]
    hull(g, lower + upper, quads, lambda p, m: '#9b744c' if m.y > .6 else '#6d5036')
    for u in (-.3, .25):
        p = c + f * u * length + Vector((0, .02, 0))
        K.stone(g, tuple(p + Vector((0, .016, 0))), (.022, .02, .022), rng,
                ('#3c3f46', '#4a4e57', '#5a606b', '#6c737f'), floor=-1)


def wrack(g, points, height, rng):
    """Flotsam along the tide line: weed strands and grit."""
    for i, (x, z) in enumerate(points):
        y = height(x, z)
        a = rng.uniform(0, tau)
        if i % 3:
            K.stone(g, (x, y + .006, z), (.035 + .02 * rng.random(), .025, .032), rng,
                    ('#8d7a62', '#a8937a', '#c4b097', '#ded0b8'), floor=-.5)
            continue
        for k in range(3):
            d = Vector((cos(a + k * 1.9), 0, sin(a + k * 1.9)))
            s = Vector((-d.z, 0, d.x))
            base = Vector((x, y, z))
            mid = base + d * .09 + s * .025
            tip = base + d * .2 - s * .01
            verts = [tuple(base + Vector((0, -.006, 0))), tuple(mid + s * .022 + Vector((0, .006, 0))),
                     tuple(tip + Vector((0, height(tip.x, tip.z) - y + .002, 0))), tuple(mid - s * .022 + Vector((0, .006, 0))),
                     tuple(mid + Vector((0, .024 + .002 * k, 0)))]
            g.add(verts, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (0, 3, 2, 1)],
                  ('#4f6b2f', '#63793a', '#7a6a2c')[(i + k) % 3])


def glint(g, x, z, length, turn):
    d = Vector((cos(turn), 0, sin(turn))) * length
    s = Vector((-d.z, 0, d.x)).normalized() * .022
    c = Vector((x, SEA + .019, z))
    verts = [tuple(c - d), tuple(c + s), tuple(c + d), tuple(c - s), (x, SEA - .03, z)]
    g.add(verts, [(0, 1, 2, 3), (1, 0, 4), (2, 1, 4), (3, 2, 4), (0, 3, 4)], '#d8fbf2')


def urchin(g, x, y, z, r, rng):
    c = Vector((x, y + r * .5, z))
    K.stone(g, tuple(c), (r, r * .72, r), rng, ('#2c1f3f', '#3a2a54', '#4b3870', '#5d4789'), floor=-.6)
    for i in range(14):
        a, b = i * 2.39996, .15 + 1.25 * (i + .5) / 14
        d = Vector((cos(a) * sin(b), cos(b), sin(a) * sin(b)))
        side = d.orthogonal().normalized() * r * .13
        other = d.cross(side).normalized() * r * .13
        ring = [c + d * r * .4 + side, c + d * r * .4 - side * .5 + other, c + d * r * .4 - side * .5 - other]
        g.add([tuple(p) for p in ring] + [tuple(c + d * r * 1.75)], [(0, 1, 3), (1, 2, 3), (2, 0, 3), (0, 2, 1)],
              '#6a4f9c')


def amphora(g, x, y, z, turn, scale=1.0):
    """A sunken clay jar, tipped and half buried."""
    d = Vector((cos(turn), .2, sin(turn))).normalized()
    a = Vector((x, y + .08 * scale, z))
    s = K.Surf()
    K.tube(s, [a + d * t * scale for t in (-.02, .08, .24, .4, .47, .56, .6)],
           [r * scale for r in (.05, .13, .175, .12, .06, .06, .085)], 9, cap=True)
    s.write(g, lambda c, n: '#8d4f36' if int((c - a).dot(d) / scale * 16) == 5 else
            '#cc7f52' if n.y > .5 else '#a96040')
