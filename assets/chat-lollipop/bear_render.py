"""Proof renders of the exported gummy bear: the GLB is read back and lit as candy jelly.

Run:
  blender -b --factory-startup -P bear_render.py -- --glb FILE --out DIR [--shots a,b] [--size PX] [--samples N]
"""
import argparse
import math
import os
import sys

sys.dont_write_bytecode = True

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

FACES = ["eyes_open", "eyes_happy", "eyes_sleep", "nose", "mouth_smile", "mouth_open", "mouth_oh"]
# (glow colour, deep colour) linear
FLAVOURS = {
    "red": ((0.90, 0.022, 0.060), (0.50, 0.002, 0.018)),
    "green": ((0.42, 0.90, 0.07), (0.17, 0.52, 0.012)),
    "yellow": ((1.00, 0.72, 0.035), (0.96, 0.40, 0.004)),
    "orange": ((1.00, 0.36, 0.020), (0.90, 0.13, 0.002)),
    "blue": ((0.08, 0.55, 0.98), (0.010, 0.20, 0.70)),
}

# pose: rotations in degrees about the model axes (X = bear's left, -Y = front, Z = up), per joint
POSES = {
    "stand": {},
    "sit": {"leg_l": [("X", -93), ("Z", 9)], "leg_r": [("X", -93), ("Z", -9)],
            "arm_l": [("X", -34), ("Y", 6)], "arm_r": [("X", -34), ("Y", -6)], "head": [("X", -4)]},
    "wave": {"arm_l": [("Y", -92), ("X", -10)], "paw_l": [("Y", -28)], "head": [("Y", -8), ("Z", 6)]},
    "cheer": {"arm_l": [("Y", -92), ("X", -22)], "arm_r": [("Y", 92), ("X", -22)], "head": [("X", -10)]},
    "turn": {"head": [("X", 30), ("Z", 50)]},
    "walk": {"leg_l": [("X", -34)], "leg_r": [("X", 26)], "arm_l": [("X", 30)], "arm_r": [("X", -38)],
             "chest": [("Z", -5)], "head": [("Z", 5)]},
    "lie": {"root": [("X", -90)], "arm_l": [("Y", -35)], "arm_r": [("Y", 35)], "leg_l": [("Y", -10), ("X", -8)],
            "leg_r": [("Y", 10), ("X", -16)], "head": [("Z", 12)]},
    # stress tests beyond the normal range
    "max": {"arm_l": [("Y", -108)], "arm_r": [("Y", 108)]},
    "maxfront": {"arm_l": [("X", -150)], "arm_r": [("X", -150)]},
}
MOODS = {
    "open": ["eyes_open", "nose", "mouth_smile"],
    "happy": ["eyes_happy", "nose", "mouth_open"],
    "sleep": ["eyes_sleep", "nose", "mouth_smile"],
    "oh": ["eyes_open", "nose", "mouth_oh"],
}


def args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--glb", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--shots", default="front")
    ap.add_argument("--size", type=int, default=420)
    ap.add_argument("--samples", type=int, default=32)
    ap.add_argument("--clay", action="store_true", help="matte grey skin to judge the deformation")
    return ap.parse_args(sys.argv[sys.argv.index("--") + 1:])


def gpu(scene):
    scene.render.engine = "CYCLES"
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
            break


def jelly(flavour):
    glow, deep = FLAVOURS[flavour]
    mat = bpy.data.materials.new("proof_" + flavour)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    col = nt.nodes.new("ShaderNodeVertexColor")
    col.layer_name = ""
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(col.outputs["Color"], sep.inputs["Color"])

    def math_node(op, a, b=None):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                nt.links.new(v, n.inputs[i])
        return n.outputs[0]

    thick, ao, pad = sep.outputs["Red"], sep.outputs["Green"], sep.outputs["Blue"]
    glass = nt.nodes.new("ShaderNodeBsdfPrincipled")
    glass.inputs["Base Color"].default_value = (*glow, 1)
    glass.inputs["Roughness"].default_value = 0.11
    glass.inputs["IOR"].default_value = 1.38
    glass.inputs["Transmission Weight"].default_value = 1.0
    soft = nt.nodes.new("ShaderNodeBsdfPrincipled")
    soft.inputs["Base Color"].default_value = (*deep, 1)
    soft.inputs["Roughness"].default_value = 0.16
    soft.inputs["Subsurface Weight"].default_value = 1.0
    soft.inputs["Subsurface Scale"].default_value = 0.14
    soft.inputs["Subsurface Radius"].default_value = (1.0, 0.55, 0.4)
    mix = nt.nodes.new("ShaderNodeMixShader")
    # pads are a touch milkier, thick parts denser
    nt.links.new(math_node("ADD", math_node("ADD", 0.22, math_node("MULTIPLY", thick, 0.18)),
                           math_node("MULTIPLY", pad, 0.24)), mix.inputs["Fac"])
    nt.links.new(glass.outputs["BSDF"], mix.inputs[1])
    nt.links.new(soft.outputs["BSDF"], mix.inputs[2])
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (*glow, 1)
    thin = math_node("SUBTRACT", 1.0, thick)
    strength = math_node("MULTIPLY", math_node("ADD", math_node("ADD", math_node("MULTIPLY", math_node("MULTIPLY", thin, thin), 0.55), 0.025),
                                               math_node("MULTIPLY", pad, 0.22)), ao)
    nt.links.new(strength, emit.inputs["Strength"])
    add = nt.nodes.new("ShaderNodeAddShader")
    nt.links.new(mix.outputs[0], add.inputs[0])
    nt.links.new(emit.outputs[0], add.inputs[1])
    nt.links.new(add.outputs[0], out.inputs["Surface"])
    vol = nt.nodes.new("ShaderNodeVolumeAbsorption")
    vol.inputs["Color"].default_value = (*glow, 1)
    vol.inputs["Density"].default_value = 4.6
    nt.links.new(vol.outputs[0], out.inputs["Volume"])
    return mat


def clay():
    mat = bpy.data.materials.new("clay")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.35, 0.33, 0.33, 1)
    bsdf.inputs["Roughness"].default_value = 0.45
    return mat


def load_bear(glb, flavour):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb)
    new = [o for o in bpy.data.objects if o not in before]
    rig = next(o for o in new if o.type == "ARMATURE")
    parts = {}
    for o in new:
        if o.type == "MESH":
            name = o.name.split(".")[0]
            parts[name] = o
    bear = parts["bear"]
    bear.data.materials[0] = clay() if flavour == "clay" else jelly(flavour)
    for o in new:
        if o.type == "MESH" and o.name.split(".")[0] not in FACES + ["bear"]:
            o.hide_render = True  # importer helper shapes
    return rig, parts


def mood(parts, name):
    for face in FACES:
        parts[face].hide_render = face not in MOODS[name]


def pose(rig, name):
    for bone in rig.pose.bones:
        bone.rotation_mode = "QUATERNION"
        bone.matrix_basis = Matrix.Identity(4)
    for joint, turns in POSES[name].items():
        world = Matrix.Identity(3)
        for axis, deg in turns:
            world = Matrix.Rotation(math.radians(deg), 3, axis) @ world
        bone = rig.pose.bones[joint]
        rest = bone.bone.matrix_local.to_3x3()
        bone.rotation_quaternion = (rest.inverted() @ world @ rest).to_quaternion()
    bpy.context.view_layer.update()


def ground_bear(rig, parts):
    """Lift or lower the posed bear so that it rests on the floor."""
    rig.location.z = 0
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    mesh = parts["bear"].evaluated_get(depsgraph)
    low = min((mesh.matrix_world @ v.co).z for v in mesh.data.vertices)
    rig.location.z = -low
    bpy.context.view_layer.update()


def emissive_plane(name, colour, strength, size, location, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_plane_add(size=size, location=location, rotation=rotation)
    obj = bpy.context.object
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0, 0, 0, 1)
    bsdf.inputs["Emission Color"].default_value = (*colour, 1)
    bsdf.inputs["Emission Strength"].default_value = strength
    obj.data.materials.append(mat)
    return obj


def stage(scene):
    world = bpy.data.worlds.new("sky")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(coord.outputs["Generated"], sep.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.0, (0.80, 0.55, 0.58, 1)
    els[1].position, els[1].color = 0.10, (0.93, 0.80, 0.78, 1)
    e = els.new(0.55)
    e.color = (0.38, 0.70, 0.78, 1)
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.85

    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.001))
    floor = bpy.context.object
    mat = bpy.data.materials.new("sugar")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.82, 0.62, 0.64, 1)
    bsdf.inputs["Roughness"].default_value = 0.55
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 90.0
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    nt.links.new(geo.outputs["Position"], noise.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.5
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    haze = nt.nodes.new("ShaderNodeEmission")
    haze.inputs["Color"].default_value = (0.93, 0.79, 0.78, 1)
    haze.inputs["Strength"].default_value = 0.93
    length = nt.nodes.new("ShaderNodeVectorMath")
    length.operation = "LENGTH"
    nt.links.new(geo.outputs["Position"], length.inputs[0])
    fade = nt.nodes.new("ShaderNodeMapRange")
    fade.interpolation_type = "SMOOTHSTEP"
    fade.inputs["From Min"].default_value = 2.0
    fade.inputs["From Max"].default_value = 11.0
    nt.links.new(length.outputs["Value"], fade.inputs["Value"])
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(fade.outputs["Result"], mix.inputs["Fac"])
    nt.links.new(bsdf.outputs["BSDF"], mix.inputs[1])
    nt.links.new(haze.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], nt.nodes["Material Output"].inputs["Surface"])
    floor.data.materials.append(mat)

    def sun(name, direction, energy, colour, angle):
        light = bpy.data.lights.new(name, "SUN")
        light.energy, light.color, light.angle = energy, colour, angle
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.rotation_euler = Vector(direction).normalized().to_track_quat("Z", "Y").to_euler()

    sun("sun", (-0.55, 0.56, 0.62), 4.2, (1.0, 0.90, 0.78), math.radians(8))
    sun("fill", (0.45, -0.75, 0.40), 1.15, (0.90, 0.93, 1.0), math.radians(40))
    sun("rim", (0.80, 0.50, 0.25), 1.4, (1.0, 0.80, 0.86), math.radians(15))

    cam = bpy.data.cameras.new("cam")
    obj = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(obj)
    scene.camera = obj
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.08
    return obj


def aim(cam, target, distance, lens, elevation, side=0.0):
    cam.data.lens = lens
    el, az = math.radians(elevation), math.radians(side)
    direction = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.location = Vector(target) + direction * distance
    cam.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    gpu(scene)
    scene.cycles.samples = a.samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 16
    scene.cycles.transmission_bounces = 16
    scene.render.image_settings.file_format = "PNG"
    cam = stage(scene)
    shots = a.shots.split(",")

    if "lineup" in shots:
        shots.remove("lineup")
        loaded = []
        for i, flavour in enumerate(FLAVOURS):
            rig, parts = load_bear(a.glb, flavour)
            pose(rig, "wave" if i == 1 else "cheer" if i == 3 else "stand")
            mood(parts, ["open", "happy", "happy", "happy", "oh"][i])
            rig.location.x = (i - 2) * 0.90
            rig.rotation_mode = "XYZ"
            rig.rotation_euler.z = math.radians((2 - i) * 7)
            loaded.append((rig, parts))
        scene.render.resolution_x, scene.render.resolution_y = int(a.size * 3.2), a.size
        aim(cam, (0, 0, 0.50), 11.0, 85 * 1.0, 6)
        cam.data.sensor_width = 36
        cam.data.lens = 36 * 11.0 / 4.75
        scene.render.filepath = os.path.join(a.out, "bear-lineup.png")
        bpy.ops.render.render(write_still=True)
        for rig, parts in loaded:
            for o in [rig, *parts.values()]:
                o.hide_render = True
                bpy.data.objects.remove(o)

    if not shots:
        return
    rig, parts = load_bear(a.glb, "clay" if a.clay else "red")
    rig.rotation_mode = "XYZ"
    scene.render.resolution_x, scene.render.resolution_y = a.size, a.size
    # name: (pose, mood, yaw of the bear, camera target, distance, lens, elevation)
    table = {
        "front": ("stand", "happy", 0, (0, 0, 0.50), 4.0, 116, 6),
        "front_open": ("stand", "open", 0, (0, 0, 0.50), 4.0, 116, 6),
        "quarter": ("stand", "happy", -38, (0, 0, 0.50), 4.0, 116, 9),
        "side": ("stand", "open", -90, (0, 0, 0.50), 4.0, 116, 6),
        "back": ("stand", "open", 180, (0, 0, 0.50), 4.0, 116, 9),
        "backquarter": ("stand", "open", 142, (0, 0, 0.50), 4.0, 116, 14),
        "face": ("stand", "happy", 0, (0, -0.1, 0.73), 2.0, 130, 2),
        "face_open": ("stand", "open", 0, (0, -0.1, 0.73), 2.0, 130, 2),
        "face_sleep": ("stand", "sleep", -30, (0, -0.1, 0.73), 2.0, 130, 4),
        "face_q": ("stand", "happy", -42, (0, -0.1, 0.70), 2.0, 130, 4),
        "face_oh": ("stand", "oh", 25, (0, -0.1, 0.73), 2.0, 130, 0),
        "sit": ("sit", "happy", -24, (0, -0.1, 0.40), 4.0, 120, 14),
        "sit_side": ("sit", "open", -90, (0, -0.1, 0.40), 4.0, 120, 8),
        "wave": ("wave", "happy", -12, (0.05, 0, 0.52), 4.0, 108, 7),
        "cheer": ("cheer", "happy", 0, (0, 0, 0.52), 4.0, 108, 7),
        "turn": ("turn", "oh", 0, (0, 0, 0.55), 4.0, 116, 8),
        "walk": ("walk", "open", -62, (0, 0, 0.50), 4.0, 116, 8),
        "lie": ("lie", "sleep", -68, (0.45, 0.18, 0.14), 4.2, 110, 36),
        "max": ("max", "open", -20, (0, 0, 0.55), 4.0, 105, 8),
        "maxfront": ("maxfront", "open", -55, (0, 0, 0.55), 4.0, 105, 8),
        "armpit": ("cheer", "open", -35, (0.17, 0, 0.50), 1.6, 110, 8),
        "armpit_back": ("cheer", "open", 150, (-0.14, 0, 0.50), 1.6, 110, 8),
        "soles": ("sit", "open", 0, (0, -0.2, 0.12), 1.7, 110, 8),
        "hips": ("sit", "open", -55, (0, -0.1, 0.24), 1.9, 110, 22),
        "neck": ("turn", "open", -20, (0, 0, 0.60), 1.8, 110, 4),
    }
    for shot in shots:
        pose_name, face, yaw, target, distance, lens, elevation = table[shot]
        pose(rig, pose_name)
        mood(parts, face)
        rig.rotation_euler.z = math.radians(yaw)
        rig.location = (0, 0, 0)
        if pose_name in ("sit", "lie", "walk"):
            ground_bear(rig, parts)
        aim(cam, target, distance, lens, elevation)
        scene.render.filepath = os.path.join(a.out, "bear-%s%s.png" % (shot, "-clay" if a.clay else ""))
        bpy.ops.render.render(write_still=True)
        print("[render]", shot, flush=True)


main()
