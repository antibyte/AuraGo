"""Build the Aura Drift hero prop pack ui/3d/aura-drift/heroes-v1/ from the raw Tripo downloads.

    blender --background --factory-startup --python-exit-code 1 --python assets/aura-drift/heroes/build.py -- \
        --raw <dir with <id>.glb downloads> [--only id,id] [--review <dir>] [--manifest-only]

Per prop (roster: heroes.json): import, scale to its real height, then build two levels. Each level is
a decimated copy with its own UV atlas; base colour (and for the near level a tangent-space normal map)
is baked from the raw mesh, so the carved detail survives the decimation. Every vertex also carries the
baked occlusion (red) and the local thickness (green) for the runtime materials. Both levels go into
<id>.glb as the nodes hero-<id>-lod0 and hero-<id>-lod1; normals, UVs and colours are quantized
(KHR_mesh_quantization). manifest.json is rewritten from the files that exist.

The models it processes are not MIT (see ui/3d/aura-drift/heroes-v1/NOTICE.txt).
"""
import argparse
import json
import math
import random
import struct
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / 'assets/aura-drift/landmarks'))
import common  # noqa: E402  the shared Blender helpers (import, place, decimate, export, stats)

OUT = ROOT / 'ui/3d/aura-drift/heroes-v1'
ROSTER = json.loads((HERE / 'heroes.json').read_text(encoding='utf-8'))

parser = argparse.ArgumentParser()
parser.add_argument('--raw', default='')
parser.add_argument('--only', default='')
parser.add_argument('--review', default='')
parser.add_argument('--manifest-only', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
ONLY = set(filter(None, args.only.split(',')))


def provenance_sha(hero_id):
    gen = HERE / hero_id / 'generation.json'
    if not gen.exists():
        return None
    return json.loads(gen.read_text(encoding='utf-8')).get('tripo', {}).get('raw_mesh_sha256')


START = time.time()


def use_gpu():
    """Bake on the graphics card when Cycles finds one; the CPU bake gives the same picture, slower."""
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('OPTIX', 'ONEAPI', 'HIP', 'CUDA'):
        try:
            prefs.compute_device_type = backend
            prefs.get_devices()
        except TypeError:
            continue
        found = [d for d in prefs.devices if d.type == backend]
        if found:
            for d in prefs.devices:
                d.use = d.type == backend
            bpy.context.scene.cycles.device = 'GPU'
            print('CYCLES', backend, flush=True)
            return


def unwrap(obj, smoothing):
    """Smart UV projection computed on a smoothed twin: rock and bark normals are so noisy that the
    projection of the real surface falls apart into one island per triangle. The twin has the same
    topology, so its UVs transfer loop by loop."""
    twin = obj.copy()
    twin.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(twin)
    common.select_only([twin])
    mod = twin.modifiers.new('Smooth', 'SMOOTH')
    mod.iterations, mod.factor = smoothing, 0.6
    bpy.ops.object.modifier_apply(modifier=mod.name)
    while twin.data.uv_layers:
        twin.data.uv_layers.remove(twin.data.uv_layers[0])
    twin.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=0.0, area_weight=0.0)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    coords = np.empty(len(twin.data.loops) * 2, np.float32)
    twin.data.uv_layers[0].data.foreach_get('uv', coords)
    bpy.data.objects.remove(twin, do_unlink=True)
    while obj.data.uv_layers:
        obj.data.uv_layers.remove(obj.data.uv_layers[0])
    obj.data.uv_layers.new(name='UVMap').data.foreach_set('uv', coords)


def remesh(obj, voxel):
    """Rebuild the surface from voxels: the raw meshes are full of tiny tunnels that stop the edge
    collapse long before the triangle budget of the far level."""
    common.select_only([obj])
    obj.data.remesh_voxel_size = voxel
    obj.data.remesh_voxel_adaptivity = 0.0
    bpy.ops.object.voxel_remesh()


def target_material(name, spec, base, normal):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = spec['roughness']
    bsdf.inputs['Metallic'].default_value = spec['metallic']
    colour = tree.nodes.new('ShaderNodeTexImage')
    colour.image = base
    tree.links.new(colour.outputs['Color'], bsdf.inputs['Base Color'])
    relief = None
    if normal:
        relief = tree.nodes.new('ShaderNodeTexImage')
        relief.image = normal
        nmap = tree.nodes.new('ShaderNodeNormalMap')
        tree.links.new(relief.outputs['Color'], nmap.inputs['Color'])
        tree.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    return mat, colour, relief


def emission_source(high):
    """Turn the raw materials into pure emitters of their base colour, so the colour bake has no lighting."""
    for mat in high.data.materials:
        tree = mat.node_tree
        tex = next(n for n in tree.nodes if n.type == 'TEX_IMAGE')
        out = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
        emit = tree.nodes.new('ShaderNodeEmission')
        tree.links.new(tex.outputs['Color'], emit.inputs['Color'])
        tree.links.new(emit.outputs['Emission'], out.inputs['Surface'])


def bake(high, low, mat, node, kind, height):
    tree = mat.node_tree
    for n in tree.nodes:
        n.select = False
    node.select = True
    tree.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=height * 0.012,
                        max_ray_distance=height * 0.05, margin=12, margin_type='EXTEND', use_clear=True)


def vertex_data(obj, height, samples=40):
    """Red: ambient occlusion (the ground counts as an occluder). Green: thickness along the inward normal."""
    mesh = obj.data
    tree = BVHTree.FromPolygons([v.co.copy() for v in mesh.vertices], [list(p.vertices) for p in mesh.polygons])
    rng = random.Random(7)
    reach = height * 0.35
    normals = [v.normal.copy() for v in mesh.vertices]
    occ, thick = [], []
    for v, n in zip(mesh.vertices, normals):
        origin = v.co + n * (height * 0.004)
        hit = 0.0
        for _ in range(samples):
            while True:
                d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
                if 0.05 < d.length <= 1:
                    break
            d = (n * 1.02 + d.normalized()).normalized()
            loc, _, _, dist = tree.ray_cast(origin, d, reach)
            if loc is not None:
                hit += 1 - 0.6 * dist / reach
            elif d.z < 0 and origin.z / -d.z < reach:
                hit += 1 - 0.6 * (origin.z / -d.z) / reach
        occ.append(max(0.0, 1 - hit / samples))
        total = 0.0
        for k in range(5):
            d = -n
            if k:
                d = (d + Vector((rng.uniform(-.5, .5), rng.uniform(-.5, .5), rng.uniform(-.5, .5)))).normalized()
            loc, _, _, dist = tree.ray_cast(v.co - n * (height * 0.004), d, height * 0.3)
            total += dist if loc is not None else height * 0.3
        thick.append(min(1.0, total / 5 / (height * 0.2)))
    attr = mesh.color_attributes.new(name='bake', type='FLOAT_COLOR', domain='POINT')
    for i in range(len(mesh.vertices)):
        attr.data[i].color = (occ[i], thick[i], 0.0, 1.0)
    mesh.color_attributes.active_color_index = 0
    mesh.color_attributes.render_color_index = 0


def level(high, spec, lod, triangles, base_px, normal_px):
    print('LEVEL', spec['id'], lod, round(time.time() - START), flush=True)
    low = high.copy()
    low.data = high.data.copy()
    bpy.context.scene.collection.objects.link(low)
    remesh(low, spec['height'] / (170 if lod == 0 else 75))
    low.data.materials.clear()
    common.decimate(low, triangles)
    lo, _ = common.bounds(low)
    low.data.transform(Matrix.Translation((0.0, 0.0, -lo.z)))
    unwrap(low, 30 if lod == 0 else 6)
    name = f'hero-{spec["id"]}-lod{lod}'
    base = bpy.data.images.new(name + '-base', base_px, base_px, alpha=False)
    normal = None
    if normal_px:
        normal = bpy.data.images.new(name + '-normal', normal_px, normal_px, alpha=False)
        normal.colorspace_settings.name = 'Non-Color'
    mat, colour, relief = target_material(name, spec, base, normal)
    low.data.materials.append(mat)
    for poly in low.data.polygons:
        poly.material_index = 0
    bake(high, low, mat, colour, 'EMIT', spec['height'])
    base.pack()
    if normal:
        bake(high, low, mat, relief, 'NORMAL', spec['height'])
        normal.pack()
    vertex_data(low, spec['height'])
    low.name = low.data.name = name
    print('DONE', spec['id'], lod, round(time.time() - START), flush=True)
    return low


def export(objs, path):
    common.select_only(objs)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format='GLB', use_selection=True, export_yup=True,
        export_apply=False, export_animations=False, export_image_format='WEBP', export_image_quality=82,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True,
        export_cameras=False, export_lights=False, export_extras=False, export_draco_mesh_compression_enable=False)


def quantize(path):
    """Rewrite the GLB with byte normals, ushort UVs and byte colours (KHR_mesh_quantization)."""
    data = Path(path).read_bytes()
    jlen = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + jlen])
    blob = data[20 + jlen + 8:]
    types = {5126: np.float32, 5123: np.uint16, 5121: np.uint8, 5125: np.uint32, 5120: np.int8}
    sizes = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    role = {}
    for mesh in doc['meshes']:
        for prim in mesh['primitives']:
            for key, index in prim['attributes'].items():
                role[index] = key
    out, views = bytearray(), []

    def add(raw, extra):
        while len(out) % 4:
            out.append(0)
        view = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(raw)}
        view.update(extra)
        out.extend(raw)
        views.append(view)
        return len(views) - 1

    for index, acc in enumerate(doc['accessors']):
        view = doc['bufferViews'][acc['bufferView']]
        start = view.get('byteOffset', 0) + acc.get('byteOffset', 0)
        dtype, n = types[acc['componentType']], sizes[acc['type']]
        assert 'byteStride' not in view or view['byteStride'] == n * dtype().itemsize
        arr = np.frombuffer(blob, dtype, acc['count'] * n, start).reshape(acc['count'], n)
        extra = {k: view[k] for k in ('target',) if k in view}
        kind = role.get(index, '')
        if kind == 'NORMAL':
            packed = np.zeros((acc['count'], 4), np.int8)
            packed[:, :3] = np.clip(np.round(arr * 127), -127, 127)
            acc.update(componentType=5120, normalized=True)
            extra['byteStride'] = 4
            arr = packed
        elif kind == 'TEXCOORD_0':
            assert arr.min() >= -0.001 and arr.max() <= 1.001
            arr = np.clip(np.round(arr * 65535), 0, 65535).astype(np.uint16)
            acc.update(componentType=5123, normalized=True)
        elif kind == 'COLOR_0':
            scale = 1.0 if dtype == np.float32 else float(np.iinfo(dtype).max)
            packed = np.clip(np.round(arr.astype(np.float64) / scale * 255), 0, 255).astype(np.uint8)
            if n == 3:
                packed = np.concatenate([packed, np.full((acc['count'], 1), 255, np.uint8)], axis=1)
            acc.update(componentType=5121, normalized=True, type='VEC4')
            arr = packed
        acc['bufferView'] = add(np.ascontiguousarray(arr).tobytes(), extra)
        acc.pop('byteOffset', None)
    for image in doc.get('images', []):
        view = doc['bufferViews'][image['bufferView']]
        start = view.get('byteOffset', 0)
        image['bufferView'] = add(blob[start:start + view['byteLength']], {})
    doc['bufferViews'] = views
    while len(out) % 4:
        out.append(0)
    doc['buffers'] = [{'byteLength': len(out)}]
    for key in ('extensionsUsed', 'extensionsRequired'):
        doc[key] = sorted(set(doc.get(key, [])) | {'KHR_mesh_quantization'})
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(out)
    Path(path).write_bytes(struct.pack('<4sII', b'glTF', 2, total) + struct.pack('<I4s', len(text), b'JSON') + text
                           + struct.pack('<I4s', len(out), b'BIN\x00') + bytes(out))


def build(spec):
    raw = Path(args.raw) / f"{spec['id']}.glb"
    if not raw.exists():
        print(f'SKIP {spec["id"]}: no raw download', flush=True)
        return
    want = provenance_sha(spec['id'])
    got = common.sha256(raw)
    assert want in (None, got), f'{spec["id"]}: raw download {got} does not match generation.json {want}'
    common.reset()
    high = common.import_raw(raw)
    common.place(high, spec.get('yaw', 0), 'height', spec['height'])
    emission_source(high)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    use_gpu()
    near = level(high, spec, 0, spec['triangles'], spec['base_px'], spec['normal_px'])
    far = level(high, spec, 1, spec['far_triangles'], spec['far_px'], 0)
    bpy.data.objects.remove(high, do_unlink=True)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f'{spec["id"]}.glb'
    export([near, far], path)
    quantize(path)
    if args.review:
        review(path, spec)
    stats = common.glb_stats(path)
    print('BUILT', spec['id'], json.dumps({k: stats[k] for k in ('bytes', 'triangles', 'nodes')}), flush=True)


def review(path, spec):
    out = Path(args.review)
    out.mkdir(parents=True, exist_ok=True)
    common.reset()
    bpy.ops.import_scene.gltf(filepath=str(path))
    objs = sorted((o for o in bpy.context.scene.objects if o.type == 'MESH'), key=lambda o: o.name)
    near, far = objs[0], objs[1]
    for o in objs:  # the baked attribute is data for the runtime, not a tint
        for mat in o.data.materials:
            bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            link = bsdf.inputs['Base Color'].links[0]
            if link.from_node.type != 'TEX_IMAGE':
                tex = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.outputs['Color'].links
                           and n.outputs['Color'].links[0].to_node.type != 'NORMAL_MAP')
                mat.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    lo, hi = common.bounds(near)
    size = max(hi - lo)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 640, 640
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.3, 0.38, 0.5, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.0
    sun.rotation_euler = (math.radians(52), 0, math.radians(55))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 60
    for name, obj, d in (('a', near, Vector((1, -0.45, 0.22))), ('b', near, Vector((0.4, 1, 0.25))), ('c', far, Vector((1, -0.45, 0.22)))):
        near.hide_render = obj is not near
        far.hide_render = obj is not far
        d = d.normalized()
        centre = Vector((0, 0, hi.z * 0.48))
        cam.location = centre + d * size * 2.25
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(out.resolve() / f'{spec["id"]}-{name}.png')
        bpy.ops.render.render(write_still=True)


def manifest():
    doc = {'version': 1, 'generator': 'assets/aura-drift/heroes/build.py', 'totalBytes': 0, 'heroes': {}}
    for spec in ROSTER['heroes']:
        path = OUT / f'{spec["id"]}.glb'
        if not path.exists():
            continue
        data = path.read_bytes()
        jlen = struct.unpack_from('<I', data, 12)[0]
        glb = json.loads(data[20:20 + jlen])
        st = common.glb_stats(path)
        prims = {n['name']: glb['meshes'][n['mesh']]['primitives'][0] for n in glb['nodes'] if 'mesh' in n}
        tris = [glb['accessors'][prims[f'hero-{spec["id"]}-lod{i}']['indices']]['count'] // 3 for i in (0, 1)]
        pos = glb['accessors'][prims[f'hero-{spec["id"]}-lod0']['attributes']['POSITION']]
        lo, hi = pos['min'], pos['max']
        doc['heroes'][spec['id']] = {
            'file': path.name, 'bytes': st['bytes'], 'sha256': st['sha256'], 'triangles': tris,
            'height': round(hi[1] - lo[1], 3), 'footprint': [round(hi[0] - lo[0], 3), round(hi[2] - lo[2], 3)],
            'radius': round(math.hypot(max(hi[0], -lo[0]), max(hi[2], -lo[2])), 3), 'biomes': spec['biomes'],
            'textures': {'base': spec['base_px'], 'normal': spec['normal_px'], 'far': spec['far_px']},
            'roughness': spec['roughness']}
        doc['totalBytes'] += st['bytes']
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'manifest.json').write_text(json.dumps(doc, indent=2) + '\n', encoding='utf-8', newline='\n')
    print('MANIFEST', doc['totalBytes'], sorted(doc['heroes']), flush=True)


if not args.manifest_only:
    for spec in ROSTER['heroes']:
        if not ONLY or spec['id'] in ONLY:
            build(spec)
manifest()
