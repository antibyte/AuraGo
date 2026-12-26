"""Materials and lights of the coast for Cycles, and small helpers that put arrays into the scene."""
import math

import bpy
import numpy as np
from mathutils import Vector

import coast_shapes as shape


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

    def step(self, value, a, b):
        return self.node("MapRange", {"interpolation_type": "SMOOTHSTEP"}, i0=value, i1=a, i2=b).outputs[0]

    def place(self, scale=(1, 1, 1)):
        return self.node("Mapping", Vector=self.node("NewGeometry").outputs[0], Scale=scale).outputs[0]

    def noise(self, scale, detail=4.0, rough=0.55, vector=None):
        v = vector if vector is not None else self.node("NewGeometry").outputs[0]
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


def basalt(name="basalt", dark="#1d1b1c", light="#4d4742", dressed=False, scale=1.0):
    """Volcanic rock: pores, fine cracks, lighter worn edges, wet and dark where the sea reaches."""
    g = Graph(name)
    s = 1.0 / scale
    big, mid = g.noise(0.9 * s, 6, 0.62), g.noise(6.5 * s, 7, 0.68)
    streak = g.noise(3.0 * s, 5, 0.62, g.place((1.0, 1.0, 0.16)))
    tone = g.math("ADD", g.math("MULTIPLY", big, 0.40), g.math("ADD", g.math("MULTIPLY", mid, 0.36), g.math("MULTIPLY", streak, 0.24)))
    base = g.ramp(tone, [(0.36, srgb(dark)), (0.52, tuple((np.array(srgb(dark)) + np.array(srgb(light))) * 0.42)), (0.68, srgb(light))])
    # A breath of rust and sulphur, where water ran.
    rust = g.math("MULTIPLY", g.step(g.noise(1.4 * s, 5, 0.6, g.place((1.0, 1.0, 0.35))), 0.55, 0.72), 0.55 if not dressed else 0.30)
    base = g.mix(rust, base, srgb("#6b4128"))
    edge = g.step(g.node("NewGeometry").outputs["Pointiness"], 0.515, 0.60)
    base = g.mix(g.math("MULTIPLY", edge, 0.62), base, srgb("#8d857b"))
    height = g.math("ADD", g.node("SeparateXYZ", Vector=g.node("NewGeometry").outputs[0]).outputs[2], g.math("MULTIPLY_ADD", mid, 0.5, -0.25))
    wet = g.step(height, 0.55, 0.05)
    base = g.mix(g.math("MULTIPLY", wet, 0.75), base, srgb("#0b0a0b"))
    pores = g.node("TexVoronoi", {"feature": "F1"}, Vector=g.node("NewGeometry").outputs[0], Scale=34.0 * s).outputs[0]
    holes = g.step(pores, 0.10, 0.34)
    crack = g.node("TexVoronoi", {"feature": "DISTANCE_TO_EDGE"}, Vector=g.node("VectorMath", {"operation": "ADD"}, i0=g.node("NewGeometry").outputs[0],
                   i1=g.node("VectorMath", {"operation": "SCALE"}, i0=g.node("TexNoise", Vector=g.node("NewGeometry").outputs[0], Scale=3.0 * s).outputs[1], Scale=0.5).outputs[0]).outputs[0], Scale=1.7 * s).outputs[0]
    where = g.step(g.noise(0.8 * s, 3, 0.5), 0.50, 0.64)            # cracks run only in some places
    split = g.math("MAXIMUM", g.step(crack, 0.0, 0.012), g.math("SUBTRACT", 1.0, where))
    normal = g.bump(g.noise(60.0 * s, 5, 0.75), 0.35, 0.012 * scale)
    normal = g.bump(holes, 0.22 if not dressed else 0.12, 0.010 * scale, normal)
    normal = g.bump(g.noise(13.0 * s, 6, 0.66), 0.55 if not dressed else 0.30, 0.040 * scale, normal)
    normal = g.bump(split, 0.55 if not dressed else 0.35, 0.020 * scale, normal)
    base = g.mix(g.math("MULTIPLY", g.math("SUBTRACT", 1.0, split), 0.7), base, srgb("#0c0a0a"))
    rough = g.math("SUBTRACT", 0.78, g.math("MULTIPLY", wet, 0.50))
    return g.principled(Base_Color=base, Roughness=rough, Normal=normal, Specular_IOR_Level=0.5)


def bronze(name="bronze"):
    """Old bronze: dark and greenish in the corners, bright where hands and wind polished it."""
    g = Graph(name)
    edge = g.step(g.node("NewGeometry").outputs["Pointiness"], 0.49, 0.58)
    patina = g.step(g.noise(5.0, 6, 0.66), 0.42, 0.66)
    base = g.mix(patina, srgb("#8a6236"), srgb("#3c3a2c"))
    base = g.mix(g.math("MULTIPLY", edge, 0.8), base, srgb("#d8a35c"))
    return g.principled(Base_Color=base, Metallic=1.0, Roughness=g.math("MULTIPLY_ADD", patina, 0.28, 0.27), Normal=g.bump(g.noise(26.0, 4, 0.6), 0.20, 0.02))


def glow(name, strength=1.0):
    """Light source that can be switched; plain white, colours are given at run time."""
    g = Graph(name)
    n = g.node("Emission", Color=(1, 1, 1), Strength=strength)
    g.nt.links.new(n.outputs[0], g.out.inputs[0])
    return g.mat, n.inputs["Strength"]


def seam():
    """Magma under the pillars: glows in fields along the falls and near the sea."""
    g = Graph("seam")
    field = g.node("Attribute", {"attribute_name": "glow"}).outputs["Fac"]
    n = g.math("MULTIPLY", field, g.math("MULTIPLY_ADD", g.noise(2.2, 4, 0.6), 1.6, 0.1))
    e = g.node("Emission", Color=(1, 1, 1), Strength=n)
    g.nt.links.new(e.outputs[0], g.out.inputs[0])
    return g.mat


def mesh(name, v, quads, material, layer, triangles=None, at=(0, 0, 0), scale=1.0, turn=0.0, attribute=None):
    me = bpy.data.meshes.new(name)
    v = np.asarray(v, dtype=np.float32)
    three = np.empty((0, 3), int) if triangles is None else triangles
    loops = np.concatenate([quads.reshape(-1), three.reshape(-1)]).astype(np.int32)
    starts = np.concatenate([np.arange(len(quads)) * 4, len(quads) * 4 + np.arange(len(three)) * 3]).astype(np.int32)
    me.vertices.add(len(v))
    me.vertices.foreach_set("co", v.reshape(-1))
    me.loops.add(len(loops))
    me.loops.foreach_set("vertex_index", loops)
    me.polygons.add(len(starts))
    me.polygons.foreach_set("loop_start", starts)
    me.update(calc_edges=True)
    me.polygons.foreach_set("use_smooth", np.ones(len(starts), dtype=bool))
    if attribute is not None:
        me.attributes.new("glow", "FLOAT", "POINT").data.foreach_set("value", np.asarray(attribute, dtype=np.float32))
    me.materials.append(material)
    me.validate()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.location, o.scale, o.rotation_euler = at, (scale,) * 3, (0, 0, turn)
    o["layer"] = layer
    return o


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


def way(azimuth, elevation):
    """Direction towards a light: degrees to the right of the view, degrees above the sea."""
    a, e = math.radians(azimuth), math.radians(elevation)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


# Channels of light. Every one is a picture of its own; the page gives them colour and strength.
KEYS = {"low": (52, 9), "high": (46, 40)}


class Lights:
    """All light sources of the coast; use(name) leaves exactly one of them on."""

    def __init__(self, scene, sources):
        self.scene, self.sources = scene, sources            # name -> list of objects that glow
        self.lamps = {}
        for name, (azimuth, elevation) in KEYS.items():
            lamp = bpy.data.lights.new(name, "SUN")
            lamp.energy, lamp.angle = 3.0, math.radians(5.0)
            o = bpy.data.objects.new(name, lamp)
            o.rotation_euler = way(azimuth, elevation).to_track_quat("Z", "Y").to_euler()
            scene.collection.objects.link(o)
            self.lamps[name] = o
        w = bpy.data.worlds.new("sky")
        scene.world = w
        w.use_nodes = True
        nt = w.node_tree
        nt.nodes.clear()
        new, link = nt.nodes.new, nt.links.new
        sep = new("ShaderNodeSeparateXYZ")
        link(new("ShaderNodeTexCoord").outputs["Generated"], sep.inputs[0])
        self.ramps = {}
        for name, stops in {"zenith": [(0.0, 0.10), (0.12, 0.26), (0.5, 0.8), (1.0, 1.0)], "horizon": [(0.0, 1.0), (0.09, 0.85), (0.24, 0.22), (0.5, 0.03)]}.items():
            r = new("ShaderNodeValToRGB")
            link(sep.outputs[2], r.inputs[0])
            while len(r.color_ramp.elements) < 4:
                r.color_ramp.elements.new(0.5)
            for e, (at, k) in zip(r.color_ramp.elements, stops):
                e.position, e.color = at, (k, k, k, 1)
            self.ramps[name] = r
        above = new("ShaderNodeMath")
        above.operation = "GREATER_THAN"
        link(sep.outputs[2], above.inputs[0])
        self.world = new("ShaderNodeBackground")
        cut = new("ShaderNodeMixRGB")
        cut.blend_type = "MULTIPLY"
        cut.inputs[0].default_value = 1.0
        link(above.outputs[0], cut.inputs[2])
        self.cut = cut
        link(cut.outputs[0], self.world.inputs[0])
        link(self.world.outputs[0], new("ShaderNodeOutputWorld").inputs[0])
        self.nt = nt

    def use(self, *names):
        for key, lamp in self.lamps.items():
            lamp.hide_render = key not in names
        sky = [n for n in names if n in self.ramps]
        self.world.inputs[1].default_value = 1.0 if sky else 0.0
        if sky:
            self.nt.links.new(self.ramps[sky[0]].outputs[0], self.cut.inputs[1])
        for name, objects in self.sources.items():
            for o in objects:
                o.hide_render = name not in names
