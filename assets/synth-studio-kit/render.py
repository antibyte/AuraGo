"""blender -b -P render.py -- <finish> <asset> [asset...]
Renders raw sprites (object pass + shadow pass) at SS x CSS size into $KIT_WORK/raw/<look>/
(finish: graphite = look a, walnut = b, silver = c; see README.md).
1 Blender unit = 10 CSS px. Image top = +Y, the softbox comes from +Y."""
import bpy, bmesh, math, os, sys, tempfile, time
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:]
LOOK, ASSETS = {'graphite': 'a', 'walnut': 'b', 'silver': 'c'}.get(argv[0], argv[0]), argv[1:]
WORK = os.environ.get('KIT_WORK') or os.path.join(tempfile.gettempdir(), 'synth-studio-kit')
RAW = os.path.join(WORK, 'raw', LOOK)
os.makedirs(RAW, exist_ok=True)
SS = 4
SAMPLES = int(os.environ.get('KIT_SAMPLES', '128'))
S = 0.1
exec(open(os.path.join(HERE, 'spec.py')).read())


def lin(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((v / 12.92) if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c) + (1.0,)


# ------------------------------------------------------------------ scene
def env_image():
    W, H = 1024, 512
    u = (np.arange(W) + 0.5) / W
    v = (np.arange(H) + 0.5) / H
    U, V = np.meshgrid(u, v)
    phi = (0.5 - U) * 2 * math.pi
    el = (V - 0.5) * math.pi
    X = np.cos(el) * np.cos(phi)
    Y = np.cos(el) * np.sin(phi)
    Z = np.sin(el)

    def lobe(az, elev, wa, we, amp, power=4):
        # soft rectangular softbox around (azimuth, elevation) in degrees
        a, e = math.radians(az), math.radians(elev)
        c = np.array([math.cos(e) * math.cos(a), math.cos(e) * math.sin(a), math.sin(e)])
        right = np.array([-math.sin(a), math.cos(a), 0.0])
        up = np.cross(c, right)
        d = X * c[0] + Y * c[1] + Z * c[2]
        x = X * right[0] + Y * right[1] + Z * right[2]
        y = X * up[0] + Y * up[1] + Z * up[2]
        ax = np.arctan2(x, d) / math.radians(wa)
        ay = np.arctan2(y, d) / math.radians(we)
        return amp * np.exp(-(np.abs(ax) ** power + np.abs(ay) ** power))

    base = 0.05 + 0.20 * np.clip(Z, 0, 1) ** 1.5 + 0.05 * np.clip(Y, 0, 1)
    img = base
    # reflections that go sideways/below: the lit panel around the control
    img = img + lobe(90, -12, 70, 22, 0.55) + lobe(180, -15, 40, 25, 0.22) + lobe(0, -15, 40, 25, 0.22) + lobe(270, -20, 60, 22, 0.14)
    img = img + lobe(90, 48, 55, 20, 3.2)        # main softbox, top of image
    img = img + lobe(90, 14, 80, 5, 1.0)         # low rim strip, top
    img = img + lobe(270, 32, 60, 16, 0.55)      # weak broad fill, bottom
    img = img + lobe(180, 38, 9, 45, 0.55)       # side strips
    img = img + lobe(0, 38, 9, 45, 0.55)
    img = img + lobe(90, 86, 25, 14, 0.25)       # faint overhead
    rgba = np.ones((H, W, 4), np.float32)
    rgba[..., 0] = img
    rgba[..., 1] = img * 1.01
    rgba[..., 2] = img * 1.03
    bim = bpy.data.images.new('env', W, H, alpha=True, float_buffer=True)
    bim.pixels.foreach_set(rgba.ravel())
    bim.pack()
    return bim


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        if os.environ.get('KIT_CPU'):
            raise RuntimeError('cpu requested')
        prefs.compute_device_type = 'ONEAPI'
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == 'ONEAPI'
        sc.cycles.device = 'GPU'
    except Exception as e:
        print('CPU', e)
    sc.cycles.samples = SAMPLES
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.01
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.filter_width = 1.4
    sc.render.use_persistent_data = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'

    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('cam', cam)
    co.location = (0, 0, 100)
    sc.collection.objects.link(co)
    sc.camera = co

    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes['Background']
    et = nt.nodes.new('ShaderNodeTexEnvironment')
    et.image = env_image()
    nt.links.new(et.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0

    for name, rx, strength, angle in (('key', -35, 1.7, 45), ('fill', 52, 0.25, 90), ('rim', -72, 0.6, 25)):
        l = bpy.data.lights.new(name, 'SUN')
        l.energy = strength
        l.angle = math.radians(angle)
        o = bpy.data.objects.new(name, l)
        o.rotation_euler = (math.radians(rx), 0, 0)
        sc.collection.objects.link(o)

    me = bpy.data.meshes.new('catch')
    me.from_pydata([(-60, -60, 0), (60, -60, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('catcher', me)
    g.is_shadow_catcher = True
    g.location.z = -0.001
    sc.collection.objects.link(g)
    return sc


# ------------------------------------------------------------------ materials
def mat(name, color, metal=0.0, rough=0.5, spec=0.5, coat=0.0, coat_rough=0.1,
        aniso=0.0, emit=None, emit_str=0.0, bump=0.0, bump_scale=60.0, rough_var=0.0,
        rings=0.0, cross=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']

    def setv(k, v):
        p.inputs[k].default_value = v

    col = lin(color) if isinstance(color, str) else color
    setv('Base Color', col)
    setv('Metallic', metal)
    setv('Roughness', rough)
    setv('Specular IOR Level', spec)
    setv('Coat Weight', coat)
    setv('Coat Roughness', coat_rough)
    if emit:
        setv('Emission Color', lin(emit) if isinstance(emit, str) else emit)
        setv('Emission Strength', emit_str)
    if aniso:
        setv('Anisotropic', aniso)
        t = nt.nodes.new('ShaderNodeTangent')
        t.direction_type = 'RADIAL'
        t.axis = 'Z'
        nt.links.new(t.outputs['Tangent'], p.inputs['Tangent'])
    tc = nt.nodes.new('ShaderNodeTexCoord')
    if bump:
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = bump_scale
        n.inputs['Detail'].default_value = 2.0
        nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
        b = nt.nodes.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = bump
        b.inputs['Distance'].default_value = 0.05
        nt.links.new(n.outputs['Fac'], b.inputs['Height'])
        nt.links.new(b.outputs['Normal'], p.inputs['Normal'])
    if rings:
        # spun metal: brightness noise that depends on the radius only
        ln = nt.nodes.new('ShaderNodeVectorMath')
        ln.operation = 'LENGTH'
        nt.links.new(tc.outputs['Object'], ln.inputs[0])
        n = nt.nodes.new('ShaderNodeTexNoise')
        n.noise_dimensions = '1D'
        n.inputs['Scale'].default_value = 22.0
        n.inputs['Detail'].default_value = 3.0
        nt.links.new(ln.outputs['Value'], n.inputs['W'])
        mr = nt.nodes.new('ShaderNodeMapRange')
        mr.inputs['From Min'].default_value = 0.3
        mr.inputs['From Max'].default_value = 0.7
        mr.inputs['To Min'].default_value = 1.0 - rings
        mr.inputs['To Max'].default_value = 1.0 + rings
        nt.links.new(n.outputs['Fac'], mr.inputs['Value'])
        vm = nt.nodes.new('ShaderNodeVectorMath')
        vm.operation = 'SCALE'
        vm.inputs[0].default_value = col[:3]
        nt.links.new(mr.outputs['Result'], vm.inputs['Scale'])
        nt.links.new(vm.outputs['Vector'], p.inputs['Base Color'])
        if cross:
            add_cross(nt, p, vm.outputs['Vector'], *cross)
    return m


def add_cross(nt, p, colour_socket, theta0, main, side, floor):
    """conic highlight of spun metal, fixed in WORLD space so it never turns with the knob"""
    def math_(op, a, b=None):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]

    geo = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geo.outputs['Position'], sep.inputs[0])
    th = math_('SUBTRACT', math_('ARCTAN2', sep.outputs['Y'], sep.outputs['X']), math.radians(theta0))
    a = math_('MULTIPLY', math_('POWER', math_('ABSOLUTE', math_('COSINE', th)), 5.0), main)
    b = math_('MULTIPLY', math_('POWER', math_('ABSOLUTE', math_('SINE', th)), 9.0), side)
    f = math_('ADD', math_('ADD', a, b), floor)
    vm = nt.nodes.new('ShaderNodeVectorMath')
    vm.operation = 'SCALE'
    nt.links.new(colour_socket, vm.inputs[0])
    nt.links.new(f, vm.inputs['Scale'])
    nt.links.new(vm.outputs['Vector'], p.inputs['Base Color'])
    # plus a little light of its own in the two wedges, so the cross stays crisp
    g = math_('ADD', math_('POWER', math_('ABSOLUTE', math_('COSINE', th)), 7.0),
              math_('MULTIPLY', math_('POWER', math_('ABSOLUTE', math_('SINE', th)), 12.0), 0.35))
    em = nt.nodes.new('ShaderNodeVectorMath')
    em.operation = 'SCALE'
    nt.links.new(vm.outputs['Vector'], em.inputs[0])
    nt.links.new(math_('MULTIPLY', g, 0.55), em.inputs['Scale'])
    nt.links.new(em.outputs['Vector'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 1.0


def backlight(m, hw, hh, edge, power=4, lift=0.0):
    """emission strength falls off towards the edges (translucent cap over a lamp)"""
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    def math_(op, a, b=None):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    x = math_('POWER', math_('ABSOLUTE', math_('DIVIDE', sep.outputs['X'], hw * S)), power)
    y = math_('POWER', math_('ABSOLUTE', math_('DIVIDE', math_('SUBTRACT', sep.outputs['Y'], lift * S), hh * S)), power)
    f = math_('MAXIMUM', math_('SUBTRACT', 1.0, math_('MULTIPLY', math_('ADD', x, y), edge)), 0.15)
    base = p.inputs['Emission Strength'].default_value
    nt.links.new(math_('MULTIPLY', f, base), p.inputs['Emission Strength'])


def glow(m, hw, hh, lift, stops):
    """emissive light under a translucent cap; stops = [(elliptic distance from the lamp, linear-ish strength 0..1)]"""
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.vector_type = 'TEXTURE'
    mp.inputs['Location'].default_value = (0, lift * S, 0)
    mp.inputs['Scale'].default_value = (hw * S, hh * S, 1000)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    ln = nt.nodes.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    nt.links.new(mp.outputs['Vector'], ln.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Max'].default_value = stops[-1][0]
    nt.links.new(ln.outputs['Value'], mr.inputs['Value'])
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.interpolation = 'B_SPLINE'
    el = cr.color_ramp.elements
    while len(el) < len(stops):
        el.new(0.5)
    for e, (pos, v) in zip(el, stops):
        e.position = pos / stops[-1][0]
        c = lin('#%02x%02x%02x' % ((round(v * 255),) * 3))
        e.color = c
    nt.links.new(mr.outputs['Result'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 1.0


def sheen(m, stops, length, colour=(1, 1, 1)):
    """painted-in gloss reflection along the key; stops = [(pos 0=front..1=back, strength)]"""
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -length / 2 * S
    mr.inputs['From Max'].default_value = length / 2 * S
    nt.links.new(sep.outputs['Y'], mr.inputs['Value'])
    cr = nt.nodes.new('ShaderNodeValToRGB')
    el = cr.color_ramp.elements
    while len(el) < len(stops):
        el.new(0.5)
    for e, (pos, v) in zip(el, stops):
        e.position = pos
        e.color = (colour[0] * v, colour[1] * v, colour[2] * v, 1)
    nt.links.new(mr.outputs['Result'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 1.0


# ------------------------------------------------------------------ geometry
def finish(verts, faces, fmats, materials, sharp=35, name='o'):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in materials:
        me.materials.append(m)
    for i, p in enumerate(me.polygons):
        p.material_index = fmats[i]
        p.use_smooth = len(p.vertices) <= 4
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.set_sharp_from_angle(angle=math.radians(sharp))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def bridge(rings, mats_between, materials, sharp=35, cap_first=True, cap_last=True, cap_mat=None, crest=None):
    n = len(rings[0])
    verts = [v for r in rings for v in r]
    faces, fm = [], []
    for k in range(len(rings) - 1):
        a, b = k * n, (k + 1) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a + i, a + j, b + j, b + i))
            fm.append(crest[1] if crest and crest[0](i) else mats_between[k])
    if cap_first:
        faces.append(tuple(range(n))[::-1])
        fm.append(mats_between[0])
    if cap_last:
        base = (len(rings) - 1) * n
        faces.append(tuple(range(base, base + n)))
        fm.append(mats_between[-1] if cap_mat is None else cap_mat)
    return finish(verts, faces, fm, materials, sharp)


def lathe(profile, materials, seg=240, sharp=35, crest=None):
    """profile: list of (radius, z, mat_index, mod) ; mod(theta)->radius factor or None"""
    rings, mi = [], []
    for r, z, m, mod in profile:
        ring = []
        for i in range(seg):
            t = 2 * math.pi * i / seg
            rr = r * (mod(t) if mod else 1.0)
            ring.append((rr * math.cos(t), rr * math.sin(t), z))
        rings.append(ring)
        mi.append(m)
    return bridge(rings, mi[:-1], materials, sharp, cap_first=True, cap_last=True, cap_mat=mi[-1], crest=crest)


def rrect(w, h, rt, rb=None, dy=0.0, z=0.0, cs=10, es=6):
    """rounded rectangle outline (CCW), rt = corner radius at +Y, rb at -Y"""
    rb = rt if rb is None else rb
    hw, hh = w / 2, h / 2
    pts = []
    corners = [(hw - rt, hh - rt, rt, 0), (-hw + rt, hh - rt, rt, 90),
               (-hw + rb, -hh + rb, rb, 180), (hw - rb, -hh + rb, rb, 270)]
    for cx, cy, r, a0 in corners:
        for i in range(cs + 1):
            a = math.radians(a0 + 90 * i / cs)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a) + dy, z))
    return pts


def loft(layers, materials, sharp=40, mats=None):
    """layers: (w, h, rt, rb, dy, z) in CSS px, bottom to top"""
    rings = [rrect(w * S, h * S, rt * S, rb * S, dy * S, z * S) for w, h, rt, rb, dy, z in layers]
    mats = mats or [0] * (len(rings) - 1)
    return bridge(rings, mats, materials, sharp)


def box(w, h, x, y, z0, z1, r, material, taper=0.15):
    """small rounded bar (inlay lines etc.)"""
    o = loft([(w, h, r, r, 0, z0), (w, h, r, r, 0, z1 - taper), (w - 2 * taper, h - 2 * taper, max(r - taper, .05), max(r - taper, .05), 0, z1)],
             [material])
    o.location = (x * S, y * S, 0)
    return o


# ------------------------------------------------------------------ knobs
def tri_mod(n, depth, flat=0.22):
    def f(t):
        x = (t * n / (2 * math.pi)) % 1.0
        d = abs(x - 0.5) * 2          # 0 at ridge centre, 1 in the groove
        d = min(1.0, max(0.0, (d - flat) / (1 - 2 * flat + 1e-6)))
        return 1.0 - depth * d
    return f


def scallop_mod(n, depth, width=0.6):
    """circular grooves cut into a round grip: hard edge where a flute meets the land"""
    def f(t):
        u = ((t * n / (2 * math.pi)) % 1.0 - 0.5) / (width / 2)
        return 1.0 - depth * (1.0 - u * u) if abs(u) < 1.0 else 1.0
    return f


def knob(name):
    body = {'knob-l': 92, 'knob-m': 44, 'knob-s': 30}[name]
    R = body / 2 * S
    teeth, frames = PERIODS[LOOK][name]
    small = name == 'knob-s'

    def P(r, z, m=0, mod=None):
        return (r * R, z * R, m, mod)

    if LOOK == 'a':
        black = mat('anod', '#616872', metal=0.95, rough=0.33)
        base = mat('base', '#2a2e33', metal=0.8, rough=0.30)
        ring = mat('ring', '#bcc3c8', metal=1.0, rough=0.17)
        top = mat('top', '#4c525a', metal=1.0, rough=0.36 if not small else 0.40, aniso=0.85 if not small else 0.6,
                  rings=0.0 if small else 0.26, cross=(102, 1.7, 0.30 if small else 0.60, 0.50))
        groove = mat('groove', '#050506', metal=0.3, rough=0.55)
        crestm = mat('crest', '#a3abb4', metal=1.0, rough=0.36)
        rim = mat('rim', '#737a83', metal=1.0, rough=0.34)
        ms = [base, black, ring, top, groove, crestm, rim]
        depth = {'knob-l': 0.060, 'knob-m': 0.078, 'knob-s': 0.095}[name]
        k = tri_mod(teeth, depth, 0.16)
        # flange with a thin chamfer that catches the light
        lathe([P(0.985, 0.0, 0), P(1.0, 0.03, 0), P(1.0, 0.09, 6), P(0.966, 0.135, 0), P(0.90, 0.135, 0)], ms, seg=240)
        seg = teeth * 12
        crest = (lambda i: abs(((i + 0.5) / 12) % 1.0 - 0.5) < 0.085, 5)
        lathe([P(0.952, 0.12, 1, k), P(0.960, 0.18, 1, k), P(0.835, 0.56, 1, k), P(0.800, 0.64, 1, k), P(0.76, 0.66, 1)], ms, seg=seg, sharp=28, crest=crest)
        lathe([P(0.775, 0.60, 4), P(0.775, 0.655, 4), P(0.755, 0.665, 2), P(0.730, 0.695, 2), P(0.710, 0.697, 2),
               P(0.680, 0.678, 4), P(0.668, 0.668, 4)], ms, seg=288, sharp=25)
        lathe([P(0.667, 0.60, 3), P(0.667, 0.674, 3), P(0.645, 0.690, 3), P(0.40, 0.700, 3), P(0.001, 0.704, 3)], ms, seg=288, sharp=40)
    elif LOOK == 'b':
        # vintage bakelite: straight-walled scalloped grip with a small top bevel on a thin brass-rimmed skirt
        bake = mat('bake', '#1c1512', rough=0.27, spec=0.60, coat=0.45, coat_rough=0.13)
        satin = mat('satin', '#0f0c0a', rough=0.36, spec=0.40)
        skirt = mat('skirt', '#050403', rough=0.42, spec=0.16)
        brass = mat('brass', '#c9ab73', metal=1.0, rough=0.26)
        rim = mat('skirtrim', '#8a7448', metal=1.0, rough=0.34)
        ms = [bake, satin, skirt, brass, rim]
        # fluted grip: concave flutes with narrow lands, tapered wall; they run out in small arcs on the shoulder
        depth = {'knob-l': 0.054, 'knob-m': 0.066, 'knob-s': 0.082}[name]
        k0, k1, k2 = (scallop_mod(teeth, depth * q, 0.76) for q in (1.0, 0.66, 0.26))
        lathe([P(0.985, 0.0, 2), P(1.0, 0.035, 2), P(0.996, 0.072, 4), P(0.968, 0.108, 4), P(0.950, 0.113, 2), P(0.87, 0.150, 2), P(0.80, 0.155, 2)], ms, seg=240, sharp=40)
        lathe([P(0.925, 0.10, 0, k0), P(0.905, 0.28, 0, k0), P(0.862, 0.50, 0, k0), P(0.846, 0.545, 0, k0), P(0.822, 0.578, 0, k1), P(0.792, 0.598, 0, k2), P(0.755, 0.606, 0), P(0.66, 0.610, 0)],
              ms, seg=teeth * 24, sharp=32)
        # brass seam and domed top
        lathe([P(0.672, 0.56, 3), P(0.672, 0.628, 3), P(0.660, 0.645, 3), P(0.638, 0.645, 3), P(0.632, 0.622, 3)], ms, seg=240, sharp=30)
        lathe([P(0.632, 0.622, 1), P(0.618, 0.670, 1), P(0.575, 0.696, 1), P(0.44, 0.724, 1), P(0.30, 0.742, 1), P(0.15, 0.752, 1), P(0.001, 0.755, 1)], ms, seg=200, sharp=50)
    else:
        rubber = mat('rubber', '#1b1c1d', rough=0.56, spec=0.4, bump=0.25, bump_scale=45)
        silver = mat('silver', '#aeb2b6', metal=1.0, rough=0.30, aniso=0.8, rings=0.16)
        ring = mat('ring', '#eceef0', metal=1.0, rough=0.14)
        ms = [rubber, silver, ring]
        k = tri_mod(teeth, {'knob-l': 0.045, 'knob-m': 0.058, 'knob-s': 0.07}[name], 0.20)
        lathe([P(0.96, 0.0, 0, k), P(1.0, 0.05, 0, k), P(0.915, 0.52, 0, k), P(0.87, 0.60, 0, k), P(0.80, 0.63, 0)], ms, seg=teeth * 12, sharp=30)
        lathe([P(0.815, 0.58, 0), P(0.79, 0.655, 0), P(0.73, 0.69, 0), P(0.55, 0.695, 0), P(0.50, 0.68, 0)], ms, seg=240, sharp=45)
        lathe([P(0.505, 0.66, 2), P(0.505, 0.70, 2), P(0.475, 0.722, 2), P(0.45, 0.722, 1)], ms, seg=240, sharp=25)
        lathe([P(0.452, 0.66, 1), P(0.452, 0.718, 1), P(0.25, 0.732, 1), P(0.001, 0.736, 1)], ms, seg=240, sharp=40)


# ------------------------------------------------------------------ fader caps
def extrude_profile(profile, width, taper, materials, bevel, mats_fn=None):
    """profile: (y, z) CSS px along the travel axis, extruded across x; x narrows with height"""
    zmax = max(z for _, z in profile)
    n = len(profile)
    verts = []
    for side in (-1, 1):
        for y, z in profile:
            f = 1.0 - taper * (z / zmax) ** 2
            verts.append((side * width / 2 * f * S, y * S, z * S))
    faces, fm = [], []
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
        fm.append(mats_fn(i) if mats_fn else 0)
    faces.append(tuple(range(n)))
    faces.append(tuple(range(n, 2 * n))[::-1])
    fm += [0, 0]
    o = finish(verts, faces, fm, materials, sharp=30)
    m = o.modifiers.new('bev', 'BEVEL')
    m.width = bevel * S
    m.segments = 3
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(25)
    m.harden_normals = False
    return o


def fader(kind):
    if LOOK == 'a':
        body = mat('blk', '#2a3038', metal=0.6, rough=0.40, bump=0.03, bump_scale=60)
        line = mat('line', '#000000', rough=1.0, spec=0.0, emit='#d9fff6', emit_str=1.0)
    elif LOOK == 'b':
        body = mat('blk', '#110e0c', rough=0.36, spec=0.4, coat=0.1, coat_rough=0.2)
        line = mat('line', '#000000', rough=1.0, spec=0.0, emit='#f3e6c8', emit_str=0.95)
    else:
        body = mat('blk', '#1f2022', rough=0.40, bump=0.05, bump_scale=60)
        line = mat('line', '#000000', rough=1.0, spec=0.0, emit='#f4f5f6', emit_str=1.0)
    if kind == 'v':
        # y from bottom (-20) to top (+20): rounded ends, two smooth slopes, finger waist
        half = [(20, 0.4), (20, 5.0), (19.6, 7.4), (18.7, 8.9), (17.2, 9.7), (15.6, 9.7), (13.5, 9.0),
                (11.0, 7.6), (8.5, 6.2), (6.0, 5.2), (3.5, 4.6), (1.2, 4.4)]
        prof = half + [(-y, z) for y, z in reversed(half)]
        extrude_profile(prof, 28, 0.13, [body], 1.0)
        box(23.6, 2.0, 0, 0, 3.6, 5.1, 0.8, line, 0.3)
    else:
        half = [(11, 0.3), (11, 3.6), (10.5, 5.8), (9.4, 6.9), (7.8, 7.0), (6.0, 6.2), (4.0, 5.1), (2.0, 4.5), (0.8, 4.4)]
        prof = half + [(-y, z) for y, z in reversed(half)]
        # profile runs along the travel axis (14), extruded across 22
        o = extrude_profile([(y * 7 / 11, z) for y, z in prof], 22, 0.09, [body], 0.8)
        o.rotation_euler.z = math.radians(90)
        box(1.6, 18.0, 0, 0, 3.4, 5.0, 0.6, line, 0.25)


# ------------------------------------------------------------------ keys, pads, piano
def flat(name, stops, length, spec=0.0, rough=1.0):
    """exact colour along Y: stops = [(0=front..1=back, '#hex')]"""
    m = mat(name, '#000000', rough=rough, spec=spec)
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -length / 2 * S
    mr.inputs['From Max'].default_value = length / 2 * S
    nt.links.new(sep.outputs['Y'], mr.inputs['Value'])
    cr = nt.nodes.new('ShaderNodeValToRGB')
    el = cr.color_ramp.elements
    while len(el) < len(stops):
        el.new(0.5)
    for e, (pos, c) in zip(el, stops):
        e.position = pos
        e.color = lin(c)
    nt.links.new(mr.outputs['Result'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 1.0
    return m


def lamp(name, core, edge, hw, hh, lift=0.0, body=0.06):
    """milky translucent cap over a lamp: bright core, deeper colour towards the rim"""
    m = mat(name, (body * 0.4, body * 0.5, body * 0.5, 1), rough=0.36, spec=0.35)
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.vector_type = 'TEXTURE'
    mp.inputs['Location'].default_value = (0, lift * S, 0)
    mp.inputs['Scale'].default_value = (hw * S, hh * S, 1000)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    ln = nt.nodes.new('ShaderNodeVectorMath')
    ln.operation = 'LENGTH'
    nt.links.new(mp.outputs['Vector'], ln.inputs[0])
    cr = nt.nodes.new('ShaderNodeValToRGB')
    cr.color_ramp.interpolation = 'B_SPLINE'
    el = cr.color_ramp.elements
    stops = [(0.0, core), (0.22, core), (0.95, edge), (1.0, edge)]
    while len(el) < len(stops):
        el.new(0.5)
    for e, (pos, c) in zip(el, stops):
        e.position = pos
        e.color = lin(c)
    nt.links.new(ln.outputs['Value'], cr.inputs['Fac'])
    nt.links.new(cr.outputs['Color'], p.inputs['Emission Color'])
    p.inputs['Emission Strength'].default_value = 0.92
    return m


KEYPAL = {'a': ('#141a21', '#0f1318'), 'b': ('#18120f', '#0e0b09'), 'c': ('#bfbeb9', '#8f8e8a')}
LAMPS = {'a': ('#dcfff7', '#4fd3bd', '#1f7566'), 'b': ('#ffc560', '#cf6a00', '#6b3a04'), 'c': ('#f0fffb', '#63dcc3', '#2b8a78')}


def key(state):
    face, side = KEYPAL[LOOK]
    down = state == 'down'
    h = 3.0 if down else 7.0
    dy = -0.2 if down else 1.0
    if state == 'lit':
        core, edge, wall_c = LAMPS[LOOK]
        plastic = lamp('lit', core, edge, 38, 24, dy)
        wall = mat('litwall', '#0a1412', rough=0.35, emit=wall_c, emit_str=0.75)
    else:
        if down:
            face, side = {'a': ('#0c1015', '#0a0c0f'), 'b': ('#100c0a', '#0a0807'), 'c': ('#a9a8a3', '#85847f')}[LOOK]
        plastic = mat('plastic', face, rough=0.42, spec=0.4, bump=0.02, bump_scale=90)
        wall = mat('wall', side, rough=0.45, spec=0.35)
    gap = mat('gap', '#07080a' if LOOK != 'c' else '#4c4e51', rough=0.8, spec=0.2)
    loft([(65.4, 37.4, 7, 7, 0, 0), (65.4, 37.4, 7, 7, 0, 0.4)], [gap])
    ty = dy
    loft([(63.6, 35.6, 6, 6, 0, 0.3),
          (63.0, 34.6, 5.8, 5.8, ty * 0.35, h * 0.55),
          (61.6, 32.0, 5.5, 5.5, ty, h - 1.0),
          (60.6, 31.0, 5.0, 5.0, ty, h - 0.25),
          (59.0, 29.4, 4.4, 4.4, ty, h),
          (54.0, 25.0, 3.0, 3.0, ty, h - 0.15)], [wall, plastic], sharp=50, mats=[0, 0, 1, 1, 1])


def pad(state):
    lit = state == 'lit'
    if lit:
        # neutral translucent silicone over an LED: hot spot above centre, darker towards the walls.
        # The stylesheet multiplies the tint over this sprite, so it stays colourless.
        rubber = mat('lit', '#3a3d40', rough=0.50, spec=0.34, bump=0.10, bump_scale=130)
        glow(rubber, 50, 50, 9.0, [(0.0, 1.0), (0.20, 0.97), (0.50, 0.89), (0.78, 0.79), (1.0, 0.68), (1.35, 0.55)])
        seat = mat('gap', '#060708', rough=0.9, spec=0.1)
    else:
        col = {'a': '#171a1e', 'b': '#1a1613', 'c': '#2c2e31'}[LOOK]
        rubber = mat('rubber', col, rough=0.58, spec=0.32, bump=0.16, bump_scale=130)
        seat = mat('gap', '#060708' if LOOK != 'c' else '#55575a', rough=0.9, spec=0.1)
    loft([(99, 99, 15, 15, 0, 0), (99, 99, 15, 15, 0, 0.6)], [seat])
    loft([(95, 95, 13, 13, 0, 0.5), (94.6, 94.6, 13, 13, 0, 3.0), (92.8, 92.8, 13, 13, 0.1, 5.2),
          (89.6, 89.6, 12.5, 12.5, 0.2, 6.9), (85, 85, 12, 12, 0.25, 8.1), (78, 78, 11, 11, 0.3, 8.9),
          (68, 68, 10, 10, 0.3, 9.4), (54, 54, 9, 9, 0.3, 9.7)], [rubber], sharp=60)


def wkey(state):
    down = state == 'down'
    if down:
        top = flat('ivory', [(0.0, '#eae8e2'), (0.60, '#e6e3dc'), (1.0, '#d9d6ce')], 120)
        lip = flat('lip', [(0.0, '#8d8a82'), (0.05, '#b4b1a8'), (1.0, '#b4b1a8')], 120)
    else:
        top = flat('ivory', [(0.0, '#eeece6'), (0.20, '#eceae4'), (0.70, '#e3e0d9'), (1.0, '#d3d0c8')], 120)
        lip = flat('lip', [(0.0, '#a19e95'), (0.045, '#d6d3ca'), (1.0, '#d6d3ca')], 120)
    shadow_line = flat('line', [(0.0, '#8b887f'), (1.0, '#8b887f')], 120)
    h = 8 if down else 11
    front = 4.0 if down else 7.5      # visible front face depth
    loft([(38.0, 120.4, 0.6, 4.6, 0.2, 0),
          (38.0, 120.4, 0.6, 4.6, 0.2, 1.5),
          (37.8, 120.4 - front + 1.2, 0.6, 4.2, 0.2 + (front - 1.2) / 2, h - 1.8),
          (37.6, 120.4 - front, 0.6, 3.9, 0.2 + front / 2, h - 0.6),
          (36.6, 119.4 - front - 0.4, 0.5, 3.4, 0.2 + front / 2 + 0.3, h)],
         [lip, shadow_line, top], sharp=45, mats=[0, 0, 1, 2])


def bkey(state):
    down = state == 'down'
    ebony = mat('ebony', '#121315', rough=0.24, spec=0.5, coat=0.3, coat_rough=0.12)
    topm = mat('ebonytop', '#17181b', rough=0.28, spec=0.45)
    # reflection of the softbox: brightest along the far end, a soft second glint where the front slope begins
    sheen(topm, [(0.0, 0.010), (0.25, 0.006), (0.60, 0.012), (0.88, 0.038), (1.0, 0.075)] if not down
          else [(0.0, 0.006), (0.3, 0.004), (0.7, 0.008), (1.0, 0.030)], 80, (0.85, 0.9, 1.0))
    front = mat('ebonyfront', '#1b1d20', rough=0.30, spec=0.6)
    sheen(front, [(0.0, 0.008), (0.06, 0.016), (0.14, 0.085), (0.19, 0.040), (1.0, 0.012)] if not down
          else [(0.0, 0.006), (0.10, 0.040), (0.19, 0.018), (1.0, 0.006)], 80, (0.85, 0.9, 1.0))
    h = 9 if down else 13
    slope = 9.0 if down else 13.0
    # body 23 x 76, bottom = the player's end
    loft([(23.2, 76, 1.2, 4.0, 0, 0),
          (23.0, 75.8, 1.2, 4.0, 0, 1.6),
          (20.8, 75.4 - slope * .28, 1.8, 4.6, slope * .14, h - 5.0),
          (19.2, 75 - slope * .72, 2.4, 5.2, slope * .36, h - 2.0),
          (18.2, 74.6 - slope, 2.4, 4.6, slope / 2 - 0.1, h - 0.5),
          (16.6, 73.6 - slope, 2.0, 3.6, slope / 2, h),
          (11.0, 70 - slope, 1.6, 2.6, slope / 2, h + 0.6)],
         [ebony, front, topm], sharp=55, mats=[0, 1, 1, 1, 2, 2])


# ------------------------------------------------------------------ screws
def screw(i):
    ang = math.radians([8, 41, -22, 67, -51][i])
    col = {'a': '#777d84', 'b': '#6d655c', 'c': '#b9bcc0'}[LOOK]
    steel = mat('steel', col, metal=1.0, rough=0.30)
    hole = mat('hole', '#0c0d0e', metal=0.6, rough=0.5)
    R = 5.5 * S

    def torx(a):
        return lambda t: 1.0 + 0.24 * math.cos(6 * (t - a))

    def P(r, z, m=0, mod=None):
        return (r * R, z * R, m, mod)

    lathe([P(1.04, 0, 1), P(1.04, 0.02, 1), P(0.98, 0.04, 0), P(0.95, 0.16, 0), P(0.84, 0.27, 0), P(0.66, 0.32, 0),
           P(0.50, 0.33, 0, torx(ang)), P(0.44, 0.27, 1, torx(ang)), P(0.34, 0.03, 1, torx(ang))], [steel, hole], seg=144, sharp=40)


# ------------------------------------------------------------------ cheek (look b)
def walnut_texture():
    W, H = 224, 6432
    rng = np.random.default_rng(7)

    def vnoise(x, y, seed):
        r = np.random.default_rng(seed).random((256, 1024)).astype(np.float32)
        xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = x - xi, y - yi
        fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
        a = r[xi % 256, yi % 1024]
        b = r[(xi + 1) % 256, yi % 1024]
        c = r[xi % 256, (yi + 1) % 1024]
        d = r[(xi + 1) % 256, (yi + 1) % 1024]
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

    X, Y = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
    warp = (vnoise(X / 90, Y / 520, 1) - .5) * 70 + (vnoise(X / 40, Y / 170, 2) - .5) * 24
    u = X + warp
    rings = 0.5 + 0.5 * np.sin(u / 11.0 + vnoise(u / 30, Y / 700, 3) * 7)
    streak = vnoise(u / 4.0, Y / 130, 4)
    fine = vnoise(u / 1.6, Y / 22, 5)
    pores = np.clip((vnoise(u / 1.8, Y / 9, 6) - 0.66) * 4, 0, 1)
    fig = vnoise(X / 60, Y / 260, 8)
    t = 0.34 * rings + 0.34 * streak + 0.14 * fine + 0.30 * fig - 0.06
    t = np.clip(t, 0, 1)
    stops = [(0.0, (30, 13, 5)), (0.35, (68, 31, 12)), (0.62, (113, 56, 22)), (0.85, (156, 87, 36)), (1.0, (184, 112, 52))]
    img = np.zeros((H, W, 4), np.float32)
    for ch in range(3):
        img[..., ch] = np.interp(t, [s[0] for s in stops], [s[1][ch] / 255 for s in stops])
    img[..., :3] *= (1 - 0.45 * pores)[..., None]
    img[..., 3] = 1
    bim = bpy.data.images.new('walnut', W, H, alpha=True)
    bim.pixels.foreach_set(img.ravel())
    bim.pack()
    return bim


def cheek():
    wood = mat('wood', '#5a3420', rough=0.42, spec=0.18, coat=0.22, coat_rough=0.12)
    nt = wood.node_tree
    p = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Location'].default_value = (0.5, 0.5, 0)
    mp.inputs['Scale'].default_value = (1 / (28 * S), 1 / (804 * S), 1)
    im = nt.nodes.new('ShaderNodeTexImage')
    im.image = walnut_texture()
    im.extension = 'MIRROR'
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], im.inputs['Vector'])
    nt.links.new(im.outputs['Color'], p.inputs['Base Color'])
    layers = [(28, 804, 4, 4, 0, 0)]
    # quarter round edge, radius 9
    for i in range(0, 8):
        a = i / 7 * math.pi / 2
        inset = 9 * (1 - math.cos(a))
        layers.append((28 - 2 * inset * 0.95, 804 - 2 * inset * 0.6, 4, 4, 0, 4 + 9 * math.sin(a)))
    layers.append((6, 790, 2, 2, 0, 13.4))
    loft(layers, [wood], sharp=60)


# ------------------------------------------------------------------ assets
def clear():
    for o in list(bpy.context.scene.collection.objects):
        if o.type == 'MESH' and o.name != 'catcher':
            bpy.data.objects.remove(o)


def render(sc, path, canvas, shadow=True):
    w, h = canvas
    ss = 2 if max(w, h) > 400 else SS
    sc.render.resolution_x, sc.render.resolution_y = w * ss, h * ss
    sc.camera.data.ortho_scale = max(w, h) * S
    meshes = [o for o in sc.collection.objects if o.type == 'MESH' and o.name != 'catcher']
    cat = sc.collection.objects['catcher']
    cat.hide_render = True
    for o in meshes:
        o.visible_camera = True
    sc.cycles.samples = SAMPLES
    sc.render.filepath = path + '.png'
    bpy.ops.render.render(write_still=True)
    if shadow:
        cat.hide_render = False
        for o in meshes:
            o.visible_camera = False
        sc.cycles.samples = max(48, SAMPLES // 2)
        sc.render.filepath = path + '_sh.png'
        bpy.ops.render.render(write_still=True)


def main():
    sc = setup()
    for name in ASSETS:
        t0 = time.time()
        clear()
        if name.startswith('knob'):
            knob(name)
            teeth, frames = PERIODS[LOOK][name]
            period = 360 / teeth
            objs = [o for o in sc.collection.objects if o.type == 'MESH' and o.name != 'catcher']
            only = os.environ.get('KIT_FRAMES')
            for f in range(int(only) if only else frames):
                for o in objs:
                    o.rotation_euler.z = -math.radians(f * period / frames)
                render(sc, os.path.join(RAW, f'{name}_f{f:02d}'), CANVAS[name], shadow=(f == 0))
        elif name == 'screw':
            for i in range(5):
                clear()
                screw(i)
                render(sc, os.path.join(RAW, f'screw_f{i:02d}'), CANVAS[name])
        else:
            if name.startswith('fader'):
                fader(name[-1])
            elif name.startswith('key'):
                key(name.split('-')[1])
            elif name.startswith('pad'):
                pad(name.split('-')[1])
            elif name.startswith('wkey'):
                wkey(name.split('-')[1])
            elif name.startswith('bkey'):
                bkey(name.split('-')[1])
            elif name == 'cheek':
                cheek()
            render(sc, os.path.join(RAW, name), CANVAS[name], shadow=name not in ('cheek',))
        print(f'KIT {name} {time.time() - t0:.1f}s', flush=True)


main()
