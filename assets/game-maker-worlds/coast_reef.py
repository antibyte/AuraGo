"""The reef tile: coral colonies on rock mounds between sand channels (MIT)."""
from math import cos, pi, sin, sqrt, tau
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import land_kit as K
import coast_kit as C
from coast_shore import LAND, floor_tile, sea_grass

REEF_ROCK = ('#5d5a66', '#736a74', '#8d7f84', '#a89698')
BRAIN = (('#c9785c', '#eda581'), ('#b99a3e', '#e6cb62'), ('#7d9a4a', '#adc66a'))
BRANCH = (('#c73f36', '#f4745a'), ('#d9742a', '#ffa94f'), ('#c8497f', '#f581ab'), ('#7a55b8', '#ad86e0'))
FANS = (('#8f2a6e', '#cf4f9a'), ('#a5332f', '#e86048'), ('#5a3f9c', '#8d6fd0'))
TUBES = (('#d99a22', '#ffd257'), ('#2f8f9c', '#5fc9c9'), ('#8a4fb0', '#bd82dc'))


def brain(g, x, y, z, r, tones, level=2):
    """A dome crossed by meandering grooves."""
    n = 10 if level == 2 else 6
    verts, faces, paints = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = 2 * i / n - 1, 2 * j / n - 1
            if 0 < j < n:
                v += .11 * sin(u * 7.0 + j * 1.3) * (1 - u * u)
            dx, dz = u * sqrt(1 - v * v / 2), v * sqrt(1 - u * u / 2)
            swell = .84 if j % 3 == 0 else 1.05
            high = sqrt(max(0, 1 - dx * dx - dz * dz))
            verts.append((x + dx * r, y + r * .16 + high * r * .84 * swell, z + dz * r))
    row = n + 1
    for j in range(n):
        for i in range(n):
            a, b, c, d = j * row + i, (j + 1) * row + i, (j + 1) * row + i + 1, j * row + i + 1
            split = [(a, b, c), (a, c, d)] if (i < n // 2) == (j < n // 2) else [(a, b, d), (b, c, d)]
            faces += split
            paints += [tones[0] if j % 3 in (0, 2) and (j % 3 == 0 or i % 5 != 2) else tones[1]] * 2
    # The rim drops into the rock below.
    rim = ([i for i in range(n)] + [j * row + n for j in range(n)] + [n * row + i for i in range(n, 0, -1)] +
           [j * row for j in range(n, 0, -1)])
    base = len(verts)
    verts += [(verts[i][0], y - r * .12, verts[i][2]) for i in rim]
    m = len(rim)
    for k in range(m):
        faces.append((rim[k], rim[(k + 1) % m], base + (k + 1) % m, base + k))
        paints.append(tones[0])
    faces.append(tuple(range(base, base + m)))
    paints.append(tones[0])
    g.add(verts, faces, paints)


def branching(g, x, y, z, height, tones, rng, turn):
    """Staghorn: forking tapered arms with pale tips."""
    surf = K.Surf()
    root = Vector((x, y - .07, z))
    for i in range(4):
        a = turn + i * tau / 4 + rng.uniform(-.3, .3)
        out = Vector((cos(a), 0, sin(a)))
        lean = .12 if i == 0 else rng.uniform(.34, .62)
        tall = height * (1.0 if i == 0 else rng.uniform(.62, .9))
        mid = root + out * lean * height * .42 + Vector((0, tall * .55, 0))
        tip = root + out * lean * height * .72 + Vector((0, tall, 0))
        K.tube(surf, [root + out * .02, mid, tip], [height * .08, height * .06, height * .022], 5, i)
        a2 = a + rng.uniform(.8, 1.5) * (1 if i % 2 else -1)
        side = Vector((cos(a2), 0, sin(a2)))
        K.tube(surf, [mid, mid + side * height * .15 + Vector((0, height * .12, 0)),
                      mid + side * height * .21 + Vector((0, height * .3, 0))],
               [height * .048, height * .035, height * .016], 4, i)
    surf.write(g, lambda c, n: tones[1] if c.y > y + height * .62 else tones[0])


def fan(g, x, y, z, size, tones, turn):
    """A sea fan: a flat lacy blade with raised ribs."""
    right = Vector((cos(turn), 0, sin(turn)))
    face = Vector((-right.z, 0, right.x))
    foot = Vector((x, y - .05, z))
    rim = []
    for i in range(13):
        a = .18 + (pi - .36) * i / 12
        k = size * (1.0 if i % 2 == 0 else .94) * (.8 + .25 * sin(a))
        rim.append(foot + right * cos(a) * k * .78 + Vector((0, size * .16 + sin(a) * k, 0)) +
                   face * sin(i * 1.3) * .03)
    hub = foot + Vector((0, size * .16, 0))
    n = len(rim)
    verts = [hub] + rim
    verts += [p + face * .022 for p in verts]
    m = n + 1
    faces = [(0, i, i + 1) for i in range(1, n)] + [(m, m + i + 1, m + i) for i in range(1, n)]
    faces += [(0, 1, m + 1, m), (n, 0, m, m + n)] + [(i, i + 1, m + i + 1, m + i) for i in range(1, n)]
    g.add([tuple(v) for v in verts], faces, [tones[0]] * len(faces))
    ribs = K.Surf()
    K.tube(ribs, [foot, hub + face * .011], [size * .09, size * .065], 5)
    for i in (1, 4, 8, 11):
        K.tube(ribs, [hub + face * .011, hub.lerp(rim[i], .55) + face * .012, rim[i] + face * .011],
               [size * .058, size * .042, size * .018], 3, i)
    ribs.write(g, tones[1])


def tubes(g, x, y, z, height, tones, rng):
    """A cluster of open sponge pipes."""
    for i in range(4):
        a = i * 2.4
        d = .0 if i == 0 else .13 + .025 * i
        h = height * (1.0 if i == 0 else rng.uniform(.45, .8))
        r = .085 - .007 * i
        lean = Vector((cos(a), 0, sin(a))) * .1 * (i > 0)
        base = Vector((x + cos(a) * d, y - .06, z + sin(a) * d))
        rows = []
        for t, k in ((0, .7), (.5, .92), (1.0, 1.2), (1.0, .78), (.8, .45)):
            centre = base + lean * t + Vector((0, h * t, 0))
            rows.append([centre + Vector((cos(tau * j / 7) * r * k, 0, sin(tau * j / 7) * r * k)) for j in range(6)])
        verts = [v for row in rows for v in row]
        faces, paints = [], []
        for k in range(4):
            for j in range(6):
                a0, b0 = k * 6 + j, k * 6 + (j + 1) % 6
                faces.append((a0, a0 + 6, b0 + 6, b0))
                paints.append(tones[0] if k == 0 else tones[1] if k in (1, 2) else '#3a2a34')
        faces.append(tuple(range(24, 30))[::-1])
        paints.append('#2a1f2a')
        g.add([tuple(v) for v in verts], faces, paints)


def anemone(g, x, y, z, r, colour, rng):
    K.stone(g, (x, y + r * .22, z), (r * .7, r * .42, r * .7), rng, ('#6d3f6a', '#83507e', '#9a6394', '#b277ab'),
            floor=-.7)
    surf = K.Surf()
    for i in range(11):
        a = i * 2.39996
        out = .25 + .6 * (i / 11)
        base = Vector((x + cos(a) * r * out * .6, y + r * .38, z + sin(a) * r * out * .6))
        mid = base + Vector((cos(a) * r * out * .5, r * .6, sin(a) * r * out * .5))
        tip = mid + Vector((cos(a) * r * out * .5, r * (.45 - out * .4), sin(a) * r * out * .5))
        K.tube(surf, [base, mid, tip], [r * .11, r * .085, r * .045], 4, a, cap=True)
    surf.write(g, lambda c, n: '#ffe0ea' if c.y > y + r * 1.08 else colour)


def mound(g, x, z, r, rng, seed):
    """A lumpy rock the colony grows on."""
    K.stone(g, (x, LAND + r * .07, z), (r, r * .42, r * .86), rng, REEF_ROCK, floor=-.4)
    for i in range(4):
        a = seed + i * 1.7
        s = r * (.4 + .12 * (i % 2))
        K.stone(g, (x + cos(a) * r * .8, LAND + s * .12, z + sin(a) * r * .72), (s, s * .55, s), rng, REEF_ROCK,
                floor=-.4)


def reef(g, rng):
    floor_tile(g, 501, amp=.024)
    for x, z, r, seed in ((-1.05, -.95, .7, 1), (-.95, 1.05, .58, 2), (1.1, .35, .66, 3), (.75, -1.3, .42, 4)):
        mound(g, x, z, r, rng, seed)
    body = g.parts['body']
    tree = BVHTree.FromPolygons([Vector(v) for v in body['vertices']], body['faces'])

    def at(x, z):
        hit = tree.ray_cast(Vector((x, 5, z)), Vector((0, -1, 0)))[0]
        return hit.y if hit else LAND

    def seat(x, z):
        return at(x, z) - .025
    # Colony 1, back left: the tall one.
    branching(g, -1.2, seat(-1.2, -1.1), -1.1, .86, BRANCH[0], rng, .3)
    brain(g, -.6, seat(-.6, -.75) - .05, -.75, .32, BRAIN[1], level=1)
    fan(g, -.85, seat(-.85, -1.42), -1.42, .66, FANS[0], .35)
    tubes(g, -1.55, seat(-1.55, -.62), -.62, .5, TUBES[1], rng)
    anemone(g, -1.0, seat(-1.0, -.5), -.5, .17, '#f27da8', rng)
    # Colony 2, front left.
    brain(g, -1.02, seat(-1.02, 1.0) - .03, 1.0, .4, BRAIN[0])
    branching(g, -.5, seat(-.5, 1.35), 1.35, .52, BRANCH[2], rng, 2.0)
    tubes(g, -1.45, seat(-1.45, 1.4), 1.4, .46, TUBES[0], rng)
    fan(g, -.55, seat(-.55, .72), .72, .42, FANS[2], -.9)
    # Colony 3, right: branching thicket.
    branching(g, 1.05, seat(1.05, .2), .2, .74, BRANCH[1], rng, 1.1)
    branching(g, 1.55, seat(1.55, .7), .7, .5, BRANCH[3], rng, 3.0)
    fan(g, 1.45, seat(1.45, -.12), -.12, .56, FANS[1], 1.9)
    brain(g, .7, seat(.7, .72) - .02, .72, .24, BRAIN[2], level=1)
    tubes(g, .62, seat(.62, .02), .02, .36, TUBES[2], rng)
    # Colony 4, small patch at the back right.
    brain(g, .72, seat(.72, -1.32) - .03, -1.32, .27, BRAIN[1], level=1)
    branching(g, 1.15, seat(1.15, -1.28), -1.28, .46, BRANCH[0], rng, 4.0)
    anemone(g, .38, seat(.38, -1.1), -1.1, .15, '#ff9d5c', rng)
    for x, z, r, tones in ((1.45, 1.55, .17, BRAIN[0]), (-1.65, .15, .15, BRAIN[2])):
        brain(g, x, seat(x, z), z, r, tones, level=1)
    anemone(g, .45, seat(.45, 1.35), 1.35, .16, '#b98cf0', rng)
    # The open channel: grass, shells, stars and urchins.
    for i, (x, z, h) in enumerate(((-.25, -1.65, .34), (.05, -.35, .24), (-1.6, -1.65, .3), (-.1, .5, .28),
                                   (1.7, -.85, .38), (-1.7, .65, .32), (1.65, 1.2, .3),
                                   (-.35, -.95, .26))):
        sea_grass(g, x, at(x, z), z, h, rng, ('#2f8a63', '#4a9d5a', '#76ad52')[i % 3])
    for i, (x, z) in enumerate(((.05, .05), (-.35, .2), (.6, -.45), (-.2, -1.25))):
        C.starfish(g, x, at(x, z) + .008, z, .17 - .02 * (i % 2), i * 2.0, C.STARS[i % 3])
    for i, (x, z) in enumerate(((.2, -.1), (-.6, .05), (.9, 1.45), (-.1, .9), (1.5, -1.6), (.35, .45), (-1.6, -.2))):
        C.shell(g, x, at(x, z) - .004, z, .1 - .012 * (i % 3), i * 1.4, C.SHELLS[1 + i % 3])
    for x, z, r in ((-.15, -.7, .085), (1.65, -.45, .07)):
        C.urchin(g, x, at(x, z) - .012, z, r, rng)
    for i in range(7):
        x, z = -1.8 + 3.6 * K.rand(i, 1, 511), -1.8 + 3.6 * K.rand(i, 2, 512)
        K.stone(g, (x, at(x, z) + .004, z), (.035 + .03 * K.rand(i, 3), .03, .035), rng,
                (C.SHELLS[1], '#cf9f8a', '#e3b7a0', '#f2d3bd') if i % 2 else REEF_ROCK, floor=-.5)


DESIGNS = {'reef': reef}
