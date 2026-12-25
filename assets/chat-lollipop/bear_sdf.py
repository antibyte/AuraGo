"""Shape of the gummy bear: smooth signed-distance union of rounded volumes, meshed with surface nets.

Blender coordinates: Z up, the bear looks towards -Y (glTF +Z), its left side is +X. Height 1.0.
Every vertex lies on the analytic surface, so the smooth shading normals have no facets or creases.
"""
import math

import numpy as np

# face layout shared with bear_face.py
EYE_X, EYE_Z = 0.088, 0.766
NOSE_Z = 0.716

# joint heads (rest pose). Left side; the right side mirrors X.
JOINTS = {
    "hips": (0.0, 0.0, 0.265),
    "chest": (0.0, 0.0, 0.415),
    "head": (0.0, 0.0, 0.585),
    "ear_l": (0.146, 0.008, 0.885),
    "arm_l": (0.160, 0.000, 0.528),
    "paw_l": (0.268, -0.012, 0.376),
    "leg_l": (0.098, -0.018, 0.246),
    "foot_l": (0.132, -0.004, 0.105),
}

ARM_A = np.array((0.135, 0.004, 0.515))
ARM_B = np.array((0.305, -0.022, 0.335))
SOLE = 0.009          # flat sole height; the raised pads reach down to 0
FOOT_C = (0.142, -0.045, 0.073)
FOOT_YAW = math.radians(13.0)


def smin(a, b, k):
    h = np.clip(k - np.abs(a - b), 0.0, None) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def ellipsoid(p, c, r, yaw=0.0):
    q = p - np.asarray(c)
    if yaw:
        cs, sn = math.cos(yaw), math.sin(yaw)
        q = np.stack((q[..., 0] * cs + q[..., 1] * sn, -q[..., 0] * sn + q[..., 1] * cs, q[..., 2]), -1)
    r = np.asarray(r)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return np.where(k0 < 1e-6, -float(r.min()), k0 * (k0 - 1.0) / np.maximum(k1, 1e-9))


def capsule(p, a, b, ra, rb):
    a, b = np.asarray(a), np.asarray(b)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0.0, 1.0)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def torso(p):
    d = ellipsoid(p, (0.0, 0.012, 0.292), (0.188, 0.150, 0.128))          # hips
    d = smin(d, ellipsoid(p, (0.0, -0.022, 0.372), (0.190, 0.176, 0.160)), 0.09)  # belly
    d = smin(d, ellipsoid(p, (0.0, 0.004, 0.485), (0.162, 0.134, 0.130)), 0.10)   # chest
    return smin(d, ellipsoid(p, (0.0, 0.160, 0.285), (0.055, 0.052, 0.052)), 0.030)  # tail


def head(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(p, (0.0, 0.006, 0.752), (0.224, 0.192, 0.184))
    d = smin(d, ellipsoid(q, (0.098, -0.046, 0.690), (0.128, 0.122, 0.100)), 0.070)  # cheeks
    d = smin(d, ellipsoid(p, (0.0, -0.178, 0.684), (0.108, 0.078, 0.072)), 0.024)    # snout
    return d


def ears(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0.166, 0.006, 0.912), (0.090, 0.055, 0.090))
    return d


def ear_dent(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    return ellipsoid(q, (0.173, -0.064, 0.920), (0.050, 0.032, 0.050))


def arm(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    mid = ARM_A * 0.4 + ARM_B * 0.6
    d = capsule(q, ARM_A, mid, 0.063, 0.070)
    return smin(d, ellipsoid(q, tuple(ARM_A * 0.14 + ARM_B * 0.86), (0.082, 0.078, 0.082)), 0.055)


def leg(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = capsule(q, (0.096, 0.004, 0.262), (0.140, -0.004, 0.105), 0.098, 0.083)
    d = smin(d, ellipsoid(q, FOOT_C, (0.087, 0.112, 0.074), yaw=FOOT_YAW), 0.045)
    return smax(d, SOLE - p[..., 2], 0.030)


def toe_spots():
    """Sole pad layout in the foot's own frame: (dx, dy, rx, ry); -dy is the front."""
    return [(0.0, 0.028, 0.047, 0.038), (-0.042, -0.036, 0.0185, 0.020), (0.0, -0.051, 0.0190, 0.021),
            (0.042, -0.036, 0.0185, 0.020)]


def pad_fields(p):
    """Smooth 0..1 masks and the surface displacement they raise. Returns (mask, displacement)."""
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    ax = np.abs(x)
    # belly panel: soft raised oval with a shallow groove around it
    r = np.sqrt((x / 0.112) ** 2 + ((z - 0.368) / 0.128) ** 2)
    front = smooth(-0.04, -0.10, y)
    belly = smooth(1.10, 0.90, r) * front
    disp = 0.0085 * smooth(1.14, 0.80, r) * front - 0.0035 * np.exp(-((r - 1.20) / 0.13) ** 2) * front
    # soles
    cs, sn = math.cos(FOOT_YAW), math.sin(FOOT_YAW)
    lx, ly = ax - FOOT_C[0], y - FOOT_C[1]
    fx, fy = lx * cs + ly * sn, -lx * sn + ly * cs
    sole_gate = smooth(0.050, 0.020, z)
    sole = np.zeros_like(x)
    raised = np.zeros_like(x)
    for i, (dx, dy, rx, ry) in enumerate(toe_spots()):
        rr = np.sqrt(((fx - dx) / rx) ** 2 + ((fy - dy) / ry) ** 2)
        spot = smooth(1.28, 0.72, rr)
        sole = np.maximum(sole, spot)
        raised = np.maximum(raised, spot * (1.0 if i == 0 else 0.70))
    sole *= sole_gate
    raised *= sole_gate
    ring = np.sqrt((fx / 0.074) ** 2 + ((fy + 0.012) / 0.096) ** 2)
    disp = disp + 0.0090 * raised - 0.0030 * np.exp(-((ring - 1.0) / 0.12) ** 2) * sole_gate * (1 - sole)
    # palms: round pad on the front of each paw
    c = ARM_A * 0.13 + ARM_B * 0.87
    rr = np.sqrt(((ax - c[0]) / 0.047) ** 2 + ((z - c[2]) / 0.049) ** 2)
    side = smooth(c[1] - 0.02, c[1] - 0.06, y)
    palm = smooth(1.18, 0.84, rr) * side
    disp = disp + 0.0085 * palm - 0.0035 * np.exp(-((rr - 1.28) / 0.17) ** 2) * side
    # inner ears
    er = np.sqrt((ax - 0.173) ** 2 + (z - 0.920) ** 2) / 0.050
    inner = smooth(1.10, 0.78, er) * smooth(-0.012, -0.034, y)
    return np.clip(np.maximum.reduce([belly, sole, palm, inner]), 0, 1), disp


def body_sdf(p, emboss=True):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])            # exact mirror symmetry
    t = torso(q)
    d = t
    # arms and legs blend into the torso, each with its own fillet radius
    d = smin(d, arm(q), 0.036)
    d = smin(d, leg(q), 0.045)
    h = head(q)
    e = ears(q)
    h = smin(h, e, 0.022)
    h = smax(h, -ear_dent(q), 0.020)
    d = smin(d, h, 0.066)
    if emboss:
        d = d - pad_fields(q)[1]
    return d


def gradient(p, e=1e-4):
    g = np.empty_like(p)
    for i in range(3):
        o = np.zeros(3)
        o[i] = e
        g[:, i] = body_sdf(p + o) - body_sdf(p - o)
    return g / np.maximum(np.linalg.norm(g, axis=1), 1e-12)[:, None]


def project(p, steps=3):
    for _ in range(steps):
        g = gradient(p)
        p = p - g * body_sdf(p)[:, None]
    return p


def surface_nets(h):
    """Quad mesh of the zero set on a grid that is symmetric in X."""
    nx = int(math.ceil(0.48 / h))
    xs = (np.arange(-nx, nx + 1)) * h
    ys = np.arange(int(math.floor(-0.30 / h)), int(math.ceil(0.27 / h)) + 1) * h
    zs = np.arange(-3, int(math.ceil(1.06 / h)) + 1) * h + h * 0.37
    gx, gy, gz = np.meshgrid(xs, ys, zs, indexing="ij")
    pts = np.stack((gx, gy, gz), -1)
    f = np.empty(gx.shape)
    for i in range(len(xs)):
        f[i] = body_sdf(pts[i])
    inside = f < 0

    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cell_shape = tuple(n - 1 for n in f.shape)
    count = np.zeros(cell_shape, np.int8)
    for i, j, k in corners:
        count += inside[i:i + cell_shape[0], j:j + cell_shape[1], k:k + cell_shape[2]]
    active = (count > 0) & (count < 8)
    index = np.full(cell_shape, -1, np.int64)
    cells = np.argwhere(active)
    index[active] = np.arange(len(cells))

    acc = np.zeros((len(cells), 3))
    num = np.zeros(len(cells))
    edges = [(a, b) for a in corners for b in corners if a < b and sum(abs(a[t] - b[t]) for t in range(3)) == 1]
    origin = np.array((xs[0], ys[0], zs[0]))
    for a, b in edges:
        ia, ib = cells + a, cells + b
        fa, fb = f[tuple(ia.T)], f[tuple(ib.T)]
        cross = (fa < 0) != (fb < 0)
        t = fa[cross] / (fa[cross] - fb[cross])
        pa = origin + ia[cross] * h
        acc[cross] += pa + (np.array(b) - np.array(a)) * h * t[:, None]
        num[cross] += 1
    verts = acc / num[:, None]

    faces = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        lo = [slice(None)] * 3
        hi = [slice(None)] * 3
        lo[axis], hi[axis] = slice(0, -1), slice(1, None)
        change = inside[tuple(lo)] != inside[tuple(hi)]
        for e in np.argwhere(change):
            if e[u] < 1 or e[v] < 1 or e[u] >= f.shape[u] - 1 or e[v] >= f.shape[v] - 1:
                continue
            quad = []
            for du, dv in ((-1, -1), (0, -1), (0, 0), (-1, 0)):
                c = e.copy()
                c[u] += du
                c[v] += dv
                quad.append(index[tuple(c)])
            if not inside[tuple(e)]:
                quad.reverse()
            faces.append(quad)
    return verts, np.array(faces)


def neighbours(n, faces):
    """Edge list of the quad mesh as two index arrays (both directions)."""
    e = np.concatenate([faces[:, [i, (i + 1) % faces.shape[1]]] for i in range(faces.shape[1])])
    e = np.concatenate((e, e[:, ::-1]))
    e = np.unique(e, axis=0)
    return e[:, 0], e[:, 1]


def refine(verts, tris, select):
    """Split every selected triangle into four (neighbours follow) and put new points on the surface."""
    def key(i, j):
        return (i, j) if i < j else (j, i)

    marked = {key(int(t[i]), int(t[(i + 1) % 3])) for t in tris[select] for i in range(3)}
    order = sorted(marked)
    mid = {e: len(verts) + k for k, e in enumerate(order)}
    new = project(np.array([(verts[i] + verts[j]) * 0.5 for i, j in order]), 4)
    out = []
    for t in tris:
        t = [int(i) for i in t]
        m = [mid.get(key(t[i], t[(i + 1) % 3])) for i in range(3)]
        count = sum(x is not None for x in m)
        if count == 0:
            out.append(t)
        elif count == 3:
            out += [(t[0], m[0], m[2]), (m[0], t[1], m[1]), (m[2], m[1], t[2]), (m[0], m[1], m[2])]
        elif count == 1:
            k = next(i for i in range(3) if m[i] is not None)
            a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            out += [(a, m[k], c), (m[k], b, c)]
        else:
            k = next(i for i in range(3) if m[i] is None)          # the edge that stays whole
            a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            mbc, mca = m[(k + 1) % 3], m[(k + 2) % 3]
            out += [(mbc, c, mca), (a, b, mbc), (a, mbc, mca)]
    return np.concatenate((verts, new)), np.array(out)


def build(h=0.0142, relax=14):
    verts, faces = surface_nets(h)
    a, b = neighbours(len(verts), faces)
    deg = np.bincount(a, minlength=len(verts))[:, None]
    verts = project(verts, 4)
    for _ in range(relax):
        avg = np.zeros_like(verts)
        np.add.at(avg, a, verts[b])
        avg /= deg
        g = gradient(verts)
        move = avg - verts
        move -= g * np.sum(move * g, axis=1)[:, None]
        verts = project(verts + move * 0.7, 2)
    verts = project(verts, 3)
    # split quads along the diagonal that follows the surface better (the shorter one)
    d02 = np.linalg.norm(verts[faces[:, 0]] - verts[faces[:, 2]], axis=1)
    d13 = np.linalg.norm(verts[faces[:, 1]] - verts[faces[:, 3]], axis=1)
    first = d02 <= d13 + 1e-9
    tris = np.concatenate((faces[first][:, [0, 1, 2]], faces[first][:, [0, 2, 3]],
                           faces[~first][:, [0, 1, 3]], faces[~first][:, [1, 2, 3]]))
    # finer skin on the soles so that the toe beans stay round
    centre = verts[tris].mean(1)
    soles = (centre[:, 2] < 0.040) & (pad_fields(centre)[0] > 0.02) & (centre[:, 1] < -0.02)
    verts, tris = refine(verts, tris, soles)
    return verts, tris


def check(verts, tris):
    e = np.concatenate((tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]))
    und, counts = np.unique(np.sort(e, 1), axis=0, return_counts=True)
    directed = np.unique(e, axis=0)
    parent = np.arange(len(verts))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for u, v in und:
        ru, rv = find(u), find(v)
        if ru != rv:
            parent[ru] = rv
    shells = len({find(i) for i in range(len(verts))})
    edge = np.linalg.norm(verts[und[:, 0]] - verts[und[:, 1]], axis=1)
    return {"verts": len(verts), "tris": len(tris), "open_edges": int((counts != 2).sum()),
            "flipped": int(len(e) - len(directed)), "shells": shells,
            "edge_mean": round(float(edge.mean()), 4), "edge_min": round(float(edge.min()), 4),
            "edge_max": round(float(edge.max()), 4),
            "zmin": round(float(verts[:, 2].min()), 4), "zmax": round(float(verts[:, 2].max()), 4)}
