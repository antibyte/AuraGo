# SID Studio mode for Synth Studio: design

This spec covers a new SID mode for Synth Studio. It has a GoatTracker-style editor for C64 SID music and a player for C64 `.sid` files, and both run as WebAssembly engines in the browser. It is sub-project 2 of 3: the Amiga Tracker (sub-project 1) is merged into local main as `b89965419`, and the Retro Speech instrument (TI-99, Votrax SC-01, SPO256-AL2) gets its own spec later.

Status: Design approved by the user on 2026-12-05 ("Write the spec"); implementation plan follows.

Amendment (2026-12-05, user licence decision L1 "Separate export module"): GoatTracker's Exomizer assembler (`src/asm/`) is licensed for non-commercial, non-profit use only. It and the relocator `greloc.c` therefore move out of `goat.wasm` into a third module, `goatexport.wasm` (GoatTracker code only, no SID emulation), which does every `.sid`/`.prg` export. Wherever this spec says the export runs "through `goat.wasm`" (sections 3, 7, 8, 12), read `goatexport.wasm`. `goat.wasm` keeps playback, jamming, `.sng` load and the one-pass song length. Plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) has the details and wins where it is more specific.

## 0. Decisions at a glance

| Topic | Decision |
|---|---|
| Look | Synth Studio style (graphite RTL-SDR hardware skin with LEDs, like the RB-338 and Tracker modes), SID-tracker layout |
| Placement | 8th mode tab "SID", internal mode id `sid`, Alt+8, with an Editor \| Player switch |
| Editor engine | GoatTracker 2.77 core (song model, C playroutine, relocator/exporter) compiled to wasm, with a new UI. 3 voices, one SID |
| Player engine | libsidplayfp 3.1.2 with the reSIDfp engine from libresidfp 1.3.0 |
| SID emulation | reSIDfp (libresidfp 1.3.0) in both engines, so the editor and the player sound the same |
| Editor formats | GoatTracker `.sng` (load GTS2-GTS5, save GTS5) and `.ins` instruments. Export `.sid` (PSID) and `.prg` |
| Player formats | PSID v1-v4, RSID v2-v4 (including 2SID/3SID), MUS/STR, PRG/P00 |
| Stereo | 3 voices only in the editor. 2SID/3SID files are play-only |
| C64 ROMs | KERNAL 901227-03 and BASIC 901226-01 are shipped. CHARGEN is not needed |
| Songs shipped | Five own demo songs AND a curated selection of 50 HVSC tunes. The user accepts the copyright risk |
| HVSC folder | If the user keeps an HVSC copy in the desktop files, the Player browses it with song lengths and STIL notes |
| Toolchain | emsdk 7.0.1 (already installed at `C:\dev\emsdk`), version pinned in `tools/sid-wasm/emsdk-version.txt` |
| Wasm ABI | Standalone wasm with a raw C ABI (`sd_*` exports), no emscripten JS glue, the small WASI shim from the Tracker |
| Arrange | New clip kind `sid` in the existing audio clip model. Project version stays 4. Limit 128 KiB per tune |
| Playback | SID, Tracker, Arrange, Strudel and RB-338 playback are mutually exclusive |
| Testing | Lean: Node tests, vendor and content checks, one browser test extension |
| Licensing | libsidplayfp and libresidfp GPL-2.0-or-later, GoatTracker GPL-2.0; GoatTracker's `src/asm/` (Exomizer) under Magnus Lind's non-commercial licence, compiled only into `goatexport.wasm`. All three wasm files ship with `sources.zip` and a byte-identical `--verify-sources` rebuild |

---

## 1. Context and decisions

### 1.1 The original request (German, 2026-12-04)

> synth studio soll einen amiga tracker editor und player haben für die klassischen amiga tracker dateien und einen sid editor und player für die c64 sid music. ausserdem soll ein retro speech modul vorhanden sein das man in synthstudio als instrument verwenden kann das ti99, vortrax und spo256al2 speech synthese emuliert mit frei wählbarem text

### 1.2 Inherited decisions (from the Tracker spec, `plans/2026-12-04-synth-studio-amiga-tracker-design.md` section 1.3)

- **Engines:** original emulators and players are compiled to WebAssembly. The user said "installiere alles nötige für wasm".
- **Look:** graphite Synth Studio skin.
- **Workflow:** subagent-driven and lean (maker implements, one combined reader review per plan, the controller runs the browser test).

### 1.3 User decisions for SID Studio (AskUserQuestion, 2026-12-05, do not re-ask)

| Topic | Decision |
|---|---|
| Editor engine | GoatTracker 2 (not SIDFactory II, not CheeseCutter) |
| C64 ROMs | Ship KERNAL + BASIC |
| Songs | Own demos AND an HVSC selection, accepting the copyright risk |
| Stereo | 3 voices only in the editor |
| Design | Approved as presented ("Write the spec") |

### 1.4 External facts (verified 2026-12-05 by web reads)

**libsidplayfp** (https://github.com/libsidplayfp/libsidplayfp)
- Latest release v3.1.2, 2026-10-25 (fix for an out-of-bounds read). Master is at an unreleased 3.2.0.
- Licence GPL-2.0-or-later. Build: autotools; bootstrapping from git needs the xa65 cross-assembler and submodules. C++11 minimum, configure prefers C++23/20/17.
- v3.0.0 (2026-05-02) dropped the old reSID engine and moved reSIDfp into the external library libresidfp. A light engine "sidlite" (based on cRSID) is built in.
- No required dependencies. MD5 comes from the bundled hashlib (MIT). emu8950 (MIT) is bundled. exSID/USBSID hardware back ends are optional and not built.
- Formats (v3.1.2): PSID v1-4, RSID v2-4, MUS/STR (bundled sidplayer), PRG, P00. 2SID/3SID through `secondSidAddress`/`thirdSidAddress`. Limitation: MUS data embedded in a PSID file is not supported.
- Options: `forceSidModel` 6581/8580; PAL, NTSC, OLD_NTSC, DREAN, PAL_M; `digiBoost` (8580); reSIDfp filter curve and range (6581), filter curve (8580), combined-waveform strength.
- ROMs: `setRoms(kernal, basic, character)`. Without a KERNAL the library builds a stub (IRQ/NMI handlers, RTS at the standard entry points). Without BASIC the bank stays empty, so BASIC tunes need the real BASIC ROM. The sidplayfp README: ROMs are optional and most tunes work without them, but compatibility is not guaranteed.
- Song lengths: `SidDatabase` reads HVSC `Songlengths.md5`; `lengthMs()` uses the full-file MD5.
- An existing port, `libsidplayfp-wasm` 1.1.1 (GPL-2.0-or-later, https://github.com/chrisgleissner/libsidplayfp-wasm), uses the emscripten runtime and is not used here. Its README claims RSID and BASIC tunes without ROMs render silence, which is a reason to ship the ROMs.

**libresidfp** (https://github.com/libsidplayfp/libresidfp): v1.3.0, 2026-11-13, GPL-2.0-or-later, autotools.

**GoatTracker 2** (https://sourceforge.net/projects/goattracker2/)
- Release 2.77, 2025-01-20. GPLv2 per SourceForge and the readme; "or later" is unverified, so GPL-2.0 is assumed.
- SVN trunk `goattrk2/trunk/src`; the Stereo variant is a separate copy under `gt2stereo/` and is not used.
- Editor UI files: `goattrk2.c`, `gdisplay.c`, `gconsole.c`, `gorder.c`, `gpattern.c`, `ginstr.c`, `gtable.c`, `ghelp.c` and `bme/` (SDL wrapper). These are NOT compiled.
- Song model: `gsong.c` loads GTS2-GTS5 (and v1 "GTS!"), saves GTS5. Instruments `.ins` GTI2-GTI5.
- Playback: `gplay.c` is a C reimplementation of the playroutine that writes a `sidreg[]` array once per frame. The editor never runs the 6502 player. `gsound.c` ticks it on an SDL timer and feeds `gsid.cpp` (bundled 0.16-era reSID and resid-fp).
- Export: `greloc.c` runs an in-process assembler (`asm/`, taken from Exomizer 2) over `player.s` or `altplayer.s` and writes SID, PRG or BIN.
- Coupling: every file includes `goattrk2.h` and shares globals; the makefile notes the source "is not ready" for linking without reSID.
- Instrument model: ADSR plus wave, pulse, filter and speed tables (the speed table serves vibrato, portamento and funktempo).

**HVSC** (https://www.hvsc.c64.org/)
- Latest release #85, 2026-06-28, 61,157 SID files; the full archive is about 81 MiB as 7z. Single files are served under `https://www.hvsc.c64.org/download/C64Music/...`.
- Terms: all tunes are copyrighted; the HVSC team cannot grant licences; use beyond private enjoyment is subject to copyright law. There is no redistribution licence. The user accepts this risk for a curated selection.
- `Songlengths.md5`: INI style, `[Database]`, then `<md5 of the whole file>=m:ss[.SSS] ...`, one entry per subtune.

**C64 ROMs**
- VICE ships `data/C64/kernal-901227-03.bin`, `basic-901226-01.bin` and `chargen-901225-01.bin`, with the note that the ROMs are copyright Commodore Business Machines. Cloanto's knowledge base says CBM 8-bit ROMs are distributed only under licence. The user accepts this risk, the same as for the speech ROMs and RB-338 `Standard.rbm`.

**Other browser SID players (not used)**
- websid/Tiny'R'Sid: CC BY-NC-SA 4.0, not open source.
- jsSID: GPL-2.0, JavaScript, not the reference emulation.

---

## 2. Placement

- An 8th mode tab "SID" (internal mode id `sid`, Alt+8) in the graphite Synth Studio skin. The mode bar already scrolls horizontally at narrow widths (`ui/css/desktop-app-synth-studio-modern.css:234-235`, `:1206`), so an 8th tab fits.
- Own CSS file `ui/css/desktop-app-synth-studio-sid.css` with `ss-sd-*` classes (never `cc-`).
- Two views inside the tab, selected by a segmented switch:
  - **Editor** (GoatTracker song).
  - **Player** (all `.sid` formats).
- Like Strudel, RB-338 and Tracker, the tab hides the global arrangement transport.
- SID playback, Tracker, Arrange, Strudel and RB-338 playback are mutually exclusive. Starting one stops the others.
- The Tracker Player recognises PSID/RSID files by their magic and offers "Open in SID Studio" instead of failing.

---

## 3. Engines and build

### 3.1 Engines

| Engine | File | Licence | Role |
|---|---|---|---|
| libsidplayfp 3.1.2 + libresidfp 1.3.0 + AuraGo glue | `sidplay.wasm` | GPL-2.0-or-later | Player view, Arrange clip rendering, demo/HVSC checks in Node |
| GoatTracker 2.77 core (`gsong.c`, `gplay.c`, `greloc.c`, `asm/`, `player.s`, `altplayer.s`) + libresidfp 1.3.0 + AuraGo glue | `goat.wasm` | GPL-2.0 | Editor playback, jamming, `.sng` load, `.sid`/`.prg` export |

- libsidplayfp is built with the reSIDfp engine only. sidlite and the hardware back ends are not built.
- `goat.wasm` replaces GoatTracker's `gsid.cpp` and its bundled reSID with a small wrapper around libresidfp 1.3.0, so both engines use the same emulation and the same filter settings.

### 3.2 Toolchain and sources

- emsdk 7.0.1 is already installed at `C:\dev\emsdk` (from the Tracker work). Version pinned in `tools/sid-wasm/emsdk-version.txt`.
- Sources pinned by URL and SHA-256 in `tools/sid-wasm/sources.json`:
  - libsidplayfp v3.1.2 release tarball (the release tarball carries the generated files; xa65 is only needed if the plan finds a generated file missing),
  - libresidfp v1.3.0 release tarball,
  - GoatTracker 2.77 release archive from SourceForge (contains `src/`).
- Patches in `tools/sid-wasm/patches/`, glue in `tools/sid-wasm/glue/`.
- The build compiles explicit source lists with `emcc`/`em++` (no autotools run), as the Tracker build does. Generated headers that configure would write (`config.h`, `sidversion.h`) are checked-in glue files.
- Downloads are cached in `%USERPROFILE%\.cache\aurago-sid-wasm\dl\` and reused by `fetchVerified`, as for the Tracker.

### 3.3 Build script and vendor artefacts

`scripts/build-sid-vendor.mjs` follows `scripts/build-tracker-vendor.mjs`. It:

- downloads the pinned sources and verifies their hashes,
- applies the patches and builds both wasm files,
- copies the artefacts to `ui/js/vendor/sid/`, together with:
  - `manifest.json` (versions, SHA-256, sizes, export lists),
  - `LICENSES.md` and the licence texts in `licenses/`,
  - `sources.zip`, the corresponding source for both GPL wasm files (all compiled sources, patches, glue, build script, `emsdk-version.txt`).

Modes, as for the Tracker:

- `--check`: fast hash, export and size verification against `manifest.json`.
- `--rebuild-check`: full rebuild and byte comparison.
- `--verify-sources`: rebuilds both wasm files from `sources.zip` alone and compares them byte for byte.

### 3.4 Wasm shape

- Standalone wasm, raw C ABI (`sd_*` exports), no emscripten JS glue, so both engines can be instantiated inside the AudioWorkletGlobalScope like the Tracker engines.
- The WASI shim from the Tracker (`fd_write`, clock, `proc_exit`) is reused. File access inside the engines (GoatTracker's `fopen` in `gsong.c` and `greloc.c`) goes to a small in-memory VFS in the glue, the same idea as the UADE VFS.
- An engine whose compiled sources use C++ exceptions is built with `-fwasm-exceptions`, like libopenmpt; the plan finds out with a first build without exception support. The glue catches every exception at the ABI boundary and returns an error code.

### 3.5 Loading and rendering

- Engines load lazily: the Editor loads `goat.wasm`, the Player and Arrange load `sidplay.wasm`.
- Rendering happens at the AudioContext's own sample rate. reSIDfp is clocked at the C64 clock (PAL 985,248 Hz, NTSC 1,022,727 Hz) and resampled by reSIDfp itself.
- `goat.wasm` steps `gplay.c` once per frame (50 Hz PAL, 60 Hz NTSC, or the song's multispeed) and writes the changed SID registers into reSIDfp between frames, the way `gsound.c` does.

### 3.6 Expected size

| Asset | Expected size |
|---|---|
| `sidplay.wasm` | about 0.6-1 MB |
| `goat.wasm` | about 0.3-0.5 MB |
| `sources.zip` | about 2-3 MB |
| ROMs | 16 KB |
| HVSC selection | about 0.3 MB |
| Demo songs | under 0.1 MB |

The plan must measure and record the actual sizes.

---

## 4. Editor engine: the AuraGo glue for GoatTracker

- Our own C file (`tools/sid-wasm/glue/goat_glue.c`) is compiled together with GoatTracker's core files. It defines the UI globals that the core files expect from `goattrk2.c` and the other UI files (cursor state, flags, display callbacks) as inert stubs.
- It exposes these operations:
  - load song bytes (`.sng` GTS2-GTS5 via `gsong.c` through the VFS),
  - set pattern cell (pattern, row, note, instrument, command, data),
  - set order list entry per voice (pattern number, transpose, repeat, end/loop markers),
  - set instrument fields (ADSR, wave/pulse/filter table pointers, vibrato, gate timer, first wave, name),
  - set table entry (wave, pulse, filter, speed table; left and right byte),
  - set song settings (subtune count, tempo, PAL/NTSC frame rate and multispeed, hard restart),
  - play song from order position, play pattern, play from cursor row, stop,
  - jam a note with an instrument on a voice (GoatTracker's test-note behaviour),
  - voice mute,
  - read playback state (per voice: order position, pattern, row; the 25 SID registers for the register view),
  - compute the length of one pass of a subtune (stepping the playroutine without audio until every voice's order list has wrapped to its loop position, capped at 15 minutes), for Send to Arrange and WAV export,
  - export `.sid` (PSID, with load/init/play addresses from the relocator) and `.prg` via `greloc.c`, returning the bytes from the VFS,
  - set SID model 6581/8580 and filter settings (passed to libresidfp).
- Structural changes (adding or removing patterns, subtunes or instruments) reload the song from the serialized GTS5 bytes at the current position.
- All commands are applied between render quanta in the worklet. The worklet is single-threaded, so no locking is needed.
- The JS song model is the source of truth in the editor, and the engine mirrors it, as in the Tracker. The JS model also writes GTS5 itself, so saving never needs the engine.

---

## 5. Editor features

### 5.1 Layout

Synth Studio style:

- **Toolbar:** New, Open, Save, Save as, Export SID, Export PRG, Export WAV, Send to Arrange, Demos menu, Editor\|Player switch.
- **Transport strip:** Play song, Play pattern, Play from cursor, Stop, Edit/record LED key, subtune selector, POS/PAT/ROW display per voice, Tempo, Octave, Edit step, PAL/NTSC, SID model 6581/8580, volume.
- **Left:** three order lists side by side, one per voice.
- **Centre:** pattern grid with three voice columns (each showing its current pattern), voice headers with number, mute/solo and gate LED.
- **Right:** instrument list and instrument inspector.
- **Bottom:** collapsible area with tabs: Tables (wave, pulse, filter, speed) | Register view | Command reference.

### 5.2 Order lists

- One order list per voice, as in GoatTracker: pattern numbers, transpose entries, repeat entries, and the end marker with its loop position.
- Operations: insert, delete, duplicate, set loop position.
- Each subtune has its own three order lists. The subtune selector switches between them.

### 5.3 Pattern grid

- Patterns of variable length (GoatTracker's limit, see 5.7). Each voice plays its own pattern, so the three columns can show different patterns.
- Each cell shows note (or rest, key off, key on), instrument, command and data.
- Follow playback, a current-row bar, and a row highlight every 4 or 16 rows (setting).

### 5.4 Keyboard

GoatTracker's note layout, which matches the Tracker's ProTracker layout (lower row octave n, upper row octave n+1). The Tracker keyboard rules apply unchanged:

| Key(s) | Action |
|---|---|
| Z S X D C V G B H N J M | Notes of octave n |
| Q 2 W 3 E R 5 T 6 Y 7 U, I 9 O 0 P | Notes of octave n+1 and n+2 |
| Hex digits | Instrument, command and data columns |
| Arrow keys, Tab/Shift+Tab, PgUp/PgDn, Home/End | Move the cursor, next/previous voice, 16 rows, first/last row |
| Delete / Insert / Backspace | Clear field / insert row / delete row |
| Space / Shift+Space | Play-stop / play pattern |
| Esc | Edit/record mode on or off (popover first) |
| Numpad + / - | Octave up / down |
| Shift+arrows, Ctrl+C/X/V | Block select, copy, cut, paste |
| Ctrl+Up/Down, Ctrl+Shift+Up/Down | Transpose a semitone / an octave |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo (200 steps, one per user action) |
| MIDI keyboard | Enters notes (reuses `synth-studio-midi.js`) |

Keys never fire while focus is in a text input. In edit mode a note writes the cell and advances by the edit step; with edit mode off, keys only jam.

### 5.5 Instruments

- Up to GoatTracker's instrument limit (see 5.7). Inspector fields: name, Attack/Decay, Sustain/Release, wave table pointer, pulse table pointer, filter table pointer, vibrato parameter (speed table pointer) and vibrato delay, gate timer and hard restart flags, first-frame wave.
- Load and save single instruments as `.ins` (GTI5; GTI2-GTI4 load).
- An ADSR curve preview drawn from the four values.

### 5.6 Tables

- Four table editors (wave, pulse, filter, speed), each a list of left/right byte pairs with jump entries, as in GoatTracker.
- The table row that an instrument points to is highlighted when the instrument is selected.
- During playback each table shows its current read position per voice.

### 5.7 Limits

The limits are GoatTracker 2.77's own (patterns, pattern length, instruments, subtunes, table length, order list length), taken from its `gcommon.h`. The plan records the exact values, and the JS model enforces the same ones, so every song the editor writes also loads in GoatTracker 2.77.

### 5.8 Register view

- A live view of the SID registers per voice: note name and frequency, waveform bits (triangle, saw, pulse, noise, test, ring, sync, gate), pulse width, ADSR, plus filter cutoff, resonance, routing and mode, and master volume.
- A gate LED per voice, and one master oscilloscope.
- The same view is used in the Player (section 6).

### 5.9 Command reference

- A panel with GoatTracker's pattern commands `0` to `F`, each with a one-line explanation (i18n).

### 5.10 Files

- **Desktop file API:** open and save `.sng` through `ctx.openFileDialog` and `ctx.saveFileDialog` (as the Tracker does), binary read and write. Default folder Documents/Synth Studio.
- **Upload, download, drag-and-drop:** as in the Tracker (`synth-studio-tracker-files.js`).
- **Export:** `.sid` and `.prg` through the engine's relocator; WAV of the current subtune (duration as in section 8); Send to Arrange (section 8).
- **No desktop-wide file association** for `.sng` or `.sid`, consistent with the Tracker.
- **Load** accepts GTS2-GTS5 and "GTS!". **Save** writes GTS5. A GTS5 file written by the editor round-trips byte-identical.
- The readme terms for the player routine embedded in exported `.sid`/`.prg` files are checked in the plan and repeated in the docs.

### 5.11 Draft autosave and close guard

- The current song is stored in IndexedDB per window session key (max 1 MiB), as the Tracker does after `e78d82374`.
- On reopen, the user is offered a restore. A dirty marker appears in the header.
- Closing the window with unsaved editor changes asks first (`sd_close_confirm`), through the same `guardClose` hook as the Tracker and RB-338.

---

## 6. Player features

- Opens PSID v1-v4, RSID v2-v4 (including 2SID/3SID), MUS/STR, PRG and P00 through `sidplay.wasm`.
- **ROMs:** the shipped KERNAL and BASIC are passed to `setRoms` on every load. CHARGEN is passed as empty.
- **Info panel:** title, author, released (from the PSID header), file format and version, load/init/play addresses, SID model and clock from the header, number of SIDs, subtune count, current subtune, duration.
- **STIL notes:** shown for the shipped tunes, and for tunes from a user HVSC folder that contains `DOCUMENTS/STIL.txt`.
- **Song lengths:** from the shipped lengths for the shipped tunes; for other files from `DOCUMENTS/Songlengths.md5` of a user HVSC folder when present; otherwise a duration field (default 3 minutes, max 15 minutes). The MD5 is the full-file MD5, computed by the engine (`sd_md5`).
- **Transport:** play, pause, stop, subtune select (previous/next and list), no seek (sidplay renders from the subtune start), loop on or off at the song length.
- **Settings:** SID model auto/6581/8580, clock auto/PAL/NTSC, 6581 filter curve and 8580 filter curve sliders (reSIDfp), digi boost (8580), voice mutes (3 voices per SID).
- **Register view and master oscilloscope** (section 5.8), for the first SID; a selector shows SID 2 and 3 for multi-SID tunes.
- **HVSC browser:** "Open folder" points at any folder in the desktop files. If it contains `C64Music/` (or is `C64Music/`), the Player lists composers and tunes, with search by file name, author and title (read from the headers on demand), and loads `Songlengths.md5` and `STIL.txt` from `DOCUMENTS/`. Without `C64Music/` the folder is listed as plain files.
- **Shipped selection:** a "Classics" list of the shipped HVSC tunes and a "Demos" list of the own demo songs (exported to `.sid` at build time).
- **Export:** WAV of the current subtune (song length, max 15 minutes).
- **Open in Editor:** only for the own demo songs (their `.sng` ships alongside). Arbitrary `.sid` files contain compiled 6502 code and cannot be opened in the editor; the button is hidden for them.
- **Recent files** list in localStorage: paths only, 20 entries.

---

## 7. Content shipped

### 7.1 C64 ROMs

- `kernal-901227-03.bin` and `basic-901226-01.bin` (8 KiB each) from the VICE source tree (`data/C64/`, pinned commit of the GitHub mirror `VICE-Team/svn-mirror`), with pinned SHA-256.
- Stored in `ui/js/vendor/sid/roms/`.
- Notice: copyright Commodore Business Machines; distributed only under licence according to Cloanto; shipped at the user's request, the same as the speech ROMs and RB-338 `Standard.rbm`.

### 7.2 HVSC selection

- 50 classic tunes from HVSC #85, picked in the plan by these rules:
  - a spread of composers and eras (for example Rob Hubbard, Martin Galway, Ben Daglish, Jeroen Tel, Tim Follin, Chris Hülsbeck, Matt Gray, David Whittaker, Laxity, Drax, and modern scene composers),
  - mostly PSID, plus at least two RSID tunes, one BASIC tune (which needs the BASIC ROM) and one 2SID tune, so the Player's paths are all exercised,
  - one file per tune, no file over 64 KiB.
- `scripts/build-sid-content.mjs` fetches each file from `https://www.hvsc.c64.org/download/C64Music/<path>` with a pinned SHA-256 (no 7z archive needed), and extracts their `Songlengths.md5` entries and STIL entries from the HVSC #85 documents (also pinned).
- Output:
  - `ui/js/vendor/sid/hvsc/<flattened path>.sid`,
  - `ui/js/vendor/sid/hvsc/index.json` (HVSC path, title, author, released, subtunes, lengths in ms, STIL text, SHA-256).
- Notice: all tunes are copyrighted by their authors; HVSC grants no licence; shipped at the user's request. The notice names HVSC and lists every composer.
- `--check` verifies the files against `index.json` without downloading.

### 7.3 Demo songs

- Five original GoatTracker songs, built by `scripts/build-sid-demos.mjs` from specs in `scripts/sid-demos/*.mjs`. The specs describe instruments, tables, order lists and patterns; the script writes GTS5 through the JS model and exports `.sid` through `goat.wasm` in Node.
- Styles typical for the C64: game title theme, demoscene intro, arpeggio-heavy chip ballad, filter-sweep bass groove, and a short jingle.
- Stored in `ui/js/desktop/apps/sid-demos/*.sng`, `*.sid` and `demos.json`.
- Loudness gate, like the Tracker demos: -16 LUFS ±1 and true peak at or below -1 dBTP, rendered through `sidplay.wasm` in Node.

---

## 8. Arrange integration

- "Send to Arrange" renders a subtune into a new audio track (project v4).
  - From the Editor: the song is exported to `.sid` by `goat.wasm`, then the clip stores that `.sid`.
  - From the Player: the loaded `.sid` and the current subtune.
- A new third kind for `clip.audio`:

  ```
  {kind:'sid', song:<base64 .sid>, subtune, start, end, frames}
  ```

  `start`/`end` are milliseconds from the subtune start (`0` to the song length, max 900,000). `frames` is the rendered length. The clip's place on the timeline is the clip's own `start`/`length`, as for the other kinds.
- Duration: the song length (shipped lengths, a user Songlengths entry, or for editor songs one pass of the order lists as computed by `goat.wasm`), otherwise the duration field.
- The PCM is re-rendered deterministically by the SID render Worker and cached as an AudioBuffer, exactly like Tracker clips (including the pending-wait and pruning fixes of `303aaaa3d` and `93dbb9bed`).
- Project version stays 4. Older code rejects the unknown kind with its existing error.
- A `.sid` over 128 KiB is refused with a clear message.

---

## 9. Code layout and licensing

### 9.1 JS files

Licence MIT unless noted. Files stay focused; none should grow past about 800 lines.

| File | Responsibility |
|---|---|
| `synth-studio-sid.js` | Panel, view switch, wiring (bundle) |
| `synth-studio-sid-abi.js` | Wasm ABI wrappers and WASI shim use, shared by worklet, worker and Node (loaded separately, like the Tracker ABI) |
| `synth-studio-sid-model.js` | UMD, node-testable: GTS2-GTS5 parse, GTS5 serialize, validate, edit ops, undo; PSID/RSID header parse; Songlengths and STIL parse |
| `synth-studio-sid-editor.js` | Order lists, pattern grid, keyboard (bundle) |
| `synth-studio-sid-instruments.js` | Instrument list and inspector, table editors, command reference (bundle) |
| `synth-studio-sid-player.js` | Player view, HVSC browser, info, STIL (bundle) |
| `synth-studio-sid-regs.js` | Register view and oscilloscope, shared by both views (bundle) |
| `synth-studio-sid-files.js` | Open, save, upload, download, drag-and-drop, drafts, recent files (bundle) |
| `synth-studio-sid-host.js` | Engine loading, live engine, renderer, clip cache (loaded separately, like the Tracker host) |
| `synth-studio-sid-worklet.js` | AudioWorkletProcessor hosting the active engine |
| `synth-studio-sid-worker.js` | Offline render (Arrange clips, WAV export) |

Bundle: `ui/js/desktop/bundles/synth-studio-sid.bundle.js` for the parts marked "bundle".

### 9.2 GPL boundary

- `sidplay.wasm` (GPL-2.0-or-later) and `goat.wasm` (GPL-2.0) with their glue are covered by `sources.zip`.
- AuraGo's JS talks to both over the C ABI only.
- Notice wording follows the Strudel, RB-338 and Tracker precedent: "the browser combination containing it follows GPL terms".
- The plan verifies the licence of GoatTracker's `asm/` directory (from Exomizer 2) and lists it separately if it differs.
- Entries in `licences/THIRD_PARTY_NOTICES.md` for libsidplayfp, libresidfp, GoatTracker 2, the C64 ROMs and the HVSC selection.

---

## 10. Integration points in existing code

Verified by reading the code on 2026-12-05 (local main after `b89965419` and the RB-338 fixes). The Tracker additions are the template everywhere.

### 10.1 Modes

- `ui/js/desktop/apps/synth-studio-workspace.js:3-4`: MODES and MODE_NAME, add `sid`.
- `synth-studio-workspace.js:123-127`: Tracker section creation. Add a `data-sid-panel` section (`ss-sd-workbench`) the same way.
- `synth-studio-workspace.js:201-205`: panel show and hide and the `options.onTracker` callback. Add `onSid`.
- `synth-studio-workspace.js:333-336`: exported `tracker` and `isTracker`. Add `sid` and `isSid`.

### 10.2 Shortcuts and keyboard

- `ui/js/desktop/apps/synth-studio.js:1366`: MODE_KEYS, add `'8':'sid'`.
- `synth-studio.js:54`: MODE_HINTS, add `shortcuts_sid`.
- `synth-studio.js:1383`: keyboard guard (`workspace.isTracker?.()`). The SID tab owns the keyboard the same way while it is shown.

### 10.3 Transport hiding

- `ui/css/desktop-app-synth-studio-modern.css:403-405`: `data-mode=tracker` rules. Add the same rules for `data-mode=sid`.

### 10.4 Mutual exclusion and lifecycle hooks

- `synth-studio.js:191`: `onTracker`, add `onSid` with a lazy `ensureSid` like `ensureTracker` (`:215-226`, including the restored-tab path at `:226`).
- `synth-studio.js:197` (Strudel beforePlay), `:208` (RB-338 beforePlay), `:869` (arrangement play), `:887` (stop): add `sid?.stop?.()`. The SID panel's own beforePlay stops the others, as the Tracker's does.
- `synth-studio.js:1396`: beforeunload, add `sid?.isModified?.()`.
- `synth-studio.js:1399-1402`: close guard, add `sid?.guardClose`.
- The SID panel's create call uses the session key as `windowId`, like the Tracker after `e78d82374`.
- `ui/js/desktop/apps/synth-studio-tracker-player.js`: the Player's dispatch (libopenmpt probe, HVL magic, UADE) gets a PSID/RSID magic check first, which offers "Open in SID Studio" and hands the bytes to the SID Player.

### 10.5 Audio clips

- `ui/js/desktop/apps/synth-studio-model.js:305-306` and `:314`: per-kind limits and the kind check. Add `sid: {bytes: 128 * 1024, label: '128 KiB', maxEnd: 900000}` and extend the error message.
- `synth-studio.js:374`: `CLIP_KINDS`, add `sid` with its host, track name and i18n keys.
- `synth-studio.js:451`: the clip "Edit" button opens the owning tab. For `sid` it opens the SID Player with the clip's `.sid` and subtune.

### 10.6 Assets and bundles

- `ui/js/desktop/core/module-loader.js:401-402`: add `desktop-app-synth-studio-sid.css` and the scripts `synth-studio-sid-abi.js`, `synth-studio-sid-model.js`, `synth-studio-sid-host.js`, `bundles/synth-studio-sid.bundle.js`, before `synth-studio.js`.
- `scripts/build-ui-bundles.js:152`: add the `synth-studio-sid.bundle.js` definition after the Tracker bundle. The worklet and worker are fetched by URL only.
- `scripts/test-synth-studio-registration.mjs:30` and `:47`: extend the asserted asset paths.
- `.gitattributes:67-72`: add `tools/sid-wasm/** text eol=lf`, `ui/js/vendor/sid/*.wasm`, `*.zip`, `roms/*.bin`, `hvsc/*.sid` and `ui/js/desktop/apps/sid-demos/*.{sng,sid}` as binary.

### 10.7 Wasm hosting precedent

- `ui/js/desktop/apps/synth-studio-tracker-host.js`: engine loading (versioned URLs, compile on the main thread, module posted to the worklet with a bytes fallback), AudioContext creation in the user gesture, render Worker, clip cache with owners, pending wait and pruning. `synth-studio-sid-host.js` follows it.
- `tools/tracker-wasm/` (`emsdk-version.txt`, `sources.json`, `exports-*.txt`, `glue/`, `patches/`) is the layout template for `tools/sid-wasm/`.
- `scripts/build-tracker-vendor.mjs:64-69`: the `--check` / `--rebuild-check` / `--verify-sources` modes.

### 10.8 Content Security Policy

- CSP already allows `'wasm-unsafe-eval'`; workers and worklets load under `'self'`. No change.

### 10.9 i18n

- `ui/lang/desktop/<lang>.json`, keys `synthStudio.*` with an `sd_` prefix, 16 languages (cs, da, de, el, en, es, fr, hi, it, ja, nl, no, pl, pt, sv, zh). Every new key goes into all 16 files.

### 10.10 Tests

- `ui/desktop_synth_studio_browser_test.go:22-23`: styles and script order; `:592` onward: the Tracker section is the template.
- `scripts/test-synth-studio-tracker.mjs` is the Node template; `package.json` `test:synth-studio` gets `scripts/test-synth-studio-sid.mjs`.

### 10.11 Documentation

- `documentation/synth-studio.md:15-19` (mode list, Alt+1..7 becomes Alt+1..8) and `:43-45` (mode bullets): add SID.
- `documentation/manuals/en/36-synth-studio.md:18`, `:31`, `:34`, `:38`, and the same places in `documentation/manuals/de/36-synth-studio.md`: add a "SID Studio" chapter section, the mode list entry and the clip kind.
- `ui/js/desktop/apps/AGENTS.md` and `scripts/AGENTS.md`: the new files and scripts.

### 10.12 Licences

- `licences/THIRD_PARTY_NOTICES.md:51`, `:73`, `:84`: the Tracker sections are the template.

---

## 11. Error handling

| Situation | Behaviour |
|---|---|
| Unsupported or corrupt file | Message names the file and the reason (bad magic, bad header, load error from the engine). Nothing else changes |
| Engine load failure (wasm fetch or compile) | The SID tab shows a notice. The rest of Synth Studio keeps working |
| Autoplay blocked | The same click-to-start notice as RB-338 and Tracker |
| `.sng` from a newer or unknown format | Message names the file and the found header. The current song stays |
| RSID or BASIC tune that still fails | The tune plays silence; the info panel shows "needs a full C64 environment", no crash |
| `.sid` over 128 KiB for Send to Arrange | Clear refusal message |
| HVSC folder without `Songlengths.md5` or `STIL.txt` | The browser works; lengths fall back to the duration field, STIL is hidden |
| Export failure in the relocator (song too large for memory) | Message with the relocator's reason; the song stays unchanged |

---

## 12. Testing

Lean, per the user's preference: only what is needed.

**Node:** `scripts/test-synth-studio-sid.mjs`

- GTS5 parse, then serialize, must be byte-identical for the demo songs and for one hand-made edge file at the GoatTracker limits; a GTS2 or GTS4 file loads.
- PSID/RSID header parse for the shipped HVSC selection; Songlengths and STIL parse for their entries.
- Engine smoke for `sidplay.wasm`: render 5 seconds of a demo `.sid`, the RSID tunes and the BASIC tune with ROMs; output is non-silent; SHA-256 golden for the demos.
- Engine smoke for `goat.wasm`: load a demo `.sng`, render 5 seconds, non-silent; set a pattern cell, render, output changes; export `.sid`, and `sidplay.wasm` plays the export (non-silent).

**Vendor and content checks:**

- `node scripts/build-sid-vendor.mjs --check`
- `node scripts/build-sid-content.mjs --check`
- `node scripts/build-sid-demos.mjs --check`
- `node scripts/build-sid-vendor.mjs --verify-sources` once in acceptance.

**Browser:** extend TestDesktopSynthStudioBrowser:

- open the SID tab,
- load a demo song and play it (analyser signal),
- enter a note by keyboard (model and engine both updated),
- switch to the Player, play a shipped HVSC tune and hear signal,
- Send to Arrange creates a `sid` clip.

**Existing guards stay green:** `TestShippedWebAssetsLoadNothingExternal`, the i18n key tests, the docs tests, `go vet ./ui`, the assetpack test.

---

## 13. Delivery slices

Each slice is a plan of its own, or a section of a plan.

1. **Toolchain and engines:** go/no-go spike first: GoatTracker's core files build to wasm with stubbed UI globals, load a `.sng`, render sound, and export a `.sid` that `sidplay.wasm` plays. Then libsidplayfp and libresidfp without autotools, both standalone wasm files, glue, Node smoke, vendor script, `sources.zip`, `--verify-sources`, notices. If the GoatTracker spike fails, the Player slices ship and the user decides how the editor continues.
2. **Worklet host, song model and editor:** order lists, pattern grid, keyboard and MIDI, undo, open and save `.sng`, exports, WAV, drafts and close guard.
3. **Instruments, tables, register view, command reference.**
4. **Player view:** formats, ROMs, info, subtunes, settings, song lengths, STIL, HVSC folder browser, export.
5. **Content:** ROMs, HVSC selection, demo songs with the loudness gate.
6. **Send to Arrange, docs, i18n, browser test, acceptance.**

---

## 14. Risks

| Risk | Detail | Handling |
|---|---|---|
| GoatTracker core coupled to its UI | All files share globals from `goattrk2.h`; the makefile itself says the source is not ready to link without parts of the UI | Go/no-go spike as the first step of slice 1. The glue stubs the UI globals. One song per engine instance matches GoatTracker's global design |
| libsidplayfp without autotools | The release tarball should carry the generated files; configure-written headers must be supplied by the glue | The plan checks the tarball first; xa65 is built only if a generated file is missing. `--verify-sources` proves the build is reproducible |
| RSID timing | Some RSID tunes depend on exact CIA/VIC timing and real ROM code | Real KERNAL and BASIC are shipped; the selection includes RSID and BASIC tunes, so the Node smoke catches regressions |
| Copyright of HVSC tunes and C64 ROMs | No redistribution licence exists for either | The user accepts the risk; notices name the rights holders; the build fetches with pinned hashes so the set is known exactly |
| Two engines with one emulation | `goat.wasm` replaces GoatTracker's bundled reSID with libresidfp 1.3.0, so the editor may sound slightly different from GoatTracker 2.77 itself | Intentional: the editor then sounds like the exported `.sid` in the Player. The Node test plays the export through `sidplay.wasm` |
| CPU in the AudioWorklet | reSIDfp clocks a 1 MHz chip model in real time | One SID per editor instance; the Player runs up to three for 3SID tunes. The browser test runs on the developer machine; the plan measures the render time of 1 second of audio |

---

## 15. Out of scope (YAGNI)

- Stereo (2SID, 6-voice) editing; GoatTracker Stereo.
- Editing SIDFactory II, CheeseCutter, SID-Wizard or other editor formats; turning arbitrary `.sid` files back into editable songs.
- SID as a live instrument in Sound mode.
- Real SID hardware (exSID, USBSID).
- Per-voice oscilloscopes (would need extra emulation copies); the register view covers per-voice activity.
- Downloading HVSC or anything else at runtime (no external loads, per the user rule). Users bring their own HVSC copy.
- A desktop-wide file association for `.sid` or `.sng`.

---

## 16. Sources

- libsidplayfp: https://github.com/libsidplayfp/libsidplayfp (README, NEWS.md, `src/sidplayfp/sidplayfp.h`, `src/c64/Banks/SystemROMBanks.h`, `src/utils/SidDatabase.h`)
- libresidfp: https://github.com/libsidplayfp/libresidfp
- sidplayfp player README (ROMs): https://github.com/libsidplayfp/sidplayfp
- libsidplayfp-wasm (not used): https://github.com/chrisgleissner/libsidplayfp-wasm
- GoatTracker 2: https://sourceforge.net/projects/goattracker2/
- HVSC: https://www.hvsc.c64.org/ and https://www.hvsc.c64.org/download/C64Music/DOCUMENTS/Songlengths.faq
- VICE (ROM files): https://github.com/VICE-Team/svn-mirror
- Cloanto, distribution of CBM ROM files: https://www.c64forever.com/kb/13-122
- websid licence (not used): https://bitbucket.org/wothke/websid
- Tracker spec (template and inherited decisions): `plans/2026-12-04-synth-studio-amiga-tracker-design.md`
