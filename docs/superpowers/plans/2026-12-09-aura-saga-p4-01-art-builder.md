### Task 1: Art builder and the probe's art

The test story gets its pictures. This task adds the one tool that makes every picture and sprite sheet of a story: `scripts/build-aura-saga-art.py` (Python 3.13 with Pillow), driven by one `art-spec.json` per story (contract, sections 0 (D1 to D7), 3, 4 and 5). Codex draws the raw PNGs (`gen`); `build` only crops, scales, cleans alpha and encodes them to WebP, writes `atlas.json` and `provenance.json`, and rewrites the two members `art` and `atlas` of the story's entry in `shelf.json`. Nothing is drawn by code. `build` checks everything before it writes, so a refusal leaves the art folder and `shelf.json` untouched.

The raw PNGs stay outside the repository, in `C:/disposable/aura-saga-art/probe/` (`raw/` with 16 PNGs, `logs/`, `songs/`). That is decision D2: the shipped WebP files are the ones judged when the plan was made, and the raws are never committed. This task runs `build` against that folder. It does not run `gen` or `contact`.

**If the raws are missing,** `gen` draws them again: set `CODEX` to the Codex binary (`CODEX=<path of the codex binary>`; without it `codex` is looked up on `PATH`) and run `py -3.13 scripts/build-aura-saga-art.py gen probe --work C:/disposable/aura-saga-art/probe`. Codex draws different pictures every time. Every stand and every sprite position in the pack of Task 3 was placed on the pictures of this plan, so after a redraw each stand and each sprite position must be checked again (`contact` writes contact sheets for that), and the hashes of the check below no longer match.

Prompts sent to Codex carry no user name, no project name and no repository path (contract, section 10): the builder passes `raw/<id>.png` relative to the work folder.

This task needs Python 3.13 with Pillow 12 (`py -3.13 -c "import PIL"`). The builder has no automated check of its own: Node suites never need Python or Codex. Its proof is the build and the hash check of the steps below.

**Files:**
- Create: `assets/aura-saga/stories/probe/art-spec.json`
- Create: `scripts/build-aura-saga-art.py`
- Generated: `ui/3d/aura-saga/v1/probe/art/*` (12 pictures and 4 sheets as WebP, `atlas.json`, `provenance.json`; written by `build`)
- Generated: `ui/3d/aura-saga/v1/shelf.json` (the `art` list and the `atlas` flag of the story's entry; written by `build`)

- [ ] **Step 1: Write the art spec of the probe**

It is the single source of every prompt and every processing parameter: 12 pictures (1600×900) and 4 sheets (`faehrmann`, `kind`, `kind_flut`, `boot`).

File: `assets/aura-saga/stories/probe/art-spec.json`

```json
{
  "version": 1,
  "story": "probe",
  "paper": "#d9d2c2",
  "style": "Painterly book illustration in muted gouache with soft visible brush strokes. Limited palette: slate blue-grey (#3a4a58), deep ink blue (#1d2730), warm paper beige (#d9d2c2), rust accents (#b4643c) and lamp-light gold (#f2c879). Quiet, melancholic late dusk on a wide northern river. No text, no letters, no signature, no frame, no border.",
  "pictures": {
    "prolog": {
      "prompt": "Seen from the end of a dirt path at the water's edge: a wide brown river at late dusk, its surface smooth with slow eddies. On the far bank a slope rises under a dark tree line blurred in mist, and halfway up the slope stands a single old house with one warmly lit window. At the left edge of the near bank the first grey planks of a wooden jetty begin. The sun has just set behind the trees; a pale band of sky over deepening blue. Wide, still and empty.",
      "ref": null,
      "focusY": 0.5
    },
    "steg": {
      "prompt": "A long jetty of weathered grey planks runs from the lower left out into a wide brown river. At its far end a flat wooden ferry with a simple railing is moored with two ropes; river water washes over the edge of its deck. Along the jetty's railing stands a wooden bench with peeling paint. At the right edge, on the bank, a small timber ferry house with a steep roof; one window glows with warm lamp light. A wooden ladder leads down from the jetty to the shore below. Across the river the far bank and its trees dissolve in mist. Late dusk. The jetty and the ferry deck are empty, with clear standing room on the ferry deck.",
      "ref": null,
      "focusY": 0.5
    },
    "haus": {
      "prompt": "Interior of a small low-ceilinged ferry house at dusk. A heavy wooden table with a large open ledger and an inkwell with a quill. Against the wall a pine cupboard whose door hangs crooked on its hinges. A cold iron stove. At the back a narrow plank door with a shiny new lock. At the side the front door stands open onto grey jetty planks and the river in the last light. Coils of rope and a tar bucket in a corner. A shaft of evening light falls from a small window at the upper right, dust hanging in it. No lamp anywhere in the room.",
      "ref": null,
      "focusY": 0.5
    },
    "kammer": {
      "prompt": "A tiny bare room under the roof of a ferry house: a narrow wooden bed frame without a blanket, a single wooden chair, a small window looking out over the river, barely larger than a book. The window sill is grey with dust except for one clean rectangular spot, as if something had lain there; the sill is otherwise empty. At the side a back door stands ajar onto a steep outdoor stair down to the shore. Dim evening light with a warm glow from the right.",
      "ref": null,
      "focusY": 0.5
    },
    "ufer": {
      "prompt": "A riverbank at dusk seen from near the water: gravel and black stones, tufts of reeds, the dark wooden piles of a jetty rising at the left with a wooden ladder leading up to its planks. Flat stones near the waterline and one large flat stone in the middle foreground. Wide open brown water to the right and the far bank lost in mist. Empty: no boat, no shells.",
      "ref": null,
      "focusY": 0.5
    },
    "ufer_flut": {
      "prompt": "The same riverbank as in the attached image, from the same viewpoint, after the river has risen: the gravel is gone under brown water, the reeds stand half submerged, only the tops of the largest stones still show. The ladder at the jetty piles now ends high above the water and its lowest rung is broken off. Darker sky, a stronger current with small eddies. Empty: no boat.",
      "ref": "ufer",
      "focusY": 0.5
    },
    "kahn": {
      "prompt": "View from the stern along a narrow wooden rowing boat on a river at dusk: wet planks with a little water in the bottom, three thwarts, two wooden oars lying across the thwarts, a mooring line running out over the bow. Beyond the bow the far bank is only a dark line under a pale sky. The wood has no carvings or markings.",
      "ref": null,
      "focusY": 0.5
    },
    "drueben": {
      "prompt": "Night on the far bank of the river: the wooden bow of a rowing boat pushed up onto sand at the bottom of the picture. A slope rises with a path leading up to an old house; one window is warmly lit. Behind, the dark river with low mist; faint stars.",
      "ref": "prolog",
      "focusY": 0.5
    },
    "cover": {
      "prompt": "The ferry at its jetty in the last light of dusk, seen from the shore: the dark shape of a flat ferry and the long line of planks against bright water; across the river one warmly lit window on a dark slope. Strong, simple shapes and a clear silhouette that still reads when the picture is small. Plenty of calm sky.",
      "ref": "steg",
      "focusY": 0.5
    },
    "ending_ueberfahrt": {
      "prompt": "At night a narrow path climbs a grassy slope towards an old house whose front door stands wide open; warm light spills from the doorway and from one window onto the path. The river glints far below.",
      "ref": "drueben",
      "focusY": 0.5
    },
    "ending_bleiben": {
      "prompt": "Grey early dawn over the wide river, seen from the jetty: the flat ferry has cast off and moves slowly away towards the far bank, empty, its ropes trailing in the water. Across the river, on the slope, the old house stands with dark windows. Cold pale light, mist on the water.",
      "ref": "steg",
      "focusY": 0.5
    },
    "ending_nacht": {
      "prompt": "Deep night and flood at the jetty: the river has risen over the planks, which show only as a dark line under moving water; the flat ferry strains at its two taut ropes, tilted by the current. Across the river one window burns with warm light. Heavy dark sky, no moon.",
      "ref": "steg",
      "focusY": 0.5
    }
  },
  "sheets": {
    "faehrmann": {
      "prompt": "An old ferryman standing, seen from the front at a slight three-quarter angle: weathered face with grey stubble, a flat cap, a dark wool sweater with the sleeves rolled up over strong forearms, canvas trousers, tall rubber boots. He holds a thick rope in both hands at waist height and splices it without looking at it. Full figure from cap to boots. Between the frames only his hands and the rope move a little; body, face and feet stay exactly the same.",
      "ref": null,
      "grid": [2, 2],
      "frames": 4,
      "cellH": 420,
      "refH": 130,
      "pivot": "feet",
      "clips": { "idle": { "frames": [0, 1, 2, 3, 2, 1], "ms": 420, "loop": true } },
      "default": "idle"
    },
    "kind": {
      "prompt": "A child of about eight in a far too large dark jacket with rolled-up sleeves, barefoot, with messy hair, crouching on a flat grey stone and reaching down with one wet finger to draw signs on the stone, seen from the side at a three-quarter angle. Full figure including the flat stone it crouches on. Between the frames only the drawing arm moves a little; everything else stays exactly the same.",
      "ref": null,
      "grid": [2, 2],
      "frames": 4,
      "cellH": 300,
      "refH": 240,
      "pivot": "feet",
      "clips": { "idle": { "frames": [0, 1, 2, 3, 2, 1], "ms": 420, "loop": true } },
      "default": "idle"
    },
    "kind_flut": {
      "prompt": "The same child of about eight in the far too large dark jacket with rolled-up sleeves, barefoot, with messy hair, now standing upright and still, arms hanging at its sides, no longer drawing, looking out over the water, seen from the side at a three-quarter angle. Full figure from hair to bare feet; the soles rest on the bottom edge of the figure. No stone, no ground, no water and no shadow drawn. Between the frames only the hem of the jacket and the hair move a little in the wind; everything else stays exactly the same.",
      "ref": "kind",
      "grid": [2, 2],
      "frames": 4,
      "cellH": 380,
      "refH": 255,
      "pivot": "feet",
      "clips": { "idle": { "frames": [0, 1, 2, 3, 2, 1], "ms": 520, "loop": true } },
      "default": "idle"
    },
    "boot": {
      "prompt": "A small empty wooden rowing boat seen from the side, two oars resting inside, a mooring line hanging from the bow. Only the boat: no water surface, no reflection. Between the frames the boat rocks gently, tilting a few degrees forward and back around its middle.",
      "ref": null,
      "grid": [2, 2],
      "frames": 4,
      "cellH": 160,
      "refH": 70,
      "pivot": "feet",
      "clips": { "rock": { "frames": [0, 1, 2, 1], "ms": 600, "loop": true } },
      "default": "rock"
    }
  }
}
```

- [ ] **Step 2: Write the builder**

File: `scripts/build-aura-saga-art.py`

```python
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
    cells, boxes = [], []
    for n in range(frames):
        cx, cy = (n % cols) * cw0, (n // cols) * ch0
        cell = im.crop((cx, cy, cx + cw0, cy + ch0))
        box = cell.getchannel("A").point([0 if v < BOX_ALPHA else 255 for v in range(256)]).getbbox()
        if box is None:
            die(f"sheet {i}: frame {n} has no pixels with alpha >= {BOX_ALPHA}")
        cells.append(cell)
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
            "union": (ux0, uy0, ux1, uy1)}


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
        data = webp_bytes(make_picture(raw, e, pid, True, spec["paper"]), quality=80)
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
                           f"union box {r['union']}", fill=(200, 200, 200))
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
```

- [ ] **Step 3: Run the builder against a story that does not exist**

Run: `py -3.13 scripts/build-aura-saga-art.py build nosuch --work C:/disposable/aura-saga-art/probe`

Expected: FAIL (exit code not 0). The builder prints `no art-spec.json for story` with the story id and the path it looked at, and writes nothing.

- [ ] **Step 4: Build the probe's art from the raws**

This writes `ui/3d/aura-saga/v1/probe/art/` and the two members of the shelf entry. The build is deterministic: the same raws give byte-identical files.

Run: `py -3.13 scripts/build-aura-saga-art.py build probe --work C:/disposable/aura-saga-art/probe | grep -q '^built 12 pictures, 4 sheets, 1715883 bytes'`

Expected: exit code 0. The command prints nothing; the builder's own line starts with `built 12 pictures, 4 sheets, 1715883 bytes`.

- [ ] **Step 5: Compare every built file with its provenance and the shelf list**

Run: `node -e "const fs=require('fs'),c=require('crypto'),d='ui/3d/aura-saga/v1/probe/art/';const sha=b=>c.createHash('sha256').update(b).digest('hex');const p=JSON.parse(fs.readFileSync(d+'provenance.json','utf8'));const s=JSON.parse(fs.readFileSync('ui/3d/aura-saga/v1/shelf.json','utf8')).stories.find(e=>e.id==='probe');let n=0,total=0;for(const f of p.files){const x=fs.readFileSync(d+f.file);if(x.length!==f.bytes||sha(x)!==f.sha256)throw new Error('built file differs from provenance: '+f.file);const r=fs.readFileSync('C:/disposable/aura-saga-art/probe/raw/'+f.source);if(sha(r)!==f.sourceSha256)throw new Error('raw differs from provenance: '+f.source);n++;total+=x.length}const names=p.files.map(f=>f.file.replace('.webp','')).sort();if(JSON.stringify(names)!==JSON.stringify(s.art)||s.atlas!==true)throw new Error('shelf list differs from provenance');const on=fs.readdirSync(d).sort().join();if(on!==names.map(x=>x+'.webp').concat(['atlas.json','provenance.json']).sort().join())throw new Error('unexpected files in art/: '+on);total+=fs.statSync(d+'atlas.json').size+fs.statSync(d+'provenance.json').size;if(n!==16||total!==1715883)throw new Error(n+' files, '+total+' bytes');console.log(n+' files, '+total+' bytes, raws and shelf list agree')"`

Expected: exit code 0. It prints `16 files, 1715883 bytes, raws and shelf list agree` (the 16 WebP files of 1694738 bytes plus `atlas.json` and `provenance.json`): each file's size and SHA-256 equal `provenance.json`, each raw equals the hash recorded there, the shelf list equals the 16 names, and the folder holds nothing else.

- [ ] **Step 6: Lint the probe**

Run: `node scripts/aura-saga-lint.mjs probe`

Expected: exit code 0. The story is still clean: its pack does not use the pictures yet.

- [ ] **Step 7: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/build-aura-saga-art.py assets/aura-saga/stories/probe/art-spec.json ui/3d/aura-saga/v1/probe/art/ ui/3d/aura-saga/v1/shelf.json
git diff --cached --name-only
git commit -m "feat(aura-saga): art builder and the probe's Codex pictures, sprite sheets and atlas" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/build-aura-saga-art.py assets/aura-saga/stories/probe/art-spec.json ui/3d/aura-saga/v1/probe/art/ ui/3d/aura-saga/v1/shelf.json
```
