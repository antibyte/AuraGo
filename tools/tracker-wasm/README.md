# tools/tracker-wasm

Inputs of `scripts/build-tracker-vendor.mjs`. It builds the Synth Studio Tracker engines as
standalone WebAssembly with a raw `tk_*` C ABI (no emscripten JavaScript), see
`plans/2026-12-04-synth-studio-tracker-plan-0-overview.md` contract a.

| File | Purpose |
|---|---|
| `emsdk-version.txt` | Pinned emsdk version. The build refuses any other active emcc. |
| `sources.json` | Pinned upstream sources (URL or commit, SHA-256). |
| `patches/libopenmpt-0.8.10.json` | Find/replace patches applied after extraction, with exact match counts. |
| `glue/tk_abi.h` | The C ABI shared by every engine. |
| `glue/openmpt_glue.hpp`, `glue/openmpt_glue.cpp`, `glue/openmpt_edit.cpp` | libopenmpt glue: common ABI, pattern reads, ProTracker edit glue, jam module. |
| `glue/hvl_glue.c` | HivelyTracker glue (AHX/THX and HVL). |
| `exports-*.txt` | Exported function names (`exports-common.txt` plus engine extras). |

## Toolchain (Windows)

    git clone https://github.com/emscripten-core/emsdk C:\dev\emsdk
    C:\dev\emsdk\emsdk.bat install 7.0.1
    C:\dev\emsdk\emsdk.bat activate 7.0.1

The script finds emsdk via `EMSDK` (default `C:/dev/emsdk`). It runs `emcc.py` with the emsdk Python
(`EMSDK_PYTHON` overrides that) and caches downloads, extracted sources and objects in
`AURAGO_TRACKER_CACHE` (default `~/.cache/aurago-tracker-wasm`), never in the repository.
`AURAGO_TRACKER_JOBS` caps the number of parallel compiles.

## Commands

    node scripts/build-tracker-vendor.mjs --toolchain       # verify emsdk and the wasm exception mode
    node scripts/build-tracker-vendor.mjs --prepare         # download, verify, extract, patch
    node scripts/build-tracker-vendor.mjs --engine openmpt  # build one engine only
    node scripts/build-tracker-vendor.mjs                   # full build, writes ui/js/vendor/tracker/
    node scripts/build-tracker-vendor.mjs --check           # fast check against manifest.json
    node scripts/build-tracker-vendor.mjs --rebuild-check   # clean rebuild and byte compare

Measured artefact sizes are recorded in `ui/js/vendor/tracker/manifest.json` (`files.*.bytes`).

## UADE spike (plan 5)

Run 2026-12-05 with Node v24.11.1, emsdk 7.0.1.

| Criterion | Limit | Measured | Met |
|---|---|---|---|
| Non-silent (RMS of 10 s) | > 0.001 | 0.1983 | yes |
| Deterministic (2 fresh instances) | equal SHA-256 | equal | yes |
| Render speed in Node | >= 5x realtime | 92.8x | yes |
| uade.wasm | <= 2097152 bytes (spec: about 1.5 MB) | 1052045 | yes |
| uade-players.bin | <= 4194304 bytes (spec: about 3 MB) | 1658118 | yes |
| Imports outside KNOWN_IMPORTS | none | none | yes |

Player: AHX v2; format: AHX v2; first load 64 ms.

**Verdict: GO.**
