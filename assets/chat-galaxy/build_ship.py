"""Build the galaxy chat research ship and export it as a Draco/WebP GLB.

Needs Pillow in the system Python (py -3.13) for the last WebP step.

Run:
  blender -b --factory-startup -P build_ship.py -- [--out DIR] [--work DIR] [--no-bake]
"""
import argparse
import math
import os
import sys
import tempfile
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402

import ship_glb  # noqa: E402
import ship_parts  # noqa: E402
import ship_textures  # noqa: E402

ENGINE_COLOUR = (0.035, 0.25, 1.0)


def args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(tempfile.gettempdir(), "aurago-galaxy-ship"))
    ap.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "aurago-galaxy-ship", "work"))
    ap.add_argument("--no-bake", action="store_true")
    ap.add_argument("--ao-size", type=int, default=2048)
    ap.add_argument("--ao-samples", type=int, default=48)
    return ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def log(*a):
    print("[ship %6.1fs]" % (time.time() - T0), *a, flush=True)


def load(path, colour):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
    return img


def gltf_output_group():
    group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    group.nodes.new("NodeGroupInput")
    return group


def hull_material(tex, ao_image):
    mat = bpy.data.materials.new("hull")
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    def image(img):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        return n

    base = image(load(tex["base"], True))
    nt.links.new(base.outputs["Color"], bsdf.inputs["Base Color"])
    orm = image(load(tex["orm"], False))
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nrm = image(load(tex["normal"], False))
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.uv_map = "UVMap"
    nt.links.new(nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    emit = image(load(tex["emissive"], True))
    nt.links.new(emit.outputs["Color"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 4.0
    ao_node = None
    if ao_image is not None:
        ao_node = image(ao_image)
        uv = nt.nodes.new("ShaderNodeUVMap")
        uv.uv_map = "AO"
        nt.links.new(uv.outputs["UV"], ao_node.inputs["Vector"])
    return mat, ao_node


def engine_material():
    mat = bpy.data.materials.new("engine")
    mat.use_nodes = True
    mat.use_backface_culling = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.01, 0.015, 0.025, 1)
    bsdf.inputs["Roughness"].default_value = 0.6
    bsdf.inputs["Emission Color"].default_value = (*ENGINE_COLOUR, 1)
    bsdf.inputs["Emission Strength"].default_value = 3.0
    return mat


def select_only(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def unwrap_ao(objects):
    """One shared, unique second UV set for all parts."""
    for o in objects:
        layer = o.data.uv_layers.new(name="AO")
        o.data.uv_layers.active = layer
    select_only(objects)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0007, margin_method="ADD",
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.0007, margin_method="ADD", rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake_ao(objects, mat, ao_node, image, samples):
    """Bake each part alone, so the spinning ring casts nothing onto the hull."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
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
            sc.cycles.device = "GPU"
            break
    sc.cycles.samples = samples
    sc.world = bpy.data.worlds.new("bake")
    sc.world.light_settings.distance = 0.16
    mat.node_tree.nodes.active = ao_node
    engine_mat = bpy.data.materials["engine"]
    dummy = engine_mat.node_tree.nodes.new("ShaderNodeTexImage")
    dummy.image = image
    engine_mat.node_tree.nodes.active = dummy
    for i, o in enumerate(objects):
        for other in objects:
            other.hide_render = other != o
        select_only([o])
        o.data.uv_layers.active = o.data.uv_layers["AO"]
        bpy.ops.object.bake(type="AO", margin=4, use_clear=i == 0)
        log("baked AO", o.name)
    for o in objects:
        o.hide_render = False
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    engine_mat.node_tree.nodes.remove(dummy)


def empty(name, pos, collection, parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = 0.08
    collection.objects.link(ob)
    # glTF (x, y, z) -> Blender (x, -z, y)
    where = (pos[0], -pos[2], pos[1])
    if parent is not None:
        ob.parent = parent
        where = tuple(w - p for w, p in zip(where, parent.location))
    ob.location = where
    return ob


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(a.work, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    col = bpy.context.scene.collection

    tex = ship_textures.generate(a.work)
    log("textures written")
    ao = None
    if not a.no_bake:
        ao = bpy.data.images.new("hull_ao", a.ao_size, a.ao_size, alpha=False)
        ao.colorspace_settings.name = "Non-Color"
    mat, ao_node = hull_material(tex, ao)
    materials = [mat, engine_material()]

    builders = ship_parts.build()
    objects = {name: b.to_object(materials, col) for name, b in builders.items()}
    for o in objects.values():
        select_only([o])
        bpy.ops.object.modifier_apply(modifier="wn")
    total = 0
    for name, b in builders.items():
        log("tris", name, b.tri_count())
        total += b.tri_count()
    log("tris total", total)

    if not a.no_bake:
        unwrap_ao(list(objects.values()))
        log("AO unwrap done")
        bake_ao(list(objects.values()), mat, ao_node, ao, a.ao_samples)
        ao.filepath_raw = os.path.join(a.work, "hull_ao.png")
        ao.file_format = "PNG"
        ao.save()
        group = mat.node_tree.nodes.new("ShaderNodeGroup")
        group.node_tree = gltf_output_group()
        mat.node_tree.links.new(ao_node.outputs["Color"], group.inputs["Occlusion"])

    for i, p in enumerate(ship_parts.ENGINE_EXITS):
        empty("engine.%d" % i, p, col)
    for i, (r, th) in enumerate(ship_parts.RING_BEACONS):
        empty("beacon.%d" % i, (r * math.cos(th), r * math.sin(th), ship_parts.RING_Z), col, objects["ring"])
    for i, p in enumerate(ship_parts.HULL_BEACONS):
        empty("beacon.%d" % (i + 4), p, col)
    empty("scanner", ship_parts.SCANNER, col)
    empty("probe_bay", ship_parts.PROBE_BAY, col)

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.work, "galaxy-ship.blend"), compress=True)
    glb = os.path.join(a.out, "galaxy-ship.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format="GLB", export_yup=True, export_apply=False,
        export_image_format="WEBP", export_image_quality=82,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=15, export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=15, export_tangents=False, export_animations=False,
    )
    if ao is not None:
        orm = ship_glb.encode_webp(tex["orm"], os.path.join(a.work, "hull_orm.webp"), 92, "RGB")
        # Blender's PNG of the bake carries three equal channels
        occ = ship_glb.encode_webp(os.path.join(a.work, "hull_ao.png"), os.path.join(a.work, "hull_ao.webp"), 85, "L")
        ship_glb.split_occlusion(glb, orm, occ)
    log("exported", glb, os.path.getsize(glb), "bytes")


T0 = time.time()
main()
