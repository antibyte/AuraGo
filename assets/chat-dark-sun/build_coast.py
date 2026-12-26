"""Coast of the Dark Sun chat theme: basalt cliff with terrace and titan, shelf, needles and volcano, one picture per light.

Blender 5.3: blender -b --factory-startup -P build_coast.py -- --work DIR --statue FILE.glb --look
"""
import argparse
import hashlib
import json
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import coast_look as look
import coast_shapes as shape

ASPECT = 2.36                                   # the pictures are this wide, windows take a part of it
LAYERS = ("far", "coast", "shelf")
STATUE = dict(height=4.25, turn=-1.10)
SPHERE = dict(x=-9.1, y=24.35, z=10.35, r=2.42)
CELLS = {"far": (260, 24), "coast": (420, 190), "shelf": (190, 90)}
BOWL_LAYER = ["coast"] * 6 + ["shelf"]
CHANNELS = {
    "far": ["low", "high", "zenith", "horizon", "seam"],
    "coast": ["low", "high", "zenith", "horizon", "lava", "seam", "core", "fall"] + ["bowl%d" % i for i in range(6)],
    "shelf": ["low", "high", "zenith", "horizon", "lava", "seam", "bowl6"],
}
started = time.time()


def log(*what):
    print("[%5.0f s]" % (time.time() - started), *what, flush=True)


class Coast:
    def __init__(self, fine, statue, work):
        self.work, self.fine, self.rng, self.statue = work, fine, np.random.default_rng(12), statue
        self.m = {"basalt": look.basalt(), "far": look.basalt("far", "#141214", "#37312f", scale=6.0), "stone": look.basalt("stone", "#232021", "#5d564f", dressed=True),
                  "titan": look.basalt("titan", "#2a2726", "#6a625a", dressed=True, scale=0.8), "bronze": look.bronze(), "seam": look.seam()}
        self.glow = {}
        self.spots = []

    def source(self, name, *objects):
        self.glow.setdefault(name, []).extend(objects)

    def rock(self, layer, box, step):
        key = hashlib.sha1((open(shape.__file__, encoding="utf-8").read() + repr((layer, box, step, self.fine))).encode()).hexdigest()[:12]
        file = os.path.join(self.work, "rock-%s-%s.npz" % (layer, key))
        if os.path.exists(file):
            v, q, t, tops = (np.load(file)[k] for k in "vqts")
        else:
            v, q, t, tops = shape.columns(np.random.default_rng(31 if layer == "coast" else 57), layer, box, step, self.fine)
            np.savez(file, v=v, q=q, t=t, s=tops)
        look.mesh(layer, v, q, self.m["basalt"], layer, t)
        self.tops = getattr(self, "tops", {}) | {layer: tops}
        # Under the pillars: magma that shines through the gaps.
        x, y = np.meshgrid(np.arange(box[0], box[1], 0.16), np.arange(max(7, box[2]), box[3], 0.16), indexing="ij")
        h = shape.rock_height(layer, x, y)
        fall = np.minimum(*[shape.along(np.asarray(f), x, y)[0] for f in shape.FALLS]) if layer == "coast" else np.full(x.shape, 9.0)
        field = 0.9 * shape.smooth(1.3, 0.2, fall) + 1.1 * shape.smooth(0.9, 0.0, h) + 0.9 * shape.smooth(0.30, 0.55, shape.fbm(x * 0.45, y * 0.45, 3.0, 3, 91))
        i = np.arange(x.size).reshape(x.shape)
        q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
        q = q[(h.reshape(-1)[q] > -0.4).all(1)]
        z = np.minimum(h - 0.95, 2.6)
        o = look.mesh("seam-" + layer, np.stack([x, y, z], -1).reshape(-1, 3), q, self.m["seam"], layer, attribute=field.reshape(-1))
        self.source("seam", o)

    def buildings(self):
        rng = self.rng
        (fv, fq), (wv, wq) = shape.terrace(rng)
        look.mesh("floor", fv, fq, self.m["stone"], "coast")
        look.mesh("wall", wv, wq, self.m["stone"], "coast")
        v, q = shape.inlay()
        look.mesh("inlay", v, q, self.m["bronze"], "coast")
        mat, _ = look.glow("inlay-glow", 2.2)
        o = look.mesh("inlay-glow", v + (0, 0, 0.004), q, mat, "coast")
        self.source("core", o)
        v, q = shape.stairs(rng)
        look.mesh("stairs", v + 0.006 * shape.fbm(v[:, 0:1] * 5, v[:, 1:2] * 5, v[:, 2:3] * 5, 3, 4), q, self.m["stone"], "coast")

    def titan(self):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=self.statue)
        parts = [o for o in set(bpy.data.objects) - before if o.type == "MESH"]
        V, T, base = [], [], 0
        for o in parts:
            m = np.array(o.matrix_world)
            co = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
            o.data.vertices.foreach_get("co", co)
            o.data.calc_loop_triangles()
            tri = np.empty(len(o.data.loop_triangles) * 3, dtype=np.int32)
            o.data.loop_triangles.foreach_get("vertices", tri)
            V.append(co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]), T.append(tri.reshape(-1, 3) + base)
            base += len(V[-1])
        for o in set(bpy.data.objects) - before:
            bpy.data.objects.remove(o)
        v, t = np.vstack(V), np.vstack(T)
        lo, hi = v.min(0), v.max(0)
        k = STATUE["height"] / (hi[2] - lo[2])
        v = (v - ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2])) * k
        log("titan", len(v), "points, size", np.round((hi - lo) * k, 2).tolist())
        T0 = shape.TERRACE
        look.mesh("titan", v, np.empty((0, 4), int), self.m["titan"], "coast", t, at=(T0["x"], T0["y"], T0["z"] - 0.02), turn=STATUE["turn"])
        o = bpy.data.objects.new("core", bpy.data.lights.new("core", "POINT"))
        o.data.energy, o.data.shadow_soft_size = 420.0, 0.55
        o.location = (SPHERE["x"], SPHERE["y"], SPHERE["z"])
        bpy.context.scene.collection.objects.link(o)
        self.source("core", o)

    def fires(self):
        for i, (x, y, height, size) in enumerate(shape.BOWLS):
            layer = BOWL_LAYER[i]
            r = math.hypot(x - shape.TERRACE["x"], y - shape.TERRACE["y"])
            if layer == "coast" and r < shape.TERRACE["r"]:
                z = shape.TERRACE["z"] + 0.02
            else:
                tops = self.tops[layer]
                d = np.hypot(tops[:, 0] - x, tops[:, 1] - y)
                z = float(np.max(tops[d < 0.42, 2])) if (d < 0.42).any() else float(shape.rock_height(layer, x, y))
            turn = [0.3, 0.1, 0.2, 0.7, 0.5, 0.35, 0.2][i]
            v, q = shape.pillar(height)
            look.mesh("pillar", v, q, self.m["stone"], layer, at=(x, y, z), turn=turn)
            v, q = shape.bowl(size)
            look.mesh("bowl", v, q, self.m["bronze"], layer, at=(x, y, z + height))
            k = look.Graph("coals%d" % i)
            v, q = shape.lathe([(size * 0.92, 0), (size * 0.6, 0.05 * size), (0.0, 0.10 * size)], 48)
            v[:, 2] += 0.05 * size * shape.fbm(v[:, 0] * 9, v[:, 1] * 9, i, 3, 5)
            look.mesh("coals", v, q, k.principled(Base_Color=(0.02, 0.015, 0.012), Roughness=0.9), layer, at=(x, y, z + height + size * 0.50))
            o = bpy.data.objects.new("bowl%d" % i, bpy.data.lights.new("bowl%d" % i, "POINT"))
            o.data.energy, o.data.shadow_soft_size = 100.0, 0.16
            o.location = (x, y, z + height + size * 1.35)
            bpy.context.scene.collection.objects.link(o)
            self.source("bowl%d" % i, o)
            self.spots.append(dict(x=x, y=y, z=round(z + height + size * 0.52, 3), size=size, layer=layer))

    def lava(self):
        """The sea and the falls: only their light is in the pictures, the page draws them itself."""
        mat, _ = look.glow("sea", 0.42)
        n = 60
        x, y = np.meshgrid(np.linspace(-60, 60, n), np.linspace(3, 90, n), indexing="ij")
        i = np.arange(n * n).reshape(n, n)
        sea = look.mesh("sea", np.stack([x, y, 0 * x - 0.02], -1).reshape(-1, 3), np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4), mat, "sea")
        mat, _ = look.glow("fall", 14.0)
        falls = self.falls = [look.mesh("fall", *shape.ribbon(f), mat, "sea") for f in shape.FALLS]
        for o in (sea, *falls):
            o.visible_camera = False
            self.source("lava", o)
        # Nothing below the surface of the sea is ever seen.
        edge = look.mesh("edge", np.array([(-3000, 1, 0), (3000, 1, 0), (3000, 3000, 0), (-3000, 3000, 0)], float), np.array([[0, 1, 2, 3]]), mat, "edge")
        edge.is_holdout = True
        edge.visible_diffuse = edge.visible_glossy = edge.visible_transmission = edge.visible_shadow = edge.visible_volume_scatter = False
        # The sphere itself turns on the page. Here it only throws its shadow.
        for turn, tilt, r, wide in ((0.45, 0, 1.0, 0.06), (0.0, 1.35, 0.98, 0.10), (1.6, 0.4, 0.80, 0.03)):
            a = np.linspace(0, 2 * math.pi, 128, endpoint=False)
            v, q = shape.tube(np.stack([np.cos(a), 0 * a, np.sin(a)], 1) * SPHERE["r"] * r, SPHERE["r"] * wide, 8, True)
            o = look.mesh("shade", v, q, self.m["bronze"], "shade", at=(SPHERE["x"], SPHERE["y"], SPHERE["z"]))
            o.rotation_euler = (tilt, 0, turn)
            o.visible_camera = False

    def far(self):
        rng = np.random.default_rng(5)
        for k, (x, y, h, w) in enumerate(((-26, 210, 15, 3.4), (-20.5, 214, 22, 3.6), (-17, 208, 11, 2.6), (-12.5, 216, 6, 2.2), (52, 190, 12, 2.9), (57.5, 193, 25, 4.2), (62, 188, 15, 3.0), (67, 196, 8, 2.6), (118, 240, 26, 5.0), (127, 246, 15, 4.2),
                                          (-118, 250, 30, 6), (-128, 246, 18, 4.6), (-109, 246, 12, 4.0), (30, 330, 9, 3.4), (-60, 300, 8, 3.2), (-2, 380, 7, 3.0))):
            v, q = shape.needle(rng, h, w, seed=k * 7)
            look.mesh("needle", v, q, self.m["far"], "far", at=(x, y, 0))
        v, q, g = shape.volcano(125, 46)
        look.mesh("volcano", v, q, self.m["far"], "far", at=(150, 900, 0))
        o = look.mesh("volcano-glow", v + (0, 0, 0.4), q[(g[q] > 0.02).any(1)], self.m["seam"], "far", at=(150, 899.6, 0), attribute=g * 2.2)
        self.source("seam", o)
        ridge = np.linspace(-1500, 1500, 900)
        z = 26 * np.clip(0.35 + shape.fbm(ridge * 0.006, 0, 0, 5, 41), 0, 2) * shape.smooth(1500, 900, np.abs(ridge)) + 2
        v = np.concatenate([np.stack([ridge, np.full(900, 1500.0), np.full(900, -2.0)], 1), np.stack([ridge, np.full(900, 1530.0), z], 1)])
        i = np.arange(899)
        look.mesh("ridge", v, np.stack([i, i + 1, i + 901, i + 900], 1), self.m["far"], "far")

    def build(self):
        self.rock("coast", (-27, 6.4, 6.6, 33), 0.60)
        self.rock("shelf", (5.4, 18, 10, 25), 0.56)
        self.buildings()
        self.titan()
        self.fires()
        self.lava()
        self.far()
        log("built", len(bpy.data.objects), "objects")


def camera(scene, width, height, window=None):
    """window: part of the wide picture, x0, y0, x1, y1 from the lower left."""
    cam = bpy.data.cameras.new("chat")
    cam.sensor_fit, cam.sensor_height, cam.sensor_width = "VERTICAL", 24, 24
    cam.angle = 2 * math.atan(shape.HALF)
    cam.clip_start, cam.clip_end = 0.5, 4000
    cam.shift_y = 0.5 - shape.HORIZON
    o = bpy.data.objects.new("chat", cam)
    scene.collection.objects.link(o)
    o.location, o.rotation_euler = (0, 0, shape.EYE), (math.pi / 2, 0, 0)
    scene.camera = o
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = width, height, 100
    if window:
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = window
    return o


def bounds(objects, pad=0.02):
    lo, hi = np.array([9.0, 9.0]), np.array([-9.0, -9.0])
    for o in objects:
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        m = np.array(o.matrix_world)
        p = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        p = p[p[:, 1] > 1.0]
        u = np.stack([p[:, 0] / (shape.SPAN * p[:, 1]) / ASPECT + 0.5, (p[:, 2] - shape.EYE) / (shape.SPAN * p[:, 1]) + shape.HORIZON], 1)
        u = u[(u[:, 0] > -0.1) & (u[:, 0] < 1.1) & (u[:, 1] > -0.3)]
        if len(u):
            lo, hi = np.minimum(lo, u.min(0)), np.maximum(hi, u.max(0))
    lo, hi = np.clip(lo - (pad / ASPECT, pad), 0, 1), np.clip(hi + (pad / ASPECT, pad), 0, 1)
    return [float(x) for x in (*lo, *hi)]


def show(scene, layer):
    """Only this layer is seen, the others still throw light and shadow."""
    for o in scene.objects:
        if o.type == "MESH":
            o.visible_camera = o.get("layer") in (layer, "edge")


def depth(scene, layer, window):
    names = {o.name for o in scene.objects if o.type == "MESH" and o.get("layer") == layer and not o.name.startswith(("inlay-glow", "seam", "volcano-glow"))}
    for o in scene.objects:
        o.hide_viewport = o.name not in names and o.type == "MESH"
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    w, h = CELLS[layer]
    out = np.zeros((h, w), dtype=np.float32)
    eye = Vector((0, 0, shape.EYE))
    for j in range(h):
        v = window[1] + (window[3] - window[1]) * j / (h - 1)
        for i in range(w):
            u = window[0] + (window[2] - window[0]) * i / (w - 1)
            hit, at, *_ = scene.ray_cast(graph, eye, Vector(((u - 0.5) * ASPECT * shape.SPAN, 1.0, (v - shape.HORIZON) * shape.SPAN)).normalized())
            if hit:
                out[j, i] = at.y
    for o in scene.objects:
        o.hide_viewport = False
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True)
    ap.add_argument("--statue", required=True)
    ap.add_argument("--look", action="store_true")
    ap.add_argument("--mix", default="high=1.5,1.0,0.88,0.72;zenith=1.3,0.30,0.36,0.80;horizon=1.6,1.0,0.42,0.30;lava=0.30,1.0,0.30,0.06;seam=3.0,1.0,0.28,0.04;bowls=1.6,1.0,0.46,0.13")
    ap.add_argument("--layers", default="far,coast,shelf")
    ap.add_argument("--height", type=int, default=720)
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--window", default="0.12,0,0.88,1", help="part of the wide picture for --look")
    ap.add_argument("--name", default="look")
    ap.add_argument("--fine", type=float, default=0)
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
    os.makedirs(a.work, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    log("device", look.device(scene, a.samples))
    c = scene.cycles
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 6, 4, 3, 2, 4
    c.sample_clamp_indirect = 8.0
    c.use_adaptive_sampling, c.adaptive_threshold = True, 0.015 if not a.look else 0.05
    scene.render.use_persistent_data = True
    scene.render.film_transparent = True
    coast = Coast(a.fine or (0.6 if a.look else 1.0), a.statue, a.work)
    coast.build()
    lights = look.Lights(scene, coast.glow)
    scene.view_settings.view_transform, scene.view_settings.look = "Raw", "None"
    im = scene.render.image_settings
    im.file_format, im.color_depth, im.color_mode, im.exr_codec = "OPEN_EXR", "16", "RGBA", "ZIP"
    width = round(a.height * ASPECT)
    if a.look:
        window = [float(x) for x in a.window.split(",")]
        camera(scene, width, a.height, window)
        for o in scene.objects:
            if o.name.split(".")[0] in ("fall", "shade"):
                o.visible_camera = True
        total = None
        for part in a.mix.split(";"):
            name, values = part.split("=")
            k, r, g, b = [float(x) for x in values.split(",")]
            lights.use(*(["bowl%d" % i for i in range(7)] if name == "bowls" else [name]))
            file = os.path.join(a.work, a.name + "-" + name + ".exr")
            scene.render.filepath = file
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(file)
            w, h = img.size
            px = np.empty(w * h * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            px = px.reshape(h, w, 4)
            grey = px[..., :3] if name != "x" else px[..., :3]
            total = (0 if total is None else total) + grey * np.array([r, g, b]) * k
            log(name, "max %.2f mean %.4f" % (px[..., :3].max(), px[..., :3].mean()))
            bpy.data.images.remove(img)
        np.save(os.path.join(a.work, a.name + ".npy"), total[::-1].astype(np.float16))
        json.dump(dict(spots=coast.spots), open(os.path.join(a.work, "spots.json"), "w"))
        return
    book = dict(aspect=ASPECT, eye=shape.EYE, half=shape.HALF, horizon=shape.HORIZON, sphere=SPHERE, terrace=shape.TERRACE, bowls=coast.spots, keys=look.KEYS,
                falls=[np.round(shape.ribbon(f, 8)[0].reshape(120, 9, 3)[::3], 3).tolist() for f in shape.FALLS], layers=[])
    camera(scene, width, a.height)
    for layer in LAYERS:
        objects = [o for o in scene.objects if o.type == "MESH" and o.get("layer") == layer]
        window = bounds(objects)
        window = [math.floor(window[0] * width) / width, math.floor(window[1] * a.height) / a.height, math.ceil(window[2] * width) / width, math.ceil(window[3] * a.height) / a.height]
        entry = dict(name=layer, window=window, channels=CHANNELS[layer], cells=CELLS[layer])
        book["layers"].append(entry)
        if layer not in a.layers.split(","):
            continue
        np.save(os.path.join(a.work, layer + "-depth.npy"), depth(scene, layer, window))
        r = scene.render
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = window
        show(scene, layer)
        colour = 0.0
        for name in CHANNELS[layer]:
            lights.use("lava" if name == "fall" else name)
            for o in coast.falls:                          # where the falls can be seen past the pillars
                o.visible_camera = name == "fall"
            c.max_bounces = 0 if name == "fall" else 6
            r.filepath = os.path.join(a.work, "channel.exr")
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(r.filepath)
            px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
            img.pixels.foreach_get(px)
            px = px.reshape(img.size[1], img.size[0], 4)[::-1]
            bpy.data.images.remove(img)
            grey = px[..., :3] @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
            np.save(os.path.join(a.work, "%s-%s.npy" % (layer, name)), grey.astype(np.float16))
            if name in ("high", "zenith", "low"):
                colour = colour + px[..., :3]
            if name == "zenith":
                np.save(os.path.join(a.work, layer + "-alpha.npy"), px[..., 3].astype(np.float16))
            log(layer, name, "max %.2f mean %.4f" % (grey.max(), grey.mean()))
        np.save(os.path.join(a.work, layer + "-colour.npy"), colour.astype(np.float16))
    json.dump(book, open(os.path.join(a.work, "coast.json"), "w"))


main()
