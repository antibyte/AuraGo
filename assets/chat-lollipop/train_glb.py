"""Re-encode the images of the exported train as WebP with Pillow (Blender's writer is far larger)."""
import json
import os
import shutil
import struct
import subprocess
import sys

QUALITY = {"train_base": 85, "train_normal": 81, "train_orm": 76}


def finish(glb, work):
    with open(glb, "rb") as fh:
        data = fh.read()
    json_len = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + json_len])
    blob = data[20 + json_len + 8:]
    views = [blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]] for v in doc["bufferViews"]]
    launcher = ["py", "-3.13"] if shutil.which("py") else ["python3"]
    for image in doc.get("images", []):
        name = image["name"].split(".")[0]
        source = os.path.join(work, name + ".png")
        target = os.path.join(work, name + ".webp")
        subprocess.run(launcher + ["-I", os.path.abspath(__file__), source, target, str(QUALITY[name])], check=True)
        with open(target, "rb") as fh:
            views[image["bufferView"]] = fh.read()
        print("[train] image", name, len(views[image["bufferView"]]), "bytes", flush=True)
        image["mimeType"] = "image/webp"
    for texture in doc.get("textures", []):
        if "source" in texture:
            texture.setdefault("extensions", {})["EXT_texture_webp"] = {"source": texture.pop("source")}
    for key in ("extensionsUsed", "extensionsRequired"):
        if "EXT_texture_webp" not in doc.get(key, []):
            doc[key] = doc.get(key, []) + ["EXT_texture_webp"]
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

    source, target, level = sys.argv[1:4]
    Image.open(source).convert("RGB").save(target, "WEBP", quality=int(level), method=6)
