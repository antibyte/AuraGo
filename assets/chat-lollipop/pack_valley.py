"""Pack the rendered layers of the candy valley for the browser.

  py -3.13 -I pack_valley.py --work DIR --sheets DIR --out ui/3d/chat-lollipop/v1

DIR holds <layer>.npy, <layer>-depth.npy and <layer>.json from build_valley.py, the sheets are cloud.png and puff.png.
Writes for every layer a picture in two sizes (straight alpha, sRGB, light divided by SCALE), one file with the relief of
all layers, the sky sheets and valley.json. Needs Pillow, numpy and scipy.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

LAYERS = ("hills", "bridge", "ground", "left", "right")
SCALE = 2.0
SIZES = {"l": 2160, "m": 1200}


def shrink(x, w, h):
    return np.stack([np.asarray(Image.fromarray(x[..., k]).resize((w, h), Image.LANCZOS)) for k in range(x.shape[2])], -1)


def bleed(rgb, a):
    """Colour under the clear pixels: taken from the nearest solid ones, so that no dark rim appears."""
    levels = [(rgb * a[..., None], a)]
    while min(levels[-1][1].shape) > 2:
        c, w = levels[-1]
        h2, w2 = (c.shape[0] + 1) // 2, (c.shape[1] + 1) // 2
        pad = np.pad(c, ((0, h2 * 2 - c.shape[0]), (0, w2 * 2 - c.shape[1]), (0, 0)))
        pw = np.pad(w, ((0, h2 * 2 - w.shape[0]), (0, w2 * 2 - w.shape[1])))
        levels.append((pad.reshape(h2, 2, w2, 2, 3).sum((1, 3)), pw.reshape(h2, 2, w2, 2).sum((1, 3))))
    c, w = levels[-1]
    fill = c / np.maximum(w, 1e-6)[..., None]
    for c, w in levels[-2::-1]:
        up = fill.repeat(2, 0).repeat(2, 1)[:c.shape[0], :c.shape[1]]
        k = np.clip(w * 4, 0, 1)[..., None]
        fill = c / np.maximum(w, 1e-6)[..., None] * k + up * (1 - k)
    return fill


def encode(rgb):
    x = np.clip(rgb / SCALE, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-8), 1 / 2.4) - 0.055)


def save(rgb, a, path, quality):
    noise = np.random.default_rng(7).random(a.shape)[..., None] - 0.5
    out = np.concatenate([encode(rgb) * 255 + noise, a[..., None] * 255], -1)
    Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8), "RGBA").save(path, "WEBP", quality=quality, alpha_quality=95, method=6, exact=True)
    return path.stat().st_size


def relief(d):
    """Inverse depth as uint16. Rims belong to what stands in front, empty cells next to the layer continue it."""
    inv = np.where(d > 0, 1 / np.maximum(d, 1e-3), 0)
    pad = np.pad(inv, 1)
    near = np.max([pad[1 + y:pad.shape[0] - 1 + y, 1 + x:pad.shape[1] - 1 + x] for y in (-1, 0, 1) for x in (-1, 0, 1)], 0)
    out = np.where(near > inv * 1.12, near, inv)
    for _ in range(2):
        pad = np.pad(out, 1)
        ring = [pad[1 + y:pad.shape[0] - 1 + y, 1 + x:pad.shape[1] - 1 + x] for y in (-1, 0, 1) for x in (-1, 0, 1)]
        count = np.sum([r > 0 for r in ring], 0)
        out = np.where(out > 0, out, np.where(count > 0, np.sum(ring, 0) / np.maximum(count, 1), 0))
    # Soft steps: when the camera sways, a rim bends a little instead of breaking into teeth.
    there = (out > 0).astype(float)
    soft = ndimage.gaussian_filter(out, 1.1, mode="nearest") / np.maximum(ndimage.gaussian_filter(there, 1.1, mode="nearest"), 1e-6)
    return np.clip(np.round(soft * there * 65535 / 0.5), 0, 65535).astype("<u2")


def cells(path, columns, rows=2, size=512):
    """Lay the single pieces of a sheet out in even square cells, each one in the middle of its cell."""
    im = np.asarray(Image.open(path).convert("RGBA"), dtype=np.float32) / 255
    alpha = np.clip((im[..., 3] - 0.02) / 0.96, 0, 1)
    marks, _ = ndimage.label(alpha > 0.03)
    big = np.argsort(-np.bincount(marks.ravel())[1:])[:columns * rows] + 1
    boxes = ndimage.find_objects(marks)
    big = sorted(big, key=lambda k: (boxes[k - 1][0].start + boxes[k - 1][0].stop > im.shape[0] and 1 or 0, boxes[k - 1][1].start))
    reach = max(max(s.stop - s.start for s in boxes[k - 1]) for k in big)
    # Loose hairs belong to the piece next to them.
    near = ndimage.distance_transform_edt(~np.isin(marks, big), return_distances=False, return_indices=True)
    owner = marks[tuple(near)]
    light = np.where(im[..., :3] <= 0.04045, im[..., :3] / 12.92, ((im[..., :3] + 0.055) / 1.055) ** 2.4) * SCALE
    light = bleed(light, alpha)
    out, mask = np.zeros((rows * size, columns * size, 3), np.float32), np.zeros((rows * size, columns * size), np.float32)
    for n, k in enumerate(big):
        ys, xs = boxes[k - 1]
        side = round(reach * 1.03)
        y0, x0 = (ys.start + ys.stop - side) // 2, (xs.start + xs.stop - side) // 2
        pad = ((max(0, -y0), max(0, y0 + side - im.shape[0])), (max(0, -x0), max(0, x0 + side - im.shape[1])))
        cut = np.s_[max(0, y0):y0 + side, max(0, x0):x0 + side]
        c = np.pad(light[cut], (*pad, (0, 0)), mode="edge")
        m = np.pad(np.where(owner[cut] == k, alpha[cut], 0), pad)
        j, i = divmod(n, columns)
        at = np.s_[j * size:(j + 1) * size, i * size:(i + 1) * size]
        out[at], mask[at] = np.maximum(shrink(c, size, size), 0), np.clip(shrink(m[..., None], size, size)[..., 0], 0, 1)
    return out, mask


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", type=Path, required=True)
    ap.add_argument("--sheets", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--quality", type=int, default=88)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    book, blob, total = dict(scale=SCALE, layers=[]), b"", 0
    for name in LAYERS:
        meta = json.loads((a.work / f"{name}.json").read_text())
        x = np.load(a.work / f"{name}.npy").astype(np.float32)
        alpha = np.clip(x[..., 3], 0, 1)
        rgb = bleed(np.maximum(x[..., :3], 0) / np.maximum(alpha, 1e-4)[..., None], alpha)
        share = (meta["window"][3] - meta["window"][1])
        for tag, full in SIZES.items():
            h = min(x.shape[0], round(full * share))
            w = round(x.shape[1] * h / x.shape[0])
            c, m = (rgb, alpha) if h == x.shape[0] else (np.maximum(shrink(rgb, w, h), 0), np.clip(shrink(alpha[..., None], w, h)[..., 0], 0, 1))
            total += save(c, m, a.out / f"valley-{name}-{tag}.webp", a.quality)
        grid = relief(np.load(a.work / f"{name}-depth.npy"))
        book["layers"].append(dict(name=name, window=[round(v, 6) for v in meta["window"]], cells=[grid.shape[1], grid.shape[0]], at=len(blob) // 2))
        blob += grid.tobytes()
        print(name, x.shape, "cells", grid.shape, flush=True)
    for key in ("eye", "half", "aspect", "sun", "track", "river", "fall", "lollies"):
        book[key] = meta[key]
    (a.out / "relief.bin").write_bytes(blob)
    (a.out / "valley.json").write_text(json.dumps(book, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    for sheet, columns in (("cloud", 3), ("puff", 2)):
        c, m = cells(a.sheets / f"{sheet}.png", columns)
        total += save(c, m, a.out / f"{sheet}.webp", a.quality)
    print("pictures", round(total / 1e6, 2), "MB, relief", round(len(blob) / 1e3), "KB")


if __name__ == "__main__":
    main()
