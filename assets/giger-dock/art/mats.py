"""Materials of the dock. Node groups are built in code, every surface is procedural or displaced."""
import bpy


class G:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True
        self.N, self.L = self.m.node_tree.nodes, self.m.node_tree.links; self.N.clear()
        self.out = self.N.new('ShaderNodeOutputMaterial')

    def n(self, kind, **k):
        o = self.N.new('ShaderNode' + kind)
        for a, b in k.items():
            setattr(o, a, b)
        return o

    def put(self, socket, v):
        if isinstance(v, (int, float)):
            socket.default_value = v if socket.type != 'RGBA' and socket.type != 'VECTOR' else (v, v, v, 1)[:len(socket.default_value)]
        elif isinstance(v, (tuple, list)):
            socket.default_value = tuple(v) + ((1,) if socket.type == 'RGBA' and len(v) == 3 else ())
        else:
            self.L.new(v, socket)

    def math(self, op, *a, clamp=False):
        o = self.n('Math', operation=op, use_clamp=clamp)
        for i, v in enumerate(a):
            self.put(o.inputs[i], v)
        return o.outputs[0]

    def noise(self, co, scale, detail=4, rough=.55, dist=0., kind='FBM'):
        o = self.n('TexNoise', noise_type=kind); self.put(o.inputs['Vector'], co)
        o.inputs['Scale'].default_value = scale; o.inputs['Detail'].default_value = detail
        o.inputs['Roughness'].default_value = rough; o.inputs['Distortion'].default_value = dist
        return o.outputs[0]

    def voro(self, co, scale, feature='F1', out=0):
        o = self.n('TexVoronoi', feature=feature); self.put(o.inputs['Vector'], co); o.inputs['Scale'].default_value = scale
        return o.outputs[out]

    def ramp(self, f, *stops):
        o = self.n('ValToRGB'); self.L.new(f, o.inputs[0]); e = o.color_ramp.elements
        while len(e) < len(stops):
            e.new(.5)
        for s, (p, c) in zip(e, stops):
            s.position = p; s.color = (c, c, c, 1) if isinstance(c, (int, float)) else tuple(c) + (1,)
        return o.outputs[0]

    def mix(self, f, a, b, mode='MIX'):
        o = self.n('Mix', data_type='RGBA', blend_type=mode)
        self.put(o.inputs[0], f); self.put(o.inputs[6], a); self.put(o.inputs[7], b)
        return o.outputs[2]

    def bump(self, h, strength, dist=.02, normal=None):
        o = self.n('Bump'); self.L.new(h, o.inputs['Height']); o.inputs['Strength'].default_value = strength; o.inputs['Distance'].default_value = dist
        if normal is not None:
            self.L.new(normal, o.inputs['Normal'])
        return o.outputs[0]

    def pbr(self, **k):
        o = self.n('BsdfPrincipled')
        for a, v in k.items():
            self.put(o.inputs[a.replace('_', ' ')], v)
        return o

    def done(self, bsdf, disp=None):
        self.L.new(bsdf.outputs[0], self.out.inputs[0])
        if disp is not None:
            self.L.new(disp, self.out.inputs[2])
        return self.m


def obj(g):
    return g.n('TexCoord').outputs['Object']


def pearl():
    """Lacquer over a warm white ground: fine seams, one thin orange line, a breath of dirt in the corners."""
    g = G('pearl'); co = obj(g)
    at = g.n('Attribute', attribute_name='aux'); sp = g.n('SeparateXYZ'); g.L.new(at.outputs['Vector'], sp.inputs[0])
    seam = g.math('SMOOTH_MIN', sp.outputs[0], 1., .001)
    groove = g.ramp(g.math('MULTIPLY', seam, 20.), (.16, 0.), (.34, 1.))
    line = g.ramp(g.math('MULTIPLY', g.math('ABSOLUTE', g.math('SUBTRACT', sp.outputs[1], .105)), 20.), (.20, 1.), (.26, 0.))
    lay = g.n('LayerWeight'); lay.inputs[0].default_value = .35
    dirt = g.ramp(g.noise(co, .9, 6, .6, .6), (.30, .0), (.75, 1.))
    base = g.mix(g.math('MULTIPLY', dirt, .16), (.80, .78, .735), (.52, .485, .42))
    base = g.mix(g.math('MULTIPLY', lay.outputs[1], .30), base, (.74, .78, .80))
    ao = g.n('AmbientOcclusion'); ao.inputs['Distance'].default_value = .22; ao.samples = 8
    base = g.mix(g.math('SUBTRACT', 1, g.math('POWER', ao.outputs[1], .7), clamp=True), base, (.20, .165, .125))
    base = g.mix(line, base, (.72, .085, .012))
    base = g.mix(g.math('SUBTRACT', 1, groove), base, (.035, .030, .026))
    o = g.pbr(Base_Color=base, Roughness=.32, Coat_Weight=1., Coat_Roughness=.045, Coat_IOR=1.55, IOR=1.46)
    o.inputs['Subsurface Weight'].default_value = .2; o.inputs['Subsurface Scale'].default_value = .04
    o.inputs['Subsurface Radius'].default_value = (1, .6, .4)
    nb = g.bump(groove, .55, .018); g.L.new(nb, o.inputs['Normal']); g.L.new(nb, o.inputs['Coat Normal'])
    return g.done(o)


def bone(name='bone', k=1.):
    g = G(name); co = obj(g)
    a = g.noise(co, 1.3, 8, .62, .8); pores = g.voro(co, 46)
    st = g.n('Mapping'); g.L.new(co, st.inputs[0]); st.inputs['Scale'].default_value = (9, 9, .9)
    fib = g.noise(st.outputs[0], 3.2, 6, .6, .5)
    base = g.mix(g.ramp(a, (.32, 0.), (.70, 1.)), (.58 * k, .52 * k, .42 * k), (.30 * k, .25 * k, .185 * k))
    cloud = g.noise(co, .55, 9, .68, 1.6); base = g.mix(g.ramp(cloud, (.44, 0.), (.66, .85)), base, (.20 * k, .135 * k, .075 * k))
    cr = g.n('TexVoronoi', feature='DISTANCE_TO_EDGE'); g.L.new(st.outputs[0], cr.inputs['Vector']); cr.inputs['Scale'].default_value = .55; cr.inputs['Randomness'].default_value = 1.
    crack = g.math('MULTIPLY', g.ramp(cr.outputs['Distance'], (.0, 1.), (.014, 0.)), g.ramp(a, (.45, 0.), (.6, 1.)))
    base = g.mix(g.math('MULTIPLY', crack, .8), base, (.05, .036, .024))
    ao = g.n('AmbientOcclusion'); ao.inputs['Distance'].default_value = .5; ao.samples = 8
    base = g.mix(g.math('SUBTRACT', 1, g.math('POWER', ao.outputs[1], 1.1), clamp=True), base, (.045, .036, .027))
    h = g.math('ADD', g.math('MULTIPLY', fib, .7), g.math('MULTIPLY', g.ramp(pores, (.0, 0.), (.22, 1.)), .3))
    o = g.pbr(Base_Color=base, Roughness=g.ramp(a, (.3, .22), (.7, .48)), Coat_Weight=.55, Coat_Roughness=.12)
    o.inputs['Subsurface Weight'].default_value = .18; o.inputs['Subsurface Scale'].default_value = .03; o.inputs['Subsurface Radius'].default_value = (1., .75, .55)
    g.L.new(g.bump(h, .30, .03), o.inputs['Normal'])
    return g.done(o)


def dark(name='dark', wet=1., tint=(.034, .034, .031), metal=.75):
    """Oxidised black bronze, wet."""
    g = G(name); co = obj(g)
    a = g.noise(co, 1.7, 8, .6, .5); b = g.noise(co, 14, 5, .6)
    base = g.mix(g.ramp(a, (.35, 0.), (.68, 1.)), tint, (.105, .092, .070))
    geo = g.n('NewGeometry'); edge = g.ramp(geo.outputs['Pointiness'], (.50, 0.), (.58, 1.))
    base = g.mix(g.math('MULTIPLY', edge, .5), base, (.30, .27, .215))
    o = g.pbr(Base_Color=base, Metallic=metal, Roughness=g.ramp(a, (.3, .27), (.72, .56)), Coat_Weight=.5 * wet, Coat_Roughness=.10)
    h = g.math('ADD', g.math('MULTIPLY', a, .6), g.math('MULTIPLY', b, .4))
    g.L.new(g.bump(h, .28, .03), o.inputs['Normal'])
    return g.done(o)


def floor():
    """Black wet plates; the mirror itself is added live, so this is only the body of the floor."""
    g = G('floor'); co = obj(g); a = g.noise(co, .35, 8, .6, .7)
    base = g.mix(g.ramp(a, (.35, 0.), (.65, 1.)), (.030, .030, .028), (.085, .078, .064))
    o = g.pbr(Base_Color=base, Metallic=.2, Roughness=g.ramp(a, (.35, .16), (.62, .38)), Coat_Weight=.8, Coat_Roughness=.05)
    g.L.new(g.bump(g.noise(co, 3., 8, .65), .12, .05), o.inputs['Normal'])
    return g.done(o)


def rubber():
    return dark('rubber', 1., (.018, .018, .018), .15)


def smoked():
    """Dark glass as a single skin: tinted view through plus a full reflection."""
    g = G('smoked')
    t = g.n('BsdfTransparent'); t.inputs[0].default_value = (.30, .245, .19, 1)
    r = g.n('BsdfGlossy'); r.inputs['Roughness'].default_value = .02; r.inputs[0].default_value = (.95, .97, 1, 1)
    f = g.n('Fresnel'); f.inputs[0].default_value = 1.6
    m = g.n('MixShader'); g.L.new(g.math('ADD', g.math('MULTIPLY', f.outputs[0], .95), .03, clamp=True), m.inputs[0]); g.L.new(t.outputs[0], m.inputs[1]); g.L.new(r.outputs[0], m.inputs[2])
    return g.done(m)


def seat():
    g = G('seat'); o = g.pbr(Base_Color=(.42, .065, .012), Roughness=.42, Coat_Weight=.3, Coat_Roughness=.2)
    return g.done(o)


def glow(color=(1., .30, .045), strength=6.):
    g = G('glow'); o = g.n('Emission'); o.inputs[0].default_value = tuple(color) + (1,); o.inputs[1].default_value = strength
    g.L.new(o.outputs[0], g.out.inputs[0])
    return g.m
