"""Operations beacon: hourglass of six twisting ribs, a saucer lantern with a light column, a fountain ring. Origin plan (0, 36), podium 9 x 9 m."""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np
from kit import *
from forms import *


def build(M, G, q):
    n = {0: 72, 1: 36, 2: 18}[q]; podium(M, -4.5, 31.5, 4.5, 40.5, [(0, 2.2)], q, at=(0, 36)); m = {0: 40, 1: 20, 2: 9}[q]; h = np.linspace(.9, 17.2, m)
    prof = [(.9, 3.55), (3, 2.55), (6, 1.55), (9, 1.12), (12, 1.45), (15, 2.9), (17.2, 4.9)]
    for k in range(6):
        a = k * TAU / 6 + TAU / 12 + 1.05 * smooth(1, 17, h); r = spline(prof, h); d = np.stack([np.sin(a), .0 * h, np.cos(a)], -1)
        sweep(M, np.stack([r * np.sin(a), h, r * np.cos(a)], -1), .95 - .35 * np.exp(-((h - 9) / 4) ** 2), .34 - .12 * smooth(3, 17, h), q, up=d, bulge=.09)
    hg = np.linspace(1.0, 16.8, m // 2); G.revolve(np.stack([np.maximum(spline(prof, hg) - .32, .5), hg], -1), 'glass', n // 2)
    M.revolve([(.42, .9), (.3, 9), (.42, 16.8)], 'aqua', 10)
    # Saucer: stone rim, bronze belly, glazed lantern and a crown ring.
    M.revolve([(1.2, 15.6), (3.4, 16.5), (5.0, 17.25), (5.5, 17.7), (5.62, 17.95), (5.5, 18.2), (4.9, 18.3), (3.6, 18.3)], 'bronze', n, mats=['bronze', 'bronze', 'warm', 'stone', 'stone', 'stone', 'paving'])
    G.revolve([(4.0, 18.3), (4.45, 19.6), (4.55, 20.9)], 'glass', n); M.revolve([(3.4, 20.7), (4.7, 20.85), (5.35, 21.15), (5.42, 21.35), (5.2, 21.55), (3.4, 21.95), (1.4, 22.2), (.9, 22.5), (.55, 23.8), (.0, 24)], 'stone', n, mats=['warm', 'bronze', 'stone', 'stone', 'stone', 'stone', 'bronze', 'bronze', 'aqua'])
    if q < 2:
        for i in range(18): a = i * TAU / 18; M.tube([(4.02 * math.sin(a), 18.3, 4.02 * math.cos(a)), (4.6 * math.sin(a), 20.9, 4.6 * math.cos(a))], .05, 'bronze', 4, caps=False)
        for i in range(3): a = i * TAU / 3; M.tube([(1.9 * math.sin(a), 22.1, 1.9 * math.cos(a)), (.98 * math.sin(a), 25.2, .98 * math.cos(a)), (.05, 28.4, 0)], [.09, .07, .03], 'bronze', 6)
    w = np.linspace(0, TAU, n, endpoint=False)
    # Bowls of flowers on the podium corners.
    for sx in (-1, 1):
        for sz in (-1, 1):
            M.revolve([(.3, .88), (.42, 1.0), (.78, 1.42), (.82, 1.52), (.72, 1.52), (.0, 1.46)], 'stone', n // 3, at=(sx * 3.75, 0, sz * 3.75), mats=['bronze', 'stone', 'stone', 'stone', 'soil'])
            if q == 0: Mesh.plant('lavender' if sx * sz > 0 else 'daisy', sx * 3.75, 1.48, sz * 3.75, .8)


main('operations-beacon', build, [('far', (17, 9, 30), (0, 12, 0), 30), ('near', (6, 2.4, 13), (0, 7, 0), 22)])
