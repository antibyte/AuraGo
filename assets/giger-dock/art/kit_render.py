"""Pictures of the interface kit. blender -b --factory-startup -P kit_render.py -- <out dir> <name,name...> [spp]
Parallel projection and light that depends on the direction only, so repeated pieces join without a seam."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import math, bpy, numpy as np
from mathutils import Matrix, Vector, Euler
import scene as s, mats
a = sys.argv[sys.argv.index('--') + 1:]; OUT, WANT = a[0], a[1].split(','); SPP = int(a[2]) if len(a) > 2 else 64
W = os.environ['DOCK_WORK'] + '/'; U = .02


def sky(S, warm=.5):
    N, L = S.world.node_tree.nodes, S.world.node_tree.links; bg = N['Background']; co = N.new('ShaderNodeTexCoord').outputs['Generated']
    total = None
    for d, wide, power, col in (((-.42, .74, .52), 27, 7.5, (1, .985, .96)), ((.72, .46, .52), 10, 5., (.86, .94, 1.)), ((-.95, -.05, .30), 12, 1.6, (.8, .9, 1.)), ((.15, -.86, .48), 30, warm, (1., .46, .14)), ((0, .2, 1.), 75, .085, (.8, .9, 1.))):
        dot = N.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; L.new(co, dot.inputs[0]); dot.inputs[1].default_value = Vector(d).normalized()
        r = N.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; L.new(dot.outputs['Value'], r.inputs[0]); r.inputs[1].default_value = math.cos(math.radians(wide * 1.25)); r.inputs[2].default_value = math.cos(math.radians(wide * .72)); r.inputs[4].default_value = power
        m = N.new('ShaderNodeVectorMath'); m.operation = 'SCALE'; m.inputs[0].default_value = col; L.new(r.outputs[0], m.inputs['Scale'])
        if total is None: total = m.outputs[0]
        else:
            p = N.new('ShaderNodeVectorMath'); L.new(total, p.inputs[0]); L.new(m.outputs[0], p.inputs[1]); total = p.outputs[0]
    L.new(total, bg.inputs[0]); bg.inputs[1].default_value = 1.


def sun(d, power, angle, col=(1, 1, 1)):
    l = bpy.data.lights.new('s', 'SUN'); l.energy = power; l.angle = math.radians(angle); l.color = col; o = bpy.data.objects.new('s', l); bpy.context.collection.objects.link(o)
    o.rotation_euler = Vector(d).to_track_quat('Z', 'Y').to_euler()


def part(n, mat):
    o = s.mesh(f'{W}km-{n}.npz', mat, n); o.data.transform(Matrix.Scale(U, 4)); return o


def ortho(x0, y0, x1, y1):
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = max(x1 - x0, y1 - y0) * U; o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o)
    o.location = ((x0 + x1) / 2 * U, (y0 + y1) / 2 * U, 20); bpy.context.scene.camera = o


def glass():
    g = mats.G('lensdark'); o = g.pbr(Base_Color=(.012, .011, .010), Roughness=.05, Coat_Weight=1., Coat_Roughness=.02, IOR=1.5); return g.done(o)


def pearl_kit():
    m = mats.pearl()                                             # without the distances of the craft: no joints, no line
    for n in m.node_tree.nodes:
        if n.type == 'ATTRIBUTE':
            sp = n.outputs['Vector'].links[0].to_node; m.node_tree.links.remove(n.outputs['Vector'].links[0]); sp.inputs[0].default_value = (1, 9, 0)
    return m


JOBS = {  # picture: parts with material, crop in CSS pixels, scale
    'frame': ([('frame-shell', 'pearl'), ('frame-ribs', 'dark')], (-180, -150, 180, 154), 3), 'frame-active': ([('frame-shell', 'pearl'), ('frame-ribs', 'dark'), ('frame-light', 'glow')], (-180, -150, 180, 154), 3),
    'panel': ([('panel-shell', 'pearl'), ('panel-ribs', 'dark')], (-96, -96, 96, 96), 3), 'bar': ([('bar-ribs', 'dark'), ('bar-light', 'glow')], (-100, -2, 100, 82), 3),
    'title': ([('title-shell', 'pearl'), ('title-glass', 'glass')], (0, -36, 276, 0), 3), 'keys': ([('keys-shell', 'pearl')], (-190, -36, 0, 0), 3),
    'pod': ([('pod-shell', 'dark'), ('pod-glass', 'glass')], (-62, -25, 62, 25), 3), 'pod-active': ([('pod-shell', 'pearl'), ('pod-glass', 'glass')], (-62, -25, 62, 25), 3),
    'bead': ([('bead-shell', 'pearl'), ('bead-glass', 'glass')], (-14, -14, 14, 14), 4), 'bead-hot': ([('bead-shell', 'pearl'), ('bead-glass', 'amber')], (-14, -14, 14, 14), 4), 'bead-close': ([('bead-shell', 'pearl'), ('bead-glass', 'red')], (-14, -14, 14, 14), 4),
    'cowl-up': ([('cowl_up-shell', 'pearl'), ('cowl_up-light', 'glow'), ('cowl_up-glass', 'glass'), ('cowl_up-ribs', 'dark')], (-250, -18, 250, 180), 2.4), 'cowl-low': ([('cowl_low-shell', 'pearl'), ('cowl_low-light', 'glow'), ('cowl_low-glass', 'glass'), ('cowl_low-ribs', 'dark')], (-250, -180, 250, 18), 2.4)}


def lens(name, col, power):
    g = mats.G(name); o = g.pbr(Base_Color=tuple(c * .25 for c in col), Roughness=.06, Coat_Weight=1., Coat_Roughness=.02, Emission_Color=col, Emission_Strength=power); return g.done(o)


for job in WANT:
    if job.startswith('craft'):
        S = s.start(500, 280, SPP * 2); sky(S, 1.1); sun((-.5, .3, .9), 2.2, 9); p = bpy.data.objects.new('p', None); bpy.context.collection.objects.link(p)
        for f, m in (('shell', mats.pearl()), ('lens', mats.smoked()), ('belly', mats.dark()), ('light', mats.glow((1., .25, .014), 3. if job.endswith('hot') else 1.35)), ('cabin', mats.seat())):
            o = s.mesh(W + f'm-{f}.npz', m, f); o.parent = p
        p.rotation_euler = Euler((math.radians(8), math.radians(-5), math.radians(-34)), 'XYZ'); e = math.radians(15); s.camera((0, -24 * math.cos(e), 24 * math.sin(e)), (.75, 0, .2), 29); s.shoot(f'{OUT}/{job}.png'); continue
    parts, (x0, y0, x1, y1), k = JOBS[job]; S = s.start(round((x1 - x0) * k), round((y1 - y0) * k), SPP); sky(S); sun((-.45, .62, .64), 1.5, 6); M = {}
    make = {'pearl': pearl_kit, 'dark': mats.dark, 'glow': lambda: mats.glow((1., .25, .014), 1.35), 'glass': glass, 'amber': lambda: lens('amber', (1., .25, .012), .75), 'red': lambda: lens('red', (1., .03, .004), .55)}
    for n, m in parts:
        M.setdefault(m, None) or M.update({m: make[m]()}); part(n, M[m])
    ortho(x0, y0, x1, y1); s.shoot(f'{OUT}/{job}.png')
