"""Give occlusion its own image in the exported GLB.

Blender's exporter packs AO (second UV set) into the red channel of the
roughness/metal texture. Lossy WebP then bleeds the two layouts into each other,
so both are re-encoded as separate images here.
"""
import json
import os
import shutil
import struct
import subprocess
import sys


def encode_webp(png, path, quality, mode):
    """Encode with Pillow in the system Python; Blender's WebP writer is far larger."""
    launcher = ["py", "-3.13"] if shutil.which("py") else ["python3"]
    subprocess.run(launcher + ["-I", os.path.abspath(__file__), png, path, str(quality), mode], check=True)
    with open(path, "rb") as fh:
        return fh.read()


def split_occlusion(glb, orm_webp, ao_webp):
    with open(glb, "rb") as fh:
        data = fh.read()
    json_len = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + json_len])
    blob = data[20 + json_len + 8:]

    views = []
    for view in doc["bufferViews"]:
        start = view.get("byteOffset", 0)
        views.append(blob[start:start + view["byteLength"]])

    material = next(m for m in doc["materials"] if "occlusionTexture" in m)
    packed = material["pbrMetallicRoughness"]["metallicRoughnessTexture"]["index"]
    if material["occlusionTexture"]["index"] != packed:
        return
    texture = doc["textures"][packed]
    source = texture.get("extensions", {}).get("EXT_texture_webp", texture)["source"]
    image = doc["images"][source]
    image["name"] = "hull_orm"
    views[image["bufferView"]] = orm_webp

    views.append(ao_webp)
    doc["bufferViews"].append({"buffer": 0, "byteLength": len(ao_webp)})
    doc["images"].append({"bufferView": len(views) - 1, "mimeType": "image/webp", "name": "hull_ao"})
    extra = {"extensions": {"EXT_texture_webp": {"source": len(doc["images"]) - 1}}}
    if "sampler" in texture:
        extra["sampler"] = texture["sampler"]
    doc["textures"].append(extra)
    material["occlusionTexture"]["index"] = len(doc["textures"]) - 1

    out = bytearray()
    for view, chunk in zip(doc["bufferViews"], views):
        out += b"\x00" * (-len(out) % 4)
        view["byteOffset"] = len(out)
        view["byteLength"] = len(chunk)
        out += chunk
    out += b"\x00" * (-len(out) % 4)
    doc["buffers"] = [{"byteLength": len(out)}]
    text = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    text += b" " * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(out)
    tmp = glb + ".tmp"
    with open(tmp, "wb") as fh:
        fh.write(struct.pack("<4sII", b"glTF", 2, total))
        fh.write(struct.pack("<I4s", len(text), b"JSON") + text)
        fh.write(struct.pack("<I4s", len(out), b"BIN\x00") + bytes(out))
    os.replace(tmp, glb)


if __name__ == "__main__":
    from PIL import Image

    source, target, level, colour_mode = sys.argv[1:5]
    Image.open(source).convert(colour_mode).save(target, "WEBP", quality=int(level), method=6)
