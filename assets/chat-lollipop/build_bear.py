"""Build the candy valley gummy bear: skinned jelly body, separate face parts, Draco GLB.

Run:
  blender -b --factory-startup -P build_bear.py -- [--out DIR] [--work DIR] [--voxel H]
"""
import argparse
import os
import sys
import tempfile
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import bear_face  # noqa: E402
import bear_rig  # noqa: E402
import bear_sdf  # noqa: E402

# linear colour, roughness
MATERIALS = {
    "jelly": ((0.55, 0.012, 0.035), 0.16),
    "eye": ((0.012, 0.004, 0.003), 0.05),
    "nose": ((0.045, 0.008, 0.006), 0.12),
    "mouth": ((0.17, 0.002, 0.006), 0.42),
    "tongue": ((0.62, 0.060, 0.085), 0.30),
}


def args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(tempfile.gettempdir(), "aurago-gummy-bear"))
    ap.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "aurago-gummy-bear", "work"))
    ap.add_argument("--voxel", type=float, default=0.0163)
    return ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def log(*a):
    print("[bear %6.1fs]" % (time.time() - T0), *a, flush=True)


def material(name):
    colour, rough = MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def mesh_object(name, parts, materials, collection, origin=(0.0, 0.0, 0.0)):
    verts, faces, slots, base = [], [], [], 0
    mesh = bpy.data.meshes.new(name)
    for index, (mat, v, t) in enumerate(parts):
        verts.extend((v - np.asarray(origin)).tolist())
        faces.extend((t + base).tolist())
        slots.extend([index] * len(t))
        base += len(v)
        mesh.materials.append(materials[mat])
    mesh.from_pydata(verts, [], faces)
    mesh.polygons.foreach_set("material_index", slots)
    mesh.polygons.foreach_set("use_smooth", [True] * len(faces))
    mesh.update()
    if mesh.validate():
        log("WARNING mesh repaired", name)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = origin
    collection.objects.link(obj)
    return obj


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(a.work, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    col = bpy.context.scene.collection
    materials = {n: material(n) for n in MATERIALS}

    # face parts are made on the unscaled surface, before anything is moved
    face_parts = bear_face.build()
    verts, tris = bear_sdf.build(a.voxel)
    # exact standing height 1.0 with the pads on the ground
    low, high = verts[:, 2].min(), verts[:, 2].max()
    scale = 1.0 / (high - low)
    log("surface", bear_sdf.check(verts, tris), "scale", round(float(scale), 5))

    normals = bear_sdf.gradient(verts)
    w = bear_rig.weights(verts, tris)
    log("weights")
    colours, full = bear_rig.bake(verts, tris, normals)
    log("bake, belly thickness", round(full, 3))

    def place(p):
        out = np.array(p, float)
        out[..., 2] -= low
        return out * scale

    body = mesh_object("bear", [("jelly", place(verts), tris)], materials, col)
    attr = body.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    attr.data.foreach_set("color", colours.astype(np.float32).ravel())
    body.data.color_attributes.active_color = attr
    body.data.color_attributes.render_color_index = 0
    body.data.normals_split_custom_set_from_vertices(normals.tolist())

    for name, pos in bear_sdf.JOINTS.items():
        bear_sdf.JOINTS[name] = tuple(float(c) for c in place(pos))
    rig = bear_rig.armature(col)
    bear_rig.skin(body, rig, w)

    face_tris = 0
    for name, pivot, parts in face_parts:
        parts = [(m, place(v), t) for m, v, t in parts]
        obj = mesh_object(name, parts, materials, col, origin=tuple(float(c) for c in place(pivot)))
        bpy.context.view_layer.update()
        world = obj.matrix_world.copy()
        obj.parent = rig
        obj.parent_type = "BONE"
        obj.parent_bone = "head"
        bpy.context.view_layer.update()
        obj.matrix_world = world
        face_tris += sum(len(t) for _, _, t in parts)
        log("face", name, sum(len(t) for _, _, t in parts))
    log("triangles body", len(tris), "face", face_tris, "total", len(tris) + face_tris)

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.work, "gummy-bear.blend"), compress=True)
    glb = os.path.join(a.out, "gummy-bear.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format="GLB", export_yup=True, export_apply=False,
        export_animations=False, export_skins=True, export_influence_nb=4, export_all_influences=False,
        export_texcoords=False, export_normals=True, export_tangents=False,
        export_vertex_color="ACTIVE", export_active_vertex_color_when_no_material=True,
        export_all_vertex_colors=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=11,
        export_draco_color_quantization=10, export_draco_generic_quantization=12,
    )
    log("exported", glb, os.path.getsize(glb), "bytes")


T0 = time.time()
main()
