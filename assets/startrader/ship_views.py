# StarTrader ship pipeline, step 1: cut the three orthographic views (top, side, front) out of a concept sheet.
#
# A concept sheet is one generated picture on a flat mid-grey ground with exactly three views of one ship, left to
# right: TOP (nose up), SIDE (nose left), FRONT. This script finds the three views, mattes them (alpha), removes the
# grey fringe and writes them as RGBA PNGs plus a JSON with their pixel sizes.
#
# Run:  py -3.13 assets/startrader/ship_views.py --concepts <dir with concept-<id>.png> --out <work dir> [--only ids]
# Needs numpy, scipy, opencv-python and Pillow. Output is a work folder outside the repository.
import argparse
import json
import os

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HULLS = ["sparrow", "mule", "drifter", "packhorse", "caravel", "leviathan", "argosy", "stiletto", "wasp", "corsair",
         "marauder", "lancer", "warden", "bastion"]


def ground_model(rgb):
    """Smooth estimate of the grey ground under the ships (the ground has a soft vignette)."""
    h, w, _ = rgb.shape
    border = np.zeros((h, w), bool)
    b = 28
    border[:b, :] = border[-b:, :] = border[:, :b] = border[:, -b:] = True
    med = np.median(rgb[border].reshape(-1, 3), axis=0)
    # rough foreground, then fill the ground estimate over it by repeated blurring of ground-only pixels
    dist = np.linalg.norm(rgb.astype(np.float32) - med, axis=2)
    fg = ndi.binary_dilation(dist > 26, iterations=18)
    ground = rgb.astype(np.float32).copy()
    weight = (~fg).astype(np.float32)
    ground *= weight[..., None]
    for sigma in (40, 80, 160):
        num = np.stack([ndi.gaussian_filter(ground[..., c], sigma) for c in range(3)], axis=2)
        den = ndi.gaussian_filter(weight, sigma)[..., None]
        est = num / np.maximum(den, 1e-4)
        missing = den[..., 0] < 0.05
        if not missing.any():
            break
    est[missing] = med
    return est


def matte(rgb):
    """Boolean foreground mask of all ships on the sheet."""
    est = ground_model(rgb)
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    lab_g = cv2.cvtColor(np.clip(est, 0, 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)
    d = np.linalg.norm(lab - lab_g, axis=2)
    strong = d > 16
    strong = ndi.binary_opening(strong, iterations=1)
    strong = ndi.binary_closing(strong, iterations=4)
    strong = fill_small_holes(strong, d)
    # keep blobs of real size only
    lbl, n = ndi.label(strong)
    sizes = ndi.sum(strong, lbl, index=np.arange(1, n + 1))
    keep = np.isin(lbl, 1 + np.flatnonzero(sizes > 1500))
    # refine the outline with GrabCut: sure ground far away, sure ship well inside, the band between is decided
    gc = np.full(keep.shape, cv2.GC_BGD, np.uint8)
    gc[ndi.binary_dilation(keep, iterations=10)] = cv2.GC_PR_BGD
    gc[ndi.binary_dilation(keep, iterations=2)] = cv2.GC_PR_FGD
    gc[ndi.binary_erosion(keep, iterations=5)] = cv2.GC_FGD
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    cv2.grabCut(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), gc, None, bgd, fgd, 4, cv2.GC_INIT_WITH_MASK)
    fine = (gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD)
    fine = fill_small_holes(ndi.binary_closing(fine, iterations=2), d)
    fine = ndi.binary_opening(fine, iterations=1)
    return fine, est


def fill_small_holes(mask, d):
    """Fill holes in the mask, except large ones that show the plain ground (a ring you can look through)."""
    holes = ndi.binary_fill_holes(mask) & ~mask
    lbl, n = ndi.label(holes)
    if not n:
        return mask
    idx = np.arange(1, n + 1)
    sizes = ndi.sum(holes, lbl, index=idx)
    ground_share = ndi.mean(d < 9, lbl, index=idx)
    keep_open = np.isin(lbl, idx[(sizes > 600) & (ground_share > 0.8)])
    return mask | (holes & ~keep_open)


def split_views(mask):
    """The three largest blobs, left to right, each with everything that hangs together with it."""
    lbl, n = ndi.label(ndi.binary_dilation(mask, iterations=6))
    sizes = ndi.sum(mask, lbl, index=np.arange(1, n + 1))
    order = np.argsort(sizes)[::-1][:3]
    if len(order) < 3:
        raise SystemExit("found %d views instead of 3" % len(order))
    boxes = []
    for i in order:
        part = (lbl == i + 1) & mask
        ys, xs = np.nonzero(part)
        boxes.append((xs.mean(), part, (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)))
    boxes.sort(key=lambda b: b[0])
    return [(b[1], b[2]) for b in boxes]


def cut(rgb, part, box, pad=6):
    x0, y0, x1, y1 = box
    h, w = part.shape
    x0, y0, x1, y1 = max(0, x0 - pad), max(0, y0 - pad), min(w, x1 + pad), min(h, y1 + pad)
    m = part[y0:y1, x0:x1]
    col = rgb[y0:y1, x0:x1].astype(np.float32)
    # soft edge: one pixel of feathering inside the outline
    soft = np.clip(ndi.gaussian_filter(m.astype(np.float32), 0.8) * 1.6 - 0.3, 0, 1)
    soft[~ndi.binary_dilation(m, iterations=1)] = 0
    # pull colour from inside over the rim so no grey fringe is left
    inner = ndi.binary_erosion(m, iterations=2)
    idx = ndi.distance_transform_edt(~inner, return_distances=False, return_indices=True)
    col = col[idx[0], idx[1]]
    out = np.dstack([np.clip(col, 0, 255), soft * 255]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def cut_single(path):
    """One view on a grey ground (the rear view sheet): the largest blob with everything that hangs with it."""
    rgb = np.asarray(Image.open(path).convert("RGB"))
    mask, _ = matte(rgb)
    lbl, n = ndi.label(ndi.binary_dilation(mask, iterations=6))
    sizes = ndi.sum(mask, lbl, index=np.arange(1, n + 1))
    part = (lbl == 1 + int(np.argmax(sizes))) & mask
    ys, xs = np.nonzero(part)
    return cut(rgb, part, (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def trim_alpha(path, cut_below=40):
    """A picture that already has alpha (the hero view): drop the near-invisible haze and trim to the content."""
    im = Image.open(path).convert("RGBA")
    arr = np.asarray(im).copy()
    arr[..., 3][arr[..., 3] < cut_below] = 0
    solid = arr[..., 3] > 127
    lbl, n = ndi.label(ndi.binary_dilation(solid, iterations=4))
    if n > 1:                                             # stray specks away from the ship
        sizes = ndi.sum(solid, lbl, index=np.arange(1, n + 1))
        keep = np.isin(lbl, 1 + np.flatnonzero(sizes > 0.01 * sizes.max()))
        arr[..., 3][~keep] = 0
    ys, xs = np.nonzero(arr[..., 3] > 0)
    return Image.fromarray(arr, "RGBA").crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--concepts", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--only", default="")
    ap.add_argument("--extra", action="store_true", help="cut ship-<id>-rear.png and ship-<id>-hero.png instead")
    args = ap.parse_args()
    ids = [s for s in args.only.split(",") if s] or HULLS
    os.makedirs(args.out, exist_ok=True)
    if args.extra:
        for hid in ids:
            rear = os.path.join(args.concepts, "ship-%s-rear.png" % hid)
            hero = os.path.join(args.concepts, "ship-%s-hero.png" % hid)
            done = []
            if os.path.exists(rear):
                cut_single(rear).save(os.path.join(args.out, "%s-rear.png" % hid))
                done.append("rear")
            if os.path.exists(hero):
                trim_alpha(hero).save(os.path.join(args.out, "%s-hero.png" % hid))
                done.append("hero")
            print(hid, done)
        return
    for hid in ids:
        src = os.path.join(args.concepts, "concept-%s.png" % hid)
        rgb = np.asarray(Image.open(src).convert("RGB"))
        mask, _ = matte(rgb)
        views = split_views(mask)
        meta = {"id": hid, "source": os.path.basename(src), "views": {}}
        for name, (part, box) in zip(("top", "side", "front"), views):
            im = cut(rgb, part, box)
            im.save(os.path.join(args.out, "%s-%s.png" % (hid, name)))
            meta["views"][name] = {"w": im.size[0], "h": im.size[1]}
        with open(os.path.join(args.out, "%s-views.json" % hid), "w", encoding="utf-8", newline="\n") as fh:
            json.dump(meta, fh, indent=1)
        print(hid, {k: (v["w"], v["h"]) for k, v in meta["views"].items()})


if __name__ == "__main__":
    main()
