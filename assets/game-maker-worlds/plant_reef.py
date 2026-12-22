"""Reef animals that grow like plants: corals, sea fan and anemone (MIT)."""
from math import cos, sin, tau, pi, sqrt, atan2
from mathutils import Vector
from plant_kit import V, ray, patch, pick, put, sweep, rock

STONE = ['#4a4f55', '#5c6167', '#70747a', '#86898c', '#9d9d9b']
BRAIN = ['#8a4d55', '#a9615c', '#c97d68', '#e49d7c', '#f3bd93']
STAG = ['#9c3b2f', '#bd5137', '#d96d42', '#ee9257', '#ffbf80']
FAN = ['#6e1e4a', '#8f2a5a', '#b23a66', '#cf5276', '#e8798c']
ANEMONE = ['#8c2f66', '#b0427c', '#d05b92', '#e77fa8', '#f7a9c2']
FOOT = ['#3f3a72', '#4f498a', '#625ba2', '#766fb8', '#8c86cc']


def brain_coral(g, rng):
    """Boulder coral furrowed by long meandering ridges, on a bed of pebbles.

    The mesh rows themselves wind across the dome: every third row is a furrow,
    the two between it form a flat topped ridge.
    """
    cols, rows = 27, 31
    verts = []
    for j in range(rows):
        kind = j % 3
        for i in range(cols):
            u, v = 2 * i / (cols - 1) - 1, 2 * j / (rows - 1) - 1
            fade = max(0.0, 1 - v * v)
            v += fade * (.13 * sin(6.6 * u + 2.4 * sin(3.1 * v) + .7) + .055 * sin(12.5 * u - 4.0 * v + 2.0))
            x = u * sqrt(max(0.0, 1 - v * v / 2))
            z = v * sqrt(max(0.0, 1 - u * u / 2))
            r = min(1.0, sqrt(x * x + z * z))
            a = atan2(z, x)
            phi = r * pi * .6
            k = (.88 if kind == 0 else 1.0) + .05 * patch((x * 2, 0, z * 2), 1.9)
            if kind and patch((x * 5, j * 1.7, z * 5), 1.6, 3.0) > .62:
                k = .91                                   # a ridge breaks off and forks
            verts.append(Vector((sin(phi) * cos(a) * .5 * k, .22 + cos(phi) * .37 * k, sin(phi) * sin(a) * .5 * k)))
    faces, paints = [], []
    for j in range(rows - 1):
        for i in range(cols - 1):
            a, b = j * cols + i, j * cols + i + 1
            c, d = a + cols, b + cols
            for f in ((a, c, b), (b, c, d)):
                faces.append(f)
                mid = sum((verts[n] for n in f), Vector()) / 3
                light = (mid.y - .3) * 2.6 + .6 * patch(mid, 6)
                paints.append(pick(BRAIN, (3.0 if j % 3 == 1 else 1.1) + light))
    rim = ([i for i in range(cols)] + [j * cols + cols - 1 for j in range(1, rows)]
           + [(rows - 1) * cols + i for i in range(cols - 2, -1, -1)] + [j * cols for j in range(rows - 2, 0, -1)])
    base = len(verts)
    verts.append(Vector((0, .05, 0)))
    for p, q in zip(rim, rim[1:] + rim[:1]):
        faces.append((p, q, base))
        paints.append(BRAIN[0])
    put(g, verts, faces, paints)
    # one weathered plinth carries the colony, with two fallen chips beside it
    rock(g, (0, .035, 0), (.47, .14, .46), rng, STONE, level=1, noise=.18, floor=0)
    for a, s in ((.9, .09), (3.9, .07)):
        rock(g, ray(a, .46, .02), (s, s * .7, s), rng, STONE, level=0, floor=0)


def branch(g, start, direction, length, radius, depth, rng, sides=5, flat=False):
    """One staghorn limb that curves upwards and forks."""
    start = Vector(start)
    d = Vector(direction).normalized()
    side = d.orthogonal().normalized()
    mid = start + d * (length * .5) + side * rng.uniform(-.05, .05) * length * 2
    end = start + d * length + V(0, length * .22)
    tipr = radius * (.62 if depth else .45)
    sweep(g, [start - d * radius * .5, mid, end], [radius, (radius + tipr) / 2, tipr],
          lambda i, k, c: pick(STAG, .6 + c.y * 3.4 + (.6 if not depth and i else 0) + .5 * patch(c, 9)),
          sides, cap0=False)
    if not depth:
        sweep(g, [end - d * .004, end + (end - mid).normalized() * radius * 1.3], [tipr, tipr * .25],
              pick(STAG, 4), sides, cap0=False)
        return
    grow = (end - mid).normalized()
    other = grow.orthogonal().normalized()
    other.rotate(spin(grow, rng.uniform(0, tau)))
    for s in (-1, 1):
        branch(g, end, grow + other * (s * rng.uniform(.5, .8)) + V(0, .22), length * rng.uniform(.68, .84),
               tipr, depth - 1, rng, sides)


def spin(axis, angle):
    from mathutils import Matrix
    return Matrix.Rotation(angle, 3, axis)


def branching_coral(g, rng):
    """Staghorn colony spreading from a rocky foot."""
    for p, r in (((0, .03, 0), (.3, .13, .19)), ((.25, .02, .07), (.17, .09, .12)),
                 ((-.27, .02, -.05), (.18, .1, .13))):
        rock(g, p, r, rng, STONE, level=1, floor=0)
    for d, length, r, depth in (((-.85, .75, .1), .28, .07, 2), ((.9, .7, -.1), .29, .07, 2),
                                ((-.1, 1.0, -.25), .26, .075, 2), ((.3, .85, .55), .22, .055, 1),
                                ((-.45, .6, -.55), .2, .05, 1), ((.2, .9, .05), .3, .06, 1),
                                ((-.5, .9, .45), .22, .05, 1)):
        branch(g, (d[0] * .12, .1, d[2] * .1), d, length, r, depth, rng)


def sea_fan(g, rng):
    """Flat lattice fan: forking veins tied together by cross threads."""
    part = g.part
    g.part = 'bed'
    for p, r, lv in (((0, .025, 0), (.2, .08, .09), 1), ((.16, .01, .02), (.1, .05, .06), 0)):
        rock(g, p, r, rng, STONE, level=lv, floor=0)
    g.part = part
    root = V(0, .05)
    spread = [-1.28, -.96, -.66, -.38, -.12, .14, .4, .68, .98, 1.3]
    veins = []
    for i, a in enumerate(spread):
        reach = .86 - .12 * abs(a) + rng.uniform(-.03, .03)
        points = []
        for j in range(6):
            t = j / 5
            foot = V((i - 4.5) * .007, 0, (i % 3 - 1) * .009) * (1 - t)
            bend_ = a * (.35 + .65 * t) + rng.uniform(-.05, .05) * (j > 0)
            r = reach * t
            points.append(root + foot + V(sin(bend_) * r * 1.02, cos(bend_ * .9) * r, rng.uniform(-.012, .012) * (j > 0)
                                   + .022 * sin(i * 1.9) * t))
        veins.append(points)
        sweep(g, points, [.03, .022, .017, .013, .01, .005],
              lambda r_, k, c: pick(FAN, .6 + r_ * .65 + .5 * patch(c, 6)), 3, cap0=False)
        for j in ((4,) if i % 2 == 0 else (2, 4)):  # short side shoots give the lace edge
            s = 1 if (i + j) % 4 < 2 else -1
            p = points[j]
            d = (points[j + 1] - points[j]).normalized()
            out = Vector((d.y, -d.x, 0)) * s
            sweep(g, [p, p + d * .06 + out * .05, p + d * .14 + out * .07], [.012, .008, .004],
                  pick(FAN, 2 + j * .5), 3, cap0=False, cap1=True)
    for j in (1, 2, 3, 4, 5):
        for i in range(len(veins) - 1):
            a, b = veins[i][j], veins[i + 1][j]
            if j == 5 and i % 3 == 0:
                continue
            a = a.lerp(veins[i][j - 1], rng.uniform(0, .35))
            b = b.lerp(veins[i + 1][j - 1], rng.uniform(0, .35))
            mid = a.lerp(b, .5) + (a.lerp(b, .5) - root).normalized() * .03
            sweep(g, [a, mid, b], [.0085, .007, .0085], pick(FAN, 1.2 + j * .5), 3, cap0=False, cap1=False)
    sweep(g, [V(0, 0), V(.005, .06), V(0, .14)], [.07, .045, .03], FAN[0], 6, cap0=True)


def anemone(g, rng):
    """Squat, warty column with a wide crown of swaying, bulb tipped tentacles."""
    sides = 14
    path = [V(0, 0), V(0, .03), V(0, .08), V(0, .14), V(0, .17)]
    radii = [.31, .25, .21, .24, .23]
    sweep(g, path, radii, lambda i, k, c: pick(FOOT, (1 if k % 2 else 2.2) + (i > 2) + patch(c, 11)), sides,
          lambda a, i: 1 + .1 * sin(3 * a + i * 2.1) + .05 * (int(round(a / (tau / sides))) % 2), cap1=False)
    ring = [ray(tau * k / sides, .23 * (1 + .05 * sin(3 * tau * k / sides + 8.4)), .17) for k in range(sides)]
    verts = ring + [V(0, .205)]
    put(g, verts, [(k, sides, (k + 1) % sides) for k in range(sides)], [ANEMONE[1 + k % 2] for k in range(sides)])
    for n in range(8):  # pale warts on the column
        a = n * 2.4
        p = ray(a, .22, .045 + .014 * (n % 4))
        put(g, [p + ray(a, .035), p + ray(a + pi / 2, .025), p - ray(a + pi / 2, .025), p + V(0, .03)],
            [(0, 2, 1), (0, 1, 3), (1, 2, 3), (2, 0, 3)], [FOOT[4]] * 4)
    for i in range(31):
        a = i * 2.39996
        f = sqrt((i + 1.5) / 33)
        r0 = .03 + .18 * f
        reach = .09 + .3 * f ** 1.5
        high = (.6 - .36 * f) * rng.uniform(.85, 1.15)
        sway = rng.uniform(.18, .42) * (1 if i % 7 < 5 else -1)
        points = []
        for j, (out, up, turn) in enumerate(((0, 0, 0), (.25, .42, .15), (.55, .74, .5), (.86, .93, .85),
                                             (1.12, .99 if f < .55 else .86, 1.0))):
            points.append(ray(a + sway * turn, r0 + reach * out, .18 + high * up))
        tone = i % 3 * .45
        sweep(g, points, [.036, .029, .022, .016, .013],
              lambda r_, k, c, s=tone: pick(ANEMONE, .5 + r_ * .8 + s), 3, cap0=False, cap1=False)
        end = points[-1]
        d = (end - points[-2]).normalized()
        u = d.orthogonal().normalized()
        w = d.cross(u)
        rim = [end + d * .016 + (u * cos(tau * k / 3) + w * sin(tau * k / 3)) * .032 for k in range(3)]
        put(g, rim + [end - d * .016, end + d * .048],
            [(k, (k + 1) % 3, 4) for k in range(3)] + [((k + 1) % 3, k, 3) for k in range(3)],
            [ANEMONE[4]] * 3 + [ANEMONE[3]] * 3)


REEF = {'brain-coral': brain_coral, 'branching-coral': branching_coral, 'sea-fan': sea_fan, 'anemone': anemone}
