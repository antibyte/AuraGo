"""Materials of the candy valley for Cycles, and small helpers that put arrays into the scene."""
import math

import bpy
import numpy as np


def srgb(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


class Graph:
    """Short way to write shader nodes."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.nt.nodes.clear()
        self.out = self.nt.nodes.new("ShaderNodeOutputMaterial")

    def node(self, kind, _props=None, **inputs):
        n = self.nt.nodes.new("ShaderNode" + kind)
        for k, v in (_props or {}).items():
            setattr(n, k, v)
        for k, v in inputs.items():
            self.plug(n, k, v)
        return n

    def plug(self, n, key, value):
        socket = n.inputs[int(key[1:])] if key[0] == "i" and key[1:].isdigit() else n.inputs[key.replace("_", " ")]
        if hasattr(value, "links"):
            self.nt.links.new(value, socket)
        elif isinstance(value, bpy.types.Node):
            self.nt.links.new(value.outputs[0], socket)
        elif isinstance(value, (tuple, list)) and len(value) == 3 and len(getattr(socket, "default_value", ())) == 4:
            socket.default_value = (*value, 1.0)
        else:
            socket.default_value = value

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        return self.node("Math", {"operation": op, "use_clamp": clamp}, i0=a, i1=b, i2=c).outputs[0]

    def mix(self, factor, a, b, mode="MIX"):
        n = self.node("Mix", {"data_type": "RGBA", "blend_type": mode})
        self.plug(n, "i0", factor)
        self.plug(n, "i6", a)
        self.plug(n, "i7", b)
        return n.outputs[2]

    def ramp(self, value, stops):
        n = self.node("ValToRGB", i0=value)
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for el, (at, colour) in zip(e, stops):
            el.position = at
            el.color = (*colour, 1.0) if len(colour) == 3 else colour
        return n.outputs[0]

    def noise(self, scale, detail=4.0, rough=0.55, vector=None, kind="Object"):
        v = vector if vector is not None else self.node("TexCoord").outputs[kind]
        return self.node("TexNoise", Vector=v, Scale=scale, Detail=detail, Roughness=rough).outputs[0]

    def bump(self, height, strength=0.3, distance=0.01, normal=None):
        n = self.node("Bump", Strength=strength, Distance=distance, Height=height)
        if normal is not None:
            self.plug(n, "Normal", normal)
        return n.outputs[0]

    def principled(self, **inputs):
        n = self.node("BsdfPrincipled", **inputs)
        self.nt.links.new(n.outputs[0], self.out.inputs[0])
        return self.mat


def powder(name="powder", white="#fbdfe0", pink="#f38fb4", amount=0.90):
    """Powdered sugar: matt, lit from within, dusted with pink."""
    g = Graph(name)
    p = g.node("NewGeometry").outputs[0]
    big, mid, fine = g.noise(0.55, 5, 0.6, p), g.noise(3.2, 5, 0.6, p), g.noise(95.0, 3, 0.7, p)
    tint = g.math("ADD", g.math("MULTIPLY", big, 0.62), g.math("MULTIPLY", mid, 0.38))
    colour = g.ramp(tint, [(0.40, srgb(white)), (0.52, tuple(np.array(srgb(white)) * (1 - amount * 0.45) + np.array(srgb(pink)) * amount * 0.45)), (0.66, tuple(np.array(srgb(white)) * (1 - amount) + np.array(srgb(pink)) * amount))])
    speck = g.ramp(g.noise(60.0, 2, 0.5, p), [(0.64, (0, 0, 0)), (0.72, (1, 1, 1))])
    colour = g.mix(g.math("MULTIPLY", speck, 0.35), colour, srgb("#fff8f6"))
    # The chocolate stains the sugar where it laps against the shore.
    height = g.math("ADD", g.node("SeparateXYZ", Vector=p).outputs[2], g.math("MULTIPLY_ADD", g.noise(5.0, 4, 0.6, p), 0.10, -0.05))
    colour = g.mix(g.ramp(g.math("MULTIPLY", height, 5.0), [(0.10, (1, 1, 1)), (0.30, (0.45, 0.45, 0.45)), (0.52, (0, 0, 0))]), colour, srgb("#7a3f26"))
    normal = g.bump(fine, 0.55, 0.012, g.bump(g.noise(22.0, 4, 0.65, p), 0.45, 0.03))
    return g.principled(Base_Color=colour, Roughness=0.82, Normal=normal, Subsurface_Weight=0.55, Subsurface_Radius=(1.0, 0.62, 0.55),
                        Subsurface_Scale=0.06, Sheen_Weight=0.35, Sheen_Roughness=0.4, Specular_IOR_Level=0.35)


def jelly(name, colour, deep, dusted=True, scale=0.16):
    """Fruit jelly under sugar: glows where light passes, sugar collects on top."""
    g = Graph(name)
    p = g.node("TexCoord").outputs["Object"]
    fine = g.noise(26.0, 3, 0.7, p)
    base = srgb(colour)
    if dusted:
        crust = g.ramp(g.node("TexVoronoi", {"feature": "F1"}, Vector=p, Scale=30.0).outputs[0], [(0.10, (1, 1, 1)), (0.42, (0, 0, 0))])
        base = g.mix(g.math("MULTIPLY", crust, 0.42), base, tuple(0.35 + 0.65 * c for c in srgb(colour)))
        normal = g.bump(fine, 0.55, 0.03)
        rough = 0.5
    else:
        normal, rough = g.bump(g.noise(3.0, 2, 0.5, p), 0.08, 0.03), 0.12
    return g.principled(Base_Color=base, Roughness=rough, Normal=normal, Subsurface_Weight=1.0, Subsurface_Radius=srgb(deep), Subsurface_Scale=scale,
                        Coat_Weight=0.0 if dusted else 0.6, Coat_Roughness=0.06, Specular_IOR_Level=0.5)


def crystal(name="crystal", tint=(1.0, 0.93, 0.94), glow=0.20):
    """Grain of sugar. A little light of its own stands for the light that real crystals pass on."""
    g = Graph(name)
    glass = g.node("BsdfPrincipled", Base_Color=tint, Emission_Color=tint, Emission_Strength=glow, Roughness=0.14, Subsurface_Weight=1.0, Subsurface_Radius=(1.0, 0.8, 0.8), Subsurface_Scale=0.02, Specular_IOR_Level=0.9)
    g.nt.links.new(glass.outputs[0], g.out.inputs[0])
    return g.mat


def marsh(name="marsh", colour="#fff4ea", pink=None):
    """Marshmallow: dense foam, soft shadow edges. With pink dust on the upward faces."""
    g = Graph(name)
    p = g.node("TexCoord").outputs["Object"]
    base = srgb(colour)
    if pink:
        up = g.node("SeparateXYZ", Vector=g.node("NewGeometry").outputs["Normal"]).outputs[2]
        drift = g.math("ADD", up, g.math("MULTIPLY_ADD", g.noise(2.6, 5, 0.62, p), 1.5, -0.80))
        base = g.mix(g.ramp(drift, [(0.05, (0, 0, 0)), (0.80, (1, 1, 1))]), base, srgb(pink))
    normal = g.bump(g.noise(48.0, 3, 0.65, p), 0.40, 0.012, g.bump(g.noise(7.0, 3, 0.5, p), 0.18, 0.05))
    return g.principled(Base_Color=base, Roughness=0.78, Normal=normal, Subsurface_Weight=0.9, Subsurface_Radius=(1.0, 0.70, 0.55), Subsurface_Scale=0.13,
                        Sheen_Weight=0.3, Specular_IOR_Level=0.3)


def striped(name, a="#d81f3f", b="#fff6ee", turns=3.4, share=0.52):
    """Hard sugar with twisted stripes, for canes and sticks. Uses the uv of tube()."""
    g = Graph(name)
    uv = g.node("SeparateXYZ", Vector=g.node("UVMap").outputs[0])
    wave = g.math("FRACT", g.math("ADD", g.math("MULTIPLY", uv.outputs[0], turns), g.math("MULTIPLY", uv.outputs[1], 2.0)))
    edge = g.math("ABSOLUTE", g.math("SUBTRACT", wave, 0.5))
    k = g.ramp(edge, [(share / 2 - 0.02, (1, 1, 1)), (share / 2 + 0.02, (0, 0, 0))])
    thin = g.ramp(g.math("ABSOLUTE", g.math("SUBTRACT", edge, share / 2 + 0.09)), [(0.020, (1, 1, 1)), (0.034, (0, 0, 0))])
    base = g.mix(g.math("MULTIPLY", thin, 0.85), g.mix(k, srgb(b), srgb(a)), srgb(a))
    p = g.node("TexCoord").outputs["Object"]
    normal = g.bump(g.math("ADD", g.math("MULTIPLY", k, 0.5), g.math("MULTIPLY", g.noise(9.0, 3, 0.5, p), 0.5)), 0.12, 0.02)
    return g.principled(Base_Color=base, Roughness=0.20, Normal=normal, Subsurface_Weight=0.75, Subsurface_Radius=(1.0, 0.45, 0.38), Subsurface_Scale=0.09,
                        Coat_Weight=1.0, Coat_Roughness=0.05)


def swirl(name, a, b, arms=6, wind=2.3):
    """Swirled lollipop sugar for the far, still lollipops. Disc in the xz plane, radius 1."""
    g = Graph(name)
    at = g.node("SeparateXYZ", Vector=g.node("TexCoord").outputs["Object"])
    angle = g.math("ARCTAN2", at.outputs[2], at.outputs[0])
    radius = g.math("SQRT", g.math("ADD", g.math("POWER", at.outputs[0], 2.0), g.math("POWER", at.outputs[2], 2.0)))
    w = g.math("SINE", g.math("ADD", g.math("MULTIPLY", angle, float(arms)), g.math("MULTIPLY", g.math("POWER", radius, 0.75), wind * 6.283)))
    k = g.ramp(g.math("MULTIPLY_ADD", w, 0.5, 0.5), [(0.42, (0, 0, 0)), (0.58, (1, 1, 1))])
    return g.principled(Base_Color=g.mix(k, srgb(a), srgb(b)), Roughness=0.14, Subsurface_Weight=1.0, Subsurface_Radius=(1.0, 0.7, 0.6), Subsurface_Scale=0.25,
                        Coat_Weight=1.0, Coat_Roughness=0.04, Normal=g.bump(w, 0.25, 0.05))


def cream(name, colour, second=None, scale=0.35):
    """Ice cream."""
    g = Graph(name)
    p = g.node("TexCoord").outputs["Object"]
    tint = g.noise(3.0, 5, 0.65, g.node("Mapping", Vector=p, Scale=(1, 1, 3.0)).outputs[0])
    base = g.ramp(tint, [(0.35, srgb(colour)), (0.68, srgb(second or colour))])
    normal = g.bump(g.noise(38.0, 5, 0.75, p), 0.35, 0.03)
    return g.principled(Base_Color=base, Roughness=0.55, Normal=normal, Subsurface_Weight=0.8, Subsurface_Radius=(1.0, 0.6, 0.45), Subsurface_Scale=scale,
                        Specular_IOR_Level=0.45)


def gloss(name, colour, rough=0.12, sss=0.0, coat=1.0, wave=0.0):
    """Glossy smooth things: chocolate, cherries, caramel."""
    g = Graph(name)
    inputs = dict(Base_Color=srgb(colour), Roughness=rough, Coat_Weight=coat, Coat_Roughness=0.05)
    if sss:
        inputs.update(Subsurface_Weight=1.0, Subsurface_Radius=tuple(max(0.05, c) for c in srgb(colour)), Subsurface_Scale=sss)
    if wave:
        inputs["Normal"] = g.bump(g.noise(4.0, 2, 0.4), wave, 0.05)
    return g.principled(**inputs)


def nougat(dust="#f79dbd"):
    """Rock of chocolate nougat, broken, with sugar on every ledge."""
    g = Graph("nougat")
    p = g.node("NewGeometry").outputs[0]
    n = g.noise(1.7, 7, 0.66, p)
    layers = g.noise(1.0, 5, 0.6, g.node("Mapping", Vector=p, Scale=(1.1, 1.1, 5.5)).outputs[0])
    base = g.ramp(g.math("ADD", g.math("MULTIPLY", n, 0.5), g.math("MULTIPLY", layers, 0.5)), [(0.34, srgb("#74402c")), (0.50, srgb("#a8694a")), (0.66, srgb("#d9a07a"))])
    nuts = g.node("TexVoronoi", {"feature": "F1"}, Vector=p, Scale=5.5)
    base = g.mix(g.ramp(nuts.outputs[0], [(0.13, (0.75, 0.75, 0.75)), (0.19, (0, 0, 0))]), base, srgb("#edc79a"))
    up = g.node("SeparateXYZ", Vector=g.node("NewGeometry").outputs["Normal"]).outputs[2]
    drift = g.math("ADD", up, g.math("MULTIPLY_ADD", g.noise(3.2, 6, 0.68, p), 1.7, -0.62))
    snow = g.ramp(drift, [(0.30, (0, 0, 0)), (0.52, (1, 1, 1))])
    base = g.mix(snow, base, g.ramp(g.noise(1.3, 4, 0.6, p), [(0.36, srgb("#ffe6e6")), (0.60, srgb(dust))]))
    normal = g.bump(g.math("ADD", g.math("MULTIPLY", g.noise(9.0, 7, 0.7, p), 0.7), g.math("MULTIPLY", snow, 0.25)), 0.6, 0.06, g.bump(g.noise(90.0, 3, 0.7, p), 0.4, 0.01))
    return g.principled(Base_Color=base, Roughness=g.ramp(snow, [(0, (0.42,) * 3), (1, (0.85,) * 3)]), Normal=normal, Subsurface_Weight=0.35, Subsurface_Radius=(1.0, 0.5, 0.35),
                        Subsurface_Scale=0.05, Specular_IOR_Level=0.5)


def biscuit(name="biscuit"):
    g = Graph(name)
    p = g.node("TexCoord").outputs["Object"]
    n = g.noise(5.0, 6, 0.65, p)
    base = g.ramp(n, [(0.32, srgb("#b9742f")), (0.5, srgb("#dfa45a")), (0.68, srgb("#f2cb8b"))])
    normal = g.bump(g.noise(42.0, 5, 0.75, p), 0.55, 0.02, g.bump(n, 0.3, 0.05))
    return g.principled(Base_Color=base, Roughness=0.7, Normal=normal, Subsurface_Weight=0.25, Subsurface_Radius=(1, 0.5, 0.2), Subsurface_Scale=0.03)


def fluff(name, colour, light):
    """Cotton candy of the little trees: bright at the rim, fibrous."""
    g = Graph(name)
    p = g.node("TexCoord").outputs["Object"]
    fibre = g.noise(14.0, 7, 0.8, g.node("Mapping", Vector=p, Scale=(1, 1, 2.4)).outputs[0])
    base = g.ramp(fibre, [(0.36, srgb(colour)), (0.64, srgb(light))])
    return g.principled(Base_Color=base, Roughness=0.95, Normal=g.bump(fibre, 0.45, 0.03), Subsurface_Weight=0.85, Subsurface_Radius=(1.0, 0.65, 0.7), Subsurface_Scale=0.20,
                        Sheen_Weight=0.35, Sheen_Roughness=0.5, Specular_IOR_Level=0.1)


# --- arrays into objects ---------------------------------------------------------------------------------------------

def mesh(name, v, faces, material, layer, uv=None, smooth=True, at=(0, 0, 0), scale=1.0, turn=0.0, lean=(0.0, 0.0)):
    me = bpy.data.meshes.new(name)
    v = np.asarray(v, dtype=np.float32)
    if isinstance(faces, np.ndarray):
        n, k = faces.shape
        me.vertices.add(len(v))
        me.vertices.foreach_set("co", v.reshape(-1))
        me.loops.add(n * k)
        me.loops.foreach_set("vertex_index", faces.astype(np.int32).reshape(-1))
        me.polygons.add(n)
        me.polygons.foreach_set("loop_start", np.arange(0, n * k, k, dtype=np.int32))
        me.update(calc_edges=True)
    else:
        me.from_pydata(v.tolist(), [], faces)
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), dtype=bool))
    if uv is not None:
        index = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", index)
        me.uv_layers.new(name="uv").data.foreach_set("uv", np.asarray(uv, dtype=np.float32)[index].reshape(-1))
    me.materials.append(material)
    me.validate()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.location = at
    o.scale = (scale,) * 3 if np.isscalar(scale) else scale
    o.rotation_euler = (lean[0], lean[1], turn)
    o["layer"] = layer
    return o


CUBE = np.array([(x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)], float)
CUBE_FACES = np.array([(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])


def world_triangles(o):
    me = o.data
    me.calc_loop_triangles()
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
    me.loop_triangles.foreach_get("vertices", tri)
    bpy.context.view_layer.update()
    m = np.array(o.matrix_world)
    co = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    return co[tri.reshape(-1, 3)]


def grains(rng, objects, material, layer, weight, size, limit, name="grains", long=None):
    """Sugar grains on the surface of objects. weight(points, normals) gives grains per area, size(points) their half edge."""
    t = np.concatenate([world_triangles(o) for o in objects])
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    area = np.linalg.norm(n, axis=1)
    ok = area > 1e-12
    t, n, area = t[ok], n[ok] / area[ok, None], area[ok] / 2
    want = area * weight(t.mean(1), n)
    count = int(min(limit, want.sum()))
    if count < 1:
        return None
    pick = np.searchsorted(np.cumsum(want), np.sort(rng.random(count)) * want.sum()).clip(0, len(t) - 1)
    a, b = rng.random((2, count))
    flip = a + b > 1
    a, b = np.where(flip, 1 - a, a), np.where(flip, 1 - b, b)
    p = t[pick, 0] + a[:, None] * (t[pick, 1] - t[pick, 0]) + b[:, None] * (t[pick, 2] - t[pick, 0])
    s = size(p) * (0.55 + 0.75 * rng.random(count) ** 1.5)
    q = rng.normal(size=(count, 4))
    q /= np.linalg.norm(q, axis=1, keepdims=True)
    w, x, y, z = q.T
    r = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
                  2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)
    stretch = 0.75 + 0.5 * rng.random((count, 1, 3)) if long is None else np.array([1.0, 1.0, long])[None, None]
    v = np.einsum("nij,nkj->nki", r, CUBE[None] * stretch) * s[:, None, None] + (p + n[pick] * s[:, None] * 0.25)[:, None]
    f = CUBE_FACES[None] + (np.arange(count) * 8)[:, None, None]
    return mesh(name, v.reshape(-1, 3), f.reshape(-1, 4), material, layer, smooth=False)


def device(scene, samples):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "ONEAPI", "CUDA", "HIP"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        found = [d for d in prefs.devices if d.type == kind]
        if found:
            for d in prefs.devices:
                d.use = d.type == kind and "UHD" not in d.name
            scene.cycles.device = "GPU"
            break
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    return scene.cycles.device


def light(scene, sun_to, energy=5.6):
    """Low warm sun behind the grove, bright sky, soft white light from behind the camera."""
    lamp = bpy.data.lights.new("sun", "SUN")
    lamp.energy, lamp.angle, lamp.color = energy, math.radians(2.2), (1.0, 0.83, 0.62)
    o = bpy.data.objects.new("sun", lamp)
    scene.collection.objects.link(o)
    from mathutils import Vector
    o.rotation_euler = Vector(sun_to).to_track_quat("Z", "Y").to_euler()
    w = bpy.data.worlds.new("sky")
    scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    new, link = nt.nodes.new, nt.links.new
    sep = new("ShaderNodeSeparateXYZ")
    link(new("ShaderNodeTexCoord").outputs["Generated"], sep.inputs[0])
    ramp = new("ShaderNodeValToRGB")
    link(sep.outputs[2], ramp.inputs[0])
    stops = [(0.0, "#ffd3d6"), (0.10, "#ffdfe0"), (0.30, "#d3e6f6"), (0.62, "#9fd6ee"), (1.0, "#86c4ea")]
    while len(ramp.color_ramp.elements) < len(stops):
        ramp.color_ramp.elements.new(0.5)
    for e, (at, c) in zip(ramp.color_ramp.elements, stops):
        e.position, e.color = at, (*srgb(c), 1)
    back = new("ShaderNodeMapRange")
    back.inputs[1].default_value, back.inputs[2].default_value = 0.1, -0.9
    link(sep.outputs[1], back.inputs[0])
    mix = new("ShaderNodeMix")
    mix.data_type = "RGBA"
    link(back.outputs[0], mix.inputs[0])
    link(ramp.outputs[0], mix.inputs[6])
    mix.inputs[7].default_value = (0.98, 0.80, 0.98, 1)
    bg = new("ShaderNodeBackground")
    link(mix.outputs[2], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    link(bg.outputs[0], new("ShaderNodeOutputWorld").inputs[0])
