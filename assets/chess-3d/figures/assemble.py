"""Assemble one living chess figure from its raw VARCO downloads into an editable source.blend.

The VARCO rig GLB carries the skinned T-pose mesh; every VARCO Animate download carries the same mesh and
skeleton again plus one action. This script keeps the rig's mesh and armature, harvests the action of each
animation download under its runtime clip name (idle, walk, fall, attack), stores every clip as an NLA track
and saves the scene with packed textures.

    blender --background --factory-startup --python-exit-code 1 --python assets/chess-3d/figures/assemble.py -- \
        --raw <dir with raw VARCO GLBs> --figure white-pawn \
        --clip walk=walk_looping --clip idle=standing_idle_1_looping --clip fall=hit_fall --clip attack=sword_slash

Reads <raw>/<figure>-rig.glb and <raw>/<figure>-anim-<key>.glb, writes assets/chess-3d/figures/<figure>/source.blend.
"""
import argparse
import os
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--raw', required=True)
parser.add_argument('--figure', required=True)
parser.add_argument('--source', default='', help='raw file prefix when it differs from the figure name')
parser.add_argument('--clip', action='append', default=[], help='runtime=varco_key')
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
RAW = Path(args.raw)
PREFIX = args.source or args.figure
clips = []
for item in args.clip:                      # runtime=varco_key or runtime=varco_key@first-last (keep those frames)
    name, key = item.split('=', 1)
    key, _, span = key.partition('@')
    clips.append((name, key, tuple(float(v) for v in span.split('-')) if span else None))
assert {'idle', 'walk'} <= {name for name, _, _ in clips}, 'idle and walk are required'


def trim(action, first, last):
    """Delete the keys outside [first, last]; the clip keeps its own start so the runtime crossfades into it."""
    from bpy_extras import anim_utils
    for slot in action.slots:
        bag = anim_utils.action_get_channelbag_for_slot(action, slot)
        for curve in bag.fcurves if bag else []:
            for point in [p for p in curve.keyframe_points if not first - 1e-3 <= p.co.x <= last + 1e-3][::-1]:
                curve.keyframe_points.remove(point)
            curve.update()
    action.use_frame_range = True
    action.frame_start, action.frame_end = first, last

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before]


objects = import_glb(RAW / f'{PREFIX}-rig.glb')
rig = next(o for o in objects if o.type == 'ARMATURE')
body = next(o for o in objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers))
for obj in objects:
    if obj not in (rig, body):
        bpy.data.objects.remove(obj, do_unlink=True)   # VARCO ships a stray unit icosphere next to the rig
rig.name, body.name = f'{args.figure}_Rig', f'{args.figure}_Body'
rig.data.name, body.data.name = rig.name, body.name
if rig.animation_data:
    rig.animation_data.action = None
rest = {bone.name: bone.matrix_local.copy() for bone in rig.data.bones}

rig.animation_data_create()
for clip, key, span in clips:
    path = RAW / f'{PREFIX}-anim-{key}.glb'
    if not path.exists():
        print(f'MISSING {clip} {path.name}', flush=True)
        continue
    imported = import_glb(path)
    source = next(o for o in imported if o.type == 'ARMATURE')
    action = source.animation_data.action
    assert set(source.data.bones.keys()) == set(rest), f'{key}: skeleton differs'
    # Each download rests where its clip starts: the whole skeleton is shifted on the ground plane, but every
    # bone keeps its orientation and its offset to the others, so the local keys transfer unchanged.
    shift = source.data.bones['Root'].head_local - rest['Root'].to_translation()
    drift = max((source.data.bones[name].matrix_local.to_translation() - shift - matrix.to_translation()).length
                for name, matrix in rest.items())
    turn = max(source.data.bones[name].matrix_local.to_quaternion().rotation_difference(matrix.to_quaternion()).angle
               for name, matrix in rest.items())
    assert drift < 1e-3 and turn < 1e-3 and abs(shift.z) < 1e-3, f'{key}: rest differs (drift {drift}, turn {turn}, shift {shift})'
    action.name = clip
    action.use_fake_user = True
    if span:
        trim(action, *span)
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    track = rig.animation_data.nla_tracks.new()
    track.name = clip
    strip = track.strips.new(clip, int(action.frame_range[0]), action)
    if hasattr(strip, 'action_slot') and action.slots:
        strip.action_slot = action.slots[0]
    track.mute = True
    print(f'CLIP {clip} <- {key} frames {tuple(round(v, 2) for v in action.frame_range)}', flush=True)

# drop everything the animation imports dragged in (their meshes, materials and images)
for _ in range(3):
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
bpy.ops.file.pack_all()
out = HERE / args.figure / 'source.blend'
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True)
print(f'SAVED {out} {os.path.getsize(out)} bytes, tracks {[t.name for t in rig.animation_data.nla_tracks]}', flush=True)
