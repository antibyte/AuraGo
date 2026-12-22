"""AuraGolf model pack builder (MIT License, see ../LICENSE).

Turns the raw Tripo downloads of ``models.json`` into the optional runtime pack
``ui/3d/minigolf/models-v1/``. Every model replaces one kit prop, so the build

1. imports the raw GLB, joins it and decimates it to the roster's triangle budget,
2. turns it by the roster's ``rotate`` (XYZ Euler degrees) and ``yaw`` and fits it to the
   footprint radius of the kit prop it replaces (read from ``ui/3d/minigolf/manifest.json``;
   the height may reach 1.5 times the kit height, the radius never exceeds the kit radius,
   the base sits on z = 0 and the smallest enclosing plan circle is centred on the origin),
3. samples its base colour texture into the kit's ``palette`` vertex colours, drops the
   texture and UVs, and applies the kit's ambient-occlusion bake on a ground plate,
4. assigns the kit material of the roster's ``kind`` and exports one GLB per model with the
   kit node name ``prop-<look>-<prop>``.

The pack therefore speaks the kit's material contract (``aurago_kind`` extras, ``COLOR_0``);
the runtime only swaps the node of a kit prop for the node of the same name.

    blender --background --factory-startup --python-exit-code 1 --python assets/minigolf/models/build.py -- --raw <raw dir>
    blender --background --factory-startup --python-exit-code 1 --python assets/minigolf/models/build.py -- --raw <raw dir> --only pirate-shell --stage analyze

``--out DIR`` writes the pack somewhere else, ``--kit-manifest PATH`` reads another kit
manifest, ``--samples N`` sets the bake samples (default 160, the kit value). The raw downloads stay
outside the repository and are checked against the SHA-256 in ``<id>/generation.json``.

The models it processes are not MIT (see ui/3d/minigolf/models-v1/NOTICE.txt).
"""

import argparse
import hashlib
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
MINIGOLF = os.path.dirname(HERE)
ROOT = os.path.dirname(os.path.dirname(MINIGOLF))
if MINIGOLF not in sys.path:
    sys.path.insert(0, MINIGOLF)

from kit import bake, colors, export, kits, materials, shapes  # noqa: E402

HEIGHT_FACTOR = 1.5
PLATE = 8.0


def floor3(value):
    """Round down to millimetres, so the manifest never declares more than the build measured."""
    return math.floor(value * 1000 + 1e-6) / 1000


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True)
    parser.add_argument("--out", default=os.path.join(ROOT, "ui", "3d", "minigolf", "models-v1"))
    parser.add_argument("--kit-manifest", default=os.path.join(ROOT, "ui", "3d", "minigolf", "manifest.json"))
    parser.add_argument("--only", default="")
    parser.add_argument("--stage", default="build", choices=("build", "analyze"))
    parser.add_argument("--samples", type=int, default=160)
    return parser.parse_args(argv)


def load_json(path):
    with open(path, "r", encoding="utf-8") as handle:
        return json.load(handle)


def raw_path(entry, raw_dir):
    """The raw download of a model, checked against the SHA-256 in its generation record."""
    path = os.path.join(raw_dir, entry["raw"])
    record = os.path.join(HERE, entry["id"], "generation.json")
    if os.path.exists(record):
        wanted = load_json(record).get("tripo", {}).get("raw_mesh_sha256")
        digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
        if wanted and wanted != digest:
            raise RuntimeError("%s does not match the raw SHA-256 in %s" % (path, record))
    return path


def import_raw(path):
    """Import a raw GLB as one mesh object with its transform applied."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [obj for obj in bpy.data.objects if obj not in before]
    meshes = [obj for obj in new if obj.type == "MESH"]
    others = [obj for obj in new if obj.type != "MESH"]
    if not meshes:
        raise RuntimeError("no mesh in " + path)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for other in others:
        bpy.data.objects.remove(other, do_unlink=True)
    return obj


def loose_parts(bm):
    """The connected components of a welded mesh, largest first."""
    seen, parts = set(), []
    for start in bm.verts:
        if start in seen:
            continue
        seen.add(start)
        stack, part = [start], []
        while stack:
            vert = stack.pop()
            part.append(vert)
            for edge in vert.link_edges:
                other = edge.other_vert(vert)
                if other not in seen:
                    seen.add(other)
                    stack.append(other)
        parts.append(part)
    return sorted(parts, key=len, reverse=True)


def reshape(obj, entry):
    """The roster's repairs of a raw model, all in the raw model's own frame (Z up).

    ``weld`` (implied by the other keys) merges the vertices the export split at UV seams; the pack
    has no UVs, so the split only costs bytes and shows as shading seams. ``clean`` drops loose parts with fewer vertices (floating shards), ``cut`` removes everything
    below a height and closes the hole, ``bend`` turns the part behind x = ``below`` about a
    vertical axis there (a long tail would otherwise set the footprint), ``smooth`` relaxes the
    surface, ``despike`` relaxes only the vertices next to edges folded by more than that many
    degrees (jagged slivers of the generator) and ``chips`` flattens everything beyond the planes ``[nx, ny, nz, distance]``.
    """
    if not any(key in entry for key in ("weld", "clean", "cut", "bend", "smooth", "despike", "chips", "detail")):
        return
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # The glTF import splits vertices at UV seams; unwelded they would tear apart. UVs are per corner and stay.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if "clean" in entry:
        small = [vert for part in loose_parts(bm)[1:] if len(part) < entry["clean"] for vert in part]
        bmesh.ops.delete(bm, geom=small, context="VERTS")
    if "cut" in entry:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                               plane_co=(0, 0, entry["cut"]), plane_no=(0, 0, 1), clear_inner=True)
        bmesh.ops.holes_fill(bm, edges=[edge for edge in bm.edges if edge.is_boundary], sides=0)
    if "bend" in entry:
        bend = entry["bend"]
        for vert in bm.verts:
            behind = bend["below"] - vert.co.x
            if behind > 0:
                part = min(1.0, behind / bend["ramp"])
                angle = math.radians(bend["degrees"]) * part * part * (3 - 2 * part)
                x, y = vert.co.x - bend["below"], vert.co.y
                vert.co.x = bend["below"] + x * math.cos(angle) - y * math.sin(angle)
                vert.co.y = x * math.sin(angle) + y * math.cos(angle)
    for _ in range(entry.get("smooth", 0)):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    if "despike" in entry:
        limit = math.radians(entry["despike"])
        for _ in range(8):
            bm.normal_update()
            jagged = list({vert for edge in bm.edges if len(edge.link_faces) == 2 and edge.calc_face_angle(0.0) > limit
                           for vert in edge.verts})
            if not jagged:
                break
            bmesh.ops.smooth_vert(bm, verts=jagged, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for nx, ny, nz, distance in entry.get("chips", []):
        normal = Vector((nx, ny, nz)).normalized()
        for vert in bm.verts:
            beyond = vert.co.dot(normal) - distance
            if beyond > 0:
                vert.co -= normal * beyond * 0.96
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def sharpen(obj, budget):
    """Spend the rest of the budget where the texture changes colour.

    The colour becomes one value per vertex, so painted edges (stripes, markings) smear over a
    whole triangle. Splitting exactly the edges with the largest colour step keeps them crisp.
    """
    samplers = []
    for slot in obj.material_slots:
        image = base_color_image(slot.material)
        if image is None:
            return
        width, height = image.size
        pixels = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        samplers.append(pixels.reshape(height, width, 4)[:, :, :3])

    def sample(pixels, uv):
        height, width = pixels.shape[:2]
        return pixels[min(height - 1, int((uv[1] % 1.0) * height)), min(width - 1, int((uv[0] % 1.0) * width))]

    for _ in range(3):
        wanted = (budget - shapes.tri_count(obj)) // 2
        if wanted < 8:
            return
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        uv_layer = bm.loops.layers.uv.active
        scores = []
        for edge in bm.edges:
            step = 0.0
            for loop in edge.link_loops:
                pixels = samplers[loop.face.material_index]
                a, b = loop[uv_layer].uv, loop.link_loop_next[uv_layer].uv
                ends = [sample(pixels, a.lerp(b, t)) for t in (0.0, 0.25, 0.5, 0.75, 1.0)]
                step = max(step, float(max(np.abs(ends[i] - ends[0]).sum() for i in range(1, 5))))
            if step > 0.18:
                scores.append((step * edge.calc_length(), edge.index, edge))
        scores.sort(key=lambda item: (-item[0], item[1]))
        chosen = [item[2] for item in scores[:int(wanted * 0.6)]]
        if not chosen:
            bm.free()
            return
        bmesh.ops.subdivide_edges(bm, edges=chosen, cuts=1, use_grid_fill=False)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()


def despeckle(mesh, palette, passes):
    """Replace single vertex colours that stick out of their neighbourhood with its median.

    Some raw textures hold bright flecks of a few texels; per vertex they show as white slivers.
    """
    neighbours = [[] for _ in mesh.vertices]
    for edge in mesh.edges:
        a, b = edge.vertices
        neighbours[a].append(b)
        neighbours[b].append(a)
    colours = np.array(palette, dtype=np.float64)
    for _ in range(passes):
        result = colours.copy()
        for index, ring in enumerate(neighbours):
            if len(ring) >= 3:
                median = np.median(colours[ring, :3], axis=0)
                if np.abs(colours[index, :3] - median).max() > 0.12 * max(0.2, median.max()):
                    result[index, :3] = median
        colours = result
    return [tuple(float(c) for c in row) for row in colours]


def foliage(mesh, palette, spec):
    """Repaint the leaves (the saturated red vertices) so a crown reads as layered foliage.

    Per crown, the colour follows a ramp over the height inside that crown and how far the surface
    faces up; the balls of a crown differ a little in tone, and the creases between them are darker.
    Trunk and branches get the dark ``bark`` colour; nothing below ``above`` (a share of the height) is
    a leaf.
    """
    count = len(mesh.vertices)
    leaf = [r > spec["red"] and r > 2.2 * max(g, b) for r, g, b, _ in palette]
    neighbours = [[] for _ in range(count)]
    for edge in mesh.edges:
        a, b = edge.vertices
        neighbours[a].append(b)
        neighbours[b].append(a)
    # Pale specks inside a crown belong to it, and nothing below the crowns is a leaf.
    heights = [vertex.co.z for vertex in mesh.vertices]
    floor = min(heights) + spec["above"] * (max(heights) - min(heights))
    for _ in range(3):
        leaf = [z > floor and (own or sum(leaf[j] for j in ring) >= 0.6 * len(ring))
                for own, ring, z in zip(leaf, neighbours, heights)]
    # Whatever is not leaf but does not hang together with the foot of the trunk is a blot in a crown.
    bark, stack = set(), [min(range(count), key=lambda i: heights[i])]
    bark.add(stack[0])
    while stack:
        for other in neighbours[stack.pop()]:
            if other not in bark and not leaf[other]:
                bark.add(other)
                stack.append(other)
    leaf = [index not in bark for index in range(count)]
    normals = [vertex.normal.copy() for vertex in mesh.vertices]
    crease = [0.0] * count
    for index, ring in enumerate(neighbours):
        co = mesh.vertices[index].co
        folds = [(mesh.vertices[other].co - co).normalized().dot(normals[index]) for other in ring]
        crease[index] = max(0.0, sum(folds) / max(len(folds), 1))
    for _ in range(2):
        crease = [max(crease[i], sum(crease[j] for j in ring) / max(len(ring), 1)) for i, ring in enumerate(neighbours)]
    crown, spans = [None] * count, []
    for start in range(count):
        if not leaf[start] or crown[start] is not None:
            continue
        crown[start] = len(spans)
        stack, members = [start], []
        while stack:
            vertex = stack.pop()
            members.append(vertex)
            for other in neighbours[vertex]:
                if leaf[other] and crown[other] is None:
                    crown[other] = len(spans)
                    stack.append(other)
        heights = [mesh.vertices[i].co.z for i in members]
        spans.append((min(heights), max(heights)))
    stops = spec["ramp"]
    result = list(palette)
    for index in range(count):
        if not leaf[index]:
            # Trunk and branches: the dark bark colour, with a trace of the painted light and shade.
            light = 0.6 + 1.6 * min(0.5, sum(palette[index][:3]) / 3)
            result[index] = tuple(c * light for c in spec["bark"]) + (1.0,)
            continue
        low, high = spans[crown[index]]
        co = mesh.vertices[index].co
        height = (co.z - low) / max(high - low, 1e-6)
        patch = noise.noise(co * spec["patch"])
        t = min(1.0, max(0.0, 0.62 * height + 0.38 * (normals[index].z * 0.5 + 0.5) + spec["vary"] * patch))
        upper = next((i for i in range(1, len(stops)) if t <= stops[i][0]), len(stops) - 1)
        (t0, *c0), (t1, *c1) = stops[upper - 1], stops[upper]
        mix = min(1.0, max(0.0, (t - t0) / (t1 - t0)))
        shade = 1.0 - spec["crease"] * min(1.0, crease[index] * spec.get("depth", 4.0))
        result[index] = tuple((a + (b - a) * mix) * shade for a, b in zip(c0, c1)) + (1.0,)
    return result


def decimate(obj, budget):
    """Collapse the mesh to ``budget`` triangles when it is more than 10 % above it."""
    triangles = shapes.tri_count(obj)
    if triangles <= budget * 1.1:
        return triangles
    modifier = obj.modifiers.new("decimate", "DECIMATE")
    modifier.ratio = budget / float(triangles)
    modifier.use_collapse_triangulate = True
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    return shapes.tri_count(obj)


def measure(obj):
    mesh = obj.data
    radius = max(math.hypot(v.co.x, v.co.y) for v in mesh.vertices)
    height = max(v.co.z for v in mesh.vertices) - min(v.co.z for v in mesh.vertices)
    return radius, height


def fit(obj, rotate, yaw, radius, height, shrink=1.0):
    """Turn, centre and scale ``obj`` into the footprint of the kit prop it replaces."""
    mesh = obj.data
    if rotate:
        mesh.transform(Euler([math.radians(angle) for angle in rotate], "XYZ").to_matrix().to_4x4())
    if yaw:
        mesh.transform(Matrix.Rotation(math.radians(yaw), 4, "Z"))
    kits.centre_footprint(obj)
    current_radius, current_height = measure(obj)
    scale = min(1.0, shrink) * min(radius / current_radius, HEIGHT_FACTOR * height / current_height)
    base = min(v.co.z for v in mesh.vertices)
    mesh.transform(Matrix.Scale(scale, 4) @ Matrix.Translation((0.0, 0.0, -base)))
    mesh.update()
    return measure(obj)


def base_color_image(material):
    """The image behind the Base Color input of an imported material (None without one)."""
    if material is None or not material.use_nodes:
        return None
    bsdf = next((node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        return None
    seen, queue = set(), [bsdf.inputs["Base Color"]]
    while queue:
        for link in queue.pop().links:
            node = link.from_node
            if node in seen:
                continue
            seen.add(node)
            if node.type == "TEX_IMAGE" and node.image is not None:
                return node.image
            queue.extend(node.inputs)
    return None


def to_linear(rgb, srgb):
    if not srgb:
        return rgb
    return np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)


def texture_palette(obj):
    """Per-vertex linear RGBA read from the base colour textures at the mesh's UVs."""
    mesh = obj.data
    if not mesh.uv_layers:
        raise RuntimeError(obj.name + " has no UV layer")
    loops = len(mesh.loops)
    uvs = np.empty(loops * 2, dtype=np.float32)
    mesh.uv_layers.active.data.foreach_get("uv", uvs)
    uvs = uvs.reshape(loops, 2)
    polygons = len(mesh.polygons)
    material_index = np.empty(polygons, dtype=np.int32)
    starts = np.empty(polygons, dtype=np.int32)
    totals = np.empty(polygons, dtype=np.int32)
    mesh.polygons.foreach_get("material_index", material_index)
    mesh.polygons.foreach_get("loop_start", starts)
    mesh.polygons.foreach_get("loop_total", totals)
    loop_material = np.zeros(loops, dtype=np.int32)
    for index in range(polygons):
        loop_material[starts[index]:starts[index] + totals[index]] = material_index[index]
    rgb = np.full((loops, 3), 0.8, dtype=np.float32)
    for index, slot in enumerate(obj.material_slots):
        image = base_color_image(slot.material)
        if image is None:
            continue
        width, height = image.size
        pixels = np.empty(width * height * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        pixels = pixels.reshape(height, width, 4)
        selected = loop_material == index
        x = np.clip(np.floor((uvs[selected, 0] % 1.0) * width), 0, width - 1).astype(np.int32)
        y = np.clip(np.floor((uvs[selected, 1] % 1.0) * height), 0, height - 1).astype(np.int32)
        rgb[selected] = to_linear(pixels[y, x, :3], not image.is_float)
    vertex = np.empty(loops, dtype=np.int32)
    mesh.loops.foreach_get("vertex_index", vertex)
    count = len(mesh.vertices)
    total = np.zeros((count, 3), dtype=np.float64)
    hits = np.zeros(count, dtype=np.float64)
    np.add.at(total, vertex, rgb)
    np.add.at(hits, vertex, 1.0)
    palette = total / np.maximum(hits, 1.0)[:, None]
    return [(float(r), float(g), float(b), 1.0) for r, g, b in palette]


def strip_textures(obj):
    mesh = obj.data
    mesh.materials.clear()
    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    for attribute in list(mesh.color_attributes):
        mesh.color_attributes.remove(attribute)


def analyze(entry, raw_dir):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obj = import_raw(raw_path(entry, raw_dir))
    mesh = obj.data
    radius, height = measure(obj)
    images = [base_color_image(slot.material) for slot in obj.material_slots]
    print("ANALYZE %s: %d vertices, %d triangles, radius %.3f, height %.3f, %d material(s), %d UV layer(s), textures %s" % (
        entry["id"], len(mesh.vertices), shapes.tri_count(obj), radius, height, len(obj.material_slots),
        len(mesh.uv_layers), [("%s %dx%d" % (image.name, image.size[0], image.size[1])) if image else None for image in images]))


def build(entry, raw_dir, out_dir, kit, samples):
    """Build one model into ``out_dir`` and return its manifest entry."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    node_name = "prop-%s-%s" % (entry["look"], entry["prop"])
    if node_name in kit:
        kit_radius, kit_height = kit[node_name]["radius"], kit[node_name]["height"]
    else:
        raise RuntimeError("the kit has no prop " + node_name)
    obj = import_raw(raw_path(entry, raw_dir))
    obj.name = node_name
    obj.data.name = node_name + "-mesh"
    reshape(obj, entry)
    if "detail" in entry:
        decimate(obj, entry["triangles"] * entry["detail"])
        sharpen(obj, entry["triangles"])
    else:
        decimate(obj, entry["triangles"])
    radius, height = fit(obj, entry.get("rotate", []), entry.get("yaw", 0), kit_radius, kit_height,
                         entry.get("scale", 1.0))
    tint = entry.get("tint", (1.0, 1.0, 1.0))
    palette = texture_palette(obj)
    if "despeckle" in entry:
        palette = despeckle(obj.data, palette, entry["despeckle"])
    if "foliage" in entry:
        obj.data.update()
        palette = foliage(obj.data, palette, entry["foliage"])
    palette = [(r * tint[0], g * tint[1], b * tint[2], a) for r, g, b, a in palette]
    strip_textures(obj)
    colors.write_attribute(obj.data, colors.PALETTE, palette)
    colors.set_ao_weight(obj, entry.get("ao", 0.7))
    obj.data.materials.append(materials.get(entry.get("kind", "matte")))
    obj.data.shade_smooth()
    plate = shapes.make_object("bake-plate-" + entry["id"],
                               [(-PLATE, -PLATE, 0), (PLATE, -PLATE, 0), (PLATE, PLATE, 0), (-PLATE, PLATE, 0)],
                               [(0, 1, 2, 3)], smooth=False)
    bpy.context.view_layer.update()
    bake.process([obj], samples=samples)
    bpy.data.objects.remove(plate, do_unlink=True)
    triangles = shapes.tri_count(obj)
    if triangles > entry["triangles"] * 1.1:
        raise RuntimeError("%s has %d triangles, the budget is %d" % (entry["id"], triangles, entry["triangles"]))
    if radius > kit_radius + 1e-6:
        raise RuntimeError("%s is wider than the kit prop: %.3f > %.3f" % (entry["id"], radius, kit_radius))
    if height > HEIGHT_FACTOR * kit_height + 1e-6:
        raise RuntimeError("%s is taller than %.1f times the kit prop: %.3f > %.3f" % (entry["id"], HEIGHT_FACTOR, height, kit_height))
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, entry["id"] + ".glb")
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    export.export_glb(path, [obj])
    document = export.glb_json(path)
    node = next(n for n in document["nodes"] if n.get("name") == node_name)
    primitive = document["meshes"][node["mesh"]]["primitives"][0]
    if "COLOR_0" not in primitive["attributes"]:
        raise RuntimeError(entry["id"] + " was exported without COLOR_0")
    data = open(path, "rb").read()
    result = {
        "id": entry["id"], "look": entry["look"], "prop": entry["prop"], "node": node_name,
        "model": os.path.basename(path), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest(),
        "triangles": export.glb_triangles(path), "radius": floor3(radius), "height": floor3(height),
        "kitRadius": kit_radius, "kitHeight": kit_height, "kind": entry.get("kind", "matte"),
    }
    print("MODEL %s: %d bytes, %d triangles, radius %.3f (kit %.3f), height %.3f (kit %.3f)" % (
        result["id"], result["bytes"], result["triangles"], radius, kit_radius, height, kit_height))
    return result


def main():
    args = parse_args()
    roster = load_json(os.path.join(HERE, "models.json"))["models"]
    only = [name for name in args.only.split(",") if name]
    if only:
        unknown = [name for name in only if name not in [entry["id"] for entry in roster]]
        if unknown:
            raise RuntimeError("unknown model id(s): " + ", ".join(unknown))
        roster = [entry for entry in roster if entry["id"] in only]
    if args.stage == "analyze":
        for entry in roster:
            analyze(entry, args.raw)
        return
    kit_manifest = load_json(args.kit_manifest)
    kit = {}
    for look, kit_entry in kit_manifest["kits"].items():
        for name, info in kit_entry["props"].items():
            kit["prop-%s-%s" % (look, name)] = info
    manifest_path = os.path.join(args.out, "manifest.json")
    manifest = {"version": 1, "generator": "assets/minigolf/models/build.py", "models": []}
    if only and os.path.exists(manifest_path):
        manifest = load_json(manifest_path)
    built = [build(entry, args.raw, args.out, kit, args.samples) for entry in roster]
    merged = {entry["id"]: entry for entry in manifest.get("models", [])}
    for entry in built:
        merged[entry["id"]] = entry
    order = [entry["id"] for entry in load_json(os.path.join(HERE, "models.json"))["models"]]
    models = [merged[key] for key in order if key in merged]
    manifest["models"] = models
    manifest["totalBytes"] = sum(entry["bytes"] for entry in models)
    os.makedirs(args.out, exist_ok=True)
    with open(manifest_path, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(manifest, handle, indent=2)
        handle.write("\n")
    print("PACK %s: %d model(s), %d bytes" % (args.out, len(models), manifest["totalBytes"]))


if __name__ == "__main__":
    main()
