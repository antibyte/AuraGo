"""Face parts of the gummy bear as separate small meshes that sit on the body surface.

Each builder returns (name, pivot, [(material, vertices, triangles), ...]) in Blender coordinates.
"""
import math

import numpy as np

import bear_sdf as sdf

def surface_y(x, z):
    """Front surface (-Y side) of the bear below the given points."""
    x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
    lo = np.full(x.shape, -0.42)
    step = 0.004
    done = np.zeros(x.shape, bool)
    hi = lo.copy()
    y = lo.copy()
    for _ in range(160):
        y = y + step
        f = sdf.body_sdf(np.stack((x, y, z), -1))
        hit = (f < 0) & ~done
        hi[hit], lo[hit] = y[hit], y[hit] - step
        done |= hit
        if done.all():
            break
    for _ in range(24):
        mid = (lo + hi) * 0.5
        inside = sdf.body_sdf(np.stack((x, mid, z), -1)) < 0
        hi = np.where(inside, mid, hi)
        lo = np.where(inside, lo, mid)
    return (lo + hi) * 0.5


def on_surface(x, z, lift):
    """Points over the front surface, raised along the surface normal by `lift`."""
    x, z = np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(z, float))
    p = np.stack((x, surface_y(x, z), z), -1)
    n = sdf.gradient(p)
    return p + n * np.atleast_1d(lift)[..., None], n


def grid_tris(nu, nv, wrap_u=False):
    tris = []
    for j in range(nv - 1):
        for i in range(nu if wrap_u else nu - 1):
            a, b = j * nu + i, j * nu + (i + 1) % nu
            c, d = b + nu, a + nu
            tris += [(a, b, c), (a, c, d)]
    return tris


def clean(verts, tris):
    """Weld coincident points (poles) and drop collapsed triangles; orient outward."""
    verts = np.asarray(verts, float)
    keys, index = np.unique(np.round(verts * 1e6).astype(np.int64), axis=0, return_inverse=True)
    pos = np.zeros((len(keys), 3))
    pos[index] = verts
    out = [[int(index[i]) for i in t] for t in tris]
    return pos, np.array([t for t in out if len(set(t)) == 3])


def outward(verts, tris, reference):
    """Flip the whole sheet so that its normals point along `reference`."""
    a, b, c = verts[tris[:, 0]], verts[tris[:, 1]], verts[tris[:, 2]]
    n = np.cross(b - a, c - a)
    if np.sum(n @ np.asarray(reference)) < 0:
        tris = tris[:, ::-1]
    return verts, tris


def closed_outward(verts, tris):
    """Orient a closed solid by its signed volume."""
    c = verts.mean(0)
    a, b, d = verts[tris[:, 0]] - c, verts[tris[:, 1]] - c, verts[tris[:, 2]] - c
    if np.sum(np.einsum("ij,ij->i", a, np.cross(b, d))) < 0:
        tris = tris[:, ::-1]
    return verts, tris


def merge(parts):
    verts, tris, base = [], [], 0
    for v, t in parts:
        verts.append(v)
        tris.append(t + base)
        base += len(v)
    return np.concatenate(verts), np.concatenate(tris)


def tube(path, radius, sides=8, caps=3):
    """Round tube with tapered radius and dome ends along a polyline."""
    path = np.asarray(path, float)
    radius = np.broadcast_to(np.asarray(radius, float), len(path))
    tan = np.gradient(path, axis=0)
    tan /= np.linalg.norm(tan, axis=1)[:, None]
    rings = []
    ref = np.array((0.0, -1.0, 0.0))
    frames = []
    for p, t in zip(path, tan):
        ex = ref - t * (ref @ t)
        ex /= np.linalg.norm(ex)
        frames.append((ex, np.cross(t, ex)))

    def ring(p, t, frame, r, shift):
        ex, ey = frame
        return [p + t * shift + r * (ex * math.cos(a) + ey * math.sin(a))
                for a in (2 * math.pi * s / sides for s in range(sides))]

    for k in range(caps, 0, -1):
        a = (k / caps) * math.pi / 2
        rings.append(ring(path[0], tan[0], frames[0], radius[0] * math.cos(a), -radius[0] * math.sin(a)))
    for i in range(len(path)):
        rings.append(ring(path[i], tan[i], frames[i], radius[i], 0.0))
    for k in range(1, caps + 1):
        a = (k / caps) * math.pi / 2
        rings.append(ring(path[-1], tan[-1], frames[-1], radius[-1] * math.cos(a), radius[-1] * math.sin(a)))
    verts = [v for r in rings for v in r]
    return closed_outward(*clean(verts, grid_tris(sides, len(rings), wrap_u=True)))


def blob(center, axes, size, nu=20, nv=14, shape=None):
    """Ellipsoid in the frame `axes` (right, out, up); `shape` may deform unit coordinates."""
    ex, ey, ez = axes
    verts = []
    for j in range(nv):
        v = math.pi * j / (nv - 1) - math.pi / 2
        for i in range(nu):
            u = 2 * math.pi * i / nu
            x, y, z = math.cos(v) * math.cos(u), math.cos(v) * math.sin(u), math.sin(v)
            if shape:
                x, y, z = shape(x, y, z)
            verts.append(center + ex * x * size[0] + ey * y * size[1] + ez * z * size[2])
    return closed_outward(*clean(verts, grid_tris(nu, nv, wrap_u=True)))


def facing(normal, soften=0.35):
    """Frame (right, out, up) of a part lying on the surface, turned partly to the front."""
    out = normal * (1 - soften) + np.array((0.0, -1.0, 0.0)) * soften
    out /= np.linalg.norm(out)
    up = np.array((0.0, 0.0, 1.0)) - out * out[2]
    up /= np.linalg.norm(up)
    return np.cross(up, out) * -1.0, out, up


def eye_pivot():
    p, _ = on_surface(sdf.EYE_X, sdf.EYE_Z, 0.0)
    return np.array((0.0, p[0, 1], sdf.EYE_Z))


def eyes_open():
    parts = []
    for side in (-1, 1):
        p, n = on_surface(side * sdf.EYE_X, sdf.EYE_Z, 0.0)
        p, n = p[0], n[0]
        parts.append(blob(p - n * 0.0035, facing(n, 0.15), (0.0300, 0.0175, 0.0350), 16, 11))
    return "eyes_open", eye_pivot(), [("eye", *merge(parts))]


def arc_eyes(name, sign):
    """sign +1: laughing eyes (arc bulging up), -1: sleeping eyes (arc bulging down)."""
    parts = []
    t = np.linspace(0.09, 0.91, 11) * math.pi
    for side in (-1, 1):
        x = side * sdf.EYE_X + 0.041 * np.cos(t)
        z = sdf.EYE_Z + sign * (0.035 * np.sin(t) - 0.022)
        radius = 0.0046 + 0.0054 * np.sin(np.linspace(0.08, 0.92, len(t)) * math.pi) ** 0.6
        path, _ = on_surface(x, z, radius * 0.45)
        parts.append(tube(path, radius, 8, 2))
    return name, eye_pivot(), [("eye", *merge(parts))]


def nose():
    p, n = on_surface(0.0, sdf.NOSE_Z, 0.0)
    p, n = p[0], n[0]

    def shape(x, y, z):
        # soft rounded triangle: wide on top, narrower towards the mouth
        return x * (1.0 + 0.30 * z), y, z

    v, t = blob(p - n * 0.003, facing(n, 0.1), (0.0320, 0.0180, 0.0230), 16, 11, shape)
    return "nose", p, [("nose", v, t)]


def mouth_smile():
    u = np.linspace(-1, 1, 17)
    x = u * 0.046
    z = 0.664 - 0.017 * (1 - u * u) + 0.004 * u * u
    radius = 0.0028 + 0.0024 * np.clip(1 - u * u, 0, 1) ** 0.4
    path, _ = on_surface(x, z, radius * 0.5)
    parts = [tube(path, radius, 6, 2)]
    zz = np.linspace(sdf.NOSE_Z - 0.018, 0.646, 6)
    path, _ = on_surface(np.zeros(len(zz)), zz, 0.0016)
    parts.append(tube(path, 0.0036, 6, 2))
    return "mouth_smile", path[-1], [("mouth", *merge(parts))]


def patch(outline_top, outline_bottom, width, nu, nv, lift):
    """Surface-hugging sheet between two curves over u in [-1, 1]."""
    u = np.sin(np.linspace(-1, 1, nu) * math.pi / 2)     # denser at the corners
    top, bottom = outline_top(u), outline_bottom(u)
    xs, zs, lifts = [], [], []
    for j in range(nv):
        v = j / (nv - 1)
        xs.append(u * width)
        zs.append(top + (bottom - top) * v)
        lifts.append(lift(u, v))
    pts, _ = on_surface(np.concatenate(xs), np.concatenate(zs), np.concatenate(lifts))
    v, t = clean(pts, grid_tris(nu, nv))
    return outward(v, t, (0, -1, 0))


def mouth_open():
    width = 0.054

    def top(u):
        return 0.6820 + 0.0080 * u * u - 0.0030 * np.cos(u * math.pi) * (1 - u * u)

    def bottom(u):
        return top(u) - 0.053 * np.clip(1 - u * u, 0, 1) ** 0.62

    cavity = patch(top, bottom, width, 21, 8, lambda u, v: np.full(u.shape, 0.0030))
    u = np.sin(np.linspace(-1, 1, 21) * math.pi / 2)
    rim_u = np.concatenate((u, u[::-1][1:]))
    rim_z = np.concatenate((top(u), bottom(u[::-1])[1:]))
    path, _ = on_surface(rim_u * width, rim_z, 0.0030)
    rim = tube(path, 0.0042, 6, 2)

    tw = 0.033

    def t_bottom(a):
        return bottom(a * tw / width) + 0.0035

    def t_top(a):
        return t_bottom(a) + 0.023 * np.clip(1 - a * a, 0, 1) ** 0.5 - 0.0050 * np.exp(-(a / 0.16) ** 2)

    tongue = patch(t_top, t_bottom, tw, 13, 7,
                   lambda a, v: 0.0034 + 0.0068 * np.clip(1 - a * a, 0, 1) * math.sin(math.pi * (0.06 + 0.88 * v)))
    pivot, _ = on_surface(0.0, 0.680, 0.0)
    return "mouth_open", pivot[0], [("mouth", *merge([cavity, rim])), ("tongue", *tongue)]


def mouth_oh():
    cz, rx, rz = 0.653, 0.0210, 0.0245

    def top(u):
        return cz + rz * np.sqrt(np.clip(1 - u * u, 0, 1))

    def bottom(u):
        return cz - rz * np.sqrt(np.clip(1 - u * u, 0, 1))

    cavity = patch(top, bottom, rx, 11, 7, lambda u, v: np.full(u.shape, 0.0030))
    a = np.linspace(0, 2 * math.pi, 23)
    path, _ = on_surface(rx * np.cos(a), cz + rz * np.sin(a), 0.0032)
    pivot, _ = on_surface(0.0, cz, 0.0)
    return "mouth_oh", pivot[0], [("mouth", *merge([cavity, tube(path, 0.0050, 6, 2)]))]


def build():
    return [eyes_open(), arc_eyes("eyes_happy", 1), arc_eyes("eyes_sleep", -1), nose(), mouth_smile(),
            mouth_open(), mouth_oh()]
