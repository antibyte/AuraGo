"""Vegetation models of the island: branch skeletons, bent leaf strips, three levels per variant, one GLB per kind.
blender -b -P plants.py -- <out dir> [kind,kind]   (atlas.json of plant_atlas.py must be in <out dir>).

Vertex contract with ui/js/desktop/apps/sysworld-plants.js (metres, y up, origin at the foot, curtains at the top):
POSITION int16 normalised (node scale), NORMAL int8, TEXCOORD_0 uint16 (atlas uv, or bark tiles / 32),
COLOR_0 = (occlusion, trunk bend weight, sway phase, leaf flutter), _DATA = (layer 0 atlas 1 bark 2 palm bark, tint, hue seed, 0)."""
import sys, os, json, math, struct, datetime
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

UP = np.array([0.0, 1.0, 0.0])
# vertex budgets per level by class: branches' share is whatever they need, the rest goes to leaves
BUDGET = {'tree': (13800, 3450, 890), 'shrub': (1480, 495, 118), 'ground': (296, 118, 40)}


def norm(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def direction(azimuth, elevation):
    c = math.cos(elevation)
    return np.array([c * math.sin(azimuth), math.sin(elevation), c * math.cos(azimuth)])


def bezier(p0, p1, p2, p3, n):
    t = np.linspace(0, 1, n)[:, None]
    s = 1 - t
    return p0 * s ** 3 + p1 * 3 * s * s * t + p2 * 3 * s * t * t + p3 * t ** 3


def resample(path, n):
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    t = np.linspace(0, d[-1], n)
    return np.stack([np.interp(t, d, path[:, i]) for i in range(3)], 1)


class Plant:
    """Description of one variant: branches (tubes), leaves (bent strips) and solids; `emit` meshes one level."""

    def __init__(self, seed, height, klass='tree'):
        self.rng = np.random.default_rng(seed)
        self.height, self.klass = float(height), klass
        self.branches, self.leaves, self.solids = [], [], []
        self.hanging = False
        self.shade = 1.0          # strength of the crown occlusion

    def r(self, a=0.0, b=1.0):
        return float(self.rng.uniform(a, b))

    # ---- wood ----
    def branch(self, path, radius, level=0, layer=1, tint=0, flare=0.0, lobes=5, tile=1.1, phase=None):
        path = np.asarray(path, float)
        radius = np.broadcast_to(np.asarray(radius, float), len(path)).copy() if np.ndim(radius) else np.full(len(path), float(radius))
        self.branches.append(dict(path=path, radius=radius, level=level, layer=layer, tint=tint, flare=flare, lobes=lobes, tile=tile,
                                  phase=self.r() if phase is None else phase))
        return path

    def limb(self, start, end, r0, r1, level=1, lift=.35, wander=.12, n=12, **k):
        """Curved branch from start to end: leaves the parent sideways and turns up (lift) with small kinks."""
        start, end = np.asarray(start, float), np.asarray(end, float)
        d = end - start
        L = np.linalg.norm(d)
        side = norm(np.cross(d, UP)) if np.linalg.norm(np.cross(d, UP)) > 1e-6 else np.array([1.0, 0, 0])
        flat = np.array([d[0], 0, d[2]])
        p1 = start + flat * .35 + UP * d[1] * max(0, .35 - lift * .5) + side * L * self.r(-wander, wander)
        p2 = end - flat * .28 - UP * d[1] * lift + side * L * self.r(-wander, wander)
        path = bezier(start, p1, p2, end, n)
        kink = self.rng.normal(0, L * wander * .12, (n, 3))
        kink[0] = kink[-1] = 0
        radius = r1 + (r0 - r1) * (1 - np.linspace(0, 1, n)) ** 1.25
        return self.branch(path + kink, radius, level, **k)

    # ---- leaves ----
    def leaf(self, base, up, right, w, h, tile, bend=.18, cup=.1, fold=0.0, tint=0, phase=None, centre=None, radii=None, nmix=.72,
             local=None, keep=False, res=((2, 2), (2, 1), (1, 1)), path=None, rights=None, flutter=1.0, uv=(0, 0, 1, 1), droop=0.0, hue=None, layer=0):
        """A card (or, with `path`, a long strip such as a palm frond). `up` runs from stem to tip of the picture."""
        self.leaves.append(dict(base=np.asarray(base, float), up=norm(up), right=norm(right), w=float(w), h=float(h), tile=tile, bend=bend, cup=cup,
                                fold=fold, tint=tint, phase=self.r() if phase is None else phase, centre=centre, radii=radii, nmix=nmix, local=local,
                                keep=keep, res=res, path=path, rights=rights, flutter=flutter, uv=uv, droop=droop,
                                hue=self.r() if hue is None else hue, layer=layer, rank=self.r()))

    def spray(self, point, out, w, h, tile, roll=None, **k):
        """Card centred on `point` and whose tip runs along `out`; random roll around it."""
        out = norm(out)
        a = norm(np.cross(out, UP if abs(out[1]) < .95 else np.array([1.0, 0, 0])))
        b = np.cross(a, out)
        roll = self.r(-1.3, 1.3) if roll is None else roll
        right = a * math.cos(roll) + b * math.sin(roll)
        self.leaf(np.asarray(point, float) - out * h * .5, out, right, w, h, tile, **k)

    def solid(self, points, faces, tile='patch', uvp=(.5, .5), tint=0, bend=None, layer=0, normals=None):
        self.solids.append(dict(p=np.asarray(points, float), f=np.asarray(faces, int), tile=tile, uvp=uvp, tint=tint, layer=layer, normals=normals))

    def ball(self, c, rx, ry, patch, sides=6, rings=3, lumpy=.15):
        pts, faces = [], []
        for i in range(rings + 1):
            a = math.pi * i / rings - math.pi / 2
            for j in range(sides):
                b = 2 * math.pi * j / sides
                k = 1 + self.r(-lumpy, lumpy)
                pts.append([c[0] + rx * math.cos(a) * math.sin(b) * k, c[1] + ry * math.sin(a) * k, c[2] + rx * math.cos(a) * math.cos(b) * k])
        for i in range(rings):
            for j in range(sides):
                p, q = i * sides + j, i * sides + (j + 1) % sides
                if i:
                    faces.append([p, q, q + sides])
                if i < rings - 1 or not i:
                    faces.append([p, q + sides, p + sides])
        u = ((patch % 4) + .5) / 4
        v = ((patch // 4) + .5) / 2
        self.solid(pts, faces, uvp=(u, v))


class Mesh:
    def __init__(self):
        self.p, self.n, self.uv, self.c, self.d, self.f = [], [], [], [], [], []
        self.count = 0

    def add(self, p, n, uv, c, d, f):
        self.p.append(p); self.n.append(n); self.uv.append(uv); self.c.append(c); self.d.append(d); self.f.append(f + self.count)
        self.count += len(p)

    def arrays(self):
        return [np.concatenate(a) for a in (self.p, self.n, self.uv, self.c, self.d, self.f)]


def grid_faces(a, b):
    i = np.arange(a * b).reshape(a, b)
    q = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4)
    return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


class Occlusion:
    """Leaf area in a voxel grid; occlusion of a point = how much of the sky the crown around it hides."""
    DIRS = norm(np.array([[0, 1, 0], [1, .9, 0], [-1, .9, 0], [0, .9, 1], [0, .9, -1], [1, .15, 1], [-1, .15, 1], [1, .15, -1], [-1, .15, -1]], float))
    WEIGHT = np.array([2.2, 1.2, 1.2, 1.2, 1.2, .5, .5, .5, .5])

    def __init__(self, plant):
        pts = []
        area = []
        for leaf in plant.leaves:
            if leaf['path'] is not None:
                q = resample(leaf['path'], 8)
                pts.extend(q); area.extend([leaf['w'] * leaf['h'] / 8] * 8)
            else:
                pts.append(leaf['base'] + leaf['up'] * leaf['h'] * .55); area.append(leaf['w'] * leaf['h'])
        self.cell = max(.08, plant.height / 26)
        if not pts:
            self.grid = None
            return
        pts, area = np.array(pts), np.array(area)
        self.low = pts.min(0) - self.cell * 2
        dim = np.ceil((pts.max(0) - self.low) / self.cell).astype(int) + 3
        self.grid = np.zeros(dim)
        idx = ((pts - self.low) / self.cell).astype(int)
        np.add.at(self.grid, (idx[:, 0], idx[:, 1], idx[:, 2]), area * .33 / self.cell ** 2)
        g = self.grid
        for axis in range(3):
            g = (np.roll(g, 1, axis) + 2 * g + np.roll(g, -1, axis)) / 4
        self.grid = g

    def __call__(self, p, strength):
        if self.grid is None or not len(p):
            return np.ones(len(p))
        total = np.zeros(len(p))
        dim = np.array(self.grid.shape)
        for d, w in zip(self.DIRS, self.WEIGHT):
            depth = np.zeros(len(p))
            for step in range(1, 11):
                q = ((p + d * (step * self.cell * .9) - self.low) / self.cell).astype(int)
                ok = np.all((q >= 0) & (q < dim), 1)
                depth[ok] += self.grid[q[ok, 0], q[ok, 1], q[ok, 2]]
            total += w * np.exp(-depth * .2 * strength)
        return total / self.WEIGHT.sum()


def tube_mesh(plant, b, sides, segments):
    path = resample(b['path'], segments)
    d0 = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(b['path'], axis=0), axis=1))])
    d = np.linspace(0, d0[-1], segments)
    rad = np.interp(d, d0, b['radius'])
    T = norm(np.gradient(path, axis=0))
    A = np.cross(T, np.array([0, 0, 1.0]))
    A[np.linalg.norm(A, axis=1) < .2] = np.cross(T, np.array([1.0, 0, 0]))[np.linalg.norm(A, axis=1) < .2]
    A = norm(A)
    for i in range(1, len(A)):       # carry the frame along so the bark does not twist
        a = A[i - 1] - T[i] * (A[i - 1] @ T[i])
        A[i] = norm(a)
    B = np.cross(T, A)
    th = np.linspace(0, 2 * math.pi, sides + 1)
    ring = A[:, None] * np.cos(th)[None, :, None] + B[:, None] * np.sin(th)[None, :, None]
    R = np.repeat(rad[:, None], sides + 1, 1)
    if b['flare']:
        lift = np.exp(-np.maximum(path[:, 1], 0) / max(.12, b['radius'][0] * 1.3))[:, None]
        R = R * (1 + b['flare'] * lift * (1 + .55 * np.cos(b['lobes'] * th[None] + b['phase'] * 6.3) + .2 * np.cos(2 * th[None] + 1)))
    P = path[:, None] + ring * R[..., None]
    repeat = max(1, round(2 * math.pi * float(b['radius'][0]) / b['tile']))
    uv = np.stack(np.broadcast_arrays(th[None] / (2 * math.pi) * repeat, d[:, None] / b['tile']), -1)
    faces = grid_faces(segments, sides + 1)
    return P.reshape(-1, 3), ring.reshape(-1, 3), uv.reshape(-1, 2), faces


def strip(plant, leaf, nv, nu, scale):
    """Positions and uv (0..1 of the picture, v = 0 at the stem) of one bent leaf, nv segments long, nu across."""
    v = np.linspace(0, 1, nv + 1)
    u = np.linspace(-1, 1, nu + 1)
    if leaf['path'] is None:
        h, w = leaf['h'] * scale, leaf['w'] * scale
        up, right = leaf['up'], leaf['right']
        face = norm(np.cross(right, up))
        base = leaf['base'] + up * leaf['h'] * .5 - up * h * .5
        spine = base + up * (v * h)[:, None] - face * (leaf['bend'] * h * ((v - .45) ** 2))[:, None] - UP * (leaf['droop'] * h * v ** 2)[:, None]
        rights = np.broadcast_to(right, spine.shape)
    else:
        w = leaf['w']
        full = leaf['path']
        spine = resample(full, nv + 1)
        t = np.linspace(0, 1, len(full))
        rights = norm(np.stack([np.interp(v, t, leaf['rights'][:, i]) for i in range(3)], 1))
    T = norm(np.gradient(spine, axis=0))
    faces_n = norm(np.cross(rights, T))
    P = spine[:, None] + rights[:, None] * (u[None, :, None] * w / 2)
    P = P - faces_n[:, None] * (leaf['cup'] * w * (u ** 2))[None, :, None]
    P = P + faces_n[:, None] * (leaf['fold'] * w / 2 * np.abs(u))[None, :, None]
    u0, v0, u1, v1 = leaf['uv']
    uv = np.stack(np.broadcast_arrays(u0 + (u[None] + 1) / 2 * (u1 - u0), v1 - v[:, None] * (v1 - v0)), -1)
    return P, uv, faces_n, np.broadcast_to(rights, faces_n.shape)


def emit(plant, rects, level):
    m = Mesh()
    occ = plant.occlusion
    H = plant.height
    budget = BUDGET[plant.klass][level]
    used = 0

    def bend_of(p):
        if plant.hanging:
            return np.clip(-p[:, 1] / H, 0, 1) ** 1.3
        return np.clip(p[:, 1] / H, 0, 1) ** 1.6

    def colours(p, phase, flutter, ao):
        c = np.zeros((len(p), 4))
        c[:, 0] = ao
        c[:, 1] = bend_of(p)
        c[:, 2] = phase
        c[:, 3] = flutter
        return c

    def data(n, layer, tint, hue):
        d = np.zeros((n, 4), np.uint8)
        d[:, 0], d[:, 1], d[:, 2] = layer, tint, int(hue * 255)
        return d

    # wood
    big = plant.klass == 'tree'
    for b in plant.branches:
        lvl = b['level']
        if level == 2 and lvl >= 2 or level == 1 and lvl >= 3:
            continue
        sides = ([14, 7, 5, 3], [7, 5, 3, 3], [5, 3, 3, 3])[level][min(lvl, 3)]
        length = float(np.linalg.norm(np.diff(b['path'], axis=0), axis=1).sum())
        step = ((.45, .55, .5, .4), (1.2, 1.3, 1.2, 1.0), (2.6, 3.0, 3.0, 3.0))[level][min(lvl, 3)]
        seg = max(3 if level == 2 else 4, min(len(b['path']) * 2, int(length / step * (1 if big else 3)) + 2))
        if b['flare'] and level == 0:
            seg = max(seg, 26)
        if plant.klass == 'ground':
            if level == 2:
                continue
            sides, seg = 3, 4
        P, N, uv, F = tube_mesh(plant, b, sides, seg)
        ao = np.clip(.25 + .75 * occ(P + N * .15, plant.shade), 0, 1)
        ao *= np.clip(.62 + P[:, 1] / max(.4, H * .08) * .38, .62, 1) if not plant.hanging else 1
        if b['layer'] == 0:
            tile = rects['patch']
            pu, pv = (b['tint'] % 4 + .5) / 4, (b['tint'] // 4 + .5) / 2
            uv = np.tile([tile[0] + (tile[2] - tile[0]) * pu, tile[1] + (tile[3] - tile[1]) * pv], (len(P), 1))
        else:
            uv = uv / 32
        m.add(P, N, uv, colours(P, b['phase'], 0, ao), data(len(P), b['layer'], b['tint'] if b['layer'] else 0, b['phase']), F)
        used += len(F)

    for s in plant.solids:
        P, F = s['p'], s['f']
        if level == 2 and len(F) < 40:
            continue
        if used + len(F) > budget * (.55 if level else .7):
            continue
        tri_n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        N = np.zeros_like(P)
        for k in range(3):
            np.add.at(N, F[:, k], tri_n)
        N = norm(N)
        if s['normals'] is not None:
            N = s['normals']
        tile = rects[s['tile']]
        uv = np.tile([tile[0] + (tile[2] - tile[0]) * s['uvp'][0], tile[1] + (tile[3] - tile[1]) * s['uvp'][1]], (len(P), 1))
        ao = np.clip(.3 + .7 * occ(P + N * .2, plant.shade), 0, 1)
        m.add(P, N, uv, colours(P, .5, 0, ao), data(len(P), s['layer'], s['tint'], .5), F)
        used += len(F)

    # leaves: strips that are always kept first, then as many droppable cards as the budget allows, grown to cover
    lod_res = lambda leaf: leaf['res'][level]
    fixed = [x for x in plant.leaves if x['keep']]
    loose = sorted((x for x in plant.leaves if not x['keep']), key=lambda x: x['rank'])
    used_fixed = sum(2 * a * b for a, b in (lod_res(x) for x in fixed))
    room = max(0, budget - used - used_fixed)
    chosen, total = [], 0
    for leaf in loose:
        a, b = lod_res(leaf)
        if total + 2 * a * b > room:
            break
        chosen.append(leaf); total += 2 * a * b
    grow = 1.0
    if chosen:
        grow = min(2.7, max(1.0, (len(loose) / len(chosen)) ** (.46 if plant.klass != 'ground' else .4)))
    for leaf, scale in [(x, 1.0) for x in fixed] + [(x, grow) for x in chosen]:
        nv, nu = lod_res(leaf)
        P, uv, face, side = strip(plant, leaf, nv, nu, scale)
        shape = P.shape[:2]
        flat = P.reshape(-1, 3)
        u = np.linspace(-1, 1, nu + 1)
        tilt = leaf['cup'] * 3.0 * u - leaf['fold'] * np.sign(u)
        geo = norm(face[:, None] + side[:, None] * tilt[None, :, None]).reshape(-1, 3)
        if leaf['centre'] is not None:
            radii = np.asarray(leaf['radii'], float)
            ne = norm((flat - leaf['centre']) / radii ** 2)
            if leaf['local'] is not None:
                c, r = leaf['local']
                ne = norm(ne * .45 + norm((flat - c) / np.asarray(r, float) ** 2) * .55)
            sign = np.where((geo * ne).sum(1) < 0, -1.0, 1.0)[:, None]
            N = norm(geo * sign * (1 - leaf['nmix']) + ne * leaf['nmix'] + UP * .12)
        else:
            N = geo * np.where(geo[:, 1:2] < -.15, -1.0, 1.0)
            N = norm(N + UP * .35)
        tile = rects[leaf['tile']]
        uv = uv.reshape(-1, 2)
        atlas_uv = np.stack([tile[0] + (tile[2] - tile[0]) * uv[:, 0], tile[1] + (tile[3] - tile[1]) * uv[:, 1]], 1)
        ao = np.clip(.12 + .95 * occ(flat + N * occ.cell * .6, plant.shade), 0, 1)
        along = np.repeat(np.linspace(0, 1, nv + 1)[:, None], shape[1], 1).reshape(-1)
        F = grid_faces(*shape)
        m.add(flat, N, atlas_uv, colours(flat, leaf['phase'], np.clip(along * leaf['flutter'], 0, 1), ao), data(len(flat), leaf['layer'], leaf['tint'], leaf['hue']), F)
    return m.arrays()


# ---- GLB ----
def glb(path, meshes):
    """meshes: list of (name, arrays). One node per mesh, quantised, no materials (the runtime owns them)."""
    blob = bytearray()
    views, accessors, gm, nodes = [], [], [], []

    def add(data, ctype, type_, count, normalized=False, stride=0, target=34962, extra=None):
        while len(blob) % 4:
            blob.append(0)
        view = dict(buffer=0, byteOffset=len(blob), byteLength=len(data), target=target)
        if stride:
            view['byteStride'] = stride
        views.append(view)
        blob.extend(data)
        acc = dict(bufferView=len(views) - 1, componentType=ctype, count=count, type=type_)
        if normalized:
            acc['normalized'] = True
        if extra:
            acc.update(extra)
        accessors.append(acc)
        return len(accessors) - 1

    for name, (P, N, uv, C, D, F) in meshes:
        scale = float(np.abs(P).max()) or 1.0
        q = np.zeros((len(P), 4), np.int16)
        q[:, :3] = np.round(P / scale * 32767)
        nq = np.zeros((len(N), 4), np.int8)
        nq[:, :3] = np.round(norm(N) * 127)
        tq = np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16)
        cq = np.round(np.clip(C, 0, 1) * 255).astype(np.uint8)
        wide = len(P) > 65535
        attr = {
            'POSITION': add(q.tobytes(), 5122, 'VEC3', len(P), True, 8, extra=dict(min=(q[:, :3].min(0) / 32767).tolist(), max=(q[:, :3].max(0) / 32767).tolist())),
            'NORMAL': add(nq.tobytes(), 5120, 'VEC3', len(P), True, 4),
            'TEXCOORD_0': add(tq.tobytes(), 5123, 'VEC2', len(P), True, 4),
            'COLOR_0': add(cq.tobytes(), 5121, 'VEC4', len(P), True, 4),
            '_DATA': add(D.astype(np.uint8).tobytes(), 5121, 'VEC4', len(P), False, 4),
        }
        idx = add(F.astype(np.uint32 if wide else np.uint16).tobytes(), 5125 if wide else 5123, 'SCALAR', F.size, target=34963)
        gm.append(dict(primitives=[dict(attributes=attr, indices=idx)], name=name))
        nodes.append(dict(mesh=len(gm) - 1, name=name, scale=[scale] * 3))
    while len(blob) % 4:
        blob.append(0)
    doc = dict(asset=dict(version='2.0', generator='sysworld plants.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'],
               scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=gm, accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


def main():
    import plants_species as species
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    out = args[0]
    only = args[1].split(',') if len(args) > 1 else None
    atlas = json.load(open(os.path.join(out, 'atlas.json')))
    rects = atlas['rects']
    mpath = os.path.join(out, 'manifest.json')
    manifest = json.load(open(mpath)) if only and os.path.exists(mpath) else {'files': {}}
    for kind, (builders, klass, sources) in species.KINDS.items():
        if only and kind not in only:
            continue
        meshes, info = [], []
        for v, builder in enumerate(builders):
            plant = builder(1000 + v * 77 + sum(map(ord, kind)))
            plant.klass = klass
            plant.occlusion = Occlusion(plant)
            tris = []
            for level in range(3):
                arrays = emit(plant, rects, level)
                meshes.append((f'{v}_{level}', arrays))
                tris.append(len(arrays[5]))
            info.append(tris)
            print(kind, v, 'tris', tris)
        path = os.path.join(out, kind + '.glb')
        glb(path, meshes)
        manifest['files'][kind + '.glb'] = dict(triangles=info, bytes=os.path.getsize(path), pictures=sources)
        print(kind, os.path.getsize(path) // 1024, 'KB')
    manifest['generated'] = datetime.date.today().isoformat()
    manifest['tool'] = 'plant_atlas.py (pictures: Codex image generation, tex/prompts) and plants.py (Blender 5.2 Python)'
    for name in sorted(os.listdir(out)):
        if name.endswith(('.webp', '.json')) and name != 'manifest.json':
            src = {'bark.webp': ['bark'], 'bark-n.webp': ['bark'], 'palmbark.webp': ['palmbark'], 'palmbark-n.webp': ['palmbark']}.get(name)
            manifest['files'][name] = dict(bytes=os.path.getsize(os.path.join(out, name)), pictures=src or sorted(k for k in rects if k != 'patch'))
    manifest['totalBytes'] = sum(f['bytes'] for f in manifest['files'].values())
    json.dump(manifest, open(mpath, 'w'), indent=1)
    print('TOTAL', manifest['totalBytes'] // 1024, 'KB')


if __name__ == '__main__':
    main()
