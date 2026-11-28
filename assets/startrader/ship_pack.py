# StarTrader ship pipeline, step 4: pack models, masks, ship pictures and the manifest into the repository.
#
#   py -3.13 assets/startrader/ship_pack.py --work <work dir> --glb <glb dir> --art <art dir with raw/ and prompts/>
#   py -3.13 assets/startrader/ship_pack.py --check
#
# Writes ui/3d/startrader/v1/ (GLBs, UV-layout livery masks, manifest.json, LICENSE.txt),
# ui/img/startrader/ships/ (top, side and hero pictures with their livery masks) and
# assets/startrader/ships/provenance.json (prompts and hashes of the painted design sheets).
# --check verifies every packed file against the manifest without needing the work folder.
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
SPRITE_LONG = {"top": 640, "side": 768, "hero": 1100}
BUDGET = {"ship_glb": 2 * 1048576, "models": 30 * 1048576, "sprites": 5 * 1048576}

LICENSE = """AuraGo StarTrader model pack

Original AuraGo designs. Every ship and structure starts as an original design sheet painted
with Codex CLI image generation. The models are built from those paintings by the scripts in
assets/startrader/: by reconstruction from the three views, or by VARCO 3D image-to-3D from
the three-quarter painting, then aligned, reduced and packed in Blender. Prompts, source
hashes and generation records: assets/startrader/ships/provenance.json. No third-party scans,
textures, meshes or fonts were used.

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


def fit(im, long_side):
    s = min(1.0, long_side / max(im.size))
    if s < 1.0:
        im = im.resize((max(1, round(im.size[0] * s)), max(1, round(im.size[1] * s))), Image.LANCZOS)
    return im


def soft_mask(mask):
    """Masks are zones, not detail: a light blur keeps them small on disk."""
    return mask.filter(ImageFilter.GaussianBlur(1.2))


def save_picture(src, mask_src, dst_name, long_side):
    """One picture with its livery mask as WebP; returns the manifest entry."""
    im = fit(Image.open(src).convert("RGBA"), long_side)
    arr = np.asarray(im).copy()
    arr[..., :3][arr[..., 3] == 0] = 0                    # nothing hidden under full transparency
    im = Image.fromarray(arr, "RGBA")
    im.save(os.path.join(SPRITES, dst_name + ".webp"), "WEBP", quality=84, alpha_quality=92, method=6)
    mask = soft_mask(Image.open(mask_src).convert("RGB").resize(im.size, Image.LANCZOS))
    mask.save(os.path.join(SPRITES, dst_name + "-mask.webp"), "WEBP", quality=60, method=6)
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
        soft_mask(fit(mask, 768)).save(os.path.join(PACK, mask_name), "WEBP", quality=60, method=6)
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
    elif os.path.exists(props):                          # the procedural stand-ins of build_props.py
        shutil.copyfile(props, os.path.join(PACK, "props.glb"))
        manifest["props"]["pod"] = {"file": "props.glb", "node": "pod", "length": 4.4}
        manifest["props"]["asteroids"] = {"file": "props.glb", "nodes": ["rock_0", "rock_1", "rock_2", "rock_3"]}
    with open(os.path.join(PACK, "LICENSE.txt"), "w", encoding="utf-8", newline="\n") as fh:
        fh.write(LICENSE)
    for name in sorted(os.listdir(PACK)):
        if name == "manifest.json":
            continue
        path = os.path.join(PACK, name)
        entry = {"name": name, "bytes": os.path.getsize(path), "sha256": sha(path),
                 "kind": "model" if name.endswith(".glb") else "mask" if name.endswith(".webp") else "text"}
        if name.endswith(".glb"):
            entry["triangles"] = glb_triangles(path)
        manifest["files"].append(entry)
    manifest["pictures"] = [{"name": n, "bytes": os.path.getsize(os.path.join(SPRITES, n)),
                             "sha256": sha(os.path.join(SPRITES, n))} for n in sorted(os.listdir(SPRITES))]
    with open(os.path.join(PACK, "manifest.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(manifest, fh, indent=1)
        fh.write("\n")
    with open(PROVENANCE, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(provenance, fh, indent=1)
        fh.write("\n")
    return check()


def check():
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
    args = ap.parse_args()
    if args.check:
        return check()
    if not (args.work and args.glb and args.art):
        ap.error("--work, --glb and --art are required unless --check is given")
    return pack(args)


if __name__ == "__main__":
    sys.exit(main())
