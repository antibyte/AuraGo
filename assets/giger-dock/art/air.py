"""Air of the dock: extinction and mean scattering per light, baked into the plates; the moving shafts are added live.
Also a preview grade that matches the live shader. usage: air.py <render dir> <plate> <out.jpg> [mood]"""
import math, os, sys
os.environ['OPENCV_IO_ENABLE_OPENEXR'] = '1'
import cv2, numpy as np
from numba import njit, prange
EYE, FOV, HORIZON = (0., -20., 4.2), 56., .56
TX = math.tan(math.radians(FOV / 2)); LIGHTS = ('sunL', 'sunR', 'key', 'fill', 'amber')
SUN = {'sunR': (-.92, -.36, -.60), 'sunL': (.90, -.40, -.66)}
LAMPS = np.array([(sx * 8.75, y, 1.8) for sx in (1, -1) for y in (-5.5, 1.5, 8.5, 15.5, 22.5, 29.5, 36.5)], np.float64)
BETA = .0062


def rd(path):
    return cv2.imread(path, cv2.IMREAD_UNCHANGED).astype(np.float32)[..., [2, 1, 0, 3]]


def rays(w, h, mirror=False):
    u = (np.arange(w) + .5) / w * 2 - 1; v = (np.arange(h) + .5) / h
    X, V = np.meshgrid(u * TX, v); Z = (HORIZON - V) * 2 * TX * h / w
    d = np.stack([X, np.ones_like(X), Z], -1).astype(np.float64)
    return d / np.linalg.norm(d, axis=-1, keepdims=True)


@njit(fastmath=True)
def gobo(y, z):
    m = y % 14.
    if m > 7.: return 0.
    e = abs(z - 12.6) / 6.4
    if e >= 1.: return 0.
    wid = .385 * math.sqrt(1 - e ** 2.6)
    k = min(max((wid - abs(m / 7. - .5)) / .09, 0.), 1.)
    bars = math.exp(-(abs(m / 7. - .5) / .045) ** 2) * .8
    return k * (1 - bars)


@njit(parallel=True, fastmath=True)
def march(D, dist, eye, lamps, beta, steps):
    """Returns per pixel: transmittance, fill, key, amber scattering and the two sun shafts."""
    h, w = dist.shape; o = np.zeros((h, w, 6), np.float32)
    for i in prange(h):
        for j in range(w):
            L = min(dist[i, j], 95.) if dist[i, j] > 0 else 95.
            dx, dy, dz = D[i, j]; jit = (52.9829189 * ((.06711056 * j + .00583715 * i) % 1)) % 1
            s = np.zeros(5); dt = L / steps
            for k in range(steps):
                t = (k + jit) * dt; x, y, z = eye[0] + dx * t, eye[1] + dy * t, eye[2] + dz * t
                b = beta * (1 + .9 * math.exp(-max(z, 0.) / 2.2)); T = math.exp(-beta * 1.15 * t) * b * dt
                s[0] += T * (.16 + 2.4 * math.exp(-max(58. - y, 0.) / 15.) * math.exp(-((x / 11.) ** 2)) * math.exp(-((z - 13.) / 14.) ** 2))
                r2 = ((x - 2.6) / 5.5) ** 2 + ((y - 1.) / 8.) ** 2
                s[1] += T * (.10 + 1.0 * math.exp(-r2) * min(max((z + 4.) / 26., 0.), 1.))
                q = 0.
                for l in range(lamps.shape[0]):
                    q += 1. / (.35 + (x - lamps[l, 0]) ** 2 + (y - lamps[l, 1]) ** 2 + (z - lamps[l, 2]) ** 2)
                s[2] += T * (q + 2.2 / (2.5 + (x - 4.6) ** 2 + (y - 0.) ** 2 + (z - 4.6) ** 2))
                if abs(x) < 13.:
                    a = (x + 13.) / .90; s[3] += T * gobo(y + .40 * a, z + .66 * a)
                    a = (13. - x) / .92; s[4] += T * gobo(y + .36 * a, z + .60 * a)
            o[i, j, 0] = math.exp(-beta * 1.15 * L)
            for k in range(5): o[i, j, k + 1] = s[k]
    return o


MOODS = {  #        sunL              sunR              key               fill               amber  exposure
    'noon': ((.30, .33, .36), (.75, .80, .84), (1.0, 1.05, 1.06), (.55, .66, .70), .6, 1.0),
    'eve': ((0, 0, 0), (2.3, 1.15, .48), (.36, .38, .42), (.42, .33, .28), 1.0, 1.0),
    'night': ((.20, .30, .42), (0, 0, 0), (.15, .20, .27), (.07, .12, .17), 1.3, 1.2),
    'morn': ((1.9, 1.72, 1.42), (0, 0, 0), (.62, .68, .72), (.42, .54, .60), .65, 1.0)}
SCAT = {'fill': ((.80, .92, 1.), 1.15), 'key': ((.93, .97, 1.), .9), 'amber': ((1., .42, .10), .55)}


def tone(x):
    x = np.maximum(x, 0) * .9
    y = x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14)
    return np.clip(y, 0, 1) ** (1 / 2.2)


def mixmood(chan, air, m, shaft=1.):
    L, R, K, F, A, ex = MOODS[m]; c = lambda v: np.array(v, np.float32)
    col = chan['sunL'] * c(L) + chan['sunR'] * c(R) + chan['key'] * c(K) + chan['fill'] * c(F) + chan['amber'] * A * 1.6
    col = col * air[..., :1] + air[..., 1:2] * c(F) * c(SCAT['fill'][0]) * SCAT['fill'][1] + air[..., 2:3] * c(K) * SCAT['key'][1] + air[..., 3:4] * c(SCAT['amber'][0]) * SCAT['amber'][1] * A
    return (col + shaft * (air[..., 4:5] * c(L) + air[..., 5:6] * c(R)) * .85) * ex


if __name__ == '__main__':
    d, p, out = sys.argv[1:4]; ch = {k: rd(f'{d}/{p}-{k}.exr') for k in LIGHTS}; h, w = ch['key'].shape[:2]
    z = rd(f'{d}/{p}-depth.exr')[..., 0] * 100; al = ch['key'][..., 3]; z = np.where(al > .5, z, 95.)
    air = march(rays(w, h), z.astype(np.float64), np.array(EYE), LAMPS, BETA, 40); air[..., 4:6] = cv2.GaussianBlur(air[..., 4:6], (0, 0), w / 500)
    sky = {'sunL': .18, 'sunR': .18, 'key': .10, 'fill': .95, 'amber': 0}
    ch = {k: v[..., :3] + (1 - v[..., 3:]) * sky[k] for k, v in ch.items()}
    ims = [(tone(mixmood(ch, air, m)) * 255).astype(np.uint8)[..., ::-1] for m in (sys.argv[4].split(',') if len(sys.argv) > 4 else ('morn', 'noon', 'eve', 'night'))]
    r = [np.hstack(ims[i:i + 2]) for i in range(0, len(ims), 2)]; cv2.imwrite(out, np.vstack(r), [1, 91])
