"""Levels of detail that keep what is visible at a distance (MIT).

A plain decimation only knows shape: it dissolves painted stripes and windows,
opens holes in thin boards and turns posts into splinters. ``Reducer`` measures
every step as *changed picture area* instead, in pixels of the distance at which
the runtime shows the level. Shape, paint borders and the shading of the flat
faces all count, and a small piece is dropped as a whole before it degrades. A
dropped tile, shutter or rivet hands its colour to the surface behind it, and its
equals go with it, so no grid or row of stripes stays behind with gaps.

The triangle target is a wish: a level stops earlier where the next step would show.

Vertices only ever move onto other vertices of the same piece, so skin weights stay
exact and straight tile borders do not drift. Surfaces that no distant viewer can
see (undersides of roof tiles, backs of inlaid stones) are left out first.
"""
from heapq import heapify, heappop, heappush
from math import cos, sin, sqrt
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np
from ao import HIDEABLE

PIXELS = (0, 120, 50)        # size of a model on screen when the level appears
LIMIT = (0, 3, 2)            # changed pixels a single step may cost
WORTH = .9                   # a level keeps at most this share of the level before ...
LAST = 8                     # ... or its limit rises in steps until it has passed this
CONTRAST = {'poly.glass': .25, 'poly.metal': .15}


def buried(objects, movers, size):
    """Per object the triangles (as loop triangle indices) no outside viewer sees.

    Moving parts and removable layers hide nothing but themselves, so an opened
    door or a lifted roof never uncovers a hole.
    """
    bpy.context.view_layer.update()

    def moves(obj):
        while obj:
            if obj.name in movers:
                return True
            obj = obj.parent
        return False

    shapes = []
    for obj in objects:
        obj.data.calc_loop_triangles()
        shift = obj.matrix_world.translation
        shapes.append(([v.co + shift for v in obj.data.vertices],
                       [tuple(t.vertices) for t in obj.data.loop_triangles]))
    loose = [moves(obj) or obj.name.split('__')[-1] in HIDEABLE for obj in objects]

    def tree(picked):
        points, faces = [], []
        for p, f in picked:
            faces += [tuple(v + len(points) for v in face) for face in f]
            points += p
        return BVHTree.FromPolygons(points, faces) if faces else None

    static = [shape for shape, free in zip(shapes, loose) if not free]
    whole = tree(static)
    rays = [Vector((cos(k * 2.399963) * sqrt(1 - z * z), sin(k * 2.399963) * sqrt(1 - z * z), z))
            for k, z in ((k, 1 - (2 * k + 1) / 160) for k in range(160))]
    result = []
    for obj, (points, faces), free in zip(objects, shapes, loose):
        moving = moves(obj)
        bvh = whole if not free else tree([(points, faces)] if moving else static + [(points, faces)])
        used = {}
        for face in faces:
            for i in range(3):
                key = tuple(sorted((face[i], face[i - 1])))
                used[key] = used.get(key, 0) + 1
        rim = {v for key, n in used.items() if n == 1 for v in key}
        hidden = set()
        for index, face in enumerate(faces):
            a, b, c = (points[v] for v in face)
            normal = (b - a).cross(c - a)
            if normal.length < 1e-12:
                continue
            normal.normalize()
            lift = max(1e-4, .02 * min((a - b).length, (b - c).length, (c - a).length))
            sides = (1, -1) if rim.intersection(face) else (1,)      # sheets show both sides
            # A big face may peep out in a narrow strip only: sample it finely.
            n = min(16, 2 + int(max((a - b).length, (b - c).length, (c - a).length) / size * 40))
            spots = [(a * (3*i + 1) + b * (3*j + 1) + c * (3*(n - i - j) - 2)) / (3 * n)
                     for i in range(n) for j in range(n - i)]
            if not any(bvh.ray_cast(spot + normal * (side * lift), ray)[0] is None
                       for side in sides for spot in spots for ray in rays if ray.dot(normal) * side > .03):
                hidden.add(index)
        result.append(hidden - covered(points, faces, hidden, bvh, size))
    return result


def covered(points, faces, hidden, bvh, size):
    """Large hidden faces right behind another part, such as the end of an armrest behind its panel.

    They stay: the panel gets simpler later on, and a gap must not show the inside.
    """
    edges, normals = {}, {}
    for index, face in enumerate(faces):
        a, b, c = (points[v] for v in face)
        normals[index] = (b - a).cross(c - a)
        for i in range(3):
            edges.setdefault(tuple(sorted((face[i], face[i - 1]))), []).append(index)
    kept, seen = set(), set()
    for start in sorted(hidden):
        if start in seen or normals[start].length < 1e-12:
            continue
        flat, stack, outside = {start}, [start], False
        while stack:
            index = stack.pop()
            for i in range(3):
                for other in edges[tuple(sorted((faces[index][i], faces[index][i - 1])))]:
                    if other not in hidden:
                        outside = True
                    elif other not in flat and normals[other].length > 1e-12 \
                            and normals[other].normalized().dot(normals[start].normalized()) > .98:
                        flat.add(other)
                        stack.append(other)
        seen |= flat
        if not outside or sum(normals[index].length for index in flat) / 2 < .003 * size * size:
            continue
        for index in sorted(flat):
            normal = normals[index].normalized()
            middle = sum((points[v] for v in faces[index]), Vector()) / 3
            if bvh.ray_cast(middle + normal * size * 1e-4, normal, .03 * size)[0] is not None:
                kept |= flat
                break
    return kept


def srgb(values):
    values = np.clip(values, 0, 1)
    return np.where(values <= .0031308, values * 12.92, 1.055 * values ** (1 / 2.4) - .055)


def sub(a, b):
    return a[0] - b[0], a[1] - b[1], a[2] - b[2]


def cross(a, b):
    return a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]


def dot(a, b):
    return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]


class Reducer:
    """One queue for all meshes of a model; call ``to`` with falling targets."""

    def __init__(self, meshes, size, hidden, ground):
        self.points, self.normals, self.areas = [], [], []
        self.faces, self.owner, self.paint, self.kind, self.shade = [], [], [], [], []
        self.source = []                       # vertex -> index in its mesh
        self.meshes = meshes
        self.scale = 1 / size
        self.ground = [z / size for z in ground]      # height of the lowest point in mesh coordinates
        for number, mesh in enumerate(meshes):
            self._read(number, mesh, hidden[number])
        count = len(self.points)
        self.around = [set() for _ in range(count)]
        for f, face in enumerate(self.faces):
            for v in face:
                self.around[v].add(f)
        self.first = [self._normal(face) for face in self.faces]
        self.normals = [n for n, _ in self.first]
        self.areas = [a for _, a in self.first]
        self.first = list(self.normals)
        self._pieces()
        self._quadrics()
        self._backgrounds()
        self.version = [0] * count
        self.alive = len(self.faces)
        self.queue = []

    def _read(self, number, mesh, hidden):
        mesh.calc_loop_triangles()
        corners = np.empty(len(mesh.loops) * 4, np.float32)
        mesh.color_attributes['Color'].data.foreach_get('color', corners)
        corners = corners.reshape(-1, 4)[:, :3]
        paints = np.empty(len(mesh.polygons) * 3, np.float32)
        mesh.attributes['paint'].data.foreach_get('vector', paints)
        paints = paints.reshape(-1, 3)
        offset = len(self.points)
        self.points += [tuple(c * self.scale for c in v.co) for v in mesh.vertices]
        self.source += range(len(mesh.vertices))
        looks = srgb(paints)
        for triangle in mesh.loop_triangles:
            if triangle.index in hidden:
                continue
            face = [offset + v for v in triangle.vertices]
            paint = paints[triangle.polygon_index]
            top = int(paint.argmax())
            self.faces.append(face)
            self.owner.append(number)
            self.kind.append(triangle.material_index)
            self.paint.append((tuple(map(float, paint)), tuple(map(float, looks[triangle.polygon_index]))))
            self.shade.append([float(corners[loop][top] / paint[top]) if paint[top] > 1e-6 else 1.0
                               for loop in triangle.loops])

    def _normal(self, face):
        a, b, c = (self.points[v] for v in face)
        n = cross(sub(b, a), sub(c, a))
        length = sqrt(dot(n, n))
        if length < 1e-14:
            return (0.0, 0.0, 0.0), 0.0
        return (n[0] / length, n[1] / length, n[2] / length), length / 2

    def _pieces(self):
        """Closed solids stay separate; open sheets are welded where they touch."""
        parent = list(range(len(self.points)))

        def root(v):
            while parent[v] != v:
                parent[v] = parent[parent[v]]
                v = parent[v]
            return v

        def borders():
            count = {}
            for face in self.faces:
                for i in range(3):
                    key = tuple(sorted((face[i], face[i - 1])))
                    count[key] = count.get(key, 0) + 1
            return {v for key, n in count.items() if n == 1 for v in key}

        weld = {}
        for v in sorted(borders()):
            owner = self.owner[next(iter(self.around[v]))]
            key = (owner, *(round(c * 20000) for c in self.points[v]))
            first = weld.setdefault(key, v)
            if first != v and not any(first in self.faces[f] for f in self.around[v]):
                for f in self.around[v]:
                    self.faces[f][self.faces[f].index(v)] = first
                self.around[first] |= self.around[v]
                self.around[v] = set()
        rim = borders()
        for a, b, c in self.faces:
            parent[root(b)] = root(a)
            parent[root(c)] = root(a)
        self.piece = [root(face[0]) for face in self.faces]
        self.members, self.vertices = {}, {}
        self.open = {root(v) for v in rim}
        for f, piece in enumerate(self.piece):
            self.members.setdefault(piece, []).append(f)
        self.size, self.least, self.axes, self.stands = {}, {}, {}, set()
        for piece, members in self.members.items():
            used = sorted({v for f in members for v in self.faces[f]})
            self.vertices[piece] = set(used)
            count = len(members)
            self.size[piece] = count
            self.least[piece] = min(count, 12) if count > 4 else count
            points = np.array([self.points[v] for v in used])
            if points[:, 2].min() < self.ground[self.owner[members[0]]] + .004 < points[:, 2].max():
                self.stands.add(piece)
            centred = points - points.mean(0)
            _, _, axes = np.linalg.svd(centred, full_matrices=False) if len(points) > 3 else (0, 0, np.eye(3))
            spread = np.ptp(centred @ axes.T, axis=0)
            thin = [k for k in range(len(axes)) if 1e-5 < spread[k]]
            self.axes[piece] = [(tuple(axes[k]), .72 * spread[k]) for k in thin] if spread.min() < .12 else []

    def _quadrics(self):
        count = len(self.points)
        self.quadric = [[0.0] * 10 for _ in range(count)]
        edges = {}
        for f, face in enumerate(self.faces):
            n, area = self.normals[f], self.areas[f]
            self._plane(face, n, -dot(n, self.points[face[0]]), area)
            for i in range(3):
                a, b = face[i], face[(i + 1) % 3]
                edges.setdefault((min(a, b), max(a, b)), []).append(f)
        names = self.names = [[m.name.removesuffix('.001') if m else '' for m in mesh.materials] for mesh in self.meshes]
        for (a, b), faces in edges.items():
            if len(faces) == 2:
                f, g = faces
                weight = max(abs(x - y) for x, y in zip(self.paint[f][1], self.paint[g][1]))
                if self.kind[f] != self.kind[g]:
                    looks = [names[self.owner[f]][self.kind[k]] for k in (f, g)]
                    weight = max([weight] + [.6 if '.light.' in name else CONTRAST.get(name, 0) for name in looks])
                if weight < .045:              # the grain of a surface, not a border
                    weight = 0
                bend = 1 - dot(self.normals[f], self.normals[g])      # flat faces: a bend is a visible line
                weight = max(weight, .6 * bend)
                if weight < .01:
                    continue
            else:
                weight = 1.0
            edge = sub(self.points[b], self.points[a])
            square = dot(edge, edge)
            for f in faces:
                n = cross(edge, self.normals[f])
                length = sqrt(dot(n, n))
                if length > 1e-12:
                    n = (n[0] / length, n[1] / length, n[2] / length)
                    self._plane((a, b), n, -dot(n, self.points[a]), square * weight * weight)

    def _backgrounds(self):
        """Find the surface that shows up where an inlaid or applied piece disappears."""
        # Every part has its own pivot, so only surfaces of the same mesh are comparable.
        own = {}
        for f, number in enumerate(self.owner):
            own.setdefault(number, []).append(f)
        trees = {number: BVHTree.FromPolygons(self.points, [self.faces[f] for f in faces])
                 for number, faces in own.items()}
        region = {}
        for f, face in enumerate(self.faces):
            key = (self.piece[f], self.kind[f], *(round(c, 3) for c in self.paint[f][0]),
                   *(round(c * 6) for c in self.normals[f]))
            region.setdefault(key, []).append(f)
        of = {f: key for key, faces in region.items() for f in faces}
        self.shown, self.behind, self.front, self.region = {}, {}, {}, {}
        for piece, members in self.members.items():
            tree, mine = trees[self.owner[members[0]]], own[self.owner[members[0]]]
            area = sum(self.areas[f] for f in members)
            self.shown[piece] = area / (2.5 if piece in self.open else 4) * 2
            total = Vector([sum(self.areas[f] * self.normals[f][i] for f in members) for i in range(3)])
            if total.length < .15 * area:
                continue                       # seen from all sides
            out = total.normalized()
            front = [(f, self.areas[f] * dot(self.normals[f], out)) for f in members
                     if dot(self.normals[f], out) > .3]
            shown = sum(weight for _, weight in front)
            if shown < 1e-12:                  # a sheet folded onto itself
                continue
            origin = sum((Vector(self.points[v]) * weight for f, weight in front for v in self.faces[f]),
                         Vector()) / (3 * shown) + out * .002
            for _ in range(8):
                hit, _, f, _ = tree.ray_cast(origin, -out, .08)
                if hit is None:
                    break
                f = mine[f]
                faces = region[of[f]]
                size = sum(self.areas[g] for g in faces)
                if self.piece[f] != piece and size > 1.5 * shown:      # not just the next roof tile
                    key = of[f]
                    self.region.setdefault(key, dict(faces=faces, area=size,
                                                     base=self._look(faces), tint=0.0, told=0.0))
                    self.behind[piece], self.shown[piece] = key, shown
                    self.front.setdefault(key, []).append(piece)
                    break
                origin = hit - out * 1e-5
        for key, pieces in self.front.items():
            cover = sum(self.shown[piece] for piece in pieces)
            if cover > .4 * self.region[key]['area']:      # a full covering such as roof tiles
                self.region[key]['area'] = min(cover, self.region[key]['area'])

    def _look(self, faces):
        """Mean linear colour of faces with their shade."""
        weights = [self.areas[f] * sum(self.shade[f]) / 3 for f in faces]
        area = sum(self.areas[f] for f in faces) or 1e-12
        return [sum(w * self.paint[f][0][i] for f, w in zip(faces, weights)) / area for i in range(3)]

    def _tint(self, piece):
        key = self.behind.get(piece)
        if key is None:
            return
        region = self.region[key]
        faces = [f for f in region['faces'] if self.faces[f]]
        part = min(1, self.shown[piece] / region['area'])
        look = self._look(self.members[piece])
        # Exact average: every piece replaces its own share of the bare surface.
        bare = region['tint'] + part <= 1
        for f in faces:
            shade = sum(self.shade[f]) / 3
            if bare:
                mixed = [max(0, c * shade + part * (new - old))
                         for c, new, old in zip(self.paint[f][0], look, region['base'])]
            else:
                mixed = [c * shade * (1 - part) + new * part for c, new in zip(self.paint[f][0], look)]
            level = max(shade, max(mixed), .5)
            self.shade[f] = [level + (s - shade) * (1 - part) for s in self.shade[f]]
            paint = tuple(min(1.0, c / level) for c in mixed)
            self.paint[f] = (paint, tuple(map(float, srgb(paint))))
        region['tint'] += part
        if region['tint'] - region['told'] > .04:          # its other pieces matter less now
            region['told'] = region['tint']
            for other in self.front[key]:
                if other != piece and other in self.members and other != self.keep:
                    heappush(self.queue, (self._drop(other), other, -1, 0, 0))

    def _plane(self, vertices, n, d, weight):
        a, b, c = n
        values = (a*a, a*b, a*c, a*d, b*b, b*c, b*d, c*c, c*d, d*d)
        for v in vertices:
            q = self.quadric[v]
            for i, value in enumerate(values):
                q[i] += weight * value

    def _error(self, u, v):
        q, (x, y, z) = self.quadric[u], self.points[v]
        return max(0.0, q[0]*x*x + 2*q[1]*x*y + 2*q[2]*x*z + 2*q[3]*x + q[4]*y*y + 2*q[5]*y*z + 2*q[6]*y
                   + q[7]*z*z + 2*q[8]*z + q[9])

    def _cost(self, u, v):
        """Changed picture area (squared) when ``u`` moves onto ``v``, or None."""
        shared = [f for f in self.around[u] if v in self.faces[f]]
        if not shared or len(shared) > 2:
            return None
        piece = self.piece[shared[0]]
        if self.size[piece] - len(shared) < self.least[piece]:
            return None
        near = {w for f in self.around[u] for w in self.faces[f]}
        far = {w for f in self.around[v] for w in self.faces[f]}
        if len(near & far) != len(shared) + 2:
            return None
        cost, turned = self._error(u, v) + self._error(v, v), 0.0
        for f in self.around[u]:
            if f in shared:
                continue
            face = [v if w == u else w for w in self.faces[f]]
            normal, area = self._normal(face)
            if area < 1e-9:
                return None
            facing = dot(normal, self.first[f])
            if facing < .35 or dot(normal, self.normals[f]) < .35:
                return None
            turned += area * (1 - facing)
        for axis, least in self.axes[piece]:
            values = [dot(axis, self.points[w]) for w in self.vertices[piece] if w != u]
            if max(values) - min(values) < least:
                return None
        return cost + turned * turned

    def _drop(self, piece):
        """A whole piece disappears: its picture area times the contrast to what is behind."""
        members, contrast = self.members[piece], 1.0
        if piece in self.behind:
            faces = [f for f in self.region[self.behind[piece]]['faces'] if self.faces[f]]
            if faces:
                mine, back = srgb(self._look(members)), srgb(self._look(faces))
                contrast = .25 + 1.6 * float(np.abs(mine - back).max())
        glows = any('.light.' in self.names[self.owner[f]][self.kind[f]] for f in members)
        # Without its feet a model would hover.
        return (self.shown[piece] * contrast * (2.5 if glows else 1) * (4 if piece in self.stands else 1)) ** 2

    def _push(self, v):
        for w in sorted({w for f in self.around[v] for w in self.faces[f]} - {v}):
            for a, b in ((v, w), (w, v)):
                cost = self._cost(a, b)
                if cost is not None:
                    heappush(self.queue, (cost, a, b, self.version[a], self.version[b]))

    def _start(self):
        done, self.queue = set(), []
        for f, face in enumerate(self.faces):
            if face:
                for i in range(3):
                    for pair in ((face[i], face[i - 1]), (face[i - 1], face[i])):
                        if pair not in done:
                            done.add(pair)
                            cost = self._cost(*pair)
                            if cost is not None:
                                self.queue.append((cost, *pair, self.version[pair[0]], self.version[pair[1]]))
        if len(self.members) > 1:
            self.keep = max(self.members, key=lambda p: self.shown[p])
            self.queue += [(self._drop(p), p, -1, 0, 0) for p in self.members if p != self.keep]
        heapify(self.queue)

    def to(self, triangles, limit):
        """Reduce to a triangle count; ``limit`` caps the cost of a single step."""
        self._start()
        limit *= limit
        series = {}
        while self.queue and self.alive > triangles:
            cost, u, v, a, b = heappop(self.queue)
            if cost > limit:
                break
            if v < 0:
                if u not in self.members:
                    continue
                now = self._drop(u)
                if now > cost * 1.001 + 1e-15:
                    heappush(self.queue, (now, u, -1, 0, 0))
                    continue
                if u in self.behind:
                    series[self.behind[u]] = max(now, series.get(self.behind[u], 0))
                self._remove(u)
                continue
            if self.version[u] != a or self.version[v] != b or not self.around[u] or not self.around[v]:
                continue
            now = self._cost(u, v)
            if now is None:
                continue
            if now > cost * 1.001 + 1e-15:
                heappush(self.queue, (now, u, v, a, b))
                continue
            self._collapse(u, v)
            self._push(v)
        for key, cost in series.items():       # finish what was begun
            for piece in self.front[key]:
                if piece in self.members and piece != self.keep and self._drop(piece) < 2 * cost:
                    self._remove(piece)
        return self.alive

    def _remove(self, piece):
        self._tint(piece)
        for f in self.members.pop(piece):
            for w in self.faces[f]:
                self.around[w].discard(f)
            self.faces[f] = None
            self.alive -= 1

    def _collapse(self, u, v):
        ring = [(self.normals[f], self.shade[f][self.faces[f].index(v)]) for f in sorted(self.around[v])]
        piece = None
        for f in sorted(self.around[u]):
            face, piece = self.faces[f], self.piece[f]
            if v in face:
                for w in face:
                    self.around[w].discard(f)
                self.faces[f] = None
                self.members[piece].remove(f)
                self.size[piece] -= 1
                self.alive -= 1
            else:
                corner = face.index(u)
                face[corner] = v
                self.around[v].add(f)
                self.shade[f][corner] = max(ring, key=lambda r: dot(r[0], self.normals[f]))[1]
                self.normals[f], self.areas[f] = self._normal(face)
        self.around[u] = set()
        self.vertices[piece].discard(u)
        self.quadric[v] = [a + b for a, b in zip(self.quadric[u], self.quadric[v])]
        self.version[u] += 1
        self.version[v] += 1

    def mesh(self, number):
        """New mesh datablock plus the source vertex of each of its vertices."""
        old = self.meshes[number]
        faces = [f for f, face in enumerate(self.faces) if face and self.owner[f] == number]
        used = sorted({v for f in faces for v in self.faces[f]})
        place = {v: i for i, v in enumerate(used)}
        new = bpy.data.meshes.new(old.name)
        new.from_pydata([tuple(old.vertices[self.source[v]].co) for v in used], [],
                        [[place[v] for v in self.faces[f]] for f in faces])
        for material in old.materials:
            new.materials.append(material)
        colors = new.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='CORNER')
        for f, polygon in zip(faces, new.polygons):
            polygon.material_index = self.kind[f]
            paint = self.paint[f][0]
            for shade, loop in zip(self.shade[f], polygon.loop_indices):
                colors.data[loop].color = (*(c * shade for c in paint), 1)
        return new, [self.source[v] for v in used]


def levels(objects, targets, size, movers=(), limits=LIMIT):
    """Yield (level, {object: reduced mesh}) with skin weights carried over."""
    names = {obj: [group.name for group in obj.vertex_groups] for obj in objects}
    weights = {obj: [[(g.group, g.weight) for g in v.groups] for v in obj.data.vertices] for obj in objects}
    skinned = any(obj.modifiers for obj in objects)        # a pose may uncover anything
    hidden = [set()] * len(objects) if skinned else buried(objects, movers, size)
    lows = [min((v.co.z for v in obj.data.vertices), default=0) for obj in objects]
    lifts = [obj.matrix_world.translation.z for obj in objects]
    ground = min(low + lift for low, lift in zip(lows, lifts))
    reducer = Reducer([obj.data for obj in objects], size, hidden, [ground - lift for lift in lifts])
    before = sum(len(obj.data.loop_triangles) for obj in objects)
    for level, triangles in targets:
        limit = limits[level]
        while reducer.to(triangles, limit / PIXELS[level] ** 2) > WORTH * before and limit < LAST:
            limit *= 1.25
        before = reducer.alive
        result = {}
        for number, obj in enumerate(objects):
            original = obj.data
            mesh, source = reducer.mesh(number)
            obj.data = mesh                    # vertex groups belong to the mesh datablock
            for name in names[obj]:
                obj.vertex_groups.new(name=name)
            groups = {}
            for i, v in enumerate(source):
                for group, weight in weights[obj][v]:
                    groups.setdefault((group, weight), []).append(i)
            for (group, weight), members in groups.items():
                obj.vertex_groups[group].add(members, weight, 'REPLACE')
            obj.data = original
            result[obj] = mesh
        yield level, result
