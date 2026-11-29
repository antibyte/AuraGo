# StarTrader ship pipeline, step 3 (Blender 5.2 LTS, headless): mesh, baked textures, GLB and check pictures.
#
#   blender --background --factory-startup --python assets/startrader/build_ships.py -- \
#       --work <work dir of ship_carve.py> --out <glb dir> [--only ids] [--preview <png dir>] [--tris N]
#
# Per ship it reads <id>-field.npz and <id>-carve.json, turns the field into a mesh with OpenVDB, smooths and
# decimates it, unwraps it and bakes the registered views (top, side, front, rear) onto it by projecting them along
# the axes. It writes ship-<id>.glb (forward +Z, up +Y, metres, origin in the middle of the bounds, one mesh with
# one material "st_body" and an embedded colour texture), <id>-atlas-mask.png (livery mask in the same UV layout)
# and <id>-model.json (triangles, bounds, texture size) into the work folder.
#
# With --masks-only it builds nothing: it loads the finished GLB of each id from --out, paints it with its texture-layout
# livery mask (<id>-atlas-mask.png) as an unlit colour and renders the top and side masks through exactly the cameras of
# render_sprites, so that they are the picture's masks by projection (<id>-top.render.mask.png and
# <id>-side.render.mask.png). It touches neither the GLBs nor the pictures.
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

try:
    import openvdb as vdb
except ImportError:                                     # older builds name the module differently
    import pyopenvdb as vdb

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


WORK = arg("--work")
OUT = arg("--out")
PREVIEW = arg("--preview")
ONLY = [s for s in (arg("--only", "") or "").split(",") if s]
TRIS = int(arg("--tris", "0"))
VARCO = arg("--varco")                                  # folder with <id>.glb from VARCO image-to-3D (optional)
MASKS_ONLY = "--masks-only" in ARGV                    # project the texture-layout masks into the two pictures
TEXTURE = arg("--texture", "project")                   # "project": the painted views; "own": the model's texture
HULLS = ["sparrow", "mule", "drifter", "packhorse", "caravel", "leviathan", "argosy", "stiletto", "wasp", "corsair",
         "marauder", "lancer", "warden", "bastion"]
# triangle target and texture size by ship
TARGET = {"sparrow": (9000, 1024), "wasp": (9000, 1024), "lancer": (9000, 1024), "drifter": (10000, 1024),
          "mule": (10000, 1024), "corsair": (12000, 1536), "stiletto": (11000, 1536), "caravel": (13000, 1536),
          "packhorse": (14000, 1536), "warden": (14000, 1536), "marauder": (15000, 1536),
          "leviathan": (16000, 2048), "argosy": (17000, 2048), "bastion": (18000, 2048),
          "station-ring": (14000, 1536), "station-dock": (16000, 2048), "station-haven": (16000, 2048),
          "gate": (12000, 1536)}
PROPS = ("station-ring", "station-dock", "station-haven", "gate")
# VARCO models carry real detail: more triangles, texture size by how large the object is seen
VARCO_TARGET = {"sparrow": (14000, 1024), "wasp": (14000, 1024), "lancer": (14000, 1024), "drifter": (14000, 1024),
                "mule": (16000, 1024), "corsair": (18000, 1536), "stiletto": (18000, 1536),
                "caravel": (20000, 1536), "packhorse": (20000, 1536), "warden": (20000, 1536),
                "marauder": (22000, 1536), "leviathan": (24000, 2048), "argosy": (24000, 2048),
                "bastion": (26000, 2048), "station-ring": (16000, 1536), "station-dock": (18000, 2048),
                "station-haven": (18000, 2048), "gate": (14000, 1536)}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    return scene


def field_mesh(hid):
    data = np.load(os.path.join(WORK, "%s-field.npz" % hid))
    field = data["field"].astype(np.float32)             # [y top..bottom, x (+X..-X), z nose..tail]
    voxel = float(data["voxel"])
    ny, nx, nz = field.shape
    # OpenVDB index order (i, j, k) = (X, Y, Z) with +Y up and +Z at the nose; one empty voxel around the ship
    arr = np.zeros((nx + 2, ny + 2, nz + 2), np.float32)
    arr[1:-1, 1:-1, 1:-1] = np.transpose(field[::-1, ::-1, ::-1], (1, 0, 2))
    grid = vdb.FloatGrid()
    grid.copyFromArray(np.ascontiguousarray(arr))
    points, tris, quads = grid.convertToPolygons(isovalue=0.5, adaptivity=0.0)
    pts = np.asarray(points, np.float64)
    pts[:, 0] = (pts[:, 0] - 1 - (nx - 1) / 2.0) * voxel
    pts[:, 1] = (pts[:, 1] - 1 - (ny - 1) / 2.0) * voxel
    pts[:, 2] = (pts[:, 2] - 1 - (nz - 1) / 2.0) * voxel
    faces = [tuple(int(v) for v in f) for f in np.asarray(tris)] + [tuple(int(v) for v in f) for f in np.asarray(quads)]
    # ship space (X left, Y up, Z nose) -> Blender (x, y, z) = (X, -Z, Y)
    verts = [(float(p[0]), float(-p[2]), float(p[1])) for p in pts]
    mesh = bpy.data.meshes.new("ship-" + hid)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("hull", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def picture_mask(path, n=128):
    """Alpha of a registered picture as an n x n boolean grid (row 0 = top of the picture)."""
    image = bpy.data.images.load(path, check_existing=True)
    w, h = image.size
    alpha = np.array(image.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, 3]
    ys = (np.arange(n) * h / n).astype(int)
    xs = (np.arange(n) * w / n).astype(int)
    return alpha[np.ix_(ys, xs)] > 0.5


def splat(u, v, n=128):
    """Points with u (to the right) and v (downwards) in 0..1 as a filled-in n x n boolean grid."""
    grid = np.zeros((n, n), bool)
    grid[np.clip((v * (n - 1)).round().astype(int), 0, n - 1), np.clip((u * (n - 1)).round().astype(int), 0, n - 1)] = True
    out = grid.copy()
    out[1:, :] |= grid[:-1, :]
    out[:-1, :] |= grid[1:, :]
    out[:, 1:] |= grid[:, :-1]
    out[:, :-1] |= grid[:, 1:]
    return out


def rotations():
    """The 24 rotations that map axes onto axes."""
    out = []
    for perm in ((0, 1, 2), (0, 2, 1), (1, 0, 2), (1, 2, 0), (2, 0, 1), (2, 1, 0)):
        for sx in (1, -1):
            for sy in (1, -1):
                for sz in (1, -1):
                    m = np.zeros((3, 3))
                    m[0, perm[0]], m[1, perm[1]], m[2, perm[2]] = sx, sy, sz
                    if np.linalg.det(m) > 0:
                        out.append(m)
    return out


def import_joined(path):
    """A model file as one mesh object with its transforms applied; nothing else it brought stays in the scene."""
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    fresh = [o for o in bpy.context.scene.objects if o not in before]
    meshes = [o for o in fresh if o.type == "MESH"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for other in [o for o in bpy.context.scene.objects if o not in before and o != obj]:
        bpy.data.objects.remove(other, do_unlink=True)
    return obj


def varco_mesh(hid, meta, path):
    """A VARCO model turned and scaled so that its outlines fit the registered top, side and front pictures."""
    obj = import_joined(path)
    mesh = obj.data
    co = np.array([v.co[:] for v in mesh.vertices])
    # sample points over the surface so that large triangles do not leave holes in the outlines
    tris = np.array([p.vertices[:3] for p in mesh.polygons if len(p.vertices) >= 3])
    rng = np.random.default_rng(7)
    pick = rng.integers(0, len(tris), 300000)
    w = rng.random((len(pick), 3))
    w /= w.sum(axis=1, keepdims=True)
    pts = (co[tris[pick]] * w[:, :, None]).sum(axis=1)
    size = meta["size"]
    target = np.array([size["width"], size["height"], size["length"]])
    masks = {v: picture_mask(os.path.join(WORK, "%s-%s.tex.png" % (hid, v))) for v in ("top", "side", "front")}
    best = None
    for rot in rotations():
        p = pts @ rot.T                                   # ship space: X left, Y up, Z nose
        lo, hi = p.min(axis=0), p.max(axis=0)
        ext = np.maximum(hi - lo, 1e-6)
        q = (p - lo) / ext
        shape = float(np.abs(np.log((ext / ext[2]) / (target / target[2]))).sum())
        score = 0.0
        for view, u, v in (("top", 1 - q[:, 0], 1 - q[:, 2]), ("side", 1 - q[:, 2], 1 - q[:, 1]),
                           ("front", 1 - q[:, 0], 1 - q[:, 1])):
            got = splat(u, v)
            score += float((got & masks[view]).sum()) / max(1.0, float((got | masks[view]).sum()))
        score -= 0.6 * shape
        if best is None or score > best[0]:
            best = (score, rot, lo, ext, shape)
    score, rot, lo, ext, shape = best
    p = co @ rot.T
    # the model keeps its own proportions: one scale for all axes, so that its length is the ship's length.
    # Its width and height replace the ones measured from the paintings (the pictures are rendered from it).
    stretch = np.full(3, target[2] / ext[2])
    p = (p - lo - ext / 2.0) * stretch
    size["width"], size["height"] = round(float(ext[0] * stretch[0]), 3), round(float(ext[1] * stretch[1]), 3)
    for v, c in zip(mesh.vertices, p):
        v.co = (float(c[0]), float(-c[2]), float(c[1]))    # ship (X, Y, Z) -> Blender (X, -Z, Y)
    if np.linalg.det(rot) < 0:
        mesh.flip_normals()
    mesh.update()
    obj.name = "hull"
    print("VARCO", hid, "fit score %.3f shape error %.3f" % (score, shape), "stretch", [round(float(x), 3) for x in stretch])
    return obj


def mesh_engines(obj, count):
    """Nozzles of a real model: clusters of the rearmost vertices, as [x, y, z, radius] in ship space."""
    if count < 1:
        return []
    co = np.array([v.co[:] for v in obj.data.vertices])
    ship = np.stack([co[:, 0], co[:, 2], -co[:, 1]], axis=1)          # Blender (x, y, z) -> ship (X, Y, Z)
    length = ship[:, 2].max() - ship[:, 2].min()
    tail = ship[ship[:, 2] < ship[:, 2].min() + 0.05 * length]
    if len(tail) < count * 4:
        return []
    order = np.argsort(tail[:, 0] * 3.0 + tail[:, 1])
    seeds = order[((np.arange(count) + 0.5) * len(tail) / count).astype(int)]
    centres = tail[seeds, :2].copy()
    for _ in range(24):
        d = ((tail[:, None, :2] - centres[None, :, :]) ** 2).sum(axis=2)
        label = d.argmin(axis=1)
        for k in range(count):
            if (label == k).any():
                centres[k] = tail[label == k, :2].mean(axis=0)
    out = []
    for k in range(count):
        pts = tail[label == k]
        if not len(pts):
            continue
        radius = float(np.sqrt(((pts[:, :2] - centres[k]) ** 2).sum(axis=1)).mean())
        out.append([round(float(centres[k, 0]), 3), round(float(centres[k, 1]), 3), round(float(pts[:, 2].min()), 3),
                    round(max(radius, 0.02 * length), 3)])
    out.sort(key=lambda e: (-e[0], -e[1]))
    return out


def own_texture(obj):
    """The colour image a VARCO model brings with it."""
    for mat in obj.data.materials:
        if mat and mat.use_nodes:
            for node in mat.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image:
                    return node.image
    return None


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)


def tidy(obj, target, smooth=3):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.calc_volume(signed=True) < 0:                  # the field is high inside: normals must point outwards
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    for _ in range(smooth):                              # melt the voxel steps
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    activate(obj)
    count = len(obj.data.polygons)
    if count > target:
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = target / count
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    return len(obj.data.polygons)


def unwrap(obj):
    activate(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")


def projection_tree(mat, hid, meta, kind):
    """Node colour of the projected pictures ('tex') or of their livery masks ('mask')."""
    size = meta["size"]
    w, h, length = size["width"], size["height"], size["length"]
    nt = mat.node_tree
    nodes, links = nt.nodes, nt.links
    coord = nodes.new("ShaderNodeTexCoord")
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(coord.outputs["Object"], sep.inputs[0])
    geo = nodes.new("ShaderNodeNewGeometry")
    tr = nodes.new("ShaderNodeVectorTransform")
    tr.vector_type = "NORMAL"
    tr.convert_from, tr.convert_to = "WORLD", "OBJECT"
    links.new(geo.outputs["Normal"], tr.inputs[0])
    nsep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(tr.outputs[0], nsep.inputs[0])

    def math_node(op, a, b=None):
        n = nodes.new("ShaderNodeMath")
        n.operation = op
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                links.new(v, n.inputs[i])
        return n.outputs[0]

    def uv(u_socket, u_scale, v_socket, v_scale):
        comb = nodes.new("ShaderNodeCombineXYZ")
        links.new(math_node("ADD", math_node("MULTIPLY", u_socket, u_scale), 0.5), comb.inputs[0])
        links.new(math_node("ADD", math_node("MULTIPLY", v_socket, v_scale), 0.5), comb.inputs[1])
        return comb.outputs[0]

    # Blender object space: x = X, y = -Z (nose at -y), z = Y. Picture column 0 is the ship's left (+X).
    bx, by, bz = sep.outputs[0], sep.outputs[1], sep.outputs[2]
    uvs = {
        "top": uv(bx, -1.0 / w, by, -1.0 / length),      # u = 0.5 - X/W, v = 0.5 + Z/L
        "side": uv(by, 1.0 / length, bz, 1.0 / h),       # u = 0.5 - Z/L, v = 0.5 + Y/H
        "front": uv(bx, -1.0 / w, bz, 1.0 / h),          # u = 0.5 - X/W, v = 0.5 + Y/H
        "rear": uv(bx, -1.0 / w, bz, 1.0 / h),
    }

    def picture(view):
        path = os.path.join(WORK, "%s-%s.%s.png" % (hid, view, kind))
        if not os.path.exists(path):
            return None
        node = nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(path, check_existing=True)
        node.extension = "EXTEND"
        if kind == "mask":
            node.image.colorspace_settings.name = "Non-Color"
        links.new(uvs[view], node.inputs[0])
        return node.outputs[0]

    def lerp(a, b, t):
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        if isinstance(t, float):
            mix.inputs[0].default_value = t
        else:
            links.new(t, mix.inputs[0])
        for socket, v in ((6, a), (7, b)):
            if isinstance(v, tuple):
                mix.inputs[socket].default_value = v
            else:
                links.new(v, mix.inputs[socket])
        return mix.outputs[2]

    nx, ny, nz = nsep.outputs[0], nsep.outputs[1], nsep.outputs[2]

    def weight(v):
        return math_node("POWER", math_node("ABSOLUTE", v), 8.0)

    w_side, w_tb, w_fb = weight(nx), weight(nz), weight(ny)
    up = math_node("GREATER_THAN", nz, 0.0)
    fwd = math_node("LESS_THAN", ny, 0.0)
    dark = (0.0, 0.0, 0.0, 1.0) if kind == "mask" else (0.055, 0.05, 0.045, 1.0)
    top = picture("top")
    under = top if kind == "mask" else lerp((0.0, 0.0, 0.0, 1.0), top, 0.55)     # the underside lies in shadow
    top_bottom = lerp(under, top, up)
    rear = picture("rear")
    front_back = lerp(rear if rear is not None else dark, picture("front"), fwd)
    mix1 = lerp(picture("side"), top_bottom, math_node("DIVIDE", w_tb, math_node("ADD", w_side, w_tb)))
    total = math_node("ADD", math_node("ADD", w_side, w_tb), w_fb)
    return lerp(mix1, front_back, math_node("DIVIDE", w_fb, total))


def bake(obj, hid, meta, size):
    """Bake the projected pictures and their masks into two images that share the mesh's UV layout."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.render.bake.margin = 10
    scene.render.bake.use_clear = True
    results = {}
    for kind in ("tex", "mask"):
        mat = bpy.data.materials.new("bake-" + kind)
        mat.use_nodes = True
        nt = mat.node_tree
        for node in list(nt.nodes):
            nt.nodes.remove(node)
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(emit.outputs[0], out.inputs[0])
        nt.links.new(projection_tree(mat, hid, meta, kind), emit.inputs[0])
        image = bpy.data.images.new("%s-atlas-%s" % (hid, kind), size, size, alpha=False)
        if kind == "mask":
            image.colorspace_settings.name = "Non-Color"
        target = nt.nodes.new("ShaderNodeTexImage")
        target.image = image
        nt.nodes.active = target
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        activate(obj)
        bpy.ops.object.bake(type="EMIT")
        path = os.path.join(WORK, "%s-atlas-%s.png" % (hid, kind))
        image.filepath_raw = path
        image.file_format = "PNG"
        image.save()
        results[kind] = (image, path)
    return results


def body_material(obj, image):
    mat = bpy.data.materials.new("st_body")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = 0.62
    bsdf.inputs["Metallic"].default_value = 0.0
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    nt.links.new(tex.outputs[0], bsdf.inputs["Base Color"])
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def add_empties(meta):
    made = []
    for i, (x, y, z, _r) in enumerate(meta.get("engines", [])):
        empty = bpy.data.objects.new("engine_%d" % i, None)
        empty.location = (x, -z, y)
        bpy.context.scene.collection.objects.link(empty)
        made.append(empty)
    return made


def export_glb(path, objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    options = dict(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                   export_materials="EXPORT", export_image_format="WEBP", export_image_quality=80,
                   export_normals=True, export_texcoords=True, export_tangents=False, export_extras=False,
                   export_cameras=False, export_lights=False, export_animations=False, export_skins=False,
                   export_morph=False)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    bpy.ops.export_scene.gltf(**{k: v for k, v in options.items() if k in props})


def render_views(hid, meta, out_dir):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.72, 0.74, 0.8, 1.0)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    scene.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.6
    sun.rotation_euler = (math.radians(52), math.radians(8), math.radians(-38))
    scene.collection.objects.link(sun)
    size = meta["size"]
    span = max(size["length"], size["width"], size["height"])
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam

    def look(pos, ortho=None):
        cam.location = pos
        cam.rotation_euler = (-Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        cam.data.clip_end = span * 30
        if ortho:
            cam.data.type = "ORTHO"
            cam.data.ortho_scale = ortho
        else:
            cam.data.type = "PERSP"
            cam.data.lens = 85

    shots = {
        "hero": ((span * 1.5, -span * 1.9, span * 1.0), None, (1280, 800)),
        "chase": ((-span * 0.5, span * 2.3, span * 1.15), None, (1280, 800)),
        "topcheck": ((0.0, -0.001, span * 6), span * 1.06, (640, 640)),
    }
    for name, (pos, ortho, (rw, rh)) in shots.items():
        look(pos, ortho)
        scene.render.resolution_x, scene.render.resolution_y = rw, rh
        scene.render.filepath = os.path.join(out_dir, "%s-%s.png" % (hid, name))
        bpy.ops.render.render(write_still=True)


def render_sprites(hid, meta, tag="render"):
    """Top and side pictures of the finished model, framed exactly on its bounds (nose up / nose left). The cameras
    are the single definition of the picture's registration: masks_only renders through this same function."""
    scene = bpy.context.scene
    size = meta["size"]
    w, h, length = size["width"], size["height"], size["length"]
    span = max(w, h, length)
    cam = scene.camera
    cam.data.type = "ORTHO"
    cam.data.clip_end = span * 30
    sun = bpy.data.objects.get("sun")
    if sun:
        sun.data.energy = 1.1
        sun.rotation_euler = (math.radians(18), math.radians(-14), 0.0)      # nearly from above: no side drama
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = 1.05
    views = {
        "top": ((0.0, 0.0, span * 6), (0.0, 0.0, math.pi), w, length),
        "side": ((span * 6, 0.0, 0.0), (math.pi / 2, 0.0, math.pi / 2), length, h),
    }
    for name, (pos, rot, wide, tall) in views.items():
        cam.location = pos
        cam.rotation_euler = rot
        cam.data.ortho_scale = max(wide, tall)
        if wide >= tall:
            scene.render.resolution_x, scene.render.resolution_y = 1024, max(8, round(1024 * tall / wide))
        else:
            scene.render.resolution_x, scene.render.resolution_y = max(8, round(1024 * wide / tall)), 1024
        scene.render.filepath = os.path.join(WORK, "%s-%s.%s.png" % (hid, name, tag))
        bpy.ops.render.render(write_still=True)


def masks_only(hid):
    """The masks of the top and side pictures as projections: the finished model, painted with its texture-layout
    livery mask as an unlit colour (red zone A, green zone B, blue glow), seen through the cameras of render_sprites."""
    info = json.load(open(os.path.join(WORK, "%s-model.json" % hid), encoding="utf-8"))
    glb = os.path.join(OUT, ("ship-%s.glb" if hid in HULLS else "%s.glb") % hid)
    mask_png = os.path.join(WORK, "%s-atlas-mask.png" % hid)
    if not (os.path.exists(glb) and os.path.exists(mask_png)):
        print("SKIP masks", hid, "(needs", glb, "and", mask_png, ")")
        return
    scene = reset()
    obj = import_joined(glb)
    mat = bpy.data.materials.new("mask")
    mat.use_nodes = True
    nt = mat.node_tree
    for node in list(nt.nodes):
        nt.nodes.remove(node)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(mask_png, check_existing=True)
    tex.image.colorspace_settings.name = "Non-Color"
    tex.interpolation = "Linear"
    nt.links.new(tex.outputs[0], emit.inputs[0])
    nt.links.new(emit.outputs[0], out.inputs[0])
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.dither_intensity = 0.0
    scene.view_settings.view_transform = "Raw"           # a mask is data: no display curve between its values and the PNG
    scene.world = bpy.data.worlds.new("w")
    scene.world.use_nodes = True
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    render_sprites(hid, {"size": info["size"]}, "render.mask")
    print("MASKED", hid, info["size"])


def build(hid):
    reset()
    meta = json.load(open(os.path.join(WORK, "%s-carve.json" % hid), encoding="utf-8"))
    target, tex_size = TARGET.get(hid, (12000, 1536))
    varco = os.path.join(VARCO, hid + ".glb") if VARCO else ""
    from_varco = bool(varco and os.path.exists(varco))
    if from_varco:
        target, tex_size = VARCO_TARGET.get(hid, (target, tex_size))
        obj = varco_mesh(hid, meta, varco)
        own = own_texture(obj)
        tris = tidy(obj, TRIS or target, smooth=0)
        meta["engines"] = mesh_engines(obj, len(meta.get("engines", [])))
        if TEXTURE == "own" and own is not None:
            # keep the model's UVs and picture; the livery mask is derived from this picture afterwards
            own.scale(tex_size, tex_size)
            own.filepath_raw = os.path.join(WORK, "%s-atlas-tex.png" % hid)
            own.file_format = "PNG"
            own.save()
            body_material(obj, own)
        else:
            unwrap(obj)
            baked = bake(obj, hid, meta, tex_size)
            body_material(obj, baked["tex"][0])
    else:
        obj = field_mesh(hid)
        tris = tidy(obj, TRIS or target)
        unwrap(obj)
        baked = bake(obj, hid, meta, tex_size)
        body_material(obj, baked["tex"][0])
    empties = add_empties(meta)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        render_views(hid, meta, PREVIEW)
        if from_varco:
            render_sprites(hid, meta)
    os.makedirs(OUT, exist_ok=True)
    glb = os.path.join(OUT, ("%s.glb" if hid in PROPS else "ship-%s.glb") % hid)
    export_glb(glb, [obj] + empties)
    co = np.array([v.co[:] for v in obj.data.vertices])
    info = {"id": hid, "file": os.path.basename(glb), "triangles": tris, "texture": tex_size,
            "source": "varco" if from_varco else "views",
            "bytes": os.path.getsize(glb), "engines": meta.get("engines", []), "size": meta["size"],
            # Blender (x, y, z) -> ship (X, Y, Z) = (x, z, -y)
            "bounds": {"min": [round(float(co[:, 0].min()), 3), round(float(co[:, 2].min()), 3),
                               round(float(-co[:, 1].max()), 3)],
                       "max": [round(float(co[:, 0].max()), 3), round(float(co[:, 2].max()), 3),
                               round(float(-co[:, 1].min()), 3)]}}
    with open(os.path.join(WORK, "%s-model.json" % hid), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(info, fh, indent=1)
    print("BUILT", hid, "tris", tris, "bytes", info["bytes"], "engines", len(info["engines"]))


if __name__ == "__main__":
    for hull_id in (ONLY or (HULLS + list(PROPS) if MASKS_ONLY else HULLS)):
        if MASKS_ONLY:
            masks_only(hull_id)
        else:
            build(hull_id)
