"""Ship, foreground terrace with a cherry tree, clouds. usage: extras.py ship|fore|clouds"""
import sys
import numpy as np
from vox import P, Grid, noise, fbm, save, hash3
import parts as B
what = sys.argv[1]
rng = np.random.default_rng({'ship': 5, 'sloop': 6, 'fore': 21, 'clouds': 9}[what])


def line(g, a, b, c):
    a, b = np.array(a, float), np.array(b, float); n = int(np.abs(b - a).max()) + 1
    for t in np.linspace(0, 1, n):
        p = a + (b - a) * t; g.set(round(p[0]), round(p[1]), round(p[2]), c)


def sail(g, x, y, z, w, h, bulge, emblem=False, taper=.12):
    """Square sail across the ship, seen from the side at an angle: runs along x, filled towards -y."""
    for k in range(h):
        t = k / (h - 1); ww = w * (1 - taper * t)
        for i in range(int(ww)):
            u = (i + .5) / ww * 2 - 1
            d = bulge * (1 - u * u) * np.sin(np.pi * min(1, .18 + .82 * (1 - t) ** .8))
            px = x + (w - ww) / 2 + i
            c = 'sail' if (i // 7) % 2 else 'awnW'
            if k in (0, h - 1):
                c = 'rope'
            if emblem:
                r = np.hypot((px - x - w / 2), (k - h * .5)); a = np.arctan2(k - h * .5, px - x - w / 2)
                if 6.6 < r < 8.6 or (r < 11 and abs(((a / (np.pi / 4)) + .5) % 1 - .5) * r * .78 < .8 and r > 2) or r < 2.4:
                    c = 'gold' if r > 2.4 else 'banner'
            for q in range(2):
                g.set(round(px), round(y - d) - q, z + k, c)


if what == 'ship':
    g = Grid(150, 60, 120, -75, -30, -6)
    L = 82
    for i in range(L):
        t = i / (L - 1); x = i - L // 2
        beam = 12.5 * np.sin(np.pi * min(1, t * .9 + .13)) ** .62
        sheer = 13 + 9 * (abs(t - .45) / .55) ** 2.4 + (5 if t < .24 else 0) + (3 if t > .84 else 0)
        for k in range(-4, int(sheer) + 1):
            f = np.clip((k + 5) / 13, 0, 1) ** .5
            cut = 1 - max(0, t - .82) * (1 - (k + 4) / (sheer + 4)) * 4.2
            b = beam * f * max(cut, 0)
            if b < .8:
                continue
            c = 'wood' if (k + 40) % 3 else 'woodD'
            if k in (int(sheer) - 5, int(sheer) - 4, int(sheer) - 3):
                c = 'hull'
            if k in (int(sheer) - 6, int(sheer) - 2):
                c = 'gold'
            if k >= int(sheer) - 1:
                c = 'woodL'
            n = int(round(b))
            g.box(x, -n, k, 1, 2 * n + 1, 1, c)
            if k > sheer - 3:
                g.clear(x, -n + 1, k, 1, max(2 * n - 1, 0), 1)
        if t < .24 and i % 5 == 2:                              # stern gallery
            for k in range(3):
                g.set(x, -int(round(beam)), int(sheer) - 9 + k, 'glassA'); g.set(x, int(round(beam)), int(sheer) - 9 + k, 'glassA')
        if .28 < t < .8 and i % 7 == 0:
            g.box(x, -int(round(beam * .92)) - 1, 6, 2, 1, 2, 'dark')
        if i % 3 == 0:
            g.set(x, -int(round(beam)), int(sheer) + 1, 'woodL'); g.set(x, int(round(beam)), int(sheer) + 1, 'woodL')
    for y in range(-8, 9):                                      # stern windows
        for k in range(15, 22):
            if abs(y) % 4 in (1, 2) and k % 7 not in (0,):
                g.set(-L // 2, y, k, 'glassA')
    for x, h in ((-20, 78), (12, 88), (30, 60)):
        g.box(x, 0, 4, 2, 2, h, 'wood'); g.box(x - 2, -2, int(h * .72), 6, 6, 2, 'woodD'); g.box(x, 0, h + 4, 1, 1, 6, 'gold')
        for q in range(12):
            g.box(x - 1 - q, 0, h + 3 - int(abs(np.sin(q * .55)) * 2), 1, 1, 4 - q // 5, 'banner')
    sail(g, -34, -2, 26, 28, 24, 7); sail(g, -31, -2, 54, 22, 18, 5)
    sail(g, -6, -2, 24, 38, 32, 9, True); sail(g, -1, -2, 60, 28, 22, 6)
    for k in range(40):                                         # jib
        for i in range(int((40 - k) * .62)):
            g.set(33 + i, 0 - int(2.6 * np.sin(np.pi * k / 40)), 20 + k, 'sail')
    line(g, (38, 0, 20), (64, 0, 31), 'wood'); line(g, (38, 1, 20), (64, 1, 31), 'wood')
    for m, top in ((-20, 74), (12, 86), (30, 58)):
        for s in (-1, 1):
            for q in (-7, -3, 2, 6):
                line(g, (m, 0, top), (m + q, s * 12, 13), 'rope')
    line(g, (64, 0, 31), (12, 0, 88), 'rope'); line(g, (58, 0, 28), (30, 0, 60), 'rope'); line(g, (-20, 0, 78), (-42, 0, 27), 'rope'); line(g, (12, 0, 90), (-20, 0, 80), 'rope')
    for y in (-6, 6):
        g.box(-41, y, 22, 1, 1, 8, 'iron'); g.box(-42, y - 1, 29, 3, 3, 4, 'lamp'); g.box(-42, y - 1, 33, 3, 3, 1, 'gold')
    B.lantern(g, 36, -4, 17, 5)
elif what == 'sloop':                                         # small coaster with striped lateen sails
    g = Grid(80, 40, 80, -40, -20, -6)
    L = 44
    for i in range(L):
        t = i / (L - 1); x = i - L // 2
        beam = 7.5 * np.sin(np.pi * min(1, t * .86 + .17)) ** .6; sheer = 7 + 6 * (abs(t - .42) / .58) ** 2.2
        for k in range(-4, int(sheer) + 1):
            b = beam * np.clip((k + 5) / 9, 0, 1) ** .5 * max(0, 1 - max(0, t - .8) * (1 - (k + 4) / (sheer + 4)) * 4)
            if b < .7:
                continue
            c = 'white' if k > sheer - 4 else ('awnR' if k > sheer - 6 else 'wood')
            if k >= int(sheer):
                c = 'woodL'
            q = int(round(b)); g.box(x, -q, k, 1, 2 * q + 1, 1, c)
            if k > sheer - 3:
                g.clear(x, -q + 1, k, 1, max(2 * q - 1, 0), 1)
    g.box(-16, -3, 7, 9, 7, 6, 'cream'); g.box(-17, -4, 13, 11, 9, 1, 'terraA'); g.box(-14, -4, 9, 2, 1, 2, 'glassA'); g.box(-10, -4, 9, 2, 1, 2, 'glassA')
    g.box(1, 0, 3, 2, 2, 60, 'wood'); g.box(1, 0, 63, 1, 1, 4, 'gold')
    for q in range(9):
        g.box(-q, 0, 64 - int(abs(np.sin(q * .6)) * 2), 1, 1, 3, 'awnR')
    for k in range(46):
        w = int((46 - k) * .52)
        for i in range(w):
            u = (i + .5) / max(w, 1); g.box(0 - i, -int(4 * np.sin(np.pi * u) * (1 - k / 50)), 14 + k, 1, 2, 1, 'awnT' if (k // 5) % 2 else 'awnW')
    for k in range(38):
        for i in range(int((38 - k) * .5)):
            g.set(4 + i, -int(2 * np.sin(np.pi * k / 38)), 14 + k, 'sail')
    line(g, (22, 0, 14), (2, 0, 60), 'rope'); line(g, (-21, 0, 13), (2, 0, 62), 'rope'); line(g, (18, 0, 12), (28, 0, 16), 'wood')
    B.lantern(g, -20, -2, 12, 4)
elif what == 'fore':                                          # cells of .4 units: this ledge stands right in front of the camera
    SC = .4
    g = Grid(330, 170, 190, -260, -1130, 215)
    X, Y = np.meshgrid(np.arange(330) - 260, np.arange(170) - 1130, indexing='ij')
    bl = hash3(X // 15 + 90, Y // 13 + 700, np.full_like(X, 4)); b2 = hash3(X // 7 + 90, Y // 6 + 900, np.full_like(X, 6)); n = fbm(X.shape, 50, rng, 3)
    top = 308 - np.clip((X + 205) * .42, 0, 90) - np.clip((-1060 - Y) * .30, 0, 60) + (bl - .5) * 20 + (b2 - .5) * 6 + (n - .5) * 16
    top = np.where(X > -84 + (bl - .5) * 60, 0, top)
    Z = np.arange(190)[None, None, :] + 215
    g.v[:] = np.where(Z < top[:, :, None], P['rockM'], 0)
    t = fbm(g.v.shape, 18, rng, 2) + (bl[:, :, None] - .5) * .2; s = g.v > 0
    g.v[s & (t > .5)] = P['rockL']; g.v[s & (t < .41)] = P['rockD']
    tp = np.zeros_like(s); tp[:, :, :-1] = s[:, :, :-1] & ~s[:, :, 1:]
    q = np.argwhere(tp & (rng.random(s.shape) < .32 + n[:, :, None] * .4)); g.v[q[:, 0], q[:, 1], q[:, 2]] = np.where(rng.random(len(q)) < .5, P['grassA'], P['moss'])

    def gr(x, y):
        c = np.nonzero(g.v[x + 260, y + 1130])[0]; return int(c[-1]) + 216 if len(c) else 0
    for x, y, sz in ((-214, -1052, 30), (-176, -1034, 23), (-132, -1062, 13)):
        B.tree(g, rng, x, y, gr(x, y) - 2, sz, 'blossom')
    for x, y, r, c in ((-150, -1080, 9, 0), (-116, -1070, 8, 1), (-98, -1040, 7, 0), (-186, -1092, 10, 2), (-160, -1100, 7, 1), (-230, -1098, 11, 0), (-104, -1090, 6, 2)):
        B.bush(g, rng, x, y, max(gr(x, y), 240), r, [['leafC', 'leafA', 'leafB'], ['leafA', 'blosA', 'blosB'], ['leafC', 'leafB', 'flowW']][c])
else:
    NX, NY, NZ = 1408, 120, 300
    g = Grid(NX, NY, NZ, 0, 0, 0)
    white = P['cloud']


    def puff(x, y, z, r, floor, depth):
        """Cauliflower: a ball that carries smaller balls on its upper side."""
        n = int(r) + 1
        a = np.arange(-n, n + 1); A = np.meshgrid(a, a, a, indexing='ij')
        fx, fy, fz = x % 1, y % 1, z % 1
        m = (A[0] - fx) ** 2 + (A[1] - fy) ** 2 + (A[2] - fz) ** 2 <= r * r
        m &= (a + int(z))[None, None, :] >= floor
        g.stamp(m.astype(np.uint8) * white, int(x) - n, int(y) - n, int(z) - n)
        if depth:
            for _ in range(15 if depth > 1 else 9):
                t = rng.uniform(0, 2 * np.pi); el = rng.uniform(-.15, 1.45)
                rr = r * rng.uniform(.34, .52)
                puff(x + np.cos(t) * np.cos(el) * r * .86, y - abs(np.sin(t)) * np.cos(el) * r * .8, z + np.sin(el) * r * .86, rr, floor, depth - 1)


    def cloud(cx, floor, w, h, n):
        for q in range(n):
            u = (q + .5) / n * 2 - 1 + rng.uniform(-.1, .1)
            env = (1 - abs(u) ** 1.7) * rng.uniform(.62, 1.)
            r = max(5., h * .36 * (env ** .7) + 3)
            z = floor + max(0., h * env - r * 1.75)
            puff(cx + u * w, 62 + rng.normal() * 5, z, r, floor + rng.integers(0, 2), 2 if r > 12 else 1)
            if z > floor + r:                                   # body below a tower
                puff(cx + u * w + rng.normal() * 3, 66, floor + r * .5, r * 1.12, floor, 1)


    for c in ((250, 8, 190, 150, 11), (655, 8, 120, 74, 9), (985, 8, 160, 122, 10), (1270, 8, 88, 50, 7),
              (120, 214, 58, 24, 6), (470, 196, 92, 40, 8), (800, 226, 66, 26, 6), (1160, 206, 84, 38, 7), (620, 258, 40, 14, 5), (1330, 250, 34, 13, 4)):
        cloud(*c)
    print('ends', int(g.v[0].sum()), int(g.v[-1].sum()))
print('faces', save(f'work/{what}.npz', [g], .4 if what == 'fore' else 1.))
