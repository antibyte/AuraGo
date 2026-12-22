"""Organic low-poly modelling: skeleton of soft masses -> one watertight skin (MIT).

Describe a body as tapered elliptical segments and ellipsoids (muscle masses),
get back one symmetric, evenly faceted ``solids.Solid`` with smooth skin weights.

    b = Body()
    b.segment((0,.5,.2), (0,.5,-.3), (.13,.15), (.09,.10), 'spine')
    b.segment((.1,.47,.22), (.1,.1,.2), .06, .032, 'front_R_upper', mirror='front_L_upper')
    skin = b.skin(2000)                       # Solid with .weights
    skin = split(skin, lambda p: p[:, 1] - .1)  # straight border at y = .1
    skin.paint('cream', lambda c, n: c.y < .1).into(g)

Author coordinates, +Y up, +Z forward. ``mirror`` adds the part on the other
side of X (give the other side's bone name); parts on the centre line omit it.
Everything is deterministic. A 2000-face animal takes about 10 s.
Recipes: fur regions = split + paint; features that must stay crisp or move on
their own (ears, paws, hooves, beak, jaw, eyes) are separate Solids fitted
into the skin with ``Solid.hit`` and given one bone.
"""
import numpy as np
import bpy
import bmesh
from mathutils import Vector
from solids import Solid


class Body:
    def __init__(self):
        self.masses = []   # (a, b, radii_a, radii_b, bone, blend, subtract)

    def segment(self, a, b, ra, rb, bone, blend=.04, mirror=None):
        """Tapered mass from a to b. Radii: number or (side, up).

        ``bone``: name, or (name_at_a, name_at_b) for a weight gradient.
        ``blend``: how far this mass melts into what is already there.
        """
        pair = lambda r: (r, r) if isinstance(r, (int, float)) else tuple(r)
        self.masses.append((np.array(a, float), np.array(b, float), pair(ra), pair(rb), bone, blend, False))
        if mirror:
            flip = np.array((-1.0, 1, 1))
            self.masses.append((np.array(a) * flip, np.array(b) * flip, pair(ra), pair(rb), mirror, blend, False))
        return self

    def blob(self, center, radii, bone, blend=.04, mirror=None):
        """Ellipsoid mass with radii (side, up, forward)."""
        self.masses.append((np.array(center, float), None, tuple(radii), None, bone, blend, False))
        if mirror:
            other = np.array(center, float) * (-1, 1, 1)
            self.masses.append((other, None, tuple(radii), None, mirror, blend, False))
        return self

    def carve(self, center, radii, blend=.01, mirror=False):
        """Ellipsoidal hollow (eye socket, mouth line, between toes)."""
        for flip in ((1,) if not mirror else (1, -1)):
            self.masses.append((np.array(center, float) * (flip, 1, 1), None, tuple(radii), None,
                                None, blend, True))
        return self

    # -- distance field -------------------------------------------------------

    @staticmethod
    def _distance(p, mass):
        a, b, ra, rb = mass[:4]
        if b is None:
            q, r, t = p - a, np.array(ra), np.zeros(len(p))
            r = np.broadcast_to(r, q.shape)
        else:
            axis = b - a
            length = np.linalg.norm(axis)
            u = axis / length
            side = np.array((1.0, 0, 0)) - u * u[0]
            if np.linalg.norm(side) < .2:
                side = np.array((0, 0, 1.0)) - u * u[2]
            side /= np.linalg.norm(side)
            up = np.cross(u, side)
            rel = p - a
            along = rel @ u
            t = np.clip(along / length, 0, 1)
            rx = ra[0] + (rb[0] - ra[0]) * t
            ry = ra[1] + (rb[1] - ra[1]) * t
            q = np.stack((rel @ side, rel @ up, along - t * length), 1)
            r = np.stack((rx, ry, np.minimum(rx, ry)), 1)
        k1 = np.linalg.norm(q / r, axis=1)
        k2 = np.linalg.norm(q / (r * r), axis=1)
        return k1 * (k1 - 1) / np.maximum(k2, 1e-9), t

    def field(self, p):
        """Signed distance of points (N x 3); negative inside."""
        value = np.full(len(p), 1e3)
        for mass in self.masses:
            d, _ = self._distance(p, mass)
            k = max(mass[5], 1e-4)
            if mass[6]:
                h = np.maximum(k - np.abs(-d - value), 0) / k
                value = np.maximum(value, -d) + h * h * k * .25
            else:
                h = np.maximum(k - np.abs(value - d), 0) / k
                value = np.minimum(value, d) - h * h * k * .25
        return value

    # -- surface --------------------------------------------------------------

    def _bounds(self):
        low, high = np.full(3, 1e9), np.full(3, -1e9)
        for a, b, ra, rb, _, blend, subtract in self.masses:
            if subtract:
                continue
            for point, r in ((a, ra), (a if b is None else b, ra if b is None else rb)):
                reach = max(r) + blend + .03
                low, high = np.minimum(low, point - reach), np.maximum(high, point + reach)
        return low, high

    def surface(self, cell=.01):
        """Raw dense quad skin (surface nets) as (vertices, quads)."""
        low, high = self._bounds()
        half = max(-low[0], high[0])
        low[0], high[0] = -(np.ceil(half / cell) + .5) * cell, (np.ceil(half / cell) + .5) * cell
        axes = [np.arange(low[i], high[i] + cell * .5, cell) for i in range(3)]
        shape = tuple(len(x) for x in axes)
        grid = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
        f = np.concatenate([self.field(chunk) for chunk in np.array_split(grid, 1 + len(grid) // 200000)])
        f = f.reshape(shape)
        inside = f < 0
        cells = tuple(n - 1 for n in shape)
        total = np.zeros(cells + (3,))
        count = np.zeros(cells)
        crossings = []
        for d in range(3):
            lo = [slice(None)] * 3
            hi = [slice(None)] * 3
            lo[d], hi[d] = slice(0, -1), slice(1, None)
            cross = inside[tuple(lo)] != inside[tuple(hi)]
            index = np.argwhere(cross)
            f0, f1 = f[tuple(lo)][cross], f[tuple(hi)][cross]
            point = low + index * cell
            point[:, d] += cell * f0 / (f0 - f1)
            others = [i for i in range(3) if i != d]
            around = []
            for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                c = index.copy()
                c[:, others[0]] -= du
                c[:, others[1]] -= dv
                around.append(c)
            for c in around:
                ok = np.all((c >= 0) & (c < np.array(cells)), axis=1)
                np.add.at(total, tuple(c[ok].T), point[ok])
                np.add.at(count, tuple(c[ok].T), 1)
            flip = inside[tuple(lo)][cross] ^ (d == 1)
            crossings.append((around, flip))
        used = count > 0
        ids = np.full(cells, -1)
        ids[used] = np.arange(used.sum())
        verts = total[used] / count[used][:, None]
        faces = []
        for around, flip in crossings:
            quad = np.stack([ids[tuple(np.clip(c, 0, np.array(cells) - 1).T)] for c in around], 1)
            quad[~flip] = quad[~flip][:, ::-1]
            faces.append(quad)
        return verts, np.concatenate(faces)

    def skin(self, faces=2000, cell=.01, method='quadriflow', smooth=6, paint='ivory', sigma=.022):
        """Watertight, X-symmetric, low-poly skin with weights.

        method 'quadriflow': even quad flow that follows the form (default).
        method 'collapse':   decimation; denser where curved, use for blocky
        or very lumpy bodies. ``faces`` is the target triangle count.
        ``sigma``: width of the weight blend between bones (metres).
        """
        verts, quads = self.surface(cell)
        mesh = bpy.data.meshes.new('sculpt.tmp')
        mesh.from_pydata(verts.tolist(), [], quads.tolist())
        obj = bpy.data.objects.new('sculpt.tmp', mesh)
        bpy.context.scene.collection.objects.link(obj)
        remesh = obj.modifiers.new('Watertight', 'REMESH')   # surface nets may pinch
        remesh.mode, remesh.voxel_size, remesh.use_smooth_shade = 'VOXEL', cell, False
        relax = obj.modifiers.new('Relax', 'SMOOTH')
        relax.factor, relax.iterations = .6, smooth
        graph = bpy.context.evaluated_depsgraph_get()
        dense = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
        obj.modifiers.clear()
        obj.data = dense
        bpy.data.meshes.remove(mesh)
        dense.calc_loop_triangles()
        total = len(dense.loop_triangles)
        result = None
        if method == 'quadriflow':
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            done = bpy.ops.object.quadriflow_remesh(
                use_mesh_symmetry=True, use_preserve_sharp=False, use_preserve_boundary=False,
                smooth_normals=False, mode='FACES', target_faces=faces // 2, seed=1)
            obj.data.calc_loop_triangles()
            if 'FINISHED' in done and len(obj.data.loop_triangles) < total / 3:
                result = obj.data.copy()
            else:
                print('sculpt: QuadriFlow failed, using collapse decimation')
        if result is None:
            modifier = obj.modifiers.new('Reduce', 'DECIMATE')
            modifier.ratio = faces / total
            modifier.use_symmetry, modifier.symmetry_axis = True, 'X'
            graph = bpy.context.evaluated_depsgraph_get()
            result = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
        bm = bmesh.new()
        bm.from_mesh(result)
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(data)
        bpy.data.meshes.remove(result)
        for v in bm.verts:
            if abs(v.co.x) < cell * .9:
                v.co.x = 0
        bmesh.ops.symmetrize(bm, input=list(bm.verts) + list(bm.edges) + list(bm.faces),
                             direction='X', dist=cell * .2)
        bm.verts.index_update()
        solid = Solid([v.co for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces], paint)
        bm.free()
        solid.weights = self.weights(solid, sigma)
        return solid

    def weights(self, solid, sigma=.022, relax=3):
        """Per-vertex {bone: weight} (max 4) from distances to the masses."""
        p = np.array([tuple(v) for v in solid.verts])
        bones = []
        for mass in self.masses:
            if not mass[6]:
                for name in ((mass[4],) if isinstance(mass[4], str) else mass[4]):
                    if name not in bones:
                        bones.append(name)
        distances, parts = [], []
        for mass in self.masses:
            if mass[6]:
                continue
            d, t = self._distance(p, mass)
            distances.append(d)
            parts.append((mass[4], t))
        distances = np.array(distances)
        closeness = np.exp(-(distances - distances.min(0)) / sigma)
        table = np.zeros((len(p), len(bones)))
        for (bone, t), w in zip(parts, closeness):
            if isinstance(bone, str):
                table[:, bones.index(bone)] = np.maximum(table[:, bones.index(bone)], w)
            else:
                s = t * t * (3 - 2 * t)
                for name, share in zip(bone, (1 - s, s)):
                    table[:, bones.index(name)] = np.maximum(table[:, bones.index(name)], w * share)
        table /= table.sum(1, keepdims=True)
        edges = np.array([(a, b) for f in solid.faces for a, b in zip(f, f[1:] + f[:1])])
        degree = np.bincount(edges[:, 0], minlength=len(p))[:, None]
        for _ in range(relax):
            total = np.zeros_like(table)
            np.add.at(total, edges[:, 0], table[edges[:, 1]])
            table = .5 * table + .5 * total / np.maximum(degree, 1)
        result = []
        for row in table:
            best = np.argsort(row)[::-1][:4]
            best = [i for i in best if row[i] > .03]
            norm = sum(row[i] for i in best)
            result.append({bones[i]: float(row[i] / norm) for i in best})
        return result


def split(solid, field, snap=.22):
    """Re-cut the mesh along field == 0 so colour borders are clean lines.

    ``field`` maps points (N x 3) to values; paint afterwards by the face centre
    sign. Vertices close to the line slide onto it, other edges are split, and
    weights are interpolated.
    """
    values = field(np.array([tuple(v) for v in solid.verts]))
    bm = bmesh.new()
    tags = bm.faces.layers.int.new('tag')        # layers first: adding them later
    origin = bm.verts.layers.int.new('origin')   # invalidates element references
    verts = [bm.verts.new(v) for v in solid.verts]
    for tag, face in enumerate(solid.faces):
        bm.faces.new([verts[i] for i in face])[tags] = tag
    weights = list(solid.weights) if solid.weights else [{}] * len(solid.verts)
    value = {}
    for i, v in enumerate(verts):
        v[origin] = i
        value[v] = float(values[i])
    online = set()
    crossing = [e for e in bm.edges if value[e.verts[0]] * value[e.verts[1]] < 0]
    for edge in crossing:
        a, b = edge.verts
        if a in online or b in online:
            continue
        t = value[a] / (value[a] - value[b])
        for v, other, amount in ((a, b, t), (b, a, 1 - t)):
            if amount < snap:
                v.co = v.co.lerp(other.co, amount)
                value[v] = 0.0
                online.add(v)
                break
    created = []
    for edge in [e for e in bm.edges if value[e.verts[0]] * value[e.verts[1]] < 0]:
        a, b = edge.verts
        t = value[a] / (value[a] - value[b])
        _, new = bmesh.utils.edge_split(edge, a, t)
        wa, wb = weights[a[origin]], weights[b[origin]]
        new[origin] = len(weights)
        weights.append({k: wa.get(k, 0) * (1 - t) + wb.get(k, 0) * t for k in set(wa) | set(wb)})
        value[new] = 0.0
        online.add(new)
        created.append(new)
    for face in list(bm.faces):
        marks = [v for v in face.verts if v in online]
        if len(marks) == 2 and not any(marks[1] in e.verts for e in marks[0].link_edges):
            bmesh.utils.face_split(face, marks[0], marks[1])
    bm.verts.index_update()
    result = Solid()
    result.verts = [v.co.copy() for v in bm.verts]
    result.faces = [[v.index for v in f.verts] for f in bm.faces]
    result.tags = [solid.tags[f[tags]] for f in bm.faces]
    result.weights = [weights[v[origin]] for v in bm.verts] if solid.weights else None
    bm.free()
    return result


def ellipsoid_field(center, radii):
    """Field for ``split``/painting: negative inside the ellipsoid."""
    center, radii = np.array(center), np.array(radii)
    return lambda p: (np.linalg.norm((p - center) / radii, axis=1) - 1) * radii.min()


def union(*fields):
    return lambda p: np.min([f(p) for f in fields], axis=0)


def inside(field, point):
    """Evaluate a field at one mathutils point (for paint predicates)."""
    return field(np.array([tuple(point)]))[0] < 0
