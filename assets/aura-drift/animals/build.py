"""Build the Aura Drift animal pack ui/3d/aura-drift/animals-v1/ from the raw Tripo Studio rigs.

    blender --background --factory-startup --python-exit-code 1 --python assets/aura-drift/animals/build.py -- \
        --raw <dir with <kind>_rig.glb> [--only kind,kind] [--review <dir>] [--stage analyze|build]

Per animal (roster: animals.json): import the rigged GLB (Tripo Studio: mesh, skeleton, skin weights), turn the
front to +X, scale it to its game size with the footprint on the origin, author the clips idle, walk, trot and
flail on the Tripo skeleton and export <kind>.glb with WebP textures and the clips as glTF animations. The gait
is forward kinematics: every leg chain swings about its top joint (the swing is spread over the chain, so the
shoulder moves less than the hoof), the knee bends during the swing phase and the body drops by the arc of the
planted feet. manifest.json is rewritten from the files that exist; the raw downloads are checked against the
SHA-256 in <kind>/generation.json.

The models it processes are not MIT (see ui/3d/aura-drift/animals-v1/NOTICE.txt).
"""
import argparse
import json
import math
import struct
import sys
from pathlib import Path
from types import SimpleNamespace

import bpy
from mathutils import Euler, Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(ROOT / 'assets/aura-drift/landmarks'))
import common  # noqa: E402  the shared Blender helpers (reset, select_only, bounds, surface, glb_stats, sha256)

common.OUT = ROOT / 'ui/3d/aura-drift/animals-v1'
ROSTER = json.loads((HERE / 'animals.json').read_text(encoding='utf-8'))
FPS = 30
TAU = math.tau
IDLE_FRAMES, FLAIL_FRAMES = 90, 12
TEXTURE_PX, ROUGHNESS = 1024, 0.85
WALK_PHASES = {'rl': 0.0, 'fl': 0.25, 'rr': 0.5, 'fr': 0.75}          # lateral sequence
TROT_PHASES = {'fl': 0.0, 'rr': 0.0, 'fr': 0.5, 'rl': 0.5}           # diagonal pairs
TRIPOD_PHASES = {'l1': 0.0, 'r2': 0.0, 'l3': 0.0, 'r1': 0.5, 'l2': 0.5, 'r3': 0.5}

parser = argparse.ArgumentParser()
parser.add_argument('--raw', default='')
parser.add_argument('--only', default='')
parser.add_argument('--review', default='')
parser.add_argument('--stage', default='build', choices=['analyze', 'build'])
args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
ONLY = set(filter(None, args.only.split(',')))


def rad(deg):
    return math.radians(deg)


def ease(s):
    return s * s * (3 - 2 * s)


def cycle(p, duty, swing, lift):
    """One leg at phase p in [0, 1): (swing angle, knee bend) in radians. The stance carries the foot back at
    constant speed, the swing brings it forward with a bend that peaks in the middle."""
    if p < duty:
        return swing * (1 - 2 * p / duty), 0.0
    s = (p - duty) / (1 - duty)
    return swing * (2 * ease(s) - 1), lift * math.sin(math.pi * s)


# ---------------------------------------------------------------- mesh and rig
def import_rig(path):
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    rigs = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
    assert len(rigs) == 1 and len(meshes) == 1, [o.name for o in bpy.context.scene.objects]
    rig, mesh = rigs[0], meshes[0]
    for o in list(bpy.context.scene.objects):          # the importer's bone shape helper
        if o is not rig and o is not mesh:
            bpy.data.objects.remove(o, do_unlink=True)
    return rig, mesh


def apply_world(rig, mesh, matrix):
    rig.matrix_world = matrix @ rig.matrix_world
    bpy.context.view_layer.update()
    common.select_only([rig, mesh])
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.context.view_layer.update()


def normalise(rig, mesh, spec):
    """Turn the front to +X, scale to the game size, centre the footprint on the origin, stand on z = 0."""
    apply_world(rig, mesh, Matrix.Rotation(rad(spec.get('yaw', 0)), 4, 'Z'))
    lo, hi = common.bounds(mesh)
    ext = hi - lo
    key, value = spec['size']
    measure = {'height': ext.z, 'span': max(ext.x, ext.y), 'length': ext.x, 'width': ext.y}[key]
    k = value / measure
    centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    apply_world(rig, mesh, Matrix.Scale(k, 4) @ Matrix.Translation(-centre))
    return k


def prune_bones(rig, mesh, keep):
    """Remove leaf bones no vertex is weighted to (the biped rig carries twist, share and eye helper bones)."""
    weight = {g.name: 0.0 for g in mesh.vertex_groups}
    for v in mesh.data.vertices:
        for g in v.groups:
            weight[mesh.vertex_groups[g.group].name] += g.weight
    removed = []
    common.select_only([rig])
    bpy.ops.object.mode_set(mode='EDIT')
    eb = rig.data.edit_bones
    changed = True
    while changed:
        changed = False
        for b in list(eb):
            if not b.children and b.name not in keep and weight.get(b.name, 0.0) <= 1e-6:
                removed.append(b.name)
                eb.remove(b)
                changed = True
    bpy.ops.object.mode_set(mode='OBJECT')
    for name in removed:
        mesh.vertex_groups.remove(mesh.vertex_groups[name])
    return removed


def vertex_stats(mesh):
    """Per bone: the vertices it dominates (its highest weight)."""
    names = [g.name for g in mesh.vertex_groups]
    out = {}
    for v in mesh.data.vertices:
        best = None
        for g in v.groups:
            if best is None or g.weight > best[1]:
                best = (names[g.group], g.weight)
        if best is not None and best[1] > 0:
            out.setdefault(best[0], []).append(mesh.matrix_world @ v.co)
    return out


class Leg:
    """One limb: the bone chain from its top joint to the foot and the rest geometry the gait needs."""

    def __init__(self, key, chain, rig, stats, level_foot=False):
        bones = [rig.data.bones[n] for n in chain]
        for parent, child in zip(bones, bones[1:]):
            assert child.parent == parent, f'{key}: {child.name} is not a child of {parent.name}'
        self.key, self.chain, self.level_foot = key, chain, level_foot
        self.pivot = bones[0].head_local.copy()
        pts = [p for n in chain for p in stats.get(n, [])]
        foot = min(pts, key=lambda p: p.z) if pts else bones[-1].tail_local.copy()
        self.foot = Vector((foot.x, foot.y, 0.0))
        self.length = max(1e-3, self.pivot.z)                      # vertical drop to the ground
        reach = self.foot - self.pivot
        reach.z = 0.0
        self.reach = max(1e-3, reach.length)                      # horizontal distance to the foot
        self.dir = reach.normalized()
        heads = [b.head_local.z for b in bones[1:]]
        self.bend = chain[1 + min(range(len(heads)), key=lambda i: abs(heads[i] - 0.5 * self.pivot.z))] if heads else None
        n = len(chain)
        self.shares = [1.0] if n == 1 else ([0.5, 0.5] if n == 2 else [0.4] + [0.6 / (n - 1)] * (n - 1))


def analyse(kind, spec, rig, mesh):
    a = SimpleNamespace(kind=kind, spec=spec, gait=spec['gait'], rig=rig, mesh=mesh, root=spec['root'], bob={},
                        head=spec.get('head', []), tail=spec.get('tail', []), eyes=spec.get('eyes', []),
                        flippers=spec.get('flippers', {}), claws=spec.get('claws', {}))
    a.legs = [Leg(key, chain, rig, vertex_stats(mesh), spec.get('level_foot', False)) for key, chain in spec['legs'].items()]
    used = [a.root] + a.head + a.tail + a.eyes + [n for leg in a.legs for n in leg.chain]
    for group in (a.flippers, a.claws):
        used += [n for chain in group.values() for n in chain]
    a.animated = sorted(set(used))
    for name in a.animated:
        assert name in rig.data.bones, f'{kind}: no bone {name}'
    lo, hi = common.bounds(mesh)
    a.ext, a.centre, a.size = hi - lo, (lo + hi) / 2, max(hi - lo)
    return a


# ---------------------------------------------------------------- clips
class Pose:
    """Additive rotation (Euler XYZ in armature axes about the bone's head) and translation per bone."""

    def __init__(self):
        self.rot, self.loc = {}, {}

    def r(self, bone, x=0.0, y=0.0, z=0.0):
        v = self.rot.setdefault(bone, [0.0, 0.0, 0.0])
        v[0] += x
        v[1] += y
        v[2] += z

    def t(self, bone, x=0.0, y=0.0, z=0.0):
        v = self.loc.setdefault(bone, [0.0, 0.0, 0.0])
        v[0] += x
        v[1] += y
        v[2] += z


def leg_swing(pose, leg, theta, knee):
    """Swing a leg chain about the lateral axis (Y); theta > 0 carries the foot forward (to +X)."""
    if leg.level_foot:
        # the thigh and the calf swing, the foot is turned back so that the sole stays parallel to the ground
        pose.r(leg.chain[0], y=-0.5 * theta)
        pose.r(leg.chain[1], y=-0.5 * theta + knee)
        pose.r(leg.chain[2], y=theta - knee)
        return
    for name, share in zip(leg.chain, leg.shares):
        pose.r(name, y=-share * theta + (knee if name == leg.bend else 0.0))


def crab_leg(pose, leg, phi, lift):
    """Crab leg: swing about the vertical axis (phi > 0 carries the tip forward), lift about the axis across it."""
    d = leg.dir
    pose.r(leg.chain[0], x=d.y * lift, y=-d.x * lift, z=-math.copysign(1.0, d.y) * phi)


def swing_legs(pose, a, phases, u, clip):
    """Swing every leg through its phase of the cycle."""
    swing, duty, lift = rad(clip['swing']), clip['duty'], rad(clip['lift'])
    for leg in a.legs:
        leg_swing(pose, leg, *cycle((u + phases[leg.key]) % 1.0, duty, swing, lift))


def head(a, pose, pitch=0.0, yaw=0.0, roll=0.0):
    for i, name in enumerate(a.head):
        k = 1.0 if i == 0 else 0.5
        pose.r(name, x=roll * k, y=pitch * k, z=yaw * k)


def tail(a, pose, wag=0.0, lift=0.0):
    for name in a.tail:
        pose.r(name, y=lift * 0.6, z=wag * 0.6)


def limbs(a, pose, wave, amount):
    """Flippers or claws: wave > 0 lifts the left one, wave < 0 the right one; the eyes wiggle against it."""
    for group, sign in ((a.flippers, 1.0), (a.claws, 1.0)):
        if group:
            pose.r(group['l'][0], x=rad(amount) * wave)
            pose.r(group['r'][0], x=-rad(amount) * wave)
    for i, name in enumerate(a.eyes):
        pose.r(name, y=rad(amount) * math.sin(2 * TAU * wave) * (1 if i % 2 else -1))


def quadruped(a, clip, phases, lively):
    def fn(pose, u):
        swing_legs(pose, a, phases, u, clip)
        pose.r(a.root, x=rad(1.4 * lively) * math.sin(TAU * u), y=rad(0.9 * lively) * math.sin(2 * TAU * u + 1.0))
        head(a, pose, pitch=rad(5 * lively) * math.sin(2 * TAU * u + 0.5), yaw=rad(2.5) * math.sin(TAU * u))
        tail(a, pose, wag=rad(9 * lively) * math.sin(2 * TAU * u), lift=rad(3) * math.sin(TAU * u))
    return fn


def biped(a, clip, lively):
    def fn(pose, u):
        swing_legs(pose, a, {'l': 0.0, 'r': 0.5}, u, clip)
        lean = -rad(6 * lively) * math.cos(TAU * (u - clip['duty'] / 2))          # over the planted foot
        pose.r(a.root, x=lean, z=rad(4 * lively) * math.sin(TAU * u))
        head(a, pose, pitch=rad(3 * lively) * math.sin(2 * TAU * u), roll=-0.5 * lean)
        limbs(a, pose, math.sin(2 * TAU * u), 10 * lively)
    return fn


def octopod(a, clip, lively):
    def fn(pose, u):
        swing, duty, lift = rad(clip['swing']), clip['duty'], rad(clip['lift'])
        for leg in a.legs:
            p = (u + TRIPOD_PHASES[leg.key]) % 1.0
            if p < duty:
                crab_leg(pose, leg, swing * (1 - 2 * p / duty), 0.0)
            else:
                s = (p - duty) / (1 - duty)
                crab_leg(pose, leg, swing * (2 * ease(s) - 1), lift * math.sin(math.pi * s))
        pose.r(a.root, z=rad(2 * lively) * math.sin(TAU * u))
        limbs(a, pose, math.sin(2 * TAU * u), 4 * lively)
    return fn


def idle(a):
    def fn(pose, u):
        sway = math.sin(TAU * u)
        head(a, pose, pitch=rad(2) * math.sin(2 * TAU * u + 0.6), yaw=rad(6) * sway, roll=rad(2.5) * math.sin(TAU * u + 1.0))
        tail(a, pose, wag=rad(16) * math.sin(3 * TAU * u), lift=rad(4) * sway)
        pose.r(a.root, x=rad(0.4) * sway, z=rad(1.2) * math.sin(TAU * u + 0.8))
        limbs(a, pose, sway, 6)
    return fn


def flail(a):
    def fn(pose, u):
        w = 2 * TAU * u
        for i, leg in enumerate(a.legs):
            if a.gait == 'octopod':
                crab_leg(pose, leg, rad(24) * math.sin(w + i * 1.9), rad(30) * (0.5 + 0.5 * math.sin(w + i * 1.3)))
            else:
                leg_swing(pose, leg, rad(42) * math.sin(w + i * 1.9), rad(38) * (0.5 + 0.5 * math.sin(w + i * 1.3)))
        pose.r(a.root, x=rad(5) * math.sin(w), z=rad(4) * math.sin(w + 1))
        head(a, pose, roll=rad(14) * math.sin(w), pitch=rad(10) * math.sin(w + 1), yaw=rad(8) * math.sin(w + 2))
        tail(a, pose, wag=rad(24) * math.sin(w + 2), lift=rad(10) * math.sin(w))
        limbs(a, pose, math.sin(w), 18)
    return fn


def clips_for(a):
    spec, gait = a.spec, a.gait
    if gait == 'quadruped':
        walk, trot = quadruped(a, spec['walk'], WALK_PHASES, 1.0), quadruped(a, spec['trot'], TROT_PHASES, 1.5)
    elif gait == 'biped':
        walk, trot = biped(a, spec['walk'], 1.0), biped(a, spec['trot'], 1.5)
    else:
        walk, trot = octopod(a, spec['walk'], 1.0), octopod(a, spec['trot'], 1.4)
    return [('idle', IDLE_FRAMES, idle(a)), ('walk', spec['walk']['frames'], walk), ('trot', spec['trot']['frames'], trot),
            ('flail', FLAIL_FRAMES, flail(a))]


def clip_speed(a, name):
    """Ground speed of a gait clip in m/s: a planted foot slides back by the stride during its stance."""
    clip = a.spec.get(name)
    if not clip:
        return None
    swing = rad(clip['swing'])
    if a.gait == 'octopod':
        stride = sum(2 * leg.reach * swing for leg in a.legs) / len(a.legs)
    else:
        stride = sum(2 * leg.length * math.sin(swing) for leg in a.legs) / len(a.legs)
    return stride / (clip['duty'] * clip['frames'] / FPS)


def set_bone(rig, name, loc, rot, frame):
    """Key a bone with a translation and a rotation about its head, both given in armature axes and relative
    to the parent (conjugating with the rest orientation turns them into bone-local values)."""
    pb = rig.pose.bones[name]
    rest = rig.data.bones[name].matrix_local.to_3x3()
    inv = rest.inverted()
    pb.location = inv @ Vector(loc) if loc is not None else Vector()
    pb.rotation_quaternion = (inv @ rot.to_matrix() @ rest).to_quaternion() if rot is not None else (1, 0, 0, 0)
    pb.keyframe_insert('location', frame=frame)
    pb.keyframe_insert('rotation_quaternion', frame=frame)


def author(a, name, frames, fn):
    """Key every frame with fn(pose, phase). The root is keyed twice: once with its rotation, then the mesh is
    evaluated and the root is lowered or raised so that its lowest vertex stands on the ground."""
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    a.rig.animation_data_create()
    a.rig.animation_data.action = action
    for pb in a.rig.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    bob = []
    for f in range(frames + 1):
        bpy.context.scene.frame_set(f)
        pose = Pose()
        fn(pose, f / frames)
        for bone in a.animated:
            rot, loc = pose.rot.get(bone), pose.loc.get(bone)
            if bone != a.root:
                set_bone(a.rig, bone, loc, Euler(rot, 'XYZ') if rot is not None else None, f)
        rot, loc = pose.rot.get(a.root), pose.loc.get(a.root, [0.0, 0.0, 0.0])
        rot = Euler(rot, 'XYZ') if rot is not None else None
        set_bone(a.rig, a.root, loc, rot, f)
        bpy.context.view_layer.update()
        low = min(v.co.z for v in a.mesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices)
        bob.append(-low)
        set_bone(a.rig, a.root, [loc[0], loc[1], loc[2] - low], rot, f)
    a.bob[name] = (round(min(bob), 3), round(max(bob), 3))
    return action


# ---------------------------------------------------------------- review renders and export
def review(a, out, actions, frames):
    out.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'TEXTURE'
    scene.render.resolution_x, scene.render.resolution_y = 640, 480
    cam = bpy.data.objects.new('review-cam', bpy.data.cameras.new('review-cam'))
    scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = a.size * 1.6          # the scale is the width of a 4:3 frame; the height must fit the animal
    scene.camera = cam
    dirs = {'side': Vector((0, -1, 0.05)), 'q': Vector((1, -1, 0.55)), 'front': Vector((1, 0, 0.1)), 'top': Vector((0, 0.001, 1))}
    jobs = [('rest', None, [0], ['front', 'side', 'top'])]
    jobs += [(f'clip-{n}', n, [0, f // 4, f // 2, 3 * f // 4], ['side', 'q']) for n, f in frames.items()]
    for label, clip, at, views in jobs:
        a.rig.animation_data.action = actions[clip] if clip else None
        a.rig.data.pose_position = 'POSE' if clip else 'REST'
        for view in views:
            d = dirs[view].normalized()
            cam.location = a.centre + d * a.size * 3
            cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            for f in at:
                scene.frame_set(f)
                scene.render.filepath = str(out / f'{a.kind}-{label}-{view}-{f:03d}.png')
                bpy.ops.render.render(write_still=True)
    a.rig.data.pose_position = 'POSE'


def export(a, path):
    common.select_only([a.rig, a.mesh])
    tmp = Path(str(path) + '.tmp.glb')
    bpy.ops.export_scene.gltf(
        filepath=str(tmp), export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_skins=True, export_all_influences=False, export_def_bones=False, export_animations=True,
        export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_optimize_animation_size=True,
        export_optimize_animation_keep_anim_armature=False, export_anim_slide_to_zero=True,
        export_reset_pose_bones=True, export_image_format='WEBP', export_image_quality=80, export_texcoords=True,
        export_normals=True, export_tangents=False, export_materials='EXPORT', export_cameras=False,
        export_lights=False, export_extras=False)
    tmp.replace(path)


def clip_durations(path):
    data = Path(path).read_bytes()
    doc = json.loads(data[20:20 + struct.unpack_from('<I', data, 12)[0]])
    out = {}
    for anim in doc.get('animations', []):
        out[anim['name']] = round(max(doc['accessors'][s['input']].get('max', [0])[0] for s in anim['samplers']), 3)
    return out


def manifest(speeds):
    path = common.OUT / 'manifest.json'
    doc = json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}
    doc.update({'version': 1, 'generator': 'assets/aura-drift/animals/build.py', 'animals': doc.get('animals', {})})
    doc['totalBytes'] = 0
    for kind in ROSTER:
        glb = common.OUT / f'{kind}.glb'
        if not glb.exists():
            doc['animals'].pop(kind, None)
            continue
        st = common.glb_stats(glb)
        entry = {'file': glb.name, 'bytes': st['bytes'], 'sha256': st['sha256'], 'triangles': st['triangles'],
                 'joints': st['joints'], 'clips': {}}
        if kind in speeds:
            (lo, hi), clip_speeds = speeds[kind]
            entry.update({'height': round(hi.z - lo.z, 3), 'length': round(hi.x - lo.x, 3), 'width': round(hi.y - lo.y, 3)})
            entry['clips'] = {n: {'duration': d, **({'speed': round(clip_speeds[n], 2)} if n in clip_speeds else {})}
                              for n, d in clip_durations(glb).items()}
        else:
            # A kind that was not rebuilt keeps its measured size and clip speeds from the manifest on disk.
            old = doc['animals'].get(kind, {})
            entry.update({k: v for k, v in old.items() if k in ('height', 'length', 'width')})
            entry['clips'] = {n: dict(old.get('clips', {}).get(n, {}), duration=d) for n, d in clip_durations(glb).items()}
        doc['animals'][kind] = entry
        doc['totalBytes'] += st['bytes']
    path.write_text(json.dumps(doc, indent=2) + '\n', encoding='utf-8', newline='\n')
    print('MANIFEST', doc['totalBytes'], sorted(doc['animals']), flush=True)


def build(kind):
    spec = ROSTER[kind]
    raw = Path(args.raw) / f'{kind}_rig.glb'
    if not raw.exists():
        print(f'SKIP {kind}: no raw download', flush=True)
        return None
    want, got = provenance_sha(kind), common.sha256(raw)
    assert want in (None, got), f'{kind}: raw download {got} does not match generation.json {want}'
    common.reset()
    rig, mesh = import_rig(raw)
    scale = normalise(rig, mesh, spec)
    named = {n for key in ('root', 'head', 'tail', 'eyes') for n in ([spec[key]] if key == 'root' else spec.get(key, []))}
    named |= {n for group in ('legs', 'flippers', 'claws') for chain in spec.get(group, {}).values() for n in chain}
    removed = prune_bones(rig, mesh, named)
    mesh.name = mesh.data.name = f'{kind}-body'
    rig.name = rig.data.name = f'{kind}-rig'
    a = analyse(kind, spec, rig, mesh)
    print('LEGS', kind, 'scale', round(scale, 4), 'pruned', removed, 'size', [round(v, 3) for v in a.ext], flush=True)
    for leg in a.legs:
        print('   ', leg.key, 'pivot', [round(v, 3) for v in leg.pivot], 'foot', [round(v, 3) for v in leg.foot],
              'length', round(leg.length, 3), 'reach', round(leg.reach, 3), 'bend', leg.bend, flush=True)
    speeds = {n: round(clip_speed(a, n), 2) for n in ('walk', 'trot')}
    print('SPEED', kind, speeds, flush=True)
    if args.stage == 'analyze':
        return None
    common.surface(mesh, TEXTURE_PX, 0, ROUGHNESS, 0.0)
    clips = clips_for(a)
    actions, frames = {}, {}
    for name, count, fn in clips:
        actions[name] = author(a, name, count, fn)
        frames[name] = count
        print('BOB', kind, name, 'root z range', a.bob[name], flush=True)
    if args.review:
        review(a, Path(args.review), actions, frames)
    rig.animation_data.action = None
    for name, action in actions.items():
        track = rig.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, action)
    common.OUT.mkdir(parents=True, exist_ok=True)
    path = common.OUT / f'{kind}.glb'
    export(a, path)
    st = common.glb_stats(path)
    print('BUILT', kind, json.dumps({k: st[k] for k in ('bytes', 'triangles', 'joints', 'clips')}), flush=True)
    return common.bounds(mesh), speeds


def provenance_sha(kind):
    gen = HERE / kind / 'generation.json'
    if not gen.exists():
        return None
    return json.loads(gen.read_text(encoding='utf-8')).get('tripo', {}).get('raw_mesh_sha256')


built = {}
for kind in ROSTER:
    if ONLY and kind not in ONLY:
        continue
    result = build(kind)
    if result:
        built[kind] = result
if args.stage == 'build':
    manifest(built)
