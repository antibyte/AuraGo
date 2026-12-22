# Synth Studio

Synth Studio is AuraGo Desktop's browser-rendered creative instrument. Open it
from the Creative app category. Sound is produced on the computer running the
browser; the AuraGo server stores project files through the existing Desktop
file API. No cloud music service or audio sidecar is required.

Planned expansions — new sounds, a rebuilt demo, a parameterised effect chain and
the viewport-locked cockpit redesign — are implemented cleanly over the validated
audio/project core.

## Workspace Cockpit & Navigation

- **Compact 2-bar header and transport.** Mode tabs (**Arrange**, **Sound design**,
  **Perform**, **Mixer**, **Strudel**, **RB-338**, **Tracker**, **SID**, **Speech**) live directly in
  the header alongside the dirty indicator, the **Library** drawer toggle, the **MIDI** popover toggle
  (with activity LED) and file/export actions. The transport bar adds a global **Active track**
  selector with direct M/S buttons, while **Strudel**, **RB-338**, **Tracker**, **SID** and **Speech**
  hide the global arrangement transport so their own editors fill the workspace (`Alt+1`–`Alt+9`
  switches modes, `Alt+L` toggles the library, `Esc` closes popovers/drawers).
- **Arrange & Quick Sound Strip.** Compact tracks (`60 px`) show an inline **FX** count
  pill jumping straight to **Sound design**. Melodic piano rolls offer **Scale only**
  (hiding non-scale keys) alongside **Expand** / **Close** controls and an internal live
  playhead. On wide screens (`≥ 1100 px`), **Quick sound** opens an optional right-side
  inspector strip for fast tweakable track knobs while keeping the main timeline dominant.
- **Sound Design & Signal Flow Designer.** A left **Tracks** rail switches and solos
  instruments without leaving the cockpit; Voice Shaper, Sends and the 2×2 **Effect Chain**
  grid stay visible above a pinned bottom **Octave + Audition** keyboard/drum dock. The
  programmable synthesizer (**Design sound**) lays out a sticky action header, a 3-column
  signal flow (tabbed **Oscillator / Sub & Noise / FM Ops** source deck, **Filter** curve,
  and vertical **Envelope** faders) and collapsible **LFO / Pitch** modules.
- **Perform & Mixer.** **Perform** shares key/scale controls above **Live Stage** (a
  single-screen grid of 4×2 scenes, 4×2 chord pads, XY/macro controls, momentary Live FX
  and take capture) and **Compose Studio** (master-detail generator navigator with
  compatibility badges and a sticky clip/generate/preview dock). **Mixer** renders per-track
  vertical fader/pan/send channel strips directly beside the docked **Master** panel;
  outside **Mixer**, **Master** opens as a floating right overlay drawer.
- **Strudel & RB-338.** **Strudel** adds a collapsible clickable **Reference** snippet
  sidebar alongside the code screen. **RB-338** opens by default in **Focus View**
  (sticky toolbar/transport/machine tabs, focused instrument pattern + controls, 4-channel
  mixer strip below, Master and tabbed PCF/Delay/Dist/Comp effects) with a persisted toggle
  to **Full Rack** (`aurago:synth-studio:rb338:1`).
- **Tracker.** A ProTracker MOD editor (order list, pattern grid, sample list and inspector,
  drawer with sample editor, ST sample browser and effect reference) and a multi-format module
  player behind an **Editor | Player** switch; see "Tracker (Amiga modules)".
- **SID Studio.** A GoatTracker 2 editor for the Commodore 64 SID chip (three voices, order lists,
  instruments, wave/pulse/filter/speed tables, SID registers) and a SID player with 50 HVSC classics
  behind an **Editor | Player** switch; see "SID Studio (Commodore 64)".
- **Retro Speech.** Three emulated speech chips of the early 1980s (TI-99/4A, Votrax SC-01A,
  SPO256-AL2) speak and sing English and German text: the **Speech** tab with presets, a syllable
  strip, a test keyboard and four demo songs, and speech tracks whose note clips sing their
  lyrics in Arrange; see "Retro Speech (speech chips)".

## Strudel live coding

Switch to the **Strudel** mode to write and run patterns with the local
Strudel 1.4.0 engine. **Run / Update** or Ctrl+Enter evaluates the current code;
updates preserve the running clock. Its Stop button and the main transport's
Stop/Pause stop it immediately. Starting the arrangement stops Strudel, and
starting Strudel stops the arrangement. Closing the window, hiding the browser
tab or revoking Desktop write access also stops its evaluator.

The eight built-in demo pieces (Synthwave, Acid Techno, Liquid Drum & Bass,
Ambient, Dub Techno, Melody, Groove and Chiptune) use built-in synthesizers and
AudioWorklet effects. Local synthesized percussion (`bd`, `sd`, `cp`, `hh`, `oh`,
`rim`, `cb`, `lt`, `mt`, `ht`) replaces the online REPL's drum samples, so
patterns like `s("bd sd cp hh")` run with no network or sample downloads. External
sample banks (`samples(...)`), MIDI and microphone access are blocked in the
evaluator; other sampled instruments and drum-machine banks from the online REPL
are not bundled.

The scratch draft (maximum 64 KiB) is retained in this browser. Open imports a
`.strudel` text file after confirmation; **Download code** saves a portable copy.
This code is separate from the arrangement's `.aurasynth` file, undo history and
WAV/MIDI/stem exports. Export the code before clearing browser storage.

If autoplay is blocked, click the sound button shown in the workbench. Errors
appear above the editor and stop the evaluator; fixing the code and running it
starts a fresh instance. The evaluator has an opaque sandbox origin and cannot
read the Desktop's DOM, storage, credentials or API responses.

Strudel and its integration are AGPL-3.0-or-later. **Strudel source** downloads
the package and integration sources; notices and version/hash records are in
`ui/js/vendor/strudel/`. Rebuild with `npm run build:strudel-vendor` after `npm ci`,
and verify with `npm run check:strudel-vendor`. The browser tests use the real
engine and check signal output, updates, isolation, errors and cancellation.

In this mode Run, Stop and the status sit in the window's console. The device bar
holds the File menu (open and download code), the examples and the snippet
reference. The editor colours comments, strings, numbers and calls; the line
under it shows the hint or the full error without moving the layout.

## Tracker (Amiga modules)

The **Tracker** mode (`Alt+7`) holds a ProTracker MOD editor and a player for classic Amiga and PC
module formats. Original players compiled to WebAssembly run in an AudioWorklet:
libopenmpt 0.8.10 with a small AuraGo edit extension (`openmpt.wasm`) and the HivelyTracker
replayer (`hvl.wasm`), both BSD-3-Clause. A segmented switch selects **Editor** or **Player**.
Like Strudel and RB-338, the tab hides the global arrangement transport. Tracker, Arrange,
Strudel and RB-338 playback are mutually exclusive: starting one stops the others. An engine
loads only when the tab needs it; if it cannot load, the tab shows a notice and the rest of
Synth Studio keeps working. If autoplay is blocked, click the sound notice in the tab.

**Editor.** The editor works on ProTracker MOD files with 4, 6 or 8 channels. Limits:
- 64-row patterns;
- up to 128 order positions;
- 31 samples of up to 131,070 bytes;
- 64 patterns for M.K. and up to 100 for M!K!.

The toolbar offers New, Open, Save, Save as, Export WAV, Send to Arrange, Demos and the
Editor | Player switch. The transport strip offers:
- Play song, Play pattern and Stop;
- the edit LED and the POS/PAT/ROW display;
- speed, BPM, octave and edit step;
- the Amiga model (A500/A1200), stereo separation and volume.

The order list (insert, delete, duplicate, song length, restart) sits on the left. The pattern
grid with per-channel mute, solo and VU sits in the centre. The sample list with the inspector
(name, volume 0–64, finetune -8..+7, loop start and length) sits on the right. The drawer below
holds the sample editor, the sample browser and the effect reference (`0xy`–`Fxx`, `E0x`–`EFx`).

| Keys | Action |
|---|---|
| `Z S X D C V G B H N J M` | Notes of the current octave |
| `Q 2 W 3 E R 5 T 6 Y 7 U`, `I 9 O 0 P` | Notes of the next two octaves |
| Hex digits | Sample, effect and parameter columns |
| Arrows, `Tab` / `Shift+Tab`, `PgUp` / `PgDn`, `Home` / `End` | Cursor, next/previous channel, 16 rows, first/last row |
| `Delete`, `Insert`, `Backspace` | Clear the field, insert a row, delete a row |
| `Space`, `Shift+Space` | Play/stop, play the pattern |
| `Esc` | Edit (record) mode on/off; an open popover closes first |
| Numpad `+` / `-` | Octave up/down |
| `Shift`+arrows, `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Select a block, copy, cut, paste |
| `Ctrl+Up` / `Ctrl+Down` (with `Shift`: by an octave) | Transpose the block by a semitone |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo/redo (200 steps) |

Keys never fire while a text field has focus. With edit mode on, a note writes the cell and moves
by the edit step; with edit mode off, keys only play the note. A connected MIDI keyboard enters
notes the same way.

**Samples.** The sample editor offers zoom, selection, draggable loop markers, crop,
cut/copy/paste, silence, normalize, reverse, fades, gain, halve rate and "tune to C-3".
- Import: WAV (8/16/24-bit or float, any rate, stereo mixed to mono), IFF 8SVX and raw signed
8-bit. Everything is converted to 8-bit with TPDF dither and truncated at 131,070 bytes with a
notice.
- Export: WAV and 8SVX.
- **Record instrument** renders a Synth Studio preset at 16,574 Hz (ProTracker C-3), so the
sample plays at its original pitch on C-3.
- The sample browser lists the classic ST-01..ST-10 sample disks from Aminet with their original
names. A click previews a sample; **Use** loads it with its loop. The disks state no licence
upstream and ship at the user's request, like RB-338's `Standard.rbm`.

**Player.** The Player opens:
- everything libopenmpt reads: the MOD family including StarTrekker and 6/8-channel variants,
OctaMED, Oktalyzer, DigiBooster, S3M, XM, IT and more;
- AHX/THX and HVL.

It shows the format, title, message, channels, subsongs and duration. It offers:
- play, pause, stop and subsong select;
- seek (libopenmpt only) and loop;
- a read-only pattern view, per-channel VU and a master oscilloscope;
- the Amiga filter (A500/A1200/off) and stereo separation;
- WAV export of the current subsong (at most 15 minutes);
- **Open in Editor** for MODs with at most eight channels;
- a recent-files list (paths only, 20 entries).

**UADE:** Exotic Amiga formats (Future Composer, TFMX, Hippel, Delta Music, Sonic Arranger and about
200 more) play through UADE 3.05 (`uade.wasm`, GPL-2.0-or-later, corresponding source in
`ui/js/vendor/tracker/sources.zip`). For multi-file formats such as TFMX `mdat.*` + `smpl.*` the
Player reads the companion file from the same Desktop folder, or takes it from the files uploaded
together, and names a missing one.

**Files.** Open and save use the Desktop file dialogs (default folder `Documents/Synth Studio`).
Upload (multi-select), download and drag-and-drop work too. Loading accepts 15-sample SoundTracker,
M.K., M!K!, FLT4, FLT8 and 4CHN/6CHN/8CHN. MODs with more than eight channels and all other formats
open in the Player. Saving writes canonical M.K., M!K!, 6CHN or 8CHN, and a canonical file
round-trips byte-identical. `.mod` has no Desktop-wide file association, because `go.mod` shares
the extension. The editor module is kept as a draft in this browser (at most 4 MiB) and offered
for restore when the window reopens.

**Demos.** **Demos** loads one of five original modules made for AuraGo. Their drums come from
the ST disks and their instruments are synthesized:
- "Copper Bars" (demoscene intro, four channels);
- "Warehouse 92" (1992 rave, four channels);
- "Crystal Keep" (game title theme, four channels);
- "Quiet Pixels" (chip ballad, four channels);
- "Eight Lanes" (eight channels).

Each is mastered to -16 LUFS integrated with a true peak at or below -1 dBTP.

**Send to Arrange.** Renders the whole song or the current pattern into a clip at the arrangement
cursor, on an audio track named "Tracker". Before that it offers to set the project tempo to the
module's tempo.
- The clip stores the module itself: `clip.audio.kind` `tracker`, the base64 MOD, the mode, the
rendered span in order positions (song: 0 to the song length; pattern: p to p+1) and the frame
count, in project format v4.
- The module may be at most 1 MiB. The clip re-renders deterministically when the project opens
again, and WAV and stem export include it.
- **Edit in Tracker** on the clip opens the module in the editor.
- Clips render with the engine defaults (Amiga filter auto, stereo separation 100 %), independent
of the transport settings.

Maintenance:
- `node scripts/build-tracker-vendor.mjs --check` verifies the engines.
- `node scripts/build-tracker-samples.mjs --check` verifies the ST disks.
- `node scripts/build-tracker-demos.mjs --check` verifies the demos, including the loudness gate
and the render hashes.
- `npm run test:synth-studio` runs the Node tests, and `TestDesktopSynthStudioBrowser` covers the
tab in a real browser.

## SID Studio (Commodore 64)

The **SID** mode (`Alt+8`) holds a GoatTracker 2 editor and a player for Commodore 64 SID
music. The original code runs as WebAssembly in the browser:
- `goat.wasm`: the GoatTracker 2.77 song model and playroutine with libresidfp 1.3.0, for editing,
  playback and length measurement (GPL-2.0-or-later);
- `sidplay.wasm`: libsidplayfp 3.1.2 with reSIDfp, for the Player and for Arrange clips
  (GPL-2.0-or-later);
- `goatexport.wasm`: GoatTracker's relocator and the Exomizer 2 assembler, for `.sid` and `.prg`
  export only (GPL-2.0-or-later; the `src/asm/` part carries Magnus Lind's non-commercial licence and is
  linked into this engine alone).

Corresponding sources are in `ui/js/vendor/sid/sources.zip`; notices are in `ui/js/vendor/sid/` and
`licences/THIRD_PARTY_NOTICES.md`. A segmented switch selects **Editor** or **Player**. Like the
Tracker, the tab hides the global arrangement transport. SID Studio, Tracker, Arrange, Strudel and
RB-338 playback are mutually exclusive: starting one stops the others. An engine loads only when the
tab needs it; if it cannot load, the tab shows a notice and the rest of Synth Studio keeps working.
If autoplay is blocked, click the sound notice in the tab.

**Editor.** The editor works on GoatTracker 2 songs (`.sng`). It reads GTS2 to GTS5 and `GTS!` and
saves GTS5; a GTS5 file round-trips byte-identical. Limits:
- three voices with one order list each (up to 254 entries) and up to 32 subtunes;
- 208 patterns of 1 to 128 rows (note, instrument, command, data);
- 63 instruments and four tables (wave, pulse, filter, speed) of 255 rows each;
- commands `0`–`F` as in GoatTracker.

The transport strip offers play song, play pattern, play from the cursor, stop, record, octave,
step, follow and MIDI input. The drawer holds the tables, the SID registers and the command
reference. The editor settings (multiplier, ADSR parameter, SID model, PAL/NTSC, fine vibrato, pulse
and realtime optimisation, filter curves, player address, zero page and player options) are kept
with the draft and the editor preferences, not in the `.sng` file. Instruments load as GTI2 to GTI5
and save as GTI5 (`.ins`).

**Export.** **Export SID** and **Export PRG** pack the song with GoatTracker's relocator in
`goatexport.wasm`; **Export WAV** renders the current subtune.

**Player.** The Player opens `.sid` (PSID and RSID), `.psid`, `.rsid`, `.mus`, `.str`, `.prg` and
`.p00` through libsidplayfp. It shows title, author, release, format, addresses, chip model, clock,
SID count, subtunes, duration and STIL notes. It offers subtune select, model and clock override,
filter curves, digi boost, loop, the playing time, voice mutes, a register view and WAV export of the
current subtune (at most 15 minutes). Lists: 50 classics from HVSC #85, the demos, a Desktop folder
and recent files (paths only, 20 entries). The C64 KERNAL (901227-03) and BASIC (901226-01) ROMs ship
for RSID and BASIC tunes. **Open in Editor** appears for the shipped demo `.sid` files.

**Files.** Open and save use the Desktop file dialogs (default folder `Documents/Synth Studio`).
Upload, download and drag-and-drop work too. The editor song is kept as a draft in this browser (at
most 1 MiB) and offered for restore when the window reopens.

**Demos.** **Demos** loads one of five original songs made for AuraGo into the editor: a title theme,
a demo intro, a chip ballad, a filter groove and a jingle. Each is mastered to within 1 LU of
-16 LUFS integrated, with a true peak at or below -1 dBTP.

**Send to Arrange.** Renders a clip at the arrangement cursor, on an audio track named "SID".
- From the editor, the song is first exported to a `.sid` file in `goatexport.wasm`, then its length
  is measured. A song that does not end within 15 minutes gets the Player's default length of three
  minutes.
- From the Player, the open file is rendered with its known length.
- The clip stores the file itself: `clip.audio.kind` `sid`, the base64 `.sid`, the subtune, the
  rendered span in milliseconds (0 ≤ start < end ≤ 900000) and the frame count, in project format v4.
  There is no tempo question and no `mode`.
- Only PSID and RSID files can be sent, at most 128 KiB. The clip re-renders deterministically with
  sidplay's engine defaults when the project opens again, and WAV and stem export include it.
- **Open in SID Studio** on the clip opens the file in the Player.

**Tracker hand-off.** A PSID or RSID file opened in the Tracker Player is offered to the SID Studio
Player instead of failing.

Maintenance:
- `node scripts/build-sid-vendor.mjs --check` verifies the engines; `--verify-sources` checks the
  corresponding sources in `sources.zip`.
- `node scripts/build-sid-content.mjs --check` verifies the ROMs and the HVSC selection.
- `node scripts/build-sid-demos.mjs --check` verifies the demos, including the loudness gate and the
  render hashes.
- `npm run test:synth-studio` runs the Node tests, and `TestDesktopSynthStudioBrowser` covers the tab
  in a real browser.

## Retro Speech (speech chips)

The **Speech** mode (`Alt+9`) speaks and sings English and German text with emulations of three
speech chips from the early 1980s:
- **TI-99/4A (CD2501E)**: the speech synthesizer of the TI-99/4A. Its sounds come from AuraGo's own
  allophone data (`ti99-phones.json`), converted to LPC frame parameters in the browser, where
  neighbouring sounds shape each other through formant transitions;
- **Votrax SC-01A**: the phoneme chip with its 64-phoneme ROM;
- **SPO256-AL2**: General Instrument's allophone chip with its 64-allophone ROM.

The three cores are adapted from MAME (BSD-3-Clause) and compiled into one WebAssembly file,
`speech.wasm`, which a Worker runs. The SC-01A and AL2 ROMs ship with AuraGo; their notices are in
`ui/js/vendor/speech/roms/NOTICE.txt`, everything else is in `ui/js/vendor/speech/NOTICE.txt` and
`licences/THIRD_PARTY_NOTICES.md`. No GPL or LGPL code is compiled or shipped. Like the Tracker and
SID Studio, the tab hides the global arrangement transport. Starting playback in Speech, Arrange,
Strudel, RB-338, Tracker or SID Studio stops the playback of the others. If the engine cannot load,
the tab shows a notice, speech clips show that they could not be rendered, and the rest of Synth
Studio keeps working.

**What the chips can do.** These results come from a speech recogniser (Whisper base), not from
listeners. In English, the TI-99/4A is the easiest to understand: the recogniser picked the right one of
two similar words 82 % of the time (Votrax 67 %, AL2 71 %) and got about two of three words right in
whole sentences, where the other two chips mostly fail. Its weak points are consonants at word ends
(robe, rope), F against TH, and very short words at the start of a sentence. When singing, all three
chips are clearest at low notes, up to about B3, and lose clarity above that. German sentences are hard
to understand on all three; single words and short phrases work better. Write difficult words with
syllable breaks or as phonemes.

**Text.** Text becomes phonemes and syllables on the main thread; the Workers only render.
- English uses the CMU Pronouncing Dictionary (`cmudict.bin`, the first pronunciation of each word)
  and the NRL letter-to-sound rules for unknown words.
- German uses letter-to-sound rules adapted from Epitran (`de-rules.json`), with one primary stress
  per word. Common loanwords (Computer, Maschine, Musik) are built in. Other German words follow the
  rules, which can misplace the stress on rare words; write those in phonemes. English words in a
  German text are read by the German rules; write those as inline phonemes.
- Digits are read as number words: 1984 becomes "nineteen eighty-four" or
  "neunzehnhundertvierundachtzig".
- A single capital letter is spelled out. In English, so is a word of two to four capitals that the
  dictionary does not know. The English capital A before a word is read as the article, unless another
  single capital stands next to it ("A B C"). In German, a word of two to four capitals is spelled out
  only without a vowel letter or when it is a known abbreviation such as CDU.
- `-` inside a word forces a syllable break and is not spoken; `_` joins words into one sung unit;
  `~` is a melisma (the note continues the previous vowel); `[ ... ]` holds phonemes, for example
  `[HH AH0 L OW1]`. An unknown phoneme marks its group red, and the group is skipped.
- `.` `!` `?` and `,` shape the Speak melody and add pauses; they never take a note.

**The tab**, from top to bottom:
- the target line: "Free text", or "Editing: <track> · <clip>" when a speech clip is selected in
  Arrange. **New speech track** adds a speech track on the tab's chip with a 4-bar clip that holds the
  text and one quarter note per syllable (at most 16);
- chip cards for the three chips; a chip whose ROM could not be loaded is disabled, and its tooltip
  says why;
- the text with an English/German switch and **Presets**: greeting, countdown, alphabet, weather
  report, "Ich bin ein Computer", a German robot, numbers and goodbye;
- the syllable strip: click a word to edit its phonemes; saving writes an inline `[...]` group;
- knobs: speed, glide, vibrato depth, vibrato rate and clock (±12 semitones of chip clock);
- **Speak**, **Stop**, **Export WAV** (the spoken text as 44.1 kHz 16-bit mono) and the **Demo songs**
  menu;
- a test keyboard that shows C3 to C5. On the computer keyboard the bottom letter row starts at
  C3 and the top row runs from C4 to E5, as in the Tracker and SID Studio; each note sings the next syllable.

Space speaks or stops. Esc closes the phonemes editor if it is open, and otherwise stops. The footer
hint reads "letter keys: sing" (the keys print the letters of your keyboard layout). Without a selected
speech clip the tab edits its own free text and voice, kept in this browser. With one selected, the
text, the chip and the knobs edit the clip and its track through the undo history.

**Speech tracks in Arrange.** The library lists **Retro Speech** with one entry per chip. A speech
track (`instrument: "speech"`) holds note clips; the track stores the chip and the knobs
(`track.speech`), each clip its text and language (`clip.speech`). Projects with a speech track use
format v5.
- Each new note start sings the next syllable. Notes that start together sing one syllable as a chord
  of up to four chip voices. When the syllables run out, they start again from the first.
- Above the piano roll, the clip bar holds the text field, the language switch, the render state and
  **Open in Speech tab**.
- Clips render in the background and play from a cache shared by the Synth Studio windows of the page.
  WAV and stems exports wait until every speech clip has rendered. A clip without notes stays silent,
  and a clip longer than 180 seconds is not rendered.
- Speed changes the vowel holds and pauses of all three chips, and the consonant lengths of the
  TI-99/4A. SC-01A and AL2 consonants keep their ROM length; only the clock knob changes them.
- Live notes on a speech track (computer keyboard or MIDI) sing that track's words, one syllable per
  note: the clip of the open tab if it is on that track, else the selected clip of that track, else the
  clip under the playhead, else its first clip with text; the tab's free text only when the track has
  none. The syllable cursor starts again after a pause of more than two seconds between notes.
- MIDI export writes speech tracks with the General MIDI sound "Synth Voice" (program change value 54,
  number 55 in lists that count from 1).

**Demo songs.** The **Demo songs** menu of the Speech tab lists four songs. A click loads the song,
switches to Arrange and starts it. With unsaved work, Synth Studio asks first.
- Silicon Heart (synth-pop, 112 BPM, English)
- Nachtstrom (electro, 122 BPM, German lyrics)
- Lullaby for a Lost Satellite (ballad, 72 BPM, English)
- Three Chip Choir (a cappella, 96 BPM, English)

The header **Demo song** button still loads "Neon Sketch".

Maintenance:
- `node scripts/build-speech-vendor.mjs --check` verifies `speech.wasm` and its manifest; `--verify`
  rebuilds the engine with emsdk and compares.
- `node scripts/build-speech-content.mjs --check` verifies the ROMs, `cmudict.bin` and
  `de-rules.json` offline. Downloads are pinned by SHA-256 in `tools/speech-content/sources.json`;
  `AURAGO_SPEECH_CACHE` sets the download cache.
- `node scripts/build-speech-ti99.mjs --check` re-derives the TI-99 golden frames.
- After a deliberate change of the TI-99 table or model, renew the golden frames with
  `node scripts/build-speech-ti99.mjs --pin` and the gain table with
  `node tools/speech-wasm/measure.mjs --write`. The second command also rewrites the MEASURED block of
  `ui/js/desktop/apps/synth-studio-speech-chips.js`. Then check `LEVEL_DB.ti99` there: the three chips
  should sound equally loud (`test-synth-studio-speech.mjs` compares them).
- `npm run test:synth-studio` runs the Node tests (`test-synth-studio-speech.mjs` among them), and
  `TestDesktopSynthStudioBrowser` covers the tab and the demo in a real browser.

## Compose

- Choose an instrument or drag an editable pattern onto the arrangement.
- Use the five banks of twenty-four synthesizer presets: Drums, Bass, Leads, Pads and
  Keys/Plucks — 120 factory sounds in total. The additional General MIDI bank contains
  128 synthesized sounds and a percussion kit. These are compact synthesized
  approximations, not a sampled acoustic orchestra.
- Program your own instrument with the built-in synthesizer (see
  "The programmable synthesizer"). Saved synths form the bank "My synths", appear in
  the instrument lists like a factory bank and stay in this browser.
- Every factory sound carries character tags. The library filters by tag and keeps
  favourites and a recent list in the browser. The "Synth Studio Kit" covers the
  48 percussion notes from 35 to 85 with one coherent voice. The separate
  "GM Drums" instrument follows the General MIDI percussion map instead.
- Double-click an empty track lane to create a clip. Select a clip to edit notes
  in the piano roll or percussion grid. Drag notes to move them and their right
  edge to change duration. Shift-click selects multiple notes; Delete removes
  the selection. The velocity slider changes the selected notes' strength.
- Drag clips to move them, Alt-drag to copy, and drag their right edge to crop
  or extend. Shift-drag that edge repeats their notes into the extended clip.
  Ctrl/Cmd+D duplicates the selected clip directly after itself.
- Track controls provide volume, mute, solo and recording selection. Every track
  head carries a track menu that duplicates the track or deletes it together with
  its clips; deletion asks for confirmation and moves the selection to a track
  that still exists. The sound
  panel provides instrument choice, pan, tone, resonance, drive, attack and release,
  the two effect sends (reverb and delay) and the effect chain.
- Space plays/pauses, Ctrl/Cmd+S saves, Shift+Ctrl/Cmd+S saves a copy, and
  Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z undo/redo. The computer-keyboard row A–K plays
  one octave; W, E, T, Y and U supply accidentals.

A project uses 4/4, a constant 40–240 BPM tempo and 480 ticks per quarter note.
There are at most fifteen melodic tracks and one percussion track. The loop
range uses bar positions; the end is exclusive. The demo supplies a starting
arrangement. Browser-tab hiding pauses playback; minimizing only the Desktop
window keeps playback running. Reopening never starts playback automatically.

The demo "Neon Sketch" is a composed synthwave song in A minor at 112 BPM over
32 bars, not a repeated loop: four-bar phrases follow the harmony bar by bar
(Am | F | C | G cycles; a Dm–Em–F–E build on the dominant; an F | G | Am | Am
finale), the bass walks the changes with octave pickups, the supersaw lead
carries a syncopated hook that answers over the cycle, drums grow from a
hat pulse to four-on-the-floor with fills, and section velocities plus a lead
tone curve and a break reverb swell shape the arrangement. The phrases stay
demo-local, so the pattern library keeps its concise factory vocabulary.

## Modes and controls

The transport stays visible above a mode bar with nine modes, drawn as tabs with an LED bar under the selected
mode; only the active mode is shown:

- **Arrange** - the arrangement with tracks and clips. The note editor (piano roll
  or percussion grid) appears under the arrangement only while a clip is selected.
- **Sound design** - the sound panel of the selected track, including the
  programmable synthesizer and the effect chain.
- **Perform** - chord pads, scale assistance, arpeggiator, variations, scenes and
  the momentary Live FX.
- **Mixer** - the master strip with the effect inserts.
- **Strudel** - the live-coding editor (see "Strudel live coding").
- **RB-338** - the drum machine rack with two TB-303 voices, a TR-808 and a TR-909,
  in Focus View by default.
- **Tracker** - the ProTracker module editor and player (see "Tracker (Amiga modules)").
- **SID** - the GoatTracker editor and the SID player (see "SID Studio (Commodore 64)").
- **Speech** - the Retro Speech tab (see "Retro Speech (speech chips)").

The sound library is a drawer that slides in from the side. It is closed by
default; open and close it with the library button in the header. The active mode
and the drawer state are remembered in this browser.

Range sliders are drawn as knobs with a phosphor ring and a grooved cap, and the track
volume as a horizontal fader.
Drag a knob up or down to change it; hold Shift for fine steps. While a knob has
keyboard focus the mouse wheel changes it and the arrow keys move it in steps.
A double click triggers the row's Reset button where the row has one. Values are
displayed and, as before, dragging a sound or volume control previews it
immediately and commits one undo step; Escape or pointer cancellation restores the
previous sound.

Perform and Strudel use the graphite receiver front panel of the RTL-SDR app. Perform
groups its controls into flat plates, each with an uppercase title and a coloured LED
dot: scenes (eight raised keys whose LED and ring take the scene colour while active
and blink amber while queued; empty slots as faint outlines), the XY pad with
Tone/Reverb knobs, the take recorder, Live FX, the automation editor and the composer
(harmony, chord pads, one plate per generator with its sliders drawn as knobs). Take
buttons that do not apply (Stop, Use take, Discard) are hidden until a take exists.
Strudel is a toolbar (Run / Update, Stop, a status light for idle, loading, playing and
error, then Examples, Open, Download and the guide links) above a phosphor-teal code
editor with a line gutter, a focus ring around the frame and no wrapping; the editor
fills the mode area. All data-* hooks and behaviour are unchanged; the layout and the
graphite skin are CSS in `desktop-app-synth-studio-modern.css`.

The envelope section of the sound designer uses four vertical faders (attack,
decay, sustain, release) next to a small envelope shape. A vertical fader behaves
like the other controls: drag or click the track, mouse wheel and arrow keys while
it has focus, and a double click returns it to the patch default. The designer
edits a browser-local draft, so a fader drag changes the draft and the preview but
never creates a project undo step.

The sections of the sound design (oscillators, filter, envelope and so on) are
collapsible. Sections that are not active for the selected sound start closed.
Open and closed states are kept only while that editor stays open.

The graphite look is fixed: it is the same under every desktop theme and in the light
scheme, as in the RTL-SDR app.
A guided tour in the footer walks through the main areas and can be skipped at any
point. The workbench height can be changed with the keyboard-operable separator
above the note editor. Electronic, Chill and Retro templates start paused; each is
a distinct sixteen-bar composition with its own instruments, groove, harmony and mix.

The library separates selection, preview and insertion and searches all banks
until a category is selected. Search matches names and tags; the tag chips
filter the list, and favourites plus a recent list are kept per browser. The
note editor offers draw/select tools, rectangle
selection, copy/paste, per-selected-note velocity and draggable bar-loop handles.
Keyboard arrows move loop handles by one bar.

## The programmable synthesizer

The sound panel of a melodic track offers "Design sound". It turns the panel
into a full synthesizer over the patch model of the voice engine: oscillators
(14 waveforms including drawbar organ, metallic chime, warm vintage saw and
hollow reed, plus level, unison, detune, a second oscillator and pulse width),
sub oscillator and noise, three FM modulators with ratio, depth and decay, the
filter (type, cutoff, resonance, envelope, decay), the amplitude envelope,
the pitch sweep and an LFO with target, waveform, rate, depth and start delay.
**Mutate** nudges the active draft into nearby sonic variations and **Randomize**
generates a playable patch from six curated synthesizer archetypes without
creating project undo steps. Every change immediately re-registers a runtime
preview instrument, so the audition keys always play the current draft. Track
parameters (tone, resonance, drive, attack, release, sends) and the effect chain
keep shaping the sound on top of the patch, exactly as with a factory preset.

A design started from a track saves as a new synth and assigns it to that
track as one undoable project step; starting from a GM program or a factory
preset uses its patch as the starting draft, and a design opened from the
"edit" pencil on a "My synths" entry edits that synth without touching any
track. Updating a stored synth that a track already plays lets that track
hear the draft on its next notes without saving. The reset action restores
the pristine starting draft; save, save-as, delete and rename go through the
regular Desktop dialogs and notice system, and stay disabled in read-only
mode.

Saved synths are browser-local patches — at most twenty-four, each clamped to
the engine's parameter vocabulary before it reaches audio or storage —
registered into the preset catalog on every app start. Projects only store
the `user-*` instrument id, so the project format is unchanged, and a
project from another browser opens anyway: a missing synth validates by its
id, keeps its track, plays a plain fallback wave and stays selectable in the
instrument list as "Missing synth" until it is designed again there. MIDI
export approximates user synths with a General MIDI program, WAV export
renders their actual sound, and the drum kits (one patch per note) are
deliberately not editable through this surface.

## Colour and visual identity

The app owns a spectrum of eight hues (`--ss-color-0` … `--ss-color-7`). Each hue
is mixed with the graphite text colour of this skin, so the set stays legible on the
fixed graphite surfaces. The spectrum is applied consistently rather than
decoratively: track colours and the matching clip headers, the arrangement track
names, the piano-roll spine, library category and tag chips, the eight scene and
chord pads, the effect-insert markers and the master
strip group headings each take one hue from it.

Piano-roll notes carry their own pitch hue, so a chord reads as a colour block and
a percussion lane as a row of distinct colours. The arrangement itself keeps a neutral
grid, so the clip colours stay the only saturated element on the timeline.

The app accent (`--ss-accent`) is the phosphor-teal signal colour of the playhead, focus
rings and analyser; the Desktop accent stays reserved for the surrounding shell.
The output meter and the analyser read the `--ss-meter` token, which this skin pins to
the same phosphor teal. The email-export button is always an envelope glyph; its
name stays on the tooltip and on the accessible label. On windows of at most 540
pixels the header switches to its compact layout, where the file actions become
small buttons, so no toolbar action is pushed out of reach.

Mix changes preserve the audio clock. Structural edits are queued at the next
bar, including requests inside the audio scheduler's look-ahead window. Reserved
notes from an obsolete request are cancelled before that boundary. A queued
notice remains until the change is audible. Stop discards pending changes.
Live editing does not recreate AudioContext.

## MIDI keyboard and files

Open the MIDI panel and explicitly connect a keyboard. Web MIDI requires a
supporting browser and a secure context (HTTPS or a browser-recognized local
origin). A missing device or denied permission does not block mouse editing.
Only MIDI input is requested; SysEx and MIDI output are not used.

Select the recording track, enable the optional one-bar count-in, and record.
Quantization follows the current grid. The latency offset, from -200 to +200 ms,
compensates for the input device and browser; calibrate it with the actual
keyboard. Sustain, pitch bend and modulation are recorded with notes. Stopping,
disconnecting the device, losing the browser focus while recording, and closing
the app release active input notes.

A recording take is limited to 64 bars. Reaching the project event, file-size
or timeline limit finishes the notes already captured; split longer performances
into successive clips.

Import accepts bounded Standard MIDI type 0 and type 1 files with a constant
supported tempo and 4/4 meter. Unsupported controller messages, changing tempo
or meter, type 2, and SMPTE timing produce an error instead of silently changing
the arrangement. MIDI exports retain notes and supported controllers, but use
General MIDI approximations for the custom Synth Studio presets. Use WAV for
the actual synthesizer sound, effects and tone/reverb automation. The MIDI export
notice explains that sound automation remains in WAV.

## Musical tools

The Perform mode provides eight diatonic chord pads, scale assistance across
nine musical scales and modes (major, natural minor, Dorian, Phrygian, Lydian,
Mixolydian, harmonic minor, minor pentatonic and Hirajoshi), a live/printable
arpeggiator, seeded melodic/rhythmic variations and a Euclidean drum generator.
Hold pads or use the screen/typing/MIDI keyboard for live arpeggios; the latch
switch keeps the last chord running after release and starts a new one on the
next key. The arpeggiator order offers up, down, pendulum, converge, diverge,
top pedal, random, chord stabs and strummed chords, with the same note output
printed or played live. Choose a clip, prepare a preview, compare
Original/Variation in a loop, then Apply or Cancel. Apply writes ordinary notes
as one undo step. The visible seed, input notes and controls determine repeatable
results. Scale constraints affect new notes only; fitting existing notes requires
an explicit generator preview and Apply. New projects default to C major with
constraints off.

The **Live stage** shows scenes and chord pads, the XY pad with both macros, the six
effect pads, the take recorder and the automation keys; narrow windows switch
between these groups with tabs. Pads sound on press and take several fingers;
keys 1 to 8 play the eight chord pads. The **Compose studio** lists the
generators on the left and draws the chosen clip and the result as two note
pictures; a generator that cannot run on the selection says why and offers the
key that fixes it.

The Groove lab quantizes, swings, humanizes and transposes an existing clip with
one deterministic, seeded pass. The chord-progression generator writes a whole
diatonic progression (pop, ballad, jazz, minor, epic, canon, dreamy, darkwave or
trance) into the clip, and the bassline generator follows the same progression
with root, octave, walking, driving-eighth or Acid 303 bounce patterns. The
**Melody generator** composes a deterministic, seeded motif melody in the active
key and scale, **Harmonizer** adds a parallel scale-locked harmony voice (third,
fifth, sixth, octave, power fifth or lower third) to existing clip notes, and
Reverse clip mirrors the selected clip in time. All generators use the same
preview, comparison and one-step Apply flow.

## Scenes, automation and performance takes

Create up to eight named scenes from the current loop boundaries. A scene repeats
that arrangement range; pressing another pad queues it for the next bar.
Pressing more pads replaces that pending choice. Text and pad states distinguish
active, queued and stopped scenes. Stop is immediate and clears pending actions.
At a scene boundary, held and sustained notes enter their release phase, sustain
and controller state are reset/chased for the new range, and existing effect tails
continue through the track buses. Notes already sounding before a target range
are not retriggered.

The XY pad controls the selected track's tone horizontally and reverb vertically.
The two labelled sliders provide the same functions with the keyboard. Enable
Record automation before a gesture during playback to write tone/reverb points;
one gesture is one undo step. Capture is limited to 20 samples per second plus
gesture endpoints and reduces redundant points. Edit automation exposes individual
points, bar positions and values, with Apply/Delete and undo. The automatable
parameters are tone, resonance, drive, reverb and delay. Clear automation
removes the selected track's curve. Without recording, a manual gesture temporarily
overrides an existing curve, which resumes on release.

Record performance captures scene choices and XY gestures in a temporary take.
The remaining bar count reflects the smaller of 64 bars and the existing WAV,
event, clip and project-size budgets. At the limit, recording finishes cleanly and
keeps the material already captured. Stop also creates a browser-local recovery
draft. A failed draft write is shown and prevents silently closing through the
normal window guard. Recovery waits for the source project's initial load.

Adopt as new project creates an unsaved, linear project with editable clips and
automation; the source file is preserved. Scene repeats become separate clips,
sustain becomes note duration, and pitch bend/modulation are retained. Save the
new project through the usual picker. A new recording or cancellation can discard
the temporary take explicitly. These takes capture arrangement playback and sound
gestures, not microphone/audio input.

Live playback and WAV use the same event preparation and native
[AudioParam scheduling](https://developer.mozilla.org/en-US/docs/Web/API/AudioParam),
with smoothed parameter changes. The compact output meter and clipping indicator
are visual feedback only; musical timing does not depend on their refresh rate.

## Save and export

New projects use format v3: project-level harmony (root, major/minor, snap), up to
eight named bar-range scenes, track-level automation points using arrangement ticks,
a per-track effect chain and a project master strip. Validation still accepts v1
to v5. Format v4 appears by itself as soon as a track carries an audio clip, as
the RB-338, Tracker and SID clips do.
The editor upgrades a copy in memory. Only a v1 file has to be written under a new
filename in the regular picker, which suggests `<name>.v2.aurasynth`; a v2 file is
upgraded to v3 and may be saved over its original path. For that v1 copy, autosave
stays suspended until the save succeeds, protecting the original file. Draft
recovery and conditional writes continue to apply.

A Retro Speech track raises the project to format v5, which adds the speech track and clip fields;
older files open unchanged.

RB-338 songs, Tracker modules and SID Studio songs are kept as drafts in this browser
for each window and come back after a page reload. Closing a window with unsaved
RB-338, Tracker or SID Studio edits asks first; confirming discards those edits and
their draft. WAV and stems exports wait until every RB-338, Tracker, SID and Retro Speech
clip of the arrangement has rendered.

The export menu offers WAV, MIDI and stems. Stems render one post-fader,
pre-master WAV per track with notes, then package them as a store-only ZIP with
UTF-8 names. Tracks without notes are skipped; the master level, EQ, compression
and width are neutralized while the project's plate/echo character and
post-fader sends are preserved, so the stems can be mixed elsewhere. The shared
output ceiling stays active and keeps a hot stem below full scale.

The envelope button in the header sends the export by email instead of writing it
to disk: it attaches the WAV mixdown, the MIDI file and the `.aurasynth` project
file. The stems are not part of the mail.

## Effect chain and master strip

Every track carries an ordered chain of up to four effect inserts plus two sends.
The twenty-one available inserts are chorus, phaser, tremolo, flanger, rotary,
bitcrush, soft clip, three-band EQ, stereo width, cabinet, delay, reverb, tape,
auto pan, ring mod, shimmer reverb, ping-pong delay, wavefolder, formant filter,
comb resonator and auto-filter. Shimmer reverb blends a diffuse hall with an
octave-up crystalline sheen; ping-pong delay bounces damped echoes across the
stereo field; wavefolder applies West-Coast harmonic folding with symmetry
control; formant filter shapes three parallel vocal-tract bands across A–E–I–O–U
with optional LFO morphing; comb resonator adds pitched metallic/string
resonance; and auto-filter sweeps a resonant low-pass filter logarithmically in
octaves. Each insert exposes its own character parameters — mix, rate, depth,
feedback, tone and type-specific values — instead of a single fixed sound.
Insert slots can be reordered directly in the rack (↑ / ↓) or populated from
curated multi-FX chain presets as a single undo step. The chain runs after the
track pan, so stereo effects work on a real stereo signal, and the reverb and
delay sends leave the fader, so the track volume also controls its own tails.

The Perform mode also carries six momentary Live FX after the master strip:
**Filter drop** sweeps the master low-pass down and back over 1.5 beats,
**HP riser** builds tension with a resonant high-pass sweep over 2 beats,
**Stutter** gates the mix sixteen times over one bar, **Tape stop** brakes pitch
smoothly downward like a turntable power-off, **Dub throw** launches a
tempo-synced resonant echo burst, and **Beat roll** captures and repeats a
1/8-note slice in time. They follow the current tempo, are performance-only, and
never enter the project, WAV mixdown or stem export.

The Master button in the transport opens the master strip: output level, the
compressor with threshold, ratio, knee, attack and release, a three-band EQ, a
brick-wall limiter, stereo width and the character of the shared plate and echo
buses. The limiter is a transparent output ceiling at −0.3 dBFS: levels below its
knee pass unchanged, louder peaks ease onto the ceiling instead of clipping, and
live playback and WAV export share the same constant. It sits after the stereo
width matrix and the momentary Live FX, so neither can push the mix past full
scale. The echo time follows the project tempo when a division is selected, so a
one-eighth delay stays in time when the tempo changes. The analyser in the
transport shows the master output and can be clicked (or toggled via keyboard)
to cycle between **Spectrum** (with peak hold), **Oscilloscope** (zero-crossing
triggered waveform) and **Mirror** views; it is visual feedback only and musical
timing does not depend on its refresh rate.

In the master strip the output level is a large VFO-style tuning knob with a decibel read-out
(20 x log10 of the gain, `-inf` at zero) and a 16 segment LED meter beside it
(phosphor, amber, red over 48 dB). The meter reads the same analyser peak, runs only
while the strip is open and never alters the audio. The EQ group shows the
frequency response of the three bands, and the sound designer shows the response
of the voice filter (type, cutoff, resonance) with a cutoff marker. The curves sit on
scope screens and are pure SVG computed in `synth-studio-curves.js` from the same filter types,
frequencies and cutoff mapping the audio engine uses, and repaint at most once per
animation frame while an input moves. Per-section power switches are intentionally
absent: the project and patch formats have no bypass flag for the inserts or the
designer sections; the only real off state is the existing "Off" choice of the FM
operators.

The sound engine gained a per-voice LFO that can target pitch, amplitude, the
voice filter or the pulse width, continuous pulse-width modulation, selectable
filter types, a bipolar filter envelope that can close the filter, pink and brown
noise and a third FM modulator.

Projects are versioned `.aurasynth` JSON files in Desktop storage; the default
folder is `Documents/Synth Studio`. The regular
Desktop file picker, conditional writes and conflict dialog are reused. Editing
creates local recovery drafts; named projects autosave. A failed save leaves
the document dirty and retains a recoverable draft. Closing offers recovery
when a remote save cannot complete. Drafts remain browser-local and do not
replace an explicit project save. Read-only Desktop mode permits opening and
playing files but disables editing, recording and saving.

WAV export downloads stereo 44.1 kHz PCM16 using the same renderer as playback,
including per-track effects. It renders one finite arrangement pass and adds
an effect tail; the transport loop and metronome are not exported. Dense
projects no longer reach the rails: the master ceiling holds the mixdown at
−0.3 dBFS in playback and rendering. As a final safety net for hosts without the
effect rack, the exporter still scales a mixdown above that ceiling; clean mixes
keep their exact samples. To bound
browser memory and processing, the complete render including the tail is
limited to five minutes, 12,000 notes and 256 overlapping voices. Shorten or
simplify the arrangement if this limit is reached.
The renderer creates the voices in one-second slices while the offline context is
suspended, so export time grows linearly with the length of the song. Browsers
without `OfflineAudioContext.suspend()`, such as Firefox, create every voice up
front and need noticeably longer for long songs.

Project validation limits input to 5 MiB, sixteen tracks, 256 clips per track,
50,000 notes/controllers/automation points and bounded finite tick values. Unknown schema
fields and unsupported project versions are rejected. Audio recording, audio
clips, plug-ins and external MIDI output are outside this
version's scope.

## Surface modules

The window is one frame with replaceable panels. `synth-studio.js` keeps the song logic (project, history, transport, live notes,
storage) and creates every panel with one shared object, called `app` below.

| Module | Draws | Host |
| --- | --- | --- |
| `synth-studio-shell.js` | console, project menu, key popover, MIDI panel, tour, status line, finish, app size | `.ss-header`, `.ss-footer` |
| `synth-studio-ticker.js` | animation loop, console scope, stereo meter | `.ss-lcd-scope`, `.ss-meter-box` |
| `synth-studio-workspace.js` | rail, view switching, view hosts, dock grip, empty-song welcome | `[data-modes-slot]`, `[data-work-panel]` |
| `synth-studio-overview.js`, `-editor.js`, `-roll.js`, `-dock.js` | Arrange: ruler tools, tracks and clips, song overview, piano roll with velocity lane, dock | `[data-editor-host]`, `[data-dock]`, `[data-dock-tools]` |
| `synth-studio-sound.js`, `-sound-browser.js`, `-sound-rack.js`, `-sound-kinds.js`, `-designer.js`, `-library.js`, `-keyboard.js` | Sound view (track list and presets, FX rack, drum, GM, audio and speech panels), quick sound of the dock, synth editor, library, piano | `[data-inspector]`, `[data-sound-rail]`, `[data-library]` |
| `synth-studio-mixer.js` | mixer view, master section, one channel for the dock | `[data-work-panel=mix]`, `[data-master-panel]` |
| `synth-studio-params.js` | input and reset of every sound, mix and master parameter | delegated on the root |
| `synth-studio-stage.js`, `-compose.js`, `-strudel.js` | Perform, Compose, Strudel | `[data-perform-panel]`, `[data-work-panel=strudel]` |
| `synth-studio-rb338-*.js`, `-tracker*.js`, `-sid*.js`, `-speech*.js` | devices, own DOM and own bundles | `[data-rb338-panel]`, `[data-tracker-panel]`, `[data-sid-panel]`, `[data-speech-panel]` |
| `synth-studio-controls.js`, `-icons.js`, `-curves.js` | dials, icons, curve displays: the component kit | everywhere |

The Arrange editor is reached through `app.arrange()` (zoom, viewport, `scrollToTick`, `setView`, `onView`). Its note tools are
rendered into the dock head (`toolHost`), and `synth-studio-roll.js` is created by the editor, not by the application.

Each song panel is `window.SynthStudio<Name> = { create(app) -> { render(), dispose() } }`. `render()` may be called at any time and
must keep the state of open menus and running gestures; everything a panel registers uses `app.signal`.

`app` holds:

- Surface: `root`, `find(selector)`, `tr(key, params)`, `esc(text)`, `icon(name, size)`, `signal`, `controls`, `upgrade(scope)` (turns new
  range inputs into dials), `finish()`, `ticker`, `notice(text)`, `fail(error)`, `confirm(title, text)`, `prompt(title, value)`.
- Song: `model`, `presets`, `project()`, `track()`, `selection()`, `select(trackId, clipId)`, `selectTrack(trackId)`, `mutate(fn, kind)` (one
  undo step; `kind` is `'mix'`, `'metadata'` or empty), `toggleTrack(trackId, key)`, `setParameter(project, change)`, `insert(item, trackId, tick)`,
  `trackMenu(action, trackId)`, `fx` (`add`, `move`, `remove`, `setType`, `applyChain`, `power`), `blocked()`, `readonly()`, `liveEditable(param)`, `refresh()`.
- Transport: `audio`, `playing()`, `cursor()`, `seek(tick)`, `audition(pitch, instrument)`, `noteOn(pitch, velocity)`, `noteOff(pitch)` (held
  notes of the on-screen piano and pads), `previewProject(...)`, `setSnap(ticks)`, `setZoom(value)`. Every held note also fires `ss-note`
  (`{ key, pitch, on }`) on the root; the Sound view lights its keys and pads from it.
- Navigation: `panel(name)`, `currentPanel()`, `openSound(trackId)`, `openLibrary(force)`, `design(patchId)`, `soundRailHost()`, `mixerHost()`.
- Instruments: `instrument()`, `setInstrument(id)`, `applyInstrument(...)`, `instrumentOptions(track)`, `instLabel(track)`, `trackColor(index)`,
  `isDrumTrack`, `isAudioTrack`, `isSpeechTrack`, `isDrumInstrumentId`, `libraryCategories()`, `patternName(pattern)`, `library`.

**Sound view pieces.** `SynthStudioKeyboard.create({ host, low, high, onDown, onUp, labels }) -> { element, light, octave, hold, release, dispose }`
is the piano; `SynthStudioKeyboard.offset(event)` maps a computer key to a semitone. A range input with `data-ss-format` shows its value with a
unit (`SynthStudioCurves.format`). Displays with `data-drag` are dragged with `SynthStudioCurves.dragOn`, which writes into the same inputs the
dials use.

**Ticker.** `app.ticker.add(fn, { root }) -> remove` runs `fn({ time, dt })` in the one animation loop of the window, with `root` only while that element
is shown. The loop stops while the document is hidden, the window is minimised or nothing is registered. Displays never start a loop of their
own and never read layout inside it. `SynthStudioTicker.level(peak)` maps a linear peak to 0..1 over 48 dB, `SynthStudioTicker.ballistics()`
gives the shared rise, fall and peak hold.

**Finish.** `.ss-app[data-finish=graphite|walnut|silver]`; `SynthStudioShell.setFinish(value)` changes every open window, stores the choice and fires
`ss-finish-change` on the root. Drawings read the tokens again on that event. A finish changes tokens and sprites only: a view that names a finish
in its own CSS is a defect.

**Size.** `data-size` on `.ss-app` follows the app width (`wide` from 1100 px, `mid` from 760, `narrow` from 520, `phone` below), `data-console` the room left
for the console (`full` from 1396 px, `compact` from 1240, `rows` below). Views use `data-size`, not media queries.

**Dock.** `[data-dock]` holds the tabs `[data-dock-tab=notes|sound|channel]` and their `[data-dock-panel]`. The sound tab is drawn by
`SynthStudioSound.quick(app, host)`, the channel tab by `SynthStudioMixer.channel(app, host)`, both only while they are on screen.

**Levels and mixer.** `audio.trackLevel(trackId) -> { level, peak, left, right }` and `audio.stereo() -> { left, right }` are linear 0..1,
reuse their result object and read zero while nothing sounds; `audio.reduction()` is the master compressor's gain reduction in dB. Only the
realtime graph has taps. Mixer faders and meters share one scale (position = cube root of the linear gain, 0 dB on top), so an
`input[data-mix-volume]` holds the fader position, not the gain (`SynthStudioMixer.faderGain` / `faderPosition`). The strip columns take
their height from `--ss-mx-h`, which the mixer measures: stretched columns are laid out again on every console frame.

**Menus.** `SynthStudioShell.menu(button, panel, { signal, kind, onOpen }) -> { open, close, isOpen, place }` handles position, Escape, outside click, arrow keys
and focus return for a `.ss-menu` that is a child of `.ss-app`. `kind: 'dialog'` leaves the arrow keys to the fields inside.

`SynthStudioShell.popup(button, content, { label, className, signal, pick })` shows a menu that exists only while it is open; `pick(item)`
receives the chosen entry. Two shared menus use it: `SynthStudioLibrary.trackMenu(app, button)` behind every "+ Track" key (one sound of
every kind, `data-new-track`; the drum entry is disabled while the project has its one drum rack) and `SynthStudioSoundRack.menu(app, button, pick)`
for an empty effect slot (the effects by family, `data-mix-fx`). A panel without room below its button opens above it.

**Bar ruler of the roll.** The sticky ruler above the notes (`[data-roll-seek]`) counts the bars of the song, not of the clip. A click calls
`onSeek(tick)` of the editor, and the playhead mark follows the transport.

**Device console.** In the device views the song transport is hidden and the device lays its own transport over the middle of the console: an
element `.ss-dev-console` inside the device's DOM, positioned against `.ss-app`. No element between the two may have `position`, `transform`,
`filter`, `contain` or `container-type`. What does not belong to the transport goes into `.ss-dev-bar` (44 px) at the top of the device.

### Style cost while playing

Meters and position displays change text on every frame, so a style change must stay local. Before adding a
`:has()` rule, measure one text change with the view open: two such rules in the SID stylesheet once made
every text change on the desktop restyle all elements (about 175 ms). Prefer a state class set by the module.

## Maintenance and validation

The lazily loaded `synth-studio-*` modules separate the validated project/MIDI
format, the effect rack, native Web Audio renderer, stem packaging, Desktop
persistence and editor. The effect rack lives in `synth-studio-fx.js` and owns
the insert processors, the master strip, the Live FX nodes and the send buses;
the schema that validates an insert lives in `synth-studio-model.js`. Stem
isolation, CRC-32 and the store-only ZIP writer live in
`synth-studio-export.js`. The programmable synthesizer lives in
`synth-studio-designer.js`: it normalizes drafts against the voice-engine
bounds, stores the browser-local user patch bank, registers it into
`synth-studio-presets.js` (visible instruments plus a runtime-only preview
entry) and owns the editor surface. Factory sound
data and the MIDI parser are vendored with licenses under
`ui/js/vendor/synth-studio/`; no runtime CDN is used.

Run `node scripts/test-synth-studio-model.js`,
`node scripts/test-synth-studio-audio.mjs`,
`node scripts/test-synth-studio-export.mjs`,
`node scripts/test-synth-studio-designer.mjs`,
`node scripts/test-synth-studio-recording.mjs`,
`node scripts/test-synth-studio-storage.mjs`,
`node scripts/test-synth-studio-controls.mjs`,
`node scripts/test-synth-studio-curves.mjs`,
`node scripts/test-synth-studio-registration.mjs`, UI bundle
generation/checks, and focused Desktop/server tests after changes. Browser
checks require `AURAGO_RUN_BROWSER_SMOKE=1`; `AURAGO_BROWSER_ARTIFACT_DIR` collects
visual evidence. Real MIDI hardware latency, operating-system permission prompts
and audio output on target devices require separate acceptance testing.
