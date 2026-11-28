# StarTrader small props (Blender 5.2 LTS, headless): a cargo pod and four asteroids in one GLB.
#
#   blender --background --factory-startup --python assets/startrader/build_props.py -- --out <dir>
#
# Writes props.glb with the nodes "pod" (about 4.4 m long, forward +Z) and "rock_0" .. "rock_3" (unit radius 1 m,
# scaled by the game). Plain materials without textures: "st_pod", "st_pod_stripe", "st_rock".
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Vector, noise

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = ARGV[ARGV.index("--out") + 1] if "--out" in ARGV else "."


def material(name, colour, rough=0.7, metal=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*colour, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return mat


def box(bm, size, offset=(0.0, 0.0, 0.0), bevel=0.0):
    made = bmesh.ops.create_cube(bm, size=1.0)
    for v in made["verts"]:
        v.co = Vector((v.co.x * size[0] + offset[0], v.co.y * size[1] + offset[1], v.co.z * size[2] + offset[2]))
    if bevel > 0:
        edges = list({e for v in made["verts"] for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect="EDGES")


def pod():
    """A chunky cargo container: body, three rib bands and end frames. Blender y is the long axis (ship -Z)."""
    scene = bpy.context.scene
    mesh = bpy.data.meshes.new("pod")
    bm = bmesh.new()
    box(bm, (2.4, 4.0, 2.4), bevel=0.14)
    body_faces = len(bm.faces)
    for y in (-1.25, 0.0, 1.25):
        box(bm, (2.56, 0.34, 2.56), (0.0, y, 0.0), bevel=0.04)
    for y in (-2.05, 2.05):
        box(bm, (2.2, 0.22, 2.2), (0.0, y, 0.0), bevel=0.03)
    bm.faces.ensure_lookup_table()
    for i, face in enumerate(bm.faces):
        face.material_index = 0 if i < body_faces else 1
        face.smooth = False
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material("st_pod", (0.62, 0.58, 0.5), 0.6, 0.2))
    mesh.materials.append(material("st_pod_stripe", (0.86, 0.42, 0.12), 0.55, 0.1))
    obj = bpy.data.objects.new("pod", mesh)
    scene.collection.objects.link(obj)
    return obj


def rock(index):
    scene = bpy.context.scene
    rng = random.Random(4711 + index * 97)
    mesh = bpy.data.meshes.new("rock_%d" % index)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    stretch = Vector((rng.uniform(0.75, 1.25), rng.uniform(0.7, 1.2), rng.uniform(0.6, 1.0)))
    shift = Vector((rng.uniform(-40, 40), rng.uniform(-40, 40), rng.uniform(-40, 40)))
    for v in bm.verts:
        d = v.co.normalized()
        big = noise.noise(d * 1.3 + shift)
        small = noise.noise(d * 4.2 + shift * 2.0)
        crater = max(0.0, noise.noise(d * 2.4 - shift) - 0.35)
        r = 1.0 + 0.32 * big + 0.09 * small - 0.5 * crater
        v.co = Vector((d.x * stretch.x, d.y * stretch.y, d.z * stretch.z)) * r
    biggest = max(v.co.length for v in bm.verts)
    for v in bm.verts:
        v.co /= biggest
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for face in bm.faces:
        face.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(ROCK)
    obj = bpy.data.objects.new("rock_%d" % index, mesh)
    obj.location = (3.0 * (index + 1), 0.0, 0.0)
    scene.collection.objects.link(obj)
    return obj


bpy.ops.wm.read_factory_settings(use_empty=True)
ROCK = material("st_rock", (0.36, 0.31, 0.29), 0.92, 0.0)
objects = [pod()] + [rock(i) for i in range(4)]
for o in objects[1:]:
    o.location = (0.0, 0.0, 0.0)
bpy.ops.object.select_all(action="DESELECT")
for o in objects:
    o.select_set(True)
os.makedirs(OUT, exist_ok=True)
options = dict(filepath=os.path.join(OUT, "props.glb"), export_format="GLB", use_selection=True, export_apply=True,
               export_yup=True, export_materials="EXPORT", export_image_format="NONE", export_normals=True,
               export_texcoords=False, export_tangents=False, export_extras=False, export_cameras=False,
               export_lights=False, export_animations=False, export_skins=False, export_morph=False)
props = bpy.ops.export_scene.gltf.get_rna_type().properties
bpy.ops.export_scene.gltf(**{k: v for k, v in options.items() if k in props})
print("BUILT props", [(o.name, len(o.data.polygons)) for o in objects])
