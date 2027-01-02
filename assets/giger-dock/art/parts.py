"""Solid parts of the dock as signed distances, modelled straight and bent later. usage: parts.py <out dir> [names...]
horn: cradle rib (length along x). vert: one vertebra of a hanging spine. pod: lamp held by claws. cuff: hose coupling."""
import math, sys, time
import numpy as np
from numba import njit, prange
from sdf import smin, smax, ell, ss, mix, capsule, save, F
C = dict(fastmath=True, cache=True)


@njit(**C)
def box2(a, b, ha, hb, r):
    qa, qb = abs(a) - ha + r, abs(b) - hb + r
    return math.sqrt(max(qa, 0.) ** 2 + max(qb, 0.) ** 2) + min(max(qa, qb), 0.) - r


@njit(**C)
def horn(x, y, z):
    """Tusk of 14 m along x: y is the width (the outer, convex edge is negative), z the thickness."""
    q = min(max(x / 14., 0.), 1.)
    w = mix(.90, .035, q ** .80) + .22 * math.exp(-((q - .16) / .10) ** 2)
    t = mix(.50, .030, q ** .85) + .05 * math.exp(-((q - .16) / .10) ** 2)
    yy = y + .10 * math.sin(q * 6.5)
    # an egg shaped section: thick outside, lean inside
    tt = t * (1.06 - .34 * min(max(yy / w, -1.), 1.))
    d = ell(0., yy, z, 1., w, tt)
    d = max(d, abs(x - 7.) - 7.)
    # knotted spine on the outer edge
    k = round(x / .62) * .62
    if .9 < k < 12.6:
        g = 1 - .75 * k / 14.
        d = smin(d, ell(x - k, yy + w * .96, z, .22 * g, .20 * g, .17 * g), .16 * g)
    # long tendons on both flanks
    d = smin(d, math.sqrt((yy - w * (.55 + .2 * math.sin(q * 9.))) ** 2 + (abs(z) - tt * .78) ** 2) - .085 * (1 - .8 * q), .14 * (1 - q) + .01)
    d = smin(d, math.sqrt((yy + w * (.25 - .25 * math.sin(q * 8. + 1.))) ** 2 + (abs(z) - tt * .92) ** 2) - .070 * (1 - .8 * q), .12 * (1 - q) + .01)
    # drop shaped openings near the foot, softly rounded
    hole = 9.
    for i in range(5):
        cx = (1.65, 3.35, 4.80, 6.02, 7.05)[i]; a = (.80, .66, .52, .40, .28)[i]; b = (.43, .35, .27, .20, .14)[i]
        dx = x - cx
        hole = min(hole, ell(dx, yy - .07 - .10 * dx, 0., a, b * (1 - .42 * dx / a), 9.))
    d = smax(d, -hole, .34 * (1 - .6 * q))
    # the foot splits into roots
    for i in range(4):
        sy, sz, L = (-1.15, -.45, .45, 1.15)[i], (.30, -.62, .66, -.26)[i], (.0, -.25, -.1, .15)[i]
        d = smin(d, capsule(x, y, z, 1.55, sy * .38, sz * .3, .55, sy * .85, sz * .85, .30, .24)[0], .30)
        d = smin(d, capsule(x, y, z, .55, sy * .85, sz * .85, -.45 + L, sy * 1.25, sz * 1.25, .24, .13)[0], .16)
    return d + .0022 * math.cos(x * 23. + 3.1 * math.sin(x * 1.7) + 1.5 * math.sin(y * 3) + z) * (1 - q) * (.35 + .65 * math.sin(x * 1.13 + y) ** 2)


@njit(**C)
def vert(x, y, z):
    """Vertebra, axis along z, about 1 unit high."""
    r = math.sqrt(x * x + y * y)
    a = math.atan2(y, x)
    d = math.sqrt(max(r - .235 - .085 * (2 * z) ** 2 * ss(0., .45, abs(z)) * 1.2, 0.) ** 2 + max(abs(z) - .36, 0.) ** 2) - .055
    for i in range(3):
        b = math.pi / 2 + i * 2 * math.pi / 3
        cb, sb = math.cos(b), math.sin(b)
        px, py = cb * x + sb * y, -sb * x + cb * y
        L = .62 if i == 0 else .48
        d = smin(d, capsule(px, py, z, .18, 0., .05, L, 0., -.20, .11, .045)[0], .13)
        d = smin(d, capsule(px, abs(py), z, .22, .06, .22, .42, .17, .42, .065, .035)[0], .08)
    d = smax(d, -ell(r - .40, 0., z, .11, 1., .17), .08)
    return d + .004 * math.cos(a * 22) * ss(.3, .1, abs(z))


@njit(**C)
def pod(x, y, z):
    """Claws of the lamp; the glowing egg is a separate part. Axis z, foot at 0."""
    r = math.sqrt(x * x + y * y); a = math.atan2(y, x)
    d = math.sqrt(max(r - .24 - .10 * ss(.25, 0., z), 0.) ** 2 + max(abs(z - .10) - .08, 0.) ** 2) - .04
    k = round(a / (2 * math.pi / 5)) * 2 * math.pi / 5
    ca, sa = math.cos(k), math.sin(k); px, py = ca * x + sa * y, -sa * x + ca * y
    d = smin(d, capsule(px, py, z, .22, 0., .1, .30, 0., .50, .050, .036)[0], .05)
    d = smin(d, capsule(px, py, z, .30, 0., .50, .05, 0., .98, .036, .030)[0], .04)
    return smin(d, ell(x, y, z - 1.0, .11, .11, .10), .05)


@njit(**C)
def egg(x, y, z):
    return ell(x, y, z - .52, .20, .20, .36)


@njit(**C)
def cuff(x, y, z):
    """Coupling at the end of a hose: axis z from 0 to 1, hose radius 1 = .30."""
    r = math.sqrt(x * x + y * y); a = math.atan2(y, x)
    d = math.sqrt(max(r - .34, 0.) ** 2 + max(abs(z - .45) - .30, 0.) ** 2) - .05
    d = smin(d, math.sqrt((r - .40) ** 2 + (z - .18) ** 2) - .075, .05)
    d = smin(d, math.sqrt((r - .42) ** 2 + (z - .74) ** 2) - .085, .05)
    k = round(a / (2 * math.pi / 8)) * 2 * math.pi / 8
    ca, sa = math.cos(k), math.sin(k); px, py = ca * x + sa * y, -sa * x + ca * y
    return smin(d, capsule(px, py, z, .43, 0., .18, .45, 0., .74, .040, .040)[0], .03)


@njit(parallel=True, **C)
def grid(kind, nx, ny, nz, ox, oy, oz, v):
    f = np.empty((nx, ny, nz), np.float32)
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz):
                x, y, z = ox + i * v, oy + j * v, oz + k * v
                f[i, j, k] = horn(x, y, z) if kind == 0 else vert(x, y, z) if kind == 1 else pod(x, y, z) if kind == 2 else egg(x, y, z) if kind == 3 else cuff(x, y, z)
    return f


BOX = {'horn': ((-.8, -1.9, -1.3), (14.2, 1.9, 1.3), .024), 'vert': ((-.75, -.75, -.6), (.75, .75, .6), .014), 'pod': ((-.5, -.5, -.05), (.5, .5, 1.2), .010),
       'egg': ((-.3, -.3, .1), (.3, .3, .95), .012), 'cuff': ((-.6, -.6, -.1), (.6, .6, 1.), .012)}
for kind, (name, (lo, hi, v)) in enumerate(BOX.items()):
    if len(sys.argv) > 2 and name not in sys.argv[2:]:
        continue
    t = time.time(); save(f'{sys.argv[1]}/part-{name}.npz', grid(kind, *[int((b - a) / v) + 1 for a, b in zip(lo, hi)], *lo, v), lo, v); print(name, round(time.time() - t, 1), flush=True)
