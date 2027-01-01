"""All pictures of the dock. blender -b --factory-startup -P render.py -- <plate> <out dir> <width> <spp> <res> [passes]
plates: hall (without craft and hoses, but with their shadows) | mirror (the same seen in the floor) | craft | craftm | hose | hosem | env | tall
passes: sunL sunR key fill amber depth normal mask"""
import json, math
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
from mathutils import Matrix, Vector
import scene as s, hall, mats
a = sys.argv[sys.argv.index('--') + 1:]; plate, kind, out, w, spp, res = a[0], a[1], a[2], int(a[3]), int(a[4]), int(a[5])
LIGHTS = ['sunL', 'sunR', 'key', 'fill', 'amber']; passes = a[6].split(',') if len(a) > 6 else LIGHTS + ['depth', 'normal', 'mask']
h = w // 2 if plate == 'env' else round(w * (9 / 16 if kind == 'wide' else 20 / 9)); S = s.start(w, h, spp, 6, look=False, clear=True)
G, M = hall.build(res); mir = plate in ('mirror', 'craftm', 'hosem')
hoses = G['movers']; solid = G['hall'] + G['lamps']; craft = G['craft']
floor = next(o for o in solid if o.name.startswith('floor'))
b = M['floor'].node_tree.nodes['Principled BSDF']                  # the plates carry no mirror image, that is added live
b.inputs['Coat Weight'].default_value = 0.; b.inputs['Specular IOR Level'].default_value = .12


def unlink(mat, name, v):
    i = mat.node_tree.nodes['Principled BSDF'].inputs[name]
    for l in list(i.links):
        mat.node_tree.links.remove(l)
    i.default_value = v


unlink(M['floor'], 'Roughness', .75); M['floor'].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0.
if plate in ('craft', 'craftm'):                                   # lacquer and glass get their reflection live
    M['pearl'].node_tree.nodes['Principled BSDF'].inputs['Coat Weight'].default_value = 0.
    n = M['lens'].node_tree; f = n.nodes['Mix Shader'].inputs[0]; n.links.remove(f.links[0]); f.default_value = 0.
unseen = lambda objs: [setattr(o, 'visible_camera', False) for o in objs]
if plate in ('hall', 'mirror', 'env'):
    unseen(craft); unseen(hoses if plate != 'env' else [])
elif plate.startswith('craft'):
    unseen(solid); unseen(hoses)
elif plate.startswith('hose'):
    unseen(craft)
    for o in solid:
        o.is_holdout = True
if plate == 'env':
    for o in craft:
        o.hide_render = True
if mir:                                                            # seen through the floor, which still keeps light from below out
    floor.visible_camera = False
if plate == 'env':
    c = bpy.data.cameras.new('c'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o)
    o.location = hall.CRAFT + Vector((0, -.6, .1)); o.rotation_euler = (math.pi / 2, 0, 0); S.camera = o
else:
    cam = hall.view(w, h, kind)
    if mir:                                                         # mirror everything at the floor instead of the camera
        R = Matrix.Diagonal((1, 1, -1, 1)); root = bpy.data.objects.new('root', None); bpy.context.collection.objects.link(root)
        for o in solid + hoses + craft:
            o.matrix_world = R @ o.matrix_world


def shade(kind):
    """Override with plain data: depth / 100, normal, or object colour."""
    g = mats.G('data-' + kind); e = g.n('Emission')
    if kind == 'depth':
        v = g.math('DIVIDE', g.n('CameraData').outputs['View Distance'], 100.); g.L.new(v, e.inputs[0])
    elif kind == 'normal':
        v = g.n('VectorMath', operation='MULTIPLY_ADD'); g.L.new(g.n('NewGeometry').outputs['Normal'], v.inputs[0]); v.inputs[1].default_value = v.inputs[2].default_value = (.5, .5, .5); g.L.new(v.outputs[0], e.inputs[0])
    else:
        g.L.new(g.n('ObjectInfo').outputs['Color'], e.inputs[0])
    g.L.new(e.outputs[0], g.out.inputs[0]); return g.m


for p in passes:
    data = p in ('depth', 'normal', 'mask', 'bone')
    S.view_layers[0].material_override = shade('mask' if p == 'bone' else p) if data else None
    S.cycles.use_denoising = not data; S.cycles.samples = spp if not data else (16 if p in ('mask', 'bone') else 4); S.cycles.pixel_filter_type = 'BLACKMAN_HARRIS' if not data or p in ('mask', 'bone') else 'BOX'
    S.cycles.filter_width = 1.5 if not data or p in ('mask', 'bone') else .1; S.cycles.max_bounces = 0 if data else 6
    if data:
        hall.lights([])
        for o in bpy.data.objects:
            if o.type == 'MESH':
                n = o.name.split('.')[0]; o.color = (1. if o.data in G['pulse'] or n.startswith('hose') else 0., 1. if n == 'floor' else 0., 1. if n in ('egg', 'light') else 0., 1)
                if plate.startswith('craft'):                       # gloss, glass
                    o.color = (1. if n == 'shell' else 0., 1. if n == 'lens' else 0., 1. if n == 'light' else 0., 1)
                if p == 'bone':
                    o.color = (1. if n.startswith('horn') or n == 'vert' else 0., 0, 0, 1)
        M['light'].node_tree.nodes['Emission'].inputs[1].default_value = 1.
    else:
        hall.lights([p])
        bpy.context.view_layer.update()
        if mir:                                                     # lamps move with the mirrored world
            for o in bpy.data.objects:
                if o.type == 'LIGHT':
                    m = (Matrix.Diagonal((1, 1, -1, 1)) @ o.matrix_world); d = -(m.to_3x3() @ Vector((0, 0, 1))); o.matrix_world = Matrix.LocRotScale(m.translation, d.to_track_quat('-Z', 'Y'), None)
    s.shoot(f'{out}/{kind}-{plate}-{p}.exr', 'OPEN_EXR')
