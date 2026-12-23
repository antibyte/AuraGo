"""AuraGolf trophy builder (MIT License, see ../LICENSE; the model is not, see the pack notice).

Turns the raw Tripo trophy into ``ui/3d/minigolf/models-v1/trophy.glb``, the cup of the
end-of-round view. It is not a kit prop: the runtime (``minigolf-trophy.js``) gives every part its
own real material, so the GLB ships geometry only.

The raw mesh is a solid of revolution with the generator's lumps, a scalloped plinth and a torn
pennant; polished metal shows each of them. The build therefore keeps the model's shape and turns
it anew:

1. plinth, stem and bowl: the outer profile is measured by casting rays at the raw mesh and turned
   on a lathe (``trophy-wood`` below the plinth's top, with the gold ring between its two heights),
2. the two handles are swept as clean tubes along the centre line traced on the raw ones,
3. the pennant relief becomes a crisp flag-and-cup emblem raised from the bowl (cloth in pale
   satin gold ``trophy-flag``, engraved outline ``trophy-line``, pole and hole rim polished),
4. the raw ball becomes a sphere in the node extras; the runtime builds a dimpled ball there, which
   stays crisp at any size and costs no bytes,
5. it stands on y = 0, the pennant towards +Z (the camera).

    blender --background --factory-startup --python-exit-code 1 --python <abs>/assets/minigolf/models/trophy.py -- --raw <raw dir>
"""

import argparse
import hashlib
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
RECORD = os.path.join(HERE, "trophy", "generation.json")

# Measured on the raw model (Z up, height -0.5..0.5, pennant towards +X).
BALL_CENTRE = (0.0, 0.0, 0.301)
BALL_RADIUS = 0.198
RING = (-0.4345, -0.4025)
WOOD_TOP = -0.3255
# Outer profile is measured from here up to the rim; the lip and the floor of the bowl are fixed.
PROFILE = (-0.498, 0.357)
LIP = [(0.2855, 0.364), (0.278, 0.371), (0.265, 0.3735), (0.253, 0.369), (0.245, 0.356), (0.236, 0.338),
       (0.180, 0.336)]
# The flag emblem seen from the front, as (y, z): foot and head of the pole, the tip of the cloth
# (the corners of the raw pennant, centred).
PENNANT = ((-0.036, 0.112), (-0.062, 0.262), (0.096, 0.212))
# Centre line of a handle, traced on the raw model: (distance from the axis, height, half width in
# the handle's plane, half width across it).
HANDLE = [(0.245, 0.298, 0.022, 0.027), (0.300, 0.307, 0.023, 0.030), (0.350, 0.308, 0.024, 0.031),
          (0.392, 0.294, 0.025, 0.031), (0.413, 0.256, 0.026, 0.031), (0.411, 0.210, 0.026, 0.030),
          (0.395, 0.160, 0.025, 0.029), (0.368, 0.112, 0.023, 0.028), (0.330, 0.072, 0.021, 0.026),
          (0.285, 0.040, 0.020, 0.025), (0.205, 0.012, 0.019, 0.024)]
SCROLL = (0.262, 0.036, 0.029)
SEGMENTS = 96


def profile_of(tree):
    """[(radius, z)] of the raw model's outer wall, simplified to 0.6 mm."""
    points = []
    z = PROFILE[0]
    while z <= PROFILE[1]:
        radii = []
        for degrees in (150, 165, 180, 195, 210, 30, -30):
            direction = Vector((math.cos(math.radians(degrees)), math.sin(math.radians(degrees)), 0))
            hit = tree.ray_cast(direction * 2 + Vector((0, 0, z)), -direction)[0]
            if hit:
                radii.append(math.hypot(hit.x, hit.y))
        points.append((sorted(radii)[len(radii) // 2], z))
        z += 0.002

    def simplify(first, last):
        (ax, ay), (bx, by) = points[first], points[last]
        length = math.hypot(bx - ax, by - ay) or 1e-9
        worst, at = 0.0, None
        for index in range(first + 1, last):
            px, py = points[index]
            distance = abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length
            if distance > worst:
                worst, at = distance, index
        if worst <= 0.0006:
            return [points[first]]
        return simplify(first, at) + simplify(at, last)

    return simplify(0, len(points) - 1) + [points[-1]]


def radius_at(profile, z):
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        if z0 <= z <= z1:
            return r0 + (r1 - r0) * ((z - z0) / max(z1 - z0, 1e-9))
    return profile[0][0] if z < profile[0][1] else profile[-1][0]


def split_at(profile, z):
    """Add the exact height ``z`` to the profile, so a material boundary is a clean circle."""
    for index, ((r0, z0), (r1, z1)) in enumerate(zip(profile, profile[1:])):
        if z0 < z < z1:
            profile.insert(index + 1, (r0 + (r1 - r0) * (z - z0) / (z1 - z0), z))
            return


def part_of(z):
    return 1 if z < WOOD_TOP and not RING[0] < z < RING[1] else 0


def lathe(bm, profile):
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * i / SEGMENTS), r * math.sin(2 * math.pi * i / SEGMENTS), z))
              for i in range(SEGMENTS)] for r, z in profile]
    for (low, high), ((_, z0), (_, z1)) in zip(zip(rings, rings[1:]), zip(profile, profile[1:])):
        for i in range(SEGMENTS):
            face = bm.faces.new((low[i], low[(i + 1) % SEGMENTS], high[(i + 1) % SEGMENTS], high[i]))
            face.material_index = part_of((z0 + z1) / 2)
    bm.faces.new(tuple(reversed(rings[0]))).material_index = part_of(profile[0][1])


def spline(points, steps):
    """Catmull-Rom through ``points`` (tuples), ``steps`` pieces per span."""
    padded = [points[0]] + list(points) + [points[-1]]
    result = []
    for p0, p1, p2, p3 in zip(padded, padded[1:], padded[2:], padded[3:]):
        for step in range(steps):
            t = step / steps
            result.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                                       + (3 * b - a - 3 * c + d) * t * t * t) for a, b, c, d in zip(p0, p1, p2, p3)))
    result.append(tuple(points[-1]))
    return result


def tube(bm, path, radii, across, part, sides=16):
    """An elliptical tube along ``path``: ``radii`` = (in the plane, along ``across``) per point."""
    rings = []
    for index, (point, (inner, outer)) in enumerate(zip(path, radii)):
        along = (path[min(index + 1, len(path) - 1)] - path[max(index - 1, 0)]).normalized()
        side = across.cross(along).normalized()
        rings.append([bm.verts.new(point + side * (inner * math.cos(a)) + across * (outer * math.sin(a)))
                      for a in (2 * math.pi * k / sides for k in range(sides))])
    for low, high in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((low[k], low[(k + 1) % sides], high[(k + 1) % sides], high[k])).material_index = part
    bm.faces.new(tuple(reversed(rings[0]))).material_index = part
    bm.faces.new(tuple(rings[-1])).material_index = part


def ball_at(bm, point, radius, part, detail=3):
    made = bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=radius, matrix=Matrix.Translation(point))
    for face in {face for vert in made["verts"] for face in vert.link_faces}:
        face.material_index = part


def handles(bm):
    """The two ears, swept along the centre line of the raw ones; both ends sit inside the wall."""
    samples = spline(HANDLE, 5)
    for side in (1, -1):
        path = [Vector((0, side * r, z)) for r, z, _, _ in samples]
        tube(bm, path, [(a, b) for _, _, a, b in samples], Vector((1, 0, 0)), 0)
        # The scroll where the lower end meets the bowl.
        ball_at(bm, Vector((0, side * SCROLL[0], SCROLL[1])), SCROLL[2], 0)


def on_wall(profile, y, z, lift):
    radius = radius_at(profile, z) + lift
    return Vector((math.sqrt(max(radius * radius - y * y, 0)), y, z))


def emblem(bm, profile):
    """The AuraGolf flag in its cup, raised from the bowl: cloth, pole and the rim of the hole."""
    foot, head, tip = (Vector(p) for p in PENNANT)
    steps = 14

    def grid(lift, shrink):
        middle = (foot + head + tip) / 3
        a, b, c = (middle + (corner - middle) * shrink for corner in (foot.lerp(head, 0.3), head, tip))
        rows = []
        for i in range(steps + 1):
            row = []
            for j in range(steps + 1 - i):
                p = a + (b - a) * (i / steps) + (c - a) * (j / steps)
                row.append(bm.verts.new(on_wall(profile, p.x, p.y, lift)))
            rows.append(row)
        return rows

    front, back = grid(0.009, 0.92), grid(-0.001, 1.09)
    for i in range(steps):
        for j in range(steps - i):
            faces = [(front[i][j], front[i][j + 1], front[i + 1][j])]
            if j < steps - i - 1:
                faces.append((front[i][j + 1], front[i + 1][j + 1], front[i + 1][j]))
            for face in faces:
                bm.faces.new(face).material_index = 2
    edges = [[(i, 0) for i in range(steps + 1)], [(steps - i, i) for i in range(steps + 1)],
             [(0, steps - i) for i in range(steps + 1)]]
    # The bevel between the raised cloth and the bowl is the engraved, darker outline (trophy-line).
    for edge in edges:
        for (i0, j0), (i1, j1) in zip(edge, edge[1:]):
            bm.faces.new((front[i0][j0], front[i1][j1], back[i1][j1], back[i0][j0])).material_index = 3
    start, end = foot, head + (head - foot) * 0.08
    path = [on_wall(profile, p.x, p.y, 0.006) for p in (start.lerp(end, i / 12) for i in range(13))]
    tube(bm, [on_wall(profile, p.y, p.z, 0.0015) for p in path], [(0.012, 0.004)] * len(path), Vector((1, 0, 0)), 3, sides=10)
    tube(bm, path, [(0.0068, 0.0068)] * len(path), Vector((1, 0, 0)), 0, sides=10)
    ball_at(bm, path[-1], 0.012, 0, detail=2)
    hole = [on_wall(profile, foot.x + 0.052 * math.cos(a), foot.y + 0.017 * math.sin(a), 0.003)
            for a in (2 * math.pi * k / 40 for k in range(41))]
    tube(bm, [on_wall(profile, p.y, p.z, 0.0005) for p in hole], [(0.010, 0.003)] * len(hole), Vector((1, 0, 0)), 3, sides=8)
    tube(bm, hole, [(0.0052, 0.0052)] * len(hole), Vector((1, 0, 0)), 0, sides=8)


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True)
    parser.add_argument("--out", default=os.path.join(ROOT, "ui", "3d", "minigolf", "models-v1", "trophy.glb"))
    args = parser.parse_args(argv)
    with open(RECORD, "r", encoding="utf-8") as handle:
        record = json.load(handle)
    source = os.path.join(args.raw, record["tripo"]["export"]["file_name"])
    if hashlib.sha256(open(source, "rb").read()).hexdigest() != record["tripo"]["raw_mesh_sha256"]:
        raise RuntimeError(source + " does not match the raw SHA-256 in " + RECORD)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=source)
    meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
    if len(meshes) != 1:
        raise RuntimeError("expected one mesh in " + source)
    obj = meshes[0]
    mesh = obj.data
    mesh.transform(obj.matrix_world)
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    for other in [o for o in bpy.data.objects if o is not obj]:
        bpy.data.objects.remove(other)

    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices], [list(p.vertices) for p in mesh.polygons])
    profile = profile_of(tree) + LIP
    for level in (RING[0], RING[1], WOOD_TOP):
        split_at(profile, level)
    # Before the faces get their part index: clearing the slots later would reset it.
    mesh.materials.clear()
    for name in ("trophy-gold", "trophy-wood", "trophy-flag", "trophy-line"):
        mesh.materials.append(bpy.data.materials.new(name))

    bm = bmesh.new()
    lathe(bm, profile)
    handles(bm)
    emblem(bm, profile)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    for face in bm.faces:
        face.smooth = True
    for edge in bm.edges:
        edge.smooth = len(edge.link_faces) != 2 or (
            edge.calc_face_angle(0.0) < math.radians(40) and
            edge.link_faces[0].material_index == edge.link_faces[1].material_index)
    bm.to_mesh(mesh)
    bm.free()

    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    for attribute in list(mesh.color_attributes):
        mesh.color_attributes.remove(attribute)
    # Raw +X (the pennant) to Blender -Y, which the glTF export turns into +Z; the base on 0.
    low = min(v.co.z for v in mesh.vertices)
    turn = Matrix.Rotation(math.radians(-90), 4, "Z")
    mesh.transform(Matrix.Translation((0, 0, -low)) @ turn)
    mesh.update()
    centre = turn @ Matrix.Translation(BALL_CENTRE).to_translation()
    obj.name = "trophy"
    mesh.name = "trophy-mesh"
    # glTF frame (Y up): the runtime reads this from node.userData.
    obj["ball"] = [round(centre.x, 4), round(centre.z - low, 4), round(-centre.y, 4), BALL_RADIUS]

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=args.out, export_format="GLB", use_selection=True, export_extras=True,
                              export_texcoords=False, export_normals=True, export_materials="EXPORT",
                              export_animations=False, export_yup=True)
    data = open(args.out, "rb").read()
    triangles = len(mesh.polygons)
    record["processing"] = {
        "script": "assets/minigolf/models/trophy.py",
        "output": "ui/3d/minigolf/models-v1/trophy.glb",
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "triangles": triangles,
    }
    with open(RECORD, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(record, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    parts = [sum(1 for p in mesh.polygons if p.material_index == i) for i in range(4)]
    print("TROPHY %d bytes, %d triangles (gold %d, wood %d, flag %d, line %d), ball %s" % (
        len(data), triangles, parts[0], parts[1], parts[2], parts[3], list(obj["ball"])))


if __name__ == "__main__":
    main()
