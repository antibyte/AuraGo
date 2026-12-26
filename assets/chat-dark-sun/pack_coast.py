"""Packs the renderings of build_coast.py for the page.

py -3.13 pack_coast.py --work DIR --out ui/img/dark-sun [--sizes m,l]

lights-<size>.bin holds one grey WebP per light and layer, coast.json says where. Grey is brightness / scale, stored as root 2.2.
"""
import argparse
import io
import json
import os

import numpy as np
from PIL import Image
from scipy import ndimage as nd

SIZES = {"m": 1296, "l": 2160}          # height of the whole picture
RELIEF = ("coast", "shelf")
QUALITY = {"alpha": 88, "low": 84, "high": 86, "zenith": 84, "horizon": 78, "seam": 82, "fall": 84, "lava": 80, "core": 78}


def webp(a, quality, **more):
    f = io.BytesIO()
    Image.fromarray(a).save(f, "WEBP", quality=quality, method=6, **more)
    return f.getvalue()


def scaled(a, k):
    if k == 1:
        return a
    return np.asarray(Image.fromarray(a.astype(np.float32)).resize((max(1, round(a.shape[1] * k)), max(1, round(a.shape[0] * k))), Image.BOX if k <= 0.5 else Image.LANCZOS))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--sizes", default="m,l")
    a = ap.parse_args()
    load = lambda name: np.load(os.path.join(a.work, name + ".npy")).astype(np.float32)
    book = json.load(open(os.path.join(a.work, "coast.json")))
    blobs, relief = {s: [] for s in a.sizes.split(",")}, []
    layers = []
    for layer in book["layers"]:
        name = layer["name"]
        alpha = load(name + "-alpha")
        full = alpha.shape
        ys, xs = np.where(alpha > 0.004)
        y0, y1, x0, x1 = max(0, ys.min() - 4), min(full[0], ys.max() + 5), max(0, xs.min() - 4), min(full[1], xs.max() + 5)
        x1 -= (x1 - x0) % 2
        y1 -= (y1 - y0) % 2
        w0, h0, w1, h1 = layer["window"]
        window = [w0 + (w1 - w0) * x0 / full[1], h1 - (h1 - h0) * y1 / full[0], w0 + (w1 - w0) * x1 / full[1], h1 - (h1 - h0) * y0 / full[0]]
        entry = dict(name=name, window=[round(v, 6) for v in window], channels=["alpha"] + layer["channels"], scale=[1.0])
        cut = lambda p: p[y0:y1, x0:x1]
        planes = [np.clip(cut(alpha), 0, 1)]
        for channel in layer["channels"]:
            p = np.maximum(cut(load(name + "-" + channel)), 0)
            top = float(np.percentile(p[planes[0] > 0.5], 99.97)) if channel != "fall" else 14.0
            top = max(top, 1e-4)
            entry["scale"].append(round(top, 5))
            planes.append(p / top)
        colour = np.load(os.path.join(a.work, name + "-colour.npy")).astype(np.float32)[y0:y1, x0:x1]
        lum = colour @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        weight = planes[0] * np.minimum(lum, 0.5)
        blur = lambda p, r: nd.gaussian_filter(p, r)
        k = 0.25
        num = np.stack([scaled(blur(colour[..., i] * np.minimum(1, 0.5 / np.maximum(lum, 1e-3)) * planes[0], 2.0), k) for i in range(3)], -1)
        den = scaled(blur(weight, 2.0), k)
        far = np.stack([blur(num[..., i], 24) for i in range(3)], -1) / np.maximum(blur(den, 24), 1e-6)[..., None]
        tint = np.where(den[..., None] > 0.004, num / np.maximum(den, 1e-4)[..., None], far)
        tint = np.clip(tint / 2.0, 0, 1)
        for size in blobs:
            f = SIZES[size] / SIZES["l"]
            for channel, p in zip(entry["channels"], planes):
                s = np.clip(scaled(p, f), 0, 1)
                if channel != "alpha":
                    s = s ** (1 / 2.2)
                blobs[size].append((name, channel, webp((s * 255 + 0.5).astype(np.uint8), QUALITY.get(channel, 78))))
            blobs[size].append((name, "tint", webp((np.sqrt(tint) * 255 + 0.5).astype(np.uint8), 82)))
            entry.setdefault("size", {})[size] = [round((x1 - x0) * f), round((y1 - y0) * f)]
        if name in RELIEF:
            d = np.load(os.path.join(a.work, name + "-depth.npy"))          # first row is the lowest
            rows, cols = d.shape
            u = np.linspace(window[0], window[2], cols)
            v = np.linspace(window[1], window[3], rows)
            ci, ri = np.clip((u - w0) / (w1 - w0) * (cols - 1), 0, cols - 1), np.clip((v - h0) / (h1 - h0) * (rows - 1), 0, rows - 1)
            d = d[np.rint(ri).astype(int)][:, np.rint(ci).astype(int)]
            near = np.where(d > 0, d, 1e9)
            near = nd.minimum_filter(near, 3)                                 # what stands in front keeps its rim
            hole = near > 1e8
            _, (iy, ix) = nd.distance_transform_edt(hole, return_indices=True)
            inverse = 1 / near[iy, ix]
            inverse[nd.distance_transform_edt(hole) > 5] = 0
            entry["cells"], entry["at"] = [cols, rows], sum(len(r) for r in relief)
            relief.append((inverse / 0.5 * 65535).clip(0, 65535).astype(np.uint16).reshape(-1))
        layers.append(entry)
        print(name, entry["size"], "scale", dict(zip(entry["channels"], entry["scale"])), flush=True)
    out = {k: book[k] for k in ("aspect", "eye", "half", "horizon", "sphere", "terrace", "bowls", "keys")}
    out["falls"] = book["falls"]
    out["layers"], out["files"] = layers, {}
    for size, parts in blobs.items():
        at, index = 0, {}
        with open(os.path.join(a.out, "lights-%s.bin" % size), "wb") as f:
            for name, channel, data in parts:
                f.write(data)
                index.setdefault(name, {})[channel] = [at, len(data)]
                at += len(data)
        out["files"][size] = index
        print(size, "%d KB" % (at // 1024), {n: {c: v[1] // 1024 for c, v in i.items()} for n, i in index.items()})
    np.concatenate(relief).tofile(os.path.join(a.out, "relief.bin"))
    json.dump(out, open(os.path.join(a.out, "coast.json"), "w"), separators=(",", ":"))


main()
