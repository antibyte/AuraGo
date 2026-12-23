"""Procedural mesh primitives for the galaxy research ship.

All coordinates are glTF coordinates: +Y up, +Z bow. Meshes are converted to
Blender coordinates (x, -z, y) when the object is created.
UVs address the trim sheet written by ship_textures.py: U tiles, V selects a strip.
"""
import math
import random

import bpy

TEX = 2048.0
DENSITY = 1000.0  # texels per unit

# name: (top row, height) in trim-sheet pixels, row 0 at the top
STRIPS = {
    "plate": (0, 896),
    "win": (896, 96),
    "win2": (992, 128),
    "glaz": (1120, 256),
    "mech": (1376, 288),
    "clean": (1664, 32),
    "glow": (1696, 32),
    "metal": (1728, 96),
    "paint": (1824, 64),
    "radia": (1888, 96),
    "solar": (1984, 64),
}

HULL, ENGINE = 0, 1


def v3(a, b, c):
    return (float(a), float(b), float(c))


def add(a, b):
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def mul(a, s):
    return (a[0] * s, a[1] * s, a[2] * s)


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def norm(a):
    length = math.sqrt(dot(a, a))
    return (a[0] / length, a[1] / length, a[2] / length) if length > 1e-12 else (0.0, 0.0, 0.0)


class Frame:
    """Right-handed local frame; lathes revolve around ez."""

    def __init__(self, o=(0, 0, 0), ex=(1, 0, 0), ey=(0, 1, 0), ez=(0, 0, 1)):
        self.o, self.ex, self.ey, self.ez = o, ex, ey, ez

    @staticmethod
    def axis(o, direction, up=(0, 1, 0)):
        ez = norm(direction)
        if abs(dot(ez, up)) > 0.98:
            up = (1, 0, 0)
        ex = norm(cross(up, ez))
        ey = cross(ez, ex)
        return Frame(o, ex, ey, ez)

    def p(self, x, y, z):
        return (
            self.o[0] + self.ex[0] * x + self.ey[0] * y + self.ez[0] * z,
            self.o[1] + self.ex[1] * x + self.ey[1] * y + self.ez[1] * z,
            self.o[2] + self.ex[2] * x + self.ey[2] * y + self.ez[2] * z,
        )

    def d(self, x, y, z):
        return sub(self.p(x, y, z), self.o)

    def cyl(self, r, th, z):
        return self.p(r * math.cos(th), r * math.sin(th), z)


AXIS = Frame()  # ship spine


class Builder:
    def __init__(self, name, origin=(0, 0, 0), seed=1, density=DENSITY):
        self.density = density
        self.name = name
        self.origin = origin
        self.verts = []
        self.faces = []
        self.uvs = []
        self.mats = []
        self.rng = random.Random(seed)

    # ---------------------------------------------------------------- core
    def _prim(self, pts, faces, uvs, mat):
        """Add one primitive, welding coincident vertices and dropping degenerate faces."""
        index = {}
        remap = []
        for p in pts:
            key = (round(p[0] * 20000), round(p[1] * 20000), round(p[2] * 20000))
            if key not in index:
                index[key] = len(self.verts)
                self.verts.append(p)
            remap.append(index[key])
        for face, uv in zip(faces, uvs):
            ids, out_uv = [], []
            for i, t in zip(face, uv):
                j = remap[i]
                if j not in ids:
                    ids.append(j)
                    out_uv.append(t)
            if len(ids) < 3:
                continue
            # shift U by whole repeats so that values stay small for quantisation
            shift = math.floor(min(t[0] for t in out_uv))
            self.faces.append(ids)
            self.uvs.append([(t[0] - shift, t[1]) for t in out_uv])
            self.mats.append(mat)

    def strip_uv(self, strip, coords, offset=None, fit=None):
        """Map local 2D coords (units) into a strip, scaling down when too tall."""
        top, height = STRIPS[strip]
        margin = 3.0
        usable = height - 2 * margin
        vmin = min(c[1] for c in coords)
        vmax = max(c[1] for c in coords)
        extent = (vmax - vmin) * self.density
        scale = self.density
        if fit is True or extent > usable:
            scale = usable / max(vmax - vmin, 1e-6)
        free = usable - (vmax - vmin) * scale
        if offset is None:
            offset = (self.rng.random(), self.rng.random())
        start = top + margin + free * offset[1]
        return [(c[0] * scale / TEX + offset[0], 1.0 - (start + (c[1] - vmin) * scale) / TEX) for c in coords]

    def face_uv(self, pts, strip, along=(0, 0, 1), offset=None, fit=None):
        """Planar mapping of one face; U follows `along` as far as the face allows."""
        n = (0.0, 0.0, 0.0)
        for i in range(len(pts)):
            n = add(n, cross(pts[i], pts[(i + 1) % len(pts)]))
        n = norm(n)
        u_axis = sub(along, mul(n, dot(along, n)))
        if dot(u_axis, u_axis) < 0.05:
            u_axis = sub((1, 0, 0), mul(n, n[0]))
        u_axis = norm(u_axis)
        v_axis = cross(n, u_axis)
        coords = [(dot(p, u_axis), dot(p, v_axis)) for p in pts]
        # v grows downward in the sheet, so flip it to keep the normal map upright
        vmax = max(c[1] for c in coords)
        coords = [(c[0], vmax - c[1]) for c in coords]
        return self.strip_uv(strip, coords, offset=offset, fit=fit)

    def poly(self, pts, strip, mat=HULL, along=(0, 0, 1), offset=None, fit=None):
        self._prim(pts, [list(range(len(pts)))], [self.face_uv(pts, strip, along, offset, fit)], mat)

    def convex(self, pts, faces, strip, mat=HULL, along=(0, 0, 1), fit=None):
        """Add a convex solid, orienting every face away from the centroid."""
        c = (0.0, 0.0, 0.0)
        for p in pts:
            c = add(c, p)
        c = mul(c, 1.0 / len(pts))
        out_faces, out_uvs = [], []
        offset = (self.rng.random(), self.rng.random())
        for face in faces:
            fp = [pts[i] for i in face]
            n = (0.0, 0.0, 0.0)
            for i in range(len(fp)):
                n = add(n, cross(fp[i], fp[(i + 1) % len(fp)]))
            fc = (0.0, 0.0, 0.0)
            for p in fp:
                fc = add(fc, p)
            fc = mul(fc, 1.0 / len(fp))
            if dot(n, sub(fc, c)) < 0:
                face = list(reversed(face))
                fp = list(reversed(fp))
            out_faces.append(list(face))
            out_uvs.append(self.face_uv(fp, strip, along, offset, fit))
        self._prim(pts, out_faces, out_uvs, mat)

    # ---------------------------------------------------------------- solids
    def box(self, center, size, strip="plate", ch=0.006, frame=None, mat=HULL, along=None, fit=None):
        """Chamfered box. `size` is measured along the frame axes."""
        f = frame or AXIS
        base = Frame(center, f.ex, f.ey, f.ez)
        h = [s * 0.5 for s in size]
        # slivers need no bevel
        ch = 0.0 if min(size) < 0.022 else min(ch, min(h) * 0.45)
        pts = []
        idx = {}
        signs = [(sx, sy, sz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        for s in signs:
            for axis in range(3):
                c = [s[k] * (h[k] - (ch if k != axis else 0.0)) for k in range(3)]
                idx[(s, axis)] = len(pts)
                pts.append(base.p(*c))
        faces = []
        for axis in range(3):
            o1, o2 = [k for k in range(3) if k != axis]
            for s in (-1, 1):
                ring = []
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    sg = [0, 0, 0]
                    sg[axis], sg[o1], sg[o2] = s, a, b
                    ring.append(idx[(tuple(sg), axis)])
                faces.append(ring)
        if ch > 0:
            for axis in range(3):
                o1, o2 = [k for k in range(3) if k != axis]
                for a in (-1, 1):
                    for b in (-1, 1):
                        sg0, sg1 = [0, 0, 0], [0, 0, 0]
                        sg0[axis], sg0[o1], sg0[o2] = -1, a, b
                        sg1[axis], sg1[o1], sg1[o2] = 1, a, b
                        faces.append([idx[(tuple(sg0), o1)], idx[(tuple(sg1), o1)],
                                      idx[(tuple(sg1), o2)], idx[(tuple(sg0), o2)]])
            for s in signs:
                faces.append([idx[(s, 0)], idx[(s, 1)], idx[(s, 2)]])
        self.convex(pts, faces, strip, mat, along or f.ez, fit)

    def lathe(self, frame, profile, seg, strip="plate", mat=HULL, th0=0.0, th1=2 * math.pi,
              u_off=None, fit=None):
        """Revolve profile [(z, r[, strip]), ...]. Stern-to-bow traversal faces outward."""
        full = abs((th1 - th0) - 2 * math.pi) < 1e-6
        if u_off is None:
            u_off = self.rng.random()
        run = 0.0
        for k in range(len(profile) - 1):
            a, b = profile[k], profile[k + 1]
            st = a[2] if len(a) > 2 else strip
            flip = st.startswith("-")
            st = st.lstrip("-")
            length = math.hypot(b[0] - a[0], b[1] - a[1])
            if length < 1e-6:
                continue
            top, height = STRIPS[st]
            usable = height - 6.0
            r_ref = max(a[1], b[1], 1e-4)
            scale = self.density
            if fit or length * self.density > usable:
                scale = usable / length
            free = usable - length * scale
            start = run * self.density % free if free > 1 else 0.0
            v_a = 1.0 - (top + 3 + start) / TEX
            v_b = 1.0 - (top + 3 + start + length * scale) / TEX
            if flip:
                v_a, v_b = v_b, v_a
            run += length
            # circumference snapped to the texel density
            u_scale = r_ref * self.density / TEX
            pts, faces, uvs = [], [], []
            for i in range(seg + 1):
                th = th0 + (th1 - th0) * i / seg
                if full and i == seg:
                    th = th0
                pts.append(frame.cyl(a[1], th, a[0]))
                pts.append(frame.cyl(b[1], th, b[0]))
            for i in range(seg):
                u0 = u_off + (th1 - th0) * i / seg * u_scale
                u1 = u_off + (th1 - th0) * (i + 1) / seg * u_scale
                j = i * 2
                faces.append([j, j + 2, j + 3, j + 1])
                uvs.append([(u0, v_a), (u1, v_a), (u1, v_b), (u0, v_b)])
            self._prim(pts, faces, uvs, mat)

    def glow_bell(self, frame, profile, seg):
        """Inner nozzle wall: V runs from the lip (dark) to the throat (lit) of the glow strip."""
        top, height = STRIPS["glow"]
        lengths = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(profile, profile[1:])]
        total, run = sum(lengths), 0.0
        for (a, b), length in zip(zip(profile, profile[1:]), lengths):
            va = 1.0 - (top + 2 + (height - 4) * run / total) / TEX
            run += length
            vb = 1.0 - (top + 2 + (height - 4) * run / total) / TEX
            pts, faces, uvs = [], [], []
            for i in range(seg + 1):
                th = 2 * math.pi * (i % seg) / seg
                pts += [frame.cyl(a[1], th, a[0]), frame.cyl(b[1], th, b[0])]
            for i in range(seg):
                j = i * 2
                faces.append([j, j + 2, j + 3, j + 1])
                uvs.append([(i / seg, va), ((i + 1) / seg, va), ((i + 1) / seg, vb), (i / seg, vb)])
            self._prim(pts, faces, uvs, HULL)

    def plate(self, frame, r, th0, th1, z0, z1, t=0.014, b=0.006, strip="plate", kth=3,
              mat=HULL, sink=0.006, fit=None, offset=None):
        """Curved bevelled shell on a cylinder of radius r; its skirt is buried below r."""
        R = r + t
        b = min(b, (z1 - z0) * 0.3, (th1 - th0) * R * 0.3, t * 0.9)
        db = b / R
        zs = [(z0, r - sink), (z0, R - b), (z0 + b, R), (z1 - b, R), (z1, R - b), (z1, r - sink)]
        ths = [(th0, r - sink), (th0, R - b)]
        ths += [(th0 + db + (th1 - th0 - 2 * db) * i / kth, R) for i in range(kth + 1)]
        ths += [(th1, R - b), (th1, r - sink)]
        if offset is None:
            offset = (self.rng.random(), self.rng.random())
        nz, nt = len(zs), len(ths)
        pts, coords = [], []
        zrun = [0.0]
        for i in range(1, nz):
            zrun.append(zrun[-1] + max(abs(zs[i][0] - zs[i - 1][0]), abs(zs[i][1] - zs[i - 1][1])))
        for i, (z, rz) in enumerate(zs):
            for th, rt in ths:
                pts.append(frame.cyl(min(rz, rt), th, z))
                coords.append((z - z0, (th - th0) * R))
        all_uv = self.strip_uv(strip, coords, offset=offset, fit=fit)
        faces, uvs = [], []
        for i in range(nz - 1):
            for j in range(nt - 1):
                # skip the buried corner quads where both directions are walls
                if i in (0, nz - 2) and j in (0, nt - 2):
                    continue
                a = i * nt + j
                q = [a, a + 1, a + nt + 1, a + nt]
                faces.append(q)
                uvs.append([all_uv[x] for x in q])
        self._prim(pts, faces, uvs, mat)

    def plating(self, frame, r, z_edges, n, th_off=0.0, gap=0.008, t=0.014, strip="plate",
                kth=2, skip=None, stagger=False, thj=0.0, th_range=None, b=0.006):
        """Ring of bevelled plates between consecutive z edges."""
        lo, hi = th_range or (0.0, 2 * math.pi)
        step = (hi - lo) / n
        for k in range(len(z_edges) - 1):
            off = th_off + lo + (step * 0.5 if stagger and k % 2 else 0.0)
            for i in range(n):
                if skip and skip(k, i):
                    continue
                g = gap / r
                jitter = self.rng.choice((-1, 0, 0, 1)) * thj
                self.plate(frame, r, off + i * step + g / 2, off + (i + 1) * step - g / 2,
                           z_edges[k] + gap / 2, z_edges[k + 1] - gap / 2,
                           t=t * (1.0 + jitter), strip=strip, kth=kth, b=b)

    def tube(self, path, radius, sides=6, strip="metal", mat=HULL, caps=True):
        """Sweep a polygon along a polyline."""
        n = len(path)
        tangents = []
        for i in range(n):
            a = norm(sub(path[i], path[i - 1])) if i else None
            b = norm(sub(path[i + 1], path[i])) if i < n - 1 else None
            tangents.append(norm(add(a, b)) if a and b else (a or b))
        ex = Frame.axis((0, 0, 0), tangents[0]).ex
        rings = []
        for i, p in enumerate(path):
            t = tangents[i]
            ex = norm(sub(ex, mul(t, dot(ex, t))))
            ey = cross(t, ex)
            rings.append([add(p, add(mul(ex, radius * math.cos(2 * math.pi * s / sides)),
                                     mul(ey, radius * math.sin(2 * math.pi * s / sides))))
                          for s in range(sides)])
        top, height = STRIPS[strip]
        circ = 2 * math.pi * radius * self.density
        span = min(circ, height - 6.0)
        off_u = self.rng.random()
        pts = [p for ring in rings for p in ring]
        faces, uvs = [], []
        run = 0.0
        for i in range(n - 1):
            seg_len = math.sqrt(dot(sub(path[i + 1], path[i]), sub(path[i + 1], path[i])))
            u0 = off_u + run * self.density / TEX
            run += seg_len
            u1 = off_u + run * self.density / TEX
            for s in range(sides):
                v0 = 1.0 - (top + 3 + span * s / sides) / TEX
                v1 = 1.0 - (top + 3 + span * (s + 1) / sides) / TEX
                a, b = i * sides + s, i * sides + (s + 1) % sides
                faces.append([a, b, b + sides, a + sides])
                uvs.append([(u0, v0), (u0, v1), (u1, v1), (u1, v0)])
        if caps:
            for ring_i, rev in ((0, True), (n - 1, False)):
                ids = [ring_i * sides + s for s in range(sides)]
                if rev:
                    ids.reverse()
                faces.append(ids)
                uvs.append(self.face_uv([pts[i] for i in ids], strip))
        self._prim(pts, faces, uvs, mat)

    def strut(self, a, b, radius, sides=4, strip="metal"):
        self.tube([a, b], radius, sides, strip, caps=False)

    def torus(self, frame, z, R, r, seg=64, sides=8, strip="metal", mat=HULL):
        # outer side is traversed towards +z so that faces point away from the tube
        prof = [(z + r * math.sin(2 * math.pi * i / sides), R + r * math.cos(2 * math.pi * i / sides))
                for i in range(sides + 1)]
        self.lathe(frame, prof, seg, strip, mat)

    def truss(self, a, b, half, bays, rad=0.008, brace=0.0055, up=(0, 1, 0)):
        """Square lattice girder from a to b."""
        f = Frame.axis(a, sub(b, a), up)
        length = math.sqrt(dot(sub(b, a), sub(b, a)))
        corners = [(-half, -half), (half, -half), (half, half), (-half, half)]
        for x, y in corners:
            self.tube([f.p(x, y, 0), f.p(x, y, length)], rad, 5, "metal", caps=True)
        for i in range(bays + 1):
            z = length * i / bays
            for c in range(4):
                x0, y0 = corners[c]
                x1, y1 = corners[(c + 1) % 4]
                self.strut(f.p(x0, y0, z), f.p(x1, y1, z), brace)
                if i < bays:
                    z1 = length * (i + 1) / bays
                    if i % 2:
                        self.strut(f.p(x0, y0, z), f.p(x1, y1, z1), brace * 0.85, 3)
                    else:
                        self.strut(f.p(x1, y1, z), f.p(x0, y0, z1), brace * 0.85, 3)

    def face_plate(self, frame, z, r0, r1, th0, th1, t=0.008, b=0.004, up=1, strip="plate", kth=2,
                   fit=None):
        """Bevelled annular sector lying on the plane z, raised towards up * ez."""
        g = Frame(frame.p(0, 0, z), frame.ex, mul(frame.ey, up), mul(frame.ez, up))
        if up < 0:
            th0, th1 = -th1, -th0
        rm = (r0 + r1) * 0.5
        db = b / rm
        rs = [(r0, -0.004), (r0, t - b), (r0 + b, t), (r1 - b, t), (r1, t - b), (r1, -0.004)]
        ths = [(th0, -0.004), (th0, t - b)]
        ths += [(th0 + db + (th1 - th0 - 2 * db) * i / kth, t) for i in range(kth + 1)]
        ths += [(th1, t - b), (th1, -0.004)]
        nr, nt = len(rs), len(ths)
        pts, coords = [], []
        for r, hr in rs:
            for th, ht in ths:
                pts.append(g.cyl(r, th, min(hr, ht)))
                coords.append(((th - th0) * rm, r - r0))
        uv = self.strip_uv(strip, coords, fit=fit)
        faces, uvs = [], []
        for i in range(nr - 1):
            for j in range(nt - 1):
                if i in (0, nr - 2) and j in (0, nt - 2):
                    continue
                a = i * nt + j
                q = [a, a + nt, a + nt + 1, a + 1]
                faces.append(q)
                uvs.append([uv[x] for x in q])
        self._prim(pts, faces, uvs, HULL)

    def sector(self, frame, loop, th0, th1, seg=2, strip="plate"):
        """Closed cross-section [(z, r)] revolved over a partial angle, with end caps."""
        self.lathe(frame, loop, seg, strip, th0=th0, th1=th1)
        for th, sign in ((th0, -1), (th1, 1)):
            pts = [frame.cyl(r, th, z) for z, r in loop[:-1]]
            n = (0.0, 0.0, 0.0)
            for i in range(len(pts)):
                n = add(n, cross(pts[i], pts[(i + 1) % len(pts)]))
            out = frame.d(-math.sin(th) * sign, math.cos(th) * sign, 0)
            if dot(n, out) < 0:
                pts.reverse()
            self.poly(pts, strip, along=frame.ez)

    # ---------------------------------------------------------------- output
    def to_object(self, materials, collection):
        o = self.origin
        conv = lambda p: (p[0] - o[0], -(p[2] - o[2]), p[1] - o[1])
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([conv(p) for p in self.verts], [], self.faces)
        me.update()
        uv = me.uv_layers.new(name="UVMap")
        flat = []
        for face_uv in self.uvs:
            for t in face_uv:
                flat.extend(t)
        uv.data.foreach_set("uv", flat)
        for m in materials:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", self.mats)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(50))
        if me.validate():
            print("WARNING: mesh repaired", self.name)
        ob = bpy.data.objects.new(self.name, me)
        ob.location = (o[0], -o[2], o[1])
        collection.objects.link(ob)
        mod = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
        mod.weight = 50
        return ob

    def tri_count(self):
        return sum(len(f) - 2 for f in self.faces)
