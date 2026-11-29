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
# The paint zones are one classification, made from the model's texture layout (--masks): the colours of the texture
# are clustered by chromaticity (no lightness, so a shadowed hull stays hull); the clusters that a design's hint names
# are the paint, every other cluster is base hull, metal, glass or lamp. A pixel belongs to a zone by the nearest of
# these references, with a soft edge. The masks of the rendered top and side pictures are not classified again:
# build_ships.py --masks-only projects the texture-layout mask through the picture's own camera.
#
# Run:  py -3.13 assets/startrader/ship_carve.py --views <work dir> [--only ids]
#       py -3.13 assets/startrader/ship_carve.py --views <work dir> --masks [--glb <glb dir>] [--only ids]
import argparse
import colorsys
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ship_pack import read_glb, soft_mask  # noqa: E402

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
# Livery zones A and B per design, as hints for the classification: (hue in degrees, least saturation, hue tolerance,
# least value). A colour cluster of the ship's texture is the zone's paint when its median colour lies within the
# tolerance of the hue and reaches the saturation and the value. The base hull of every design is brown (the texture
# has an amber cast), so a zone is told from it by hue or by vividness; the numbers were read from the cluster tables
# of the textures. Designs whose paint is the body itself (mule, argosy, station-ring) have wide or bright zones: the
# livery repaints the whole body, in every picture alike.
PAINT = {
    "sparrow": [(18, 0.75, 7)], "mule": [(37, 0.45, 6, 0.75), (215, 0.5, 8), (4, 0.8, 5, 0.7, 1)], "drifter": [(6, 0.6, 8)],
    "packhorse": [(214, 0.6, 8)], "caravel": [(8, 0.6, 11)], "leviathan": [(130, 0.4, 12)],
    "argosy": [(335, 0.2, 38), (36, 0.7, 7)], "stiletto": [(174, 0.4, 8)], "wasp": [(36, 0.85, 6), (11, 0.6, 6)],
    "corsair": [(11, 0.6, 6)], "marauder": [(6, 0.6, 7)], "lancer": [(222, 0.5, 10)], "warden": [(216, 0.6, 8)],
    "bastion": [(27, 0.8, 5), (220, 0.5, 8)],
    "station-ring": [(213, 0.3, 8), (38, 0.85, 7)], "station-dock": [(15, 0.9, 6)], "station-haven": [(12, 0.85, 7)],
    "gate": [(6, 0.75, 7), (218, 0.4, 8)],
    # models without a three-view sheet (build_extras.py). The farm station and the derelict have none: the crops are
    # as green as the markings, a livery would repaint the fields; the wreck keeps the colours it died in.
    "station-military": [(7, 0.6, 5)], "station-research": [(181, 0.85, 4)], "station-mining": [(36, 0.85, 6)],
}
# models that have a texture-layout mask without a paint zone: only the glow channel (lamps) is in it
VERBOSE = "--verbose" in sys.argv
UNPAINTED = ("station-agri", "derelict")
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


GAME_MASK = 768    # long side of the texture-layout mask the game loads (ship_pack.py packs it as it is)
KMEANS = 14        # colour clusters per picture
SOFT = 0.012       # chromaticity distance over which a pixel passes from base hull to paint


LIGHT = 0.12       # weight of the lightness next to the chromaticity (a shadow of a colour is not another colour)


def chroma_of(rgb):
    """The feature of a colour: r and g of the chromaticity (R, G, B) / (R + G + B), which does not change when a
    colour falls into shadow, and a small share of its lightness, which tells a lit paint from the same hue in shade."""
    total = np.maximum(rgb.sum(axis=-1, keepdims=True), 1e-3)
    return np.concatenate([rgb[..., :2] / total, LIGHT * rgb.max(axis=-1, keepdims=True)], axis=-1)


def zone_of(hints, j):
    """The zone of a hint: its own number, or the fifth entry of the tuple (a second marking colour of that zone)."""
    return hints[j][4] if len(hints[j]) > 4 else j


def hint_of(hint):
    """(hue, least saturation, tolerance, least value) with the defaults filled in."""
    return hint[0], hint[1], (hint[2] if len(hint) > 2 else 14.0), (hint[3] if len(hint) > 3 else 0.0)


def measure_paints(texes, hints, covers=None, compact=True, report=None):
    """The references of a ship's paint, measured in one or more pictures (RGBA floats): per zone the chromaticity
    centres of its clusters and its real colour (median of the brighter half), and the centres of every other colour
    (base hull, metal, glass, lamps). A hint that no cluster fits is dropped; the zones that remain move up (zone A is
    then the first that was found) unless compact is False, which keeps each zone in the slot of its hint (a picture
    measured against the zones of another one). Returns (paints, base); a paint's "slot" is its mask channel. A list
    given as report receives one line per cluster: (zone or -1, hue, saturation, value, share, rgb)."""
    parts = []
    for i, tex in enumerate(texes):
        h, s, v = hsv_of(tex[..., :3])
        sel = (tex[..., 3] > 0.9) & (v > 0.12)
        if covers is not None:
            sel &= covers[i]
        parts.append(tex[..., :3][sel])
    rgb = np.concatenate(parts) if parts else np.zeros((0, 3), np.float32)
    if len(rgb) < KMEANS * 40:
        return [], []
    pick = np.random.default_rng(3).choice(len(rgb), min(len(rgb), 90000), replace=False)
    sample = rgb[pick]
    cv2.setRNGSeed(5)
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 60, 1e-5)
    _, lab, cen = cv2.kmeans(chroma_of(sample).astype(np.float32), KMEANS, None, crit, 4, cv2.KMEANS_PP_CENTERS)
    lab = lab.ravel()
    stats = []
    for k in range(KMEANS):
        members = sample[lab == k]
        med = np.median(members, axis=0) if len(members) else np.zeros(3)
        hh, ss, vv = colorsys.rgb_to_hsv(*[float(x) for x in med])
        stats.append((hh * 360.0, ss, vv, len(members) / len(sample)))
    owner = {}
    for j, hint in enumerate(hints):
        nominal, smin, tol, vmin = hint_of(hint)
        for k, (hh, ss, vv, share) in enumerate(stats):
            gap = abs((hh - nominal + 180.0) % 360.0 - 180.0)
            if share >= 0.002 and gap <= tol and ss >= smin and vv >= vmin and (k not in owner or owner[k][1] > gap):
                owner[k] = (j, gap)
    if report is not None:
        for k, (hh, ss, vv, share, *_) in sorted(enumerate(stats), key=lambda e: e[1][0]):
            report.append((zone_of(hints, owner[k][0]) if k in owner else -1, hh, ss, vv, share,
                           [int(round(float(x) * 255)) for x in np.median(sample[lab == k], axis=0)]))

    def reference(ks):
        members = sample[np.isin(lab, ks)]
        lum = members @ LUMA
        return members, np.median(members[lum >= np.percentile(lum, 50)], axis=0)

    found, used = [], []
    for z in range(len(hints)):
        if zone_of(hints, z) != z:
            continue
        mine = [j for j in range(len(hints)) if zone_of(hints, j) == z]
        ks = [k for k, (jj, _) in owner.items() if jj in mine]
        first = [k for k, (jj, _) in owner.items() if jj == z]
        if not first:
            continue
        members, ref = reference(first)
        hh = colorsys.rgb_to_hsv(*[float(x) for x in ref])[0] * 360.0
        entry = {"slot": len(found) if compact else z, "hint": z, "hue": round(hh, 1),
                 "minSat": hint_of(hints[z])[1], "rgb": [round(float(x), 4) for x in ref],
                 "share": round(float(len(np.isin(lab, ks) .nonzero()[0])) / len(sample), 4),
                 "centres": [[round(float(x), 5) for x in cen[k]] for k in ks]}
        # further markings of the same zone in other colours (a hint with a zone number): their own reference colours,
        # which the livery rule needs to carry each of them to the livery colour
        alts = []
        for j in mine:
            kj = [k for k, (jj, _) in owner.items() if jj == j]
            if j != z and kj:
                alts.append([round(float(x), 4) for x in reference(kj)[1]])
        if alts:
            entry["alts"] = alts
        found.append(entry)
        used += ks
    base = [[round(float(x), 5) for x in cen[k]] for k in range(KMEANS) if k not in used]
    return found, base


def paint_mask(tex, paints, base):
    """Livery mask of one picture: R paint A, G paint B, B glow (bright lamps and engine fire). A pixel is in a zone
    when its chromaticity is nearer to the zone's references than to every other reference; the edge is soft.
    Returns the mask before smoothing and the solid part of the picture."""
    h, s, v = hsv_of(tex[..., :3])
    solid = tex[..., 3] > 0.5
    mask = np.zeros(tex.shape[:2] + (3,), np.float32)
    c = chroma_of(tex[..., :3])

    def nearest(centres):
        best = np.full(c.shape[:2], 9.0, np.float32)
        for cx, cy, cz in centres:
            best = np.minimum(best, np.sqrt((c[..., 0] - cx) ** 2 + (c[..., 1] - cy) ** 2 + (c[..., 2] - cz) ** 2))
        return best

    d_base = nearest(base) if base else np.full(c.shape[:2], 9.0, np.float32)
    d_paint = {p["slot"]: nearest(p["centres"]) for p in paints[:2]}
    lit = np.clip((v - 0.10) / 0.06, 0, 1)
    for ch, d in d_paint.items():
        rival = d_base
        for other, d2 in d_paint.items():
            if other != ch:
                rival = np.minimum(rival, d2)
        mask[..., ch] = np.clip(0.5 + (rival - d) / (2 * SOFT), 0, 1) * lit
    paint = np.clip(mask[..., 0] + mask[..., 1], 0, 1)
    near = np.clip(2.0 * ndi.maximum_filter(paint, size=7), 0, 1)       # bright edges of a marking are no lamps
    glow = np.clip((v - 0.88) / 0.08, 0, 1) * np.clip((s - 0.35) / 0.2, 0, 1) * (1 - near)
    window = max(9, int(0.03 * max(glow.shape)))
    crowd = ndi.uniform_filter((glow > 0.5).astype(np.float32), size=window)     # a lit hull is no lamp: lamps are isolated
    glow = glow * (crowd < 0.35)
    lbl, n = ndi.label(glow > 0.5)
    if n:
        sizes = ndi.sum(glow > 0.5, lbl, index=np.arange(1, n + 1))
        glow = glow * np.isin(lbl, 1 + np.flatnonzero(sizes < 0.006 * glow.size))
    mask[..., 2] = glow
    return np.clip(mask, 0, 1), solid


def smooth_mask(mask, solid):
    """A light blur that keeps the zones round, inside the picture's solid part."""
    out = np.stack([ndi.gaussian_filter(mask[..., i], 0.7) for i in range(3)], axis=-1)
    return np.clip(out * solid[..., None], 0, 1)


def uv_cover(glb, size):
    """The texels of the texture that a triangle of the model covers (the islands), as a boolean image."""
    mesh = read_glb(glb)
    tri = (mesh["uv"][mesh["idx"]] * size * 16.0).round().astype(np.int32)       # sub-pixel precision 1/16
    img = np.zeros((size, size), np.uint8)
    for t in tri:
        cv2.fillConvexPoly(img, t, 1, lineType=cv2.LINE_8, shift=4)
    return ndi.binary_dilation(img > 0, iterations=1)


def fill_gutters(arr, cover):
    """The values of the islands carried into the empty texels around them, so that scaling and blurring a mask never
    mixes the paint of one island into the base hull of the next."""
    idx = ndi.distance_transform_edt(~cover, return_distances=False, return_indices=True)
    return arr[idx[0], idx[1]]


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
    paints, base = measure_paints([t, s, f], PAINT.get(hid, []))
    sizes = {}
    for name, tex in pictures.items():
        save_mask(os.path.join(views, "%s-%s.mask.png" % (hid, name)), smooth_mask(*paint_mask(tex, paints, base)))
        save_rgba(os.path.join(views, "%s-%s.tex.png" % (hid, name)), spread_colour(tex))
        sizes[name] = [tex.shape[1], tex.shape[0]]
    hero_path = os.path.join(views, "%s-hero.png" % hid)
    if os.path.exists(hero_path):
        sizes["hero"] = list(hero_mask(views, hid, paints))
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


def hero_mask(views, hid, paints):
    """The mask of the hero painting, a colour key: the painting is not a render of the model. It is classified like
    the texture, with references measured in the painting itself for the zones that the texture has. Returns its size."""
    hero = np.asarray(Image.open(os.path.join(views, "%s-hero.png" % hid)).convert("RGBA")).astype(np.float32) / 255.0
    hints = PAINT.get(hid, [])
    wanted = []
    for p in paints:
        if "hint" not in p:
            continue
        group = [h for j, h in enumerate(hints) if zone_of(hints, j) == p["hint"]]
        wanted.append(tuple(group[0][:4]))
        wanted += [tuple(h[:4]) + (len(wanted) - 1,) for h in group[1:]]
    found, base = measure_paints([hero], wanted, compact=False) if wanted else ([], [])
    save_mask(os.path.join(views, "%s-hero.mask.png" % hid), smooth_mask(*paint_mask(hero, found, base)))
    return hero.shape[1], hero.shape[0]


def extra_masks(views, hid, glb_dir):
    """The livery masks that exist after the Blender step. The texture-layout mask (<id>-atlas-mask.png) is the
    source: the texture's colours are classified once (measure_paints, paint_mask), the paint of each island is carried
    into the gutters around it (fill_gutters), and the zones' real colours go into <id>-carve.json for the manifest.
    The hero painting gets a colour key of its own. The masks of the rendered top and side pictures are projections of
    the texture-layout mask: build_ships.py --masks-only writes them."""
    carve = os.path.join(views, "%s-carve.json" % hid)
    meta = json.load(open(carve, encoding="utf-8")) if os.path.exists(carve) else {"id": hid, "source": "model"}
    tex = np.asarray(Image.open(os.path.join(views, "%s-atlas-tex.png" % hid)).convert("RGBA")).astype(np.float32) / 255.0
    glb = os.path.join(glb_dir, ("ship-%s.glb" if hid in SHIPS else "%s.glb") % hid)
    cover = uv_cover(glb, tex.shape[0]) if os.path.exists(glb) else np.ones(tex.shape[:2], bool)
    tex[..., 3] = 1.0
    report = [] if VERBOSE else None
    paints, base = measure_paints([tex], PAINT.get(hid, []), [cover], report=report)
    for zone, hh, ss, vv, share, rgb in report or []:
        print("   %s hue %5.1f sat %.2f val %.2f share %.3f rgb %s" % ("AB"[zone] if zone >= 0 else "-", hh, ss, vv, share, rgb))
    mask, solid = paint_mask(tex, paints, base)
    mask = smooth_mask(fill_gutters(mask, cover), solid)
    # the mask is written at the size the game uses (ship_pack.py packs it as it is), so that the projected picture
    # masks of build_ships.py --masks-only see exactly the mask of the 3D view
    full = Image.fromarray((np.clip(mask, 0, 1) * 255 + 0.5).astype(np.uint8), "RGB")
    scale = min(1.0, GAME_MASK / max(full.size))
    game = soft_mask(full, (max(1, round(full.size[0] * scale)), max(1, round(full.size[1] * scale))))
    game.save(os.path.join(views, "%s-atlas-mask.png" % hid))
    base_texels = cover & (np.maximum(mask[..., 0], mask[..., 1]) < 0.05)
    up = np.asarray(game.resize(full.size, Image.BILINEAR)).astype(np.float32) / 255.0
    bleed = float((np.maximum(up[..., 0], up[..., 1])[base_texels] > 0.25).mean())
    meta["paints"] = paints
    meta["base"] = base
    if os.path.exists(os.path.join(views, "%s-hero.png" % hid)):
        meta.setdefault("pictures", {})["hero"] = list(hero_mask(views, hid, paints))
    with open(carve, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(meta, fh, indent=1)
    print(hid, "paints", [(p["hue"], p["share"], len(p["centres"])) for p in paints],
          "zone share of the texture %s" % [round(float((mask[..., c] > 0.5)[cover].mean()), 3) for c in range(3)],
          "bleed %.4f" % bleed)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--views", required=True)
    ap.add_argument("--only", default="")
    ap.add_argument("--masks", action="store_true",
                    help="only write the texture-layout masks, the hero masks and the paint colours (needs the GLBs)")
    ap.add_argument("--verbose", action="store_true", help="with --masks: print every colour cluster and its zone")
    ap.add_argument("--glb", default="", help="folder of the GLBs of the work folder (default: ../glb of --views)")
    args = ap.parse_args()
    if args.masks:
        glb_dir = args.glb or os.path.join(os.path.dirname(os.path.abspath(args.views)), "glb")
        ids = [x for x in args.only.split(",") if x] or list(HULLS) + [h for h in PAINT if h not in HULLS] + list(UNPAINTED)
        for hid in dict.fromkeys(ids):
            extra_masks(args.views, hid, glb_dir)
        return
    for hid in ([s for s in args.only.split(",") if s] or SHIPS):
        build(args.views, hid)


if __name__ == "__main__":
    main()
