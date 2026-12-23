"""Pose the FINAL GLB (re-imported) and render contact sheets.

    blender -b --factory-startup -P assets/chat-threedee/check_robot.py -- <white|red> [model folder] [sheet ...]

sheets: turn compare joints action close uv lamps   (default: all)
Poses are given in glTF bone-local axes, read from the GLB itself, so the sheets
also prove the axis meanings written down in README.md. They go to <temp>/aurago-chat-threedee/sheets.
"""
import os
import sys
import math
import json
import struct
import tempfile
import numpy as np
import bpy
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
SHEETS = os.path.join(tempfile.gettempdir(), 'aurago-chat-threedee', 'sheets')
MODELS = os.path.normpath(os.path.join(HERE, '..', '..', 'ui', '3d'))
ARGS = sys.argv[sys.argv.index('--') + 1:]
NAME = ARGS[0]
FOLDER = next((os.path.abspath(a) for a in ARGS[1:] if os.path.isdir(a)), os.path.join(MODELS, 'chat-threedee', 'v1'))
WANT = [a for a in ARGS[1:] if not os.path.isdir(a)] or ['turn', 'compare', 'joints', 'action', 'close', 'uv', 'lamps']
GLB = os.path.join(FOLDER, f'robot-{NAME}.glb')
SRC = os.path.join(MODELS, {'white': 'robot.glb', 'red': 'redrobot.glb'}[NAME])
os.makedirs(SHEETS, exist_ok=True)

C = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))  # Blender -> glTF


def gltf_rotations():
    b = open(GLB, 'rb').read()
    j = json.loads(b[20:20 + struct.unpack('<I', b[12:16])[0]])
    nodes = j['nodes']
    out = {}

    def walk(i, q, m):
        n = nodes[i]
        lm = Matrix.LocRotScale(Vector(n.get('translation', (0, 0, 0))),
                                Quaternion((n.get('rotation', (0, 0, 0, 1))[3], *n.get('rotation', (0, 0, 0, 1))[:3])),
                                Vector(n.get('scale', (1, 1, 1))))
        wm = m @ lm
        out[n.get('name')] = wm
        for c in n.get('children', []):
            walk(c, None, wm)

    for r in j['scenes'][0]['nodes']:
        walk(r, None, Matrix())
    return out


GW = gltf_rotations()


def setup(res_x, res_y, samples=32):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.ops.preferences.addon_enable(module='cycles')
    except Exception:
        pass
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'ONEAPI'
    p.get_devices()
    for d in p.devices:
        d.use = d.type == 'ONEAPI'
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'GPU'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.resolution_x, s.render.resolution_y = res_x, res_y
    s.render.use_persistent_data = True
    s.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = (.55, .62, .7, 1)
    bg.inputs[1].default_value = .7
    for energy, rot in ((3.0, (.6, .35, 0)), (1.0, (1.2, -0.9, 0.4))):
        sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN'))
        sun.data.energy = energy
        sun.data.angle = .12
        sun.rotation_euler = rot
        s.collection.objects.link(sun)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    s.collection.objects.link(cam)
    s.camera = cam
    cam.data.type = 'ORTHO'
    return s, cam


def load_new():
    bpy.ops.import_scene.gltf(filepath=GLB)
    rig = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE'][0]
    for o in list(bpy.context.scene.objects):
        if o.type == 'MESH' and not o.name.startswith(('body', 'visor')):
            o.hide_render = True  # importer's bone shape
    return rig


def load_orig():
    bpy.ops.import_scene.gltf(filepath=SRC)
    o = [x for x in bpy.context.selected_objects if x.type == 'MESH'][0]
    m = Matrix.Rotation(-math.pi / 2, 4, 'Z') @ o.matrix_world
    o.parent = None
    o.matrix_world = m
    return o


AXIS = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}


def pose(rig, spec):
    """spec: list of (bone, axis, degrees); applied in order in the bone's glTF local frame"""
    for pb in rig.pose.bones:
        pb.matrix_basis = Matrix()
    acc = {}
    for bone, axis, deg in spec:
        if bone not in rig.pose.bones:
            continue
        rest = rig.matrix_world.to_3x3() @ rig.data.bones[bone].matrix_local.to_3x3()
        g = GW[bone].to_3x3()
        world_axis = (C.inverted() @ (g @ AXIS[axis])).normalized()
        local_axis = (rest.inverted() @ world_axis).normalized()
        q = Quaternion(local_axis, math.radians(deg))
        acc[bone] = acc.get(bone, Quaternion()) @ q
    for bone, q in acc.items():
        rig.pose.bones[bone].matrix_basis = q.to_matrix().to_4x4()
    bpy.context.view_layer.update()


def aim(cam, direction, target=(0, 0, 0), scale=1.08):
    d = Vector(direction).normalized()
    cam.location = Vector(target) + d * 4
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.ortho_scale = scale


def shot(s, tag):
    path = os.path.join(SHEETS, f'.tile-{NAME}-{tag}.png')
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    os.remove(path)
    return a.reshape(h, w, 4).copy()


def sheet(rows, file):
    h = [max(t.shape[0] for t in r) for r in rows]
    W = max(sum(t.shape[1] for t in r) for r in rows)
    S = np.zeros((sum(h), W, 4), np.float32)
    S[..., 3] = 1
    y = sum(h)
    for r, hh in zip(rows, h):
        y -= hh
        x = 0
        for t in r:
            S[y:y + t.shape[0], x:x + t.shape[1]] = t
            x += t.shape[1]
        S[y:y + 2, :, :3] = 0
    out = bpy.data.images.new('o', W, sum(h))
    out.pixels.foreach_set(S.ravel())
    out.filepath_raw = os.path.join(SHEETS, f'{NAME}-{file}.png')
    out.file_format = 'PNG'
    out.save()
    print('SHEET', out.filepath_raw)


def around(az, el=0.06):
    a = math.radians(az)
    return (math.sin(a), -math.cos(a), el)


def both(bone, axis, deg, mirror=False):
    return [(f'{bone}_l', axis, deg), (f'{bone}_r', axis, -deg if mirror else deg)]


def lift(deg):
    if NAME == 'red':
        return both('shoulder', 'Z', deg * 0.3, True) + both('upper_arm', 'Z', deg * 0.7, True)
    return both('upper_arm', 'Z', deg, True)


JOINTS = [
    ('elbow 0/45/90', [both('forearm', 'X', a) for a in (0, 45, 90)], 70),
    ('shoulder lift 0/45/80', [lift(a) for a in (0, 45, 80)], 10),
    ('shoulder swing -30/30/60', [both('upper_arm', 'X', a) for a in (-30, 30, 60)], 65),
    ('wrist', [both('hand', 'X', a) for a in (-35, 20, 40)], 50),
    ('head turn 0/22/45', [[('head', 'Y', a)] for a in (0, 22, 45)], 0),
    ('head nod -25/12/25', [[('head', 'X', a)] for a in (-25, 12, 25)], 75),
    ('antenna 0/15/30', [[('antenna1', 'X', a * 0.6), ('antenna2', 'X', a * 0.4)] if NAME == 'white'
                         else [('antenna1', 'X', a)] for a in (0, 15, 30)], 90),
]
if NAME == 'red':
    JOINTS += [
        ('knee 0/45/90', [both('shin', 'X', a) for a in (0, 45, 90)], 80),
        ('hip 0/45/70', [both('thigh', 'X', a) for a in (0, 45, 70)], 80),
        ('one knee up', [[('thigh_l', 'X', a), ('shin_l', 'X', a * 1.25)] for a in (20, 45, 70)], 50),
        ('ankle -25/12/25', [both('foot', 'X', a) for a in (-25, 12, 25)], 80),
        ('torso twist 0/15/30', [[('torso', 'Y', a)] for a in (0, 15, 30)], 15),
    ]

ACTIONS = {
    'white': [
        ('aim right, leaning', [('torso', 'X', 14), ('head', 'X', -10), ('head', 'Y', -8),
                                ('upper_arm_r', 'X', 68), ('upper_arm_r', 'Z', -12), ('forearm_r', 'X', 28),
                                ('upper_arm_l', 'X', -30), ('upper_arm_l', 'Z', 18), ('forearm_l', 'X', 35),
                                ('antenna1', 'X', -18), ('antenna2', 'X', -12)]),
        ('cheer', [('head', 'X', -12), ('upper_arm_l', 'Z', 80), ('upper_arm_r', 'Z', -80),
                   ('forearm_l', 'X', 50), ('forearm_r', 'X', 50), ('antenna1', 'X', 15)]),
        ('facepalm', [('head', 'X', 18), ('upper_arm_l', 'X', 85), ('upper_arm_l', 'Z', 10),
                      ('forearm_l', 'X', 90), ('hand_l', 'X', 20)]),
    ],
    'red': [
        ('landing crouch', [('thigh_l', 'X', 55), ('thigh_r', 'X', 55), ('shin_l', 'X', 90), ('shin_r', 'X', 90),
                            ('foot_l', 'X', 25), ('foot_r', 'X', 25), ('thigh_l', 'Z', 8), ('thigh_r', 'Z', -8),
                            ('torso', 'X', 14), ('head', 'X', -10),
                            ('upper_arm_l', 'Z', 25), ('upper_arm_r', 'Z', -25), ('forearm_l', 'X', 45),
                            ('forearm_r', 'X', 45)]),
        ('block, both forearms up', [('head', 'X', 8), ('upper_arm_l', 'X', 50), ('upper_arm_r', 'X', 50),
                                     ('upper_arm_l', 'Z', 8), ('upper_arm_r', 'Z', -8),
                                     ('forearm_l', 'X', 88), ('forearm_r', 'X', 88)]),
        ('dash punch', [('torso', 'Y', -25), ('torso', 'X', 12), ('upper_arm_l', 'X', 75), ('forearm_l', 'X', 15),
                        ('upper_arm_r', 'X', -35), ('forearm_r', 'X', 80), ('thigh_r', 'X', -20),
                        ('shin_r', 'X', 55), ('thigh_l', 'X', 30), ('shin_l', 'X', 30)]),
    ],
}[NAME]

# --------------------------------------------------------------------------- sheets
if 'turn' in WANT:
    rows = []
    for orig in (True, False):
        s, cam = setup(520, 640, 24)
        load_orig() if orig else load_new()
        row = []
        for k in range(8):
            aim(cam, around(k * 45))
            row.append(shot(s, f't{k}'))
        rows.append(row)
    sheet(rows, 'a-turntable')

if 'compare' in WANT:
    big, small = [], []
    for orig in (True, False):
        s, cam = setup(900, 1100, 48)
        load_orig() if orig else load_new()
        row = []
        for k, az in enumerate((0, 35, 180)):
            aim(cam, around(az), scale=1.06)
            row.append(shot(s, f'c{k}'))
        big.append(row)
        s.render.resolution_x, s.render.resolution_y = 270, 320
        row = []
        for k, az in enumerate((0, 35, 90, 180)):
            aim(cam, around(az), scale=1.067)
            row.append(shot(s, f's{k}'))
        small.append(row)
    sheet(big, 'a-compare-1000px')
    sheet([small[0] + small[1]], 'a-compare-300px')

if 'joints' in WANT:
    s, cam = setup(520, 600, 24)
    rig = load_new()
    rows = []
    for title, specs, az in JOINTS:
        row = []
        for view in (0, az if az else 40):
            for k, spec in enumerate(specs):
                pose(rig, spec)
                aim(cam, around(view, 0.12), scale=1.34)
                row.append(shot(s, f'j{view}{k}'))
        rows.append(row)
        print('ROW', len(rows), title)
    half = (len(rows) + 1) // 2
    sheet(rows[:half], 'b-joints-1')
    sheet(rows[half:], 'b-joints-2')

if 'action' in WANT:
    s, cam = setup(800, 900, 48)
    rig = load_new()
    rows = []
    for i, (title, spec) in enumerate(ACTIONS):
        pose(rig, spec)
        row = []
        for k, az in enumerate((0, 40, 90, 150)):
            aim(cam, around(az, 0.18), scale=1.3)
            row.append(shot(s, f'x{i}{k}'))
        rows.append(row)
    sheet(rows, 'c-actions')

# pose-dependent close-ups: (target, direction, scale, pose)
if 'close' in WANT:
    s, cam = setup(900, 900, 64)
    rig = load_new()
    pose(rig, [])

    def joint(n):
        return rig.matrix_world @ rig.pose.bones[n].head

    head = joint('head')
    vz = 0.035 if NAME == 'white' else 0.205
    shots = [((0, 0, vz), around(0, 0), 0.56 if NAME == 'white' else 0.40, []),
             ((0, 0, vz), around(48, 0.15), 0.56 if NAME == 'white' else 0.40, [])]
    hand = [o for o in s.objects if o.name.startswith('muzzle_l')][0].matrix_world.translation.copy()
    shots += [(hand, around(20, 0.1), 0.2, []), (hand, around(80, 0.2), 0.2, [])]
    el = joint('forearm_l')
    for ang in (0, 90):
        shots.append((el, around(80, 0.15), 0.3, [('forearm_l', 'X', ang), ('upper_arm_l', 'Z', 35)]))
    if NAME == 'red':
        kn = joint('shin_l')
        for ang in (0, 90):
            shots.append((kn, around(75, 0.1), 0.3, [('shin_l', 'X', ang)]))
        for az in (25, 155):
            shots.append((kn, around(az, 0.05), 0.3, [('shin_l', 'X', 60), ('thigh_l', 'X', 40)]))
        shots.append((joint('upper_arm_l'), around(30, 0.3), 0.34, [('upper_arm_l', 'Z', 56), ('shoulder_l', 'Z', 24)]))
        shots.append((joint('torso'), around(30, 0.2), 0.4, [('torso', 'Y', 30)]))
    else:
        shots.append((joint('upper_arm_l'), around(20, 0.3), 0.3, [('upper_arm_l', 'Z', 80)]))
        shots.append((joint('head'), around(30, 0.1), 0.36, [('head', 'Y', 45)]))
        shots.append((joint('head'), around(0, -0.25), 0.36, [('head', 'X', -25)]))
        shots.append((joint('head'), around(60, -0.2), 0.36, [('head', 'X', -25)]))
        shots.append((joint('upper_arm_l'), around(80, 0.2), 0.3, [('upper_arm_l', 'Z', 80)]))
        shots.append((joint('upper_arm_l'), around(20, 0.6), 0.3, [('upper_arm_l', 'X', 60)]))
    tiles = []
    for i, (target, d, scale, spec) in enumerate(shots):
        pose(rig, spec)
        aim(cam, d, target, scale)
        tiles.append(shot(s, f'd{i}'))
    sheet([tiles[i:i + 4] for i in range(0, len(tiles), 4)], 'd-closeups')

if 'origclose' in WANT:
    s, cam = setup(900, 900, 64)
    rows = []
    for orig in (True, False):
        s, cam = setup(900, 900, 64)
        load_orig() if orig else load_new()
        tiles = []
        for i, (target, d, scale) in enumerate((((0.27, -0.02, -0.12), around(80, 0.15), 0.3),
                                                ((0.16, 0.0, -0.2), around(75, 0.1), 0.3))):
            aim(cam, d, target, scale)
            tiles.append(shot(s, f'o{i}'))
        rows.append(tiles)
    sheet(rows, 'd-original-close')

if 'uv' in WANT:
    s, cam = setup(900, 800, 16)
    rig = load_new()
    vis = [o for o in s.objects if o.type == 'MESH' and o.name.startswith('visor')][0]
    n = 512
    g = np.zeros((n, n, 4), np.float32)
    g[..., 3] = 1
    u, v = np.meshgrid(np.arange(n) / n, np.arange(n) / n)
    cell = ((u * 8).astype(int) + (v * 8).astype(int)) % 2
    g[..., 0] = np.where(cell, u, u * 0.35)
    g[..., 1] = np.where(cell, v, v * 0.35)
    g[..., 2] = 0.15
    line = (np.abs(u * 8 - np.round(u * 8)) < 0.04) | (np.abs(v * 8 - np.round(v * 8)) < 0.04)
    g[line, :3] = 1
    # arrow up and an "R" side marker: red bar where u is small, v large
    g[(u > 0.08) & (u < 0.2) & (v > 0.7) & (v < 0.92), :3] = (1, 0, 0)
    g[(u > 0.47) & (u < 0.53) & (v > 0.55) & (v < 0.9), :3] = (1, 1, 0)
    g[(np.abs(u - 0.5) < (0.97 - v) * 0.9) & (v > 0.86) & (v < 0.97), :3] = (1, 1, 0)
    img = bpy.data.images.new('uvt', n, n, alpha=True)
    # image row 0 is shown at Blender uv v=0; the GLB's own v (what three.js reads) is 1 - Blender v
    img.pixels.foreach_set(g.ravel())
    m = bpy.data.materials.new('uvt')
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputMaterial')
    em = t.nodes.new('ShaderNodeEmission')
    tc = t.nodes.new('ShaderNodeUVMap')
    sep = t.nodes.new('ShaderNodeSeparateXYZ')
    inv = t.nodes.new('ShaderNodeMath')
    inv.operation = 'SUBTRACT'
    inv.inputs[0].default_value = 1.0
    comb = t.nodes.new('ShaderNodeCombineXYZ')
    tx = t.nodes.new('ShaderNodeTexImage')
    tx.image = img
    t.links.new(tc.outputs[0], sep.inputs[0])
    t.links.new(sep.outputs['Y'], inv.inputs[1])
    t.links.new(sep.outputs['X'], comb.inputs['X'])
    t.links.new(inv.outputs[0], comb.inputs['Y'])
    t.links.new(comb.outputs[0], tx.inputs[0])
    t.links.new(tx.outputs[0], em.inputs[0])
    t.links.new(em.outputs[0], out.inputs[0])
    vis.data.materials[0] = m
    s.view_settings.view_transform = 'Standard'
    vz = 0.035 if NAME == 'white' else 0.205
    row = []
    for k, d in enumerate((around(0, 0), around(40, 0.2))):
        aim(cam, d, (0, 0, vz), 0.6 if NAME == 'white' else 0.42)
        row.append(shot(s, f'u{k}'))
    sheet([row], 'd-visor-uv')

if 'lamps' in WANT:
    s, cam = setup(640, 760, 32)
    load_new()
    w = s.world.node_tree.nodes['Background']
    w.inputs[1].default_value = 0.012
    for o in s.objects:
        if o.type == 'LIGHT':
            o.data.energy = 0
    for m in bpy.data.materials:
        if m.name.startswith('robot'):
            b = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'][0]
            b.inputs['Emission Strength'].default_value = 2.0
    s.view_settings.view_transform = 'Standard'
    row = []
    for k, az in enumerate((0, 50, 90, 180)):
        aim(cam, around(az))
        row.append(shot(s, f'l{k}'))
    sheet([row], 'd-lamps')
