"""The white craft as signed distances: shell, canopy lens, belly and gill light. Nose at -y, wings along x, metres.
usage: craft.py volume <dir> [voxel] | craft.py finish <dir>"""
import math, sys, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from numba import njit, prange
from sdf import smin, smax, ell, ss, mix, capsule, save, F

W = 6.0
C = dict(fastmath=True, cache=True)


@njit(**F)
def edge_front(u):
    return -3.35 + 4.75 * u ** 1.5 + 1.05 * u ** 6 + .46 * u ** 22


@njit(**F)
def edge_back(u):
    return 3.25 - 5.3 * u * (1 - u) - .25 * u


@njit(**F)
def camber(u):
    return -.22 * (1 - math.cos(math.pi * u)) + 1.35 * max(u, 0.) ** 3.0


@njit(**C)
def wing(x, y, z):
    u = math.sqrt(x * x + .02) / W
    u1 = min(u, 1.)
    a, b = edge_front(u1), edge_back(u1)
    c = (y - a) / (b - a)
    T = (1.0 * (1 - u1) ** 1.35 + .065) * math.sqrt(max(1 - u1 ** 14, .0))
    P = 5.6 * c * (1 - c) * (abs(1 - c) + .02) ** .55
    q = z - camber(u1)
    q *= 1 + .75 * ss(.16, -.16, q)                          # the lower side is flatter than the upper one
    return q * q - T * T * P + max(u - 1., 0.) * 2.


@njit(**C)
def wing_d(x, y, z):
    e = .012
    g = wing(x, y, z)
    gx = (wing(x + e, y, z) - wing(x - e, y, z)) / (2 * e)
    gy = (wing(x, y + e, z) - wing(x, y - e, z)) / (2 * e)
    gz = (wing(x, y, z + e) - wing(x, y, z - e)) / (2 * e)
    return max(min(g / (math.sqrt(gx * gx + gy * gy + gz * gz) + .05), 1.), -1.)


@njit(**C)
def lens(x, y, z):
    yy = y + 1.10                                            # a drop: wide in front, drawn out to the back
    return ell(x, yy, z - .60 + .05 * yy, 1.10 * (1 - .15 * yy / 2.2), 2.2, .80)


@njit(**C)
def fin(x, y, z):
    yy = y - 2.55 - .95 * (z - .8)
    return ell(x, yy, z - .85, .085 + .05 * max(1.2 - z, 0.), 1.0 - .28 * (z - .8), .88)


@njit(**C)
def body(x, y, z):
    """Outer skin without any opening; x >= 0."""
    d = wing_d(x, y, z)
    yy = y + .75
    nose = ss(.5, -4.1, yy)                                  # slender towards the nose, which dips a little
    d = smin(d, ell(x, yy, z - .12 + .03 * yy + .34 * nose * nose, 1.42 - .42 * nose, 4.15, .88 - .16 * nose), .95)
    yc = y - .95
    d = smin(d, ell(x - 2.28 + .10 * yc, yc, z - .27, .56, 2.25, .46), .62)     # engine swellings
    d = smin(d, fin(x, y, z), .55)
    return smin(d, lens(x, y, z) + .085, .40)                # the lens sits in a swelling of the skin


@njit(**F)
def rim(x, y, z):
    """Height above the lower lip of the carapace."""
    u = min(x / W, 1.)
    return z - camber(u) + .30 * (1 - u) ** 1.3 + .02 + .11 * ss(.72, 1., u) - .22 * ss(-2.4, -4.4, y)


@njit(**C)
def gill(x, y, z, grow):
    best = 9.
    for i in range(10):
        s = i / 9.
        cx = mix(1.12, 3.95, s)
        cy = edge_front(cx / W) + mix(.70, .46, s)
        cz = camber(cx / W) + .04
        k = 1 - abs(s - .32) / .68
        dx, dy, dz = x - cx, y - cy, z - cz
        ca, sa = math.cos(-.62), math.sin(-.62)              # slots lean back along the flow
        px, py = ca * dx - sa * dy, sa * dx + ca * dy
        px += .20 * dz * dz + .32 * dz
        best = min(best, ell(px, py, dz, .066 + grow, .40 + .12 * k + grow, .24 + .30 * k + grow))
    return best


@njit(**C)
def mouth(x, y, z):
    yy = y + 4.55
    return ell(x, yy, z + .36 - .22 * x * x, .74, .78, .105)


@njit(**C)
def vent(x, y, z):
    return ell(x - 2.06, y - 3.05, z - .20, .30, .62, .15)


@njit(**C)
def shell(x, y, z):
    d = body(x, y, z)
    s = smax(d, -rim(x, y, z), .05)
    s = smax(s, -(d + .11), .04)                             # a carapace of 11 cm, open underneath
    s = smax(s, -lens(x, y, z) - .012, .012)
    s = smax(s, -gill(x, y, z, 0.), .055)
    s = smax(s, -mouth(x, y, z), .07)
    return smax(s, -vent(x, y, z), .06)


@njit(**C)
def hoop(x, y, z, x0, y0, z0, x1, y1, z1, bx, by, bz, ra, rb, n, ring):
    """Quadratic curve as a chain of round cones, with corrugation when ring > 0."""
    best, ps = 9., 0.
    ox, oy, oz = x0, y0, z0
    for i in range(1, n + 1):
        t = i / n
        k0, k1, k2 = (1 - t) * (1 - t), 2 * t * (1 - t), t * t
        nx, ny, nz = k0 * x0 + k1 * bx + k2 * x1, k0 * y0 + k1 * by + k2 * y1, k0 * z0 + k1 * bz + k2 * z1
        d, q = capsule(x, y, z, ox, oy, oz, nx, ny, nz, mix(ra, rb, (i - 1) / n), mix(ra, rb, t))
        if d < best:
            best, ps = d, (i - 1 + q) / n
        ox, oy, oz = nx, ny, nz
    if ring > 0:
        best += .16 * mix(ra, rb, ps) * math.cos(ps * ring * 2 * math.pi)
    return best


@njit(**C)
def belly(x, y, z):
    """The dark half under the carapace: spine, ribs, hoses, sockets."""
    yy = min(max(y, -3.3), 3.1)
    k = round(yy / .36) * .36
    zc = -.50 + .045 * abs(y) + .05 * ss(-2., -4., y)
    v = ell(x, y - k, z - zc, .34, .125, .20)
    v = smin(v, ell(x - .30, y - k - .05, z - zc + .03, .20, .055, .075), .07)
    v = smin(v, ell(x, y - k, z - zc + .20, .065, .07, .19), .06)
    best = smin(v, max(math.sqrt(x * x + (z - zc) ** 2) - .155, abs(y) - 3.4), .06)
    for i in range(13):
        y0 = -2.75 + .44 * i
        u1 = .84 - .026 * abs(i - 6) ** 1.25
        x1 = u1 * W
        y1 = mix(edge_front(u1), edge_back(u1), .12 + .76 * i / 12.)
        z1 = camber(u1) - .03
        d = hoop(x, y, z, .22, y0, -.46, x1, y1, z1, .48 * x1, mix(y0, y1, .32), -.86 + .2 * abs(i - 6) / 6., .105, .035, 9, 0.)
        best = smin(best, d, .05)
    best = min(best, hoop(x, y, z, .62, -3.2, -.34, 1.15, 3.0, -.24, 1.35, 0., -.60, .085, .075, 14, 46.))
    best = min(best, hoop(x, y, z, 1.25, -2.5, -.20, 2.0, 2.9, -.10, 2.25, .2, -.52, .060, .055, 14, 60.))
    best = min(best, hoop(x, y, z, 2.3, -1.6, -.14, 2.9, 2.2, -.04, 3.2, .3, -.42, .050, .040, 12, 60.))
    for j in range(2):                                       # sockets where the supply hoses dock
        cx, cy = (1.05, 1.3) if j == 0 else (1.5, -1.1)
        r = math.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        best = smin(best, math.sqrt(max(abs(r - .27) - .085, 0.) ** 2 + max(abs(z + .60) - .10, 0.) ** 2) - .045, .08)
        best = smin(best, math.sqrt(max(r - .20, 0.) ** 2 + max(abs(z + .40) - .18, 0.) ** 2) - .04, .08)
    b = body(x, y, z)
    best = min(best, smax(b + .19, rim(x, y, z) - .10, .03))  # inner bed that closes the carapace
    return smax(best, b - .30 * ss(3.4, 2.6, abs(y)) * ss(4.6, 3.6, x) + .02, .05)


@njit(**C)
def light(x, y, z):
    """Luminous core behind gills, mouth and vents."""
    b = body(x, y, z)
    return smax(b + .30, min(gill(x, y, z, .16), min(mouth(x, y, z), vent(x, y, z)) - .04), .03)


@njit(**C)
def cabin(x, y, z):
    """Two shell seats and a ringed console under the glass."""
    yy, zz = y + .55, z - .42
    seat = smax(ell(x - .36, yy, zz - .10 * yy, .27, .40, .46), -ell(x - .36, yy + .20, zz - .12, .215, .36, .40), .05)
    con = smin(capsule(x, y, z, 0., -2.5, .32, .75, -1.95, .36, .15, .09)[0], capsule(x, y, z, 0., -2.3, .30, 0., -.9, .22, .10, .06)[0], .15)
    return max(min(seat, con), lens(x, y, z) + .03)


@njit(**F)
def pick(kind, x, y, z):
    if kind == 0:
        return shell(x, y, z)
    if kind == 1:
        return lens(x, y, z)
    if kind == 2:
        return belly(x, y, z)
    if kind == 3:
        return light(x, y, z)
    return cabin(x, y, z)


@njit(parallel=True, **C)
def grid(kind, nx, ny, nz, ox, oy, oz, v):
    f = np.empty((nx, ny, nz), np.float32)
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz):
                f[i, j, k] = pick(kind, abs(ox + i * v), oy + j * v, oz + k * v)
    return f


@njit(parallel=True, **C)
def finish(kind, p, steps, e):
    """Pulls the corners onto the exact surface, adds exact normals and the distances to the seams."""
    n = len(p); N = np.empty((n, 3), np.float32); A = np.empty((n, 3), np.float32)
    for i in prange(n):
        x, y, z = float(p[i, 0]), float(p[i, 1]), float(p[i, 2])
        for s in range(steps + 1):
            d = pick(kind, abs(x), y, z)
            gx = pick(kind, abs(x + e), y, z) - pick(kind, abs(x - e), y, z)
            gy = pick(kind, abs(x), y + e, z) - pick(kind, abs(x), y - e, z)
            gz = pick(kind, abs(x), y, z + e) - pick(kind, abs(x), y, z - e)
            l = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-12
            gx, gy, gz = gx / l, gy / l, gz / l
            if s < steps:
                m = max(min(d / max(l / (2 * e), .3), .01), -.01) * .8
                x, y, z = x - m * gx, y - m * gy, z - m * gz
        p[i, 0], p[i, 1], p[i, 2] = x, y, z
        N[i, 0], N[i, 1], N[i, 2] = gx, gy, gz
        ax = abs(x); u = min(ax / W, 1.); a, b = edge_front(u), edge_back(u); c = (y - a) / (b - a)
        top = z - camber(u)
        lz = lens(ax, y, z); l0 = min(abs(lz - .15), max(lz - .028, 0.))
        cl = .66 + .05 * math.sin(3 * u)
        l1 = abs(c - cl) * (b - a) + 9. * ss(.97, 1., u) + 9. * ss(.30, .27, u)
        l2 = abs(ax - 3.05 - .26 * (y - .2) + .07 * (y - .2) ** 2) + 9. * ss(cl - .004, cl + .014, c) + 9. * ss(.34, .30, c)
        A[i, 0] = min(l0, min(l1, l2)) if top > 0. else min(l0, 9.)
        A[i, 1] = rim(ax, y, z)
        A[i, 2] = body(ax, y, z)
    return N, A


BOX = {'shell': ((-6.3, -5.2, -1.15), (6.3, 4.3, 2.2)), 'lens': ((-1.5, -3.6, -.5), (1.5, 1.5, 1.7)),
       'belly': ((-5.4, -5.0, -1.2), (5.4, 4.0, 1.1)), 'light': ((-4.5, -5.1, -.9), (4.5, 4.0, 1.1)),
       'cabin': ((-1.2, -3., -.1), (1.2, .3, 1.2))}

if __name__ == '__main__':
    out = sys.argv[2]
    for kind, name in enumerate(BOX):
        t = time.time()
        if sys.argv[1] == 'volume':
            v = float(sys.argv[3]) * (.6 if name in ('lens', 'cabin') else 1); lo, hi = BOX[name]; n = [int((b - a) / v) + 1 for a, b in zip(lo, hi)]
            save(f'{out}/craft-{name}.npz', grid(kind, *n, *lo, v), lo, v)
        else:
            f = dict(np.load(f'{out}/m-{name}.npz')); p = f['p'].astype(np.float64)
            N, A = finish(kind, p, 0 if name in ('light', 'cabin') else 2, .004)
            f['p'], f['n'], f['a'] = p.astype(np.float32), N, A; np.savez(f'{out}/m-{name}.npz', **f)
        print(name, round(time.time() - t, 1), 's', flush=True)
