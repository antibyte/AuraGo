"""Control parts of the Retro CRT chat theme, seen straight from the front with the light of the housing.

Run:
  blender -b --factory-startup -P build_parts.py -- --out DIR [--only key,knob] [--samples N] [--scale PX]

One CSS pixel is 0.01 Blender units. Every part is written with a transparent background and its contact shadow;
pack_parts.py joins the frames and writes the shipped pictures.
"""
import argparse
import math
import os
import sys

sys.dont_write_bytecode = True

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

U = 0.01
HERE = os.path.dirname(os.path.abspath(__file__))
FONTS = os.path.normpath(os.path.join(HERE, "..", "..", "ui", "fonts"))


def args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--only", default="")
    ap.add_argument("--samples", type=int, default=160)
    ap.add_argument("--scale", type=float, default=2)
    return ap.parse_args(sys.argv[sys.argv.index("--") + 1:])


# ── Materials ────────────────────────────────────────────────────────────────
def srgb(code):
    values = [int(code[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values] + [1]


def material(name, colour, rough=0.5, metal=0.0, coat=0.0, glow=0.0, grain=0.0, size=60.0, clear=0.0, brushed=None):
    """grain: height of the moulded texture; brushed: 'x' for a straight, 'round' for a turned brushing."""
    known = bpy.data.materials.get(name)
    if known:
        return known
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    shader = tree.nodes["Principled BSDF"]
    shader.inputs["Base Color"].default_value = srgb(colour)
    shader.inputs["Roughness"].default_value = rough
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Coat Weight"].default_value = coat
    shader.inputs["Coat Roughness"].default_value = 0.12
    shader.inputs["Transmission Weight"].default_value = clear
    if glow:
        shader.inputs["Emission Color"].default_value = srgb(colour)
        shader.inputs["Emission Strength"].default_value = glow
    if grain or brushed:
        place = tree.nodes.new("ShaderNodeTexCoord")
        noise = tree.nodes.new("ShaderNodeTexNoise")
        bump = tree.nodes.new("ShaderNodeBump")
        noise.inputs["Detail"].default_value = 3
        source = place.outputs["Object"]
        if brushed == "x":
            stretch = tree.nodes.new("ShaderNodeMapping")
            stretch.inputs["Scale"].default_value = (0.6, 60, 1)
            tree.links.new(source, stretch.inputs["Vector"])
            source = stretch.outputs["Vector"]
        if brushed == "round":
            split = tree.nodes.new("ShaderNodeVectorMath")
            split.operation = "LENGTH"
            tree.links.new(source, split.inputs[0])
            noise.noise_dimensions = "1D"
            tree.links.new(split.outputs["Value"], noise.inputs["W"])
            size = 170
        else:
            tree.links.new(source, noise.inputs["Vector"])
        noise.inputs["Scale"].default_value = size
        bump.inputs["Strength"].default_value = 1
        bump.inputs["Distance"].default_value = grain or 0.0006
        tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
        tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


def plastic():
    return material("housing", "#3d342c", 0.62, grain=0.0022, size=95)


def black():
    return material("black", "#151311", 0.38, grain=0.0012, size=120)


def satin():
    return material("satin", "#181614", 0.33, coat=0.45, grain=0.0009, size=140)


def void():
    mat = material("void", "#020202", 1.0)
    mat.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0
    return mat


def turned():
    """Aluminium turned on a lathe: its fine rings stretch every light into the two bright wedges of a real knob."""
    fresh = "turned" not in bpy.data.materials
    mat = material("turned", "#e4ded4", 0.36, metal=1, brushed="round", grain=0.0004)
    if fresh:
        tree = mat.node_tree
        tangent = tree.nodes.new("ShaderNodeTangent")
        tangent.direction_type = "RADIAL"
        tangent.axis = "Z"
        shader = tree.nodes["Principled BSDF"]
        shader.inputs["Anisotropic"].default_value = 0.92
        tree.links.new(tangent.outputs["Tangent"], shader.inputs["Tangent"])
    return mat


def steel():
    return material("steel", "#b9b4ac", 0.27, metal=1)


# ── Shapes ───────────────────────────────────────────────────────────────────
def outline(w, h, r, steps=14):
    r = min(r, w / 2 - 0.01, h / 2 - 0.01)
    points = []
    for cx, cy, start in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(steps + 1):
            a = math.radians(start + 90 * i / steps)
            points.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return points


def circle(radius, steps=128):
    return [(radius * math.cos(math.tau * i / steps), radius * math.sin(math.tau * i / steps)) for i in range(steps)]


def finish(name, bm, mat, bevel, at, segments=5):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = (at[0] * U, at[1] * U, 0)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("bevel", "BEVEL")
        mod.width = bevel * U
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
        mod.harden_normals = True
    for face in obj.data.polygons:
        face.use_smooth = True
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(35))
    except AttributeError:
        pass
    return obj


def slab(name, shape, low, high, mat, bevel=0.0, at=(0, 0), top=1.0):
    """A closed block with the given outline between two heights; top < 1 lets the walls lean inwards."""
    bm = bmesh.new()
    a = [bm.verts.new((x * U, y * U, low * U)) for x, y in shape]
    b = [bm.verts.new((x * top * U, y * top * U, high * U)) for x, y in shape]
    n = len(shape)
    bm.faces.new(b)
    bm.faces.new(a[::-1])
    for i in range(n):
        bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    return finish(name, bm, mat, bevel, at)


def ring(name, outer, inner, low, high, mat, bevel=0.0, at=(0, 0), offset=(0, 0)):
    """A plate with a hole; both outlines must have the same number of points."""
    bm = bmesh.new()
    loops = [[bm.verts.new((x * U, y * U, z * U)) for x, y in shape] for shape, z in
             ((outer, low), (outer, high), ([(x + offset[0], y + offset[1]) for x, y in inner], high), ([(x + offset[0], y + offset[1]) for x, y in inner], low))]
    n = len(outer)
    for k in range(4):
        a, b = loops[k], loops[(k + 1) % 4]
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    return finish(name, bm, mat, bevel, at)


def text(value, size, at, height, mat, turn=0.0, font="BarlowCondensed-SemiBold.ttf", spacing=1.0, deep=0.0):
    curve = bpy.data.curves.new("text", "FONT")
    curve.body = value
    curve.size = size * U * 1.36
    curve.align_x = "CENTER"
    curve.align_y = "CENTER"
    curve.space_character = spacing
    curve.extrude = deep * U
    curve.font = bpy.data.fonts.load(os.path.join(FONTS, font), check_existing=True)
    obj = bpy.data.objects.new("text", curve)
    bpy.context.collection.objects.link(obj)
    obj.location = (at[0] * U, at[1] * U, height * U)
    obj.rotation_euler[2] = math.radians(turn)
    curve.materials.append(mat)
    return obj


# ── Stage ────────────────────────────────────────────────────────────────────
def gpu(scene):
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "ONEAPI", "CUDA", "HIP"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = "GPU"
            return kind
    return "CPU"


def lamp(name, at, size, power, colour, aim=(0, 0, 0)):
    light = bpy.data.lights.new(name, "AREA")
    light.shape = "RECTANGLE"
    light.size, light.size_y = size
    light.energy = power
    light.color = srgb(colour)[:3]
    obj = bpy.data.objects.new(name, light)
    bpy.context.collection.objects.link(obj)
    obj.location = at
    obj.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    return obj


def stage(width, height, scale, samples, hole=None):
    """Empty scene with camera, light and the plastic around the part, which only catches its shadow."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    kind = gpu(scene)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.render.film_transparent = True
    scene.render.resolution_x = round(width * scale)
    scene.render.resolution_y = round(height * scale)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    scene.view_settings.view_transform = "Standard"
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = max(width, height) * U
    camera.location = (0, 0, 20)
    camera.data.clip_end = 60
    scene.camera = camera
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    # A dark room with one bright window side, so that metal has something to show.
    tree = world.node_tree
    place = tree.nodes.new("ShaderNodeTexCoord")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    dot = tree.nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = Vector((-0.62, 0.70, 0.35)).normalized()
    tree.links.new(place.outputs["Generated"], dot.inputs[0])
    tree.links.new(dot.outputs["Value"], ramp.inputs["Fac"])
    ramp.color_ramp.elements[0].color = (0.012, 0.012, 0.014, 1)
    ramp.color_ramp.elements[1].color = (0.95, 0.82, 0.66, 1)
    ramp.color_ramp.elements[0].position = 0.05
    ramp.color_ramp.elements[1].position = 0.95
    middle = ramp.color_ramp.elements.new(0.6)
    middle.color = (0.10, 0.09, 0.085, 1)
    tree.links.new(ramp.outputs["Color"], tree.nodes["Background"].inputs["Color"])
    tree.nodes["Background"].inputs["Strength"].default_value = 0.8
    lamp("key", (-5, 7, 10.5), (3.4, 2.4), 2100, "#ffe6c8")
    lamp("fill", (7, -4, 6), (5, 5), 170, "#c4d4ff")
    # A low strip of evening light draws the bright upper edges.
    lamp("rim", (-3, 9, 2.2), (6, 0.8), 260, "#ffd3a0")
    big = outline(900, 900, 10)
    if hole:
        catcher = ring("catcher", big, hole, -0.2, 0, plastic())
    else:
        catcher = slab("catcher", big, -1, 0, plastic())
    catcher.is_shadow_catcher = True
    return kind


def shoot(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


# ── Parts ────────────────────────────────────────────────────────────────────
def key(size, down):
    face, gap = size, size + 5
    ring("collar", outline(gap + 5, gap + 5, 12.5), outline(gap, gap, 11), -14, 1.4, black(), 0.9)
    slab("floor", outline(gap + 1, gap + 1, 11), -14.5, -13.5, void())
    top = 3.4 if down else 10.5
    slab("cap", outline(face, face, 9.5), top - 20, top, satin(), 2.6, top=0.94)
    # A shallow dish in the face catches the light like a moulded key.
    face_in = face * 0.94 - 13
    ring("edge", outline(face_in + 3, face_in + 3, 7.5), outline(face_in, face_in, 6.5), top - 1, top + 0.45, satin(), 0.42)


def knob(turn):
    slab("skirt", circle(43), 0, 4, black(), 1.4)
    # The knurl: a fine toothed wall around the metal body.
    teeth, points = 72, []
    for i in range(teeth * 6):
        a = math.tau * i / (teeth * 6)
        wave = 0.5 + 0.5 * math.cos(a * teeth)
        r = 35.4 + 1.5 * wave ** 0.7
        points.append((r * math.cos(a), r * math.sin(a)))
    body = slab("body", points, 3, 22, material("knurl", "#b5afa6", 0.30, metal=1), 0.0, top=0.965)
    rim = slab("rim", circle(33.2), 21, 26, turned(), 2.2)
    ring("groove", circle(28.6), circle(27.4), 25, 26.6, material("groove", "#4a4641", 0.35, metal=1), 0.3)
    slab("dish", circle(27.2), 25, 26.3, turned(), 0.3)
    bed = slab("bed", outline(6.4, 17, 3), 25.2, 26.7, void(), 0.2)
    mark = slab("mark", outline(3.2, 13.6, 1.5), 25.6, 27, material("mark", "#fff6e6", 0.6, glow=0.55), 0.3)
    for obj in (bed, mark):
        for v in obj.data.vertices:
            v.co.y += 23 * U
    for obj in (body, rim, bed, mark):
        obj.rotation_euler[2] = math.radians(-turn)


def button_round(down):
    ring("nut", circle(17), circle(12.4), 0, 3.2, steel(), 0.9)
    slab("floor", circle(12.6), -1, 0.4, void())
    top = 3.4 if down else 7.6
    slab("cap", circle(11.4), 0.2, top, material("red", "#7c1c14", 0.36, coat=0.4), 1.8, top=0.95)


def paper():
    """The scale is lit by a small bulb below the pivot, so it is brightest there and falls off to the corners."""
    mat = material("face", "#c9a877", 0.9)
    tree = mat.node_tree
    place = tree.nodes.new("ShaderNodeTexCoord")
    shift = tree.nodes.new("ShaderNodeVectorMath")
    shift.inputs[1].default_value = (0, 0.34, 0.12)
    far = tree.nodes.new("ShaderNodeVectorMath")
    far.operation = "LENGTH"
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (1.0, 0.70, 0.36, 1)
    ramp.color_ramp.elements[1].color = (0.24, 0.10, 0.028, 1)
    ramp.color_ramp.elements[0].position = 0.18
    ramp.color_ramp.elements[1].position = 1.22
    tree.links.new(place.outputs["Object"], shift.inputs[0])
    tree.links.new(shift.outputs["Vector"], far.inputs[0])
    tree.links.new(far.outputs["Value"], ramp.inputs["Fac"])
    shader = tree.nodes["Principled BSDF"]
    tree.links.new(ramp.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 0.56
    return mat


def meter():
    ink, red = material("ink", "#241a12", 0.8), material("redink", "#a8281a", 0.8)
    ring("frame", outline(200, 132, 14), outline(180, 112, 8), -16, 4.5, black(), 2.2)
    slab("face", outline(182, 114, 8), -13, -12, paper())
    x0, y0 = 0, 70 - 112
    at = lambda r, a: (x0 + r * math.sin(a), y0 + r * math.cos(a))

    def arc(name, r0, r1, a0, a1, mat):
        steps = 64
        angles = [math.radians(a0 + (a1 - a0) * i / steps) for i in range(steps + 1)]
        shape = [at(r1, a) for a in angles] + [at(r0, a) for a in reversed(angles)]
        slab(name, shape, -12.2, -11.8, mat)
    arc("line", 71, 72.2, -48, 48, ink)
    arc("hot", 72.4, 77, 48 * 0.6, 48, red)
    for i in range(51):
        value, a = i * 2, -48 + 96 * i / 50
        big, mid = value % 20 == 0, value % 10 == 0
        arc("tick", 72, 82 if big else 78.5 if mid else 76, a - (0.62 if big else 0.42), a + (0.62 if big else 0.42), red if value >= 80 else ink)
        if big:
            text(str(value), 12.5, at(90.5, math.radians(a)), -11.6, red if value >= 80 else ink, -a, "BarlowCondensed-SemiBold.ttf")
    text("CPU %", 11, (0, 5), -11.6, ink, 0, "BarlowCondensed-SemiBold.ttf")


def meter_glass():
    """Only the lower cover with the pivot; the reflection of the glass is painted in pack_parts.py."""
    slab("cover", outline(180, 27, 5), -10, 1.5, black(), 1.6, at=(0, 70 - 113.5))
    slab("hub", circle(9), 0, 4, satin(), 1.6, at=(0, 70 - 112))
    slab("slot", outline(11, 1.8, 0.4), 3.6, 4.3, void(), 0, at=(0, 70 - 112)).rotation_euler[2] = 0.5


def well():
    ring("frame", outline(204, 92, 10), outline(192, 80, 6), -16, 2.6, black(), 1.6)
    slab("floor", outline(194, 82, 7), -13, -12, material("smoke", "#0a0b0a", 0.22, coat=0.3))


def drive(loaded):
    ring("plate", outline(202, 68, 6), outline(156, 8.4, 2), -20, 5, material("driveplate", "#292018", 0.5, grain=0.0018, size=110), 1.5, offset=(-8, 10))
    slab("deep", outline(170, 24, 2), -24, -20, void(), at=(-8, 10))
    ring("mouth", outline(168, 20, 4), outline(156, 8.4, 2), 4.8, 6.4, black(), 0.7, at=(-8, 10))
    if loaded:
        slab("disk", outline(150, 4.6, 0.8), -18, 3.4, material("jacket", "#2b2a31", 0.45, coat=0.2), 0.5, at=(-8, 9.4))
        slab("label", outline(64, 4.9, 0.6), -18, 3.7, material("label", "#d8cdb4", 0.8), 0.3, at=(-34, 9.4))
    # The lever lies across the slot when a disk is in, and points outwards when the drive is open.
    slab("boss", circle(10), 5, 10, black(), 1.2, at=(-8, 24 if not loaded else 24))
    if loaded:
        slab("lever", outline(15, 38, 5), 9, 15, satin(), 2, at=(-8, 11))
    else:
        slab("lever", outline(46, 13, 5), 9, 17, satin(), 2, at=(8, 24))
    for i in range(5):
        slab("rib", outline(56, 1.5, 0.7), 4.6, 6, black(), 0.5, at=(-58, -12 - i * 3.6))
    ring("lens", circle(6.2), circle(3.6), 3, 6.6, steel(), 0.7, at=(183 - 104, 37 - 53))
    slab("lamp", circle(3.8), 2, 4.6, material("lens", "#2a0806", 0.2, coat=0.5), 1.0, at=(183 - 104, 37 - 53))


def vent():
    # Five slits, the packer keeps the middle one so that its neighbours light it correctly.
    for i in range(-2, 3):
        ring("lip", outline(193, 10, 4.9), outline(188, 6, 2.95), -1, 2.2, black(), 1.0, at=(0, i * 14))
        slab("dark", outline(190, 8, 3.8), 0, 0.2, void(), at=(0, i * 14))


def screw(turn):
    slab("head", circle(6.4), 0, 2.2, material("screw", "#6f6a63", 0.38, metal=1), 1.1)
    for a in (0, 90):
        slab("cross", outline(8.4, 1.7, 0.4), 1.9, 2.5, void()).rotation_euler[2] = math.radians(turn + a)


def badge():
    slab("plate", outline(142, 19, 3), 0, 2, material("alu", "#aca69c", 0.32, metal=1, brushed="x", grain=0.0010), 0.8)
    ring("line", outline(137, 14.4, 2), outline(135.4, 12.8, 1.6), 1.6, 2.25, material("dark", "#1a1715", 0.6), 0.1)
    text("AURAGO", 10.4, (0, -0.2), 2.3, material("dark", "#1a1715", 0.6), 0, "BarlowCondensed-SemiBold.ttf", 1.75, 0.1)


PARTS = {
    "key-0": (72, 72, lambda: key(56, False), outline(63, 63, 12)),
    "key-1": (72, 72, lambda: key(56, True), outline(63, 63, 12)),
    "key-small-0": (52, 52, lambda: key(40, False), outline(47, 47, 12)),
    "key-small-1": (52, 52, lambda: key(40, True), outline(47, 47, 12)),
    **{f"knob-{i}": (120, 120, (lambda turn: lambda: knob(turn))(-50 + 12.5 * i), None) for i in range(9)},
    "button-round-0": (44, 44, lambda: button_round(False), None),
    "button-round-1": (44, 44, lambda: button_round(True), None),
    "meter": (208, 140, meter, outline(196, 128, 13)),
    "meter-glass": (208, 140, meter_glass, outline(196, 128, 13)),
    "well": (208, 96, well, outline(200, 88, 9)),
    "drive-0": (208, 74, lambda: drive(False), outline(198, 64, 5)),
    "drive-1": (208, 74, lambda: drive(True), outline(198, 64, 5)),
    "vent": (208, 70, vent, None),
    "screw-0": (16, 16, lambda: screw(18), None),
    "screw-1": (16, 16, lambda: screw(62), None),
    "badge": (148, 24, badge, None),
}


def main():
    opt = args()
    os.makedirs(opt.out, exist_ok=True)
    wanted = [w for w in opt.only.split(",") if w]
    for name, (width, height, build, hole) in PARTS.items():
        if wanted and not any(name == w or name.startswith(w + "-") for w in wanted):
            continue
        kind = stage(width, height, opt.scale, opt.samples, hole)
        build()
        shoot(os.path.join(opt.out, name + ".png"))
        print("PART", name, kind, flush=True)


main()
