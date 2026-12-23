"""Planets, the moon and asteroids (MIT).

A geodesic sphere is cut along the contours of scalar fields (coast lines, ice
edges, crater rims, plate borders), so every colour border is a clean line and
never a saw tooth. Fields take unit directions (N x 3) and return N values,
positive inside. Everything is deterministic.
"""
from math import cos, sin, pi, tau, radians
from random import Random
import numpy as np
from mathutils import Vector, noise
from geometry import Mesh
from sculpt import split
from solids import Solid, extrude, tone

RADIUS = 2.0


# -- sphere and cutting -------------------------------------------------------

def geosphere(frequency):
    """Unit sphere with 20 * frequency**2 even triangles."""
    golden = (1 + 5 ** .5) / 2
    corners = [Vector(v).normalized() for v in (
        (-1, golden, 0), (1, golden, 0), (-1, -golden, 0), (1, -golden, 0),
        (0, -1, golden), (0, 1, golden), (0, -1, -golden), (0, 1, -golden),
        (golden, 0, -1), (golden, 0, 1), (-golden, 0, -1), (-golden, 0, 1))]
    sides = ((0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
             (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5),
             (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1))
    index, verts, faces = {}, [], []

    def vertex(a, b, c, i, j):
        p = (a * (frequency - i - j) + b * i + c * j).normalized()
        key = tuple(round(x, 5) for x in p)
        if key not in index:
            index[key] = len(verts)
            verts.append(p)
        return index[key]
    for a, b, c in ([corners[i] for i in side] for side in sides):
        for i in range(frequency):
            for j in range(frequency - i):
                faces.append((vertex(a, b, c, i, j), vertex(a, b, c, i + 1, j), vertex(a, b, c, i, j + 1)))
                if i + j < frequency - 1:
                    faces.append((vertex(a, b, c, i + 1, j), vertex(a, b, c, i + 1, j + 1), vertex(a, b, c, i, j + 1)))
    return Solid(verts, faces, 'stone')


def unit(points):
    return points / np.linalg.norm(points, axis=1, keepdims=True)


def cut(ball, field, level=0.0):
    """Insert the contour ``field == level`` and keep every vertex on the sphere."""
    result = split(ball, lambda p: field(unit(p)) - level)
    result.verts = [Vector(v).normalized() for v in result.verts]
    return result


def values(ball, field, faces=False):
    points = [ball.center(i) for i in range(len(ball.faces))] if faces else ball.verts
    return field(unit(np.array([tuple(p) for p in points])))


def fbm(frequency, seed, octaves=3, stretch=(1, 1, 1)):
    """Smooth fractal noise field, roughly -1 .. 1."""
    offset = Vector((seed * 7.31, seed * -3.17, seed * 5.71))

    def field(points):
        return np.array([noise.fractal(Vector([q[i] * stretch[i] * frequency for i in range(3)]) + offset,
                                       1.0, 2.0, octaves) for q in points])
    return field


def ramp(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def inflate(ball, heights, radius=RADIUS):
    ball.verts = [v * float(radius * h) for v, h in zip(ball.verts, heights)]
    return ball


def direction(lon, lat):
    """Longitude 0 faces +Z, north is +Y, east turns towards +X."""
    a, b = radians(lon), radians(lat)
    return np.array((cos(b) * sin(a), sin(b), cos(b) * cos(a)))


def lonlat(points):
    return np.degrees(np.arctan2(points[:, 0], points[:, 2])), np.degrees(np.arcsin(np.clip(points[:, 1], -1, 1)))


def segment_distance(points, path):
    """Chord distance to a polyline of unit vectors."""
    best = np.full(len(points), 9.0)
    for a, b in zip(path, path[1:]):
        ab = b - a
        t = np.clip(((points - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
        best = np.minimum(best, np.linalg.norm(points - (a + t[:, None] * ab), axis=1))
    return best


def arc(*places):
    """Polyline through (lon, lat) places, subdivided to follow the sphere."""
    path = []
    for (lon, lat), (lon2, lat2) in zip(places, places[1:]):
        steps = max(1, int(max(abs(lon2 - lon), abs(lat2 - lat)) // 8))
        path += [direction(lon + (lon2 - lon) * i / steps, lat + (lat2 - lat) * i / steps) for i in range(steps)]
    return path + [direction(*places[-1])]


def region(outline):
    """Signed distance field of a (lon, lat) polygon on the sphere, positive inside."""
    path = arc(*outline, outline[0])
    xs, ys = np.array([p[0] for p in outline], float), np.array([p[1] for p in outline], float)

    def inside(lon, lat):
        result = np.zeros(len(lon), bool)
        for i in range(len(xs)):
            x1, y1, x2, y2 = xs[i - 1], ys[i - 1], xs[i], ys[i]
            crosses = (y1 > lat) != (y2 > lat)
            with np.errstate(divide='ignore', invalid='ignore'):
                result ^= crosses & (lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1)
        return result

    def field(points):
        lon, lat = lonlat(points)
        within = inside(lon, lat) | inside(lon + 360, lat) | inside(lon - 360, lat)
        return segment_distance(points, path) * np.where(within, 1, -1)
    return field


def patch(lon, lat, wide, high):
    """Soft elliptic patch; sizes in degrees."""
    c = direction(lon, lat)
    east = direction(lon + 90, 0)
    north = np.cross(c, east) * -1
    return lambda p: (1 - np.sqrt((p @ east / radians(wide)) ** 2 + (p @ north / radians(high)) ** 2
                                  + np.where(p @ c < 0, 99, 0))) * radians(min(wide, high))


def highest(*fields):
    return lambda p: np.max([f(p) for f in fields], axis=0)


def lowest(*fields):
    return lambda p: np.min([f(p) for f in fields], axis=0)


# -- earth ---------------------------------------------------------------------

CONTINENTS = [
    # North and Central America
    [(-168, 66), (-156, 71), (-140, 70), (-125, 70), (-110, 68), (-95, 68), (-93, 60), (-86, 56), (-80, 52), (-78, 61),
     (-70, 61), (-65, 58), (-56, 53), (-60, 47), (-66, 44), (-71, 41), (-76, 36), (-81, 31), (-80, 26), (-84, 30),
     (-91, 30), (-97, 27), (-97, 20), (-91, 18), (-87, 21), (-87, 15), (-83, 11), (-77, 8), (-81, 7), (-87, 12),
     (-95, 15), (-105, 20), (-112, 28), (-118, 34), (-124, 40), (-124, 48), (-131, 55), (-140, 60), (-150, 60),
     (-160, 56), (-162, 60), (-165, 63)],
    # Greenland
    [(-45, 60), (-53, 66), (-57, 75), (-70, 78), (-60, 82), (-32, 83.5), (-18, 79), (-22, 71), (-36, 66)],
    # South America
    [(-78, 8), (-72, 12), (-62, 10.5), (-52, 5), (-49, 0), (-44, -2.5), (-35, -6), (-37, -12), (-39, -18), (-42, -23),
     (-48, -27), (-53, -34), (-58, -38), (-63, -41), (-66, -47), (-68, -55), (-74, -52), (-75, -45), (-73, -37),
     (-71, -30), (-70, -18), (-76, -14), (-81, -6), (-80, 0), (-77, 4)],
    # Africa
    [(-6, 35.5), (10, 37), (11, 33), (20, 31), (32, 31), (35, 26), (38, 19), (43, 12), (51, 11.5), (46, 3), (41, -2),
     (39, -7), (40, -15), (35, -21), (32, -28), (27, -33.5), (19, -34.5), (15, -27), (12, -17), (13, -8), (9, 0),
     (9, 4.5), (3, 6.5), (-8, 4.5), (-13, 9), (-17, 15), (-16, 22), (-10, 30)],
    # Eurasia with Arabia and India
    [(-9, 37), (-9, 43.5), (-1.5, 44), (-3, 48), (3, 51.5), (9, 54.5), (19, 54.5), (24, 58), (30, 60), (33, 66), (44, 67),
     (60, 69), (70, 73), (82, 74), (104, 77.5), (113, 74), (140, 73), (160, 70), (180, 69), (189, 66), (180, 62.5),
     (168, 60), (163, 57), (157, 51.5), (155, 58), (148, 59.5), (138, 55), (141, 51), (139, 46), (131, 42), (129, 36),
     (126, 34.5), (124, 39.5), (119, 38), (121, 34), (122, 30), (117, 23.5), (109, 20.5), (109, 12), (105, 9),
     (101, 13), (103, 1.5), (98, 9), (96, 16.5), (91, 22.5), (86, 20.5), (80, 14), (78, 8), (73, 17), (70, 22), (64, 25.5),
     (57, 26.5), (50, 30), (51, 25), (57, 25), (59, 21), (54, 16.5), (44, 13), (39, 21), (35, 28), (35, 36), (27, 37),
     (26, 40.5), (23, 37), (19.5, 41), (14, 45), (17.5, 40), (16, 38), (11, 42.5), (4, 43.5), (0, 39), (-5, 36)],
    # Scandinavia
    [(6, 58), (5, 62), (13, 67), (22, 71), (31, 70), (38, 66), (30, 62), (22, 61), (18, 61), (17, 57), (12, 56)],
    # Great Britain, Japan, Madagascar
    [(-6, 50), (2, 51.5), (-1, 56), (-4, 59), (-7, 56)],
    [(130, 31.5), (137, 34), (142, 36), (143, 41), (146, 44), (141, 46), (138, 38), (131, 35)],
    [(43, -24), (47, -26), (51, -15), (48, -12), (43, -17)],
    # Sumatra, Borneo, Sulawesi, New Guinea, Philippines
    [(95, 6), (104, -1), (107, -7), (101, -5), (96, 1)],
    [(108, 1), (113, 4), (118, 7), (119, 1), (115, -5), (109, -3)],
    [(130, -1), (138, -1), (147, -5), (152, -11), (143, -9.5), (136, -7)],
    [(119, 18), (123, 19), (127, 8), (122, 6)],
    # Australia, New Zealand
    [(114, -21), (113, -26), (115, -35), (124, -33), (131, -31.5), (138, -35), (146, -39.5), (150.5, -37), (154, -28),
     (146, -19), (142, -10.5), (140, -17.5), (136, -11.5), (130, -12), (122, -18)],
    [(172, -34), (179, -38), (174, -43), (169, -47.5), (166, -46), (171, -40)],
]
RANGES = [
    arc((-150, 63), (-128, 56), (-115, 47), (-107, 37), (-104, 25)),
    arc((-77, 5), (-78, -6), (-70, -17), (-69, -30), (-72, -47)),
    arc((68, 38), (80, 33), (95, 29.5), (102, 30)), arc((75, 42), (92, 48), (108, 52)),
    arc((6, 45.5), (15, 47)), arc((42, 42), (55, 34)), arc((9, 61), (18, 68)), arc((60, 52), (61, 66)),
    arc((37, 13), (37, -4)), arc((-6, 32), (6, 35)), arc((148, -23), (149, -36)), arc((135, 66), (150, 63)),
]


def earth():
    coast = highest(*[region(outline) for outline in CONTINENTS])
    wobble = fbm(5.5, 3, 2)
    land = lambda p: coast(p) + .010 * wobble(p) + .006
    polar = fbm(3.1, 9, 2)
    ice = highest(lambda p: p[:, 1] - .965 + .025 * polar(p), lambda p: -p[:, 1] - .925 + .035 * polar(p),
                  lambda p: region(CONTINENTS[1])(p) - .035)
    dry = lowest(land, highest(patch(8, 23, 25, 9), patch(24, 24, 13, 8), patch(47, 24, 11, 8), patch(62, 38, 13, 7),
                               patch(100, 42, 14, 5), patch(133, -25, 14, 7), patch(-111, 34, 7, 6), patch(20, -25, 6, 5)))
    lush = lowest(land, highest(patch(-62, -4, 14, 10), patch(20, 1, 13, 7), patch(103, 17, 12, 10), patch(114, 0, 9, 7),
                                patch(140, -5, 12, 6), patch(95, 61, 58, 6), patch(-100, 55, 32, 5)))
    peaks = lowest(land, lambda p: .062 - np.min([segment_distance(p, r) for r in RANGES], axis=0))

    ball = geosphere(11)
    for field, level in ((land, 0), (land, -.085), (ice, 0), (peaks, 0), (dry, 0), (lush, 0)):
        ball = cut(ball, field, level)
    rock, frost, height_land = values(ball, peaks), values(ball, ice), values(ball, land)
    height = (1 + .016 * ramp(height_land, 0, .045) + .040 * ramp(rock, 0, .06)
              + .014 * ramp(frost, -.004, .05))
    at = {name: values(ball, field, True) for name, field in
          dict(land=land, ice=ice, dry=dry, lush=lush, peaks=peaks).items()}
    for i in range(len(ball.faces)):
        lat = abs(ball.center(i).y)
        if at['ice'][i] > 0:
            paint = '#f1fafc'
        elif at['land'][i] <= 0:
            paint = '#3fb3c4' if at['land'][i] > -.085 else '#1f6fae'
            if at['land'][i] < -.35:
                paint = '#1b63a2'
        elif at['peaks'][i] > .046:
            paint = '#e9ecea'
        elif at['peaks'][i] > 0:
            paint = '#97836a'
        elif at['dry'][i] > 0:
            paint = '#e6c07a'
        elif at['lush'][i] > 0:
            paint = '#3c7f49' if lat < .5 else '#4c7f62'
        else:
            paint = '#7fb352' if lat < .78 else '#8fae78'
        ball.tags[i] = (paint, 0)
    inflate(ball, height)
    ball.jitter(.028)

    # Puffy cloud banks drawn out along the trade winds, a real layer above the ground.
    banks = [cloud(lon, lat, size, stretch, k) for k, (lon, lat, size, stretch) in enumerate((
        (-32, 34, 9, 1.9), (-20, -12, 8, 2.2), (28, -17, 6.5, 1.8), (52, 3, 8, 2.1), (72, -26, 10, 1.7), (12, 58, 7, 1.7),
        (88, 47, 7, 2.0), (-62, 18, 7, 1.9), (-88, -28, 10, 1.8), (128, 20, 8, 2.0), (158, -4, 9, 2.1), (-128, 12, 9, 2.0),
        (-150, 46, 9, 1.8), (172, 38, 8, 1.7), (-28, -48, 10, 2.0), (100, -52, 11, 1.9)))]
    return [ball, *banks]


def cloud(lon, lat, size, stretch, seed):
    """Closed pillow with a lobed outline; ``size`` is the half height in degrees."""
    rng = Random(seed + 100)
    centre = Vector(direction(lon, lat))
    east = Vector((0, 1, 0)).cross(centre).normalized()
    north = centre.cross(east)
    sides, lobes, phase = 12, rng.choice((3, 4, 5)), rng.uniform(0, tau)
    r = radians(size)
    outline = []
    for i in range(sides):
        a = tau * i / sides
        swell = 1 + .20 * cos(lobes * a + phase) + rng.uniform(-.05, .05)
        outline.append((cos(a) * stretch * swell, sin(a) * swell))
    rings = ((.86, 1.026), (1.0, 1.038), (.88, 1.056), (.50, 1.070))
    verts = [(centre + (east * x + north * y) * r * s).normalized() * RADIUS * h
             for s, h in rings for x, y in outline]
    verts.append(centre * RADIUS * 1.074)
    faces, tags = [tuple(reversed(range(sides)))], [('#b9cbd8', 0)]
    for k in range(len(rings) - 1):
        for i in range(sides):
            a, b = k * sides + i, k * sides + (i + 1) % sides
            faces.append((a, b, b + sides, a + sides))
            tags.append((('#d5e1e9', '#f3f7f9', '#ffffff')[k], 0))
    last = (len(rings) - 1) * sides
    faces += [(last + i, last + (i + 1) % sides, len(verts) - 1) for i in range(sides)]
    tags += [('#ffffff', 0)] * sides
    bank = Solid(verts, faces, '#ffffff')
    bank.tags = tags
    return bank.recalc()


# -- craters and plates ----------------------------------------------------------

def scatter(count, rng, sizes, gap=1.05):
    """Random discs (direction, angular radius) that do not overlap."""
    discs = []
    for size in sizes:
        for _ in range(400):
            c = np.array([rng.gauss(0, 1) for _ in range(3)])
            c /= np.linalg.norm(c)
            if all(np.linalg.norm(c - d) > (size + r) * gap for d, r in discs):
                discs.append((c, size))
                break
        if len(discs) == count:
            break
    return discs


def crater_profile(points, discs, depth=.30, rim=.10):
    """Height offset: bowl, raised rim and a short outer slope."""
    total = np.zeros(len(points))
    for c, r in discs:
        t = np.linalg.norm(points - c, axis=1) / r
        bowl = -depth * r * (1 - ramp(t, .45, 1.0)) + rim * r * ramp(t, .55, 1.0) * (1 - ramp(t, 1.0, 1.5))
        total += np.where(t < 1.5, bowl, 0)
    return total


def disc_field(discs, scale=1.0):
    return lambda p: np.max([r * scale - np.linalg.norm(p - c, axis=1) for c, r in discs], axis=0)


def moon():
    rng = Random(11)
    big = scatter(27, rng, (.46, .34, .27, .23, .21, .18, .17, .15, .14, .14, .13, .12, .12, .11, .11, .11, .10, .10,
                            .10, .10, .09, .09, .09, .09, .09, .09, .09), 1.28)
    sea = fbm(1.25, 4, 2)
    maria = lambda p: sea(p) - .20
    ball = cut(geosphere(12), maria)
    rims = lambda p: np.max([(r - np.linalg.norm(p - c, axis=1)) / r for c, r in big], axis=0)
    for level in (-.20, 0, .40):
        ball = cut(ball, rims, level)
    roll = fbm(2.2, 21, 3)
    height = 1 + .010 * values(ball, roll) - .014 * ramp(values(ball, maria), 0, .15)
    height = height + crater_profile(np.array([tuple(v) for v in ball.verts]), big)
    dark, hole = values(ball, maria, True), values(ball, rims, True)
    tint = values(ball, roll, True)
    for i in range(len(ball.faces)):
        if hole[i] > .40:
            paint = '#7d808a' if dark[i] <= 0 else '#666a78'
        elif hole[i] > 0:
            paint = '#a3a5ab'
        elif hole[i] > -.20:
            paint = '#d6d6d1' if dark[i] <= 0 else '#b9bbc0'
        elif dark[i] > 0:
            paint = '#868996'
        else:
            paint = '#c3c4c3' if tint[i] > -.05 else '#b4b6b9'
        ball.tags[i] = (paint, 0)
    inflate(ball, height)
    return [ball.jitter(.03)]


def desert():
    """Terraced mesas, one great canyon, a few craters and a small polar cap."""
    rng = Random(5)
    relief = fbm(1.55, 14, 3, (1, 1.7, 1))
    canyon = arc((-16, -46), (-4, -30), (14, -20), (20, -2), (38, 8), (44, 26), (62, 36))
    side = arc((20, -2), (4, 10), (-2, 24))
    fork = arc((38, 8), (56, 4), (70, -8))
    fray = fbm(6, 2, 2)
    rift = lambda p: (.070 - np.minimum(segment_distance(p, canyon), np.minimum(
        segment_distance(p, side), segment_distance(p, fork)) + .022) + .024 * fray(p))
    craters = scatter(14, rng, (.19, .15, .13, .12, .11, .11, .10, .10, .09, .09, .09, .09, .08, .08), 2.0)
    craters = [(c, r) for c, r in craters if rift(c[None])[0] < -r - .05]
    cap = lambda p: np.abs(p[:, 1]) - .95 + .03 * fray(p)
    levels = (-.38, -.08, .24)
    ball = geosphere(12)
    for level in levels:
        ball = cut(ball, relief, level)
    for field, level in ((rift, 0), (rift, .042), (disc_field(craters), 0), (cap, 0)):
        ball = cut(ball, field, level)
    h, gorge, frost = values(ball, relief), values(ball, rift), values(ball, cap)
    height = 1 + sum(.011 * ramp(h, level - .005, level + .085) for level in levels)
    height = height - .050 * ramp(gorge, 0, .045) + .012 * ramp(frost, 0, .03)
    height = height + crater_profile(np.array([tuple(v) for v in ball.verts]), craters, .22, .10)
    h, gorge, frost = values(ball, relief, True), values(ball, rift, True), values(ball, cap, True)
    pit = values(ball, disc_field(craters), True)
    for i in range(len(ball.faces)):
        paint = ('#b4583a', '#cf7a48', '#e2a05e', '#efc486')[sum(h[i] > level for level in levels)]
        if pit[i] > 0:
            paint = '#a8553c'
        if gorge[i] > 0:
            paint = '#8a3a30' if gorge[i] > .042 else '#a94b36'
        if frost[i] > 0:
            paint = '#fbf1e2'
        ball.tags[i] = (paint, 0)
    inflate(ball, height)
    return [ball.jitter(.03)]


def plates(count, seed):
    """Relaxed cell centres and, per cell, a field that is positive inside it."""
    rng = Random(seed)
    centres = np.array([[rng.gauss(0, 1) for _ in range(3)] for _ in range(count)])
    centres = unit(centres)
    samples = unit(np.array([[rng.gauss(0, 1) for _ in range(3)] for _ in range(4000)]))
    for _ in range(3):
        owner = np.argmax(samples @ centres.T, axis=1)
        centres = unit(np.array([samples[owner == k].mean(0) if (owner == k).any() else centres[k]
                                 for k in range(count)]))
    bend = fbm(2.6, seed + 40, 2)
    bend2 = fbm(2.6, seed + 80, 2)

    def distances(p):
        # Bent coordinates give natural, not ruler straight, borders.
        q = unit(p + .13 * np.stack((bend(p), bend2(p), bend(-p)), 1))
        return np.arccos(np.clip(q @ centres.T, -1, 1))

    def cell(k):
        def field(p):
            d = distances(p)
            return np.min(np.delete(d, k, axis=1), axis=1) - d[:, k]
        return field

    def border(p):
        d = np.sort(distances(p), axis=1)
        return d[:, 1] - d[:, 0]
    return [cell(k) for k in range(count)], border, lambda p: np.argmin(distances(p), axis=1)


def cracked(count, seed, widths, frequency=10):
    """Sphere cut into plates; returns (ball, border field, owner function)."""
    cells, border, owner = plates(count, seed)
    ball = geosphere(frequency)
    for field in cells:
        ball = cut(ball, field)
    for width in widths:
        ball = cut(ball, border, width)
    return ball, border, owner


def ice():
    ball, border, owner = cracked(20, 3, (.035, .085))
    ridge = fbm(2.0, 8, 3)
    snow = lambda p: np.abs(p[:, 1]) - .86 + .10 * ridge(p)
    ball = cut(ball, snow)
    gap, cover = values(ball, border), values(ball, snow)
    lift = np.array([.006 * ((k * 7) % 5 - 2) for k in range(20)])
    height = (1 + .012 * values(ball, ridge) + lift[values(ball, owner)] * ramp(gap, .03, .12)
              - .026 * (1 - ramp(gap, .0, .04)) * (1 - ramp(cover, 0, .05)) + .012 * ramp(cover, 0, .06))
    gap, cover, cell = values(ball, border, True), values(ball, snow, True), values(ball, owner, True)
    shades = ('#a9dbe6', '#bfe6ec', '#d2eff2', '#b4e0ea', '#c8ebef')
    for i in range(len(ball.faces)):
        if cover[i] > 0:
            paint = '#f7fcfd'
        elif gap[i] < .035:
            paint = '#1f6f9e'
        elif gap[i] < .085:
            paint = '#6fbcd4'
        else:
            paint = shades[cell[i] % 5]
        ball.tags[i] = (paint, 0)
    inflate(ball, height)
    return [ball.jitter(.02)]


def lava():
    """Dark crust plates drifting on glowing lava; only the cracks emit light."""
    ball, border, owner = cracked(24, 7, (.040, .100))
    rough = fbm(3.2, 6, 3)
    lakes = lambda p: fbm(1.5, 12, 2)(p) - .47
    ball = cut(ball, lakes)
    gap, pool = values(ball, border), values(ball, lakes)
    height = (1 + .032 * ramp(gap, .035, .11) * (1 - ramp(pool, -.05, 0))
              + .020 * values(ball, rough) * ramp(gap, .08, .2) * (1 - ramp(pool, -.08, 0)))
    gap, pool, cell = values(ball, border, True), values(ball, lakes, True), values(ball, owner, True)
    shades = ('#3a3039', '#463840', '#332c37', '#50404a')
    for i in range(len(ball.faces)):
        if gap[i] < .040 or pool[i] > 0:
            ball.tags[i] = ('#ffa62b' if pool[i] > .05 or gap[i] < .012 else '#ff4a0c', 3)
        elif gap[i] < .100 or pool[i] > -.03:
            ball.tags[i] = ('#7c2a22', 0)
        else:
            ball.tags[i] = (shades[cell[i] % 4], 0)
    inflate(ball, height)
    return [ball.jitter(.035, where=lambda c, n: True)]


# -- gas giant -------------------------------------------------------------------

def gas():
    """Bands with gently waving borders, a storm eye and a ring system with gaps."""
    bands = [  # latitude of the upper border, colour
        (-72, '#a9795a'), (-58, '#c99a6d'), (-46, '#e8c48f'), (-36, '#c77f55'), (-25, '#f1d6a4'), (-13, '#d99963'),
        (-4, '#b5633f'), (7, '#f6e3b8'), (17, '#e2ab70'), (27, '#c27a50'), (38, '#efd09a'), (50, '#d6a273'),
        (63, '#c08a63'), (90, '#a4745a')]
    segments = 56
    rows, paints = [-90.0], []
    for upper, paint in bands:
        lower = rows[-1]
        steps = max(1, round((upper - lower) / (4.5 if 20 < upper < 45 else 9.5)))
        rows += [lower + (upper - lower) * (i + 1) / steps for i in range(steps)]
        paints += [paint] * steps
    verts, faces, tags = [Vector((0, -1, 0))], [], []
    for lat in rows[1:-1]:
        calm = cos(radians(lat))
        for i in range(segments):
            a = tau * i / segments
            wave = calm * (1.1 * sin(5 * a + lat * .21) + .7 * sin(9 * a - lat * .37))
            verts.append(Vector(direction(i * 360 / segments, lat + wave)))
    verts.append(Vector((0, 1, 0)))
    at = lambda row, i: 1 + (row - 1) * segments + i % segments
    for row in range(len(rows) - 1):
        for i in range(segments):
            if row == 0:
                face = (0, at(1, i + 1), at(1, i))
            elif row == len(rows) - 2:
                face = (len(verts) - 1, at(row, i), at(row, i + 1))
            else:
                face = (at(row, i), at(row, i + 1), at(row + 1, i + 1), at(row + 1, i))
            faces.append(face)
            tags.append((paints[row], 0))
    ball = Solid(verts, faces, 'cream')
    ball.tags = tags
    storm = patch(30, 30, 18, 9.5)
    eye = patch(30, 30, 11.5, 5.4)
    ball = cut(cut(ball, storm), eye)
    outer, inner = values(ball, storm, True), values(ball, eye, True)
    for i in range(len(ball.faces)):
        if inner[i] > 0:
            ball.tags[i] = ('#a8442f', 0)
        elif outer[i] > 0:
            ball.tags[i] = ('#f3ddb4', 0)
    swell = values(ball, storm)
    inflate(ball, 1 + .010 * ramp(swell, 0, .06))
    ball.jitter(.02)
    parts = [ball]
    for tracks in (((2.56, '#8f6f58'), (2.66, '#b99470'), (2.80, None)),
                   ((2.86, '#e9d2a4'), (3.00, '#d3ae7c'), (3.10, '#f3e3bf'), (3.22, '#c79a6e'), (3.30, None)),
                   ((3.37, '#b08a69'), (3.47, None))):
        parts.append(annulus(tracks, 72, .012))
    return parts


def annulus(tracks, segments, half):
    """Thin closed ring in the XZ plane; ``tracks`` = (inner radius, colour) ..."""
    radii = [r for r, _ in tracks]
    n = len(radii)
    verts = [Vector((r * cos(tau * i / segments), y, r * sin(tau * i / segments)))
             for i in range(segments) for y in (half, -half) for r in radii]
    faces, tags = [], []
    for i in range(segments):
        a, b = i * 2 * n, (i + 1) % segments * 2 * n
        for k in range(n - 1):
            faces += [(a + k, b + k, b + k + 1, a + k + 1), (a + n + k, a + n + k + 1, b + n + k + 1, b + n + k)]
            tags += [(tracks[k][1], 0)] * 2
        faces += [(a, a + n, b + n, b), (a + n - 1, b + n - 1, b + 2 * n - 1, a + 2 * n - 1)]
        tags += [(tracks[0][1], 0), (tracks[-2][1], 0)]
    ring = Solid(verts, faces, 'cream')
    ring.tags = tags
    return ring.recalc()


# -- asteroids ---------------------------------------------------------------------

def chiselled(rng, planes, low=.80, high=1.0):
    """Rock broken along random planes: (radius field, facet fields, owner)."""
    normals = []
    while len(normals) < planes:          # keep the fracture planes apart
        n = np.array([rng.gauss(0, 1) for _ in range(3)])
        n /= np.linalg.norm(n)
        if all(n @ m < cos(1.45 / planes ** .5) for m in normals):
            normals.append(n)
    normals = np.array(normals)
    reach = np.array([rng.uniform(low, high) for _ in range(planes)])

    def distances(p):
        facing = p @ normals.T
        return np.where(facing > .08, reach / np.maximum(facing, .08), 9.0)

    def facet(k):
        def field(p):
            d = distances(p)
            return np.clip(np.min(np.delete(d, k, axis=1), axis=1) - d[:, k], -1, 1)
        return field
    return (lambda p: np.minimum(distances(p).min(axis=1), 1.30), [facet(k) for k in range(planes)],
            lambda p: np.argmin(distances(p), axis=1))


ROCKS = {   # colours: three rock tones, crater floor, rim
    'round': ('#8d7a68', '#7b6a5c', '#9d8a75', '#5d5048', '#b5a28b'),
    'split': ('#8b6f5e', '#775d50', '#a08270', '#574339', '#b89a85'),
    'spire': ('#75706f', '#64605f', '#8a8583', '#48464a', '#a39e99'),
    'metal': ('#76828c', '#5f6b76', '#929da5', '#3b444f', '#b9c2c7'),
    'ice': ('#a8dbe8', '#86c4da', '#c9edf3', '#4c93b8', '#e8fafc'),
}


def asteroid(kind, scale, seed):
    rng = Random(seed)
    light, mid, pale, floor, rim = ROCKS[kind]
    planes = dict(round=24, split=22, spire=15, metal=17, ice=15)[kind]
    form, facets, owner = chiselled(rng, planes, .74 if kind in ('metal', 'ice') else .84, 1.02)
    sizes = dict(round=(.40, .31, .25, .21, .18, .16, .14), split=(.36, .27, .21, .17, .15), spire=(.27, .21, .17),
                 metal=(.36, .25, .18), ice=(.26,))[kind]
    discs = scatter(9, rng, sizes, 1.5)
    if kind == 'spire':
        discs = [(c, r) for c, r in discs if abs(c[1]) < .55]
    bowl = lambda p: np.max([(r - np.linalg.norm(p - c, axis=1)) / r for c, r in discs] or [np.full(len(p), -9.0)], axis=0)
    ball = geosphere(8)
    for field in facets:                  # crease lines follow the fracture planes
        ball = cut(ball, field)
    for level in (-.24, 0, .42):
        ball = cut(ball, bowl, level)
    soft = fbm(1.25, seed + 5, 2)
    seam = lambda p: .055 - np.abs(soft(p) - .04)
    frost = lambda p: soft(p) - .16
    if kind == 'metal':                   # both banks of each ore vein
        for level in (.04 - .055, .04 + .055):
            ball = cut(ball, soft, level)
    if kind == 'ice':
        ball = cut(ball, frost)
    p = np.array([tuple(v) for v in ball.verts])
    grain = fbm(2.6, seed, 2)
    radius = form(p) * (1 + .016 * grain(p)) + crater_profile(p, discs, .40, .12)
    q = p * radius[:, None]
    if kind == 'split':                   # contact binary: two lobes and a waist
        x = q[:, 0]
        waist = .60 + .46 * ramp(np.abs(x + .12), .0, .62)
        q = np.stack((x * 1.42, q[:, 1] * waist * .63, q[:, 2] * waist * .73), 1)
        q[:, 1] += .10 * np.sign(x) * ramp(np.abs(x), .1, .8)
    elif kind == 'spire':                 # splinter: broad foot, sharp leaning head
        y = q[:, 1]
        slim = .98 - .52 * ramp(y, -.55, 1.15) - .22 * ramp(-y, .45, 1.1)
        q = np.stack((q[:, 0] * slim * 1.08 + .14 * y, y * 1.74, q[:, 2] * slim * 1.05), 1)
    elif kind == 'ice':
        q *= (.96, 1.12, 1.10)
    else:
        q *= (1.06, .80 if kind == 'metal' else .86, .98 if kind == 'metal' else .90)
    hole, facet = values(ball, bowl, True), values(ball, owner, True)
    vein, snow = values(ball, seam, True), values(ball, frost, True)
    shade = [rng.choice((light, mid, pale)) for _ in range(planes)]
    for i in range(len(ball.faces)):
        paint = shade[facet[i]]
        if kind == 'ice' and snow[i] > 0:
            paint = '#f3fbfd'
        if hole[i] > 0:
            paint = floor if hole[i] > .42 else tone(floor, 1.18)
        elif hole[i] > -.24:
            paint = rim
        elif kind == 'metal' and vein[i] > 0:
            paint = '#e0a63c'
        ball.tags[i] = (paint, 1 if kind == 'metal' else 0)
    ball.verts = [Vector(v) * scale for v in q]
    ball.jitter(.025)
    parts = [ball]
    if kind == 'ice':
        parts += [crystal(ball, scale, rng, spot) for spot in
                  ((.45, .85, .35), (.66, .74, .10), (.26, .92, .08), (-.80, -.25, .55), (-.66, -.02, .74),
                   (.35, -.75, -.60), (.08, -.82, -.56))]
    return parts


def crystal(ball, scale, rng, spot):
    """Six sided ice prism with an off-centre tip, rooted deep in the rock."""
    out = Vector(spot).normalized()
    hit, _ = ball.hit(out * 5, -out)
    lean = (out + Vector([rng.uniform(-.22, .22) for _ in range(3)])).normalized()
    length, width = scale * rng.uniform(.34, .56), scale * rng.uniform(.085, .13)
    prism = extrude([(width * cos(tau * i / 6), width * sin(tau * i / 6)) for i in range(6)], 0, length * .70,
                    '#8fe3f2', axis='Z', material=2)
    base = len(prism.verts)
    top = [i for i, v in enumerate(prism.verts) if v.z > length * .5]
    prism.faces, prism.tags = zip(*[(f, t) for f, t in zip(prism.faces, prism.tags) if set(f) != set(top)])
    prism.faces, prism.tags = list(prism.faces), list(prism.tags)
    order = sorted(top, key=lambda i: np.arctan2(prism.verts[i].y, prism.verts[i].x))
    prism.verts.append(Vector((width * .3, width * .2, length)))
    for a, b in zip(order, order[1:] + order[:1]):
        prism.faces.append([a, b, base])
        prism.tags.append(('#d6f8fd', 2))
    prism.recalc()
    turn = Vector((0, 0, 1)).rotation_difference(lean).to_matrix()
    prism.transform(turn, hit - lean * length * .25)
    return prism.paint(lambda c, n: tone('#8fe3f2', .86 + .28 * max(0, n.dot(Vector((.4, .8, .45))))),
                       lambda c, n: abs(n.dot(lean)) < .3)


# -- entry -----------------------------------------------------------------------------

WORLDS = {'planet-earth': earth, 'planet-desert': desert, 'planet-ice': ice, 'planet-lava': lava,
          'planet-gas': gas, 'moon': moon}
SEEDS = {'round': (1.03, 21), 'split': (1.02, 34), 'spire': (1.0, 8), 'ice': (1.05, 17), 'metal': (1.07, 29)}


def world(entry):
    g = Mesh(entry['id'])
    design = entry['design']
    parts = WORLDS[design]() if design in WORLDS else asteroid(design[9:], *SEEDS[design[9:]])
    for part in parts:
        part.into(g)
    return g
