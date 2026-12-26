"""Pack original artwork and joint animation into deterministic RGBA game sheets.

Requires Pillow and Node. Sources and pose counts live in the production manifest.
"""
import argparse
import hashlib
import json
import io
import subprocess
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PACKS = ROOT / "internal/gamemaker/asset_packs"


def write_output(path, data, check):
    existing = path.read_bytes() if path.exists() else None
    if check:
        if existing != data:
            raise ValueError(f"Generated sprite artifact differs: {path}")
        return
    if existing == data:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = tempfile.NamedTemporaryFile(dir=path.parent, prefix=".sprite-", suffix=".tmp", delete=False)
    staged = Path(temporary.name)
    try:
        with temporary:
            temporary.write(data)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)


def catalog_records(definitions, model, existing):
    records = [
        {k: definition[k] for k in ("id", "name", "description", "tags", "version")}
        for definition in sorted(definitions, key=lambda definition: definition["id"])
    ]
    for item in records:
        item["kind"] = "sprite2d"
    records.append({k: model[k] for k in ("id", "name", "description", "tags", "version", "kind")})

    seen = {item["id"] for item in records}
    for item in existing:
        pack_id = item.get("id")
        if not isinstance(pack_id, str) or not pack_id:
            raise ValueError("Catalog entry is missing an ID")
        if pack_id not in seen:
            records.append(item)
            seen.add(pack_id)
    return records


def assembly_cell(crop, layout):
    """Slice a shared canvas; never resize or re-anchor individual building parts."""
    width, height = layout["columns"] * 64, layout["rows"] * 64
    canvas = Image.new("RGBA", (width, height))
    sprite = crop if layout.get("preserve_cell") else crop.crop(crop.getbbox())
    scale = min((width - 8) / sprite.width, (height - 8) / sprite.height)
    sprite = sprite.resize((max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale))), Image.Resampling.NEAREST)
    canvas.alpha_composite(sprite, ((width - sprite.width) // 2, (height - sprite.height) // 2))
    x, y = layout["column"] * 64, layout["row"] * 64
    return canvas.crop((x, y, x + 64, y + 64))


def render_cells(definition):
    """Request native-resolution poses once, preserving manifest frame ownership."""
    artists = {a["renderer"] for a in definition["assets"] if "renderer" in a}
    if not artists:
        return {}, []
    production = PACKS / "production"
    modules = {"pose-sheet", "pixels"} | {name + "s" for name in artists}
    if not artists <= {"actor", "creature", "machine", "effect", "card"}:
        raise ValueError("Invalid sprite renderer")
    sources = [{"file": name + ".mjs", "sha256": hashlib.sha256(
        (production / (name + ".mjs")).read_text(encoding="utf8").encode("utf8")).hexdigest()} for name in sorted(modules)]
    raw = subprocess.run(["node", str(production / "pose-sheet.mjs")], check=True,
                         input=json.dumps(definition).encode("utf8"), stdout=subprocess.PIPE).stdout
    result, offset = {}, 0
    for asset in definition["assets"]:
        if "renderer" not in asset:
            continue
        poses = []
        for _ in range(asset["pose_count"]):
            image = Image.frombytes("RGBA", (64, 64), raw[offset:offset+16384])
            offset += 16384
            bounds = image.getbbox()
            if not bounds or ("slice" not in asset and (min(bounds[:2]) < 1 or max(bounds[2:]) > 63)):
                raise ValueError(f"Empty or clipped pose: {asset['id']} {len(poses)} {bounds}")
            poses.append(image)
        result[asset["id"]] = poses
    if offset != len(raw):
        raise ValueError("Unexpected sprite renderer output")
    return result, sources


def pack(definition, source_root, check=False):
    sheet_rows = definition.get("rows", 10)
    if not isinstance(sheet_rows, int) or isinstance(sheet_rows, bool) or not 10 <= sheet_rows <= 32:
        raise ValueError("Sprite sheets require 10–32 rows")
    for asset in definition["assets"]:
        if "renderer" in asset:
            count = asset.get("pose_count")
            if type(count) is not int or not 1 <= count <= sheet_rows * 10 or "source" in asset or "source_frames" in asset:
                raise ValueError(f"Invalid pose source: {asset['id']}")
        elif not asset.get("source_frames") or "source" not in asset or "pose_count" in asset:
            raise ValueError(f"Invalid image source: {asset['id']}")
    sheet = Image.new("RGBA", (640, sheet_rows * 64))
    frames, assets, animations = [], [], []
    rendered, artists = render_cells(definition)
    sources = {}
    for key, spec in definition["sources"].items():
        data = (source_root / spec["file"]).read_bytes()
        image = Image.open(source_root / spec["file"]).convert("RGBA")
        if image.getchannel("A").getextrema()[0] >= 128:
            raise ValueError(f"{key}: source has no real transparency")
        # Pixel-art output uses binary alpha. Remove near-transparent codec halos,
        # preserving actual alpha rather than deleting a guessed background color.
        image.putalpha(image.getchannel("A").point(lambda a: 255 if a >= 128 else 0))
        if "crop" in spec:
            image = image.crop(spec["crop"])
        sources[key] = (image, spec)
        spec["sha256"] = hashlib.sha256(data).hexdigest()
    for asset in definition["assets"]:
        crops = []
        if "source" in asset:
            image, spec = sources[asset["source"]]
            cols, rows = spec["columns"], spec["rows"]
        for index in asset.get("source_frames", []):
            x, y = index % cols, index // cols
            rect = spec.get("rects", {}).get(str(index),
                (round(x * image.width / cols), round(y * image.height / rows),
                 round((x + 1) * image.width / cols), round((y + 1) * image.height / rows)))
            crop = image.crop(rect)
            bbox = crop.getbbox()
            if not bbox:
                raise ValueError(f"Empty source cell: {asset['id']} {index}")
            crops.append((crop, bbox))
        ids = []
        for sprite in rendered.get(asset["id"], []):
            index = len(frames)
            if index >= sheet_rows * 10:
                raise ValueError("More frames than grid cells")
            x, y = index % 10 * 64, index // 10 * 64
            sheet.alpha_composite(sprite, (x, y))
            ids.append(index)
            frames.append({"index": index, "asset_id": asset["id"], "x": x, "y": y, "w": 64, "h": 64})
        for source_index, (crop, bbox) in zip(asset.get("source_frames", []), crops):
            scale = spec.get("scale", min(56 / (image.width / cols), 56 / (image.height / rows)))
            index = len(frames)
            if index >= sheet_rows * 10:
                raise ValueError("More frames than grid cells")
            if "slice" in asset:
                sprite = assembly_cell(crop, asset["slice"])
                if not sprite.getbbox():
                    raise ValueError(f"Empty assembly part: {asset['id']} {source_index}")
                x, y = index % 10 * 64, index // 10 * 64
                sheet.alpha_composite(sprite, (x, y))
                ids.append(index)
                frames.append({"index": index, "asset_id": asset["id"], "x": x, "y": y, "w": 64, "h": 64})
                continue
            sprite = crop.crop(bbox)
            sprite = sprite.resize((max(1, round(sprite.width * scale)), max(1, round(sprite.height * scale))), Image.Resampling.NEAREST)
            if sprite.width > 60 or sprite.height > 60:
                sprite.thumbnail((60, 60), Image.Resampling.NEAREST)
            if asset.get("tile"):
                sprite = crop.crop(bbox).resize((64, 64), Image.Resampling.NEAREST)
            x, y = index % 10 * 64, index // 10 * 64
            top = 60 - sprite.height if asset.get("view") == "side" else (64 - sprite.height) // 2
            if asset.get("tile"):
                top = 0
            if asset.get("action") == "jump" and not spec.get("anchors"):
                top -= min(top - 2, round(max(0, crop.height * .9 - bbox[3]) * scale))
            left = (64 - sprite.width) // 2
            if "baseline" in asset:
                top = asset["baseline"] - sprite.height
            anchor = spec.get("anchors", {}).get(str(source_index))
            if anchor:
                rect = spec["rects"][str(source_index)]
                left = 32 - round((anchor[0] - rect[0] - bbox[0]) * scale)
                top = asset.get("baseline", 46) - round((anchor[1] - rect[1] - bbox[1]) * scale)
            if left < 0 or top < 0 or left + sprite.width > 64 or top + sprite.height > 64:
                raise ValueError(f"Sprite exceeds cell: {asset['id']} {source_index}")
            sheet.alpha_composite(sprite, (x + left, y + top))
            ids.append(index)
            frames.append({"index": index, "asset_id": asset["id"], "x": x, "y": y, "w": 64, "h": 64})
        item = {key: asset[key] for key in ("id", "name", "description", "tags", "view", "entity", "action", "transform")}
        if "compatible_views" in asset:
            views = asset["compatible_views"]
            if not isinstance(views, list) or not views or any(v not in ("side", "top", "board") for v in views):
                raise ValueError(f"Invalid compatible_views: {asset['id']}")
            item["compatible_views"] = views
        item.update(frames=ids, direction=asset.get("direction", "none"),
                    origin={"x": .5, "y": .9375 if asset.get("view") == "side" else .5},
                    flip_x=asset["transform"]["flip_x"])
        if asset.get("tile"):
            item["tile"] = True
        if "slice" in asset:
            item.update(assembly_part=True, origin={"x": 0, "y": 0}, flip_x=False)
        assets.append(item)
        if asset["action"] != "static":
            action = asset["action"]
            sequence = asset.get("animation_frames", list(range(len(ids))))
            if not sequence or any(type(i) is not int or i < 0 or i >= len(ids) for i in sequence):
                raise ValueError(f"Invalid animation frame selection: {asset['id']}")
            frame_rate = asset.get("frame_rate", 6 if action == "idle" else 10 if action in ("walk", "run", "move") else 12)
            if type(frame_rate) is not int or not 1 <= frame_rate <= 60:
                raise ValueError(f"Invalid animation frame rate: {asset['id']}")
            animations.append({"id": asset["id"], "asset_id": asset["id"], "frames": [ids[i] for i in sequence],
                               "frame_rate": frame_rate,
                               "repeat": -1 if asset.get("loop", action in ("idle", "walk", "run", "move")) else 0,
                               "yoyo": False, "entity": asset["entity"], "action": action,
                               "direction": asset.get("direction", "none")})
    if len(frames) != sheet_rows * 10:
        raise ValueError(f"{definition['id']}: expected {sheet_rows * 10} frames, got {len(frames)}")
    # A stationary fuselage is fine if the propeller moves on the same clock.
    motion = {}
    assets_by_id = {a["id"]: a for a in assets}
    for animation in animations:
        asset = assets_by_id[animation["asset_id"]]
        if len(animation["frames"]) < 2:
            continue
        group = asset["entity"] if asset.get("assembly_part") else asset["id"]
        poses = set()
        for index in animation["frames"]:
            x, y = frames[index]["x"], frames[index]["y"]
            poses.add(sheet.crop((x, y, x + 64, y + 64)).tobytes())
        motion[group] = motion.get(group, False) or len(poses) > 1
    for group, moving in motion.items():
        if not moving:
            raise ValueError(f"Animation has no movement: {group}")
    for alias in definition.get("animation_aliases", []):
        asset = next(a for a in assets if a["id"] == alias["asset_id"])
        animations.append({"id": alias["id"], "asset_id": asset["id"], "frames": [asset["frames"][0]],
                           "frame_rate": 6, "repeat": -1, "yoyo": False,
                           "entity": alias["entity"], "action": alias["action"], "direction": alias["direction"]})
    metadata = {key: definition[key] for key in ("id", "name", "description", "tags")}
    metadata.update(schema_version=1, version=definition["version"], image="sheet.png", columns=10, rows=sheet_rows,
                    frame_width=64, frame_height=64, frames=frames, assets=assets, animations=animations,
                    provenance={"generator": "OpenAI Imagegen", "license": "MIT", "license_text": (ROOT / "LICENSE").read_text(encoding="utf8"), "source_manifest": "production/manifest.json",
                                "sources": [{"file": s["file"], "sha256": s["sha256"]} for s in definition["sources"].values()],
                                "note": "Reviewed source poses; repeated source frames are intentional animation holds."})
    if artists:
        provenance = metadata["provenance"]
        refs = {a["source"] for a in definition["assets"] if "source" in a}
        provenance["sources"] = [s for k, s in zip(definition["sources"], provenance["sources"]) if k in refs] + artists
        provenance["generator"] = ("OpenAI Imagegen and " if refs else "") + "AuraGo pixel art"
        provenance["note"] = "Original pixel drawings and frame poses. Animation uses a fixed local origin."
    if definition.get("assemblies"):
        metadata["assemblies"] = []
        asset_map = {a["id"]: a for a in assets}
        for assembly in definition["assemblies"]:
            item = {k: v for k, v in assembly.items() if k != "parts"}
            item["parts"] = []
            for part in assembly["parts"]:
                asset = asset_map[part["asset_id"]]
                item["parts"].append({**part, "frame": asset["frames"][0]})
            metadata["assemblies"].append(item)
    target = PACKS / definition["id"]
    output = io.BytesIO()
    sheet.save(output, format="PNG", optimize=True)
    write_output(target / "sheet.png", output.getvalue(), check)
    write_output(target / "sheet.json", (json.dumps(metadata, ensure_ascii=False, indent=2) + "\n").encode("utf8"), check)
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=PACKS / "production/manifest.json")
    parser.add_argument("--source-root", type=Path, default=PACKS / "production")
    parser.add_argument("--pack")
    parser.add_argument("--check", action="store_true", help="Verify committed output without changing files")
    args = parser.parse_args()
    definitions = json.loads(args.manifest.read_text(encoding="utf8"))
    if args.pack and not any(d["id"] == args.pack for d in definitions):
        parser.error("unknown pack ID")
    for definition in definitions:
        if args.pack and args.pack != definition["id"]:
            continue
        result = pack(definition, args.source_root, args.check)
        print(f"Packed {result['id']}: {len(result['frames'])} RGBA frames, {len(result['animations'])} animations")
    write_output(args.manifest, (json.dumps(definitions, ensure_ascii=False, indent=2) + "\n").encode("utf8"), args.check)
    catalog_path = PACKS / "catalog.json"
    existing_catalog = json.loads(catalog_path.read_text(encoding="utf8")) if catalog_path.exists() else []
    if not isinstance(existing_catalog, list):
        raise ValueError("Sprite catalog must be a list")
    model = json.loads((PACKS / "aurago-low-poly/manifest.json").read_text(encoding="utf8"))
    catalog = catalog_records(definitions, model, existing_catalog)
    write_output(catalog_path, (json.dumps(catalog, ensure_ascii=False, indent=2) + "\n").encode("utf8"), args.check)


if __name__ == "__main__":
    main()
