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
# livery zones A and B per design: nominal HSV hue in degrees and the least saturation that still counts as paint
PAINT = {
    "sparrow": [(22, 0.55)], "mule": [(44, 0.50), (220, 0.35)], "drifter": [(4, 0.45)],
    "packhorse": [(215, 0.35)], "caravel": [(6, 0.45)], "leviathan": [(125, 0.30)],
    "argosy": [(285, 0.25), (42, 0.50)], "stiletto": [(175, 0.25)], "wasp": [(46, 0.55), (10, 0.50)],
    "corsair": [(6, 0.50)], "marauder": [(2, 0.45)], "lancer": [(220, 0.35)], "warden": [(215, 0.35)],
    "bastion": [(25, 0.55), (220, 0.35)],
    "station-ring": [(215, 0.35), (45, 0.50)], "station-dock": [(18, 0.55)], "station-haven": [(4, 0.40)],
    "gate": [(4, 0.45), (215, 0.35)],
    # models without a three-view sheet (build_extras.py). The farm station has none: its crops are as green as
    # its markings, a livery would repaint the fields.
    "station-military": [(2, 0.40)], "station-research": [(176, 0.30)], "station-mining": [(46, 0.50)],
}
# number of engine nozzles per ship
ENGINES = {"sparrow": 2, "mule": 2, "drifter": 2, "packhorse": 3, "caravel": 3, "leviathan": 4, "argosy": 3,
           "stiletto": 1, "wasp": 1, "corsair": 3, "marauder": 2, "lancer": 2, "warden": 2, "bastion": 6}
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


def hsv_of(rgb01):
    hsv = cv2.cvtColor((np.clip(rgb01, 0, 1) * 255).astype(np.uint8), cv2.COLOR_RGB2HSV).astype(np.float32)
    return hsv[..., 0] * 2.0, hsv[..., 1] / 255.0, hsv[..., 2] / 255.0


def hue_gap(hue, centre):
    return np.abs((hue - centre + 180.0) % 360.0 - 180.0)


def paint_colours(texes, hints):
    """The livery colours of a ship as named by its hints, measured in all views: hue peak and typical colour."""
    found = []
    total = sum(float((t[..., 3] > 0.9).sum()) for t in texes)
    for nominal, smin in hints:
        hues, cols = [], []
        for tex in texes:
            h, s, v = hsv_of(tex[..., :3])
            sel = (tex[..., 3] > 0.9) & (hue_gap(h, nominal) < 26) & (s > smin) & (v > 0.18)
            hues.append(h[sel])
            cols.append(tex[..., :3][sel])
        hue, col = np.concatenate(hues), np.concatenate(cols)
        share = len(hue) / max(total, 1.0)
        if share < 0.004:
            continue
        offset = (hue - nominal + 180.0) % 360.0 - 180.0
        centre = (nominal + float(np.median(offset))) % 360.0
        lum = col @ LUMA
        ref = np.median(col[lum >= np.percentile(lum, 50)], axis=0)
        found.append({"hue": round(centre, 1), "minSat": smin, "rgb": [round(float(x), 4) for x in ref],
                      "share": round(share, 4)})
    return found


def paint_mask(tex, paints):
    """Livery mask of one picture: R paint A, G paint B, B glow (bright lamps and engine fire)."""
    h, s, v = hsv_of(tex[..., :3])
    solid = tex[..., 3] > 0.5
    mask = np.zeros(tex.shape[:2] + (3,), np.float32)
    for ch, paint in enumerate(paints[:2]):
        m = (np.clip((24 - hue_gap(h, paint["hue"])) / 8.0, 0, 1) * np.clip((s - (paint["minSat"] - 0.08)) / 0.1, 0, 1)
             * np.clip((v - 0.14) / 0.08, 0, 1))
        mask[..., ch] = ndi.gaussian_filter(m, 0.7) * solid
    paint = np.clip(mask[..., 0] + mask[..., 1], 0, 1)
    glow = np.clip((v - 0.88) / 0.08, 0, 1) * np.clip((s - 0.35) / 0.2, 0, 1) * (1 - paint)
    lbl, n = ndi.label(glow > 0.5)
    if n:
        sizes = ndi.sum(glow > 0.5, lbl, index=np.arange(1, n + 1))
        glow = glow * np.isin(lbl, 1 + np.flatnonzero(sizes < 0.006 * glow.size))
    mask[..., 2] = ndi.gaussian_filter(glow, 0.8) * solid
    return np.clip(mask, 0, 1)


def find_engines(rear, vol, voxel, count):
    """The ship's nozzles as [x, y, z, radius] in ship space: glowing discs in dark throats of the rear view."""
    ny, nx, nz = vol.shape
    hue, sat, val = hsv_of(rear[..., :3])
    solid = rear[..., 3] > 0.8
    warm = ((hue < 62) | (hue > 345)) & (sat > 0.45) & (val > 0.6) & solid
    warm = ndi.binary_opening(warm, iterations=1)
    lbl, n = ndi.label(warm)
    found = []
    for i in range(1, n + 1):
        blob = lbl == i
        ys, xs = np.nonzero(blob)
        h, w = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
        area = len(ys)
        if area < 0.0008 * warm.size or max(h, w) > 2.0 * min(h, w) or area < 0.45 * h * w:
            continue
        reach = max(3, int(0.45 * min(h, w)))
        ring = ndi.binary_dilation(blob, iterations=reach) & ~blob & solid
        if ring.sum() < 20 or float(val[ring].mean()) > 0.5:      # a nozzle glows inside a dark throat
            continue
        found.append((area * (1.0 - float(val[ring].mean())), ys.mean() / TS, xs.mean() / TS, 0.25 * (h + w) / TS))
    found.sort(reverse=True)
    spots = [(cy, cx, r) for _, cy, cx, r in found[:count]]
    mid = (nx - 1) / 2.0
    for cy, cx, r in list(spots):                                  # complete pairs across the centre line
        if len(spots) >= count:
            break
        mirror = 2 * mid - cx
        if abs(mirror - cx) > 2 * r and all(abs(mirror - s[1]) > r or abs(cy - s[0]) > r for s in spots):
            spots.append((cy, mirror, r))
    while len(spots) < count:                                      # nothing found: spread along the tail
        k = len(spots)
        spots.append(((ny - 1) / 2.0, mid + (k - (count - 1) / 2.0) * nx / (count + 1), 0.06 * nx))
    engines = []
    for cy, cx, r in spots:
        iy, ix = int(np.clip(cy, 0, ny - 1)), int(np.clip(cx, 0, nx - 1))
        col = np.flatnonzero(vol[iy, ix, :])
        tail = int(col.max()) if len(col) else nz - 1
        engines.append([round((mid - cx) * voxel, 3), round(((ny - 1) / 2.0 - cy) * voxel, 3),
                        round(((nz - 1) / 2.0 - tail) * voxel, 3), round(r * voxel, 3)])
    engines.sort(key=lambda e: (-e[0], -e[1]))
    return engines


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
    paints = paint_colours([t, s, f], PAINT.get(hid, []))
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
    engines = find_engines(pictures["rear"], vol, voxel, ENGINES[hid]) if "rear" in pictures and hid in ENGINES else []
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
    print(hid, "dims", (nx, ny, NZ), "paints", [(p["hue"], p["share"]) for p in paints],
          "engines", len(engines), "views", sorted(sizes))


def extra_masks(views, hid):
    """Livery masks for pictures that exist only after the Blender step: the model's own texture (VARCO models)
    and the top and side pictures rendered from the finished model."""
    carve = os.path.join(views, "%s-carve.json" % hid)
    if os.path.exists(carve):
        meta = json.load(open(carve, encoding="utf-8"))
    else:
        # a model without a three-view sheet: its livery colours are measured in its own texture
        atlas = np.asarray(Image.open(os.path.join(views, "%s-atlas-tex.png" % hid)).convert("RGBA"))
        meta = {"id": hid, "source": "model", "paints": paint_colours([atlas.astype(np.float32) / 255.0],
                                                                      PAINT.get(hid, []))}
        with open(carve, "w", encoding="utf-8", newline="\n") as fh:
            json.dump(meta, fh, indent=1)
    done = []
    for stem, out in (("atlas-tex", "atlas-mask"), ("top.render", "top.render.mask"), ("side.render", "side.render.mask")):
        src = os.path.join(views, "%s-%s.png" % (hid, stem))
        if not os.path.exists(src):
            continue
        tex = np.asarray(Image.open(src).convert("RGBA")).astype(np.float32) / 255.0
        save_mask(os.path.join(views, "%s-%s.png" % (hid, out)), paint_mask(tex, meta["paints"]))
        done.append(stem)
    print(hid, "masks", done)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--views", required=True)
    ap.add_argument("--only", default="")
    ap.add_argument("--masks", action="store_true", help="only write the masks of own textures and rendered pictures")
    args = ap.parse_args()
    if args.masks:
        for hid in ([s for s in args.only.split(",") if s] or list(HULLS)):
            extra_masks(args.views, hid)
        return
    for hid in ([s for s in args.only.split(",") if s] or SHIPS):
        build(args.views, hid)


if __name__ == "__main__":
    main()
