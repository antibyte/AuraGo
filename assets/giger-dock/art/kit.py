"""Frames, bars and buttons of the desktop as signed distances, in CSS pixels: x right, y up, z to the viewer.
usage: kit.py <dir> [names...]   writes kit-<name>-<part>.npz; kit_render.py turns them into pictures."""
import math, sys, time
import numpy as np
from numba import njit, prange
from sdf import smin, smax, ell, ss, mix, capsule, save, F
C = dict(fastmath=True, cache=True)
HW, HH, R = 160., 130., 20.                                   # half size and corner radius of the window inside the frame


@njit(**F)
def rr(x, y, hw, hh, r):
    qx, qy = abs(x) - hw + r, abs(y) - hh + r
    return math.sqrt(max(qx, 0.) ** 2 + max(qy, 0.) ** 2) + min(max(qx, qy), 0.) - r


@njit(**F)
def lump(x, c, r):
    k = (x - c) / r
    return (1 - k * k) ** 2 if abs(k) < 1 else 0.


@njit(**C)
def upright(x, y, hw, hh, r):
    """0 on the left and right side, 1 on top and bottom, smooth around the corners."""
    qx, qy = abs(x) - hw + r, abs(y) - hh + r
    if qx <= 0 and qy <= 0: return 1. if qy > qx else 0.
    return ss(.1, .9, math.atan2(max(qy, 0.), max(qx, 0.)) / 1.5707963)


@njit(**C)
def width(x, y):
    t = upright(x, y, HW, HH, R)
    side = 7.5 + (6. * lump(y, 118., 62.) if x < 0 else 3. * lump(y, 120., 50.)) + (3. if x > 0 else 1.5) * lump(y, -118., 50.)
    top = 11. + 12. * lump(x, -138., 54.) + 4.5 * lump(x, 146., 54.)
    low = 4.5 + 9. * lump(x, 140., 56.) + 2. * lump(x, -150., 50.)
    return mix(side, top if y > 0 else low, t)


@njit(**C)
def hole(x, y, z, cx, cy, ang, a, b):
    c, s = math.cos(ang), math.sin(ang); dx, dy = x - cx, y - cy
    return ell(c * dx + s * dy, -s * dx + c * dy, z * .02, a, b, 3.)


@njit(**C)
def frame_shell(x, y, z):
    p = rr(x, y, HW, HH, R); w = width(x, y); c = w * .5 - 2.2; h = 3.6 + .30 * w
    q = (p - c) / (w * .5 + .4)
    d = (math.sqrt(q * q + (z / h) ** 2) - 1) * min(w * .5, h) * .9
    lace = 99.
    for i in range(4):                                       # openings where the shell swells: upper left and lower right
        a = math.radians(178. - 29. * i); r = 31.5
        lace = min(lace, hole(x, y, z, -140. + r * math.cos(a), 110. + r * math.sin(a), a + 1.5708, 6.4, 3.4 + .4 * i))
    lace = min(lace, hole(x, y, z, -121., 141.2, .05, 8., 4.3)); lace = min(lace, hole(x, y, z, -101., 138.2, -.06, 7., 2.3))
    for i in range(3):
        a = math.radians(-88. + 30. * i); r = 26.5
        lace = min(lace, hole(x, y, z, 140. + r * math.cos(a), -110. + r * math.sin(a), a + 1.5708, 5.2, 3.3 - .5 * i))
    lace = min(lace, hole(x, y, z, 120., -135.6, .04, 6.2, 2.5))
    d = smax(d, -lace, 2.2)
    return smax(d, abs(p - .9) * -1. + .55 if z > h * .2 and p < 2. else -9., .5)   # fine joint next to the glass


@njit(**C)
def along(x, y):
    """Way around the lower edge, continuous over the corners."""
    ax = abs(x)
    if ax < HW - R: s = ax
    elif y < -HH + R: s = HW - R + 30. * math.atan2(ax - HW + R, max(-y - HH + R, 1e-6))
    else: s = HW - R + 30. * 1.5707963 + (y + HH - R)
    return s if x > 0 else -s


@njit(**C)
def frame_ribs(x, y, z):
    p = rr(x, y, HW, HH, R); s = along(x, y); best = 99.
    k = ss(-52. if x < 0 else -84., -108., y)                 # the hose climbs up the left side and thins out
    if k > .01:
        rad = 5.2 * k ** .6; u = (z + .5) ** 2 + (p - 12.6 * mix(.72, 1., k)) ** 2
        best = math.sqrt(u) - rad * (1 + .13 * math.cos(s * 2 * math.pi / 8.))
        m = round(s / 24.) * 24.; lean = (s - m) - (p - 6.) * .55    # slanted struts between lip and hose
        best = smin(best, math.sqrt(lean * lean * .8 + (z - .5) ** 2) - 1.9 if 0. < p < 13. and k > .4 else 99., 2.2)
    back = math.sqrt((z + 3.4) ** 2 + (p - width(x, y) * .5 + 2.) ** 2) - min(width(x, y) * .32, 5.2) * (1 + .12 * math.cos((x + y) * 2 * math.pi / 5.))
    return min(best, back)                                    # a ribbed hose behind the openings


@njit(**C)
def frame_light(x, y, z):
    p = rr(x, y, HW, HH, R); k = ss(-88., -110., y)
    return max(abs(p - 5.) - 2.6, abs(z + 3.2) - 1.1, (1 - k) * 40. - .5)


@njit(**C)
def panel_shell(x, y, z):
    p = rr(x, y, 90., 90., 15.); w = 4.6; q = (p - 1.1) / (w * .5)
    return (math.sqrt(q * q + (z / 3.2) ** 2) - 1) * w * .5 * .9


@njit(**C)
def panel_ribs(x, y, z):
    p = rr(x, y, 90., 90., 15.)
    return max(abs(p + 1.6) - .9, abs(z + .4) - 1.2)


PITCH = 48.


@njit(**C)
def bar_ribs(x, y, z):
    """One tile of the spine: thorned arches above, a channel for the buttons, a ribbed hose below. Period 144."""
    c = (y - 29.) / 22.; u = x - round(x / PITCH) * PITCH                         # hollow channel, one soft rib per vertebra
    front = -7.4 + 3.4 * c * c + 1.1 * math.cos(u * 2 * math.pi / PITCH) - 1.5 * math.exp(-((abs(u) - 24.) / 1.3) ** 2) - .5 * math.exp(-((abs(u) - 20.5) / .7) ** 2)
    best = max((z - front) * .8, abs(y - 29.) - 30., -z - 12.)
    for i in range(-3, 4):
        k = (.92, 1., 1.08)[(i + 300) % 3]; cx = i * PITCH; dx = x - cx
        arch = ell(dx, y - 58. - .004 * dx * dx * -1., z + 1., 21.5, 5.6 * k, 7.5)
        arch = smin(arch, ell(dx + 20., y - 57., z, 5.5, 8.4, 8.6), 3.)          # thick joint between two vertebrae
        ox, oy, oz, rad = -6., 60., 0., 5.2 * k
        for j in range(1, 8):                                                     # the thorn, swept back
            t = j / 7.; nx, ny, r2 = -6. + 30. * t * k, 60. + 17. * k * math.sin(t * 1.75), mix(5.2, .5, t ** .75) * k
            arch = smin(arch, capsule(dx, y, z, ox, oy, 0., nx, ny, 0., rad, r2)[0], 2.6); ox, oy, rad = nx, ny, r2
        arch = smax(arch, -ell(dx + 1., y - 54.2, z - 5.2, 11., 1.7, 4.), 1.2)   # slot
        best = smin(best, arch, 2.)
    hose = math.sqrt((y - 3.) ** 2 + (z + .5) ** 2) - 4.6 * (1 + .13 * math.cos(x * 2 * math.pi / 8.))
    return smin(best, hose, 1.)


@njit(**C)
def bar_light(x, y, z):
    dx = x - round(x / PITCH) * PITCH
    return ell(dx + 1., y - 54.2, z - 2.2, 9., 1.5, 2.2)


@njit(**C)
def pod_shell(x, y, z):
    p = rr(x, y, 60., 23., 13.); q = (p + .2) / 1.5
    return (math.sqrt(q * q + (z / 2.6) ** 2) - 1) * 1.3


@njit(**C)
def pod_glass(x, y, z):
    p = rr(x, y, 60., 23., 13.)
    dome = 4.2 * math.sqrt(max(1 - max(1 + p / 23., 0.) ** 2.4, 0.))
    return max((z - dome + 2.) * .6, p + .3, -z - 3.)


@njit(**C)
def bead_shell(x, y, z):
    r = math.sqrt(x * x + y * y)
    return (math.sqrt(((r - 11.6) / 2.1) ** 2 + (z / 3.) ** 2) - 1) * 2.


@njit(**C)
def bead_glass(x, y, z):
    return ell(x, y, z + 1.4, 10.6, 10.6, 4.6)


@njit(**C)
def cowl_dome(x, y):
    n = (abs(x / 250.) ** 3.2 + abs(y / 178.) ** 3.2) ** (1 / 3.2)
    return 86. * max(1 - n ** 2.3, 0.) ** .62


@njit(**C)
def cowl(x, y, z, up):
    """Half of a hull that closes over a window: a swelling back with flowing creases, a canopy and gills along its S-shaped edge."""
    n = (abs(x / 250.) ** 3.2 + abs(y / 178.) ** 3.2) ** (1 / 3.2)
    s = (y - edge_at(x)) * up                                   # distance from the seam, into this half
    u = x * up; form = cowl_dome(x, y)
    far = ss(232., 130., abs(x))
    c1 = 74. + .16 * u + 16. * math.sin(u * math.pi / 210.); q = (s - c1) / 15.  # a long swelling crease with one sharp flank
    form += far * 11. * math.exp(-q * q * (1. if q > 0 else .22))
    for o in (40., 48.): q = (s - o - .04 * u) / 1.7; form -= 2.9 * math.exp(-q * q) * ss(-206., -140., u) * ss(214., 150., u)
    d = (z - form) * .42
    d = smax(d, (n - 1) * 120., 4.); d = smax(d, 8.5 - s, 6.); d = max(d, -z - 2.)
    g = 99.
    for i in range(9):
        cx = (26. + 21. * i) * up; cy = edge_at(cx) + up * (33. - .7 * i)
        g = min(g, hole(x, y, z, cx, cy, 1.12, 14. - .6 * i, 2.7))
    d = smax(d, -g, 2.6)
    k = math.sqrt(((u + 118.) / 62.) ** 2 + ((s - 74. + (u + 118.) * .12) / 19.) ** 2)          # the canopy lies in a cut
    return smax(d, -(k - 1) * 17., 2.2)


@njit(**C)
def cowl_glass(x, y, z, up):
    s = (y - edge_at(x)) * up; u = x * up
    k = math.sqrt(((u + 118.) / 62.) ** 2 + ((s - 74. + (u + 118.) * .12) / 19.) ** 2)
    lens = cowl_dome(x, y) + 5. * math.sqrt(max(1 - k * k, 0.)) - 1.
    return max((z - lens) * .5, (k - 1.04) * 16., lens - 9. - z)


@njit(**C)
def cowl_ribs(x, y, z, up):
    """Corrugated seal along the seam; the two halves meet hose on hose."""
    yc = edge_at(x) + up * 5.2; zc = cowl_dome(x, yc) - 3.; w = ss(246., 214., abs(x))
    r = (5.4 + 1.1 * abs(math.cos(x * math.pi / 9.))) * (.35 + .65 * w)
    return (math.sqrt((y - yc) ** 2 + (z - zc) ** 2) - r) * .7


@njit(**C)
def edge_at(x):
    return 15. * math.sin(x * math.pi / 240.)


@njit(**C)
def cowl_light(x, y, z, up):
    k = ((x * up - 110.) / 104.) ** 2 + ((y - edge_at(x) - up * 30.) / 17.) ** 2
    return max((math.sqrt(k) - 1) * 14., abs(z - cowl_dome(x, y) + 8.) * .5 - 1.)


@njit(**C)
def taper(x, d0, x0, x1):
    return d0 * (1 - ss(x0, x1, x)) - 6. * ss(x1 - 26., x1, x)


@njit(**C)
def skin2(x, y, x1, depth, r):
    """Flat outline of a hull under the upper edge of a window: x from 0, corner at the upper left, lower edge at -depth."""
    a = -(y + depth) * .93; b = y; c = -x
    qx, qy = c + r, b + r
    top = math.sqrt(max(qx, 0.) ** 2 + max(qy, 0.) ** 2) + min(max(qx, qy), 0.) - r
    return smax(top, a, 12.)


@njit(**C)
def hull(x, y, z, x0, x1, px, r):
    """Pearl hull with an S-shaped end; px > 0: a recessed plate reaches to px."""
    d2 = skin2(x, y, x1, taper(x, 35.5, x0, x1), r)
    k = min(max(1 + d2 / 9., 0.), 1.); zt = 5.6 * math.sqrt(1 - k * k)
    d = max((z - zt) * .62, d2, -z - 1.5)
    if px > 0:
        q = rr(x - (px + 9.) / 2, y + 17.6, (px - 9.) / 2, 12.2, 12.2)
        d = smax(d, -max(q, 2.2 - z), 1.4)
        d = min(d, math.sqrt((q - 1.5) ** 2 + (z - 4.9) ** 2) - .85)            # thin lip around the plate
    return d


@njit(**C)
def plate(x, y, z, px):
    q = rr(x - (px + 9.) / 2, y + 17.6, (px - 9.) / 2, 12., 12.)
    dome = 2.4 + 1.9 * math.sqrt(max(1 - max(1 + q / 12., 0.) ** 2.2, 0.))
    return max((z - dome) * .6, q, -z - 1.)


@njit(**F)
def pick(k, x, y, z):
    if k == 0: return frame_shell(x, y, z)
    if k == 1: return frame_ribs(x, y, z)
    if k == 2: return frame_light(x, y, z)
    if k == 3: return panel_shell(x, y, z)
    if k == 4: return panel_ribs(x, y, z)
    if k == 5: return bar_ribs(x, y, z)
    if k == 6: return bar_light(x, y, z)
    if k == 7: return pod_shell(x, y, z)
    if k == 8: return pod_glass(x, y, z)
    if k == 9: return bead_shell(x, y, z)
    if k == 10: return bead_glass(x, y, z)
    if k == 11: return cowl(x, y, z, 1.)
    if k == 12: return cowl_light(x, y, z, 1.)
    if k == 13: return cowl(x, y, z, -1.)
    if k == 14: return cowl_light(x, y, z, -1.)
    if k == 18: return cowl_glass(x, y, z, 1.)
    if k == 19: return cowl_glass(x, y, z, -1.)
    if k == 20: return cowl_ribs(x, y, z, 1.)
    if k == 21: return cowl_ribs(x, y, z, -1.)
    if k == 15: return hull(x, y, z, 176., 282., 182., 19.)
    if k == 16: return plate(x, y, z, 182.)
    return hull(-x, y, z, 108., 196., -1., 19.)


@njit(parallel=True, **C)
def grid(k, nx, ny, nz, ox, oy, oz, v):
    f = np.empty((nx, ny, nz), np.float32)
    for i in prange(nx):
        for j in range(ny):
            for l in range(nz): f[i, j, l] = pick(k, ox + i * v, oy + j * v, oz + l * v)
    return f


PARTS = {  # name: index, half extents x, y from..to, z from..to, voxel
    'frame-shell': (0, 178, -152, 158, -12, 12, .55), 'frame-ribs': (1, 182, -152, 158, -12, 8, .5), 'frame-light': (2, 176, -146, -96, -6, 0, .6),
    'panel-shell': (3, 98, -98, 98, -5, 5, .4), 'panel-ribs': (4, 92, -92, 92, -3, 3, .4),
    'bar-ribs': (5, 150, -4, 84, -12, 11, .5), 'bar-light': (6, 150, 50, 58, -2, 6, .4),
    'title-shell': (15, (-2, 284), -38, 2, -3, 8, .32), 'title-glass': (16, (8, 184), -31, -4, -2, 6, .35), 'keys-shell': (17, (-198, 2), -38, 2, -3, 8, .32),
    'pod-shell': (7, 64, -27, 27, -4, 4, .35), 'pod-glass': (8, 62, -25, 25, -4, 4, .35), 'bead-shell': (9, 15, -15, 15, -4, 4, .2), 'bead-glass': (10, 12, -12, 12, -7, 5, .2),
    'cowl_up-shell': (11, 254, -26, 184, -4, 92, .9), 'cowl_up-light': (12, 240, -10, 70, 40, 88, .8), 'cowl_up-glass': (18, (-190, -40), 36, 124, 30, 100, .6), 'cowl_up-ribs': (20, 254, -26, 32, -8, 96, .7),
    'cowl_low-shell': (13, 254, -184, 26, -4, 92, .9), 'cowl_low-light': (14, 240, -70, 10, 40, 88, .8), 'cowl_low-glass': (19, (40, 190), -124, -36, 30, 100, .6), 'cowl_low-ribs': (21, 254, -32, 26, -8, 96, .7)}

if __name__ == '__main__':
    out, want = sys.argv[1], sys.argv[2:]
    for name, (k, hx, y0, y1, z0, z1, v) in PARTS.items():
        if want and name.split('-')[0] not in want: continue
        xa, xb = hx if isinstance(hx, tuple) else (-hx, hx); t = time.time(); n = [int(a / v) + 1 for a in (xb - xa, y1 - y0, z1 - z0)]
        save(f'{out}/kit-{name}.npz', grid(k, *n, xa, y0, z0, v), (xa, y0, z0), v); print(name, n, round(time.time() - t, 1), 's', flush=True)
