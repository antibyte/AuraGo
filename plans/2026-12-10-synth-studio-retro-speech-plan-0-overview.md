# Synth Studio Retro Speech — Plan 0: Overview and Contracts

Binding for plans 1–6. Wins over the spec where more specific.

> **For agentic workers:** This plan has no tasks. It is the binding reference for plans 1–6 (`plans/2026-12-10-synth-studio-retro-speech-plan-1-engines.md` … `-plan-6-demo-docs.md`). Read sections 1, 4 and 5 before you run any task in those plans. Do not rename or reinterpret any name defined here. A plan may add names that do not clash with these; it marks them "(new in plan N)" and lists them in its closing notes. The design spec is `plans/2026-12-10-synth-studio-retro-speech-design.md`. The probes are in `C:\disposable\speech-plan\` (`probe-engines.md`, `probe-text.md`, `probe-integration.md`, `adapted\`, `node\`, `text\`).

**Goal:** Add a 9th Synth Studio mode, "Speech" (internal id `speech`, Alt+9), and a "Retro Speech" instrument. Speech tracks sing their clip's lyrics on one of three emulated 1980s speech chips: the TI-99/4A speech synthesizer (CD2501E), the Votrax SC-01A and the GI SPO256-AL2.

**Architecture:**
- One standalone wasm module, `speech.wasm`, holds three adapted MAME cores (sp0256, votrax, tms5220 with the CD2501E tables), a resampler to 44.1 kHz and the raw C ABI `rs_*` (header `tools/speech-wasm/src/aurago/rs_abi.h`, ABI version 1). It needs no emscripten JavaScript and imports only `env.emscripten_notify_memory_growth`.
- One UMD JS ABI module, `SynthStudioSpeechAbi`, binds the ABI in the main thread (event packing only), in classic Workers and in Node.
- The text front end (`SynthStudioSpeechLexicon`, `SynthStudioSpeechText`), chip mapping (`SynthStudioSpeechChips`, `SynthStudioSpeechTi99`) and the score (`SynthStudioSpeechPitch`, `SynthStudioSpeechScore`) run on the main thread. Together they turn text and notes into chip event timelines.
- Two classic Workers (`synth-studio-speech-worker.js`) render timelines offline and deterministically. One serves clips and Speak; the other serves live notes. Every request uses fresh chip handles.
- `SynthStudioSpeechHost` owns asset loading, the clip cache, live notes and Speak. Speech clips play through the existing audio-clip path of `synth-studio-audio.js` (`startAudioSource`), through a new `speechBuffer` callback.
- The Speech tab is a bundled panel, `window.SynthStudioSpeech`, wired like the SID tab.

**Tech Stack:** emsdk 7.0.1 (`C:\dev\emsdk`, `emcc 7.0.1 ac0578743420bcbe9a4f77d0b6599c25f8d43702`), C++20, MAME `ff00703ad65a44f4f4a5762bf5495f78423fdf56` (BSD-3-Clause files only), vanilla-JS UMD modules, classic Workers, `DecompressionStream('gzip')`, Web Audio, Node test scripts, the Go/rod browser test.

**Probe facts (2026-12-10):**
- All three cores build together with the flags in 4a. The probe wasm is 60,342 bytes (58,974 without the probe extras).
- Render speed: al2 338×, ti99 273×, sc01 133× real time. Renders are deterministic across handles and instances.
- Native pitch:
  - al2 measures 108.70 Hz (period 92 native samples);
  - sc01 follows `(0xe0 ^ (infl<<5) ^ (f1<<1)) + 2` ticks exactly;
  - ti99 pitch index 40 measures 98.77 Hz.
- Durations do not change under the pitch override (al2 "hello" 4999 native samples, sc01 25310, ti99 12016).
- Start latency on a free grid:
  - al2 −0.5 to 4.9 ms;
  - sc01 61.8 to 71.7 ms;
  - ti99 25.4 to 50.4 ms.
- Level against f0, relative to native pitch:
  - al2 −5.9 dB at 30 Hz and +6.7 dB at 1 kHz;
  - ti99 −4.8 dB and +12.7 dB;
  - sc01 −4.2 dB and +16 dB.
- With the spec rule, sc01 fricatives go silent above 312 Hz. The shadow counter keeps them at 0.0 dB.
- ROMs:
  - `sc01a.bin` is 512 bytes, SHA-1 `1d6da90b1807a01b5e186ef08476119a862b5e6d`.
  - The AL2 bytes come from the GmEsoft array at offset 0, not bit-reversed. The result has SHA-1 `e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc`, matching MAME.
- CMUdict packs to the CMUD v1 format:
  - raw payload 1,225,124 bytes;
  - gzip 663,660 bytes;
  - sparse index built in 5 ms, 3.45 µs per lookup.
- NRL port: 356 rules, 22 of 30 test words exact.
- German: Epitran `deu-Latn` plus patches P1–P22 and the word list produces `de-rules.json` (14,289 bytes) (amended 2026-12-16).

---

## 1. Decisions and spec amendments

### 1.1 Controller decisions (binding, 2026-12-10)

| Id | Decision |
|---|---|
| D1 | **AL2 ROM is bundled.**<ul><li>Bytes: the first 2048 bytes of the C array in GmEsoft/SP0256_CTS256A-AL2 at `7d10f77af79be549429b3371b9945b91bc1d5b49`, file `SP0256/sp0256_al2.cpp`, offset 0, not bit-reversed.</li><li>Checks: SHA-1 `e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc`, SHA-256 `98c280fd082169c54081e503dfe7d7d9a6fd46d4ffcc973e199ea0e1d9bc1ac9`.</li><li>The content script downloads that file pinned by SHA-256 `fe47ade0dda380b983e4c37334c0b6d00475f2adaaf0ef9ba87ad62663e23959` (12,419 bytes). It converts it with the probe's rule (`scripts\al2-from-carray.mjs`: parse the `mask[` array, take the hex bytes).</li><li>Only the ROM bytes ship. No GmEsoft code is shipped or compiled.</li><li>The notice says that Microchip Technology Inc. holds the copyright and quotes the email of 9 August 2007 in which Microchip's legal department told Joe Zbiciak: "Yes, you may distribute the ROM data specified below so long as you acknowledge Microchip's ownership of the algorithms." The email is addressed to him alone (amended 2026-12-15). The owner decided on 2026-12-16, knowing this, to keep both ROMs.</li></ul> |
| D2 | **sc01 pitch** uses probe options 1 and 2:<ul><li>a phase accumulator decides the pitch period reset;</li><li>the filter commit and the noise gate read a shadow counter that runs at the native period.</li></ul>This supersedes the sc01 bullet in spec 3.1. |
| D3 | **al2 and ti99 pitch paths:**<ul><li>al2: fractional impulse (option 2), deferred coefficients (trap 1) and a shadow `rpt` counter;</li><li>ti99: fractional pitch accumulator plus fractional chirp read (option 2).</li></ul>These paths are always active while F0 ≠ 0. The probe's OPTION event kind is removed. |
| D4 | **Onset latency.**<ul><li>ti99 resets the chip at each utterance start, so its latency is constant.</li><li>Every chip gets a measured, constant lead time (plan 1). (amended 2026-12-15) sc01's lead is the midpoint of its measured range over f0 (1673..1897 samples, lead 1785), because its onset moves with the glottal pulse grid. The ±5 ms rule is unchanged; the measured worst error at clock 0 is 112 samples on the semitone grid and 116 on a quarter-semitone grid.</li><li>The score places syllables so the sound lands on the note. Renders begin `lead` samples early and that head is trimmed, so a note at tick 0 works.</li><li>Test: vowel onset within ±5 ms of the note time on every chip.</li><li>Live notes accept the lead as latency. Section 1.2 P16 removes even that.</li></ul> |
| D5 | **Pitch ranges, with octave folding outside them:** ti99 40–800 Hz, sc01 50–800 Hz, al2 40–1000 Hz. |
| D6 | **Level compensation.**<ul><li>Plan 1 measures a gain table per chip over f0, on a sustained vowel at half-octave steps from 40 to 1000 Hz.</li><li>It is committed as data in `synth-studio-speech-chips.js`.</li><li>The score applies it through GAIN events, so a sustained vowel stays within ±3 dB of its 110 Hz level.</li></ul> |
| D7 | **Goldens.** No MAME binary exists, so this build's render hashes are pinned as goldens. Native-pitch behaviour is tested by measurement, using the probe 9.2 values. |
| D8 | **Build.**<ul><li>C++20, one wasm holding all three cores.</li><li>The only import is `env.emscripten_notify_memory_growth`; the loader supplies a no-op, so there is no WASI shim.</li><li>Memory: 2 MiB initial, 64 MiB maximum, 256 KiB stack.</li><li>`rs_get` stays, for tests. `rs_render_native` is dropped.</li><li>The 40-byte LE `rs_event` layout is kept.</li></ul> |
| D9 | **CMUdict.**<ul><li>Format: "CMUD v1", shipped as `ui/js/vendor/speech/cmudict.bin`. The file is gzip inside; `.gz` is not an allowed web-asset extension.</li><li>Loading: decompress with `DecompressionStream('gzip')`, then look words up through a sparse index (every 32nd word).</li><li>`--check` compares the SHA-256 of the decompressed payload.</li></ul> |
| D10 | **German.**<ul><li>The probe's `de-g2p.mjs` with patches P1–P11 and the prefix split, shipped as `de-rules.json`.</li><li>(amended 2026-12-16) More rule patches P12–P22 (final z is ts, no schwa for every be-/ge-, schwa before -n/-l/-m after more consonants, unstressed -er, ch-/tsch-/dsch-/ck/tz/gn), a suffix split like the prefix split (-heit, -keit, -schaft, -lich, -ling, -nis, -sam, -bar, -los, -tum, -lein, -chen with fixed phones), stressed endings (-tion, -ität, -ier take the primary stress, long vowels before them get 0), and a word list of at most 110 common words (amended 2026-12-16: chs before a vowel keeps a voiceless s, patch P5a; nächste and höchste use the ich sound through the word list) with fixed phones (`"words"` in `de-patches.json`, shipped in `de-rules.json`, looked up first). The prefix split only splits before a possible German onset.</li><li>Exactly one primary stress per word; the other long vowels get stress 2.</li><li>`RX0` is the syllabic ɐ; `RX` with no digit after a vowel is the glide.</li><li>Plan 2 pins and reads Epitran `rules.py` at the pinned commit, for verification only; it is not shipped. The licence file is `LICENSE.txt`.</li></ul> |
| D11 | **NRL:** the probe's `nrl.mjs` port, with Wasser's left-context bug fixed (the default, `wasserBug: false`). |
| D12 | **i18n.**<ul><li>The Go i18n guards do not check `synthStudio.*`; `scripts/test-synth-studio-registration.mjs` is the parity guard.</li><li>Plan 6 adds an i18n audit for `rs_*` keys, like SID plan 6 Task 9.</li><li>"Alt+1–8" becomes "Alt+1–9" in all 16 language files.</li></ul> |
| D13 | No per-instrument icon. Speech tracks show the label "Retro Speech · <chip>". The spec's "own icon" is dropped. |
| D14 | The `data-instrument` select and the `insert()` path get speech branches (section 4k). |
| D15 | Plan 3's TI-99 listening spike stays: go/no-go with the defined fallback (spec 7). |

### 1.2 Plan 0 decisions

| Id | Decision | Why |
|---|---|---|
| P1 | **Text and score run on the main thread, in the host.**<ul><li>The Worker only renders event timelines.</li><li>The dictionary is decoded once per page.</li><li>The Speech tab's strip uses the same parse result.</li></ul> | One copy of the 1.2 MB dictionary. The strip and the render can never disagree. |
| P2 | **Two Workers, both started lazily and stopped after 30 s idle:**<ul><li>`renderer()` for clips and Speak;</li><li>`liveRenderer()` for live notes.</li></ul>This supersedes spec 3.4's "one Worker serves all windows". | A 3-minute sc01 clip renders for about 1.4 s per voice. Live notes must not wait behind it. |
| P3 | **Fresh chip handles for every request,** at most 4 voices per request, destroyed afterwards. This replaces spec 3.4's "pool of up to 4 handles per chip". | `rs_set_clock` and event times only move forward. A fresh handle is the only deterministic reset. |
| P4 | **Timeline convention.**<ul><li>A request carries `trim = lead(chip, clock)`.</li><li>The Worker renders `trim + frames` samples and drops the first `trim`.</li><li>The score writes each event at `target output time + trim − latency(event)`; section 4g defines `latency`.</li></ul>This is D4's "start at −maxLead", per request; one request is always one chip. | Lets a note at tick 0 sound at sample 0. |
| P5 | **Utterance-start phase reset, on every chip,** so the lead is constant:<ul><li>al2: a phone latched while the chip is halted, or any cut phone (P6), first resets the sequencer and the impulse phase;</li><li>sc01: the first PHONE after `rs_create` or after a STOP has finished resets the pitch accumulator, the shadow counter and the pitch counter to 0. (amended 2026-12-15) The reset also settles the interpolated formants on the STOP phone's targets, and the glottal pulse starts at the first voiced filter commit;</li><li>ti99: the first FRAME after idle or after a STOP resets the chip, then sends Speak External (D4).</li></ul> | The probe's spread came from free-running pitch counters (up to one period). Without the reset, ±5 ms is impossible at 50 Hz. (amended 2026-12-15) The commit cadence depends on F1, so a first phone within about 50 ms of the start came about 500 samples late without the formant settle. |
| P6 | **AL2 cut flag:** `RS_EV_PHONE` on al2 with `p[0] & RS_PHONE_CUT` resets the sequencer at the event time and latches the phone at once (the chip's reset pin, then ALD). Without the flag, the phone is queued (probe behaviour). | Queued allophones quantise note timing to whole allophones (50–250 ms). The cut lets plan 3 end a held vowel at the right sample. The layout is unchanged. |
| P7 | `RS_EV_OPTION` is removed (D3). F0 = 0 means MAME's native behaviour, including sc01 inflection. F0 ≠ 0 means the D2/D3 paths. | D3 |
| P8 | `rs_render_native` is removed. `rs_get` keeps all 7 keys, including `RS_GET_NATIVE_PERIOD` for tests. | D8 |
| P9 | **The ROM half of the content script moves to plan 1.**<ul><li>Plan 1 creates `scripts/build-speech-content.mjs` and `tools/speech-content/sources.json` with the `roms` group, the ROMs and `roms/NOTICE.txt`.</li><li>Plan 2 adds the text groups.</li></ul> | Plan 1's al2 spike and its Node render tests need the AL2 ROM. Spec 16 put ROMs in plan 2. |
| P10 | **File splits to stay under 800 lines:**<ul><li>text → `-lexicon.js` (dictionary, NRL, German engine) and `-text.js` (tokenizer, numbers, syllables, parse);</li><li>score → `-pitch.js` and `-score.js`;</li><li>tab → the bundle parts `-voice.js`, `-strip.js`, `-keys.js` and the panel `synth-studio-speech.js` (amended 2026-12-16: the demo parts are `-songs.js` with `speech-songs/*.js` and `-demos.js`; no `-demo.js`).</li></ul> | Spec 12.1 asks plan 0 to split. The probe text code alone is about 800 lines. |
| P11 | A speech clip with no notes has the state `empty`. It is never rendered and plays silent. | No Worker work for new, empty clips. |
| P12 | **The Arrange clip bar's text field commits on `change`** (Enter or blur), not on `input`. A typed draft is restored, with its focus and selection, when the editor re-renders. **Flush rules (amended 2026-12-16):** the draft is committed by `flushSpeechText()`, which runs before Ctrl+S, Play, export, open, save, save as, close, session save and dispose, and inside `mutate` for every other project change. Play waits at most 10 s for the clips. | `editor.render()` rebuilds the piano roll with `innerHTML`. |
| P13 | **"New speech track" (Speech tab)** adds a speech track whose chip is the tab's chip.<ul><li>It adds one 4-bar clip at tick 0 holding the tab's text and language.</li><li>It seeds one quarter note per syllable: at most 16, pitch 57 (A3, 220 Hz), velocity 0.8, each 480 ticks long, back to back.</li><li>The insert path (library, ＋, double-click) adds empty clips, as the spec says.</li></ul> | Spec 10 says "a 4-bar clip holding the current text". The clip needs notes to sing. |
| P14 | **Dropping onto a speech lane:**<ul><li>a speech instrument adds a speech clip to that lane when the lane has the same chip; a speech instrument with another chip creates a new track (amended 2026-12-16);</li><li>a melodic pattern is cloned onto it, so the speech sings the pattern's melody;</li><li>any other instrument creates a new track, as a drop on empty space does.</li></ul> | Keeps the lane's instrument unchanged. |
| P15 | MIDI export writes speech tracks as notes with GM program 54 (0-based, "Synth Voice"). | Today they would become program 4 (keys). |
| P16 | **Live heads and tails are trimmed by the lead, like clips** (P4). The remaining latency is the Worker round trip. | Offline rendering makes the startup silence removable. This improves on D4's "accept the lead". |
| P17 | **The Retro Speech demo is a menu with four songs (amended 2026-12-16; was one demo module).** Files: `synth-studio-speech-songs.js` (`SynthStudioSpeechSongs`), one file per song in `speech-songs/` (`silicon-heart`, `nachtstrom`, `satellite-lullaby`, `three-chip-choir`), and `synth-studio-speech-demos.js` (`SynthStudioSpeechDemos`, the "Demo songs" menu, `data-rs-demos`). Choosing a song replaces the project through `replaceProject` (which asks once when there is unsaved work and returns whether it replaced), shows Arrange and starts playback without waiting for the song to end. The header Demo button keeps "Neon Sketch". | `synth-studio-model.js` is already over 1,100 lines. |
| P18 | **Text presets are a `PRESETS` constant in `synth-studio-speech.js`.** Plan 5 ships `greeting` (the browser test needs one); plan 6 adds the other seven. | |
| P19 | **The audio engine gains `playBuffer(track, buffer, opts)`** (plan 5). Speak and live notes play through the track bus, or through a preview bus when `track` is null. | Keeps volume, pan, inserts and the meter working. |
| P20 | **`speechBuffer(track, clip, timing)` takes a third argument**, `{tempo, ppq}`. | The render, and so the cache key, depends on tempo. Spec 9.2 had two arguments. |
| P21 | `M.addTrack(p, 'audio')` now sets `p.version = Math.max(p.version, 4)` instead of `4`. | Today it would downgrade a v5 project and make it invalid. |
| P22 | **ABI error values stay as the probe built them:** ARG −1, STATE −2, RANGE −3, NOMEM −4. The names match the SID ABI. The JS adds TRAP −102 and ABI −103. | Spec 3.2 says "the SID codes" by name; the probe's values are already built and tested. |
| P23 | **Velocity gain is `v·v`**, the curve the synth voices use (`synth-studio-voices.js:717`). | Spec 5.3 |
| P24 | **Soft limiter after the voice sum:** `y = x` for \|x\| ≤ 0.75; above that, `y = sign(x)·(0.75 + w·tanh((|x| − 0.75)/w))` with `w = 0.8912509 − 0.75`. The ceiling is −1 dBFS. | Spec 5.4 |
| P25 | **The clip cache key is the exact canonical JSON string** of the render inputs (section 4h), not a hash. **Amended 2026-12-16:** the key holds the German state (`VERSION().de`, `'pending'`, `'ready'` or `'none'`) next to the dictionary state, so a clip rendered before the German rules loaded is not reused after they load. | No collisions; SID keys are long strings too. |
| P26 | **Two notice files:** `ui/js/vendor/speech/NOTICE.txt` (everything) and `ui/js/vendor/speech/roms/NOTICE.txt` (the two ROMs). | Spec 11.1 lists both. |
| P27 | **Measured data lives in the repository:**<ul><li>`tools/speech-wasm/measurements.json` holds leads, the sc01 lag, gain tables, native durations and native pitch checks.</li><li>`tools/speech-wasm/goldens.json` holds the D7 render hashes.</li></ul>Both are owned by plan 1. Plan 3 copies the values into `synth-studio-speech-chips.js` and tests that they are equal. | D4, D6, D7 |
| P28 | **What the Speed knob can change:**<ul><li>ti99 phone durations;</li><li>vowel holds;</li><li>pauses.</li></ul>al2 and sc01 consonant allophones keep their ROM length at a given clock. | Their durations are fixed in ROM. Only the clock knob scales them. |
| P29 | The lead, the lag, native durations and frame periods scale with the clock knob as `2^(−steps/12)`. The gain table measured at clock 0 is used at every clock. | Plan 1 checks the lead at −12 and +12. |

### 1.3 Spec sections changed by this plan

| Spec | Change |
|---|---|
| 3.1 (sc01 pitch bullet) | D2 |
| 3.2 (events, errors) | P6, P7, P22; the header in 4a is final |
| 3.3 (`--check` imports) | Only `env.emscripten_notify_memory_growth` (D8). The modes are `--check` and `--verify`. |
| 3.4 (Worker) | P1, P2, P3 |
| 4.1 (phone set) | RX convention (D10); inline stress rule (4d) |
| 4.2.1 (dictionary encoding) | CMUD v1 in `.bin` (D9), not "front-coded words, then gzip" as a format of its own |
| 4.3 (German stress) | D10 |
| 5.2 / 5.3 (timing) | D4, P4, P5, P6, P28 |
| 9.1 (host API) | Section 4h is final. `speak` returns samples; `live()` returns the object in 4h. |
| 9.2 (`speechBuffer`) | P20 |
| 10 (tab, Arrange) | D13, P12, P13, P17, P18 |
| 11.1 (ROM source, owner) | D1, P9 |
| 12.1 (file list) | P10 |
| 16 (slices) | P9, and section 2 here |

---

## 2. Slice map

| Plan | File (`plans/2026-12-10-synth-studio-retro-speech-…`) | Depends on | Deliverables | Verification |
|---|---|---|---|---|
| 1 | `plan-1-engines.md` | — | <ul><li>Task 1: AL2 spike in the repo build (section 7.1)</li><li>`tools/speech-wasm/` (adapted cores, shim, ABI, resampler, `PROVENANCE.md`, `emsdk-version.txt`)</li><li>`scripts/build-speech-vendor.mjs` (`--check`, `--verify`)</li><li>`speech.wasm`, `manifest.json`</li><li>`scripts/build-speech-content.mjs` and `tools/speech-content/sources.json`, ROM group only (P9)</li><li>`roms/sc01a.bin`, `roms/sp0256a-al2.bin`, `roms/NOTICE.txt`, `NOTICE.txt` (engine and ROM parts)</li><li>ABI module and Worker</li><li>`measurements.json` (leads, sc01 lag, gain tables, native durations), `goldens.json`</li><li>Node section `p1Engine`</li><li>`package.json`, `.gitattributes`, `.gitignore`</li><li>`THIRD_PARTY_NOTICES` entries for the engines and ROMs</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/build-speech-vendor.mjs --check`</li><li>`node scripts/build-speech-vendor.mjs --verify`</li><li>`node scripts/build-speech-content.mjs --check`</li></ul> |
| 2 | `plan-2-text.md` | 1 (starts once Task 1 is GO; the content-script tasks need plan 1 finished) | <ul><li>Content script text groups: `cmudict.bin`, `de-rules.json`, `tools/speech-content/de-patches.json`, NRL provenance pin, Epitran `rules.py`/`simple.py` verification pins</li><li>`synth-studio-speech-lexicon.js`, `synth-studio-speech-text.js`</li><li>`NOTICE.txt` text sections, `THIRD_PARTY_NOTICES` text-data entry</li><li>Node section `p2Text`</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/build-speech-content.mjs --check`</li></ul> |
| 3 | `plan-3-score.md` | 1, 2 | <ul><li>Task 1: TI-99 listening spike (section 7.2)</li><li>`synth-studio-speech-chips.js` (tables, durations, leads, gains)</li><li>`synth-studio-speech-ti99.js`, `ti99-phones.json`</li><li>`scripts/build-speech-ti99.mjs` (`--check`, `--audition`), `ti99-golden.json`</li><li>`synth-studio-speech-pitch.js`, `synth-studio-speech-score.js`</li><li>`NOTICE.txt` line for the TI-99 data</li><li>Node section `p3Score`</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/build-speech-ti99.mjs --check`</li></ul> |
| 4 | `plan-4-arrange.md` | 3 | <ul><li>Task 0: demo songs split out of the model into `synth-studio-demo-songs.js` (the model keeps `demo()`, `template()` and `demoSongs()` as thin calls)</li><li>Model v5</li><li>`synth-studio-speech-host.js` (assets, renderer, clips, dictionary)</li><li>audio engine `speechBuffer`, export, editor clip bar and label</li><li>`synth-studio.js` Arrange wiring: library, insert, inspector tag, prepare, clip bar</li><li>MIDI GM 54</li><li>`desktop-app-synth-studio-speech.css` (Arrange part)</li><li>module-loader scripts and CSS, registration test</li><li>browser-test `SPEECH` block (Arrange part)</li><li>plan 4 i18n keys</li><li>Node section `p4Arrange`</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/test-synth-studio-registration.mjs`</li><li>browser test (controller)</li></ul> |
| 5 | `plan-5-speech-tab.md` | 4 | <ul><li>Workspace mode `speech`</li><li>panel and bundle parts, bundle, `ensureSpeech()`, the 6 mutual-exclusion places, Alt+9, keyboard ownership</li><li>host `live()`, `speak()`, `encodeWavMono()`; audio `playBuffer()`</li><li>live routing in `noteOn`/`audition`</li><li>"Open in Speech tab" in the clip bar</li><li>tab CSS and mode rules</li><li>plan 5 i18n keys and Alt+1–9</li><li>`build-ui-bundles.js`, module-loader bundle entry, registration test</li><li>browser-test extension</li><li>Node section `p5Panel`</li></ul> | <ul><li>`npm run test:synth-studio`</li><li>`node scripts/test-synth-studio-registration.mjs`</li><li>`npm run build:ui`</li><li>`npm run check:ui`</li><li>browser test (controller)</li></ul> |
| 6 | `plan-6-demo-docs.md` | 5 | <ul><li>`synth-studio-speech-demo.js` and the "Load demo song" button</li><li>the 7 remaining presets</li><li>docs: `documentation/synth-studio.md`, manuals en/de, `ui/js/desktop/apps/AGENTS.md`, `scripts/AGENTS.md`</li><li>plan 6 i18n keys and the i18n audit</li><li>final browser-test extension</li><li>acceptance (section 8)</li><li>Node section `p6Acceptance`</li></ul> | <ul><li>everything in section 8</li></ul> |

**Execution order:** 1 → 2 → 3 → 4 → 5 → 6. Plan 2 may start once plan 1 Task 1 is GO. Plans 2 and 1 then share no file except `scripts/test-synth-studio-speech.mjs` (own sections), `NOTICE.txt` and `THIRD_PARTY_NOTICES.md` (own sections). The content-script tasks of plan 2 wait until plan 1 has committed `build-speech-content.mjs`.

**Go/no-go gates:**
- Plan 1 Task 1 (AL2 spike, 7.1).
- Plan 1's lead-constancy check (7.1, criterion 6).
- Plan 3 Task 1 (TI-99 listening spike, 7.2).
- A no-go stops the plan. The controller asks the user before any fallback that is not already defined.

**Licensing:**
- No GPL or LGPL code is compiled or shipped.
- MAME `speechsyn.cpp` (LGPL), eSpeak-NG and all GmEsoft code stay out.
- There is no `sources.zip`.

---

## 3. File structure

### 3.1 New files

| Path | Responsibility | Created by | Later modified by |
|---|---|---|---|
| `tools/speech-wasm/emsdk-version.txt` | `7.0.1` | 1 | — |
| `tools/speech-wasm/PROVENANCE.md` | Raw URL and SHA-256 of each original MAME file at `ff00703ad`; the list of adapted files | 1 | — |
| `tools/speech-wasm/src/mame/sp0256.cpp`, `sp0256.h` | Adapted SPO256 core (pitch paths D3, cut P6, reset P5) | 1 | — |
| `tools/speech-wasm/src/mame/votrax.cpp`, `votrax.h` | Adapted SC-01 core (D2, P5) | 1 | — |
| `tools/speech-wasm/src/mame/tms5220.cpp`, `tms5220.h`, `tms5110r.hxx` | Adapted TMS5220/CD2501E core and tables (D3) | 1 | — |
| `tools/speech-wasm/src/aurago/mame_shim.h` | MIT shim: typedefs, BIT/bitswap, LOG no-ops, `devcb_stub`, `emu_timer_stub`, `fatalerror` → `abort` | 1 | — |
| `tools/speech-wasm/src/aurago/rs_abi.h`, `rs_abi.cpp` | The C ABI (4a), host logic per chip | 1 | — |
| `tools/speech-wasm/src/aurago/rs_resample.h`, `rs_resample.cpp` | 32-tap Kaiser polyphase resampler | 1 | — |
| `tools/speech-wasm/measurements.json` | Leads, sc01 lag, gain tables, native durations, native pitch (4m) | 1 | — |
| `tools/speech-wasm/goldens.json` | D7 render hashes (4m) | 1 | — |
| `scripts/build-speech-vendor.mjs` | Builds `speech.wasm` and writes `manifest.json`; `--check`, `--verify` | 1 | — |
| `scripts/build-speech-content.mjs` | Pinned downloads and conversions; `--check`, `--pin` | 1 | 2 |
| `tools/speech-content/sources.json` | Pins (4m) | 1 | 2 |
| `tools/speech-content/de-patches.json` | P1–P22 as exact-once literal substitutions, the prefix split and the word list (amended 2026-12-16) | 2 | — |
| `ui/js/vendor/speech/speech.wasm` | Engine | 1 | — |
| `ui/js/vendor/speech/manifest.json` | Engine manifest (4m) | 1 | — |
| `ui/js/vendor/speech/roms/sc01a.bin`, `roms/sp0256a-al2.bin` | ROMs | 1 | — |
| `ui/js/vendor/speech/roms/NOTICE.txt` | ROM notices (4m) | 1 | — |
| `ui/js/vendor/speech/NOTICE.txt` | All notices (4m) | 1 | 2, 3 |
| `ui/js/vendor/speech/cmudict.bin` | CMUD v1, gzip | 2 | — |
| `ui/js/vendor/speech/de-rules.json` | German rules | 2 | — |
| `ui/js/vendor/speech/ti99-phones.json` | Own TI-99 allophone data (MIT) | 3 | — |
| `ui/js/vendor/speech/ti99-golden.json` | Golden quantised frames of the reference phrase | 3 | — |
| `scripts/build-speech-ti99.mjs` | Validates the TI-99 table, `--audition`, `--check` | 3 | — |
| `scripts/test-synth-studio-speech.mjs` | Node tests, one section per plan | 1 | 2–6 |
| `ui/js/desktop/apps/synth-studio-speech-abi.js` | `SynthStudioSpeechAbi` (4b) | 1 | — |
| `ui/js/desktop/apps/synth-studio-speech-worker.js` | Worker (4c) | 1 | — |
| `ui/js/desktop/apps/synth-studio-speech-lexicon.js` | `SynthStudioSpeechLexicon` (4d) | 2 | — |
| `ui/js/desktop/apps/synth-studio-speech-text.js` | `SynthStudioSpeechText` (4d) | 2 | — |
| `ui/js/desktop/apps/synth-studio-speech-chips.js` | `SynthStudioSpeechChips` (4e) | 3 | — |
| `ui/js/desktop/apps/synth-studio-speech-ti99.js` | `SynthStudioSpeechTi99` (4f) | 3 | — |
| `ui/js/desktop/apps/synth-studio-speech-pitch.js` | `SynthStudioSpeechPitch` (4g) | 3 | — |
| `ui/js/desktop/apps/synth-studio-speech-score.js` | `SynthStudioSpeechScore` (4g) | 3 | — |
| `ui/js/desktop/apps/synth-studio-speech-host.js` | `SynthStudioSpeechHost` (4h) | 4 | 5 |
| `ui/js/desktop/apps/synth-studio-demo-songs.js` | UMD `SynthStudioDemoSongs`: the demo songs and templates moved out of the model (plan 4 Task 0) | 4 | — |
| `ui/css/desktop-app-synth-studio-speech.css` | Clip bar, tag, lane clip (plan 4); tab and mode rules (plan 5); demo button (plan 6) | 4 | 5, 6 |
| `ui/js/desktop/apps/synth-studio-speech-voice.js` | Bundle part `SynthStudioSpeechVoice`: chip cards and knobs | 5 | — |
| `ui/js/desktop/apps/synth-studio-speech-strip.js` | Bundle part `SynthStudioSpeechStrip`: phoneme and syllable strip | 5 | — |
| `ui/js/desktop/apps/synth-studio-speech-keys.js` | Bundle part `SynthStudioSpeechKeys`: test keyboard and key map | 5 | — |
| `ui/js/desktop/apps/synth-studio-speech.js` | Bundle part, the panel `window.SynthStudioSpeech` with `PRESETS` | 5 | 6 |
| `ui/js/desktop/bundles/synth-studio-speech.bundle.js` | Built by `npm run build:ui` | 5 | 6 |
| `ui/js/desktop/apps/synth-studio-speech-demos.js` | Bundle part `SynthStudioSpeechDemos`: the "Demo songs" menu (amended 2026-12-16) | 5 | — |
| `ui/js/desktop/apps/synth-studio-speech-songs.js` | Bundle part `SynthStudioSpeechSongs`: song registry and `build` (amended 2026-12-16) | 5 | — |
| `ui/js/desktop/apps/speech-songs/*.js` | Four bundle parts, one per song (amended 2026-12-16; `synth-studio-speech-demo.js` was dropped) | 5 | — |

### 3.2 Modified files

| Path | Change | Plan |
|---|---|---|
| `package.json` (:17) | `test:synth-studio` gains `&& node scripts/test-synth-studio-speech.mjs` | 1 |
| `.gitattributes` (after :80) | Speech lines (4m) | 1 |
| `.gitignore` (after :125) | Re-include `ui/js/vendor/speech/**/*.bin` | 1 |
| `licences/THIRD_PARTY_NOTICES.md` (between :247 and :248) | Engines and ROMs (plan 1); text data (plan 2) | 1, 2 |
| `ui/js/desktop/apps/synth-studio-model.js` | Model v5 (4i); demo songs moved out to `synth-studio-demo-songs.js` (plan 4 Task 0) | 4 |
| `ui/js/desktop/apps/synth-studio-audio.js` | `speechBuffer` (plan 4); `playBuffer` (plan 5) (4j) | 4, 5 |
| `ui/js/desktop/apps/synth-studio-export.js` (:146) | Passes `speechBuffer` | 4 |
| `ui/js/desktop/apps/synth-studio-editor.js` | `isSpeechTrack`, clip label, clip bar host, `onSpeechClip` | 4 |
| `ui/js/desktop/apps/synth-studio-midi.js` (:152–156) | `approximateGM('speech')` → 54 | 4 |
| `ui/js/desktop/apps/synth-studio.js` | Arrange wiring (plan 4); tab, live, keys (plan 5); demo option is already in plan 5's options | 4, 5 |
| `ui/js/desktop/apps/synth-studio-workspace.js` | Mode `speech` | 5 |
| `ui/js/desktop/core/module-loader.js` (:436–437) | CSS and scripts (plan 4); bundle (plan 5) | 4, 5 |
| `scripts/build-ui-bundles.js` (after :181) | Speech bundle entry (plan 5); demo part (plan 6) | 5, 6 |
| `scripts/test-synth-studio-registration.mjs` (:31, :49–50) | CSS and script list | 4, 5 |
| `ui/desktop_synth_studio_browser_test.go` (:22, :23, after :879) | CSS and scripts; `// ---- SPEECH ----` block | 4, 5, 6 |
| `ui/lang/desktop/*.json` (16 files) | `rs_*` keys, `mode_speech`, `shortcuts_speech`, Alt+1–9 | 4, 5, 6 |
| `documentation/synth-studio.md`, `documentation/manuals/en/36-synth-studio.md`, `documentation/manuals/de/36-synth-studio.md` | Nine modes, Retro Speech sections | 6 |
| `ui/js/desktop/apps/AGENTS.md`, `scripts/AGENTS.md` | Speech entries | 6 |

`assets/web-assets.json:5` already allows `.bin`, `.wasm`, `.json` and `.txt` under `ui`. No change is needed. Desktop pages already allow `'wasm-unsafe-eval'`.

### 3.3 Vendor layout (`ui/js/vendor/speech/`)

```
speech.wasm            engine (plan 1)
manifest.json          engine manifest (plan 1)
NOTICE.txt             all notices (plans 1, 2, 3)
roms/sc01a.bin         512 B (plan 1)
roms/sp0256a-al2.bin   2048 B (plan 1)
roms/NOTICE.txt        ROM notices (plan 1)
cmudict.bin            CMUD v1, gzip (plan 2)
de-rules.json          German rules (plan 2)
ti99-phones.json       own TI-99 data (plan 3)
ti99-golden.json       golden frames (plan 3)
```

---

## 4. Contracts

### 4a. C ABI (`tools/speech-wasm/src/aurago/rs_abi.h`, verbatim)

```c
// SPDX-License-Identifier: MIT
// rs_abi.h - the raw C ABI of speech.wasm (AuraGo Synth Studio Retro Speech, plan 0 contract 4a).
#ifndef AURAGO_RS_ABI_H
#define AURAGO_RS_ABI_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define RS_ABI_VERSION     1
#define RS_ENGINE_VERSION  1        /* rs_version(): bump when a core, the host logic or the resampler changes output */
#define RS_OUT_RATE        44100
#define RS_MAX_HANDLES     64
#define RS_MAX_EVENT_TIME  8820000u /* 200 s * 44100 (amended 2026-12-15): the longest event time; the Worker renders at most 180 s */

/* chip ids for rs_create */
#define RS_CHIP_TI99  1             /* CD2501E (TMS5200 tables), 640 kHz, 8 kHz native */
#define RS_CHIP_SC01  2             /* Votrax SC-01A, 720 kHz, 40 kHz native stream, 20 kHz chip clock */
#define RS_CHIP_AL2   3             /* GI SPO256-AL2, 3.12 MHz, 10 kHz native */

/* error codes (negative; the names follow the SID sd_* ABI) */
#define RS_OK         0
#define RS_E_ARG     -1
#define RS_E_STATE   -2
#define RS_E_RANGE   -3
#define RS_E_NOMEM   -4              /* handle, core and ROM allocation (rs_create, rs_load_rom, rs_set_clock). Running out of memory in
                                 the event queues aborts the module instead (a trap); the Worker reports that as code 21. (amended 2026-12-15) */

/* event kinds */
#define RS_EV_PHONE       1   /* code = phone 0..63.
                                 sc01: written at time; a write during a phone cuts it (as on the chip). A PHONE also drops phones still waiting from PHONE_WAIT.
                                 al2 : without RS_PHONE_CUT in p[0]: queued, latched as soon as LRQ is high at or after time;
                                       with RS_PHONE_CUT: at time the sequencer is reset and code is latched at once. */
#define RS_EV_PHONE_WAIT  2   /* code = phone. sc01: written at or after time once A/R is high. al2: as RS_EV_PHONE without cut */
#define RS_EV_FRAME       3   /* ti99: p[0] energy idx 0..15, p[1] repeat 0/1, p[2] pitch idx 0..63, p[3..12] k1..k10 idx, p[13] 0 */
#define RS_EV_F0          4   /* value = target f0 in Hz; 0 = native pitch (MAME behaviour) */
#define RS_EV_GAIN        5   /* value = linear output gain from this output sample on */
#define RS_EV_STOP        6   /* ti99: stop frame (energy 15) ends the utterance; sc01: STOP phone 0x3F once A/R is high; al2: no-op.
                                 sc01 (amended 2026-12-15): a later RS_EV_PHONE at its time drops every phone still waiting, a waiting
                                 STOP included, so the utterance then goes on without the P5 reset. A caller that wants a new
                                 utterance must leave time for the STOP to play before the next RS_EV_PHONE. */
#define RS_EV_INFLECTION  7   /* sc01: code = 2-bit inflection. Used only while f0 is native: the chip pins stay at 0 while an f0 override
                                 is set, and the requested value is applied again when f0 returns to 0 (amended 2026-12-15) */

#define RS_PHONE_CUT      1   /* p[0] flag of RS_EV_PHONE on al2 */

typedef struct rs_event {
	uint32_t time;      /* output sample index at 44.1 kHz, counted from the handle's first sample */
	uint16_t kind;
	uint16_t code;
	float    value;
	int16_t  p[14];
} rs_event;             /* 40 bytes, little-endian, 4-byte aligned: time@0 kind@4 code@6 value@8 p[k]@12+2k */

/* rs_get keys (tests) */
#define RS_GET_NATIVE_SAMPLES   1   /* native samples rendered so far */
#define RS_GET_BUSY             2   /* 1 while the chip is speaking (al2: !halted, sc01: !A/R, ti99: talk status) */
#define RS_GET_RATE_MILLIHZ     3   /* native rate in mHz */
#define RS_GET_BUSY_SAMPLES     4   /* native samples rendered while busy */
#define RS_GET_PENDING          5   /* queued events + pending phones/utterances */
#define RS_GET_OUT_SAMPLES      6   /* 44.1 kHz samples rendered so far */
#define RS_GET_NATIVE_PERIOD    7   /* current native pitch period (al2/ti99: native samples, sc01: chip ticks), 0 = unvoiced */

int32_t  rs_abi_version(void);
int32_t  rs_version(void);
void    *rs_alloc(int32_t bytes);
void     rs_free(void *p);
int32_t  rs_create(int32_t chip);                                   /* handle 1..64; ARG bad chip; STATE no free slot; NOMEM */
int32_t  rs_destroy(int32_t h);                                     /* OK; ARG unknown handle */
int32_t  rs_load_rom(int32_t h, const uint8_t *ptr, int32_t len);   /* sc01 512, al2 2048 (else ARG); ti99 STATE; after start STATE */
int32_t  rs_set_clock(int32_t h, int32_t steps);                    /* -12..12 else RANGE; after any event or render STATE */
int32_t  rs_play(int32_t h, const rs_event *events, int32_t count); /* returns count; RANGE if times decrease (nothing queued) */
int32_t  rs_render(int32_t h, float *out, int32_t frames);          /* returns frames; STATE if the chip is not started */
int32_t  rs_ti99_tables(int32_t *out);                              /* 410 int32: energy[16] pitch[64] kbits[10] k[10][32]; NULL -> 410 */
int32_t  rs_get(int32_t h, int32_t key);                            /* ARG for an unknown handle or key */

#ifdef __cplusplus
}
#endif
#endif
```

**Behaviour rules**
- **Order of calls:** `rs_create` → `rs_load_rom` (sc01, al2) → optional `rs_set_clock` → `rs_play` … → `rs_render` ….
  - ti99 starts its core in `rs_create`; sc01 and al2 start in `rs_load_rom`.
  - `rs_set_clock` restarts a started core. It is legal only before the first event and the first render.
- **Clocks:** the base clocks are ti99 640,000, sc01 720,000 and al2 3,120,000 Hz. Clock = `floor(base · 2^(steps/12) + 0.5)`. Native rate = clock/80 (ti99), clock/18 (sc01 stream) and clock/312 (al2).
- **Event timing:** an event with output time `t` is applied before native sample `ceil(t · step / 2^32)`, where `step = round(rate / 44100 · 2^32)`.
  - Times must not decrease within or across `rs_play` calls.
  - ti99 FRAME and STOP events are packed into the TMS bit stream at `rs_play` time:
    - 4-bit energy, where 0 and 15 end the frame;
    - 1-bit repeat;
    - 6-bit pitch;
    - k1–k4 at 5, 5, 4, 4 bits;
    - if the pitch is not 0, also k5–k10 at 4, 4, 4, 3, 3, 3 bits.
  - The bits are packed LSB-first per byte. Each utterance is padded to 16 bytes. The host keeps the 16-byte FIFO full.
- **Utterance starts (P5):**
  - ti99: the first FRAME after idle or after a STOP, at its time. The core is reset, then Speak External (0x60) is sent. The utterance's frames then follow the chip's own 200-native-sample grid; later FRAME times are ignored.
  - sc01: the first PHONE or PHONE_WAIT after `rs_create` or after a STOP has completed. The pitch accumulator, the shadow counter and the pitch counter restart at 0.
  - al2: a phone latched while the chip is halted, or any RS_PHONE_CUT phone. The sequencer and the impulse phase restart.
- **Pitch:** F0 = 0 is MAME's native path. F0 ≠ 0 selects:
  - sc01 (D2): `inc = round(f0 / cclock · 2^32)`; a 32-bit accumulator decides the period restart. The filter commit (`(pitch & 0xf9) == 0x08`) and the noise gate (`pitch & 0x40`) read an 8-bit shadow counter at the native period (inflection and F1 formula). The glottal pulse reads the real counter.
  - al2 (D3): `inc = round(f0 / rate · 2^32)`, clamped to 1..2^31. Each impulse is split over two samples by the fractional phase. Coefficient updates wait for the next target impulse. `rpt` is driven by a shadow counter at the native period, so allophone length does not change.
  - ti99 (D3): the same `inc` rule. A fractional accumulator replaces the pitch counter compare, and the 52-entry chirp is read at the fractional position scaled to the period.
- **GAIN** applies from the exact output sample. **STOP** on al2 does nothing (the chip halts when its queue is empty).
- **Determinism:** the same calls give byte-identical output on any handle and in any instance.
- **Bump `RS_ENGINE_VERSION`** when a change alters output. Re-pin `goldens.json` and re-measure `measurements.json` in the same commit.

**Build (`scripts/build-speech-vendor.mjs`, the only script that calls emcc)**
- Units: `src/mame/sp0256.cpp`, `src/mame/votrax.cpp`, `src/mame/tms5220.cpp`, `src/aurago/rs_resample.cpp`, `src/aurago/rs_abi.cpp`. Include dirs: `src/mame` and `src/aurago`.
- Compile flags:

  ```
  -O3 -std=c++20 -fno-exceptions -fno-rtti -DNDEBUG -Wall -Wno-unused-const-variable -Wno-unused-private-field -Wno-unused-variable -ffile-prefix-map=<src>=speech-src
  ```

- Link flags:

  ```
  -O3 -fno-exceptions -fno-rtti -sSTANDALONE_WASM=1 --no-entry -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=2097152 -sMAXIMUM_MEMORY=67108864 -sSTACK_SIZE=262144 -sERROR_ON_UNDEFINED_SYMBOLS=1 -sEXPORTED_FUNCTIONS=_rs_abi_version,_rs_version,_rs_alloc,_rs_free,_rs_create,_rs_destroy,_rs_load_rom,_rs_set_clock,_rs_play,_rs_render,_rs_ti99_tables,_rs_get
  ```

- It runs `emcc.py` through the emsdk Python with `EM_CONFIG` set, as `build-sid-vendor.mjs` does. It refuses any emsdk other than `emsdk-version.txt`.
- Env: `EMSDK` (default `C:/dev/emsdk`), `EMSDK_PYTHON`, `AURAGO_SPEECH_WASM_CACHE` (default `~/.cache/aurago-speech-wasm`).
- **Required exports:** `memory`, `_initialize` and the 12 `rs_*` functions. emscripten helpers (`__indirect_function_table`, `_emscripten_stack_restore`, `emscripten_stack_get_current`, `setThrew`) may also appear.
- **Imports:** exactly `env.emscripten_notify_memory_growth`.
- **Size:** under 250 KB.

### 4b. `SynthStudioSpeechAbi` (`synth-studio-speech-abi.js`, UMD, plan 1)

The wrapper matches `synth-studio-sid-abi.js:5–9`, with `root.SynthStudioSpeechAbi`.

| Export | Value / signature |
|---|---|
| `ABI_VERSION` | `1` |
| `ENGINE_VERSION` | `1`; must equal `rs_version()`, otherwise instantiation fails with `ERR.ABI` |
| `RATE` | `44100` |
| `MAX_FRAMES` | `4096` (render chunk) |
| `EVENT_BYTES` | `40` |
| `CHIP` | `{ ti99: 1, sc01: 2, al2: 3 }` |
| `CHIP_NAME` | `{ 1: 'ti99', 2: 'sc01', 3: 'al2' }` |
| `EV` | `{ PHONE: 1, PHONE_WAIT: 2, FRAME: 3, F0: 4, GAIN: 5, STOP: 6, INFLECTION: 7 }` |
| `PHONE_CUT` | `1` |
| `GET` | `{ NATIVE_SAMPLES: 1, BUSY: 2, RATE_MILLIHZ: 3, BUSY_SAMPLES: 4, PENDING: 5, OUT_SAMPLES: 6, NATIVE_PERIOD: 7 }` |
| `ERR` | `{ OK: 0, ARG: -1, STATE: -2, RANGE: -3, NOMEM: -4, TRAP: -102, ABI: -103 }` |
| `ROM_BYTES` | `{ sc01: 512, al2: 2048 }` |
| `BASE_CLOCK` | `{ ti99: 640000, sc01: 720000, al2: 3120000 }` |
| `DIVIDER` | `{ ti99: 80, sc01: 18, al2: 312 }` |
| `KNOWN_IMPORTS` | `['env.emscripten_notify_memory_growth']` |
| `EXPORT_NAMES` | The 12 `rs_*` names (the i18n audit excludes them) |
| `RsError` | `class RsError extends Error { constructor(code, op) }`, with `name = 'RsError'`, `.code` and `.op` |
| `imports()` | `{ env: { emscripten_notify_memory_growth() {} } }` |
| `instantiate(source)` | `async`. `source` is bytes or a `WebAssembly.Module`. It checks the import list and `rs_abi_version`, calls `_initialize` once, checks `rs_version`, and returns an `engine` |
| `instantiateSync(source)` | Same, synchronous |
| `packEvents(list)` | `[{ time, kind, code = 0, value = 0, p = [] }]` → `Uint8Array(40·n)` (DataView offsets 0/4/6/8/12+2k, LE). Throws `RsError(ARG)` if `time` is not an integer in 0..2^32−1 or `p.length > 14` |
| `nativeRate(chip, steps)` | `Math.floor(BASE_CLOCK[chip] · 2^(steps/12) + 0.5) / DIVIDER[chip]` |

**`engine` methods.** Each throws `RsError` for a negative return. A wasm `RuntimeError` becomes `RsError(TRAP, op)` and sets `engine.dead = true`. A dead engine must be discarded.
- `create(chipName)` → handle
- `destroy(h)`
- `loadRom(h, bytes)`
- `setClock(h, steps)`
- `play(h, packedOrList)` → count
- `render(h, frames)` → `Float32Array`. This is a copy, rendered internally in `MAX_FRAMES` chunks through a scratch buffer from `rs_alloc`.
- `tables()` → `{ energy: Int32Array(16), pitch: Int32Array(64), kbits: Int32Array(10), k: Int32Array(320) }`, where `k[i·32 + j]` is coefficient i, index j
- `get(h, key)`

### 4c. Worker protocol (`synth-studio-speech-worker.js`, classic Worker, plan 1)

The pattern mirrors `synth-studio-sid-worker.js:121–195`: a `handlers` table, a `fail()` helper and `self.SynthStudioSpeechWorker = { RATE, handlers, renderRequest, tablesRequest, mixVoices, limit }` for Node tests.

| Message in | Reply |
|---|---|
| `{ type: 'init', abiUrl }` | `{ type: 'ready' }`, or failed code 10 |
| `{ type: 'engine', module?, bytes?, roms: { sc01: ArrayBuffer\|null, al2: ArrayBuffer\|null } }` | `{ type: 'engineReady', chips: { ti99: true, sc01: bool, al2: bool } }`. A chip is false when its ROM is missing or `rs_load_rom` fails. A wasm that does not instantiate gives failed code 10 |
| `{ type: 'render', id, chip, clock, voices: [ArrayBuffer], frames, trim, limit: true }` | `{ type: 'rendered', id, pcm: ArrayBuffer, frames, peak }`, with `pcm` transferred: Float32 mono, `frames` long |
| `{ type: 'tables', id }` | `{ type: 'tables', id, tables: { energy, pitch, kbits, k } }` as plain arrays |
| `{ type: 'close' }` | `self.close()` |

**`renderRequest(engine, roms, req)`** (pure; also used by Node tests):
1. For each voice:
   - create a handle;
   - load the chip's ROM;
   - `setClock(clock)`;
   - `play(voice bytes)`;
   - `render(trim + frames)`;
   - drop the first `trim` samples;
   - destroy the handle.
   - (amended 2026-12-16) Before the trim is cut off, every voice's whole render goes through `dcBlock`, a one-pole 20 Hz high-pass (`y[n] = x[n] - x[n-1] + r*y[n-1]`, `r = 1 - 2*pi*20/44100`, double precision, from zero), because the chips keep a DC offset after silent frames and the real hardware is AC-coupled; `dcBlock` is exported next to `limit`.
2. Sum the voices with `mixVoices`. The score has already put 1/√n into the GAIN events.
3. If `limit` is set, apply the P24 limiter (`limit(samples)`, in place).
4. Return `{ pcm, peak }`.

**Request limits:**
- 1 to 4 voices;
- `frames` ≤ 180·44100 (the host checks first);
- `trim` ≤ 44100;
- `chip` must be ready.

Anything else fails with code 31 and `engineCode = ERR.RANGE` or `ERR.STATE`.

**Failure reply:** `{ type: 'failed', id, code, engineCode, message? }`.

| Code | Meaning |
|---|---|
| 10 | The engine or ABI failed to load or instantiate |
| 20 | Not ready (no `init` or `engine` yet) |
| 21 | Trap or unexpected exception. The instance is dropped and re-instantiated from the cached Module on the next request |
| 30 | A ROM failed to load for a requested chip |
| 31 | An `rs_*` call returned an error |

### 4d. Text front end (plan 2)

**Internal phone set** (`SynthStudioSpeechText.PHONES`, 43 symbols, in this order):

```
AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH UE OE XX RX
```

- **Vowels** (`VOWELS`): AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW UE OE RX.
- **Stress digits** are 0, 1 or 2 on vowels.
- **RX:** `RX` with a digit is a nucleus (syllabic ɐ, normally `RX0`). `RX` with no digit directly after a vowel is a glide and belongs to the coda.
- **Inline groups** `[ … ]`: symbols are separated by spaces, and `-` inside a group forces a syllable break. A vowel without a digit gets 0. If the group then has no stressed vowel, its first vowel gets 1. Any unknown symbol marks the whole group as an error.

**`SynthStudioSpeechLexicon`** (`synth-studio-speech-lexicon.js`, UMD):

| Export | Contract |
|---|---|
| `VERSION` | Integer, starts at 1; bump on any change of output |
| `CMUD` | `{ decode(rawBytes) → { header: { magic: 'CMUD', version: 1, flags: 0, phoneCount: 235?, words: 126052, bodyBytes: 1224873, phones: string[69] }, body: Uint8Array }, index(rawBytes, every = 32) → dict }` |
| `dict` | `{ lookup(word) → string[] \| null, count, version: 'cmud1' }`. Lookup lowercases. Words with `'` (for example `don't`) are headwords |
| `openDictionary(gzBytes, { gunzip })` | `Promise<dict>`. In the browser `gunzip` defaults to `DecompressionStream('gzip')`; Node passes `zlib.gunzipSync` wrapped in a Promise |
| `DICT_ID` | `'cmud1-48cb718a'` (the payload SHA-256 prefix; part of the cache key) |
| `nrlWord(word, { wasserBug = false })` | `string[]`, ARPAbet with stress. The first vowel gets 1 and the rest 0. Wasser codes map as AX → AH0, h → HH, j → JH, YUw → Y UW, WH → W |
| `NRL_RULE_COUNT` | `356` |
| `createGerman(rulesJson)` | `{ word(w) → { ipa, phones: string[] } }`. Input is normalised to NFD, rules are stored NFC. Implements Epitran semantics: greedy map, pre/post rules as single-pass `sub`, `#` → `^`/`$` |
| `IPA_TABLE`, `ipaToPhones(ipa)`, `unstressedPrefix(word)`, `addStress(phones, prefixLen, tailLen)` | As in the probe's `de-g2p.mjs`. The prefixes are `ver zer ent emp be ge er` |

The `phoneCount` field of the header is the P value from the probe (235). The header layout is the probe's CMUD v1:
- magic `CMUD`, version byte 1, flags byte 0;
- u16 P = 235, u32 N = 126052, u32 B = 1224873;
- the phone table (69 symbols joined by spaces; phone byte = 0x80 + index);
- the body of records: a prefix byte 0x00–0x1F, suffix bytes 0x20–0x7F and phone bytes 0x80–0xFF, with no terminator.

**`SynthStudioSpeechText`** (`synth-studio-speech-text.js`, UMD):

| Export | Contract |
|---|---|
| `VERSION` | Integer, starts at 1 |
| `PHONES`, `VOWELS`, `isPhone(symbol)` | Above. `isPhone` accepts a digit 0–2 on vowels only |
| `ONSETS_EN`, `ONSETS_DE_EXTRA`, `makeOnsets(...lists)` | From the probe's `syllables.mjs` |
| `syllabify(phones, onsets)` | `[{ onset, nucleus, coda, stress }]`, using maximal onset |
| `enNumber(digits, { year })`, `deNumber(digits)`, `isEnYear(n)`, `isDeYear(n)` | From the probe's `numbers.mjs`. Range 0–999,999,999. A leading zero or more than 9 digits is read digit by digit. English year form: 1100–1999 and 2010–2099. German year form: 1100–1999 |
| `LETTERS_EN`, `LETTERS_DE` | Letter-name phones, for spelling out (spec 4.2.4; amended 2026-12-16: German words in capitals are spelled only without a vowel letter or from the abbreviation list) |
| `tokenize(text)` | `[{ kind: 'word' \| 'phones' \| 'number' \| 'mark' \| 'join' \| 'melisma' \| 'break', text, start, end }]`. `start`/`end` are character offsets |
| `parse(text, lang, res)` | `res = { dict: dict\|null, german: g2p\|null }`. Returns `{ lang, units, syllables }` (below) |

```
units:     [{ text, start, end, source: 'dict'|'nrl'|'de'|'inline'|'number'|'spell',
              phones: string[], syllables: [{ onset, nucleus, coda, stress }], error: null | { kind: 'phone', bad: string[] } }]
syllables: [{ unit, onset: string[], nucleus: string, coda: string[], stress: 0|1|2, melisma: false,
              wordStart: boolean, wordEnd: boolean, mark: null|','|'.'|'!'|'?' }
            | { unit, melisma: true }]
```

- `nucleus` is one vowel symbol without a digit. Diphthongs (AY AW OY EY OW) stay one symbol.
- Units with an error are left out of `syllables`.
- An empty text, or a text whose units all have errors, gives `syllables = [AA, stress 1]` ("ah").
- `_` joins words into one sung unit. `-` overrides the automatic split. `~` adds a melisma entry. Phrase marks set `mark` on the last syllable before them. (amended 2026-12-16) A line break ends a phrase: `,` on the last syllable before it unless that syllable has a mark; several line breaks count once; none at the start or end of the text; CRLF is LF; a line break also ends `_` and `-`. `mark` stays within `,` `.` `!` `?`. Spelling: a single capital is spelled, except English `A` before a word on the same line (the article); 2-4 capitals are spelled when they have no dictionary entry (English) or no vowel letter / are on the abbreviation list ABC, ADAC, AEG, AOK, ARD, CDU, CSU, EDV, EM, EU, ICE, KI, LED, ORF, SOS, UKW, USA (German).
- German uses `german`. When `german` is null, German text goes through the English path.
- English uses `dict`, then NRL. When `dict` is null, NRL is used.

### 4e. `SynthStudioSpeechChips` (`synth-studio-speech-chips.js`, UMD, plan 3)

| Export | Contract |
|---|---|
| `VERSION` | Integer, starts at 1 |
| `CHIPS` | `{ ti99: { id: 1, range: [40, 800], speakHz: 100, rom: null }, sc01: { id: 2, range: [50, 800], speakHz: 100, rom: 'roms/sc01a.bin' }, al2: { id: 3, range: [40, 1000], speakHz: 110, rom: 'roms/sp0256a-al2.bin' } }` |
| `IDS` | `['ti99', 'sc01', 'al2']` (the UI order) |
| `AL2_CODES` | The 64 AL2 allophone names, codes 0–63: PA1 PA2 PA3 PA4 PA5 OY AY EH KK3 PP JH NN1 IH TT2 RR1 AX MM TT1 DH1 IY EY DD1 UW1 AO AA YY2 AE HH1 BB1 TH UH UW2 AW DD2 GG3 VV GG1 SH ZH RR2 FF KK2 KK1 ZZ NG LL WW XR WH YY1 CH ER1 ER2 OW DH2 SS NN2 HH2 OR AR YR GG2 EL BB2 |
| `SC01_CODES` | The 64 SC-01 names, codes 0–63: EH3 EH2 EH1 PA0 DT A1 A2 ZH AH2 I3 I2 I1 M N B V CH SH Z AW1 NG AH1 OO1 OO L K J H G F D S A AY Y1 UH3 AH P O I U Y T R E W AE AE1 AW2 UH2 UH1 UH O2 O1 IU U1 THV TH ER EH E1 AW PA1 STOP |
| `DUR` | `{ al2: number[64], sc01: number[64] }`: native duration in ms at clock 0, measured by plan 1 (`measurements.json`) |
| `LEAD` | `{ ti99, sc01, al2 }` in output samples at clock 0 (`measurements.json`) |
| `LAG` | `{ sc01 }` in output samples at clock 0: the onset delay of a vowel written while PA0 plays |
| `GAIN_TABLE` | `{ f0: [40, 56.5685, 80, 113.137, 160, 226.274, 320, 452.548, 640, 905.097, 1000], ti99: dB[11], sc01: dB[11], al2: dB[11] }` |
| `LEVEL_DB` | `{ ti99: 1, sc01: 0, al2: 11 }` dB, added to `gainDb` so that the three chips sound equally loud (amended 2026-12-16). The code keeps it beside `MEASURED`, not inside it, so the measured block stays a straight copy of `measurements.json` |
| `lead(chip, clock)`, `lag(chip, clock)` | `Math.round(LEAD[chip] · 2^(−clock/12))`; `lag` is 0 for ti99 and al2 |
| `foldF0(chip, hz)` | Halves or doubles into `CHIPS[chip].range` (D5) |
| `gainDb(chip, hz)` | Linear interpolation over log2(hz) in `GAIN_TABLE`, clamped at both ends |
| `map(chip, syllable, ctx)` | al2/sc01: `{ onset: seg[], nucleus: seg[], offglide: seg[], coda: seg[] }`, where `seg = { code, ms, voiced, kind: 'phone' \| 'closure' }`. ti99: `{ onset, nucleus, offglide, coda }` of `{ phone, ms, voiced }`. `ctx = { prev, next, stress, wordStart, wordEnd }` selects AL2 variants (datasheet rules) and SC-01 length variants (stressed → long) |

`p3Score` checks that `DUR`, `LEAD`, `LAG` and `GAIN_TABLE` equal `tools/speech-wasm/measurements.json`.

### 4f. `SynthStudioSpeechTi99` (`synth-studio-speech-ti99.js`, UMD, plan 3)

| Export | Contract |
|---|---|
| `VERSION` | Integer, starts at 1 |
| `FRAME_NATIVE` | `200` (25 ms at 8 kHz) |
| `validate(json)` | Returns the data or throws. Checks the schema below, all 43 phones plus `SIL`, and the ranges |
| `prepare(json, tables)` | A model of quantised targets per phone. Steps: poles → 10th-order polynomial → reflection coefficients (step-down) → nearest K index; amplitude → energy index. Unvoiced phones carry K1–K4 only |
| `frames(model, segments, { clock })` | `segments = [{ phone, ms, voiced, hz }]` → frame parameter arrays `[energy, repeat, pitchIdx, k1..k10]`. One transition frame between phones; frame count = round(ms / frame period at this clock) |

**`ti99-phones.json` schema:**

```
{ "schema": 1, "tilt": { "hz": <number>, "bw": <number> },
  "phones": { "<PHONE or SIL>": { "class": "voiced"|"unvoiced"|"mixed"|"stop", "f": [F1,F2,F3], "bw": [B1,B2,B3],
              "amp": 0..1, "ms": <native ms>, "closureMs"?: <ms>, "burstMs"?: <ms>, "burstHz"?: <Hz> } } }
```

**`ti99-golden.json` schema:** `{ "schema": 1, "phrase": "<text>", "lang": "en", "frames": [[e, r, p, k1..k10], …] }`. `build-speech-ti99.mjs --check` re-derives the frames and compares them exactly.

### 4g. Pitch and score (plan 3)

**`SynthStudioSpeechPitch`** (`synth-studio-speech-pitch.js`, UMD):

| Export | Contract |
|---|---|
| `STEP` | `220.5` output samples (5 ms). F0 events go at `Math.round(k · STEP)` |
| `VIBRATO_DELAY_S` | `0.15` |
| `noteHz(pitch, bend = 0)` | `440 · 2^((pitch − 69 + bend · 2) / 12)` |
| `velocityGain(v)` | `v · v` (P23) |
| `voiceGain(n)` | `1 / Math.sqrt(n)` |
| `glide(fromHz, toHz, seconds, t)` | Exponential slide |
| `vibrato(depthSemis, rateHz, t)` | Sine in semitones, zero before `VIBRATO_DELAY_S` into the vowel |
| `contour(syllables, voice, chip)` | Speak mode Hz per syllable. Base `CHIPS[chip].speakHz`; stressed ×1.12; a 20% fall across a phrase; `.` and `!` end falling, `?` ends rising |

**`SynthStudioSpeechScore`** (`synth-studio-speech-score.js`, UMD):

| Export | Contract |
|---|---|
| `VERSION` | Integer, starts at 1 |
| `REST_MS` | `150`. A rest at least this long ends the utterance (STOP), so the next syllable is an utterance start |
| `PAUSE_MS` | `{ ',': 150, '.': 300, '!': 300, '?': 300 }` |
| `sing(input)` | `input = { chip, syllables, units (from `parse`) (amended 2026-12-16), notes: [{ start, duration, pitch, velocity }] (clip ticks), controllers: [{ tick, type, value }], voice (track.speech), timing: { tempo, ppq }, length (ticks), ti99 (model\|null) }` → `{ chip, clock, voices: [events[]], frames, trim }`. `voices` is `[]` when no note sounds; the caller must not send that to the Worker (amended 2026-12-16) |
| `speak(input)` | `input = { chip, syllables, voice, ti99 }` → the same shape. `frames` = end + 200 ms |
| `liveHead(input)` | `input = { chip, syllable, pitch, velocity, voice, ti99 }` → onset plus the vowel held up to 4 s (`frames` ≤ 4·44100) |
| `liveTail(input)` | Same input → 40 ms of the vowel, then offglide and coda |

**Rules every score function keeps:**
- **Timeline (P4).** `trim = max(0, Chips.lead(chip, voice.clock))` (amended 2026-12-16). A sound wanted at output time T gets its event at raw time `T + trim − latency`, where `latency` is:
  - `lead` for an utterance start;
  - `Chips.lag('sc01')` for an sc01 in-utterance PHONE;
  - for al2 queued phones and ti99 frames, the chip's own clock from the utterance start, predicted with `DUR` and the frame grid.
- **F0 and GAIN** have latency 0 (amended 2026-12-16).
- `frames = Math.round(length · 60 / (tempo · ppq) · 44100)` for `sing`.
- **Chords:** up to 4 voices; the 4 highest notes are kept. Wrap and legato follow spec 5.1. Short notes follow spec 5.2. Holds follow spec 5.2, with the al2 cut (P6) allowed.
- **F0:** in range (`foldF0`), every `STEP` samples while voiced.
- **GAIN** = `velocityGain · voiceGain(n) · 10^((gainDb(chip, f0) + LEVEL_DB[chip])/20)` (amended 2026-12-16; `LEVEL_DB` as in 4e). A GAIN event is written at every note start and whenever the value changes by ≥ 0.25 dB.
- Every voice ends with STOP at its end. On al2, a PA1 phone goes before it and before every rest, because the chip hums on otherwise (amended 2026-12-16).

### 4h. `SynthStudioSpeechHost` (`synth-studio-speech-host.js`, UMD, plan 4; plan 5 adds live, speak and WAV)

The wrapper matches `synth-studio-sid-host.js:6–10`, with `root.SynthStudioSpeechHost`.

| Export | Contract |
|---|---|
| `RATE` | `44100` |
| `LIMITS` | `{ clipSeconds: 180, liveHeadSeconds: 4, voices: 4, debounceMs: 150, idleMs: 30000, cursorResetMs: 2000, crossfadeMs: 10, chordMs: 30, startMs: 30000, renderMs: 120000 }` (`startMs` and `renderMs` added 2026-12-16: the Worker start and render time limits) |
| `ASSETS` | `{ abi: '/js/desktop/apps/synth-studio-speech-abi.js', worker: '/js/desktop/apps/synth-studio-speech-worker.js', wasm: '/js/vendor/speech/speech.wasm', roms: { sc01: '/js/vendor/speech/roms/sc01a.bin', al2: '/js/vendor/speech/roms/sp0256a-al2.bin' }, cmudict: '/js/vendor/speech/cmudict.bin', deRules: '/js/vendor/speech/de-rules.json', ti99Phones: '/js/vendor/speech/ti99-phones.json' }` |
| `versioned(url)` | As the SID host |
| `VERSION()` | `{ engine: Abi.ENGINE_VERSION, lexicon, text, chips, ti99, score, dict, de }`. `dict` is `Lexicon.DICT_ID` once loaded, or `'none'` after a failed load. `de` is `'ready'` once the German rules are loaded, `'none'` after a failed load, and `'pending'` until then (amended 2026-12-16) |
| `status()` | `{ state: 'idle' \| 'loading' \| 'ready' \| 'failed', chips: { ti99, sc01, al2 } }` |
| `ready()` | `Promise<status>`. Loads the wasm (compiled once into a Module), the ROMs and the Worker |
| `dictionary()` | `Promise<dict \| null>`. Loaded once per page; `null` after a failure, which is reported once. A failed load is not kept: the next call fetches again (amended 2026-12-16) |
| `german()` | `Promise<g2p \| null>`. Same rules, including the retry (amended 2026-12-16) |
| `assets()` (internal) | Retry rule (amended 2026-12-16): the wasm, ROM and Worker assets are fetched again on the next call when a ROM failed to load. A chip whose ROM failed is retried on the next render |
| `ti99()` | `Promise<model>`. Loads `ti99-phones.json` and the tables (via `renderer().tables()`) once |
| `parse(text, lang)` | `Promise<parsed>`. Waits for `dictionary()` or `german()` as needed |
| `renderer()` | `{ render(req) → Promise<{ pcm: Float32Array, peak }>, tables() → Promise<tables>, close() }`; the clip and Speak Worker |
| `liveRenderer()` | The same shape; the live Worker (P2). Exists since plan 4 (amended 2026-12-16) |
| `clipKey(track, clip, timing)` | P25. `JSON.stringify(['speech', VERSION(), track.speech, clip.speech?.text ?? '', clip.speech?.lang ?? 'en', notes sorted by [start, pitch] as [start, pitch, duration, velocity], controllers as [tick, type, value], clip.length, timing.tempo, timing.ppq])`. `clip.start`, `clip.name` and `clip.id` are not part of it |
| `createClips(deps)` | The factory behind `clips`. `deps = { render, makeBuffer, prepareInputs }` are injectable for Node tests |
| `clips` | See below |
| `live()` | Plan 5; see below |
| `speak(text, lang, voice, { signal })` | Plan 5. `Promise<{ samples: Float32Array, rate: 44100, peak, syllables }>` |
| `encodeWavMono(samples, rate = 44100)` | Plan 5. `Uint8Array`, 16-bit PCM mono |
| `audioBufferOf(samples)` | `new AudioBuffer({ length, numberOfChannels: 1, sampleRate: 44100 })` filled with `copyToChannel` |

**Amended 2026-12-16: what the host exports now.** The return object of `SynthStudioSpeechHost` is `{ createLive, live, speak, encodeWavMono, warmLive, LIVE_MIN_HEAD_MS, RATE, LIMITS, ASSETS, VOICE_DEFAULTS, versioned, VERSION, status, ready, dictionary, german, ti99, parse, renderer, liveRenderer, createRenderer, clipKey, renderInputs, createClips, clips, audioBufferOf }`. The changes against the table above:
- `VOICE_DEFAULTS` is the one voice table; `LIVE_VOICE` is `VOICE_DEFAULTS` (no second copy).
- `LIVE_MIN_HEAD_MS = 120`: the live head length in milliseconds.
- `createRenderer(opts)` returns `{ render, tables, warm, close }`. `warm()` drops the engine when a ROM chip is missing (one helper, `reloadIfMissing`, is shared with `render()`), so a later `ready()` can bring a chip back.
- `warmLive()` starts the live Worker in the background (`liveRenderer().warm()`), errors ignored. The panel calls it at `activate(true)`, so the first live note does not wait for the engine.
- `LIMITS.startMs` (30000) and `LIMITS.renderMs` (120000) are the Worker start and render time limits. Error code 21 means a dead or silent Worker.

**`clips`** follows the SID shape (`synth-studio-sid-host.js:539–645`):
- `KEEP_UNUSED = 4`.
- The cache holds `AudioBuffer | 'pending' | 'failed' | 'too_long'` per key, in LRU order. Owners are kept per window. A queue and an epoch work as in SID.
- `prepare(project, onReady, owner)` → `Promise`. Covers every clip of every `instrument === 'speech'` track:
  - no notes → skipped (state `empty`);
  - longer than 180 s → `'too_long'`;
  - otherwise rendered.
  - A failed entry is retried.
  - Before the keys are computed, `prepare` waits for `settle()`, which by default waits for both `dictionary()` and `german()` (amended 2026-12-16). A failed one is part of the key (P25).
  - Once a run ends, `prune()` drops the unused entries beyond `KEEP_UNUSED` (amended 2026-12-16).
- `buffer(track, clip, timing)` → `AudioBuffer | null`.
- `state(track, clip, timing)` → `'ready' | 'pending' | 'failed' | 'too_long' | 'empty' | 'none'`.
- `failed(track, clip, timing)` → boolean.
- `retain(owner)` → release function; the last release closes the cache.
- `close()`.

**`live()`** returns one page-wide object:
- `noteOn({ key, voice, pitch, velocity, text, lang, play })` → `release()`.
  - `play(buffer, { fadeIn })` → `{ stop(fadeSeconds) }` is supplied by the caller.
  - The cursor moves one syllable per note-on. Notes within `chordMs` share a syllable.
  - The cursor resets after 2 s without notes, or when `(text, lang)` changes.
  - At most 4 sounding notes; a 5th stops the oldest with a 10 ms fade.
  - The tail is pre-rendered at note-on, not at `release()` (plan 5 deviation 2). It is trimmed by the lead like a clip (P16).
  - `release()` starts the pre-rendered tail with a 10 ms fade-in and stops the head with a 10 ms fade-out.
- `allOff()`: hard stop, no tails.
- `reset()`.
- `cursor()` → `{ index, count }`.

### 4i. Model v5 (`synth-studio-model.js`, plan 4)

**New exports** (added to the return object at :1105):
- `SPEECH_CHIPS = ['ti99', 'sc01', 'al2']`;
- `SPEECH_DEFAULTS = { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 }`;
- `SPEECH_TEXT_MAX = 2000`;
- `isSpeechTrack(t)`.

**Versions:**
- `validate` accepts versions 1–5. Its message reads "Only Synth Studio project versions 1, 2, 3, 4 and 5 are supported." (:499).
- `create()` still makes version 3.
- `addTrack(p, 'speech')`:
  - throws `E_PROJECT_VERSION` below version 3;
  - otherwise sets `p.version = 5`;
  - gives the track `speech: { ...SPEECH_DEFAULTS }`.
- `addTrack(p, 'audio')` sets `p.version = Math.max(p.version, 4)` (P21).

**Track field `speech`** (version 5 only, required on speech tracks, not allowed elsewhere). It is checked by its own normaliser; every failure is `E_PROJECT_SPEECH`:
- exactly the keys `chip, speed, glide, vibratoDepth, vibratoRate, clock`;
- `chip` ∈ `SPEECH_CHIPS`;
- `speed` a finite number in 0.5–2;
- `glide` 0–0.5;
- `vibratoDepth` 0–1;
- `vibratoRate` 1–10;
- `clock` an integer in −12..12.

**Clip field `speech`** (version 5 only, optional, only on clips of speech tracks):
- keys `text` (required) and `lang` (optional; default `'en'`; output always has both);
- `text` is a string of at most 2000 UTF-16 units, with no code point 0x00–0x09, 0x0B–0x1F or 0x7F;
- `lang` ∈ `en`, `de`;
- any failure is `E_PROJECT_SPEECH`.
- Write the control-character check with `charCodeAt` comparisons, never with backslash-u escapes.

**Validation order:**
1. In the track map at :535, before `plainObject`: `if (version < 5 && sourceTrack && sourceTrack.instrument === 'speech') throw error('E_PROJECT_VERSION', 'Speech tracks require project version 5.')`.
2. `trackKeysV` gains `'speech'` for version ≥ 5.
3. `normalizedClip(source, ids, totals, allowAudio = true, allowSpeech = true)` adds `'speech'` to the allowed keys when `allowSpeech` is set. `validate` passes `version >= 4, version >= 5`; `cloneClip` and `events` keep the defaults.
4. Cross-checks after :572:
   - a speech track without `speech`, or a non-speech track with `speech`, throws `E_PROJECT_SPEECH`;
   - a clip with `speech` on a non-speech track throws `E_PROJECT_SPEECH`.
   - The existing audio check (:568) already forbids audio clips on speech tracks.
5. `assertInstrument(value, version)` returns `'speech'` for version ≥ 5 and throws `E_PROJECT_VERSION` below that.
6. `createClip('speech', start)` is allowed (`assertInstrument(instrument, instrument === 'speech' ? 5 : 3)`). It returns a normal empty clip without a `speech` field.

Speech tracks count toward the 15 melodic tracks (:574 is unchanged). A version 4 project validates and saves byte-identically.

### 4j. Audio engine (`synth-studio-audio.js`)

**Plan 4:**
- `create(options)` (:391): `const speechBuffer = typeof options?.speechBuffer === "function" ? options.speechBuffer : null;`.
- `normalizeProject` copies `source.speech` onto the track (after :129) and `input.speech` onto the clip (next to :171), when they are objects.
- `allEvents` (:206–215): on a track with `instrument === "speech"`:
  - no `noteOn`, `noteOff` or `controller` events;
  - one `{ type: "audio", tick: clip.start, track, clip }` per clip that has notes.
  - `straddlingAudio`, the ordering and `startAudioSource` are reused unchanged.
- `play()` audio branch (:702–704) and `renderWav` (:1052, :1088–1091) choose the buffer with:

  ```
  event.track.instrument === "speech"
    ? (speechBuffer ? speechBuffer(event.track, event.clip, { tempo: info.tempo, ppq: info.ppq }) : null)
    : (audioBuffer ? audioBuffer(event.clip) : null)
  ```

  The early-return guard checks the callback that applies. A null buffer plays silent.
- `renderWav(project, { audioBuffer, speechBuffer })`.
- `synth-studio-export.js:146`: `{ audioBuffer: options.audioBuffer, speechBuffer: options.speechBuffer }`.

**Plan 5:** `playBuffer(track, buffer, { fadeIn = 0, gain = 1 } = {})` → `{ stop(fadeSeconds = 0.01), endTime } | null`, added to the return object at :972.
- The track is resolved with `resolveTrack`.
- `track === null` uses a preview track: `{ id: "speech-preview", name: "Speech", instrument: "speech", volume: 0.8, pan: 0, mute: false, solo: false, params: { ...DEFAULT_PARAMS }, fx: { inserts: [] }, clips: [], automation: [] }`.
- The source runs through a gain node into `busFor(track).input`, so the master meter sees it.
- `playBuffer` uses its own bus map, `bufferBuses`, separate from the track buses. So the engine's `stop()` and `panic()` leave Speak and live buffers alone (plan 5 deviation 1). The caller owns these sources; `stop()` and `panic()` of the engine do not touch them. `dispose()` ends them with the context.

### 4k. Panel, ViewContext and wiring

**Workspace (plan 5, `synth-studio-workspace.js`):**
- :3 `MODES` ends with `'speech'`; :4 `MODE_NAME` gains `speech: 'speech'`.
- After :134, add `const speech = document.createElement('section'); speech.className = 'ss-rs-workbench'; speech.dataset.speechPanel = ''; speech.hidden = true;`, inserted like the SID section, plus `let spActive = false;`.
- After :218, a toggle like :213–218 that calls `options.onSpeech(spOn)`.
- The return object gains `speech` and `isSpeech: () => spActive`.

**`window.SynthStudioSpeech.create(section, o)`** (plan 5). `o` is the **ViewContext**:

| Field | Meaning |
|---|---|
| `tr, esc, signal, root, windowId, notice, blocked, readonly, ctx, confirm` | As in SID (`synth-studio.js:230–232`) |
| `beforePlay()` | Stops everything else (the speech row in the table below) |
| `audio` | `{ unlock: () => audio.unlock(), playBuffer: (t, b, opts) => audio.playBuffer(t, b, opts) }` (amended 2026-12-16: no `meter`; review fix C12 removed it) |
| `project()` | The current project (read-only) |
| `selection()` | `{ trackId, clipId }` from `editor.selection()` |
| `mutate(fn, kind = 'timeline')` | `synth-studio.js` `mutate`. The panel debounces text bursts: it commits 500 ms after the last keystroke and on blur. Knobs commit on `change` |
| `select(trackId, clipId)` | `editor.select` |
| `newSpeechTrack({ chip, text, lang })` | P13; returns `{ trackId, clipId } \| null` |
| `replaceProject(p)` | `replaceProject` in `synth-studio.js`; used by the demo menu. Returns `true` when the project was replaced and `false` when the guard refused or storage failed (amended 2026-12-16; the demo menu reads the value) |
| `save(as)` | Amended 2026-12-16 (plan 5, review fix D5). Flushes the typed text, then saves; `as` true means Save As. Ctrl/Cmd+S in the panel's text fields calls it |
| `blocked()` | Amended 2026-12-16. The app's "blocked" state (recording, busy export, stage take, storage loading). The panel's `locked` is clip mode with `readonly()` or `blocked()` (review fix C3) |
| `play(at)` | Amended 2026-12-16. Starts the transport at `at` (the demo menu calls `play(0)` and does not await the song's end, review fix C5) |
| `showArrange()` | Amended 2026-12-16. Shows the Arrange panel (`workspace.panel('notes')`) after a demo song loads |

It returns `{ activate(active, opts), stop(), refresh(), liveSource(trackId) → { text, lang }, flush() → boolean, dispose() }` (amended 2026-12-16: no `isPlaying`, removed by review fix C12). `flush()` commits typed text at once and returns `true` only when something was committed (added 2026-12-16). `liveSource(trackId)` gives the words that a live note on that track sings (see the live text below).

**Free text (amended 2026-12-16, review fix C2).** The free text (`localStorage` key `aurago:synth-studio:speech:free`) is read, changed and written field by field: the panel re-reads the key, changes only the field the user changed (text, lang or voice) and writes it back. Two Synth Studio windows share one page and therefore no `storage` event, so a whole-object write would overwrite the other window's edits. `activate(true)` re-reads it.

**Live text (amended 2026-12-16, review fix C4; `liveText` in `synth-studio.js`).** A live note on a speech track sings that track's words, one syllable per note. The order is: the panel's target clip if it is on that track (its text, including typed text not yet committed); otherwise the selected clip of that track; otherwise the clip of that track under the playhead; otherwise the track's first clip with text; the free text only when the track has no text. Recording uses the recording track.

**What the chips can sing (amended 2026-12-16; measured by the controller with whisper base, a speech recogniser).** Single words and short English phrases are the usable range. English is best from the SC-01A in every register, and from the TI-99 in the low A2 to G3 range. The AL2 is understood only from low E2 to C3. Whole German sentences are hardly understood on any chip. Single German words are understood from the AL2 around A2: Nacht, Strom, Kontakt, Computer, Laser and Musik.
- **Clip mode:** the selection is a clip on a speech track. Text, chip and knobs then edit the project; the target line reads "Editing: …".
- **Otherwise** the tab edits free text and its own voice. Both persist in `localStorage` under `aurago:synth-studio:speech:free` as `{ text, lang, voice }`.

**`ensureSpeech()`** (plan 5, after :239):

```js
function ensureSpeech() {
    if (!speech && !disposed && window.SynthStudioSpeech) {
        speech = window.SynthStudioSpeech.create(workspace.speech, {
            tr, esc, signal, root, windowId: sessionKey(), notice, blocked, readonly, ctx,
            confirm: (title, text) => ctx.confirmDialog?.(title, text),
            beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } },
            audio: { unlock: () => audio.unlock(), playBuffer: (t, b, opts) => audio.playBuffer(t, b, opts) }, // amended 2026-12-16: no meter
            project, selection: () => editor.selection(), mutate, select: (t, c) => editor.select(t, c),
            newSpeechTrack, replaceProject
        });
    }
    return speech;
}
if (workspace.isSpeech?.()) ensureSpeech()?.activate?.(true, { restored: true });
```

**The 6 mutual-exclusion places** (each gains `speech?.stop?.()`):

| Place | Line |
|---|---|
| Strudel `beforePlay` | :198 |
| RB-338 `beforePlay` | :209 |
| Tracker `beforePlay` | :221 |
| SID `beforePlay` | :233 |
| `play()` | :907 |
| `stop()` | :925; also `spLive?.allOff()` |

`ensureSpeech`'s own `beforePlay` stops the other five.

**Other plan 5 wiring in `synth-studio.js`:**
- :54 `MODE_HINTS.speech = 'shortcuts_speech'`.
- :56 `let …, sid, speech, …`.
- :192 `onSpeech: active => { if (active) ensureSpeech(); speech?.activate?.(active); }`.
- :385 `speech?.refresh?.();`.
- :1404 `MODE_KEYS['9'] = 'speech'`.
- After :1417 `if (workspace.isSpeech?.()) return;`.
- :1469 `speech?.dispose?.();`.
- :1475 `speech: () => speech`.
- `noteOn` (:978): on a speech track, `note.release = speechNoteOn(t, pitch, velocity, key)`. This is `SynthStudioSpeechHost.live().noteOn({ key, voice: t.speech, pitch, velocity, ...(speech?.liveSource?.(t.id) || selectedClipText()), play: (b, o) => audio.playBuffer(t, b, o) })` (amended 2026-12-16: the live text is `liveText(t)` in `synth-studio.js`, which passes `t.id` and falls back to the free text; see "Live text" in 4k).
- `audition` (:937) on a speech track, or with a `speech-*` instrument, routes to `speechNoteOn` and releases after 300 ms.

**Plan 4 wiring in `synth-studio.js`:**
- **Helpers next to :63:**
  - `const isSpeechTrack = t => !!t && t.instrument === 'speech';`
  - `const speechChipLabel = t => tr('rs_track_label', { chip: tr('rs_chip_' + (t.speech?.chip || 'al2')) });`
  - `const instLabel = t => isAudioTrack(t) ? 'RB-338' : isSpeechTrack(t) ? speechChipLabel(t) : (P.get(t.instrument)?.name || t.instrument);`. It is used at :342, :619 and :719.
- **Clips next to :392–424:**
  - `const spHost = () => window.SynthStudioSpeechHost?.clips ? window.SynthStudioSpeechHost : null;`
  - `let spRelease = null;`
  - `function speechClipBuffer(track, clip, timing) { return spHost()?.clips.buffer(track, clip, timing) || null; }`
  - `prepareSpeech(p)`: retains once (`spRelease`), then returns `H.clips.prepare(p, () => { if (!disposed) refresh(); }, id)`. Without the host, it shows `rs_engine_failed` once.
  - `scheduleSpeechPrepare()`: debounced 150 ms through `later`.
  - `prepareClips(p)` also runs `prepareSpeech(p)` when `p` has a speech track or `spRelease` is set. The early `return Promise.resolve()` at :415 is moved below that.
- **:23** `SynthStudioAudio.create({ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })`. **:1099, :1103** pass `speechBuffer: speechClipBuffer`.
- **`mutate`** (:521): after `refresh()`, `if (currentProject.tracks.some(isSpeechTrack)) scheduleSpeechPrepare();`.
- **Editor options** (:159): `onSpeechClip: renderSpeechClip`. `renderSpeechClip(info)` fills the clip bar (DOM below). It commits text and lang through `mutate`, shows the state from `clips.state`, and restores the draft (P12). `data-rs-cliptext` is added to the focus list at :372.
- **`insert`** (:529), before :533:

  ```js
  if (data.type !== 'pattern' && String(data.id).startsWith('speech-')) {
      const chip = data.id.slice(7);
      if (!M.SPEECH_CHIPS.includes(chip)) throw Error('invalid_project');
      let t = p.tracks.find(x => x.id === tid && isSpeechTrack(x));
      if (!t) { t = M.addTrack(p, 'speech'); t.name = tr('rs_instrument'); t.speech.chip = chip; }
      const c = M.createClip('speech', tick); c.name = tr('clip'); t.clips.push(c); chosen = t.id; cid = c.id; return;
  }
  ```

  If `tid` is a speech lane and the dropped item is a non-speech instrument, `tid` is treated as empty (P14).
- **Library** (:587, :590, :599, :605–606):
  - the rail gains `{ id: 'speech', name: tr('rs_instrument') }` before General MIDI;
  - `base` gains three items `{ id: 'speech-' + chip, name: tr('rs_track_label', { chip: tr('rs_chip_' + chip) }), category: 'speech', tags: [] }`;
  - `canAssignToTrack` is false for speech ids and speech tracks;
  - speech items get no preview button and no apply button.
- **Inspector and quick strip** (:648, :650, :666, :667, :679, :694, :696, :699, :702): a speech track counts as "no synth":
  - no `data-instrument` select;
  - instead `<span class="ss-insp-audio-tag ss-rs-tag">Retro Speech · <chip></span>`;
  - no synth sliders, designer button or audition dock.
- **Guards:** :1317 `applyInstrument` and :1381 `data-instrument` ignore speech tracks and speech ids.
- **`duplicateTrackById`** (:573–577) copies `copy.speech = { ...src.speech }`.
- **`noteOn`** on a speech track sets `note.release = null` (silent) until plan 5.
- **Dispose** (:1469): `spRelease?.(); spRelease = null;`.

**Editor (plan 4, `synth-studio-editor.js`):**
- :8 adds `const isSpeechTrack = t => !!t && t.instrument === 'speech';`.
- :57 speech clips get the class `ss-clip-speech`. Their label is the first 40 characters of `c.speech?.text` (whitespace collapsed), or `c.name` when empty.
- Before :92 the piano roll markup starts with `<div class="ss-rs-clipbar" data-rs-clipbar data-track-id="…" data-clip-id="…"></div>` when `isSpeechTrack(track)`. After the `innerHTML` assignment, call `options.onSpeechClip?.({ host: editor.querySelector('[data-rs-clipbar]'), trackId: track.id, clipId: clip.id, track, clip })`.
- Do not rewrite line 9, which holds a backslash-u escape. New code that needs "·" uses `String.fromCodePoint(0xb7)`.

**DOM (`data-rs-*`) and CSS (`ss-rs-*`):**

| Element | Markup |
|---|---|
| Workbench | `<section class="ss-rs-workbench" data-speech-panel hidden>` |
| Panel root | `<div class="ss-rs" data-rs-state="loading\|idle\|rendering\|speaking\|error" data-rs-chip="al2" data-rs-target="free\|clip" data-rs-peak="0">`. It gets `data-rs-ready` once `status().state === 'ready'`. `data-rs-peak` holds the last Speak peak with 3 decimals |
| Target line | `<header class="ss-rs-target"><span data-rs-target-text></span><button data-rs-new-track></button></header>` |
| Chip cards | `<div class="ss-rs-chips" role="radiogroup">`, with `<button class="ss-rs-chip" data-rs-chip-card="ti99\|sc01\|al2" aria-pressed>` holding `<i class="ss-rs-led"></i>` |
| Text | `<div class="ss-rs-text"><textarea data-rs-text maxlength="2000"></textarea><div class="ss-rs-lang" role="group"><button data-rs-lang="en\|de" aria-pressed></button></div><select data-rs-presets></select></div>`; option values are preset ids |
| Strip | `<div class="ss-rs-strip" data-rs-strip>`, with `<button class="ss-rs-unit" data-rs-unit="<i>">` holding `<span class="ss-rs-syl">`. Errors get `is-error`. The editor is `<div class="ss-rs-phones" data-rs-phones-editor hidden><input data-rs-phones><button data-rs-phones-save></button><button data-rs-phones-cancel></button></div>` |
| Knobs | `<div class="ss-rs-knobs">`, with `<input type="range" data-ss-kind="knob" data-rs-knob="speed\|glide\|vibratoDepth\|vibratoRate\|clock">` |
| Transport | `<div class="ss-rs-transport"><button data-rs-speak></button><button data-rs-stop></button><button data-rs-export></button>`; amended 2026-12-16: the demo menu button `<button data-rs-demos aria-haspopup="menu">` is in the transport (plan 5) |
| Keyboard | `<div class="ss-rs-keys" data-rs-keys>`, with `<button data-rs-key="<midi>">`. The keys map like SID (Z–M from 48, Q–P from 60) |
| Arrange clip bar | `<div class="ss-rs-clipbar" data-rs-clipbar>`, holding:<ul><li>`<input type="text" maxlength="2000" data-rs-cliptext>`</li><li>`<div class="ss-rs-lang"><button data-rs-cliplang="en\|de"></button></div>`</li><li>`<em class="ss-audio-state" data-rs-clipstate="ready\|pending\|failed\|too_long\|empty">`</li><li>`<button data-rs-clip-open>` (plan 5)</li></ul> |

**Speech tab keys:** Space = Speak/Stop, Esc = stop, the note keys sing through `live()`. **Mode rules** live in `desktop-app-synth-studio-speech.css` (plan 5); `modern.css` is not edited:

```css
.ss-app[data-mode=speech] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }
.ss-app .ss-rs-workbench { display: none; }
.ss-app[data-mode=speech] .ss-rs-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }
```

**Bundle** (plan 5, after `scripts/build-ui-bundles.js:181`):

```js
  {
    out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js',
    parts: [
      'ui/js/desktop/apps/synth-studio-speech-voice.js',
      'ui/js/desktop/apps/synth-studio-speech-strip.js',
      'ui/js/desktop/apps/synth-studio-speech-keys.js',
      'ui/js/desktop/apps/synth-studio-speech.js'
    ]
  },
```

(amended 2026-12-16) The speech bundle parts, in order, are `synth-studio-speech-voice.js`, `-strip.js`, `-keys.js`, `-songs.js`, `speech-songs/silicon-heart.js`, `speech-songs/nachtstrom.js`, `speech-songs/satellite-lullaby.js`, `speech-songs/three-chip-choir.js`, `synth-studio-speech-demos.js` and `synth-studio-speech.js` last (`scripts/build-ui-bundles.js` lines 183–197). Plan 6 inserts no part. Every part is UMD, so Node can load it.

**module-loader** (`module-loader.js:436–437`):
- Plan 4 appends `'/css/desktop-app-synth-studio-speech.css'` to the styles.
- Plan 4 inserts these scripts after `'/js/desktop/bundles/synth-studio-sid.bundle.js'`:
  - `'/js/desktop/apps/synth-studio-speech-abi.js'`
  - `'/js/desktop/apps/synth-studio-speech-lexicon.js'`
  - `'/js/desktop/apps/synth-studio-speech-text.js'`
  - `'/js/desktop/apps/synth-studio-speech-chips.js'`
  - `'/js/desktop/apps/synth-studio-speech-ti99.js'`
  - `'/js/desktop/apps/synth-studio-speech-pitch.js'`
  - `'/js/desktop/apps/synth-studio-speech-score.js'`
  - `'/js/desktop/apps/synth-studio-speech-host.js'`
- Plan 5 adds `'/js/desktop/bundles/synth-studio-speech.bundle.js'` after the host.
- The Worker is loaded by URL only.

### 4l. i18n keys (`synthStudio.*`, all 16 files: cs da de el en es fr hi it ja nl no pl pt sv zh)

Placeholders use `{name}`, as in `tr('sd_arr_subtune', { n })`. None of these keys may equal an `rs_*` wasm export name (4b `EXPORT_NAMES`).

| Key | English | Plan |
|---|---|---|
| `rs_instrument` | Retro Speech | 4 |
| `rs_track_label` | Retro Speech · {chip} | 4 |
| `rs_chip_ti99` | TI-99/4A (CD2501E) | 4 |
| `rs_chip_sc01` | Votrax SC-01A | 4 |
| `rs_chip_al2` | SPO256-AL2 | 4 |
| `rs_clip_text` | Speech text | 4 |
| `rs_clip_placeholder` | Words to sing, for example hel-lo world | 4 |
| `rs_lang` | Language | 4 |
| `rs_lang_en` | English | 4 |
| `rs_lang_de` | German | 4 |
| `rs_clip_rendering` | Rendering speech… | 4 |
| `rs_clip_failed` | The speech clip could not be rendered. | 4 |
| `rs_clip_too_long` | The speech clip is longer than 180 seconds and cannot be rendered. | 4 |
| `rs_clip_empty` | Add notes to this clip. Each note sings one syllable. | 4 |
| `rs_engine_failed` | The speech engine could not be loaded. Speech stays silent. | 4 |
| `rs_dict_failed` | The English dictionary could not be loaded. English words use the spelling rules instead. | 4 |
| `rs_de_failed` | The German rules could not be loaded. German text uses the English rules instead. | 4 |
| `rs_chip_unavailable` | {chip} is unavailable because its ROM could not be loaded. | 4 |
| `mode_speech` | Speech | 5 |
| `shortcuts_speech` | Esc: stop · Z–M / Q–P: sing · Space: speak/stop · Alt+1–9: views | 5 |
| `rs_target_free` | Free text | 5 |
| `rs_target_clip` | Editing: {track} · {clip} | 5 |
| `rs_new_track` | New speech track | 5 |
| `rs_chip_pick` | Speech chip | 5 |
| `rs_text` | Text | 5 |
| `rs_text_placeholder` | Type something to say or sing… | 5 |
| `rs_presets` | Presets | 5 |
| `rs_preset_greeting` | Greeting | 5 |
| `rs_strip` | Syllables | 5 |
| `rs_strip_edit` | Edit the phonemes of {word} | 5 |
| `rs_phones_save` | Use these phonemes | 5 |
| `rs_phones_cancel` | Cancel | 5 |
| `rs_phone_error` | Unknown phoneme: {phone} | 5 |
| `rs_speed` | Speed | 5 |
| `rs_glide` | Glide | 5 |
| `rs_vibrato_depth` | Vibrato depth | 5 |
| `rs_vibrato_rate` | Vibrato rate | 5 |
| `rs_clock` | Clock | 5 |
| `rs_speak` | Speak | 5 |
| `rs_stop` | Stop | 5 |
| `rs_export_wav` | Export WAV | 5 |
| `rs_exported` | The spoken text was exported as WAV. | 5 |
| `rs_keys` | Test keyboard | 5 |
| `rs_clip_open` | Open in Speech tab | 5 |
| `rs_loading` | Loading the speech engine… | 5 |
| `rs_speaking` | Speaking… | 5 |
| `rs_speak_failed` | The text could not be spoken. | 5 |
| `rs_preset_countdown` | Countdown | 6 |
| `rs_preset_alphabet` | Alphabet | 6 |
| `rs_preset_weather` | Weather report | 6 |
| `rs_preset_computer_de` | Ich bin ein Computer | 6 |
| `rs_preset_robot_de` | Robot (German) | 6 |
| `rs_preset_numbers` | Numbers | 6 |
| `rs_preset_goodbye` | Goodbye | 6 |
| `rs_demos` | Demo songs (amended 2026-12-16: the demo keys `rs_demo`, `rs_demo_confirm` and `rs_demo_name` are dropped) | 5 |
| `rs_demo_failed` | The demo song could not be loaded. | 5 |

**Totals:** plan 4 adds 18 keys, plan 5 adds 29 and plan 6 adds 7 (amended 2026-12-16: the seven `rs_preset_*` keys; was 10). The plan 5 count of 29 is not re-counted here.

**Preset ids:** `greeting`, `countdown`, `alphabet`, `weather`, `computer-de`, `robot-de`, `numbers`, `goodbye`. The key is `rs_preset_` plus the id with `-` replaced by `_`.

**Plan 5 also changes "Alt+1–8" to "Alt+1–9"** in these 6 existing keys in all 16 files:
- `shortcuts_mix` (en :13873);
- `shortcuts_perform` (:13874, which keeps "1–7: chords");
- `shortcuts_sound` (:13876);
- `shortcuts_strudel` (:13877);
- `shortcuts_tracker` (:14074);
- `shortcuts_sid` (:14343).

The replacement is a regex on the value only: `/(Alt\s*\+\s*1\s*[–-]\s*)8/`. Each must match exactly once per key and file.

**Plan 6's i18n audit** is modelled on SID plan 6 Task 9. It checks:
- every `rs_*` key used in the speech UI code and `synth-studio.js` exists and is non-empty in all 16 languages;
- placeholders survive;
- non-English values are not copies of the English. The copy check runs only on English values with two or more words of three or more letters (the SID rule). It skips four keys: `rs_chip_ti99`, `rs_chip_sc01`, `rs_chip_al2` and `rs_preset_computer_de` (amended 2026-12-16: `rs_demo_name` is dropped);
- no `synthStudio.*` value still names Alt+1–8;
- the 4b `EXPORT_NAMES` are excluded.

### 4m. Vendor manifests, pins and notices

**`ui/js/vendor/speech/manifest.json`** (written by `build-speech-vendor.mjs`):

```json
{
  "schema": 1,
  "abiVersion": 1,
  "engineVersion": 1,
  "emsdk": "7.0.1",
  "mame": "ff00703ad65a44f4f4a5762bf5495f78423fdf56",
  "wasm": { "file": "speech.wasm", "bytes": 0, "sha256": "" },
  "imports": ["env.emscripten_notify_memory_growth"],
  "exports": ["memory", "_initialize", "rs_abi_version", "rs_version", "rs_alloc", "rs_free", "rs_create", "rs_destroy", "rs_load_rom", "rs_set_clock", "rs_play", "rs_render", "rs_ti99_tables", "rs_get"],
  "sourceTreeSha256": "",
  "flags": { "compile": [], "link": [] }
}
```

The build fills in `bytes`, `sha256`, `sourceTreeSha256` and the two flag arrays from the real build. The zero and empty values above only show the types. `sourceTreeSha256` is the SHA-256 over the sorted lines `relative/path\0sha256-of-LF-normalised-content\n` of every file under `tools/speech-wasm/src/`.
- **`--check`** (offline, fast) verifies:
  - the wasm bytes and SHA-256;
  - the source tree hash;
  - the provenance line in every `src/mame/` file;
  - the wasm import section equals `imports`;
  - the required exports are present.
- **`--verify`** rebuilds into a temp directory and compares byte for byte.

**`tools/speech-content/sources.json`** (plan 1 writes `schema` and `roms`; plan 2 adds the other groups):

```json
{
  "schema": 1,
  "roms": {
    "sc01": { "url": "https://raw.githubusercontent.com/badvision/jace/935697d0ee9d6972be5356be38fbc904bc4a0c6a/src/main/resources/jace/data/sc01a.bin",
              "bytes": 512, "sha256": "854f7d07fa0cd09afb06dc86216456f47e1a07bbd03810b4161dba2e49055dc4",
              "out": "roms/sc01a.bin", "outSha1": "1d6da90b1807a01b5e186ef08476119a862b5e6d" },
    "al2":  { "url": "https://raw.githubusercontent.com/GmEsoft/SP0256_CTS256A-AL2/7d10f77af79be549429b3371b9945b91bc1d5b49/SP0256/sp0256_al2.cpp",
              "bytes": 12419, "sha256": "fe47ade0dda380b983e4c37334c0b6d00475f2adaaf0ef9ba87ad62663e23959",
              "convert": { "array": "mask", "offset": 0, "length": 2048, "bitReverse": false },
              "out": "roms/sp0256a-al2.bin", "outSha1": "e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc",
              "outSha256": "98c280fd082169c54081e503dfe7d7d9a6fd46d4ffcc973e199ea0e1d9bc1ac9" }
  },
  "cmudict": {
    "url": "https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/cmudict.dict",
    "bytes": 3618488, "sha256": "81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22",
    "license": { "url": "https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/LICENSE",
                 "bytes": 1754, "sha256": "bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a" },
    "out": "cmudict.bin", "format": "CMUD1", "maxBytes": 1048576,
    "payloadBytes": 1225124, "payloadSha256": "48cb718ab0886dc2a5fd2470027ccb44e846f6dece3e35d959fe4a25385ac4eb"
  },
  "epitran": {
    "commit": "d917be7eebbc40a113a55c927103650a8e3f2e2d",
    "raw": "https://raw.githubusercontent.com/dmort27/epitran/d917be7eebbc40a113a55c927103650a8e3f2e2d/",
    "files": [
      { "path": "epitran/data/map/deu-Latn.csv", "bytes": 782, "sha256": "8199d1f7d59cda84d14bbd3f2d91dfe2763c58028a7a7e22b6e8fae06bba4603" },
      { "path": "epitran/data/pre/deu-Latn.txt", "bytes": 113, "sha256": "a3bc4ac8746e74f539b88b25c93fbbdb2b6a688bf4a499d0fba7f074464d9e18" },
      { "path": "epitran/data/post/deu-Latn.txt", "bytes": 2690, "sha256": "45b53f020c1bc21da02007d97a5c2bf480795ad1bcb9ca1fc9c0fdfce00f4bca" },
      { "path": "LICENSE.txt", "bytes": 1082, "sha256": "bd46b34e5bc6a0b5042a7fb115058213b7ffa112a864124b0a67ecb92cf040d5" }
    ],
    "verify": [],
    "patches": "tools/speech-content/de-patches.json",
    "out": "de-rules.json", "outSha256": "f58c9c258399e5fd177862a4cd1b2c8af8af5cc98abe1f3f60b04cd6c4f2a500"
  },
  "nrl": {
    "url": "https://www.tuhs.org/Usenet/comp.sources.unix/1985-March/004962.html",
    "bytes": 39798, "sha256": "39c797755636d9138e9b44d438ffa91722ad569f191b9e9a1754d43e4804007b",
    "use": "provenance"
  }
}
```

- `epitran.verify` gets the entries for `epitran/rules.py` and `epitran/simple.py`. Plan 2 adds them by running `--pin` and reading the files. They are downloaded and checked, never shipped.
- If plan 2's build of `de-rules.json` differs from the probe hash only in formatting, plan 2 re-pins `outSha256` with `--pin` and says so in its notes.

**Content-script modes:**
- **Default:** download into the cache (`AURAGO_SPEECH_CACHE`, default `~/.cache/aurago-speech`), check every SHA-256, write the outputs.
- **`--check`** (offline):
  - ROM sizes, SHA-1 and SHA-256;
  - `cmudict.bin`: gzip magic `1f 8b`, size ≤ `maxBytes`, decompressed size and SHA-256, CMUD header;
  - `de-rules.json` SHA-256;
  - both NOTICE files present.
- **`--pin`:** writes the hashes of the cached downloads and outputs back into `sources.json`.
- Downloads use `redirect: 'manual'` and the size caps, with `USER_AGENT = 'AuraGo-build-speech-content'`. `main()` runs only when the script is the entry point.

**`tools/speech-wasm/measurements.json`** (plan 1):

```
{ "schema": 1, "engineVersion": 1,
  "leadSamples": { "ti99": n, "sc01": n, "al2": n }, "leadSpreadSamples": { "ti99": n, "sc01": n, "al2": n },
  "lagSamples": { "sc01": n }, "lagSpreadSamples": { "sc01": n },
  "leadByClock": { "ti99": { "-12": n, …, "12": n }, "sc01": { "-12": n, …, "12": n }, "al2": { "-12": n, …, "12": n } },
  "leadErrorSamples": { "ti99": n, "sc01": n, "al2": n },
  "leadErrorByClockSamples": { "sc01": { "-12": n, …, "12": n } },
  "leadRestSamples": { "o": [12 numbers], "eh1": [12 numbers] },
  "gain": { "f0": [40, 56.5685, 80, 113.137, 160, 226.274, 320, 452.548, 640, 905.097, 1000],
            "ti99": [dB x11], "sc01": [dB x11], "al2": [dB x11] },
  "durMs": { "al2": [64 numbers], "sc01": [64 numbers] },
  "native": { "al2Hz": 108.70, "ti99Idx40Hz": 98.77, "sc01Formula": true },
  "vowel": { "al2": <code of AA>, "sc01": <code of AH1>, "ti99": [energy, 0, pitchIdx, k1..k10] } }
```

`leadByClock` holds one lead per chip for each clock step from −12 to 12, keyed by the step as a string (the schema shows the two end points). Plan 1 measures every step. Plan 3 uses it only in its clock test (P29). (amended 2026-12-15) The file holds all 25 steps. The new keys are: `leadErrorSamples`, the largest distance of a chip's leads from its lead (for sc01, over the event-time and rest leads too); `leadErrorByClockSamples`, the sc01 distance from each clock's midpoint; `leadRestSamples`, the sc01 leads after a rest, for the first phones `o` and `eh1`, ordered f0 55/110/440 Hz by rest 60/100/200/400 ms; and `lagSpreadSamples`, the sc01 lag's range over f0. Plan 3 may ignore them.

**Measurement definitions:**
- **Lead:**
  - Render a vowel-only utterance with F0 at 55, 110 and 440 Hz, at 8 event times `4410 + k·1379`.
  - Onset = the first output sample whose 2 ms RMS reaches −20 dB of the sustained RMS (200–700 ms after the event).
  - `lead` = round(median(onset − event time)); `spread` = max − min.
  - (amended 2026-12-15) sc01: `lead` = the midpoint of the range of leads over 47 semitones from 55 to 784 Hz (440 · 2^(n/12), n = −36..10), at event time 0 and at the 8 event times; `spread` = max − min over the same leads.
- **sc01 lag:** the same measure for a vowel written while PA0 plays inside a running utterance.
- **Gain:** dB = L(110 Hz) − L(f), where L is the RMS level in dBFS of the sustained vowel from 200 to 700 ms, at clock 0.
- **durMs:** busy time per allophone at native pitch and clock 0, from `RS_GET_BUSY_SAMPLES`.

**`tools/speech-wasm/goldens.json`** (plan 1): `{ "schema": 1, "engineVersion": 1, "renders": [{ "id", "chip", "clock", "frames", "sha256" }] }`.
- The event lists are fixtures in `p1Engine`.
- The SHA-256 is over the Float32 LE bytes of `rs_render`.
- `node scripts/test-synth-studio-speech.mjs --pin-goldens` rewrites the file; it is used only by plan 1, or when `RS_ENGINE_VERSION` is bumped.

**`ui/js/vendor/speech/roms/NOTICE.txt`** (plan 1, exact text, amended 2026-12-15):

```
ROM images for Synth Studio Retro Speech

sp0256a-al2.bin (2048 bytes, SHA-1 e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc)
  ROM contents of the General Instrument SP0256-AL2 speech chip. Microchip Technology Inc. holds the
  copyright and owns the algorithms and data in it.
  In an email of 9 August 2007 Microchip's legal department told Joe Zbiciak: "Yes, you may distribute
  the ROM data specified below so long as you acknowledge Microchip's ownership of the algorithms."
  The email is addressed to him. It does not say that the permission covers other distributors. Included by decision of the AuraGo project owner.
  The email is quoted at https://k1.spdns.de/Vintage/Sinclair/82/Peripherals/Currah%20uSpeech/Technical%20Information/SP0256-AL2%20ROM%20Image%20COPY.html
  The bytes were taken from the data array in https://github.com/GmEsoft/SP0256_CTS256A-AL2 at
  7d10f77af79be549429b3371b9945b91bc1d5b49 (SP0256/sp0256_al2.cpp, offset 0, not bit-reversed).
  Only the ROM bytes are used. No code from that repository is shipped or compiled.

sc01a.bin (512 bytes, SHA-1 1d6da90b1807a01b5e186ef08476119a862b5e6d)
  ROM contents of the Votrax SC-01-A speech chip. Votrax was a division of Federal Screw Works.
  Neither the source repository nor the file states a copyright holder or a licence for the ROM
  contents; the licence status is unknown. Included by decision of the AuraGo project owner.
  Source: https://github.com/badvision/jace at 935697d0ee9d6972be5356be38fbc904bc4a0c6a
  (src/main/resources/jace/data/sc01a.bin).
```

**`ui/js/vendor/speech/NOTICE.txt`** has five sections, each owned by one plan.

| Section | Owner | Content |
|---|---|---|
| Heading | 1 | `Synth Studio Retro Speech - third-party notices`, then one line: own AuraGo code and data are MIT |
| `1. speech.wasm - speech chip emulation adapted from MAME` | 1 | <ul><li>The repository URL and commit `ff00703ad65a44f4f4a5762bf5495f78423fdf56`.</li><li>The four BSD-3-Clause file groups with their copyright holders (spec 1.4): tms5220.cpp/.h (Frank Palazzolo, Aaron Giles, Jonathan Gevaryahu, Raphael Nabet, Couriersud, Michael Zapf); tms5110r.hxx (Frank Palazzolo, Couriersud, Jonathan Gevaryahu); votrax.cpp/.h (Olivier Galibert); sp0256.cpp/.h (Joseph Zbiciak, Tim Lindner).</li><li>One sentence on the AuraGo changes: framework replaced by a shim, pitch override paths, utterance resets, AL2 cut. The adapted sources are in `tools/speech-wasm/`.</li><li>The full standard BSD-3-Clause text.</li></ul> |
| `2. ROM images` | 1 | "See roms/NOTICE.txt." |
| `3. cmudict.bin - CMU Pronouncing Dictionary` | 2 | <ul><li>Source URL and commit.</li><li>"Repacked into the CMUD v1 format; first pronunciation of each headword only."</li><li>The verbatim pinned `LICENSE` (SHA-256 `bd4ce8e4…3542a`).</li></ul> |
| `4. de-rules.json - German rules adapted from Epitran` | 2 | <ul><li>Source URL and commit.</li><li>The verbatim `LICENSE.txt` (MIT, "Copyright (c) 2016 David Mortensen").</li><li>"AuraGo modifications: patches P1-P22 (amended 2026-12-16) and the unstressed-prefix split, listed in tools/speech-content/de-patches.json."</li></ul> |
| `5. English letter-to-sound fallback` | 2 | <ul><li>NRL Report 7948 (Elovitz, Johnson, McHugh, Shore, 1976), from John A. Wasser's 1985 C port; Wasser's public-domain statement quoted.</li><li>"Ported to JavaScript in synth-studio-speech-lexicon.js; left-context first-character check fixed."</li></ul> |
| `6. ti99-phones.json, ti99-golden.json` | 3 | "Own data (MIT). Values typed from published acoustic-phonetics averages (Peterson and Barney 1952; Klatt 1980); no tables copied." |

**`licences/THIRD_PARTY_NOTICES.md`** sections go between :247 and `## Browser Linux (unkernel)` (:248):
- `## Synth Studio Retro Speech — speech chip engines (MAME cores)` (plan 1);
- `## Synth Studio Retro Speech — ROMs` (plan 1);
- `## Synth Studio Retro Speech — text data (CMUdict, Epitran, NRL rules)` (plan 2, with the D11 "left-context check fixed" sentence).

**`.gitattributes`** (plan 1, after :80):

```
tools/speech-wasm/** text eol=lf
tools/speech-content/** text eol=lf
ui/js/vendor/speech/*.wasm binary
ui/js/vendor/speech/*.bin binary
ui/js/vendor/speech/roms/*.bin binary
```

**`.gitignore`** (plan 1, after :125):

```
!ui/js/vendor/speech/
!ui/js/vendor/speech/**/
!ui/js/vendor/speech/**/*.bin
```

---

## 5. Cross-plan conventions

**Where to work**
- Work in the main checkout `C:\Users\Andi\Documents\repo\AuraGo`, on `main`, with no worktree.
- Shells reset their directory, so every command starts with `Set-Location C:\Users\Andi\Documents\repo\AuraGo;`.
- Scratch scripts and outputs go in `C:\disposable\speech\`, never in the repository. The TI-99 audition set goes in `C:\disposable\speech\ti99-audition\`, acceptance renders in `C:\disposable\speech\acceptance\`.
- Write scripts with a file-write tool, never with bash heredocs.

**Commits (other sessions commit in this checkout)**
- Every task ends in exactly one commit of its own paths:

  ```
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- <own paths>
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "<type>(speech): <summary>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
  ```

  - `git diff --cached --name-only` must list only your files. If anything else is staged, stop and report.
  - The detect-changes result is expected to be partial.
  - The last command prints `0`.
- Never `git add -A`, `git add .` or `git commit -a`. Never commit, restore or stash another session's changes.
- Types: `build`, `feat`, `test`, `docs`, `fix`.
- `*.bin` is ignored globally until plan 1's re-include lands. New files under `docs/` and new `AGENTS.md` files need `git add -f`.

**GitNexus**
- Before editing an existing function: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "<symbol>" --direction upstream --repo .`.
  - Report the callers and the risk, and warn on HIGH or CRITICAL.
  - The index is stale. An `UNKNOWN` or empty result is unresolved: confirm it with a text search.
  - Generic names (`create`, `render`, `play`, `stop`) can resolve to the wrong file. Confirm them by text search in the named file.
- detect-changes before every commit (above).

**Shared-file protocol**
- **Shared files:**
  - the 16 `ui/lang/desktop/*.json`;
  - `scripts/build-ui-bundles.js` (it already carries another session's uncommitted line);
  - `ui/js/desktop/core/module-loader.js` (dirty from another session at the time of writing);
  - `ui/js/desktop/apps/synth-studio.js`;
  - `package.json`, `.gitattributes`, `.gitignore`;
  - `licences/THIRD_PARTY_NOTICES.md`;
  - `ui/desktop_synth_studio_browser_test.go`;
  - `scripts/test-synth-studio-registration.mjs`;
  - `scripts/test-synth-studio-speech.mjs`.
- **Clean file** (`git diff --quiet -- <file>` exits 0 before your edit): edit, then `git add -- <file>`.
- **Dirty file** (another session's changes): edit anyway, but stage only your hunks:

  ```
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs <file> "<marker regex>" C:\disposable\speech\own.patch
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch
  Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- <file>
  ```

  - Read the cached diff. It must show only your lines.
  - If one of your hunks also holds foreign lines, run `git restore --staged -- <file>` (this only unstages), stop and report.
  - Write the patch file from Node, never with a PowerShell `>` redirect (that writes UTF-16).
  - Markers:
    - `synth-studio-speech` for module-loader and build-ui-bundles;
    - `synthStudio\.(rs_|mode_speech|shortcuts_)` for language files;
    - `speech|Speech` elsewhere.
- **`C:\disposable\speech\keep-hunk.mjs`.** The first plan that needs it writes it with this exact content:

  ```js
  // keep-hunk.mjs <file> <marker-regex> <out.patch>: writes the hunks of `git diff -- <file>` whose changed lines match the marker.
  import { execFileSync } from 'node:child_process';
  import { writeFileSync } from 'node:fs';
  const [file, marker, out] = process.argv.slice(2);
  if (!file || !marker || !out) { console.error('usage: node keep-hunk.mjs <file> <marker-regex> <out.patch>'); process.exit(2); }
  const re = new RegExp(marker);
  const diff = execFileSync('git', ['-c', 'core.quotepath=off', 'diff', '--no-color', '-U3', '--', file], { encoding: 'utf8' });
  const head = [], hunks = [];
  let cur = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@')) { cur = [line]; hunks.push(cur); }
    else if (cur) cur.push(line);
    else head.push(line);
  }
  const changed = (h) => h.slice(1).filter((l) => (l.startsWith('+') || l.startsWith('-')));
  const keep = hunks.filter((h) => changed(h).some((l) => re.test(l)));
  if (!keep.length) { console.error('no hunk matches ' + marker); process.exit(1); }
  const mixed = keep.filter((h) => changed(h).some((l) => !re.test(l))).length;
  writeFileSync(out, head.join('\n') + '\n' + keep.map((h) => h.join('\n').replace(/\n+$/, '')).join('\n') + '\n');
  console.log('kept ' + keep.length + ' of ' + hunks.length + ' hunks; ' + mixed + ' kept hunks also change unmarked lines - read git diff --cached');
  ```

- **Bundle:**
  - run `npm run build:ui`;
  - commit only `synth-studio-speech.bundle.js` and leave other rewritten bundles unstaged;
  - if `npm run check:ui` fails only on a bundle that is not speech, note it and go on.
- **i18n:**
  - Insert with one scratch Node script per task.
  - Each key goes after the last existing `synthStudio.` key, in all 16 files in one pass, with real translations.
  - Keep each file's line endings and indentation.

**Tests (lean: essential behaviour only; no stress, fuzz, property or mutation suites; no re-review loops)**
- `scripts/test-synth-studio-speech.mjs` (plan 1 creates it):
  - First line `// SPDX-License-Identifier: MIT`.
  - A `loadUmd(relPath, extraGlobals)` helper, as in the SID test.
  - One async section per plan, placed above `async function main()`: `p1Engine`, `p2Text`, `p3Score`, `p4Arrange`, `p5Panel`, `p6Acceptance`.
  - `main()` calls the existing sections in order and must keep ending with `console.log('synth-studio-speech: all checks passed')`.
  - Run it with `npm run test:synth-studio`. The speech part must finish in under 60 s.
- What each section must test:

  | Section | Must test |
  |---|---|
  | `p1Engine` | Determinism; goldens; native pitch (al2 108.70 Hz ±0.5%, ti99 index 40 at 98.77 Hz ±0.5%, the sc01 formula); A3 measures 220 Hz ±3% on each chip; al2 "hello" lasts 4999 native samples with and without an override; lead spread ≤ 88 samples on ti99 and al2, and on sc01 the largest error from the midpoint ≤ 176 · 2^(−clock/12) samples (amended 2026-12-15); the sc01 fricative level above 312 Hz; ROM sizes and SHA-1; ABI errors (ARG, STATE, RANGE); Worker `renderRequest` and limiter |
  | `p2Text` | Dictionary lookup and the NRL fallback; English and German numbers; German rules on the probe's fixed word list; inline phonemes and errors; `-`, `_` and `~`; one primary stress per German word; RX rules |
  | `p3Score` | Every phone maps on every chip; AL2 variant rules on fixed cases; syllable assignment, chords, wrap, legato and shrinking; glide and vibrato curves; D4 (vowel onset ±5 ms of the note at 50, 110, 220, 440, 800 Hz on every chip, through the real engine); D6 (±3 dB); measured data equals `measurements.json` |
  | `p4Arrange` | Model v5 fields, ranges and errors; v4 round trip; `addTrack('audio')` on a v5 project; cache keys change exactly when a render input changes; prune, retain, retry, `too_long`, `empty` |
  | `p5Panel` | Strip mapping (units ↔ text offsets, inline write-back); key map; live cursor, chords and reset; `encodeWavMono` header |
  | `p6Acceptance` | Demo: each speech track audible, peak ≤ −1 dBFS; the i18n audit; presets parse without errors |

- **The browser test is run only by the controller, never by subagents.** Tasks may add code inside `// ---- SPEECH ----` … `// ---- SPEECH end ----`. The block goes after `// ---- SID end ----` (:879) and before :880, with helpers named `rsWait` and `rsKey`. The controller runs:

  ```
  AURAGO_RUN_BROWSER_SMOKE=1 GOCACHE='D:\dev-cache\go-build' GOTMPDIR='D:\tmp\go-build' go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v
  ```

- Every Go command sets `GOCACHE=D:\dev-cache\go-build` and `GOTMPDIR=D:\tmp\go-build`. Group runs as `-run '(?i)(a|b)'` and count the PASS lines.
- **Guards that must stay green:**
  - `TestShippedWebAssetsLoadNothingExternal`;
  - the docs tests in `internal/audit/desktop_features_docs_test.go`, run by exact name;
  - `go vet ./ui`;
  - the assetpack test;
  - `node scripts/test-synth-studio-registration.mjs`.

**Code rules**
- **No external runtime assets.** Build-time downloads are pinned by URL and SHA-256.
- **Never write backslash-u escapes in JS or Go source** (the Write tool decodes them). Use `String.fromCodePoint(...)` in JS and `\x5c` in Go strings.
- **Static tests** that read text normalise line endings with `.replace(/\r\n/g, '\n')`.
- **Licence headers:**
  - own JS, scripts and the `src/aurago/` files start with `// SPDX-License-Identifier: MIT`;
  - adapted MAME files keep their first lines (`// license:BSD-3-Clause`, `// copyright-holders:…`), then line 3 is exactly `// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/<file>`;
  - `synth-studio-speech-lexicon.js` adds a second line: `// Portions: NRL letter-to-sound rules (public domain, J. A. Wasser 1985 port); German rule engine adapted from Epitran (MIT, Copyright (c) 2016 David Mortensen).`
- **Probe files copied into the repo:** the task names the source path and the SHA-256 of the copied file. It shows the full content when the file is under about 400 lines.
- **Keep each JS file under about 800 lines.** Split with a new bundle part or module and say so.
- **Workflow:**
  - a maker agent implements each task;
  - there is one combined reader review per plan;
  - the controller runs the browser test and asks the user for every no-go decision.

---

## 6. Integration points (verified 2026-12-10)

| File:line (current) | What is there | Change | Plan | GitNexus symbol |
|---|---|---|---|---|
| `synth-studio-model.js:285–292` | `assertInstrument(value, version = 3)`; audio at ≥4 | Speech at ≥5, `E_PROJECT_VERSION` below | 4 | `assertInstrument` |
| `synth-studio-model.js:342–352` | `normalizedClip(source, ids, totals, allowAudio = true)` | `allowSpeech` parameter, `speech` key | 4 | `normalizedClip` |
| `synth-studio-model.js:499` | Version list 1–4 | 1–5 and new message | 4 | `validate` |
| `synth-studio-model.js:535–565` | Track map, `trackKeysV` (:536), `normalizedClip(…, version >= 4)` (:561) | v<5 speech check, `'speech'` key, `track.speech`, `version >= 5` | 4 | `validate` |
| `synth-studio-model.js:566–576` | Audio cross-check, 15 melodic tracks | Speech cross-checks after :572 | 4 | `validate` |
| `synth-studio-model.js:630–633` | `createClip` calls `assertInstrument(instrument)` | Allows `speech` | 4 | `createClip` |
| `synth-studio-model.js:635–661` | `addTrack`; `:658 if (instrument === 'audio') project.version = 4;` | Speech branch; `Math.max` (P21) | 4 | `addTrack` |
| `synth-studio-model.js:1105` | Export list | `SPEECH_CHIPS`, `SPEECH_DEFAULTS`, `SPEECH_TEXT_MAX`, `isSpeechTrack` | 4 | — |
| `synth-studio-audio.js:117–129`, `:142`, `:171` | Track and clip objects in `normalizeProject` | Copy `speech` | 4 | `normalizeProject` |
| `synth-studio-audio.js:202–228` | `allEvents`; `:214` audio event | Speech branch | 4 | `allEvents` |
| `synth-studio-audio.js:386–391` | `create`; `audioBuffer` option | `speechBuffer` option | 4 | `create` (audio) |
| `synth-studio-audio.js:702–715` | Audio branch in `play` | Buffer by track kind | 4 | `play` (audio) |
| `synth-studio-audio.js:1051–1052`, `:1088–1093` | `renderWav` option and audio branch | Same | 4 | `renderWav` |
| `synth-studio-audio.js:870–893`, `:972` | `noteOn`/`scheduleNote` use `resolveTrack`; return object | `playBuffer` | 5 | `create` (audio) |
| `synth-studio-export.js:146` | `audio.renderWav(stemProject(...), { audioBuffer: options.audioBuffer })` | Add `speechBuffer` | 4 | `renderStems` |
| `synth-studio-editor.js:8–9` | `isAudioTrack`, `audioLabel` (line 9 holds a backslash-u escape; do not rewrite it) | Add `isSpeechTrack` after :8 | 4 | — |
| `synth-studio-editor.js:57` | Lane clip markup and label | `ss-clip-speech`, text label | 4 | `render` (editor) |
| `synth-studio-editor.js:71–77`, `:92` | Audio panel branch; piano-roll header | Clip bar before the header, `onSpeechClip` | 4 | `render` (editor) |
| `synth-studio-editor.js:227–230`, `:283–288` | `dropItem` and double-click guard audio only | No change; speech lanes accept drops and new clips | 4 | — |
| `synth-studio-midi.js:152–156` | `approximateGM` | `speech` → 54 | 4 | `approximateGM` |
| `synth-studio-workspace.js:3–4` | `MODES`, `MODE_NAME` | Add `speech` | 5 | — |
| `synth-studio-workspace.js:129–134` | SID section | Speech section after it | 5 | `create` (workspace) |
| `synth-studio-workspace.js:213–218` | SID toggle in `render` | Speech toggle after it | 5 | `render` (workspace) |
| `synth-studio-workspace.js:346`, `:350` | `sid`, `isSid` | `speech`, `isSpeech` | 5 | — |
| `synth-studio.js:23` | `SynthStudioAudio.create({ audioBuffer: clipBuffer })` | Add `speechBuffer` | 4 | — |
| `synth-studio.js:54`, `:56` | `MODE_HINTS`; `let … sid …` | `speech` | 5 | — |
| `synth-studio.js:63` | `isAudioTrack` | Helpers after it | 4 | — |
| `synth-studio.js:143–183` (`:159`) | Editor options, `onAudioClip` | `onSpeechClip` | 4 | — |
| `synth-studio.js:185–193` (`:192`) | Workspace options, `onSid` | `onSpeech` | 5 | — |
| `synth-studio.js:198`, `:209`, `:221`, `:233` | `beforePlay` of Strudel, RB-338, Tracker, SID | `speech?.stop?.()` | 5 | — |
| `synth-studio.js:228–239` | `ensureSid` and restore | `ensureSpeech` after :239 | 5 | — |
| `synth-studio.js:342`, `:619`, `:719` | Instrument names in the global select, rail and mixer | `instLabel` | 4 | `status`, `renderSoundRail`, `renderMixer` |
| `synth-studio.js:370–389` (`:372`, `:385`) | `refresh`, focus attributes | `data-rs-cliptext`; `speech?.refresh?.()` | 4, 5 | `refresh` |
| `synth-studio.js:392–424` | `CLIP_KINDS`, releases, `prepareClips` | `spHost`, `spRelease`, `speechClipBuffer`, `prepareSpeech`, `scheduleSpeechPrepare` | 4 | `prepareClips` |
| `synth-studio.js:473–493` | `renderAudioClip` | `renderSpeechClip` after it; "Open in Speech tab" (plan 5) | 4, 5 | — |
| `synth-studio.js:504–524` (`:521`) | `mutate` | Schedule speech prepare | 4 | `mutate` |
| `synth-studio.js:529–549` | `insert` (`:534` guard) | Speech branch before :533 | 4 | `insert` |
| `synth-studio.js:568–581` | `duplicateTrackById` | Copy `speech` | 4 | `duplicateTrackById` |
| `synth-studio.js:586–610` (`:587`, `:590`, `:599`, `:605–606`) | `renderLibrary` | Speech items and rail | 4 | `renderLibrary` |
| `synth-studio.js:640–684` (`:648`, `:650`, `:666`, `:667`, `:679`) | `renderInspector` | Speech tag, no synth controls | 4 | `renderInspector` |
| `synth-studio.js:686–705` (`:694`, `:696`, `:699`, `:702`) | `renderQuickStrip` | Same | 4 | `renderQuickStrip` |
| `synth-studio.js:906–935` (`:907`, `:925`) | `play`, `stop` | `speech?.stop?.()`, `allOff` | 5 | `play`, `stop` |
| `synth-studio.js:937–950` | `audition` | Speech guard (4), live route (5) | 4, 5 | `audition` |
| `synth-studio.js:955–988` (`:978`) | `noteOn` | Speech guard (4), live (5) | 4, 5 | `noteOn` |
| `synth-studio.js:1091–1115` (`:1099`, `:1103`) | `exportFile` | `speechBuffer` | 4 | `exportFile` |
| `synth-studio.js:1315–1322`, `:1381` | `applyInstrument`, `data-instrument` change | Guards | 4 | — |
| `synth-studio.js:1404`, `:1417` | `MODE_KEYS`, SID keyboard return | `'9'`, speech return | 5 | — |
| `synth-studio.js:1469`, `:1475` | Dispose list, instance `sid` | `speech`, `spRelease` | 4, 5 | — |
| `module-loader.js:436–437` | Synth Studio styles and scripts | 4k | 4, 5 | — |
| `build-ui-bundles.js:168–181` | SID bundle entry | Speech entry after :181 | 5, 6 | — |
| `test-synth-studio-registration.mjs:31`, `:49–50` | CSS assert, script list | Speech CSS and scripts | 4, 5 | — |
| `package.json:17` | `test:synth-studio` ends with the SID test | Add the speech test | 1 | — |
| `desktop_synth_studio_browser_test.go:22`, `:23`, `:879` | CSS links, script list, `// ---- SID end ----` | Speech CSS and scripts; block | 4, 5, 6 | — |
| `.gitattributes:73–80`; `.gitignore:123–125` | SID lines | Speech lines after them | 1 | — |
| `licences/THIRD_PARTY_NOTICES.md:247/248` | Before `## Browser Linux (unkernel)` | Speech sections | 1, 2 | — |
| `ui/lang/desktop/en.json:13873`, `:13874`, `:13876`, `:13877`, `:14074`, `:14343` | "Alt+1–8" (de.json has the same line numbers) | "Alt+1–9" | 5 | — |
| `assets/web-assets.json:5` | `.bin .wasm .json .txt` allowed under `ui` | None | — | — |

**Docs (plan 6).** The probe lines are below; plan 6 re-verifies them.
- `documentation/synth-studio.md`: :15, :18–19 (Alt+1–Alt+8), :43, :46–48 (SID bullet), :84, :201, :277, :323, :365–367.
- `documentation/manuals/en/36-synth-studio.md`: :13 ("The Eight Workspace Modes"), :32 (Alt+1–Alt+8), :35, :44, :46–57, :228, :272–273, :348.
- `documentation/manuals/de/36-synth-studio.md`: :12, :30–31, :45, :47, :57–58, :231, :366–371.
- `ui/js/desktop/apps/AGENTS.md`: :894, :899–903, :909–917, :969.
- `scripts/AGENTS.md`: after :127 (SID block).

---

## 7. Spikes and go/no-go

### 7.1 Plan 1 Task 1: AL2 engine in the repo build

**Scope:**
- `tools/speech-wasm/` with all adapted sources: probe copies plus the D3, P5 and P6 changes for al2.
- A first `build-speech-vendor.mjs` that builds the full wasm with the 4a flags.
- The ROM part of `build-speech-content.mjs`.
- A scratch Node harness in `C:\disposable\speech\`.

**GO when all of these hold:**
1. The build succeeds with emsdk 7.0.1. The only import is `env.emscripten_notify_memory_growth`, and the size is under 250 KB.
2. The AL2 ROM is downloaded, pinned and converted. Its SHA-1 is `e60fcb5f…` and its SHA-256 is `98c280fd…`.
3. "hello" at native pitch lasts 4999 native samples. Native f0 is 108.70 Hz ±0.5%.
4. F0 = 220 Hz measures 220 Hz ±3%, and the duration is still 4999 native samples.
5. All 64 allophones at F0 ∈ {40, 110, 440, 1000} Hz never exceed |x| = 1.0 (no overflow bursts, trap 1).
6. Render speed is at least 100× real time.

**Later gate in plan 1 (after the sc01 and ti99 tasks):**
- The lead spread is ≤ 88 samples (2 ms) on ti99 and al2 at f0 ∈ {55, 110, 440}. (amended 2026-12-15) For sc01, the largest error from the midpoint is ≤ 176 · 2^(−clock/12) samples, including a first phone at sample 0 and a start after a rest.
- The lead at clock ±12 matches the scaling rule within ±2 ms.

**No-go:** the plan stops and the controller reports to the user. There is no AL2 fallback in the spec. If only the lead gate fails, the controller decides whether D4's ±5 ms is relaxed for that chip.

### 7.2 Plan 3 Task 1: TI-99 listening spike (spec 7)

**Scope:** draft `ti99-phones.json`, `synth-studio-speech-ti99.js` and `build-speech-ti99.mjs --audition`. These render 10 test words to `C:\disposable\speech\ti99-audition\` through the real engine.

**GO:**
- earshot `describe` ranks "Speech" or "Speech synthesizer" among the top 3 AudioSet classes for at least 8 of the 10 words;
- and the controller, listening, agrees.

**No-go:** the defined fallback.
- Render each phone with the al2 core, resample to 8 kHz, run LPC analysis per 25 ms frame and quantise to the CD2501E tables.
- `ti99-phones.json` then carries the derived frames instead of formants. Plan 3 records which path shipped in its notes and in `NOTICE.txt` section 6.

---

## 8. Acceptance list (plan 6)

1. `npm run test:synth-studio` ends with `synth-studio-speech: all checks passed`, and all other Synth Studio suites pass.
2. `node scripts/build-speech-vendor.mjs --check` and `--verify` pass.
3. `node scripts/build-speech-content.mjs --check` passes. A full run from an empty `AURAGO_SPEECH_CACHE` reproduces every output: byte-identical ROMs and `de-rules.json`, and the `cmudict.bin` payload SHA-256.
4. `node scripts/build-speech-ti99.mjs --check` passes.
5. `node scripts/test-synth-studio-registration.mjs`, `npm run build:ui` and `npm run check:ui` pass (non-speech bundle drift is noted, not fixed).
6. The controller's browser test passes with the full `SPEECH` block:
   - Arrange: a v5 project with an al2 speech track loads; the clip turns `ready`; the label shows the text; play gives a meter peak > 0.01; a clip-bar text change re-renders.
   - Tab: Alt+9 selects it; `.ss-rs[data-rs-ready]`; the transport is hidden; Speak "greeting" gives `data-rs-peak` > 0.01; a test-keyboard key moves the live cursor.
   - Demo: three speech tracks (ti99, sc01, al2) become `ready` within 60 s.
   - No `fixtureErrors`.
7. Go guards pass, by exact name: `TestShippedWebAssetsLoadNothingExternal`, the four docs tests touched by plan 6 (`TestStorymakerAndDesktopAppsAreDocumented`, `TestDocumentationLinksResolve`, `TestManualHubChapterCountMatchesTheFiles`, `TestNewManualChaptersAreIndexed`), `go vet ./ui` and the assetpack test.
8. Measured in `p1Engine`/`p3Score`:
   - A3 is 220 Hz ±3% on each chip;
   - native pitch checks pass;
   - al2 syllable length is unchanged under the override;
   - vowel onset within ±5 ms of the note on every chip (D4);
   - a sustained vowel within ±3 dB of its 110 Hz level across each chip's range (D6).
9. Demo: every speech track is audible (RMS > −40 dBFS) and peaks at or below −1 dBFS.
10. Sizes: `speech.wasm` < 250 KB; `cmudict.bin` ≤ 1 MiB.
11. The i18n audit passes. No Synth Studio string names Alt+1–8.
12. Licences:
    - `NOTICE.txt`, `roms/NOTICE.txt` and the three `THIRD_PARTY_NOTICES` sections are present;
    - a search of the repo finds no GmEsoft source and no LGPL/GPL file under `tools/speech-wasm/`;
    - every `src/mame/` file has its provenance line.
13. Listening: earshot `describe` of one rendered phrase per chip (in `C:\disposable\speech\acceptance\`) ranks "Speech" or "Speech synthesizer" in the top 3.
14. Plan 6 lists a manual checklist for the user: listening per chip, German phrases, live keyboard latency, export WAV.

---

## Notes for the controller

**Contract conflicts resolved in this plan**
- **`speechBuffer(track, clip)` → `speechBuffer(track, clip, { tempo, ppq })` (P20).** The render depends on tempo. The engine already holds `info.tempo` and `info.ppq`.
- **One Worker → two Workers (P2), and the handle pool → fresh handles per request (P3).** Spec 3.4 asked for both. A long clip render would otherwise block live notes, and handles cannot be rewound.
- **ROMs move from plan 2 to plan 1 (P9).** Plan 1's AL2 spike and its Node tests need the ROM. Plan 1 creates `build-speech-content.mjs` and `sources.json` with the ROM group only.
- **D4's "−maxLead".** It becomes a per-request `trim = lead(chip, clock)` (P4); one request is always one chip.
- **D4's "live notes accept the lead".** Live buffers are trimmed too (P16), so the lead never reaches the user. If you want D4 literally, drop P16. Nothing else depends on it.
- **D4 only names a reset for ti99.** P5 adds an utterance-start phase reset on sc01 and al2. The probe's 5–10 ms spreads come from free-running pitch counters, and ±5 ms is impossible without it at low f0.
- **P6 adds an AL2 "cut" flag** (`p[0] & 1` on `RS_EV_PHONE`) without changing the event layout. Without it, al2 note timing is quantised to whole allophones (50–250 ms). It is untested in the probe; plan 1 tests it. If you prefer the spec's queue-only al2, remove P6 before plan 1 starts.
- **D4's ±5 ms test** is defined for syllables that start an utterance (after a rest), on every chip. In-utterance timing is bounded by the chip's grain: the ti99 25 ms frame grid, al2 allophones unless cut, sc01 commits at native pitch periods. Plan 3 states those tolerances.
- **ABI error values.** The probe values are kept (ARG −1, STATE −2, RANGE −3, NOMEM −4); spec 3.2 named "the SID codes", whose numbers differ (P22).
- **`addTrack(p, 'audio')`** currently sets version 4 unconditionally and would break a v5 project. Plan 4 fixes it (P21).
- **The Arrange clip text commits on `change`,** with a draft restored across editor re-renders (P12). The editor rebuilds its markup with `innerHTML`.
- **"New speech track" seeds notes** (P13: one quarter note per syllable, at most 16, pitch 57). Spec 10 says the clip holds the text; without notes it would be silent.
- **Speed (P28).** It cannot shorten al2 or sc01 consonant allophones (fixed in ROM). Only the clock knob does that. Spec 5.3 "native durations divided by speed" fully holds only for ti99.
- **The demo is a Speech-tab menu with four songs (P17, amended 2026-12-16),** not a second header Demo entry. `synth-studio-model.js` is already over 1,100 lines.
- **Presets.** Plan 5 ships one preset (`greeting`), because the browser test speaks one; plan 6 adds seven (P18).
- **OPTION is removed and `RS_GET_NATIVE_PERIOD` is kept** (P7, P8).
- **Spec 3.3's "WASI shim functions" and the `--verify` name.** The single allowed import is `env.emscripten_notify_memory_growth` (D8). The modes are named `--check`/`--verify` per the spec, not SID's `--rebuild-check`.

**Could not be verified**
- The resampler passband and aliasing (probe trap 14 says "not measured").
- Epitran `rules.py` and `simple.py` semantics (D10). Plan 2 downloads, pins and reads them.
- The ti99 lead after the per-utterance reset is unmeasured. The probe only measured the free grid.
- The AL2 cut flag (P6) and the sc01/al2 phase resets (P5) are design decisions, not probe results.
- Whether `de-rules.json` rebuilt by the content script is byte-identical to the probe's `f58c9c25…`. Plan 2 may re-pin it.
- The docs line numbers in section 6 come from the probe. The code lines were re-read on 2026-12-10, but other sessions move lines.
- The CMUD header field P (235) is taken from the probe report. Plan 2 checks it against the decoded file.

**Things other sessions may collide with**
- At the time of writing, `ui/js/desktop/core/module-loader.js` and `scripts/build-ui-bundles.js` carry another session's uncommitted changes. Plans 4–6 must stage with `keep-hunk.mjs`.
- The 16 desktop language files are clean today; only `ui/lang/forma/*` is dirty.
