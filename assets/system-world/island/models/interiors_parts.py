"""Books, library stacks, trunks and parcels; shared by interiors.py and rooms.py."""
import math
import numpy as np
from kit import *
from forms import *
from furniture import *


def books(M, L, h, d, q, rng, z=0):
    """A shelf row: leaning books, scroll jars and glowing crystals, L wide, standing at y 0."""
    x = -L / 2 + .03
    while x < L / 2 - .10:
        k = rng.random()
        if k < .60 or q == 2:
            n = N(q, rng.integers(3, 8), 2, 1)
            for _ in range(n):
                w = N(q, .040 + .034 * rng.random(), .13, L); H = h * (.62 + .30 * rng.random())
                if x + w > L / 2 - .02: break
                M.box((x + w / 2, H / 2, z), (w * .94, H, d * (.72 + .2 * rng.random())), ('leather', 'terracotta', 'wood', 'linen', 'leather', 'dark')[rng.integers(6)]); x += w
            x += .03
            if q == 2: break
        elif k < .82: r = min(.085, h * .28); lathe(M, [(r * .6, 0), (r, h * .22), (r, h * .5), (r * .45, h * .70), (r * .5, h * .78)], q, ('terracotta', 'stone', 'bronze')[rng.integers(3)], (x + r, 0, z), (14, 7, 6)); x += r * 2 + .05
        else:
            r = .07; q == 0 and lathe(M, [(r, 0), (r, .03), (r * .8, .04)], 1, 'bronze', (x + r, 0, z), (10, 10, 6)); M.revolve([(r * .35, .04), (r * .72, h * .30), (r * .5, h * .55), (.0, h * .74)], 'aqua' if k > .91 else 'warm', N(q, 6, 5, 4), at=(x + r, 0, z), smooth_=False); x += r * 2 + .06


def stack(M, q, L=6.4, D=.9, H=3.98, seed=0, cells=4):
    """Library stack along z with shelves to both sides and a bowed timber crown."""
    rng = np.random.default_rng(seed); b = .012 if q == 0 else 0; levels = 6; h = (H - .62) / levels
    M.box((0, .10, 0), (D, .20, L), 'stone', bevel=b); M.box((0, .20 + (H - .40) / 2, 0), (.05, H - .40, L - .1), 'wood')
    for z in np.linspace(-L / 2 + .04, L / 2 - .04, cells + 1): M.box((0, .2 + (H - .42) / 2, z), (D - .04, H - .42, .07), 'wood', bevel=b)
    t = np.linspace(-1, 1, N(q, 15, 9, 5)); M.grid(np.array([np.stack([t * D * .56, H - .30 + .26 * (1 - t * t), 0 * t + z], -1) for z in (-L / 2 - .05, L / 2 + .05)]), 'wood', flip=True); M.grid(np.array([np.stack([t * D * .56, 0 * t + H - .33, 0 * t + z], -1) for z in (-L / 2 - .05, L / 2 + .05)]), 'wood')
    for s in (-1, 1): M.grid(np.array([np.stack([t * D * .56, 0 * t + H - .33, 0 * t + s * (L / 2 + .05)], -1), np.stack([t * D * .56, H - .30 + .26 * (1 - t * t), 0 * t + s * (L / 2 + .05)], -1)]), 'wood', flip=s < 0, smooth_=False)
    for i in range(levels + 1):
        y = .20 + i * h; M.box((0, y + .015, 0), (D - .06, .03, L - .1), 'wood')
        if q < 2 and i < levels: [M.box((s * (D / 2 - .035), y + .018, 0), (.012, .036, L - .1), 'bronze') for s in (-1, 1)]
        if i == levels: break
        for s in (-1, 1):
            for k in range(cells):
                z = -L / 2 + .04 + (k + .5) * (L - .08) / cells; put(M, (s * .22, y + .03, z), s * math.pi / 2, books, (L - .5) / cells, h - .05, .30, q, rng)
    if q < 2: [M.box((s * (D / 2 - .02), H - .36, 0), (.03, .025, L - .3), 'warm') for s in (-1, 1)]
    for s in (-1, 1):
        put(M, (0, 1.62, s * (L / 2 + .012)), 0 if s > 0 else math.pi, plaque, q)
        if q < 2: a = np.linspace(0, math.pi, N(q, 18, 10, 4)); e = D * .36; M.tube(np.concatenate([[(-e, .42, 0)], np.stack([-e * np.cos(a), H - .95 + e * np.sin(a), 0 * a], -1), [(e, .42, 0), (-e, .42, 0)]]) + [0, 0, s * (L / 2 + .012)], .014, 'bronze', 5, up=(0, 0, 1))


def plaque(M, q):
    w = np.linspace(0, TAU, N(q, 28, 16, 8), endpoint=False); M.tube(np.stack([.20 * np.cos(w), .20 * np.sin(w), 0 * w + .01], -1), .014, 'bronze', 5, closed=True, up=(0, 0, 1))
    if q < 2: [M.box((0, .06 - .06 * i, .012), (.22 - .05 * (i % 2), .014, .008), 'bronze') for i in range(3)]


def parcel(M, s, q, mat='leather'):
    M.box((0, 0, 0), s, mat, bevel=.012 if q == 0 else 0)
    if q < 2: M.box((0, 0, 0), (s[0] + .006, s[1] + .006, .028), 'rope'); M.box((s[0] * .18, 0, 0), (.028, s[1] + .006, s[2] + .006), 'rope')


def trunk(M, q, s=(.95, .46, .55), mat='leather'):
    """Travelling trunk with bent timber slats, corner caps and a handle."""
    x, y, z = s; b = .03 if q == 0 else 0; M.box((0, y / 2, 0), s, mat, bevel=b)
    if q < 2:
        for k in (-.3, .3): M.box((k * x, y / 2, 0), (.06, y + .02, z + .02), 'wood', bevel=.006 if q == 0 else 0)
        M.box((0, y * .68, 0), (x + .012, .016, z + .012), 'bronze'); [M.box((a * x / 2, c * y / 2 + y / 2, d * z / 2), (.09, .09, .09), 'bronze', bevel=.015 if q == 0 else 0) for a in (-1, 1) for c in (-.93, .93) for d in (-1, 1)]; M.box((0, y * .66, z / 2 + .012), (.10, .09, .02), 'bronze'); M.tube(curve([(-.12, y * .45, z / 2), (-.09, y * .36, z / 2 + .05), (.09, y * .36, z / 2 + .05), (.12, y * .45, z / 2)], 9), .012, 'leather', 5)
