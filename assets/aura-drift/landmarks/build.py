"""Build the Aura Drift landmark pack ui/3d/aura-drift/landmarks-v1/ from the raw VARCO downloads.

    blender --background --factory-startup --python-exit-code 1 --python assets/aura-drift/landmarks/build.py -- \
        --raw <dir with <id>.glb downloads> [--only id,id] [--review <dir>] [--manifest-only]

Per landmark and decor model (roster: landmarks.json): import, turn the front to +X, scale to its real size, apply
the mesh repair if one exists (repairs.py), decimate to the triangle budget, shrink the textures, set roughness and
metallic, export a GLB with WebP textures (node landmark-<id> / decor-<id>). The spider is built by spider_rig.py;
this script only lists it. manifest.json is rewritten from the files that exist; raw downloads are checked against the
SHA-256 in <id>/generation.json when that file exists.
"""
import argparse
import json
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import repairs  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument('--raw', default='')
parser.add_argument('--only', default='')
parser.add_argument('--review', default='')
parser.add_argument('--manifest-only', action='store_true')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
ONLY = set(filter(None, args.only.split(',')))


def provenance_sha(model_id):
    gen = common.HERE / model_id / 'generation.json'
    if not gen.exists():
        return None
    return json.loads(gen.read_text(encoding='utf-8')).get('varco', {}).get('raw_mesh_sha256')


def build(spec, kind):
    raw = Path(args.raw) / f"{spec.get('raw', spec['id'])}.glb"
    if not raw.exists():
        print(f'SKIP {spec["id"]}: no raw download', flush=True)
        return
    want = provenance_sha(spec['id'])
    got = common.sha256(raw)
    assert want in (None, got), f'{spec["id"]}: raw download {got} does not match generation.json {want}'
    common.reset()
    mesh = common.import_raw(raw)
    common.place(mesh, spec['yaw'], *spec['size'])
    fix = repairs.REPAIRS.get(spec['id'])
    if fix:
        print('REPAIR', spec['id'], fix(mesh), flush=True)
    common.decimate(mesh, spec['triangles'])
    common.surface(mesh, spec['base_px'], spec['normal_px'], spec['roughness'], spec.get('metallic', 0.0))
    mesh.name = mesh.data.name = f'{kind}-{spec["id"]}'
    common.OUT.mkdir(parents=True, exist_ok=True)
    common.export([mesh], common.OUT / f'{spec["id"]}.glb')
    if args.review:
        review(mesh, spec)
    print('BUILT', spec['id'], json.dumps({k: v for k, v in common.glb_stats(common.OUT / f'{spec["id"]}.glb').items()
                                           if k in ('bytes', 'triangles')}), flush=True)


def review(mesh, spec):
    import math
    from mathutils import Vector
    out = Path(args.review)
    out.mkdir(parents=True, exist_ok=True)
    lo, hi = common.bounds(mesh)
    size = max(hi - lo)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 640, 480
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.5, 0.62, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.5
    sun.rotation_euler = (math.radians(50), 0, math.radians(-40))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 50
    for name, d in (('front', Vector((1, -0.35, 0.25))), ('back', Vector((-1, 0.5, 0.3)))):
        d = d.normalized()
        centre = Vector((0, 0, hi.z * 0.45))
        cam.location = centre + d * size * 2.4
        cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(out / f'{spec["id"]}-{name}.png')
        bpy.ops.render.render(write_still=True)


def manifest():
    import math
    doc = {'version': 1, 'generator': 'assets/aura-drift/landmarks/build.py', 'totalBytes': 0,
           'landmarks': {}, 'decor': {}, 'spider': None}

    def measure(path):
        common.reset()
        bpy.ops.import_scene.gltf(filepath=str(path))
        objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
        pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
        xs, ys, zs = [p.x for p in pts], [p.y for p in pts], [p.z for p in pts]
        ext = (max(xs) - min(xs), max(ys) - min(ys))
        return {'height': round(max(zs) - min(zs), 3), 'footprint': [round(ext[0], 3), round(ext[1], 3)],
                'radius': round(math.hypot(*ext) / 2, 3)}
    for group, key in ((common.ROSTER['landmarks'], 'landmarks'), (common.ROSTER['decor'], 'decor')):
        for spec in group:
            path = common.OUT / f'{spec["id"]}.glb'
            if not path.exists():
                continue
            st = common.glb_stats(path)
            entry = {'file': path.name, 'bytes': st['bytes'], 'sha256': st['sha256'], 'triangles': st['triangles']}
            entry.update(measure(path))
            if key == 'landmarks':
                entry.update({'biome': spec['biome'], 'water': bool(spec.get('water')), 'motion': spec['motion']})
            doc[key][spec['id']] = entry
            doc['totalBytes'] += st['bytes']
    spider = common.OUT / 'spider.glb'
    rig = common.HERE / 'spider' / 'rig.json'
    if spider.exists() and rig.exists():
        st = common.glb_stats(spider)
        rj = json.loads(rig.read_text(encoding='utf-8'))
        # rest-pose sizes come from spider_rig.py: a re-imported skinned GLB stands in an animated pose
        doc['spider'] = {'file': 'spider.glb', 'bytes': st['bytes'], 'sha256': st['sha256'],
                         'triangles': st['triangles'], 'joints': st['joints'], 'height': rj['height'],
                         'legSpan': rj['leg_span'], 'bodyLength': rj['body_length'],
                         'bodyRadius': rj['body_radius'],
                         'clips': {'walk': {'duration': rj['clips']['walk'], 'speed': rj['walk_speed']},
                                   'idle': {'duration': rj['clips']['idle']},
                                   'rear': {'duration': rj['clips']['rear']}}}
        doc['totalBytes'] += st['bytes']
    (common.OUT / 'manifest.json').write_text(json.dumps(doc, indent=2) + '\n', encoding='utf-8', newline='\n')
    print('MANIFEST', doc['totalBytes'], sorted(doc['landmarks']), sorted(doc['decor']), bool(doc['spider']), flush=True)


if not args.manifest_only:
    for spec in common.ROSTER['landmarks']:
        if not ONLY or spec['id'] in ONLY:
            build(spec, 'landmark')
    for spec in common.ROSTER['decor']:
        if not ONLY or spec['id'] in ONLY:
            build(spec, 'decor')
manifest()
