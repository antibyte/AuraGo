"""Blender side: voxel mesh from npz, one picture per light, fixed camera. blender -b --factory-startup -P render.py -- args"""
import argparse, math, sys, time
import bpy, numpy as np
from mathutils import Matrix, Vector

ap = argparse.ArgumentParser()
ap.add_argument('--npz', nargs='+', required=True); ap.add_argument('--out', required=True)
ap.add_argument('--lights', default='look'); ap.add_argument('--w', type=int, default=1280); ap.add_argument('--h', type=int, default=720)
ap.add_argument('--spp', type=int, default=48); ap.add_argument('--mirror', action='store_true'); ap.add_argument('--depth', action='store_true')
ap.add_argument('--eye', default='-12,-620,150'); ap.add_argument('--at', default='-12,300,98'); ap.add_argument('--fov', type=float, default=40)
ap.add_argument('--clip', default=''); ap.add_argument('--dof', default=''); ap.add_argument('--water', action='store_true')
ap.add_argument('--ortho', type=float, default=0); ap.add_argument("--leaf", type=float, default=.38); ap.add_argument('--catch', default='')
ap.add_argument('--cpu', action='store_true'); ap.add_argument('--bounces', type=int, default=6); ap.add_argument('--bevel', type=float, default=.13)
a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
t0 = time.time()
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'
C = S.cycles
pref = bpy.context.preferences.addons['cycles'].preferences
if not a.cpu:
    for kind in ('ONEAPI', 'OPTIX', 'CUDA', 'HIP'):
        try:
            pref.compute_device_type = kind; pref.get_devices()
            got = [d for d in pref.devices if d.type == kind]
            if got:
                for d in pref.devices:
                    d.use = d.type == kind and 'UHD' not in d.name
                C.device = 'GPU'; print('GPU', [d.name for d in got if d.use]); break
        except Exception as e:
            print(kind, e)
C.samples = a.spp; C.use_adaptive_sampling = True; C.adaptive_threshold = .012
C.use_denoising = True; C.denoiser = 'OPENIMAGEDENOISE'; C.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
C.max_bounces = a.bounces; C.diffuse_bounces = a.bounces - 1; C.glossy_bounces = 3; C.transmission_bounces = 2
C.sample_clamp_indirect = 6; C.caustics_reflective = False; C.caustics_refractive = False
S.render.resolution_x, S.render.resolution_y = a.w, a.h
S.render.film_transparent = True; S.render.use_persistent_data = True
S.view_settings.view_transform = 'Raw' if a.lights != 'look' else 'AgX'
if a.lights == 'look':
    S.view_settings.look = 'AgX - Punchy'

# ---- material: one shader for all, driven by face attributes ------------------------------------------------------
mat = bpy.data.materials.new('voxel'); mat.use_nodes = True
N, L = mat.node_tree.nodes, mat.node_tree.links
N.clear()
out = N.new('ShaderNodeOutputMaterial'); bs = N.new('ShaderNodeBsdfPrincipled'); L.new(bs.outputs[0], out.inputs[0])


def attr(name):
    n = N.new('ShaderNodeAttribute'); n.attribute_name = name; return n


def vm(op, *src):
    n = N.new('ShaderNodeVectorMath'); n.operation = op
    for i, s in enumerate(src):
        if isinstance(s, (tuple, list)):
            n.inputs[i].default_value = s
        else:
            L.new(s, n.inputs[i])
    return n.outputs[0]


def mm(op, *src, clamp=False):
    n = N.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
    for i, s in enumerate(src):
        if isinstance(s, (int, float)):
            n.inputs[i].default_value = s
        else:
            L.new(s, n.inputs[i])
    return n.outputs[0]


col = attr('col'); prop = attr('prop'); par = N.new('ShaderNodeSeparateXYZ'); L.new(prop.outputs['Vector'], par.inputs[0])
L.new(par.outputs[0], bs.inputs['Roughness']); L.new(par.outputs[1], bs.inputs['Metallic'])
bs.inputs['Specular IOR Level'].default_value = .35
# chamfer: near the border of a cell the normal leans outwards, so every voxel catches light on its edge
geo = N.new('ShaderNodeNewGeometry'); tc = N.new('ShaderNodeTexCoord')
fr = vm('FRACTION', vm('ADD', tc.outputs['Object'], (1000, 1000, 1000)))
ce = vm('SUBTRACT', fr, (.5, .5, .5))
sep = N.new('ShaderNodeSeparateXYZ'); L.new(ce, sep.inputs[0])
sn = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['True Normal'], sn.inputs[0])
tilt = []
for i in range(3):
    v = sep.outputs[i]
    edge = mm('DIVIDE', mm('SUBTRACT', mm('ABSOLUTE', v), .5 - a.bevel), a.bevel, clamp=True)
    side = mm('MULTIPLY', mm('SIGN', v), edge)
    free = mm('SUBTRACT', 1, mm('ABSOLUTE', sn.outputs[i]), clamp=True)
    tilt.append(mm('MULTIPLY', mm('MULTIPLY', side, free), .75))
cb = N.new('ShaderNodeCombineXYZ')
for i in range(3):
    L.new(tilt[i], cb.inputs[i])
nn = N.new('ShaderNodeVectorMath'); nn.operation = 'NORMALIZE'
L.new(vm('ADD', geo.outputs['True Normal'], cb.outputs[0]), nn.inputs[0])
L.new(nn.outputs[0], bs.inputs['Normal'])
# thin dark joint between the cells
j = [mm('MULTIPLY', mm('GREATER_THAN', mm('ABSOLUTE', sep.outputs[i]), .5 - a.bevel * .42), mm('SUBTRACT', 1, mm('ABSOLUTE', sn.outputs[i]), clamp=True)) for i in range(3)]
joint = mm('MULTIPLY', mm('MAXIMUM', mm('MAXIMUM', j[0], j[1]), j[2]), .16)
mix = N.new('ShaderNodeVectorMath'); mix.operation = 'SCALE'
L.new(col.outputs['Color'], mix.inputs[0]); L.new(mm('SUBTRACT', 1, joint), mix.inputs['Scale'])
L.new(mix.outputs[0], bs.inputs['Base Color'])
glow = N.new('ShaderNodeValue'); glow.outputs[0].default_value = 0
L.new(col.outputs['Color'], bs.inputs['Emission Color']) if False else None
em = N.new('ShaderNodeVectorMath'); em.operation = 'SCALE'; em.inputs[0].default_value = (1., .62, .26)
L.new(mm('MULTIPLY', par.outputs[2], glow.outputs[0]), em.inputs['Scale'])
L.new(em.outputs[0], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = 1
# leaves and petals let some light through
tr = N.new('ShaderNodeBsdfTranslucent'); L.new(mix.outputs[0], tr.inputs[0])
ms = N.new('ShaderNodeMixShader'); leaf = attr('leaf'); L.new(mm("MULTIPLY", leaf.outputs["Fac"], a.leaf), ms.inputs[0])
L.new(bs.outputs[0], ms.inputs[1]); L.new(tr.outputs[0], ms.inputs[2]); L.new(ms.outputs[0], out.inputs[0])

#        rough metal glow leaf   per class: stone leaf metal glassA glassB lamp tile fall cloth wood petal
CLS = np.array([[.82, 0, 0, 0], [.7, 0, 0, 1], [.28, 1, 0, 0], [.12, 0, 2.6, 0], [.12, 0, 1.0, 0], [.4, 0, 15, 0],
                [.42, 0, 0, 0], [.35, 0, 0, .5], [.9, 0, 0, .55], [.7, 0, 0, 0], [.75, 0, 0, 1]], np.float32)
Q = {0: [(1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1)], 1: [(0, 1, 0), (0, 0, 0), (0, 0, 1), (0, 1, 1)],
     2: [(1, 1, 0), (0, 1, 0), (0, 1, 1), (1, 1, 1)], 3: [(0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1)],
     4: [(0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1)], 5: [(0, 1, 0), (1, 1, 0), (1, 0, 0), (0, 0, 0)]}
QA = np.array([Q[i] for i in range(6)], np.float32)
total = 0
for path in a.npz:
    f = np.load(path); cells, dirs, rgb, cls, sc = f['cells'], f['dirs'], f['col'], f['cls'], float(f['scale'])
    if a.clip:
        lo = float(a.clip); k = cells[:, 2] >= lo; cells, dirs, rgb, cls = cells[k], dirs[k], rgb[k], cls[k]
    n = len(cells); total += n
    co = (cells[:, None, :].astype(np.float32) + QA[dirs]).reshape(-1, 3)
    me = bpy.data.meshes.new('v'); me.vertices.add(n * 4); me.vertices.foreach_set('co', co.ravel())
    me.loops.add(n * 4); me.loops.foreach_set('vertex_index', np.arange(n * 4, dtype=np.int32))
    me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * 4, 4, dtype=np.int32))
    me.update()
    c4 = np.ones((n, 4), np.float32); c4[:, :3] = rgb
    me.attributes.new('col', 'FLOAT_COLOR', 'FACE').data.foreach_set('color', c4.ravel())
    pr = CLS[cls].copy()
    if 'lit' in f:
        pr[:, 2] *= f['lit']
    else:                                                      # not every window is lit
        w = np.isin(cls, (3, 4)); h = (cells[:, 0] // 9 * 13 + cells[:, 2] // 9 * 7 + cells[:, 1] // 9 * 5) % 10
        pr[w, 2] *= np.where(h[w] < 7, 1, .06)
    me.attributes.new('prop', 'FLOAT_VECTOR', 'FACE').data.foreach_set('vector', pr[:, :3].ravel())
    me.attributes.new('leaf', 'FLOAT', 'FACE').data.foreach_set('value', pr[:, 3].copy())
    mk = np.zeros((n, 4), np.float32); mk[:, 3] = 1; mk[:, 0] = cls == 7; mk[:, 1] = np.isin(cls, (1, 10)); mk[:, 2] = cls == 8
    me.attributes.new('mask', 'FLOAT_COLOR', 'FACE').data.foreach_set('color', mk.ravel())
    me.materials.append(mat)
    o = bpy.data.objects.new('v', me); o.scale = (sc,) * 3; S.collection.objects.link(o)
print('faces', total, 'mesh', round(time.time() - t0, 1), 's')

if a.water:                                                    # colour of the lagoon for bounce light; cut out of the picture
    bpy.ops.mesh.primitive_plane_add(size=9000, location=(0, 1500, 0)); wo = bpy.context.object
    wm = bpy.data.materials.new('w'); wm.use_nodes = True; b = wm.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (.05, .3, .32, 1); b.inputs['Roughness'].default_value = .18
    wo.data.materials.append(wm); wo.is_holdout = a.lights != 'look'
if a.catch:                                                    # soft contact shadow on a wall, for interface parts
    bpy.ops.mesh.primitive_plane_add(size=9000, location=(0, float(a.catch), 0), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.is_shadow_catcher = True

eye, at = (Vector([float(q) for q in s.split(',')]) for s in (a.eye, a.at))
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); S.collection.objects.link(co); S.camera = co
if a.mirror:
    eye.z, at.z = -eye.z, -at.z
co.location = eye
co.rotation_euler = (at - eye).to_track_quat('-Z', 'Y').to_euler()
cam.sensor_fit = 'HORIZONTAL'; cam.angle = math.radians(a.fov); cam.clip_end = 20000; cam.clip_start = 1
if a.ortho:
    cam.type = 'ORTHO'; cam.ortho_scale = a.ortho
if a.dof:
    d, fs = (float(q) for q in a.dof.split(',')); cam.dof.use_dof = True; cam.dof.focus_distance = d; cam.dof.aperture_fstop = fs; cam.lens_unit

W = bpy.data.worlds.new('w'); S.world = W; W.use_nodes = True
wn, wl = W.node_tree.nodes, W.node_tree.links
bg = wn['Background']; g = wn.new('ShaderNodeTexGradient'); m = wn.new('ShaderNodeSeparateXYZ'); tcw = wn.new('ShaderNodeTexCoord')
ramp = wn.new('ShaderNodeValToRGB'); wl.new(tcw.outputs['Generated'], m.inputs[0]); wl.new(m.outputs[2], ramp.inputs[0]); wl.new(ramp.outputs[0], bg.inputs[0])
sun = bpy.data.lights.new('s', 'SUN'); so = bpy.data.objects.new('s', sun); S.collection.objects.link(so)

SUNS = {'sunA': ((-.80, -.34, .30), 1.2), 'sunB': ((-.38, -.56, .74), 1.0), 'sunC': ((.74, -.26, .30), 1.3), 'rim': ((.55, .62, .34), 1.4)}


dm = bpy.data.materials.new('depth'); dm.use_nodes = True
dn, dl = dm.node_tree.nodes, dm.node_tree.links; dn.clear()
do_, de, dc = dn.new('ShaderNodeOutputMaterial'), dn.new('ShaderNodeEmission'), dn.new('ShaderNodeCameraData')
dd = dn.new('ShaderNodeMath'); dd.operation = 'DIVIDE'; dd.inputs[1].default_value = 8000
dl.new(dc.outputs['View Z Depth'], dd.inputs[0]); dl.new(dd.outputs[0], de.inputs[0]); dl.new(de.outputs[0], do_.inputs[0])


km = bpy.data.materials.new('mask'); km.use_nodes = True                # red falls, green leaves, blue cloth
kn, kl = km.node_tree.nodes, km.node_tree.links; kn.clear()
ko, ke, ka = kn.new('ShaderNodeOutputMaterial'), kn.new('ShaderNodeEmission'), kn.new('ShaderNodeAttribute'); ka.attribute_name = 'mask'
kl.new(ka.outputs['Color'], ke.inputs[0]); kl.new(ke.outputs[0], ko.inputs[0])


def light(name):
    flat = name in ('depth', 'mask')
    S.view_layers[0].material_override = {'depth': dm, 'mask': km}.get(name)
    C.use_denoising = not flat; C.samples = 8 if flat else a.spp; C.max_bounces = 0 if flat else a.bounces
    e = ramp.color_ramp.elements
    glow.outputs[0].default_value = 0; sun.energy = 0; bg.inputs[1].default_value = 0; sun.color = (1, 1, 1)
    e[0].position, e[1].position = .0, .55
    if name == 'sky':
        e[0].color, e[1].color = (1, 1, 1, 1), (.72, .72, .72, 1); bg.inputs[1].default_value = 1
    elif name in SUNS:
        d, ang = SUNS[name]; sun.energy = math.pi; sun.angle = math.radians(ang)
        so.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()
    elif name == 'lamp':
        glow.outputs[0].default_value = 1
    elif name == 'look':
        e[0].color, e[1].color = (1., .62, .40, 1), (.22, .36, .62, 1); bg.inputs[1].default_value = .62
        d, ang = SUNS['sunC']; sun.energy = 7.; sun.color = (1., .60, .30); sun.angle = math.radians(ang)
        so.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler(); glow.outputs[0].default_value = .8


for name in a.lights.split(','):
    light(name)
    S.render.image_settings.file_format = 'PNG' if name == 'look' else 'OPEN_EXR'
    if name != 'look':
        S.render.image_settings.color_depth = '16'; S.render.image_settings.exr_codec = 'ZIP'
    S.render.image_settings.color_mode = 'RGBA'
    S.render.filepath = f'{a.out}{"" if name == "look" else "_" + name}'
    t = time.time(); bpy.ops.render.render(write_still=True); print('done', name, round(time.time() - t, 1), 's')
print('total', round(time.time() - t0, 1), 's')

sys.stdout.flush()
import os
os._exit(0)
