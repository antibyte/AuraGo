"""Ambient occlusion of the craft per point. blender -b --factory-startup -P ao.py -- <live dir>"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
import scene as s, mats
d = sys.argv[-1]; S = s.start(64, 64, 256, 3, look=False); S.cycles.use_denoising = False; S.cycles.use_adaptive_sampling = False; S.world.light_settings.distance = 1.6
g = mats.G('white'); m = g.done(g.pbr(Base_Color=(.8, .8, .8))); O = {n: s.mesh(f'{d}/m-{n}.npz', m, n) for n in ('shell', 'belly', 'cabin')}; out = {}
for n, o in O.items():
    c = o.data.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = c; o.data.color_attributes.render_color_index = o.data.color_attributes.find('bake')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); v = np.zeros(len(o.data.vertices) * 4, np.float32); o.data.color_attributes['bake'].data.foreach_get('color', v); out[n] = v.reshape(-1, 4)[:, 0]; print('done', n, np.percentile(out[n], (5, 50, 95)).round(2), flush=True)
np.savez(f'{d}/ao.npz', **out)
