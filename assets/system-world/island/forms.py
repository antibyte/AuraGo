"""Shared architectural forms of the island landmarks: outlines, terrace plates, balustrades, arcades, podiums, ribs."""
import math
import numpy as np
from kit import Mesh, smooth, spline

TAU = 2 * math.pi


def outline(n, rx, rz=None, p=2.6, wave=0, lobes=5, phase=0):
    """Closed superellipse outline (n, 2) counter-clockwise seen from above: point k = (x, z), k = 0 at +z (front)."""
    rz = rx if rz is None else rz; w = np.linspace(0, TAU, n, endpoint=False); s, c = np.sin(w), np.cos(w)
    k = (np.abs(s) ** p + np.abs(c) ** p) ** (-1 / p) * (1 + wave * np.cos(lobes * w + phase)); return np.stack([rx * k * s, rz * k * c], -1)


def normals2(o):
    t = np.roll(o, -1, 0) - np.roll(o, 1, 0); n = np.stack([t[:, 1], -t[:, 0]], -1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    if ((o - o.mean(0)) * n).sum() < 0: n = -n
    return n


def rise(o, y): return np.stack([o[:, 0], np.broadcast_to(np.asarray(y, float), len(o)), o[:, 1]], -1)


def plate(M, o, y, thick=.45, mat='stone', top='paving', under='plaster', nose=.12, trim='bronze', hole=None, at=(0, 0), light=True):
    """Terrace slab with a rounded nose, a bronze trim line and optional light strip underneath; `hole` is an inner outline."""
    o = np.asarray(o) + np.array(at); n = normals2(o); r = lambda d, h: rise(o + n * d, y + h); c = o.mean(0)
    inner = (np.asarray(hole) + np.array(at)) if hole is not None else c + (o - c) * .02
    rows = [rise(inner, y - thick), r(-.55, -thick), r(-.45, -thick + .02), r(-.25, -thick + .02), r(-.10, -thick * .72), r(0, -thick * .45), r(0, -thick * .28), r(-.05, -.03), r(-.12, 0), r(-.9, 0), rise(inner, y)]
    mats = [under, 'warm' if light else under, under, mat, mat, trim, mat, mat, top, top]
    M.grid(np.array(rows), mat, close_u=True, mats=lambda i, j: mats[i]); return o


def guard(M, G, o, y, inset=.3, h=1.05, post=1.5, start=0, end=None, glass=True, mat='bronze'):
    """Glass guard with a slim rail and posts along an outline (indices start..end, closed when end is None)."""
    n = normals2(o); q = o - n * inset
    q = q if end is None else q[np.arange(start, end + 1) % len(q)]
    closed = end is None; P = rise(q, y + h); M.tube(P, .035, mat, 6, closed=closed)
    if glass: G.grid(np.array([rise(q, y + .06), rise(q, y + h - .05)]), 'glass', close_u=closed)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.concatenate([q, q[:1]]) if closed else q, axis=0), axis=1))])
    for d in np.arange(0, L[-1] - (.4 if closed else 0), post):
        i = min(np.searchsorted(L, d, 'right') - 1, len(q) - 1); j = (i + 1) % len(q) if closed else min(i + 1, len(q) - 1); f = (d - L[i]) / max(L[min(i + 1, len(L) - 1)] - L[i], 1e-6); x, z = q[i] * (1 - f) + q[j] * f
        M.box((x, y + h / 2, z), (.045, h, .045), mat)


def trough(M, o, y, inset=.45, width=.8, h=.5, mat='stone', kinds=None, step=.9, hang=None, skip=None):
    """Planter running along an outline; registers plants on top and hanging plants over the edge."""
    n = normals2(o); r = lambda d, e: rise(o - n * d, y + e)
    M.grid(np.array([r(inset - .1, 0), r(inset - .1, h), r(inset, h + .03), r(inset + .08, h), r(inset + .08, h - .1), r(inset + width - .08, h - .1), r(inset + width - .08, h), r(inset + width, h + .03), r(inset + width + .1, h), r(inset + width + .1, 0)]), mat, close_u=True,
           mats=lambda i, j: 'soil' if i == 4 else mat)
    if not kinds: return
    q = np.concatenate([o, o[:1]]); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]); k = 0
    for d in np.arange(step / 2, L[-1], step):
        i = np.searchsorted(L, d, 'right') - 1; f = (d - L[i]) / (L[i + 1] - L[i]); p = q[i] * (1 - f) + q[i + 1] * f; m = n[i % len(n)]; a = math.atan2(m[0], m[1])
        if skip and skip(p[0], p[1]): k += 1; continue
        s = p - m * (inset + width / 2); Mesh.plant(kinds[(k * 7 + k // 3) % len(kinds)], s[0], y + h - .1, s[1], .8 + .35 * ((k * 13) % 7) / 7)
        if hang and (k * 5) % 7 < 4: e = p - m * (inset - .12); Mesh.plant(hang[(k * 3) % len(hang)], e[0], y + h, e[1], .9 + .4 * ((k * 11) % 5) / 5, a)
        k += 1


def podium(M, x0, z0, x1, z1, stairs, q, mat='stone', at=(0, 0)):
    """Podium .88 m with six risers per flight (sysworld-lobbies.js), honed nose and a light line."""
    b = .88; st = b / 6; cx, cz = (x0 + x1) / 2 - at[0], (z0 + z1) / 2 - at[1]; M.box((cx, b / 2 - .06, cz), (x1 - x0, b + .12, z1 - z0), mat, bevel=.05 if q == 0 else 0, top='paving'); front = z1 - at[1]
    for x, w in stairs:
        for i in range(5): M.box((x - at[0], (b - st * (i + 1)) / 2 - .05, front + .32 * i + .16), (w, b - st * (i + 1) + .1, .32), mat, bevel=.02 if q == 0 else 0, top='paving')
        for sx in (-1, 1):
            X = x - at[0] + sx * (w / 2 + .36); M.box((X, .45, front + .85), (.7, 1.1, 1.9), mat, bevel=.05 if q == 0 else 0); M.box((X, 1.0, front + .85), (.5, .08, 1.7), 'soil')
            if q == 0:
                for d, k in ((.3, 'lavender'), (.85, 'agapanthus'), (1.4, 'lavender')): Mesh.plant(k, X, 1.02, front + d, .7)
    if q == 0:
        for sx, sz, L in ((0, -1, x1 - x0), (-1, 0, z1 - z0), (1, 0, z1 - z0)): M.box((cx + sx * ((x1 - x0) / 2 + .015), .2, cz + sz * ((z1 - z0) / 2 + .015)), (L - .8, .05, .03), 'warm', yaw=0 if sz else math.pi / 2)


def facade(M, G, a, b, y0, y1, bays, q, mat='bronze', depth=.3, arch=0, gaps=()):
    """Glazed wall from plan point a to b (x, z), outside on the left of a->b seen from above; `gaps` = (centre, width, height) doors measured along the wall."""
    a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b - a); u = (b - a) / L; n = np.array([-u[1], u[0]]); yaw = math.atan2(-u[1], u[0]); at = lambda s, d=0: a + u * s + n * d
    turn = n @ ((a + b) / 2) < 0; n = -n if turn else n   # panes must face outward whichever way the wall was drawn
    cuts = [0] + [v for g in sorted(gaps) for v in (g[0] - g[1] / 2, g[0] + g[1] / 2)] + [L]
    pane = lambda s0, s1, h0, h1: G.grid([[(*at(s0)[:1], h0, at(s0)[1]), (*at(s1)[:1], h0, at(s1)[1])], [(*at(s0)[:1], h1, at(s0)[1]), (*at(s1)[:1], h1, at(s1)[1])]], 'glass', [[(s0, h0 - y0), (s1, h0 - y0)], [(s0, h1 - y0), (s1, h1 - y0)]], flip=turn)
    for i in range(0, len(cuts), 2): pane(cuts[i], cuts[i + 1], y0, y1)
    for c, w, h in gaps:
        pane(c - w / 2, c + w / 2, y0 + h, y1)
        if q < 2:
            for s in (-1, 1): p = at(c + s * (w / 2 + .1), .1); M.box((p[0], y0 + h / 2 + .1, p[1]), (.2, h + .2, .6), mat, yaw=yaw)
            p = at(c, .1); M.box((p[0], y0 + h + .12, p[1]), (w + .4, .2, .6), mat, yaw=yaw); p = at(c, .3); M.box((p[0], y0 + h - .01, p[1]), (w - .1, .04, .1), 'warm', yaw=yaw)
    if q == 2: return
    for i in range(bays + 1):
        s = L * i / bays
        if any(abs(s - c) < w / 2 + .15 for c, w, _ in gaps): continue
        p = at(s, .06); M.box((p[0], (y0 + y1) / 2, p[1]), (.07, y1 - y0, depth), mat, yaw=yaw)
    for i in range(0, len(cuts), 2): p = at((cuts[i] + cuts[i + 1]) / 2, .02); M.box((p[0], y0 + .1, p[1]), (cuts[i + 1] - cuts[i], .2, .14), mat, yaw=yaw)
    p = at(L / 2, .02); M.box((p[0], y1 - .06, p[1]), (L, .12, .16), mat, yaw=yaw)


def sweep(M, path, width, thick, q, across=None, mat='stone', rim='bronze', up=None, bulge=.1, uv=None):
    """Sculpted rib: a sheet along a 3D path; `up` = outward direction per point (n, 3)."""
    C = np.asarray(path, float); n = len(C); T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); O = np.broadcast_to(np.asarray(up, float), C.shape)
    W = np.cross(T, O); W /= np.linalg.norm(W, axis=1, keepdims=True) + 1e-9; N = np.cross(W, T); N *= np.sign((N * O).sum(1, keepdims=True) + 1e-9)
    width = np.broadcast_to(np.asarray(width, float), n); thick = np.broadcast_to(np.asarray(thick, float), n); across = across or {0: 7, 1: 5, 2: 3}[q]; u = np.linspace(-1, 1, across)
    P = C[:, None] + W[:, None] * (u[None, :, None] * width[:, None, None] / 2) - N[:, None] * ((u ** 2)[None, :, None] * width[:, None, None] * bulge)
    dn = N[:, None] + W[:, None] * (u[None, :, None] * bulge * 4); dn /= np.linalg.norm(dn, axis=2, keepdims=True); m = across // 2
    if np.cross(P[1, m + 1] - P[1, m], P[2, m] - P[1, m]) @ N[1] < 0: P = P[:, ::-1]; dn = dn[:, ::-1]
    M.shell(P, dn, thick, mat, rim=rim, round_={0: 5, 1: 3, 2: 1}[q])


def curve(keys, n):
    """Smooth 3D curve through points, evenly parameterised by chord length."""
    k = np.array(keys, float); s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(k, axis=0), axis=1))]); return spline(list(zip(s, k)), np.linspace(0, s[-1], n))


def main(name, build, cams, ground=0.0):
    """Entry of every landmark script: -- <out dir> [preview]."""
    import sys, bpy
    from kit import reset, bake_ao, export, save_plants, preview
    out = sys.argv[sys.argv.index('--') + 1]; look = 'preview' in sys.argv; reset()
    for q in (0,) if look else (0, 1, 2):
        M, G = Mesh(), Mesh(); build(M, G, q); obs = [M.build(f'{name}_{q}')] + ([G.build(f'{name}_glass_{q}')] if G.n else [])
        if q == 0: save_plants(f'{out}/{name}-plants.json')
        if look: print('TRIS', name, [sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs]); preview(f'{out}/{name}', cams, size=(1200, 850), samples=24)
        else: bake_ao([obs[0]], samples=32); export(obs, f'{out}/{name}-lod{q}.glb'); [bpy.data.objects.remove(o) for o in obs]
