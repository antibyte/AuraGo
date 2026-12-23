"""Aura Drift car textures and GLB packing (Python 3 with Pillow and numpy, MIT, AuraGo contributors).

    py -3 build_textures.py --raw DIR --work DIR --out DIR [--cars cars.json] [--manifest-only] [ids...]

Takes the texture-less GLB WORK/<id>-geo.glb and WORK/<id>-polys.json of build_geometry.py and the raw Tripo
GLB RAW/<id>.glb and writes OUT/car-<id>.glb with three embedded WebP images (2048 px base colour whose alpha is
the livery mask, 1024 px normal map, 512 px occlusion/roughness/metalness) and the materials paint, tyre, trim,
head_light, brake_light and well. Then OUT/manifest.json is rewritten for every car-<id>.glb found in OUT.
The livery mask: alpha 0.5 keeps the texel, 1.0 turns it into paint (livery colour times the neutralised
texel); the GLB materials stay opaque and the runtime reads the alpha only as a mask.
"""

import argparse
import hashlib
import io
import json
import os
import re
import struct

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
BASE, NORM, ORM = 2048, 1024, 512
ROBE = (0.29, 0.35)
GLASS = (0.66, 0.76)


def glb(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    g = json.loads(b[20 : 20 + n])
    return g, b[20 + n + 8 :]


def src_images(raw, car):
    g, bin_ = glb(os.path.join(raw, car + ".glb"))
    out = {}
    for im in g["images"]:
        v = g["bufferViews"][im["bufferView"]]
        o = v.get("byteOffset", 0)
        k = re.sub(".*_", "", im["name"])
        out[k] = Image.open(io.BytesIO(bin_[o : o + v["byteLength"]]))
    return out


def polymask(polys, size):
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    for p in polys:
        q = [(u * size, (1 - v) * size) for u, v in p]
        d.polygon(q, fill=255, outline=255)
    return m


def webp(im, q, **k):
    b = io.BytesIO()
    im.save(b, "WEBP", quality=q, method=6, exact=True, **k)
    return b.getvalue()


def smooth(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def run(car, C, raw, work, out_dir):
    P = C[car]
    I = src_images(raw, car)
    polys = json.load(open(os.path.join(work, f"{car}-polys.json")))
    rgb = np.asarray(I["basecolor"].convert("RGB").resize((BASE, BASE), Image.LANCZOS), np.float32) / 255
    mx = rgb.max(2)
    mn = rgb.min(2)
    d = mx - mn + 1e-6
    sat = d / (mx + 1e-6)
    r, gg, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    h = np.where(mx == r, ((gg - b) / d) % 6, np.where(mx == gg, (b - r) / d + 2, (r - gg) / d + 4)) / 6
    h0, h1 = P["hue"]
    s = 0.018
    inh = (
        (smooth(h, h0 - s, h0) * (1 - smooth(h, h1, h1 + s)))
        if h0 < h1
        else np.maximum(smooth(h, h0 - s, h0), 1 - smooth(h, h1, h1 + s))
    )
    m = inh * smooth(sat, 0.28, 0.5) * smooth(mx, 0.03, 0.1)
    if car == "couch":  # robe and leather share their hue; the terry cloth is rougher than the leather
        ro = (
            np.asarray(
                I["rm"].convert("RGB").resize((BASE, BASE), Image.LANCZOS).filter(ImageFilter.MedianFilter(5)),
                np.float32,
            )[..., 1]
            / 255
        )
        reg = np.asarray(polymask(polys["man"], BASE).filter(ImageFilter.MaxFilter(5)), np.float32) / 255
        m *= 1 - reg * smooth(ro, ROBE[0], ROBE[1])
        print("rough percentiles in region", np.percentile(ro[reg > 0.5], [5, 25, 50, 75, 95]).round(3))
    elif polys.get("man"):
        m *= 1 - np.asarray(polymask(polys["man"], BASE).filter(ImageFilter.MaxFilter(5)), np.float32) / 255
    glass = np.zeros_like(m)
    if polys.get("glass"):  # a window the generator painted: only its darker texels, the bodywork around it stays
        reg = np.asarray(polymask(polys["glass"], BASE).filter(ImageFilter.MaxFilter(3)), np.float32) / 255
        lo, hi = P.get("glassLevel", GLASS)
        glass = reg * (1 - smooth(mx, lo, hi))
        m = m * (1 - glass)
    lens = np.asarray(polymask(polys["head"] + polys["brake"], BASE), np.float32) / 255
    m *= 1 - lens
    ref = np.median(mx[m > 0.9])
    v = np.clip(mx / ref, 0, 1.0) ** 0.85  # shading of the paint without its colour
    out = m[..., None] * v[..., None] + (1 - m[..., None]) * rgb
    if polys.get("glass"):
        k = glass[..., None]
        tint = np.array([0.026, 0.030, 0.036]) + 0.05 * np.clip((mx[..., None] - 0.35) / 0.3, 0, 1)
        out = out * (1 - k) + k * tint
    if polys["brake"]:
        bk = np.asarray(polymask(polys["brake"], BASE), np.float32)[..., None] / 255
        lum = rgb.mean(2, keepdims=True)
        hot = np.clip((rgb.max(2, keepdims=True) - 0.12) * 1.5, 0, 1)
        red = np.concatenate([0.10 + 0.85 * hot, 0.01 + 0.10 * hot**2, 0.01 + 0.07 * hot**2], 2)
        out = out * (1 - bk) + bk * red
    a = 0.5 + 0.5 * m
    base = Image.fromarray((np.clip(np.dstack([out, a]), 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")
    nrm = I["normal"].convert("RGB").resize((NORM, NORM), Image.LANCZOS)
    rm = np.asarray(I["rm"].convert("RGB").resize((ORM, ORM), Image.LANCZOS), np.float32) / 255
    rm[..., 0] = 1
    if polys.get("glass"):
        k = np.asarray(Image.fromarray((glass * 255).astype(np.uint8)).resize((ORM, ORM), Image.BOX), np.float32) / 255
        rm[..., 1] = rm[..., 1] * (1 - k) + k * 0.2
        rm[..., 2] *= 1 - k
    orm = Image.fromarray((rm * 255).astype(np.uint8), "RGB")
    g, bin_ = glb(os.path.join(work, f"{car}-geo.glb"))
    bin_ = bytearray(bin_[: g["buffers"][0]["byteLength"]])
    g["images"] = []
    g["textures"] = []
    g["samplers"] = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    for name, data in (("base", webp(base, 86, alpha_quality=90)), ("normal", webp(nrm, 84)), ("orm", webp(orm, 80))):
        while len(bin_) % 4:
            bin_.append(0)
        g["bufferViews"].append({"buffer": 0, "byteOffset": len(bin_), "byteLength": len(data)})
        bin_ += data
        g["images"].append(
            {"bufferView": len(g["bufferViews"]) - 1, "mimeType": "image/webp", "name": f"car-{car}-{name}"}
        )
        i = len(g["images"]) - 1
        g["textures"].append({"sampler": 0, "extensions": {"EXT_texture_webp": {"source": i}}})
    while len(bin_) % 4:
        bin_.append(0)
    tex = lambda i: {"index": i}
    full = dict(
        pbrMetallicRoughness={
            "baseColorTexture": tex(0),
            "metallicRoughnessTexture": tex(2),
            "metallicFactor": 1,
            "roughnessFactor": 1,
        },
        normalTexture=tex(1),
    )
    for mt in g["materials"]:
        n = mt["name"]
        mt.clear()
        mt["name"] = n
        if n in ("paint", "tyre", "trim_map"):
            mt.update(json.loads(json.dumps(full)))
            mt["name"] = "trim" if n == "trim_map" else n
        elif n == "head_light":
            mt.update(
                pbrMetallicRoughness={"baseColorTexture": tex(0), "metallicFactor": 0, "roughnessFactor": 0.18},
                emissiveTexture=tex(0),
                emissiveFactor=[1, 0.97, 0.9],
            )
        elif n == "brake_light":
            mt.update(
                pbrMetallicRoughness=(
                    {"baseColorFactor": [0.5, 0.01, 0.01, 1], "metallicFactor": 0, "roughnessFactor": 0.2}
                    if car == "couch"
                    else {"baseColorTexture": tex(0), "metallicFactor": 0, "roughnessFactor": 0.2}
                ),
                emissiveFactor=[1, 0.08, 0.05],
            )
        elif n == "trim":
            mt.update(
                pbrMetallicRoughness={
                    "baseColorFactor": [0.012, 0.012, 0.013, 1],
                    "metallicFactor": 0,
                    "roughnessFactor": 0.95,
                }
            )
            mt["name"] = "well"
        if n == "brake_light" and car != "couch":
            mt["emissiveTexture"] = tex(0)
        mt["doubleSided"] = False
    g["extensionsUsed"] = sorted(
        set(g.get("extensionsUsed", []) + ["EXT_texture_webp"]) - {"KHR_materials_specular", "KHR_materials_ior"}
    )
    g["extensionsRequired"] = ["EXT_texture_webp"]
    g["buffers"][0]["byteLength"] = len(bin_)
    g["asset"] = {"version": "2.0", "generator": "AuraGo Aura Drift car kit"}
    j = json.dumps(g, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    path = os.path.join(out_dir, f"car-{car}.glb")
    open(path, "wb").write(
        struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(bin_))
        + struct.pack("<II", len(j), 0x4E4F534A)
        + j
        + struct.pack("<II", len(bin_), 0x004E4942)
        + bytes(bin_)
    )
    print(
        car,
        "GLB",
        round((28 + len(j) + len(bin_)) / 1e6, 2),
        "MB; images",
        [round(g["bufferViews"][i["bufferView"]]["byteLength"] / 1e3) for i in g["images"]],
        "paint share",
        round(float((m > 0.5).mean()), 3),
    )
    base.convert("RGB").resize((512, 512)).save(os.path.join(work, f"{car}-base.jpg"))


def identity():
    return [[1.0 if i == j else 0.0 for j in range(4)] for i in range(4)]


def node_matrix(node):
    """4x4 (row major) of a node's translation, rotation and scale."""
    tx, ty, tz = node.get("translation", (0, 0, 0))
    x, y, z, w = node.get("rotation", (0, 0, 0, 1))
    sx, sy, sz = node.get("scale", (1, 1, 1))
    r = [
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ]
    return [
        [r[0][0] * sx, r[0][1] * sy, r[0][2] * sz, tx],
        [r[1][0] * sx, r[1][1] * sy, r[1][2] * sz, ty],
        [r[2][0] * sx, r[2][1] * sy, r[2][2] * sz, tz],
        [0.0, 0.0, 0.0, 1.0],
    ]


def node_bounds(doc, index, own):
    """(min, max) of the meshes under a node; ``own`` applies the node's own transform."""
    low, high = [1e9] * 3, [-1e9] * 3

    def walk(i, parent, use):
        node = doc["nodes"][i]
        m = node_matrix(node) if use else identity()
        m = [[sum(parent[a][k] * m[k][b] for k in range(4)) for b in range(4)] for a in range(4)]
        if "mesh" in node:
            for prim in doc["meshes"][node["mesh"]]["primitives"]:
                acc = doc["accessors"][prim["attributes"]["POSITION"]]
                for corner in range(8):
                    p = [acc["max"][a] if corner >> a & 1 else acc["min"][a] for a in range(3)] + [1.0]
                    world = [sum(m[a][k] * p[k] for k in range(4)) for a in range(3)]
                    for a in range(3):
                        low[a], high[a] = min(low[a], world[a]), max(high[a], world[a])
        for child in node.get("children", []):
            walk(child, m, True)

    walk(index, identity(), own)
    return low, high


def mesh_triangles(doc):
    """Triangles of the file: every mesh once (the four wheels share one mesh)."""
    total = 0
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            total += doc["accessors"][prim.get("indices", prim["attributes"]["POSITION"])]["count"] // 3
    return total


def car_entry(car, path, doc, data):
    """Manifest entry: file facts plus the size the camera and the stand-in need."""
    top = {doc["nodes"][i]["name"]: i for i in doc["scenes"][doc.get("scene", 0)]["nodes"]}
    low, high = [1e9] * 3, [-1e9] * 3
    for index in top.values():
        lo, hi = node_bounds(doc, index, True)
        for a in range(3):
            low[a], high[a] = min(low[a], lo[a]), max(high[a], hi[a])
    wl, wh = node_bounds(doc, top["wheel_fl"], False)
    fl = doc["nodes"][top["wheel_fl"]]
    rl = doc["nodes"][top["wheel_rl"]]
    scale = abs(fl.get("scale", (1, 1, 1))[1])
    r3 = lambda v: round(v + 0.0, 3)
    return {
        "file": os.path.basename(path),
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "triangles": mesh_triangles(doc),
        "length": r3(high[0] - low[0]),
        "width": r3(high[2] - low[2]),
        "height": r3(high[1]),
        "wheelRadius": r3((wh[1] - wl[1]) / 2.0 * scale),
        "wheelbase": r3(fl["translation"][0] - rl["translation"][0]),
    }


def write_manifest(C, out_dir):
    cars, total = {}, 0
    for car in C:
        path = os.path.join(out_dir, "car-%s.glb" % car)
        if not os.path.exists(path):
            continue
        data = open(path, "rb").read()
        cars[car] = car_entry(car, path, glb(path)[0], data)
        total += len(data)
    manifest = {
        "version": 1,
        "generator": "assets/aura-drift/cars/build_textures.py",
        "cars": cars,
        "totalBytes": total,
    }
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(manifest, indent=2) + "\n")
    print("manifest: %d cars, %d bytes" % (len(cars), total))


def main():
    ap = argparse.ArgumentParser(description="Aura Drift car textures")
    ap.add_argument("--raw", help="folder with the raw Tripo GLBs <id>.glb")
    ap.add_argument("--work", help="folder with <id>-geo.glb and <id>-polys.json (build_geometry.py)")
    ap.add_argument("--out", required=True, help="output folder: car-<id>.glb and manifest.json")
    ap.add_argument("--cars", default=os.path.join(HERE, "cars.json"))
    ap.add_argument("--manifest-only", action="store_true", help="only rewrite manifest.json from the GLBs in --out")
    ap.add_argument("ids", nargs="*")
    options = ap.parse_args()
    C = json.load(open(options.cars))
    os.makedirs(options.out, exist_ok=True)
    if not options.manifest_only:
        if not options.raw or not options.work:
            ap.error("--raw and --work are required unless --manifest-only")
        for car in options.ids or list(C):
            run(car, C, options.raw, options.work, options.out)
    write_manifest(C, options.out)


if __name__ == "__main__":
    main()
