# Synth Studio SID Studio — Plan 0: Overview and shared contracts

> **For agentic workers:** This plan has no tasks. It is the binding reference for plans 1-6 (`plans/2026-12-05-synth-studio-sid-plan-1-engines.md` … `-plan-6-arrange-docs.md`). Read sections 3 and 4 before you run any task in those plans. Do not rename or reinterpret any name defined here. A plan may add new names if they do not clash with these. The design spec is `plans/2026-12-05-synth-studio-sid-studio-design.md`. Where this plan is more specific than the spec, this plan wins.

**Goal:** Add an 8th Synth Studio mode, "SID" (internal id `sid`, Alt+8). It has a GoatTracker-style editor for C64 SID music and a player for C64 `.sid` files, switched by an Editor | Player control. Both run on WebAssembly engines in an AudioWorklet. The work ships in seven plan files.

**Architecture:**
- Three standalone wasm modules share one raw C ABI (`sd_*`, header `tools/sid-wasm/glue/sd_abi.h`, ABI version 1) and use no emscripten JavaScript:
  - `sidplay.wasm`: libsidplayfp 3.1.2 plus libresidfp 1.3.0, reSIDfp only;
  - `goat.wasm`: the GoatTracker 2.77 core (song model and playroutine) plus libresidfp 1.3.0, with **no** relocator and no Exomizer assembler;
  - `goatexport.wasm`: only GoatTracker 2.77 code (song model, relocator `greloc.c`, the Exomizer 2 assembler `src/asm/`, bme io), with no SID emulation. It does the `.sid`/`.prg` export. This split is the user's licence decision L1 (2026-12-05, see below).
- One UMD JS ABI module (`SynthStudioSidAbi`) binds the ABI in every realm: main thread, AudioWorkletGlobalScope, classic Worker, Node.
- In the editor, the JS song model (`SynthStudioSidModel`) is the source of truth. It writes GTS5 itself and mirrors every edit into the live `goat.wasm` through typed sync messages.
- A classic Worker renders offline and deterministically. It also exports `.sid`/`.prg` (with `goatexport.wasm`) and measures song lengths (with `goat.wasm`), using a fresh engine instance for every request.
- The shapes of the Tracker's merged code (Tracker plan 0, section 5) are built into these contracts from the start.

**Tech Stack:** emsdk 7.0.1 (at `C:\dev\emsdk`, wasm exception handling), libsidplayfp 3.1.2, libresidfp 1.3.0, GoatTracker 2.77, vanilla-JS UMD modules, AudioWorklet, Web Workers, IndexedDB, Node test scripts, Go/rod browser test.

**Probe facts (2026-12-05, `C:\disposable\sid-plan\probe.md`):**
- Both cores compile and link as standalone wasm with no undefined symbols.
  - The `sidplay` probe is 289 KB. It needs `-fwasm-exceptions`: 12 libsidplayfp files and 2 libresidfp files use throw/try.
  - The `goat` core probe is 95 KB.
- xa65 is not needed.
- greloc builds with `-DGT2RELOC` (in `goatexport.wasm` only).
- `gtable.c` and `ginstr.c` hold model logic and are compiled for real.
- The VICE mirror stores the BASIC ROM as `vice/data/C64/basic` (no extension); see section 3i.

---

## 1. Slice map

| Plan | File (`plans/2026-12-05-synth-studio-sid-…`) | Depends on | Deliverables | Verification |
|---|---|---|---|---|
| 1 | `plan-1-engines.md` | — | <ul><li>Task 1: GoatTracker go/no-go spike</li><li>`tools/sid-wasm/`</li><li>`scripts/build-sid-vendor.mjs`</li><li>`sidplay.wasm`, `goat.wasm`, `goatexport.wasm`</li><li>`sd_abi.h`, the JS ABI module</li><li>Node section `p1Engines`</li><li>`manifest.json`, `LICENSES.md`, `licenses/`, `sources.zip`, `--verify-sources`</li><li>engines entry in `THIRD_PARTY_NOTICES`</li><li>`.gitattributes`, `.gitignore`, `package.json`</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/build-sid-vendor.mjs --check`</li><li>`--rebuild-check`</li><li>`--verify-sources`</li></ul> |
| 2a | `plan-2a-runtime.md` | 1 (the model tasks only need plan 1 Task 1) | <ul><li>model, host, worklet, worker and files modules</li><li>Node section `p2aRuntime`</li></ul> | `npm run test:synth-studio` |
| 2b | `plan-2b-editor-ui.md` | 2a | <ul><li>panel `synth-studio-sid.js` and editor module</li><li>placeholder bundle parts for regs, instruments and player</li><li>tab, Alt+8, mutual exclusion and lifecycle wiring</li><li>toolbar: new, open, save, save as, upload, download, export SID/PRG/WAV</li><li>order lists, pattern grid, keyboard, MIDI, jam, undo</li><li>drafts and close guard</li><li>base CSS and the `sd_*` i18n keys; "Alt+1–7" text changed to "Alt+1–8"</li><li>module-loader, bundle and registration test</li><li>browser-test SID section</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/test-synth-studio-registration.mjs`</li><li>`npm run build:ui`</li><li>`npm run check:ui`</li><li>browser test (controller)</li></ul> |
| 3 | `plan-3-instruments.md` | 2b | <ul><li>instrument list and inspector, ADSR preview, `.ins` load and save</li><li>table editors tab</li><li>register view and oscilloscope (`synth-studio-sid-regs.js`)</li><li>command reference tab</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`npm run check:ui`</li></ul> |
| 4 | `plan-4-player.md` | 2b | <ul><li>Player view: formats, ROMs, info, subtunes, settings, song lengths, STIL</li><li>HVSC folder browser</li><li>Classics and Demos lists (empty until plan 5 lands)</li><li>WAV export, Open in Editor, recent files</li><li>browser-test extension</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`npm run check:ui`</li><li>browser test (controller)</li></ul> |
| 5 | `plan-5-content.md` | 1, 2a | <ul><li>`tools/sid-content/sources.json`, `scripts/build-sid-content.mjs`</li><li>ROMs, 50 HVSC tunes and `index.json`</li><li>`scripts/build-sid-demos.mjs` and `scripts/sid-demos/*.mjs`</li><li>5 demos and `demos.json`</li><li>`.sid`/`.sng` added to `web-assets.json`</li><li>ROM and HVSC notices</li></ul> | <ul><li>`node scripts/build-sid-content.mjs --check`</li><li>`node scripts/build-sid-demos.mjs --check`</li><li>`npm run test:synth-studio`</li></ul> |
| 6 | `plan-6-arrange-docs.md` | 3, 4, 5 | <ul><li>Send to Arrange from the editor and the Player</li><li>clip kind `sid` in the model and in `synth-studio.js`</li><li>Demos menu</li><li>Tracker Player hand-off</li><li>docs and manuals, AGENTS entries</li><li>i18n audit</li><li>final browser-test extension</li><li>acceptance, including `--verify-sources`</li></ul> | <ul><li>all of the above</li><li>docs tests by exact name</li><li>browser test (controller)</li></ul> |

**Execution order:** 1 → 2a → 2b → {3 ∥ 4} → 6.
- Plan 5 starts once plans 1 and 2a are done. It runs alongside 2b, 3 and 4.
- The model tasks of 2a (`synth-studio-sid-model.js` and its tests) may start as soon as plan 1 Task 1 reports "go". They need no engine binary, except the oracle test, which runs once `goat.wasm` is committed.
- Plans 3 and 4 do not touch each other's files, apart from the shared files in section 4.
- All plan documents are written in parallel against this plan.

**Go/no-go (plan 1 Task 1).**
- The spike builds `goat.wasm` from the core with stubs, the VFS and the reSIDfp wrapper, and `goatexport.wasm` from the song model, relocator and assembler. It then:
  - loads a hand-built GTS5 song in Node into `goat.wasm`;
  - renders 5 s and checks the output is not silent;
  - loads the same song into `goatexport.wasm` and exports a `.sid`;
  - plays that export through a minimal `sidplay.wasm` and checks that output is not silent.
- The verdict goes under `## GoatTracker spike (plan 1)` in `tools/sid-wasm/README.md`.
- On no-go, plan 1 still ships `sidplay.wasm`, and the controller stops and asks the user how the editor continues (spec 13). Plans 2b, 3 and the demo part of 5 wait.

**Licence decision L1 (decided by the user on 2026-12-05; binding).**
- GoatTracker's `src/asm/` (the Exomizer 2 assembler, needed for `.sid`/`.prg` export) carries Magnus Lind's licence. It allows redistribution "for any non-commercial, non-profit purpose", which conflicts with a strict reading of GPL-2.0. `asm/asmtab.c` is Bison output (GPL with the Bison exception); `asm/lexyy.c` is flex output.
- The user chose **a separate export module**: `asm/` and `greloc.c` are compiled only into `goatexport.wasm`, which contains GoatTracker code only (the same combination GoatTracker itself distributes, minus reSID). `goat.wasm` and `sidplay.wasm` never contain `asm/` or `greloc.c`; plan 1's vendor `--check` asserts that `goat.wasm` exports no `sd_gt_export`.
- `LICENSES.md`, `licenses/` and the `THIRD_PARTY_NOTICES.md` entry quote Magnus Lind's licence in full and state that it applies to `goatexport.wasm` and to `sources.zip`'s `goattracker/src/asm/`.
- The playroutine embedded in exported tunes (`player.s`, `altplayer.s`) is free for any purpose according to its own header; the docs say so.

## 2. File structure

### 2.1 New files

All JS files are MIT unless noted.

| Path | Responsibility | Created by | Later modified by |
|---|---|---|---|
| `tools/sid-wasm/README.md` | Toolchain notes, spike verdict, measured sizes and render times | 1 | — |
| `tools/sid-wasm/emsdk-version.txt` | `7.0.1` | 1 | — |
| `tools/sid-wasm/sources.json` | Pinned upstream sources (section 3i) | 1 | — |
| `tools/sid-wasm/patches/goattracker-2.77.json` | Find/replace patches, same format as `tools/tracker-wasm/patches/*.json` | 1 | — |
| `tools/sid-wasm/exports-common.txt`, `exports-sidplay.txt`, `exports-goat.txt`, `exports-goatexport.txt` | Exported names per engine (`exports-goatexport.txt` is a complete list, not added to the common list; section 3a "Export sets") | 1 | — |
| `tools/sid-wasm/goat-spike.mjs` | Spike runner (Task 1) | 1 | — |
| `tools/sid-wasm/glue/sd_abi.h` | Contract a (MIT) | 1 | — (frozen at ABI 1) |
| `tools/sid-wasm/glue/sd_common.c` | `sd_alloc`, `sd_free`, `sd_io_ptr`, string/io helpers (MIT) | 1 | — |
| `tools/sid-wasm/glue/sd_vfs.c`, `sd_vfs.h` | In-memory stdio (`fopen`/`fread`/`fwrite`/`fseek`/`ftell`/`fclose`) (GPL-2.0-or-later) | 1 | — |
| `tools/sid-wasm/glue/sd_residfp.cpp`, `sd_residfp.h` | Thin reSIDfp wrapper used by goat; same settings mapping as the residfp builder (GPL-2.0-or-later) | 1 | — |
| `tools/sid-wasm/glue/sidplay_glue.cpp` | Common and `sd_sp_*` ABI over libsidplayfp (GPL-2.0-or-later) | 1 | — |
| `tools/sid-wasm/glue/goat_glue.c` | Common and `sd_gt_*` ABI over the GoatTracker core, everything except `sd_gt_export` (GPL-2.0-only) | 1 | — |
| `tools/sid-wasm/glue/goatexport_glue.c` | The `goatexport.wasm` export set: handle, load, controls, strings, `sd_gt_export` over `relocator()`, `exit` trap (GPL-2.0-only) | 1 | — |
| `tools/sid-wasm/glue/goat_stubs.c` | Inert UI globals after probe 5.2; `#ifdef SD_GOATEXPORT` adds the few extra stubs the GT2RELOC relocator needs (GPL-2.0-only) | 1 | — |
| `tools/sid-wasm/glue/gen/config.h`, `gen/siddefs-fp.h`, `gen/residfp/sidversion.h`, `gen/sidplayfp/sidversion.h` | Hand-written configure output (probe 2.5, verbatim) | 1 | — |
| `scripts/build-sid-vendor.mjs` | Download, verify, patch, build, check, manifest, `sources.zip` | 1 | — |
| `scripts/test-synth-studio-sid.mjs` | All SID Node tests, one async section per plan | 1 | 2a, 2b, 3, 4, 5, 6 |
| `ui/js/desktop/apps/synth-studio-sid-abi.js` | Contract b (UMD) | 1 | — (frozen after plan 1; it is a `sources.zip` input) |
| `ui/js/vendor/sid/sidplay.wasm`, `goat.wasm`, `goatexport.wasm`, `sources.zip`, `manifest.json`, `LICENSES.md`, `licenses/*.txt` | Engines and vendor records | 1 | — |
| `ui/js/desktop/apps/synth-studio-sid-model.js` | Contract e (UMD, Node-testable) | 2a | — (shape fixed) |
| `ui/js/desktop/apps/synth-studio-sid-host.js` | Contract f | 2a | 6 (`clips`, `arrangeRequest`) |
| `ui/js/desktop/apps/synth-studio-sid-worklet.js` | Contract c, processor `aurago-sid` | 2a | — |
| `ui/js/desktop/apps/synth-studio-sid-worker.js` | Contract d | 2a | — |
| `ui/js/desktop/apps/synth-studio-sid-files.js` | Files (contract g) | 2a | — |
| `ui/js/desktop/apps/synth-studio-sid-editor.js` | Order lists, pattern grid, keyboard, MIDI, jam (`SynthStudioSidEditor`) | 2b | 3 (hooks only) |
| `ui/js/desktop/apps/synth-studio-sid.js` | Panel, view switch, toolbar, drawer, wiring (`SynthStudioSid`) | 2b | 3, 4, 6 |
| `ui/js/desktop/apps/synth-studio-sid-regs.js` | Register view and oscilloscope (`SynthStudioSidRegs`) | 2b (placeholder) | 3 |
| `ui/js/desktop/apps/synth-studio-sid-instruments.js` | Instruments, tables tab, command reference tab (`SynthStudioSidInstruments`) | 2b (placeholder) | 3 |
| `ui/js/desktop/apps/synth-studio-sid-player.js` | Player view (`SynthStudioSidPlayer`) | 2b (placeholder) | 4 |
| `ui/js/desktop/bundles/synth-studio-sid.bundle.js` | Generated: files, regs, editor, instruments, player, panel | 2b (`npm run build:ui`) | 3, 4, 6 (regenerated) |
| `ui/css/desktop-app-synth-studio-sid.css` | All `ss-sd-*` styles, one section per plan | 2b | 3, 4, 6 |
| `tools/sid-content/sources.json` | ROM and HVSC pins (section 3i) | 5 | — |
| `scripts/build-sid-content.mjs` | ROMs and HVSC selection, `--check` | 5 | — |
| `scripts/build-sid-demos.mjs`, `scripts/sid-demos/lib.mjs`, `scripts/sid-demos/<id>.mjs` (5 specs) | Demo builder and loudness gate, `--check` | 5 | — |
| `ui/js/vendor/sid/roms/kernal-901227-03.bin`, `basic-901226-01.bin`, `NOTICE.txt` | C64 ROMs | 5 | — |
| `ui/js/vendor/sid/hvsc/<flat>.sid`, `index.json`, `NOTICE.txt` | HVSC selection | 5 | — |
| `ui/js/desktop/apps/sid-demos/<id>.sng`, `<id>.sid`, `demos.json` | Demo songs | 5 | — |

Placeholder parts are three lines (an SPDX header, `// placeholder, replaced by plan N`, and an empty IIFE) and define no global. With them, `scripts/build-ui-bundles.js`, `module-loader.js` and the registration test are edited only once, in plan 2b.

### 2.2 Modified existing files

| Path | Change | Plan |
|---|---|---|
| `.gitattributes` | After line 72: `tools/sid-wasm/** text eol=lf`, `tools/sid-content/** text eol=lf`, `ui/js/vendor/sid/*.wasm binary`, `ui/js/vendor/sid/*.zip binary`, `ui/js/vendor/sid/roms/*.bin binary`, `ui/js/vendor/sid/hvsc/*.sid binary`, `ui/js/desktop/apps/sid-demos/*.sng binary`, `ui/js/desktop/apps/sid-demos/*.sid binary` | 1 |
| `.gitignore` | After line 122: `!ui/js/vendor/sid/`, `!ui/js/vendor/sid/**/`, `!ui/js/vendor/sid/**/*.bin` (line 116 ignores `*.bin`) | 1 |
| `package.json` | Line 17 `test:synth-studio`: append `&& node scripts/test-synth-studio-sid.mjs` | 1 |
| `licences/THIRD_PARTY_NOTICES.md` | Before `## Browser Linux (unkernel)` (line 114): `## Synth Studio — SID engines (libsidplayfp, libresidfp, GoatTracker 2)` (plan 1, including Magnus Lind's Exomizer `asm/` licence and the statement that it applies to `goatexport.wasm` only), then `## Synth Studio SID — C64 ROMs and HVSC selection` (plan 5) | 1, 5 |
| `ui/js/desktop/apps/synth-studio-workspace.js` | Lines 3-4: add `'sid'` to MODES after `'tracker'`, and `sid: 'sid'` to MODE_NAME. Lines 123-128: section `<section class="ss-sd-workbench" data-sid-panel hidden>`. Lines 201-206: show/hide plus `options.onSid`. Lines 333-336: export `sid` and `isSid()` | 2b |
| `ui/js/desktop/apps/synth-studio.js` | Plan 2b: wiring per section 3g. Plan 6: CLIP_KINDS, `sendToArrange`, `renderAudioClip`, the hand-off listener | 2b, 6 |
| `ui/css/desktop-app-synth-studio-modern.css` | After line 405: the same three rules as lines 403-405, with `data-mode=sid` and `.ss-sd-workbench` | 2b |
| `ui/js/desktop/core/module-loader.js` | Line 457: append `'/css/desktop-app-synth-studio-sid.css'`. Line 458: insert `synth-studio-sid-abi.js`, `synth-studio-sid-model.js`, `synth-studio-sid-host.js`, `bundles/synth-studio-sid.bundle.js` after `synth-studio-tracker.bundle.js` and before `synth-studio.js` (the spec's "401-402" is stale) | 2b |
| `scripts/build-ui-bundles.js` | After line 166: `{out:'ui/js/desktop/bundles/synth-studio-sid.bundle.js', parts:[files, regs, editor, instruments, player, panel]}` in that order | 2b |
| `scripts/test-synth-studio-registration.mjs` | Lines 30 and 47: the SID CSS and script paths | 2b |
| `ui/desktop_synth_studio_browser_test.go` | Lines 22-23: CSS and script order. SID section after line 723 (`// ---- Tracker end ----`) | 2b, 4, 6 |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | `synthStudio.*` SID keys (section 3h) | 2b, 3, 4, 6 |
| `ui/js/desktop/apps/synth-studio-model.js` | Lines 304-328: kind `sid` (section 3g) | 6 |
| `scripts/test-synth-studio-audio-clips.mjs` | Validation cases for kind `sid` | 6 |
| `ui/js/desktop/apps/synth-studio-tracker-player.js` | Hand-off in `open()` after the size check at line 247. **The only planned change to Tracker files.** | 6 |
| `ui/js/desktop/bundles/synth-studio-tracker.bundle.js` | Regenerated because of the line above | 6 |
| `assets/web-assets.json` | Line 5: add `".sid"` and `".sng"` to `extensions` | 5 |
| `documentation/synth-studio.md` | Lines 15-19 (mode list, Alt+1..8) and 43-45 (mode bullets) | 6 |
| `documentation/manuals/en/36-synth-studio.md`, `documentation/manuals/de/36-synth-studio.md` | Lines 18, 31, 34, 38. The heading "## The Seven Workspace Modes" (en line 43) becomes "Eight": update every anchor link to it (`Select-String -Path documentation -Pattern 'seven-workspace-modes' -Recurse`). SID Studio chapter and the clip kind | 6 |
| `ui/js/desktop/apps/AGENTS.md`, `scripts/AGENTS.md` (lines 115-119 hold the tracker entries) | One short SID entry each | 6 |

## 3. Shared contracts

### a. Engine C ABI (`tools/sid-wasm/glue/sd_abi.h`, ABI version 1)

Plan 1 writes exactly this header. Comments may be added, but no name or value may change. Pointers and handles are wasm32 `i32`.

```c
/* SPDX-License-Identifier: MIT */
#ifndef SD_ABI_H
#define SD_ABI_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define SD_ABI_VERSION     1
#define SD_ENGINE_SIDPLAY  1
#define SD_ENGINE_GOAT     2
#define SD_ENGINE_GOATEXPORT 3
#define SD_MAX_FRAMES      4096     /* frames per sd_render call */
#define SD_IO_BYTES        1048576  /* sd_io_ptr buffer; also the largest accepted input file */
#define SD_MIN_RATE        8000
#define SD_MAX_RATE        192000
#define SD_MAX_SIDS        3
#define SD_REG_BYTES       32       /* per SID in sd_regs_ptr */
#define SD_MAX_MS          900000
#define SD_CTL_INVALID     INT32_MIN
/* return codes */
#define SD_OK              0
#define SD_E_ARG          -1
#define SD_E_NOMEM        -2
#define SD_E_FORMAT       -3
#define SD_E_STATE        -4
#define SD_E_RANGE        -5
#define SD_E_UNSUPPORTED  -6
#define SD_E_EXPORT       -7
#define SD_E_INTERNAL     -8
/* sd_get_info keys */
#define SD_INFO_SUBTUNES        1
#define SD_INFO_START_SUBTUNE   2   /* 0-based */
#define SD_INFO_SUBTUNE         3   /* current, 0-based */
#define SD_INFO_SIDS            4
#define SD_INFO_LOAD_ADDR       5
#define SD_INFO_INIT_ADDR       6
#define SD_INFO_PLAY_ADDR       7
#define SD_INFO_CLOCK           8   /* header: 0 unknown, 1 PAL, 2 NTSC, 3 any */
#define SD_INFO_MODEL1          9   /* header: 0 unknown, 1 6581, 2 8580, 3 any */
#define SD_INFO_MODEL2         10
#define SD_INFO_MODEL3         11
#define SD_INFO_SID2_ADDR      12
#define SD_INFO_SID3_ADDR      13
#define SD_INFO_COMPAT         14   /* 0 C64, 1 PSID, 2 R64, 3 BASIC */
#define SD_INFO_SPEED          15   /* current subtune: 0 VBI, 60 CIA (libsidplayfp songSpeed) */
#define SD_INFO_POSITION_MS    16   /* since the subtune start */
#define SD_INFO_EFF_CLOCK      17   /* in use: 1 PAL, 2 NTSC */
#define SD_INFO_EFF_MODEL      18   /* in use for SID 1: 1 6581, 2 8580 */
/* sd_get_string keys */
#define SD_STR_TITLE       1
#define SD_STR_AUTHOR      2
#define SD_STR_RELEASED    3   /* goat: the copyright field */
#define SD_STR_FORMAT      4
#define SD_STR_ERROR       5   /* last load/export error text */
#define SD_STR_MD5         6   /* full-file MD5, 32 lowercase hex; PSID/RSID only */
#define SD_STR_COMMENT     7   /* lines joined by '\n' */
#define SD_STR_EXTENSIONS  8   /* comma list without dots; h may be NULL */
#define SD_STR_VERSION     9
/* controls */
#define SD_CTL_MODEL            1
#define SD_CTL_CLOCK            2
#define SD_CTL_FILTER           3
#define SD_CTL_CURVE_6581       4
#define SD_CTL_RANGE_6581       5
#define SD_CTL_CURVE_8580       6
#define SD_CTL_DIGI_BOOST       7
#define SD_CTL_LENGTH_MS        8
#define SD_CTL_GT_MULTIPLIER    9
#define SD_CTL_GT_ADPARAM      10
#define SD_CTL_GT_FINEVIB      11
#define SD_CTL_GT_OPT_PULSE    12
#define SD_CTL_GT_OPT_REALTIME 13
/* goat */
#define SD_GT_FORMAT_SID   0
#define SD_GT_FORMAT_PRG   1
#define SD_GT_STATE_INTS   22
typedef struct sd_handle sd_handle;
/* common */
int32_t    sd_abi_version(void);
int32_t    sd_engine_id(void);
void*      sd_alloc(int32_t bytes);
void       sd_free(void* p);
uint8_t*   sd_io_ptr(void);
sd_handle* sd_create(int32_t rate);
void       sd_destroy(sd_handle* h);
int32_t    sd_render(sd_handle* h, int32_t frames);
float*     sd_out_ptr(sd_handle* h);
uint8_t*   sd_regs_ptr(sd_handle* h);
int32_t    sd_set_playing(sd_handle* h, int32_t playing);
int32_t    sd_is_ended(sd_handle* h);
int32_t    sd_select_subtune(sd_handle* h, int32_t subtune);
int32_t    sd_get_info(sd_handle* h, int32_t key);
int32_t    sd_get_string(sd_handle* h, int32_t key);
int32_t    sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value);
int32_t    sd_get_ctl(sd_handle* h, int32_t ctl);
int32_t    sd_set_voice_mute(sd_handle* h, int32_t sid, int32_t voice, int32_t mute);
/* sidplay.wasm */
int32_t sd_sp_set_roms(sd_handle* h, const uint8_t* kernal, int32_t kernal_len, const uint8_t* basic, int32_t basic_len);
int32_t sd_sp_load(sd_handle* h, const uint8_t* data, int32_t len, const uint8_t* companion, int32_t companion_len, const char* name);
/* goat.wasm */
int32_t sd_gt_load(sd_handle* h, const uint8_t* data, int32_t len);
int32_t sd_gt_save(sd_handle* h);
int32_t sd_gt_set_cell(sd_handle* h, int32_t pattern, int32_t row, int32_t note, int32_t instr, int32_t cmd, int32_t data);
int32_t sd_gt_set_order(sd_handle* h, int32_t subtune, int32_t voice, const uint8_t* list, int32_t len, int32_t restart);
int32_t sd_gt_set_instr(sd_handle* h, int32_t slot, const uint8_t* record, int32_t len);
int32_t sd_gt_set_table(sd_handle* h, int32_t table, int32_t index, int32_t left, int32_t right);
int32_t sd_gt_play_song(sd_handle* h, int32_t subtune, int32_t order, int32_t row);
int32_t sd_gt_play_patterns(sd_handle* h, int32_t subtune, int32_t p0, int32_t p1, int32_t p2, int32_t row);
int32_t sd_gt_jam(sd_handle* h, int32_t voice, int32_t note, int32_t instr);
int32_t sd_gt_release(sd_handle* h, int32_t voice);
const int32_t* sd_gt_state_ptr(sd_handle* h);
int32_t sd_gt_pass_ms(sd_handle* h, int32_t subtune);
/* goatexport.wasm only (licence decision L1) */
int32_t sd_gt_export(sd_handle* h, int32_t format, int32_t player_addr, int32_t zero_page, int32_t options);
#ifdef __cplusplus
}
#endif
#endif
```

**Export sets** (the `exports-*.txt` files; `checkWasm` in plan 1 asserts each set exactly)
- `sidplay.wasm`: all common functions plus `sd_sp_set_roms`, `sd_sp_load`.
- `goat.wasm`: all common functions plus every `sd_gt_*` function **except** `sd_gt_export`.
- `goatexport.wasm`: `sd_abi_version`, `sd_engine_id` (returns 3), `sd_alloc`, `sd_free`, `sd_io_ptr`, `sd_create`, `sd_destroy`, `sd_get_info`, `sd_get_string`, `sd_set_ctl`, `sd_get_ctl`, `sd_gt_load`, `sd_gt_export`. Nothing else: no `sd_render`, no state, no playback. `sd_create(rate)` validates `rate` like the others and otherwise ignores it. Controls accept MODEL, CLOCK and the GT_* controls with the goat ranges; LENGTH_MS, FILTER and the curves return `SD_E_UNSUPPORTED`. `sd_get_info` supports SUBTUNES, SIDS (1), CLOCK and MODEL1; `sd_get_string` supports TITLE, AUTHOR, RELEASED, FORMAT, ERROR, EXTENSIONS (`sng`), VERSION (`GoatTracker 2.77 relocator`).

**General rules**
- **Threading:** each engine is single-threaded and not reentrant. Call it only from the realm that instantiated it. JS is never called back, apart from WASI imports.
- **Exceptions:** C++ exceptions never cross the ABI. Every export catches `...` and returns `SD_E_INTERNAL`, or NULL for pointer results.
- **Return values:** an `int32_t` result is `SD_OK`, a non-negative value, or a negative `SD_E_*`.
  - `sd_create` returns NULL if `rate` is outside 8000..192000 or memory runs out.
  - `goat.wasm` allows one live handle per instance (GoatTracker globals); a second `sd_create` returns NULL.
- **Buffers:**
  - `sd_io_ptr` is a static `SD_IO_BYTES` buffer.
  - `sd_get_string`, `sd_gt_save` and `sd_gt_export` write into it and return the byte length (strings without the NUL).
  - Inputs are copied in with `sd_alloc`/`sd_free`; `sd_alloc` returns NULL on failure.
  - Inputs larger than `SD_IO_BYTES` return `SD_E_RANGE`.
  - The pointers from `sd_out_ptr`, `sd_regs_ptr` and `sd_gt_state_ptr` stay valid until `sd_destroy`. JS must recreate its typed-array views after every call, because memory growth detaches them.
- **`sd_render(h, frames)`:**
  - `frames` is 1..`SD_MAX_FRAMES`.
  - It writes `frames` interleaved stereo float32 frames (L R) at `sd_out_ptr`. Mono engine output is duplicated to both channels.
  - It returns the number of frames of song audio written before the end (`0..frames`) and zero-fills the rest. The result is smaller than `frames` only when `LENGTH_MS` is reached inside this call or was reached before.
  - While not playing, it writes silence (goat: whatever jams produce) and returns `frames`.
  - The end frame is `(int64)LENGTH_MS * rate / 1000`, counted from the subtune start. After it, `sd_is_ended` returns 1.
  - `sd_select_subtune`, `sd_set_ctl(LENGTH_MS)` and any load reset the end flag and the position.
- **`sd_regs_ptr`:** 96 bytes, 32 per SID (SID 1 at 0), refreshed by every `sd_render`.
  - Bytes 0x00-0x18 hold the last values written to registers $D400-$D418; bytes 0x19-0x1F are 0.
  - `goat.wasm` fills only SID 1.
- **`sd_get_info`:** returns the value, or `SD_CTL_INVALID` for an unknown key or when no song is loaded.
- **`sd_set_ctl`:** returns `SD_OK`, `SD_E_RANGE` or `SD_E_UNSUPPORTED`. Controls may be set before or after a load and persist across loads.
- **`sd_get_ctl`:** returns the value or `SD_CTL_INVALID`.
- **`sd_set_voice_mute(h, sid, voice, mute)`:** `sid` and `voice` are 0..2. Muting happens in the reSIDfp voice output in both engines, so the register view still shows the writes. Goat accepts only `sid` 0.
- **Determinism:** the same bytes, controls, rate and call sequence always give identical output.
  - No randomness: sidplay `SidConfig::powerOnDelay = 0`; goat `residdelay = 0`.
  - Both engines use one sampling method (default `RESAMPLE_INTERPOLATE`, the libsidplayfp default) and combined waveforms `AVERAGE`. Plan 1 may switch both to `INTERPOLATE` if the render-time measurement requires it, and records that in the README.

**Controls**

| CTL | sidplay range (default) | goat range (default) | Notes |
|---|---|---|---|
| MODEL | 0 auto, 1 6581, 2 8580 (0) | 1..2 (1) | auto = header model, 6581 when unknown |
| CLOCK | 0 auto, 1 PAL, 2 NTSC (0) | 1..2 (1) | auto = header clock, PAL when unknown |
| FILTER | 0/1 (1) | 0/1 (1) | |
| CURVE_6581, RANGE_6581, CURVE_8580 | 0..1000 (500) | 0..1000 (500) | passed as `value/1000.0` to the same libresidfp setters in both engines |
| DIGI_BOOST | 0/1 (0) | `SD_E_UNSUPPORTED` | |
| LENGTH_MS | 0 endless, 1..900000 (0) | same | |
| GT_MULTIPLIER | `SD_E_UNSUPPORTED` | 0..16 (1) | 0 = 25 Hz PAL / 30 Hz NTSC |
| GT_ADPARAM | — | 0..0xFFFF (0x0F00) | hard-restart ADSR; ≥ 0xF000 selects `altsidorder` |
| GT_FINEVIB, GT_OPT_PULSE, GT_OPT_REALTIME | — | 0/1 (1) | GoatTracker globals `finevibrato`, `optimizepulse`, `optimizerealtime` |

On sidplay, a change to MODEL, CLOCK or DIGI_BOOST re-applies `sidplayfp::config()` and restarts the current subtune. On goat, every control takes effect immediately and does not restart.

**sidplay specifics**
- `sd_sp_set_roms`:
  - each length must be 8192, or 0 for none (otherwise `SD_E_ARG`);
  - the bytes are copied and passed to `setRoms(kernal, basic, NULL)` on every following load; CHARGEN is never used.
- `sd_sp_load`:
  - `name` is an optional NUL-terminated UTF-8 file name (may be NULL); the glue keeps only its lowercase base name;
  - the file goes into the VFS under that name (default `tune.sid`), and the companion goes in as `<stem>.str`; loading goes through the `SidTune` loader callback, so PRG, P00 and MUS+STR are recognised by name;
  - bad input returns `SD_E_FORMAT`, with `SidTune::statusString()` in `SD_STR_ERROR`;
  - after a load the start subtune is selected and playback is paused.
- `sd_select_subtune(n)`: n is 0-based and maps to `selectSong(n+1)` plus a reload.
- `sd_set_playing(0)` pauses without advancing the song.
- `SD_STR_MD5` is `SidTune::createMD5New()`. Formats other than PSID/RSID return `SD_E_UNSUPPORTED`.
- `SD_STR_EXTENSIONS` is `sid,psid,rsid,mus,str,prg,p00`.
- `SD_STR_VERSION` is `libsidplayfp 3.1.2, libresidfp 1.3.0`.

**goat specifics**
- **Loading:**
  - `sd_gt_load` accepts GTS2-GTS5 and `GTS!` through the VFS (`loadsong()`); anything else returns `SD_E_FORMAT`;
  - a load stops playback and keeps the controls;
  - in the editor the engine only ever loads bytes produced by `SynthStudioSidModel.serialize`;
  - `sd_gt_save` runs `savesong()` into the VFS and returns the GTS5 length in io.
- **Editing:**
  - `sd_gt_set_cell`: pattern 0..207, row < the current pattern length (else `SD_E_RANGE`), note 0x60..0xBF, instr 0..63, cmd 0..15, data 0..255;
  - `sd_gt_set_order`: `len` 0..254 entries without the 0xFF end mark; `restart` < `len` (0 when `len` is 0); the glue writes the entries, then 0xFF, then `restart`, and runs `countpatternlengths()`;
  - `sd_gt_set_instr`: slot 1..63; `len` must be 25 (the GTS5 instrument record, section 3e);
  - `sd_gt_set_table`: table 0..3 (wave, pulse, filter, speed), index 0..254 (0-based storage index = GoatTracker position - 1).
- **Playback:**
  - `sd_gt_play_song`: `order -1` → `initsong(subtune, PLAY_BEGINNING)`; otherwise `espos[c] = order` (clamped per voice to its list length), `startpattpos = row`, `initsongpos(subtune, PLAY_POS, row)`;
  - `sd_gt_play_patterns`: `epnum[c] = pc`, then `initsongpos(subtune, PLAY_PATTERN, row)`; this loops the three patterns;
  - `sd_set_playing(1)` while stopped equals `sd_gt_play_song(current, -1, 0)`; `sd_set_playing(0)` is `stopsong()`; goat has no pause;
  - `sd_select_subtune` sets the current subtune and stops.
- **Jamming:** `sd_gt_jam(voice, note, instr)` is `playtestnote(note, instr, voice)` and works while stopped; `note` is 0x60..0xBC. `sd_gt_release(voice)` is `releasenote(voice)`.
- **Frame stepping:**
  - `playroutine()` runs every `clock / framerate` emulated cycles, also while stopped (jams), with a fractional cycle accumulator;
  - `clock` is 985248 (PAL) or 1022727 (NTSC); `framerate` is 50 (PAL) or 60 (NTSC) times the multiplier, or 25/30 when the multiplier is 0;
  - after each call the glue writes all 25 `sidreg[]` bytes in `sid_getorder()` order and clocks 14 cycles (`SIDWRITEDELAY`) after each write; it uses `altsidorder` when the adparam is ≥ 0xF000, and both tables are copied from `gsid.cpp`;
  - then it clocks the rest of the frame.
- **`sd_gt_state_ptr`:** 22 int32 values, refreshed each render:
  - `[0]` playing, `[1]` subtune, `[2]` filter table position, `[3]` tempo;
  - then for voice v at `4+6v`: `order` (index of the order entry that holds the current pattern), `pattern`, `row`, `wavePos`, `pulsePos`, `instr`;
  - table positions are GoatTracker's 1-based positions, 0 = inactive.
- **`sd_gt_pass_ms(subtune)`:**
  - steps `playroutine()` without audio until every voice has wrapped to its restart position once;
  - returns `frames*1000/framerate`, capped at 900000 (which means "no loop found");
  - it stops playback and changes engine state, so call it only on a fresh instance;
  - an empty subtune returns `SD_E_STATE`.
- **`sd_gt_export(format, player_addr, zero_page, options)`** (`goatexport.wasm` only; the song comes from `sd_gt_load` on the same goatexport handle):
  - runs `relocator()` (greloc.c built with `-DGT2RELOC`) for all subtunes of the loaded song, using the current MODEL (`sidmodel`), CLOCK (`ntsc`) and GT_* controls;
  - inputs:
    - `format` is `SD_GT_FORMAT_SID` or `SD_GT_FORMAT_PRG`;
    - `player_addr` is 0x0000..0xFF00 and page aligned;
    - `zero_page` is 0x02..0xFE;
    - `options` holds the PLAYER_* bits (section 3e), passed as `playerversion`;
  - the glue sets `fileformat`, `playeradr`, `zeropageadr`, `loadedsongfilename = "song.sng"` and `packedsongname = "song.sid"`/`"song.prg"`, then returns the VFS file in io;
  - **it must never exit**:
    - `greloc.c` and `asm/*.c` are compiled with `-Dexit=sd_gt_exit`; `sd_gt_exit` records the code and `longjmp`s back into `sd_gt_export` (`-sSUPPORT_LONGJMP=wasm`);
    - the export then returns `SD_E_EXPORT`, with the relocator's stderr text, or `relocator exit <code>`, in `SD_STR_ERROR`;
    - if wasm setjmp/longjmp cannot be made to work, plan 1 records that, and an `exit()` reaches `proc_exit`, which the JS shim turns into `SdError(EXIT)`; the Worker maps this to `failed {code:31, engineCode:-7}`;
    - either way the instance is discarded, because export runs only in the Worker on a fresh instance;
  - **player sources:** `player.s` and `altplayer.s` are embedded as C arrays generated at build time from the pinned zip (in the build cache, never in the repository) and served by the VFS under those names, case-insensitively. `goatdata.c` is not compiled.
- **Strings:**
  - `SD_STR_TITLE`/`AUTHOR`/`RELEASED` are songname, authorname and copyrightname;
  - `SD_STR_FORMAT` is the loaded ident (`GTS5` …);
  - `SD_STR_EXTENSIONS` is `sng`;
  - `SD_STR_VERSION` is `GoatTracker 2.77, libresidfp 1.3.0`;
  - `SD_STR_MD5` returns `SD_E_UNSUPPORTED`.
- **Info:**
  - SUBTUNES = the model's `subtuneCount`;
  - SIDS = 1;
  - the addresses, COMPAT and SPEED are 0;
  - CLOCK and MODEL1 report the control values.

**Build facts (plan 1; from the probe)**
- **libresidfp** (19 files under `src/`):
  - `Dac EnvelopeGenerator ExternalFilter Filter Filter6581 Filter8580 FilterModelConfig FilterModelConfig6581 FilterModelConfig8580 Integrator6581 Integrator8580 OpAmp SID Spline State WaveformCalculator WaveformGenerator .cpp`;
  - `resample/SincResampler.cpp`, `residfp/residfp.cpp`, `version.cc` (compile as C++);
  - flags `-O2 -std=c++17 -DNDEBUG -ffast-math -fno-unsafe-math-optimizations`, the same in both engines.
- **libsidplayfp** (32 files under `src/`):
  - the probe 2.2 list: core, c64, sidplayfp, sidtune, `utils/iniParser`, `utils/SidDatabase`, `builders/residfp-builder/{residfp-builder,residfp-emu}`;
  - not compiled: sidlite, exsid, usbsid, `utils/STILview`;
  - flags `-DHAVE_CONFIG_H -DNDEBUG`;
  - includes `-I glue/gen -I glue/gen/residfp -I <sp>/src -I <sp>/src/builders/residfp-builder -I <sp>/src/libs/hashlib -I <rf>/src -I <rf>/src/residfp`.
- **GoatTracker** (the zip has no top-level directory), flags `-O2 -std=gnu11 -w -I src -I src/bme -I src/asm`:
  - `goat.wasm`: `src/{gsong,gplay,gtable,ginstr}.c`, `src/bme/{bme_end,bme_io}.c`, `goat_glue.c`, `goat_stubs.c`, `sd_vfs.c`, `sd_common.c`, `sd_residfp.cpp` plus the libresidfp list. **Never** `greloc.c` or `src/asm/*`.
  - `goatexport.wasm`: `src/{gsong,gtable,ginstr,greloc}.c` (plus `src/gplay.c` only if the relocator references its symbols; plan 1 records which), `src/bme/{bme_end,bme_io}.c`, `src/asm/{asmtab,chnkpool,expr,lexyy,log,membuf,membufio,namedbuf,parse,pc,vec}.c`, `goatexport_glue.c`, `goat_stubs.c` (with `-DSD_GOATEXPORT`), `sd_vfs.c`, `sd_common.c`. `greloc.c` gets `-DGT2RELOC`. No libresidfp, no libsidplayfp, no C++.
  - never feed it the stale `src/*.o` or `src/bme/*.exe` from the zip;
  - stdio goes to the VFS through `-Dfopen=sd_vfs_fopen` and its siblings, as the UADE glue does; STANDALONE_WASM has no `path_open`.
- **Exceptions:** all three engines use the mode found (goatexport needs it for `-sSUPPORT_LONGJMP=wasm`, which uses the same wasm exception instructions) by the build script's own EH probe (copied from `build-tracker-vendor.mjs` lines 133-169: `legacy` with `-fwasm-exceptions -sWASM_LEGACY_EXCEPTIONS=1`, else `exnref`). It is recorded in `manifest.toolchain.exceptions`.
- **Link:** `-sSTANDALONE_WASM=1 --no-entry -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=536870912 -sSTACK_SIZE=1048576 -sERROR_ON_UNDEFINED_SYMBOLS=1 -sEXPORTED_FUNCTIONS=<list file>`; C++ links add `-sDEFAULT_TO_CXX=1`.
- **Imports seen:**
  - sidplay: `clock_time_get, fd_write, fd_seek, fd_close, environ_sizes_get, environ_get`;
  - goat: `proc_exit, fd_write, fd_read, fd_close, fd_fdstat_get, fd_seek`;
  - goatexport: expected to be a subset of the goat list; plan 1 records the real list in the manifest;
  - both: `env.emscripten_notify_memory_growth`;
  - all are in `KNOWN_IMPORTS` (section 3b), and `checkWasm` rejects any other import.
- **Measurements:** plan 1 records the real sizes and the render time of 1 s of audio per engine in the README.

### b. JS ABI module (`ui/js/desktop/apps/synth-studio-sid-abi.js`, global `SynthStudioSidAbi`, UMD, MIT)

- **Loading in every realm:**
  - main thread `<script>`;
  - `audioWorklet.addModule`;
  - Worker `importScripts`;
  - Node via `new Function('module','exports',src)`, so never use `require`.
- **Own adapted copy of the Tracker WASI shim** (header comment `// Adapted from synth-studio-tracker-abi.js`):
  - fixed clock `FIXED_TIME_MS = 946684800000`;
  - xorshift `random_get` seeded `0x9e3779b9`;
  - `fd_write` forwarded to `opts.log`;
  - `fd_read` returns 0 bytes;
  - `proc_exit` throws `SdError(ERR.EXIT, 'proc_exit')`;
  - `_abort_js` throws `SdError(ERR.INTERNAL, 'abort')`.
  - `KNOWN_IMPORTS` is a copy of the Tracker list (`synth-studio-tracker-abi.js` lines 30-41).
- **Exports:**

```
{ABI_VERSION:1, ENGINE:{sidplay:1, goat:2, goatexport:3}, ENGINE_NAME:{1:'sidplay', 2:'goat', 3:'goatexport'}, MAX_FRAMES:4096, IO_BYTES:1048576,
 MAX_MS:900000, CTL_INVALID:-2147483648, ERR:{OK:0, ARG:-1, NOMEM:-2, FORMAT:-3, STATE:-4, RANGE:-5, UNSUPPORTED:-6,
 EXPORT:-7, INTERNAL:-8, NO_EXPORT:-101, EXIT:-102, ABI:-103}, INFO:{SUBTUNES:1, …, EFF_MODEL:18}, STR:{TITLE:1, …, VERSION:9},
 CTL:{MODEL:1, CLOCK:2, FILTER:3, CURVE_6581:4, RANGE_6581:5, CURVE_8580:6, DIGI_BOOST:7, LENGTH_MS:8, GT_MULTIPLIER:9,
 GT_ADPARAM:10, GT_FINEVIB:11, GT_OPT_PULSE:12, GT_OPT_REALTIME:13}, GT_FORMAT:{sid:0, prg:1}, GT_STATE_INTS:22,
 KNOWN_IMPORTS, SdError, utf8, wasiImports, instantiate, instantiateSync, bind, readInfo, isSidBytes, isGoatSong, goatCtl}
```

- `class SdError extends Error {code, op}`.
- `instantiate(source, {log}?)` returns `Promise<Engine>`; `instantiateSync(source, opts)` returns `Engine`. Both:
  - run `_initialize`;
  - throw `SdError(ABI)` if `sd_abi_version() !== 1`;
  - bind the instance's own exports.
- **Engine:** every method takes the handle first, apart from `create`. A negative code throws `SdError(code, op)`.

```
{exports, id, name:'sidplay'|'goat'|'goatexport', has(exportName),
 create(rate) → h, destroy(h), render(h, frames) → {frames:n, out: Float32Array (copy, 2*frames)}, setPlaying(h, bool),
 isEnded(h) → bool, selectSubtune(h, n), info(h, key) → number|null, string(h, key) → string|null (null on UNSUPPORTED or STATE = no song loaded),
 setCtl(h, ctl, v), getCtl(h, ctl) → number|null, setCtls(h, [[ctl, v]…]), setVoiceMute(h, sid, voice, bool),
 regs(h) → Uint8Array(96) (copy),
 // sidplay
 setRoms(h, kernal|null, basic|null), load(h, bytes, {companion?, name?}), md5(h) → string|null,
 // goat
 loadSong(h, bytes), saveSong(h) → Uint8Array, setCell(h, p, row, note, instr, cmd, data), setOrder(h, subtune, voice, Uint8Array, restart),
 setInstrument(h, slot, Uint8Array(25)), setTable(h, table, index, left, right), playSong(h, subtune, order, row),
 playPatterns(h, subtune, [p0,p1,p2], row), jam(h, voice, note, instr), release(h, voice), state(h) → GoatState,
 passMs(h, subtune) → number,
 // goatexport (also has create, destroy, info, string, setCtl, getCtl, setCtls, loadSong)
 exportSong(h, format, {playerAddr, zeroPage, options}) → Uint8Array}
```

- A method whose wasm export is missing in the bound engine (for example `exportSong` on `goat`, or `render` on `goatexport`) throws `SdError(ERR.NO_EXPORT, op)`.

- `readInfo(eng, h)` returns SidInfo:

```
{engine, title, author, released, format, comment: string[], subtunes, startSubtune, subtune, sids, loadAddr, initAddr,
 playAddr, clock /*0..3*/, models:[m1,m2,m3] /*0..3*/, sid2Addr, sid3Addr, compat, speed, md5: string|null,
 effClock /*1|2*/, effModel /*1|2*/}
```

- `GoatState = {playing, subtune, filterPos, tempo, voices:[{order, pattern, row, wavePos, pulsePos, instr} ×3]}`.
- `isSidBytes(bytes)` returns true for the `PSID`/`RSID` magic.
- `isGoatSong(bytes)` returns true for `GTS2`..`GTS5` and `GTS!`.
- `goatCtl(settings)` returns `[[CTL.MODEL, model], [CTL.CLOCK, clock], [CTL.CURVE_6581, curve6581], [CTL.RANGE_6581, range6581], [CTL.CURVE_8580, curve8580], [CTL.GT_MULTIPLIER, multiplier], [CTL.GT_ADPARAM, adparam], [CTL.GT_FINEVIB, fineVibrato], [CTL.GT_OPT_PULSE, optimizePulse], [CTL.GT_OPT_REALTIME, optimizeRealtime]]`, in this order.

### c. Worklet protocol (`synth-studio-sid-worklet.js`, processor `aurago-sid`)

**Setup**
- Per AudioContext the host calls `addModule(versioned(ASSETS.abi))`, then `addModule(versioned(ASSETS.worklet))`.
- The node is `new AudioWorkletNode(ctx, 'aurago-sid', {numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2]})`.
- One node hosts one engine instance at the global `sampleRate`.

**Rendering**
- It renders ahead in `CALL_FRAMES = 512` chunks.
- It applies messages between `process()` calls.
- It keeps the mute set and re-applies it after every load.
- sidplay renders only while playing.
- goat renders while playing, while any jam key is held, and for `TAIL_SECONDS = 3` after the last stop or note-off.
- At other times the worklet outputs zeros without calling the engine.

**Messages in**

| Message | Fields | Behaviour |
|---|---|---|
| `init` | `{module?, bytes?, engine:'sidplay'\|'goat', roms?: {kernal: ArrayBuffer, basic: ArrayBuffer}}` | Instantiates and creates the handle; sidplay then calls `setRoms`. Replies `ready` or `error{code:10}`. |
| `load` | `{id, bytes, name?, companion?, subtune?, position?: {order, row}, play?, ctl?: [[ctl,v]…]}` | `ctl` first. sidplay: `load`, `selectSubtune(subtune ?? start)`, play if asked. goat: `loadSong`, `selectSubtune(subtune ?? 0)`; with `play`, `playSong(subtune, position ? position.order : -1, position ? position.row : 0)`. Replies `loaded`. |
| `play` | — | sidplay: resume, restarting the subtune first if it had ended. goat: `playSong(current, -1, 0)`. |
| `pause` | — | sidplay: `setPlaying(0)`. goat: same as `stop`. |
| `stop` | — | `setPlaying(0)`; sidplay then calls `selectSubtune(current)` (rewind). Before any load it does nothing. |
| `subtune` | `{n}` | `selectSubtune(n)`, keeping the playing state. |
| `ctl` | `{list: [[ctl, v]…]}` | |
| `mute` | `{sid, voice, mute}` | |
| `loop` | `{on}` | When on, reaching `LENGTH_MS` re-selects the subtune inside the same chunk, gaplessly. When off, it posts `ended` once and pauses. |
| `playSong` | `{subtune, order, row}` | goat |
| `playPatterns` | `{subtune, patterns: [p0,p1,p2], row}` | goat |
| `cells` | `{list: Uint8Array}` | goat; 6-byte records `[pattern, row, note, instr, cmd, data]` |
| `order` | `{subtune, voice, list: Uint8Array, restart}` | goat |
| `instrument` | `{slot, record: Uint8Array(25)}` | goat |
| `tables` | `{list: Uint8Array}` | goat; 4-byte records `[table, index, left, right]` |
| `noteOn` | `{key, voice, note, instr}` | goat. `key` is a caller string (`'kb:KeyZ'`, `'midi:60'`). An older key on that voice is replaced. |
| `noteOff` | `{key}` | Releases the voice only if that key still owns it. |
| `save` | `{id}` | goat: replies `saved {id, bytes}`. |
| `info` | `{id}` | |
| `close` | — | |

**Messages out**

| Message | Fields | When |
|---|---|---|
| `ready` | `{engine, abi:1}` | After `init` |
| `loaded` | `{id, ok:true, info: SidInfo}` or `{id, ok:false, code:30, engineCode, message}` | After `load` (`message` = `SD_STR_ERROR`) |
| `snap` | `{playing, ended, subtune, ms, clock /*1\|2*/, sids, regs: Uint8Array(96), goat: GoatState\|null}` | Every 2nd chunk while rendering, and once after every state-changing command |
| `ended` | `{}` | Once per end, when the loop is off |
| `saved` | `{id, bytes: ArrayBuffer}` | Reply to `save` |
| `info` | `{id, info}` | Reply to `info` |
| `error` | `{code, engineCode, op, id?}` | |
| `crash` | `{message}` | A trap; the worklet then outputs silence until the next `init` |

Error codes: 10 instantiate, ABI or boot failure; 20 command before ready; 21 trap; 30 load failed; 31 operation failed (`op` = message type).

### d. Worker protocol (`synth-studio-sid-worker.js`, classic Worker)

- `new Worker(versioned(ASSETS.worker))`. The first message is `init {abiUrl}`, which runs `importScripts(abiUrl)` and replies `ready {}`.
- **Every request uses a fresh engine instance and handle, then destroys them.**

| In | Out |
|---|---|
| `engine {engine:'sidplay'\|'goat'\|'goatexport', module?\|bytes?, roms?}` | `engineReady {engine}` or `failed {id:null, code:10, engine}`. The worker keeps one compiled module per engine name. |
| `render {id, engine, bytes, name?, companion?, subtune=0, lengthMs, skipMs=0, ctl=[]}` | `rendered {id, wav: ArrayBuffer (transferred), frames, rate:44100, info}` or `failed {id, code:20\|21\|30\|31, engineCode, message?}` |
| `info {id, engine, bytes, name?, companion?}` | `info {id, info}` (includes `md5`) or `failed` |
| `export {id, bytes, format:'sid'\|'prg', ctl, playerAddr, zeroPage, playerOptions}` | Runs on a fresh **`goatexport`** instance: `create`, `setCtls(ctl)`, `loadSong(bytes)`, `exportSong`. Replies `exported {id, bytes: ArrayBuffer}`, or `failed {id, code:31, engineCode:-7, message}` (or `code:10` if the goatexport module was never sent) |
| `songLength {id, bytes, subtune, ctl}` | Runs on a fresh **`goat`** instance. Replies `songLength {id, ms}` (900000 = capped) |
| `close` | `self.close()` |

**Render order** (Node code that must match byte for byte uses `renderRequest` itself):
1. `create(44100)`; sidplay then calls `setRoms` with the stored ROMs.
2. `setCtls(ctl)`.
3. Load: `load(bytes, {companion, name})` for sidplay, `loadSong` for goat.
4. `selectSubtune(subtune)`.
5. `setCtl(LENGTH_MS, lengthMs)`.
6. Play: sidplay `setPlaying(1)`; goat `playSong(subtune, -1, 0)`.
7. Render and discard `floor(skipMs*44.1)` frames.
8. Render in 4096-frame blocks until `frames = floor(lengthMs*44.1) - floor(skipMs*44.1)`. Compute both floors with integer math as `ms*44100/1000`.

**Output:** WAV with a 44-byte header, PCM16 stereo 44100; each sample is `clamp(round(x*32767), -32768, 32767)`.

**Globals for Node:** `self.SynthStudioSidWorker = {RATE:44100, handlers, renderRequest(eng, req, roms) → {wav, frames, info}, exportRequest(eng, req) → Uint8Array, songLengthRequest(eng, req) → number}`. `eng` is a freshly instantiated Engine: `sidplay` or `goat` for `renderRequest`, **`goatexport`** for `exportRequest`, `goat` for `songLengthRequest`.

### e. Song model (`synth-studio-sid-model.js`, global `SynthStudioSidModel`, UMD, Node-testable)

**Song** (fixed arrays mirroring GoatTracker 2.77 `gcommon.h`)
```
{ name, author, copyright: string (Latin-1, ≤ 31 chars when editing; parse accepts 32 bytes, decoded up to the first NUL),
  subtunes: Array(32) of Array(3) of {list: Uint8Array (0..254 entries, no 0xFF), restart: 0..253},
  instruments: Array(64) — index 0 is always the empty record, never stored —
      of {ad, sr, wave, pulse, filter, speed, vibDelay, gateTimer, firstWave: 0..255, name: string (≤ 15 chars; 16 bytes in files)},
  tables: Array(4) of {left: Uint8Array(255), right: Uint8Array(255)},   // index = GoatTracker position - 1
  patterns: Array(208) of Uint8Array(rows*4), rows 1..128, records [note, instr, cmd, data], no ENDPATT row }
```
- `wave`, `pulse`, `filter` and `speed` are the 1-based table pointers `ptr[WTBL..STBL]`; 0 means none.

**Constants**
- `LIMITS = {voices:3, subtunes:32, orderEntries:254, patterns:208, rows:128, defaultRows:64, instruments:63, tables:4, tableLength:255, nameBytes:32, nameChars:31, instrumentNameBytes:16, instrumentNameChars:15, notes:96, fileBytes:1048576}`.
- `NOTE = {FIRST:0x60, LAST:0xBC, REST:0xBD, KEYOFF:0xBE, KEYON:0xBF, END:0xFF}`.
- `ORDER = {REPEAT:0xD0, TRANSDOWN:0xE0, TRANSUP:0xF0, LOOP:0xFF}`:
  - 0x00-0xCF is a pattern (< 208);
  - 0xD0-0xDF repeats the next pattern `n+1` times (`n = byte-0xD0`);
  - 0xE0-0xFE transposes by `byte-0xF0` (-16..+14).
- `TABLE = {WAVE:0, PULSE:1, FILTER:2, SPEED:3}`.
- `CMD = ['none','portaUp','portaDown','tonePorta','vibrato','setAD','setSR','setWave','setWavePtr','setPulsePtr','setFilterPtr','setFilterCtrl','setFilterCutoff','setMasterVol','funkTempo','setTempo']`.
- `PLAYER_OPTIONS = {BUFFERED:8, SOUNDEFFECTS:16, VOLUME:32, AUTHORINFO:64, ZPGHOSTREGS:128, NOOPTIMIZATION:256, FULLBUFFERED:512}`.
- `DEFAULT_SETTINGS = {multiplier:1, adparam:0x0F00, clock:1, model:1, fineVibrato:1, optimizePulse:1, optimizeRealtime:1, curve6581:500, range6581:500, curve8580:500, playerAddr:0x1000, zeroPage:0xFC, playerOptions:0}`.
  - These editor-only values are not stored in `.sng`.
  - They are kept in drafts and editor prefs, and sent to the engine with `goatCtl`.

**Functions**
- `SidModelError extends Error {code, detail}`. Codes: `unsupported_format`, `truncated`, `file_too_large`, `bad_value`, `too_many_patterns`, `too_many_subtunes`, `order_too_long`, `pattern_too_long`, `table_full`, `no_free_pattern`, `no_free_command`, `bad_header`, `last_subtune`.
- `emptySong()` mirrors `clearsong(1,1,1,1,1)`:
  - subtune 0 voice c has `list [c]`, restart 0; all other lists are empty;
  - all 208 patterns are 64 rows of `[0xBD,0,0,0]`;
  - instruments 1..63 are `{gateTimer:2, firstWave:0x09}` with everything else 0 (`clearinstr` with multiplier 1).
- `parse(bytes, {multiplier=1}?) → Song`. A port of `loadsong()` (gsong.c):
  - GTS3, GTS4 and GTS5 share one layout;
  - GTS2 is converted with `makespeedtable` (fine vibrato on);
  - `GTS!` uses the v1 conversion;
  - post-load fixes: ident < '4' doubles the pulse speed; ident < '5' moves legato/no-hard-restart into the gateTimer flags 0x80/0x40;
  - unread slots keep the `emptySong` defaults, with gateTimer `2*multiplier`, or 1 when the multiplier is 0;
  - above 1 MiB it throws `file_too_large`.
- `serialize(song) → Uint8Array`. Exact `savesong()` rules:
  - `"GTS5"`, then the three 32-byte strings, zero-padded;
  - subtune count = highest d whose three lists are all non-empty, plus 1 (minimum 1); per subtune and voice: `len+1`, then the entries, `0xFF`, `restart`;
  - `highestusedinstr` = max of (every instr byte in every pattern row) and (the highest slot with `ad|sr|wave|pulse|filter|speed|vibDelay` non-zero; name, gateTimer and firstWave do not count); then 25-byte records for slots 1..N: `ad, sr, wave, pulse, filter, speed, vibDelay, gateTimer, firstWave, name[16]`;
  - per table: `len` (last index with `left|right` non-zero, plus 1), then `left[0..len)`, then `right[0..len)`;
  - `highestusedpattern+1` = max of (the highest pattern with a row where note ≠ 0xBD or instr/cmd/data ≠ 0) and (the highest pattern byte < 0xD0 in any list of all 32 subtunes); per pattern: `rows+1`, then the rows, then `[0xFF,0,0,0]`.
  - Any GTS5 file whose strings are NUL-padded round-trips byte-identically.
  - Oracle test: for every fixture, `serialize(parse(x))` equals `sd_gt_load(x)` followed by `sd_gt_save`.
- `validate(song)` throws `SidModelError`. It checks:
  - list lengths ≤ 254, no 0xFF in a list, pattern bytes < 208, restart < length;
  - rows 1..128;
  - notes 0x60..0xBF; instr ≤ 63; cmd ≤ 15;
  - string byte limits.
- `detectSong(bytes)` returns `'GTS5'|'GTS4'|'GTS3'|'GTS2'|'GTS!'|null`.
- `subtuneCount(song)`.
- `decodeOrder(byte) → {type:'pattern'|'repeat'|'transpose'|'invalid', value}` and `encodeOrder({type, value}) → byte`.
- `patternAt(song, subtune, voice, index) → {pattern, transpose, repeat}|null`.
- `freePattern(song) → number`: the first pattern that is unreferenced and still 64 default rows, or -1.
- `noteName(byte)` returns:
  - `'C-0'`..`'G#7'`;
  - `'...'` for a rest, `'---'` for key off, `'+++'` for key on;
  - `'???'` otherwise.
- `noteForKey(code, octave) → byte|null`:
  - `KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM` give semitones 0..11 of octave n;
  - `KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU` give octave n+1;
  - `KeyI Digit9 KeyO Digit0 KeyP` give octave n+2, semitones 0..4;
  - octave is 0..7; results above 0xBC return null.
- `midiToNote(m)` returns `0x60 + m - 12` for m 12..104, else null.
- `startTempo(song, subtune) → number`: data of the first command F found in row 0 of the voices' first patterns; default 6.
- `setStartTempo(song, subtune, tempo) → Op`: a `cells` op on voice 0's first pattern, row 0. If that cell holds another command, it throws `no_free_command`.
- `instrumentRecord(song, slot) → Uint8Array(25)`.
- `parseInstrument(bytes) → {instrument, parts: [{left, right}×4]}`. Accepts GTI2-GTI5.
- `serializeInstrument(song, slot) → Uint8Array`. Writes GTI5 (`saveinstrument`: record, then the used table parts).
- `normalizeSettings(partial) → Settings`.
- `parseSidHeader(bytes) → SidHeader|null`:
  - `{magic:'PSID'|'RSID', version, dataOffset, loadAddress, initAddress, playAddress, songs, startSong /*1-based, as in the file*/, speed, title, author, released, flags, clock /*0..3*/, models:[m1,m2,m3] /*0..3*/, sid2Address, sid3Address, basic, musPlayer, dataBytes}`;
  - `bad_header` if truncated.
- `parseSonglengths(text) → Map<md5 lowercase, number[] ms per subtune>`. Format `m:ss[.SSS]`; `;` comment lines are skipped.
- `parseStil(text) → Map<'/MUSICIANS/…/x.sid', string>`. Directory comments use keys that end in `/`.
- `decodeRegs(regs96, sid, clock) → {voices:[{freq, hz, note, pulse, wave:{tri,saw,pulse,noise,test,ring,sync,gate}, attack, decay, sustain, release}×3], filter:{cutoff, resonance, route:[v1,v2,v3,ext], lp, bp, hp, voice3off}, volume}`. `hz = freq*clockHz/16777216`.
- `formatMs(ms)` returns `'m:ss'`.
- `hvscFileName(path)`: drop the leading `/`, lowercase, `/` → `__`, any character outside `[a-z0-9._-]` → `_`.
- `createEditor(song, {historyLimit=200}?) → Editor`.

**Editor**
- Interface: `{song (getter), apply(op) → Sync[], undo() → Sync[]|null, redo() → Sync[]|null, canUndo(), canRedo(), modified (getter), markSaved(), replace(song) → [{type:'reload'}]}`.
- Each `apply` is one undo step.
- `replace` clears the history and marks the editor saved.

**Ops** (each has `type`)

| Op | Fields | Sync |
|---|---|---|
| `cells` | `{cells:[{pattern, row, note?, instr?, cmd?, data?}]}` (given fields are merged) | `cells` |
| `insertRow` / `deleteRow` | `{pattern, row}` (rows shift; the length stays; the freed row is REST) | `cells` (affected rows) |
| `patternRows` | `{pattern, rows}` | `reload` |
| `order` | `{subtune, voice, list, restart}` | `order` |
| `instrument` | `{slot, ad?, sr?, wave?, pulse?, filter?, speed?, vibDelay?, gateTimer?, firstWave?, name?}` | `instrument` |
| `importInstrument` | `{slot, bytes}` (GTI parts appended at the table ends; jumps relocated as in `loadinstrument`) | `reload` |
| `table` | `{table, entries:[{index, left, right}]}` | `tables` |
| `insertTableRow` / `deleteTableRow` | `{table, index}` (jump targets and instrument pointers adjusted as in gtable.c) | `reload` |
| `copyPattern` | `{from, to}` | `reload` |
| `clearPattern` | `{pattern}` | `cells` |
| `addSubtune` | `{}` (three lists, each referencing a `freePattern`; throws `too_many_subtunes`, `no_free_pattern`) | `reload` |
| `removeSubtune` | `{subtune}` (later subtunes shift down; throws `last_subtune`) | `reload` |
| `names` | `{name?, author?, copyright?}` | none |
| `batch` | `{ops}` | concatenated; any `reload` collapses the batch to one `reload` |

**Syncs:**
- `{type:'cells', list: Uint8Array}` (6-byte records);
- `{type:'order', subtune, voice, list, restart}`;
- `{type:'instrument', slot, record: Uint8Array(25)}`;
- `{type:'tables', list: Uint8Array}` (4-byte records `[table, index, left, right]`);
- `{type:'reload'}`.

Undo and redo return the inverse syncs.

### f. Host (`synth-studio-sid-host.js`, global `SynthStudioSidHost`)

**`ASSETS`**
```
{abi:'/js/desktop/apps/synth-studio-sid-abi.js', worklet:'/js/desktop/apps/synth-studio-sid-worklet.js',
 worker:'/js/desktop/apps/synth-studio-sid-worker.js', manifest:'/js/vendor/sid/manifest.json',
 engines:{sidplay:'/js/vendor/sid/sidplay.wasm', goat:'/js/vendor/sid/goat.wasm', goatexport:'/js/vendor/sid/goatexport.wasm'},
 roms:{kernal:'/js/vendor/sid/roms/kernal-901227-03.bin', basic:'/js/vendor/sid/roms/basic-901226-01.bin'},
 hvsc:'/js/vendor/sid/hvsc/', demos:'/js/desktop/apps/sid-demos/'}
```

**Functions**
- `RATE = 44100`.
- `versioned(url)` uses `AuraLazyAssets.versionedURL`, falling back to `?v=` plus the build version.
- `assets(engine) → Promise<{module, bytes, roms: {kernal, basic}|null}>`:
  - cached per engine;
  - compiles with `WebAssembly.compile` on the main thread;
  - a ROM fetch failure gives `roms: null` and is not fatal;
  - goat and goatexport always get `roms: null`;
  - `goatexport` is fetched lazily on the first export or Send to Arrange from the editor, never on tab open.
- `createContext() → AudioContext`: synchronous, so call it inside the user gesture. It asks for 44100 and falls back to the native rate.
- `live(context, {engine, onSnapshot, onEnded, onCrash, onError(code, {engineCode, op})}) → LiveEngine`:
  - graph: node → GainNode → AnalyserNode (fftSize 2048) → destination;
  - the module is posted with a DataCloneError fallback to bytes.
- `renderer() → Renderer`: one shared lazy worker that terminates after 30 s idle. `close()` terminates it at once; the renderer stays usable.
- `wavToBuffer(context, wav)`, `audioBufferOfWav(wav)` (no context needed).
- `fetchBytes(url) → Promise<Uint8Array>`.
- `hvscIndex() → Promise<HvscIndex|null>` and `demos() → Promise<Demo[]>`: `null` or `[]` when the files are missing (before plan 5).
- Plan 6:
  - `clipKey(clip)` returns `'sid|'+subtune+'|'+start+'|'+end+'|'+song`, or `''` for other kinds;
  - `arrangeRequest(bytes, subtune, start, end)` returns `{engine:'sidplay', bytes, name:'clip.sid', subtune, lengthMs:end, skipMs:start, ctl:[]}`, using engine defaults;
  - `clips = {buffer(clip), put(clip, audioBuffer, owner), prepare(project, onReady, owner), failed(clip), retain(owner) → release, close()}`, with `KEEP_UNUSED = 4`, waits on pending keys, and ignores kinds other than `sid`.

**LiveEngine**
```
{engine, ready: Promise<void>, output: GainNode, analyser: AnalyserNode,
 load(bytes, {name, companion, subtune, position, play, ctl}) → Promise<SidInfo>   (rejects Error{code, engineCode, op}),
 play(), pause(), stop(), selectSubtune(n), setCtls([[ctl,v]…]), mute(sid, voice, bool), setLoop(bool),
 playSong(subtune, order, row), playPatterns(subtune, [p0,p1,p2], row), applySync(sync, editor) → Promise<SidInfo>|undefined,
 noteOn(key, voice, note, instr), noteOff(key), saveSong() → Promise<Uint8Array>, info() → Promise<SidInfo>, setVolume(0..1), close()}
```
- `applySync({type:'reload'}, editor)` posts `load` with:
  - `serialize(editor.song)`;
  - the last snapshot's subtune;
  - `position` = `{order: goat.voices[0].order, row: goat.voices[0].row}`;
  - `play` = the current playing state.
- `close()` does not close the AudioContext; the panel owns it.
- After `crash` or code 10 the engine is dead: close it and create a new one.

**Renderer**
```
{render(req) → Promise<{wav, frames, rate, info}>, info({engine, bytes, name, companion}) → Promise<SidInfo>,
 exportSong({bytes, format, settings}) → Promise<Uint8Array>, songLength({bytes, subtune, settings}) → Promise<number>, close()}
```
- `exportSong` and `songLength` build `ctl` with `goatCtl(settings)` and take `playerAddr`, `zeroPage` and `playerOptions` from the settings. `exportSong` first sends `engine {engine:'goatexport', …}` to the worker if it has not done so; `goatCtl` values outside the goatexport controls are ignored by the worker (it filters to MODEL, CLOCK and GT_*).
- Errors carry `.code`, `.engineCode` and `.op` (and `.message` for export).

### g. Panel, ViewContext, files, Synth Studio wiring, Arrange clips, reuse rule

**Panel** (`synth-studio-sid.js`, global `SynthStudioSid`)
- `create(section, opts) → Panel`.
- `opts = {tr, esc, signal, root, windowId, notice, blocked, readonly, confirm(title, text), beforePlay(), sendToArrange(payload), ctx}`.
- `Panel = {activate(active, {restored}?), stop(), isPlaying(), isModified(), guardClose() → Promise<boolean>, openBytes(bytes, name, {view?, path?, subtune?}) → Promise<boolean>, song() → Song|null, snapshot() → snap|null, live(owner?) → LiveEngine|null, dispose()}`.
- `openBytes` routing:
  - `isGoatSong` bytes go to the editor;
  - everything else goes to the Player;
  - an explicit `view` wins.
- Create the AudioContext during the opening gesture. On passive restore, `gesturePending` waits silently for panel input. Show the sound prompt only if the context remains suspended after a resume attempt.
- Engines: **one LiveEngine per owner.** The editor (`owner:'editor'`) uses `goat`; the Player (`owner:'player'`) uses `sidplay`.
- `guardClose`: if modified and not read-only, it asks `confirm(tr('mode_sid'), tr('sd_close_confirm'))`. On yes it sets `discarded = true` and clears the draft.
- `dispose` saves the draft unless the panel was discarded.
- Drafts are debounced by 1500 ms.

**ViewContext**
```
{tr, esc, fmt(key, vars), signal, notice, confirm, readonly(), blocked(), active(), root /* .ss-sd */,
 host: SynthStudioSidHost, model: SynthStudioSidModel, files,
 ensureLive(engine, {owner}?) → Promise<LiveEngine>, live(owner?) → LiveEngine|null,
 editor() → Editor|null, apply(op) → boolean, undo() → boolean, redo() → boolean,
 settings: {get() → Settings, set(partial)}, beforePlay(), docName() → string,
 selection: {get(), set(partial), on(fn) → off},
 drawer: {addTab({id, label, order?, render(container), onShow?, onHide?})},
 toolbar: {addAction({id, label, view:'editor'|'player'|'both', run(button)})},
 view() → 'editor'|'player', setView(v), openBytes(bytes, name, opts), on(event, fn) → off}
```
- **Selection:** `{subtune, voice, order, patterns:[p0,p1,p2], row, field:'note'|'instr'|'cmd'|'data', digit, instrument /*1..63*/, table, tableIndex, block:{row0, voice0, row1, voice1}|null}`.
  - `patterns[v]` is the pattern shown in voice v's column. Clicking an order entry sets it with `patternAt`.
- **Events:**
  - `song`;
  - `snapshot (snap, owner)`;
  - `view`;
  - `live ({owner, engine})`, fired when an engine becomes ready and after each editor song load;
  - `settings (settings)`;
  - `selection (sel, changedKeys)`, through `selection.on`.
- `apply(op)` runs `editor.apply`, then `live('editor')?.applySync` for each sync, then sets the dirty marker, saves the draft and re-renders.
- `settings.set` sends `goatCtl` to the editor engine and saves the editor prefs and the draft.
- `beforePlay()` is `opts.beforePlay()` plus stopping the other owner's engine.
- View modules may expose `keydown(e) → boolean` and `keyup(e)`.
- **Drawer tab orders:** `tables` 10, `regs` 20, `commands` 30. All three are registered by plan 3.

**View modules** (the panel calls a module only if its global exists)
- `SynthStudioSidEditor.create(v, container) → {render(), focus(), keydown, keyup, dispose()}` (2b).
  - Plan 2b puts the current-instrument input `[data-sd-curinstr]` in the transport strip.
- `SynthStudioSidInstruments.create(v, sideContainer /* [data-sd-side] */) → {dispose()}` (3). It also registers the drawer tabs `tables` and `commands`.
- `SynthStudioSidRegs.create(container, {tr, esc, analyser}) → {update(regs96, clock), setSid(n), setSidCount(n), dispose()}` (3).
  - The panel registers the `regs` tab.
  - The Player creates its own instance in `[data-sd-pl-regs]`.
- `SynthStudioSidPlayer.create(v, container) → {open(bytes, name, {path, subtune}?), stop(), current() → {bytes, name, subtune, info, lengthMs}|null, render(), keydown, dispose()}` (4).
  - Statics: `MAX_SECONDS = 900`, `DEFAULT_SECONDS = 180`.
- Plan 6 adds the toolbar actions `demos` and `send-arrange` (editor) and `pl-send-arrange` (Player) in `synth-studio-sid.js`.
- **Final bundle order:** `synth-studio-sid-files.js`, `synth-studio-sid-regs.js`, `synth-studio-sid-editor.js`, `synth-studio-sid-instruments.js`, `synth-studio-sid-player.js`, `synth-studio-sid.js`.

**Files** (`synth-studio-sid-files.js`, global `SynthStudioSidFiles`)
- `create({ctx, signal}) → Files`. It wraps `SynthStudioTrackerFiles.create({ctx, signal})`.

```
Files = {pickOpen({multiple, extensions, title?, filterLabel?}), pickSave({defaultName, extension, title?}),
 read(path, {maxBytes}?), write(path, bytes) → Promise<{path, version}>, upload({multiple, accept}), download(name, bytes, mime),
 pickFolder({title?}) → Promise<string|null>, list(path) → Promise<[{name, path, isDir}]>,
 onDrop(element, handler([{name, bytes}])) → off,
 drafts: {save(windowId, {bytes, name, settings}) → Promise<boolean>, load(windowId) → Promise<{bytes, name, settings, savedAt}|null>, clear(windowId) → Promise<void>} (IndexedDB is asynchronous; callers await both),
 recent: {list() → [{path, name, at}], add(path, name), clear()}}
```

- The first six methods delegate to the Tracker Files instance. Callers always pass `extensions`: `['sng']`, `['ins']`, or the Player list from `manifest.engines.sidplay.extensions`.
- `pickFolder` uses `ctx.openFileDialog({mode:'select-folder', initialPath:'Documents/Synth Studio', title})`. Plan 4 confirms the result shape against `file-dialog-runtime.js` line 199.
- `list` calls `ctx.api('/api/desktop/files?path=' + encodeURIComponent(path))` and maps the server's `FileEntry` list (`internal/desktop/types.go` 143-156: `{name, path, type, size, …}`) to `{name, path, isDir}`, where `isDir` is `type` equal to `directory` or `folder` (case-insensitive) or a truthy legacy `is_dir`, as `synth-studio-tracker-files.js` 215-216 does. There is no `is_dir` field in the server response.
- `onDrop` sets `data-sd-drop="1"` on the element while files hover.
- Drafts:
  - IndexedDB `aurago-synth-sid`, store `drafts`;
  - `DRAFT_MAX = 1048576` (`save` returns false above it);
  - keyed by `windowId`, or `'current'` when there is none.
- Recent files: localStorage `aurago:synth-studio:sid-recent`, 20 entries, paths only.
- Constants: `FOLDER`, `DB_NAME`, `STORE`, `DRAFT_MAX`, `RECENT_KEY`, `RECENT_MAX`, `READ_MAX = 1048576`.

**Reuse rule (binding)**
- Do not refactor the Tracker. SID code may call only these existing globals, and only from main-thread bundle code:
  - `SynthStudioTrackerFiles.create({ctx, signal})`, using only `pickOpen`, `pickSave`, `read`, `write`, `upload`, `download`;
  - `SynthStudioMIDI.create({onNoteOn, onNoteOff, onState})` with `connect`, `select`, `inputs`, `disconnect`, `dispose` (shared Synth Studio code, not a Tracker file);
  - `AuraLazyAssets.versionedURL`.
- Anything else (WASI shim, `versioned`, `createContext`, `wavToBuffer`, `audioBufferOfWav`, clip cache, keyboard maps, lists) is an adapted copy, with a header comment `// Adapted from <tracker file>`.
- Host, ABI, worklet and worker never touch Tracker globals.
- The only planned Tracker change is the plan 6 hand-off.

**`synth-studio.js` wiring** (plan 2b; line numbers as of 9fc9d2d36)
- Line 54: add `sid: 'shortcuts_sid'` to MODE_HINTS.
- Line 56: add `sid` to the `let` list.
- Line 191: add `onSid: active => { if (active) ensureSid(); sid?.activate?.(active); }`.
- Add `sid?.stop?.();` to:
  - the Strudel beforePlay (197);
  - the RB-338 beforePlay (208);
  - the Tracker beforePlay (220; missing from the spec);
  - arrangement play (869);
  - stop (887).
- After line 226: `ensureSid()` mirrors `ensureTracker()`:
  - `windowId: sessionKey()`, `ctx`, `sendToArrange`;
  - `beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } }`;
  - then `if (workspace.isSid?.()) ensureSid()?.activate?.(true, {restored:true});`.
- Line 1366: `MODE_KEYS['8'] = 'sid'`.
- Line 1383: the keyboard guard also checks `workspace.isSid?.()`.
- Line 1396: beforeunload also checks `sid?.isModified?.()`.
- After line 1402: `if (sid?.guardClose && !(await sid.guardClose())) return false;`.
- Line 1425: `sid?.dispose?.(); sdRelease?.(); sdRelease = null;`.
- Line 1430: the instance gets `sid: () => sid`.

**Arrange clips** (plan 6)
- Clip audio: `{kind:'sid', song: base64 .sid, subtune: 0..255, start, end, frames}`. `start` and `end` are ms (0 ≤ start < end ≤ 900000). Only PSID/RSID files can be sent.
- `synth-studio-model.js`:
  - add `sid: Object.freeze({bytes: 128*1024, label: '128 KiB', maxEnd: 900000})` to `AUDIO_CLIP_KINDS`;
  - add `'subtune'` to the allowed keys;
  - for `sid`: `subtune` is required as an integer 0..255 and `mode` must be absent;
  - for the other kinds: `subtune` must be absent and `mode` stays required;
  - the error text becomes "must be rb338, tracker or sid.";
  - the return value is `{kind, song, subtune, start, end, frames}` for sid.
- `synth-studio.js`:
  - `CLIP_KINDS.sid = {host: sdHost, track: 'SID', failed: 'sd_arr_failed', sent: 'sd_arr_sent', tooLarge: 'sd_arr_too_large', limit: 128*1024}` (no tempo);
  - add `sdRelease` to `retainClips`;
  - `sendToArrange` becomes kind-aware (sid audio has `subtune` and no `mode`);
  - `renderAudioClip` label: `'SID · ' + tr('sd_arr_subtune', {n: subtune+1}) + ' · ' + formatMs(end-start)`, with `sd_arr_rendering` and `sd_arr_edit`;
  - Edit clicks `[data-work-tab="sid"]`, then `ensureSid()?.openBytes(bytes, name, {view:'player', subtune})`.
- Payload: `{kind:'sid', song: Uint8Array, buffer: AudioBuffer, frames, subtune, start:0, end, name}`.
- Length:
  - the shipped length, a user Songlengths entry, or the duration field (Player);
  - `songLength` for the editor; 900000 (capped) falls back to `DEFAULT_SECONDS`.
- Editor flow: `exportSong` → `songLength` → `render(arrangeRequest(sid, subtune, 0, ms))`.

**Tracker Player hand-off** (plan 6)
- In `synth-studio-tracker-player.js` `open()`, after the size check (line 247):
  - if `window.SynthStudioSidAbi?.isSidBytes?.(bytes)`, then `if (await v.confirm(tr('sd_handoff_title'), tr('sd_handoff_text'))) v.root.dispatchEvent(new CustomEvent('aurago:synth-studio-open-sid', {bubbles:true, detail:{bytes, name, path}}))`;
  - then return without loading or showing an error.
- `synth-studio.js` listens on `root` with `{signal}`: it clicks `[data-work-tab="sid"]` and calls `ensureSid()?.openBytes(bytes, name, {view:'player', path})`.
- The test for this lives in the SID test file (a static check plus the event).

### h. DOM, CSS, i18n, browser test

**DOM**
- Workspace section: `section.ss-sd-workbench[data-sid-panel]`. Tab: `[data-work-tab="sid"]`.
- Panel root: `<div class="ss-sd" data-sd-ready data-sd-state="idle|loading|ready|playing|blocked|error" data-sd-view="editor|player" data-sd-peak="0|1">`.
  - `data-sd-peak` is 1 when the analyser peak was above 0.01 within 100 ms.
- Actions `[data-sd-action=…]`:
  - toolbar (2b): `new open save save-as upload download export-sid export-prg export-wav view-editor view-player`;
  - toolbar (6): `demos send-arrange`;
  - transport (2b): `play-song play-pattern play-cursor stop record octave-up octave-down undo redo follow midi`;
  - instruments (3): `ins-load ins-save`;
  - player (4): `pl-open pl-upload pl-folder pl-play pl-pause pl-stop pl-prev pl-next pl-loop pl-export pl-open-editor`;
  - player (6): `pl-send-arrange`.
- Transport (2b): `[data-sd-subtune]`, `[data-sd-pos="<voice>"]`, `[data-sd-tempo]`, `[data-sd-octave]`, `[data-sd-step]`, `[data-sd-clock]`, `[data-sd-model]`, `[data-sd-volume]`, `[data-sd-curinstr]`.
- Editor (2b):
  - `[data-sd-orders="<voice>"]` holding `[data-sd-order="<index>"][data-voice]`;
  - grid cells `[data-sd-cell][data-voice][data-row][data-field=note|instr|cmd|data]`;
  - voice headers `[data-sd-mute="<v>"]`, `[data-sd-solo="<v>"]`, `[data-sd-gate="<v>"]`.
- Shared (2b): `[data-sd-popover]` (closes on Esc), `[data-sd-dirty]`, `[data-sd-docstate]`, `[data-sd-viewhost=editor|player]`, `[data-sd-side]`, `[data-sd-drawer]`, `[data-sd-drawertabs]`, `[data-sd-tab-btn]`, `[data-sd-drawerbody]`, `[data-sd-tabpanel]`, `[data-sd-banner]`, `[data-sd-retry]`, `[data-sd-actions]`, `[data-sd-drop]`.
- Plan 3: `[data-sd-instr="<1..63>"]`, `[data-sd-ins-field=ad|sr|wave|pulse|filter|speed|vibDelay|gateTimer|firstWave|name]`, `[data-sd-adsr]`, `[data-sd-table="<0..3>"]` holding `[data-sd-trow="<index>"][data-side=left|right]`, `[data-sd-regs]`, `[data-sd-scope]`, `[data-sd-reg-sid]`.
- Plan 4:
  - `.ss-sd-player[data-sd-pl-state=idle|loading|playing|paused|ended|error][data-sd-peak]`;
  - `[data-sd-pl=subtune|model|clock|curve6581|range6581|curve8580|digiboost|seconds|search]`;
  - `[data-sd-pl-info=title|author|released|format|addresses|model|clock|sids|subtunes|duration|stil]`;
  - `[data-sd-pl-mute="<sid>:<voice>"]`, `[data-sd-pl-list=classics|demos|folder|recent]`, `[data-sd-hvsc-item="<path>"]`, `[data-sd-pl-regs]`.
- Plan 6: `[data-sd-demomenu]` holding `[data-sd-demo="<id>"]`; class `ss-sd-menu`.

**Storage**
- `aurago:synth-studio:sid-ui:1`: view, drawer, tab.
- `aurago:synth-studio:sid-editor:1`: octave, step, follow, highlight 4|16, volume, settings.
- `aurago:synth-studio:sid-player:1`: model, clock, curves, digiboost, loop, seconds, last folder.

**CSS**
- `ss-sd-*` only, never `cc-*`.
- One file. Plan 2b creates the section headers `/* ---- plan 2b: editor ---- */`, `/* ---- plan 3: instruments, tables, registers ---- */`, `/* ---- plan 4: player ---- */` and `/* ---- plan 6: menus ---- */`. Each plan edits only its own section.

**i18n** (all 16 languages, real translations, flat keys `"synthStudio.<key>"`)

| Keys | Plan |
|---|---|
| `mode_sid`, `shortcuts_sid`, `sd_*` (UI), `sd_close_confirm`, `sd_err_file`, `sd_err_engine`, `sd_err_format`, `sd_err_export`, `sd_err_too_large` | 2b |
| `sd_ins_*`, `sd_tbl_*`, `sd_reg_*`, `sd_cmd_0` … `sd_cmd_f` | 3 |
| `sd_pl_*` (including `sd_pl_needs_c64`) | 4 |
| `sd_arr_*`, `sd_demo_*`, `sd_handoff_title`, `sd_handoff_text` | 6 |

- Plan 2b changes "Alt+1–7" to "Alt+1–8" in `shortcuts_mix`, `shortcuts_perform` (keep its "1–7: chords"), `shortcuts_sound`, `shortcuts_strudel` and `shortcuts_tracker` (`Select-String -Path ui\lang\desktop\en.json -Pattern 'Alt\+1'`).
- Key parity is enforced by `scripts/test-synth-studio-registration.mjs`.

**Browser test** (`TestDesktopSynthStudioBrowser`, page deadline 300 s)
- One section, from `// ---- SID ----` to `// ---- SID end ----`, after line 723. Later plans insert before the end marker.
- Plan 2b:
  - open the tab and wait for `.ss-sd[data-sd-ready]`;
  - enter a note by keyboard;
  - check the model cell, and the engine through `live('editor').saveSong()` parsed by the model;
  - play the pattern and wait for `data-sd-peak="1"`.
- Plan 4: export the editor song to `.sid` at runtime, open it in the Player, play it, wait for the peak.
- Plan 6: load a demo, play it, Send to Arrange (a `sid` clip exists), and play a shipped HVSC tune.

### i. Vendor layout, manifests, content

```
ui/js/vendor/sid/
  sidplay.wasm, goat.wasm, goatexport.wasm, sources.zip, manifest.json, LICENSES.md, licenses/*.txt   (plan 1; vendor --check)
  roms/kernal-901227-03.bin, roms/basic-901226-01.bin, roms/NOTICE.txt            (plan 5; content --check)
  hvsc/<flat>.sid ×50, hvsc/index.json, hvsc/NOTICE.txt                           (plan 5; content --check)
ui/js/desktop/apps/sid-demos/<id>.sng, <id>.sid, demos.json                        (plan 5; demos --check)
```

**`tools/sid-wasm/sources.json`** (same shape as the Tracker's; the values come from the probe):
```
{"libsidplayfp": {"version":"3.1.2", "url":"https://github.com/libsidplayfp/libsidplayfp/releases/download/v3.1.2/libsidplayfp-3.1.2.tar.gz",
   "sha256":"6d16c20e523ac4d3e385531dafe247a830b59bcb4eb73a557f15cf4e7ae6da84", "dir":"libsidplayfp-3.1.2", "license":"GPL-2.0-or-later"},
 "libresidfp": {"version":"1.3.0", "url":"https://github.com/libsidplayfp/libresidfp/releases/download/v1.3.0/libresidfp-1.3.0.tar.gz",
   "sha256":"6de8880dcfc11b993107f71b538262f08ae07fd0e595297ce776f641b5435b38", "dir":"libresidfp-1.3.0", "license":"GPL-2.0-or-later"},
 "goattracker": {"version":"2.77", "url":"https://downloads.sourceforge.net/project/goattracker2/GoatTracker%202/2.77/GoatTracker_2.77.zip",
   "sha256":"96c2bd6a6ab3aca2f5bb18b1c764ac6ea69ac245cae14002a72cd87c554561ef", "dir":"", "license":"GPL-2.0-only; src/asm: Magnus Lind licence",
   "patches":"patches/goattracker-2.77.json"}}
```

**`manifest.json`** (written only by `build-sid-vendor.mjs`):
```
{"schema":1, "abi":1, "toolchain":{"emsdk":"7.0.1","exceptions":"legacy"|"exnref"},
 "sources": <tools/sid-wasm/sources.json verbatim>,
 "engines": {"sidplay": {"file":"sidplay.wasm","id":1,"version":"libsidplayfp 3.1.2, libresidfp 1.3.0","license":"GPL-2.0-or-later",
                         "imports":["module.name"],"exports":[...],"extensions":["sid","psid","rsid","mus","str","prg","p00"]},
             "goat":    {"file":"goat.wasm","id":2,"version":"GoatTracker 2.77, libresidfp 1.3.0","license":"GPL-2.0-only",
                         "imports":[...],"exports":[...],"extensions":["sng"]},
             "goatexport": {"file":"goatexport.wasm","id":3,"version":"GoatTracker 2.77 relocator","license":"GPL-2.0-only; src/asm: Magnus Lind licence (non-commercial, non-profit)",
                         "imports":[...],"exports":[...],"extensions":["sng"]}},
 "files": {"<path relative to ui/js/vendor/sid>": {"bytes":n,"sha256":"hex"}}}
```
- `--check` requires every listed file to match. It allows no unlisted file at the root or under `licenses/`. `roms/` and `hvsc/` belong to `build-sid-content.mjs --check`.
- `--check` fails with `Stale sources.zip` when an `aurago/` input differs from the tree. The inputs are the build script, `sd_abi.h` and the glue, `gen/`, patches, export lists, `sources.json`, `emsdk-version.txt` and `synth-studio-sid-abi.js`. **Any change to them needs a full vendor build.**
- `sources.zip` layout: `libsidplayfp/`, `libresidfp/`, `goattracker/`, `aurago/`, `README-SOURCES.txt`.
- Script modes: `--check`, `--rebuild-check`, `--verify-sources`, `--toolchain`, `--engine sidplay|goat|goatexport`.
- `--check` also asserts licence decision L1: `goat.wasm` and `sidplay.wasm` export no `sd_gt_export`, and `goatexport.wasm` exports exactly its set (section 3a).
- Environment: `AURAGO_SID_CACHE` (default `~/.cache/aurago-sid-wasm`; downloads in `dl/`, already filled by the probe) and `AURAGO_SID_JOBS`.

**`tools/sid-content/sources.json`** (plan 5; kept outside `tools/sid-wasm/` so it never makes `sources.zip` stale):
```
{"schema":1,
 "roms":{"repo":"https://github.com/VICE-Team/svn-mirror","commit":"ef0debabd190f1f29892fad624dfd16f55755950",
   "raw":"https://raw.githubusercontent.com/VICE-Team/svn-mirror/",
   "files":[{"path":"vice/data/C64/kernal-901227-03.bin","out":"kernal-901227-03.bin","bytes":8192,
             "sha256":"83c60d47047d7beab8e5b7bf6f67f80daa088b7a6a27de0d7e016f6484042721"},
            {"path":"vice/data/C64/basic","out":"basic-901226-01.bin","bytes":8192,
             "sha256":"89878cea0a268734696de11c4bae593eaaa506465d2029d619c0e0cbccdfa62d"}]},
 "hvsc":{"release":"#85","base":"https://www.hvsc.c64.org/download/C64Music",
   "documents":[{"path":"/DOCUMENTS/Songlengths.md5","sha256":"…"},{"path":"/DOCUMENTS/STIL.txt","sha256":"…"}],
   "tunes":[{"path":"/MUSICIANS/…/x.sid","sha256":"…"}]}}
```
The BASIC file in the mirror is `vice/data/C64/basic`, without an extension; a `.bin` URL returns a 404 body.

**`hvsc/index.json`:**
```
{"schema":1, "hvsc":"#85", "source":"https://www.hvsc.c64.org/download/C64Music", "documents":{"songlengths":"sha256","stil":"sha256"},
 "tunes":[{"id","file":"<hvscFileName>","path":"/MUSICIANS/…","title","author","released","format":"PSID"|"RSID","version",
           "subtunes","startSubtune" /*0-based*/,"sids","basic":bool,"lengths":[ms…],"md5","stil":string|null,"bytes","sha256"}]}
```
- The selection has at least two RSID tunes, one BASIC tune and one 2SID tune.
- No file is over 64 KiB.

**`sid-demos/demos.json`:**
```
[{"id","title","style","sng":"<id>.sng","sid":"<id>.sid","subtune":0,"lengthMs","settings":{…Settings},
  "lufs","truePeak","sha256Render","sha256Sid"}]
```
- The ids are `title-theme`, `demo-intro`, `chip-ballad`, `filter-groove`, `jingle`.
- Pipeline: specs in `scripts/sid-demos/<id>.mjs` build a Song through the model, then:
  1. `serialize` gives the `.sng`;
  2. `exportRequest` on a `goatexport` engine gives the `.sid` (`sha256Sid`);
  3. `songLengthRequest` gives `lengthMs`;
  4. `renderRequest` (sidplay, `ctl:[]`) gives `sha256Render`, `lufs` and `truePeak`.
- The gate is -16 LUFS ±1 with true peak ≤ -1 dBTP.
- The meter is an adapted copy from `scripts/build-tracker-demos.mjs`. Do not import Tracker scripts.
- The Player's "Open in Editor" appears only when the loaded file's SHA-256 equals a demo's `sha256Sid`. It then loads `demos/<sng>`.

## 4. Cross-plan conventions

**Where to work**
- Work in the main checkout `C:\Users\Andi\Documents\repo\AuraGo`, on `main`, with no worktree.
- Shells reset their directory, so prefix commands with `Set-Location C:\Users\Andi\Documents\repo\AuraGo;`.
- Scratch scripts go in `C:\disposable\sid-studio\`, never in the repository.

**Staging and commits (other sessions commit in this checkout)**
- **Each task ends in exactly one commit.**
- Use pathspec commits only:
  1. `git add <own paths>`;
  2. detect-changes;
  3. `git commit -m "<type>(sid): <summary>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <own paths>`.
- Never `git add -A`, `git add .` or `git commit -a`. Never commit, restore or stash another session's changes.
- Types: `build`, `feat`, `test`, `docs`, `fix`.
- `*.bin` is ignored globally; plan 1 re-includes `ui/js/vendor/sid/**/*.bin`. New files under `docs/` and new `AGENTS.md` files need `git add -f`.

**Shared-file protocol**
- Files touched by more than one plan, or by other sessions:
  - `scripts/test-synth-studio-sid.mjs`;
  - `ui/css/desktop-app-synth-studio-sid.css`;
  - `synth-studio-sid.js`;
  - `ui/js/desktop/bundles/synth-studio-sid.bundle.js`;
  - the 16 `ui/lang/desktop/*.json`;
  - `ui/desktop_synth_studio_browser_test.go`;
  - `licences/THIRD_PARTY_NOTICES.md`;
  - `synth-studio.js`;
  - `.gitattributes`, `package.json`.
- Edit such a file only while it is clean: `git diff --quiet -- <file>` exits 0.
- Commit it in one chained command: `git diff -- <file> && git commit … -- <file> <other own paths>`.
- If a shared file stays dirty from someone else, do not edit it. Finish the other steps and report to the controller. At the time of writing, all 16 lang files carry another session's uncommitted changes.
- Bundle:
  - run `npm run build:ui`;
  - commit only `synth-studio-sid.bundle.js` (plan 6 also `synth-studio-tracker.bundle.js`), and only while no other agent has uncommitted `synth-studio-sid*` files;
  - leave other bundles that the build rewrote unstaged;
  - if `npm run check:ui` fails only on a bundle that is not SID, note it and continue.
- i18n insertion uses a scratch Node script. It inserts each key after the last existing `synthStudio.` key, in all 16 files in one pass, with real translations.

**GitNexus** (absolute path)
- Before editing an existing function: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "<symbol>" --direction upstream --repo .`.
  - Report callers and risk, and warn on HIGH or CRITICAL.
  - `UNKNOWN` is unresolved: confirm with a text search.
- After `git add`, before every commit: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`. A result with `partial` or `truncated` is not clean; re-run it.
- Write both as explicit steps in every task that edits existing symbols.

**Tests (lean: essential tests only, no stress, property or mutation suites)**
- `scripts/test-synth-studio-sid.mjs`:
  - loads modules with `new Function` (`loadUmd`);
  - has one async section per plan, `p1Engines`, `p2aRuntime`, `p2bWiring`, `p3Instruments`, `p4Player`, `p5Content`, `p6Arrange`, each called from `main()`;
  - must keep ending with `console.log('synth-studio-sid: all checks passed')`;
  - run it with `npm run test:synth-studio`.
- Fixtures:
  - songs are hand-built in the test, plus the demo `.sng` files after plan 5;
  - GTS2/GTS4 inputs are synthesised, with the engine oracle;
  - files from the cached GoatTracker zip (`examples/`) are optional extras that are skipped when the cache is missing.
- **The browser test runs only from the controller, never from subagents:** `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`.
- Every Go command sets `GOCACHE=D:\dev-cache\go-build` and `GOTMPDIR=D:\tmp\go-build`. Group runs as `-run '(?i)(a|b)'` and count the PASS lines.
- Guards that must stay green:
  - `TestShippedWebAssetsLoadNothingExternal`;
  - the desktop i18n key tests;
  - the docs tests in `internal/audit/desktop_features_docs_test.go`, by exact name;
  - `go vet ./ui`;
  - the assetpack test.

**Code rules**
- No external runtime assets: fonts, libraries, analytics and HVSC are never fetched at runtime. Build-time downloads need a pinned URL and SHA-256.
- The Write tool decodes `\u` escapes, so never write `\u` escapes in JS or Go source. In JS use `String.fromCodePoint(...)`; in Go string literals use `\x5c` for a backslash.
- Static tests that read text normalise line endings with `.replace(/\r\n/g, '\n')` (`core.autocrlf=true`).
- Licence headers:
  - SID JS, scripts, `sd_abi.h`, `sd_common.c`: `SPDX-License-Identifier: MIT`;
  - `sidplay_glue.cpp`, `sd_vfs.*`, `sd_residfp.*`, `gen/siddefs-fp.h`: `GPL-2.0-or-later`;
  - `goat_glue.c`, `goatexport_glue.c`, `goat_stubs.c`: `GPL-2.0-only`.
- Keep each JS file under about 800 lines.
- Only `scripts/build-sid-vendor.mjs` calls emcc. It runs `emcc.py` through the emsdk Python with `EM_CONFIG` set, and refuses any version other than `emsdk-version.txt`. Build caches never live in the repository.
- Workflow: a maker agent implements each task; there is one combined reader review per plan; the controller runs the browser test and asks the user for every open user decision (a no-go verdict). L1 is already decided (section 1).
