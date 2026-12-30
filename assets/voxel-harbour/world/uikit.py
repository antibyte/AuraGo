"""Interface parts from the same blocks as the city: window frame, menu frame, taskbar shelf. One cell = 1.5 CSS px.
usage: uikit.py [work dir]; then render.py --ortho, then uipack.py"""
import sys
import numpy as np
from vox import Grid, P, save

OUT = sys.argv[1] if len(sys.argv) > 1 else 'work'
rng = np.random.default_rng(11)
D = 12                                                         # depth of the grid; the viewer looks along +y


def put(g, x, z, h, c):
    g.v[x, D - h:D, z] = P[c]


def frame(w, h, rad, prof, joint, blocks=None):
    """prof = (height, colour) from the outside to the inside; the corners are stepped quarter circles."""
    g = Grid(w, D, h)
    X, Z = np.meshgrid(np.arange(w) + .5, np.arange(h) + .5, indexing='ij')
    qx = np.maximum(np.maximum(rad - X, X - (w - rad)), 0); qz = np.maximum(np.maximum(rad - Z, Z - (h - rad)), 0)
    edge = np.minimum(np.minimum(X, w - X), np.minimum(Z, h - Z))
    corner = (qx > 0) & (qz > 0)
    d = np.where(corner, rad - np.hypot(qx, qz), edge)
    ring = np.floor(d + .001).astype(int)
    for x in range(w):
        for z in range(h):
            k = ring[x, z]
            if not 0 <= k < len(prof):
                continue
            t, c = prof[k]
            along = x if min(z, h - 1 - z) < min(x, w - 1 - x) else z
            if c == 'trim':                                    # stones of uneven length
                j = (along + (7 if (z < h / 2) ^ (x < w / 2) else 0)) % joint
                if j in (0, int(joint * .42)) and not corner[x, z]:
                    t -= 1; c = 'stoneM'
                elif (along // 3 + k * 5) % 11 == 4:
                    c = 'ivory'
            put(g, x, z, t, c)
    for bx, bz in blocks or []:
        for i in range(-5, 5):
            for j in range(-5, 5):
                e = max(abs(i + .5), abs(j + .5))
                x, z = bx + i, bz + j
                if 0 <= x < w and 0 <= z < h:
                    put(g, x, z, 7 if e < 4 else 5, 'gold' if e < 1.6 else ('stoneM' if 1.6 < e < 2.6 else 'trim'))
    return g


# window: corner slices 24 cells, top slice 44 cells (it carries the stone blocks at the foot of the title bar)
W = [(3, 'stoneL'), (6, 'trim'), (6, 'trim'), (4, 'sand'), (5, 'gold'), (3, 'stoneL')]
w, h = 24 + 80 + 24, 24 + 80 + 44
print('frame', save(f'{OUT}/frame.npz', [frame(w, h, 11, W, 40, [(4, h - 1 - 34), (w - 4, h - 1 - 34)])]))
print('frame-plain', save(f'{OUT}/frame-plain.npz', [frame(w, 128, 11, W, 40)]))
M = [(3, 'stoneL'), (5, 'trim'), (4, 'gold'), (3, 'stoneL')]
print('panel', save(f'{OUT}/panel.npz', [frame(16 + 40 + 16, 16 + 40 + 16, 8, M, 20)]))

# shelf: 320 x 42 cells, repeats sideways
n, m = 320, 42
g = Grid(n + 40, D, m)
tj = np.cumsum(rng.integers(15, 27, 40)); tj = set(tj[tj < n - 9].tolist() + [0])
bj = np.cumsum(rng.integers(13, 24, 40)); bj = set(bj[bj < n - 9].tolist() + [0])
wear = rng.random((n, m))
for X in range(n + 40):
    x = (X - 20) % n
    for z in range(m):
        if z >= 36:
            t, c = (8, 'trim') if z >= 38 else (6, 'trim')
            if x in tj:
                t, c = t - 2, 'stoneM'
            elif wear[x // 4, z // 3] > .8:
                c = 'ivory'
            if z == 41 and x not in tj and wear[x // 2, 3] > .93:
                t = 6
        elif z == 35:
            t, c = 4, 'stoneL'
        elif z == 34:
            t, c = 5, 'gold'
        elif z >= 6:
            t, c = 3, 'ivory' if wear[x // 5, z // 5] < .75 else 'white'
        elif z == 5:
            t, c = 3, 'stoneL'
        else:
            t, c = (7, 'trim') if z < 4 else (5, 'stoneL')
            if x in bj:
                t, c = t - 2, 'stoneM'
        put(g, X, z, t, c)
print('shelf', save(f'{OUT}/shelf.npz', [g]))
