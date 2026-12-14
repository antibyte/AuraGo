# Synth Studio Tracker — Plan 0: Overview and shared contracts

> **For agentic workers:** This plan has no tasks. It is the binding reference for plans 1-6 (`plans/2026-12-04-synth-studio-tracker-plan-1-engines.md` … `-plan-6-content-arrange.md`). Read sections 3 and 4 before you execute any task in those plans. Do not rename or reinterpret any name defined here. A plan may add new names as long as they do not clash.

**Goal:** Add a 7th Synth Studio mode, "Tracker" (Alt+7). It contains a ProTracker MOD editor and a multi-format module player, both driven by WebAssembly engines running in an AudioWorklet. The work ships in six slices.

**Architecture:**
- Up to three standalone wasm engines export one raw C ABI (`tk_*`) with no emscripten JavaScript:
  - libopenmpt plus the AuraGo edit glue;
  - the HivelyTracker replayer;
  - UADE, added in plan 5.
- One JS ABI module binds that ABI in every realm: main thread, AudioWorkletGlobalScope, classic Worker, and Node.
- In the editor, a JS MOD model is the source of truth. It mirrors every edit into the live worklet engine through typed sync messages.
- A classic Worker renders offline and deterministically, for WAV export and Arrange clips.

**Tech Stack:** emsdk 7.0.1 (clang, wasm-ld, wasm exception handling), libopenmpt 0.8.10, HivelyTracker replayer (commit f393ca7), UADE 3.05 (plan 5), vanilla-JS UMD modules, AudioWorklet, Web Workers, IndexedDB, Node test scripts, Go/rod browser test.

---

## 1. Slice map

| Plan | File (`plans/2026-12-04-synth-studio-tracker-…`) | Depends on | Deliverables | Verification |
|---|---|---|---|---|
| 1 | `plan-1-engines.md` | — | <ul><li>emsdk at `C:\dev\emsdk`</li><li>`tools/tracker-wasm/`</li><li>`scripts/build-tracker-vendor.mjs`</li><li>`openmpt.wasm` (libopenmpt plus edit glue and jam module)</li><li>`hvl.wasm`</li><li>JS ABI module</li><li>Node engine tests</li><li>vendor manifest and licences</li><li>`THIRD_PARTY_NOTICES` entry</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/build-tracker-vendor.mjs --check`</li><li>`node scripts/build-tracker-vendor.mjs --rebuild-check`</li><li>`npm run check:ui`</li></ul> |
| 2 | Two files, run in order: `plan-2a-editor-runtime.md` (model, host, worklet, worker, files modules and their Node tests) and `plan-2b-editor-ui.md` (everything else in this row) | 1 | <ul><li>model, host, worklet, worker, files, editor and panel modules</li><li>mode tab and Alt+7 wiring, plus the mutual-exclusion hooks</li><li>order list, pattern grid, sample list and inspector</li><li>effect reference tab, keyboard and MIDI entry, jam, undo/redo</li><li>open, save, save-as, upload, download and drag-and-drop</li><li>WAV export and draft autosave</li><li>base CSS and `tk_*` i18n</li><li>browser-test Tracker section</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/test-synth-studio-registration.mjs`</li><li>`npm run build:ui`</li><li>`npm run check:ui`</li><li>browser test</li></ul> |
| 3 | `plan-3-samples.md` | 2 | <ul><li>sample editor tab</li><li>WAV, IFF 8SVX and RAW import; WAV and 8SVX export</li><li>record instrument</li><li>`scripts/build-tracker-samples.mjs` (pure-JS LHA lh5/lh6 decoder and 8SVX parser)</li><li>ST-01..ST-10 pack</li><li>sample browser tab</li><li>`THIRD_PARTY_NOTICES` entry for the ST disks</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/build-tracker-samples.mjs --check`</li><li>`npm run check:ui`</li></ul> |
| 4 | `plan-4-player.md` | 2 | <ul><li>player view and `detectEngines`</li><li>info panel and subsongs</li><li>read-only pattern view, per-channel VU and oscilloscope</li><li>filter and stereo settings, loop</li><li>WAV export of a subsong</li><li>Open in Editor and recent files</li><li>browser-test extension</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`npm run check:ui`</li><li>browser test</li></ul> |
| 5 | `plan-5-uade.md` | 4 | <ul><li>Task 1 is a go/no-go spike.</li><li>On "go":<ul><li>`uade.wasm`, `uade-players.bin` and `sources.zip`</li><li>companion files</li><li>`--verify-sources`</li><li>UADE notices</li><li>Node UADE smoke</li></ul></li></ul> | <ul><li>`node scripts/build-tracker-vendor.mjs --check`</li><li>`node scripts/build-tracker-vendor.mjs --verify-sources`</li><li>`npm run test:synth-studio`</li><li>browser test</li></ul> |
| 6 | `plan-6-content-arrange.md` | 2, 3 (5 optional) | <ul><li>five demo modules and `demos.json`</li><li>Demos menu</li><li>Send to Arrange (`clip.audio.kind:'tracker'`)</li><li>kind-aware clip code in `synth-studio.js` and the model</li><li>documentation and manuals</li><li>AGENTS.md entries</li><li>final browser-test extension</li><li>acceptance</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/build-tracker-demos.mjs --check`</li><li>`npm run check:ui`</li><li>browser test</li><li>the desktop docs tests in `internal/audit/desktop_features_docs_test.go`, run by exact name (plan 6)</li></ul> |

Plans run in the order 1 → 2 → 3 → 4 → 5 → 6, all in one worktree. Plans 3 and 4 do not depend on each other's code. If the plan 5 spike says no-go, plans 1-4 and 6 ship without UADE and the user decides what happens next.

## 2. File structure

### 2.1 New files

| Path | Responsibility | Created by | Later modified by |
|---|---|---|---|
| `tools/tracker-wasm/README.md` | Toolchain and build-command notes | 1 | 5 |
| `tools/tracker-wasm/emsdk-version.txt` | Pinned emsdk version (`7.0.1`) | 1 | — |
| `tools/tracker-wasm/sources.json` | Pinned upstream sources (URL or commit plus SHA-256) | 1 | 5 (adds `uade` and `bencodetools`) |
| `tools/tracker-wasm/patches/libopenmpt-0.8.10.json` | Find/replace patch for the libopenmpt export macro | 1 | — |
| `tools/tracker-wasm/glue/tk_abi.h` | The C ABI (contract a) | 1 | — (frozen at ABI 1) |
| `tools/tracker-wasm/glue/openmpt_glue.hpp` | Shared declarations: `tk_module`, `tk_engine`, `layout` | 1 | — |
| `tools/tracker-wasm/glue/openmpt_glue.cpp` | Common ABI over libopenmpt, pattern reads, probe | 1 | — |
| `tools/tracker-wasm/glue/openmpt_edit.cpp` | ProTracker edit glue and jam module | 1 | — |
| `tools/tracker-wasm/glue/hvl_glue.c` | HivelyTracker ABI glue | 1 | — |
| `tools/tracker-wasm/exports-common.txt`, `exports-openmpt.txt` | Exported names per engine | 1 | — |
| `tools/tracker-wasm/exports-uade.txt`, `glue/uade_*.c`, `patches/uade-3.05.json` | UADE glue, exports and patches | 5 | — |
| `scripts/build-tracker-vendor.mjs` | Download, verify, patch, build, check and manifest | 1 | 5 (adds the `uade` engine, `uade-players.bin`, `sources.zip`, `--verify-sources`) |
| `scripts/test-synth-studio-tracker.mjs` | All tracker Node tests, one async section per area | 1 | 2, 3, 4, 5, 6 (add sections) |
| `ui/js/desktop/apps/synth-studio-tracker-abi.js` | JS ABI module (contract b) | 1 | 5 (only if UADE needs new imports) |
| `ui/js/vendor/tracker/openmpt.wasm`, `hvl.wasm` | Engines | 1 | — |
| `ui/js/vendor/tracker/manifest.json`, `LICENSES.md`, `licenses/*.txt` | Vendor records (contract i) | 1 | 5 |
| `ui/js/desktop/apps/synth-studio-tracker-model.js` | MOD parse, serialize and validate; edit ops; undo (contract e) | 2 | 3 (only if a sample op needs fields; the shape is fixed) |
| `ui/js/desktop/apps/synth-studio-tracker-host.js` | Assets, AudioContext, LiveEngine, renderer, clip cache (contract f) | 2 | 4 (`detectEngines`), 5 (uade), 6 (`clips`) |
| `ui/js/desktop/apps/synth-studio-tracker-worklet.js` | AudioWorkletProcessor `aurago-tracker` (contract c) | 2 | 5 (only if needed for uade `files`) |
| `ui/js/desktop/apps/synth-studio-tracker-worker.js` | Classic render Worker (contract d) | 2 | 5 (`discover`) |
| `ui/js/desktop/apps/synth-studio-tracker-files.js` | Desktop file API, upload, download, drafts, recent files | 2 | 5 (`siblings` usage) |
| `ui/js/desktop/apps/synth-studio-tracker-editor.js` | Pattern grid, orders, sample list and inspector, keyboard, effect-reference tab | 2 | 3 (only hooks it needs) |
| `ui/js/desktop/apps/synth-studio-tracker.js` | Panel, view switch, toolbar, drawer, wiring (contract g) | 2 | 3, 4, 6 |
| `ui/css/desktop-app-synth-studio-tracker.css` | All `ss-tk-*` styles, one section per plan | 2 | 3, 4, 5, 6 |
| `ui/js/desktop/bundles/synth-studio-tracker.bundle.js` | Generated bundle: files, editor, samples, player, panel | 2 (`npm run build:ui`) | 3, 4, 6 (regenerated) |
| `ui/js/desktop/apps/synth-studio-tracker-samples.js` | Sample editor tab, import/export, record instrument, sample browser tab | 3 | — |
| `scripts/build-tracker-samples.mjs` | ST disk download, LHA decode, 8SVX parse, `--check` | 3 | — |
| `ui/js/vendor/tracker/st/index.json`, `st/st-01.bin` … `st-10.bin` | Sample pack (contract i) | 3 | — |
| `ui/js/desktop/apps/synth-studio-tracker-player.js` | Player view | 4 | 5 |
| `ui/js/vendor/tracker/uade.wasm`, `uade-players.bin`, `sources.zip` | UADE engine, eagleplayer bundle, GPL corresponding source | 5 | — |
| `scripts/build-tracker-demos.mjs` | Builds the demo MODs from specs and checks the loudness gate | 6 | — |
| `scripts/tracker-demos/*.mjs` | Five demo song specs | 6 | — |
| `ui/js/desktop/apps/tracker-demos/*.mod`, `demos.json` | Demo modules (contract i) | 6 | — |

### 2.2 Modified existing files

| Path | Change | Plan |
|---|---|---|
| `.gitattributes` | Tracker rules after line 66 (LF for `tools/tracker-wasm/**`; binary for wasm, bin, zip, st bin and demo mod) | 1 |
| `.gitignore` | Re-include `ui/js/vendor/tracker/**/*.bin` after line 119 (`*.bin` is ignored globally) | 1 |
| `package.json` | Append `&& node scripts/test-synth-studio-tracker.mjs` to `test:synth-studio` (line 16) | 1 |
| `licences/THIRD_PARTY_NOTICES.md` | Tracker-engines section before `## Browser Linux (unkernel)`. Plan 3 adds ST disks. Plan 5 adds UADE. | 1, 3, 5 |
| `ui/js/desktop/apps/synth-studio-workspace.js` | MODES and MODE_NAME get `tracker`; a `[data-tracker-panel]` section; `onTracker`; `isTracker()`; `workspace.tracker` | 2 |
| `ui/js/desktop/apps/synth-studio.js` | Plan 2: MODE_KEYS `'7'`, MODE_HINTS, keyboard guard, `ensureTracker`, all beforePlay/play/stop hooks, beforeunload/dispose, instance `tracker()`. Plan 6: kind-aware clips, `sendToArrange`, `renderAudioClip`, export. | 2, 6 |
| `ui/css/desktop-app-synth-studio-modern.css` | `data-mode=tracker` transport-hiding rules (lines 398-402) | 2 |
| `ui/js/desktop/core/module-loader.js` | Synth Studio style and script list (lines 465-468): tracker CSS, abi, model, host, bundle | 2 |
| `scripts/build-ui-bundles.js` | `synth-studio-tracker.bundle.js` definition (lines 144-150). Plans 3 and 4 append their files. | 2, 3, 4 |
| `scripts/test-synth-studio-registration.mjs` | Tracker asset paths (lines 29-45) | 2 |
| `ui/testdata/synth-studio-fixture.js` | Only if the tracker needs fixture endpoints (binary file reads) | 2 |
| `ui/desktop_synth_studio_browser_test.go` | Tracker CSS link and scripts (lines 22-23). One Tracker section after the RB-338 section. | 2, 4, 6 |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | `synthStudio.*` tracker keys (section 3h) | 2, 3, 4, 5, 6 |
| `ui/js/desktop/apps/synth-studio-model.js` | Per-kind audio-clip validation (lines 303-322) | 6 |
| `scripts/test-synth-studio-audio-clips.mjs` | Validation cases for kind `tracker` | 6 |
| `documentation/synth-studio.md`, `documentation/manuals/en/36-synth-studio.md`, `documentation/manuals/de/36-synth-studio.md` | Mode lists (Alt+1..7) and the Tracker chapter text | 6 |
| `ui/js/desktop/apps/AGENTS.md`, `scripts/AGENTS.md` (existing, tracked) | One short Tracker entry each | 6 |

## 3. Shared contracts

### a. Engine C ABI (`tools/tracker-wasm/glue/tk_abi.h`, ABI version 1)

The header text is reproduced verbatim in plan 1, Task 4. Every engine exports the "common" set. `openmpt.wasm` adds the "openmpt" set and `uade.wasm` adds the "uade" set. Pointers and handles are wasm32 `i32`, which arrive in JS as numbers.

```c
#define TK_ABI_VERSION 1
#define TK_ENGINE_OPENMPT 1
#define TK_ENGINE_HVL 2
#define TK_ENGINE_UADE 3
#define TK_MAX_FRAMES 4096
#define TK_MAX_VU_CHANNELS 64
#define TK_IO_BYTES 1048576
#define TK_MIN_RATE 8000
#define TK_MAX_RATE 192000
#define TK_OK 0
#define TK_E_ARG (-1)
#define TK_E_NOMEM (-2)
#define TK_E_FORMAT (-3)
#define TK_E_STATE (-4)
#define TK_E_RANGE (-5)
#define TK_E_UNSUPPORTED (-6)
#define TK_E_NOT_EDITABLE (-7)
#define TK_E_INTERNAL (-8)
#define TK_LOAD_EDITOR 1
#define TK_STR_TITLE 1
#define TK_STR_TYPE 2
#define TK_STR_TYPE_LONG 3
#define TK_STR_TRACKER 4
#define TK_STR_ARTIST 5
#define TK_STR_MESSAGE 6
#define TK_STR_SAMPLE_NAMES 7
#define TK_STR_INSTRUMENT_NAMES 8
#define TK_STR_SUBSONG_NAMES 9
#define TK_STR_EXTENSIONS 10
#define TK_STR_WARNINGS 11
#define TK_STR_MISSING_FILES 12
#define TK_CTL_LOOP 1
#define TK_CTL_AMIGA_FILTER 2
#define TK_CTL_STEREO_SEPARATION 3
#define TK_CTL_MAX_SECONDS 4
#define TK_CTL_GAIN_MB 5
#define TK_CTL_INVALID (-2147483647 - 1)
typedef struct tk_engine tk_engine;
/* common */
int32_t tk_abi_version(void);
int32_t tk_engine_id(void);
void *tk_alloc(int32_t size);
void tk_free(void *p);
uint8_t *tk_io_ptr(void);
tk_engine *tk_create(int32_t rate);
void tk_destroy(tk_engine *h);
int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags);
int32_t tk_render(tk_engine *h, int32_t frames);
float *tk_out_ptr(tk_engine *h);
float *tk_vu_ptr(tk_engine *h);
int32_t tk_set_playing(tk_engine *h, int32_t playing);
int32_t tk_is_ended(tk_engine *h);
int32_t tk_get_order(tk_engine *h);
int32_t tk_get_row(tk_engine *h);
int32_t tk_get_pattern(tk_engine *h);
int32_t tk_get_speed(tk_engine *h);
double tk_get_tempo(tk_engine *h);
int32_t tk_get_num_channels(tk_engine *h);
double tk_get_position_seconds(tk_engine *h);
double tk_get_duration_seconds(tk_engine *h);
int32_t tk_get_num_subsongs(tk_engine *h);
int32_t tk_select_subsong(tk_engine *h, int32_t subsong);
int32_t tk_get_subsong(tk_engine *h);
int32_t tk_seek_seconds(tk_engine *h, double seconds);
int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row);
int32_t tk_get_string(tk_engine *h, int32_t key);
int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value);
int32_t tk_get_ctl(tk_engine *h, int32_t ctl);
int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute);
/* openmpt */
int32_t tk_probe(const uint8_t *data, int32_t len);
int32_t tk_get_num_orders(tk_engine *h);
int32_t tk_get_order_pattern(tk_engine *h, int32_t order);
int32_t tk_get_num_patterns(tk_engine *h);
int32_t tk_get_pattern_rows(tk_engine *h, int32_t pattern);
int32_t tk_format_pattern(tk_engine *h, int32_t pattern);
int32_t tk_mod_set_cell(tk_engine *h, int32_t pattern, int32_t row, int32_t channel, uint32_t word);
int32_t tk_mod_set_orders(tk_engine *h, const uint8_t *table, int32_t length, int32_t restart);
int32_t tk_mod_set_sample(tk_engine *h, int32_t slot, const int8_t *pcm, int32_t len, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune, const uint8_t *name, int32_t name_len);
int32_t tk_mod_set_sample_props(tk_engine *h, int32_t slot, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune);
int32_t tk_mod_set_initial_tempo(tk_engine *h, int32_t speed, int32_t bpm);
int32_t tk_mod_play_pattern(tk_engine *h, int32_t pattern, int32_t row);
int32_t tk_mod_play_note(tk_engine *h, int32_t sample, int32_t note, float volume);
int32_t tk_mod_stop_note(tk_engine *h, int32_t voice);
/* uade (plan 5) */
int32_t tk_set_filename(tk_engine *h, const uint8_t *name, int32_t len);
int32_t tk_add_file(tk_engine *h, const uint8_t *name, int32_t name_len, const uint8_t *data, int32_t len);
int32_t tk_clear_files(tk_engine *h);
```

**General rules**
- A negative `int32_t` return value is an error code. The one exception is `tk_get_ctl`, where `TK_CTL_INVALID` means unknown or unsupported.
- `double` getters return the error code as a negative double. `tk_get_duration_seconds` returns `-1.0` when the duration is unknown, and `TK_E_STATE` (`-4.0`) when nothing is loaded.
- Without a handle, functions return `TK_E_ARG`. With nothing loaded, getters return `TK_E_STATE`.

**Instance lifecycle**
- `tk_create(rate)` returns `NULL` outside `TK_MIN_RATE..TK_MAX_RATE`. Control defaults: LOOP=1, AMIGA_FILTER=1, STEREO_SEPARATION=100, MAX_SECONDS=900, GAIN_MB=0.
- `tk_load` copies the input. Afterwards: playing=0, ended=0, position at the start of subsong 0, channel mutes cleared, jam voices gone. Control values are kept.
- Load flags: `0` is a player load. `TK_LOAD_EDITOR` is the openmpt editor load described below. Any other bit returns `TK_E_ARG`. HVL and UADE return `TK_E_NOT_EDITABLE` for `TK_LOAD_EDITOR`.
- A load fails with `TK_E_FORMAT` for unreadable data, or `TK_E_NOT_EDITABLE` for an editor load of an unsuitable module. Either way the handle is left empty.

**Rendering**
- `tk_render(h, n)` accepts `n` from 0 to 4096. It always writes `n` interleaved stereo float frames to `tk_out_ptr(h)`: song plus jam, zero-filled where nothing plays.
- It returns the number of song frames produced. A value below `n` means the song ended: either LOOP=0 and the end was reached, or LOOP=0 and MAX_SECONDS ran out. On end, ended=1 and playing=0.
- MAX_SECONDS applies only when LOOP=0.
- `tk_render` refreshes `tk_vu_ptr(h)`: 64×2 floats (L, R per channel), all zero when not playing.

**Transport and position**
- `tk_set_playing(h, 1)` on an ended song returns `TK_E_STATE`. These calls clear ended:
  - `tk_select_subsong`;
  - `tk_set_position`;
  - `tk_seek_seconds`;
  - `tk_mod_play_pattern` (when ended, it rewinds to order 0, row 0 first).
- `tk_select_subsong(n)`:
  - range: openmpt `-1..subsongs-1` (`-1` means all subsongs in sequence); HVL `0..subsongs-1`;
  - restarts the subsong and clears the openmpt pattern loop.
- `tk_seek_seconds` and `tk_set_position` return `TK_E_UNSUPPORTED` on HVL and UADE.
- `tk_get_pattern` returns `-1` on engines without patterns.
- `tk_get_tempo` returns BPM as a double. HVL reports `125 × SpeedMultiplier`.
- Duration, subsong count and the order list reflect the last load. They go stale after edits.

**Strings**
- `tk_get_string(h, key)` writes UTF-8 to the global `tk_io_ptr()` buffer (at most `TK_IO_BYTES`) and returns the byte length.
- List keys (sample, instrument, subsong names, missing files) are separated by `'\n'`.
- `TK_STR_EXTENSIONS` is separated by `';'` and also works with `h == NULL`.

**Controls**
- `tk_set_ctl` returns `TK_E_RANGE` for out-of-range values and applies the change immediately. Ranges:

  | Control | Range |
  |---|---|
  | LOOP | 0 or 1 |
  | AMIGA_FILTER | 0 off, 1 auto, 2 A500, 3 A1200, 4 unfiltered |
  | STEREO_SEPARATION | 0..200 % |
  | MAX_SECONDS | 1..86400 |
  | GAIN_MB | -2000..1000 |

- HVL returns `TK_E_UNSUPPORTED` for AMIGA_FILTER. UADE maps 0/4 to filter off, 1/2 to A500 and 3 to A1200.

**Pattern reads (openmpt)**
- `tk_probe(data, len)` returns 1, 0 or -1, the libopenmpt `probe_file_header` result with `probe_file_header_flags_default2` and filesize = len.
- `tk_get_order_pattern` returns 65534 or 65535 for skip and stop markers.
- `tk_format_pattern(h, p)` writes rows separated by `'\n'`. Within a row, channels are separated by `'|'`; each cell is `format_pattern_row_channel(p, r, c, 0, true)`.

**Editor load (openmpt, `TK_LOAD_EDITOR`)**
- Accepted layouts (anything else returns `TK_E_NOT_EDITABLE`):

  | Source | Channels | Sample headers | Orders at | Patterns at |
  |---|---|---|---|---|
  | type `mod`, tag `M.K.` or `M!K!` | 4 | 31 | 952 | 1084 |
  | type `mod`, tag `6CHN` | 6 | 31 | 952 | 1084 |
  | type `mod`, tag `8CHN` | 8 | 31 | 952 | 1084 |
  | type `stk`, file at least 600 bytes | 4 | 15 | 472 | 600 |

- Every pattern up to the highest order byte is re-decoded from the raw bytes with plain ProTracker semantics, so libopenmpt's load heuristics do not apply.
- Playback flags are normalised:
  - always: `kMODVBlankTiming` off;
  - 4 channels with 31 samples: PT mode, Amiga limits, Amiga resampler, sample swap, one-shot loops, panning commands ignored.
- A second internal "jam" module loops an empty pattern so that note previews work without the song playing.
- Edit calls on a player load return `TK_E_STATE`.

**Edit operations (openmpt)**
- Cell word, as in the file: `word = b0<<24 | b1<<16 | b2<<8 | b3`.
  - period = `((b0 & 0x0F) << 8) | b1`
  - sample = `(b0 & 0xF0) | (b2 >> 4)`
  - effect = `b2 & 0x0F`
  - param = `b3`
- `tk_mod_set_cell(h, p, r, c, word)` writes one cell. It returns `TK_E_RANGE` for a bad pattern, row or channel.
- `tk_mod_set_orders(h, table128, length, restart)`:
  - length is 1..128 and restart is a raw byte 0..255;
  - it returns `TK_E_RANGE` if an entry below `length` names a missing pattern;
  - the effective restart is `restart < length && !(restart == 0x78 && channels == 4) ? restart : 0`;
  - if the current order is at or beyond `length`, it rewinds to 0/0.
- `tk_mod_set_sample(h, slot 1..samples, pcm, len, loop_start, loop_length, volume, finetune, name, name_len)`:
  - `len` is even and ≤ 131070, or 0 for an empty slot;
  - `loop_start` and `loop_length` are even byte counts, and `loop_length` ≤ 2 means no loop;
  - volume is 0..64, finetune -8..7, name up to 22 Latin-1 bytes;
  - voices playing the old data are stopped first, and the change applies to both the song and jam modules.
- `tk_mod_set_sample_props` changes only the loop, volume and finetune.
- `tk_mod_set_initial_tempo(h, speed 1..31, bpm 32..255)` sets the default speed and tempo, and the current ones too, without rewinding.
- `tk_mod_play_pattern(h, p, row)`: p ≥ 0 loops pattern p starting at `row`; p < 0 turns the pattern loop off. It does not change `playing`.
- `tk_mod_play_note(h, sample 1..samples, ptNote 1..36, volume 0..1)` returns the jam voice index (≥ channels). ptNote 1 is ProTracker C-1 (period 856); the engine plays libopenmpt note `47 + ptNote` + NOTE_MIN. The jam keeps rendering for 10 s after the last note-on.
- `tk_mod_stop_note(h, voice)` cuts a jam voice.

**UADE (plan 5)**
- `tk_set_filename` must be called before `tk_load` (UADE detects formats by name).
- `tk_add_file` registers a companion file and copies its bytes. The eagleplayer bundle is added once, as `uade-players.bin`, right after `tk_create`.
- `tk_clear_files` drops all companions except `uade-players.bin`.
- When the loader asks for a file that is not registered, it is told "not found" and the name is listed under `TK_STR_MISSING_FILES`.

### b. JS ABI module (`ui/js/desktop/apps/synth-studio-tracker-abi.js`, global `SynthStudioTrackerAbi`, MIT)

The module is UMD (`module.exports` in Node, `root.SynthStudioTrackerAbi` elsewhere). It has no DOM and no fetch, and it works in the AudioWorkletGlobalScope, which may lack `TextEncoder`/`TextDecoder`.

**Constants**

| Name | Value |
|---|---|
| `ABI_VERSION` | `1` |
| `ENGINE` | `{openmpt:1, hvl:2, uade:3}` |
| `ENGINE_NAME` | `{1:'openmpt', 2:'hvl', 3:'uade'}` |
| `ERR` | `{ARG:-1, NOMEM:-2, FORMAT:-3, STATE:-4, RANGE:-5, UNSUPPORTED:-6, NOT_EDITABLE:-7, INTERNAL:-8, ABI:-100, NO_EXPORT:-101, EXIT:-102}` |
| `LOAD` | `{PLAYER:0, EDITOR:1}` |
| `STR` | `{TITLE:1 … MISSING_FILES:12}` (same numbers as contract a) |
| `CTL` | `{LOOP:1, AMIGA_FILTER:2, STEREO_SEPARATION:3, MAX_SECONDS:4, GAIN_MB:5}` |
| `CTL_INVALID` | `-2147483648` |
| `MAX_FRAMES` | `4096` |
| `MAX_VU_CHANNELS` | `64` |
| `FIXED_TIME_MS` | `946684800000` |
| `KNOWN_IMPORTS` | `{wasi_snapshot_preview1: string[], env: string[]}`: every import an engine may have |

**Classes and functions**
- `class TkError extends Error {code, op}`.
- `utf8 = {encode(str) → Uint8Array, decode(bytes) → string, encodeFallback, decodeFallback}`.
- `wasiImports(getMemory, {log}?)` returns `{wasi_snapshot_preview1, env}`:
  - fixed clock;
  - deterministic xorshift32 `random_get` with seed `0x9e3779b9` per call to `wasiImports`;
  - `fd_write` forwards text on fd 1 and 2 to `log` when it is given;
  - `proc_exit` throws `TkError(ERR.EXIT)`.
- `async instantiate(source, {log}?)` returns an Engine. `source` is a `WebAssembly.Module`, ArrayBuffer or Uint8Array.
- `instantiateSync(source, {log}?)` returns an Engine. It is used in the worklet.
- Both run `_initialize` (or `__wasm_call_ctors`) and check `tk_abi_version() === 1`; on mismatch they throw `TkError(ERR.ABI)`.
- `bind(exports)` returns an Engine.
- `readInfo(engine, h)` returns a TrackerInfo.
- `isHvlBytes(bytes)` is true for `"THX"` + byte < 3, or `"HVL"` + byte ≤ 1.

**Engine methods** (h is the numeric handle)
- Negative codes throw `TkError(code, op)`. Calling an export the engine lacks throws `TkError(ERR.NO_EXPORT)`.
- Properties: `exports`, `id`, `name`.
- Methods:
  - `has(exportName)`
  - `create(rate) → h`, `destroy(h)`
  - `load(h, bytes, flags=0)`
  - `render(h, n) → {frames, data: Float32Array}` — `data` is a view of n×2 floats into wasm memory, valid only until the next engine call
  - `setPlaying(h, bool)`, `isEnded(h) → bool`
  - `state(h) → {order, row, pattern, speed, tempo, seconds, subsong, ended}`
  - `channels(h)`, `duration(h)` (-1 if unknown), `subsongs(h)`, `subsong(h)`, `selectSubsong(h, n)`
  - `seekSeconds(h, s)`, `setPosition(h, order, row)`
  - `string(h, key)`
  - `vu(h, channels) → Float32Array` (a copy, 2×channels)
  - `setCtl(h, ctl, v)`, `getCtl(h, ctl)`, `setChannelMute(h, ch, bool)`
  - `probe(bytes) → 1|0|-1`
  - `orders(h) → number[]`, `numPatterns(h)`, `patternRows(h, p)`
  - `patternText(h, p) → string[][]` (`[row][channel]`)
  - `setCell(h, p, r, c, word)`, `setOrders(h, table, length, restart)` (table is padded to 128)
  - `setSample(h, slot, pcm: Int8Array, loopStart, loopLength, volume, finetune, name)`
  - `setSampleProps(h, slot, loopStart, loopLength, volume, finetune)`
  - `setInitialTempo(h, speed, bpm)`, `playPattern(h, pattern, row)`
  - `playNote(h, sample, ptNote, volume) → voice`, `stopNote(h, voice)`
  - `setFilename(h, name)`, `addFile(h, name, bytes)`, `clearFiles(h)`

**TrackerInfo** (a plain object, structured-cloneable)
```
{engine:'openmpt'|'hvl'|'uade', title, type, typeLong, tracker, artist, message, warnings,
 channels, subsongs, subsong, subsongNames:string[], duration:number(-1 unknown),
 sampleNames:string[], instrumentNames:string[], orders:number[] (openmpt, else []),
 patternRows:number[] (openmpt, else []), seekable:boolean (openmpt), 
 editable:boolean (openmpt && type in {mod,stk} && channels in {4,6,8}), missing:string[]}
```

### c. Worklet protocol (`synth-studio-tracker-worklet.js`, processor name `aurago-tracker`)

**Setup**
- Per AudioContext, the host calls `audioWorklet.addModule(versioned(ASSETS.abi))`, then `addModule(versioned(ASSETS.worklet))`. The two share one global scope; the worklet reads `globalThis.SynthStudioTrackerAbi`.
- The node is `new AudioWorkletNode(ctx, 'aurago-tracker', {numberOfInputs:0, numberOfOutputs:1, outputChannelCount:[2]})`.
- One node hosts one engine instance, created at the global `sampleRate`.

**Rendering**
- The worklet renders ahead in chunks of `CALL_FRAMES = 512` and serves 128 frames per `process()` call.
- It applies port messages between `process()` calls.
- It keeps a mute set and re-applies it after every load.

**Messages in** (each has a `type`)

| Message | Fields | Behaviour |
|---|---|---|
| `init` | `{module?: WebAssembly.Module, bytes?: ArrayBuffer, engine, extra?: ArrayBuffer}` | `extra` is `uade-players.bin` for uade. Replies `ready` or `error{code:10}`. |
| `load` | `{id, bytes: ArrayBuffer, flags: 0\|1, name?, files?: [{name, bytes}], position?: {order, row}, play?: boolean}` | For uade: `clearFiles`, `addFile` for each file, `setFilename(name)` before loading. Replies `loaded`. |
| `play` | — | Resumes. If the song had ended, it first restarts the current subsong. |
| `pause` | — | `setPlaying(0)`. |
| `stop` | — | `setPlaying(0)`, then rewind. openmpt: pattern loop off and `setPosition(0, 0)`. Others: `selectSubsong(current)`. |
| `seek` | `{seconds}` | |
| `position` | `{order, row}` | |
| `subsong` | `{n}` | |
| `ctl` | `{ctl, value}` | |
| `mute` | `{channel, mute}` | |
| `cells` | `{list: Uint32Array}` | Flat `[pattern, row, channel, word, …]`. |
| `orders` | `{table: Uint8Array(128), length, restart}` | |
| `sample` | `{slot, pcm: Int8Array, loopStart, loopLength, volume, finetune, name}` | |
| `sampleProps` | `{slot, loopStart, loopLength, volume, finetune}` | |
| `tempo` | `{speed, bpm}` | |
| `playPattern` | `{pattern, row}` | `playPattern`, then `setPlaying(1)`. `pattern -1` turns the loop off and keeps playing. |
| `noteOn` | `{key, sample, note, volume}` | `key` is a caller string such as `'kb:KeyZ'` or `'midi:60'`. An existing voice for that key is stopped first. |
| `noteOff` | `{key}` | |
| `patternText` | `{id, pattern}` | |
| `info` | `{id}` | |
| `close` | — | |

**Messages out**

| Message | Fields | When |
|---|---|---|
| `ready` | `{engine, abi}` | After a successful `init`. |
| `loaded` | `{id, ok:true, info}` or `{id, ok:false, code:30, engineCode}` | After `load`. |
| `snap` | `{playing, ended, order, row, pattern, speed, tempo, seconds, subsong, vu: Float32Array}` | Every second chunk while playing or while a jam voice is active, and once after every state-changing command. `vu` holds 2 × min(channels, 64) floats. |
| `ended` | `{}` | Once per end of song. |
| `patternText` | `{id, rows}` | Reply to `patternText`. |
| `info` | `{id, info}` | Reply to `info`. |
| `error` | `{code, engineCode, op, id?}` | |
| `crash` | `{message}` | A trap during render. The worklet then outputs silence until the next `init`. |

**Error codes**

| Code | Meaning |
|---|---|
| 10 | Instantiate failed or ABI mismatch |
| 20 | Command before ready |
| 21 | Engine trapped |
| 30 | Load failed (`engineCode` = TK code) |
| 31 | Operation failed (`op` = message type, `engineCode` = TK code) |

### d. Worker protocol (`synth-studio-tracker-worker.js`, classic Worker)

- The host creates the worker with `new Worker(versioned(ASSETS.worker))`, without `type:'module'`.
- The first message is `init {abiUrl}`. The worker runs `importScripts(abiUrl)` and replies `ready {}`.

| In | Out |
|---|---|
| `engine {engine, module?\|bytes?, extra?}` | `engineReady {engine}`, or `failed {id:null, code:10}` |
| `render {id, engine, bytes, flags=0, subsong=0, speed?, bpm?, maxSeconds=900, ctl?: [[ctl, value]…], files?, name?}` | `rendered {id, wav: ArrayBuffer (transferred), frames, rate:44100, info}`, or `failed {id, code:30\|31\|21, engineCode}` |
| `probe {id, bytes}` (openmpt) | `probed {id, result}` |
| `info {id, engine, bytes, flags=0, files?, name?}` | `info {id, info}`, or `failed` |
| `discover {id, bytes, name, files}` (plan 5) | `discovered {id, missing: string[]}` |
| `close` | the worker calls `self.close()` |

**Render behaviour**
- Rate 44100; LOOP=0; MAX_SECONDS = `maxSeconds`; then the `ctl` pairs.
- With `speed`/`bpm`: `setInitialTempo` after load.
- Plays until ended.
- Output is WAV: 44-byte header, PCM 16-bit stereo 44100, each sample `clamp(round(x*32767), -32768, 32767)`.

**Determinism:** the same bytes, flags and controls always give byte-identical WAV.

### e. MOD model (`synth-studio-tracker-model.js`, global `SynthStudioTrackerModel`, UMD, Node-testable)

**Song**
```
{ name: string (≤20 Latin-1 chars), channels: 4|6|8, st15: boolean (15-sample SoundTracker; then channels 4, samples 16..31 empty),
  samples: Array(31) of { name: string (≤22), pcm: Int8Array (even length ≤ 131070), volume: 0..64, finetune: -8..7,
                          loopStart: even bytes, loopLength: even bytes (≤2 = no loop; raw, 0 preserved) },
  orders: Uint8Array(128) (raw, all 128 bytes preserved), length: 1..128, restart: 0..255 (raw byte),
  patterns: Uint32Array[] (each 64*channels cell words, index row*channels+channel) }
```

**Constants**
- `LIMITS = {samples:31, sampleBytes:131070, orders:128, rows:64, patternsMK:64, patterns:100, nameChars:20, sampleNameChars:22, fileBytes:4194304}`.
- `PERIODS`: `Uint16Array(36)`, finetune 0, notes 1..36:
  - 856 808 762 720 678 640 604 570 538 508 480 453
  - 428 404 381 360 339 320 302 285 269 254 240 226
  - 214 202 190 180 170 160 151 143 135 127 120 113

**Functions**
- `ModError extends Error {code, detail}`. Codes: `unsupported_format`, `truncated`, `too_many_channels`, `too_many_patterns`, `sample_too_long`, `bad_value`, `pattern_in_use`, `order_pattern_missing`, `unreferenced_pattern`, `no_free_effect`, `file_too_large`.
- `parse(bytes) → Song`:
  - accepts `M.K.`, `M!K!`, `FLT4`, `4CHN`, `6CHN`, `8CHN`, `FLT8` (converted to 8 channels), and tagless 15-sample ST (file ≥ 600 bytes, volumes ≤ 64, length 1..128);
  - pattern count = max(all 128 order bytes) + 1;
  - missing sample bytes are zero-filled; trailing data is ignored.
- `serialize(song) → Uint8Array` (canonical):
  - tag: `''` (st15), `'M.K.'` (4 channels, ≤ 64 patterns), `'M!K!'` (4 channels, > 64), `'6CHN'`, `'8CHN'`;
  - orders: if a pattern beyond max(orders) exists and length < 128, `orders[127] = patterns.length-1` is written so the pattern survives; if length === 128 it throws `unreferenced_pattern`; if an order names a missing pattern it throws `order_pattern_missing`;
  - every canonical file round-trips byte-identical.
- `validate(song)` throws ModError.
- `signature(song)` returns the tag string.
- `emptySong({channels=4}={})`: one pattern, orders [0], length 1, restart 0x7F for 4 channels and 0 otherwise.
- `encodeCell({note, period?, sample, effect, param}) → word`. note 0 = empty, 1..36 = PERIODS, -1 = raw `period`.
- `decodeCell(word) → {note, period, sample, effect, param}`. note -1 means the period is not in the table.
- `noteName(note)` returns `'C-1'`..`'B-3'`, `'---'` (0) or `'???'` (-1).
- `initialTempo(song) → {speed, bpm}`, read from the Fxx cells in row 0 of pattern `orders[0]`; defaults 6/125.
- `setInitialTempo(song, speed, bpm) → [{pattern, row:0, channel, word}]`. It updates existing Fxx cells on that row; when a needed Fxx is missing it uses the first cell with effect 0 and param 0; if none is free it throws `no_free_effect`.
- `patternSong(song, p) → {song, speed, bpm}`: a copy with `orders=[p]`, length 1, restart 0, and the speed/BPM from `initialTempo(song)`.
- `createEditor(song, {historyLimit=200}) → Editor`.

**Editor**
- Interface: `{song (getter), apply(op) → Sync[], undo() → Sync[]|null, redo() → Sync[]|null, canUndo(), canRedo(), modified (getter), markSaved(), replace(song) → [{type:'reload'}]}`.
- Each `apply` is one undo step.

**Ops**

| Op | Fields |
|---|---|
| `cells` | `{cells:[{pattern, row, channel, word}]}` |
| `insertRow` | `{pattern, row, channel?}` |
| `deleteRow` | `{pattern, row, channel?}` |
| `orders` | `{orders: Uint8Array(128), length, restart}` |
| `addPattern` | `{}` |
| `removePattern` | `{pattern}` (renumbers patterns and orders; throws `pattern_in_use` when referenced below length) |
| `clonePattern` | `{pattern}` |
| `channels` | `{channels}` |
| `name` | `{name}` |
| `sample` | `{slot, name, pcm, volume, finetune, loopStart, loopLength}` |
| `sampleProps` | `{slot, name?, volume?, finetune?, loopStart?, loopLength?}` |
| `tempo` | `{speed, bpm}` |
| `batch` | `{ops: Op[]}` |

**Syncs** (what the host sends to the engine)
- `{type:'cells', list: Uint32Array [p, r, c, word, …]}`
- `{type:'orders', table, length, restart}`
- `{type:'sample', slot, pcm, loopStart, loopLength, volume, finetune, name}`
- `{type:'sampleProps', slot, loopStart, loopLength, volume, finetune}`
- `{type:'tempo', speed, bpm}`
- `{type:'reload'}` — produced by addPattern, removePattern, clonePattern and channels
- `name` produces no sync.
- undo/redo return the inverse syncs.

### f. Host (`synth-studio-tracker-host.js`, global `SynthStudioTrackerHost`)

**`ASSETS`**
```
{abi:'/js/desktop/apps/synth-studio-tracker-abi.js', worklet:'/js/desktop/apps/synth-studio-tracker-worklet.js', worker:'/js/desktop/apps/synth-studio-tracker-worker.js', manifest:'/js/vendor/tracker/manifest.json', engines:{openmpt:'/js/vendor/tracker/openmpt.wasm', hvl:'/js/vendor/tracker/hvl.wasm', uade:'/js/vendor/tracker/uade.wasm'}, uadePlayers:'/js/vendor/tracker/uade-players.bin', st:'/js/vendor/tracker/st/', demos:'/js/desktop/apps/tracker-demos/'}
```

**Functions**
- `versioned(url)` uses `AuraLazyAssets.versionedURL`, falling back to `?v=` plus the build version (same as RB-338).
- `assets(engine) → Promise<{module, bytes, extra}>`. Cached per engine; uses `WebAssembly.compile` on the main thread; `extra` is the uade players bundle, otherwise null.
- `createContext() → AudioContext`. Synchronous, so call it inside the user gesture. Asks for 44100 and falls back to the native rate.
- `live(context, {engine, onSnapshot, onEnded, onCrash, onError}) → LiveEngine`. The graph is node → GainNode → AnalyserNode (fftSize 2048) → destination. The module is posted with a DataCloneError fallback to bytes.
- `renderer() → Renderer`. A shared lazy worker that terminates after 30 s idle and restarts transparently.
- `detectEngines(bytes, name) → Promise<string[]>` (plan 4; plan 5 appends uade). The result is the try order: probe 1 gives `['openmpt']`, otherwise `isHvlBytes` gives `['hvl']`, otherwise `[]` (plan 5: `['uade']`). Plan 5 also appends `'uade'` after `'openmpt'` as a fallback.
- `wavToBuffer(context, wav) → AudioBuffer`.
- `clipKey(clip) → 'tracker|'+mode+'|'+start+'|'+end+'|'+song`, or `''` for other kinds.
- `clips` (plan 6) has the same shape as the RB-338 `createClips()`: `{buffer(clip), put(clip, audioBuffer), prepare(project, onReady), failed(clip), retain() → release, close()}`. It ignores clips whose kind is not `tracker`.

**LiveEngine**
```
{engine, ready: Promise<void>, output: GainNode, analyser: AnalyserNode,
 load(bytes, {flags=0, name, files, position, play}) → Promise<TrackerInfo>  (rejects {code, engineCode}),
 play(), pause(), stop(), seek(s), setPosition(order,row), selectSubsong(n), setCtl(ctl,v), mute(ch,bool),
 applySync(sync, editor), playPattern(p,row), noteOn(key,sample,note,volume), noteOff(key), setTempo(speed,bpm),
 patternText(p) → Promise<string[][]>, info() → Promise<TrackerInfo>, setVolume(0..1), close()}
```
`applySync({type:'reload'}, editor)` posts `load` with `serialize(editor.song)`, flags 1, the last snapshot position, and play set to the current playing state.

**Renderer**
```
{render({engine, bytes, flags, subsong, speed, bpm, maxSeconds, ctl, files, name}) → Promise<{wav, frames, rate, info}>,
 probe(bytes) → Promise<number>, info({...}) → Promise<TrackerInfo>, discover({bytes,name,files}) → Promise<string[]> (plan 5), close()}
```

### g. Panel, view context, files, Synth Studio wiring, Arrange clips

**Panel** (`synth-studio-tracker.js`, global `SynthStudioTracker`)
- `create(section, opts) → Panel`.
- `opts = {tr, esc, signal, root, windowId, notice, blocked, readonly, confirm(title, text), beforePlay(), sendToArrange(payload), ctx}`.
- `Panel = {activate(active, {restored}?), stop(), isPlaying(), isModified(), openBytes(bytes, name, {view:'editor'|'player'}?), song() → Song|null, snapshot() → last snap|null, dispose()}`.
- Create the AudioContext during the opening gesture. On passive restore, wait silently for panel input. Show the sound prompt only if the context remains suspended after a resume attempt.

**ViewContext** (what the panel passes to view modules)
```
{tr, esc, signal, notice, confirm, readonly(), blocked(), root /* .ss-tk */, host: SynthStudioTrackerHost, files,
 ensureLive(engine) → Promise<LiveEngine>, live() → LiveEngine|null, editor() → Editor|null, apply(op) → boolean,
 selection: {get() → {pattern,row,channel,field,sample,order,block}, set(partial), on(fn) → off},
 drawer: {addTab({id,label,render(container),onShow?,onHide?})}, toolbar: {addAction({id,label,view:'editor'|'player'|'both',run})},
 view() → 'editor'|'player', setView(v), openBytes(bytes,name,{view}), on(event,fn) → off}
```
- Events: `song`, `snapshot`, `view`.
- `apply(op)` does the following: `editor.apply`, then `live.applySync` for each sync, then the dirty marker, the draft save and a re-render.

**View modules**
- `SynthStudioTrackerEditor.create(viewCtx, container) → {render(), focus(), dispose()}` (plan 2).
- `SynthStudioTrackerSamples.create(viewCtx) → {dispose()}` (plan 3; registers the drawer tabs `samples-editor` and `samples-browser`).
- `SynthStudioTrackerPlayer.create(viewCtx, container) → {open(bytes, name, {path, files}), stop(), dispose()}` (plan 4).
- The panel calls a module only if its global exists.

**Files** (`synth-studio-tracker-files.js`, global `SynthStudioTrackerFiles`)
- `create({ctx, tr, notice, signal}) → Files`.
```
Files = {pickOpen({multiple}) → Promise<[{name,path,bytes}]|null>, upload({multiple,accept}) → Promise<[{name,bytes}]|null>,
 read(path) → Promise<Uint8Array>, write(path,bytes) → Promise<void>, pickSave({defaultName,extension}) → Promise<string|null>,
 download(name,bytes,mime), siblings(path,names) → Promise<[{name,bytes}]>, onDrop(element, handler([{name,bytes}])),
 drafts: {save(windowId,bytes,name), load(windowId) → {bytes,name,savedAt}|null, clear(windowId)},
 recent: {list() → [{path,name,at}], add(path,name), clear()}}
```
- Dialogs use `ctx.openFileDialog` and `ctx.saveFileDialog` with initial folder `Documents/Synth Studio`.
- Drafts are stored in IndexedDB database `aurago-synth-tracker`, store `drafts`, at most 4 MiB.
- Recent files are stored in localStorage key `aurago:synth-studio:tracker-recent`, at most 20 entries, paths only.

**`synth-studio.js` wiring** (plan 2)
- `MODE_KEYS['7'] = 'tracker'`; MODE_HINTS gains `shortcuts_tracker`.
- The keyboard guard also checks `workspace.isTracker?.()`.
- `onTracker: active => { if (active) ensureTracker(); tracker?.activate?.(active); }`.
- `ensureTracker()` mirrors `ensureRb338` and passes `sendToArrange`.
- The tracker's `beforePlay` runs `generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); }`.
- `tracker?.stop?.()` is added to the Strudel beforePlay, the RB-338 beforePlay, arrangement play (line 824) and stop (line 842).
- beforeunload checks `tracker?.isModified?.()`; dispose calls `tracker?.dispose?.()`.
- On restore: `if (workspace.isTracker?.()) ensureTracker()?.activate?.(true, {restored:true})`.
- The instance exposes `tracker: () => tracker` for tests.

**Arrange clips** (plan 6)
- Clip audio: `{kind:'tracker', song: base64 .mod, mode:'song'|'pattern', start, end, frames}`.
  - Song mode: start 0, end = song length (orders).
  - Pattern mode: start p, end p+1.
- Clips render with `flags: LOAD.EDITOR` so they sound exactly like the editor. Pattern clips use `patternSong` plus `speed`/`bpm`.
- `sendToArrange` payload: `{kind:'tracker', song: Uint8Array, buffer: AudioBuffer, frames, mode, start, end, name, tempo}`. The track name is `'Tracker'`.
- Per-kind size limit in `synth-studio-model.js`: rb338 = 512 KiB, tracker = 1 MiB (base64-decoded size).
- The Edit button clicks `[data-work-tab="tracker"]` and calls `openBytes`.

### h. DOM, CSS, i18n, browser test

**DOM**
- Workspace section: `[data-tracker-panel]`. Mode tab: `[data-work-tab="tracker"]`.
- Panel root: `<div class="ss-tk" data-tk-ready data-tk-state="idle|loading|ready|playing|blocked|error" data-tk-view="editor|player" data-tk-peak="0|1">`.
  - `data-tk-ready` is set after the engine of the current view posts `ready`.
  - `data-tk-peak` is `1` when the analyser peak was above 0.01 within the last 100 ms.
- Actions `[data-tk-action=…]`:
  - toolbar: `new`, `open`, `save`, `save-as`, `upload`, `export-wav`, `send-arrange`, `demos`, `view-editor`, `view-player`;
  - transport: `play-song`, `play-pattern`, `stop`, `record`, `octave-up`, `octave-down`, `undo`, `redo`;
  - player: `pl-open`, `pl-play`, `pl-pause`, `pl-stop`, `pl-export`, `pl-open-editor`.
- Grid cells: `[data-tk-cell][data-row][data-ch][data-field=note|sample|effect|param]`.
- Lists: `[data-tk-order="<index>"]` and `[data-tk-sample="<1..31>"]`.

**CSS**
- Classes are `ss-tk-*` only, never `cc-*`.
- One file, `ui/css/desktop-app-synth-studio-tracker.css`, with one section per plan headed `/* ---- plan N: <topic> ---- */`.

**i18n** (all 16 languages, real translations; keys live under `synthStudio.`)

| Keys | Plan |
|---|---|
| `mode_tracker`, `shortcuts_tracker`, `tk_*`, `tk_fx_*` | 2 |
| `tk_smp_*` | 3 |
| `tk_pl_*` | 4 |
| `tk_uade_*` | 5 |
| `tk_arr_*`, `tk_demo_*` | 6 |

Plan 2 also changes the existing shortcut text that says "Alt+1–6" to "Alt+1–7". Find it with `Select-String -Path ui\lang\desktop\en.json -Pattern 'Alt\+1'`.

**Browser test**
- `TestDesktopSynthStudioBrowser` has one section, starting `// ---- Tracker ----` and placed after the RB-338 section.
- Plan 2 creates it: open the tab, wait for `.ss-tk[data-tk-ready]`, enter a note by keyboard and check both model and engine, play the pattern, wait for `data-tk-peak="1"`.
- Plan 4 adds: open a non-MOD file (self-built AHX) in the Player and hear signal.
- Plan 6 adds: load a demo, play it, Send to Arrange.

### i. Vendor layout and manifests

```
ui/js/vendor/tracker/
  openmpt.wasm, hvl.wasm                    (plan 1)
  uade.wasm, uade-players.bin, sources.zip  (plan 5)
  manifest.json, LICENSES.md, licenses/*.txt (plan 1; plan 5 extends)
  st/index.json, st/st-01.bin .. st-10.bin  (plan 3; checked by build-tracker-samples.mjs, not by the vendor --check)
ui/js/desktop/apps/tracker-demos/<id>.mod, demos.json (plan 6)
```

`manifest.json`, written only by `build-tracker-vendor.mjs`:
```
{"schema":1, "abi":1, "toolchain":{"emsdk":"7.0.1","exceptions":"legacy"|"exnref"},
 "sources": <tools/tracker-wasm/sources.json verbatim>,
 "engines": {"openmpt": {"file","id","imports":["module.name"],"exports":[...],"extensions":[...]}, "hvl": {...}},
 "files": {"<path relative to ui/js/vendor/tracker>": {"bytes":n,"sha256":"hex"}}}
```
- `--check` requires every listed file to match and allows no unlisted file at the root or under `licenses/`.
- `engines.*.extensions` feeds the file-dialog filters (plans 2 and 4).

`st/index.json`:
```
{"schema":1, "source":"Aminet mods/inst st-NN.lha", "disks":[{"id":"st-01","file":"st-01.bin","bytes":n,"sha256":"hex",
  "samples":[{"name":"<original name>","offset":n,"length":n,"loopStart":n,"loopLength":n,"rate":n}]}]}
```
Samples are signed 8-bit PCM; offsets and lengths are in bytes.

`tracker-demos/demos.json`:
```
[{"file":"<id>.mod","title":"…","channels":4|8,"seconds":n,"lufs":n,"truePeak":n,"sha256Render":"hex"}]
```
The loudness gate is -16 LUFS ±1 with true peak ≤ -1 dBTP. `sha256Render` is the hash of the Worker-equivalent Node render.

## 4. Cross-plan conventions

**Worktree**
- Path: `C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker`, on branch `feature/synth-studio-tracker` (created in plan 1, Task 0). `.worktrees/` is git-ignored.
- Run every command from the worktree root. Shells reset their directory, so prefix commands with `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker;`.
- `node_modules` must be a real copy: `robocopy C:\Users\Andi\Documents\repo\AuraGo\node_modules C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker\node_modules /E /MT:16 /NFL /NDL /NJH /NP`. A junction breaks `npm run check:ui`.

**Staging and commits**
- Other sessions commit in the main checkout. Stage only your own paths with `git add <paths>`; never `git add -A` or `git add .`.
- New files under `docs/` and new `AGENTS.md` files are git-ignored and need `git add -f`. `*.lock` is ignored too.
- `*.bin` is ignored globally. Plan 1 re-includes `ui/js/vendor/tracker/**/*.bin`.
- Commit after every task with `git commit -m "<type>(tracker): <summary>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`. Types: `build`, `feat`, `test`, `docs`, `fix`.

**GitNexus** (absolute path, because the relative `../../../` path breaks inside the worktree)
- Before editing an existing function or method: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "<symbol>" --direction upstream --repo .`
  - Report callers and risk.
  - Warn on HIGH or CRITICAL.
  - Treat `UNKNOWN` as unresolved and confirm with a text search.
- Before every commit: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
  - `partial: true` or `truncated: true` is not clean; re-run it.
- Write both as explicit steps.

**Tests**
- Lean: no stress, property or mutation suites.
- Node tests live in `scripts/test-synth-studio-tracker.mjs`. Each plan adds one async section function and its call in `main()`. The file must keep ending with `synth-studio-tracker: all checks passed`.
- Run with `npm run test:synth-studio`.
- Browser test: `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`.
- Group several Go tests in one run as `-run '(?i)(nameA|nameB)'` and count the PASS lines.
- Guards that must stay green:
  - `go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1`
  - the desktop i18n key tests (find them with `Select-String -Path ui\*_test.go -Pattern 'lang/desktop'`)
  - the desktop docs tests in `internal/audit/desktop_features_docs_test.go` (run by exact name)

**Code rules**
- Static tests that read text files normalise CRLF with `.replace(/\r\n/g, '\n')`, because the checkout uses `core.autocrlf=true`.
- The Write tool decodes `\u` escapes. Never put `\u` escapes in JS or Go source: in JS use `String.fromCodePoint(...)`, in Go string literals use `\x5c` for a backslash.
- No external loads at runtime: fonts, libraries and analytics stay local. Build-time downloads are allowed only with a pinned URL and SHA-256.
- After any change that affects bundles, run `npm run build:ui` and `npm run check:ui`.
- Licence headers:
  - tracker JS, glue and scripts: `// SPDX-License-Identifier: MIT` (C: `/* … */`);
  - UADE glue (plan 5): `GPL-2.0-or-later`.
- Keep each JS file under about 800 lines. Split by responsibility into the files of section 2.

**emsdk**
- Only `scripts/build-tracker-vendor.mjs` calls emcc. It runs `emcc.py` through the emsdk Python with `EM_CONFIG` set.
- Build caches live in `AURAGO_TRACKER_CACHE` (default `~/.cache/aurago-tracker-wasm`), never in the repository.
- The first libopenmpt build takes 10-30 minutes. `AURAGO_TRACKER_JOBS` caps parallelism.

## 5. Amendments from plans 2a-6 (binding)

Plans 2a-6 were written in parallel against sections 1-4. The names below were added or sharpened there and reconciled afterwards. They are binding, and where they differ from sections 1-4 they win.

### 5.1 Files (`synth-studio-tracker-files.js`, plan 2a)
- Binary I/O: `read` uses `GET /api/desktop/download`, `write` uses multipart `POST /api/desktop/upload`. The Files instance keeps the file versions it read or wrote.
- `read(path, {maxBytes}?)`: the default `maxBytes` is `READ_MAX` (64 MiB). Error codes are `read_failed` and `file_too_large`.
- `write(path, bytes) → Promise<{path, version}>`. `path` differs from the argument when the user picks "Copy" in the desktop conflict dialog. It rejects with `err.code` `readonly`, `unavailable` or `bad_path`, with an `AbortError` when the conflict dialog is cancelled, or with the desktop `api()` error.
- `pickOpen({multiple, extensions?, title?, filterLabel?})`. Extensions are given without a dot. Without `extensions` the filter is ProTracker MOD.
- `pickSave({defaultName, extension, title?})`. `extension` may be given with or without a dot.
- `upload({multiple, accept})`: `accept: ''` means any file. It rejects with `file_too_large`.
- `onDrop(element, handler) → off()`. While files hover over the element it carries `data-tk-drop="1"`. Style it with `.ss-tk[data-tk-drop]`; no class is added.
- `drafts.save(windowId, bytes, name) → Promise<boolean>` returns false and stores nothing above 4 MiB. Drafts are keyed by the panel's `windowId`, or `'current'` when there is none.
- Module constants: `FOLDER`, `DB_NAME`, `STORE`, `DRAFT_MAX`, `RECENT_KEY`, `RECENT_MAX`, `READ_MAX`.

### 5.2 Host, LiveEngine, Renderer, Worker, Worklet (plans 2a, 4, 6)
- `live()` callbacks: `onSnapshot(snap)`, `onEnded()`, `onCrash(message)`, `onError(code, {engineCode, op})`.
- Code 10 also covers boot failures: wasm fetch or compile, and `addModule`. After `crash` or code 10 the LiveEngine is dead: close it and create a new one.
- `LiveEngine.load` rejects with an `Error` carrying `.code`, `.engineCode` and `.op`.
- `applySync` returns `Promise<TrackerInfo>` for `reload` and `undefined` otherwise. It copies a `sample` sync's `pcm` before transfer.
- `LiveEngine.close()` does not close the AudioContext; the panel owns it.
- The host exports `RATE` (44100).
- `renderer()` returns one shared object. `close()` terminates the worker immediately, and the renderer stays usable. Renderer errors carry `.code`, `.engineCode` and `.op`; code 10 means the engine (wasm) could not be loaded; a file the engine refuses is code 30.
- Worker:
  - failure codes: `failed{code:20}` means the engine was never sent; `failed{code:21, message}` means the engine trapped; an engine failure is `failed{id:null, code:10, engine}`;
  - every `render` and `info` uses a fresh engine instance (determinism);
  - `self.SynthStudioTrackerWorker = {RATE, handlers, renderRequest}`. Plan 5 adds `handlers.discover`. Node code that must match the Worker byte for byte uses the same call order as `renderRequest`: set the controls, load, `selectSubsong`, optional `setInitialTempo`, play, render in 4096-frame blocks.
- Worklet: `stop` on an openmpt *player* load uses `selectSubsong(current)`, because `tk_mod_play_pattern` is editor-only. `stop`, `pause` and `noteOff` before any load do nothing.
- Plan 4: `chooseEngines(probeResult, bytes, name) → string[]` is the pure try order and the one place where plan 5 adds `'uade'`. `detectEngines(bytes, name, {probe}?)` is its async wrapper; `probe` replaces the Worker probe in Node tests.
- Plan 6:
  - `clips`;
  - `arrangeRequest(bytes, mode, start)` → the one render request used by both Send to Arrange and clip re-renders;
  - `audioBufferOfWav(wav)` → `AudioBuffer` without an AudioContext.
  - Clips render with engine defaults: Amiga filter auto, stereo separation 100.

### 5.3 Model (plan 2a)
- Ops carry `type` like syncs (`{type:'cells', …}`). Sample slots are 1-based (1..31) in ops, syncs, the selection and the DOM.
- Any op that changes `initialTempo(song)` also emits `{type:'tempo', speed, bpm}`.
- `replace()` clears the history and marks the editor saved.
- Size limits:
  - `parse` and `serialize` throw `file_too_large` above 4 MiB;
  - `addPattern` and `clonePattern` throw `unreferenced_pattern` when `length === 128`;
  - `removePattern` refuses to remove the last pattern (`bad_value`).

### 5.4 Panel and ViewContext (plans 2b, 3, 4, 6)
- **One LiveEngine per view owner.**
  - `ensureLive(engine, {owner}?)`: `owner` is `'editor'` or `'player'` and defaults to the current view.
  - `live(owner?)` returns that owner's engine once it is ready; without an argument, the current view's.
  - Calling `ensureLive` with a different engine for the same owner closes the old engine.
  - The editor always uses `owner:'editor'`. Plan 3 previews use it too. The Player uses `owner:'player'` and never reloads the editor song.
- **ViewContext additions:**
  - `fmt(key, vars)`, `undo() → boolean`, `redo() → boolean`, `docName() → string`;
  - `beforePlay()`: the panel's `opts.beforePlay` plus stopping the other owner's engine.
- **Events:**
  - `snapshot` listeners receive `(snap, owner)`;
  - `live` fires with `({owner, engine})` when an engine becomes ready and after each editor song load;
  - `selection` listeners (`selection.on(fn)`) receive `(selection, changedKeys[])`.
- **Selection:** it gains `digit` (0 or 1, the nibble inside two-digit fields). `block` is `{row0, ch0, row1, ch1}`, unordered (anchor plus extent).
- **Drawer and toolbar:**
  - `drawer.addTab({…, order?})`: tabs sort by `order`, default 50. Orders: `samples-editor` 10, `samples-browser` 20, `fx-reference` 30.
  - `toolbar.addAction({…}).run(button)` receives the toolbar button.
- **View modules** may expose `keydown(e) → boolean` and `keyup(e)`.
- **Panel methods:** `live()`, and `openBytes(bytes, name, {view, path, files}?) → Promise<boolean>`.
- **New globals and modules:**

  | Name | File | Plan |
  |---|---|---|
  | `SynthStudioTrackerKeys` (UMD) | `synth-studio-tracker-keys.js` | 2b |
  | `SynthStudioTrackerLists` | `synth-studio-tracker-lists.js` | 2b |
  | `SynthStudioTrackerSampleCodecs` (UMD) | `synth-studio-tracker-sample-codecs.js` | 3 |
  | `SynthStudioTrackerSampleBrowser.create(viewCtx, {assign(sample, slot, name) → boolean}) → {dispose()}` (created by `SynthStudioTrackerSamples`) | `synth-studio-tracker-sample-browser.js` | 3 |
  | `SynthStudioTrackerPlayer.helpers`, `SynthStudioTrackerPlayer.MAX_SECONDS = 900` | `synth-studio-tracker-player.js` | 4 |
  | `SynthStudioTrackerContent.create(viewCtx, {sendToArrange}) → {dispose()}` (the `demos` and `send-arrange` toolbar actions) | `synth-studio-tracker-content.js` | 6 |

- **Other additions:**
  - jam key `smp:preview` (plan 3);
  - `SynthStudioAudio.renderWav(project, {sampleRate})` gains an optional rate, 8000-96000 with default 44100 (plan 3, `synth-studio-audio.js`).
- **Final tracker bundle order (11 parts):** `files`, `keys`, `lists`, `editor`, `sample-codecs`, `sample-browser`, `samples`, `uade` (plan 5, only on go), `player`, `content`, then the panel `synth-studio-tracker.js`.

### 5.5 DOM, storage, i18n, tests
- **DOM:**
  - plan 2b:
    - `[data-tk-popover]` (closes on Esc);
    - `[data-tk-export=song|pattern]`;
    - `[data-tk-mute=<ch>]`, `[data-tk-solo=<ch>]`, `[data-tk-vu=<ch>]`;
    - `[data-tk-dirty]`, `[data-tk-docstate]`;
    - `[data-tk-viewhost=editor|player]`;
    - `[data-tk-drawer]`, `[data-tk-drawertabs]`, `[data-tk-tab-btn]`, `[data-tk-drawerbody]`, `[data-tk-tabpanel]`;
    - `[data-tk-banner]`, `[data-tk-retry]`, `[data-tk-actions]`;
    - actions `download`, `follow`, `midi`;
    - workspace section class `ss-tk-workbench`;
  - plan 3:
    - `data-tk-smp*` and `data-tk-smpb*`;
    - class `ss-tk-smp-drop-target`;
  - plan 4:
    - `.ss-tk-player[data-tk-pl-state][data-tk-pl-engine][data-tk-peak]`;
    - `[data-tk-pl=…]`, `[data-tk-pl-info=…]`;
    - action `pl-upload`;
  - plan 6:
    - `[data-tk-demomenu]` with `[data-tk-demo="<i>"]`;
    - `[data-tk-arrmenu]` with `[data-tk-arr="song"|"pattern"]`;
    - class `ss-tk-menu`.
- **localStorage:** `aurago:synth-studio:tracker-ui:1` (view, drawer, tab) and `aurago:synth-studio:tracker-editor:1` (octave, step, follow, Amiga filter, separation, volume).
- **i18n:** `tk_err_file` (plan 2b). Key parity across the 16 languages is enforced by `scripts/test-synth-studio-registration.mjs`.
- **Files and repository changes:**
  - `tools/tracker-samples/sources.json` (plan 3). It is not under `tools/tracker-wasm/`, because the vendor manifest embeds that folder's `sources.json` verbatim.
  - `scripts/tracker-demos/lib.mjs` and `scripts/tracker-demos/picks.json` (plan 6).
  - `demos.json` entries gain `style`.
  - `assets/web-assets.json` gains `.mod` (plan 6).
- **Tests:**
  - `TestDesktopSynthStudioBrowser` uses a 300 s page deadline (plan 2b), raised from 180 s.
  - The docs tests are run by exact name from `internal/audit/desktop_features_docs_test.go` (plan 6), not with `-run Docs`.

### 5.6 UADE (plan 5)
- **Spike first.** Task 1 is the go/no-go spike (`tools/tracker-wasm/uade-spike.mjs`). Its verdict is recorded under `## UADE spike (plan 5)` in `tools/tracker-wasm/README.md`. On no-go, only that record is committed. `ASSETS.engines.uade` stays defined but is never fetched, and plan 6 leaves out its UADE paragraphs.
- **`uade-players.bin`.** Format `TKUADEP1` (eagleplayers, score, `eagleplayer.conf`, `uaerc`), names at most 248 bytes, mounted at `/uade/<name>`. It is added with `tk_add_file(h, "uade-players.bin", …)`, and bad data returns `TK_E_FORMAT`.
- **Worker and renderer.** The worker replies `discovered {id, missing: string[]}`: base names, at most 16, reported even when the load failed. `Renderer.discover({bytes, name, files}) → Promise<string[]>`.
- **Companions module.** `SynthStudioTrackerUade` (`synth-studio-tracker-uade.js`, MIT): `companions(viewCtx, {bytes, name, path, files}) → Promise<{files, missing}>`, plus `MAX_PASSES` and `helpers {merge, pick}`. It is bundled directly before the player. Plan 4's `open()` gets one hook line before the Worker `info` check.
- **Engine order.** `chooseEngines` returns `['openmpt','uade']` (probe 1 or probe failure), `['hvl']`, or `['uade']` (everything else).
- **Build script.** New flags `--uade-src`/`--bencode-src`, `--out`, `--no-players`, `--reference-uade`/`--reference-bencode` and `--verify-sources`. `sources.json` entries gain `tree` and `patches`. `--check` then reports 15 files.
- **`sources.zip`.** Layout `uade/`, `bencodetools/`, `aurago/`, `README-SOURCES.txt`. `--check` fails with `Stale sources.zip` when an `aurago/` input (build script, ABI module, sources.json, glue, patches, export lists, emsdk version) differs from the tree. **After plan 5, any change to those files needs a full vendor build.**
- **UADE runtime behaviour.**
  - One song per instance.
  - LOOP=1 restarts the subsong when UADE reports an end.
  - Order, row, speed and tempo are 0, pattern is -1 and duration is -1.
  - The subsong index is `cur - min`.
  - Filter: 0/4 none, 1/2 A500, 3 A1200.
  - A core `exit()` surfaces as `TkError(EXIT)` and the instance must be dropped.
- **Test helpers** reusable later: `p5Fresh()`, `p5Ahx(positions)`, `p5TfmxMdat()`.
