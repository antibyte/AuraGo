"""Species of the island: banana, shrubs, climbers, ground plants and the table of all kinds for plants.py.
Metres, y up; curtains hang from y = 0. Trees live in plants_trees.py."""
import math
import numpy as np
from plants import Plant, UP, direction, norm, bezier
from plants_trees import GOLD, DOWN, DRY, DARK, GREYBARK, frond_path, pine, jacaranda, broadleaf, olive, date_palm, fan_palm, cypress


def banana(seed, H=3.6):
    p = Plant(seed, H)
    p.shade = .45
    stems = int(p.r(3, 5))
    for s in range(stems):
        a = s * 2.4 + p.r(-.4, .4)
        base = direction(a, 0) * (p.r(.25, .65) if s else 0)
        h = H * (p.r(.56, .66) if s == 0 else p.r(.3, .55))
        tip = base + UP * h + direction(a, 0) * p.r(.05, .3)
        path = bezier(base - UP * .1, base + UP * h * .4, tip - UP * h * .25, tip, 10)
        p.branch(path, np.linspace(.13, .075, 10) * (h / H + .45), 1, layer=0, tint=5)
        for i in range(8):
            age = (i + p.r()) / 8
            az = a + i * GOLD
            L = p.r(1.6, 2.35) * (h / H * .7 + .55)
            pts, rights = frond_path(tip - UP * age * .3, az, math.radians(84 - 70 * age + p.r(-8, 8)), L, .05 + .1 * age, p.r(-1.1, 1.1), p, 12)
            p.leaf(tip, UP, rights[0], L * p.r(.34, .42), L, 'banana', path=pts, rights=rights, fold=p.r(.1, .4), res=((9, 2), (5, 2), (3, 1)),
                   keep=True, centre=base + UP * h * .8, radii=(2, 2, 2), nmix=.35, tint=DRY if i == 7 and s == 0 else 0, flutter=.8)
    return p


def bush(seed, R, H, tiles, count=390, size=.42, stems=True):
    """Leafy dome with a ragged outline: sprays point outwards from a few off-centre lobes."""
    p = Plant(seed, H, 'shrub')
    p.shade = .8
    lobes = [(np.array([0, H * .36, 0]), 1.0)]
    for i in range(4):
        a = i * GOLD * 1.4 + p.r(-.3, .3)
        lobes.append((np.array([math.sin(a) * R * .5, H * p.r(.2, .55), math.cos(a) * R * .5]), p.r(.5, .72)))
    crown = np.array([0, H * .28, 0])
    for i in range(count):
        c, k = lobes[i % len(lobes)]
        out = direction(i * GOLD + p.r(-.4, .4), p.r(-.25, 1.45))
        pos = c + out * np.array([R, H * .7, R]) * k * p.r(.3, .66)
        s = size * p.r(.75, 1.2)
        pos[1] = max(pos[1], s * .28)
        tile = tiles[int(p.rng.integers(len(tiles)))]
        if tile == 'canopy':
            pos = c + (pos - c) * .5
            pos[1] = max(pos[1], s * .28)
        p.spray(pos, out + UP * .15, s, s, tile, bend=.3, cup=.22, res=((2, 1), (1, 1), (1, 1)), centre=crown, radii=(R, H * .75, R), local=(c, (R * k, H * k * .7, R * k)), nmix=.74,
                hue=p.r())
    if stems:
        for i in range(5):
            a = i * 1.3 + p.r(0, .5)
            p.limb([0, -.05, 0], direction(a, p.r(.6, 1.3)) * H * .55, .035 * R + .012, .01, 2, n=6, tint=GREYBARK)
    return p


def bougain_hang(seed, width, drop=3.6):
    p = Plant(seed, drop, 'shrub')
    p.hanging = True
    p.shade = .7
    half = width / 2
    crown = np.array([0, -.8, -1.1])
    radii = (half + .6, 2.4, 1.6)
    # the woody mass that spills over the top of the wall
    for i in range(int(46 * width)):
        x = p.r(-half, half)
        y = p.r(-.75, .42) - .35 * (abs(x) / half) ** 2
        z = p.r(0, .62) * (1 - max(0, y) * 1.2)
        out = norm([p.r(-.7, .7), p.r(-.45, .8), p.r(.25, 1.0)])
        s = p.r(.5, .82)
        p.spray([x, y, z], out, s, s, 'bougain' if i % 6 else 'leafy', bend=.22, cup=.15, centre=crown, radii=radii,
                local=(np.array([x * .9, -.2, 0]), (.8, .6, .7)), nmix=.7, flutter=.8)
    lobes = [(p.r(-half * .8, half * .8), p.r(.5, 1.0)) for _ in range(int(width) + 1)]
    for i in range(int(15 * width)):
        lx, lk = lobes[i % len(lobes)]
        x = float(np.clip(lx + p.rng.normal(0, .38), -half, half))
        L = drop * lk * p.r(.35, 1.0)
        top = p.r(-.45, .1)
        z = p.r(.12, .7)
        a = p.r(-.55, .55)
        p.leaf([x + p.r(-.1, .1), top - L, z + p.r(-.05, .2)], UP + np.array([p.r(-.08, .08), 0, -p.r(0, .1)]), [math.cos(a), 0, math.sin(a)],
               max(.42, L * p.r(.27, .36)), L, 'bougainhang', bend=p.r(-.05, .12), cup=.2, res=((5, 2), (3, 1), (2, 1)), centre=crown, radii=radii,
               local=(np.array([x, top - L * .5, z - .35]), (.45, L * .7, .45)), nmix=.62, flutter=.7)
    return p


def vine_curtain(seed, width, drop=3.4):
    p = Plant(seed, drop, 'shrub')
    p.hanging = True
    p.shade = .6
    half = width / 2
    crown = np.array([0, -1.0, -1.4])
    radii = (half + .7, 2.6, 1.7)
    for i in range(int(9 * width)):
        x = p.r(-half + .35, half - .35)
        L = drop * p.r(.34, 1.0)
        top = p.r(-.05, .3)
        z = .05 + (i % 3) * .15 + p.r(0, .1)
        a = p.r(-.45, .45)
        w = p.r(.75, 1.25)
        tile_uv = (0, 0, 1, 1) if i % 2 else (.5, 0, 1, 1) if i % 4 == 0 else (0, 0, .5, 1)
        p.leaf([x, top - L, z], UP, [math.cos(a), 0, math.sin(a)], w * (1 if i % 2 else .62), L, 'vine', bend=p.r(-.06, .08), cup=p.r(-.1, .15),
               res=((5, 2), (3, 2), (2, 1)), centre=crown, radii=radii, nmix=.62, flutter=.6, uv=tile_uv)
    for i in range(int(26 * width)):
        x = p.r(-half, half)
        out = norm([p.r(-.6, .6), p.r(-.4, .7), p.r(.3, 1)])
        s = p.r(.32, .55)
        p.spray([x, p.r(-.3, .18), p.r(.05, .35)], out, s, s, 'leafy' if i % 2 else 'canopy', bend=.2, centre=crown, radii=radii, nmix=.7)
    return p


def fern(seed):
    p = Plant(seed, .8, 'ground')
    p.shade = .5
    for i in range(16):
        age = (i + p.r()) / 16
        az = i * GOLD
        L = p.r(.75, 1.15)
        pts, rights = frond_path([0, .08, 0], az, math.radians(76 - 52 * age + p.r(-8, 8)), L, .1 + .07 * age, p.r(-.5, .5), p, 10)
        p.leaf([0, 0, 0], UP, rights[0], L * p.r(.55, .7), L, 'fern', path=pts, rights=rights, fold=-.18, res=((5, 2), (3, 1), (2, 1)),
               centre=np.array([0, -.1, 0]), radii=(1, .8, 1), nmix=.55)
    return p


def monstera(seed, n=13, lean=0.0):
    """Every blade hangs at the end of its own arching stalk: the young ones upright in the middle, the old ones low and wide."""
    p = Plant(seed, 1.3, 'ground')
    p.shade = .55
    for i in range(n):
        age = (i + p.r(.2, .8)) / n
        az = i * GOLD + p.r(-.25, .25)
        out = direction(az, 0)
        foot = out * p.r(.02, .07)
        e = out * (.14 + .52 * age ** .8) + UP * (1.08 - .74 * age + p.r(-.06, .06)) + np.array([lean, 0, 0]) * (1 - age)
        stalk = bezier(foot, foot + UP * e[1] * .6 + out * .02, e - out * .16 + UP * .05, e, 9)
        side = norm(np.cross(out, UP))
        p.leaf(foot, UP, side, .026, 1.0, 'patch', path=stalk, rights=np.repeat([side], 9, 0), uv=(.34, .7, .41, .8), res=((4, 1), (2, 1), (1, 1)),
               centre=np.array([0, .4, 0]), radii=(1, 1, 1), nmix=.5, keep=True, flutter=.15, bend=0, cup=0)
        up = norm(out + UP * (.25 - .95 * age + p.r(-.12, .12)) + side * p.r(-.3, .3))
        s = p.r(.44, .62) * (.82 + .25 * age)
        p.leaf(e - up * s * .16, up, norm(np.cross(up, UP) + UP * p.r(-.22, .22)), s * .94, s, 'monsteraleaf', bend=.34, cup=.13, res=((3, 2), (2, 2), (1, 1)),
               centre=np.array([0, .2, 0]), radii=(1, 1, 1), nmix=.35, keep=True, hue=p.r())
    return p


def tuft(seed, tiles, count, w, h, el=(1.0, 1.5), spread=.14, height=.7, tint=0, res=((2, 2), (2, 1), (1, 1))):
    """Flower bed plant: cards of a whole flowering tuft fanned out from the root."""
    p = Plant(seed, height, 'ground')
    p.shade = .45
    for i in range(count):
        az = i * GOLD + p.r(-.3, .3)
        out = direction(az, p.r(*el))
        foot = direction(az, 0) * spread * math.sqrt((i + .5) / count)
        k = p.r(.75, 1.15)
        right = norm(np.cross(out, direction(az + p.r(-.9, .9), 0)))
        p.leaf(foot - UP * .03, out, right, w * k, h * k, tiles[i % len(tiles)], bend=p.r(.05, .3), cup=p.r(.05, .2), res=res,
               centre=np.array([0, -.15, 0]), radii=(1, 1, 1), nmix=.7, tint=tint, hue=p.r())
    return p


def lily(seed):
    p = Plant(seed, .4, 'ground')
    p.shade = 0
    for i in range(3):
        c = direction(i * 2.2 + p.r(0, 1), 0) * (p.r(.6, .95) if i else 0)
        a = p.r(0, 6.3)
        up = direction(a, 0)
        s = p.r(1.0, 1.35) if i == 0 else p.r(.6, .85)
        p.leaf(c - up * s / 2 + UP * (.035 + .006 * i), up, np.cross(up, UP), s, s, 'lily', bend=0, cup=0, res=((2, 2), (1, 1), (1, 1)), flutter=.12, keep=True)
    return p


SHRUB = ['leafy', 'leafy', 'leafy', 'canopy']
KINDS = {
    'pine': ([lambda s: pine(s, 11.8, 30), lambda s: pine(s, 9.4, 24, 1.3), lambda s: pine(s, 13.8, 34, .6)], 'tree', ['p_pine', 'bark']),
    'jacaranda': ([lambda s: jacaranda(s, 8.6), lambda s: jacaranda(s, 7.2), lambda s: jacaranda(s, 9.8)], 'tree', ['p_jacaranda', 'p_fern', 'bark']),
    'palm': ([lambda s: date_palm(s, 8.6), lambda s: date_palm(s, 6.4, .2), lambda s: date_palm(s, 10.6, .1)], 'tree', ['p_palmfrond', 'palmbark']),
    'fanpalm': ([lambda s: fan_palm(s, 9.6), lambda s: fan_palm(s, 7.6)], 'tree', ['p_fanpalm', 'palmbark']),
    'cypress': ([lambda s: cypress(s, 10.8), lambda s: cypress(s, 8.4)], 'tree', ['p_cypress', 'bark']),
    'carob': ([lambda s: broadleaf(s, 7.4), lambda s: broadleaf(s, 6.2, count=40), lambda s: broadleaf(s, 8.8, 'canopy', 'leafy', 52, 4)], 'tree', ['p_canopy', 'p_leafy', 'bark']),
    'banana': ([lambda s: banana(s, 3.7), lambda s: banana(s, 2.9)], 'tree', ['p_banana']),
    'olive': ([lambda s: olive(s)], 'tree', ['p_olive', 'bark']),
    'shrub': ([lambda s: bush(s, .95, 1.25, SHRUB), lambda s: bush(s, 1.25, 1.0, ['leafy', 'leafy', 'canopy']), lambda s: bush(s, .75, 1.6, ['leafy', 'olive', 'leafy'])], 'shrub', ['p_canopy', 'p_leafy', 'p_olive']),
    'hibiscus': ([lambda s: bush(s, .9, 1.45, ['hibiscus', 'hibiscus', 'leafy'], 370, .46), lambda s: bush(s, 1.15, 1.15, ['hibiscus', 'leafy', 'hibiscus'], 370, .45)], 'shrub', ['p_hibiscus', 'p_canopy']),
    'bougain': ([lambda s: bush(s, 1.35, 1.35, ['bougain', 'bougain', 'bougain', 'leafy'], 380, .5), lambda s: bush(s, 1.7, 1.1, ['bougain', 'bougain', 'leafy'], 380, .54)], 'shrub', ['p_bougain', 'p_leafy']),
    'bougainhang': ([lambda s: bougain_hang(s, 2.2), lambda s: bougain_hang(s, 4.2, 4.0)], 'shrub', ['p_bougainhang', 'p_bougain']),
    'vine': ([lambda s: vine_curtain(s, 2.4), lambda s: vine_curtain(s, 4.0, 4.0)], 'shrub', ['p_vine', 'p_leafy', 'p_canopy']),
    'fern': ([lambda s: fern(s), lambda s: fern(s)], 'ground', ['p_fern']),
    'monstera': ([lambda s: monstera(s), lambda s: monstera(s, 11, .12)], 'ground', ['p_monsteraleaf']),
    'lavender': ([lambda s: tuft(s, ['lavender'], 26, .52, .6, (.8, 1.5), .22), lambda s: tuft(s, ['lavender'], 24, .46, .52, (.7, 1.45), .2)], 'ground', ['p_lavender']),
    'agapanthus': ([lambda s: tuft(s, ['agapanthus'], 18, .72, .82, (1.0, 1.5), .2, .9), lambda s: tuft(s, ['agapanthus'], 15, .6, .68, (.9, 1.5), .16, .8)], 'ground', ['p_agapanthus']),
    'daisy': ([lambda s: tuft(s, ['daisy'], 24, .46, .5, (.8, 1.5), .24, .55), lambda s: tuft(s, ['poppy', 'poppy', 'daisy'], 24, .5, .58, (.85, 1.5), .24, .6)], 'ground', ['p_daisy', 'p_poppy']),
    'grass': ([lambda s: tuft(s, ['grass'], 22, .62, .95, (1.0, 1.55), .12, 1.0), lambda s: tuft(s, ['grass'], 18, .55, .75, (.85, 1.5), .14, .8)], 'ground', ['p_grass']),
    'reed': ([lambda s: tuft(s, ['grass'], 30, .46, 2.0, (1.28, 1.56), .42, 2.0, DARK, ((3, 2), (2, 1), (1, 1)))], 'ground', ['p_grass']),
    'lily': ([lambda s: lily(s), lambda s: lily(s)], 'ground', ['p_lily']),
}
