#!/usr/bin/env python3
"""AuraSaga art builder: Codex jobs (gen), WebP + atlas + provenance (build), judging sheets (contact).

    py -3.13 scripts/build-aura-saga-art.py gen <story> [ids...] [--work DIR] [--jobs N] [--force [ids...]]
    py -3.13 scripts/build-aura-saga-art.py build <story> [--work DIR]
    py -3.13 scripts/build-aura-saga-art.py contact <story> [ids...] [--work DIR]

Source of truth: assets/aura-saga/stories/<story>/art-spec.json. Writes only into
ui/3d/aura-saga/v1/<story>/art/, ui/3d/aura-saga/v1/shelf.json and the work folder.
Codex is found through the environment variable CODEX, else `codex` on PATH. A CODEX value that
ends in .py is run with the current Python (a stand-in Codex for trying the builder offline).
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import shutil
import statistics
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw

# ---- fixed text pieces (quoted by the plan) -------------------------------------------------------

ID_PATTERN = re.compile(r"^[a-z0-9_]{1,64}$")
STORY_PATTERN = re.compile(r"^[a-z0-9_]{1,40}$")

INSTRUCTION = (
    "Use your built-in image generation tool exactly once to create the image described below. "
    "Do not draw it programmatically (no Python, no canvas, no SVG, no code). Then copy the generated "
    "PNG file unchanged to {raw} and answer with just that path.\n\n"
    "Image description:\n{description}"
)
REF_SENTENCE_PICTURE = (
    "The attached image is an earlier picture of the same story: keep its painting style and colours, and "
    "draw every place, building and boat it shows the same way."
)
REF_SENTENCE_SHEET = (
    "The attached image shows the same subject: keep its shape, clothes, proportions and painting style."
)
PICTURE_PROMPT = "{style} Wide landscape composition, 16:9. {prompt} No people unless the description names them."
SHEET_PROMPT = (
    "{style} A sprite sheet: exactly {frames} frames of the same subject in a regular {cols}\u00d7{rows} grid of "
    "equal cells, on a genuinely transparent alpha background (not a painted checkerboard, no ground, no "
    "shadow plate). The subject is the same size and in the same position in every cell and fills about "
    "80 % of the cell height. No text, no grid lines. {prompt}"
)
CODEX_ARGS = ["exec", "--skip-git-repo-check", "--json"]
CODEX_EFFORT = ["-c", 'model_reasoning_effort="low"']
PROVENANCE_TOOL = "Codex CLI, built-in image generation (codex exec, low reasoning effort)"
PROVENANCE_NOTE = "Original generated art for AuraGo AuraSaga; not copied from any third-party game or asset pack."

JOB_TIMEOUT_S = 600
PAPER_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")
PIC_W, PIC_H = 1600, 900
MIN_CROP_W = 1200
BOX_ALPHA = 48
BOX_PAD = 4
MAX_FOG = 0.08
MIN_TRANSPARENT = 0.30
SLATE = (38, 42, 58)

ROOT = Path(__file__).resolve().parent.parent


# ---- helpers ---------------------------------------------------------------------------------------


def die(msg: str) -> "None":
    sys.exit("build-aura-saga-art: " + msg)


def check_id(value: str, what: str, pattern=None) -> str:
    pattern = pattern or ID_PATTERN
    if not isinstance(value, str) or not pattern.fullmatch(value):
        die(f"{what} {value!r} does not match {pattern.pattern}")
    return value


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def dump_json(obj) -> str:
    return json.dumps(obj, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def is_int(v) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def story_paths(story: str) -> dict:
    return {
        "spec": ROOT / "assets" / "aura-saga" / "stories" / story / "art-spec.json",
        "art": ROOT / "ui" / "3d" / "aura-saga" / "v1" / story / "art",
        "shelf": ROOT / "ui" / "3d" / "aura-saga" / "v1" / "shelf.json",
    }


def default_work(story: str) -> Path:
    return Path("C:/disposable/aura-saga-art") / story


def valid_png(path: Path) -> bool:
    try:
        with Image.open(path) as im:
            if im.format != "PNG":
                return False
            im.load()
        return True
    except Exception:
        return False


# ---- spec ------------------------------------------------------------------------------------------


def load_spec(story: str) -> dict:
    check_id(story, "story id", STORY_PATTERN)
    p = story_paths(story)["spec"]
    if not p.is_file():
        die(f"no art-spec.json for story {story!r} at {p}")
    try:
        spec = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        die(f"art-spec.json: cannot parse: {e}")
    validate_spec(spec, story)
    return spec


def validate_spec(spec: dict, story: str) -> None:
    def bad(where: str, rule: str):
        die(f"art-spec.json: {where}: {rule}")

    if not isinstance(spec, dict):
        bad("(root)", "must be an object")
    if spec.get("version") != 1:
        bad("version", "must be 1")
    if spec.get("story") != story:
        bad("story", f"must be {story!r}")
    if not isinstance(spec.get("style"), str) or not spec["style"].strip():
        bad("style", "must be a non-empty string")
    if not isinstance(spec.get("paper"), str) or not PAPER_PATTERN.fullmatch(spec["paper"]):
        bad("paper", "must be a #rrggbb colour")
    pq = spec.get("pictureQuality", 80)
    if not is_int(pq) or not 40 <= pq <= 95:
        bad("pictureQuality", "must be an integer 40..95")
    pics = spec.get("pictures", {})
    sheets = spec.get("sheets", {})
    if not isinstance(pics, dict) or not isinstance(sheets, dict):
        bad("pictures/sheets", "must be objects")
    for pid in pics:
        if not ID_PATTERN.fullmatch(pid):
            bad(pid, f"id must match {ID_PATTERN.pattern}")
        if pid in sheets:
            bad(pid, "id is used by a picture and a sheet")
    for sid in sheets:
        if not ID_PATTERN.fullmatch(sid):
            bad(sid, f"id must match {ID_PATTERN.pattern}")
    if not pics and not sheets:
        bad("pictures/sheets", "the spec lists no picture and no sheet")

    def common(i: str, e, kind: str):
        if not isinstance(e, dict):
            bad(i, f"{kind} entry must be an object")
        if not isinstance(e.get("prompt"), str) or not e["prompt"].strip():
            bad(i, "prompt must be a non-empty string")
        ref = e.get("ref")
        if ref is not None:
            if not isinstance(ref, str) or not ID_PATTERN.fullmatch(ref):
                bad(i, "ref must be an id or null")
            if ref == i:
                bad(i, "ref names itself")
            allowed = pics if kind == "picture" else {**pics, **sheets}
            if ref not in allowed:
                bad(i, f"ref {ref!r} is not a {'picture' if kind == 'picture' else 'picture or sheet'} of this spec")

    for pid, e in pics.items():
        common(pid, e, "picture")
        fy = e.get("focusY", 0.5)
        if not is_num(fy) or not 0 <= fy <= 1:
            bad(pid, "focusY must be a number 0..1")
    for sid, e in sheets.items():
        common(sid, e, "sheet")
        g = e.get("grid")
        if not (isinstance(g, list) and len(g) == 2 and all(is_int(x) and 1 <= x <= 4 for x in g)):
            bad(sid, "grid must be [cols, rows], each 1..4")
        fr = e.get("frames")
        if not is_int(fr) or not 1 <= fr <= g[0] * g[1]:
            bad(sid, "frames must be an integer 1..cols*rows")
        ch = e.get("cellH")
        if not is_int(ch) or not 64 <= ch <= 900:
            bad(sid, "cellH must be an integer 64..900")
        if e.get("pivot") not in ("feet", "center"):
            bad(sid, "pivot must be 'feet' or 'center'")
        rh = e.get("refH", ch)
        if not is_int(rh) or not 8 <= rh <= 2000:
            bad(sid, "refH must be an integer 8..2000")
        ac = e.get("alphaCut", 24)
        if not is_int(ac) or not 8 <= ac <= 128:
            bad(sid, "alphaCut must be an integer 8..128")
        clips = e.get("clips")
        if not isinstance(clips, dict) or not clips:
            bad(sid, "clips must be a non-empty object")
        for cn, c in clips.items():
            if not ID_PATTERN.fullmatch(cn):
                bad(sid, f"clip name {cn!r} must match {ID_PATTERN.pattern}")
            if not isinstance(c, dict):
                bad(sid, f"clip {cn!r} must be an object")
            f = c.get("frames")
            if not (isinstance(f, list) and f and all(is_int(x) and 0 <= x < fr for x in f)):
                bad(sid, f"clip {cn!r}: frames must be a non-empty list of indices < frames ({fr})")
            if not is_int(c.get("ms")) or not 40 <= c["ms"] <= 2000:
                bad(sid, f"clip {cn!r}: ms must be an integer 40..2000")
            if "loop" in c and not isinstance(c["loop"], bool):
                bad(sid, f"clip {cn!r}: loop must be a boolean")
        if "align" in e and e["align"] != "feet":
            bad(sid, 'align must be "feet" when given')
        d = e.get("default")
        if d is not None and d not in clips:
            bad(sid, "default must name a clip")
    # cycles among refs
    refs = {i: e.get("ref") for i, e in {**pics, **sheets}.items()}
    for start in refs:
        seen, cur = set(), start
        while cur is not None:
            if cur in seen:
                bad(start, "ref chain forms a cycle")
            seen.add(cur)
            cur = refs.get(cur)


def full_prompt(spec: dict, i: str) -> str:
    if i in spec.get("pictures", {}):
        e = spec["pictures"][i]
        return PICTURE_PROMPT.format(style=spec["style"], prompt=e["prompt"])
    e = spec["sheets"][i]
    return SHEET_PROMPT.format(
        style=spec["style"], frames=e["frames"], cols=e["grid"][0], rows=e["grid"][1], prompt=e["prompt"]
    )


def description(spec: dict, i: str) -> str:
    text = full_prompt(spec, i)
    e = spec["pictures"].get(i) or spec["sheets"][i]
    if e.get("ref"):
        sentence = REF_SENTENCE_PICTURE if i in spec["pictures"] else REF_SENTENCE_SHEET
        text = sentence + " " + text
    return text


# ---- gen -------------------------------------------------------------------------------------------

_print_lock = threading.Lock()


def say(line: str) -> None:
    with _print_lock:
        print(line, flush=True)


def find_codex() -> list[str]:
    env = os.environ.get("CODEX")
    exe = env if env else shutil.which("codex")
    if not exe:
        die("Codex not found: set the environment variable CODEX or put `codex` on PATH")
    if env and not Path(env).exists() and not shutil.which(env):
        die(f"CODEX={env!r} does not exist")
    return [sys.executable, exe] if exe.lower().endswith(".py") else [exe]


def thread_id_from_log(log: Path) -> str | None:
    try:
        for line in log.read_text(encoding="utf-8", errors="replace").splitlines():
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            if isinstance(ev, dict) and ev.get("type") == "thread.started" and ev.get("thread_id"):
                return str(ev["thread_id"])
    except OSError:
        pass
    return None


def fallback_copy(thread: str | None, dest: Path) -> bool:
    if not thread or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", thread):
        return False
    home = Path(os.environ.get("CODEX_HOME") or (Path.home() / ".codex"))
    folder = home / "generated_images" / thread
    if not folder.is_dir():
        return False
    pngs = sorted(folder.rglob("*.png"), key=lambda p: p.stat().st_mtime, reverse=True)
    for p in pngs:
        if valid_png(p):
            shutil.copyfile(p, dest)
            return True
    return False


def run_job(codex: list[str], spec: dict, i: str, work: Path) -> tuple[bool, str]:
    raw = work / "raw" / f"{i}.png"
    ref = (spec["pictures"].get(i) or spec["sheets"][i]).get("ref")
    instr = INSTRUCTION.format(raw=f"raw/{i}.png", description=description(spec, i))
    cmd = codex + CODEX_ARGS + ["-C", str(work)] + CODEX_EFFORT
    if ref:
        cmd += ["--image", f"raw/{ref}.png", "--"]
    cmd.append(instr)
    prev = None
    if raw.exists():
        prev = raw.with_suffix(".png.prev")
        os.replace(raw, prev)
    t0 = time.time()
    log, err = work / "logs" / f"{i}.jsonl", work / "logs" / f"{i}.err"
    reason = ""
    try:
        with open(log, "wb") as lo, open(err, "wb") as le:
            try:
                r = subprocess.run(
                    cmd, stdin=subprocess.DEVNULL, stdout=lo, stderr=le, timeout=JOB_TIMEOUT_S, cwd=str(work)
                )
                if r.returncode != 0:
                    reason = f"codex exit {r.returncode}"
            except subprocess.TimeoutExpired:
                reason = f"timeout after {JOB_TIMEOUT_S}s"
            except OSError as e:
                reason = f"cannot start codex: {e}"
        if not valid_png(raw):
            if raw.exists():
                raw.unlink()
            if fallback_copy(thread_id_from_log(log), raw):
                reason = ""
            elif not reason:
                reason = "no valid PNG written and none in the thread's generated_images"
        ok = valid_png(raw)
    finally:
        if prev is not None:
            if valid_png(raw):
                prev.unlink(missing_ok=True)
            else:
                os.replace(prev, raw)
    secs = round(time.time() - t0)
    if ok:
        return True, f"OK {i} {secs}s"
    return False, f"FAIL {i} {reason or 'unknown'}"


def cmd_gen(a) -> int:
    spec = load_spec(a.story)
    allids = sorted(spec.get("pictures", {})) + sorted(spec.get("sheets", {}))
    ids = a.ids or allids
    for i in ids:
        check_id(i, "id")
        if i not in allids:
            die(f"id {i!r} is not in art-spec.json")
    if not 1 <= a.jobs <= 4:
        die("--jobs must be 1..4")
    forced = set()
    if a.force is not None:
        forced = set(a.force) if a.force else set(ids)
        for i in forced:
            check_id(i, "--force id")
            if i not in allids:
                die(f"--force id {i!r} is not in art-spec.json")
    work = Path(a.work) if a.work else default_work(a.story)
    for sub in ("raw", "logs"):
        (work / sub).mkdir(parents=True, exist_ok=True)
    codex = find_codex()
    entry = lambda i: spec["pictures"].get(i) or spec["sheets"][i]  # noqa: E731

    todo = []
    for i in ids:
        raw = work / "raw" / f"{i}.png"
        if i not in forced and valid_png(raw):
            say(f"SKIP {i} (raw exists)")
        else:
            todo.append(i)
    failed = 0
    pending = list(todo)
    while pending:
        ready = [
            i for i in pending
            if entry(i).get("ref") is None or valid_png(work / "raw" / f"{entry(i)['ref']}.png")
        ]
        # a reference that is itself still waiting in this run must go first
        ready = [i for i in ready if entry(i).get("ref") not in pending]
        # no-reference ids first within a wave
        ready.sort(key=lambda i: entry(i).get("ref") is not None)
        if not ready:
            for i in pending:
                say(f"FAIL {i} reference raw {entry(i).get('ref')} is missing")
                failed += 1
            break
        with ThreadPoolExecutor(max_workers=a.jobs) as pool:
            for ok, line in pool.map(lambda i: run_job(codex, spec, i, work), ready):
                say(line)
                failed += 0 if ok else 1
        pending = [i for i in pending if i not in ready]
    return 1 if failed else 0


# ---- image processing ------------------------------------------------------------------------------


def crop_picture(raw: Image.Image, focus_y: float, paper: str) -> Image.Image:
    im = raw.convert("RGBA")
    ground = Image.new("RGBA", im.size, (int(paper[1:3], 16), int(paper[3:5], 16), int(paper[5:7], 16), 255))
    im = Image.alpha_composite(ground, im).convert("RGB")
    w, h = im.size
    if w * 9 >= h * 16:  # wide enough: full height, centred horizontally
        cw, ch = (h * 16) // 9, h
        x, y = (w - cw) // 2, 0
    else:  # taller than 16:9: full width, window placed by focusY
        cw, ch = w, (w * 9) // 16
        x, y = 0, round((h - ch) * focus_y)
    return im.crop((x, y, x + cw, y + ch))


def make_picture(raw: Image.Image, entry: dict, i: str, strict: bool, paper: str) -> Image.Image:
    cropped = crop_picture(raw, float(entry.get("focusY", 0.5)), paper)
    if strict and cropped.size[0] < MIN_CROP_W:
        die(f"picture {i}: raw is {cropped.size[0]} px wide after the crop, under {MIN_CROP_W} px (would be upscaled too much)")
    return cropped.resize((PIC_W, PIC_H), Image.LANCZOS)


def cut_fog(im: Image.Image, cut: int) -> Image.Image:
    r, g, b, al = im.split()
    al = al.point([0 if v < cut else v for v in range(256)])
    return Image.merge("RGBA", (r, g, b, al))


def frac_alpha(im: Image.Image, lo: int, hi: int) -> float:
    hist = im.getchannel("A").histogram()
    n = sum(hist[lo:hi + 1])
    return n / float(im.size[0] * im.size[1])


def feet_anchor(cell: Image.Image, i: str, n: int) -> float:
    """Mean x of the opaque pixels in the lowest band of the figure (its feet)."""
    alpha = cell.getchannel("A").point([0 if v < BOX_ALPHA else 255 for v in range(256)])
    box = alpha.getbbox()
    if box is None:
        die(f"sheet {i}: frame {n} has no pixels with alpha >= {BOX_ALPHA}")
    x0, y0, x1, y1 = box
    band = max(4, (y1 - y0) // 16)
    strip = alpha.crop((0, max(y0, y1 - band), alpha.size[0], y1))
    data, w = strip.tobytes(), strip.size[0]
    cols = [0] * w
    for k, v in enumerate(data):
        if v:
            cols[k % w] += 1
    return sum(x * c for x, c in enumerate(cols)) / sum(cols)


def make_sheet(raw: Image.Image, entry: dict, i: str, strict: bool) -> dict:
    cut = int(entry.get("alphaCut", 24))
    im = cut_fog(raw.convert("RGBA"), cut)
    transparent = frac_alpha(im, 0, 0)
    if strict and transparent < MIN_TRANSPARENT:
        die(f"sheet {i}: only {transparent:.1%} fully transparent pixels after the alpha cut "
            f"(need {MIN_TRANSPARENT:.0%}); the raw has no real alpha, probably a painted checkerboard")
    cols, rows = entry["grid"]
    frames = entry["frames"]
    w, h = im.size
    cw0, ch0 = w // cols, h // rows
    cells = []
    for n in range(frames):
        cx, cy = (n % cols) * cw0, (n // cols) * ch0
        cells.append(im.crop((cx, cy, cx + cw0, cy + ch0)))
    shifts = [0] * frames
    if entry.get("align") == "feet":
        # Codex often draws the figure at a different x per cell; line the feet up first.
        anchors = [feet_anchor(c, i, n) for n, c in enumerate(cells)]
        target = statistics.median(anchors)
        shifts = [round(target - a) for a in anchors]
        pad = max(abs(d) for d in shifts)
        if pad:
            padded = []
            for c, d in zip(cells, shifts):
                p = Image.new("RGBA", (cw0 + 2 * pad, ch0), (0, 0, 0, 0))
                p.paste(c, (pad + d, 0))
                padded.append(p)
            cells = padded
    cw0 = cells[0].size[0]
    boxes = []
    for n, cell in enumerate(cells):
        box = cell.getchannel("A").point([0 if v < BOX_ALPHA else 255 for v in range(256)]).getbbox()
        if box is None:
            die(f"sheet {i}: frame {n} has no pixels with alpha >= {BOX_ALPHA}")
        boxes.append(box)
    ux0 = max(0, min(b[0] for b in boxes) - BOX_PAD)
    uy0 = max(0, min(b[1] for b in boxes) - BOX_PAD)
    ux1 = min(cw0, max(b[2] for b in boxes) + BOX_PAD)
    uy1 = min(ch0, max(b[3] for b in boxes) + BOX_PAD)
    cell_h = entry["cellH"]
    cw = max(1, round((ux1 - ux0) * cell_h / (uy1 - uy0)))
    out = []
    for cell in cells:
        c = cell.crop((ux0, uy0, ux1, uy1)).convert("RGBa").resize((cw, cell_h), Image.LANCZOS).convert("RGBA")
        out.append(cut_fog(c, cut))
    sheet = Image.new("RGBA", (cw * frames, cell_h), (0, 0, 0, 0))
    for n, c in enumerate(out):
        sheet.paste(c, (n * cw, 0))
    fog = frac_alpha(sheet, 1, BOX_ALPHA - 1)
    if strict and fog > MAX_FOG:
        die(f"sheet {i}: {fog:.1%} of the pixels have alpha 1..{BOX_ALPHA - 1} after scaling (fog; limit {MAX_FOG:.0%})")
    return {"sheet": sheet, "frames": out, "cw": cw, "ch": cell_h, "transparent": transparent, "fog": fog,
            "union": (ux0, uy0, ux1, uy1), "shift": shifts}


def webp_bytes(im: Image.Image, **kw) -> bytes:
    buf = io.BytesIO()
    im.save(buf, "WEBP", method=6, **kw)
    return buf.getvalue()


def open_raw(work: Path, i: str) -> tuple[Image.Image, bytes]:
    p = work / "raw" / f"{i}.png"
    if not valid_png(p):
        die(f"{i}: raw {p} is missing or not a valid PNG (run gen)")
    data = p.read_bytes()
    return Image.open(io.BytesIO(data)), data


def entry_span(text: str, story: str) -> tuple[int, int]:
    """Text span of the shelf entry object whose "id" is the story."""
    hits = [m for m in re.finditer(r'"id"\s*:\s*"' + re.escape(story) + '"', text)]
    if len(hits) != 1:
        die(f"shelf.json: found the id of story {story!r} {len(hits)} times, need exactly 1")

    def scan(start: int, step: int) -> int:
        depth, i, in_str = 0, start, False
        while 0 <= i < len(text):
            c = text[i]
            if step > 0:
                if in_str:
                    i += 2 if c == "\\" else 1
                    if c == '"':
                        in_str = False
                    continue
                if c == '"':
                    in_str = True
                elif c in "{[":
                    depth += 1
                elif c in "}]":
                    if depth == 0:
                        return i
                    depth -= 1
            else:  # backwards: strings hold no braces in shelf.json; stay simple
                if c in "}]":
                    depth += 1
                elif c in "{[":
                    if depth == 0:
                        return i
                    depth -= 1
            i += step
        die("shelf.json: cannot find the bounds of the story entry")

    return scan(hits[0].start() - 1, -1), scan(hits[0].end(), 1) + 1


def patch_shelf(text: str, story: str, art: list[str], atlas: bool) -> str:
    """Replace only the text of the `art` and `atlas` members of the story entry."""
    s0, s1 = entry_span(text, story)
    body = text[s0:s1]
    art_re = re.compile(r'("art"\s*:\s*)\[[^\]]*\]')
    atlas_re = re.compile(r'("atlas"\s*:\s*)(true|false)')
    for name, rx in (("art", art_re), ("atlas", atlas_re)):
        n = len(rx.findall(body))
        if n != 1:
            die(f"shelf.json: member {name!r} found {n} times in the entry of {story!r}, need exactly 1")
    body = art_re.sub(lambda m: m.group(1) + json.dumps(art, ensure_ascii=False), body)
    body = atlas_re.sub(lambda m: m.group(1) + ("true" if atlas else "false"), body)
    out = text[:s0] + body + text[s1:]
    if not out.endswith("\n"):
        out += "\n"
    try:
        json.loads(out)
    except ValueError as e:
        die(f"shelf.json: patched text does not parse: {e}")
    return out


# ---- build -----------------------------------------------------------------------------------------


def cmd_build(a) -> int:
    spec = load_spec(a.story)
    paths = story_paths(a.story)
    work = Path(a.work) if a.work else default_work(a.story)
    shelf_text = paths["shelf"].read_bytes().decode("utf-8")
    patch_shelf(shelf_text, a.story, [], False)  # fail early when the entry or members are missing

    files: dict[str, bytes] = {}
    prov, atlas = [], {}
    for pid in sorted(spec.get("pictures", {})):
        e = spec["pictures"][pid]
        raw, rawbytes = open_raw(work, pid)
        data = webp_bytes(make_picture(raw, e, pid, True, spec["paper"]), quality=spec.get("pictureQuality", 80))
        files[f"{pid}.webp"] = data
        prov.append({"file": f"{pid}.webp", "kind": "picture", "bytes": len(data), "sha256": sha256(data),
                     "prompt": full_prompt(spec, pid), "ref": e.get("ref"), "source": f"{pid}.png",
                     "sourceSha256": sha256(rawbytes)})
    for sid in sorted(spec.get("sheets", {})):
        e = spec["sheets"][sid]
        raw, rawbytes = open_raw(work, sid)
        r = make_sheet(raw, e, sid, True)
        data = webp_bytes(r["sheet"], quality=90, alpha_quality=100, exact=False)
        files[f"{sid}.webp"] = data
        clips = {n: {"frames": c["frames"], "ms": c["ms"], "loop": c.get("loop", True)}
                 for n, c in e["clips"].items()}
        atlas[sid] = {"file": f"{sid}.webp", "w": r["sheet"].size[0], "h": r["sheet"].size[1],
                      "cols": e["frames"], "rows": 1, "cw": r["cw"], "ch": r["ch"], "pivot": e["pivot"],
                      "refH": e.get("refH", e["cellH"]), "default": e.get("default") or sorted(clips)[0], "clips": clips}
        prov.append({"file": f"{sid}.webp", "kind": "sheet", "bytes": len(data), "sha256": sha256(data),
                     "prompt": full_prompt(spec, sid), "ref": e.get("ref"), "source": f"{sid}.png",
                     "sourceSha256": sha256(rawbytes)})
    prov.sort(key=lambda f: f["file"])
    if atlas:
        files["atlas.json"] = dump_json({"version": 1, "sheets": atlas}).encode("utf-8")
    files["provenance.json"] = dump_json({
        "version": 1, "story": a.story, "tool": PROVENANCE_TOOL, "note": PROVENANCE_NOTE, "files": prov,
    }).encode("utf-8")

    # everything built without a refusal: now touch the repository
    art = paths["art"]
    art.mkdir(parents=True, exist_ok=True)
    for child in art.iterdir():
        if child.name not in files:
            shutil.rmtree(child) if child.is_dir() else child.unlink()
    for name, data in files.items():
        (art / name).write_bytes(data)
    art_list = sorted(list(spec.get("pictures", {})) + list(spec.get("sheets", {})))
    new_shelf = patch_shelf(shelf_text, a.story, art_list, bool(atlas))
    if new_shelf != shelf_text:
        with open(paths["shelf"], "w", encoding="utf-8", newline="") as f:
            f.write(new_shelf)
    total = sum(len(d) for d in files.values())
    print(f"built {len(spec.get('pictures', {}))} pictures, {len(atlas)} sheets, {total} bytes into {art}")
    return 0


# ---- contact ---------------------------------------------------------------------------------------


def cmd_contact(a) -> int:
    spec = load_spec(a.story)
    work = Path(a.work) if a.work else default_work(a.story)
    pics, sheets = spec.get("pictures", {}), spec.get("sheets", {})
    ids = a.ids or (sorted(pics) + sorted(sheets))
    for i in ids:
        check_id(i, "id")
        if i not in pics and i not in sheets:
            die(f"id {i!r} is not in art-spec.json")
    out = work / "contact"
    out.mkdir(parents=True, exist_ok=True)
    pic_ids = [i for i in ids if i in pics]
    sheet_ids = [i for i in ids if i in sheets]

    if pic_ids:
        tw, th, pad, per_row = 400, 225, 8, 3
        nrows = (len(pic_ids) + per_row - 1) // per_row
        canvas = Image.new("RGB", (per_row * (tw + pad) + pad, nrows * (th + pad + 14) + pad), SLATE)
        d = ImageDraw.Draw(canvas)
        for n, i in enumerate(pic_ids):
            raw, _ = open_raw(work, i)
            thumb = make_picture(raw, pics[i], i, False, spec["paper"]).resize((tw, th), Image.LANCZOS)
            x, y = pad + (n % per_row) * (tw + pad), pad + (n // per_row) * (th + pad + 14)
            canvas.paste(thumb, (x, y + 14))
            d.text((x, y), i, fill=(230, 230, 230))
        canvas.save(out / "pictures.png")
        print(f"wrote {out / 'pictures.png'}")

    if sheet_ids:
        rows = []
        for i in sheet_ids:
            raw, _ = open_raw(work, i)
            r = make_sheet(raw, sheets[i], i, False)
            k = min(1.0, 300 / r["ch"])
            frames = [f.resize((max(1, round(f.size[0] * k)), max(1, round(f.size[1] * k))), Image.LANCZOS)
                      for f in r["frames"]]
            rows.append((i, r, frames))
        width = max(sum(f.size[0] + 8 for f in fr) + 8 for _, _, fr in rows)
        height = sum(fr[0].size[1] + 16 + 24 + 8 for _, _, fr in rows) + 8
        canvas = Image.new("RGB", (max(width, 300), height), SLATE)
        d = ImageDraw.Draw(canvas)
        y = 8
        for i, r, frames in rows:
            d.text((8, y), i, fill=(230, 230, 230))
            y += 16
            x = 8
            for f in frames:
                canvas.paste(f, (x, y), f)
                d.rectangle((x, y, x + f.size[0] - 1, y + f.size[1] - 1), outline=(120, 140, 200))
                x += f.size[0] + 8
            y += frames[0].size[1] + 4
            d.text((8, y), f"transparent {r['transparent']:.1%}   fog (alpha 1..47) {r['fog']:.1%}   "
                           f"union box {r['union']} shift {r['shift']}", fill=(200, 200, 200))
            y += 28
        canvas.save(out / "sheets.png")
        print(f"wrote {out / 'sheets.png'}")
    return 0


# ---- main ------------------------------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("gen", help="generate raw PNGs with the Codex CLI")
    g.add_argument("story")
    g.add_argument("ids", nargs="*")
    g.add_argument("--work")
    g.add_argument("--jobs", type=int, default=4)
    g.add_argument("--force", nargs="*", default=None, metavar="ID",
                   help="regenerate the named ids (no ids: every selected id)")
    g.set_defaults(fn=cmd_gen)
    b = sub.add_parser("build", help="build WebP files, atlas, provenance and the shelf entry")
    b.add_argument("story")
    b.add_argument("--work")
    b.set_defaults(fn=cmd_build)
    c = sub.add_parser("contact", help="write contact sheets for judging")
    c.add_argument("story")
    c.add_argument("ids", nargs="*")
    c.add_argument("--work")
    c.set_defaults(fn=cmd_contact)
    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
