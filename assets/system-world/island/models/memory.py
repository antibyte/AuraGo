"""Memory archive: hanging-garden terraces with arcades around a tall archive hall, open amphitheatre crown for the hologram (roof at 21 m).
Origin plan (-43, -10); hall x +-11, z -10..8, ceiling 6.1, doors at -5 and 5."""
import sys, os, math; sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import numpy as np
from kit import *
from forms import *
# level: floor height, terrace half axes, wall half axes, centre z, wave phase
LEVELS = [(6.6, 15.4, 12.6, 10.4, 8.4, -.8, 0), (10.4, 12.0, 10.2, 8.2, 6.9, -1.6, 1.1), (14.2, 9.9, 8.6, 6.4, 5.5, -1.5, 2.3), (17.8, 7.8, 7.2, 5.5, 4.8, -1.9, 3.4)]
SHIFT = (0, -1.5, 1.1, -.2)   # terraces slide against each other like strata


def arcade(M, G, o, y0, y1, count, q, skip=None):
    """Round-arched arcade along an outline: stone piers growing into arches, glass behind, warm light on the soffit."""
    n2 = normals2(o); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.concatenate([o, o[:1]]), axis=0), axis=1))]); at = lambda s: np.array([np.interp(s % L[-1], L, np.append(o[:, k], o[0, k])) for k in (0, 1)]); nm = lambda s: (lambda v: v / np.linalg.norm(v))(np.array([np.interp(s % L[-1], L, np.append(n2[:, k], n2[0, k])) for k in (0, 1)]))
    bay = L[-1] / count; H = y1 - y0; pier = min(.52, bay * .16); rad = (bay - 2 * pier) / 2; spring = max(y1 - .35 - rad, y0 + .9); m = {0: 9, 1: 5, 2: 3}[q]
    for i in range(count):
        s0 = i * bay; w = np.linspace(0, math.pi, 2 * m + 1); ss = np.concatenate([[s0, s0 + pier], s0 + bay / 2 - rad * np.cos(w), [s0 + bay - pier, s0 + bay]]); yy = np.concatenate([[y0, y0], spring + rad * np.sin(w), [y0, y0]])
        ss = np.insert(ss, 2, s0 + pier); yy = np.insert(yy, 2, spring); ss = np.insert(ss, len(ss) - 2, s0 + bay - pier); yy = np.insert(yy, len(yy) - 2, spring)
        P = np.array([at(s) for s in ss]); Q = np.array([nm(s) for s in ss]); f = lambda d, y: np.stack([P[:, 0] + Q[:, 0] * d, np.broadcast_to(y, len(P)), P[:, 1] + Q[:, 1] * d], -1)
        M.grid(np.array([f(0, yy), f(0, y1)]), 'ashlar', np.stack([np.broadcast_to(ss, (2, len(ss))), np.array([yy, 0 * yy + y1])], -1), smooth_=False); M.grid(np.array([f(-.7, yy), f(0, yy)]), 'plaster', smooth_=False)
    G.grid(np.array([rise(o - n2 * .72, y0), rise(o - n2 * .72, y1)]), 'glass', np.stack(np.broadcast_arrays(L[None, :-1], np.array([0, H])[:, None]), -1), close_u=True)


def build(M, G, q):
    podium(M, -56, -21, -30, 1, [(-48, 4.2), (-38, 4.2)], q, at=(-43, -10)); b = .88; n = {0: 96, 1: 48, 2: 24}[q]
    facade(M, G, (11, 8), (-11, 8), b, 6.1, 18, q, gaps=[(16, 2.8, 3.5), (6, 2.8, 3.5)]); facade(M, G, (11, -10), (11, 8), b, 6.1, 15, q); facade(M, G, (-11, 8), (-11, -10), b, 6.1, 15, q); facade(M, G, (-11, -10), (11, -10), b, 6.1, 18, q)
    # Colonnade of flaring piers carries the lowest terrace.
    m = {0: 12, 1: 7, 2: 4}[q]; t = np.linspace(0, 1, m); o0 = outline(24, 12.15, 10.0, p=5); nn = normals2(o0)
    for i in range(24):
        p, d = o0[i] + np.array([0, -1]), nn[i]
        if p[1] > 7.5 and min(abs(p[0] - 5), abs(p[0] + 5)) < 1.9: continue
        P = np.stack([np.array([p[0] + d[0] * 1.7 * s ** 3, b + 5.3 * s ** .95, p[1] + d[1] * 1.7 * s ** 3]) for s in t]); sweep(M, P, .55 + 1.5 * t ** 3.5, .42, q, up=(d[0], 0, d[1]), bulge=.05)
    soil = ['shrub', 'bougain', 'fern', 'lavender', 'hibiscus', 'bougain', 'agapanthus', 'grass']; hang = ['vine', 'bougainhang', 'vine', 'vine', 'bougainhang']
    for i, (y, tx, tz, wx, wz, cz, ph) in enumerate(LEVELS):
        o = outline(n, tx, tz, p=2.5, wave=.05, lobes=5, phase=ph) + np.array([SHIFT[i], cz]); plate(M, o, y, .55 if i else .62); trough(M, o, y, .15, 1.0, .55, kinds=soil if q == 0 else None, hang=hang, step=.95)
        if q == 0: guard(M, G, o - normals2(o) * 1.35, y, inset=0, glass=False, post=1.2)
        top = LEVELS[i + 1][0] - .55 if i < 3 else 20.4; arcade(M, G, outline(n, wx, wz, p=2.7) + np.array([SHIFT[i], cz]), y, top, {0: 18, 1: 14, 2: 12, 3: 10}[i] if q < 2 else 8, q)
        if q == 0:
            for j, (k, s) in enumerate((('cypress', .36), ('olive', .62), ('cypress', .42), ('olive', .55), ('banana', .7), ('palm', .4))): a = j * TAU / 6 + ph; r = .5 * (np.array([tx, tz]) + np.array([wx, wz])) - .1; Mesh.plant(k, SHIFT[i] + r[0] * math.sin(a), y, cz + r[1] * math.cos(a), s)
    # Crown: amphitheatre bowl with a bronze ring for the hologram and planted urns.
    cz = -1.9; o = outline(n, 6.9, 6.2, p=2.3) + np.array([0, cz]); plate(M, o, 20.95, .6); w = np.linspace(0, TAU, n, endpoint=False)
    M.revolve([(5.2, 20.95), (5.2, 21.25), (4.7, 21.25), (4.7, 21.08), (4.2, 21.08), (4.2, 20.98), (3.1, 20.98), (3.02, 20.985), (2.9, 20.985), (2.82, 20.98), (1.3, 20.98), (1.24, 20.985), (0, 20.985)], 'stone', n // 2, at=(0, 0, 0 + cz * 0), mats=['bronze', 'stone', 'warm', 'stone', 'bronze', 'paving', 'bronze', 'aqua', 'bronze', 'stone', 'bronze', 'paving'])
    if q < 2: guard(M, G, o, 20.95, inset=.45, h=1.0, post=1.1)
    if q == 0:
        for i in range(12): a = i * TAU / 12; x, z = 5.75 * math.sin(a), 5.2 * math.cos(a) + cz; M.revolve([(.34, 20.95), (.5, 21.3), (.46, 21.4), (0, 21.36)], 'stone', 14, at=(x, 0, z), mats=['stone', 'stone', 'soil']); Mesh.plant(('lavender', 'bougain', 'agapanthus', 'shrub')[i % 4], x, 21.36, z, .7)
    # Water chute down the south face: basin per terrace, the runtime adds the falling sheets (markers in the plants file).
    for i, (y, tx, tz, wx, wz, c, ph) in enumerate(LEVELS):
        z = c + tz * .93
        if q == 0: Mesh.plant('fall', SHIFT[i], y + .1, z + .35, 2.0, 0)


main('memory-archive', build, [('far', (34, 20, 42), (0, 12, 0), 28), ('near', (9, 2.6, 29), (0, 11, 0), 21)])
