# Turns the raw generated models into game models: level, scale, simplify, bake colour, relief and glow, export, render sprites.
# blender -b --factory-startup -P build.py -- <name>
import bpy, sys, math, os, json
import numpy as np
from mathutils import Vector, Matrix

D = os.environ['STT_WORK'].replace('\\', '/').rstrip('/') + '/'   # raw/<name>.glb in, out/ and spr/ out
N = sys.argv[sys.argv.index('--') + 1]
SPEC = {
    'whale':    dict(tris=11000, size=1024, length=240.0, node='whale'),
    'ore':      dict(tris=4200, size=1024, length=2.0, node='vein_ore'),
    'crystal':  dict(tris=4600, size=1024, length=2.0, node='vein_crystal'),
    'gems':     dict(tris=4600, size=1024, length=2.0, node='vein_gems'),
    'ice':      dict(tris=4200, size=1024, length=2.0, node='vein_ice'),
    'volatile': dict(tris=5000, size=1024, length=2.0, node='volatile'),
}[N]
TILT = math.radians(34)   # the vein looks forward and a little up, so that it shows from above as well


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hsv(c):
    mx = c.max(-1); mn = c.min(-1); d = mx - mn + 1e-9
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6
    return h, d / (mx + 1e-9), mx


def band(h, a, b, s=.02):
    return smooth(h, a - s, a + s) * (1 - smooth(h, b - s, b + s))


def glow_mask(c):
    h, s, v = hsv(c)
    if N == 'ore':
        return band(h, .035, .17) * smooth(s, .62, .78) * smooth(v, .42, .6)
    if N == 'crystal':
        return band(h, .41, .53) * smooth(s, .35, .5) * smooth(v, .3, .45)
    if N == 'gems':
        return band(h, .76, .97) * smooth(s, .4, .55) * smooth(v, .3, .45)
    if N == 'ice':
        return band(h, .5, .6) * smooth(s, .22, .4) * smooth(v, .45, .62)
    if N == 'volatile':
        return np.maximum(band(h, -.05, .17), smooth(h, .96, .99)) * smooth(s, .72, .86) * smooth(v, .5, .72)
    cyan = band(h, .46, .585) * smooth(s, .3, .45) * smooth(v, .62, .8)
    amber = band(h, .02, .16) * smooth(s, .4, .6) * smooth(v, .55, .75)
    return np.maximum(cyan, amber)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def image(name, arr, space='sRGB'):
    h, w = arr.shape[:2]
    im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = space
    im.pixels.foreach_set(arr.astype(np.float32).ravel()); im.update(); im.pack()
    return im


def tris(o):
    o.data.calc_loop_triangles(); return len(o.data.loop_triangles)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=D + 'raw/' + N + '.glb')
hi = [o for o in sc.objects if o.type == 'MESH'][0]
bpy.context.view_layer.objects.active = hi; hi.select_set(True)
hi.parent = None
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
mat = hi.data.materials[0]; nt = mat.node_tree
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
base_node = bsdf.inputs['Base Color'].links[0].from_node
while base_node.type != 'TEX_IMAGE':
    base_node = [l for i in base_node.inputs for l in i.links][0].from_node
base = pixels(base_node.image)
mask = glow_mask(base[..., :3])
em = np.ones_like(base); em[..., :3] = mask[..., None]
glow_src = image('glow_src', em, 'Non-Color')

# ---- direction of the vein, from the surface that carries the mask ----
me = hi.data; me.calc_loop_triangles()
uv = me.uv_layers.active.data
co = np.array([v.co for v in me.vertices])
T = np.array([t.vertices for t in me.loop_triangles]); L = np.array([t.loops for t in me.loop_triangles])
U = np.empty(len(uv) * 2, np.float32); uv.foreach_get('uv', U); U = U.reshape(-1, 2)
tu = U[L].mean(1); H, W = mask.shape
mv = mask[np.clip((tu[:, 1] % 1 * H).astype(int), 0, H - 1), np.clip((tu[:, 0] % 1 * W).astype(int), 0, W - 1)]
P = co[T]; area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2
cen = P.mean(1); mid = (co.min(0) + co.max(0)) / 2
if N == 'whale':
    R = Matrix.Rotation(math.radians(-9.5), 4, 'X')
else:
    w = mv * area
    d = ((cen - mid) * w[:, None]).sum(0); d /= np.linalg.norm(d)
    if N == 'volatile': d = np.array([.94, .27, .17])   # the big blister, read from the pictures
    want = Vector((0, -math.cos(TILT), math.sin(TILT)))
    R = Vector(d).rotation_difference(want).to_matrix().to_4x4()
    print('VEIN', N, 'share', round(float((mv * area).sum() / area.sum()), 3), 'dir', [round(float(x), 2) for x in d])
hi.data.transform(Matrix.Translation(-Vector(mid))); hi.data.transform(R)
co = np.array([v.co for v in me.vertices]); lo_, hi_ = co.min(0), co.max(0)
span = hi_ - lo_
k = SPEC['length'] / (span[1] if N == 'whale' else span[:2].max())
hi.data.transform(Matrix.Translation(-Vector((lo_ + hi_) / 2))); hi.data.transform(Matrix.Scale(k, 4)); me.update()

# ---- the light copy ----
low = hi.copy(); low.data = hi.data.copy(); sc.collection.objects.link(low); low.name = SPEC['node']; low.data.name = SPEC['node']
for o in sc.objects: o.select_set(False)
bpy.context.view_layer.objects.active = low; low.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=SPEC['length'] * 1e-5); bpy.ops.object.mode_set(mode='OBJECT')
m = low.modifiers.new('d', 'DECIMATE'); m.ratio = SPEC['tris'] / tris(low); m.use_collapse_triangulate = True
if N == 'whale': m.use_symmetry = False
bpy.ops.object.modifier_apply(modifier='d')
while low.data.uv_layers: low.data.uv_layers.remove(low.data.uv_layers[0])
low.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.006, area_weight=.3, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode='OBJECT'); bpy.ops.object.shade_smooth()

# ---- baking ----
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 8; sc.cycles.use_denoising = False
sc.render.threads_mode = 'FIXED'; sc.render.threads = 4
sc.render.bake.margin = 10; sc.render.bake.margin_type = 'EXTEND'; sc.render.bake.use_selected_to_active = True
sc.render.bake.cage_extrusion = SPEC['length'] * .025; sc.render.bake.max_ray_distance = SPEC['length'] * .06
S = SPEC['size'] * 2          # baked at twice the size, halved afterwards
lm = bpy.data.materials.new('st_' + SPEC['node']); lm.use_nodes = True
low.data.materials.clear(); low.data.materials.append(lm)
target = lm.node_tree.nodes.new('ShaderNodeTexImage'); lm.node_tree.nodes.active = target
out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); surf = out.inputs['Surface'].links[0].from_socket
emit = nt.nodes.new('ShaderNodeEmission')
gl = nt.nodes.new('ShaderNodeTexImage'); gl.image = glow_src


def bake(kind, name, src=None, space='sRGB'):
    im = bpy.data.images.new(name, S, S, alpha=False, float_buffer=False); im.colorspace_settings.name = space
    target.image = im
    if src:
        nt.links.new(src, emit.inputs['Color']); nt.links.new(emit.outputs[0], out.inputs['Surface'])
    else:
        nt.links.new(surf, out.inputs['Surface'])
    for o in sc.objects: o.select_set(False)
    hi.select_set(True); low.select_set(True); bpy.context.view_layer.objects.active = low
    bpy.ops.object.bake(type=kind)
    a = pixels(im); a = (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4
    return a


col = bake('EMIT', 'c', base_node.outputs['Color'])
glo = bake('EMIT', 'g', gl.outputs['Color'], 'Non-Color')
nor = bake('NORMAL', 'n', None, 'Non-Color')
v = nor[..., :3] * 2 - 1; v /= np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9; nor[..., :3] = v * .5 + .5
g = np.clip(glo[..., :1], 0, 1)
e = np.ones_like(col); e[..., :3] = np.clip(col[..., :3] * g, 0, 1)
ci = image(SPEC['node'] + '-base', col); ei = image(SPEC['node'] + '-glow', e); ni = image(SPEC['node'] + '-relief', nor, 'Non-Color')

t = lm.node_tree; t.nodes.remove(target); lb = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
def tex(im):
    n = t.nodes.new('ShaderNodeTexImage'); n.image = im; return n
t.links.new(tex(ci).outputs['Color'], lb.inputs['Base Color'])
t.links.new(tex(ei).outputs['Color'], lb.inputs['Emission Color']); lb.inputs['Emission Strength'].default_value = 1
nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(tex(ni).outputs['Color'], nm.inputs['Color']); t.links.new(nm.outputs[0], lb.inputs['Normal'])
lb.inputs['Metallic'].default_value = 0; lb.inputs['Roughness'].default_value = {'whale': .45, 'ore': .6, 'crystal': .42, 'gems': .42, 'ice': .4, 'volatile': .8}[N]

bpy.data.objects.remove(hi, do_unlink=True)
for o in sc.objects: o.select_set(False)
low.select_set(True); bpy.context.view_layer.objects.active = low
os.makedirs(D + 'out', exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=D + 'out/' + N + '.blend', check_existing=False)
if N == 'whale':
    bpy.ops.export_scene.gltf(filepath=D + 'out/whale.glb', export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=84, export_apply=True, export_animations=False)
c = np.array([v.co for v in low.data.vertices])
print('DONE', N, 'tris', tris(low), 'span', [round(float(x), 3) for x in c.max(0) - c.min(0)])
