"""Trees: one builder per species, each with its own trunk habit and crown (MIT)."""
from math import cos, sin, tau, pi
from mathutils import Vector
from plant_kit import (FOREST, BIRCH, PINE, SPRUCE, ACACIA, TROPIC, ALIEN, V, ray, patch, pick, put, shell,
    sweep, curve, limb, bark, trunk, lump, spindle, leaf, blade, disc)

OAK_BARK = ['#453428', '#564132', '#68503d', '#7b6149', '#8e7457']
PINE_BARK = ['#6b4434', '#86543b', '#a26844', '#ba7f52', '#cc9562']
ACACIA_BARK = ['#4d4034', '#5f5042', '#74614f', '#8a7560', '#9e8a72']
BAOBAB_BARK = ['#7a5d48', '#8d6e55', '#a18064', '#b39275', '#c2a286']
TROPIC_BARK = ['#55483a', '#695947', '#7e6c55', '#928065', '#a59377']
ALIEN_BARK = ['#3b2d55', '#4c3a6c', '#604a85', '#77609c', '#8f78b2']


def jit(rng, amount):
    return Vector((rng.uniform(-amount, amount), rng.uniform(-amount, amount) * .5, rng.uniform(-amount, amount)))


def bend(rng, a, b, amount, lift=0.0):
    """Gnarled three point path from a to b."""
    a, b = Vector(a), Vector(b)
    m = a.lerp(b, .5) + jit(rng, amount) + Vector((0, lift, 0))
    return [a, m, b]


def oak(g, rng):
    paint = bark(OAK_BARK, 2.1, 2.4, 3)
    trunk(g, [(0, 0, 0), (.08, .75, .03), (-.1, 1.4, -.02), (-.02, 1.95, .02)], .56, .37, paint, 10,
          flare=1.0, flare_height=.6, lobes=5, gnarl=.14)
    # Heavy limbs fork low and carry the crown; each ends inside a leaf mass.
    limbs = [((-.05, 1.55, 0), (-1.95, 2.95, .45), .27), ((0, 1.7, 0), (1.9, 3.05, .65), .28),
             ((-.03, 1.75, 0), (.35, 3.0, -1.75), .24), ((-.05, 1.85, .02), (-.55, 3.3, 1.55), .22),
             ((-.04, 1.9, 0), (.2, 4.35, .1), .28)]
    ends = []
    for start, end, r in limbs:
        start, end = Vector(start), Vector(end)
        m1 = start.lerp(end, .35) + jit(rng, .18) + Vector((0, -.12, 0))
        m2 = start.lerp(end, .7) + jit(rng, .2) + Vector((0, .14, 0))
        pts = limb(g, [start, m1, m2, end], r, r * .38, paint, 6, 2, cap0=False)
        ends.append(end)
        side = Vector((-(end - start).z, 0, (end - start).x)).normalized()
        fork = pts[3]
        twig = fork + side * rng.choice((-.8, .8)) + Vector((0, .75, 0))
        limb(g, bend(rng, fork, twig, .15), r * .45, r * .16, paint, 5, 2, cap0=False)
        ends.append(twig)
    crown = [((-2.05, 3.15, .45), 1.02, .72), ((2.05, 3.25, .7), 1.08, .74), ((.4, 3.25, -1.85), 1.05, .72),
             ((-.6, 3.5, 1.65), 1.0, .75), ((.15, 4.6, .05), 1.35, .95), ((-1.15, 4.1, -.75), 1.1, .8),
             ((1.15, 4.15, -.55), 1.08, .8), ((.75, 4.0, 1.05), 1.0, .75), ((-1.2, 3.95, .65), .95, .72),
             ((1.55, 3.3, -.95), .82, .6), ((-1.6, 3.05, -.95), .8, .58)]
    for p, r, h in crown:
        lump(g, p, (r, h, r), rng, FOREST, spikes=29, offset=(p[1] - 3.8) * .45, noise=.17, under=.5)
    for p, r, h in crown[:4] + crown[9:]:  # loose sprigs below the rim
        for _ in range(3):
            a = rng.uniform(0, tau)
            q = Vector(p) + ray(a, r * .62, -h * .25)
            leaf(g, q, ray(a, 1, -.55), .38, .24, pick(FOREST, 1 + rng.randrange(2)))


def birch(g, rng):
    white = ['#b9b6aa', '#d3d0c2', '#e6e3d5', '#f2efe2']

    def mark(i, k, c):
        if c.y < .2 + .35 * max(0, patch((c.x * 9, k * 1.9, c.z * 9), 1.0)):
            return pick(['#4a453d', '#615b50', '#7b7466'], 1 + 1.5 * patch(c, 11) + (k % 2) * .6)
        n = patch((c.x * 3 + k * 1.7, c.y * 1.3, c.z * 3), 4.3, 1.0)
        if i % 3 == 1 and n > .12 or n > .72:
            return '#3b3a36'
        return pick(white, 2 + 1.2 * patch(c, 2.2))

    path = curve([(0, 0, 0), (.12, 1.5, 0), (.02, 3.0, .06), (.17, 4.4, -.02), (.08, 5.75, .02)], 3)
    pts, radii = [], []
    for i, (a, b) in enumerate(zip(path, path[1:])):
        for f in (0, .42, .58):
            p = a.lerp(b, f)
            pts.append(p)
            t = p.y / 5.75
            r = .165 * (1 - t) + .03
            if p.y < .3:
                r *= 1 + (.3 - p.y) * .9
            radii.append(r)
    pts.append(path[-1])
    radii.append(.028)
    sweep(g, pts, radii, mark, 8, lambda a, i: 1 + (.14 * max(0, cos(3 * a + 1)) if pts[i].y < .1 else 0))
    boughs = [(2.5, 2.4, 1.15, 3.55), (3.0, 5.5, 1.05, 3.95), (3.5, .6, .95, 4.5), (3.9, 3.7, 1.0, 4.85),
              (4.4, 1.6, .75, 5.35), (4.7, 4.6, .7, 5.55)]
    masses = []
    for y, a, reach, top in boughs:
        start = Vector((.09, y, 0))
        end = start + ray(a, reach, top - y)
        mid = start + ray(a, reach * .45, (top - y) * .7)
        limb(g, [start, mid, end], .055, .018, mark, 5, 2, cap0=False)
        masses.append((end, .5 + .12 * rng.random()))
        masses.append((mid + Vector((0, .2, 0)) + jit(rng, .12), .32))
    masses += [(Vector((.08, 6.02, .02)), .5), (Vector((-.25, 5.45, .2)), .46)]
    for i, (p, r) in enumerate(masses):
        small = r < .4
        r *= .9
        lump(g, p, (r, r * .95, r), rng, BIRCH, spikes=12 if small else 22, level=0 if small else 1,
             noise=.28, under=.7, spike=.55, droop=.9, offset=(p.y - 4.6) * .4)
    # Weeping twigs with single leaves give the light, airy outline.
    for i, (p, r) in enumerate([m for m in masses if m[1] >= .4] * 2):
        a = i * 2.4
        q = p + ray(a, r * .55, -r * .25)
        tip = q + ray(a, .14, -.42 - .25 * rng.random())
        sweep(g, [q - ray(a, .12), q + ray(a, .12, -.12), tip], [.012, .01, .006], pick(BIRCH, 0), 3)
        for j, f in enumerate((.55, 1.0)):
            at = q.lerp(tip, f)
            leaf(g, at, ray(a + (j * 2 - 1) * .9, .5, -.85), .24, .15, pick(BIRCH, 2 + rng.randrange(2)),
                 up=ray(a))


def pine(g, rng):
    """Scots pine: tall bare reddish stem, flat needle clouds high up."""
    lower = bark(OAK_BARK, 1.8, 2.2, 3)
    upper = bark(PINE_BARK, 2.0, 2.0, 3)
    trunk(g, [(0, 0, 0), (.02, 1.6, 0), (-.14, 3.2, .05), (.05, 4.8, -.03), (.14, 6.3, .02)], .34, .09,
          lambda i, k, c: (lower if c.y < 2.3 + .9 * patch((c.x * 14, k * 2.3, c.z * 14), 1.0) else upper)(i, k, c), 9,
          flare=.7, flare_height=.4, lobes=5, gnarl=.05, steps=2)
    for y, a, length in ((2.35, .7, .55), (3.0, 3.9, .7), (3.55, 2.2, .4)):
        s = Vector((-.06, y, 0))
        limb(g, [s, s + ray(a, length * .6, .02), s + ray(a, length, -.14)], .06, .012, upper, 4, 2, cap0=False)
    pads = [(3.75, .4, 1.5, 4.25, .9), (4.2, 2.9, 1.55, 4.7, .95), (4.55, 5.0, 1.35, 5.2, .9),
            (5.1, 1.6, 1.1, 5.75, .85), (5.3, 3.9, 1.0, 6.0, .78), (5.7, 6.0, .75, 6.45, .68)]
    for y, a, reach, top, r in pads:
        s = Vector((0, y - .35, 0))
        e = s + ray(a, reach, top - y + .2)
        limb(g, [s, s + ray(a, reach * .55, (top - y) * .2), e], .085, .03, upper, 5, 2, cap0=False)
        lump(g, e + Vector((0, .1, 0)), (r, r * .46, r), rng, PINE, spikes=30, under=.45, noise=.2,
             spike=.36, droop=-.45, offset=(top - 5.3) * .5)
        side = e - ray(a, reach * .42, .02) + ray(a + pi / 2, .38)
        lump(g, side + Vector((0, .12, 0)), (r * .55, r * .3, r * .55), rng, PINE, spikes=14, under=.5,
             spike=.45, droop=-.5, offset=(top - 5.3) * .5 - .2)
    lump(g, (.14, 6.55, 0), (.72, .5, .72), rng, PINE, spikes=30, under=.45, spike=.42, droop=-.7, offset=.5)


def spruce(g, rng):
    """Conical spruce built from drooping, saw toothed branch sprays."""
    trunk(g, [(0, 0, 0), (0, 2.0, 0), (0, 6.0, 0)], .2, .025, bark(OAK_BARK, 1.6, 2.2), 7, flare=.8,
          flare_height=.35, gnarl=.03, steps=1)
    whorls = 12
    for w in range(whorls):
        t = w / (whorls - 1)
        y = .85 + 4.82 * t ** .92
        length = 1.55 * (1 - t) ** .85 + .3
        count = 9 if w < 4 else 7 if w < 8 else 6
        for k in range(count):
            a = tau * k / count + w * 1.19 + rng.uniform(-.13, .13)
            run = length * rng.uniform(.84, 1.12)
            base = Vector((0, y + .3 + rng.uniform(-.06, .06), 0))
            spine = [base + ray(a, run * f, -run * (.46 * f - .2 * f ** 3)) for f in (0, .34, .55, .74, .9)]
            spine.append(base + ray(a, run * 1.04, -run * .2))
            wide = run * (.27 if w < 8 else .33)
            widths = [wide * f for f in (.34, 1.0, .58, .72, .38, 0)]
            tooth = [ray(a, 1).dot(ray(a, 1)) * s * run for s in (0, .1, -.02, .09, 0, 0)]
            tone = (t * 1.3 - .55) + rng.uniform(-.25, .25)
            blade(g, spine, widths,
                  lambda f, top, tone=tone: pick(SPRUCE, (1.6 + 2.0 * f + tone) if top else .3),
                  keel=.42, shift=tooth)
    # Dark inner core closes the gaps next to the stem.
    for y, r, h in ((1.0, .62, 1.3), (2.1, .5, 1.3), (3.2, .38, 1.2), (4.2, .27, 1.1), (4.85, .2, .95)):
        ring = [ray(tau * k / 8 + y, r * rng.uniform(.85, 1.15), y + rng.uniform(-.08, .08)) for k in range(8)]
        verts = ring + [Vector((0, y + h, 0)), Vector((0, y + .25, 0))]
        faces = [(k, 8, (k + 1) % 8) for k in range(8)] + [(k, (k + 1) % 8, 9) for k in range(8)]
        shell(g, verts, faces, lambda c, n: pick(SPRUCE, .6 + .8 * n.y))
    for k in range(5):
        a = k * tau / 5
        spine = [Vector((0, 6.02, 0)), Vector((0, 5.98, 0)) + ray(a, .14), Vector((0, 5.8, 0)) + ray(a, .26)]
        blade(g, spine, [.06, .08, 0], pick(SPRUCE, 3.4 + .4 * sin(k)), keel=.45)
    spindle(g, (0, 5.78, 0), (0, 6.45, 0), .12, pick(SPRUCE, 4))


def acacia(g, rng):
    """Umbrella thorn: forked stem, flat crown in thin layers."""
    paint = bark(ACACIA_BARK, 2.0, 2.0, 3)
    trunk(g, [(0, 0, 0), (-.12, .6, 0), (-.05, 1.15, .02)], .33, .23, paint, 9, flare=1.0, flare_height=.4,
          gnarl=.09)
    forks = [((-.05, 1.0, 0), (-1.3, 2.35, .2), .17), ((-.05, 1.05, 0), (1.0, 2.6, .35), .18),
             ((-.05, 1.05, 0), (.15, 2.5, -.95), .14)]
    pads = [(-2.3, 3.85, .5, 1.35), (-1.0, 4.3, -.55, 1.25), (-.55, 3.65, 1.55, 1.05), (.6, 4.5, .45, 1.45),
            (2.1, 3.95, .8, 1.3), (2.0, 4.25, -.75, 1.05), (.1, 3.8, -1.9, 1.15), (-1.95, 3.45, -1.05, .85)]
    owner = [0, 2, 0, 1, 1, 1, 2, 0]
    for start, end, r in forks:
        limb(g, bend(rng, start, end, .14, -.14), r, r * .62, paint, 7, 3, cap0=False)
    for (x, y, z, r), f in zip(pads, owner):
        s = Vector(forks[f][1])
        e = Vector((x, y - .12, z))
        limb(g, [s, s.lerp(e, .5) + Vector((0, -.05, 0)) + jit(rng, .14), e], .085, .03, paint, 5, 2, cap0=False)
        lump(g, (x, y, z), (r, .34, r * .92), rng, ACACIA, spikes=30, under=.3, noise=.2, spike=.24, droop=.25,
             offset=(y - 4.0) * 1.0)
        lump(g, (x + rng.uniform(-.3, .3), y + .2, z + rng.uniform(-.3, .3)), (r * .55, .22, r * .55), rng,
             ACACIA, spikes=12, level=1, under=.5, spike=.22, offset=.8)


def baobab(g, rng):
    """Bottle trunk with a sparse crown of stubby, root like branches."""
    soft = bark(BAOBAB_BARK, 2.3, 1.3)

    def paint(i, k, c):
        return pick(BAOBAB_BARK, 2.9 - 1.5 * (k % 2) + 1.2 * patch((c.x * 2, c.y * .6, c.z * 2), 1.4))

    top = 3.7
    path = [(0, 0, 0), (0, .2, 0), (.02, .7, 0), (.03, 1.5, .02), (-.02, 2.4, 0), (-.04, 3.05, 0),
            (-.02, 3.5, 0), (0, top + .12, 0)]
    radii = [1.17, 1.0, 1.09, 1.18, .92, .66, .56, .34]
    sweep(g, path, radii, paint, 16,
          lambda a, i: 1 + (.13 if i == 0 else .05) * max(0, cos(5 * a + .6)) ** 2 + .04 * sin(3 * a + i * .7)
          - .065 * (int(round(a / (tau / 16))) % 2))
    for k in range(5):
        a = k * tau / 5 + .5
        limb(g, [ray(a, .7, .62), ray(a + .06, 1.2, .2), ray(a + .2, 1.75, .045)], .36, .045, soft, 6, 3)
    paint = soft
    arms = [(0.3, 2.35, 4.85), (1.55, 2.0, 5.35), (2.7, 2.45, 4.6), (3.85, 2.1, 5.15), (5.1, 2.2, 4.75),
            (.9, .7, 5.85), (3.3, .8, 5.7)]
    for a, reach, y in arms:
        s = ray(a, .25, 3.45)
        elbow = ray(a, reach * .55, y - .7 + rng.uniform(-.1, .1))
        e = ray(a + rng.uniform(-.15, .15), reach, y - .25)
        limb(g, [s, elbow, e], .3 if reach > 1 else .26, .1, paint, 6, 2, cap0=False)
        tips = [e]
        for side in (-1, 1):
            base = elbow.lerp(e, .45)
            tip = base + ray(a + side * 1.25, .55, .42)
            limb(g, [base, base.lerp(tip, .5) + jit(rng, .07), tip], .09, .035, paint, 4, 2, cap0=False)
            tips.append(tip)
        for i, p in enumerate(tips):
            r = .56 if i == 0 else .36
            lump(g, p + Vector((0, .1, 0)), (r, r * .55, r), rng, ACACIA,
                 spikes=11 if i == 0 else 7, level=1 if i == 0 else 0, under=.55, spike=.4,
                 offset=.4)


def alien_tree(g, rng):
    """Two twisted stems, curled boughs, parasol crowns and glowing drops."""
    paint = bark(ALIEN_BARK, 2.3, 2.6)
    for phase in (0, pi):
        path = [ray(phase + h * 1.55, .3 * (1 - h / 5) + .07, h) for h in (0, .5, 1.1, 1.8, 2.5, 3.2)]
        trunk(g, path, .23, .12, paint, 7, flare=1.2, flare_height=.4, lobes=3, gnarl=.05, steps=2, seed=phase)
    caps = [((0, 4.75, .05), 1.2, .62), ((-1.35, 3.75, .55), .82, .42), ((1.4, 3.55, .2), .9, .45),
            ((.3, 3.2, -1.35), .72, .38), ((.2, 3.0, 1.3), .6, .32)]
    for i, (p, r, h) in enumerate(caps):
        p = Vector(p)
        start = Vector((0, 2.7 + .1 * i, 0)) if i else Vector((0, 3.05, 0))
        elbow = start.lerp(p, .6) + Vector((0, .55, 0)) if i else Vector((.3, 3.9, 0))
        limb(g, [start, elbow, p + Vector((0, -.05, 0))], .14 if i else .18, .06, paint, 6, 3, cap0=False)
        gills = parasol(g, p, r, h, rng)
        for k in range(3 if r > .7 else 2):
            a = k * tau / 3 + i
            top = gills[int(a / tau * len(gills)) % len(gills)]
            low = top + Vector((0, -.45 - .35 * rng.random(), 0))
            sweep(g, [top, top.lerp(low, .5) + ray(a, .07), low], [.016, .012, .01], pick(ALIEN, 2), 3)
            drop(g, low + Vector((0, -.09, 0)), .11, '#59e8d8')
    for k in range(5):
        a = k * tau / 5 + .7
        s = ray(a, .25, .25)
        limb(g, [s, ray(a, .75, .45), ray(a, .95, .85), ray(a + .25, .78, 1.0)], .07, .012, paint, 4, 3)


def parasol(g, p, r, h, rng, ramp=ALIEN, sides=14):
    """Tilted, lumpy cap with a curled, scalloped rim, gills and glowing warts."""
    rings = [(.92, -.3), (1.0, .06), (.8, .55), (.45, .92)]
    lean = Vector((p.x, 0, p.z)) * .16
    tilt = lambda q: q + Vector((0, -(q.x - p.x) * lean.x - (q.z - p.z) * lean.z, 0))
    verts = []
    for j, (f, up) in enumerate(rings):
        for k in range(sides):
            a = tau * k / sides
            if j < 2:
                wave = 1.0 + (.14 if k % 2 == 0 else -.07) + rng.uniform(-.03, .03)
                y = h * up - (h * .34 if k % 2 == 0 else 0)
            else:
                wave, y = 1.0 + rng.uniform(-.09, .09), h * up + rng.uniform(-.08, .08) * h
            verts.append(tilt(p + ray(a, r * f * wave, y)))
    top = len(verts)
    verts.append(tilt(p + Vector((0, h * 1.02, 0))))
    under = len(verts)
    verts.append(tilt(p + Vector((0, h * .2, 0))))
    inner = len(verts)
    verts += [tilt(p + ray(tau * k / sides, r * .5, h * .0 + (.1 if k % 2 else -.04) * r)) for k in range(sides)]
    faces, paints = [], []
    for j in range(len(rings) - 1):
        for k in range(sides):
            a, b = j * sides + k, j * sides + (k + 1) % sides
            faces.append((a, a + sides, b + sides, b))
            c = (verts[a] + verts[b]) / 2
            paints.append(pick(ramp, min(2, (0, .9, 1.6)[j] + .8 * patch(c, 3.2) + .2)))
    last = (len(rings) - 1) * sides
    for k in range(sides):
        k1 = (k + 1) % sides
        faces += [(last + k, top, last + k1), (k, k1, inner + k1, inner + k), (inner + k, inner + k1, under)]
        paints += [pick(ramp, min(2, 1.6 + patch(verts[last + k], 4))), pick(ramp, 2), pick(ramp, 2)]
    put(g, verts, faces, paints)
    for i in range(int(4 + r * 5)):
        k = (i * 5 + rng.randrange(3)) % sides
        j = 1 + i % 2
        a, b = verts[j * sides + k], verts[(j + 1) * sides + (k + 1) % sides]
        c = a.lerp(b, .5)
        out = (c - p).normalized()
        wart(g, c, out, r * rng.uniform(.065, .11))
    return verts[inner:inner + sides]


def wart(g, c, out, size):
    """Glowing low dome seated on a cap."""
    side = out.orthogonal().normalized()
    other = out.cross(side)
    n = 6
    ring = [c + (side * cos(tau * k / n) + other * sin(tau * k / n)) * size - out * size * .3 for k in range(n)]
    verts = ring + [c + out * size * .55, c - out * size * .6]
    faces = [(k, (k + 1) % n, n) for k in range(n)] + [((k + 1) % n, k, n + 1) for k in range(n)]
    put(g, verts, faces, '#59e8d8', material=3)


def drop(g, p, r, paint):
    """Small glowing fruit (octahedron, light material)."""
    p = Vector(p)
    verts = [p + V(r), p + V(0, 0, r), p + V(-r), p + V(0, 0, -r), p + V(0, r * 1.6), p + V(0, -r)]
    faces = []
    for i in range(4):
        faces += [(i, 4, (i + 1) % 4), ((i + 1) % 4, 5, i)]
    put(g, verts, faces, paint, material=3)


def banyan(g, rng):
    """Wide umbrella crown on fused trunks, held up by rooted aerial pillars."""
    paint = bark(TROPIC_BARK, 2.0, 3.0, 2)
    trunk(g, [(0, 0, 0), (.05, 1.05, .02), (-.02, 2.1, 0), (0, 2.75, 0)], .5, .36, paint, 10, flare=1.1,
          flare_height=.6, lobes=5, gnarl=.24, steps=2)
    # Old aerial roots have grown into side trunks that melt into the main stem.
    for a, reach, r in ((.3, .5, .19), (1.45, .44, .15), (2.55, .52, .2), (3.8, .46, .16), (5.05, .54, .19)):
        limb(g, [ray(a + .5, .18, 2.7), ray(a + .25, .4, 1.9), ray(a, reach, 1.0), ray(a - .1, reach + .12, .3),
                 ray(a - .12, reach + .42, .0)], r, r * .8, paint, 5, 1)
    crown = [((-1.55, 3.55, .5), .92, .5), ((-1.0, 3.7, -1.05), .95, .54), ((.35, 3.6, -1.5), .92, .5),
             ((1.5, 3.65, -.7), .95, .54), ((1.45, 3.5, .75), .95, .5), ((.15, 3.6, 1.45), .98, .52),
             ((-.75, 4.4, .55), 1.02, .62), ((.75, 4.5, .45), 1.05, .64), ((.05, 4.45, -.75), 1.08, .64),
             ((.0, 5.05, .0), .95, .58)]
    for i, (p, r, h) in enumerate(crown):
        p = Vector(p)
        if i < 6:                                           # boughs reach far out under the crown
            s = Vector((0, 2.1 + .08 * (i % 3), 0))
            limb(g, [s, Vector((p.x * .45, p.y - .75, p.z * .45)), Vector((p.x * .9, p.y - .1, p.z * .9))],
                 .17, .06, paint, 5, 1, cap0=False)
        lump(g, p, (r, h, r), rng, TROPIC, spikes=20 if i < 6 else 15, under=.4, noise=.18, spike=.36,
             offset=(p.y - 4.15) * .9)
    # Pillar roots: from the boughs straight to the ground, thickened where they stand.
    for x, z, y, r, wob in ((-1.3, .4, 3.4, .075, .1), (1.25, .62, 3.35, .085, -.08), (.25, -1.25, 3.45, .075, .1),
                            (.12, 1.2, 3.4, .07, -.08), (-.85, -.85, 3.5, .06, .08), (1.22, -.55, 3.5, .06, .06)):
        path = [Vector((x, y, z)), Vector((x + wob, y * .62, z - wob * .6)),
                Vector((x - wob * .3, y * .26, z + wob * .3)), Vector((x * 1.05, 0, z * 1.05))]
        sweep(g, path, [r * .7, r * .65, r * .9, r * 2.1], paint, 5)
    # Young ones still dangle in small groups.
    for i, (x, z, y, drop_) in enumerate(((-1.75, .25, 3.45, 1.35), (-1.6, .55, 3.4, .95), (1.7, .4, 3.45, 1.2),
                                          (1.62, -.95, 3.5, 1.0), (.55, -1.75, 3.5, 1.25), (.3, -1.62, 3.45, .8),
                                          (-.2, 1.72, 3.5, 1.15), (.42, 1.66, 3.45, .85))):
        sweep(g, [Vector((x, y, z)), Vector((x + .03, y - drop_ * .55, z)), Vector((x, y - drop_, z))],
              [.026, .02, .006], pick(TROPIC_BARK, 2 + i % 2), 3)


def mangrove(g, rng):
    """Stilt rooted tree of the tide line."""
    paint = bark(TROPIC_BARK, 1.6, 2.6)
    sweep(g, curve([(.05, .95, 0), (-.04, 1.7, 0), (.08, 2.6, .03), (0, 3.55, 0)], 2),
          [.12, .2, .19, .17, .16, .14, .11], paint, 8)
    for k in range(10):
        a = k * tau / 10 + rng.uniform(-.18, .18)
        high = 1.15 + (k % 3) * .38
        out = rng.uniform(1.05, 1.55) + (k % 3) * .12
        path = [Vector((0, high, 0)), ray(a, out * .45, high + .22), ray(a, out * .82, high * .6),
                ray(a + .06, out, 0)]
        pts = limb(g, path, .09, .05, paint, 5, 2)
        if k % 2 == 0:
            s = pts[3]
            limb(g, [s, s + ray(a + .5, .18, -.3), ray(a + .32, out * .92, 0)], .045, .028, paint, 4, 2)
    for k in range(14):  # breathing roots poking out of the mud
        a = k * 2.4
        base = ray(a, .35 + .09 * (k % 8), 0)
        spindle(g, base, base + Vector((0, .16 + .12 * rng.random(), 0)), .035, pick(TROPIC_BARK, 1))
    crown = [((-1.25, 3.95, .25), .95, .62), ((1.3, 4.1, .35), 1.0, .66), ((.1, 4.3, -1.1), .95, .62),
             ((-.55, 5.0, -.2), 1.05, .72), ((.6, 5.2, .15), 1.0, .72), ((0, 5.75, 0), .8, .6),
             ((.15, 3.8, 1.15), .82, .55), ((-.85, 4.45, .85), .7, .5)]
    for i, (p, r, h) in enumerate(crown):
        p = Vector(p)
        s = Vector((0, 2.75 + .1 * (i % 4), 0))
        limb(g, [s, s.lerp(p, .55) + Vector((0, .25, 0)), p], .09, .03, paint, 5, 2, cap0=False)
        lump(g, p, (r, h, r), rng, TROPIC, spikes=22, under=.5, noise=.19, spike=.34,
             offset=(p.y - 4.6) * .6)
    for i, (p, r, h) in enumerate(crown[:3] + crown[6:]):  # hanging seedlings
        for k in range(2):
            a = i * 1.7 + k * 2.3
            top = Vector(p) + ray(a, r * .5, -h * .3)
            low = top + Vector((0, -.62, 0))
            sweep(g, [top, top.lerp(low, .55), low], [.014, .03, .004], pick(['#6f9a3a', '#8db346'], k), 4)


def breadfruit(g, rng):
    """Rounded crown of big lobed leaves in rosettes, heavy knobbly fruit."""
    paint = bark(TROPIC_BARK, 2.4, 2.0)
    trunk(g, [(0, 0, 0), (.07, .9, 0), (-.02, 1.75, .02)], .28, .2, paint, 8, flare=.8, flare_height=.4,
          gnarl=.08, steps=2)
    tips = []
    for a, reach, y in ((.2, 1.1, 2.75), (1.3, 1.02, 3.05), (2.4, 1.12, 2.7), (3.5, 1.04, 3.1), (4.55, 1.1, 2.72),
                        (5.6, 1.0, 3.0), (.9, .55, 3.8), (3.0, .58, 3.85), (5.0, .55, 3.75), (0, .02, 4.35)):
        e = ray(a, reach, y)
        if reach > .1:
            limb(g, [Vector((0, 1.55, 0)), ray(a, reach * .4, y - .62), e], .11, .045, paint, 5, 1, cap0=False)
        else:
            limb(g, [Vector((0, 1.7, 0)), Vector((.05, 3.0, 0)), e], .16, .05, paint, 5, 1, cap0=False)
        tips.append((e, a))
    for i, (e, a) in enumerate(tips):
        top = i == len(tips) - 1
        # A dark leafy heart closes the crown behind the big leaves.
        lump(g, e - Vector((0, .3 if top else .14, 0)), (.42, .24, .42), rng, TROPIC, level=0, spikes=8, noise=.2, spike=.5, offset=-1.1)
        count = 6 if i > 5 else 5
        for k in range(count):
            b = a + k * tau / count + rng.uniform(-.16, .16)
            inward = 0 if top else max(0.0, -cos(b - a))
            rise = .3 * inward + (.12 if k % 2 else -.12)
            lobed_leaf(g, e + ray(b, .06), b, rng.uniform(.88, 1.04) - .2 * inward, -.22 + rise,
                       pick(TROPIC, 1.5 + (k % 3) * .8 + (e.y - 3.2) * 1.1))
    for i, turn in ((0, 1.1), (1, -1.0), (2, .9), (3, 1.2), (4, -.9), (5, -1.1)):
        e, a = tips[i]
        fruit(g, e + ray(a + turn, .34, -.36), .17 + .03 * (i % 2), rng)


def lobed_leaf(g, base, a, length, drop_, paint):
    """Large leaf with cut lobes, folded along the midrib."""
    base = Vector(base)
    d = ray(a, 1, drop_).normalized()
    side = d.cross(Vector((0, 1, 0))).normalized()
    profile = [(-.03, .03), (.2, .42), (.33, .2), (.48, .54), (.6, .25), (.74, .45), (.83, .2), (1.0, 0)]

    def at(t, w, s):
        lift = .12 * sin(t * pi) + (w * .25)
        return base + d * (length * t) + side * (length * w * s * .95) + Vector((0, length * (lift - .18 * t * t), 0))

    outline = [at(t, w, 1) for t, w in profile] + [at(t, w, -1) for t, w in reversed(profile[:-1])]
    disc(g, at(.42, 0, 1) + Vector((0, length * .015, 0)), outline, paint, thick=.016 * length,
         under=pick(TROPIC, .7))


def fruit(g, p, r, rng):
    """Knobbly oval breadfruit."""
    from plant_kit import ICO
    verts, faces = ICO[1]
    pts = [Vector(p) + Vector((v.x * r, v.y * r * 1.2, v.z * r)) * (1.12 if i >= 12 else .95)
           for i, v in enumerate(verts)]
    shell(g, pts, faces, lambda c, n: pick(['#7d9130', '#9aab39', '#b6c04a', '#cfcf62'], 1.6 + 1.6 * n.y))


TREES = {'oak': oak, 'birch': birch, 'pine': pine, 'spruce': spruce, 'acacia': acacia, 'baobab': baobab,
         'alien-tree': alien_tree, 'banyan': banyan, 'mangrove': mangrove, 'breadfruit': breadfruit}
