"""Build the living-figures chess pack ui/3d/chess/figures-v1/ from the retained source.blend files.

    blender --background --factory-startup --python-exit-code 1 --python assets/chess-3d/figures/build.py -- \
        [--figure white-pawn ...] [--review <dir>]

Per figure: decimate the VARCO body to the triangle budget (skin weights follow), limit and normalise weights,
shrink the textures, scale the T-pose so the figure is HEIGHTS[piece] metres tall, stand its feet on the origin
(the model looks along Blender -Y, which is glTF +Z), measure the walk clip's ground speed and export every NLA
track as a glTF animation (idle, walk, fall, attack). manifest.json is rewritten from the exported files.
"""
import argparse
import hashlib
import json
import struct
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
OUT = ROOT / 'ui/3d/chess/figures-v1'
SQUARE = 0.055
PIECES = ('pawn', 'knight', 'bishop', 'rook', 'queen', 'king')
SIDES = ('white', 'black')
HEIGHTS = {'pawn': 0.068, 'rook': 0.080, 'knight': 0.082, 'bishop': 0.084, 'queen': 0.080, 'king': 0.090}
STEP_SOUND = {'pawn': 'boots', 'rook': 'armor', 'knight': 'armor', 'bishop': 'soft', 'queen': 'soft', 'king': 'boots'}
BODY_SOUND = {'pawn': 'cloth', 'rook': 'armor', 'knight': 'armor', 'bishop': 'cloth', 'queen': 'cloth', 'king': 'cloth'}
SOUND_KINDS = ('step-armor', 'step-boots', 'step-soft', 'swing', 'hit-armor', 'hit-cloth', 'fall-armor', 'fall-cloth', 'cheer')
# the kings' ermine and fur capes and their hair fray at 6,000 triangles in the close-ups of the capture duels
TRIANGLES = {'pawn': 6000, 'rook': 6000, 'knight': 6000, 'bishop': 6000, 'queen': 6000, 'king': 12000}
BASE_PX, NORMAL_PX = 1024, 512
ROUGHNESS = 0.78
BUDGET = 12 * 1024 * 1024

parser = argparse.ArgumentParser()
parser.add_argument('--figure', action='append', default=[])
parser.add_argument('--review', default='')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
figures = args.figure or [f'{s}-{p}' for s in SIDES for p in PIECES if (HERE / f'{s}-{p}' / 'source.blend').exists()]
OUT.mkdir(parents=True, exist_ok=True)


def world_vertices(obj):
    deps = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    mesh = ev.to_mesh()
    points = [ev.matrix_world @ v.co for v in mesh.vertices]
    ev.to_mesh_clear()
    return points


def glb_stats(path):
    data = path.read_bytes()
    assert data[:4] == b'glTF'
    length = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + length])
    tris = sum(doc['accessors'][p['indices']]['count'] // 3 for m in doc['meshes'] for p in m['primitives'])
    joints = sum(len(s['joints']) for s in doc.get('skins', []))
    clips = sorted(a['name'] for a in doc.get('animations', []))
    return tris, joints, clips


def select_only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def build(figure):
    side, piece = figure.split('-', 1)
    bpy.ops.wm.open_mainfile(filepath=str(HERE / figure / 'source.blend'))
    scene = bpy.context.scene
    fps = scene.render.fps
    rig = next(o for o in scene.objects if o.type == 'ARMATURE')
    body = next(o for o in scene.objects if o.type == 'MESH')
    tracks = {t.name: t for t in rig.animation_data.nla_tracks}
    for track in tracks.values():
        track.mute = True
    rig.animation_data.action = None

    # measure the T-pose bind shape
    rig.data.pose_position = 'REST'
    bpy.context.view_layer.update()
    points = world_vertices(body)
    low = min(p.z for p in points)
    height = max(p.z for p in points) - low
    feet = [rig.matrix_world @ rig.data.bones[n].head_local for n in ('LeftFoot', 'RightFoot')]
    centre = (feet[0] + feet[1]) / 2
    scale = HEIGHTS[piece] / height

    # decimate before the armature modifier; vertex groups are interpolated by the collapse
    select_only([body])
    count = sum(len(p.vertices) - 2 for p in body.data.polygons)
    decimate = body.modifiers.new('Decimate', 'DECIMATE')
    decimate.ratio = min(1.0, TRIANGLES[piece] / count)
    decimate.use_collapse_triangulate = True
    bpy.ops.object.modifier_move_to_index(modifier=decimate.name, index=0)
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    for poly in body.data.polygons:
        poly.use_smooth = True

    # textures and surface
    for material in body.data.materials:
        nodes = material.node_tree.nodes
        bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Roughness'].default_value = ROUGHNESS
        for node in nodes:
            if node.type == 'TEX_IMAGE' and node.image:
                target = NORMAL_PX if any(l.to_node.type == 'NORMAL_MAP' for l in node.outputs['Color'].links) else BASE_PX
                if node.image.size[0] > target:
                    node.image.scale(target, target)

    # place: feet centre on the origin, metric height
    rig.data.pose_position = 'POSE'
    rig.scale = (scale, scale, scale)
    rig.location = (-centre.x * scale, -centre.y * scale, -low * scale)
    bpy.context.view_layer.update()

    # clip lengths and the walk's ground speed (the planted foot slides back at walking speed)
    clips = {}
    walk_speed = None
    for name, track in tracks.items():
        action = track.strips[0].action
        start, end = action.frame_range
        clips[name] = round((end - start) / fps, 3)
        if name != 'walk':
            continue
        rig.animation_data.action = action
        if hasattr(rig.animation_data, 'action_slot') and action.slots:
            rig.animation_data.action_slot = action.slots[0]
        samples, previous = [], None
        for frame in range(int(start), int(end) + 1):
            scene.frame_set(frame)
            heads = {n: rig.matrix_world @ rig.pose.bones[n].head for n in ('LeftFoot', 'RightFoot')}
            planted = min(heads, key=lambda n: heads[n].z)
            if previous and previous[0] == planted:
                samples.append(heads[planted].y - previous[1].y)
            previous = (planted, heads[planted])
        samples.sort()
        middle = samples[len(samples) // 4: len(samples) * 3 // 4] or samples
        walk_speed = round(abs(sum(middle) / len(middle)) * fps, 4)
        print(f'WALK {figure} drift {"+Y (forward is -Y)" if sum(middle) > 0 else "-Y"} speed {walk_speed} m/s', flush=True)
        rig.animation_data.action = None
    events = clip_events(scene, rig, tracks, fps)
    print(f'EVENTS {figure} {json.dumps(events)}', flush=True)
    for track in tracks.values():
        track.mute = False
    scene.frame_set(1)

    if args.review:
        review(figure, rig, body, tracks)

    path = OUT / f'{figure}.glb'
    select_only([rig, body])
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format='GLB', use_selection=True, export_yup=True,
        export_apply=False, export_skins=True, export_all_influences=False, export_def_bones=False,
        export_animations=True, export_animation_mode='NLA_TRACKS', export_force_sampling=True,
        export_optimize_animation_size=True, export_anim_slide_to_zero=True, export_reset_pose_bones=True,
        export_image_format='WEBP', export_image_quality=75, export_texcoords=True, export_normals=True,
        export_tangents=False, export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_extras=False, export_draco_mesh_compression_enable=False)
    tris, joints, names = glb_stats(path)
    data = path.read_bytes()
    entry = {'file': path.name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
             'height': HEIGHTS[piece], 'triangles': tris, 'joints': joints,
             'walk_speed': walk_speed or 0.05, 'clips': {n: clips[n] for n in names if n in clips},
             'step': STEP_SOUND[piece], 'body': BODY_SOUND[piece], 'events': events}
    print(f'BUILT {figure} {json.dumps(entry)}', flush=True)
    return entry


def sample(scene, rig, action, names):
    """world positions of the named bones on every frame of the action: [(seconds from the clip start, {name: v})]"""
    rig.animation_data.action = action
    if hasattr(rig.animation_data, 'action_slot') and action.slots:
        rig.animation_data.action_slot = action.slots[0]
    start, end = action.frame_range
    rows = []
    for frame in range(int(round(start)), int(round(end)) + 1):
        scene.frame_set(frame)
        rows.append(((frame - start) / scene.render.fps, {n: (rig.matrix_world @ rig.pose.bones[n].head).copy() for n in names}))
    rig.animation_data.action = None
    return rows


def clip_events(scene, rig, tracks, fps):
    """Sound cue times in seconds from each clip's start: walk = every foot landing (the foot's height reaches its
    low band after a lift), attack = the fastest moment of the striking hand, fall = the hips first reaching their
    low band (the body hits the floor)."""
    events = {}
    if 'walk' in tracks:
        rows = sample(scene, rig, tracks['walk'].strips[0].action, ('LeftFoot', 'RightFoot'))
        # The clip walks in place, so a planted foot slides back (+Y) and a swinging foot moves forward (-Y); the
        # figure bobs in height over the clip, so heights are no reliable cue. A foot lands where its forward swing
        # turns into the backward slide: a local minimum of its Y after a swing of at least a third of its range.
        steps = []
        for foot in ('LeftFoot', 'RightFoot'):
            y = [v[foot].y for _, v in rows]
            span = max(y) - min(y)
            last_max = y[0]
            for i in range(1, len(y) - 1):
                last_max = max(last_max, y[i])
                if y[i] < y[i - 1] and y[i] <= y[i + 1] and last_max - y[i] > span / 3:
                    steps.append(round(rows[i][0], 3))
                    last_max = y[i]
        events['steps'] = sorted(steps)
    if 'attack' in tracks:
        rows = sample(scene, rig, tracks['attack'].strips[0].action, ('LeftHand', 'RightHand'))
        best, when = -1.0, 0.0
        for (t0, a), (t1, b) in zip(rows, rows[1:]):
            speed = max((b[h] - a[h]).length for h in a) / max(t1 - t0, 1e-6)
            if speed > best:
                best, when = speed, t1
        events['attack_hit'] = round(when, 3)
    if 'fall' in tracks:
        rows = sample(scene, rig, tracks['fall'].strips[0].action, ('Hips',))
        z = [v['Hips'].z for _, v in rows]
        lo, hi = min(z), max(z)
        events['fall_impact'] = round(next(t for (t, _), height in zip(rows, z) if height <= lo + 0.12 * (hi - lo)), 3)
    return events


def review(figure, rig, body, tracks):
    """Orthographic renders of idle (front, side) and mid-walk/fall/attack for a visual check."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = 300, 420
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('review') if not scene.world else scene.world
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    scene.world = world
    cam = bpy.data.objects.new('review-cam', bpy.data.cameras.new('review-cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 0.13
    scene.collection.objects.link(cam)
    scene.camera = cam
    sun = bpy.data.objects.new('review-sun', bpy.data.lights.new('review-sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.9, 0.2, -0.5)
    scene.collection.objects.link(sun)
    shots = [('idle', 0.2, 'front'), ('idle', 0.2, 'side'), ('walk', 0.3, 'side'), ('fall', 0.99, 'front'), ('attack', 0.45, 'front')]
    for clip, at, view in shots:
        if clip not in tracks:
            continue
        for name, track in tracks.items():
            track.mute = name != clip
        action = tracks[clip].strips[0].action
        start, end = action.frame_range
        scene.frame_set(int(start + (end - start) * at))
        if view == 'front':
            cam.location, cam.rotation_euler = (0, -1, 0.045), (1.5708, 0, 0)
        else:
            cam.location, cam.rotation_euler = (1, 0, 0.045), (1.5708, 0, 1.5708)
        scene.render.filepath = str(Path(args.review) / f'{figure}-{clip}-{view}.png')
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)


built = {name: build(name) for name in figures}
manifest_path = OUT / 'manifest.json'
manifest = json.loads(manifest_path.read_text(encoding='utf-8')) if manifest_path.exists() else {}
manifest.update({
    'generator': f'Blender {bpy.app.version_string} / assets/chess-3d/figures/build.py',
    'units': 'metres', 'up_axis': 'Y', 'forward_axis': '+Z', 'square_size': SQUARE, 'budget_bytes': BUDGET,
    'license': 'see NOTICE.txt (VARCO 3D generated, AuraGo reference art; not MIT)',
})
manifest.setdefault('figures', {}).update(built)
sounds_dir = OUT / 'sounds'
gains = json.loads((HERE / 'sounds' / 'gains.json').read_text(encoding='utf-8')) if (HERE / 'sounds' / 'gains.json').exists() else {}
manifest['sounds'] = {kind: sorted(f'sounds/{p.name}' for p in sounds_dir.glob(f'{kind}-*.ogg')) for kind in SOUND_KINDS} if sounds_dir.exists() else {}
manifest['sound_gain'] = {kind: gains.get(kind, 0.5) for kind in SOUND_KINDS}
sound_bytes = sum(p.stat().st_size for p in sounds_dir.glob('*.ogg')) if sounds_dir.exists() else 0
manifest['figures'] = dict(sorted(manifest['figures'].items()))
total = sum(f['bytes'] for f in manifest['figures'].values()) + sound_bytes
assert total <= BUDGET, f'pack {total} bytes exceeds {BUDGET}'
manifest_path.write_text(json.dumps(manifest, indent=2, sort_keys=True) + '\n', encoding='utf-8')
print(f'MANIFEST {len(manifest["figures"])} figures, {total} bytes', flush=True)
