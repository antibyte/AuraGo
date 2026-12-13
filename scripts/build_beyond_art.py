#!/usr/bin/env python3
"""Build the Beyond art pack from the raw Codex image sheets.

The raw PNGs are produced by the Codex CLI image generation tool and stay outside the
repository (tmp/). This script imports them into WebP sprites under ui/img/beyond/ and
writes atlas.json, provenance.json and assets/beyond/art/catalog.json.

    py -3.13 scripts/build_beyond_art.py --import <rawdir> <promptsdir> [ids...]
    py -3.13 scripts/build_beyond_art.py --write
    py -3.13 scripts/build_beyond_art.py --scenes <rawdir>
    py -3.13 scripts/build_beyond_art.py --check
    py -3.13 scripts/build_beyond_art.py --list

The generator does not deliver exact canvas sizes, so the import finds the grid itself:
it splits a transparent sheet at the empty gutters between the sprites, crops every cell
to its own content and scales it into the target cell. Opaque sheets are resized as a
whole. A sheet that breaks its contract (no real transparency, wrong number of sprites,
empty cell) fails the import so that it can be regenerated with an adjusted prompt.
"""
import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
import PIL
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "ui" / "img" / "beyond"
ATLAS = IMG / "atlas.json"
PROV = IMG / "provenance.json"
CATALOG = ROOT / "assets" / "beyond" / "art" / "catalog.json"

TOOL = "Codex CLI image generation"
NANO_BANANA_TOOL = "Nano Banana image generation"
ALLOWED_TOOLS = {TOOL, NANO_BANANA_TOOL, "Codex ImageGen"}
NOTE = "Original generated art for AuraGo Beyond; not copied from any third-party game or asset pack."
TOTAL_CAP = 1572864      # 1.5 MB for all ui/img/beyond/*.webp
MAX_UPSCALE = 1.25
MIN_TRANSPARENT = 0.25   # share of fully transparent pixels every alpha sheet must reach

SHEETS = ["agent", "agent-actions", "objects", "crafted", "salvage", "wreck", "fire", "builds", "camp", "deco",
          "terrain", "spray", "coast-beach", "coast-rocks", "coast-shallows",
          "death", "corpse", "blood", "logo", "icon", "stuhkreis-bg", "robinson-bg"]

# cols/rows: grid of the final sheet. cell: edge of one square cell in pixels. mode:
#   sheet  - one shared scale for all cells, anchored bottom-centre (walk cycle, flames)
#   cell   - every sprite fills its own cell (items, structures, decorations)
#   opaque - opaque tile grid, resized as a whole
#   logo   - single emblem with alpha, cropped and scaled to the target width
#   icon   - single icon with alpha, fitted into a square cell
#   still  - opaque single picture, cropped to the target aspect and resized
# cut: alpha ramp (pixels below cut become transparent). thr: alpha that counts as content.
# q/floor: WebP quality and the lowest quality the encoder may fall back to. cap: byte limit.
SPECS = {
    "agent":         dict(kind="agent", cols=4, rows=4, cell=160, alpha=True, mode="sheet",
                          cut=8, thr=24, q=88, floor=68, cap=200000),
    "agent-actions": dict(kind="action", cols=3, rows=2, cell=160, alpha=True, mode="sheet",
                          cut=8, thr=24, q=88, floor=68, cap=130000),
    "objects":       dict(kind="object", cols=4, rows=3, cell=128, alpha=True, mode="cell",
                          cut=8, thr=24, q=88, floor=68, cap=170000),
    "crafted":       dict(kind="crafted", cols=3, rows=2, cell=128, alpha=True, mode="cell",
                          cut=8, thr=24, q=88, floor=68, cap=110000),
    "salvage":       dict(kind="salvage", cols=4, rows=2, cell=128, alpha=True, mode="cell",
                          cut=8, thr=24, q=88, floor=68, cap=170000),
    "wreck":         dict(kind="wreck", cols=3, rows=1, cell=192, alpha=True, mode="cell",
                          cut=8, thr=24, q=88, floor=68, cap=130000),
    "fire":          dict(kind="fire", cols=4, rows=1, cell=160, alpha=True, mode="sheet",
                          cut=2, thr=12, q=90, floor=72, cap=60000),
    "builds":        dict(kind="build", cols=2, rows=2, cell=160, alpha=True, mode="cell",
                          cut=8, thr=24, q=88, floor=68, cap=110000),
    "camp":          dict(kind="camp", cols=3, rows=2, cell=192, alpha=True, mode="cell",
                          cut=8, thr=24, q=88, floor=68, cap=180000),
    "deco":          dict(kind="deco", cols=3, rows=2, cell=192, alpha=True, mode="cell",
                          cut=8, thr=24, q=88, floor=68, cap=170000),
    "terrain":       dict(kind="terrain", cols=3, rows=3, cell=256, alpha=False, mode="opaque",
                          q=84, floor=60, cap=220000),
    "spray":         dict(kind="spray", cols=3, rows=2, cell=160, alpha=True, mode="sheet",
                          cut=8, thr=24, q=88, floor=68, cap=90000),
    "coast-beach":   dict(kind="coast", cols=3, rows=2, cell=192, alpha=True, mode="cell",
                          cut=8, thr=24, q=86, floor=64, cap=140000),
    "coast-rocks":   dict(kind="coast", cols=3, rows=2, cell=192, alpha=True, mode="cell",
                          cut=8, thr=24, q=86, floor=64, cap=140000),
    "coast-shallows": dict(kind="coast", cols=3, rows=2, cell=192, alpha=True, mode="cell",
                           cut=8, thr=24, q=86, floor=64, cap=140000),
    "death":        dict(kind="death", cols=2, rows=2, cell=160, alpha=True, mode="sheet",
                          cut=8, thr=24, q=88, floor=68, cap=90000),
    "corpse":       dict(kind="corpse", cols=4, rows=2, cell=160, alpha=True, mode="sheet",
                          cut=8, thr=24, q=88, floor=68, cap=140000),
    "blood":        dict(kind="blood", cols=2, rows=2, cell=192, alpha=True, mode="sheet",
                          cut=8, thr=24, q=88, floor=68, cap=90000),
    "logo":          dict(kind="logo", cols=1, rows=1, width=1200, alpha=True, mode="logo",
                          cut=8, thr=24, q=90, floor=72, cap=200000, min_transparent=0.05),
    "icon":          dict(kind="icon", cols=1, rows=1, cell=512, alpha=True, mode="icon",
                          cut=8, thr=24, q=90, floor=72, cap=70000, min_transparent=0.05),
    "robinson-bg":   dict(kind="bg", cols=1, rows=1, size=(1600, 900), alpha=False, mode="still",
                          q=82, floor=60, cap=240000),
    "stuhkreis-bg":  dict(kind="bg", cols=1, rows=1, size=(1600, 900), alpha=False, mode="still",
                          q=82, floor=60, cap=240000),
}


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def dump_json(obj):
    return json.dumps(obj, indent=1, ensure_ascii=False) + "\n"


def fail(msg):
    print(msg)
    raise SystemExit(1)


def min_transparent(spec):
    """Share of fully transparent pixels the sheet must reach.

    Sprite sheets keep a wide empty gutter between their sprites, so they must be largely
    transparent. A single emblem or icon fills its cell and keeps only its corners free."""
    return spec.get("min_transparent", MIN_TRANSPARENT)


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


def paste(canvas, tile, x, y):
    h, w = tile.shape[:2]
    canvas[y:y + h, x:x + w] = tile


def runs_of(mask):
    """Runs of True in a 1-D boolean array as (start, end) with an exclusive end."""
    out = []
    start = None
    for i, v in enumerate(mask):
        if v and start is None:
            start = i
        elif not v and start is not None:
            out.append((start, i))
            start = None
    if start is not None:
        out.append((start, len(mask)))
    return out


def split_bands(mask, want, what):
    """Reduce the content runs of a projection to exactly `want` bands by closing the smallest gaps first.

    A sprite with a detached part (a thrown stone, a spark, a motion line) shows up as two runs;
    closing the smallest gaps first merges those parts back into their sprite and keeps the wide
    gutters between neighbouring cells."""
    runs = runs_of(mask)
    if not runs:
        raise ValueError("no %s content" % what)
    if len(runs) < want:
        raise ValueError("only %d %s bands for a grid of %d" % (len(runs), what, want))
    while len(runs) > want:
        gaps = [runs[i + 1][0] - runs[i][1] for i in range(len(runs) - 1)]
        i = min(range(len(gaps)), key=lambda k: gaps[k])
        runs[i:i + 2] = [(runs[i][0], runs[i + 1][1])]
    return runs


def grid_cells(arr, cols, rows, thr):
    """Split a transparent sheet into its cells, row by row, at the empty gutters between the sprites."""
    mask = arr[..., 3] >= thr
    col_runs = split_bands(mask.any(axis=0), cols, "column")
    row_runs = split_bands(mask.any(axis=1), rows, "row")
    return [arr[y0:y1, x0:x1] for (y0, y1) in row_runs for (x0, x1) in col_runs]


# ---------------------------------------------------------------- builders
def build_sheet(arr, spec):
    """One shared scale for all cells, anchored bottom-centre, so that walk cycles and flames stay stable."""
    cells = grid_cells(arr, spec["cols"], spec["rows"], spec["thr"])
    rects = []
    for i, c in enumerate(cells):
        rect = content_rect(c, spec["thr"])
        if rect is None:
            raise ValueError("empty cell %d" % i)
        rects.append(rect)
    box_w = max(r[2] - r[0] for r in rects)
    box_h = max(r[3] - r[1] for r in rects)
    cell = spec["cell"]
    fit = cell * 0.96
    k = min(fit / box_w, fit / box_h, MAX_UPSCALE)
    out = np.zeros((cell * spec["rows"], cell * spec["cols"], 4), np.uint8)
    for i, (c, rect) in enumerate(zip(cells, rects)):
        x0, y0, x1, y1 = rect
        tile = np.ascontiguousarray(c[y0:y1, x0:x1])
        nw = max(1, int(round(tile.shape[1] * k)))
        nh = max(1, int(round(tile.shape[0] * k)))
        row, col = divmod(i, spec["cols"])
        paste(out, resize_arr(tile, nw, nh), col * cell + (cell - nw) // 2, row * cell + (cell - nh))
    return out, cell, cell


def build_cells(arr, spec):
    """Every sprite fills its own cell."""
    cells = grid_cells(arr, spec["cols"], spec["rows"], spec["thr"])
    cell = spec["cell"]
    fit = cell * 0.94
    out = np.zeros((cell * spec["rows"], cell * spec["cols"], 4), np.uint8)
    for i, c in enumerate(cells):
        rect = content_rect(c, spec["thr"])
        if rect is None:
            raise ValueError("empty cell %d" % i)
        x0, y0, x1, y1 = rect
        tile = np.ascontiguousarray(c[y0:y1, x0:x1])
        k = min(fit / tile.shape[1], fit / tile.shape[0], MAX_UPSCALE)
        nw = max(1, int(round(tile.shape[1] * k)))
        nh = max(1, int(round(tile.shape[0] * k)))
        row, col = divmod(i, spec["cols"])
        paste(out, resize_arr(tile, nw, nh), col * cell + (cell - nw) // 2, row * cell + (cell - nh) // 2)
    return out, cell, cell


def build_logo(arr, spec):
    rect = content_rect(arr, spec["thr"])
    if rect is None:
        raise ValueError("empty logo")
    x0, y0, x1, y1 = rect
    pad = int(round((x1 - x0) * 0.03))
    canvas = np.zeros((y1 - y0 + 2 * pad, x1 - x0 + 2 * pad, 4), np.uint8)
    canvas[pad:pad + (y1 - y0), pad:pad + (x1 - x0)] = arr[y0:y1, x0:x1]
    w = spec["width"]
    h = int(round(canvas.shape[0] * w / canvas.shape[1]))
    return resize_arr(canvas, w, h), w, h


def build_icon(arr, spec):
    rect = content_rect(arr, spec["thr"])
    if rect is None:
        raise ValueError("empty icon")
    x0, y0, x1, y1 = rect
    tile = np.ascontiguousarray(arr[y0:y1, x0:x1])
    cell = spec["cell"]
    fit = cell * 0.94
    k = min(fit / tile.shape[1], fit / tile.shape[0])
    nw = max(1, int(round(tile.shape[1] * k)))
    nh = max(1, int(round(tile.shape[0] * k)))
    out = np.zeros((cell, cell, 4), np.uint8)
    paste(out, resize_arr(tile, nw, nh), (cell - nw) // 2, (cell - nh) // 2)
    return out, cell, cell


def build_opaque(path, spec):
    """Opaque tile grid: the tiles touch each other, so the picture is resized as a whole."""
    im = Image.open(path).convert("RGB")
    w, h = spec["cols"] * spec["cell"], spec["rows"] * spec["cell"]
    if abs(im.width / im.height - w / h) > 0.02:
        raise ValueError("aspect %dx%d does not fit a %dx%d grid" % (im.width, im.height, spec["cols"], spec["rows"]))
    return im.resize((w, h), Image.LANCZOS), spec["cell"], spec["cell"]


def build_still(path, spec):
    tw, th = spec["size"]
    im = Image.open(path).convert("RGB")
    w, h = im.size
    if w * th > h * tw:
        nw = int(round(h * tw / th))
        x0 = (w - nw) // 2
        im = im.crop((x0, 0, x0 + nw, h))
    elif w * th < h * tw:
        nh = int(round(w * th / tw))
        y0 = (h - nh) // 2
        im = im.crop((0, y0, w, y0 + nh))
    return im.resize((tw, th), Image.LANCZOS), tw, th


def encode(img, spec):
    """Encode with the sheet's quality, stepping down by 4 to its floor. Returns (bytes, quality) or (None, floor)."""
    q = spec["q"]
    while q >= spec["floor"]:
        buf = io.BytesIO()
        if spec["alpha"]:
            img.save(buf, "WEBP", quality=q, method=6, alpha_quality=100, exact=False)
        else:
            img.save(buf, "WEBP", quality=q, method=6)
        data = buf.getvalue()
        if len(data) <= spec["cap"]:
            return data, q
        q -= 4
    return None, spec["floor"]


# ---------------------------------------------------------------- import
def import_sheet(sheet_id, raw_dir, prompt_dir, tool_name=TOOL):
    spec = SPECS[sheet_id]
    src = raw_dir / (sheet_id + ".png")
    if not src.is_file():
        fail("missing raw sheet: %s" % src)
    prompt_file = prompt_dir / (sheet_id + ".txt")
    prompt = prompt_file.read_text(encoding="utf-8").strip() if prompt_file.is_file() else ""
    if not prompt:
        fail("missing prompt: %s" % sheet_id)
    raw_bytes = src.read_bytes()
    with Image.open(src) as probe:
        src_size, src_mode = probe.size, probe.mode
    try:
        if spec["alpha"]:
            arr = load_rgba(src)
            transparent = float((arr[..., 3] == 0).mean())
            if transparent < min_transparent(spec):
                raise ValueError("only %.1f%% of the pixels are transparent; regenerate with a stronger "
                                 "transparency prompt" % (transparent * 100))
            ramped = ramp_alpha(arr, spec["cut"])
            if spec["mode"] == "sheet":
                out, cw, ch = build_sheet(ramped, spec)
            elif spec["mode"] == "cell":
                out, cw, ch = build_cells(ramped, spec)
            elif spec["mode"] == "logo":
                out, cw, ch = build_logo(ramped, spec)
            else:
                out, cw, ch = build_icon(ramped, spec)
            img = Image.fromarray(out, "RGBA")
        else:
            if src_mode in ("RGBA", "LA", "P"):
                alpha = np.array(Image.open(src).convert("RGBA"))[..., 3]
                if int(alpha.min()) < 255:
                    raise ValueError("opaque sheet carries transparency")
            if spec["mode"] == "opaque":
                img, cw, ch = build_opaque(src, spec)
            else:
                img, cw, ch = build_still(src, spec)
    except ValueError as ex:
        fail("%s: %s" % (sheet_id, ex))
    data, q = encode(img, spec)
    if data is None:
        fail("over cap: %s (limit %d bytes)" % (sheet_id, spec["cap"]))
    IMG.mkdir(parents=True, exist_ok=True)
    (IMG / (sheet_id + ".webp")).write_bytes(data)
    entry = {"id": sheet_id, "file": sheet_id + ".webp", "kind": spec["kind"], "cols": spec["cols"],
             "rows": spec["rows"], "cw": cw, "ch": ch, "quality": q, "prompt": prompt, "tool": tool_name,
             "source": sheet_id + ".png", "sourceSha256": sha256_bytes(raw_bytes), "sourceSize": list(src_size)}
    meta_file = raw_dir / (sheet_id + ".meta.json")
    if meta_file.is_file():
        try:
            meta = json.loads(meta_file.read_text(encoding="utf-8"))
        except ValueError:
            meta = {}
        if meta.get("thread_id"):
            entry["codexThread"] = meta["thread_id"]
    print("imported %-14s %dx%d cell %dx%d q%d %d bytes" % (sheet_id, spec["cols"], spec["rows"], cw, ch, q, len(data)))
    return entry


def do_import(raw_dir, prompt_dir, only, tool_name=TOOL):
    raw_dir, prompt_dir = Path(raw_dir), Path(prompt_dir)
    if tool_name not in ALLOWED_TOOLS:
        print("unknown tool: %s" % tool_name)
        return 2
    for unknown in set(only) - set(SHEETS):
        print("unknown sheet id: %s" % unknown)
        return 2
    old = {}
    if CATALOG.is_file():
        for e in json.loads(CATALOG.read_text(encoding="utf-8")).get("sheets", []):
            old[e["id"]] = e
    todo = [sid for sid in SHEETS if not only or sid in only]
    done = {sid: import_sheet(sid, raw_dir, prompt_dir, tool_name=tool_name) for sid in todo}
    entries = [done[sid] if sid in done else old[sid] for sid in SHEETS if sid in done or sid in old]
    CATALOG.parent.mkdir(parents=True, exist_ok=True)
    CATALOG.write_text(dump_json({"version": 1, "encoder": "Pillow " + PIL.__version__, "sheets": entries}),
                       encoding="utf-8", newline="\n")
    total = sum((IMG / e["file"]).stat().st_size for e in entries if (IMG / e["file"]).is_file())
    print("catalog: %d of %d sheets, %d WebP bytes (budget %d)" % (len(entries), len(SHEETS), total, TOTAL_CAP))
    if total > TOTAL_CAP:
        fail("total %d bytes is over the budget of %d" % (total, TOTAL_CAP))
    return 0


# ---------------------------------------------------------------- atlas, provenance, check
def build_frames(entry, im):
    cols, rows, cw, ch = entry["cols"], entry["rows"], entry["cw"], entry["ch"]
    if im.width != cols * cw or im.height != rows * ch:
        raise ValueError("%s: size %dx%d is not %dx%d" % (entry["file"], im.width, im.height, cols * cw, rows * ch))
    if not SPECS[entry["id"]]["alpha"]:
        # Opaque sheets have no silhouette to measure: every cell is its own full frame.
        return [[c * cw, r * ch, cw, ch, 0, 0] for r in range(rows) for c in range(cols)]
    thr = SPECS[entry["id"]]["thr"]
    alpha = np.array(im.convert("RGBA"))[..., 3]
    frames = []
    for r in range(rows):
        for c in range(cols):
            cell = alpha[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw] >= thr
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
        rec = {"file": e["file"], "sha256": sha256_bytes(data), "bytes": len(data), "prompt": e["prompt"],
               "tool": e["tool"], "source": e["source"], "sourceSha256": e["sourceSha256"], "note": NOTE}
        if e.get("codexThread"):
            rec["codexThread"] = e["codexThread"]
        prov["files"].append(rec)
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
    print("wrote atlas.json + provenance.json (%d sheets, %d WebP bytes)" % (len(cat["sheets"]), total))
    return 0


def do_check():
    files = webp_files()
    if not CATALOG.is_file() and not files:
        print("beyond art: pack absent")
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
        spec = SPECS[sid]
        if not path.is_file():
            errors.append("missing WebP: %s" % e["file"])
            continue
        data = path.read_bytes()
        total += len(data)
        im = Image.open(path)
        want_mode = "RGBA" if spec["alpha"] else "RGB"
        if im.mode != want_mode:
            errors.append("%s: mode %s, expected %s" % (e["file"], im.mode, want_mode))
        if (e["cols"], e["rows"]) != (spec["cols"], spec["rows"]):
            errors.append("%s: grid %dx%d in the catalog, expected %dx%d"
                          % (sid, e["cols"], e["rows"], spec["cols"], spec["rows"]))
        if im.size != (e["cols"] * e["cw"], e["rows"] * e["ch"]):
            errors.append("%s: size %dx%d, expected %dx%d" % (e["file"], im.width, im.height,
                                                               e["cols"] * e["cw"], e["rows"] * e["ch"]))
        if spec["alpha"] and im.mode == "RGBA":
            alpha = np.array(im)[..., 3]
            if float((alpha == 0).mean()) < min_transparent(spec):
                errors.append("%s: only %.1f%% of the pixels are transparent" % (e["file"], 100 * float((alpha == 0).mean())))
        if len(data) > spec["cap"]:
            errors.append("over cap: %s %d" % (sid, len(data)))
        if not e.get("prompt", "").strip():
            errors.append("empty prompt: %s" % sid)
        if e.get("tool") not in ALLOWED_TOOLS:
            errors.append("%s: tool %r is not allowed" % (sid, e.get("tool")))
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
                    errors.append("stale: %s (run: py -3.13 scripts/build_beyond_art.py --write)"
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
    print("beyond art up to date: %d sheets, %d bytes" % (len(SHEETS), total))
    return 0


def do_list():
    for sid in SHEETS:
        print("%-14s %s" % (sid, "present" if (IMG / (sid + ".webp")).is_file() else "absent"))
    return 0


def main(argv):
    if argv[:1] == ["--scenes"] and len(argv) == 2:
        from beyond_scenes import build
        return build(Path(argv[1]))
    if argv == ["--check"]:
        from beyond_scenes import check
        return do_check() or check()
    if argv[:1] == ["--import"]:
        args = argv[1:]
        tool_name = TOOL
        if "--tool" in args:
            idx = args.index("--tool")
            if idx + 1 >= len(args):
                print("usage: --import <rawdir> <promptsdir> [ids...] [--tool <name>]")
                return 2
            tool_name = args[idx + 1]
            args = args[:idx] + args[idx + 2:]
        if len(args) < 2:
            print("usage: --import <rawdir> <promptsdir> [ids...] [--tool <name>]")
            return 2
        return do_import(args[0], args[1], args[2:], tool_name=tool_name)
    if argv in ([], ["--write"]):
        return do_write()
    if argv == ["--list"]:
        return do_list()
    print("usage: build_beyond_art.py --import <rawdir> <promptsdir> [ids...] | --scenes <rawdir> | [--write] | --check | --list")
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
