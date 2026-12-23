# Sprites and check pictures of a finished model.  blender -b --factory-startup -P render.py -- <name>
import os
import bpy, sys, math, json
import numpy as np
from mathutils import Vector
D = os.environ['STT_WORK'].replace('\\', '/').rstrip('/') + '/'   # raw/<name>.glb in, out/ and spr/ out
N = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.open_mainfile(filepath=D + 'out/' + N + '.blend')
sc = bpy.context.scene
o = [x for x in sc.objects if x.type == 'MESH'][0]
c = np.array([v.co for v in o.data.vertices]); lo, hi = c.min(0), c.max(0); span = hi - lo
o.data.transform(__import__('mathutils').Matrix.Translation(-Vector((lo + hi) / 2)))
sc.render.engine = 'BLENDER_EEVEE'
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True
bg = sc.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (.55, .62, .8, 1); bg.inputs[1].default_value = .55
def sun(d, e, col):
    l = bpy.data.lights.new('s', 'SUN'); l.energy = e; l.color = col; l.angle = .12
    x = bpy.data.objects.new('s', l); sc.collection.objects.link(x); x.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler()
sun((.55, .45, -.75), 3.4, (1, .95, .86)); sun((-.6, -.3, -.4), .7, (.6, .72, 1))
mat = o.data.materials[0]; b = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
b.inputs['Emission Strength'].default_value = {'whale': 1.6, 'volatile': .9}.get(N, .45)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.clip_end = 5000
R = float(span.max())


def shot(name, look, up, w_m, h_m, pw, ph):
    look = Vector(look).normalized(); up = Vector(up)
    right = look.cross(up).normalized(); up = right.cross(look).normalized()
    from mathutils import Matrix
    M = Matrix((right, up, -look)).transposed().to_4x4(); M.translation = -look * R * 3
    cam.matrix_world = M
    sc.render.resolution_x, sc.render.resolution_y = pw, ph
    cam.data.ortho_scale = max(w_m, h_m) if True else 0
    sc.render.filepath = D + 'spr/' + name + '.png'; bpy.ops.render.render(write_still=True)


# top: forward (-Y here, +Z in the game) points up; side: nose to the right like the ships
length, width, height = float(span[1]), float(span[0]), float(span[2])
ph = 640 if N == 'whale' else 256
mpp = length / ph; pw = max(1, round(width / mpp))
meta = dict(length=round(length, 3), width=round(width, 3), height=round(height, 3), top=dict(w=pw, h=ph, mpp=round(mpp, 5)))
shot(N + '-top', (0, 0, -1), (0, -1, 0), width, length, pw, ph)
if N == 'whale':
    pw2 = 640; mpp2 = length / pw2; ph2 = round(height / mpp2)
    shot(N + '-side', (1, 0, 0), (0, 0, 1), length, height, pw2, ph2)
    meta['side'] = dict(w=pw2, h=ph2, mpp=round(mpp2, 5))
for k, look in {'a': (.5, .8, -.45), 'b': (-.75, .5, -.3), 'c': (.3, -.9, -.35)}.items():
    shot(N + '-' + k, look, (0, 0, 1), R * 1.25, R * 1.25, 420, 420)
json.dump(meta, open(D + 'spr/' + N + '.json', 'w'))
print('META', N, meta)
