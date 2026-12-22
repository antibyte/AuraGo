"""Compute foundry: copper and glass vessels glowing aqua over a vaulted stone hall. Origin plan (-43, -53); hall x +-10, z -9..3; three front vessels at z 5."""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np
from kit import *
from forms import *


def vessel(M, G, x, z, r, y0, h, q, glass=True, n=None):
    """Still-like vessel: stone foot, copper bowl, aqua core behind ribbed glass, copper dome with swan neck stub."""
    n = n or {0: 48, 1: 28, 2: 14}[q]; at = (x, 0, z); a, b = y0 + h * .26, y0 + h * .66
    M.revolve([(r * 1.0, y0), (r * 1.0, y0 + .35), (r * .93, y0 + .5), (r * .8, y0 + .55)], 'stone', n, at=at)
    M.revolve([(r * .72, y0 + .5), (r * .9, y0 + h * .1), (r * .985, y0 + h * .18), (r, a - .1), (r * 1.03, a), (r, a + .12), (r * .94, a + .14)], 'copper', n, at=at, mats=['copper'] * 4 + ['bronze', 'bronze'])
    (G if glass else M).revolve([(r * .95, a + .1), (r * .97, (a + b) / 2), (r * .95, b - .1)], 'glass' if glass else 'copper', n, at=at)
    M.revolve([(r * .52, a), (r * .60, (a + b) / 2), (r * .52, b)], 'aqua', max(n // 2, 8), at=at)
    M.revolve([(r * .94, b - .14), (r, b - .12), (r * 1.03, b), (r, b + .1), (r * .97, b + h * .05), (r * .82, b + h * .14), (r * .55, b + h * .21), (r * .3, b + h * .255), (r * .2, b + h * .3), (r * .2, y0 + h)], 'copper', n, at=at, mats=['bronze', 'bronze', 'bronze'] + ['copper'] * 6)
    if q < 2:
        for i in range(12 if q == 0 else 8): w = i * TAU / (12 if q == 0 else 8); M.tube([(x + r * .985 * math.sin(w), a, z + r * .985 * math.cos(w)), (x + r * 1.0 * math.sin(w), (a + b) / 2, z + r * 1.0 * math.cos(w)), (x + r * .985 * math.sin(w), b, z + r * .985 * math.cos(w))], .055, 'bronze', 5, caps=False)
        if q == 0:
            for yy, rr in ((y0 + h * .14, .955), (b + h * .1, .905)):
                for i in range(20): w = i * TAU / 20; M.revolve([(.05, 0), (.045, .03), (0, .05)], 'bronze', 6, at=(x + r * rr * math.sin(w) * 1.0, yy, z + r * rr * math.cos(w)))


def pipe(M, keys, r, q, mat='copper'):
    P = curve(keys, {0: 44, 1: 20, 2: 9}[q]); M.tube(P, r, mat, {0: 12, 1: 8, 2: 5}[q])
    if q == 0:
        for i in range(4, len(P) - 3, 9): t = P[i + 1] - P[i - 1]; t /= np.linalg.norm(t); M.tube([P[i] - t * .07, P[i] + t * .07], r * 1.28, 'bronze', 12)


def build(M, G, q):
    podium(M, -55.5, -64.5, -30.5, -41.5, [(-46.75, 3), (-39.25, 3)], q, at=(-43, -53)); b = .88; n = {0: 80, 1: 40, 2: 20}[q]
    facade(M, G, (10, 3), (-10, 3), b, 4.5, 16, q, gaps=[(10 - 3.75, 2.4, 3.12), (10 + 3.75, 2.4, 3.12)])
    # Stone hall: vaulted ashlar walls with arched windows on the sides and the back.
    for a_, b_, k in (((10, -9), (10, 3), 3), ((-10, 3), (-10, -9), 3), ((-10, -9), (10, -9), 5)):
        a_, b_ = np.array(a_, float), np.array(b_, float); L = np.linalg.norm(b_ - a_); u = (b_ - a_) / L; nn = np.array([u[1], -u[0]]); nn = nn if nn @ ((a_ + b_) / 2) > 0 else -nn; bay = L / k; yaw = math.atan2(-u[1], u[0])
        for i in range(k + 1): p = a_ + u * i * bay + nn * .12; M.box((p[0], 2.75, p[1]), (.9, 3.8, .75), 'ashlar', yaw=yaw, bevel=.06 if q == 0 else 0)
        for i in range(k):
            w = np.linspace(0, math.pi, {0: 14, 1: 8, 2: 4}[q]); rr = bay / 2 - .45; c = a_ + u * (i + .5) * bay; P = [(c + u * (-rr * math.cos(t)) + nn * .2) for t in w]
            top = np.array([[(p[0], 4.7, p[1]) for p in P], [(p[0], 2.6 + rr * .92 * math.sin(t) * min(1, 1.85 / rr), p[1]) for p, t in zip(P, w)], [(p[0] - nn[0] * .5, 2.6 + rr * .92 * math.sin(t) * min(1, 1.85 / rr), p[1] - nn[1] * .5) for p, t in zip(P, w)]]); M.grid(top[::-1] if False else top, 'ashlar', smooth_=False); M.grid(top[:, ::-1], 'ashlar', smooth_=False)
            G.grid([[(*(c - u * rr)[:1], b, (c - u * rr)[1]), (*(c + u * rr)[:1], b, (c + u * rr)[1])], [(*(c - u * rr)[:1], 4.6, (c - u * rr)[1]), (*(c + u * rr)[:1], 4.6, (c + u * rr)[1])]], 'glass', flip=bool(np.array([-u[1], u[0]]) @ nn < 0))
    o = outline(n, 11.6, 7.4, p=5); plate(M, o, 5.1, .62, at=(0, -3)); trough(M, o + np.array([0, -3]), 5.1, .3, .8, .45, kinds=['shrub', 'fern', 'bougain', 'grass'] if q == 0 else None, hang=['vine', 'vine', 'bougainhang'], step=1.1)
    # Two great vessels on the roof terrace, three slender ones flank the doors.
    vessel(M, G, -4.7, -4.2, 4.15, 5.1, 15.5, q); vessel(M, G, 5.0, -3.6, 3.7, 5.1, 13.2, q)
    for x in (-7.5, 0, 7.5): vessel(M, G, x, 5.0, 2.45, .88, 8.4 if x else 9.4, q, n={0: 36, 1: 20, 2: 10}[q])
    pipe(M, [(-4.7, 20.4, -4.2), (-4.7, 22.2, -4.2), (-3.4, 23.6, -4.1), (-.4, 23.7, -3.9), (2.6, 22.6, -3.7), (4.6, 20.2, -3.6), (5.0, 18.1, -3.6)], .5, q)
    pipe(M, [(-7.5, 9.1, 5), (-7.5, 10.6, 5), (-7.9, 11.6, 3.6), (-8.4, 11.2, .6), (-7.6, 9.6, -2.0)], .32, q); pipe(M, [(7.5, 9.1, 5), (7.5, 10.4, 5), (7.8, 11.2, 3.4), (7.9, 10.6, .4), (7.2, 9.2, -1.6)], .32, q)
    pipe(M, [(0, 10.1, 5), (0, 11.8, 5), (.3, 12.9, 3.4), (.6, 12.7, .2), (1.6, 11.0, -2.6)], .32, q)
    pipe(M, [(9.6, 5.3, -8.2), (9.6, 12.5, -8.2), (9.4, 14.2, -7.4), (7.9, 14.6, -5.4), (6.6, 13.8, -4.4)], .36, q); M.tube([(-9.7, 5.2, -8.3), (-9.7, 19.5, -8.3)], .55, 'stone', {0: 20, 1: 12, 2: 6}[q]); M.revolve([(.55, 19.4), (.85, 19.7), (.9, 20.2), (.7, 20.5), (.4, 20.5)], 'bronze', {0: 20, 1: 12, 2: 6}[q], at=(-9.7, 0, -8.3))
    if q < 2:
        for x, z, r, y in ((-4.7, -4.2, 4.75, 9.6), (5.0, -3.6, 4.3, 9.0)):   # maintenance walks
            w = np.linspace(0, TAU, n // 2, endpoint=False); ring = lambda rr: np.stack([x + rr * np.sin(w), z + rr * np.cos(w)], -1); M.grid(np.array([rise(ring(r - .6), y - .12), rise(ring(r + .25), y - .12), rise(ring(r + .25), y), rise(ring(r - .6), y)]), 'bronze', close_u=True); M.tube(rise(ring(r + .2), y + 1.0), .035, 'bronze', 5, closed=True)
            for i in range(16): t = i * TAU / 16; M.tube([(x + (r + .2) * math.sin(t), y, z + (r + .2) * math.cos(t)), (x + (r + .2) * math.sin(t), y + 1, z + (r + .2) * math.cos(t))], .025, 'bronze', 4, caps=False)
    if q == 0:
        for x in (-11.6, 11.6):
            for z in (-9, -5, -1, 3, 8): M.revolve([(.45, .88), (.62, 1.1), (.75, 1.6), (.65, 1.6), (0, 1.52)], 'ashlar', 16, at=(x, 0, z), mats=['ashlar', 'ashlar', 'ashlar', 'soil']); Mesh.plant('cypress' if z % 2 else 'olive', x, 1.5, z, .42)


main('compute-foundry', build, [('far', (28, 13, 34), (0, 9, 0), 28), ('near', (7, 2.6, 21), (-1, 7, 0), 21)])
