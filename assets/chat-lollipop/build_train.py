"""Build the candy valley biscuit train: modelled parts, one baked texture atlas, Draco/WebP GLB.

Needs Pillow in the system Python (py -3.13) for the WebP step.

Run:
  blender -b --factory-startup -P build_train.py -- [--out DIR] [--work DIR] [--size 2048] [--samples 8]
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
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

import train_glb  # noqa: E402
import train_paint  # noqa: E402
import train_parts  # noqa: E402

COUPLING_GAP = 0.004


def args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(tempfile.gettempdir(), "aurago-biscuit-train"))
    ap.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "aurago-biscuit-train", "work"))
    ap.add_argument("--size", type=int, default=2048)
    ap.add_argument("--samples", type=int, default=12)
    ap.add_argument("--ao-samples", type=int, default=96)
    ap.add_argument("--no-bake", action="store_true")
    return ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])


def log(*a):
    print("[train %6.1fs]" % (time.time() - T0), *a, flush=True)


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


def cull(part):
    """Drop faces that are buried completely inside another solid of the same part."""
    verts = [Vector(v) for v in part.verts]
    solids = []
    for first, end, closed in part.solids:
        if not closed:
            continue
        ids = sorted({i for f in part.faces[first:end] for i in f})
        lo = Vector([min(verts[i][k] for i in ids) for k in range(3)])
        hi = Vector([max(verts[i][k] for i in ids) for k in range(3)])
        tree = BVHTree.FromPolygons(verts, part.faces[first:end])
        solids.append((first, end, lo, hi, tree))
    directions = [Vector(d).normalized() for d in ((0.31, 0.52, 0.80), (-0.72, 0.21, -0.66), (0.12, -0.93, 0.34))]

    def inside(p, tree):
        votes = 0
        for d in directions:
            hit = tree.ray_cast(p, d)
            votes += hit[0] is not None and hit[1].dot(d) > 0
        return votes >= 2

    def buried(index):
        face = part.faces[index]
        centre = sum((verts[i] for i in face), Vector()) / len(face)
        ring = [verts[i] for i in face]
        ring += [(a + b) / 2 for a, b in zip(ring, ring[1:] + ring[:1])]
        points = [centre] + [q.lerp(centre, 0.01) for q in ring]
        for p in points:
            for first, end, lo, hi, tree in solids:
                if first <= index < end or any(p[k] < lo[k] or p[k] > hi[k] for k in range(3)):
                    continue
                if inside(p, tree):
                    break
            else:
                return False
        return True

    keep = [i for i in range(len(part.faces)) if not buried(i)]
    removed = sum(len(part.faces[i]) - 2 for i in range(len(part.faces))) - sum(len(part.faces[i]) - 2 for i in keep)
    used = sorted({v for i in keep for v in part.faces[i]})
    remap = {v: n for n, v in enumerate(used)}
    part.faces = [[remap[v] for v in part.faces[i]] for i in keep]
    part.uvs = [part.uvs[i] for i in keep]
    part.mats = [part.mats[i] for i in keep]
    part.verts = [part.verts[v] for v in used]
    part.brown = [part.brown[v] for v in used]
    return removed


def make_mesh(part, paints, order):
    me = bpy.data.meshes.new(part.name)
    me.from_pydata(part.verts, [], part.faces)
    me.update()
    main = me.uv_layers.new(name="UVMap")
    stamp = me.uv_layers.new(name="stamp")
    flat = np.array([c for face in part.uvs for t in face for c in t], np.float32)
    stamp.data.foreach_set("uv", flat)
    me.uv_layers.active = main
    used = []
    for m in part.mats:
        if m not in used:
            used.append(m)
    used.sort(key=order.index)
    for m in used:
        me.materials.append(paints[m]["mat"])
    me.polygons.foreach_set("material_index", [used.index(m) for m in part.mats])
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    attr = me.attributes.new("brown", "FLOAT", "POINT")
    attr.data.foreach_set("value", np.array(part.brown, np.float32))
    me.set_sharp_from_angle(angle=math.radians(78))
    if me.validate():
        log("WARNING mesh repaired", part.name)
    return me


def link(name, data, collection, location=(0, 0, 0), parent=None):
    ob = bpy.data.objects.new(name, data)
    collection.objects.link(ob)
    ob.location = location
    if parent is not None:
        ob.parent = parent
    return ob


def select(objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def unwrap(objects, size):
    """One atlas for all unique meshes with an even texel density."""
    select(objects)
    for o in objects:
        o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.context.scene.tool_settings.use_uv_select_sync = True
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=2.0 / size, margin_method="FRACTION", rotate=True, shape_method="CONCAVE")
    bpy.ops.object.mode_set(mode="OBJECT")


def density(meshes, size):
    surface = used = 0.0
    for me in meshes:
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers["UVMap"].data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2)
        for poly in me.polygons:
            pts = uv[poly.loop_start:poly.loop_start + poly.loop_total]
            x, y = pts[:, 0], pts[:, 1]
            used += abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2
            surface += poly.area
    return math.sqrt(used / surface) * size, used


def white_socket(paint):
    node = paint["mat"].node_tree.nodes.new("ShaderNodeEmission")
    node.inputs["Color"].default_value = (1, 1, 1, 1)
    return node.outputs[0]


def bake_pass(groups, paints, image, kind, socket, samples):
    """Bake one channel; `groups` is a list of (targets, visible) so that each vehicle is alone."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    for p in paints.values():
        tree = p["mat"].node_tree
        tree.links.new(p[socket], p["out"].inputs["Surface"])
        p["target"].image = image
        for n in tree.nodes:
            n.select = False
        p["target"].select = True
        tree.nodes.active = p["target"]
    first = True
    for targets, visible in groups:
        for o in scene.objects:
            o.hide_render = o not in visible
        for o in targets:
            select([o])
            o.data.uv_layers.active = o.data.uv_layers["UVMap"]
            # no bake margin: it would paint over the islands of objects baked before
            bpy.ops.object.bake(type=kind, margin=0, use_clear=first)
            first = False
    for o in scene.objects:
        o.hide_render = False


def pixels(image):
    w, h = image.size
    data = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(h, w, 4)


def dilate(data, covered, rounds):
    """Grow the baked islands into the empty atlas so that filtering never reads the background."""
    data, covered = data.copy(), covered.copy()
    for _ in range(rounds):
        total = np.zeros_like(data)
        count = np.zeros(covered.shape, np.float32)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(covered, step, axis)
            total += np.roll(data, step, axis) * near[..., None]
            count += near
        grow = ~covered & (count > 0)
        data[grow] = total[grow] / count[grow][:, None]
        covered |= grow
    data[~covered] = data[covered].mean(0)
    return data


def save_png(path, rgb, name, size):
    img = bpy.data.images.new(name, size, size, alpha=False)
    img.colorspace_settings.name = "sRGB" if name == "base" else "Non-Color"
    data = np.ones((size, size, 4), np.float32)
    data[..., :3] = rgb
    img.pixels.foreach_set(data.ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def train_material(files):
    mat = bpy.data.materials.new("train")
    mat.use_nodes = True
    mat.use_backface_culling = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    def image(path, colour):
        img = bpy.data.images.load(path)
        img.colorspace_settings.name = "sRGB" if colour else "Non-Color"
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        return n

    base = image(files["base"], True)
    nt.links.new(base.outputs["Color"], bsdf.inputs["Base Color"])
    orm = image(files["orm"], False)
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    nrm = image(files["normal"], False)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.uv_map = "UVMap"
    nt.links.new(nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
    group.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    group.nodes.new("NodeGroupInput")
    out = nt.nodes.new("ShaderNodeGroup")
    out.node_tree = group
    nt.links.new(sep.outputs["Red"], out.inputs["Occlusion"])
    return mat


def empty(name, location, collection, parent):
    ob = link(name, None, collection, location, parent)
    ob.empty_display_size = 0.03
    return ob


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(a.work, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = scene.collection
    gpu(scene)

    paints = train_paint.build()
    order = list(paints)
    vehicles, wheels = train_parts.build()
    log("modelled")

    for spec in vehicles.values():
        log("culled", spec["body"].name, cull(spec["body"]), "hidden triangles")

    wheel_mesh = {(k, 1): make_mesh(p, paints, order) for k, p in wheels.items()}
    bodies, rods, roots, wheel_objects = {}, [], {}, []
    offset = 0.0
    total = 0
    previous = None
    for name, spec in vehicles.items():
        half = train_parts.LOCO_HALF if name == "loco" else train_parts.WAGON_HALF
        if previous is not None:
            offset += previous + half + COUPLING_GAP
        previous = half
        body = link(name, make_mesh(spec["body"], paints, order), col, (0, offset, 0))
        bodies[name] = body
        roots[name] = body
        total += spec["body"].tri_count()
        log("tris", name, "body", spec["body"].tri_count())
        for wname, kind, side, pos in spec["wheels"]:
            wheel_objects.append((name, wname, kind, side, pos))
            total += wheels[kind].tri_count()
        for part, pos in spec["rods"]:
            ob = link(part.name, make_mesh(part, paints, order), col, pos, body)
            rods.append(ob)
            total += part.tri_count()
        for ename, pos in spec["empties"].items():
            empty(ename, pos, col, body)
    for k, p in wheels.items():
        log("tris wheel", k, p.tri_count())
    log("tris total", total)

    # wheels: the left meshes are baked, the right side mirrors them and shares the texture
    placed = {}
    for vname, wname, kind, side, pos in wheel_objects:
        ob = link(wname if vname == "loco" else wname.replace("wheel_", "wheel_%s_" % vname[-1]), wheel_mesh[(kind, 1)], col, pos, roots[vname])
        placed[(vname, wname)] = (ob, kind, side)
    probes = {kind: next(ob for ob, k, s in placed.values() if k == kind and s > 0) for kind in wheels}
    unique = [*bodies.values(), *rods, *probes.values()]
    unwrap(unique, a.size)
    dens, fill = density([o.data for o in unique], a.size)
    log("unwrapped, texels per unit %.0f, atlas fill %.2f" % (dens, fill))

    size = a.size
    files = {k: os.path.join(a.work, "train_%s.png" % k) for k in ("base", "normal", "orm")}
    if not a.no_bake:
        colour = bpy.data.images.new("bake_colour", size, size, alpha=False)
        rm = bpy.data.images.new("bake_rm", size, size, alpha=False, float_buffer=True)
        normal = bpy.data.images.new("bake_normal", size, size, alpha=False, float_buffer=True)
        occ = bpy.data.images.new("bake_ao", size, size, alpha=False, float_buffer=True)
        for img in (rm, normal, occ):
            img.colorspace_settings.name = "Non-Color"
        everything = set(scene.objects)
        flat = [([*bodies.values(), *rods, *probes.values()], everything)]
        cover = bpy.data.images.new("bake_cover", size, size, alpha=False, float_buffer=True)
        bake_pass(flat, {n: dict(p, white=white_socket(p)) for n, p in paints.items()}, cover, "EMIT", "white", 1)
        covered = pixels(cover)[..., 0] > 0.5
        bake_pass(flat, paints, colour, "EMIT", "colour", a.samples)
        log("baked colour")
        bake_pass(flat, paints, rm, "EMIT", "rm", 4)
        log("baked roughness and metal")
        bake_pass(flat, paints, normal, "NORMAL", "surface", a.samples)
        log("baked normal")
        scene.world = bpy.data.worlds.new("bake")
        scene.world.light_settings.distance = 0.11
        groups = []
        for name, body in bodies.items():
            family = {body, *body.children}
            targets = [body] + [r for r in rods if r.parent == body]
            # the rods move, so they are baked alone and cast nothing
            groups.append(([body], family - set(rods)))
            groups += [([r], {r}) for r in targets[1:]]
        groups += [([ob], {ob}) for ob in probes.values()]
        bake_pass(groups, paints, occ, "AO", "surface", a.ao_samples)
        log("baked occlusion")

        base_px = dilate(pixels(colour)[..., :3], covered, 12)
        save_png(files["base"], base_px, "base", size)
        save_png(files["normal"], dilate(pixels(normal)[..., :3], covered, 12), "normal", size)
        orm = pixels(rm)[..., :3].copy()
        ao = pixels(occ)[..., 0]
        orm[..., 0] = np.clip(0.30 + 0.70 * ao, 0, 1)
        save_png(files["orm"], dilate(orm, covered, 12), "orm", size)

    mat = train_material(files)
    meshes = {o.data for o in [*bodies.values(), *rods, *probes.values()]}
    for me in meshes:
        me.materials.clear()
        me.materials.append(mat)
        me.polygons.foreach_set("material_index", [0] * len(me.polygons))
        me.uv_layers.remove(me.uv_layers["stamp"])
        me.attributes.remove(me.attributes["brown"])

    # right hand wheels: mirrored copies of the baked left ones
    mirrored = {}
    for kind, probe in probes.items():
        me = probe.data.copy()
        me.name = "wheel_%s_r" % kind
        probe.data.name = "wheel_%s_l" % kind
        me.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
        me.flip_normals()
        mirrored[kind] = me
    for ob, kind, side in placed.values():
        if side < 0:
            ob.data = mirrored[kind]

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(a.work, "biscuit-train.blend"), compress=True)
    glb = os.path.join(a.out, "biscuit-train.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format="GLB", export_yup=True, export_apply=False, export_animations=False,
        export_image_format="AUTO", export_tangents=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
        export_draco_position_quantization=14, export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=14,
    )
    train_glb.finish(glb, a.work)
    log("exported", glb, os.path.getsize(glb), "bytes")
    for name, body in bodies.items():
        ys = [v.co.y for v in body.data.vertices]
        log("length over couplers", name, round(max(ys) - min(ys), 4))


T0 = time.time()
main()
