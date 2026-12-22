"""Knowledge atrium: a bulbous bronze lattice dome over the garden court. Origin plan (-43, 36); ring wall r 9.45, 12 sides, door in front."""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np
from kit import *
from forms import *
PROF = [(5.05, 10.9), (6.2, 11.9), (8.2, 12.75), (10.6, 12.85), (14.0, 12.05), (17.4, 9.95), (20.2, 7.1), (22.3, 4.2), (24.0, 1.9), (25.6, .8), (28.4, .28)]


def build(M, G, q):
    podium(M, -55, 24, -31, 48, [(-43, 4.4)], q, at=(-43, 36)); n = {0: 96, 1: 48, 2: 24}[q]; b = .9
    R = lambda h: spline(PROF, h)
    # Mushroom piers on the twelve corners flare into the gallery; stone sills between them, the front bay stays open.
    for k in range(12):
        a = (k + .5) * TAU / 12; d = np.array([math.sin(a), 0, math.cos(a)]); m = {0: 14, 1: 8, 2: 4}[q]; t = np.linspace(0, 1, m)
        path = np.stack([d * (9.62 + .1 * s + 2.35 * s ** 3.2) + np.array([0, b + 3.95 * s ** .92, 0]) for s in t]); sweep(M, path, .62 + 1.7 * t ** 3.5, .42, q, up=d, bulge=.06)
        if k != 11 and q < 2 or q == 2 and k % 2:
            a0, a1 = a + .05, a + TAU / 12 - .05; w = np.linspace(a0, a1, 5); c = math.cos(TAU / 24) * 9.45
            if abs((k + 1) % 12) > 0:
                e0, e1 = np.array([math.sin(a), math.cos(a)]) * 9.55, np.array([math.sin(a + TAU / 12), math.cos(a + TAU / 12)]) * 9.55; mid = (e0 + e1) / 2; yaw = math.atan2(*mid)
                M.box((mid[0], b + .2, mid[1]), (np.linalg.norm(e1 - e0) - .7, .42, .5), 'stone', yaw=yaw, bevel=.04 if q == 0 else 0)
                if q == 0: M.box((mid[0] * 1.0, 4.45, mid[1] * 1.0), (np.linalg.norm(e1 - e0) - .5, .12, .2), 'bronze', yaw=yaw)
    for s in (-1, 1):
        if q < 2: M.box((s * 1.72, b + 1.7, 9.35), (.2, 3.4, .55), 'bronze'); M.box((0, b + 3.35, 9.35), (3.64, .2, .55), 'bronze') if s > 0 else None
    if q == 0: M.box((0, b + 3.23, 9.5), (3.1, .04, .1), 'warm')
    # Gallery ring with a planted rim: bougainvillea spills over it.
    o = outline(n, 12.45, p=2, wave=.018, lobes=12, phase=math.pi); plate(M, o, 5.0, .5, hole=outline(n, 9.0, p=2)); trough(M, o, 5.0, .25, .75, .42, kinds=['bougain', 'fern', 'shrub', 'agapanthus', 'bougain'] if q == 0 else None, hang=['bougainhang', 'vine', 'bougainhang'], step=1.0)
    # Lattice: two families of helices in bronze, a ring beam per crossing, clear glass inside.
    m = {0: 64, 1: 28, 2: 12}[q]; h = np.concatenate([np.linspace(5.05, 24.5, m), [26.4, 28.4]]); fam = {0: 12, 1: 12, 2: 6}[q]; turn = 1.15 * smooth(5, 25, h)
    for f in range(fam):
        for s in (-1, 1):
            a = (f + .5) * TAU / fam + s * turn * TAU / 12 * 2.2; r = R(h) + .05; P = np.stack([r * np.sin(a), h, r * np.cos(a)], -1)
            M.tube(P, (.17 - .10 * smooth(6, 24, h)) * (1 if q < 2 else 1.3), 'bronze', {0: 7, 1: 5, 2: 3}[q], caps=False)
    if q < 2:
        for f in range(12):   # twelve upright petals with a stone back
            a = f * TAU / 12; hh = np.linspace(5.0, 23.0, m // 2); r = R(hh) + .16; d = np.array([math.sin(a), 0, math.cos(a)]); sweep(M, np.stack([r * d[0], hh, r * d[2]], -1), .62 - .42 * smooth(5, 22, hh), .2 - .1 * smooth(5, 22, hh), q, across=3, up=d + np.array([0, .25, 0]), bulge=.05)
        for y in (9.3, 13.6, 17.8, 21.4): w = np.linspace(0, TAU, n, endpoint=False); r = float(R(y)) + .04; M.tube(np.stack([r * np.sin(w), 0 * w + y, r * np.cos(w)], -1), .07, 'bronze', 5, closed=True)
    hg = np.linspace(5.05, 25.5, {0: 34, 1: 18, 2: 8}[q]); G.revolve(np.stack([R(hg) - .04, hg], -1), 'dome', n)
    M.revolve([(1.55, 24.2), (1.2, 25.2), (.75, 26.6), (.4, 28.2), (.18, 30), (.03, 33)], 'bronze', 16); M.revolve([(0, 28.9), (.42, 29.3), (.5, 29.7), (.42, 30.1), (0, 30.5)], 'warm', 12)
    # Ring lamp floating around the tree crown and the tree's plinth.
    if q < 2:
        w = np.linspace(0, TAU, n, endpoint=False)
        for rr, y in ((5.4, 13.2), (3.9, 15.4)): M.tube(np.stack([rr * np.sin(w), y + .25 * np.sin(w * 2), rr * np.cos(w)], -1), .09, 'warm', 6, closed=True); [M.tube([(rr * math.sin(i * TAU / 6), y, rr * math.cos(i * TAU / 6)), (.9 * math.sin(i * TAU / 6), 23.6, .9 * math.cos(i * TAU / 6))], .012, 'bronze', 3, caps=False) for i in range(6)]
    M.revolve([(1.9, .88), (1.95, 1.32), (1.8, 1.42), (1.5, 1.42), (1.45, 1.3), (0, 1.36)], 'stone', n // 2, mats=['stone', 'stone', 'stone', 'soil', 'soil'])
    if q == 0:
        Mesh.plant('carob', 0, 1.3, 0, 1.75, .6)
        for i in range(9): a = i * TAU / 9; Mesh.plant(('fern', 'monstera', 'agapanthus')[i % 3], 1.45 * math.sin(a), 1.34, 1.45 * math.cos(a), .6)
        for i in range(20):
            a = i * TAU / 20 + .16
            if abs(math.sin(a / 2)) < .22: continue
            Mesh.plant(('banana', 'monstera', 'fern', 'palm')[i % 4], 8.35 * math.sin(a), 1.2, 8.35 * math.cos(a), (.7, .9, 1, .42)[i % 4])


main('knowledge-atrium', build, [('far', (30, 15, 38), (0, 11, 0), 30), ('door', (4, 2.6, 24), (0, 6, 6), 24)])
