"""Procedural materials of the biscuit train: node paint plus numpy-drawn press stamps.

Each material keeps its sockets (colour, roughness, metal, shaded surface) so that build_train.py can
route one of them to the output for every bake pass.
"""
import math

import bpy
import numpy as np

N = 512


# ---------------------------------------------------------------------- press stamps
def ss(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


class Stamp:
    """Height (0.5 is the flat face), toast mask and stripe mask on a face of the given aspect."""

    def __init__(self, aspect=1.0):
        self.aspect = aspect
        v, u = np.mgrid[0:N, 0:N] / (N - 1)
        self.u, self.v = u, v
        self.x = (u - 0.5) * aspect      # face units: height of the face is 1
        self.y = v - 0.5
        self.h = np.full((N, N), 0.5)
        self.toast = np.zeros((N, N))
        self.stripe = np.zeros((N, N))

    def press(self, mask, depth, toast=0.0):
        self.h += mask * depth
        self.toast = np.maximum(self.toast, mask * toast)

    def dot(self, x, y, r, depth, toast=0.0, soft=0.35):
        d = np.hypot(self.x - x, self.y - y) / r
        self.press(ss(1 + soft, 1 - soft, d), depth, toast)

    def box_distance(self, hx, hy, r):
        qx = np.abs(self.x) - (hx - r)
        qy = np.abs(self.y) - (hy - r)
        return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r

    def line(self, distance, width, depth, toast=0.0):
        self.press(ss(width * 1.5, width * 0.5, np.abs(distance)), depth, toast)

    def image(self, name):
        img = bpy.data.images.new(name, N, N, alpha=True, float_buffer=True)
        img.colorspace_settings.name = "Non-Color"
        data = np.stack((np.clip(self.h, 0, 1), self.toast, self.stripe, np.ones((N, N))), -1)
        img.pixels.foreach_set(data.astype(np.float32).ravel())
        img.pack()
        return img


def cracker(aspect, holes=(4, 2)):
    s = Stamp(aspect)
    hx, hy = aspect / 2 - 0.10, 0.5 - 0.11
    frame = s.box_distance(hx, hy, 0.09)
    s.line(frame, 0.030, 0.34)
    s.line(frame + 0.030, 0.014, 0.0, 0.45)
    s.line(frame + 0.085, 0.014, -0.34, 0.85)
    # scalloped dots outside the frame
    nx, ny = max(3, int(round(2 * hx / 0.125))), max(3, int(round(2 * hy / 0.125)))
    for i in range(nx + 1):
        x = -hx + 2 * hx * i / nx
        for y in (-0.5 + 0.045, 0.5 - 0.045):
            s.dot(x, y, 0.026, -0.30, 0.55)
    for j in range(1, ny):
        y = -hy + 2 * hy * j / ny
        for x in (-aspect / 2 + 0.045, aspect / 2 - 0.045):
            s.dot(x, y, 0.026, -0.30, 0.55)
    for i in range(holes[0]):
        x = (i - (holes[0] - 1) / 2) * (2 * hx - 0.30) / max(holes[0] - 1, 1)
        for j in range(holes[1]):
            y = (j - (holes[1] - 1) / 2) * 0.34
            s.dot(x, y, 0.040, -0.45, 1.0, 0.45)
            s.line(np.hypot(s.x - x, s.y - y) - 0.070, 0.012, 0.16, 0.25)
    # embossed oval with a heart in the middle
    s.line((np.hypot(s.x / 0.23, s.y / 0.095) - 1) * 0.095, 0.016, 0.30, 0.45)
    for dx in (-0.022, 0.022):
        s.dot(dx, 0.012, 0.030, 0.24)
    s.press(ss(0.008, -0.008, np.maximum(np.abs(s.x) * 0.95 + (-s.y) - 0.040, s.y - 0.012)), 0.24)
    return s


def face_plate():
    s = Stamp(1.0)
    r = np.hypot(s.x, s.y)
    a = np.arctan2(s.y, s.x)
    s.line(r - 0.455, 0.018, 0.30, 0.3)
    s.line(r - 0.385, 0.012, -0.34, 0.9)
    for k in range(20):
        t = 2 * math.pi * k / 20
        s.dot(math.cos(t) * 0.424, math.sin(t) * 0.424, 0.022, -0.40, 0.9)
    for k in range(8):
        t = 2 * math.pi * (k + 0.5) / 8
        x, y = math.cos(t) * 0.222, math.sin(t) * 0.222
        s.dot(x, y, 0.040, -0.45, 1.0, 0.4)
        s.line(np.hypot(s.x - x, s.y - y) - 0.063, 0.011, 0.20, 0.3)
    s.line(r - (0.130 + 0.022 * np.abs(np.cos(a * 4))), 0.012, 0.28, 0.55)
    return s


def wafer_grid(aspect, rows=4):
    s = Stamp(aspect)
    cell = 1.0 / rows
    cols = max(1, int(round(aspect / cell)))
    cw = aspect / cols
    fx = np.abs(((s.x + aspect / 2) / cw) % 1 - 0.5) * cw
    fy = np.abs(((s.y + 0.5) / cell) % 1 - 0.5) * cell
    pocket = np.minimum(ss(cw * 0.42, cw * 0.28, fx), ss(cell * 0.42, cell * 0.28, fy))
    s.press(pocket, -0.42, 0.55)
    s.h += 0.14
    return s


def choc_square():
    s = Stamp(1.0)
    d = s.box_distance(0.36, 0.36, 0.08)
    s.press(ss(0.03, -0.05, d), 0.35)
    s.line(d + 0.11, 0.016, -0.28)
    for dx in (-0.055, 0.055):
        s.dot(dx, 0.03, 0.078, 0.14)
    return s


def swirl():
    s = Stamp(1.0)
    r = np.hypot(s.x, s.y)
    a = np.arctan2(s.y, s.x)
    wave = np.sin(a * 6 + r * 17.0)
    s.stripe = ss(-0.16, 0.16, wave)
    s.h += 0.05 * wave
    return s


def stamps():
    return {
        "face": face_plate().image("stamp_face"),
        "cracker": cracker(1.55, (4, 2)).image("stamp_cracker"),
        "van": cracker(2.6, (6, 2)).image("stamp_van"),
        "bar": cracker(5.0, (9, 1)).image("stamp_bar"),
        "wafer": wafer_grid(1.9, 4).image("stamp_wafer"),
        "choc": choc_square().image("stamp_choc"),
        "swirl": swirl().image("stamp_swirl"),
    }


# ---------------------------------------------------------------------- node paint
def linear(hex_colour):
    out = []
    for i in (0, 2, 4):
        c = int(hex_colour[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


class Paint:
    def __init__(self, name):
        self.mat = bpy.data.materials.new("paint_" + name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.nt.nodes.clear()
        self.coord = self.node("ShaderNodeTexCoord").outputs["Object"]
        self.height = []

    def node(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, value in props.items():
            setattr(n, k, value)
        return n

    def link(self, value, socket):
        if isinstance(value, (int, float, tuple)):
            socket.default_value = value
        else:
            self.nt.links.new(value, socket)

    def math(self, op, a, b=None, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.link(a, n.inputs[0])
        if b is not None:
            self.link(b, n.inputs[1])
        return n.outputs[0]

    def add(self, *terms):
        out = terms[0]
        for t in terms[1:]:
            out = self.math("ADD", out, t)
        return out

    def mul(self, a, b):
        return self.math("MULTIPLY", a, b)

    def band(self, value, lo, hi):
        """Smooth 0..1 ramp between lo and hi."""
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.link(value, n.inputs["Value"])
        n.inputs["From Min"].default_value = lo
        n.inputs["From Max"].default_value = hi
        return n.outputs["Result"]

    def noise(self, scale, detail=2.0, rough=0.55):
        n = self.node("ShaderNodeTexNoise")
        self.link(self.coord, n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        return n.outputs["Fac"]

    def cells(self, scale):
        n = self.node("ShaderNodeTexVoronoi")
        self.link(self.coord, n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale
        return n.outputs["Distance"]

    def grains(self, scale, amount):
        """Sparse bright sugar grains."""
        return self.band(self.cells(scale), amount, amount * 0.45)

    def mix(self, a, b, fac):
        n = self.node("ShaderNodeMix", data_type="RGBA")
        self.link(fac, n.inputs["Factor"])
        self.link(a, n.inputs["A"])
        self.link(b, n.inputs["B"])
        return n.outputs["Result"]

    def stamp(self, image):
        uv = self.node("ShaderNodeUVMap", uv_map="stamp")
        tex = self.node("ShaderNodeTexImage", image=image, extension="EXTEND", interpolation="Cubic")
        self.link(uv.outputs["UV"], tex.inputs["Vector"])
        sep = self.node("ShaderNodeSeparateColor")
        self.link(tex.outputs["Color"], sep.inputs["Color"])
        return sep.outputs["Red"], sep.outputs["Green"], sep.outputs["Blue"]

    def uv(self):
        n = self.node("ShaderNodeUVMap", uv_map="stamp")
        sep = self.node("ShaderNodeSeparateXYZ")
        self.link(n.outputs["UV"], sep.inputs[0])
        return sep.outputs["X"], sep.outputs["Y"]

    def attribute(self, name):
        return self.node("ShaderNodeAttribute", attribute_name=name).outputs["Fac"]

    def bump(self, height, depth):
        """Queue a height field; `depth` is its size in model units."""
        self.height.append((height, depth))

    def finish(self, colour, rough, metal=0.0):
        bsdf = self.node("ShaderNodeBsdfPrincipled")
        self.link(colour, bsdf.inputs["Base Color"])
        self.link(rough, bsdf.inputs["Roughness"])
        bsdf.inputs["Metallic"].default_value = 0.0
        normal = None
        for height, depth in self.height:
            b = self.node("ShaderNodeBump")
            b.inputs["Strength"].default_value = 1.0
            b.inputs["Distance"].default_value = depth
            self.link(height, b.inputs["Height"])
            if normal is not None:
                self.link(normal, b.inputs["Normal"])
            normal = b.outputs["Normal"]
        if normal is not None:
            self.link(normal, bsdf.inputs["Normal"])
        flat_colour = self.node("ShaderNodeEmission")
        self.link(colour, flat_colour.inputs["Color"])
        pack = self.node("ShaderNodeCombineColor")
        pack.inputs["Red"].default_value = 0.0
        self.link(rough, pack.inputs["Green"])
        pack.inputs["Blue"].default_value = metal
        rm = self.node("ShaderNodeEmission")
        self.link(pack.outputs["Color"], rm.inputs["Color"])
        out = self.node("ShaderNodeOutputMaterial")
        target = self.node("ShaderNodeTexImage")
        return {"mat": self.mat, "out": out, "target": target, "surface": bsdf.outputs["BSDF"],
                "colour": flat_colour.outputs[0], "rm": rm.outputs[0]}


def biscuit(name, stamp=None, base="e6a44c", light="f5c679", dark="7c390c"):
    p = Paint(name)
    mottled = p.band(p.noise(13, 2), 0.28, 0.74)
    colour = p.mix(linear(base), linear(light), mottled)
    toast = p.attribute("brown")
    spots = p.band(p.noise(34, 3), 0.50, 0.74)
    pores = p.band(p.cells(150), 0.34, 0.06)
    if stamp is not None:
        height, pressed, _ = p.stamp(stamp)
        toast = p.math("MAXIMUM", toast, pressed)
        p.bump(height, 0.024)
    bake = p.math("ADD", p.mul(toast, p.add(0.78, p.mul(spots, 0.45))), p.mul(spots, 0.06), clamp=True)
    colour = p.mix(colour, linear("bd6a18"), p.band(bake, 0.02, 0.50))
    colour = p.mix(colour, linear(dark), p.band(bake, 0.45, 1.0))
    colour = p.mix(colour, linear("a4601f"), p.mul(pores, 0.55))
    colour = p.mix(colour, linear("ffe9b8"), p.mul(p.band(p.noise(120, 1), 0.60, 0.74), 0.5))
    sugar = p.grains(210, 0.20)
    colour = p.mix(colour, linear("fff6e0"), p.mul(sugar, 0.85))
    p.bump(p.noise(70, 3), 0.0036)
    p.bump(p.math("SUBTRACT", p.mul(sugar, 0.8), pores), 0.0030)
    return p.finish(colour, p.math("SUBTRACT", 0.66, p.mul(sugar, 0.42)))


def wafer(name, stamp=None):
    p = Paint(name)
    colour = p.mix(linear("e6a547"), linear("f8cb72"), p.band(p.noise(22, 3), 0.35, 0.68))
    toast = p.mul(p.attribute("brown"), 0.85)
    if stamp is not None:
        height, pressed, _ = p.stamp(stamp)
        toast = p.math("MAXIMUM", toast, pressed)
        p.bump(height, 0.017)
    colour = p.mix(colour, linear("b9681c"), p.band(toast, 0.02, 0.6))
    colour = p.mix(colour, linear("8d4712"), p.band(toast, 0.6, 1.0))
    fibres = p.band(p.cells(120), 0.30, 0.05)
    colour = p.mix(colour, linear("c98430"), p.mul(fibres, 0.55))
    p.bump(p.noise(95, 3), 0.0035)
    p.bump(p.math("SUBTRACT", 1.0, fibres), 0.0018)
    return p.finish(colour, 0.58)


def glaze(name, a, b, rough, swirl_scale=14.0, bump=0.0022, gloss_noise=0.05):
    """Chocolate, caramel and hard candy."""
    p = Paint(name)
    flow = p.noise(swirl_scale, 2)
    colour = p.mix(linear(a), linear(b), p.band(flow, 0.36, 0.66))
    p.bump(flow, bump)
    p.bump(p.noise(70, 2), 0.0006)
    return p.finish(colour, p.add(rough, p.mul(p.band(p.noise(30), 0.4, 0.7), gloss_noise)))


def icing(name, base="fff1ea", tint="ffd9e2", grain=1.0):
    p = Paint(name)
    colour = p.mix(linear(base), linear(tint), p.band(p.noise(11, 2), 0.40, 0.68))
    sugar = p.grains(190, 0.24)
    colour = p.mix(colour, linear("ffffff"), p.mul(sugar, grain))
    p.bump(p.noise(38, 3), 0.0032)
    p.bump(sugar, 0.0022 * grain)
    return p.finish(colour, p.math("SUBTRACT", 0.40, p.mul(sugar, 0.25)))


def gum(name, base, deep):
    """Jelly sweet rolled in sugar."""
    p = Paint(name)
    colour = p.mix(linear(deep), linear(base), p.band(p.noise(20, 2), 0.32, 0.66))
    sugar = p.grains(165, 0.36)
    fine = p.grains(330, 0.34)
    crust = p.math("MAXIMUM", sugar, p.mul(fine, 0.8))
    colour = p.mix(colour, linear("fff4ee"), p.mul(crust, 0.66))
    p.bump(crust, 0.0042)
    return p.finish(colour, p.add(0.30, p.mul(crust, 0.18)))


def striped(name, stamp):
    p = Paint(name)
    height, _, stripe = p.stamp(stamp)
    colour = p.mix(linear("d5102c"), linear("fff3ee"), stripe)
    p.bump(height, 0.010)
    p.bump(p.noise(55, 2), 0.0008)
    return p.finish(colour, 0.16)


def stick(name):
    """Candy cane stripes winding around a sweep."""
    p = Paint(name)
    length, around = p.uv()
    phase = p.math("FRACT", p.add(p.mul(length, 17.0), p.mul(around, 2.0)))
    wide = p.math("SUBTRACT", p.band(phase, 0.06, 0.12), p.band(phase, 0.50, 0.56))
    thin = p.math("SUBTRACT", p.band(phase, 0.66, 0.70), p.band(phase, 0.76, 0.80))
    colour = p.mix(linear("fff2ec"), linear("d8132f"), p.math("MAXIMUM", wide, thin, clamp=True))
    p.bump(p.noise(60, 2), 0.0008)
    return p.finish(colour, 0.20)


def build():
    st = stamps()
    paints = {
        "biscuit": biscuit("biscuit"),
        "stamp_face": biscuit("stamp_face", st["face"], "e9a94f", "f8cd80"),
        "stamp_cracker": biscuit("stamp_cracker", st["cracker"]),
        "stamp_van": biscuit("stamp_van", st["van"], "e8a552", "f6c87c"),
        "stamp_bar": biscuit("stamp_bar", st["bar"]),
        "wafer": wafer("wafer", st["wafer"]),
        "wafer_edge": wafer("wafer_edge"),
        "choc": glaze("choc", "4a1f0c", "6e3214", 0.20),
        "stamp_choc": None,
        "caramel": glaze("caramel", "c25f0a", "f0a030", 0.14, 22.0),
        "red": glaze("red", "b8061f", "ea1c36", 0.09, 12.0, 0.0008),
        "gold": None,
        "lens": glaze("lens", "ffd23a", "fff3a8", 0.06, 40.0, 0.0006),
        "icing": icing("icing"),
        "cream": icing("cream", "fff8ee", "ffeedd", 0.55),
        "marsh_pink": icing("marsh_pink", "ffb9cc", "ff9fba", 0.8),
        "swirl": striped("swirl", st["swirl"]),
        "stick": stick("stick"),
        "gum_red": gum("gum_red", "ee2038", "b4041c"),
        "gum_pink": gum("gum_pink", "ff6c9c", "e8356e"),
        "gum_yellow": gum("gum_yellow", "ffcc22", "f29a00"),
        "gum_green": gum("gum_green", "8ed62a", "4ea608"),
        "gum_orange": gum("gum_orange", "ff8a14", "ec5800"),
        "s_red": glaze("s_red", "d8102a", "f0283c", 0.25),
        "s_yellow": glaze("s_yellow", "ffc414", "ffd948", 0.25),
        "s_green": glaze("s_green", "55b51c", "7fd238", 0.3),
        "s_blue": glaze("s_blue", "24a4e8", "5cc6ff", 0.25),
    }
    p = Paint("stamp_choc")
    height, _, _ = p.stamp(st["choc"])
    p.bump(height, 0.012)
    p.bump(p.noise(60, 2), 0.0008)
    paints["stamp_choc"] = p.finish(p.mix(linear("4a1f0c"), linear("7a3a18"), p.band(height, 0.45, 0.85)), 0.20)
    # golden foil sweet
    p = Paint("gold")
    flow = p.noise(30, 2)
    p.bump(flow, 0.0018)
    paints["gold"] = p.finish(p.mix(linear("e89a14"), linear("ffd45a"), p.band(flow, 0.35, 0.65)), 0.22, metal=0.75)
    return paints
