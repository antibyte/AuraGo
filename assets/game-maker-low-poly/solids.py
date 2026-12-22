"""Hard-surface modelling helpers for the low-poly packs (MIT).

Everything is in author coordinates: metres, +Y up, +Z forward, +X to the side.
A ``Solid`` is a small polygon mesh that remembers one (paint, material) pair per
face, so colours survive bevels, booleans, cuts and insets. Build it, shape it,
then write it into a ``geometry.Mesh`` with ``into``.

    body = box((0, .5, 0), (1, 1, 1), 'teal').bevel(.04)
    body = body.difference(box((0, .5, .5), (.6, .4, .2), 'ink'))  # dark recess
    body.inset(lambda c, n: n.x > .9, .08, depth=-.02, paint='navy', rim='steel')
    body.jitter(.04).into(g)

Rules built in: booleans are exact and cleaned; panels, windows and stripes are
cut INTO a surface (never laid on top), so nothing can z-fight. When you place
separate solids yourself, let them interpenetrate by a few millimetres; never
let two faces lie in the same plane.

Predicates ``where(center, normal)`` receive two mathutils Vectors.
Face indices are not stable across operations, so always select by predicate.
"""
from math import cos, sin, tau, pi, radians, floor
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon
from catalog import PALETTE

AXES = {'X': 0, 'Y': 1, 'Z': 2}


# -- colour -------------------------------------------------------------------

def tone(paint, factor):
    """Lighter (>1) or darker (<1) variant of a palette name or hex colour.

        tone('teal', .85)  ->  '#40857f'
    """
    value = PALETTE.get(paint, paint).lstrip('#')
    rgb = (min(255, max(0, round(int(value[i:i + 2], 16) * factor))) for i in (0, 2, 4))
    return '#%02x%02x%02x' % tuple(rgb)


def noise(point, seed=0):
    """Deterministic 0..1 value per position, identical on both sides of X."""
    x, y, z = abs(point[0]), point[1], point[2]
    value = sin(round(x, 3) * 127.1 + round(y, 3) * 311.7 + round(z, 3) * 74.7 + seed * 19.3) * 43758.5453
    return value - floor(value)


class Solid:
    """Polygon mesh with per-face paint/material and optional per-vertex weights."""

    def __init__(self, vertices=(), faces=(), paint='ivory', material=0, weights=None):
        self.verts = [Vector(v) for v in vertices]
        self.faces = [list(f) for f in faces]
        paints = [paint] * len(self.faces) if isinstance(paint, str) else list(paint)
        mats = [material] * len(self.faces) if isinstance(material, int) else list(material)
        assert len(paints) == len(self.faces) == len(mats), 'one paint and material per face'
        self.tags = list(zip(paints, mats))
        self.weights = weights

    # -- basics ---------------------------------------------------------------

    def copy(self):
        other = Solid()
        other.verts = [v.copy() for v in self.verts]
        other.faces = [list(f) for f in self.faces]
        other.tags = list(self.tags)
        other.weights = [dict(w) for w in self.weights] if self.weights else None
        return other

    def add(self, *others):
        """Concatenate other solids into this one (no boolean, shells may overlap)."""
        for other in others:
            start = len(self.verts)
            if self.weights or other.weights:
                self.weights = (self.weights or [{}] * start) + (other.weights or [{}] * len(other.verts))
            self.verts += [v.copy() for v in other.verts]
            self.faces += [[start + i for i in f] for f in other.faces]
            self.tags += other.tags
        return self

    def move(self, offset):
        offset = Vector(offset)
        for v in self.verts:
            v += offset
        return self

    def scale(self, factors, about=(0, 0, 0)):
        about = Vector(about)
        for v in self.verts:
            for i in range(3):
                v[i] = about[i] + (v[i] - about[i]) * factors[i]
        if factors[0] * factors[1] * factors[2] < 0:
            self.faces = [f[::-1] for f in self.faces]
        return self

    def rotate(self, angle, axis='Y', about=(0, 0, 0)):
        """Rotate by ``angle`` radians around 'X', 'Y', 'Z' or a vector."""
        matrix = Matrix.Rotation(angle, 3, Vector([1 if i == AXES[axis] else 0 for i in range(3)])
                                 if isinstance(axis, str) else Vector(axis))
        about = Vector(about)
        self.verts = [about + matrix @ (v - about) for v in self.verts]
        return self

    def transform(self, matrix, offset=(0, 0, 0)):
        offset = Vector(offset)
        self.verts = [matrix @ v + offset for v in self.verts]
        return self

    def mirrored(self):
        """Copy mirrored over X, winding kept outward."""
        return self.copy().scale((-1, 1, 1))

    def pair(self):
        """This solid plus its mirror image (left and right parts)."""
        return self.add(self.mirrored())

    def center(self, index):
        face = self.faces[index]
        return sum((self.verts[i] for i in face), Vector()) / len(face)

    def normal(self, index):
        return self.normal_of(self.faces[index])

    def normal_of(self, face):
        n = Vector()
        for a, b in zip(face, face[1:] + face[:1]):
            p, q = self.verts[a], self.verts[b]
            n += Vector(((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)))
        return n.normalized()

    def bounds(self):
        return (Vector([min(v[i] for v in self.verts) for i in range(3)]),
                Vector([max(v[i] for v in self.verts) for i in range(3)]))

    def hit(self, origin, direction):
        """Ray cast onto the surface -> (point, normal) or (None, None).

        Use it to seat details exactly: handles, lamps, bolts, eyes.
        point, normal = body.hit((2, .9, .1), (-1, 0, 0))
        """
        tree = BVHTree.FromPolygons(self.verts, self.faces)
        point, normal, _, _ = tree.ray_cast(Vector(origin), Vector(direction))
        return point, normal

    def data(self):
        """Plain (vertices, faces) for ``Mesh.add`` or other code."""
        return [tuple(v) for v in self.verts], [tuple(f) for f in self.faces]

    def triangles(self):
        return sum(len(f) - 2 for f in self.faces)

    # -- painting -------------------------------------------------------------

    def paint(self, paint, where=None, material=None):
        """Recolour faces. ``paint`` may be a function (center, normal) -> paint.

            roof.paint('navy', lambda c, n: n.y > .7)
        """
        for i, (old, mat) in enumerate(self.tags):
            c, n = self.center(i), self.normal(i)
            if where and not where(c, n):
                continue
            new = paint(c, n) if callable(paint) else paint
            self.tags[i] = (new or old, mat if material is None else material)
        return self

    def jitter(self, amount=.035, seed=0, where=None):
        """Small deterministic tone shifts between neighbouring facets."""
        steps = (1 - amount, 1, 1 + amount)
        for i, (paint, mat) in enumerate(self.tags):
            c = self.center(i)
            if mat < 3 and (not where or where(c, self.normal(i))):
                self.tags[i] = (tone(paint, steps[int(noise(c, seed) * 3) % 3]), mat)
        return self

    def gradient(self, low, high, strength=.12, levels=6):
        """Darken towards y=low, lighten towards y=high (quantised)."""
        for i, (paint, mat) in enumerate(self.tags):
            t = min(1, max(0, (self.center(i).y - low) / (high - low)))
            self.tags[i] = (tone(paint, 1 - strength / 2 + strength * round(t * levels) / levels), mat)
        return self

    # -- bmesh round trip -----------------------------------------------------

    def to_bm(self):
        """Return (bmesh, palette); face.material_index indexes the palette."""
        palette = list(dict.fromkeys(self.tags))
        lookup = {tag: i for i, tag in enumerate(palette)}
        bm = bmesh.new()
        verts = [bm.verts.new(v) for v in self.verts]
        for face, tag in zip(self.faces, self.tags):
            try:
                bm.faces.new([verts[i] for i in face]).material_index = lookup[tag]
            except ValueError:
                pass  # duplicate face
        bm.normal_update()
        return bm, palette

    def from_bm(self, bm, palette, free=True):
        bm.verts.index_update()
        self.verts = [v.co.copy() for v in bm.verts]
        self.faces = [[v.index for v in f.verts] for f in bm.faces]
        self.tags = [palette[min(f.material_index, len(palette) - 1)] for f in bm.faces]
        self.weights = None
        if free:
            bm.free()
        return self

    def clean(self, merge=.0004, flat=0):
        """Merge doubles, drop slivers and loose vertices.

        ``flat`` (degrees) additionally dissolves nearly coplanar neighbours of
        the same colour; leave it 0 for surfaces whose facets you designed.
        """
        bm, palette = self.to_bm()
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=merge)
        bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=merge)
        if flat:
            bmesh.ops.dissolve_limit(bm, angle_limit=radians(flat), verts=list(bm.verts),
                                     edges=list(bm.edges), delimit={'MATERIAL', 'NORMAL'})
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
        return self.from_bm(bm, palette)

    def recalc(self):
        """Point all normals outwards (closed shells only)."""
        bm, palette = self.to_bm()
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        return self.from_bm(bm, palette)

    # -- bevel / boolean ------------------------------------------------------

    def bevel(self, width, segments=1, angle=35, where=None, paint=None):
        """Chamfer edges sharper than ``angle`` degrees.

        ``where(midpoint, normal)`` limits the edges; ``paint`` recolours the new
        strips (edge wear / trim). 1 segment reads crisp, 2 reads soft.
        """
        bm, palette = self.to_bm()
        edges = []
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0) > radians(angle):
                mid = (e.verts[0].co + e.verts[1].co) / 2
                n = (e.link_faces[0].normal + e.link_faces[1].normal).normalized()
                if not where or where(mid, n):
                    edges.append(e)
        if edges:
            out = bmesh.ops.bevel(bm, geom=edges, offset=width, segments=segments, profile=.5,
                                  affect='EDGES', clamp_overlap=True, offset_type='OFFSET')
            if paint:
                tag = (paint, palette[0][1])
                if tag not in palette:
                    palette.append(tag)
                for f in out['faces']:
                    f.material_index = palette.index(tag)
        return self.from_bm(bm, palette)

    def _boolean(self, others, operation):
        others = [others] if isinstance(others, Solid) else list(others)
        result = self.copy()
        for other in others:
            palette = list(dict.fromkeys(result.tags + other.tags))
            objects = []
            for solid in (result, other):
                mesh = bpy.data.meshes.new('solids.tmp')
                mesh.from_pydata(solid.verts, [], solid.faces)
                # Empty material slots collapse to one; a face attribute survives.
                tint = mesh.attributes.new('tint', 'INT', 'FACE')
                tint.data.foreach_set('value', [palette.index(tag) for tag in solid.tags])
                obj = bpy.data.objects.new('solids.tmp', mesh)
                bpy.context.scene.collection.objects.link(obj)
                objects.append(obj)
            base, cutter = objects
            modifier = base.modifiers.new('Boolean', 'BOOLEAN')
            modifier.solver, modifier.operation, modifier.object = 'EXACT', operation, cutter
            modifier.use_self = True
            graph = bpy.context.evaluated_depsgraph_get()
            mesh = bpy.data.meshes.new_from_object(base.evaluated_get(graph))
            result.verts = [v.co.copy() for v in mesh.vertices]
            result.faces = [list(p.vertices) for p in mesh.polygons]
            result.tags = [palette[x.value] for x in mesh.attributes['tint'].data]
            result.weights = None
            for obj in objects:
                data = obj.data
                bpy.data.objects.remove(obj, do_unlink=True)
                bpy.data.meshes.remove(data)
            bpy.data.meshes.remove(mesh)
            result.clean()
        return result

    def union(self, *others):
        """Exact union; the shells become one watertight skin."""
        return self._boolean(others, 'UNION')

    def difference(self, *others):
        """Cut others out; new faces take the CUTTER's paint (dark liners)."""
        return self._boolean(others, 'DIFFERENCE')

    def intersect(self, other):
        return self._boolean(other, 'INTERSECT')

    # -- surface editing ------------------------------------------------------

    def cut(self, point, normal, where=None):
        """Slice faces along a plane (only faces whose centre passes ``where``).

        Use it to get straight colour borders: cut, then ``paint``.
        """
        bm, palette = self.to_bm()
        faces = [f for f in bm.faces if not where or where(f.calc_center_median(), f.normal)]
        geom = faces + list({e for f in faces for e in f.edges}) + list({v for f in faces for v in f.verts})
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=Vector(point), plane_no=Vector(normal), dist=.0004)
        return self.from_bm(bm, palette)

    def region(self, outline, axis='X', where=None):
        """Cut a 2D polygon INTO the surface and return a predicate for its inside.

        axis 'X': outline points are (z, y); 'Y': (x, z); 'Z': (x, y).
        ``where`` limits which side of the model is touched, for example
        ``lambda c, n: n.x > .5``. The predicate plugs into paint/inset/take:

            door = body.region([(.8, .4), (-.1, .4), (-.1, .9), (.8, .9)], 'X', right)
            body.inset(door, .008, paint=None, rim='ink')   # shut line
        """
        u, v = {'X': (2, 1), 'Y': (0, 2), 'Z': (0, 1)}[axis]
        for (au, av), (bu, bv) in zip(outline, outline[1:] + outline[:1]):
            point, edge = Vector(), Vector()
            point[u], point[v] = au, av
            edge[u], edge[v] = bu - au, bv - av
            view = Vector([1 if i == AXES[axis] else 0 for i in range(3)])
            normal = edge.cross(view).normalized()
            self._cut_crossing(point, normal, where, (u, v), outline)

        def inside(c, n):
            if where and not where(c, n):
                return False
            return point_in(outline, (c[u], c[v]))
        return inside

    def _cut_crossing(self, point, normal, near, plane, outline):
        """Cut only faces that the outline segment actually runs through."""
        u, v = plane
        bm, palette = self.to_bm()
        faces = []
        segments = list(zip(outline, outline[1:] + outline[:1]))
        for f in bm.faces:
            pts = [(l.vert.co[u], l.vert.co[v]) for l in f.loops]
            if near and not near(f.calc_center_median(), f.normal):
                continue
            lo = (min(p[0] for p in pts), min(p[1] for p in pts))
            hi = (max(p[0] for p in pts), max(p[1] for p in pts))
            for a, b in segments:
                d = Vector((0, 0, 0))
                d[u], d[v] = b[0] - a[0], b[1] - a[1]
                q = Vector((0, 0, 0))
                q[u], q[v] = a
                if abs((q - point).dot(normal)) > 1e-5 or abs(d.normalized().dot(normal)) > 1e-4:
                    continue
                if (max(a[0], b[0]) > lo[0] and min(a[0], b[0]) < hi[0] or a[0] == b[0] and lo[0] < a[0] < hi[0]) and \
                   (max(a[1], b[1]) > lo[1] and min(a[1], b[1]) < hi[1] or a[1] == b[1] and lo[1] < a[1] < hi[1]):
                    faces.append(f)
                    break
        if faces:
            geom = faces + list({e for f in faces for e in f.edges}) + list({w for f in faces for w in f.verts})
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=point, plane_no=normal, dist=.0004)
        self.from_bm(bm, palette)

    def inset(self, where, width, depth=0, paint=None, rim=None, material=None,
              rim_material=None, individual=False):
        """Panel in the surface: shrink the selected region, sink or raise it.

        Windows: inset(glass, .04, depth=-.015, paint='#1d3442', material=2,
        rim='ink'). Shut lines: inset(door, .007, rim='ink'). Vents, hatches,
        lamp housings and number plates all come from this one call.
        """
        bm, palette = self.to_bm()
        faces = [f for f in bm.faces if where(f.calc_center_median(), f.normal)]
        if not faces:
            bm.free()
            return self

        def slot(face, new_paint, new_material):
            old = palette[face.material_index]
            tag = (new_paint or old[0], old[1] if new_material is None else new_material)
            if tag not in palette:
                palette.append(tag)
            face.material_index = palette.index(tag)

        if individual:
            out = bmesh.ops.inset_individual(bm, faces=faces, thickness=width, depth=depth,
                                             use_even_offset=True)
        else:
            out = bmesh.ops.inset_region(bm, faces=faces, thickness=width, depth=depth,
                                         use_even_offset=True, use_boundary=True)
        for f in faces:
            slot(f, paint, material)
        if rim or rim_material is not None:
            for f in out['faces']:
                slot(f, rim, rim_material)
        return self.from_bm(bm, palette)

    def take(self, where):
        """Remove the selected faces and return them as their own (open) Solid."""
        taken = self.copy()
        flags = [bool(where(self.center(i), self.normal(i))) for i in range(len(self.faces))]
        for solid, keep in ((taken, True), (self, False)):
            solid.faces = [f for f, flag in zip(solid.faces, flags) if flag == keep]
            solid.tags = [t for t, flag in zip(solid.tags, flags) if flag == keep]
            solid.weights = None
            used = sorted({i for f in solid.faces for i in f})
            remap = {old: new for new, old in enumerate(used)}
            solid.verts = [solid.verts[i] for i in used]
            solid.faces = [[remap[i] for i in f] for f in solid.faces]
        return taken

    def thicken(self, offset, paint=None, rim=None):
        """Give an open shell a back side: copy shifted by ``offset``, edges bridged.

        This is the solidify for sheet metal (doors, lids, leaves, flaps).
        ``paint`` colours the back, ``rim`` the edge strip.
        """
        offset = Vector(offset)
        count = len(self.verts)
        directed = {}
        for face, tag in zip(self.faces, self.tags):
            for a, b in zip(face, face[1:] + face[:1]):
                directed[(a, b)] = tag
        self.verts += [v + offset for v in self.verts[:count]]
        back = [[count + i for i in f[::-1]] for f in self.faces]
        back_tags = [(paint or t[0], t[1]) for t in self.tags]
        walls, wall_tags = [], []
        for (a, b), tag in directed.items():
            if (b, a) not in directed:
                walls.append([b, a, a + count, b + count])
                wall_tags.append((rim or tag[0], tag[1]))
        self.faces += back + walls
        self.tags += back_tags + wall_tags
        return self

    def open_into(self, axis, value, paint='ink', material=0):
        """Close the holes left by ``take`` with a recess down to a plane.

        Walls run from the hole edge to ``axis = value`` and a floor caps them:
        an open door or lid shows an interior instead of the inside of nothing.
        """
        bm, palette = self.to_bm()
        tag = (paint, material)
        if tag not in palette:
            palette.append(tag)
        index = AXES[axis]
        boundary = [e for e in bm.edges if e.is_boundary]
        out = bmesh.ops.extrude_edge_only(bm, edges=boundary)
        verts = [g for g in out['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in verts:
            v.co[index] = value
        ring = [g for g in out['geom'] if isinstance(g, bmesh.types.BMEdge)]
        walls = [f for f in bm.faces if any(v in verts for v in f.verts)]
        cap = bmesh.ops.holes_fill(bm, edges=ring, sides=0)['faces']
        for f in walls + cap:
            f.material_index = palette.index(tag)
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.001)
        bmesh.ops.dissolve_degenerate(bm, edges=list(bm.edges), dist=.001)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        return self.from_bm(bm, palette)

    # -- output ---------------------------------------------------------------

    def _sound_faces(self):
        """Faces for export: n-gons triangulated here and needle triangles flipped
        away (cuts and booleans leave points in straight lines, which the exporter
        would turn into slivers). Vertices and their order stay untouched."""
        bm = bmesh.new()
        layer = bm.faces.layers.int.new('tag')
        verts = [bm.verts.new(v) for v in self.verts]
        for index, face in enumerate(self.faces):
            try:
                bm.faces.new([verts[i] for i in face])[layer] = index
            except ValueError:
                pass
        bm.normal_update()

        def bent(face):
            return len(face.verts) > 4 or len(face.verts) == 4 and any(
                loop.calc_angle() > 3.1 for loop in face.loops)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if bent(f)], quad_method='BEAUTY',
                              ngon_method='BEAUTY')
        for _ in range(8):
            flipped = 0
            for face in list(bm.faces):
                if not face.is_valid or len(face.verts) != 3:
                    continue
                edge = max(face.edges, key=lambda e: e.calc_length())
                if face.calc_area() * 2 > .0003 * edge.calc_length() or len(edge.link_faces) != 2:
                    continue
                other = next(f for f in edge.link_faces if f != face)
                if len(other.verts) > 3:
                    bmesh.ops.triangulate(bm, faces=[other])
                if bmesh.utils.edge_rotate(edge, True):
                    flipped += 1
            if not flipped:
                break
        bm.verts.index_update()
        faces = [[v.index for v in f.verts] for f in bm.faces]
        tags = [self.tags[f[layer]] for f in bm.faces]
        bm.free()
        return faces, tags

    def into(self, g, part=None, bone=None, weights=None):
        """Write into a geometry.Mesh (current part/bone unless given)."""
        if part:
            g.part = part
        if bone:
            g.bone = bone
        vertices, faces = self.data()
        weights = weights or self.weights
        faces, tags = self._sound_faces()
        g.add(vertices, faces, [t[0] for t in tags], material=[t[1] for t in tags],
              weights=weights)
        return self


def point_in(polygon, point):
    x, y = point
    inside = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1]):
        if (ay > y) != (by > y) and x < ax + (y - ay) / (by - ay) * (bx - ax):
            inside = not inside
    return inside


# -- constructors -------------------------------------------------------------

def solid(vertices, faces, paint='ivory', material=0, weights=None):
    return Solid(vertices, faces, paint, material, weights)


def box(center, size, paint='ivory', bevel=0, segments=1, material=0, rotation=None):
    """Box, optionally chamfered: box((0,1,0), (2,.4,1), 'red', bevel=.03)."""
    hx, hy, hz = (s / 2 for s in size)
    v = [(x, y, z) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    result = Solid(v, f, paint, material)
    if bevel:
        result.bevel(min(bevel, min(size) * .45), segments, angle=20)
    if rotation:
        result.transform(rotation)
    return result.move(center)


def superellipse(half_w, half_h, sides=16, power=.7, center=(0, 0), half_h_bottom=None):
    """Closed (u, v) ring; power < 1 squares it, 1 is an ellipse, > 1 pinches.

    ``half_h_bottom`` gives a flatter or deeper lower half.
    """
    def p(x):
        return (-1 if x < 0 else 1) * abs(x) ** power
    ring = []
    for i in range(sides):
        a = tau * (i + .5) / sides - pi / 2
        h = half_h if sin(a) >= 0 or half_h_bottom is None else half_h_bottom
        ring.append((center[0] + half_w * p(cos(a)), center[1] + h * p(sin(a))))
    return ring


def mirrored_ring(half):
    """Full ring from a right-hand profile running bottom centre -> top centre.

    mirrored_ring([(0,0), (.8,0), (.9,.4), (.6,.9), (0,1)])
    """
    left = [(-x, y) for x, y in reversed(half) if abs(x) > 1e-9]
    return list(half) + left


def loft(stations, rings, paint='ivory', axis='Z', material=0, caps=True):
    """Skin equally long (u, v) rings placed at stations along an axis.

    axis 'Z': u=x, v=y (car bodies, fuselages, hulls). 'Y': u=x, v=z (towers,
    bottles). 'X': u=z, v=y. ``paint`` may be a list with one colour per band.
    """
    n = len(rings[0])
    assert all(len(r) == n for r in rings) and len(stations) == len(rings)
    place = {'Z': lambda u, v, s: (u, v, s), 'Y': lambda u, v, s: (u, s, v),
             'X': lambda u, v, s: (s, v, u)}[axis]
    verts = [place(u, v, s) for s, ring in zip(stations, rings) for u, v in ring]
    bands = [paint] * (len(stations) - 1) if isinstance(paint, str) else list(paint)
    faces, paints = [], []
    for i in range(len(stations) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            faces.append((a, b, b + n, a + n))
            paints.append(bands[i])
    if caps:
        faces += [tuple(reversed(range(n))), tuple(range(len(verts) - n, len(verts)))]
        paints += [bands[0], bands[-1]]
    result = Solid(verts, faces, paints, material)
    return result.clean(1e-5).recalc() if caps else result


def lathe(profile, sides=16, paint='ivory', axis='Y', center=(0, 0, 0), material=0, closed=False):
    """Revolve (radius, height) points around an axis.

    Radius 0 closes an end with a point. ``closed`` joins last to first
    (rings, tyres). ``paint``/``material`` may be one value per profile band.
    """
    count = len(profile) - (0 if closed else 1)
    paints = [paint] * count if isinstance(paint, str) else list(paint)
    mats = [material] * count if isinstance(material, int) else list(material)
    assert len(paints) == count and len(mats) == count
    place = {'Y': lambda x, h, z: (x, h, -z), 'X': lambda x, h, z: (h, x, z),
             'Z': lambda x, h, z: (x, z, h)}[axis]
    verts, rows = [], []
    for radius, height in profile:
        if radius < 1e-6:
            rows.append([len(verts)])
            verts.append(place(0, height, 0))
        else:
            rows.append(list(range(len(verts), len(verts) + sides)))
            verts += [place(radius * cos(tau * i / sides), height, radius * sin(tau * i / sides))
                      for i in range(sides)]
    faces, face_paints, face_mats = [], [], []
    for k in range(count):
        a, b = rows[k], rows[(k + 1) % len(rows)]
        for i in range(sides):
            j = (i + 1) % sides
            face = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
            face = list(dict.fromkeys(face))
            if len(face) > 2:
                faces.append(face)
                face_paints.append(paints[k])
                face_mats.append(mats[k])
    if not closed:
        for row, at in ((rows[0], 0), (rows[-1], -1)):
            if len(row) > 1:
                faces.append(row if at == -1 else row[::-1])
                face_paints.append(paints[at])
                face_mats.append(mats[at])
    return Solid(verts, faces, face_paints, face_mats).recalc().move(center)


def spline(points, steps):
    """Catmull-Rom through the points, ``steps`` pieces per span."""
    p = [Vector(x) for x in points]
    if steps < 2 or len(p) < 3:
        return p
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(steps):
            t = i / steps
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                             + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return out


def tube(path, radius, paint='steel', sides=8, smooth=1, caps=True, material=0, flat=1, closed=False):
    """Sweep a round or flattened section along a path.

    ``radius``: number, or list spread along the path (taper, bulges). ``smooth``
    > 1 rounds the path. ``flat`` scales the section's second axis (straps).

        tube([(0,0,0), (0,.4,0), (.3,.6,0)], [.06, .05, .02], 'wood', smooth=4)
    """
    if closed:
        points = spline(list(path[-1:]) + list(path) + list(path[:2]), smooth)
        points = points[smooth:-smooth * 2] if smooth > 1 else [Vector(x) for x in path]
    else:
        points = spline(path, smooth)
    radii = [radius] if not isinstance(radius, (list, tuple)) else list(radius)

    def at(t):
        x = t * (len(radii) - 1)
        i = min(int(x), max(0, len(radii) - 2))
        return radii[0] if len(radii) == 1 else radii[i] + (radii[i + 1] - radii[i]) * (x - i)

    count = len(points)
    tangents = []
    for i in range(count):
        a = points[(i - 1) % count] if closed or i else points[i]
        b = points[(i + 1) % count] if closed or i < count - 1 else points[i]
        tangents.append((b - a).normalized())
    side = tangents[0].orthogonal().normalized()
    if abs(tangents[0].x) < .9:  # keep the first axis horizontal where possible
        side = (Vector((1, 0, 0)) - tangents[0] * tangents[0].x).normalized()
    verts = []
    for i, (p, t) in enumerate(zip(points, tangents)):
        if i:
            side = tangents[i - 1].rotation_difference(t) @ side
        up = t.cross(side).normalized()
        r = at(i / max(1, count - 1))
        verts += [p + side * (r * cos(tau * k / sides)) + up * (r * flat * sin(tau * k / sides))
                  for k in range(sides)]
    faces = []
    for i in range(count if closed else count - 1):
        j = (i + 1) % count
        faces += [(i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides, j * sides + k)
                  for k in range(sides)]
    if caps and not closed:
        faces += [tuple(reversed(range(sides))), tuple(range((count - 1) * sides, count * sides))]
    return Solid(verts, faces, paint, material)


def extrude(outline, low, high, paint='ivory', axis='X', material=0, bevel=0, segments=1):
    """Prism from any simple 2D polygon between two planes of an axis.

    axis 'X': outline (z, y); 'Y': (x, z); 'Z': (x, y). Concave outlines work.
    """
    place = {'X': lambda u, v, s: (s, v, u), 'Y': lambda u, v, s: (u, s, v),
             'Z': lambda u, v, s: (u, v, s)}[axis]
    n = len(outline)
    verts = [place(u, v, s) for s in (low, high) for u, v in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    faces += [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    result = Solid(verts, faces, paint, material).recalc()
    if bevel:
        result.bevel(bevel, segments, angle=25)
    return result


def around(item, count, axis='Y', center=(0, 0, 0), start=0):
    """``count`` rotated copies joined into one solid (spokes, bolts, petals)."""
    result = Solid()
    for i in range(count):
        result.add(item.copy().rotate(start + tau * i / count, axis, center))
    return result


def array(item, count, step):
    """``count`` shifted copies joined into one solid (slats, ribs, treads)."""
    result = Solid()
    for i in range(count):
        result.add(item.copy().move(Vector(step) * i))
    return result
