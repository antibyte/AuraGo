"""Rigged, optimised ThreeDee robots from the fused 1.45 M triangle sources.

One reproducible script for both robots:

    blender -b --factory-startup -P assets/chat-threedee/build_robot.py -- white [output folder]
    blender -b --factory-startup -P assets/chat-threedee/build_robot.py -- red [output folder]

The Blender side decimates, unwraps, bakes, rigs and exports. The geometry step
(part segmentation, visor, caps, joints) needs scipy and is run by the same file:
    py -3.13 assets/chat-threedee/build_robot.py geom <name>
Intermediate files go to <temp>/aurago-chat-threedee.

Coordinates inside Blender: front = -Y, up = +Z, robot's left = +X.
The glTF export turns this into front = +Z, up = +Y, left = +X.
"""
import os
import sys
import glob
import math
import json
import subprocess
import tempfile
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.join(tempfile.gettempdir(), 'aurago-chat-threedee')
MODELS = os.path.normpath(os.path.join(HERE, '..', '..', 'ui', '3d'))
OUT = os.path.join(MODELS, 'chat-threedee', 'v1')
SRC = {'white': os.path.join(MODELS, 'robot.glb'), 'red': os.path.join(MODELS, 'redrobot.glb')}
LOW_TRIS = {'white': 49000, 'red': 46000}
TEX = 2048

# --------------------------------------------------------------------------- parts
WHITE = ['torso', 'head', 'antenna1', 'antenna2', 'upper_arm_l', 'forearm_l', 'hand_l',
         'upper_arm_r', 'forearm_r', 'hand_r']
RED = ['pelvis', 'torso', 'head', 'antenna1', 'shoulder_l', 'upper_arm_l', 'forearm_l', 'hand_l',
       'thigh_l', 'shin_l', 'foot_l', 'shoulder_r', 'upper_arm_r', 'forearm_r', 'hand_r',
       'thigh_r', 'shin_r', 'foot_r']
PARENTS = {
    'white': {'root': None, 'torso': 'root', 'head': 'torso', 'antenna1': 'head', 'antenna2': 'antenna1',
              **{f'upper_arm_{s}': 'torso' for s in 'lr'}, **{f'forearm_{s}': f'upper_arm_{s}' for s in 'lr'},
              **{f'hand_{s}': f'forearm_{s}' for s in 'lr'}},
    'red': {'root': None, 'pelvis': 'root', 'torso': 'pelvis', 'head': 'torso', 'antenna1': 'head',
            **{f'shoulder_{s}': 'torso' for s in 'lr'}, **{f'upper_arm_{s}': f'shoulder_{s}' for s in 'lr'},
            **{f'forearm_{s}': f'upper_arm_{s}' for s in 'lr'}, **{f'hand_{s}': f'forearm_{s}' for s in 'lr'},
            **{f'thigh_{s}': 'pelvis' for s in 'lr'}, **{f'shin_{s}': f'thigh_{s}' for s in 'lr'},
            **{f'foot_{s}': f'shin_{s}' for s in 'lr'}},
}


# =========================================================================== geometry step (py -3.13)
def face_data(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    n = np.cross(b - a, c - a)
    ln = np.linalg.norm(n, axis=1)
    return (a + b + c) / 3, n / np.maximum(ln, 1e-20)[:, None], ln / 2


def adjacency(f):
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), axis=1)
    fid = np.tile(np.arange(len(f)), 3)
    o = np.lexsort((e[:, 1], e[:, 0]))
    e, fid = e[o], fid[o]
    i = np.nonzero(np.all(e[1:] == e[:-1], axis=1))[0]
    return fid[i], fid[i + 1], e[i]


class Seg:
    """Seeded minimum cut on the face graph; cuts prefer concave grooves and colour borders."""

    def __init__(s, v, f, col, names):
        s.v, s.f, s.col = v, f, col
        s.c, s.n, s.area = face_data(v, f)
        s.fa, s.fb, edges = adjacency(f)
        ln = np.linalg.norm(v[edges[:, 0]] - v[edges[:, 1]], axis=1)
        na, nb = s.n[s.fa], s.n[s.fb]
        ang = np.arccos(np.clip((na * nb).sum(1), -1, 1))
        conc = ((s.c[s.fb] - s.c[s.fa]) * na).sum(1) > 0
        w = np.where(conc, np.exp(-ang * 7.0), 1.0 + 0.3 * ang)
        lum = s.col.max(1)
        w *= np.where(np.abs(lum[s.fa] - lum[s.fb]) > 0.2, 0.35, 1.0)
        s.cap = (ln * w * 3e5).astype(np.int32) + 1
        s.L = {n: i for i, n in enumerate(names)}
        s.lab = np.zeros(len(f), np.int32)

    def split(s, parent, child, fix_child, fix_parent):
        from scipy.sparse import csr_matrix
        from scipy.sparse.csgraph import maximum_flow, breadth_first_order
        parent, child = s.L[parent], s.L[child]
        dom = s.lab == parent
        fc = dom & fix_child & ~fix_parent
        fp = dom & fix_parent & ~fix_child
        band = dom & ~fc & ~fp
        N = int(band.sum())
        s.lab[fc] = child
        if N == 0:
            return
        idx = np.full(len(s.f), -1)
        idx[band] = np.arange(N)
        idx[fc] = N
        idx[fp] = N + 1
        m = dom[s.fa] & dom[s.fb]
        a, b, cap = idx[s.fa[m]], idx[s.fb[m]], s.cap[m]
        keep = a != b
        a, b, cap = a[keep], b[keep], cap[keep]
        G = csr_matrix((np.concatenate([cap, cap]), (np.concatenate([a, b]), np.concatenate([b, a]))),
                       shape=(N + 2, N + 2), dtype=np.int32)
        G.sum_duplicates()
        R = (G - maximum_flow(G, N, N + 1).flow).tocsr()
        R.data = (R.data > 0).astype(np.int8)
        R.eliminate_zeros()
        inch = np.zeros(N + 2, bool)
        inch[breadth_first_order(R, N, directed=True, return_predecessors=False)] = True
        s.lab[np.nonzero(band)[0][inch[:N]]] = child


def seg_white(s):
    col = s.col
    x, y, z = s.c[:, 0], s.c[:, 1], s.c[:, 2]
    ax = np.abs(x)
    bright = col.max(1) > 0.45
    P = np.stack([ax, y, z], 1)
    s.split('torso', 'head', z > -0.176, (z < -0.208) | ((z < -0.19) & (ax > 0.12)))
    for side, sg in (('l', 1), ('r', -1)):
        half = x * sg > 0
        dyz = np.hypot(y, z + 0.262)
        arm = half & (z < -0.19) & (((ax > 0.190) & (z > -0.32)) | ((ax > 0.196) & (z <= -0.32)) |
                                    ((ax > 0.168) & (dyz < 0.04) & (z > -0.30)))
        torso = (~half) | (ax < 0.146) | (z > -0.19) | ((dyz > 0.050) & (ax < 0.168) & (z > -0.34)) | \
                ((dyz > 0.080) & (ax < 0.182) & (z > -0.34)) | \
                ((ax < 0.168) & (z <= -0.34))
        U, F, H = f'upper_arm_{side}', f'forearm_{side}', f'hand_{side}'
        s.split('torso', U, arm, torso)
        d = np.array([0.20, -0.50, -0.84])
        d /= np.linalg.norm(d)
        t = (P - np.array([0.207, 0.006, -0.308])) @ d
        shell = bright & (z < -0.322) & (ax > 0.18)
        s.split(U, F, (t > 0.014) | shell, (t < -0.014) & ~shell)
        d2 = np.array([0.15, -0.72, -0.62])
        d2 /= np.linalg.norm(d2)
        t2 = (P - np.array([0.232, -0.063, -0.420])) @ d2
        s.split(F, H, t2 > 0.028, (t2 < -0.022) | (bright & (t2 < 0.006)))
    r = np.hypot(x, y - 0.018)
    s.split('head', 'antenna1', (z > 0.322) & (r < 0.075), (z < 0.300) | (r > 0.09))
    s.split('antenna1', 'antenna2', z > 0.362, z < 0.348)


def seg_red(s):
    col = s.col
    x, y, z = s.c[:, 0], s.c[:, 1], s.c[:, 2]
    ax = np.abs(x)
    red = (col[:, 0] > 0.25) & (col[:, 1] < 0.45 * col[:, 0] + 0.25)
    s.lab[:] = s.L['torso']
    s.split('torso', 'head', ((z > 0.140) & (ax < 0.195)) | ((z > 0.112) & (ax < 0.12)),
            (z < 0.068) | ((ax > 0.198) & (z < 0.135)))
    for side, sg in (('l', 1), ('r', -1)):
        half = x * sg > 0
        leg_zone = (z < -0.318) | ((z < -0.27) & (ax < 0.2))
        arm = half & ~leg_zone & (((ax > 0.212) & (z < 0.135)) | ((ax > 0.196) & (z < -0.20)) |
                                  (red & (ax > 0.190) & (z > 0.005) & (z < 0.135)))
        torso = (~half) | (ax < 0.150) | ((ax < 0.172) & (z > -0.20)) | ((z < -0.10) & (ax < 0.192)) | \
                (z > 0.14) | leg_zone | \
                (~red & (col.max(1) < 0.25) & (np.hypot(y, z - 0.022) < 0.072) & (ax < 0.188))
        S, U, F, H = (f'{p}_{side}' for p in ('shoulder', 'upper_arm', 'forearm', 'hand'))
        s.split('torso', S, arm, torso)
        s.split(S, U, z < -0.030, (z > 0.012) | ((z > -0.004) & red))
        s.split(U, F, (z < -0.098) | (red & (z < -0.042) & (ax > 0.205)), ((z > -0.048) & ~red) | (z > -0.028))
        s.split(F, H, z < -0.243, (z > -0.165) | (red & (z > -0.19)))
    chest = red & (ax < 0.13) & (z > -0.125) & (np.abs(y) > 0.05)
    s.split('torso', 'pelvis', z < -0.158, (z > -0.092) | chest)
    for side, sg in (('l', 1), ('r', -1)):
        half = x * sg > 0
        line = -0.232 + (ax - 0.05) * 1.25
        Th, Sh, Ft = f'thigh_{side}', f'shin_{side}', f'foot_{side}'
        thigh = half & (((z < line - 0.028) & (ax > 0.068) & (z < -0.19)) | (z < -0.265))
        pel = (~half) | (z > line + 0.028) | (ax < 0.030) | (z > -0.11)
        s.split('pelvis', Th, thigh, pel)
        s.split(Th, Sh, (z < -0.335) | (red & (z < -0.318)), (z > -0.272) | (red & (z > -0.285)))
        s.split(Sh, Ft, (z < -0.462) | ((np.abs(y) > 0.085) & (z < -0.425)),
                (z > -0.385) | (red & (z > -0.425) & (np.abs(y) < 0.045)))
    r = np.hypot(x, y)
    s.split('head', 'antenna1', (z > 0.417) & (r < 0.06), (z < 0.393) | (r > 0.07))


# ---------------------------------------------------------------- visor
VISOR = {'white': dict(c=(0.0, 0.035), dark=0.30, box=(0.30, 0.20)),
         'red': dict(c=(0.0, 0.205), dark=0.20, box=(0.19, 0.14))}


def raster_front(pts, y, val, x0, z0, res, W, H):
    """nearest (smallest y) sample per cell"""
    ix = ((pts[:, 0] - x0) / res).astype(int)
    iz = ((pts[:, 1] - z0) / res).astype(int)
    m = (ix >= 0) & (ix < W) & (iz >= 0) & (iz < H)
    ix, iz, y, val = ix[m], iz[m], y[m], val[m]
    o = np.argsort(-y)
    img = np.full((H, W), np.nan)
    dep = np.full((H, W), np.nan)
    img[iz[o], ix[o]] = val[o]
    dep[iz[o], ix[o]] = y[o]
    return img, dep


def visor_model(name, hc, hn, hcol):
    """outline r(theta) and smooth depth y(x, z) of the visor glass, from the high mesh"""
    from scipy import ndimage
    V = VISOR[name]
    cx, cz = V['c']
    front = (hn[:, 1] < -0.05) & (hc[:, 1] < -0.04) & (np.abs(hc[:, 0]) < V['box'][0]) & \
            (np.abs(hc[:, 2] - cz) < V['box'][1])
    pts = hc[front][:, [0, 2]]
    yy = hc[front, 1]
    lum = hcol[front].max(1)
    res = 0.0016
    W, H = int(2 * V['box'][0] / res) + 1, int(2 * V['box'][1] / res) + 1
    x0, z0 = -V['box'][0], cz - V['box'][1]
    img, dep = raster_front(pts, yy, lum, x0, z0, res, W, H)
    ind = ndimage.distance_transform_edt(np.isnan(img), return_distances=False, return_indices=True)
    img = img[tuple(ind)]
    dark = img < V['dark']
    lab, _ = ndimage.label(ndimage.binary_opening(dark, iterations=2))
    ci, cj = int((cz - z0) / res), int((cx - x0) / res)
    ids, cnt = np.unique(lab[ci - 25:ci + 25, cj - 25:cj + 25], return_counts=True)
    ids, cnt = ids[ids > 0], cnt[ids > 0]
    mask = ndimage.binary_fill_holes(lab == ids[cnt.argmax()])
    mask = ndimage.binary_closing(mask, iterations=3)
    mask = ndimage.binary_fill_holes(mask)
    th = np.linspace(-math.pi, math.pi, 720, endpoint=False)
    rs = np.arange(0.01, 0.34, 0.0008)
    R = np.zeros(len(th))
    for k, t in enumerate(th):
        px = ((cx + rs * math.cos(t) - x0) / res).astype(int)
        pz = ((cz + rs * math.sin(t) - z0) / res).astype(int)
        ok = (px >= 0) & (px < W) & (pz >= 0) & (pz < H)
        inside = np.zeros(len(rs), bool)
        inside[ok] = mask[pz[ok], px[ok]]
        out = np.nonzero(~inside)[0]
        R[k] = rs[out[0]] if len(out) else rs[-1]
    mirror = np.array([R[np.argmin(np.abs(np.angle(np.exp(1j * (th - (math.pi - t))))))] for t in th])
    R = (R + mirror) / 2
    F = np.fft.rfft(R)
    k = np.arange(len(F))
    F *= np.exp(-(k / 26.0) ** 8)
    R = np.fft.irfft(F, len(R))

    def radius(t):
        return np.interp(t, th, R, period=2 * math.pi)

    # depth fit, eyes and highlight dot excluded
    rel = np.hypot(pts[:, 0] - cx, pts[:, 1] - cz) / radius(np.arctan2(pts[:, 1] - cz, pts[:, 0] - cx))
    bright = ndimage.binary_dilation((img > V['dark'] + 0.05) & ndimage.binary_erosion(mask, iterations=6),
                                     iterations=12)
    px = np.clip(((pts[:, 0] - x0) / res).astype(int), 0, W - 1)
    pz = np.clip(((pts[:, 1] - z0) / res).astype(int), 0, H - 1)
    near = dep[pz, px]
    use = (rel < 0.95) & ~bright[pz, px] & (yy < np.nan_to_num(near, nan=1) + 0.004)
    # thin plate spline through cell medians of the glass, mirrored (the visor is symmetric)
    from scipy.interpolate import RBFInterpolator
    from scipy.spatial import cKDTree
    q = np.stack([np.abs(pts[use, 0] - cx), pts[use, 1]], 1)
    yu = yy[use]
    cell = 0.006
    key = np.floor(q / cell).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    cnt = np.bincount(inv)
    mq = np.stack([np.bincount(inv, q[:, 0]) / cnt, np.bincount(inv, q[:, 1]) / cnt], 1)
    my = np.bincount(inv, yu) / cnt
    keep = cnt >= 3
    mq, my = mq[keep], my[keep]
    for _ in range(3):
        cen = np.concatenate([mq, mq * [-1, 1]])
        val = np.concatenate([my, my])
        uniq = np.concatenate([np.ones(len(mq), bool), mq[:, 0] > cell * 0.5])
        rbf = RBFInterpolator(cen[uniq], val[uniq], kernel='thin_plate_spline', smoothing=1e-2, degree=1)
        r = rbf(mq) - my
        ok = np.abs(r) < max(0.0025, 3 * np.median(np.abs(r)))
        if ok.all():
            break
        mq, my = mq[ok], my[ok]
    res_all = np.abs(rbf(q) - yu)
    print('visor fit: samples %d  centres %d  median %.5f  p95 %.5f  half width %.3f  half height %.3f' % (
        use.sum(), len(mq), np.median(res_all), np.percentile(res_all, 95), radius(0.0), radius(math.pi / 2)))

    # table lookup of the spline, so later steps can query millions of points cheaply
    gx = np.linspace(-V['box'][0], V['box'][0], 321)
    gz = np.linspace(cz - V['box'][1], cz + V['box'][1], 241)
    GX, GZ = np.meshgrid(gx, gz)
    table = rbf(np.stack([GX.ravel() - cx, GZ.ravel()], 1)).reshape(GX.shape)
    from scipy.interpolate import RectBivariateSpline
    spl = RectBivariateSpline(gz, gx, table, kx=3, ky=3, s=0)

    def depth(x, z):
        x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
        return spl.ev(np.clip(z, gz[0], gz[-1]), np.clip(x, gx[0], gx[-1])).reshape(x.shape)

    return (cx, cz), radius, depth


def build_visor(center, radius, depth, segs=144, rings=15):
    cx, cz = center
    th = np.linspace(-math.pi, math.pi, segs, endpoint=False)
    R = radius(th)
    fr = list(np.sin(np.linspace(0, math.pi / 2, rings + 1))[1:])
    ring = [(f, 0.0) for f in fr] + [('ext1', 0.0015), ('ext2', 0.005)]
    verts = [(cx, float(depth(cx, cz)), cz)]
    xz = []
    for f, push in ring:
        if f == 'ext1':
            rr = R + 0.003
        elif f == 'ext2':
            rr = R + 0.007
        else:
            rr = R * f
        x = cx + rr * np.cos(th)
        z = cz + rr * np.sin(th)
        y = depth(x, z) + push
        verts += list(zip(x, y, z))
    v = np.array(verts)
    faces = []
    for k in range(segs):
        faces.append((0, 1 + k, 1 + (k + 1) % segs))
    for r in range(len(ring) - 1):
        a, b = 1 + r * segs, 1 + (r + 1) * segs
        for k in range(segs):
            k2 = (k + 1) % segs
            faces.append((a + k, b + k, b + k2))
            faces.append((a + k, b + k2, a + k2))
    f = np.array(faces)
    _, n, _ = face_data(v, f)
    if n[:, 1].mean() > 0:
        f = f[:, ::-1]
    xmin, xmax = cx - R.max() * 0 - np.abs(R * np.cos(th)).max(), cx + np.abs(R * np.cos(th)).max()
    zmin, zmax = cz + (R * np.sin(th)).min(), cz + (R * np.sin(th)).max()
    uv = np.stack([(v[:, 0] - xmin) / (xmax - xmin), (v[:, 2] - zmin) / (zmax - zmin)], 1)
    return v, f, np.clip(uv, 0, 1)


def cut_opening(v, f, lab, head, center, radius, depth):
    """remove head surface inside the visor outline with a smooth cut (level set clipping)"""
    cx, cz = center
    dx, dz = v[:, 0] - cx, v[:, 2] - cz
    rr = np.hypot(dx, dz)
    s = rr - radius(np.arctan2(dz, dx))
    nearsurf = (np.abs(v[:, 1] - depth(np.clip(v[:, 0], -0.3, 0.3), v[:, 2])) < 0.03) & (v[:, 1] < -0.02)
    s = np.where(nearsurf, s, np.maximum(s, 1.0))
    s[np.abs(s) < 1e-5] = 1e-5
    verts = list(v)
    cache = {}

    def cross(a, b):
        key = (a, b) if a < b else (b, a)
        if key not in cache:
            a_, b_ = key
            t = s[a_] / (s[a_] - s[b_])
            if not (nearsurf[a_] and nearsurf[b_]):
                t = 0.5
            cache[key] = len(verts)
            verts.append(v[a_] + (v[b_] - v[a_]) * t)
        return cache[key]

    inside = (s < 0)[f]
    cnt = inside.sum(1)
    out_f, out_l = list(f[cnt == 0]), list(lab[cnt == 0])
    for i in np.nonzero((cnt > 0) & (cnt < 3))[0]:
        tri = f[i]
        poly = []
        for k in range(3):
            a, b = int(tri[k]), int(tri[(k + 1) % 3])
            if s[a] >= 0:
                poly.append(a)
            if (s[a] >= 0) != (s[b] >= 0):
                poly.append(cross(a, b))
        for k in range(1, len(poly) - 1):
            out_f.append((poly[0], poly[k], poly[k + 1]))
            out_l.append(lab[i])
    return np.array(verts), np.array(out_f), np.array(out_l)


# ---------------------------------------------------------------- joints and caps
def boundary_between(f, lab):
    fa, fb, e = adjacency(f)
    m = lab[fa] != lab[fb]
    return fa[m], fb[m], e[m]


def smooth_borders(v, f, lab, iters=3):
    _, _, e = boundary_between(f, lab)
    nb = {}
    for a, b in e:
        nb.setdefault(int(a), []).append(int(b))
        nb.setdefault(int(b), []).append(int(a))
    for _ in range(iters):
        new = {k: v[k] * 0.5 + v[n].mean(0) * 0.5 for k, n in nb.items() if len(n) == 2}
        for k, p in new.items():
            v[k] = p
    return v


def loops_of(faces, wanted):
    """directed boundary chains of a part, restricted to the undirected edges in `wanted`"""
    nxt = {}
    for t in faces:
        for k in range(3):
            a, b = int(t[k]), int(t[(k + 1) % 3])
            if (min(a, b), max(a, b)) in wanted:
                nxt.setdefault(a, []).append(b)
    loops = []
    while nxt:
        start = next(iter(nxt))
        path = [start]
        cur = start
        while cur in nxt:
            to = nxt[cur].pop()
            if not nxt[cur]:
                del nxt[cur]
            if to == start:
                break
            if to in path:  # pinched loop: split it
                i = path.index(to)
                loops.append(path[i:])
                path = path[:i]
            path.append(to)
            cur = to
        loops.append(path)
    return [l for l in loops if len(l) >= 3]


def cap_loop(pts, depth_factor):
    """fill one hole with a shallow dish; returns vertices and faces (indices into them)"""
    n = len(pts)
    c = pts.mean(0)
    q = np.roll(pts, -1, 0)
    normal = np.cross(pts - c, q - c).sum(0)
    normal /= max(np.linalg.norm(normal), 1e-20)  # points like the shell's surface winding
    outward = -(-normal)  # cap faces run the loop backwards, so they face this way reversed
    outward = -normal
    rad = np.linalg.norm(pts - c, axis=1).mean()
    dish = -outward * rad * depth_factor
    mid = c + (pts - c) * 0.6 + dish * 0.75
    tip = c + dish
    verts = np.concatenate([pts, mid, tip[None]])
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((j, i, n + i))
        faces.append((j, n + i, n + j))
        faces.append((n + j, n + i, 2 * n))
    return verts, faces


def icosphere(center, r, sub=3):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    v = [np.array(p, float) / np.linalg.norm(p) for p in v]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
         (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11),
         (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    for _ in range(sub - 1):
        mid, nf = {}, []

        def m(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                p = v[a] + v[b]
                mid[k] = len(v)
                v.append(p / np.linalg.norm(p))
            return mid[k]

        for a, b, c in f:
            ab, bc, ca = m(a, b), m(b, c), m(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = nf
    return np.array(v) * r + center, f


# joints that get a rubber ball, with the largest radius allowed
BALLS = {
    'white': {'head': 0.075, 'antenna2': 0.0075, 'antenna1': 0.010, 'upper_arm': 0.040, 'forearm': 0.036,
              'hand': 0.034},
    'red': {'head': 0.075, 'antenna1': 0.011, 'torso': 0.085, 'upper_arm': 0.036, 'forearm': 0.036,
            'hand': 0.034, 'thigh': 0.045, 'shin': 0.040, 'foot': 0.032, 'shoulder': 0.040},
}


def geom(name):
    from scipy.spatial import cKDTree
    from PIL import Image
    d = np.load(os.path.join(WORK, f'{name}-low.npz'))
    v, f = d['v'].astype(np.float64), d['f']
    h = np.load(os.path.join(WORK, f'{name}-high.npz'))
    hv, hf, huv = h['v'].astype(np.float64), h['f'], h['uv']
    tex = np.asarray(Image.open(os.path.join(WORK, f'{name}-srccolor.png')).convert('RGB'), np.float32) / 255
    hc, hn, _ = face_data(hv, hf)
    t = huv.mean(1)
    TH, TW = tex.shape[:2]
    hcol = tex[np.clip(((1 - t[:, 1]) * TH).astype(int), 0, TH - 1), np.clip((t[:, 0] * TW).astype(int), 0, TW - 1)]
    tree = cKDTree(hc)
    _, i = tree.query(v[f].mean(1), k=5)
    col = np.median(hcol[i], axis=1)

    names = WHITE if name == 'white' else RED
    s = Seg(v, f, col, names)
    (seg_white if name == 'white' else seg_red)(s)
    lab = s.lab.copy()

    # small stray islands join the neighbour they touch most
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    for _ in range(3):
        fa, fb, _e = adjacency(f)
        same = lab[fa] == lab[fb]
        nc, comp = connected_components(coo_matrix((np.ones(same.sum()), (fa[same], fb[same])), shape=(len(f),) * 2),
                                        directed=False)
        size = np.bincount(comp)
        largest = {}
        for c in range(nc):
            p = lab[np.argmax(comp == c)] if size[c] > 40 else None
            if p is not None and size[c] > size[largest.get(p, c)] - 1:
                largest[p] = c
        for c in np.nonzero(size < 60)[0]:
            inside = comp == c
            touch = np.concatenate([lab[fb[inside[fa] & ~inside[fb]]], lab[fa[inside[fb] & ~inside[fa]]]])
            if len(touch):
                lab[inside] = np.bincount(touch).argmax()

    center, radius, depth = visor_model(name, hc, hn, hcol)
    v = smooth_borders(v, f, lab)
    head = names.index('head')
    v, f, lab = cut_opening(v, f, lab, head, center, radius, depth)

    pivots = joint_pivots(name, names, v, f, lab)
    hvtree = cKDTree(hv)

    # assemble: every part gets its own vertex copies
    out_v, out_f, out_part, out_kind, out_uv = [], [], [], [], []
    nv = 0

    def add(verts, faces, part, kind, uv=None):
        nonlocal nv
        faces = np.asarray(faces)
        out_v.append(verts)
        out_f.append(faces + nv)
        out_part.append(np.full(len(faces), part))
        out_kind.append(np.full(len(faces), kind))
        out_uv.append(uv if uv is not None else np.zeros((len(verts), 2)))
        nv += len(verts)

    fa, fb, e = boundary_between(f, lab)
    for p, pn in enumerate(names):
        faces = f[lab == p]
        used = np.unique(faces)
        remap = np.full(len(v), -1)
        remap[used] = np.arange(len(used))
        add(v[used], remap[faces], p, 0)
    for p, pn in enumerate(names):
        mine = (lab[fa] == p) | (lab[fb] == p)
        wanted = {(int(min(a, b)), int(max(a, b))) for a, b in e[mine]}
        if not wanted:
            continue
        for loop in loops_of(f[lab == p], wanted):
            pts = v[loop]
            c = pts.mean(0)
            child_side = PARENTS[name].get(pn) is not None and is_parent_side(name, pn, pts, pivots, v, f, lab, p)
            cv, cf = cap_loop(pts, 0.08 if child_side else 0.30)
            add(cv, cf, p, 1)
    for pn, piv in pivots.items():
        key = pn if pn in BALLS[name] else pn.rsplit('_', 1)[0]
        if key not in BALLS[name]:
            continue
        dist, _ = hvtree.query(piv)
        r = min(BALLS[name][key], max(dist * 0.93, 0.004))
        bv, bf = icosphere(piv, r, 3 if r > 0.02 else 2)
        part = names.index(PARENTS[name][pn] if key in ('torso',) else pn)
        add(bv, bf, part, 1)
        print('ball %-12s r=%.4f (surface %.4f)' % (pn, r, dist))

    vv, vf, vuv = build_visor(center, radius, depth)
    add(vv, vf, head, 2, vuv)

    V = np.concatenate(out_v)
    F = np.concatenate(out_f)
    P_ = np.concatenate(out_part)
    blend_w = np.zeros(len(V))
    blend_p = np.full(len(V), -1)
    if name == 'red':  # the black waist segments are rubber: twist is shared across the cut
        a, b = names.index('torso'), names.index('pelvis')
        m = ((lab[fa] == a) & (lab[fb] == b)) | ((lab[fa] == b) & (lab[fb] == a))
        seam = cKDTree(v[np.unique(e[m])])
        vpart = np.full(len(V), -1)
        vpart[F.ravel()] = np.repeat(P_, 3)
        _, near = tree.query(V, k=5)
        black = np.median(hcol[near], axis=1).max(1) < 0.24
        d_, _ = seam.query(V)
        for own, other in ((a, b), (b, a)):
            sel = (vpart == own) & black & (d_ < 0.028)
            blend_w[sel] = 0.5 * (1 - d_[sel] / 0.028)
            blend_p[sel] = other
        print('waist blend vertices', int((blend_w > 0).sum()))
    for p, pn in enumerate(names):
        print('part %-12s tris %d' % (pn, (np.concatenate(out_part) == p).sum()))
    print('TOTAL tris', len(F), 'verts', len(V))
    np.savez(os.path.join(WORK, f'{name}-geom.npz'), v=V, f=F, part=P_, blend_w=blend_w, blend_p=blend_p,
             kind=np.concatenate(out_kind), uv=np.concatenate(out_uv),
             pivot_names=np.array(list(pivots)), pivots=np.array([pivots[k] for k in pivots]))
    colf = col[:len(s.lab)]
    dark = colf[colf.max(1) < 0.25]
    json.dump({'rubber': np.median(dark, 0).tolist(), 'visor_center': center,
               'visor_half': [float(radius(0.0)), float(radius(math.pi / 2))]},
              open(os.path.join(WORK, f'{name}-geom.json'), 'w'))


def is_parent_side(name, pn, pts, pivots, v, f, lab, p):
    """True when this loop of part `pn` faces its parent (pn is the child there)"""
    piv = pivots.get(pn)
    return piv is not None and np.linalg.norm(pts.mean(0) - piv) < 0.04


def joint_pivots(name, names, v, f, lab):
    fa, fb, e = boundary_between(f, lab)
    par = PARENTS[name]
    out = {}
    for pn in names:
        parent = par[pn]
        if parent is None or parent not in names:
            continue
        a, b = names.index(pn), names.index(parent)
        m = ((lab[fa] == a) & (lab[fb] == b)) | ((lab[fa] == b) & (lab[fb] == a))
        if not m.any():
            continue
        mid = v[e[m]].mean(1)
        ln = np.linalg.norm(v[e[m][:, 0]] - v[e[m][:, 1]], axis=1)
        lo, hi = mid.min(0), mid.max(0)
        c = (mid * ln[:, None]).sum(0) / ln.sum()
        out[pn] = (c + (lo + hi) / 2) / 2
        print('boundary %-12s c=%s span=%s' % (pn, np.round(out[pn], 4), np.round(hi - lo, 3)))
    # joints whose centre is not the middle of one cut
    if name == 'white':
        for s, sg in (('l', 1), ('r', -1)):
            out[f'upper_arm_{s}'] = np.array([sg * 0.170, 0.004, -0.262])
    else:
        for s, sg in (('l', 1), ('r', -1)):
            out[f'shoulder_{s}'] = np.array([sg * 0.172, out[f'shoulder_{s}'][1], 0.022])
            out[f'upper_arm_{s}'] = np.array([sg * 0.222, out[f'upper_arm_{s}'][1], 0.006])
            out[f'thigh_{s}'] = np.array([sg * 0.098, 0.0, -0.185])
    # mirror symmetry
    for k in list(out):
        if k.endswith('_l'):
            r = k[:-2] + '_r'
            a, b = out[k], out[r]
            m = (a * [1, 1, 1] + b * [-1, 1, 1]) / 2
            out[k], out[r] = m, m * [-1, 1, 1]
        elif not k.endswith('_r'):
            out[k] = out[k] * [0, 1, 1]
    return out


# =========================================================================== Blender side
def reset_cycles(bpy):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.preferences.addon_enable(module='cycles')
    except Exception:
        pass
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'ONEAPI'
    p.get_devices()
    for dev in p.devices:
        dev.use = dev.type == 'ONEAPI'
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'GPU'
    s.cycles.samples = 8


def load_high(bpy, name):
    from mathutils import Matrix
    bpy.ops.import_scene.gltf(filepath=SRC[name])
    o = [x for x in bpy.context.scene.objects if x.type == 'MESH'][0]
    o.data.transform(Matrix.Rotation(-math.pi / 2, 4, 'Z') @ o.matrix_world)
    o.parent = None
    o.matrix_world = Matrix()
    o.name = 'high'
    return o


def mesh_arrays(o):
    m = o.data
    v = np.empty(len(m.vertices) * 3, np.float32)
    m.vertices.foreach_get('co', v)
    f = np.empty(len(m.loops), np.int32)
    m.loops.foreach_get('vertex_index', f)
    return v.reshape(-1, 3), f.reshape(-1, 3)


def prep(bpy, bmesh, name):
    """high dump for the geometry step plus the decimated base mesh"""
    high = load_high(bpy, name)
    images = {i.name.split('_')[0]: i for i in bpy.data.images if i.size[0]}
    col = images['Color']
    col.filepath_raw = os.path.join(WORK, f'{name}-srccolor.png')
    col.file_format = 'PNG'
    col.save()
    v, f = mesh_arrays(high)
    uv = np.empty(len(high.data.loops) * 2, np.float32)
    high.data.uv_layers[0].data.foreach_get('uv', uv)
    np.savez(os.path.join(WORK, f'{name}-high.npz'), v=v, f=f, uv=uv.reshape(-1, 3, 2))

    low = high.copy()
    low.data = high.data.copy()
    bpy.context.scene.collection.objects.link(low)
    bm = bmesh.new()
    bm.from_mesh(low.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
    bm.to_mesh(low.data)
    bm.free()
    bpy.ops.object.select_all(action='DESELECT')
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    md = low.modifiers.new('d', 'DECIMATE')
    md.ratio = LOW_TRIS[name] / len(low.data.polygons)
    md.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='d')
    v, f = mesh_arrays(low)
    np.savez(os.path.join(WORK, f'{name}-low.npz'), v=v, f=f)


def make_object(bpy, name, v, f, uv=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], f.tolist())
    if uv is not None:
        layer = me.uv_layers.new(name='UVMap')
        flat = np.empty((len(me.loops), 2), np.float32)
        li = np.empty(len(me.loops), np.int32)
        me.loops.foreach_get('vertex_index', li)
        flat[:] = uv[li]
        layer.data.foreach_set('uv', flat.ravel())
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def shade_smooth(bpy, bmesh, o, sharp_deg):
    for p in o.data.polygons:
        p.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(o.data)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(sharp_deg):
            e.smooth = False
    bm.to_mesh(o.data)
    bm.free()


def subset(v, f, mask):
    faces = f[mask]
    used = np.unique(faces)
    remap = np.full(len(v), -1)
    remap[used] = np.arange(len(used))
    return v[used], remap[faces], used


def select_only(bpy, objs, active):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def unwrap(bpy, o, part_of_face, names):
    me = o.data
    me.uv_layers.new(name='UVMap')
    select_only(bpy, [o], o)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0028, margin_method='FRACTION')
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers[0].data.foreach_get('uv', uv)
    uv *= 0.975  # the strip above and right stays free for the rubber patch
    me.uv_layers[0].data.foreach_set('uv', uv)


def emission_material(bpy, name, image=None, position=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputMaterial')
    em = t.nodes.new('ShaderNodeEmission')
    t.links.new(em.outputs[0], out.inputs[0])
    if image is not None:
        tx = t.nodes.new('ShaderNodeTexImage')
        tx.image = image
        t.links.new(tx.outputs[0], em.inputs[0])
    if position:
        g = t.nodes.new('ShaderNodeNewGeometry')
        t.links.new(g.outputs['Position'], em.inputs[0])
    return m


def bake(bpy, low, high, kind, image, extrusion, to_active=True):
    mat = low.data.materials[0]
    nodes = mat.node_tree.nodes
    tx = nodes.get('bake') or nodes.new('ShaderNodeTexImage')
    tx.name = 'bake'
    tx.image = image
    nodes.active = tx
    select_only(bpy, [high, low] if to_active else [low], low)
    s = bpy.context.scene
    s.render.bake.margin = max(8, image.size[0] // 160)
    s.render.bake.margin_type = 'EXTEND'
    s.render.bake.use_selected_to_active = to_active
    s.render.bake.cage_extrusion = extrusion
    s.render.bake.max_ray_distance = extrusion * 5
    s.render.bake.use_clear = True
    kw = dict(type=kind)
    if kind == 'NORMAL':
        kw.update(normal_space='TANGENT')
    bpy.ops.object.bake(**kw)
    w = image.size[0]
    a = np.empty(w * w * 4, np.float32)
    image.pixels.foreach_get(a)
    a = a.reshape(w, w, 4)
    if w == TEX:
        return a.copy()
    k = w // TEX  # box filter down: anti-aliases every edge the rays found
    return a.reshape(TEX, k, TEX, k, 4).mean((1, 3)).astype(np.float32)


def box3(a, r):
    """box blur"""
    for ax in (0, 1):
        c = np.cumsum(np.concatenate([np.repeat(a.take([0], ax), r + 1, ax), a, np.repeat(a.take([-1], ax), r, ax)], ax),
                      axis=ax, dtype=np.float64)
        n = a.shape[ax]
        a = ((c.take(range(2 * r + 1, n + 2 * r + 1), ax) - c.take(range(0, n), ax)) / (2 * r + 1)).astype(np.float32)
    return a


def lamp_textures(name, color, normal, orm, pos):
    """flat lamp colours without painted light, and the emissive map"""
    R, G, B = color[..., 0], color[..., 1], color[..., 2]
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    ax = np.abs(x)
    emis = np.zeros_like(color)
    emis[..., 3] = 1
    if name == 'white':
        score = np.clip((np.minimum(G, B) - R - 0.12) / 0.25, 0, 1) * np.clip((B - 0.45) / 0.25, 0, 1)
        regions = {
            'ears': (ax > 0.22) & (z > -0.12) & (z < 0.17),
            'chest': (ax < 0.09) & (y < -0.05) & (z < -0.19),
            'back': (ax < 0.09) & (y > 0.05) & (z < -0.19),
            'antenna': z > 0.412,
        }
        forced = {'antenna': z > 0.425}
    else:
        score = np.clip((R - 0.60) / 0.12, 0, 1) * np.clip((G - 0.15) / 0.09, 0, 1)
        regions = {
            'ears': (ax > 0.13) & (z > 0.13) & (z < 0.29) & (np.abs(y) < 0.09),
            'chest': (ax < 0.07) & (y < -0.05) & (np.abs(z) < 0.07),
            'back': (ax < 0.07) & (y > 0.05) & (z > -0.02) & (z < 0.09),
            'antenna': z > 0.43,
            'shoulder': (ax > 0.17) & (z > 0.0) & (z < 0.14),
            'forearm': (ax > 0.215) & (z > -0.215) & (z < -0.055),
            'foot': (ax < 0.21) & (z < -0.425),
        }
        forced = {'antenna': z > 0.448, 'chest': (ax < 0.030) & (y < -0.05) & (z > -0.040) & (z < 0.001)}
    if name == 'red':
        # the source painted a salmon glow on armour hidden behind the hands; armour there is plain red
        lamp_area = np.zeros(score.shape, bool)
        for reg in regions.values():
            lamp_area |= reg
        slit = (y < -0.085) & (z > -0.21) & (z < -0.12)  # the small slit on the thigh front is intended
        plain = (R > 0.3) & (G < 0.1) & (B < 0.12) & (z < -0.1) & (z > -0.3)
        armour = np.median(color[..., :3][plain], axis=0)
        w = np.clip((G - 0.11) / 0.06, 0, 1) * np.clip((R - 0.38) / 0.1, 0, 1)
        w = np.where(lamp_area | slit, 0, w).astype(np.float32)[..., None]
        color[..., :3] = color[..., :3] * (1 - w) + armour * w
        print('armour colour', np.round(armour * 255).astype(int), 'texels cleaned', int((w > 0.5).sum()))
    score = box3(score.astype(np.float32), 2)
    score = np.clip((score - 0.2) / 0.6, 0, 1)
    total = np.zeros(score.shape, np.float32)
    for key, reg in regions.items():
        a = np.where(reg, score, 0).astype(np.float32)
        if key in forced:
            a = np.where(forced[key] & reg, 1.0, a).astype(np.float32)
        core = a > 0.9
        if core.sum() < 30:
            print('lamp', key, 'NOT FOUND')
            continue
        med = np.median(color[..., :3][core], axis=0)
        print('lamp %-9s texels %6d colour %s' % (key, core.sum(), np.round(med * 255).astype(int)))
        m = a[..., None]
        color[..., :3] = color[..., :3] * (1 - m) + med * m
        emis[..., :3] = emis[..., :3] * (1 - m) + med * m
        if key in forced:  # no dent or painted highlight inside the lamp
            fm = (forced[key] & reg)[..., None]
            if key == 'chest':
                normal[..., :3] = np.where(fm, np.array([0.5, 0.5, 1.0], np.float32), normal[..., :3])
                orm[..., :3] = np.where(fm, np.median(orm[..., :3][core], axis=0), orm[..., :3])
        total = np.maximum(total, a)
    return color, normal, orm, emis


def save_png(bpy, arr, path, srgb):
    img = bpy.data.images.new(os.path.basename(path), TEX, TEX, alpha=False)
    img.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    out = bpy.data.images.load(path)
    out.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    return out


def srgb_to_lin(c):
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def final_material(bpy, images):
    m = bpy.data.materials.new('robot')
    m.use_nodes = True
    t = m.node_tree
    bsdf = t.nodes['Principled BSDF']

    def tex(key):
        n = t.nodes.new('ShaderNodeTexImage')
        n.image = images[key]
        return n

    t.links.new(tex('color').outputs[0], bsdf.inputs['Base Color'])
    sep = t.nodes.new('ShaderNodeSeparateColor')
    t.links.new(tex('orm').outputs[0], sep.inputs[0])
    t.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    t.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
    nm = t.nodes.new('ShaderNodeNormalMap')
    t.links.new(tex('normal').outputs[0], nm.inputs['Color'])
    t.links.new(nm.outputs[0], bsdf.inputs['Normal'])
    t.links.new(tex('emissive').outputs[0], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 0.45
    return m


# ---------------------------------------------------------------- skeleton
def bone_table(name, piv, v, part, names, f):
    """head, tail and the direction local +Z must face, in Blender coordinates"""
    from mathutils import Vector
    P = {k: Vector(p) for k, p in piv.items()}
    FRONT, UP, BACK = Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((0, 1, 0))

    def part_points(pn):
        return v[np.unique(f[part == names.index(pn)])]

    T = {}
    T['root'] = (Vector((0, 0, 0)), Vector((0, 0, 0.1)), FRONT)
    if name == 'red':
        waist = P['torso']
        T['pelvis'] = (Vector((0, 0, -0.19)), Vector((0, waist.y, waist.z)), FRONT)
        T['torso'] = (waist, P['head'], FRONT)
    else:
        T['torso'] = (Vector((0, 0.0, -0.34)), P['head'], FRONT)
    T['head'] = (P['head'], P['head'] + Vector((0, 0, 0.2)), FRONT)
    top = float(part_points('antenna2' if name == 'white' else 'antenna1')[:, 2].max())
    if name == 'white':
        T['antenna1'] = (P['antenna1'], P['antenna2'], FRONT)
        tip = part_points('antenna2')
        tip = tip[tip[:, 2] > top - 0.03].mean(0)
        T['antenna2'] = (P['antenna2'], Vector((0, float(tip[1]), float(tip[2]))), FRONT)
    else:
        T['antenna1'] = (P['antenna1'], Vector((0, P['antenna1'].y, top - 0.02)), FRONT)
    for s, sg in (('l', 1), ('r', -1)):
        sh, el, wr = P[f'upper_arm_{s}'], P[f'forearm_{s}'], P[f'hand_{s}']
        if name == 'red':
            T[f'shoulder_{s}'] = (P[f'shoulder_{s}'], sh, FRONT)
        T[f'upper_arm_{s}'] = (sh, el, FRONT)
        T[f'forearm_{s}'] = (el, wr, FRONT)
        d = (wr - el).normalized()  # the fist continues the forearm; identical (mirrored) on both sides
        T[f'hand_{s}'] = (wr, wr + d * 0.07, FRONT)
        if name == 'red':
            hip, kn, an = P[f'thigh_{s}'], P[f'shin_{s}'], P[f'foot_{s}']
            T[f'thigh_{s}'] = (hip, kn, FRONT)
            T[f'shin_{s}'] = (kn, an, BACK)
            fp = part_points(f'foot_{s}')
            lo, hi = fp.min(0), fp.max(0)
            toe = Vector((an.x, float(lo[1]) * 0.8, float(lo[2]) + 0.02))
            T[f'foot_{s}'] = (an, toe, UP)
    return T


def build_rig(bpy, name, table):
    arm = bpy.data.armatures.new('rig')
    ob = bpy.data.objects.new(f'robot_{name}', arm)
    bpy.context.scene.collection.objects.link(ob)
    select_only(bpy, [ob], ob)
    bpy.ops.object.mode_set(mode='EDIT')
    par = PARENTS[name]
    order = list(par)
    for bn in order:
        head, tail, z = table[bn]
        eb = arm.edit_bones.new(bn)
        eb.head, eb.tail = head, tail
        eb.align_roll(z)
        if par[bn]:
            eb.parent = arm.edit_bones[par[bn]]
        eb.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def add_empty(bpy, rig, bone, name, pos, direction):
    """empty whose glTF local +Z points along `direction`"""
    from mathutils import Vector, Matrix
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    d = Vector(direction).normalized()
    # glTF export maps the Blender object axes (x, y, z) to glTF (x, z, -y): glTF +Z is Blender -Y
    q = d.to_track_quat('-Y', 'Z')
    e.parent = rig
    e.parent_type = 'BONE'
    e.parent_bone = bone
    bpy.context.view_layer.update()
    e.matrix_world = Matrix.LocRotScale(Vector(pos), q, None)
    e.empty_display_size = 0.02
    return e


def build(name):
    import bpy
    import bmesh
    from mathutils import Vector
    os.makedirs(WORK, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    reset_cycles(bpy)
    prep(bpy, bmesh, name)
    env = dict(os.environ)
    env.pop('PYTHONHOME', None)
    env.pop('PYTHONPATH', None)
    subprocess.run(['py', '-3.13', os.path.abspath(__file__), 'geom', name], check=True, env=env)

    reset_cycles(bpy)
    g = np.load(os.path.join(WORK, f'{name}-geom.npz'))
    info = json.load(open(os.path.join(WORK, f'{name}-geom.json')))
    v, f, part, kind, uv = g['v'], g['f'], g['part'], g['kind'], g['uv']
    piv = {str(k): p for k, p in zip(g['pivot_names'], g['pivots'])}
    names = WHITE if name == 'white' else RED

    high = load_high(bpy, name)
    images = {i.name.split('_')[0]: i for i in bpy.data.images if i.size[0]}
    orig_mat = high.data.materials[0]

    sv, sf, used = subset(v, f, kind == 0)
    shell = make_object(bpy, 'shell', sv, sf)
    shade_smooth(bpy, bmesh, shell, 62)
    unwrap(bpy, shell, part[kind == 0], names)
    shell.data.materials.append(emission_material(bpy, 'bakelow'))

    def new_image(label, size=TEX * 2):
        i = bpy.data.images.new(label, size, size, alpha=True, float_buffer=True)
        i.colorspace_settings.name = 'Non-Color'
        return i

    # normal first: it needs the original material
    ext = 0.0018
    normal = bake(bpy, shell, high, 'NORMAL', new_image('n'), ext)
    n_ = normal[..., :3] * 2 - 1
    n_ /= np.maximum(np.linalg.norm(n_, axis=-1, keepdims=True), 1e-6)
    normal[..., :3] = n_ * 0.5 + 0.5
    high.data.materials[0] = emission_material(bpy, 'ecol', images['Color'])
    color_lin = bake(bpy, shell, high, 'EMIT', new_image('c'), ext)
    high.data.materials[0] = emission_material(bpy, 'eorm', images['ORM'])
    orm = bake(bpy, shell, high, 'EMIT', new_image('o'), ext)
    shell.data.materials[0] = emission_material(bpy, 'epos', position=True)
    pos = bake(bpy, shell, high, 'EMIT', new_image('p', TEX), ext, to_active=False)

    # the colour bake is linear light; store it in sRGB
    color = color_lin.copy()
    c = np.clip(color_lin[..., :3], 0, 1)
    color[..., :3] = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
    color, normal, orm, emis = lamp_textures(name, color, normal, orm, pos)

    # rubber patch for caps and joint balls (top right corner, outside every island)
    rubber = np.array(info['rubber'], np.float32)
    k = int(TEX * 0.981)
    color[k:, k:, :3] = rubber
    normal[k:, k:, :3] = (0.5, 0.5, 1.0)
    orm[k:, k:, :3] = (1.0, 0.42, 0.0)
    emis[k:, k:, :3] = 0
    for a in (color, normal, orm, emis):
        a[..., 3] = 1
    paths = {key: os.path.join(WORK, f'{name}-{key}.png') for key in ('color', 'normal', 'orm', 'emissive')}
    final = {'color': save_png(bpy, color, paths['color'], True),
             'normal': save_png(bpy, normal, paths['normal'], False),
             'orm': save_png(bpy, orm, paths['orm'], False),
             'emissive': save_png(bpy, emis, paths['emissive'], True)}
    for a in ('color', 'emissive'):
        final[a].name = f'{name}_{a}'
    for a in ('normal', 'orm'):
        final[a].name = f'{name}_{a}'

    suv = np.empty(len(shell.data.loops) * 2, np.float32)
    shell.data.uv_layers[0].data.foreach_get('uv', suv)
    bpy.data.objects.remove(high)

    # caps and balls, mapped into the rubber patch
    cv, cf, _ = subset(v, f, kind == 1)
    a = np.arange(len(cv))
    cuv = np.stack([0.987 + 0.008 * ((cv[:, 0] * 37 + cv[:, 2] * 11) % 1),
                    0.987 + 0.008 * ((cv[:, 1] * 41 + cv[:, 2] * 7) % 1)], 1)
    caps = make_object(bpy, 'caps', cv, cf, uv=cuv)
    shade_smooth(bpy, bmesh, caps, 50)

    mat = final_material(bpy, final)
    for o in (shell, caps):
        o.data.materials.clear()
        o.data.materials.append(mat)

    # weights: every part is rigid on its bone
    def assign(o, vertex_part, mask):
        _, _, used_ = subset(v, f, mask)
        for i, pn in enumerate(names):
            idx = np.nonzero(vertex_part == i)[0]
            if len(idx):
                o.vertex_groups.new(name=pn).add(idx.tolist(), 1.0, 'REPLACE')
        for k in np.nonzero(g['blend_w'][used_] > 0)[0]:
            w = float(g['blend_w'][used_][k])
            partner = names[int(g['blend_p'][used_][k])]
            o.vertex_groups[names[vertex_part[k]]].add([int(k)], 1.0 - w, 'REPLACE')
            group = o.vertex_groups.get(partner) or o.vertex_groups.new(name=partner)
            group.add([int(k)], w, 'REPLACE')

    def vertex_parts(mask):
        sub_v, sub_f, _ = subset(v, f, mask)
        vp = np.zeros(len(sub_v), int)
        vp[sub_f.ravel()] = np.repeat(part[mask], 3)
        return vp

    assign(shell, vertex_parts(kind == 0), kind == 0)
    assign(caps, vertex_parts(kind == 1), kind == 1)
    select_only(bpy, [shell, caps], shell)
    bpy.ops.object.join()
    shell.name = 'body'
    shell.data.name = 'body'

    vv, vf, vused = subset(v, f, kind == 2)
    # three.js reads glTF UVs directly; the exporter writes 1 - v, so store 1 - v to keep "v up" in the file
    vuv = uv[vused].copy()
    vuv[:, 1] = 1 - vuv[:, 1]
    visor = make_object(bpy, 'visor', vv, vf, uv=vuv)
    shade_smooth(bpy, bmesh, visor, 80)
    vm = bpy.data.materials.new('visor')
    vm.use_nodes = True
    b = vm.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.0055, 0.0065, 0.0085, 1)
    b.inputs['Roughness'].default_value = 0.07
    b.inputs['Metallic'].default_value = 0.0
    visor.data.materials.append(vm)
    visor.vertex_groups.new(name='head').add(list(range(len(vv))), 1.0, 'REPLACE')

    table = bone_table(name, piv, v, part, names, f)
    rig = build_rig(bpy, name, table)
    for o in (shell, visor):
        o.parent = rig
        o.modifiers.new('rig', 'ARMATURE').object = rig

    # ---------------- empties
    def surface(part_name, origin, direction):
        pts = v[np.unique(f[(part == names.index(part_name)) & (kind == 0)])]
        o_, d = np.array(origin), np.array(direction)
        rel = pts - o_
        t = rel @ d
        lateral = np.linalg.norm(rel - t[:, None] * d, axis=1)
        sel = (lateral < 0.02) & (t > 0)
        return o_ + d * (float(t[sel].max()) if sel.any() else 0.03)

    for s in 'lr':
        head, tail, _ = table[f'hand_{s}']
        d = (tail - head).normalized()
        def middle(side):
            pts = v[np.unique(f[(part == names.index(f'hand_{side}')) & (kind == 0)])]
            return (pts.min(0) + pts.max(0)) / 2

        mirrored = (middle('l') + middle('r') * [-1, 1, 1]) / 2
        centre = mirrored if s == 'l' else mirrored * [-1, 1, 1]
        add_empty(bpy, rig, f'hand_{s}', f'muzzle_{s}', centre.tolist(), d)
    front = np.array([0, -1.0, 0])
    cz = -0.262 if name == 'white' else -0.002
    zc = cz
    if name == 'white':
        pts = v[np.unique(f[(part == names.index('torso')) & (kind == 0)])]
        sel = (np.abs(pts[:, 0]) < 0.012) & (pts[:, 1] < 0)
        m = sel & (pts[:, 2] < -0.23) & (pts[:, 2] > -0.36)
        zc = -0.291
    pos_c = surface('torso', (0, 0, zc), front)
    add_empty(bpy, rig, 'torso', 'chest_lamp', pos_c.tolist(), front)
    if name == 'white':
        low = float(v[np.unique(f[part == names.index('torso')]), 2].min())
        add_empty(bpy, rig, 'torso', 'jet_c', (0, 0.0, low - 0.004), (0, 0, -1))
    else:
        for s in 'lr':
            pts = v[np.unique(f[(part == names.index(f'foot_{s}')) & (kind == 0)])]
            sole = pts[pts[:, 2] < pts[:, 2].min() + 0.006]
            c_ = (sole.min(0) + sole.max(0)) / 2
            add_empty(bpy, rig, f'foot_{s}', f'jet_{s}', (float(c_[0]), float(c_[1]), float(pts[:, 2].min()) - 0.004),
                      (0, 0, -1))

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, f'{name}.blend'))
    out = os.path.join(OUT, f'robot-{name}.glb')
    select_only(bpy, list(bpy.context.scene.objects), rig)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', export_yup=True, export_apply=False,
        export_image_format='WEBP', export_image_quality=95,
        export_tangents=False, export_skins=True, export_animations=False, export_morph=False,
        export_cameras=False, export_lights=False, export_extras=False, export_def_bones=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=13, export_draco_generic_quantization=12)
    print('EXPORTED', out, os.path.getsize(out))


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == 'geom':
        geom(sys.argv[2])
    else:
        args = sys.argv[sys.argv.index('--') + 1:]
        if len(args) > 1:
            OUT = os.path.abspath(args[1])
        build(args[0])
