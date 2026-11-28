# StarTrader ship pipeline, step 2: carve a ship volume out of its views and write the registered pictures.
#
# Input (work folder of step 1): <id>-top.png (nose up), <id>-side.png (nose left), <id>-front.png and, when
# present, <id>-rear.png and <id>-hero.png.
# Output per ship in the work folder:
#   <id>-field.npz            smoothed occupancy field [y, x, z]: y 0 = top, x 0 = the ship's left (+X), z 0 = nose
#   <id>-<view>.tex.png       registered pictures top, side, front, rear (RGBA; the colour is spread under the
#                             transparent parts because the 3D projection ignores alpha)
#   <id>-<view>.mask.png      livery masks for top, side, front, rear and hero (R paint A, G paint B, B glow)
#   <id>-carve.json           sizes, paint colours, engine positions
#
# The volume is the intersection of the three silhouettes (a visual hull). Each cross-section is then rounded: the
# thick part of a section is opened with a disc whose radius is a share of its inscribed radius (round ships get
# round sections, boxy ships keep their boxes), while thin parts such as fins, wings and guns are kept.
#
# Liveries never repaint a ship. A livery shifts hue, saturation and value inside the two paint zones of the masks,
# so the default livery is the untouched painting.
#
# Run:  py -3.13 assets/startrader/ship_carve.py --views <work dir> [--only ids]
import argparse
import colorsys
import json
import os

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

NZ = 288          # voxels along the ship
TS = 3            # picture pixels per voxel

# length in metres, roundness of the sections (0 box .. 1 fully round)
HULLS = {
    "sparrow": (12, 0.90), "mule": (24, 0.35), "drifter": (22, 0.55), "packhorse": (45, 0.30),
    "caravel": (40, 0.90), "leviathan": (110, 1.00), "argosy": (140, 0.85), "stiletto": (30, 0.90),
    "wasp": (11, 0.80), "corsair": (26, 0.50), "marauder": (60, 0.55), "lancer": (16, 0.70),
    "warden": (48, 0.50), "bastion": (160, 0.45),
    # space structures (not ships): the "length" is the long side of their top view
    "station-ring": (220, 0.90), "station-dock": (260, 0.25), "station-haven": (300, 0.80), "gate": (320, 0.60),
}
SHIPS = [h for h in HULLS if not h.startswith("station") and h != "gate"]
LUMA = np.array([0.299, 0.587, 0.114], np.float32)


def load_view(path):
    im = Image.open(path).convert("RGBA")
    a = np.asarray(im)[..., 3] > 127
    core = ndi.binary_opening(a, iterations=2)          # antennas do not decide the bounds
    ys, xs = np.nonzero(core if core.any() else a)
    return im.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))


def resize_rgba(im, w, h):
    arr = np.asarray(im).astype(np.float32) / 255.0
    pre = arr.copy()
    pre[..., :3] *= pre[..., 3:4]
    out = cv2.resize(pre, (w, h), interpolation=cv2.INTER_AREA if w < im.size[0] else cv2.INTER_LANCZOS4)
    out = np.clip(out, 0, 1)
    al = out[..., 3:4]
    out[..., :3] = np.where(al > 1e-3, out[..., :3] / np.maximum(al, 1e-3), 0)
    return np.clip(out, 0, 1)


def mask_of(tex):
    h, w = tex.shape[0] // TS, tex.shape[1] // TS
    a = tex[..., 3].reshape(h, TS, w, TS).mean(axis=(1, 3))
    return a > 0.5


def round_section(sec, k):
    """Round one cross-section [y, x]: open thick parts with a disc, keep thin parts."""
    out = np.zeros_like(sec)
    lbl, n = ndi.label(sec)
    for i in range(1, n + 1):
        comp = lbl == i
        if comp.sum() < 4:
            continue
        edt = ndi.distance_transform_edt(comp)
        r = k * float(edt.max())
        if r < 1.5:
            out |= comp
            continue
        core = edt >= r
        opened = (ndi.distance_transform_edt(~core) < r) & comp
        rest = comp & ~opened
        if rest.any():
            far = rest & (ndi.distance_transform_edt(~opened) > 0.5 * r + 1.0)
            if far.any():
                opened |= ndi.binary_propagation(far, mask=rest)
        out |= opened
    return out


def carve(top, side, front, k):
    t = mask_of(top)            # [z, x]
    s = mask_of(side)           # [y, z]
    f = mask_of(front)          # [y, x]
    vol = t.T[None, :, :] & s[:, None, :] & f[:, :, None]
    for z in range(vol.shape[2]):
        if vol[:, :, z].any():
            vol[:, :, z] = round_section(vol[:, :, z], k)
    lbl, n = ndi.label(vol)     # drop loose crumbs, keep everything of real size
    if n > 1:
        sizes = ndi.sum(vol, lbl, index=np.arange(1, n + 1))
        vol = np.isin(lbl, 1 + np.flatnonzero(sizes > max(40, 0.002 * sizes.max())))
    return vol


def spread_colour(tex):
    solid = tex[..., 3] > 0.6
    idx = ndi.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    out = tex.copy()
    out[..., :3] = tex[idx[0], idx[1], :3]
    return out


def lab_of(rgb01):
    return cv2.cvtColor((np.clip(rgb01, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)


def chroma_hue(rgb01):
    lab = lab_of(rgb01)
    a, b = lab[..., 1] - 128.0, lab[..., 2] - 128.0
    return np.hypot(a, b), np.degrees(np.arctan2(b, a)) % 360.0, lab[..., 0] / 255.0


def paint_colours(texes):
    """The (up to) two livery colours of a ship from all views: strongly coloured paint, not cream or metal."""
    hue, wgt, col = [], [], []
    total = 0.0
    for tex in texes:
        m = tex[..., 3] > 0.9
        total += float(m.sum())
        c, h, light = chroma_hue(tex[..., :3])
        sel = m & (c > 34) & (light > 0.16)
        hue.append(h[sel])
        wgt.append(c[sel])
        col.append(tex[..., :3][sel])
    hue, wgt, col = np.concatenate(hue), np.concatenate(wgt), np.concatenate(col)
    hist, _ = np.histogram(hue, bins=72, range=(0, 360), weights=wgt)
    hist = ndi.gaussian_filter1d(hist.astype(np.float64), 1.5, mode="wrap")
    found = []
    for _ in range(2):
        centre = int(np.argmax(hist)) * 5.0 + 2.5
        member = np.abs((hue - centre + 180) % 360 - 180) < 26
        share = float(member.sum()) / max(total, 1.0)
        if share < 0.02:
            break
        pix = col[member]
        lum = pix @ LUMA
        ref = np.median(pix[lum >= np.percentile(lum, 55)], axis=0)
        found.append({"labHue": round(centre, 1), "rgb": [round(float(v), 4) for v in ref],
                      "hsv": [round(float(v), 4) for v in colorsys.rgb_to_hsv(*[float(v) for v in ref])],
                      "share": round(share, 4)})
        for b in range(72):
            if abs((b * 5.0 + 2.5 - centre + 180) % 360 - 180) < 36:
                hist[b] = 0
    return found


def paint_mask(tex, paints):
    """Livery mask of one picture: R paint A, G paint B, B glow (bright lamps and engine fire)."""
    c, h, light = chroma_hue(tex[..., :3])
    mask = np.zeros(tex.shape[:2] + (3,), np.float32)
    for ch, paint in enumerate(paints[:2]):
        d = np.abs((h - paint["labHue"] + 180) % 360 - 180)
        m = np.clip((32 - d) / 10.0, 0, 1) * np.clip((c - 26) / 10.0, 0, 1) * np.clip((light - 0.12) / 0.08, 0, 1)
        mask[..., ch] = ndi.gaussian_filter(m, 0.7)
    hsv = cv2.cvtColor((np.clip(tex[..., :3], 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    glow = np.clip((hsv[..., 2] / 255.0 - 0.88) / 0.08, 0, 1) * np.clip((hsv[..., 1] / 255.0 - 0.35) / 0.2, 0, 1)
    lbl, n = ndi.label(glow > 0.5)
    if n:
        sizes = ndi.sum(glow > 0.5, lbl, index=np.arange(1, n + 1))
        glow = glow * np.isin(lbl, 1 + np.flatnonzero(sizes < 0.006 * glow.size))
    mask[..., 2] = ndi.gaussian_filter(glow, 0.8) * (tex[..., 3] > 0.5)
    mask[..., 0] *= tex[..., 3] > 0.5
    mask[..., 1] *= tex[..., 3] > 0.5
    return np.clip(mask, 0, 1)


def find_engines(rear, vol, voxel):
    """Engine nozzles as [x, y, z, radius] in ship space, from the glowing discs of the rear view."""
    ny, nx, nz = vol.shape
    hsv = cv2.cvtColor((np.clip(rear[..., :3], 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    hue, sat, val = hsv[..., 0] * 2.0, hsv[..., 1] / 255.0, hsv[..., 2] / 255.0
    warm = ((hue < 62) | (hue > 345)) & (sat > 0.45) & (val > 0.72) & (rear[..., 3] > 0.8)
    warm = ndi.binary_opening(warm, iterations=1)
    lbl, n = ndi.label(warm)
    engines = []
    for i in range(1, n + 1):
        ys, xs = np.nonzero(lbl == i)
        h, w = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
        area = len(ys)
        if area < 0.0012 * warm.size or max(h, w) > 2.2 * min(h, w) or area < 0.5 * h * w * 0.6:
            continue
        cy, cx = ys.mean() / TS, xs.mean() / TS                 # voxel coordinates
        iy, ix = int(np.clip(cy, 0, ny - 1)), int(np.clip(cx, 0, nx - 1))
        col = np.flatnonzero(vol[iy, ix, :])
        tail = int(col.max()) if len(col) else nz - 1
        engines.append([round(((nx - 1) / 2.0 - cx) * voxel, 3), round(((ny - 1) / 2.0 - cy) * voxel, 3),
                        round(((nz - 1) / 2.0 - tail) * voxel, 3), round(0.25 * (h + w) / TS * voxel, 3)])
    engines.sort(key=lambda e: (-e[3], -e[0]))
    return engines[:8]


def save_rgba(path, arr):
    Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(path)


def save_mask(path, mask):
    Image.fromarray((np.clip(mask, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB").save(path)


def build(views, hid):
    length, k = HULLS[hid]
    top = load_view(os.path.join(views, "%s-top.png" % hid))
    side = load_view(os.path.join(views, "%s-side.png" % hid))
    front = load_view(os.path.join(views, "%s-front.png" % hid))
    nx = max(8, int(round(top.size[0] / top.size[1] * NZ)))
    ny = max(8, int(round(side.size[1] / side.size[0] * NZ)))
    t = resize_rgba(top, nx * TS, NZ * TS)
    s = resize_rgba(side, NZ * TS, ny * TS)
    f = resize_rgba(front, nx * TS, ny * TS)
    # the front view may show the ship's left on either side: take the orientation that fits the top view
    pt, pf = mask_of(t).mean(axis=0), mask_of(f).mean(axis=0)
    mirror = bool(np.dot(pt - pt.mean(), pf[::-1] - pf.mean()) > np.dot(pt - pt.mean(), pf - pf.mean()) + 1e-6)
    if mirror:
        f = f[:, ::-1].copy()
    pictures = {"top": t, "side": s, "front": f}
    rear_path = os.path.join(views, "%s-rear.png" % hid)
    if os.path.exists(rear_path):
        r = resize_rgba(load_view(rear_path), nx * TS, ny * TS)
        pr = mask_of(r).mean(axis=0)                     # seen from behind, the ship's left is on the left
        if np.dot(pt - pt.mean(), pr[::-1] - pr.mean()) > np.dot(pt - pt.mean(), pr - pr.mean()) + 1e-6:
            r = r[:, ::-1].copy()
        pictures["rear"] = r
    vol = carve(t, s, f, k)
    field = ndi.gaussian_filter(vol.astype(np.float32), 0.9)
    voxel = length / NZ
    paints = paint_colours([t, s, f])
    sizes = {}
    for name, tex in pictures.items():
        save_mask(os.path.join(views, "%s-%s.mask.png" % (hid, name)), paint_mask(tex, paints))
        save_rgba(os.path.join(views, "%s-%s.tex.png" % (hid, name)), spread_colour(tex))
        sizes[name] = [tex.shape[1], tex.shape[0]]
    hero_path = os.path.join(views, "%s-hero.png" % hid)
    if os.path.exists(hero_path):
        hero = np.asarray(Image.open(hero_path).convert("RGBA")).astype(np.float32) / 255.0
        save_mask(os.path.join(views, "%s-hero.mask.png" % hid), paint_mask(hero, paints))
        sizes["hero"] = [hero.shape[1], hero.shape[0]]
    engines = find_engines(pictures["rear"], vol, voxel) if "rear" in pictures else []
    np.savez_compressed(os.path.join(views, "%s-field.npz" % hid), field=field.astype(np.float16),
                        voxel=np.float32(voxel))
    meta = {
        "id": hid, "length": length, "voxel": voxel, "dims": {"nx": nx, "ny": ny, "nz": NZ},
        "size": {"width": round(nx * voxel, 3), "height": round(ny * voxel, 3), "length": float(length)},
        "frontMirrored": mirror, "pictures": sizes, "filled": round(float(vol.mean()), 4),
        "paints": paints, "engines": engines,
    }
    with open(os.path.join(views, "%s-carve.json" % hid), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(meta, fh, indent=1)
    print(hid, "dims", (nx, ny, NZ), "paints", [(p["labHue"], p["share"]) for p in paints],
          "engines", len(engines), "views", sorted(sizes))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--views", required=True)
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    for hid in ([s for s in args.only.split(",") if s] or SHIPS):
        build(args.views, hid)


if __name__ == "__main__":
    main()
