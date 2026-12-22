"""Trees of the island: trunk, limb and crown habits used by plants_species.py. Metres, y up."""
import math
import numpy as np
from plants import Plant, UP, direction, norm, bezier

GOLD = math.pi * (3 - math.sqrt(5))
DOWN = -UP
# tint indices of the runtime palette
DRY, DARK, GREYBARK = 1, 2, 3


def scatter(p, count, sample, gap, tries=4000):
    """Seeded dart throwing: `count` points from `sample()` at least `gap` apart."""
    pts = []
    for _ in range(tries):
        q = sample()
        if all(np.linalg.norm(q - o) > gap for o in pts):
            pts.append(q)
            if len(pts) >= count:
                break
    return pts


def trunk(p, height, r0, r1, lean=(0, 0), wobble=.05, n=14, **k):
    t = np.linspace(0, 1, n)
    path = np.stack([lean[0] * t ** 1.7, t * height, lean[1] * t ** 1.7], 1)
    # one slow S-bend per axis: a trunk wanders, it does not zigzag
    for axis in (0, 2):
        phase, turns = p.r(0, 6.3), p.r(.7, 1.6)
        path[:, axis] += wobble * 1.3 * (np.sin(phase + t * turns * math.pi) - math.sin(phase))
    path[0, 1] = -.12
    radius = r0 + (r1 - r0) * t ** .8
    # a rounded head closes the fork, so no cut rim shows between the limbs
    head = path[-1] + np.array([0, r1 * .7, 0])
    p.branch(np.vstack([path, head, head + [0, r1 * .45, 0]]), np.concatenate([radius, [r1 * .72, r1 * .12]]), 0, **k)
    return path


def at(path, t):
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    return np.array([np.interp(t * d[-1], d, path[:, i]) for i in range(3)])


def crown_limbs(p, stem, clusters, n, r_base, origin=(.9, 1.0), reach=.66, drop=.9, twig=(.075, .022), **k):
    """Limbs from the top of the trunk towards groups of clusters (by azimuth), then a branch into every cluster."""
    top = stem[-1]
    start_az = p.r(0, 6.3)
    groups = [[] for _ in range(n)]
    for c in clusters:
        az = math.atan2(c[0] - top[0], c[2] - top[2])
        groups[int(((az - start_az) % (2 * math.pi)) / (2 * math.pi) * n) % n].append(c)
    for i, group in enumerate(groups):
        if not group:
            continue
        mean = np.mean(group, 0)
        end = top + (mean - top) * np.array([reach, 1, reach])
        end[1] = max(top[1] + .5, mean[1] - drop)
        start = at(stem, p.r(*origin))
        phase = p.r()
        limb = p.limb(start, end, r_base * p.r(.8, 1.1), r_base * .3, 1, lift=.45, wander=.14, phase=phase, **k)
        for c in group:
            # leave the limb where it comes closest below the cluster
            ts = np.linspace(.4, 1, 13)
            cost = [np.linalg.norm(at(limb, t) - c) - t * .4 for t in ts]
            s = at(limb, float(np.clip(ts[int(np.argmin(cost))] + p.r(-.12, .2), .35, .97)))
            p.limb(s, c - UP * .25, twig[0], twig[1], 2, lift=.25, wander=.18, n=7, phase=phase, **k)


def pine(seed, H, pads=30, lean=.9):
    p = Plant(seed, H)
    p.shade = .8
    fork = H * p.r(.52, .58)
    stem = trunk(p, fork, H * .034, H * .025, (p.r(-lean, lean), p.r(-lean, lean)), .07, flare=.42, lobes=6, tile=1.15, layer=1)
    R = H * p.r(.50, .56)
    top = stem[-1]

    def sample():
        a, r = p.r(0, 6.3), math.sqrt(p.r()) * R
        dome = 1 - (r / R) ** 2
        return np.array([top[0] + r * math.sin(a), H * .755 + H * .175 * dome ** .7 + p.r(-.35, .25), top[2] + r * math.cos(a)])

    centres = scatter(p, pads, sample, R * .27)
    crown_limbs(p, stem, centres, int(p.r(5, 7)), H * .019, origin=(.78, 1.0), reach=.55, drop=H * .12, twig=(.085, .03), layer=1, tile=1.0)
    crown = np.array([top[0], H * .70, top[2]])
    for c in centres:
        rx, ry = p.r(1.05, 1.5) * H / 12, p.r(.36, .52) * H / 12
        phase = p.r()
        hue = p.r()
        local = (c - UP * ry * .9, (rx, ry, rx))
        for i in range(int(46 * (rx * 12 / H / 1.28) ** 2)):
            az = i * GOLD + p.r(-.3, .3)
            el = p.r(-.12, .62) if i % 4 else p.r(.7, 1.45)
            out = direction(az, el)
            k = p.r(.25, 1.0) ** .6
            pos = c + out * np.array([rx * .72, ry * .72, rx * .72]) * k
            size = p.r(.82, 1.16) * H / 12
            p.spray(pos, out + UP * .12, size, size * .92, 'pine', bend=.2, cup=.16, phase=phase, hue=hue * .6 + p.r(0, .4),
                    centre=crown, radii=(R, H * .24, R), local=local, nmix=.78)
    return p


def clustered(p, tile_of, clusters, per, size, crown, radii, spread, nmix=.78, lean_up=.25, **k):
    """Sprays around cluster centres: each cluster reads as its own clump with air between the clumps."""
    for c in clusters:
        phase, hue = p.r(), p.r()
        cr = spread * p.r(.55, 1.45)
        out_c = norm((c - crown) / np.asarray(radii) ** 2)
        for i in range(per):
            out = direction(i * GOLD * 1.7 + p.r(-.4, .4), p.r(-.55, 1.35))
            out = norm(out + out_c * .55 + UP * lean_up)
            tile, sc = tile_of(i)
            s = size * sc * p.r(.8, 1.2)
            # dense clumps of leaves stay inside, where they give body without showing their outline
            deep = .55 if tile == 'canopy' else 1.1
            pos = c + norm(out + p.rng.normal(0, .4, 3)) * cr * deep * p.r(.15, 1.0 if i % 6 else 1.75) * np.array([1, .72, 1])
            p.spray(pos, out, s, s, tile, bend=.22, cup=.14, phase=phase, hue=hue * .65 + p.r(0, .35), centre=crown, radii=radii,
                    local=(c, (cr, cr * .75, cr)), nmix=nmix, **k)


def jacaranda(seed, H):
    p = Plant(seed, H)
    p.shade = .7
    stem = trunk(p, H * p.r(.24, .3), H * .033, H * .026, (p.r(-.5, .5), p.r(-.5, .5)), .09, flare=.4, lobes=4, tile=.9, tint=GREYBARK)
    R = H * p.r(.56, .64)
    crown = np.array([stem[-1][0] + p.r(-.6, .6), H * .68, stem[-1][2] + p.r(-.6, .6)])
    radii = (R, H * .27, R * p.r(.8, 1.0))

    def sample():
        d = norm(p.rng.normal(0, 1, 3))
        d[1] = abs(d[1]) * .9 - .28 if p.r() < .85 else d[1]
        return crown + d * np.array(radii) * p.r(.55, 1.0)

    centres = scatter(p, 46, sample, H * .125)
    crown_limbs(p, stem, centres, int(p.r(3, 5.2)), H * .018, origin=(.86, 1.0), reach=.55, drop=H * .1, twig=(.07, .02), tint=GREYBARK, tile=.8)
    clustered(p, lambda i: ('fern', .72) if i % 9 == 4 else ('jacaranda', 1.0), centres, 34, H * .097, crown, radii, H * .082)
    return p


def broadleaf(seed, H, dense='canopy', airy='leafy', count=46, mix=2):
    p = Plant(seed, H)
    p.shade = .85
    stem = trunk(p, H * p.r(.22, .27), H * .05, H * .04, (p.r(-.35, .35), p.r(-.35, .35)), .08, flare=.55, lobes=5, tile=1.0, tint=GREYBARK)
    R = H * p.r(.52, .60)
    crown = np.array([stem[-1][0], H * .63, stem[-1][2]])
    radii = (R, H * .34, R * p.r(.85, 1.05))

    def sample():
        d = norm(p.rng.normal(0, 1, 3))
        d[1] = d[1] if d[1] > -.55 else -d[1]
        return crown + d * np.array(radii) * p.r(.45, .96) ** .6

    centres = scatter(p, count, sample, H * .14)
    crown_limbs(p, stem, centres, int(p.r(4, 6)), H * .024, origin=(.88, 1.0), reach=.5, drop=H * .09, twig=(.09, .025), tint=GREYBARK, tile=.9)
    clustered(p, lambda i: (dense, .74) if i % mix == 0 else (airy, .95), centres, 36, H * .115, crown, radii, H * .1, nmix=.74)
    return p


def olive(seed, H=4.8):
    p = Plant(seed, H)
    p.shade = .6
    base_r = H * .07
    tops = []
    fork = trunk(p, H * .26, base_r * 1.0, base_r * .8, (p.r(-.15, .15), p.r(-.15, .15)), .025, flare=.24, lobes=5, tile=.8, tint=GREYBARK)[-1]
    for i in range(3):
        a = i * 2.2 + p.r(-.4, .4)
        end = fork + np.array([math.sin(a) * H * .2, H * p.r(.26, .36), math.cos(a) * H * .2])
        tops.append(p.limb(fork - UP * .15, end, base_r * .8, base_r * .3, 1, lift=.2, wander=.45, tint=GREYBARK, tile=.7))
    crown = np.array([0, H * .68, 0])
    radii = (H * .5, H * .32, H * .5)

    def sample():
        d = norm(p.rng.normal(0, 1, 3))
        d[1] = abs(d[1]) - .25
        return crown + d * np.array(radii) * p.r(.45, 1.0)

    centres = scatter(p, 30, sample, H * .15)
    for c in centres:
        limb = min(tops, key=lambda t: np.linalg.norm(t[-1] - c))
        p.limb(at(limb, p.r(.6, 1.0)), c, .045, .012, 2, lift=.2, wander=.3, n=7, tint=GREYBARK)
    clustered(p, lambda i: ('olive', 1.0), centres, 24, H * .17, crown, radii, H * .1, nmix=.7)
    return p


def frond_path(start, az, el, length, gravity, twist, p, n=14):
    pts, rights = [np.array(start, float)], []
    d = direction(az, el)
    for i in range(n):
        d = norm(d - UP * gravity * (.35 + 1.3 * (i / n)))
        pts.append(pts[-1] + d * length / n)
    pts = np.array(pts)
    T = norm(np.gradient(pts, axis=0))
    flat = np.array([math.cos(az), 0, -math.sin(az)])
    for i, t in enumerate(T):
        r = np.cross(t, UP)
        r = norm(r) if np.linalg.norm(r) > .25 else -flat
        if r @ -flat < 0:
            r = -r
        face = np.cross(r, t)
        a = twist * (i / n)
        rights.append(norm(r * math.cos(a) + face * math.sin(a)))
    return pts, np.array(rights)


def date_palm(seed, H, bow=.14):
    p = Plant(seed, H + 2.2)
    p.shade = .5
    a = p.r(0, 6.3)
    b = H * bow * p.r(.4, 1.1)
    n = 20
    t = np.linspace(0, 1, n)
    path = np.stack([math.sin(a) * b * (t ** 2 - .25 * t), t * H, math.cos(a) * b * (t ** 2 - .25 * t)], 1)
    path[0, 1] = -.12
    radius = .25 - .055 * t + .045 * np.clip((t - .84) / .16, 0, 1)
    p.branch(path, radius, 0, layer=2, flare=.5, lobes=7, tile=.85)
    top = path[-1]
    p.ball(top + UP * .12, .42, .62, 3, 10, 6, .18)
    crown = top - UP * .2
    radii = (4.0, 3.0, 4.0)
    count = 46
    res = ((14, 4), (6, 2), (2, 2))
    for i in range(count):
        age = (i + p.r()) / count
        az = i * GOLD + p.r(-.15, .15)
        el = math.radians(84 - 108 * age ** .9 + p.r(-7, 7))
        L = p.r(3.7, 4.5) * (.72 + .28 * min(1, age * 3))
        start = top + UP * (.55 - .65 * age) + direction(az, 0) * .2
        pts, rights = frond_path(start, az, el, L, .04 + .075 * age + p.r(-.01, .012), p.r(-.7, .7), p)
        p.leaf(start, UP, rights[0], p.r(1.45, 1.75), L, 'palmfrond', path=pts, rights=rights, fold=p.r(.3, .55), cup=0, res=res, keep=True,
               centre=crown, radii=radii, nmix=.45, tint=4 if age < .16 else 0, flutter=.75, hue=p.r(.2, .8))
    for i in range(9):
        az = i * GOLD * 1.9 + p.r(-.3, .3)
        start = top - UP * p.r(.1, .6) + direction(az, 0) * .22
        pts, rights = frond_path(start, az, math.radians(p.r(-35, -10)), p.r(2.2, 3.2), .2, p.r(-.8, .8), p)
        p.leaf(start, UP, rights[0], p.r(.7, 1.0), 3, 'palmfrond', path=pts, rights=rights, fold=.6, res=((10, 2), (4, 2), (2, 1)), keep=True,
               centre=crown, radii=radii, nmix=.4, tint=DRY, flutter=.4)
    bunches = []
    for i in range(6):
        az = i * GOLD + .7
        out = direction(az, 0)
        s = top + UP * .05 + out * .3
        m = s + out * .65 + UP * .15
        e = m + out * .25 - UP * p.r(.55, .85)
        p.branch(bezier(s, m, m + out * .25, e, 8), np.linspace(.05, .022, 8), 2, layer=0, tint=0)
        bunches.append((e, out))
    # Bunches of dates: a slim core that still reads from afar, and near by the fruit on its hanging strands.
    for e, out in bunches:
        p.ball(e - UP * .27, .085, .27, 1, 7, 6, .2)
    for e, out in bunches[:5]:
        for patch, share in ((0, 15), (1, 9)):
            pts, faces = [], []
            for _ in range(share):
                a, open_ = p.r(0, 6.3), p.r(.02, .17)
                foot, length = direction(a, 0) * open_, p.r(.38, .66)
                for k in range(4):
                    t = (k + p.r(.35, 1.0)) / 4
                    c = e + foot * (.35 + .65 * t ** .6) - UP * (length * t) + direction(p.r(0, 6.3), 0) * .022
                    r, h, n = p.r(.021, .028), p.r(.032, .042), len(pts)
                    pts += [c + UP * h, c + [r, 0, 0], c + [0, 0, r], c - [r, 0, 0], c - [0, 0, r], c - UP * h]
                    faces += [[n, n + 2, n + 1], [n, n + 3, n + 2], [n, n + 4, n + 3], [n, n + 1, n + 4],
                              [n + 5, n + 1, n + 2], [n + 5, n + 2, n + 3], [n + 5, n + 3, n + 4], [n + 5, n + 4, n + 1]]
            p.solid(pts, faces, uvp=((patch % 4 + .5) / 4, (patch // 4 + .5) / 2))
    return p


def fan_palm(seed, H):
    p = Plant(seed, H + 1.6)
    p.shade = .6
    a = p.r(0, 6.3)
    b = p.r(.2, .7)
    n = 18
    t = np.linspace(0, 1, n)
    path = np.stack([math.sin(a) * b * t ** 2, t * H, math.cos(a) * b * t ** 2], 1)
    path[0, 1] = -.12
    p.branch(path, .185 - .065 * t, 0, layer=2, flare=.8, lobes=6, tile=.6)
    top = path[-1]
    crown = top + UP * .2
    radii = (2.3, 2.0, 2.3)
    res = ((5, 6), (3, 2), (2, 2))

    def fan(az, el, petiole, size, tint, droop):
        d = direction(az, el)
        s = top + UP * p.r(-.25, .25)
        e = s + d * petiole - UP * droop * petiole * .5
        p.branch(bezier(s, s + d * petiole * .4, e - d * petiole * .2 + UP * .1, e, 7), np.linspace(.045, .022, 7), 2, layer=0, tint=1 if tint else 2)
        up = norm(d - UP * droop)
        right = norm(np.cross(up, UP) + p.rng.normal(0, .25, 3))
        p.leaf(e - up * size * .24, up, right, size, size, 'fanpalm', bend=p.r(.12, .3), cup=p.r(.1, .22), droop=.08, keep=True, res=res,
               centre=crown, radii=radii, nmix=.4, tint=tint, flutter=.9 if not tint else .3)

    for i in range(34):
        age = (i + p.r()) / 34
        fan(i * GOLD, math.radians(80 - 105 * age + p.r(-8, 8)), p.r(1.0, 1.7), p.r(1.55, 2.0), 0, .1 + .5 * age)
    for i in range(13):
        az = i * GOLD * 1.3
        up = norm(direction(az, 0) * p.r(.3, .75) - UP)
        base = top - UP * p.r(.2, 1.3) + direction(az, 0) * .12
        size = p.r(.8, 1.25)
        p.leaf(base - up * size * .2, up, norm(np.cross(up, direction(az, 0))), size * .6, size, 'fanpalm', bend=.12, cup=.2, keep=True,
               res=((3, 3), (2, 1), (1, 1)), centre=top - UP * 1.4, radii=(1, 2, 1), nmix=.6, tint=DRY, flutter=.2)
    return p


def cypress(seed, H):
    p = Plant(seed, H)
    p.shade = .55
    R = H * p.r(.088, .102)
    trunk(p, H * .9, H * .018, .02, (p.r(-.1, .1), p.r(-.1, .1)), .01, flare=.3, tile=.8)

    def rad(t):
        return R * np.minimum(1, np.maximum(t - .015, 0) / .16) ** .55 * (1 - t) ** .6 * 1.42 + .05

    sides, rings = 10, 12
    pts, faces = [], []
    for i in range(rings + 1):
        t = .07 + .86 * i / rings
        for j in range(sides):
            a = 2 * math.pi * j / sides
            k = rad(t) * .5 * p.r(.75, 1.2)
            pts.append([math.sin(a) * k, t * H + p.r(-.1, .1), math.cos(a) * k])
    for i in range(rings):
        for j in range(sides):
            q, s = i * sides + j, i * sides + (j + 1) % sides
            faces += [[q, s, s + sides], [q, s + sides, q + sides]]
    p.solid(pts, faces, uvp=(.125, .75))
    crown = np.array([0, H * .46, 0])
    bulges = [(p.r(0, 6.3), p.r(.15, .8), p.r(.1, .28)) for _ in range(7)]
    for i in range(1500):
        t = .03 + .95 * ((i + p.r()) / 1500) ** 1.05
        az = i * GOLD + p.r(-.3, .3)
        out = direction(az, 0)
        swell = 1 + sum(h * max(0, math.cos(az - a)) ** 4 * math.exp(-((t - c) / .07) ** 2) for a, c, h in bulges)
        rr = rad(t) * p.r(.58, .98) * swell
        size = p.r(.75, 1.15) * (.55 + .45 * min(1, rad(t) / R)) * H / 10
        up = norm(UP + out * p.r(.06, .42) + p.rng.normal(0, .08, 3))
        right = norm(np.cross(up, out))
        roll = p.r(-.9, .9)
        face = np.cross(right, up)
        right = right * math.cos(roll) + face * math.sin(roll)
        pos = out * rr + UP * t * H
        p.leaf(pos - up * size * .55, up, right, size * .62, size, 'cypress', bend=.14, cup=.18, centre=crown, radii=(R, H * .42, R), nmix=.72,
               local=(out * rr * .5 + UP * t * H, (rr + .2, .7, rr + .2)), hue=p.r(.3, .7), flutter=.5, phase=(t * 3) % 1)
    return p
