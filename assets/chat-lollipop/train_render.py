"""Proof renders of the exported biscuit train: the GLB is read back and lit by daylight.

Run:
  blender -b --factory-startup -P train_render.py -- --glb FILE --out DIR [--shots a,b] [--size PX] [--samples N]
"""
import argparse
import math
import os
import sys

sys.dont_write_bytecode = True

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

VEHICLES = ["loco", "wagon_a", "wagon_b", "wagon_c"]


def args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--glb", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--shots", default="quarter")
    ap.add_argument("--size", type=int, default=800)
    ap.add_argument("--samples", type=int, default=32)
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


def material(name, colour, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*colour, 1)
    bsdf.inputs["Roughness"].default_value = rough
    return mat


def box(name, location, size, mat, bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mod = obj.modifiers.new("b", "BEVEL")
    mod.width = bevel
    mod.segments = 3
    obj.data.materials.append(mat)
    return obj


def stage(scene, y0, y1):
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
    els[0].position, els[0].color = 0.0, (0.85, 0.68, 0.68, 1)
    els[1].position, els[1].color = 0.12, (0.92, 0.84, 0.82, 1)
    e = els.new(0.6)
    e.color = (0.36, 0.68, 0.80, 1)
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.8

    sugar = material("sugar", (0.60, 0.36, 0.42), 0.6)
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.045))
    bpy.context.object.data.materials.append(sugar)
    rail = material("rail", (0.16, 0.045, 0.012), 0.3)
    sleeper = material("sleeper", (0.62, 0.30, 0.07), 0.6)
    for x in (-0.13, 0.13):
        box("rail", (x, (y0 + y1) / 2, -0.0125), (0.018, y1 - y0, 0.025), rail)
    y = y0 + 0.04
    while y < y1:
        box("sleeper", (0, y, -0.035), (0.36, 0.05, 0.020), sleeper, 0.006)
        y += 0.11

    def sun(name, direction, energy, colour, angle):
        light = bpy.data.lights.new(name, "SUN")
        light.energy, light.color, light.angle = energy, colour, angle
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.rotation_euler = Vector(direction).normalized().to_track_quat("Z", "Y").to_euler()

    sun("key", (0.55, -0.50, 0.68), 3.0, (1.0, 0.92, 0.80), math.radians(10))
    sun("fill", (-0.6, -0.5, 0.35), 0.8, (0.86, 0.90, 1.0), math.radians(40))
    sun("back", (-0.55, 0.56, 0.62), 2.2, (1.0, 0.82, 0.80), math.radians(12))

    cam = bpy.data.cameras.new("cam")
    obj = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(obj)
    scene.camera = obj
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.exposure = -0.28
    return obj


def fit(cam, points, azimuth, elevation, lens, aspect, margin=1.04):
    """Place the camera so that all points fill the frame. Azimuth 0 looks at the front, 90 at the left side."""
    cam.data.lens = lens
    cam.data.sensor_width = 36
    el, az = math.radians(elevation), math.radians(azimuth)
    back = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    rotation = back.to_track_quat("Z", "Y")
    right, up = rotation @ Vector((1, 0, 0)), rotation @ Vector((0, 1, 0))
    half_w = 18.0 / lens
    half_h = half_w / aspect
    centre = sum(points, Vector()) / len(points)
    for _ in range(4):
        us, vs = [], []
        for p in points:
            us.append((p - centre).dot(right))
            vs.append((p - centre).dot(up))
        centre += right * (max(us) + min(us)) / 2 + up * (max(vs) + min(vs)) / 2
    distance = 0.0
    for p in points:
        d = p - centre
        distance = max(distance, d.dot(back) + abs(d.dot(right)) * margin / half_w,
                       d.dot(back) + abs(d.dot(up)) * margin / half_h)
    cam.location = centre + back * distance
    cam.rotation_euler = rotation.to_euler()


def corners(objects):
    pts = []
    for o in objects:
        if o.type == "MESH":
            pts += [o.matrix_world @ v.co for v in list(o.data.vertices)[::3]]
    return pts


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    gpu(scene)
    scene.cycles.samples = a.samples
    scene.cycles.use_denoising = True
    bpy.ops.import_scene.gltf(filepath=a.glb)
    bpy.context.view_layer.update()
    roots = {o.name: o for o in scene.objects if o.parent is None and o.name in VEHICLES}
    groups = {n: [roots[n], *roots[n].children_recursive] for n in VEHICLES}
    everything = [o for g in groups.values() for o in g]
    pts = corners(everything)
    cam = stage(scene, min(p.y for p in pts) - 1.2, max(p.y for p in pts) + 1.6)

    # name: (vehicle or None, azimuth, elevation, lens, width factor, height factor)
    table = {
        "quarter": (None, 48, 17, 85, 1.0, 0.56),
        "side": (None, 90, 3, 135, 1.0, 0.24),
        "back": (None, 148, 18, 85, 1.0, 0.56),
        "top": (None, 90, 89.5, 135, 1.0, 0.24),
        "front": ("loco", 0, 8, 110, 0.6, 1.0),
        "loco": ("loco", 40, 17, 100, 1.0, 0.75),
        "loco_side": ("loco", 90, 4, 135, 1.0, 0.68),
        "loco_back": ("loco", 140, 24, 100, 1.0, 0.75),
        "wagon_a": ("wagon_a", 42, 27, 100, 1.0, 0.75),
        "wagon_b": ("wagon_b", 42, 30, 100, 1.0, 0.75),
        "wagon_c": ("wagon_c", 42, 24, 100, 1.0, 0.75),
        "wheels": ("loco", 72, 6, 200, 0.8, 0.5),
    }
    for shot in a.shots.split(","):
        vehicle, az, el, lens, wf, hf = table[shot]
        for name, group in groups.items():
            for o in group:
                o.hide_render = vehicle is not None and name != vehicle
        width, height = int(a.size * wf), int(a.size * hf)
        scene.render.resolution_x, scene.render.resolution_y = width, height
        target = corners(groups[vehicle]) if vehicle else pts
        if shot == "wheels":
            target = [p for p in target if p.z < 0.2 and p.x > 0 and -0.35 < p.y < 0.2]
        fit(cam, target, az, el, lens, width / height)
        scene.render.filepath = os.path.join(a.out, "train-%s.png" % shot)
        bpy.ops.render.render(write_still=True)
        print("[render]", shot, flush=True)


main()
