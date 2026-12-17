# Retro Speech instrument for Synth Studio: design

This spec covers Retro Speech, a speech-chip instrument for Synth Studio. It emulates three vintage speech chips in WebAssembly: the TI-99/4A Speech Synthesizer (CD2501E, a TMS5200), the Votrax SC-01A and the GI SPO256-AL2. You type any text. A speech track sings it, one syllable per note, at the note's pitch.

It is sub-project 3 of 3:
- the Amiga Tracker (sub-project 1) is merged into local main as `b89965419`;
- SID Studio (sub-project 2) is complete on local main up to `6dd5b0e49`.

Status: design approved by the user on 2026-12-10 ("Write the spec"). An overview plan (plan 0) and the implementation plans follow. Plan 0 wins wherever it is more specific.

## 0. Decisions at a glance

| Topic | Decision |
|---|---|
| What it is | A track instrument (`speech`) plus a 9th mode tab "Speech" (mode id `speech`, Alt+9) |
| Notes and text | **Sing syllables:** each note sings the next syllable of its clip's text at the note's pitch, and a long note holds the vowel. The text wraps when it runs out |
| Where the text lives | Per clip: each note clip on a speech track carries its own text and language |
| Languages | English and German, switched per clip. Inline phonemes `[...]` work in both |
| Chips | TI-99/4A Speech Synthesizer (CD2501E = TMS5200 family), Votrax SC-01A, GI SPO256-AL2 |
| Engines | MAME's emulator cores (BSD-3-Clause), extracted into one standalone wasm module `speech.wasm`, plus a small AuraGo pitch patch per chip |
| TI-99 phonemes | Our own allophone set: formant targets turned into LPC frames and quantised to the real CD2501E tables. No TI data is shipped |
| ROMs shipped | `sc01a.bin` (512 B) and `sp0256a-al2.bin` (2 KiB), both checked against MAME's SHA-1 |
| English text | CMU Pronouncing Dictionary, loaded on first use, with the public-domain NRL letter-to-sound rules as the fallback |
| German text | Letter-to-sound rules adapted from Epitran `deu-Latn` (MIT), mapped onto the chips' English sounds |
| Rendering | Each speech clip is rendered in a Worker as one continuous chip performance, then cached. Playback, WAV export and stems use the same buffer |
| Live play | The test keyboard and live notes on a speech track render one syllable on demand |
| Project model | Project version 5: instrument value `speech`, track field `speech` (chip and voice settings), clip field `speech` (text and language) |
| Look | Synth Studio hardware skin (graphite, LEDs), like the RB-338, Tracker and SID tabs |
| Toolchain | emsdk 7.0.1 at `C:\dev\emsdk`, the same as Tracker and SID, pinned in `tools/speech-wasm/emsdk-version.txt` |
| Wasm ABI | Standalone wasm with a raw C ABI (`rs_*` exports), no emscripten JS glue, the WASI shim from the Tracker |
| Testing | Lean: Node tests, vendor and content checks, one browser test block, i18n guards, an earshot listening check at acceptance |
| Licensing | MAME cores BSD-3-Clause, CMUdict BSD-2-style, Epitran MIT, NRL rules public domain, AL2 ROM under Microchip's distribution permission, SC-01A ROM at the user's risk. No GPL code, so no `sources.zip` (corrected 2026-12-15: the permission was given to Joe Zbiciak only, see roms/NOTICE.txt) |

---

## 1. Context and decisions

### 1.1 The original request (German, 2026-12-04)

> synth studio soll einen amiga tracker editor und player haben für die klassischen amiga tracker dateien und einen sid editor und player für die c64 sid music. ausserdem soll ein retro speech modul vorhanden sein das man in synthstudio als instrument verwenden kann das ti99, vortrax und spo256al2 speech synthese emuliert mit frei wählbarem text

### 1.2 Inherited decisions

These come from the Tracker spec, `plans/2026-12-04-synth-studio-amiga-tracker-design.md` section 1.3.

- **Engines:** original emulators are compiled to WebAssembly. emscripten may be installed; it already is (emsdk 7.0.1).
- **ROMs:** original speech ROM dumps are shipped, and the user accepts the legal risk.
  - That decision also named the TE-II allophone LPC data.
  - Decision U5 below replaces that part, because no source for that data exists.

### 1.3 User decisions for Retro Speech (AskUserQuestion, 2026-12-10, do not re-ask)

| # | Topic | Decision |
|---|---|---|
| U1 | Notes and text | Sing syllables. Each note sings the next syllable or word at its pitch, and a long note holds the vowel. `_` joins words onto one note, so a whole phrase can sit on one note. The text wraps when it runs out |
| U2 | Text home | Per clip. Copying a clip copies its text. Editing notes only shifts syllables inside that clip |
| U3 | Placement | A 9th tab "Speech" (chip front panel: chip, text, phonemes, voice, test keyboard, WAV export) plus the instrument on tracks. The selected clip's text can also be edited in Arrange |
| U4 | Languages | English and German. German uses its own letter-to-sound rules mapped onto the chips' English phonemes. Expect an accent |
| U5 | TI-99 data | Our own allophone set, quantised to the real CD2501E tables and played by MAME's TMS5200 core. TE-II data is not used |
| U6 | Rendering | Render each clip as one continuous chip performance, cache it, and play it through the audio-clip path. Live keys render one syllable on demand |

### 1.4 External facts (read 2026-12-10)

MAME sources were read at commit `ff00703ad65a44f4f4a5762bf5495f78423fdf56` (master, 2026-12-10). MAME as a whole is GPL-2.0+, but over 90% of its files are BSD-3-Clause, and the per-file header applies when a file is used on its own.

**Emulator files**

| File | Licence | Copyright holders | Lines |
|---|---|---|---|
| `src/devices/sound/tms5220.cpp` / `.h` | BSD-3-Clause | Frank Palazzolo, Aaron Giles, Jonathan Gevaryahu, Raphael Nabet, Couriersud, Michael Zapf | 2221 / 283 |
| `src/devices/sound/tms5110r.hxx` (LPC tables) | BSD-3-Clause | Frank Palazzolo, Couriersud, Jonathan Gevaryahu | 713 |
| `src/devices/sound/votrax.cpp` / `.h` | BSD-3-Clause | Olivier Galibert | 1059 / 201 |
| `src/devices/sound/sp0256.cpp` / `.h` | BSD-3-Clause | Joseph Zbiciak, Tim Lindner | 1331 / 131 |

`src/devices/bus/ti99/sidecar/speechsyn.cpp` is LGPL-2.1+ and is **not** used. It only shows the TI-99 setup: `CD2501E(config, m_vsp, 640000L)` gives 8 kHz output. In tms5220.cpp the CD2501E selects the table set `T0285_2501E_coeff`:
- energy `TI_028X_LATER_ENERGY`;
- pitch `TI_2501E_PITCH`;
- K coefficients `TI_2801_2501E_LPC`;
- chirp `TI_LATER_CHIRP`;
- interpolation `TI_INTERP`;
- bit widths 4, 6, {5,5,4,4,4,4,4,3,3,3}.

tms5110r.hxx says this LPC table "is verified to match the decap".

**Framework dependencies and extraction**

| Chip | MAME dependencies | Plain core to keep | Extraction |
|---|---|---|---|
| TMS5220 | `device_t`, sound stream, devcb pins, one timer, save states | `process()`, `parse_frame()`, the FIFO and the commands | Moderate; feed frame bits directly instead of the bus |
| SC-01 | `device_t`, sound stream, one timer, a 512-byte ROM region | Filter builders (pure math) | Easy to moderate; the timer becomes sample counting |
| SP0256 | `device_t`, sound stream, ROM region | Zbiciak's C: `micro()`, `lpc12_t::update()`, `regdec()` | Easy |

**Pitch, native rates and injection points**

| Chip | Native rate | Native pitch | Injection point |
|---|---|---|---|
| CD2501E | clock/80 = 8 kHz | Pitch index into `TI_2501E_PITCH`, periods {0, 14 … 211}, about 571 Hz down to 38 Hz | The pitch counter compare (`m_pitch_count >= m_current_pitch`, tms5220.cpp:1205–1207) |
| SC-01A | stream main/18 = 40 kHz; chip clock main/36 = 20 kHz at 720 kHz | Two-bit inflection plus F1, about 78–154 Hz | The pitch counter reset (votrax.cpp:518–524) |
| SPO256-AL2 | clock/312 = 10 kHz at 3.12 MHz | Period register `r[1]`; AL2 vowels all use period 91, about 110 Hz | The impulse period (`cnt += per`, sp0256.cpp:213–219) |

Side effects of overriding pitch:
- **CD2501E:** the 52-sample chirp is cut short above about 154 Hz, and the 9-bit mask caps the period at 511.
- **SC-01A:**
  - the glottal pulse (72 ticks) is cut short above about 278 Hz;
  - the counter is 8-bit;
  - the filter commit (`(m_pitch & 0xf9) == 0x08`) and the noise gate (`m_pitch & 0x40`) read counter bits.
- **SPO256:** the frame repeat counter `rpt` counts pitch periods, so a period override changes syllable length unless a shadow counter at the native period drives `rpt`.

**ROMs**

| File | Size | MAME CRC32 | MAME SHA-1 | Source |
|---|---|---|---|---|
| `sc01a.bin` | 0x200 | `fc416227` | `1d6da90b1807a01b5e186ef08476119a862b5e6d` | badvision/jace, commit `935697d0ee9d6972be5356be38fbc904bc4a0c6a`, `src/main/resources/jace/data/sc01a.bin` (git blob `da13e04d0d79bfeae439c97a9a3dbbb1405d815b`). The repo is Apache-2.0, with no ROM-specific statement |
| `sp0256a-al2.bin` | 0x800 | `b504ac15` | `e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc` | Chosen in plan 2's probe; see 11.1 |

Microchip's statement on the AL2 ROM (via a mirror of the original page): Microchip holds the copyright and grants a "non-exclusive worldwide right to distribute this ROM as long as I acknowledge this copyright." Some AL2 dumps are bit-reversed. The SHA-1 check catches that. (corrected 2026-12-15: the permission was given to Joe Zbiciak only, see roms/NOTICE.txt)

**Text sources**

| Source | Licence | Pinned at | Size |
|---|---|---|---|
| CMU Pronouncing Dictionary, `cmudict.dict` | BSD-2-style, Carnegie Mellon University | github.com/cmusphinx/cmudict `74790861f652b15e4ac49015a90074ad62a27690` | 3,618,488 bytes, 135,166 lines, 914,702 bytes at gzip -9; 39 phones with stress digits |
| NRL letter-to-sound rules (Elovitz, Johnson, McHugh, Shore, NRL Report 7948, 1976) | John A. Wasser's 1985 C port: "The translation rules are from a government study and are probably in the public domain … The rest of the code … is now in the public domain." | comp.sources.unix, 1985-03 | Small |
| Epitran German | MIT, "Copyright (c) 2016 David Mortensen" | github.com/dmort27/epitran `d917be7eebbc40a113a55c927103650a8e3f2e2d`, `epitran/data/map/deu-Latn.csv`, `pre/deu-Latn.txt`, `post/deu-Latn.txt` | 782 + 2,690 bytes |

eSpeak-NG's German rules (GPL-3.0) and the GmEsoft AL2 code (GPL-3.0-or-later) are **not** used as code.

**Chip phoneme inventories**

SC-01, codes 0x00–0x3F (MAME `s_phone_table`):
```
EH3 EH2 EH1 PA0 DT A1 A2 ZH  AH2 I3 I2 I1 M N B V  CH SH Z AW1 NG AH1 OO1 OO
L K J H G F D S  A AY Y1 UH3 AH P O I  U Y T R E W AE AE1
AW2 UH2 UH1 UH O2 O1 IU U1  THV TH ER EH E1 AW PA1 STOP
```

SPO256-AL2 allophones, codes 0x00–0x3F:
```
PA1 PA2 PA3 PA4 PA5 OY AY EH  KK3 PP JH NN1 IH TT2 RR1 AX  MM TT1 DH1 IY EY DD1 UW1 AO
AA YY2 AE HH1 BB1 TH UH UW2  AW DD2 GG3 VV GG1 SH ZH RR2  FF KK2 KK1 ZZ NG LL WW XR
WH YY1 CH ER1 ER2 OW DH2 SS  NN2 HH2 OR AR YR GG2 EL BB2
```

**TE-II (background, not used)**
- TE-II's allophone list (127 codes) is documented on Ninerpedia.
- Its LPC data has never been published, and the cartridge dump has no stable licensed source.
- LPC data encoded for TMS5220 tables plays wrongly on a TMS5200, so any TI-99 data must be quantised to the CD2501E tables.

---

## 2. Placement

- **Speech tab:** the 9th mode tab "Speech", mode id `speech`, shortcut Alt+9.
  - `synth-studio-workspace.js`: `MODES` and `MODE_NAME`.
  - `synth-studio.js`: `MODE_KEYS`.
  - Like the RB-338, Tracker and SID tabs, it hides the global transport and has its own Speak/Stop controls.
- **Speech tracks:** a new instrument value `speech` sits next to `audio`.
  - They show in Arrange, the Mixer and the track list like other tracks, with their own icon.
  - Their clips are note clips that also carry text.
  - The instrument picker offers "Retro Speech" with the three chips. Picking it creates a speech track with an empty clip.
- **Playback:** speech tracks play as part of normal Arrange playback.
  - The Speech tab's own Speak preview and test keyboard follow the same exclusivity as the other module tabs: starting them stops Arrange, Strudel, RB-338, Tracker and SID playback, and the reverse.

## 3. Engines and build

### 3.1 Engines

One wasm module, `speech.wasm`, holds three cores:

| Chip id | Chip | Core | Native rate | Data |
|---|---|---|---|---|
| `ti99` | CD2501E (TMS5200 family) | MAME tms5220 core with the `T0285_2501E_coeff` tables | 8 kHz (640 kHz clock) | Frames from our own allophones (section 7) |
| `sc01` | Votrax SC-01A | MAME votrax core | 40 kHz stream (720 kHz clock) | `sc01a.bin` |
| `al2` | GI SPO256-AL2 | MAME sp0256 core | 10 kHz (3.12 MHz clock) | `sp0256a-al2.bin` |

**Extraction**
- The device framework is replaced by a thin shim: no `device_t`, a plain render loop instead of the sound stream, sample counters instead of timers, and no save states.
- Each extracted file keeps MAME's licence header and adds one line: `Adapted for AuraGo from MAME ff00703ad, <path>`.

**AuraGo pitch patch:** each core gets one override, active only when a target f0 is set. With no f0 set the core runs exactly as MAME does.
- **ti99:** a fractional pitch phase accumulator replaces `m_current_pitch` in the counter compare, for voiced frames only. Voicing still comes from the frame. Frame timing is unchanged.
- **sc01:** the reset compare uses `round(cclock / f0)`. The counter is widened to 16 bits so low notes work. The filter commit and the noise gate keep reading the same low-order bits, so their timing per pitch period stays as MAME has it.
- **al2:** impulses use the target period. A shadow counter at the native `per` still decrements `rpt`, so allophone lengths stay native.

**Pitch range:** each chip has a playable f0 range, measured in plan 1 Task 1.
- The starting values are ti99 45–570 Hz, sc01 60–500 Hz and al2 50–800 Hz.
- A note outside its chip's range is moved by whole octaves into it.

**Clock knob:** the track's clock setting (±12 steps; one step = 2^(1/12)) scales the chip's clock.
- This shifts formants and native speed like a real clock change, which is the circuit-bending sound.
- The f0 override keeps the sung pitch on the note.

**Output**
- Each core renders at its native rate.
- AuraGo C code resamples to 44,100 Hz mono float (windowed-sinc, 32 taps), the same rate as the SID host's `RATE`.
- The same input gives byte-identical output on the same build.

### 3.2 The `rs_*` ABI

The C ABI follows the SID `sd_*` shape. Plan 0 fixes the exact signatures.

| Call | What it does |
|---|---|
| `rs_create(chip)` / `rs_destroy(h)` | One handle per chip voice |
| `rs_load_rom(h, ptr, len)` | sc01 and al2 only. The length must be exact (512 or 2048), or the call returns ARG |
| `rs_set_clock(h, steps)` | The clock knob |
| `rs_play(h, events_ptr, count)` | Queue a timeline of chip events, each with a time in output samples. See below |
| `rs_render(h, out_ptr, frames)` | Render 44.1 kHz floats; returns the frames written |
| `rs_ti99_tables(ptr)` | Exports the CD2501E energy, pitch and K tables, so JS quantises against the same data the core plays |
| `rs_version()` | The engine version, used in the clip cache key |

The event kinds are:
- `phone(code)` for sc01 and al2;
- `frame(energy, pitch flag, k1..k10 indices)` for ti99, with the chip's own interpolation;
- `f0(hz)`, with 0 meaning native pitch;
- `gain(x)`;
- `stop`.

Errors use the SID codes (ARG, STATE, RANGE, crash). A handle that traps is discarded.

### 3.3 Toolchain, sources and build

- **Sources:** `tools/speech-wasm/` holds:
  - `emsdk-version.txt`;
  - `src/mame/`, the adapted cores and tables;
  - `src/aurago/`, the shim, ABI, resampler and pitch patch;
  - `PROVENANCE.md`, with the URL and SHA-256 of each original MAME file at `ff00703ad`.
  - The sources live in the repo, so the build needs no network.
- **`scripts/build-speech-vendor.mjs`** builds `ui/js/vendor/speech/speech.wasm` with emsdk 7.0.1:
  - standalone wasm;
  - no SjLj, no exceptions, since the cores are plain C/C++;
  - `-O3`.
  - It also writes `ui/js/vendor/speech/manifest.json`, which holds the wasm SHA-256 and size and the source tree SHA-256.
- **Modes:**
  - `--check` (offline, fast) verifies the manifest against the files, that every adapted file has its provenance line, and that the wasm imports only the WASI shim functions.
  - `--verify` rebuilds and compares byte for byte.
- **Expected size:** under 250 KB. Plan 1 measures it.

### 3.4 Loading and Worker

- **Loading:**
  - `synth-studio-speech-abi.js` instantiates `speech.wasm` from bytes or a `WebAssembly.Module`, like `SynthStudioSidAbi`.
  - It runs in the Worker and in Node tests.
  - `ui/js/desktop/core/module-loader.js` loads the speech scripts with Synth Studio.
  - The CMU dictionary loads lazily (section 4.2).
- **Worker:** `synth-studio-speech-worker.js` exposes `renderRequest`, `liveRequest` and `tablesRequest`.
  - It keeps a pool of up to 4 chip handles per chip id, one per chord voice.
  - Requests are queued, so one Worker serves all windows.

## 4. Text front end (`synth-studio-speech-text.js`)

### 4.1 Internal phone set

- **Base:** CMUdict's 39 ARPAbet phones (AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH), with vowel stress 0/1/2.
- **German additions:** four phones:
  - `UE` (ü);
  - `OE` (ö);
  - `XX` (the ich/ach fricative);
  - `RX` (vocalised final r).
- Every chip maps every phone (section 6). Inline phonemes use this set, so `[HH AH0 L OW1]` is valid, and stress digits are optional.

### 4.2 English

1. **Dictionary.** `ui/js/vendor/speech/cmudict.bin` is built by the content script from the pinned `cmudict.dict`. It keeps the first pronunciation of each headword and drops variants.
   - Encoding: words sorted, front-coded, and phones as one byte each; then gzip.
   - Size limit 1 MiB; the expected size is about 0.8 MB.
   - Loaded on first speech use with `fetch` and `DecompressionStream('gzip')`, then held per page.
2. **Fallback.** Words not in the dictionary go through the NRL rules. They are ported to JS from Wasser's 1985 public-domain C files, `ENGLISH.C` and `PHONEME.C`.
3. **Numbers.** Digits are spoken as English number words, for example 1984 → "nineteen eighty-four" and 2026 → "twenty twenty-six".
4. **Spelling.** A single capital letter, or a word in capitals of up to 4 letters with no dictionary entry, is spelled out. (amended 2026-12-16) In English a single `A` is the article, from the dictionary, when a word follows it on the same line. In German a word in capitals is spelled only if it has no vowel letter (a e i o u ä ö ü y) or is on a short list of abbreviations read as letters (ABC, ADAC, AEG, AOK, ARD, CDU, CSU, EDV, EM, EU, ICE, KI, LED, ORF, SOS, UKW, USA); every other word in capitals goes through the German rules, so NASA and DAS are words and ZDF is spelled.

### 4.3 German

- **Rules:** a greedy grapheme map with pre and post context rules, adapted from Epitran `deu-Latn` (MIT), producing IPA.
- **IPA to the internal set:** a fixed table. Examples:
  - `ç` and `x` → `XX`;
  - `y`, `ʏ` → `UE`;
  - `ø`, `œ` → `OE`;
  - `ɐ` → `RX`;
  - `ts` → `T S`;
  - `pf` → `P F`;
  - `ʁ` → `R`;
  - the long vowels go to the nearest ARPAbet vowel with stress 1.
- **Stress:** the first syllable of a word gets stress 1, except after the unstressed prefixes `be- ge- er- ver- zer- ent- emp-`.
- **Numbers:** spoken as German number words, for example 1984 → "neunzehnhundertvierundachtzig".
- **No dictionary:** the rules cover German. Inline phonemes fix single words.

### 4.4 Tokens and syllables

**Tokenising**
- Words are split on spaces and punctuation.
- `-` inside a word forces a syllable break and is not spoken.
- `_` joins words into one sung unit.
- `~` is a melisma: that note continues the previous syllable's vowel at the new pitch.
- `[ ... ]` is an inline phoneme group and counts as one word.
- `.` `!` `?` `,` are kept as phrase marks for Speak mode (section 5.3). They create no note.
- (amended 2026-12-16) A line break ends a phrase: the last syllable before it gets the mark `,` if it has no mark yet. A stronger mark stays, several line breaks in a row count once, and a line break before the first syllable or at the end of the text changes nothing. CRLF is the same as LF. A line break also ends a `_` join and a `-` break.

**Syllables**
- Each word's phones split into syllables at vowel nuclei, using maximal onset with an English onset list.
- A syllable is onset consonants + nucleus + coda consonants.
- The user's `-` breaks override the automatic split; between two `-` marks, the phones go to one syllable. (amended 2026-12-16) A trailing letter r before a break belongs to an ER or RX0 nucleus, so the consonants after it go to the next syllable (under-stand, Winter-sturm).

**Validation and output**
- Unknown characters are skipped.
- An unknown phone inside `[ ]` marks the group as an error. The Speech tab shows it, and the group is skipped in playback.
- The output is a list of sung units. Each unit holds syllables with phones and stress.
- An empty text gives one unit, `[AA1]` ("ah").

## 5. Singing and speaking (`synth-studio-speech-score.js`)

### 5.1 Assigning syllables to notes

- The clip's notes are sorted by start tick.
- **Chords:** notes that start on the same tick form a chord. A chord takes one syllable and sings it in up to 4 chip voices. Extra chord notes beyond 4 are dropped, keeping the 4 highest.
- **Order:** each new start tick takes the next syllable. A `~` takes no new syllable; it continues the previous vowel.
- **Wrap:** when the syllables run out, assignment starts again from the first.
- **Legato:** notes that overlap without starting together count as legato. The new note starts its syllable and the old voice ends at the new note-on.

### 5.2 Timing inside a note

A note runs from note-on `t0` to note-off `t1`, and the next note-on is `t2`.

- **Onset:** the onset consonants start at `t0` with native durations, divided by the track's speed.
- **Vowel:** the vowel starts after the onset and holds until the coda must start.
- **Coda:**
  - if there is a gap (`t1 < t2`), the coda ends at `t1` and silence follows;
  - if the notes are legato (`t1 >= t2`), the coda ends at `t2` and flows into the next onset with no stop.
- **Short notes:** if a note is too short for onset + 25 ms of vowel + coda, the consonants shrink proportionally to no less than 50%. If it is still too short, the coda is dropped, then the onset is shortened.
- **Holding the vowel**, per chip:
  - ti99 repeats the vowel's target frame, so the chip's interpolation keeps transitions smooth;
  - al2 repeats the vowel allophone and lets the shadow counter keep each repeat at native length;
  - sc01 re-latches the vowel phoneme before its native end.
- **Diphthongs** (AY AW OY EY OW): the first part holds and the offglide plays just before the coda.

### 5.3 Pitch, vibrato, controllers, velocity

**Pitch**
- f0 = 440 · 2^((pitch − 69 + bend · 2) / 12) Hz. The bend controller ranges −1..1, which is ±2 semitones.
- The result is octave-folded into the chip's range (3.1).
- **Glide:** when the notes are legato, f0 slides exponentially from the previous note's pitch over the track's glide time. Otherwise it jumps.

**Vibrato**
- Vibrato is a sine of the track's depth (0–1 semitone) and rate (1–10 Hz). It starts 150 ms into each held vowel.
- The modulation controller adds up to 1 semitone of extra depth.

**Velocity and timeline**
- Velocity scales the note's gain with the same curve the synth voices use.
- Pitch, bend and vibrato go to the core as `f0` events every 5 ms.
- Consonants keep the f0 of their note; unvoiced phones ignore it.

**Speak mode (Speech tab only)**
- The text is spoken with no notes, at native durations divided by speed. A simple contour sets the pitch:
  - the base f0 is the chip default (ti99 100 Hz, sc01 100 Hz, al2 110 Hz);
  - stressed syllables rise by 12%;
  - the pitch falls 20% across a phrase;
  - phrases end falling at `.` and `!` and rising at `?`;
  - `,` adds a 150 ms pause, and `.` `!` `?` add 300 ms.

### 5.4 Output of the score

The score produces one event timeline per chip voice, in output samples: phone or frame events, `f0`, `gain` and `stop`. The Worker renders each voice and sums them.
- Gain per voice is 1/√n for n voices.
- A soft limiter keeps the peak at or below −1 dBFS.

## 6. Chip mapping (`synth-studio-speech-chips.js`)

### 6.1 SPO256-AL2

- **Base mapping:** nearly one-to-one from the internal set, for example AA→AA, IY→IY, HH→HH1/HH2, ER→ER1/ER2, R→RR1/RR2.
- **Context variants:**
  - The allophone variants follow the AL2 datasheet's rules: KK1/2/3, GG1/2/3, TT1/2, DD1/2, NN1/2, YY1/2, HH1/2, UW1/2, DH1/2, RR1/2, BB1/2.
  - **Fixed in plan 3:** the exact rule table is written there from the datasheet. That is a known source, so it is not an open question.
  - Without a rule match, the first variant is used.
- **Pauses:** PA1–PA5 provide closure silences before stops and word gaps.
- **German phones:**
  - `UE` → IY with a short UW;
  - `OE` → ER1;
  - `XX` → HH2;
  - `RX` → AX.

### 6.2 SC-01A

- **Base mapping:** a table maps each internal phone to one or two SC-01 phonemes. Examples:
  - AA→AH1;
  - IY→E1;
  - UW→OO1;
  - AY→AH1 + I3;
  - HH→H;
  - R→R;
  - stops get a PA0 closure before them.
- **Length and pitch:** native durations come from the ROM. Vowel length variants (for example A, A1, A2; I1–I3; EH1–EH3) are chosen by stress (stressed → the long form). The inflection pins stay at 0 while the f0 override is active.
- **German phones:**
  - `UE` → IU;
  - `OE` → ER;
  - `XX` → SH;
  - `RX` → UH3.
- **Fixed in plan 3:** the full table is written there from MAME's phone list and the Votrax phonetic dictionary.

### 6.3 TI-99 (CD2501E)

Each internal phone maps to one of our own allophones (section 7). There are no context variants. The chip's own frame interpolation handles transitions, and the score inserts one transition frame between adjacent phones, half-way between their targets. (Amended 2026-12-17: this single halfway frame is replaced by formant tracks with consonant loci; see plan 6, execution notes.)

## 7. TI-99 allophones (own data)

- **Data:** `ui/js/vendor/speech/ti99-phones.json` (own data, MIT) holds one entry per internal phone (43 plus silence).
  - **Values:**
    - F1–F3 targets with bandwidths;
    - a voicing class (voiced, unvoiced, mixed, closure + burst);
    - relative amplitude;
    - native duration;
    - for stops and affricates, the closure and burst lengths and the burst's spectral pole.
  - **Sources of the values:** published acoustic-phonetics averages (vowel formants after Peterson & Barney 1952, consonant cues after Klatt 1980). The numbers are typed in as facts; no tables are copied.
- **Conversion,** in JS at render time in `synth-studio-speech-ti99.js`:
  1. Each 25 ms frame's formants become conjugate pole pairs at 8 kHz, plus one fixed spectral-tilt pole.
  2. The poles become a 10th-order polynomial, then reflection coefficients by step-down recursion.
  3. Each coefficient is quantised to the nearest entry of the CD2501E K tables, read from `rs_ti99_tables`.
  4. Amplitude is quantised to the energy table.
  - Unvoiced frames carry K1–K4 only, as the chip does.
- **`scripts/build-speech-ti99.mjs`:**
  - validates the table (ranges, every phone present, stable filters after quantisation);
  - renders an audition set of 10 test words to `C:\disposable\speech\ti99-audition\` with `--audition`, for the listening spike;
  - `--check` compares the quantised frames of a fixed reference phrase with a committed golden, `ui/js/vendor/speech/ti99-golden.json`.
- **Listening spike (plan 3, Task 1)**, go/no-go:
  - earshot `describe` must rank "Speech" or "Speech synthesizer" among the top 3 AudioSet classes for at least 8 of the 10 audition words;
  - the controller listens as well.
- **Fallback if no-go:** keep the core and replace the data.
  - Render each phone with the al2 core, resample to 8 kHz, run LPC analysis per 25 ms frame, and quantise to the CD2501E tables.
  - The result is still the TI-99 chip sound, built from AL2 phone shapes, deterministic and with no new external data.
  - Plan 3 records which path shipped.

## 8. Project model, version 5 (`synth-studio-model.js`)

**Versions**
- Supported versions become 1–5.
- Version 5 is version 4 plus:
  - the instrument value `speech`;
  - the track field `speech`;
  - the clip field `speech`.
- `addTrack(project, 'speech')` raises the project to version 5, the same as `audio` raises it to 4.
- A version 4 project loads and saves unchanged.

**Track field `speech`:** required on speech tracks and not allowed on other tracks.

| Key | Range | Default |
|---|---|---|
| `chip` | `ti99`, `sc01`, `al2` | `al2` |
| `speed` | 0.5–2 | 1 |
| `glide` | 0–0.5 s | 0.03 |
| `vibratoDepth` | 0–1 semitone | 0.15 |
| `vibratoRate` | 1–10 Hz | 5.5 |
| `clock` | integer −12..12 | 0 |

**Clip field `speech`:** allowed only on clips of speech tracks; optional there, and missing means empty text.
- `text`: a string of at most 2000 characters with no control characters except newline.
- `lang`: `en` or `de`; the default is `en`.

**Other rules**
- Speech track clips are note clips with notes and controllers, never `audio` clips.
- The usual track, clip and event limits apply. Speech tracks count toward the 15 non-drum tracks.
- Track params (tone, resonance, drive, attack, release) stay in the schema but do not affect speech, as with audio tracks. Volume, pan, reverb/delay sends and the fx inserts apply through the track bus.
- **New error codes:** `E_PROJECT_SPEECH` (a bad field or range) and `E_PROJECT_VERSION` (a speech track below version 5).

## 9. Host, cache and playback

### 9.1 Host (`synth-studio-speech-host.js`)

The host exports `SynthStudioSpeechHost`, shaped like the SID host:
- `RATE`;
- `renderer()`;
- `clips` (`prepare`, `buffer`, `state`, `retain`/`release` per window, `KEEP_UNUSED = 4`);
- `live()`;
- `speak(text, lang, voice)`;
- `dictionary()`.

**Cache key:** a hash of everything that changes the render:
- the engine version and the dictionary version;
- the track's `speech` settings;
- the clip's text and language;
- the notes and controllers;
- the clip length, tempo and ppq.

**Prepare and errors**
- `prepare` runs on load, undo/redo, export and window open, and after a debounced edit (150 ms).
- A failed entry is retried on the next `prepare`, as the SID and Tracker hosts now do.
- A clip whose render would exceed 180 s fails with `rs_clip_too_long`.

### 9.2 Audio engine

- `synth-studio-audio.js` gets one new callback, `speechBuffer(track, clip)`, next to `audioBuffer(clip)`.
- For speech tracks, the engine plays the clip's buffer through the existing `startAudioSource` path, which handles seeking into the buffer and loops. It creates no synth voices.
- A clip that is still pending plays silent.
- `renderWav` and `exportStems` call `prepare` first and wait for it, so export equals playback.

### 9.3 Live play

The test keyboard and live notes on a speech track (computer keyboard or MIDI) use `host.live()`.

**Syllable cursor**
- Live notes walk a syllable cursor through:
  - the selected clip's text, when the Speech tab is editing a clip;
  - otherwise the tab's free text.
- The cursor resets after 2 s with no notes.

**Rendering a live note**
- Note-on renders a head: the onset plus the vowel held at the note's pitch for up to 4 s. The head starts as soon as it arrives, typically 10–20 ms.
- Note-off renders a tail (the offglide and coda) and crossfades from the head in 10 ms.
- Chords use up to 4 voices.
- Live bend changes are not applied to a note that is already sounding.

## 10. Speech tab (UI)

The tab uses Synth Studio's hardware skin: graphite panels, LEDs, and the panel and knob components the RB-338/Tracker/SID tabs use. CSS classes are `ss-rs-*`, data attributes `data-rs-*`, and i18n keys `synthStudio.rs_*`.

**Layout, top to bottom**
1. **Target line**
   - It reads "Free text", or "Editing: <track> · <clip>" when a speech clip is selected in Arrange.
   - It has a "New speech track" button, which adds a speech track and a 4-bar clip holding the current text.
2. **Chip picker:** three chip cards (TI-99, Votrax SC-01A, SPO256-AL2), each with a small chip drawing and an LED. In clip mode it sets the track's chip.
3. **Text**
   - A text area with an en/de switch and a presets menu (section 11.3).
   - In clip mode it edits the clip's text through the project history (undoable, debounced into one step per editing burst).
4. **Phoneme and syllable strip**
   - Each sung unit appears as a block with its syllables.
   - Clicking a word opens its phones for editing. Saving writes an inline `[...]` group into the text in place of the word.
   - Errors show in red.
5. **Voice knobs:** speed, glide, vibrato depth, vibrato rate and clock. In clip mode they edit the track's `speech` settings.
6. **Transport:** Speak / Stop for Speak mode, and "Export WAV", which exports the spoken text as 44.1 kHz 16-bit mono.
7. **Test keyboard:** two octaves, with computer keys mapped like the Tracker and SID note keys. It sings syllables through the live cursor.

**In Arrange**
- Speech clips show the first 40 characters of their text on the clip.
- When a speech clip is selected, the clip area offers a text field, the en/de switch and "Open in Speech tab". Plan 0 picks the exact spot after reading the Arrange clip UI.

**Keyboard and accessibility**
- Esc stops Speak.
- All controls are keyboard reachable.
- The strip blocks are buttons with the word as their label.

## 11. Content shipped

### 11.1 ROMs and data (`ui/js/vendor/speech/`)

**Files**

| File | Origin | Check |
|---|---|---|
| `roms/sc01a.bin` | badvision/jace at the pinned commit (1.4) | SHA-1 must equal MAME's |
| `roms/sp0256a-al2.bin` | Picked by plan 2's probe (rule below) | SHA-1 must equal MAME's |
| `roms/NOTICE.txt` | Own | The SC-01A ROM is Votrax / Federal Screw Works copyright, shipped at the user's request. The AL2 ROM is © Microchip Technology Inc., distributed under Microchip's permission, with the quoted statement (corrected 2026-12-15: the permission was given to Joe Zbiciak only, see roms/NOTICE.txt) |
| `cmudict.bin` | Built from the pinned CMUdict | Size ≤ 1 MiB; decodes to the source's first pronunciations |
| `de-rules.json` | Adapted from Epitran at the pinned commit | Schema check |
| `ti99-phones.json`, `ti99-golden.json` | Own | `build-speech-ti99.mjs --check` |
| `speech.wasm`, `manifest.json` | Built | `build-speech-vendor.mjs --check` |
| `NOTICE.txt` | Own | Licences and copyright lines for everything above |

**AL2 source rule**
- Plan 2's probe picks a public source that ships the raw 2048-byte file, pinned by commit and checked against MAME's SHA-1.
- If none exists, the bytes come from the C array in GmEsoft/SP0256_CTS256A-AL2 at `7d10f77af79be549429b3371b9945b91bc1d5b49` (`SP0256/sp0256_al2.cpp`), converted to binary. Only the ROM bytes are used, which are Microchip's under its permission. No GmEsoft code is used. (corrected 2026-12-15: the permission was given to Joe Zbiciak only, see roms/NOTICE.txt)
- Either way, a SHA-1 mismatch fails the build.

**`scripts/build-speech-content.mjs`** follows `build-sid-content.mjs`:
- pinned URLs in `tools/speech-content/sources.json`;
- SHA-256 per download;
- `redirect: 'manual'`, so no cross-host redirects;
- size caps;
- `--check` offline;
- `--pin` to record new hashes;
- the cache directory comes from env `AURAGO_SPEECH_CACHE`;
- `main()` runs only when the script is the entry point.

### 11.2 Demo song

- **"Retro Speech Demo":** an own composition added to Synth Studio's demo projects. It has three speech tracks, one per chip, over a short synth backing.
- **Lyrics:** own, with English and German lines, for example "hel-lo, I am your com-pu-ter" and "ich bin der Ro-bo-ter". No lyrics from existing songs.
- **Check:** a Node test renders it and checks that each speech track is audible and that the peak is at or below −1 dBFS.

### 11.3 Text presets

About 8 own phrases in English and German in the Speech tab's presets menu:
- a greeting;
- a countdown;
- the alphabet;
- a weather report;
- "Ich bin ein Computer";
- and others.

## 12. Code layout and licensing

### 12.1 JS files (`ui/js/desktop/apps/`)

| File | Responsibility |
|---|---|
| `synth-studio-speech-abi.js` | Wasm instantiation and `rs_*` calls (Worker and Node) |
| `synth-studio-speech-worker.js` | Render, live and tables requests; handle pool |
| `synth-studio-speech-text.js` | Text → phones → syllables (en dictionary + NRL, de rules, numbers, inline phonemes) |
| `synth-studio-speech-chips.js` | Phone → chip codes, durations, AL2 variant rules, SC-01 table |
| `synth-studio-speech-ti99.js` | Formant targets → CD2501E frames |
| `synth-studio-speech-score.js` | Notes + syllables → chip timelines; Speak contour |
| `synth-studio-speech-host.js` | Worker client, clip cache, live, speak |
| `synth-studio-speech.js` and parts | The Speech tab, bundled as `synth-studio-speech.bundle.js` |

- Each file stays within the 800-line guideline. Plan 0 splits the tab into bundle parts, for example `-panel`, `-strip` and `-keys`.
- The new CSS file is `ui/css/desktop-app-synth-studio-speech.css`.

### 12.2 Licences

Entries in `licences/THIRD_PARTY_NOTICES.md`:
- the MAME cores (BSD-3-Clause, with the holders from 1.4);
- CMUdict (BSD-2-style);
- Epitran (MIT);
- the NRL rules (public domain, from Wasser's port);
- the AL2 ROM (Microchip permission); (corrected 2026-12-15: the permission was given to Joe Zbiciak only, see roms/NOTICE.txt)
- the SC-01A ROM (copyright note, shipped at the user's request).

No GPL or LGPL code is compiled or shipped. eSpeak-NG, GmEsoft code and MAME's LGPL `speechsyn.cpp` stay out.

## 13. Integration points in existing code

Plan 0 verifies each of these against the code:

1. **Modes:** `MODES` and `MODE_NAME` (`synth-studio-workspace.js`), `MODE_KEYS` with `'9': 'speech'` (`synth-studio.js`), transport hiding, and the Esc early return.
2. **Instrument picker:** the Retro Speech entry, and `addTrack(project, 'speech')`.
3. **Model:** version 5, `assertInstrument`, track and clip normalisation, and the migration of the version list in error texts.
4. **Audio engine:** the `speechBuffer` callback in `SynthStudioAudio.create`, `renderWav` and `exportStems`.
5. **`synth-studio.js`:**
   - host wiring;
   - window retain/release on dispose;
   - prepare on load, undo/redo and export;
   - the clip label and clip text field in Arrange.
6. **Loading:** `module-loader.js` loads the speech scripts. `scripts/build-ui-bundles.js` gets the new bundle. That file still holds another session's uncommitted line, so stage only our hunk.
7. **Assets:** `assets/web-assets.json` already allows `.wasm`, `.bin` and `.json`; plan 0 confirms it.
8. **Strings:** the `synthStudio.rs_*` keys in all 16 language files.
9. **Docs:**
   - `documentation/synth-studio.md`;
   - `documentation/manuals/{en,de}/36-synth-studio.md` (nine workspace modes);
   - `ui/js/desktop/apps/AGENTS.md`;
   - `scripts/AGENTS.md`.
10. **Tests:**
    - `npm run test:synth-studio` gains `scripts/test-synth-studio-speech.mjs`;
    - `TestDesktopSynthStudioBrowser` gains a speech block.
11. **CSP:** desktop pages already allow `'wasm-unsafe-eval'` (Tracker and SID use it).

## 14. Error handling

| Case | Behaviour |
|---|---|
| `speech.wasm` fails to load | The Speech tab shows a notice, speech clips show "could not be rendered", and the rest of Synth Studio works |
| Dictionary fails to load | Fall back to the NRL rules for English, with one notice per page |
| Unknown inline phone | Marked red in the strip, skipped in playback |
| Render fails | The clip shows `rs_clip_failed` and is retried on the next `prepare` |
| Clip render over 180 s | `rs_clip_too_long` |
| ROM size or hash wrong | The build fails. At runtime `rs_load_rom` returns ARG, and the chip shows as unavailable |
| A core traps | The handle is discarded, the request fails, and the next request makes a new handle |
| Project version 5 opened by an older build | The existing version error (expected) |

## 15. Testing (lean)

**Node: `scripts/test-synth-studio-speech.mjs`**
- **Text:**
  - dictionary lookup, the NRL fallback and English numbers;
  - German rules on a fixed word list, and German numbers;
  - inline phonemes and errors;
  - syllable splitting with `-`, `_` and `~`.
- **Chips:** every internal phone maps on every chip; the AL2 variant rules on fixed cases.
- **Score:**
  - syllable assignment, chords, wrap and legato;
  - consonant shrinking on short notes;
  - the glide and vibrato curves.
- **Model:**
  - the version 5 fields, ranges and errors;
  - version 4 round-trips unchanged.
- **Host:** cache keys change exactly when a render input changes, prune and retain behave, and a failed entry is retried.
- **Engine:**
  - each chip renders deterministically (same bytes twice);
  - native mode (no f0 set) gives the chip's native pitch;
  - a sustained vowel at A3 measures 220 Hz ±3% on each chip;
  - the length of a syllable on al2 does not change with the f0 override.
- **ROMs:** sizes and SHA-1.

**Script checks**
- `build-speech-vendor.mjs --check` (and `--verify` at acceptance);
- `build-speech-content.mjs --check`;
- `build-speech-ti99.mjs --check`.

**Browser block** in `TestDesktopSynthStudioBrowser`, run by the controller only:
- create a speech track;
- set the clip text;
- play it and check the peak meter;
- open the Speech tab, Speak a preset and check the peak.

**Guards and acceptance**
- The i18n and asset guards in `./ui`, plus the doc audit tests.
- At acceptance, an earshot `describe` of one rendered phrase per chip must rank "Speech" or "Speech synthesizer" in the top 3.

## 16. Delivery slices (plans)

Plans follow the SID pattern, subagent-driven and lean, with one combined review per plan.

| Plan | Content |
|---|---|
| 0 | Overview and contracts: ABI signatures, model v5, file map, keys, integration points verified |
| 1 | Engines. Task 1 is a go/no-go spike: extract the sp0256 core, render AL2 allophones from the ROM, and check the f0 override. Then votrax and tms5220, the build script, `--check`/`--verify`, the ABI, Node render tests and notices |
| 2 | Content script (ROMs, CMUdict, Epitran pins) and the text front end (en, de, numbers, inline phonemes, syllables) |
| 3 | Chip mapping and score (singing, Speak contour). TI-99 allophones, whose Task 1 is the listening spike |
| 4 | Model v5, host and cache, audio engine `speechBuffer`, export, and Arrange (clip label, text field, instrument picker) |
| 5 | Speech tab UI, live play and the test keyboard |
| 6 | Demo song, presets, docs, i18n audit and acceptance |

**Order:** 1 → 2 → 3 → 4 → 5 → 6. Plan 2 can start once plan 1's spike is GO.

## 17. Risks

1. **TI-99 intelligibility.** Our formant-based allophones may sound too unclear. The plan 3 spike decides early, and a defined fallback exists (section 7).
2. **SC-01 counter widening.** The filter commit and the noise gate read counter bits. Native mode stays byte-identical to MAME's logic, and the sung mode is checked by ear and by pitch measurement.
3. **Extraction mistakes.** Removing the framework may change behaviour. Native-pitch and timing tests per chip catch the gross errors.
4. **Size.** CMUdict adds about 0.8 MB to the asset pack, loaded only on first speech use.
5. **German quality.** Rule-based German on English phones will sound accented; inline phonemes are the escape hatch.
6. **ROM provenance.**
   - The SC-01A source has no ROM licence statement (risk accepted).
   - The AL2 raw source is not yet chosen; the GmEsoft array is the fallback.
   - Bit-reversed dumps fail the SHA-1 check.
7. **Render time.** The SC-01 core runs 40 kHz filters. A 3-minute clip with 4 chord voices may take several seconds in the Worker. Typical clips (8–30 s) render in well under a second. Plan 1 measures it.

## 18. Out of scope (YAGNI)

- Other speech chips or synths (SAM, DECtalk, the TMS5100 Speak & Spell, the TI-99 built-in vocabulary words).
- Per-note lyric editing in the piano roll.
- Languages other than English and German.
- A real-time AudioWorklet mode, and live pitch bend on a note that is already sounding.
- Importing lyrics from MIDI files.
- Speech in Strudel or Perform patterns.
- Circuit-bending controls beyond the clock knob.

## 19. Sources

- **MAME:**
  - repository: https://github.com/mamedev/mame;
  - commit `ff00703ad65a44f4f4a5762bf5495f78423fdf56`;
  - files listed in 1.4, read via `raw.githubusercontent.com/mamedev/mame/ff00703ad65a44f4f4a5762bf5495f78423fdf56/<path>`.
- **SC-01A ROM:** https://github.com/badvision/jace, commit `935697d0ee9d6972be5356be38fbc904bc4a0c6a`.
- **AL2 ROM:**
  - Microchip permission (mirror): https://k1.spdns.de/Vintage/Sinclair/82/Peripherals/Currah%20uSpeech/Technical%20Information/SP0256-AL2%20ROM%20Image%20COPY.html;
  - AL2 notes: https://k1.spdns.de/Develop/Projects/zxsp/Info/SP256/SP0256.txt;
  - fallback array: https://github.com/GmEsoft/SP0256_CTS256A-AL2 at `7d10f77af79be549429b3371b9945b91bc1d5b49`.
- **CMUdict:** https://github.com/cmusphinx/cmudict at `74790861f652b15e4ac49015a90074ad62a27690`.
- **NRL rules:**
  - Wasser 1985: https://www.tuhs.org/Usenet/comp.sources.unix/1985-March/004962.html;
  - https://www.cs.cmu.edu/Groups/AI/areas/speech/systems/eng2phon/0.html.
- **Epitran:** https://github.com/dmort27/epitran at `d917be7eebbc40a113a55c927103650a8e3f2e2d`.
- **TE-II allophones (background):** https://ninerpedia.org/wiki/Standard_allophone_codes_for_TI_Text_to_Speech%E2%80%94English.
- **Votrax background:** https://en.wikipedia.org/wiki/Votrax.
