"""Blender kit for the island landmarks: numpy surfaces with thickness, tubes, metre UVs, AO bake, GLB export, preview.

Local axes here are the runtime axes (x east, y up, z south, front = +z); `V` converts to Blender (x, -z, y).
UVs are metres (u across, v along) so the runtime stone, plaster and glass shaders keep their scale. Material names are
the contract with ui/js/desktop/apps/sysworld-materials.js.
"""
import bpy, math, os, sys, random
import numpy as np

MATS = {  # name: preview colour, roughness, metallic, emission
    'stone': ((.86, .80, .68), .45, 0, 0), 'plaster': ((.90, .86, .77), .75, 0, 0), 'ashlar': ((.70, .63, .50), .85, 0, 0),
    'paving': ((.74, .66, .52), .6, 0, 0), 'bronze': ((.62, .37, .13), .26, 1, 0), 'copper': ((.70, .30, .16), .30, 1, 0),
    'dark': ((.045, .04, .036), .5, .4, 0), 'wood': ((.36, .19, .085), .5, 0, 0), 'glass': ((.30, .42, .46), .06, 0, 0),
    'dome': ((.55, .70, .72), .04, 0, 0), 'warm': ((1, .62, .28), .5, 0, 7), 'aqua': ((.18, .85, .95), .4, 0, 5),
    'white': ((.88, .87, .84), .3, 0, 0), 'steel': ((.55, .56, .57), .3, 1, 0), 'soil': ((.13, .085, .05), .95, 0, 0),
    'leaf': ((.10, .22, .05), .7, 0, 0), 'water': ((.05, .35, .38), .05, 0, 0), 'fabric': ((.78, .70, .56), .9, 0, 0), 'linen': ((.78, .70, .56), .9, 0, 0), 'lime': ((.90, .86, .77), .8, 0, 0),
    'red': ((.55, .06, .04), .5, 0, 0), 'rope': ((.42, .33, .20), .9, 0, 0), 'rubber': ((.03, .03, .032), .8, 0, 0),
    'visor': ((.008, .009, .012), .05, .1, 0),
    'flask': ((.10, .30, .20), .05, 0, 0), 'satin': ((.80, .56, .30), .58, 1, 0), 'lacquer': ((.42, .018, .016), .16, 0, 0), 'mahogany': ((.27, .070, .022), .20, 0, 0), 'hide': ((.80, .72, .58), .55, 0, 0), 'maple': ((.80, .62, .38), .35, 0, 0),
    'print': ((.10, .12, .22), .35, 0, 0), 'carpet': ((.06, .05, .10), .95, 0, 0), 'screen': ((.02, .05, .06), .2, 0, 0),   # pictures set by the runtime
}


def V(p):
    p = np.asarray(p, float); return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def spline(keys, x):
    """Monotone-ish Catmull-Rom through (x, value) keys; value may be a vector."""
    k = np.array([a for a, _ in keys], float); v = np.array([b for _, b in keys], float); x = np.asarray(x, float)
    i = np.clip(np.searchsorted(k, x, 'right') - 1, 0, len(k) - 2); h = (k[i + 1] - k[i]); t = np.clip((x - k[i]) / h, 0, 1)
    d = np.zeros_like(v); d[1:-1] = (v[2:] - v[:-2]) / (k[2:] - k[:-2]).reshape((-1,) + (1,) * (v.ndim - 1))
    d[0] = (v[1] - v[0]) / (k[1] - k[0]); d[-1] = (v[-1] - v[-2]) / (k[-1] - k[-2])
    e = (slice(None),) * 0
    if v.ndim > 1: t = t[..., None]; h = h[..., None]
    return v[i] * (2 * t ** 3 - 3 * t * t + 1) + d[i] * h * (t ** 3 - 2 * t * t + t) + v[i + 1] * (3 * t * t - 2 * t ** 3) + d[i + 1] * h * (t ** 3 - t * t)


class Mesh:
    """Collects quads and triangles with metre UVs and a material name per face."""
    plants = []   # planting spots of the whole landmark: [kind, x, y, z, size, yaw]

    def __init__(self): self.v = []; self.f = []; self.uv = []; self.m = []; self.s = []; self.n = 0

    @classmethod
    def plant(cls, kind, x, y, z, size=1.0, yaw=None):
        yaw = random.random() * 6.28 if yaw is None else yaw; cls.plants.append([kind, round(float(x), 2), round(float(y), 2), round(float(z), 2), round(float(size), 2), round(float(yaw), 2)])

    def grid(self, P, mat, uv=None, close_u=False, close_v=False, flip=False, smooth_=True, mats=None, caps=False):
        """P[i, j]: i along (v axis of the UV), j across (u axis)."""
        P = np.asarray(P, float); a, b = P.shape[:2]
        if uv is None:
            du = np.linalg.norm(np.diff(P, axis=1), axis=2); dv = np.linalg.norm(np.diff(P, axis=0), axis=2)
            U = np.concatenate([np.zeros((a, 1)), np.cumsum(du, 1)], 1); W = np.concatenate([np.zeros((1, b)), np.cumsum(dv, 0)], 0)
            U = U - U[:, -1:] / 2; W = np.repeat(W.mean(1, keepdims=True), b, 1); uv = np.stack([U, W], -1)
            last = np.linalg.norm(P[:, 0] - P[:, -1], axis=1); wrap_u = np.stack([U[:, -1] + last, W[:, 0]], -1)
        else:
            uv = np.asarray(uv, float); wrap_u = uv[:, -1] + (uv[:, -1] - uv[:, -2] if b > 1 else 0)
        base = self.n; self.v.append(P.reshape(-1, 3)); self.n += a * b
        idx = base + np.arange(a * b).reshape(a, b)
        ju = b if close_u else b - 1; iv = a if close_v else a - 1
        for i in range(iv):
            i2 = (i + 1) % a
            for j in range(ju):
                j2 = (j + 1) % b
                q = [idx[i, j], idx[i, j2], idx[i2, j2], idx[i2, j]]
                t = [uv[i, j], uv[i, j2] if j2 else wrap_u[i], uv[i2, j2] if j2 else wrap_u[i2], uv[i2, j]]
                if i2 == 0:
                    step = np.array([0, np.linalg.norm(P[-1].mean(0) - P[0].mean(0))]); t[2] = uv[-1, j2] + step; t[3] = uv[-1, j] + step
                if flip: q = q[::-1]; t = t[::-1]
                self.f.append(q); self.uv.append(t); self.m.append(mats(i, j) if mats else mat); self.s.append(smooth_)
        if caps:
            for row, rev in ((0, True), (a - 1, False)):
                q = list(idx[row]); c = P[row]; o = c.mean(0); e1 = c[0] - o; e1 = e1 / (np.linalg.norm(e1) + 1e-9)
                nrm = np.cross(c[1] - o, c[0] - o); e2 = np.cross(nrm / (np.linalg.norm(nrm) + 1e-9), e1); t = [np.array([(p - o) @ e1, (p - o) @ e2]) for p in c]
                if rev != flip: q = q[::-1]; t = t[::-1]
                self.f.append(q); self.uv.append(t); self.m.append(caps if isinstance(caps, str) else mat); self.s.append(False)
        return self

    def shell(self, P, N, thick, mat, inner=None, rim=None, round_=3, uv=None, close_u=False):
        """A sheet with thickness and rounded long edges. P outer mid-surface, N outward normals, thick scalar or per point."""
        P = np.asarray(P, float); N = np.asarray(N, float); a, b = P.shape[:2]; T = np.broadcast_to(np.asarray(thick, float).reshape(-1, 1) if np.ndim(thick) == 1 else thick, (a, b))[..., None]
        outer, inn = P + N * T / 2, P - N * T / 2
        if close_u:
            self.grid(outer, mat, uv, close_u=True); self.grid(inn, inner or mat, uv, close_u=True, flip=True); return self
        side = lambda j, k: (P[:, j] - P[:, k]) / (np.linalg.norm(P[:, j] - P[:, k], axis=1, keepdims=True) + 1e-9)
        ring = [outer]; kinds = [mat] * (b - 1)
        for sgn, j, k in ((1, b - 1, b - 2), (-1, 0, 1)):
            s = side(j, k); arc = []
            for q in range(1, round_ + 1):
                w = math.pi * q / (round_ + 1); arc.append(P[:, j] + N[:, j] * T[:, j] / 2 * math.cos(w) * (1 if sgn > 0 else -1) + s * T[:, j] / 2 * math.sin(w))
            # Only the middle of the rounded edge is trimmed in metal, so a thick leg keeps its stone body.
            edge = [rim or mat if round_ // 2 <= q <= round_ - round_ // 2 else mat for q in range(round_ + 1)]
            if sgn > 0: ring += [np.stack(arc, 1), inn[:, ::-1]]; kinds += edge + [inner or mat] * (b - 1)
            else: ring += [np.stack(arc, 1)]; kinds += edge
        R = np.concatenate(ring, 1); self.grid(R, mat, close_u=True, mats=lambda i, j: kinds[j], caps=rim or mat); return self

    def tube(self, path, r, mat, sides=8, caps=True, closed=False, flat=1.0, up=(0, 1, 0)):
        P = np.asarray(path, float); n = len(P); r = np.broadcast_to(np.asarray(r, float), n)
        T = np.gradient(P, axis=0) if not closed else np.roll(P, -1, 0) - np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9
        A = np.cross(np.broadcast_to(np.array(up, float), T.shape), T); bad = np.linalg.norm(A, axis=1) < 1e-3; A[bad] = np.cross([1, 0, 0], T[bad]); A /= np.linalg.norm(A, axis=1, keepdims=True)
        for i in range(1, n):
            if A[i] @ A[i - 1] < 0: A[i] = -A[i]
        B = np.cross(T, A); w = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        G = P[:, None] + r[:, None, None] * (A[:, None] * np.cos(w)[None, :, None] + B[:, None] * (np.sin(w) * flat)[None, :, None])
        return self.grid(G, mat, close_u=True, close_v=closed, caps=caps and not closed)

    def revolve(self, prof, mat, sides=48, at=(0, 0, 0), a0=0, a1=2 * math.pi, flip=False, mats=None, smooth_=True):
        """prof: (radius, height) list from bottom to top seen from outside."""
        full = abs(a1 - a0 - 2 * math.pi) < 1e-6; w = np.linspace(a0, a1, sides, endpoint=not full); pr = np.asarray(prof, float)
        P = np.stack([pr[:, :1] * np.sin(w)[None], np.repeat(pr[:, 1:2], len(w), 1), pr[:, :1] * np.cos(w)[None]], -1) + np.array(at, float)
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pr, axis=0), axis=1))]); R = max(pr[:, 0].max(), 1e-3)
        uv = np.stack(np.broadcast_arrays((w - a0)[None] * R, L[:, None]), -1)
        return self.grid(P, mat, uv, close_u=full, flip=flip, mats=(lambda i, j: mats[i]) if mats else None, smooth_=smooth_)

    def box(self, c, s, mat, yaw=0, bevel=.0, top=None):
        c = np.array(c, float); hx, hy, hz = np.array(s, float) / 2; e = min(bevel, hx * .9, hy * .9, hz * .9)
        prof = [(-hy, e), (-hy + e, 0), (hy - e, 0), (hy, e)] if e else [(-hy, 0), (hy, 0)]
        rings = [];
        for y, i in prof:
            x, z = hx - i, hz - i
            pts = [(x, z), (x, -z), (-x, -z), (-x, z)] if not e else [(x, z - e), (x, -z + e), (x - e, -z), (-x + e, -z), (-x, -z + e), (-x, z - e), (-x + e, z), (x - e, z)]
            rings.append([(px, y, pz) for px, pz in pts])
        R = np.array(rings, float); cs, sn = math.cos(yaw), math.sin(yaw); X = R[..., 0] * cs + R[..., 2] * sn; Z = -R[..., 0] * sn + R[..., 2] * cs
        R[..., 0] = X; R[..., 2] = Z; return self.grid(R + c, mat, close_u=True, caps=top or True, smooth_=False)

    def loft(self, rings, mat, caps=True, **k): return self.grid(np.array(rings, float), mat, close_u=True, caps=caps, **k)

    def move(self, start, fn):
        """Applies fn(points) to everything added since `start` = mesh.mark()."""
        for i in range(start, len(self.v)): self.v[i] = fn(self.v[i])

    def mark(self): return len(self.v)

    def build(self, name, angle=38):
        me = bpy.data.meshes.new(name); P = V(np.concatenate(self.v)); me.from_pydata(P.tolist(), [], [list(map(int, f)) for f in self.f])
        names = sorted(set(self.m)); slot = {n: i for i, n in enumerate(names)}
        for n in names: me.materials.append(material(n))
        me.polygons.foreach_set('material_index', [slot[m] for m in self.m]); me.polygons.foreach_set('use_smooth', self.s)
        uv = me.uv_layers.new(name='UVMap'); flat = np.array([c for t in self.uv for c in t], float); uv.data.foreach_set('uv', flat.ravel())
        me.validate(); me.set_sharp_from_angle(angle=math.radians(angle)); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def material(name):
    m = bpy.data.materials.get(name)
    if m: return m
    col, rough, metal, glow = MATS[name]; m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if glow: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = glow
    m.use_backface_culling = bool(os.environ.get('CULL'))   # shows faces that point the wrong way
    if name in ('glass', 'dome'): b.inputs['Alpha'].default_value = .38 if name == 'glass' else .16; m.surface_render_method = 'BLENDED'; b.inputs['Metallic'].default_value = .2
    return m


def save_plants(path):
    import json
    os.makedirs(os.path.dirname(path), exist_ok=True); json.dump(Mesh.plants, open(path, 'w'), separators=(',', ':')); print('PLANTS', len(Mesh.plants))


def reset():
    random.seed(7); Mesh.plants.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bake_ao(obs, distance=6, samples=48, ground=0.0):
    """Ambient occlusion into the colour attribute `Color` (glTF COLOR_0), with a ground plane as occluder."""
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
    sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = distance
    if ground is not None: bpy.ops.mesh.primitive_plane_add(size=300, location=(0, 0, ground - .01)); pl = bpy.context.object
    see = [m for m in bpy.data.materials if m.name in ('glass', 'dome', 'water')]
    hidden = []
    for ob in obs:
        me = ob.data
        if 'Color' not in me.color_attributes: me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
        me.color_attributes.active_color = me.color_attributes['Color']; me.color_attributes.render_color_index = me.color_attributes.find('Color')
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    if ground is not None: bpy.data.objects.remove(pl)


def mend_ao(ob, lo, hi, dark=.42, keep=.82):
    """Points of a level floor (runtime height lo..hi) that lie under something else bake black and would drag their triangles into
    dark rays: they take the shade of their lit neighbours, a little darker."""
    me = ob.data; col = me.color_attributes['Color'].data; near = {}
    for e in me.edges: a, b = e.vertices; near.setdefault(a, []).append(b); near.setdefault(b, []).append(a)
    floor = [v.index for v in me.vertices if lo <= v.co.z <= hi]; value = {i: col[i].color[0] for i in floor}; lit = {i for i in floor if value[i] >= dark}
    while len(lit) < len(floor):
        found = {i: [value[j] for j in near.get(i, ()) if j in lit] for i in floor if i not in lit}; found = {i: v for i, v in found.items() if v}
        if not found: break
        for i, v in found.items(): value[i] = max(dark, keep * sum(v) / len(v))
        lit |= set(found)
    for i in floor: col[i].color = (value[i],) * 3 + (1,)


def export(obs, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs); print('EXPORT', os.path.basename(path), 'tris', tris, 'KB', os.path.getsize(path) // 1024)


def preview(path, cams, sun=(-.8, .3, .35), size=(1400, 1000), ground=True, samples=48, strength=4.2):
    """EEVEE pictures: cams = [(name, eye, target, lens mm)] in runtime axes."""
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.eevee.taa_render_samples = samples; sc.render.resolution_x, sc.render.resolution_y = size
    try: sc.eevee.use_raytracing = True; sc.eevee.use_shadows = True
    except AttributeError: pass
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
    g = nt.nodes.new('ShaderNodeTexGradient'); r = nt.nodes.new('ShaderNodeValToRGB'); mp = nt.nodes.new('ShaderNodeMapping'); tc = nt.nodes.new('ShaderNodeTexCoord')
    r.color_ramp.elements[0].color = (.95, .62, .38, 1); r.color_ramp.elements[1].color = (.10, .22, .48, 1); r.color_ramp.elements[0].position = .02; r.color_ramp.elements[1].position = .6
    mp.inputs['Rotation'].default_value = (0, math.radians(90), 0); nt.links.new(tc.outputs['Generated'], mp.inputs[0]); nt.links.new(mp.outputs[0], g.inputs[0]); nt.links.new(g.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .8; nt.links.new(bg.outputs[0], out.inputs[0])
    if ground:
        me = Mesh(); me.grid([[(-160, 0, 160), (160, 0, 160)], [(-160, 0, -160), (160, 0, -160)]], 'paving'); me.build('ground')
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = strength; l.angle = .01; l.color = (1, .74, .48); lo = bpy.data.objects.new('sun', l); sc.collection.objects.link(lo)
    from mathutils import Vector
    lo.rotation_euler = Vector(V(np.array(sun))).to_track_quat('Z', 'Y').to_euler()
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Punchy' if 'AgX - Punchy' in [i.name for i in type(sc.view_settings).bl_rna.properties['look'].enum_items] else 'None'
    for name, eye, target, lens in cams:
        c = bpy.data.cameras.new(name); c.lens = lens; c.clip_end = 2000; co = bpy.data.objects.new(name, c); sc.collection.objects.link(co)
        co.location = V(np.array(eye, float)); d = Vector(V(np.array(target, float))) - co.location; co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
        sc.render.filepath = f'{path}_{name}.png'; bpy.ops.render.render(write_still=True)
