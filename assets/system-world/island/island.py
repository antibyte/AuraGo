"""Island height field of System World: writes height.npy, masks and a preview (py -3.13 island.py <out dir>).

World metres, x east, z south, sea level 0. The city rectangle comes from land.py; everything around it is
composed from a coast polygon, a massif, two falls and a mole, then eroded with droplets.
"""
import sys, os
import numpy as np, cv2
from numba import njit
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(__file__))
import land, isles_land

N, SIZE, CX, CZ = 1600, 640.0, 0.0, -40.0
CELL = SIZE / N
RNG = np.random.default_rng(20261221)
COAST = [(-73, 86), (-81, 72), (-84, 56), (-93, 42), (-96, 22), (-109, 4), (-112, -22), (-124, -40), (-125, -66), (-140, -84),
         (-139, -108), (-155, -128), (-168, -160), (-158, -196), (-128, -222), (-112, -246), (-70, -262), (-24, -280), (30, -270),
         (72, -272), (104, -250), (146, -226), (170, -180), (160, -142), (146, -112), (152, -78), (170, -52), (166, -18),
         (150, 8), (150, 40), (163, 70), (158, 98), (138, 116), (112, 122), (92, 112), (80, 100), (68, 92)]
MOLE = [(-73, 84), (-92, 104), (-99, 126), (-94, 148), (-78, 165), (-60, 173)]
ISLETS = [(-196, 96, 17, 26, 9), (-216, 118, 10, 15, 7), (-178, 40, 7, 19, 6), (196, 88, 20, 5, 14), (214, -120, 13, 24, 8),
          (-190, -60, 9, 22, 6), (-176, -44, 5, 13, 4), (-170, 62, 4, 8, 3), (232, 40, 9, 3, 9), (60, 226, 15, 7, 12), (-30, -312, 14, 26, 8)]


def grid():
    a = (np.arange(N) + .5) * CELL - SIZE / 2
    return np.meshgrid(a + CX, a + CZ)


def noise(scale, octaves=5, gain=.5, ridged=False, seed=0):
    """Tile-free gradient-like fBm from smoothed random grids; about -1..1 (ridged 0..1)."""
    rng = np.random.default_rng(seed); out = np.zeros((N, N)); amp = tot = 1.0; tot = 0
    for o in range(octaves):
        s = scale / 2 ** o; n = int(np.ceil(SIZE / s)) + 5
        if s < CELL * 2: break
        g = rng.standard_normal((n, n)).astype(np.float32) * .62
        off = rng.random(2)
        # Separable cubic B-spline: exact, so no interpolation steps show up as terraces.
        def basis(o_):
            t = np.arange(N) * CELL / s + 1 + o_; k = np.floor(t).astype(int); f = t - k; B = np.zeros((N, n))
            for q, w in enumerate(((1 - f) ** 3 / 6, (3 * f ** 3 - 6 * f ** 2 + 4) / 6, (-3 * f ** 3 + 3 * f ** 2 + 3 * f + 1) / 6, f ** 3 / 6)):
                B[np.arange(N), k + q - 1] = w
            return B
        v = basis(off[1]) @ (g * 2.1) @ basis(off[0]).T
        out += amp * ((1 - np.abs(v) * 1.35) if ridged else v); tot += amp; amp *= gain
    return out / tot


def warp(img, dx, dz):
    j, i = np.mgrid[0:N, 0:N].astype(float)
    return nd.map_coordinates(img, [j + dz / CELL, i + dx / CELL], order=1, mode='nearest')


def poly_mask(pts):
    m = np.zeros((N, N), np.uint8)
    p = np.array([[(x - CX + SIZE / 2) / CELL, (z - CZ + SIZE / 2) / CELL] for x, z in pts])
    cv2.fillPoly(m, [np.round(p * 16).astype(np.int32)], 1, shift=4)
    return m


def sdf(m):
    return (cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)) * CELL


def smoothpoly(pts, k=8):
    """Closed Catmull-Rom through the coast points."""
    p = np.array(pts, float); n = len(p); out = []
    for i in range(n):
        a, b, c, d = p[i - 1], p[i], p[(i + 1) % n], p[(i + 2) % n]
        for t in np.arange(k) / k:
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def polyline(X, Z, pts):
    """Distance to an open polyline and the arc parameter 0..1 of the nearest point."""
    best = np.full(X.shape, 1e9); at = np.zeros(X.shape); L = [0]
    for (ax, az), (bx, bz) in zip(pts, pts[1:]): L.append(L[-1] + np.hypot(bx - ax, bz - az))
    for i, ((ax, az), (bx, bz)) in enumerate(zip(pts, pts[1:])):
        dx, dz = bx - ax, bz - az; t = np.clip(((X - ax) * dx + (Z - az) * dz) / (dx * dx + dz * dz), 0, 1)
        d = np.hypot(X - ax - t * dx, Z - az - t * dz); k = d < best
        best[k] = d[k]; at[k] = (L[i] + t[k] * (L[i + 1] - L[i])) / L[-1]
    return best, at


S = land.smooth


@njit(cache=True)
def erode(h, hard, drops, seed, steps=70, inertia=.08, cap=5., dep=.25, ero=.28, evap=.018, grav=9., minslope=.01):
    np.random.seed(seed); n = h.shape[0]
    for _ in range(drops):
        px = np.random.random() * (n - 3) + 1; py = np.random.random() * (n - 3) + 1
        dx = dy = 0.; sp = 1.; wat = 1.; sed = 0.
        for _s in range(steps):
            i = int(px); j = int(py); u = px - i; v = py - j
            a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
            gx = (b - a) * (1 - v) + (d - c) * v; gy = (c - a) * (1 - u) + (d - b) * u
            H0 = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v
            if H0 < -1.: break
            dx = dx * inertia - gx * (1 - inertia); dy = dy * inertia - gy * (1 - inertia)
            L = (dx * dx + dy * dy) ** .5
            if L < 1e-6: break
            dx /= L; dy /= L; nx = px + dx; ny = py + dy
            if nx < 1 or ny < 1 or nx > n - 3 or ny > n - 3: break
            ii = int(nx); jj = int(ny); uu = nx - ii; vv = ny - jj
            H1 = h[jj, ii] * (1 - uu) * (1 - vv) + h[jj, ii + 1] * uu * (1 - vv) + h[jj + 1, ii] * (1 - uu) * vv + h[jj + 1, ii + 1] * uu * vv
            dh = H1 - H0; C = max(-dh, minslope) * sp * wat * cap
            if dh > 0 or sed > C:
                q = min(dh, sed) if dh > 0 else (sed - C) * dep
                sed -= q
                h[j, i] += q * (1 - u) * (1 - v); h[j, i + 1] += q * u * (1 - v); h[j + 1, i] += q * (1 - u) * v; h[j + 1, i + 1] += q * u * v
            else:
                q = min((C - sed) * ero, -dh) * hard[j, i]
                sed += q
                for y in range(-1, 3):
                    for x in range(-1, 3):
                        jy = j + y; ix = i + x
                        w = max(0., 2.1 - ((ix - px) ** 2 + (jy - py) ** 2) ** .5) / 14.2
                        h[jy, ix] -= q * w
            sp = max(0., sp * sp - dh * grav * .12) ** .5; wat *= 1 - evap; px = nx; py = ny
    return h


def build():
    X, Z = grid()
    # City frame: nearest plan point, its terrace height and the distance beyond the rectangle.
    px, pz = land.to_plan(np.clip(X, -230, 230), np.clip(Z, -230, 230))
    x0, z0, x1, z1 = land.CITY
    city = (px > x0) & (px < x1) & (pz > z0) & (pz < z1) & (np.hypot(X, Z) < 200)
    qx, qz = np.clip(px, x0, x1), np.clip(pz, z0, z1); wx, wz = land.to_world(qx, qz)
    out = np.hypot(X - wx, Z - wz); edge = land.height(qx, qz)

    n1, n2, n3 = noise(60, 5, seed=1), noise(60, 5, seed=2), noise(22, 5, seed=3)
    fine = noise(7, 4, seed=4)
    south = S(74, 80, pz) * S(86, 82, np.abs(px)) * (np.hypot(X, Z) < 150)   # the harbour front keeps its straight wall
    amp = 1 - S(20, 6, np.where(np.abs(px) < 84, np.abs(pz - z1), np.hypot(np.abs(px) - 84, pz - z1)))
    coast = sdf(poly_mask(smoothpoly(COAST)) | city.astype(np.uint8))
    wild = S(60, 150, np.hypot(X, Z + 10)) * .9 + .55
    coast = warp(coast, 13 * n1 * wild * amp, 13 * n2 * wild * amp) + (3.4 * n3 + 1.1 * fine) * amp
    coast = np.where((pz > z1) & (np.abs(px) < 82) & (np.hypot(X, Z) < 150), np.minimum(coast, -.01), coast)
    coast = np.where(city, np.maximum(coast, .5), coast)
    # Beachness: the south-east crescent and three small coves.
    beach = np.zeros_like(X)
    for bx, bz, r in [(132, 96, 62), (156, 24, 40), (-92, 50, 13), (70, 100, 30)]:
        beach = np.maximum(beach, S(r, r * .55, np.hypot(X - bx, Z - bz)))
    # Land behind the shore.
    c = np.maximum(coast, 0)
    top = 13 + 5 * n1 + 9 * S(-20, -120, Z) - 5 * S(-10, 60, Z)
    cliff = top * S(0, 7 + 3 * n3, c) + .03 * c
    cliff = cliff + 1.5 * fine * S(0, 6, c) * S(30, 4, c)
    dune = .5 + 1.9 * S(4, 22, c) + 7 * S(26, 62, c) + .35 * n3 * S(10, 30, c)
    natural = cliff * (1 - beach) + dune * beach
    # Massif with ridges; the amphitheatre wall stands right behind the north terrace.
    ridge = noise(80, 7, .5, True, 5); ridge2 = noise(30, 5, .5, True, 6)
    m = np.exp(-((X + 8 + 10 * n2) / 92) ** 2 - ((Z + 196) / 50) ** 2) * 92
    m += np.exp(-((X + 92) / 40) ** 2 - ((Z + 168) / 40) ** 2) * 40 + np.exp(-((X - 92) / 46) ** 2 - ((Z + 184) / 40) ** 2) * 54
    massif = m * (.42 + .75 * ridge) + 9 * ridge2 * np.clip(m / 30, 0, 1)
    wall = 21 * S(6, 15 + 3 * n3, out) * S(-88, -100, Z + 4 * n1) * S(118, 74, np.abs(X + 4)) * (1 + .25 * n1)
    inland = S(6, 42, coast)
    natural = natural + massif * inland + wall * S(0, 14, coast)
    # Blend from the city edge into nature.
    k = S(1.5, 11, out + 1.6 * n3 * S(2, 6, out))
    h = edge * (1 - k) + natural * k
    # Limestone strata on steep ground.
    gy, gx = np.gradient(nd.gaussian_filter(h, 3), CELL); steep = S(.7, 1.5, np.hypot(gx, gy)) * k
    step = 2.6; q = (h + .9 * n3) / step; f = q - np.floor(q)
    h = h + steep * ((np.floor(q) + S(.25, .8, f)) - q) * step * .62
    # Sea floor: shallow lagoon in the east and south-east, deep water below the cliffs.
    d = np.maximum(-coast, 0)
    lagoon = np.maximum(S(150, 60, np.hypot(X - 176, (Z - 62) * .9)), S(120, 45, np.hypot((X - 4) * .8, Z - 92)))
    deep = -(1.2 + .33 * d + .004 * d * d); shallow = -(.075 * d + 1.6 * S(6, 40, d)) - .5 * np.abs(n3) * S(4, 20, d)
    bed = np.maximum(deep, -34 + 4 * n1) * (1 - lagoon) + shallow * lagoon
    heads = noise(9, 3, seed=9); reef = S(.42, .75, heads) * S(10, 26, d) * lagoon * S(118, 60, np.hypot(X - 190, Z - 62))
    bed = bed + reef * np.clip(-bed - .9, 0, 2.6)
    quay = S(26, 6, np.hypot((X + 2) / 2.3, Z - 82)) * (d > 0); bed = np.minimum(bed, -3.4 * quay)
    h = np.where(coast > 0, h, bed)
    sm = S(1.2, 0, np.abs(coast)) * amp * (1 - south); h = h * (1 - sm) + nd.gaussian_filter(h, 1.6) * sm
    # Sea stacks and islets.
    for ix, iz, r, top_, sh in ISLETS:
        a_ = ix * 7.3 + iz; ca, sa = np.cos(a_), np.sin(a_); ex, ez = X - ix + 9 * n1, Z - iz + 9 * n2
        dd = np.hypot((ex * ca + ez * sa) * .72, (ez * ca - ex * sa) * 1.2) + 4.2 * n3 + 1.4 * fine
        body = top_ * S(r, r - sh * .8, dd) * np.clip(.62 + .75 * ridge2 + .35 * n3, .3, 1.5); foot = -34 * S(r * .95, r * 2.6, dd)
        flat = top_ < 9
        body = body if not flat else top_ * S(r, r * .2, dd)
        h = np.maximum(h, np.where(dd < r, body, foot * (0.3 if flat else 1)))
    # Two falls feed the canals (plan x = -18, 18); their streams join on the massif.
    falls = []
    for sx in (-18, 18):
        a = land.to_world(sx, -93.5); b = land.to_world(sx, -107)
        falls.append(([a, b, (b[0] * 1.05, b[1] - 7), (b[0] * 1.25 - 3, b[1] - 24), (b[0] * .9 - 5, b[1] - 44), (-10, -172), (-12, -190)]))
    for pts in falls:
        dist, t = polyline(X, Z, pts); L = np.cumsum([0] + [np.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(pts, pts[1:])]); u = t * L[-1]
        bed_ = np.interp(u, [0, L[1] - 2.2, L[1] + .4, L[2], L[3], L[3] + 1.6, L[4], L[4] + 1.6, L[5], L[6]],
                         [15.4, 15.2, 35.5, 36.2, 38, 47, 49, 60, 63, 76])
        width = np.interp(u, [0, L[1] - 1, L[1] + 1, L[-1]], [5.4, 4.6, 2.6, 1.2])
        bank = np.maximum(dist - width, 0); cut = bed_ + bank ** 1.5 * (1.5 + .5 * n3) + 1.2 * np.abs(n3) * S(0, 3, bank)
        w = (np.hypot(X - a[0], Z - a[1]) >= 0) & (out > 0)
        h = np.where(w, np.minimum(h, cut), h)
    # Mole: a rubble breakwater with a flat crown for the harbour light.
    dist, t = polyline(X, Z, MOLE)
    crown = 2.3 - .15 * t; mole = crown - np.maximum(dist - 3.1 - .5 * fine, 0) * .75
    h = np.where((dist < 24) & ~city, np.maximum(h, np.where(dist < 24, mole, -99)), h)
    # Erosion never touches the city, the falls or the mole.
    lock = np.clip(k * S(2.5, 9, out), 0, 1) * S(4, 9, dist) * S(-1, 2, h)
    for pts in falls: lock *= S(3, 8, polyline(X, Z, pts[:4])[0])
    before = h.copy(); hard = (lock * (.35 + .65 * (1 - steep))).astype(np.float64)
    h = erode(h.astype(np.float64), hard, 420000, 7)
    h = before + (h - before) * lock
    # Cliffs lose their evenly spaced rills and flutes (a median keeps the brink sharp); the runtime adds the rock forms.
    gy, gx = np.gradient(nd.gaussian_filter(h, 2), CELL)
    face = nd.gaussian_filter(S(.75, 1.4, np.hypot(gx, gy)), 6)
    r = 11; yy, xx = np.mgrid[-r:r + 1, -r:r + 1]
    calm = nd.gaussian_filter(nd.median_filter(h.astype(np.float32), footprint=xx * xx + yy * yy <= r * r), 1.0)
    keep = np.clip(face * 2.2, 0, 1) * S(1.5, 9, out) * S(-2, 1, h)
    for pts in falls: keep *= S(3, 8, polyline(X, Z, pts[:5])[0])
    h = h + (calm - h) * keep
    h, trod = isles_land.shape(X, Z, h, n1, n3)
    h = np.where(city, land.height(px, pz), h)
    return X, Z, h, dict(city=city, out=out, coast=coast, beach=beach, plan=(px, pz), falls=falls, steep=steep, n1=n1, n3=n3, trod=trod)


def masks(X, Z, h, info):
    gy, gx = np.gradient(nd.gaussian_filter(h, .8), CELL); slope = np.hypot(gx, gy)
    n1, n3 = info['n1'], info['n3']
    rock = S(.62, 1.05, slope + .12 * n3); sand = S(3.4, 1.7, h + .7 * n3) * (1 - rock) * np.maximum(info['beach'], S(.2, -1.5, h))
    trod = info['trod']; bank = S(26, 20, np.hypot(X - 232, Z - 41)) * S(-2, -.5, h); sand = np.maximum(sand, np.maximum(trod * .8, bank)); rock = rock * (1 - np.maximum(trod * .85, bank))
    relief = h - nd.gaussian_filter(h, 9); ao = np.clip(1 - np.maximum(-relief, 0) * .16, .35, 1) * np.clip(1 - np.maximum(-(h - nd.gaussian_filter(h, 28)), 0) * .03, .55, 1)
    lush = np.clip((1 - rock) * (1 - sand) * (1 - trod) * S(1.8, 4.5, h) * (.55 + .5 * S(-.3, .5, n1) + .3 * S(0, -2, relief)), 0, 1)
    return np.stack([rock, lush, sand, ao], -1)


if __name__ == '__main__':
    out_dir = sys.argv[1]; os.makedirs(out_dir, exist_ok=True)
    X, Z, h, info = build(); M = masks(X, Z, h, info)
    np.save(f'{out_dir}/height.npy', h.astype(np.float32)); np.save(f'{out_dir}/masks.npy', M.astype(np.float32)); np.save(f'{out_dir}/coast.npy', info['coast'].astype(np.float32))
    np.save(f'{out_dir}/city.npy', info['city'])
    gy, gx = np.gradient(h, CELL); nrm = np.dstack([-gx, np.ones_like(h), -gy]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    sun = np.array([-.62, .5, .35]); sun /= np.linalg.norm(sun); lit = np.clip(nrm @ sun, 0, 1)[..., None] * .85 + .3
    col = np.array([.33, .42, .17]) * np.ones_like(nrm)
    for a, tint in ((M[..., 0], (.72, .66, .55)), (M[..., 2], (.92, .83, .62))): col = col * (1 - a[..., None]) + np.array(tint) * a[..., None]
    col = np.where(info['city'][..., None], np.array([.78, .7, .56]), col) * lit * M[..., 3:]
    depth = np.clip(-h, 0, 30)[..., None]; sea = np.array([.02, .16, .28]) + np.array([.12, .62, .55]) * np.exp(-depth * .33) + np.array([.35, .22, .1]) * np.exp(-depth * 1.4)
    col = np.where((h < 0)[..., None], sea * (.75 + .25 * lit), col)
    cv2.imwrite(f'{out_dir}/map.png', (np.clip(col, 0, 1) ** (1 / 1.8) * 255).astype(np.uint8)[..., ::-1])
    print('height', h.min().round(1), h.max().round(1), 'land m2', int((h > 0).sum() * CELL ** 2), 'max x/z of land', X[h > 0].min().round(), X[h > 0].max().round(), Z[h > 0].min().round(), Z[h > 0].max().round())
