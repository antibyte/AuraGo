"""Models made of named parts with pivots, parents and simple clips; shared by rooms.py and works.py."""
import os, math
import numpy as np, bpy
from kit import *
from forms import TAU, curve
from furniture import N, lathe, pearl


class Kit:
    """One mesh per named node. pivot[part] = origin, parent[part] = other part, clips = [(clip, part, kind, value)]."""
    def __init__(self): self.parts = {}; self.pivot = {}; self.parent = {}; self.clips = []
    def __getitem__(self, k): return self.parts.setdefault(k, Mesh())


def spin(K, part, clip, axis, turns, seconds=2, ease=False): K.clips.append((clip, part, 'spin', (axis, turns, seconds, ease)))
def slide(K, part, clip, by, seconds=2, back=False): K.clips.append((clip, part, 'slide', (by, seconds, back)))
def swing(K, part, clip, axis, angle, seconds=2): K.clips.append((clip, part, 'swing', (axis, angle, seconds)))


def lily(M, tip, r, q, down=True, mat='bronze'):
    P = [(.03, .33), (.10, .305), (.175, .24), (.215, .14), (.24, .04), (.285, -.05), (.36, -.115), (.345, -.115), (.265, -.03), (.215, .06), (.18, .16), (.08, .25)]; s = 1 if down else -1; P = [(a * r / .36, tip[1] + s * b * r / .36) for a, b in P]
    M.revolve(P[::-1] if down else P, mat, N(q, 30, 16, 8), at=(tip[0], 0, tip[2]), mats=['lime' if i < 5 else mat for i in range(11)] if down else None); pearl(M, (tip[0], tip[1] + .02 * r, tip[2]), r * .52, q)


def belly(M, prof, q, mat, at=(0, 0, 0), **k): lathe(M, prof, q, mat, at, **k)
def table_top(M, r, y, q, mat='stone'): lathe(M, [(0, y - .04), (r - .03, y - .04), (r, y - .02), (r - .02, y), (0, y)], q, mat, n=(48, 24, 12))


def animate(obs, clips, fps=24):
    """Clips become actions; parts that share a clip share its action."""
    sc = bpy.context.scene; sc.render.fps = fps
    for clip, part, kind, v in clips:
        ob = obs[part]; act = bpy.data.actions.get(clip) or bpy.data.actions.new(clip); ob.animation_data_create(); ob.animation_data.action = act
        slot = act.slots.new('OBJECT', part); ob.animation_data.action_slot = slot; ob.rotation_mode = 'QUATERNION'
        if kind == 'slide':
            by, sec, back = v; b0 = ob.location.copy(); d = V(np.array(by, float)); keys = ((0, 0), (sec * fps // 2, 1), (sec * fps, 0)) if back else ((0, 0), (sec * fps, 1))
            for f, k in keys: ob.location = b0 + type(b0)(d * k); ob.keyframe_insert('location', frame=f)
            ob.location = b0; continue
        import mathutils
        ax = {'x': (1, 0, 0), 'y': (0, 0, 1), 'z': (0, -1, 0)}[v[0]]; m = int(v[2] * fps); steps = 49
        for i in range(steps):
            t = i / (steps - 1); a = TAU * v[1] * t if kind == 'spin' else v[1] * math.sin(t * TAU); ob.rotation_quaternion = mathutils.Quaternion(ax, a); ob.keyframe_insert('rotation_quaternion', frame=round(t * m))
        ob.rotation_quaternion = mathutils.Quaternion()
    sc.frame_start = 0; sc.frame_set(0)


def art(name, obs):
    """Preview only: ART=model/part=picture;... shows the pictures that the runtime puts on printed parts."""
    for line in filter(None, os.environ.get('ART', '').split(';')):
        who, file = line.split('='); model, part = who.split('/')
        if model != name or part not in obs: continue
        m = bpy.data.materials.new(who); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .3; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(file); nt.links.new(t.outputs[0], b.inputs['Base Color']); m.use_backface_culling = True
        if part in ('marquee', 'backglass', 'screen'): nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.6
        me = obs[part].data
        for i, s in enumerate(me.materials):
            if s.name.split('.')[0] in ('print', 'screen'): me.materials[i] = m


def make(SET, OUT, LOOK, sheet, ground=lambda n: 0.0, distance=2.5, scene=None):
    """`scene(name)` may build the surroundings (terrain): they shade the bake and the preview and are not exported."""
    pick = [p for p in os.environ.get('PROPS', '').split(',') if p] or list(SET); reset(); shift = 0; places = []
    for name in pick:
        if not LOOK: reset()
        Mesh.plants.clear()
        for q in (0,) if LOOK else (0, 1, 2):
            K = Kit(); SET[name](K, q); obs = {}
            for part, M in K.parts.items():
                p = np.array(K.pivot.get(part, (0, 0, 0)), float); M.move(0, lambda v: v - p); ob = M.build(part); ob.name = part; ob.location = V(p); obs[part] = ob
            bpy.context.view_layer.update()
            for part, up in K.parent.items(): w = obs[part].matrix_world.copy(); obs[part].parent = obs[up]; obs[part].matrix_parent_inverse.identity(); obs[part].matrix_local = obs[up].matrix_world.inverted() @ w
            bpy.context.view_layer.update(); all_ = list(obs.values()); corners = np.array([np.array(o.matrix_world @ __import__('mathutils').Vector(c)) for o in all_ for c in o.bound_box]); lo, hi = corners.min(0), corners.max(0)
            print('PROP', name, q, 'tris', sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in all_), 'x', lo[0].round(2), hi[0].round(2), 'y', lo[2].round(2), hi[2].round(2), 'z', (-hi[1]).round(2), (-lo[1]).round(2))
            if LOOK:
                art(name, obs); shift = 0 if scene else shift - lo[0]; places.append((hi[2], ))
                for o in all_:
                    if not o.parent: o.location.x += shift
                shift += hi[0] + .7; scene and scene(name)
            else:
                if q == 0 and Mesh.plants: save_plants(f'{OUT}/{name}-plants.json')
                g = ground(name); extra = scene(name) if scene else []; bake_ao(all_, distance=distance, samples=24, ground=g); [mend_ao(obs[part], *M.mend) for part, M in K.parts.items() if getattr(M, 'mend', None)]; [bpy.data.objects.remove(o) for o in extra]
                if K.clips: animate(obs, K.clips); path = f'{OUT}/{name}-lod{q}.glb'; bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_animations=True, export_animation_mode='ACTIONS', export_vertex_color='ACTIVE', export_all_vertex_colors=False); print('EXPORT', os.path.basename(path), 'KB', os.path.getsize(path) // 1024)
                else: export(all_, f'{OUT}/{name}-lod{q}.glb')
                [bpy.data.objects.remove(o) for o in all_]; [bpy.data.actions.remove(a) for a in list(bpy.data.actions)]
    if LOOK:
        if os.environ.get('SHOTS'):  # name:eye:target:lens;...  in metres, x measured from the row's start
            num = lambda t: tuple(float(v) for v in t.split(',')); preview(f'{OUT}/{sheet}', [(n, num(e), num(t), float(l)) for n, e, t, l in (c.split(':') for c in os.environ['SHOTS'].split(';'))], size=(1400, 800), samples=24, ground=ground(pick[0]) is not None); return
        h = max(p[0] for p in places); d = max(shift * .92, h * 2.4); preview(f'{OUT}/{sheet}', [(os.environ.get('SHOT', 'row'), (shift / 2 + d * .28, h * .55 + d * .18, d), (shift / 2, h * .44, 0), 36)], size=(1700, 760), samples=24)
