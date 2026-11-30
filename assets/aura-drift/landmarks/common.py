"""Shared Blender helpers for the Aura Drift landmark pack: import, orient, size, decimate, textures, export, stats.

MIT licensed tooling. The models it processes are NOT MIT (see ui/3d/aura-drift/landmarks-v1/NOTICE.txt).
"""
import hashlib
import json
import math
import struct
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'ui/3d/aura-drift/landmarks-v1'
ROSTER = json.loads((HERE / 'landmarks.json').read_text(encoding='utf-8'))


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_raw(path):
    """Import one VARCO GLB with merged vertices; return the single mesh object with transforms applied."""
    bpy.ops.import_scene.gltf(filepath=str(path), merge_vertices=True)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    assert len(meshes) == 1, [o.name for o in meshes]
    mesh = meshes[0]
    for o in list(bpy.context.scene.objects):
        if o is not mesh:
            o.select_set(False)
    mesh.parent = None
    mesh.matrix_world = mesh.matrix_world.copy()
    select_only([mesh])
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.context.scene.objects):
        if o is not mesh:
            bpy.data.objects.remove(o, do_unlink=True)
    return mesh


def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def bounds(obj):
    pts = [obj.matrix_world @ v.co for v in obj.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def place(obj, yaw_deg, size_key, size_value, cut_below=None):
    """Turn the front (given by yaw) to +X, scale uniformly so size_key ('height' | 'span' | 'length') equals
    size_value metres, centre the footprint on the origin and stand the lowest point on z = 0."""
    obj.data.transform(Matrix.Rotation(math.radians(yaw_deg), 4, 'Z'))
    lo, hi = bounds(obj)
    ext = hi - lo
    measure = {'height': ext.z, 'span': max(ext.x, ext.y), 'length': ext.x}[size_key]
    k = size_value / measure
    centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    obj.data.transform(Matrix.Scale(k, 4) @ Matrix.Translation(-centre))
    obj.data.update()
    return k


def decimate(obj, triangles):
    select_only([obj])
    count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if count > triangles:
        mod = obj.modifiers.new('Decimate', 'DECIMATE')
        mod.ratio = triangles / count
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.quads_convert_to_tris()
    bpy.ops.object.mode_set(mode='OBJECT')
    for poly in obj.data.polygons:
        poly.use_smooth = True


def surface(obj, base_px, normal_px, roughness, metallic=0.0, emissive=None):
    """Shrink textures, set scalar roughness/metallic; emissive = (hex colour, strength) uses the base map as mask."""
    for material in obj.data.materials:
        nodes = material.node_tree.nodes
        bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        for node in nodes:
            if node.type != 'TEX_IMAGE' or not node.image:
                continue
            is_normal = any(l.to_node.type == 'NORMAL_MAP' for l in node.outputs['Color'].links)
            target = normal_px if is_normal else base_px
            if is_normal and not normal_px:
                for link in list(node.outputs['Color'].links):
                    material.node_tree.links.remove(link)
                nodes.remove(node)
                continue
            if node.image.size[0] > target:
                node.image.scale(target, target)
        for node in list(nodes):
            if node.type == 'NORMAL_MAP' and not node.inputs['Color'].links:
                nodes.remove(node)


def export(objs, path, animations=False):
    select_only(objs)
    tmp = Path(str(path) + '.tmp.glb')
    bpy.ops.export_scene.gltf(
        filepath=str(tmp), export_format='GLB', use_selection=True, export_yup=True,
        export_apply=False, export_skins=animations, export_all_influences=False, export_def_bones=False,
        export_animations=animations, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_optimize_animation_size=True, export_anim_slide_to_zero=True, export_reset_pose_bones=True,
        export_image_format='WEBP', export_image_quality=78, export_texcoords=True, export_normals=True,
        export_tangents=False, export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_extras=False, export_draco_mesh_compression_enable=False)
    tmp.replace(path)


def glb_stats(path):
    data = Path(path).read_bytes()
    assert data[:4] == b'glTF'
    length = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + length])
    tris = sum(doc['accessors'][p['indices']]['count'] // 3 for m in doc['meshes'] for p in m['primitives'])
    joints = sum(len(s['joints']) for s in doc.get('skins', []))
    clips = {a['name']: a for a in doc.get('animations', [])}
    return {'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(), 'triangles': tris, 'joints': joints,
            'clips': sorted(clips), 'nodes': [n.get('name') for n in doc.get('nodes', [])]}


def footprint(obj):
    lo, hi = bounds(obj)
    ext = hi - lo
    # glTF frame: x stays x, Blender -y becomes glTF +z; footprint is [x extent, z extent]
    return round(hi.z, 3), [round(ext.x, 3), round(ext.y, 3)], round(math.hypot(ext.x, ext.y) / 2, 3)
