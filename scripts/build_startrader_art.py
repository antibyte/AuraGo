#!/usr/bin/env python3
"""StarTrader art pipeline (Python 3.13, Pillow >= 10, numpy).

py -3.13 scripts/build_startrader_art.py --import <rawdir> <promptsdir> [ids...]
        raw Codex CLI PNG sheets -> ui/img/startrader/*.webp and assets/startrader/art/catalog.json
py -3.13 scripts/build_startrader_art.py [--write]
        measure the committed WebPs -> ui/img/startrader/atlas.json and provenance.json
py -3.13 scripts/build_startrader_art.py --check
        verify everything, never writes (exit 0 ok, 1 stale or invalid, 2 usage)
py -3.13 scripts/build_startrader_art.py --list
        print the expected ids and whether they are present

Import notes. The raw sheets carry a near-invisible fog (alpha 1..47 over garbage colour). Every alpha kind first
ramps its alpha: below the kind's cut the pixel becomes transparent, above it the range is stretched so that the cut
maps to 0. This keeps the soft glows of the fx sheets and gives busts a soft edge without the pale halo. After every
resize the leftovers below alpha 4 are zeroed again and RGB is zeroed wherever alpha is 0.
"""
import hashlib
import io
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
import PIL

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "ui" / "img" / "startrader"
ATLAS = IMG / "atlas.json"
PROV = IMG / "provenance.json"
CATALOG = ROOT / "assets" / "startrader" / "art" / "catalog.json"

TOOL = "Codex CLI image generation"
NOTE = "Original generated art for AuraGo StarTrader; not copied from any third-party game or asset pack."
ALPHA_BOX = 48            # trimmed frame rects measure solid pixels only
MAX_UPSCALE = 1.25
TOTAL_CAP = 37748736      # bytes of ui/img/startrader/*.webp without ships/

# 40 characters, in the order of the species table (Part A).
CHARS = [
    "m-human-1", "m-human-2", "p-human-1", "c-human-1", "n-human-1", "b-human-1", "w-human-1", "o-human-1",
    "g-human-1",
    "m-saurid-1", "m-saurid-2", "p-saurid-1", "c-saurid-1",
    "m-aveni-1", "m-aveni-2", "p-aveni-1", "c-aveni-1", "g-aveni-1",
    "m-chitari-1", "m-chitari-2", "p-chitari-1", "o-chitari-1",
    "m-ossari-1", "m-ossari-2", "b-ossari-1",
    "m-myrr-1", "b-myrr-1",
    "m-vitrae-1", "n-vitrae-1", "g-vitrae-1",
    "m-synth-1", "p-synth-1", "c-synth-1", "o-synth-1",
    "m-gorr-1", "p-gorr-1", "w-gorr-1",
    "m-pell-1", "m-pell-2", "w-pell-1",
]
# Portraits of the six legends. They are no species characters, so they have no row in ST.art.CHARACTERS.
LEGENDS = ["l-%d" % i for i in range(1, 7)]
PORTS = ["terran", "ocean", "desert", "jungle", "ice", "tundra", "lava", "barren", "toxic", "gasgiant", "city",
         "station", "asteroid"]
ROOMS = ["cantina-core", "cantina-frontier", "cantina-pirate", "shipyard-core", "shipyard-frontier", "outfitter",
         "admin"]
EVENTS = ["distress", "derelict", "ambush", "police", "convoy", "battle", "anomaly", "gate", "festival", "plague",
          "war", "peace",
          "whale", "artvault", "cache", "comet", "crystalsong", "engine", "flare", "ghostship", "greenhouse",
          "lifepod", "monolith", "oldprobe", "race", "stowaway", "lair"]

SHEETS = (["char-" + c for c in CHARS + LEGENDS]
          + ["goods-%d" % i for i in range(1, 7)]
          + ["equip-%d" % i for i in range(1, 10)]
          + ["emblem-%d" % i for i in range(1, 5)]
          + ["fx-explosion-a", "fx-explosion-b", "fx-particles", "fx-debris"]
          + ["port-" + p for p in PORTS]
          + ["room-" + r for r in ROOMS]
          + ["event-" + e for e in EVENTS]
          + ["key-title", "key-gameover", "key-victory", "key-launch", "map-galaxy", "map-universe"]
          + ["sky-nebula-%d" % i for i in range(1, 7)] + ["sky-band"]
          + ["poster-paper"]
          + ["logo"])

# kind -> parameters. cut: alpha cut; q/floor: WebP quality start and floor; cap: bytes; alpha: has an alpha channel.
KINDS = {
    "char": dict(cols=2, rows=2, alpha=True, cut=100, cell=560, q=84, floor=72, cap=420 * 1024),
    "icon": dict(cols=3, rows=2, alpha=True, cut=40, cell=256, fit=220, q=86, floor=76, cap=200 * 1024),
    "emblem": dict(cols=3, rows=2, alpha=True, cut=40, cell=256, fit=224, q=86, floor=76, cap=160 * 1024),
    "fx-flip": dict(cols=4, rows=4, alpha=True, cut=16, cell=256, fit=0.96, q=82, floor=70, cap=420 * 1024),
    "fx-sprites": dict(cols=3, rows=3, alpha=True, cut=16, cell=300, fit=0.90, q=82, floor=70, cap=300 * 1024),
    "port": dict(cols=1, rows=1, alpha=False, size=(1600, 900), q=80, floor=68, cap=420 * 1024),
    "room": dict(cols=1, rows=1, alpha=False, size=(1600, 900), q=80, floor=68, cap=420 * 1024),
    "event": dict(cols=1, rows=1, alpha=False, size=(1600, 900), q=80, floor=68, cap=420 * 1024),
    "key": dict(cols=1, rows=1, alpha=False, size=(1920, 1080), q=82, floor=70, cap=700 * 1024),
    "sky": dict(cols=1, rows=1, alpha=True, cut=12, width=1536, edge=0.07, q=84, floor=72, cap=340 * 1024),
    "paper": dict(cols=1, rows=1, alpha=True, cut=48, width=900, q=84, floor=72, cap=300 * 1024),
    "logo": dict(cols=1, rows=1, alpha=True, cut=24, width=1400, q=88, floor=80, cap=320 * 1024),
}

# Frame permutation of a raw sheet: output frame i is raw cell src, transformed by op.
# fx-particles: the raw sheet follows the prompt (fireball, fire puff, smoke, starburst, ring, star flare, embers,
# green plasma, electric spark); ST.art.FX needs spark, streak, glow, shield arc, impact, smoke A, smoke B, warp,
# flare. The green plasma blob has no use and is dropped; smoke B is the flipped smoke puff.
FRAME_ORDER = {
    "fx-particles": [(3, ""), (6, ""), (0, ""), (4, ""), (1, ""), (2, ""), (2, "flipy"), (8, ""), (5, "")],
}


def kind_of(sheet_id):
    """Pipeline kind (a KINDS key) of a sheet id."""
    if sheet_id.startswith("char-"):
        return "char"
    if sheet_id.startswith(("goods-", "equip-")):
        return "icon"
    if sheet_id.startswith("emblem-"):
        return "emblem"
    if sheet_id in ("fx-explosion-a", "fx-explosion-b"):
        return "fx-flip"
    if sheet_id in ("fx-particles", "fx-debris"):
        return "fx-sprites"
    if sheet_id.startswith(("port-", "room-", "event-")):
        return sheet_id.split("-", 1)[0]
    if sheet_id.startswith(("key-", "map-")):
        return "key"
    if sheet_id.startswith("sky-"):
        return "sky"
    if sheet_id == "poster-paper":
        return "paper"
    return "logo"


def atlas_kind(sheet_id):
    k = kind_of(sheet_id)
    return "fx" if k.startswith("fx") else k


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def dump_json(obj):
    return json.dumps(obj, indent=1, ensure_ascii=False) + "\n"


def fail(msg):
    print(msg)
    raise SystemExit(1)


# ---------------------------------------------------------------- image helpers
def load_rgba(path):
    return np.array(Image.open(path).convert("RGBA"))


def ramp_alpha(arr, cut):
    """Alpha below cut becomes 0, the rest is stretched so that cut maps to 0. RGB under alpha 0 is zeroed."""
    out = arr.copy()
    a = out[..., 3].astype(np.float32)
    ramped = np.clip(np.rint((a - cut) * 255.0 / (255.0 - cut)), 0, 255).astype(np.uint8)
    ramped[a < cut] = 0
    out[..., 3] = ramped
    out[ramped == 0, :3] = 0
    return out


def settle(arr):
    """After a resize: drop the leftovers below alpha 4, zero RGB where alpha is 0."""
    out = arr.copy()
    out[out[..., 3] < 4, 3] = 0
    out[out[..., 3] == 0, :3] = 0
    return out


def resize_arr(arr, w, h):
    im = Image.fromarray(arr, "RGBA").resize((max(1, w), max(1, h)), Image.LANCZOS)
    return settle(np.array(im))


def content_rect(arr, thr):
    """(x0, y0, x1, y1) of the pixels with alpha >= thr, or None."""
    ys, xs = np.nonzero(arr[..., 3] >= thr)
    if len(xs) == 0:
        return None
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def cells_of(arr, cols, rows):
    ch, cw = arr.shape[0] // rows, arr.shape[1] // cols
    return [arr[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] for r in range(rows) for c in range(cols)]


def apply_op(cell, op):
    if op == "flipx":
        return cell[:, ::-1]
    if op == "flipy":
        return cell[::-1, :]
    if op == "rot180":
        return cell[::-1, ::-1]
    return cell


def paste(canvas, tile, x, y):
    h, w = tile.shape[:2]
    canvas[y:y + h, x:x + w] = tile


def scaled(w, h, box_w, box_h):
    k = min(box_w / w, box_h / h, MAX_UPSCALE)
    return max(1, int(round(w * k))), max(1, int(round(h * k)))


def crop_16_9(im):
    w, h = im.size
    if w * 9 > h * 16:
        nw = int(round(h * 16 / 9.0))
        x0 = (w - nw) // 2
        return im.crop((x0, 0, x0 + nw, h))
    nh = int(round(w * 9 / 16.0))
    y0 = (h - nh) // 2
    return im.crop((0, y0, w, y0 + nh))


def sheet_array(arr, sheet_id, cols, rows):
    """Apply the per-sheet frame permutation. Returns an array with the same grid."""
    order = FRAME_ORDER.get(sheet_id)
    if not order:
        return arr
    cells = cells_of(arr, cols, rows)
    ch, cw = cells[0].shape[:2]
    out = np.zeros_like(arr)
    for i, (src, op) in enumerate(order):
        r, c = divmod(i, cols)
        out[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] = apply_op(cells[src], op)
    return out


def build_char(arr, p):
    cells = cells_of(ramp_alpha(arr, p["cut"]), p["cols"], p["rows"])
    rects = [content_rect(c, ALPHA_BOX) for c in cells]
    rects = [r for r in rects if r]
    if not rects:
        raise SystemExit("no content")
    ux0, uy0 = min(r[0] for r in rects), min(r[1] for r in rects)
    ux1, uy1 = max(r[2] for r in rects), max(r[3] for r in rects)
    cell = p["cell"]
    nw, nh = scaled(ux1 - ux0, uy1 - uy0, 0.92 * cell, 0.98 * cell)
    ox, oy = (cell - nw) // 2, cell - nh
    out = np.zeros((cell * p["rows"], cell * p["cols"], 4), np.uint8)
    for i, c in enumerate(cells):
        r, col = divmod(i, p["cols"])
        paste(out, resize_arr(np.ascontiguousarray(c[uy0:uy1, ux0:ux1]), nw, nh), col * cell + ox, r * cell + oy)
    return out, cell, cell


def build_icons(arr, p, emblem):
    cells = cells_of(ramp_alpha(arr, p["cut"]), p["cols"], p["rows"])
    if emblem:
        # neutral metal for tinting: luminance, normalised over the whole sheet
        lums = []
        for i, c in enumerate(cells):
            lum = (c[..., 0] * 0.299 + c[..., 1] * 0.587 + c[..., 2] * 0.114).astype(np.float32)
            lums.append(lum)
        solid = np.concatenate([l[c[..., 3] > 200] for l, c in zip(lums, cells)])
        scale = 240.0 / max(1.0, float(np.percentile(solid, 98)))
        for i, c in enumerate(cells):
            g = np.clip(np.rint(lums[i] * scale), 0, 255).astype(np.uint8)
            c[..., 0] = g
            c[..., 1] = g
            c[..., 2] = g
            c[c[..., 3] == 0, :3] = 0
    cell, fit = p["cell"], p["fit"]
    out = np.zeros((cell * p["rows"], cell * p["cols"], 4), np.uint8)
    for i, c in enumerate(cells):
        rect = content_rect(c, 24)
        if rect is None:
            raise SystemExit("empty cell %d" % i)
        x0, y0, x1, y1 = rect
        nw, nh = scaled(x1 - x0, y1 - y0, fit, fit)
        r, col = divmod(i, p["cols"])
        tile = resize_arr(np.ascontiguousarray(c[y0:y1, x0:x1]), nw, nh)
        paste(out, tile, col * cell + (cell - nw) // 2, r * cell + (cell - nh) // 2)
    return out, cell, cell


def build_fx(arr, p, flip, sheet_id):
    cells = cells_of(ramp_alpha(sheet_array(arr, sheet_id, p["cols"], p["rows"]), p["cut"]), p["cols"], p["rows"])
    cell, fit = p["cell"], p["fit"]
    out = np.zeros((cell * p["rows"], cell * p["cols"], 4), np.uint8)
    if flip:
        rects = [content_rect(c, 12) for c in cells]
        rects = [r for r in rects if r]
        ux0, uy0 = min(r[0] for r in rects), min(r[1] for r in rects)
        ux1, uy1 = max(r[2] for r in rects), max(r[3] for r in rects)
        nw, nh = scaled(ux1 - ux0, uy1 - uy0, fit * cell, fit * cell)
        for i, c in enumerate(cells):
            r, col = divmod(i, p["cols"])
            tile = resize_arr(np.ascontiguousarray(c[uy0:uy1, ux0:ux1]), nw, nh)
            paste(out, tile, col * cell + (cell - nw) // 2, r * cell + (cell - nh) // 2)
        return out, cell, cell
    for i, c in enumerate(cells):
        rect = content_rect(c, 12)
        if rect is None:
            raise SystemExit("empty cell %d" % i)
        x0, y0, x1, y1 = rect
        nw, nh = scaled(x1 - x0, y1 - y0, fit * cell, fit * cell)
        r, col = divmod(i, p["cols"])
        tile = resize_arr(np.ascontiguousarray(c[y0:y1, x0:x1]), nw, nh)
        paste(out, tile, col * cell + (cell - nw) // 2, r * cell + (cell - nh) // 2)
    return out, cell, cell


def build_logo(arr, p):
    a = ramp_alpha(arr, p["cut"])
    rect = content_rect(a, p["cut"])
    if rect is None:
        raise SystemExit("empty logo")
    x0, y0, x1, y1 = rect
    pad = int(round((x1 - x0) * 0.03))
    canvas = np.zeros((y1 - y0 + 2 * pad, x1 - x0 + 2 * pad, 4), np.uint8)
    canvas[pad:pad + (y1 - y0), pad:pad + (x1 - x0)] = a[y0:y1, x0:x1]
    w = min(p["width"], int(canvas.shape[1] * MAX_UPSCALE))
    h = int(round(canvas.shape[0] * w / canvas.shape[1]))
    out = resize_arr(canvas, w, h)
    return out, w, h


def build_sky(arr, p, band):
    """A cloud keeps its full frame. Its alpha fades to 0 at the border, so that no straight edge shows in the sky.
    The band is repeated sideways and fades at the top and bottom only."""
    a = ramp_alpha(arr, p["cut"])
    h, w = a.shape[:2]
    def fade(n):
        t = np.clip(np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / (n * p["edge"]), 0, 1)
        return t * t * (3 - 2 * t)
    mask = fade(h)[:, None] * (np.ones(w) if band else fade(w))[None, :]
    a[..., 3] = np.rint(a[..., 3] * mask).astype(np.uint8)
    tw = min(p["width"], w)
    th = int(round(h * tw / w))
    return resize_arr(a, tw, th), tw, th


def build_opaque(path, p):
    im = crop_16_9(Image.open(path).convert("RGB"))
    tw, th = p["size"]
    if tw > im.width * MAX_UPSCALE:
        tw = int(im.width * MAX_UPSCALE)
        th = int(round(tw * 9 / 16.0))
    return im.resize((tw, th), Image.LANCZOS), tw, th


def encode(img, p):
    """Encode with the kind's quality, stepping down by 4 to its floor. Returns (bytes, quality) or None."""
    q = p["q"]
    while q >= p["floor"]:
        buf = io.BytesIO()
        if p["alpha"]:
            img.save(buf, "WEBP", quality=q, method=6, alpha_quality=100, exact=False)
        else:
            img.save(buf, "WEBP", quality=q, method=6)
        data = buf.getvalue()
        if len(data) <= p["cap"]:
            return data, q
        q -= 4
    return None, buf.tell()


def import_sheet(sheet_id, raw_dir, prompt_dir):
    kind = kind_of(sheet_id)
    p = KINDS[kind]
    src = raw_dir / (sheet_id + ".png")
    if not src.is_file():
        fail("missing raw sheet: %s" % src)
    prompt_file = prompt_dir / (sheet_id + ".txt")
    prompt = prompt_file.read_text(encoding="utf-8").strip() if prompt_file.is_file() else ""
    if not prompt:
        fail("missing prompt: %s" % sheet_id)
    raw_bytes = src.read_bytes()
    src_size = Image.open(src).size
    if not p["alpha"]:
        img, cw, ch = build_opaque(src, p)
    else:
        arr = load_rgba(src)
        if kind == "char":
            out, cw, ch = build_char(arr, p)
        elif kind in ("icon", "emblem"):
            out, cw, ch = build_icons(arr, p, kind == "emblem")
        elif kind in ("fx-flip", "fx-sprites"):
            out, cw, ch = build_fx(arr, p, kind == "fx-flip", sheet_id)
        elif kind == "sky":
            out, cw, ch = build_sky(arr, p, sheet_id == "sky-band")
        else:
            out, cw, ch = build_logo(arr, p)
        img = Image.fromarray(out, "RGBA")
    data, q = encode(img, p)
    if data is None:
        fail("over cap: %s %d" % (sheet_id, q))
    IMG.mkdir(parents=True, exist_ok=True)
    (IMG / (sheet_id + ".webp")).write_bytes(data)
    entry = {"id": sheet_id, "file": sheet_id + ".webp", "kind": atlas_kind(sheet_id), "cols": p["cols"],
             "rows": p["rows"], "cw": cw, "ch": ch, "quality": q, "prompt": prompt, "tool": TOOL,
             "source": sheet_id + ".png", "sourceSha256": sha256_bytes(raw_bytes), "sourceSize": list(src_size)}
    if sheet_id in FRAME_ORDER:
        entry["frameOrder"] = [[s, op] for s, op in FRAME_ORDER[sheet_id]]
    print("imported %-22s %dx%d cell %dx%d q%d %d bytes" % (sheet_id, p["cols"], p["rows"], cw, ch, q, len(data)))
    return entry


def do_import(raw_dir, prompt_dir, only):
    raw_dir, prompt_dir = Path(raw_dir), Path(prompt_dir)
    for unknown in set(only) - set(SHEETS):
        print("unknown sheet id: %s" % unknown)
        return 2
    old = {}
    if CATALOG.is_file() and only:
        for e in json.loads(CATALOG.read_text(encoding="utf-8")).get("sheets", []):
            old[e["id"]] = e
    todo = [sid for sid in SHEETS if not only or sid in only]
    jobs = max(1, min(len(todo), (os.cpu_count() or 2) - 1, 8))
    if jobs > 1:
        with ProcessPoolExecutor(max_workers=jobs) as pool:
            done = dict(zip(todo, pool.map(import_sheet, todo, [raw_dir] * len(todo), [prompt_dir] * len(todo))))
    else:
        done = {sid: import_sheet(sid, raw_dir, prompt_dir) for sid in todo}
    entries = [done[sid] if sid in done else old[sid] for sid in SHEETS if sid in done or sid in old]
    CATALOG.parent.mkdir(parents=True, exist_ok=True)
    CATALOG.write_text(dump_json({"version": 1, "encoder": "Pillow " + PIL.__version__, "sheets": entries}),
                       encoding="utf-8", newline="\n")
    return 0


# ---------------------------------------------------------------- atlas, provenance, check
def build_frames(entry, im):
    cols, rows, cw, ch = entry["cols"], entry["rows"], entry["cw"], entry["ch"]
    if im.width != cols * cw or im.height != rows * ch:
        raise ValueError("%s: size %dx%d is not %dx%d" % (entry["file"], im.width, im.height, cols * cw, rows * ch))
    if entry["kind"] in ("port", "room", "event", "key", "sky"):
        return [[0, 0, im.width, im.height, 0, 0]]
    alpha = np.array(im.convert("RGBA"))[..., 3]
    frames = []
    for r in range(rows):
        for c in range(cols):
            cell = alpha[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] >= ALPHA_BOX
            ys, xs = np.nonzero(cell)
            if len(xs) == 0:
                raise ValueError("%s: empty cell %d" % (entry["file"], r * cols + c))
            ox, oy = int(xs.min()), int(ys.min())
            sw, sh = int(xs.max()) + 1 - ox, int(ys.max()) + 1 - oy
            frames.append([c * cw + ox, r * ch + oy, sw, sh, ox, oy])
    return frames


def load_catalog():
    if not CATALOG.is_file():
        fail("missing %s (run --import first)" % CATALOG.relative_to(ROOT))
    return json.loads(CATALOG.read_text(encoding="utf-8"))


def compute(cat):
    ids = [e["id"] for e in cat["sheets"]]
    if ids != SHEETS:
        missing = [i for i in SHEETS if i not in ids]
        raise ValueError("catalog ids differ from SHEETS (missing: %s)" % ", ".join(missing[:6]) if missing
                         else "catalog ids are not in SHEETS order")
    atlas = {"version": 1, "sheets": {}}
    prov = {"version": 1, "tool": TOOL, "note": NOTE, "files": []}
    for e in cat["sheets"]:
        path = IMG / e["file"]
        if not path.is_file():
            raise ValueError("missing WebP: %s (run --import first)" % e["file"])
        im = Image.open(path)
        atlas["sheets"][e["id"]] = {"file": e["file"], "w": im.width, "h": im.height, "cols": e["cols"],
                                    "rows": e["rows"], "cw": e["cw"], "ch": e["ch"], "kind": e["kind"],
                                    "frames": build_frames(e, im)}
        data = path.read_bytes()
        prov["files"].append({"file": e["file"], "sha256": sha256_bytes(data), "bytes": len(data),
                              "prompt": e["prompt"], "tool": e["tool"], "source": e["source"],
                              "sourceSha256": e["sourceSha256"], "note": NOTE})
    return dump_json(atlas), dump_json(prov)


def webp_files():
    return sorted(p for p in IMG.glob("*.webp")) if IMG.is_dir() else []


def do_write():
    cat = load_catalog()
    try:
        atlas_text, prov_text = compute(cat)
    except ValueError as ex:
        fail(str(ex))
    ATLAS.write_text(atlas_text, encoding="utf-8", newline="\n")
    PROV.write_text(prov_text, encoding="utf-8", newline="\n")
    total = sum(f["bytes"] for f in json.loads(prov_text)["files"])
    print("wrote atlas.json + provenance.json (%d sheets, %d WebP bytes)" % (len(SHEETS), total))
    return 0


def do_check():
    files = webp_files()
    if not CATALOG.is_file() and not files:
        print("startrader art: pack absent")
        return 0
    errors = []
    if not CATALOG.is_file():
        print("missing %s" % CATALOG.relative_to(ROOT))
        return 1
    cat = json.loads(CATALOG.read_text(encoding="utf-8"))
    ids = [e["id"] for e in cat.get("sheets", [])]
    if ids != SHEETS:
        missing = [i for i in SHEETS if i not in ids]
        print("catalog ids differ from SHEETS: %d entries, missing %s" % (len(ids), ", ".join(missing[:8])))
        return 1
    expected = {e["file"] for e in cat["sheets"]}
    for f in files:
        if f.name not in expected:
            errors.append("unexpected file: %s" % f.name)
    total = 0
    for e in cat["sheets"]:
        sid, path = e["id"], IMG / e["file"]
        kind = kind_of(sid)
        p = KINDS[kind]
        if not path.is_file():
            errors.append("missing WebP: %s" % e["file"])
            continue
        data = path.read_bytes()
        total += len(data)
        im = Image.open(path)
        want_mode = "RGBA" if p["alpha"] else "RGB"
        if im.mode != want_mode:
            errors.append("%s: mode %s, expected %s" % (e["file"], im.mode, want_mode))
        if (e["cols"], e["rows"]) != (p["cols"], p["rows"]):
            errors.append("%s: grid %dx%d in the catalog, expected %dx%d" % (sid, e["cols"], e["rows"],
                                                                         p["cols"], p["rows"]))
        if im.size != (e["cols"] * e["cw"], e["rows"] * e["ch"]):
            errors.append("%s: size %dx%d, expected %dx%d" % (e["file"], im.width, im.height,
                                                               e["cols"] * e["cw"], e["rows"] * e["ch"]))
        if len(data) > p["cap"]:
            errors.append("over cap: %s %d" % (sid, len(data)))
        if not e.get("prompt", "").strip():
            errors.append("empty prompt: %s" % sid)
        if e.get("tool") != TOOL:
            errors.append("%s: tool is not '%s'" % (sid, TOOL))
        sha = e.get("sourceSha256", "")
        if len(sha) != 64 or any(ch not in "0123456789abcdef" for ch in sha):
            errors.append("%s: sourceSha256 is not 64 hex chars" % sid)
    if total > TOTAL_CAP:
        errors.append("total %d bytes is over the budget of %d" % (total, TOTAL_CAP))
    if not errors:
        try:
            atlas_text, prov_text = compute(cat)
        except ValueError as ex:
            errors.append(str(ex))
        else:
            for path, text in ((ATLAS, atlas_text), (PROV, prov_text)):
                if not path.is_file() or path.read_bytes() != text.encode("utf-8"):
                    errors.append("stale: %s (run: py -3.13 scripts/build_startrader_art.py --write)"
                                  % path.relative_to(ROOT).as_posix())
            if PROV.is_file():
                prov = json.loads(PROV.read_text(encoding="utf-8"))
                by_file = {f["file"]: f for f in prov.get("files", [])}
                for e in cat["sheets"]:
                    rec = by_file.get(e["file"])
                    data = (IMG / e["file"]).read_bytes()
                    if not rec or rec["sha256"] != sha256_bytes(data) or rec["bytes"] != len(data):
                        errors.append("stale: %s does not match provenance.json" % e["file"])
            if ATLAS.is_file():
                atlas = json.loads(ATLAS.read_text(encoding="utf-8"))
                for sid, s in atlas.get("sheets", {}).items():
                    for i, f in enumerate(s["frames"]):
                        sx, sy, sw, sh, ox, oy = f
                        col, row = i % s["cols"], i // s["cols"]
                        if not (ox >= 0 and oy >= 0 and ox + sw <= s["cw"] and oy + sh <= s["ch"]
                                and sx == col * s["cw"] + ox and sy == row * s["ch"] + oy):
                            errors.append("%s frame %d lies outside its cell" % (sid, i))
    if errors:
        for line in errors[:40]:
            print(line)
        if len(errors) > 40:
            print("... %d more" % (len(errors) - 40))
        return 1
    print("startrader art up to date: %d sheets, %d bytes" % (len(SHEETS), total))
    return 0


def do_list():
    for sid in SHEETS:
        print("%-22s %s" % (sid, "present" if (IMG / (sid + ".webp")).is_file() else "absent"))
    return 0


def main(argv):
    if argv[:1] == ["--import"]:
        if len(argv) < 3:
            print("usage: --import <rawdir> <promptsdir> [ids...]")
            return 2
        return do_import(argv[1], argv[2], argv[3:])
    if argv in ([], ["--write"]):
        return do_write()
    if argv == ["--check"]:
        return do_check()
    if argv == ["--list"]:
        return do_list()
    print("usage: build_startrader_art.py --import <rawdir> <promptsdir> [ids...] | [--write] | --check | --list")
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
