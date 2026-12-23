"""Bushes: six different habits, not one ball in six colours (MIT)."""
from math import cos, sin, tau, pi
from mathutils import Vector
from plant_kit import (BUSH, HEDGE, ALIEN, TROPIC, BARK, V, ray, patch, pick, shade, put, shell, sweep, curve,
    limb, bark, lump, leaf, spindle, disc, ICO)

FLOWER_RED = ['#8e1f33', '#b92e3f', '#dc4049', '#ef5d55']


def gem(g, p, r, paint, tall=1.0, material=0):
    """Berry or grape: small octahedron."""
    p = Vector(p)
    verts = [p + V(r), p + V(0, 0, r), p + V(-r), p + V(0, 0, -r), p + V(0, r * tall), p + V(0, -r * tall)]
    faces = []
    for i in range(4):
        faces += [(i, 4, (i + 1) % 4), ((i + 1) % 4, 5, i)]
    put(g, verts, faces, paint, material)


def berry(g, p, r, paint):
    verts, faces = ICO[0]
    put(g, [Vector(p) + v * r for v in verts], faces, [paint] * len(faces))


def stems(g, rng, ends, r=.04, spread=.3):
    for p in ends:
        p = Vector(p)
        base = Vector((p.x * spread, 0, p.z * spread))
        limb(g, [base, base.lerp(p, .5) + V(p.x * .12, .02, p.z * .12), p], r, r * .5, bark(BARK, 1.6), 4, 2)


def sprigs(g, rng, masses, count, length, width, ramp, up_bias=.35, reach=.74):
    """Single leaves standing out of the masses so the outline reads as leaves."""
    for i in range(count):
        p, r, h = masses[i % len(masses)]
        a = i * 2.39996 + rng.uniform(-.3, .3)
        e = rng.uniform(-.25, 1.25)
        out = Vector((cos(a) * cos(e), sin(e), sin(a) * cos(e)))
        at = Vector(p) + Vector((out.x * r * reach, out.y * h * reach, out.z * r * reach))
        side = out.orthogonal().normalized()
        side.rotate(spin(out, rng.uniform(0, tau)))
        leaf(g, at, out * .55 + side + V(0, up_bias - .3), length * rng.uniform(.8, 1.2), width * 1.15,
             shade(ramp, at, out.y, .3, 4), up=out)


def bush_round(g, rng):
    """Low dome of box like leaf masses with clusters of red berries."""
    masses = [((0, .72, 0), .42, .34), ((-.4, .48, .1), .36, .3), ((.42, .47, .02), .36, .3),
              ((.05, .45, .36), .34, .28), ((-.04, .47, -.34), .35, .29), ((.28, .7, .2), .27, .24),
              ((-.3, .66, -.18), .27, .24)]
    stems(g, rng, [p for p, r, h in masses])
    for p, r, h in masses:
        lump(g, p, (r, h, r), rng, BUSH, spikes=17, under=.8, noise=.18, spike=.36, droop=.3,
             offset=(p[1] - .6) * 2.4)
    sprigs(g, rng, masses, 48, .17, .1, BUSH)
    for i in range(9):
        a = i * 2.39996
        p, r, h = masses[i % len(masses)]
        q = Vector(p) + Vector((cos(a) * r * .84, h * (.25 + .4 * (i % 3) / 2), sin(a) * r * .84))
        for k in range(3):
            berry(g, q + ray(k * 2.1, .042, -.014 * k), .042, pick(FLOWER_RED, 1 + k))


def bush_tall(g, rng):
    """Upright shrub of several shoots, tipped with cream flower plumes."""
    shoots = [(0, 0, 1.42, .0), (-.38, .12, 1.12, .3), (.4, .06, 1.02, -.3), (.08, -.34, 1.2, .1),
              (-.14, .36, .86, 0), (.3, .3, .72, 0)]
    for x, z, h, _ in shoots:
        top = V(x, h, z)
        limb(g, [V(x * .2, 0, z * .2), V(x * .7, h * .45, z * .7), top], .045, .014, bark(BARK, 2.0), 5, 2)
        for f, r in ((.58, .29), (.95, .235)) if h > .8 else ((.8, .27),):
            p = V(x * (.35 + .65 * f), h * f - .06, z * (.35 + .65 * f))
            lump(g, p, (r, r * 1.02, r), rng, BUSH, spikes=19, level=1, under=.6, noise=.16, spike=.42,
                 droop=.3, offset=(p.y - .8) * 1.6)
    for i, (x, z, h, _) in enumerate(shoots[:5]):
        plume(g, V(x, h + .07, z), V(x * .16, .34 if i else .4, z * .16), rng)


def plume(g, base, axis, rng):
    """Tapering flower spike: tiers of small pointed petals round one stalk."""
    base, axis = Vector(base), Vector(axis)
    sweep(g, [base, base + axis * .92], [.014, .006], pick(BUSH, 2), 3)
    tiers = 5
    for k in range(tiers):
        f = k / (tiers - 1)
        p = base + axis * (.16 + .66 * f)
        out, size = .115 * (1 - .74 * f), .085 * (1 - .5 * f)
        count = 5 if k < 2 else 4 if k < 4 else 1
        for i in range(count):
            a = i * tau / count + k * .7
            tip = p + (ray(a, out, .075) if count > 1 else V(0, .12))
            spindle(g, p + (ray(a, .004, -.02) if count > 1 else V()), tip, size * .62,
                    pick(['#e3cf8f', '#f1e2ae', '#fbf1cc', '#fff9e4'], 1 + 1.6 * f + .6 * (i % 2)))


def hedge(g, rng):
    """Clipped hedge: a squared, leafy wall on short stems."""
    hx, hy, hz, soft = 1.2, .37, .47, .09
    centre = V(0, .5, 0)
    steps = (14, 4, 5)
    half = (hx, hy, hz)
    lookup, verts = {}, []

    def vertex(index):
        if index not in lookup:
            p = [-half[k] + 2 * half[k] * index[k] / steps[k] for k in range(3)]
            inner = [max(-half[k] + soft, min(half[k] - soft, p[k])) for k in range(3)]
            d = Vector([p[k] - inner[k] for k in range(3)])
            q = Vector(inner) + (d.normalized() * soft if d.length > 1e-6 else Vector())
            swell = .03 * patch(q, 4.3) + rng.uniform(-.025, .03)
            out = d.normalized() if d.length > 1e-6 else Vector()
            jitter = V(rng.uniform(-.05, .05), rng.uniform(-.018, .018), rng.uniform(-.02, .02))
            lookup[index] = len(verts)
            verts.append(centre + q + out * swell + jitter)
        return lookup[index]

    faces = []
    for axis in range(3):
        u, v = [k for k in range(3) if k != axis]
        for side in (0, steps[axis]):
            for i in range(steps[u]):
                for j in range(steps[v]):
                    quad = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        index = [0, 0, 0]
                        index[axis], index[u], index[v] = side, i + di, j + dj
                        quad.append(vertex(tuple(index)))
                    flip = (side == 0) == (axis != 1)
                    if flip:
                        quad.reverse()
                    a, b, c, d = quad
                    faces += [(a, b, c), (a, c, d)] if rng.random() < .5 else [(a, b, d), (b, c, d)]
    shell(g, verts, faces, lambda c, n: shade(HEDGE, c, n.y, .5 * n.y + (c.y - .55) * 1.2, 5.5))
    surface = [(c, normal_) for c, normal_ in (face_data(verts, f) for f in faces)]
    order = list(range(len(surface)))
    rng.shuffle(order)
    for i in order[:140]:
        c, n = surface[i]
        tangent = n.orthogonal().normalized()
        tangent.rotate(spin(n, rng.uniform(0, tau)))
        leaf(g, c - n * .015, (tangent + n * .75).normalized(), rng.uniform(.13, .22), .115,
             shade(HEDGE, c, n.y, .5 + (c.y - .55), 6), up=n)
    for i in range(9):
        x = -1.02 + i * .255
        z = .16 if i % 2 else -.14
        sweep(g, [V(x, 0, z), V(x + rng.uniform(-.05, .05), .1, z * .8), V(x, .3, z * .6)], [.05, .035, .03],
              bark(BARK, 1.4), 5)


def face_data(verts, f):
    a, b, c = (verts[i] for i in f)
    return (a + b + c) / 3, (b - a).cross(c - a).normalized()


def spin(axis, angle):
    from mathutils import Matrix
    return Matrix.Rotation(angle, 3, axis)


def alien_bush(g, rng):
    """Curling violet fronds round stalks that carry glowing pods."""
    from plant_kit import blade
    for k in range(13):
        a = k * tau / 13 + rng.uniform(-.1, .1)
        run = rng.uniform(.5, .68)
        high = rng.uniform(.34, .62)
        spine = [V(0, .08) + ray(a, .06), ray(a, run * .42, high * .9), ray(a, run * .82, high),
                 ray(a, run, high * .68), ray(a, run * .92, high * .45)]
        blade(g, curve(spine, 2), [.045, .09, .125, .135, .12, .095, .065, .035, 0],
              lambda t, top, k=k: pick(ALIEN, (.7 + 2.2 * t + (k % 2) * .5) if top else 0), keel=.3)
    pods = [((0, .95, 0), .13), ((-.34, .76, .16), .1), ((.36, .7, -.08), .1), ((.1, .66, .34), .085),
            ((-.12, .8, -.32), .09)]
    for i, (p, r) in enumerate(pods):
        p = Vector(p)
        path = [V(p.x * .15, 0, p.z * .15), V(p.x * .4 - p.z * .35, p.y * .45, p.z * .4 + p.x * .35),
                p + V(0, -r * 1.2)]
        limb(g, path, .045, .022, lambda i_, k_, c: pick(ALIEN, 1.2 + c.y * 1.5), 5, 3)
        pod(g, p, r)
        for k in range(4):
            a = k * tau / 4 + i
            s = p + V(0, -r * 1.25)
            leaf(g, s, ray(a, .8, .75), r * 2.1, r * 1.1, pick(ALIEN, 2 + (k % 2)), up=ray(a, -1, 1), bend=.15)
    for k in range(7):  # curled feelers
        a = k * 2.4 + .5
        base = ray(a, .12, .05)
        curl = [base, ray(a, .4, .38), ray(a, .56, .72), ray(a, .46, .9), ray(a, .38, .8)]
        sweep(g, curve(curl, 2), [.02, .018, .016, .013, .011, .009, .008, .007, .006], pick(ALIEN, 3), 4)


def pod(g, p, r):
    """Glowing bulb, ribbed by alternating facets."""
    verts, faces = ICO[1]
    pts = [p + Vector((v.x * r * .86, v.y * r * 1.2, v.z * r * .86)) for v in verts]
    paints, mats = [], []
    for f in faces:
        c = (verts[f[0]] + verts[f[1]] + verts[f[2]]) / 3
        rib = abs(((c.x * 1.0 + 2) * 3.1 + c.z * 2.3) % 1.0 - .5) < .17
        light = c.y > -.45 and not rib
        paints.append('#4fd9c9' if light else (ALIEN[4] if c.y > -.45 else ALIEN[2]))
        mats.append(3 if light else 0)
    put(g, pts, faces, paints, mats)


def hibiscus_flower(g, p, out, r, rng):
    out = Vector(out).normalized()
    side = out.orthogonal().normalized()
    up = out.cross(side)
    turn = rng.uniform(0, tau)
    for k in range(5):
        a = turn + k * tau / 5
        d = side * cos(a) + up * sin(a)
        leaf(g, p, d + out * .42, r * 1.05, r * 1.25, pick(FLOWER_RED, 2 + (k % 2)), up=out, fold=.12,
             bend=.14, rib=pick(FLOWER_RED, 1))
    gem(g, p + out * r * .06, r * .2, '#6d1028')
    tip = p + out * r * .95 + V(0, r * .15)
    sweep(g, [p, p.lerp(tip, .55) + V(0, r * .04), tip], [r * .065, r * .05, r * .035], '#f0c54b', 4)
    for k in range(4):
        gem(g, tip + ray(k * tau / 4, r * .11, .0), r * .075, '#f6d860')


def hibiscus(g, rng):
    masses = [((0, .6, 0), .4, .3), ((-.38, .42, .1), .33, .27), ((.4, .4, -.05), .33, .27),
              ((.05, .38, .34), .3, .25), ((-.05, .42, -.34), .32, .26)]
    stems(g, rng, [p for p, r, h in masses])
    for p, r, h in masses:
        lump(g, p, (r, h, r), rng, TROPIC, spikes=16, under=.8, noise=.18, spike=.34,
             offset=(p[1] - .55) * 2.4)
    sprigs(g, rng, masses, 30, .2, .12, TROPIC)
    spots = [(0, (0, 1, .15)), (0, (-.5, .7, .6)), (1, (-1, .45, .2)), (2, (1, .4, .15)), (3, (.2, .4, 1)),
             (4, (-.2, .45, -1)), (2, (.55, .7, -.6)), (1, (-.5, .6, -.6)), (3, (-.6, .25, .8))]
    for i, out in spots:
        p, r, h = masses[i]
        d = Vector(out).normalized()
        at = Vector(p) + Vector((d.x * r * .98, d.y * h * .98, d.z * r * .98))
        sweep(g, [at - d * .16, at + d * .01], [.022, .03], pick(TROPIC, 1), 4)  # flower stalk
        hibiscus_flower(g, at, d, .15, rng)


def sea_grape(g, rng):
    """Twisting stems with round leathery leaves and hanging grape strings."""
    tips = [(-.55, .55, .15), (.55, .6, .1), (.05, .88, -.05), (-.28, .74, -.42), (.3, .7, .46),
            (-.3, .42, .5), (.42, .38, -.45), (-.5, .36, -.3), (.12, .36, .55)]
    paint = bark(['#6a5444', '#7f6652', '#957a62', '#a88d72', '#bba085'], 2.0, 4)
    ends = []
    for i, p in enumerate(tips):
        p = Vector(p)
        base = V(p.x * .12, 0, p.z * .12)
        mid = V(p.x * .7 + rng.uniform(-.12, .12), p.y * .45, p.z * .7 + rng.uniform(-.12, .12))
        pts = limb(g, [base, mid, p], .048, .016, paint, 5, 2)
        ends.append(pts)
        for k in range(6):
            a = k * 2.39996 + i
            root = pts[-1 - (k % 3)]
            sea_leaf(g, root, a, rng.uniform(.14, .19), .15 + rng.random() * .5 - .25 * (k % 3 == 2),
                     pick(TROPIC, 2.2 + 1.4 * (root.y - .6) * 2 + (k % 3) * .55))
    for i, n in enumerate((0, 1, 4, 5, 6, 3)):
        top = ends[n][-2]
        a0 = i * 1.9
        end = top + ray(a0, .09, -.34)
        sweep(g, [top, top + ray(a0, .08, -.06), end], [.012, .01, .006], '#8b9a43', 3)
        for k in range(9):
            f = k / 9
            q = (top + ray(a0, .08, -.06)).lerp(end, f) + ray(k * 2.4, .028 * (1 - f * .6))
            grape(g, q, .037, k * .7 + i, pick(['#5b3b72', '#744a86', '#8c5c93', '#9aaa4c'], 3 if (k + i) % 7 == 0 else (k + i) % 3))


def grape(g, p, r, turn, paint):
    """Faceted berry, turned so that neighbours never share a face plane."""
    p = Vector(p)
    u = V(cos(turn), .35, sin(turn)).normalized()
    w = u.cross(V(0, 1)).normalized()
    v = w.cross(u)
    verts = [p + u * r, p + w * r, p - u * r, p - w * r, p + v * r * 1.15, p - v * r * 1.15]
    faces = []
    for i in range(4):
        faces += [(i, 4, (i + 1) % 4), ((i + 1) % 4, 5, i)]
    put(g, verts, faces, paint)


def sea_leaf(g, root, a, r, tilt, paint):
    """Round, kidney shaped leaf on a branch, its notch at ``root``."""
    out = ray(a, 1, -tilt * .2).normalized()
    side = ray(a + pi / 2)
    lift = side.cross(out).normalized()
    if lift.y < 0:
        lift = -lift
    normal_ = (lift + out * tilt).normalized()
    u = side
    v = normal_.cross(u).normalized()
    if v.dot(out) < 0:
        v = -v
    c = Vector(root) + v * r * .3
    outline = []
    for k in range(9):
        b = tau * k / 9
        f = .68 if k == 0 else 1.0
        outline.append(c + (u * sin(b) * 1.12 - v * cos(b)) * r * f + v * r * .35 + normal_ * (r * .12 * abs(sin(b))))
    disc(g, c + v * r * .2 - normal_ * r * .03, outline, paint, thick=r * .1, under=pick(TROPIC, 1.2))


SHRUBS = {'bush-round': bush_round, 'bush-tall': bush_tall, 'hedge': hedge, 'alien-bush': alien_bush,
          'hibiscus': hibiscus, 'sea-grape': sea_grape}
