"""Walkways and the landing pad (MIT).

The flagstone path and the sidewalk are swept along a straight run or a 3 m
bend, so both pieces of a pair share one cross section and their joints meet.
"""
from math import cos, pi, sin, tau
from mathutils import Vector
import land_kit as K
from solids import box, extrude, lathe

EARTH = ('#80664a', '#8f7453', '#9d825f')
FLAG = ('#b2a996', '#a2998a', '#bfb59f', '#aaa08c')
EDGING = ('#8c857a', '#7c766d', '#999184')
PAVER = ('#b4b0a5', '#a6a298', '#bebaae', '#ada79a')


def walk_collider(g, center, size):
    g.colliders.append(dict(type='box', center=list(center), size=list(size)))


def bed(g, path, height, paint, shapes=(), size=.5):
    """The ground course of a walk: a top sheet, closed sides and ends."""
    K.carpet(g, K.band(path, -1, 1, 0, path.length, size), list(shapes), lambda x, z: height, paint)
    n = path.steps(0, path.length, size)
    s = K.Surf()
    for side in (-1, 1):
        line = [path.pt(side * .99, .008 + (path.length - .016) * i / n) for i in range(n + 1)]
        for p, q in zip(line, line[1:]):
            mid = path.pt(0, path.length / 2)
            out = ((p[0] + q[0]) / 2 - mid[0], 0, (p[1] + q[1]) / 2 - mid[1])
            if path.curved:
                out = (side * (p[0] - path.cx), 0, side * (p[1] - path.cz))
            else:
                out = (side, 0, 0)
            s.quad((p[0], 0, p[1]), (q[0], 0, q[1]), (q[0], height, q[1]), (p[0], height, p[1]), out)
    for end, sign in ((0, -1), (path.length, 1)):
        a, b = path.pt(-.99, end - sign * .008), path.pt(.99, end - sign * .008)
        t = Vector(path.pt(0, end)) - Vector(path.pt(0, end - sign * .05))
        s.quad((a[0], 0, a[1]), (b[0], 0, b[1]), (b[0], height, b[1]), (a[0], height, a[1]), (t.x, 0, t.y))
    s.write(g, lambda c, n: '#5d4a39' if paint in EARTH else '#8a857b')


def clip_half(polygon, point, normal):
    """Keep the part of a convex polygon behind the line through ``point``."""
    result = []
    for p, q in zip(polygon, polygon[1:] + polygon[:1]):
        a = (p[0] - point[0]) * normal[0] + (p[1] - point[1]) * normal[1]
        b = (q[0] - point[0]) * normal[0] + (q[1] - point[1]) * normal[1]
        if a <= 0:
            result.append(p)
        if a * b < 0:
            f = a / (a - b)
            result.append((p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f))
    return result


def cells(seeds, u0, u1, s0, s1):
    """Voronoi cells of the seeds inside a rectangle (the irregular flags)."""
    for i, a in enumerate(seeds):
        polygon = [(u0, s0), (u1, s0), (u1, s1), (u0, s1)]
        for j, b in enumerate(seeds):
            if i != j and polygon:
                middle = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                polygon = clip_half(polygon, middle, (b[0] - a[0], b[1] - a[1]))
        yield a, polygon


def tidy(polygon, least=.09):
    """Drop corners closer than ``least`` to their predecessor."""
    result = []
    for p in polygon:
        if not result or (Vector(p) - Vector(result[-1])).length > least:
            result.append(p)
    if len(result) > 3 and (Vector(result[0]) - Vector(result[-1])).length <= least:
        result.pop()
    return result


def flagstone_path(g, rng, path, count):
    length = path.length
    bare = [(K.lump(*path.pt(rng.uniform(-.6, .6), length * (i + .5) / 6), .3, .24, i), EARTH[(i % 2) * 2])
            for i in range(6)]
    bed(g, path, .128, EARTH[1], bare)
    step = length / count
    seeds = []
    for j in range(count):
        wide = j % 2
        for u in ((-.45, .42) if wide else (-.52, .02, .55)):
            seeds.append((u + rng.uniform(-.11, .11), step * (j + .5) + rng.uniform(-.13, .13)))
    for i, (seed, polygon) in enumerate(cells(seeds, -.8, .8, 0, length)):
        polygon = tidy(polygon)
        if len(polygon) < 3:
            continue
        shrunk = K.inset_polygon(polygon, .022)
        outline = [path.pt(u, s) for u, s in shrunk]
        K.slab(g, outline, .08, .183 - rng.random() * .018, FLAG[rng.randrange(4)], bevel=.024,
               side=EDGING[0])
    # Edging stones hold the sides; their joints are staggered left and right.
    for side in (-1, 1):
        lengths = [.0]
        while lengths[-1] < length - .55:
            lengths.append(lengths[-1] + rng.uniform(.32, .52))
        lengths.append(length)
        for i, (a, b) in enumerate(zip(lengths, lengths[1:])):
            outline = K.band(path, side * .83, side * 1.0, a + (.014 if i else 0),
                             b - (.014 if i < len(lengths) - 2 else 0), 1.0)
            K.slab(g, outline, .08, .168 + rng.random() * .012, EDGING[i % 3], bevel=.022)
    for k in range(9):
        s = length * (k + .5) / 9 + rng.uniform(-.12, .12)
        u = rng.choice((-.81, .81, -.81, .81, rng.uniform(-.3, .3)))
        x, z = path.pt(u, max(.15, min(length - .15, s)))
        K.tuft(g, x, .135, z, .062, rng, blades=5, spread=.085)


def path_straight(g, rng):
    flagstone_path(g, rng, K.Straight(-2, 2), 7)
    walk_collider(g, (0, .0915, 0), (2.0, .183, 4.0))


def path_curve(g, rng):
    flagstone_path(g, rng, K.Arc(-3, -1.5, 3), 8)
    walk_collider(g, (-1.0, .0915, .5), (4.0, .183, 4.0))


def pavement(g, rng, path):
    length = path.length
    unit = length / 8
    # Drainage channel between kerb and slabs, with two cast grates.
    channel = [(K.band(path, -.77, -.6, 0, length, .5), '#6a6e70')]
    for centre in (length * .22, length * .72):
        channel.append((K.band(path, -.755, -.615, centre - .24, centre + .24, .5), '#4c565d'))
        for i in range(5):
            a = centre - .2 + i * .09
            channel.append((K.band(path, -.735, -.635, a, a + .04, .5), '#20272d'))
    bed(g, path, .15, '#7d796f', channel)
    joints = [0] + [unit * (i + .5) for i in range(8)] + [length]
    for i, (a, b) in enumerate(zip(joints, joints[1:])):
        outline = K.band(path, -1.0, -.775, a + (.01 if i else 0), b - (.01 if i < len(joints) - 2 else 0), 1.0)
        K.slab(g, outline, .1, .18, ('#cfc9ba', '#c3bdae')[i % 2], bevel=.024, side='#b9b3a5')
    columns = ((-.59, -.06), (-.06, .47), (.47, 1.0))
    for k, (u0, u1) in enumerate(columns):
        cuts = [0] + [unit * (i + (1 if k != 1 else .5)) for i in range(8 if k == 1 else 7)] + [length]
        for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
            left = u0 + .006
            right = u1 - (.006 if k < 2 else 0)
            outline = K.band(path, left, right, a + (.006 if i else 0), b - (.006 if i < len(cuts) - 2 else 0), 1.2)
            if k == 1 and i == 5:
                service_cover(g, path, (u0 + u1) / 2, (a + b) / 2, outline)
                continue
            K.slab(g, outline, .1, .178 - rng.random() * .006, PAVER[rng.randrange(4)], bevel=.014,
                   side='#98938a')


def service_cover(g, path, u, s, outline):
    K.slab(g, outline, .1, .172, '#596167', bevel=.01)
    x, z = path.pt(u, s)
    for radius, y, paint in ((.17, .176, '#7b848a'), (.12, .178, '#5e676d')):
        K.slab(g, K.circle(x, z, radius, sides=12), .16, y, paint, bevel=.004)
    for d in (-.05, .05):
        box((x + d, .179, z), (.035, .004, .15), '#343d43').into(g)


def sidewalk(g, rng):
    pavement(g, rng, K.Straight(-2, 2))
    walk_collider(g, (0, .09, 0), (2.0, .18, 4.0))


def sidewalk_corner(g, rng):
    pavement(g, rng, K.Arc(-3, -1.5, 3))
    walk_collider(g, (-1.0, .09, .5), (4.0, .18, 4.0))


# -- landing pad ------------------------------------------------------------------

DECK, DECK_DARK = '#4b5c6e', '#43525f'
STEEL, STEEL_DARK = '#9aaab3', '#56666f'
HAZARD, INK, WHITE = '#e8b843', '#27343b', '#eef0e8'


def corner(i, radius):
    a = tau * i / 12
    return (radius * cos(a), radius * sin(a))


def stair_frame(side):
    """Stairs sit in the middle of one edge: returns (u across, r out) -> (x, z)."""
    a = tau * (side + .5) / 12
    return lambda u, r: (r * cos(a) - u * sin(a), r * sin(a) + u * cos(a))


def landing_pad(g, rng):
    stairs = (2, 8)
    reach = 5 * cos(pi / 12)
    half = 5 * sin(pi / 12)
    deck = []
    base = []
    for i in range(12):
        deck.append(corner(i, 4.82))
        base.append(corner(i, 4.86))
        if i in stairs:
            at = stair_frame(i)
            edge = 4.82 * cos(pi / 12)
            deck += [at(-.68, edge), at(-.68, 4.05), at(.68, 4.05), at(.68, edge)]
            base += [at(-.68, 4.86 * cos(pi / 12)), at(-.68, 4.05), at(.68, 4.05), at(.68, 4.86 * cos(pi / 12))]
    extrude(base, 0, .19, '#77756f', axis='Y').into(g)

    def ring(r0, r1, paint, steps=48):
        angles = [tau * i / steps for i in range(steps)]
        outer = [(r1 * cos(a), r1 * sin(a)) for a in angles]
        inner = [(r0 * cos(a), r0 * sin(a)) for a in angles]
        return [(outer + [outer[0], inner[0]] + inner[::-1], paint)]
    shapes = [(K.circle(0, 0, 4.3, sides=24), DECK_DARK), (K.circle(0, 0, 4.18, sides=24), DECK)]
    shapes += [(K.circle(0, 0, 3.22, sides=40), HAZARD), (K.circle(0, 0, 2.98, sides=40), DECK_DARK),
               (K.circle(0, 0, 2.84, sides=40), WHITE), (K.circle(0, 0, 2.76, sides=40), DECK)]
    for i in range(6):
        a = tau * (i + .25) / 6
        u, v = Vector((cos(a), sin(a))), Vector((-sin(a), cos(a)))
        shapes.append(([tuple(u * r + v * s) for r, s in ((3.24, -.012), (4.16, -.012), (4.16, .012),
                                                            (3.24, .012))], INK))
    # The H: two uprights and the bar, with a dark keyline around it.
    letter = [(-1.25, -1.5), (-.72, -1.5), (-.72, -.27), (.72, -.27), (.72, -1.5), (1.25, -1.5), (1.25, 1.5),
              (.72, 1.5), (.72, .27), (-.72, .27), (-.72, 1.5), (-1.25, 1.5)]
    keyline = [(-1.34, -1.59), (-.63, -1.59), (-.63, -.36), (.63, -.36), (.63, -1.59), (1.34, -1.59),
               (1.34, 1.59), (.63, 1.59), (.63, .36), (-.63, .36), (-.63, 1.59), (-1.34, 1.59)]
    shapes += [(keyline, INK), (letter, WHITE)]
    for sign in (-1, 1):
        for k in range(2):
            z = sign * (2.05 + k * .3)
            shapes.append(([(-.4, z), (0, z - sign * .2), (.4, z), (.4, z + sign * .13), (0, z - sign * .07),
                            (-.4, z + sign * .13)], HAZARD))
    K.carpet(g, deck, shapes, lambda x, z: .25, DECK)
    # Steel kerb: twelve edge beams with black and yellow faces.
    for i in range(12):
        a, b = Vector(corner(i, 1)), Vector(corner(i + 1, 1))
        spans = [(0, 1)]
        if i in stairs:
            gap = .7 / (2 * half)
            spans = [(0, .5 - gap), (.5 + gap, 1)]
        for t0, t1 in spans:
            outline = [tuple(a.lerp(b, t0) * 5.0), tuple(a.lerp(b, t1) * 5.0), tuple(a.lerp(b, t1) * 4.78),
                       tuple(a.lerp(b, t0) * 4.78)]
            K.slab(g, outline, .08, .285, STEEL, bevel=.04, side=STEEL_DARK)
            count = max(2, round((t1 - t0) * 2 * half / .42))
            out = (a + b).normalized()
            for k in range(0, count, 2):
                s0, s1 = t0 + (t1 - t0) * (k + .15) / count, t0 + (t1 - t0) * (k + 1.0) / count
                p, q = a.lerp(b, s0) * 5.0, a.lerp(b, s1) * 5.0
                # Raised marking plates, a few millimetres proud of the beam.
                pts = [(p.x, .1, p.y), (q.x, .1, q.y), (q.x, .22, q.y), (p.x, .22, p.y)]
                pts = [(x - out.x * .012, y, z - out.y * .012) for x, y, z in pts] + \
                    [(x + out.x * .004, y, z + out.y * .004) for x, y, z in pts]
                g.add(pts, [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], HAZARD)
    for side in stairs:
        at = stair_frame(side)
        for r0, r1, y in ((4.03, 4.48, .17), (4.47, reach + .02, .085)):
            K.slab(g, [at(-.69, r0), at(.69, r0), at(.69, r1), at(-.69, r1)], 0, y, '#8b959b', bevel=.012,
                   side=STEEL_DARK)
            K.slab(g, [at(-.66, r1 - .09), at(.66, r1 - .09), at(.66, r1 - .02), at(-.66, r1 - .02)], y - .02,
                   y + .006, HAZARD, bevel=.004)
        for u in (-.73, .73):
            K.slab(g, [at(u - .06, 4.0), at(u + .06, 4.0), at(u + .06, 4.82), at(u - .06, 4.82)], .1, .29, STEEL,
                   bevel=.02, side=STEEL_DARK)
    for i in range(12):
        x, z = corner(i + .5, 4.52) if i not in stairs else corner(i + .08, 4.55)
        lathe([(.17, 0), (.17, .045), (.115, .07)], 8, STEEL_DARK, center=(x, .245, z)).into(g)
        lathe([(.1, 0), (.08, .045), (0, .058)], 8, '#54dbe0', center=(x, .307, z), material=3).into(g)
    walk_collider(g, (0, .1825, 0), (10.0, .365, 10.0))


DESIGNS = {'path': path_straight, 'path-curve': path_curve, 'sidewalk': sidewalk,
           'sidewalk-corner': sidewalk_corner, 'landing-pad': landing_pad}
