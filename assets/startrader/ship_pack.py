# StarTrader ship pipeline, step 4: pack models, masks, ship pictures and the manifest into the repository.
#
#   py -3.13 assets/startrader/ship_pack.py --work <work dir> --glb <glb dir> --art <art dir with raw/ and prompts/>
#   py -3.13 assets/startrader/ship_pack.py --check
#
# Writes ui/3d/startrader/v1/ (GLBs, UV-layout livery masks, manifest.json, LICENSE.txt),
# ui/img/startrader/ships/ (top, side and hero pictures with their livery masks) and
# assets/startrader/ships/provenance.json (prompts and hashes of the painted design sheets).
# --check verifies every packed file against the manifest without needing the work folder, and that the two views agree:
# for every picture with a livery mask, the share of pixels a test livery changes in the picture and in the model seen
# through the picture's camera differ by no more than VIEW_AGREE, and the picture is registered on the model.
import argparse
import colorsys
import hashlib
import json
import os
import shutil
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PACK = os.path.join(ROOT, "ui", "3d", "startrader", "v1")
SPRITES = os.path.join(ROOT, "ui", "img", "startrader", "ships")
PROVENANCE = os.path.join(ROOT, "assets", "startrader", "ships", "provenance.json")

SHIPS = ["sparrow", "mule", "drifter", "packhorse", "caravel", "leviathan", "argosy", "stiletto", "wasp", "corsair",
         "marauder", "lancer", "warden", "bastion"]
STRUCTURES = {"station-ring": True, "station-dock": False, "station-haven": False, "gate": True}   # id: lies flat
# models without a three-view sheet (build_extras.py): files of their own ...
EXTRA_STRUCTURES = {"station-military": True, "station-research": False, "station-mining": False,
                    "station-agri": True, "derelict": False}
# ... and the nodes of props.glb: prop id -> (node, longest side of its top picture in pixels)
NODE_PROPS = {"pod": ("pod", 160), "mine": ("mine", 160), "missile": ("missile", 160), "buoy": ("buoy", 192),
              "escape-pod": ("escape_pod", 160)}
ROCKS = {"asteroid-a": "rock_0", "asteroid-b": "rock_1", "asteroid-c": "rock_2"}
# Which station model a dock gets. Read in this order: a clan's dock, then the dock's economy, then a dock on an
# asteroid, then the default. An economy whose model is not in the pack is left out of the manifest.
STATIONS = {"clan": "station-haven",
            "economy": {"military": "station-military", "research": "station-research",
                        "hightech": "station-research", "mining": "station-mining", "refinery": "station-mining",
                        "agri": "station-agri"},
            "asteroid": "station-dock", "default": "station-ring"}
# weapon slots per hull: primary, secondary, turret (must match ST.hulls)
SLOTS = {"sparrow": (1, 0, 0), "mule": (1, 1, 0), "drifter": (2, 0, 0), "packhorse": (1, 1, 1),
         "caravel": (3, 1, 1), "leviathan": (1, 1, 2), "argosy": (2, 2, 3), "stiletto": (2, 0, 0),
         "wasp": (2, 1, 0), "corsair": (2, 1, 0), "marauder": (3, 2, 1), "lancer": (2, 1, 0),
         "warden": (3, 2, 1), "bastion": (4, 3, 4)}
MASK_BLUR = 0.6
MASK_LEVELS = 8     # a mask channel has this many levels: lossless WebP of a flat zone is as small as lossy WebP and exact
LIVERY_TEST = ("#2fc4c9", "#2f9e58")        # the livery of the view-agreement check: teal with a green second zone
VIEW_AGREE = 0.05                           # most the share of changed pixels of a picture and of the model may differ
CHANGE_MIN = 0.12                           # a livery changes a pixel visibly when a colour channel moves by more than this
REGISTER_IOU = 0.98                         # least overlap of a picture's silhouette and the model's through its camera
SPRITE_LONG = {"top": 640, "side": 768, "hero": 1100}
BUDGET = {"ship_glb": 2 * 1048576, "models": 34 * 1048576, "sprites": 5 * 1048576}

LICENSE = """AuraGo StarTrader model pack

Original AuraGo designs. The Janus relay and its tactical picture are generated directly in
Blender by assets/startrader/build_relay.py. The other ships and structures start as sheets painted
with Codex CLI image generation. The models are built from those paintings by the scripts in
assets/startrader/: by reconstruction from the three views, or by VARCO 3D image-to-3D from
the three-quarter painting, then aligned, reduced and packed in Blender. Prompts, source
hashes and generation records: assets/startrader/ships/provenance.json. No third-party scans,
textures, meshes or fonts were used.

The star whale and the five mining rocks (whale.glb, rocks.glb) start as pictures painted with
Codex CLI image generation. Tripo Studio made the models from them (paid plan of the account
holder, whose usage terms apply); Blender levelled, reduced and baked them. Prompts and model
ids: assets/startrader/living/generation.json.

The music and the recorded effects in audio/ were generated with ElevenLabs by the account
holder under a paid plan, then cut, looped and levelled offline. The usage terms of that plan
apply to these files instead of the licence below; they contain no third-party recordings.
Prompts: assets/startrader/audio/generation.json.

Copyright (c) 2026 AuraGo contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
"""


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def glb_triangles(path):
    """Triangles in a GLB as a viewer will count them (the exporter drops degenerate ones after the reduction)."""
    with open(path, "rb") as fh:
        magic, _version, _length = struct.unpack("<4sII", fh.read(12))
        size, kind = struct.unpack("<I4s", fh.read(8))
        if magic != b"glTF" or kind != b"JSON":
            raise ValueError("not a GLB: " + path)
        doc = json.loads(fh.read(size).decode("utf-8"))
    total = 0
    for mesh in doc.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if prim.get("mode", 4) != 4:
                continue
            key = prim["indices"] if "indices" in prim else prim["attributes"]["POSITION"]
            total += doc["accessors"][key]["count"] // 3
    return total


COMPONENT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_glb(path):
    """The first mesh of a GLB as numpy: positions (ship space, node transform applied), uvs, triangle indices and the
    embedded colour texture as a PIL image (None without one)."""
    import io
    with open(path, "rb") as fh:
        data = fh.read()
    jlen = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + jlen].decode("utf-8"))
    blen = struct.unpack_from("<I", data, 20 + jlen)[0]
    blob = data[28 + jlen:28 + jlen + blen]

    def view_bytes(index):
        view = doc["bufferViews"][index]
        start = view.get("byteOffset", 0)
        return blob[start:start + view["byteLength"]]

    def accessor(index):
        acc = doc["accessors"][index]
        view = doc["bufferViews"][acc["bufferView"]]
        dt = np.dtype(COMPONENT[acc["componentType"]])
        width = WIDTH[acc["type"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = view.get("byteStride") or dt.itemsize * width
        out = np.ndarray((acc["count"], width), dt, blob, start, (stride, dt.itemsize))
        return np.array(out)

    node_of = {n["mesh"]: n for n in doc.get("nodes", []) if "mesh" in n}
    mesh = doc["meshes"][0]
    prim = mesh["primitives"][0]
    pos = accessor(prim["attributes"]["POSITION"]).astype(np.float64)
    uv = accessor(prim["attributes"]["TEXCOORD_0"]).astype(np.float64)
    idx = accessor(prim["indices"]).reshape(-1, 3).astype(np.int64) if "indices" in prim else \
        np.arange(len(pos)).reshape(-1, 3)
    node = node_of.get(0, {})
    if "scale" in node:
        pos = pos * np.array(node["scale"])
    if "rotation" in node:
        x, y, z, w = node["rotation"]
        rot = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        pos = pos @ rot.T
    if "translation" in node:
        pos = pos + np.array(node["translation"])
    image = None
    for tex in doc.get("textures", [])[:1]:
        source = (tex.get("extensions", {}).get("EXT_texture_webp") or {}).get("source", tex.get("source"))
        if source is not None and "bufferView" in doc["images"][source]:
            image = Image.open(io.BytesIO(view_bytes(doc["images"][source]["bufferView"]))).convert("RGB")
    return {"pos": pos, "uv": uv, "idx": idx, "image": image}


def fit(im, long_side):
    s = min(1.0, long_side / max(im.size))
    if s < 1.0:
        im = im.resize((max(1, round(im.size[0] * s)), max(1, round(im.size[1] * s))), Image.LANCZOS)
    return im


def soft_mask(mask, size=None):
    """Masks are zones, not detail: a light blur keeps them small on disk. Scaling uses the area of each pixel (no
    ringing, and with the island gutters that ship_carve.py fills, no paint of one island runs into the next one)."""
    if size is not None and tuple(size) != tuple(mask.size):
        mask = mask.resize(tuple(size), Image.BOX)
    return quantize_mask(mask.filter(ImageFilter.GaussianBlur(MASK_BLUR)))


def quantize_mask(mask):
    """The mask with MASK_LEVELS levels per channel. Lossy WebP subsamples the colour of a picture and loses the thin
    zones of a mask (up to half of a channel's value); a mask is stored lossless instead, at this many levels."""
    step = MASK_LEVELS - 1
    arr = np.round(np.asarray(mask.convert("RGB")).astype(np.float32) / 255.0 * step) / step * 255.0
    return Image.fromarray((arr + 0.5).astype(np.uint8), "RGB")


def save_mask_file(mask, path):
    mask.save(path, "WEBP", lossless=True, quality=100, method=6)


def save_picture(src, mask_src, dst_name, long_side):
    """One picture with its livery mask as WebP; returns the manifest entry."""
    im = fit(Image.open(src).convert("RGBA"), long_side)
    arr = np.asarray(im).copy()
    arr[..., :3][arr[..., 3] == 0] = 0                    # nothing hidden under full transparency
    im = Image.fromarray(arr, "RGBA")
    im.save(os.path.join(SPRITES, dst_name + ".webp"), "WEBP", quality=84, alpha_quality=92, method=6)
    mask = soft_mask(Image.open(mask_src).convert("RGB"), im.size)
    save_mask_file(mask, os.path.join(SPRITES, dst_name + "-mask.webp"))
    return {"file": dst_name + ".webp", "mask": dst_name + "-mask.webp", "w": im.size[0], "h": im.size[1]}


def save_plain(src, dst_name, long_side):
    """A picture that takes no livery (props, rocks) as WebP; returns the manifest entry."""
    im = fit(Image.open(src).convert("RGBA"), long_side)
    arr = np.asarray(im).copy()
    arr[..., :3][arr[..., 3] == 0] = 0
    im = Image.fromarray(arr, "RGBA")
    im.save(os.path.join(SPRITES, dst_name + ".webp"), "WEBP", quality=84, alpha_quality=92, method=6)
    return {"file": dst_name + ".webp", "w": im.size[0], "h": im.size[1]}


def paints_of(meta):
    out = []
    for p in meta.get("paints", [])[:2]:
        r, g, b = p["rgb"]
        out.append({"hsv": [round(v, 4) for v in colorsys.rgb_to_hsv(r, g, b)],
                    "rgb": "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))})
        if p.get("alts"):      # further marking colours of the same zone
            out[-1]["alts"] = [[round(v, 4) for v in colorsys.rgb_to_hsv(*a)] for a in p["alts"]]
    return out


def picture_of(work, hid, view):
    """The picture of a view and its mask: rendered from the finished model when present, else the painting."""
    render = os.path.join(work, "%s-%s.render.png" % (hid, view))
    if os.path.exists(render):
        return render, os.path.join(work, "%s-%s.render.mask.png" % (hid, view))
    return os.path.join(work, "%s-%s.tex.png" % (hid, view)), os.path.join(work, "%s-%s.mask.png" % (hid, view))


def hardpoints(hid, meta, work):
    """Weapon mount points from the outlines of the top and side pictures (ship space, metres)."""
    size = meta["size"]
    length, width, height = size["length"], size["width"], size["height"]
    top = np.asarray(Image.open(picture_of(work, hid, "top")[0]).convert("RGBA"))[..., 3] > 127
    side = np.asarray(Image.open(picture_of(work, hid, "side")[0]).convert("RGBA"))[..., 3] > 127

    def half_width(zf):
        xs = np.flatnonzero(top[int(zf * (top.shape[0] - 1))])
        return 0.5 * (xs.max() - xs.min()) / top.shape[1] * width if len(xs) else 0.1 * width

    def y_range(zf):
        ys = np.flatnonzero(side[:, int(zf * (side.shape[1] - 1))])
        if not len(ys):
            return 0.0, 0.0
        return height / 2 - ys.max() / side.shape[0] * height, height / 2 - ys.min() / side.shape[0] * height

    def point(xf, zf, where):
        lo, hi = y_range(zf)
        y = {"mid": 0.5 * (lo + hi), "top": hi, "low": lo + 0.15 * (hi - lo)}[where]
        return [round(xf * half_width(zf), 3), round(y, 3), round(length / 2 - zf * length, 3)]

    np_, ns, nt = SLOTS[hid]
    spread = {1: [0.0], 2: [0.55, -0.55], 3: [0.0, 0.7, -0.7], 4: [0.4, -0.4, 0.8, -0.8]}
    primary = [point(x, 0.28, "mid") for x in spread.get(np_, [])]
    secondary = [point(x, 0.5, "low") for x in spread.get(ns, [])]
    turret = []
    for i in range(nt):
        zf = 0.35 + 0.4 * (i / max(1, nt - 1)) if nt > 1 else 0.55
        turret.append(point(0.0 if nt < 4 else (0.3 if i % 2 == 0 else -0.3), zf, "top"))
    return {"primary": primary, "secondary": secondary, "turret": turret}


# ---- the two views against each other ---------------------------------------------------------------------------
# Decision J4: both views show the same ship in every livery. The top and side picture of a model are seen through a
# camera; this block puts the model itself (its texture and its texture-layout mask, as packed) through the same camera
# and counts the pixels a livery changes in each. The numbers are stored in the manifest (entry["livery"]) at pack time
# and recomputed by --check, which fails when the picture and the model disagree or when the picture is not registered
# on the model.

def rgb_hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1)
    d = mx - mn
    h = np.zeros_like(mx)
    m = d > 0
    rr = m & (mx == r)
    gg = m & ~rr & (mx == g)
    bb = m & ~rr & ~gg
    h[rr] = ((g - b)[rr] / d[rr]) % 6
    h[gg] = (b - r)[gg] / d[gg] + 2
    h[bb] = (r - g)[bb] / d[bb] + 4
    return (h / 6) % 1.0, np.where(mx > 0, d / np.maximum(mx, 1e-9), 0.0), mx


def hsv_rgb(h, s, v):
    i = np.floor(h * 6)
    f = h * 6 - i
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    i = i.astype(int) % 6
    return np.stack([np.choose(i, [v, q, p, p, t, v]), np.choose(i, [t, v, v, q, p, p]),
                     np.choose(i, [p, p, t, v, v, q])], axis=-1)


HUE_KEEP = 0.25     # share of a pixel's own hue distance from its reference that survives a repaint
SAT_MAX = 1.25      # most a pixel's relative saturation may exceed its reference's


def livery_rule(rgb, mask, paints, livery):
    """The rule of ST.shipArt.recolour (ship-art.js, decision K1). In each zone a pixel follows the reference (paint hsv
    and alts) nearest to it in hue: hue = livery hue + wrap(hue - reference hue) * HUE_KEEP, saturation = livery saturation
    * min(SAT_MAX, saturation / reference saturation), value scaled by the livery's value ratio (clamped 0.35..1.8)."""
    out = rgb.copy()
    for ch, (paint, colour) in enumerate(zip(paints[:2], livery)):
        target = colorsys.rgb_to_hsv(*(int(colour[i:i + 2], 16) / 255.0 for i in (1, 3, 5)))
        refs = [paint["hsv"]] + list(paint.get("alts", []))
        w = mask[..., ch][..., None]
        h, s, v = rgb_hsv(out)
        gap = np.full(h.shape, 9.0)
        nh = np.zeros(h.shape)
        ns = np.zeros(h.shape)
        kv = np.ones(h.shape)
        for ph, ps, pv in refs:     # a pixel follows the reference nearest in hue
            d = np.abs(h - ph)
            d = np.minimum(d, 1 - d)
            near = d < gap
            gap = np.where(near, d, gap)
            dh = h - ph
            dh = dh - np.floor(dh + 0.5)
            nh = np.where(near, target[0] + dh * HUE_KEEP, nh)
            ns = np.where(near, target[1] * np.minimum(SAT_MAX, s / max(ps, 0.05)), ns)
            kv = np.where(near, min(1.8, max(0.35, target[2] / max(pv, 0.05))), kv)
        shifted = hsv_rgb(nh % 1.0, np.clip(ns, 0, 1), np.clip(v * kv, 0, 1))
        out = out + (shifted - out) * w
    return out


# The probe table: a few pixels with their paints, mask weights and liveries, run through livery_rule at pack time and
# stored in the manifest (liveryRule). `--check` recomputes them, and scripts/test-startrader-assets.mjs recomputes them
# with ST.shipArt.recolour: when the JavaScript rule and this one drift apart, one of the two fails.
PROBE_PAINTS = {
    "teal": [{"hsv": [0.08, 0.60, 0.80]}, {"hsv": [0.58, 0.50, 0.70]}],
    "stripes": [{"hsv": [0.00, 0.70, 0.80], "alts": [[0.62, 0.65, 0.60]]}, {"hsv": [0.14, 0.85, 0.90]}],
    "wrap": [{"hsv": [0.97, 0.75, 0.70]}, {"hsv": [0.33, 0.40, 0.50]}],
}
PROBES = [   # (paints, pixel rgb 0..255, mask weights (a, b), livery)
    ("teal", (204, 143, 82), (1, 0), ("#2fc4c9", "#2f9e58")),         # a pixel of the reference colour
    ("teal", (204, 100, 40), (1, 0), ("#e02b66", "#e0ccd4")),         # a hue off the reference, a saturated livery
    ("teal", (160, 140, 120), (1, 0), ("#4e26c7", "#d2cce0")),        # worn paint: low saturation
    ("teal", (60, 90, 120), (0, 1), ("#e02b66", "#e0ccd4")),          # zone B and a near-white livery
    ("teal", (60, 90, 120), (0, 1), ("#272835", "#ffffff")),
    ("teal", (204, 143, 82), (1, 0), ("#0a0a0c", "#f23b0d")),         # a near-black livery
    ("teal", (204, 143, 82), (0.5, 0), ("#3cd7a9", "#511f47")),       # a half-weight mask
    ("teal", (30, 30, 30), (0, 0), ("#3cd7a9", "#511f47")),           # weight 0: untouched
    ("stripes", (204, 51, 46), (1, 0), ("#d9e322", "#e0dfcc")),       # the first reference
    ("stripes", (60, 90, 153), (1, 0), ("#d9e322", "#e0dfcc")),       # the alt reference
    ("stripes", (120, 70, 130), (1, 0), ("#35272a", "#6cf20d")),      # between them: nearest in hue
    ("stripes", (230, 190, 40), (0, 1), ("#35272a", "#6cf20d")),
    ("wrap", (178, 50, 40), (1, 0), ("#2fc4c9", "#2f9e58")),          # hue across the 0/1 seam
    ("wrap", (178, 50, 60), (1, 0), ("#f23b0d", "#2f9e58")),
    ("wrap", (80, 130, 90), (1, 1), ("#272835", "#6cf20d")),          # both zones on one pixel
]


def probes_equal(a, b):
    """The stored table and a fresh one agree: same cases and constants, outputs within 0.05 of 255."""
    if a.get("hueKeep") != b["hueKeep"] or a.get("satMax") != b["satMax"] or len(a.get("cases", [])) != len(b["cases"]):
        return False
    for x, y in zip(a["cases"], b["cases"]):
        if {k: x.get(k) for k in ("paints", "px", "mask", "livery")} != {k: y[k] for k in ("paints", "px", "mask", "livery")}:
            return False
        if max(abs(p - q) for p, q in zip(x["out"], y["out"])) > 0.05:
            return False
    return True


def probe_table():
    rows = []
    for name, px, w, liv in PROBES:
        paints = PROBE_PAINTS[name]
        mask = np.zeros((1, 1, 3), np.float64)
        mask[0, 0, 0], mask[0, 0, 1] = round(w[0] * 255) / 255.0, round(w[1] * 255) / 255.0
        out = livery_rule(np.array([[px]], np.float64) / 255.0, mask, paints, liv)[0, 0] * 255.0
        rows.append({"paints": paints, "px": list(px), "mask": [int(round(w[0] * 255)), int(round(w[1] * 255))],
                     "livery": list(liv), "out": [round(float(c), 2) for c in out]})
    return {"hueKeep": HUE_KEEP, "satMax": SAT_MAX, "cases": rows}


def changed_share(rgb, mask, paints, valid):
    """Share of the valid pixels that the test livery changes visibly (a channel moves by more than CHANGE_MIN)."""
    if not valid.any():
        return 0.0
    moved = np.abs(livery_rule(rgb, mask, paints, LIVERY_TEST) - rgb).max(-1) > CHANGE_MIN
    return float((moved & valid).sum()) / float(valid.sum())


def camera(view, size, w, h):
    """Ship space (X left, Y up, Z nose) to picture pixels and depth (larger = nearer to the camera), exactly the
    cameras of render_sprites in build_ships.py: top looks down with the nose up, side looks from the left with the
    nose to the left; the longer side of the frame spans the longer extent of the ship."""
    wide, tall = (size["width"], size["length"]) if view == "top" else (size["length"], size["height"])
    mpp = max(wide, tall) / max(w, h)
    if view == "top":
        return lambda p: (w / 2.0 - p[:, 0] / mpp, h / 2.0 - p[:, 2] / mpp, p[:, 1])
    return lambda p: (w / 2.0 - p[:, 2] / mpp, h / 2.0 - p[:, 1] / mpp, p[:, 0])


def project(mesh, view, size, w, h, density=6.0):
    """The model seen through the camera of a picture: which pixels it covers and the texture coordinate of the
    surface nearest to the camera at each. Triangles are sampled densely and the nearest sample of each pixel wins."""
    px, py, depth = camera(view, size, w, h)(mesh["pos"])
    tri = mesh["idx"]
    pts = np.stack([px, py], axis=1)[tri]                                   # (T, 3, 2)
    area = 0.5 * np.abs((pts[:, 1, 0] - pts[:, 0, 0]) * (pts[:, 2, 1] - pts[:, 0, 1])
                        - (pts[:, 2, 0] - pts[:, 0, 0]) * (pts[:, 1, 1] - pts[:, 0, 1]))
    counts = np.ceil(density * area).astype(np.int64)
    zs, uvs = depth[tri], mesh["uv"][tri]
    best = np.full(w * h, -np.inf)
    uv_at = np.zeros((w * h, 2), np.float32)
    rng = np.random.default_rng(7)
    cum = np.cumsum(counts)
    step = 2000000
    bounds = np.unique(np.concatenate([[0], np.searchsorted(cum, np.arange(step, int(cum[-1]) + 1, step)), [len(tri)]]))
    for a, b in zip(bounds[:-1], bounds[1:]):
        n = int(counts[a:b].sum())
        if n == 0:
            continue
        own = np.repeat(np.arange(a, b), counts[a:b])
        r1, r2 = rng.random(n), rng.random(n)
        fold = r1 + r2 > 1
        r1[fold], r2[fold] = 1 - r1[fold], 1 - r2[fold]
        w0 = 1 - r1 - r2

        def mix(arr):
            return w0 * arr[own, 0] + r1 * arr[own, 1] + r2 * arr[own, 2]

        ix, iy = np.floor(mix(pts[..., 0])).astype(np.int64), np.floor(mix(pts[..., 1])).astype(np.int64)
        d = mix(zs)
        u, v = mix(uvs[..., 0]), mix(uvs[..., 1])
        ok = (ix >= 0) & (ix < w) & (iy >= 0) & (iy < h)
        order = np.argsort(d[ok])
        flat = (iy[ok] * w + ix[ok])[order]
        d, u, v = d[ok][order], u[ok][order], v[ok][order]
        win = np.full(w * h, -1, np.int64)
        win[flat] = np.arange(len(flat))                                    # the last (nearest) sample of a pixel wins
        pix = np.flatnonzero(win >= 0)
        s = win[pix]
        better = d[s] > best[pix]
        best[pix[better]] = d[s][better]
        uv_at[pix[better]] = np.stack([u[s][better], v[s][better]], axis=1)
    cover = (best > -np.inf).reshape(h, w)
    return close_gaps(cover), uv_at.reshape(h, w, 2), cover


def close_gaps(cover):
    """One pixel wide gaps between samples are no gaps of the surface: a 3 x 3 closing."""
    h, w = cover.shape
    pad = np.pad(cover, 2)
    grown = np.zeros_like(pad)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            grown |= np.roll(pad, (dy, dx), (0, 1))
    kept = grown.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            kept &= np.roll(grown, (dy, dx), (0, 1))
    return (kept | pad)[2:2 + h, 2:2 + w]


def sample_uv(image, uv, size):
    """Texture values at texture coordinates (glTF convention: v runs down the image), nearest texel."""
    x = np.clip(np.floor(uv[..., 0] * size[0]).astype(np.int64), 0, size[0] - 1)
    y = np.clip(np.floor(uv[..., 1] * size[1]).astype(np.int64), 0, size[1] - 1)
    return image[y, x]


def livery_numbers(entry, sprites):
    """For every picture of an entry that has a mask: the share of changed pixels of the picture, of the model through
    the picture's camera, and the overlap of the two silhouettes. Reads the packed files only."""
    glb = os.path.join(PACK, entry["file"])
    size = {k: entry[k] for k in ("length", "width", "height")}
    mesh = read_glb(glb)
    tex = np.asarray(mesh["image"]).astype(np.float32) / 255.0
    mask_model = np.asarray(Image.open(os.path.join(PACK, entry["mask"])).convert("RGB").resize(
        mesh["image"].size, Image.BILINEAR)).astype(np.float32) / 255.0
    out = {"colours": list(LIVERY_TEST)}
    for view in ("top", "side"):
        sp = sprites.get(view)
        if not sp or "mask" not in sp:
            continue
        pic = np.asarray(Image.open(os.path.join(SPRITES, sp["file"])).convert("RGBA")).astype(np.float32) / 255.0
        msk = np.asarray(Image.open(os.path.join(SPRITES, sp["mask"])).convert("RGB")).astype(np.float32) / 255.0
        closed, uv, cover = project(mesh, view, size, sp["w"], sp["h"])
        alpha = pic[..., 3] > 0.5
        iou = float((alpha & closed).sum()) / max(1.0, float((alpha | closed).sum()))
        model_rgb = sample_uv(tex, uv, mesh["image"].size)
        model_mask = sample_uv(mask_model, uv, mesh["image"].size)
        out[view] = {
            "picture": round(changed_share(pic[..., :3], msk, entry["paints"], pic[..., 3] > 0.9), 4),
            "model": round(changed_share(model_rgb, model_mask, entry["paints"], cover), 4),
            "iou": round(iou, 4)}
    return out


def masked_entries(manifest):
    """(id, entry) of every ship and prop whose pictures have a livery mask."""
    for group in ("ships", "props"):
        for hid, entry in manifest.get(group, {}).items():
            sprites = entry.get("sprites") or {}
            if entry.get("mask") and any("mask" in sprites.get(v, {}) for v in ("top", "side")):
                yield hid, entry


def file_entry(name):
    path = os.path.join(PACK, name)
    kind = "model" if name.endswith(".glb") else "mask" if name.endswith(".webp") else "text"
    entry = {"name": name, "bytes": os.path.getsize(path), "sha256": sha(path),
             "kind": "sprite" if name == "relay.webp" else kind}
    if name.endswith(".glb"):
        entry["triangles"] = glb_triangles(path)
    return entry


def write_manifest(manifest):
    with open(os.path.join(PACK, "manifest.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(manifest, fh, indent=1)
        fh.write("\n")


def update_relay():
    """Update only the separately authored wheel, without re-signing unrelated models."""
    with open(os.path.join(PACK, "manifest.json"), encoding="utf-8") as fh:
        manifest = json.load(fh)
    entries = {item["name"]: item for item in manifest["files"]}
    for name in ("relay.glb", "relay.webp"):
        entries[name] = file_entry(name)
    with open(os.path.join(PACK, "LICENSE.txt"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(LICENSE)
    entries["LICENSE.txt"] = file_entry("LICENSE.txt")
    manifest["files"] = [entries[name] for name in sorted(entries)]
    write_manifest(manifest)
    return check()


def pack(args):
    for d in (PACK, SPRITES, os.path.dirname(PROVENANCE)):
        os.makedirs(d, exist_ok=True)
    manifest = {"version": 1, "blender": "5.2.2", "generator": "assets/startrader/build_ships.py",
                "units": "metres", "forward": "+Z", "up": "+Y", "files": [], "ships": {}, "props": {}}
    provenance = {"version": 1, "tool": "Codex CLI image generation",
                  "note": "Original generated design sheets for AuraGo StarTrader; not copied from any third-party "
                          "game or asset pack. The sheets themselves are not stored in the repository.",
                  "sheets": []}

    def varco(hid):
        """Record of the VARCO image-to-3D run behind a model, when there is one."""
        path = os.path.join(args.varco, hid + ".json") if args.varco else ""
        if path and os.path.exists(path):
            run = json.load(open(path, encoding="utf-8"))
            ref = os.path.join(args.varco, "..", "refs", hid + ".png")
            provenance.setdefault("varco", []).append({
                "id": hid, "tool": "VARCO 3D image-to-3D (Generate3D)", "flowId": run.get("flowId"),
                "imageNodeId": run.get("imageNodeId"), "generateNodeId": run.get("generateNodeId"),
                "taskId": run.get("taskId"), "options": run.get("options"),
                "sourceGlbBytes": run.get("glbBytes"), "sourceGlbSha256": run.get("glbSha256"),
                "referenceSha256": sha(ref) if os.path.exists(ref) else None})

    def source(name):
        raw = os.path.join(args.art, "raw", name + ".png")
        prompt = os.path.join(args.art, "prompts", name + ".txt")
        if os.path.exists(raw):
            provenance["sheets"].append({
                "id": name, "sha256": sha(raw), "bytes": os.path.getsize(raw),
                "prompt": open(prompt, encoding="utf-8").read().strip() if os.path.exists(prompt) else ""})

    def model(hid, glb_name):
        meta = json.load(open(os.path.join(args.work, "%s-carve.json" % hid), encoding="utf-8"))
        info = json.load(open(os.path.join(args.work, "%s-model.json" % hid), encoding="utf-8"))
        shutil.copyfile(os.path.join(args.glb, glb_name), os.path.join(PACK, glb_name))
        mask_name = glb_name[:-4] + "-mask.webp"
        mask = Image.open(os.path.join(args.work, "%s-atlas-mask.png" % hid)).convert("RGB")
        if max(mask.size) > 768:             # ship_carve.py writes it at game size and blurred: packed as it is
            scale = 768 / max(mask.size)
            mask = soft_mask(mask, (max(1, round(mask.size[0] * scale)), max(1, round(mask.size[1] * scale))))
        save_mask_file(mask, os.path.join(PACK, mask_name))
        return meta, info, mask_name

    for hid in SHIPS:
        meta, info, mask_name = model(hid, "ship-%s.glb" % hid)
        meta["size"] = info.get("size") or meta["size"]       # a VARCO model brings its own width and height
        size = meta["size"]
        sprites = {}
        for view in ("top", "side"):
            picture, picture_mask = picture_of(args.work, hid, view)
            entry = save_picture(picture, picture_mask, "%s-%s" % (hid, view), SPRITE_LONG[view])
            entry["mpp"] = round(size["length"] / (entry["h"] if view == "top" else entry["w"]), 5)
            sprites[view] = entry
        hero = os.path.join(args.work, "%s-hero.png" % hid)
        if os.path.exists(hero):
            sprites["hero"] = save_picture(hero, os.path.join(args.work, "%s-hero.mask.png" % hid),
                                           "%s-hero" % hid, SPRITE_LONG["hero"])
        manifest["ships"][hid] = {
            "file": "ship-%s.glb" % hid, "mask": mask_name, "texture": info["texture"],
            "source": info.get("source", "views"),
            "length": size["length"], "width": size["width"], "height": size["height"],
            "paints": paints_of(meta),
            # no glowing nozzle found in the rear view: one flare at the middle of the tail
            "engines": info.get("engines") or meta.get("engines") or [[0.0, 0.0, round(-size["length"] / 2, 3),
                                                  round(0.1 * size["width"], 3)]],
            "hardpoints": hardpoints(hid, meta, args.work), "sprites": sprites}
        for name in ("concept-" + hid, "ship-%s-rear" % hid, "ship-%s-hero" % hid):
            source(name)
        varco(hid)
    for hid, flat in STRUCTURES.items():
        meta, info, mask_name = model(hid, hid + ".glb")
        meta["size"] = info.get("size") or meta["size"]
        size = meta["size"]
        picture, picture_mask = picture_of(args.work, hid, "top")
        entry = save_picture(picture, picture_mask, "%s-top" % hid, 640)
        entry["mpp"] = round(size["length"] / entry["h"], 5)
        manifest["props"][hid] = {"file": hid + ".glb", "mask": mask_name, "texture": info["texture"],
                                  "radius": round(0.5 * max(size["length"], size["width"]), 2), "flat": flat,
                                  "length": size["length"], "width": size["width"], "height": size["height"],
                                  "paints": paints_of(meta), "sprites": {"top": entry}}
        source("concept-" + hid)
        source("ship-%s-hero" % hid)
        varco(hid)
    def extra(oid):
        path = os.path.join(args.work, "%s-model.json" % oid)
        return json.load(open(path, encoding="utf-8")) if os.path.exists(path) else None

    for hid, flat in EXTRA_STRUCTURES.items():
        if not extra(hid):
            continue
        meta, info, mask_name = model(hid, hid + ".glb")
        size = info["size"]
        sprites = {}
        for view in ("top", "side") if hid == "derelict" else ("top",):
            picture, picture_mask = picture_of(args.work, hid, view)
            entry = save_picture(picture, picture_mask, "%s-%s" % (hid, view), SPRITE_LONG[view])
            entry["mpp"] = round(size["length"] / (entry["h"] if view == "top" else entry["w"]), 5)
            sprites[view] = entry
        manifest["props"][hid] = {"file": hid + ".glb", "mask": mask_name, "texture": info["texture"],
                                  "source": "varco", "flat": flat,
                                  "radius": round(0.5 * max(size["length"], size["width"], 0.8 * size["height"]), 2),
                                  "length": size["length"], "width": size["width"], "height": size["height"],
                                  "paints": paints_of(meta), "sprites": sprites}
        source("ref-" + hid)
        varco(hid)
    manifest["stations"] = dict(STATIONS, economy={eco: hid for eco, hid in STATIONS["economy"].items()
                                                   if hid in manifest["props"]})
    props = os.path.join(args.glb, "props.glb")
    if os.path.exists(props) and extra("pod"):
        shutil.copyfile(props, os.path.join(PACK, "props.glb"))
        for oid, (node, long_side) in NODE_PROPS.items():
            info = extra(oid)
            if not info:
                continue
            size = info["size"]
            top = save_plain(os.path.join(args.work, "%s-top.render.png" % oid), "%s-top" % oid, long_side)
            top["mpp"] = round(size["length"] / top["h"], 5)
            manifest["props"][oid] = {"file": "props.glb", "node": node, "source": "varco",
                                      "length": size["length"], "width": size["width"], "height": size["height"],
                                      "sprites": {"top": top}}
            source("ref-" + oid)
            varco(oid)
        rocks = {}
        for oid, node in ROCKS.items():
            info = extra(oid)
            if not info:
                continue
            size = info["size"]
            top = save_plain(os.path.join(args.work, "%s-top.render.png" % oid), node.replace("_", "-") + "-top", 256)
            # a rock has unit radius: metres per pixel times the radius the game gives it
            top["mpp"] = round(size["length"] / top["h"], 5)
            rocks[node] = {"length": size["length"], "width": size["width"], "height": size["height"], "top": top}
            source("ref-" + oid)
            varco(oid)
        if rocks:
            manifest["props"]["asteroids"] = {"file": "props.glb", "source": "varco", "nodes": list(rocks),
                                              "rocks": rocks}
    with open(os.path.join(PACK, "LICENSE.txt"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(LICENSE)
    for name in sorted(os.listdir(PACK)):
        if name == "manifest.json" or os.path.isdir(os.path.join(PACK, name)):
            continue
        manifest["files"].append(file_entry(name))
    manifest["pictures"] = [{"name": n, "bytes": os.path.getsize(os.path.join(SPRITES, n)),
                             "sha256": sha(os.path.join(SPRITES, n))} for n in sorted(os.listdir(SPRITES))]
    for hid, entry in masked_entries(manifest):           # the views against each other, from the packed files
        entry["livery"] = livery_numbers(entry, entry["sprites"])
    manifest["liveryRule"] = probe_table()
    write_manifest(manifest)
    with open(PROVENANCE, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(provenance, fh, indent=1)
        fh.write("\n")
    return check()


def check(table=False):
    manifest = json.load(open(os.path.join(PACK, "manifest.json"), encoding="utf-8"))
    bad = []
    models = sprites = 0
    for entry in manifest["files"]:
        path = os.path.join(PACK, entry["name"])
        if entry["kind"] == "text":                       # line endings differ between checkouts
            if not os.path.exists(path):
                bad.append("missing " + entry["name"])
        elif not os.path.exists(path) or os.path.getsize(path) != entry["bytes"] or sha(path) != entry["sha256"]:
            bad.append("stale " + entry["name"])
        models += entry["bytes"]
        if entry["name"].startswith("ship-") and entry["name"].endswith(".glb") and entry["bytes"] > BUDGET["ship_glb"]:
            bad.append("ship model over budget: %s (%d bytes)" % (entry["name"], entry["bytes"]))
    for entry in manifest.get("pictures", []):
        path = os.path.join(SPRITES, entry["name"])
        if not os.path.exists(path) or os.path.getsize(path) != entry["bytes"] or sha(path) != entry["sha256"]:
            bad.append("stale picture " + entry["name"])
        sprites += entry["bytes"]
    for hid in SHIPS:
        ship = manifest["ships"].get(hid)
        if not ship:
            bad.append("missing ship " + hid)
            continue
        for view in ("top", "side", "hero"):
            if view not in ship["sprites"]:
                bad.append("%s has no %s picture" % (hid, view))
    for hid in [manifest.get("stations", {}).get(k) for k in ("clan", "asteroid", "default")] + \
            list(manifest.get("stations", {}).get("economy", {}).values()):
        if hid and hid not in manifest["props"]:
            bad.append("station rule names a missing model: " + hid)
    stored_rule, now_rule = manifest.get("liveryRule"), probe_table()
    if not stored_rule or not probes_equal(stored_rule, now_rule):
        bad.append("the probe table of the livery rule is stale: ship_pack.py computes other values than the manifest has")
    for hid, entry in masked_entries(manifest):
        stored, now = entry.get("livery"), livery_numbers(entry, entry["sprites"])
        if table:
            print("%-17s %s" % (hid, "  ".join("%s picture %.3f model %.3f iou %.3f" % (v, now[v]["picture"], now[v]["model"],
                                                                                    now[v]["iou"]) for v in ("top", "side") if v in now)))
        for view in ("top", "side"):
            if view not in now:
                continue
            n, st = now[view], (stored or {}).get(view)
            if not st or any(abs(n[k] - st[k]) > 0.005 for k in n):
                bad.append("stale livery numbers of %s %s: the manifest has %s, the files give %s" % (hid, view, st, n))
            if abs(n["picture"] - n["model"]) > VIEW_AGREE:
                bad.append("the views of %s disagree (%s): %.3f of the picture and %.3f of the model change under the "
                           "test livery" % (hid, view, n["picture"], n["model"]))
            if n["iou"] < REGISTER_IOU:
                bad.append("the %s picture of %s is not registered on its model: overlap %.3f" % (view, hid, n["iou"]))
    if models > BUDGET["models"]:
        bad.append("models exceed budget: %d bytes" % models)
    if sprites > BUDGET["sprites"]:
        bad.append("ship pictures exceed budget: %d bytes" % sprites)
    print("models %.2f MiB, ship pictures %.2f MiB, ships %d, props %d" % (
        models / 1048576, sprites / 1048576, len(manifest["ships"]), len(manifest["props"])))
    for line in bad:
        print("FAIL", line)
    return 1 if bad else 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work")
    ap.add_argument("--glb")
    ap.add_argument("--art")
    ap.add_argument("--varco", default="", help="folder with the <id>.json records of VARCO runs")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--relay", action="store_true", help="register the Blender wheel and its sprite in the existing pack")
    ap.add_argument("--table", action="store_true", help="with --check: print the livery numbers of every picture")
    args = ap.parse_args()
    if args.check:
        return check(args.table)
    if args.relay:
        return update_relay()
    if not (args.work and args.glb and args.art):
        ap.error("--work, --glb and --art are required unless --check is given")
    return pack(args)


if __name__ == "__main__":
    sys.exit(main())
