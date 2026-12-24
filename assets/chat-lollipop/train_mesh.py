"""Mesh primitives of the biscuit train.

Blender coordinates: Z up, the train drives towards -Y (glTF +Z), +X is its left side.
Every solid has modelled round edges. Each loop carries a second UV set `stamp` (pattern coordinates
inside one face) and each vertex a `brown` value (how toasted the biscuit is there).
"""
import math
import random

import numpy as np

SEG = 0.86    # global tessellation factor


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def rot(axis, degrees):
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    i, j = {"X": (1, 2), "Y": (2, 0), "Z": (0, 1)}[axis]
    m = np.eye(3)
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


def frame_of(direction):
    """Rotation whose third column points along `direction`."""
    d = np.asarray(direction, float)
    d = d / np.linalg.norm(d)
    ref = np.array((0.0, 0.0, 1.0)) if abs(d[2]) < 0.95 else np.array((0.0, 1.0, 0.0))
    ex = np.cross(ref, d)
    ex /= np.linalg.norm(ex)
    return np.stack((ex, np.cross(d, ex), d), 1)


class Part:
    """One mesh (one glTF node); primitives are appended with a material name."""

    def __init__(self, name, seed=1):
        self.name = name
        self.verts, self.faces, self.uvs, self.mats, self.brown = [], [], [], [], []
        self.rng = random.Random(seed)
        self.solids = []          # (first face, end face, closed solid)
        self.shared = {}          # key -> [(first face, end face)] with identical topology

    def add(self, verts, faces, uvs, mats, brown=None, closed=True):
        """Weld coincident points, drop collapsed faces and orient closed solids outward."""
        verts = np.asarray(verts, float)
        brown = np.zeros(len(verts)) if brown is None else np.asarray(brown, float)
        keys, index = np.unique(np.round(verts * 1e5).astype(np.int64), axis=0, return_inverse=True)
        pos = np.zeros((len(keys), 3))
        pos[index] = verts
        br = np.zeros(len(keys))
        np.maximum.at(br, index, brown)
        if isinstance(mats, str):
            mats = [mats] * len(faces)
        out_f, out_u, out_m = [], [], []
        for face, uv, mat in zip(faces, uvs, mats):
            ids, tex = [], []
            for i, t in zip(face, uv):
                j = int(index[i])
                if j not in ids:
                    ids.append(j)
                    tex.append(t)
            if len(ids) >= 3:
                out_f.append(ids)
                out_u.append(tex)
                out_m.append(mat)
        if closed:
            c = pos.mean(0)
            volume = 0.0
            for f in out_f:
                for k in range(1, len(f) - 1):
                    volume += np.dot(pos[f[0]] - c, np.cross(pos[f[k]] - c, pos[f[k + 1]] - c))
            if volume < 0:
                out_f = [f[::-1] for f in out_f]
                out_u = [u[::-1] for u in out_u]
        if closed:
            # one-sided rendering needs every edge to be walked once in each direction
            edges = [(f[i], f[(i + 1) % len(f)]) for f in out_f for i in range(len(f))]
            once = set(edges)
            bad = len(edges) - len(once) + sum((b, a) not in once for a, b in once)
            if bad:
                raise ValueError("%s: inconsistent winding or open solid (%d edges)" % (self.name, bad))
        base = len(self.verts)
        self.verts.extend(pos.tolist())
        self.brown.extend(br.tolist())
        self.faces.extend([[i + base for i in f] for f in out_f])
        self.uvs.extend(out_u)
        self.mats.extend(out_m)
        self.solids.append((len(self.faces) - len(out_f), len(self.faces), closed))

    def tri_count(self):
        return sum(len(f) - 2 for f in self.faces)

    # ------------------------------------------------------------------ rounded box
    def rbox(self, center, size, r, mat, m=None, flat=(1, 1, 1), arc=None, sides=None, toast=0.0, wobble=0.0):
        """Box with round edges. `sides` maps '+x','-y',... to a material that gets the pattern UV.

        `toast` is the width of the browned band along the edges.
        """
        h = np.asarray(size, float) * 0.5
        r = min(r, float(h.min()) * 0.98)
        if arc is None:
            arc = 2 if r >= 0.012 else 1
        m = np.eye(3) if m is None else m
        axes = []
        for k in range(3):
            inner = h[k] - r
            ts = [r * math.tan(math.pi / 4 * i / arc) for i in range(arc + 1)]
            low = [-inner - t for t in reversed(ts)]
            mid = [-inner + 2 * inner * i / max(flat[k], 1) for i in range(1, max(flat[k], 1))]
            high = [inner + t for t in ts]
            # one extra line where the toasted band ends, so that it does not smear across the face
            if toast and h[k] - toast < inner - 0.004 and h[k] > toast * 1.5:
                mid = sorted([v for v in mid if abs(v) < h[k] - toast - 0.006] + [-h[k] + toast, h[k] - toast])
            vals = low + mid + high
            axes.append([v for i, v in enumerate(vals) if i == 0 or v - vals[i - 1] > 1e-6])
        verts, faces, uvs, mats, brown = [], [], [], [], []
        names = "xyz"
        phase = self.rng.random() * 9
        for k in range(3):
            for s in (-1, 1):
                # tangent axes: u to the right and v up as seen from outside
                if k == 0:
                    ua, us, va = 1, s, 2
                elif k == 1:
                    ua, us, va = 0, -s, 2
                else:
                    ua, us, va = 0, 1, 1
                side = ("+" if s > 0 else "-") + names[k]
                face_mat = (sides or {}).get(side, mat)
                au, av = axes[ua], axes[va]
                start = len(verts)
                for vv in av:
                    for uu in au:
                        p = np.zeros(3)
                        p[k], p[ua], p[va] = s * h[k], uu, vv
                        core = np.clip(p, -(h - r), h - r)
                        d = p - core
                        q = core + d / np.linalg.norm(d) * r
                        if toast:
                            gaps = sorted((h - np.abs(q)))
                            b = 1.0 - smooth(0.0, toast, gaps[1])
                        else:
                            b = 0.0
                        if wobble:
                            w = math.sin(q[0] * 61 + phase) * math.sin(q[1] * 53 + 2 * phase) * math.sin(q[2] * 67 + phase)
                            q = q + d / np.linalg.norm(d) * w * wobble
                        verts.append(m @ q + center)
                        brown.append(b)
                n = len(au)
                for j in range(len(av) - 1):
                    for i in range(n - 1):
                        quad = [start + j * n + i, start + j * n + i + 1, start + (j + 1) * n + i + 1,
                                start + (j + 1) * n + i]
                        st = []
                        for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                            u = au[a] / (2 * h[ua]) + 0.5
                            st.append((u if us > 0 else 1 - u, av[b] / (2 * h[va]) + 0.5))
                        # u x v points outwards only on +x, -y and +z
                        if (s < 0) != (k == 1):
                            quad, st = quad[::-1], st[::-1]
                        faces.append(quad)
                        uvs.append(st)
                        mats.append(face_mat)
        self.add(verts, faces, uvs, mats, brown)

    # ------------------------------------------------------------------ lathe
    def lathe(self, center, axis, profile, seg, mat, cap_mat=None, scallop=0.0, teeth=0, toast=None,
              m=None, squash=1.0):
        """Revolve [(z, r), ...] around `axis`. Profile points with z/r form the whole section.

        `cap_mat` paints the faces that look along the axis, with a planar pattern UV.
        `toast` is a list of browning values, one per profile point.
        """
        f = frame_of(axis) if m is None else m
        seg = max(6, int(round(seg * SEG)))
        rmax = max(r for _, r in profile)
        zs = [z for z, _ in profile]
        zmid = (min(zs) + max(zs)) / 2
        verts, brown = [], []
        for pi, (z, r) in enumerate(profile):
            for i in range(seg):
                a = 2 * math.pi * i / seg
                rr = r
                if teeth and r > rmax * 0.6:
                    rr = r * (1 + scallop * (abs(math.cos(a * teeth / 2)) - 0.6))
                local = np.array((rr * math.cos(a), rr * math.sin(a) * squash, z))
                verts.append(f @ local + center)
                brown.append(toast[pi] if toast else 0.0)
        faces, uvs, mats = [], [], []
        length = [0.0]
        for i in range(1, len(profile)):
            length.append(length[-1] + math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]))
        for j in range(len(profile) - 1):
            dz, dr = profile[j + 1][0] - profile[j][0], profile[j + 1][1] - profile[j][1]
            cap = cap_mat is not None and abs(dr) > abs(dz) * 1.7
            front = (profile[j][0] + profile[j + 1][0]) / 2 >= zmid
            for i in range(seg):
                k = (i + 1) % seg
                quad = [j * seg + i, j * seg + k, (j + 1) * seg + k, (j + 1) * seg + i]
                st = []
                if cap:
                    for jj, ii in ((j, i), (j, k), (j + 1, k), (j + 1, i)):
                        a = 2 * math.pi * ii / seg
                        r = profile[jj][1] / rmax * 0.5
                        x = math.cos(a) * r
                        st.append((0.5 + (x if front else -x), 0.5 + math.sin(a) * r))
                else:
                    u0, u1 = i / seg, (i + 1) / seg
                    v0, v1 = length[j] / length[-1], length[j + 1] / length[-1]
                    st = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
                faces.append(quad)
                uvs.append(st)
                mats.append(cap_mat if cap else mat)
        self.add(verts, faces, uvs, mats, brown)

    def disc(self, center, axis, radius, thick, mat, cap_mat=None, seg=32, bevel=None, teeth=0,
             scallop=0.0, toast=0.0, rings=0):
        """Round biscuit or candy wheel: flat faces with a soft rounded rim."""
        b = bevel if bevel is not None else thick * 0.35
        h = thick / 2
        profile, brown = [], []

        def put(z, r, t):
            profile.append((z, r))
            brown.append(t)

        put(-h, 0.0, 0.0)
        for i in range(1, rings + 1):
            f = i / (rings + 1)
            put(-h, (radius - b) * f, toast * f ** 3 * 0.5)
        for i in range(3):
            a = -math.pi / 2 + math.pi / 2 * i / 2
            put(-h + b + math.sin(a) * b, radius - b + math.cos(a) * b, toast * (0.65 + 0.35 * i / 2))
        for i in range(3):
            a = math.pi / 2 * i / 2
            put(h - b + math.sin(a) * b, radius - b + math.cos(a) * b, toast * (1.0 - 0.35 * i / 2))
        for i in range(rings, 0, -1):
            f = i / (rings + 1)
            put(h, (radius - b) * f, toast * f ** 3 * 0.5)
        put(h, 0.0, 0.0)
        self.lathe(np.asarray(center, float), axis, profile, seg, mat, cap_mat, scallop, teeth, brown)

    def ball(self, center, radius, mat, seg=11, rings=6, squash=1.0, axis=(0, 0, 1)):
        profile = []
        for i in range(rings + 1):
            a = -math.pi / 2 + math.pi * i / rings
            profile.append((math.sin(a) * radius * squash, max(math.cos(a), 0.0) * radius))
        self.lathe(np.asarray(center, float), axis, profile, seg, mat)

    def gumdrop(self, center, radius, height, mat, axis=(0, 0, 1), seg=14):
        """Soft dome with a flat rounded base; `center` is the middle of the base."""
        profile = [(0.0, 0.0), (0.0, radius * 0.80), (height * 0.10, radius), (height * 0.42, radius * 0.94),
                   (height * 0.70, radius * 0.75), (height * 0.90, radius * 0.45), (height, radius * 0.0)]
        self.lathe(np.asarray(center, float), axis, profile, seg, mat)

    # ------------------------------------------------------------------ sweeps
    def tube(self, path, radius, mat, sides=6, caps=1, closed=False, twist=0.0):
        """Round sweep with domed ends; pattern UV is (length in units, around 0..1 + twist)."""
        path = np.asarray(path, float)
        n = len(path)
        radius = np.broadcast_to(np.asarray(radius, float), n)
        if closed:
            tan = np.roll(path, -1, 0) - np.roll(path, 1, 0)
        else:
            tan = np.gradient(path, axis=0)
        tan /= np.linalg.norm(tan, axis=1)[:, None]
        ex = frame_of(tan[0])[:, 0]
        frames = []
        for t in tan:
            ex = ex - t * (ex @ t)
            ex /= np.linalg.norm(ex)
            frames.append((ex, np.cross(t, ex)))
        rings, run = [], []
        dist = 0.0
        ang = [2 * math.pi * s / sides for s in range(sides)]

        def ring(i, r, shift):
            e1, e2 = frames[i]
            return [path[i] + tan[i] * shift + r * (e1 * math.cos(a) + e2 * math.sin(a)) for a in ang]

        if not closed:
            for k in range(caps, 0, -1):
                a = k / caps * math.pi / 2
                rings.append(ring(0, radius[0] * math.cos(a), -radius[0] * math.sin(a)))
                run.append(-radius[0] * math.sin(a))
        for i in range(n):
            if i:
                dist += float(np.linalg.norm(path[i] - path[i - 1]))
            rings.append(ring(i, radius[i], 0.0))
            run.append(dist)
        if not closed:
            for k in range(1, caps + 1):
                a = k / caps * math.pi / 2
                rings.append(ring(n - 1, radius[-1] * math.cos(a), radius[-1] * math.sin(a)))
                run.append(dist + radius[-1] * math.sin(a))
        verts = [v for r in rings for v in r]
        faces, uvs = [], []
        count = len(rings)
        for j in range(count if closed else count - 1):
            k = (j + 1) % count
            v0, v1 = run[j], run[k] if k else dist + float(np.linalg.norm(path[-1] - path[0]))
            for s in range(sides):
                t = (s + 1) % sides
                faces.append([j * sides + s, j * sides + t, k * sides + t, k * sides + s])
                a, b = s / sides, (s + 1) / sides
                uvs.append([(v0, a + v0 * twist), (v0, b + v0 * twist), (v1, b + v1 * twist), (v1, a + v1 * twist)])
        self.add(verts, faces, uvs, mat)

    def ring(self, center, axis, R, r, mat, sides=6, seg=28, squash=1.0):
        f = frame_of(axis)
        seg = max(8, int(round(seg * SEG)))
        path = [np.asarray(center, float) + f @ np.array((R * math.cos(2 * math.pi * i / seg),
                                                          R * math.sin(2 * math.pi * i / seg) * squash, 0.0))
                for i in range(seg)]
        self.tube(path, r, mat, sides, closed=True)

    # ------------------------------------------------------------------ icing
    def icing(self, center, half, corner, top, drop, mat, drips=14, samples=120, arch=0.0, lip=0.012,
              crown=0.010, rim=None):
        """Icing poured over a rounded rectangle: soft top, then drips of uneven length down the sides.

        `center` is the middle of the covered face at its height, `half` the half size in X and Y,
        `arch` bends the top along X like a roof. With `rim` only a border of that width is iced.
        """
        rng = self.rng
        hx, hy = half
        straight_x, straight_y = 2 * (hx - corner), 2 * (hy - corner)
        arc = corner * math.pi / 2
        total = 2 * straight_x + 2 * straight_y + 4 * arc
        pieces = [("s", (-(hx - corner), -hy), (1, 0), (0, -1), straight_x), ("a", (hx - corner, -(hy - corner)), -90),
                  ("s", (hx, -(hy - corner)), (0, 1), (1, 0), straight_y), ("a", (hx - corner, hy - corner), 0),
                  ("s", (hx - corner, hy), (-1, 0), (0, 1), straight_x), ("a", (-(hx - corner), hy - corner), 90),
                  ("s", (-hx, hy - corner), (0, -1), (-1, 0), straight_y),
                  ("a", (-(hx - corner), -(hy - corner)), 180)]

        def point(s):
            for piece in pieces:
                length = piece[4] if piece[0] == "s" else arc
                if s <= length + 1e-9:
                    if piece[0] == "s":
                        _, start, d, nrm, _ = piece
                        return np.array((start[0] + d[0] * s, start[1] + d[1] * s)), np.array(nrm, float)
                    _, c, a0 = piece
                    a = math.radians(a0) + s / corner
                    nrm = np.array((math.cos(a), math.sin(a)))
                    return np.array(c) + nrm * corner, nrm
                s -= length
            return point(0.0)

        centres = [(total * (i + rng.uniform(0.25, 0.75)) / drips, rng.uniform(0.35, 1.0),
                    rng.uniform(0.022, min(0.040, total / drips * 0.52))) for i in range(drips)]
        wanted = [total * i / (samples // 3) for i in range(samples // 3)]
        for c, _, width in centres:
            wanted += [(c + width * f) % total for f in (-1.0, -0.86, -0.55, -0.2, 0.2, 0.55, 0.86, 1.0)]
        stations = []
        for s in sorted(wanted):
            if not stations or s - stations[-1] > 0.0045:
                stations.append(s)
        samples = len(stations)
        columns = []
        phase = rng.random() * 6
        for s in stations:
            p, nrm = point(s)
            length = drop * (0.24 + 0.05 * math.sin(s * 37 + phase) + 0.03 * math.sin(s * 83 + 2 * phase))
            bulge = 0.0
            for c, depth, width in centres:
                d = min(abs(s - c), total - abs(s - c))
                if d < width:
                    k = math.sqrt(max(0.0, 1 - (d / width) ** 2))
                    length = max(length, drop * (0.16 + depth * 0.84 * k ** 0.8))
                    bulge = max(bulge, depth * k)
            columns.append((p, nrm, length, bulge))

        def height(x):
            return arch * max(0.0, 1 - (x / hx) ** 2)

        def column(p, nrm, length, bulge):
            pts = []
            def inset(d):
                # offset of a rounded outline: clamping keeps corners tighter than `d` from folding over
                return np.clip(p - nrm * d, (d - hx, d - hy), (hx - d, hy - d))

            inner = inset(lip * 1.6)
            for f in (0.0, 0.40, 0.74, 1.0):
                if rim:
                    # a rounded bead: from the inner wall face out to the edge
                    q = inset(rim - (rim - lip * 1.6) * f)
                    z = top + lip * 0.55 * math.sin(math.pi / 2 * min(1.0, 0.25 + f * 1.4)) - (lip * 0.9 if f == 0 else 0)
                else:
                    q = inner * f
                    z = top + crown * (1 - f * f) + lip * 0.55 + height(q[0])
                pts.append((q[0], q[1], z))
            out = p + nrm * lip
            zt = top + height(p[0])
            pts.append((p[0], p[1], zt + lip * 0.62))
            pts.append((p[0] + nrm[0] * lip * 0.75, p[1] + nrm[1] * lip * 0.75, zt + lip * 0.34))
            pts.append((out[0], out[1], zt - lip * 0.25))
            swell = 1.0 + 0.65 * bulge
            low = zt - length
            for f, w in ((0.42, 0.86), (0.80, swell)):
                z = zt - lip * 0.25 + (low - zt + lip * 0.25) * f
                q = p + nrm * lip * w
                pts.append((q[0], q[1], z))
            q = p + nrm * lip * swell * 0.82
            pts.append((q[0], q[1], low + lip * 0.10))
            q = p + nrm * lip * 0.30
            pts.append((q[0], q[1], low - lip * 0.22))
            q = p - nrm * lip * 0.30
            pts.append((q[0], q[1], low + lip * 0.25))
            q = p - nrm * lip * 0.55
            pts.append((q[0], q[1], zt - length * 0.4))
            pts.append((q[0], q[1], zt - lip * 0.5))
            return pts

        grid = [column(*c) for c in columns]
        m = len(grid[0])
        verts = [np.array(v) + center for col in grid for v in col]
        faces, uvs = [], []
        for i in range(samples):
            k = (i + 1) % samples
            for j in range(m - 1):
                quad = [i * m + j, i * m + j + 1, k * m + j + 1, k * m + j]
                st = [(i / samples, j / m), (i / samples, (j + 1) / m), ((i + 1) / samples, (j + 1) / m),
                      ((i + 1) / samples, j / m)]
                # steep drip flanks twist the quads: split along the shorter diagonal
                first = np.linalg.norm(verts[quad[0]] - verts[quad[2]]) <= np.linalg.norm(verts[quad[1]] - verts[quad[3]])
                for tri in ((0, 1, 2), (0, 2, 3)) if first else ((0, 1, 3), (1, 2, 3)):
                    faces.append([quad[n] for n in tri])
                    uvs.append([st[n] for n in tri])
        self.add(verts, faces, uvs, mat, closed=False)
