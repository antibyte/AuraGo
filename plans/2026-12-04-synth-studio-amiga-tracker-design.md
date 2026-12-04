# Amiga Tracker mode for Synth Studio: design

This spec covers a new Tracker mode for Synth Studio. It has a ProTracker-style editor for MOD files and a player for the classic Amiga tracker formats and related music formats, and both run as WebAssembly engines in the browser. It is sub-project 1 of 3: SID Studio (C64 SID music) and the Retro Speech instrument (TI-99, Votrax SC-01, SPO256-AL2) get their own specs later.

Status: Design approved by the user on 2026-12-04; implementation plan follows.

## 0. Decisions at a glance

| Topic | Decision |
|---|---|
| Order | Tracker first, then SID Studio, then Retro Speech |
| Look | Synth Studio style (graphite RTL-SDR hardware skin with LEDs, like the RB-338 mode), tracker-typical layout |
| Placement | 7th mode tab "Tracker", internal mode id `tracker`, Alt+7 |
| Editor formats | ProTracker MOD only, 4/6/8 channels. Other formats are play-only |
| Player formats | MOD family, everything libopenmpt reads, AHX/HVL (HivelyTracker replayer), all exotic Amiga formats via UADE |
| Editor engine | libopenmpt (not pt2-clone), with a small pinned AuraGo edit patch. pt2-clone is 4-channel only and tied to its SDL UI. libopenmpt has ProTracker compatibility and Amiga resampler emulation (A500/A1200), handles 4-8 channels, and is needed for the player anyway |
| Engines | Original emulators and players compiled to WebAssembly. The user asked to install everything needed for wasm, so emscripten may be installed |
| Toolchain | emsdk 7.0.1 (or a newer stable at install time), installed outside the repo, version pinned in `tools/tracker-wasm/emsdk-version.txt` |
| Wasm ABI | Standalone wasm with a raw C ABI (`tk_*` exports), no emscripten JS glue, small WASI shim, C++ exceptions via `-fwasm-exceptions` |
| Samples shipped | Classic ST sample disks from Aminet, in addition to own demo modules and the "record instrument as sample" feature |
| Sample disk licence | No licence stated upstream. Shipped at the user's request, same as RB-338 `Standard.rbm` |
| Files | Desktop file API for open/save, plus upload, drag-and-drop and download. No desktop-wide `.mod` file association |
| Arrange | New clip kind `tracker` in the existing audio clip model. Project version stays 4 |
| Clip size limit | 1 MiB for the module (RB-338 uses 512 KiB) |
| Playback | Tracker, Arrange, Strudel and RB-338 playback are mutually exclusive |
| Testing | Lean: Node tests, vendor checks, one browser test extension. Only what is needed |
| Licensing | libopenmpt and HivelyTracker BSD-3-Clause. UADE core GPL-2.0-or-later with `sources.zip`. Notices in `licences/THIRD_PARTY_NOTICES.md` |

---

## 1. Context and decomposition

### 1.1 The original request (German, 2026-12-04)

> synth studio soll einen amiga tracker editor und player haben für die klassischen amiga tracker dateien und einen sid editor und player für die c64 sid music. ausserdem soll ein retro speech modul vorhanden sein das man in synthstudio als instrument verwenden kann das ti99, vortrax und spo256al2 speech synthese emuliert mit frei wählbarem text

### 1.2 Decomposition (decided)

Three independent sub-projects. Each gets its own spec, plan and implementation.

1. **Amiga Tracker** (this spec).
2. **SID Studio** (C64 `.sid` player and SID tracker editor). Later spec.
3. **Retro Speech instrument** (TI-99/TMS5220, Votrax SC-01, SPO256-AL2, free text). Later spec.

### 1.3 Cross-cutting decisions for the later sub-projects

These decisions were recorded now, so the later specs inherit them.

- **Engines:** original emulators and players are compiled to WebAssembly. The user said "installiere alles nötige für wasm", so emscripten may be installed.
- **Speech chips:** the original ROM dumps are shipped (`sc01a.bin`, the SPO256-AL2 internal ROM, TE-II allophone LPC data). The user accepts the legal risk, the same as for RB-338 `Standard.rbm`.

### 1.4 User decisions for the tracker (AskUserQuestion, 2026-12-04, do not re-ask)

| Topic | Decision |
|---|---|
| Order | Tracker first, then SID Studio, then Retro Speech |
| Look | Synth Studio style (graphite RTL-SDR hardware skin with LEDs, like the RB-338 mode), tracker-typical layout |
| Player formats | MOD family + everything libopenmpt reads + AHX/HVL (HivelyTracker replayer) + all exotic Amiga formats via UADE |
| Editor | ProTracker MOD, 4/6/8 channels. Other formats are play-only |
| Editor engine | libopenmpt (not pt2-clone) with a small pinned AuraGo edit patch. The user confirmed "Passt, Spec schreiben" after the reasoning: pt2-clone is 4-channel only and tied to its SDL UI; libopenmpt has ProTracker compatibility and Amiga resampler emulation (A500/A1200), handles 4-8 channels and is needed for the player anyway |
| Samples shipped | Classic ST sample disks from Aminet, IN ADDITION to own demo modules and the "record instrument as sample" feature |

### 1.5 External facts (verified 2026-12-04 by web reads)

**libopenmpt**
- Current 0.8.x line (the docs show 0.8.10). Security release 0.8.9 on 2026-08-19. BSD-3-Clause.
- Controls:
  - `render.resampler.emulate_amiga` (bool).
  - `render.resampler.emulate_amiga_type`: `"auto"` (default), `"a500"`, `"a1200"`, `"unfiltered"` (experimental).
  - `play.at_end`: `"fadeout"`, `"continue"`, `"stop"`.
  - Stereo separation is the render parameter `RENDER_STEREOSEPARATION_PERCENT` (0..200, default 100).
- Extensions:
  - `openmpt::ext::interactive`: `play_note(instrument, note 0-119, volume, panning)` returns a channel, `stop_note`, `set_channel_mute_status`, `set_current_speed`, `set_tempo_factor`, `set_pitch_factor`, `set_channel_volume`, `set_instrument_mute_status`.
  - `interactive2`: `note_off`, `note_fade`, `set_channel_panning`, `set_note_finetune`.
  - `interactive3`: `set_current_tempo2`.
- Pattern read API: `get_order_pattern`, `get_num_orders`, `get_pattern_num_rows`, `get_pattern_row_channel_command`, `format_pattern_row_channel`, `highlight_pattern_row_channel`, `get_current_order/pattern/row`, `get_num_channels`.
- Supported extensions come from `openmpt::get_supported_extensions()` at runtime. The build records the list in the vendor manifest.
- Per-channel VU: `get_current_channel_vu_left/right/mono`.

**HivelyTracker** (github.com/pete-gordon/hivelytracker)
- BSD-3-Clause, "Copyright (c) 2006-2018, Pete Gordon".
- Replayer sources `replay.c` and `replay.h` sit at the repo root, plus `hvl2wav/` (standalone).
- The `Songs/` folder exists but has no separate licence statement. Those tunes are not shipped. Own test files are built instead.

**UADE** 3.05 (2024-10-06), git https://gitlab.com/uade-music-player/uade
- Plays 200+ Amiga computer music formats. Needs libbencodetools (gitlab.com/heikkiorsila/bencodetools).
- Licence statements conflict: the homepage says GNU GPL, GitLab says LGPLv2.1. The UAE-derived emulator core is GPL. The combined `uade.wasm` is treated as GPL-2.0-or-later, and every COPYING file is verified in the plan.
- Eagleplayer licences are not stated upstream. They ship exactly as UADE's source tree ships them, and this is noted in the notices.
- UADE normally runs the emulator core (`uadecore`) as a separate process that talks to the frontend over IPC. The web port must run it in-process and step-wise (no fork, no pipes).
- No upstream web or emscripten build exists. This is the riskiest part, so it starts with a go/no-go spike.

**Emscripten**
- Latest release 7.0.1 (2026-11-21).
- emsdk on Windows: `emsdk.bat install <ver>`, `emsdk.bat activate <ver>`, `emsdk_env.bat`.
- Not installed on this machine yet. Rust and the wasm32 target are installed. No 7-Zip or LHA tool is installed.

**Aminet ST sample disks** (https://aminet.net/mods/inst/st-01.readme)
- `mods/inst` holds 116 ST archives (`st-01.lha` … `st-99.lha`, `st-a0` … `st-b6`). Each is about 290-700 KB as `.lha`, dated 1997.
- ST-01 to ST-10 total about 5.4 MB compressed: st-01 570K, 02 532K, 03 561K, 04 563K, 05 598K, 06 468K, 07 565K, 08 575K, 09 475K, 10 502K.
- Readme: most samples are IFF 8SVX without extension, others are RAW. No licence is stated.
- "The first 5 disks of the ST-xx series were originally taken from the famous Soundtracker by Unknown of DOC."
- Some online copies are damaged. The IFF header is converted as sound data, which gives a noisy attack. The converter therefore must parse 8SVX properly.

---

## 2. Placement

- A 7th mode tab "Tracker" (internal mode id `tracker`, Alt+7) in the graphite Synth Studio skin.
- Own CSS file `ui/css/desktop-app-synth-studio-tracker.css` with `ss-tk-*` classes (never `cc-`).
- Two views inside the tab, selected by a segmented switch:
  - **Editor** (ProTracker MOD).
  - **Player** (all formats).
- Like Strudel and RB-338, the tab hides the global arrangement transport.
- Tracker playback, Arrange, Strudel and RB-338 playback are mutually exclusive. Starting one stops the others.

---

## 3. Engines and build

### 3.1 Engines

| Engine | File | Licence | Plays |
|---|---|---|---|
| libopenmpt 0.8.x (pin the exact latest at build) + AuraGo edit glue | `openmpt.wasm` | BSD-3-Clause | SoundTracker/NoiseTracker/ProTracker/StarTrekker MOD (incl. 6CHN/8CHN/FLT8/M!K!), OctaMED (MED/MMD), Oktalyzer, DigiBooster and the other Amiga formats libopenmpt reads, plus S3M/XM/IT |
| HivelyTracker replayer (pinned commit) | `hvl.wasm` | BSD-3-Clause | AHX (THX), HVL |
| UADE 3.05 + libbencodetools + eagleplayers | `uade.wasm` + `uade-players.bin` | GPL-2.0-or-later (core), see notices | Future Composer, TFMX, Hippel, Delta Music, Sonic Arranger, and 200+ more |

### 3.2 Toolchain and sources

- emsdk is installed outside the repo. Its version is pinned in `tools/tracker-wasm/emsdk-version.txt` (7.0.1 unless a newer stable exists at install time).
- Sources are pinned by URL and SHA-256 in `tools/tracker-wasm/sources.json`.
- Patches live in `tools/tracker-wasm/patches/`. Glue lives in `tools/tracker-wasm/glue/`.

### 3.3 Build script and vendor artefacts

`scripts/build-tracker-vendor.mjs` follows the pattern of `scripts/build-rb338-vendor.mjs`. It:

- downloads the pinned sources and verifies their hashes,
- applies the patches and builds,
- copies the artefacts to `ui/js/vendor/tracker/`, together with:
  - `manifest.json` (versions, SHA-256, supported-extension list),
  - `LICENSES.md` and the licence texts,
  - `sources.zip`, the corresponding source for the GPL `uade.wasm` (UADE and bencodetools sources, patches, glue, build script).

`--check` verifies the artefacts against the manifest without rebuilding. The modes are listed in section 10.13.

### 3.4 Wasm shape

- The wasm is standalone, with a raw C ABI (`tk_*` exports) and no emscripten JS glue. It can therefore be instantiated inside the AudioWorkletGlobalScope, like the RB-338 engine.
- A tiny shim supplies the few WASI imports: `fd_write` (mapped to drop or log), clock, and `proc_exit`.
- libopenmpt needs C++ exceptions, so it is built with wasm exception handling (`-fwasm-exceptions`). Current Chrome, Firefox and Safari support this.

### 3.5 Loading and rendering

- Engines load lazily. Only the engine a file needs is loaded.
- Rendering happens at the AudioContext's own sample rate.

### 3.6 Expected size

Expected additions to the embedded UI assets:

| Asset | Expected size |
|---|---|
| `openmpt.wasm` | about 1.5 MB |
| `hvl.wasm` | under 0.1 MB |
| `uade.wasm` | about 1.5 MB |
| `uade-players.bin` | about 3 MB |
| `sources.zip` | about 3 MB |
| ST-01..ST-10 sample pack | about 6-8 MB |

The plan must measure and record the actual sizes.

---

## 4. Editor engine: the AuraGo edit glue for libopenmpt

- Our own C++ file is compiled into the libopenmpt build (pinned version).
- It reaches the module's internal `CSoundFile` through a subclass of libopenmpt's `module_ext_impl`, which has protected access.
- It exposes these operations:
  - set cell (pattern, row, channel, note, sample, effect, param),
  - set order entry, song length and restart position,
  - replace sample (int8 PCM, length, loop start and length, volume, finetune, name),
  - set initial speed and tempo,
  - jump to order and row,
  - the interactive extension (`play_note` and `stop_note` for jamming, channel mute).
- Structural changes (channel count 4/6/8, adding or removing patterns) reload the module from the serialized bytes at the current position.
- Before sample data is replaced, the voices using that sample are stopped.
- All commands are applied between render quanta in the worklet. The worklet is single-threaded, so no locking is needed.
- The JS MOD model is the source of truth in the editor, and the engine mirrors it. In the Player view, the engine is the source of truth and is read-only.

---

## 5. Editor features

### 5.1 Layout

Synth Studio style:

- **Toolbar:** New, Open, Save, Save as, Export WAV, Send to Arrange, Demos menu, Editor|Player switch.
- **Transport strip:** Play song, Play pattern, Stop, Edit/record LED key, POS/PAT/ROW display, Speed, BPM, Octave, Edit step, Amiga model A500/A1200 (libopenmpt `emulate_amiga_type`), stereo separation knob, volume.
- **Left:** order list.
- **Centre:** pattern grid with channel headers (number, mute/solo, VU).
- **Right:** sample list and sample inspector (name, volume 0-64, finetune -8..+7, loop start and length, length).
- **Bottom:** collapsible area with tabs: Sample editor | Sample browser | Effect reference.

### 5.2 Pattern grid

- 64 rows by 4, 6 or 8 channels.
- Each cell shows note, sample, effect and parameter.
- Follow-playback, a current-row bar, and a row highlight every 4 or 16 rows.

### 5.3 Keyboard (ProTracker layout)

| Key(s) | Action |
|---|---|
| Z S X D C V G B H N J M | Notes of octave n (lower row) |
| Q 2 W 3 E R 5 T 6 Y 7 U | Notes of octave n+1 (upper row) |
| I 9 O 0 P | Notes of octave n+2 |
| Hex digits | Enter values in the sample and effect columns |
| Arrow keys | Move the cursor |
| Tab / Shift+Tab | Next / previous channel |
| PgUp / PgDn | Move 16 rows |
| Home / End | First / last row of the pattern |
| Delete | Clears the field |
| Insert | Inserts a row |
| Backspace | Deletes a row (pulls the rest up) |
| Space | Play / stop (same as the rest of Synth Studio) |
| Shift+Space | Play pattern |
| Esc | Edit/record mode on or off (Renoise convention; an open popover or drawer closes first). Ctrl+R is avoided because the browser reloads the page |
| Numpad + / - | Octave up / down (the transport Octave control does the same without a numpad) |
| Shift+arrows | Select a block |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy, cut, paste |
| Ctrl+Up / Ctrl+Down | Transpose the selection by a semitone |
| Ctrl+Shift+Up / Ctrl+Shift+Down | Transpose the selection by an octave |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo (200 steps, one step per user action) |
| MIDI keyboard | Enters notes (reuses `synth-studio-midi.js`) |

Rules that apply to the keyboard:

- Keys never fire while focus is in a text input.
- In edit mode, note entry writes the cell and advances by the edit step.
- With edit mode off, keys only jam (`play_note`).

### 5.4 Order list and song settings

- The order list holds up to 128 positions, with a pattern number per position.
- Order operations: insert, delete, duplicate.
- Song length and restart position are editable.
- Song settings: name (20 characters), channels (4, 6 or 8), initial speed and BPM.

### 5.5 Limits (ProTracker)

- 31 samples.
- Sample length up to 131,070 bytes.
- 64 patterns for M.K., or up to 100 for M!K!.
- 128 orders.

### 5.6 Sample editor

- Waveform canvas with zoom, selection, draggable loop markers, and loop on/off.
- Operations: crop, cut/copy/paste, silence, normalize, reverse, fade in/out, gain, halve rate (downsample), "tune to C-3".
- Import:
  - WAV (8/16/24-bit, float, any rate, stereo mixed to mono),
  - IFF 8SVX,
  - RAW signed 8-bit.
  - Everything is converted to signed 8-bit with TPDF dither.
- Export: WAV and IFF 8SVX.

### 5.7 Record instrument as sample

- The user picks a Synth Studio preset, a note and a length.
- The sound is rendered offline through the existing Synth Studio audio engine at 16,574 Hz (ProTracker C-3, period 214 PAL). The sample therefore plays at original pitch on C-3.
- The result is normalized, dithered to 8 bit, and put into the selected sample slot.

### 5.8 Sample browser

- Lists ST-01..ST-10 disks, with the list per disk and the original file names.
- A click previews the sample.
- "Use" puts the sample in the selected slot, with its IFF loop points.

### 5.9 Effect reference

- A panel with the ProTracker effects `0xy` to `Fxx` and `E0x` to `EFx`, each with a one-line explanation (i18n).

### 5.10 Files

- **Desktop file API:** open and save `.mod` through `ctx.openFileDialog` and `ctx.saveFileDialog`, as in `synth-studio-storage.js:212` and `:275`. Binary read and write. Default folder is Documents/Synth Studio.
- **Upload, download, drag-and-drop:** like RB-338, which only uses a hidden file input and a download (`synth-studio-rb338-sequencer.js:354-416`). Upload supports multi-select, so UADE companion files can come along.
- **Export:** WAV (song or pattern), and Send to Arrange (section 8).
- **No desktop-wide file association** for `.mod` in this project. `go.mod` has the extension `mod` and must not open in Synth Studio. `desktop-foundation.js:231` maps only `aurasynth` today.
- **Load** accepts 15-sample SoundTracker (no signature), M.K., M!K!, FLT4, FLT8, and 4CHN/6CHN/8CHN. MODs with more than 8 channels, and all other formats, open in the Player.
- **Save** writes canonical M.K., M!K!, 6CHN or 8CHN. A canonical file round-trips byte-identical.

### 5.11 Draft autosave

- The current editor module is stored in IndexedDB per window (max 4 MiB).
- On reopen, the user is offered a restore.
- A dirty marker appears in the header, like the rest of Synth Studio.

---

## 6. Player features

- Opens every supported file.
- Dispatch order:
  1. libopenmpt probe first,
  2. HVL/AHX magic (`"THX"` / `"HVL"`),
  3. otherwise UADE (content detection via UADE's own magic and `eagleplayer.conf`).
- **Multi-file formats** (e.g. TFMX `mdat.*` + `smpl.*`): when UADE asks for a companion file by name, the host reads it from the same Desktop folder through the file API, or, for an upload, takes it from the files selected together. A missing companion produces a clear message.
- **Info panel:** format, title, author/message text, channels, subsong count, duration (where known).
- **Transport:**
  - play, pause, stop,
  - subsong select,
  - seek where the engine supports it: libopenmpt yes; HVL and UADE allow subsong restart only, so the seek control is disabled,
  - loop on or off (`play.at_end` continue/stop; for UADE and HVL, song-end detection with a maximum of 15 minutes).
- **Read-only pattern view** for libopenmpt formats (`format_pattern_row_channel`), per-channel VU, and a master oscilloscope.
- **Settings:**
  - Amiga filter A500/A1200/off (libopenmpt `emulate_amiga_type`; UADE filter on/off; HVL not applicable),
  - stereo separation (all three engines).
- **Export:** WAV of the current subsong (max 15 minutes).
- **Open in Editor** for MODs with at most 8 channels.
- **Recent files** list in localStorage: paths only, 20 entries.

---

## 7. Content shipped

### 7.1 ST sample disks

- ST-01..ST-10 come from Aminet `mods/inst` (`st-NN.lha`).
- `scripts/build-tracker-samples.mjs` downloads them using a pinned URL and SHA-256.
- LHA is decoded inside the script (lh5/lh6), so no external tool is needed.
- IFF 8SVX is parsed properly (VHDR loop points and rate). RAW files are kept as signed 8-bit.
- Output:
  - `ui/js/vendor/tracker/st/st-NN.bin` (concatenated PCM),
  - `index.json` (disk, original name, offset, length, loop start and length, rate).
- Notice: no licence is stated upstream. The disks are shipped at the user's request, the same as RB-338's `Standard.rbm`.
- More disks can be added later by extending the list.

### 7.2 Demo modules

- Five original demo modules are built by `scripts/build-tracker-demos.mjs` from specs in `scripts/tracker-demos/*.mjs`, using the ST-01..ST-10 samples.
- Stored in `ui/js/desktop/apps/tracker-demos/*.mod` plus `demos.json`.
- Four 4-channel songs in typical Amiga styles (e.g. demoscene intro, 1992 rave, game title theme, chip ballad), and one 8-channel song.
- Loudness gate, like the RB-338 demos: -16 LUFS ±1, true peak at or below -1 dBTP. Rendered with `openmpt.wasm` in Node.

---

## 8. Arrange integration

- "Send to Arrange" renders the song or the current pattern into a new audio track (project v4).
- A new second kind for `clip.audio`:

  ```
  {kind:'tracker', song:<base64 .mod>, mode:'song'|'pattern', start, end, frames}
  ```

  It has the same field shape and role as kind `rb338`: `start`/`end` give the rendered span of the song, here in order units (song mode: `0` to the song length; pattern mode: `p` to `p+1`), and `frames` is the rendered length. The clip's place on the timeline is the clip's own `start`/`length`, as for RB-338. The module limit is 1 MiB instead of 512 KiB.
- The PCM is re-rendered deterministically by the tracker render Worker and cached as an AudioBuffer, exactly like RB-338 clips.
- Project version stays 4. Older code rejects the unknown kind with its existing error.
- A module over 1 MiB is refused with a clear message (section 11).

---

## 9. Code layout and licensing

### 9.1 JS files

Licence MIT unless noted.

| File | Responsibility |
|---|---|
| `synth-studio-tracker.js` | Panel, view switch, wiring |
| `synth-studio-tracker-model.js` | UMD, node-testable: MOD parse, serialize, validate, edit ops, undo |
| `synth-studio-tracker-editor.js` | Pattern grid, orders, keyboard |
| `synth-studio-tracker-samples.js` | Sample list, sample editor, import/export, browser, record-instrument |
| `synth-studio-tracker-player.js` | Player view |
| `synth-studio-tracker-host.js` | Engine loading, live engine, renderer, clip cache |
| `synth-studio-tracker-worklet.js` | AudioWorkletProcessor hosting the active engine |
| `synth-studio-tracker-worker.js` | Offline render |

Files stay focused. None should grow past about 800 lines.

### 9.2 GPL boundary

- `uade.wasm`, its glue and `uade-players.bin` are GPL-2.0-or-later, with `sources.zip`.
- AuraGo's JS talks to `uade.wasm` over the C ABI only.
- Notice wording follows the Strudel and RB-338 precedent: "the browser combination containing it follows GPL terms".
- Entries in `licences/THIRD_PARTY_NOTICES.md` for libopenmpt, HivelyTracker, UADE (plus bencodetools and eagleplayers), and the ST sample disks.

---

## 10. Integration points in existing code

These were verified by reading the code on 2026-12-04. Every file:line reference is kept.

### 10.1 Modes

- `ui/js/desktop/apps/synth-studio-workspace.js:3-4`: MODES and MODE_NAME, add `tracker`.
- `ui/js/desktop/apps/synth-studio-workspace.js:117-121`: RB-338 workbench section creation. Add a `data-tracker-panel` section the same way.
- `ui/js/desktop/apps/synth-studio-workspace.js:189-194`: panel show and hide, and the `options.onRb338` callback. Add `onTracker`.

### 10.2 Shortcuts

- `ui/js/desktop/apps/synth-studio.js:1321`: MODE_KEYS, add `'7':'tracker'`.
- `ui/js/desktop/apps/synth-studio.js:54`: MODE_HINTS, add `shortcuts_tracker`.
- `ui/js/desktop/apps/synth-studio.js:1336`: keyboard guard (`workspace.isRb338?.()`). The Tracker tab owns the keyboard the same way while it is shown.

### 10.3 Transport hiding

- `ui/css/desktop-app-synth-studio-modern.css:398-402`: transport hiding is CSS keyed on `data-mode`. Add the `data-mode=tracker` rules.

### 10.4 Mutual exclusion hooks

There is no central registry. Add the Tracker to each hook:

- `synth-studio.js:196`: Strudel beforePlay.
- `synth-studio.js:205`: RB-338 beforePlay.
- `synth-studio.js:824`: arrangement play.
- `synth-studio.js:842`: stop.
- `synth-studio.js:190` and `:200-210`: lazy `ensureRb338` pattern.
- `synth-studio.js:1349` and `:1373`: beforeunload and dispose (`isModified`, `dispose`).

### 10.5 Wasm loading precedent

From `ui/js/desktop/apps/synth-studio-rb338-host.js`:

- `:13-59`: versioned URLs via `AuraLazyAssets.versionedURL`, `WebAssembly.compile` on the main thread, and the module posted to the worklet with a bytes fallback on `DataCloneError`.
- `:63-74`: AudioContext created synchronously in the user gesture.
- `:172-180`: `addModule` and `AudioWorkletNode`.
- `:268-308`: lazy module Worker.
- `:376-492`: clip cache. `clipKey` at `:398-402` is RB-specific.

### 10.6 Audio clips

- `ui/js/desktop/apps/synth-studio-model.js:303-322`: `MAX_AUDIO_SONG_BYTES` and the `kind must be rb338` check are hard-coded. A schema change is needed for kind `tracker` with its own 1 MiB limit.
- `synth-studio.js:376-395`: creation (`sendToArrange`).
- `synth-studio.js:357-411`: clip panel and cache (`rbHost().clips.buffer`, `renderAudioClip`, with an "Edit" button that opens the owning tab).
- `synth-studio.js:1015-1020`: export (`audioBuffer` callback).
- All three places become kind-aware, dispatching by `clip.audio.kind`.

### 10.7 Assets and bundles

- `ui/js/desktop/core/module-loader.js:465-468`: Synth Studio styles and scripts list.
- `scripts/build-ui-bundles.js:144-150`: bundle definition. Add a `synth-studio-tracker.bundle.js` for the UI parts. The worklet and worker are fetched by URL only.
- `scripts/test-synth-studio-registration.mjs:29-45`: asserts asset paths. Extend it.
- `.gitattributes:61-66` marks wasm, zip, rbm and demo files as binary. Add `*.mod` demos and `.bin` sample packs.

### 10.8 Content Security Policy

- CSP already allows `'wasm-unsafe-eval'` (`internal/server/server.go:2398-2399` and `internal/server/server_routes_ui.go:27`).
- Workers and worklets load under `'self'`.
- The RB-338 Worker instantiates wasm with no imports (`synth-studio-rb338-worker.js:35`). The tracker worker and worklet must pass the WASI shim imports.

### 10.9 i18n

- Files: `ui/lang/desktop/<lang>.json`, keys `synthStudio.*`, 16 languages (cs, da, de, el, en, es, fr, hi, it, ja, nl, no, pl, pt, sv, zh).
- The tr helper is at `synth-studio.js:19`.
- Every new key goes into all 16 files.

### 10.10 Tests

- `ui/desktop_synth_studio_browser_test.go`: TestDesktopSynthStudioBrowser. Script order at `:23-28`. The RB-338 section at `:539-590` is the template.
- `scripts/test-synth-studio-rb338.mjs` is the Node template.
- `package.json:16`: `test:synth-studio` runs the Node tests.

### 10.11 Documentation

- `documentation/synth-studio.md`: mode list at `:15-20` changes from Alt+1..6 to Alt+1..7. Mode bullets at `:38-42`.
- `documentation/manuals/en/36-synth-studio.md`: mode list at `:30`, table at `:52-53`.
- `documentation/manuals/de/36-synth-studio.md`: the same changes as the English manual.
- `internal/audit/desktop_features_docs_test.go` needs no new chapter.

### 10.12 Licences

- `licences/THIRD_PARTY_NOTICES.md:16-49`: the Strudel and RB-338 sections are the template.

### 10.13 Vendor script precedent

- `scripts/build-rb338-vendor.mjs`: `--check` rebuilds and compares byte-for-byte. Also `--verify-sources`, export and size guards at `:27-30`, and the generated LICENSES.md at `:181-195`.
- The tracker build is split, because emscripten builds are long:
  - `--check`: fast hash, export and size verification against `manifest.json`.
  - `--rebuild-check`: full rebuild comparison.
  - `--verify-sources`: rebuilds `uade.wasm` from `sources.zip`.

---

## 11. Error handling

| Situation | Behaviour |
|---|---|
| Unsupported or corrupt file | Message names the file and says which engines tried. Nothing else changes |
| Engine load failure (wasm fetch or compile) | The Tracker tab shows a notice. The rest of Synth Studio keeps working |
| Autoplay blocked | The same click-to-start notice as RB-338 |
| Missing UADE companion file | Message names the expected file |
| Module too large for Send to Arrange (over 1 MiB) | Clear refusal message |
| Sample import: unsupported WAV encoding | Message names the file and the encoding. The sample slot stays unchanged |
| Sample import: too long | Truncated to 131,070 bytes, with a notice |

---

## 12. Testing

Lean, per the user's preference: only what is needed.

**Node:** `scripts/test-synth-studio-tracker.mjs`

- MOD parse, then serialize, must be byte-identical for:
  - the demo modules,
  - three hand-made edge files: a 15-sample SoundTracker file, an M!K! file with more than 64 patterns, and an 8CHN file.
- Engine smoke for `openmpt.wasm` and `hvl.wasm`:
  - render 5 seconds, output is non-silent,
  - SHA-256 golden for the demos,
  - HVL with a small self-built test tune.
- UADE smoke with one small self-built or clearly redistributable test module.
- Edit glue: set a cell, render, and the output changes.

**Vendor and sample checks:**

- `node scripts/build-tracker-vendor.mjs --check`
- `node scripts/build-tracker-samples.mjs --check`

**Browser:** extend TestDesktopSynthStudioBrowser:

- open the Tracker tab,
- load a demo and play it (analyser signal),
- enter a note by keyboard (model and engine both updated),
- open a non-MOD file in the Player and hear signal.

**Existing guards stay green:** `TestShippedWebAssetsLoadNothingExternal`, the i18n key test, and the docs test.

---

## 13. Delivery slices

Each slice is a plan of its own, or a section of the plan.

1. **Toolchain and engines:** emsdk, libopenmpt with edit glue, HVL, standalone wasm, Node smoke, vendor script, notices.
2. **Worklet host, MOD model and editor:** pattern grid, orders, sample list and inspector, keyboard and MIDI, undo, open and save, WAV export, drafts.
3. **Sample editor and sample disks:** sample editor, import and export, record-instrument, ST sample disks (download, conversion, browser).
4. **Player view:** libopenmpt and HVL formats, info, subsongs, read-only patterns, export.
5. **UADE:** go/no-go spike first. The core runs in-process and step-wise in wasm and renders one module. Then companion files, the eagleplayer bundle and the GPL `sources.zip`. If the spike fails, slices 1-4 ship and the user decides what happens next.
6. **Demo modules, Send to Arrange, docs, i18n, browser test, acceptance:** demo modules, Send to Arrange, `documentation/synth-studio.md` and the manual pages (if they exist), i18n in all UI languages, browser test, acceptance.

---

## 14. Risks

| Risk | Detail | Handling |
|---|---|---|
| UADE in-process port | No upstream web or emscripten build exists. The core normally runs as a separate process over IPC, and the web port must run it in-process and step-wise | Go/no-go spike is the first step of slice 5. If it fails, slices 1-4 ship and the user decides |
| Wasm exception handling in AudioWorklet | libopenmpt needs C++ exceptions, so it is built with `-fwasm-exceptions`. The engine runs inside the AudioWorkletGlobalScope | Support in current Chrome, Firefox and Safari is the premise. The browser test in section 12 checks the worklet path with an analyser signal |
| Asset size growth | The expected additions are about 9 MB of engines, players and sources, plus about 6-8 MB of ST sample disks (section 3.6) | The plan must measure and record actual sizes |
| ST disk copies possibly altered or damaged online | Some copies have a converted IFF header, so the header is played as sound data (noisy attack). Upstream states no licence | The converter parses 8SVX properly (VHDR loop points, rate). Disks ship at the user's request, the same as RB-338 `Standard.rbm` |
| libopenmpt internal API patch tied to a pinned version | The edit glue reaches the internal `CSoundFile` through a subclass of `module_ext_impl`. This depends on internal structure of a given release | The version is pinned, and the patch lives in `tools/tracker-wasm/patches/`. The patch must be checked on every version bump. The Node edit-glue test in section 12 catches breakage |

---

## 15. Out of scope (YAGNI)

- Editing formats other than MOD. XM, S3M, MED and the others are play-only.
- Pattern view for UADE and HVL formats.
- Shipping third-party modules. The rb-songs precedent applies: no licence, so own demos only.
- Online module archives and browsing (no external loads, per the user rule).
- True per-channel oscilloscopes. libopenmpt only reports per-channel VU.

---

## 16. Sources

- libopenmpt documentation: https://lib.openmpt.org/doc/
- libopenmpt security updates 0.8.9 / 0.7.21 / 0.6.30 / 0.5.44 / 0.4.56: https://lib.openmpt.org/libopenmpt/2026/08/19/security-updates-0.8.9-0.7.21-0.6.30-0.5.44-0.4.56/
- HivelyTracker: https://github.com/pete-gordon/hivelytracker
- UADE: https://zakalwe.fi/uade/
- UADE source repository: https://gitlab.com/uade-music-player/uade
- Aminet ST sample disks readme: https://aminet.net/mods/inst/st-01.readme
- emsdk: https://github.com/emscripten-core/emsdk
