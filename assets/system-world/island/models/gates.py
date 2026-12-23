"""Integration gate: two leaning sail towers with roof gardens, joined by an arched sky bridge. Origin plan (43, -10); lobbies x +-(5..11), z +-4.5, ceiling 4.3."""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np
from kit import *
from forms import *


def section(h, H, side, n):
    """Tower outline at height h: rounded plan that slims, turns and leans outward, then curls back at the top."""
    s = h / H; rx = 3.45 - .75 * smooth(0, .55, s) + .75 * smooth(.6, 1, s); rz = 4.9 - 1.5 * smooth(0, .5, s) + .9 * smooth(.62, 1, s)
    o = outline(n, rx, rz, p=3.0 - .7 * smooth(0, .4, s)); t = side * (.42 * smooth(.1, 1, s)); c, k = math.cos(t), math.sin(t); o = np.stack([o[:, 0] * c + o[:, 1] * k, -o[:, 0] * k + o[:, 1] * c], -1)
    lean = side * (8.0 + 1.9 * math.sin(s * math.pi * .95) - 1.2 * smooth(.7, 1, s)); return o + np.array([lean, .9 * math.sin(s * 3) - .6 * s])


def tower(M, G, side, H, q):
    n = {0: 56, 1: 32, 2: 16}[q]; floors = np.arange(5.2, H - 1.5, 3.4); m = {0: 34, 1: 18, 2: 8}[q]; hh = np.linspace(4.7, H, m)
    P = np.array([rise(section(h, H, side, n), h) for h in hh]); w = np.arange(n) / n; G.grid(P, 'glass', np.stack(np.broadcast_arrays(w[None] * 24, (hh[:, None] - 5.2)), -1), close_u=True)
    core = np.array([rise((section(h, H, side, 12) - section(h, H, side, 12).mean(0)) * .38 + section(h, H, side, 12).mean(0), h) for h in np.linspace(4.7, H, 9)]); M.grid(core, 'dark', close_u=True)
    if q < 2:
        for f in floors:
            o = section(f, H, side, n); nn = normals2(o); r = lambda d, e: rise(o + nn * d, f + e); M.grid(np.array([r(-.7, -.2), r(.1, -.18), r(.16, -.02), r(.1, .1), r(-.7, .1)]), 'bronze', close_u=True, mats=lambda i, j: ['warm', 'bronze', 'bronze', 'stone'][i])
        for j in range(0, n, 2 if q == 0 else 4): M.tube(np.array([rise(section(h, H, side, n), h)[j] for h in hh]) , .05, 'bronze', 4, caps=False)
    # Three stone sails wrap every tower: they rise from the podium corners, cross the face and overshoot the roof.
    ms = {0: 46, 1: 24, 2: 10}[q]; big = 96
    for a0, turn, top, wide in ((.80, 1.5, 1.10, 2.0), (2.36, 1.35, 1.04, 1.75), (3.95, 1.4, 1.07, 1.9), (5.48, 1.25, 1.02, 1.6)):
        t = np.linspace(0, 1, ms); hs = .5 + t * (H * top - .5); pts = []; ups = []
        for u, h in zip(t, hs):
            o = section(min(h, H), H, side, big); c = o.mean(0); a = (a0 + side * turn * smooth(.05, 1, u)) / TAU * big; i = int(a) % big; f = a - math.floor(a); p = o[i] * (1 - f) + o[(i + 1) % big] * f; d = (p - c) / np.linalg.norm(p - c)
            out = .42 + 2.0 * (1 - smooth(.13, .33, u)) + 1.5 * smooth(.84, 1, u); pts.append((p[0] + d[0] * out, h, p[1] + d[1] * out)); ups.append((d[0], 0, d[1]))
        sweep(M, pts, (wide * (.62 + .55 * smooth(0, .3, t) - .15 * smooth(.45, .8, t))) * (1 - .92 * smooth(.84, 1, t)), .62 - .3 * smooth(0, .5, t), q, up=np.array(ups), bulge=.12)
    o = section(H, H, side, n) * 1.0; o = o + normals2(o) * .55; plate(M, o, H + .35, .6); trough(M, o, H + .35, .12, .85, .5, kinds=['shrub', 'fern', 'bougain', 'grass', 'agapanthus'] if q == 0 else None, hang=['vine', 'bougainhang', 'vine'], step=1.0)
    c = o.mean(0)
    if q == 0: Mesh.plant('pine', c[0], H + .35, c[1], .42); Mesh.plant('olive', c[0] + 1.6, H + .35, c[1] + 1.2, .6); Mesh.plant('shrub', c[0] - 1.4, H + .35, c[1] - 1.3, 1)
    for i, f in enumerate((12.2, 25.8)):   # planted loggias bulge out of the facade
        if f > H - 4: continue
        o = section(f, H, side, n); nn = normals2(o); w = np.linspace(0, TAU, n, endpoint=False); amt = np.maximum(np.cos(w - (.2 + i * 2.6 * side)), 0) ** 2.2 * 1.9; o2 = o + nn * (.1 + amt[:, None]); plate(M, o2, f + .1, .42, light=False)
        if q == 0:
            for j in range(0, n, 2):
                if amt[j] > .7: p = o2[j] - nn[j] * .35; Mesh.plant(('vine', 'bougainhang')[j // 2 % 2], p[0] + nn[j][0] * .3, f + .3, p[1] + nn[j][1] * .3, .9, math.atan2(nn[j][0], nn[j][1])); Mesh.plant(('fern', 'shrub', 'bougain')[j // 2 % 3], p[0], f + .15, p[1], .6)


def build(M, G, q):
    podium(M, 30, -18, 56, -2, [(35, 3.4), (51, 3.4)], q, at=(43, -10)); H = {-1: 33.5, 1: 40.5}
    for side in (-1, 1):
        x0, x1 = sorted((side * 5, side * 11)); b = .88
        facade(M, G, (x1, 4.5), (x0, 4.5), b, 4.3, 6, q, gaps=[(3, 2, 2.92)]); facade(M, G, (x1, -4.5), (x1, 4.5), b, 4.3, 7, q); facade(M, G, (x0, 4.5), (x0, -4.5), b, 4.3, 7, q); facade(M, G, (x0, -4.5), (x1, -4.5), b, 4.3, 5, q)
        plate(M, outline({0: 64, 1: 32, 2: 16}[q], 4.6, 6.1, p=3.4, wave=.02, lobes=4), 4.85, .55, at=(side * 8, 0)); tower(M, G, side, H[side], q)
    # Sky bridge: glass tube on a bronze-edged stone arch, landing at 19.8 m.
    n = {0: 48, 1: 24, 2: 10}[q]; x = np.linspace(-7.4, 7.4, n); s = x / 7.4; zc = -.25 + 0 * x; y = 19.2 + 1.35 * (1 - s * s)
    sweep(M, np.stack([x, y - .1, zc], -1), 3.3, .34, q, across={0: 5, 1: 3, 2: 3}[q], up=(0, 1, 0), bulge=.0)
    for z in (-1.75, 1.75):
        a = np.linspace(-9.2, 9.2, n); r = a / 9.2; sweep(M, np.stack([a, 8.9 + 10.0 * np.sqrt(np.maximum(1 - (r * .985) ** 2, 0)) , 0 * a + z * (1 + .22 * r * r) - .25], -1), .85 + .7 * np.abs(r) ** 3, .42, q, up=np.stack([r * 1.0, np.sqrt(np.maximum(1 - r * r, 0)) + .05, 0 * r], -1), bulge=.06)
        if q < 2:
            for i in range(1, 14): t = -7.4 + 14.8 * i / 14; k = t / 9.2; M.tube([(t, 8.9 + 10 * math.sqrt(1 - (k * .985) ** 2), z * (1 + .22 * k * k) - .25), (t, 19.1 + 1.35 * (1 - (t / 7.4) ** 2), z * .93 - .25)], .04, 'bronze', 4, caps=False)
    w = np.linspace(-.25, math.pi + .25, {0: 13, 1: 8, 2: 5}[q]); T = np.array([[(xx, yy + .1 + 2.75 * max(math.sin(a), 0) , -.25 + 1.5 * math.cos(a)) for a in w] for xx, yy in zip(x, y)]); G.grid(T, 'glass', flip=True)
    if q < 2:
        for i in range(0, n, 4 if q == 0 else 3): M.tube(T[i], .055, 'bronze', 5)
        M.tube(np.stack([x, y + 2.7, zc], -1), .04, 'warm', 4)


main('integration-gate', build, [('far', (30, 17, 46), (0, 19, 0), 27), ('near', (3, 2.6, 26), (0, 15, 0), 21)])
