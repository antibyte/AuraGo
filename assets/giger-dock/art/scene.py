"""Shared Blender helpers: start, device, meshes from npz, camera, rendering."""
import math, sys, time
import bpy, numpy as np
from mathutils import Matrix, Vector
T0 = time.time()


def start(w, h, spp, bounces=6, look=True, clear=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = bpy.context.scene; S.render.engine = 'CYCLES'; C = S.cycles
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'ONEAPI'; p.get_devices()
    for d in p.devices:
        d.use = d.type == 'ONEAPI'
    C.device = 'GPU'; C.samples = spp; C.use_adaptive_sampling = True; C.adaptive_threshold = .015
    C.use_denoising = True; C.denoiser = 'OPENIMAGEDENOISE'; C.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    C.max_bounces = bounces; C.diffuse_bounces = bounces - 1; C.glossy_bounces = 4; C.transmission_bounces = 6; C.transparent_max_bounces = 8
    C.sample_clamp_indirect = 8; C.caustics_reflective = False; C.caustics_refractive = False
    S.render.resolution_x, S.render.resolution_y = w, h; S.render.film_transparent = clear; S.render.use_persistent_data = True
    S.view_settings.view_transform = 'AgX' if look else 'Raw'
    if look:
        S.view_settings.look = 'AgX - Medium High Contrast'
    S.world = bpy.data.worlds.new('w'); S.world.use_nodes = True
    return S


def mesh(path, mat, name=None, smooth=True):
    d = np.load(path); p, t, q = d['p'], d['t'], d['q']; me = bpy.data.meshes.new(name or path)
    me.vertices.add(len(p)); me.vertices.foreach_set('co', p.ravel())
    loops = np.concatenate([t.ravel(), q.ravel()]).astype(np.int32); me.loops.add(len(loops)); me.loops.foreach_set('vertex_index', loops)
    st = np.concatenate([np.arange(len(t)) * 3, len(t) * 3 + np.arange(len(q)) * 4]).astype(np.int32)
    me.polygons.add(len(st)); me.polygons.foreach_set('loop_start', st); me.update(calc_edges=True); me.validate()
    if smooth:
        me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
        if 'n' in d and len(me.vertices) == len(p):
            me.normals_split_custom_set_from_vertices(d['n'])
    if 'a' in d and len(me.vertices) == len(p):
        me.attributes.new('aux', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', d['a'].ravel())
    o = bpy.data.objects.new(name or path, me); bpy.context.collection.objects.link(o)
    if mat:
        me.materials.append(mat)
    return o


def camera(eye, at, fov, shift=0.):
    c = bpy.data.cameras.new('c'); c.angle = math.radians(fov); c.shift_y = shift; c.clip_end = 500; o = bpy.data.objects.new('c', c)
    bpy.context.collection.objects.link(o); o.location = eye
    o.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler(); bpy.context.scene.camera = o
    return o


def area(loc, at, size, power, color=(1, 1, 1), sy=None):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = power; l.color = color; l.size = size
    if sy:
        l.shape = 'RECTANGLE'; l.size_y = sy
    o = bpy.data.objects.new('a', l); bpy.context.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def world(color, strength=1.):
    b = bpy.context.scene.world.node_tree.nodes['Background']; b.inputs[0].default_value = tuple(color) + (1,); b.inputs[1].default_value = strength


def shoot(path, fmt='PNG'):
    S = bpy.context.scene; S.render.filepath = path; S.render.image_settings.file_format = fmt
    if fmt == 'OPEN_EXR':
        S.render.image_settings.color_mode = 'RGBA'; S.render.image_settings.color_depth = '16'
    bpy.ops.render.render(write_still=True); print('done', path, round(time.time() - T0, 1), 's', flush=True)
