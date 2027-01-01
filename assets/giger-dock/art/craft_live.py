"""The craft for the browser. Three steps, all inside Blender except the exact projection:
  blender -b --factory-startup -P craft_live.py -- thin <work> <live dir>     fewer polygons, hidden faces removed
  py craft.py finish <live dir>                                               back onto the exact surface, normals, distances
  blender -b --factory-startup -P craft_live.py -- bake <live dir>            light of every lamp group per point
pack.py turns the result into craft.bin."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np
import scene as s, hall, mats
a = sys.argv[sys.argv.index('--') + 1:]
PARTS = {'shell': 62000, 'lens': 5200, 'belly': 46000, 'light': 5200, 'cabin': 5200}
if a[0] == 'thin':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for n, want in PARTS.items():
        d = dict(np.load(f'{a[1]}/m-{n}.npz')); p, A, q = d['p'], d.get('a'), d['q']
        if A is not None:
            hid = {'shell': np.abs(A[:, 2] + .11) < .016, 'belly': (A[:, 2] < -.125) & (A[:, 1] > .10), 'light': np.zeros(len(p), bool)}.get(n, np.zeros(len(p), bool))
            if n == 'light':                                    # only what the slots show
                hid = (A[:, 2] < -.42) | (np.abs(p[:, 0]) < .85) & (p[:, 1] > -3.2)
            q = q[~hid[q].all(1)]; t = d['t']; t = t[~hid[t].all(1)] if len(t) else t
            use = np.zeros(len(p), bool); use[q.ravel()] = True; use[t.ravel()] = True; new = np.cumsum(use) - 1
            d = dict(p=p[use], n=d['n'][use], t=new[t].astype(np.int32), q=new[q].astype(np.int32))
        np.savez(f'{a[2]}/tmp.npz', **{k: d[k] for k in ('p', 'n', 't', 'q')}); o = s.mesh(f'{a[2]}/tmp.npz', None, n)
        if 'custom_normal' in o.data.attributes:
            o.data.attributes.remove(o.data.attributes['custom_normal'])
        m = o.modifiers.new('d', 'DECIMATE'); faces = len(d['q']) * 2 + len(d['t']); m.ratio = min(1., want / faces); m.use_collapse_triangulate = True
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); P = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', P)
        me.calc_loop_triangles(); T = np.zeros(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', T)
        np.savez(f'{a[2]}/m-{n}.npz', p=P.reshape(-1, 3), n=np.zeros((len(P) // 3, 3), np.float32), t=T.reshape(-1, 3), q=np.zeros((0, 4), np.int32)); print('done', n, faces, '->', len(T) // 3, 'triangles', len(P) // 3, 'points', flush=True)
else:
    S = s.start(64, 64, 512, 6, look=False); S.cycles.use_denoising = False; S.cycles.use_adaptive_sampling = False
    G, M = hall.build(300); cr = G['craft'][0].matrix_world.copy()
    white = mats.G('white'); m = white.done(white.pbr(Base_Color=(.75, .75, .73), Roughness=1., Specular_IOR_Level=0.)); out = {}
    objs = {}
    for o in G['craft']:
        n = o.name.split('.')[0]
        if n in ('shell', 'belly', 'cabin'):
            o.hide_render = True; b = s.mesh(f'{a[1]}/m-{n}.npz', m, 'b-' + n); b.matrix_world = cr; c = b.data.color_attributes.new('bake', 'FLOAT_COLOR', 'POINT'); b.data.color_attributes.active_color = c; b.data.color_attributes.render_color_index = b.data.color_attributes.find('bake'); objs[n] = b
        if n == 'lens':
            o.hide_render = True
    b = S.render.bake; b.target = 'VERTEX_COLORS'; b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_color = False
    for l in ('sunL', 'sunR', 'key', 'fill', 'amber'):
        hall.lights([l])
        for n, o in objs.items():
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
            v = np.zeros(len(o.data.vertices) * 4, np.float32); o.data.color_attributes['bake'].data.foreach_get('color', v); out[f'{n}-{l}'] = v.reshape(-1, 4)[:, :3]
        print('done', l, round(s.time.time() - s.T0, 1), flush=True)
    np.savez(f'{a[1]}/bake.npz', **out, matrix=np.array(cr))
