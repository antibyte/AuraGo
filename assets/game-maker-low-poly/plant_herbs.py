"""Grasses, flowers, reeds, ferns and kelp: bent solid blades of varied height (MIT)."""
from math import cos, sin, tau, pi
from mathutils import Vector
from plant_kit import (shell, shade, MEADOW, STRAW, SEAWEED, KELP, V, ray, pick, put, sweep, curve, spindle,
    leaf, blade, rock)

SAND_STONE = ['#6c5c48', '#827058', '#98866a', '#ad9b7c', '#c2b191']


def tuft(g, rng, center, count, height, spread, width, ramp, bend=.7, lean=0.0, segments=3, tone=0.0,
         keel=.45):
    """Blades fanning from one root, each arching its own way."""
    center = Vector(center)
    for i in range(count):
        a = i * 2.39996 + rng.uniform(-.25, .25)
        f = ((i + .5) / count) ** .5  # inner blades stand, outer ones lie back
        h = height * rng.uniform(.62, 1.15) * (1.12 - .38 * f)
        run = spread * (.22 + .85 * f) * rng.uniform(.7, 1.2)
        base = center + ray(a, spread * .2 * f)
        spine = []
        for k in range(segments + 1):
            t = k / segments
            y = h * (t * (1 + bend * f) - bend * f * t * t)
            spine.append(base + ray(a, run * t ** 1.5, max(0.0, y)) + V(lean * t * t))
        widths = [width * w for w in (.75, 1.0, .82, .62, .45)][:segments] + [0]
        k0 = 1.1 + rng.randrange(3) * .65 + tone
        blade(g, spine, widths, lambda t, top, k0=k0: pick(ramp, k0 + 1.6 * t - (0 if top else 1.2)),
              keel=keel, side=ray(a + pi / 2))


def seed_head(g, p, direction, length, paint, grains=7):
    """Ear of grass: overlapping pointed grains round the stalk tip."""
    d = Vector(direction).normalized()
    side = d.orthogonal().normalized()
    other = d.cross(side)
    for k in range(grains):
        a = k * 2.4
        s = Vector(p) + d * (length * k / grains)
        out = side * cos(a) + other * sin(a)
        spindle(g, s, s + d * (length * .42) + out * (length * .14), length * .075, paint)


def stalk(g, base, tip, bow, r, paint, sides=3):
    base, tip = Vector(base), Vector(tip)
    mid = base.lerp(tip, .55) + Vector(bow)
    sweep(g, [base, mid, tip], [r, r * .85, r * .6], paint, sides)
    return (tip - mid).normalized()


def grass_short(g, rng):
    """Dense lawn tuft with a few small daisies of clover."""
    for x, z, n, h in ((0, 0, 30, .23), (-.24, .14, 19, .17), (.25, .1, 19, .18), (.05, -.26, 17, .15),
                       (-.14, -.2, 10, .12), (.1, .28, 10, .11)):
        tuft(g, rng, (x, 0, z), n, h, .19, .017, MEADOW, bend=.55, segments=2, tone=h * 4 - .7)


def grass_tall(g, rng):
    """Meadow clump with feathery ears above the leaves."""
    for x, z, n, h in ((0, 0, 20, .56), (-.3, .2, 11, .4), (.3, .14, 11, .45), (.04, -.34, 10, .36)):
        tuft(g, rng, (x, 0, z), n, h, .3, .019, MEADOW, bend=.75, segments=3, tone=h - .4)
    for i in range(9):
        a = i * 2.39996
        base = ray(a, .06 + .025 * i)
        h = rng.uniform(.5, .66)
        tip = base + ray(a, rng.uniform(.06, .17), h)
        d = stalk(g, base, tip, ray(a, -.02, .02), .008, pick(STRAW, 1))
        seed_head(g, tip - d * .12, d, .13, pick(STRAW, 3 + (i % 2)), 6)


def mound(g, rng, rx, rz, height, ramp, sides=13):
    """Low closed sand heap with a wavy shore line, resting on the ground."""
    wave = [rng.uniform(.82, 1.16) for _ in range(sides)]
    rings = ((1.0, 0.0), (.76, .55), (.42, .9))
    verts = []
    for f, up in rings:
        for k in range(sides):
            a = tau * (k + .5 * (up > .5 and up < .8)) / sides
            verts.append(V(cos(a) * rx * f * wave[k], height * up * rng.uniform(.8, 1.15), sin(a) * rz * f * wave[k]))
    top, under = len(verts), len(verts) + 1
    verts += [V(.02, height, -.01), V(0, 0, 0)]
    faces = []
    for j in range(len(rings) - 1):
        for k in range(sides):
            a, b = j * sides + k, j * sides + (k + 1) % sides
            faces += [(a, a + sides, b), (b, a + sides, b + sides)]
    last = (len(rings) - 1) * sides
    for k in range(sides):
        faces += [(last + k, top, last + (k + 1) % sides), (k, (k + 1) % sides, under)]
    shell(g, verts, faces, lambda c, n: shade(ramp, c, .9 * n.y, 0.0, 2.5))


def beach_grass(g, rng):
    """Marram: wiry pale blades swept by the wind, on a little sand hump."""
    part = g.part
    g.part = 'bed'
    mound(g, rng, .47, .47, .095, ['#a58e64', '#b7a074', '#c9b386', '#d8c497', '#e5d3a8'], 15)
    g.part = part
    for x, z, n, h in ((0, 0, 22, .55), (-.27, .16, 11, .38), (.26, -.1, 11, .42), (.05, -.32, 8, .28)):
        tuft(g, rng, (x, 0, z), n, h, .34, .011, STRAW, bend=.9, lean=.16, segments=3, tone=-.2, keel=.6)
    for i in range(6):
        a = i * 2.39996
        base = ray(a, .03 + .022 * i)
        tip = base + ray(a, .09, rng.uniform(.48, .62)) + V(.14)
        d = stalk(g, base, tip, V(-.05, .03), .007, pick(STRAW, 2))
        seed_head(g, tip - d * .13, d, .15, pick(STRAW, 4), 6)


def daisy(g, rng, top, r, tilt, petals, inner):
    top = Vector(top)
    up = (V(0, 1) + Vector(tilt)).normalized()
    side = up.orthogonal().normalized()
    other = up.cross(side)
    for k in range(7):
        a = tau * k / 7
        d = side * cos(a) + other * sin(a)
        s = up.cross(d)
        verts = [top + d * r * .18, top + d * r * .7 + s * r * .3 + up * r * .1,
                 top + d * r * .7 - s * r * .3 + up * r * .1, top + d * r * 1.08 + up * r * .06]
        put(g, verts + [top + d * r * .7 + up * r * .2], [(0, 4, 1), (1, 4, 3), (3, 4, 2), (2, 4, 0),
                                                           (0, 1, 3), (0, 3, 2)],
            [petals[k % 2]] * 4 + [petals[1]] * 2)
    ring = [top + (side * cos(tau * k / 6) + other * sin(tau * k / 6)) * r * .3 for k in range(6)]
    verts = ring + [top + up * r * .26, top - up * r * .08]
    put(g, verts, [(k, (k + 1) % 6, 6) for k in range(6)] + [((k + 1) % 6, k, 7) for k in range(6)],
        [inner[k % 2] for k in range(6)] + [inner[1]] * 6)


def cup(g, rng, top, r, tilt, petals, heart):
    """Poppy or tulip: five broad petals forming a bowl."""
    top = Vector(top)
    up = (V(0, 1) + Vector(tilt)).normalized()
    side = up.orthogonal().normalized()
    other = up.cross(side)
    for k in range(5):
        a = tau * k / 5
        d = side * cos(a) + other * sin(a)
        leaf(g, top, d + up * .85, r * 1.25, r * 1.35, petals[k % 2], up=up - d * .6, fold=.14, bend=-.05,
             rib=petals[2])
    for k in range(4):
        a = tau * k / 4 + .4
        spindle(g, top, top + up * r * .6 + (side * cos(a) + other * sin(a)) * r * .2, r * .1, heart)


def spike(g, rng, base, top, paints):
    """Lupine like candle of small blossoms."""
    base, top = Vector(base), Vector(top)
    for k in range(18):
        f = k / 18
        a = k * 2.39996
        p = base.lerp(top, f)
        r = .055 * (1 - f) + .018
        spindle(g, p, p + ray(a, r, -.004), r * .42, pick(paints, f * 3 + (k % 2) * .6))
    spindle(g, top, top + V(0, .05), .014, paints[-1])


def flowers(g, rng):
    """Meadow patch: white daisies, red poppies and blue lupines."""
    green = lambda i, k, c: pick(MEADOW, .8 + c.y * 3)
    for x, z, n, h in ((0, 0, 10, .24), (-.34, .2, 6, .18), (.34, .16, 6, .19), (.06, -.36, 6, .17)):
        tuft(g, rng, (x, 0, z), n, h, .22, .022, MEADOW, bend=.6, segments=2, tone=-.4)
    for x, z, h, r in ((-.38, .28, .34, .095), (.1, .4, .3, .085), (-.12, .1, .46, .1), (.46, .18, .36, .09),
                       (-.46, -.18, .27, .075)):
        base, top = V(x * .7, 0, z * .7), V(x, h, z)
        stalk(g, base, top, V(-x * .05, .02, -z * .05), .011, green)
        daisy(g, rng, top, r, (x * .55, 0, z * .75), ('#f1efe4', '#dcdccf'), ('#f0b332', '#d9901f'))
    for x, z, h, r in ((.28, -.2, .47, .085), (-.24, -.34, .4, .08), (.2, .16, .38, .07), (.5, -.28, .3, .065)):
        base, top = V(x * .6, 0, z * .6), V(x, h, z)
        stalk(g, base, top, V(x * .09, .02, z * .09), .01, green)
        cup(g, rng, top - V(0, .008), r, (x * .4, 0, z * .5), ('#d8362f', '#ef5537', '#f57a45'), '#2b2130')
    for x, z, h in ((-.24, -.08, .36), (.06, -.18, .4), (.32, .06, .28)):
        base, low, top = V(x * .8, 0, z * .8), V(x, h * .55, z), V(x * 1.08, h * 1.45, z * 1.08)
        stalk(g, base, low, V(), .012, green)
        sweep(g, [low - V(0, .01), top], [.009, .005], pick(MEADOW, 1), 3)
        spike(g, rng, low, top, ['#4a3f9c', '#6257bf', '#8274d6', '#ab9ce6'])


def reeds(g, rng):
    """Cattails: stiff stalks with velvet heads among long strap leaves."""
    for x, z, n, h in ((0, 0, 12, 1.12), (-.3, .2, 9, .92), (.32, .12, 8, .84), (.06, -.34, 8, .96)):
        tuft(g, rng, (x, 0, z), n, h, .34, .026, MEADOW, bend=.42, segments=3, tone=-.3, keel=.35)
    spots = ((-.06, .04, 1.36), (.22, -.12, 1.12), (-.3, .2, 1.02), (.3, .22, .92), (-.2, -.24, 1.2),
             (.08, .3, .76), (.38, -.28, .86), (-.42, -.04, .72))
    for i, (x, z, h) in enumerate(spots):
        base, top = V(x * .7, 0, z * .7), V(x, h, z)
        d = stalk(g, base, top, V(x * .04, 0, z * .04), .014, pick(MEADOW, 2.4), 4)
        sweep(g, [top - d * .01, top + d * .025, top + d * .19, top + d * .215], [.018, .038, .038, .014],
              lambda r, k, c, i=i: pick(['#4e2f1d', '#643c22', '#7a4a2a', '#925c34'], 1 + (i % 2) + (k % 3 == 0)), 6)
        sweep(g, [top + d * .2, top + d * .33], [.009, .002], pick(STRAW, 3), 3)


def fern(g, rng):
    """Rosette of arching fronds with rows of pinnae and two young fiddleheads."""
    ramp = ['#24503a', '#346a3a', '#48863c', '#66a344', '#8cbd52']
    for i in range(9):
        a = i * 2.39996 + rng.uniform(-.15, .15)
        upright = i % 3
        length = (.98, .86, .62)[upright] * rng.uniform(.9, 1.08)
        rise = (.95, 1.45, 2.3)[upright]
        fall = (.82, 1.05, 1.45)[upright]

        def at(t, a=a, length=length, rise=rise, fall=fall):
            return ray(a, length * t * (1 - .1 * t), max(.012, length * (rise * t - fall * t * t) * .72 + .03 * (1 - t)))

        sweep(g, [at(j / 5) for j in range(6)], [.016, .014, .011, .008, .006, .003], pick(ramp, 1), 3)
        across = ray(a + pi / 2)
        pairs = 9
        for j in range(pairs):
            t = .2 + .74 * j / pairs
            p, q = at(t), at(t + .07)
            forward = (at(t + .04) - at(t - .04)).normalized()
            w = .19 * length * (1 - .72 * (j / pairs) ** 1.4) + .02
            for s in (-1, 1):
                tip = p + across * (s * w) + forward * (w * .5) + V(0, -w * .12)
                mid = p.lerp(q, .5) + across * (s * w * .5) + forward * (w * .22) + V(0, w * .1)
                paint = pick(ramp, 1.2 + upright * .9 + (s > 0) * .7 + t)
                put(g, [p - across * s * .004, q, mid, tip], [(0, 1, 2), (0, 2, 3), (2, 1, 3), (0, 3, 1)],
                    [paint, paint, paint, pick(ramp, 1)])
        spindle(g, at(.9), at(1.04), .022, pick(ramp, 3), across=across)
    for a, h in ((.9, .42), (3.7, .32)):
        coil = [ray(a, .03), ray(a, .08, h * .65), ray(a, .14, h), ray(a, .2, h * .92), ray(a, .18, h * .78),
                ray(a, .14, h * .82)]
        sweep(g, curve(coil, 2), [.02, .019, .018, .017, .016, .016, .015, .014, .013, .012, .01], '#8fae4a', 4)


def sea_grass(g, rng):
    """Seagrass meadow: slim strap leaves in shoots, all leaning over with one current."""
    part = g.part
    g.part = 'bed'
    mound(g, rng, .47, .47, .07, SAND_STONE, 15)
    g.part = part
    drift = V(.2, 0, .07)
    for n in range(12):
        around = n * 2.39996
        root = ray(around, .36 * ((n + .3) / 12) ** .5)
        tall = .66 - .5 * root.length + rng.uniform(-.06, .06)
        for i in range(5):
            a = around + i * tau / 5 + rng.uniform(-.3, .3)
            h = tall * (1.06 if i == 0 else rng.uniform(.6, .95))
            fan = .035 if i == 0 else rng.uniform(.06, .13)
            phase = rng.uniform(0, tau)
            spine = []
            for k in range(6):
                t = k / 5
                spine.append(root + ray(a, .008 + fan * t) + drift * (h * 1.5 * t ** 2.2)
                             + ray(a + tau / 4, .02 * sin(4.5 * t + phase) * t) + V(0, h * (t - .16 * t ** 4)))
            wide = rng.uniform(.0115, .015)
            tone = .5 + rng.randrange(3) * .5
            old = i == 4 and n % 3 == 0                      # a few leaves are dying back from the tip
            blade(g, spine, [wide * .7, wide, wide, wide * .95, wide * .7, 0],
                  lambda t, top, tone=tone, old=old: '#9a8f4c' if old and t > .75 else
                  pick(SEAWEED, tone + 2.6 * t + (.3 if top else -.7)), keel=.3, side=ray(a + tau / 4 + .5 * sin(phase)))


def frond(g, spine, width, across, tone, phase, ruffle=.03):
    """Long kelp ribbon: folded along the midrib, both rims waving against each other."""
    n = len(spine)
    verts = []
    for k, p in enumerate(spine[:-1]):
        f = k / (n - 1)
        t = (spine[k + 1] - spine[max(k - 1, 0)]).normalized()
        s = (across - t * across.dot(t)).normalized()
        out = s.cross(t).normalized()
        w = width * min(1.0, .3 + 2.6 * f) * (1 - .55 * f ** 3)
        lap = ruffle * min(1.0, 3 * f)
        verts += [p + s * w * (1 + .12 * sin(k * 2.3 + phase)) + out * lap * sin(k * 2.1 + phase),
                  p - s * w * (1 + .12 * sin(k * 2.6 + phase)) + out * lap * sin(k * 2.1 + phase + 2.4),
                  p + out * width * .2, p - out * width * .06]
    tip = len(verts)
    verts.append(spine[-1])
    faces, paints = [(0, 3, 1, 2)], [pick(KELP, tone)]
    for k in range(n - 2):
        a, b, f = k * 4, k * 4 + 4, k / (n - 2)
        faces += [(a, a + 2, b + 2, b), (a + 2, a + 1, b + 1, b + 2), (a + 1, a + 3, b + 3, b + 1), (a + 3, a, b, b + 3)]
        light = tone + 1.7 * f + .35 * sin(k * 2.1 + phase)
        paints += [pick(KELP, light + .7), pick(KELP, light), pick(KELP, light - .5), pick(KELP, light - .2)]
    a = (n - 2) * 4
    faces += [(a, a + 2, tip), (a + 2, a + 1, tip), (a + 1, a + 3, tip), (a + 3, a, tip)]
    paints += [KELP[4], KELP[4], KELP[3], KELP[3]]
    put(g, verts, faces, paints)


def kelp(g, rng):
    """Kelp stand: clawed holdfasts, short stipes with gas bladders, long ruffled ribbons in the current."""
    part = g.part
    g.part = 'bed'
    for p, r, lv in (((0, .05, 0), (.45, .15, .42), 1), ((.36, .02, .24), (.18, .1, .17), 0),
                     ((-.35, .02, -.26), (.2, .1, .18), 0)):
        rock(g, p, r, rng, ['#3f4a4a', '#4f5b58', '#606c66', '#737e74', '#879084'], level=lv, floor=0)
    g.part = part
    drift = V(.16, 0, .06)                                  # everything streams with one current
    stands = ((0, .02, .42, 1.72, 4), (-.24, .1, .3, 1.42, 4), (.23, .06, .34, 1.55, 4), (.05, -.23, .24, 1.2, 3),
              (-.08, .25, .2, 1.02, 3))
    for n, (x, z, neck, height, count) in enumerate(stands):
        root = V(x, .19 - .3 * abs(x) - .28 * abs(z), z)
        for k in range(4):
            b = n + k * tau / 4
            sweep(g, [root + V(0, .06), root + ray(b, .075, .015), root + ray(b, .14, -.07)], [.022, .019, .006],
                  '#7d6a2c', 3)
        head = root + V(.03, neck, .01)
        sweep(g, [root, root.lerp(head, .5) + ray(n * 1.9, .025), head], [.024, .02, .024], '#6d5a1f', 5)
        for i in range(count):
            a = n * .9 + i * tau / count + rng.uniform(-.25, .25)
            out = ray(a, 1)
            q = head + out * .055 + V(0, .03)
            sweep(g, [head - V(0, .02), q], [.013, .012], '#6d5a1f', 3)
            bladder(g, q + V(0, .02), .042, (out * .5 + V(0, 1)).normalized())
            rise = (height - root.y - neck) * (1 if i == 0 else rng.uniform(.62, .92))
            fan = rng.uniform(.2, .3) * (.55 if i == 0 else 1)
            phase = rng.uniform(0, tau)
            spine = []
            for s in range(8):
                f = s / 7
                wave = .06 * sin(f * 6.2 + phase) * min(1, 2 * f)
                spine.append(q + V(0, .05) + out * (fan * f ** .8 + wave) + drift * (1.5 * f * f)
                             + V(0, rise * (f - .13 * f ** 4)))
            frond(g, spine, .062 + .014 * (i == 0), ray(a + tau / 4 + rng.uniform(-.5, .5)), .9 + rng.uniform(-.3, .5),
                  phase)


def bladder(g, p, r, d):
    d = Vector(d)
    side = d.orthogonal().normalized()
    other = d.cross(side)
    verts = [p + side * r, p + other * r, p - side * r, p - other * r, p + d * r * 1.5, p - d * r * 1.9]
    faces = []
    for i in range(4):
        faces += [(i, (i + 1) % 4, 4), ((i + 1) % 4, i, 5)]
    put(g, verts, faces, ['#b9a33b', '#a38c2c'] * 4)


HERBS = {'grass-short': grass_short, 'grass-tall': grass_tall, 'beach-grass': beach_grass, 'flowers': flowers,
         'reeds': reeds, 'fern': fern, 'sea-grass': sea_grass, 'kelp': kelp}
