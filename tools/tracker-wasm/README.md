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

## UADE (plan 5)

`uade.wasm` runs UADE 3.05 in-process. libuade (the frontend) and uadecore (the 68k/Paula
emulator) share one wasm instance and talk over two in-memory pipes (`glue/uade_pipe.c`).
When libuade waits for data, `glue/uade_core.c` steps the core: one complete batch of frontend
messages, or at most 20000 68k instructions. The patches in `patches/uade-3.05.json` replace
uadecore's blocking `m68k_go()` loop with these steps. One instance plays one song at a time.

| File | Purpose |
|---|---|
| `patches/uade-3.05.json` | In-process hooks in uade.c, newcpu.c, uademain.c, audio.c and uadestate.c; build68k reads `table68k`; gencpu writes to stdout |
| `glue/uade-include/` | Headers UADE's configure would write, `uade_tk.h`, and the code the patched files include |
| `glue/uade_pipe.c`, `uade_os.c`, `uade_stubs.c` | Pipes, OS layer, no-op state detection and core logging (they need libzakalwe) |
| `glue/uade_vfs.c` | Read-only files: the eagleplayer bundle at `/uade`, companion files by base name |
| `glue/uade_core.c` | Step-wise uadecore |
| `glue/uade_glue.c` | The `tk_*` ABI (engine id 3) |
| `exports-uade.txt` | `tk_set_filename`, `tk_add_file`, `tk_clear_files` |
| `uade-spike.mjs` | The plan 5 go/no-go spike |

`uade-players.bin` (`TKUADEP1`):
- the 8-byte magic `TKUADEP1`, then a u32 LE entry count;
- per entry: a u16 LE name length (at most 248), the UTF-8 name, a u32 LE data offset and a u32 LE data length;
- then the data.

Entries are sorted by name: `eagleplayer.conf`, `players/**` (including `players/ENV/` and `players/S/`), `score` (from `amigasrc/score/score`) and `uaerc`. The engine mounts them at `/uade/<name>`. JS adds the bundle once per handle with `tk_add_file(h, "uade-players.bin", …)`.

Commands:

  node scripts/build-tracker-vendor.mjs --pin --reference-uade <checkout> --reference-bencode <checkout>
  node scripts/build-tracker-vendor.mjs --engine uade --uade-src <checkout> --bencode-src <checkout> --out <dir> [--no-players]
  node scripts/build-tracker-vendor.mjs --verify-sources   # rebuild uade.wasm from sources.zip and compare
  node tools/tracker-wasm/uade-spike.mjs <dir> [--log] [--record]

`sources.zip` is the corresponding source of `uade.wasm`:
- `uade/` holds pristine UADE (without `players/`);
- `bencodetools/` holds bencodetools;
- `aurago/` holds the build script, patches, glue, `tk_abi.h`, export lists, `sources.json`, the emsdk version and the ABI module.

An edit to any of the `aurago/` files needs a full vendor build (`node scripts/build-tracker-vendor.mjs`). Otherwise `--check` reports `Stale sources.zip`.
