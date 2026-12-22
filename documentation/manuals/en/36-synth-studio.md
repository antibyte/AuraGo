# Chapter 36: Synth Studio – a synthesizer and DAW in the Virtual Desktop

Synth Studio is a synthesizer and a small DAW in the Virtual Desktop. Sound is produced on the computer that
runs the browser; the AuraGo server only stores the project files through the regular Desktop file API. No
cloud music service and no audio sidecar is needed.

You arrange tracks and clips, design your own sounds, perform with chord pads and arpeggios, live-code
patterns in Strudel and mix the result. The full behavioural contract is in the [Synth Studio
guide](../../synth-studio.md).

## Table of Contents
1. [Opening Synth Studio](#opening-synth-studio)
2. [Finishes](#finishes)
3. [The Nine Workspace Modes](#the-nine-workspace-modes)
4. [The Library Drawer](#the-library-drawer)
5. [Knobs, Faders and Curves](#knobs-faders-and-curves)
6. [The Master Strip](#the-master-strip)
7. [Strudel Live Coding](#strudel-live-coding)
8. [The Tracker](#the-tracker)
9. [SID Studio](#sid-studio)
10. [Retro Speech](#retro-speech)
11. [Musical Tools](#musical-tools)
12. [MIDI Keyboard and Files](#midi-keyboard-and-files)
13. [Saving and Exporting](#saving-and-exporting)
14. [When No Sound Comes Out](#when-no-sound-comes-out)

---

## Opening Synth Studio

Open **Synth Studio** from the start menu, in the category **Creative**. The window opens maximized.

The console at the top stays the same in all nine views. From left to right it holds:
- the project name (click it to rename the song) and the **Project menu** button;
- **Save**, **Undo** and **Redo**;
- the transport: **Play**, **Pause**, **Stop** and **Record**;
- one display with the position (**Bar · beat**), **Tempo**, the time signature (**Time**), the key (click it to
  open the key and scale settings), the loop range with the **Loop** and **Metronome** switches, and the analyser
  (click it to change its view);
- the output meter (click it to open the **Master** strip), the **Master level** knob, the **Library** key and the
  **MIDI** key.

In **RB-338**, **Tracker**, **SID**, **Speech** and **Strudel** the console shows that device's own transport and
display in the same place, and the song transport is hidden. The status line at the bottom shows the save state,
the **Active track** selector with its **M** (mute) and **S** (solo) buttons, and a line of key hints.

Space plays and pauses, when no button has focus. `Alt+L` opens and closes the library, `Ctrl/Cmd+S` saves,
`Ctrl/Cmd+Shift+S` saves a copy, `Ctrl/Cmd+Z` undoes and `Ctrl/Cmd+Shift+Z` redoes. `Esc` closes the first open
overlay: the guided tour, the MIDI panel, the master strip or the library.

On narrower windows the layout adapts. Below about 1,400 px of width the console leaves out the dB
read-out beside the master knob, and below about 1,240 px it uses two rows. Below about 1,100 px the rail shows icons
only; the names stay in the tooltips.

The **Project menu** holds **New song**, **Open project**, **Save a copy**, **Import MIDI**, the **Export** group
(see [Saving and Exporting](#saving-and-exporting)), **Demo song**, the **Finish** choice and the **Guided tour**.

A project uses 4/4 and a constant 40–240 BPM tempo with up to sixteen tracks (including percussion, rendered RB-338,
Tracker or SID clips, and Retro Speech tracks). **Demo song** loads "Neon Sketch", a synthwave song in A minor at
112 BPM over 32 bars. The empty song offers the templates Electronic, Chill and Retro under "Start a loop"; they are
sixteen-bar compositions that start paused. Hiding the browser tab pauses playback; minimizing only the Desktop
window keeps it running. The **Demo songs** menu of the Speech tab loads one of four songs (see
[Retro Speech](#retro-speech)).

## Finishes

Synth Studio has three finishes: **Graphite** (the default), **Walnut** and **Silver**. Choose one under **Finish** in
the **Project menu**. The choice is remembered in this browser and applies to every open Synth Studio window. A finish
changes only the look; the sound and the project stay the same.

## The Nine Workspace Modes

The rail on the left switches between nine work areas. It has two groups: **Song** holds **Arrange**,
**Sound**, **Perform** and **Mixer**; **Devices** holds **RB-338**, **Tracker**, **SID**, **Speech** and **Strudel**.
The keys `Alt+1` to `Alt+9` open the modes in the order of the table below, which is not the order of the rail.

| Key | Mode | What it is for |
|-----|------|----------------|
| `Alt+1` | **Arrange** | The timeline with tracks and clips. Each track has an **FX** badge that opens **Sound design** for that track. Select a clip to edit its notes in the lower dock, which has the tabs **Notes**, **Sound** and **Channel**. **Quick sound** opens the Sound tab of the dock. Melodic piano rolls offer **Scale only** to hide keys outside the scale, and **Expand editor** and **Close** for the note editor. |
| `Alt+2` | **Sound design** | The sound of the selected track: the track list and the **Presets** on the left, beside them the sound with its **Effect chain** (up to four effects) and a playable keyboard with **Octave** and **Hold**. A drum track shows pads there. **Design sound** opens the synthesizer. |
| `Alt+3` | **Perform** | A key bar above two tabs: **Live Stage** (scenes, chord pads, the **XY pad**, **Live FX**, the take recorder and automation) and **Compose Studio** (the generators, with the target clip and a preview). |
| `Alt+4` | **Mixer** | The **Track Mixer**: one channel strip per track with up to four effects, the reverb and echo sends, pan, **M**, **S** and a fader. Beside the channels is the **Output** with level, EQ, compressor, reverb and echo. |
| `Alt+5` | **Strudel** | The live-coding editor over the full height, with a **Reference** sidebar of clickable snippets. |
| `Alt+6` | **RB-338** | The dual-303/808/909 rack, in **Focus View** by default or in the classic **Full Rack**. **Send to Arrange** sends a clip of at most 512 KiB. |
| `Alt+7` | **Tracker** | The ProTracker MOD editor and a player for Amiga and PC module formats, with **Demos** and **Send to Arrange**; see [The Tracker](#the-tracker). |
| `Alt+8` | **SID** | The GoatTracker 2 editor for the sound chip of the Commodore 64 and a SID player with 50 classic tunes, with **Demos** and **Send to Arrange**; see [SID Studio](#sid-studio). |
| `Alt+9` | **Speech** | Retro Speech: three emulated speech chips (TI-99/4A, Votrax SC-01A, SPO256-AL2) that speak and sing English and German text, with presets, a syllable strip, a test keyboard and four demo songs; see [Retro Speech](#retro-speech). |

Double-click an empty track lane to create a clip, and select a clip to edit notes in the piano roll or percussion grid.

## The Library Drawer

The sound library is a drawer that slides in from the side. It is closed by default. Open and close it with the
**Library** key in the console or with `Alt+L`; the drawer state is remembered.

- **Factory banks.** Five banks of twenty-four synthesizer presets — Drums, Bass, Leads, Pads and
  Keys/Plucks — 120 factory sounds in total. They are compact synthesized approximations, not a sampled
  acoustic orchestra.
- **General MIDI.** The additional General MIDI bank holds 128 synthesized sounds and a percussion kit.
- **My synths.** Program your own instrument with the built-in synthesizer and it joins the bank "My synths",
  appears in the instrument lists like a factory bank and stays in this browser. At most twenty-four saved
  synths are kept.
- **Search and tags.** The library separates selection, preview and insertion, and searches all banks until
  you pick a category. The search field reads "Find a sound…". Search matches names and tags; the lists **Favourites**
  and **Recent** are kept per browser.
- **The Synth Studio Kit** covers 48 percussion notes (35 to 81 and 85), all with one coherent
  sound. The separate
  **GM Drums** instrument follows the General MIDI percussion map instead.

## Knobs, Faders and Curves

You set values with knobs and faders. Drag a knob up or down to change it; hold `Shift` for fine steps. While it has
keyboard focus, the mouse wheel and the arrow keys change it too. A double click resets it where it has a default. The
track volume in **Arrange** is a horizontal fader, and the faders of the **Mixer** are vertical.

A fader taken by its cap does not jump; a click beside the cap moves it there. In the mixer, the cap at the top is
0 dB, and a double click returns a fader to 0 dB.

The envelope section of the sound designer uses four vertical faders (attack, decay, sustain, release) next to
the picture of the envelope. The points in that picture and in the filter curve can be dragged as well. The designer works
on a draft in this browser: your changes affect the draft and the preview but create no project undo step.

The sound panel offers **Design sound**, which turns the panel into a full synthesizer over the patch model of
the voice engine: 14 oscillator waveforms (including drawbar organ, metallic chime, warm vintage saw and
hollow reed), sub oscillator and noise, three FM modulators, the filter, the amplitude envelope, the pitch sweep and an
LFO. **Mutate** nudges the current draft into nearby sonic variations, and **Randomize** generates playable
patches from six curated synthesizer archetypes. Every change re-registers a runtime preview instrument, so the
audition keys always play the current draft.

## The Master Strip

The output meter in the console opens the master strip, which is labelled **Master**. It holds the output level,
the compressor with threshold, ratio, knee, attack and release, a three-band EQ, a brick-wall limiter, stereo width
and the character of the shared plate and echo buses. The limiter is a transparent output ceiling at -0.3 dBFS:
levels below its knee pass unchanged, louder peaks ease onto the ceiling instead of clipping, and playback and WAV
export share the same value. It sits after stereo width and Live FX.

The large output level knob shows decibels (`−∞` at zero), with the level meters for left and right beside it. The
**Master level** knob in the console sets the same level. The **Clip** lamp lights when the output overloads. The meters
never alter the audio.

In the **Mixer** view the master strip stays docked beside the channels. In the other views it opens as a panel on
the right.

The EQ group shows the live frequency response of the three bands, and the sound designer shows the response
of the voice filter (type, cutoff, resonance) with a cutoff marker. The curves are pure SVG computed from the
same filter types, frequencies and cutoff mapping the audio engine uses.

Every track carries an ordered chain of up to four effect inserts (the counter shows the number in use, for example `2 /
4`) plus two sends. Twenty-one inserts are available: chorus, phaser, tremolo, flanger, rotary, bitcrush, soft clip,
three-band EQ, stereo width, cabinet, delay, reverb, tape, auto pan, ring mod, **shimmer reverb**, **ping-pong delay**,
**wavefolder**, **formant filter** (A–U vowel morphing), **comb resonator** and **auto-filter**. In the Sound view you can
move effects earlier or later in the chain, switch them off and on, or load a ready-made set under **Chains…**. Each
insert exposes its own character parameters. The chain runs after the track pan, and the reverb and delay sends leave the
fader, so the track volume also controls its own tails. Click the analyser in the console to switch between its views.

## Strudel Live Coding

Switch to the **Strudel** mode (`Alt+5`) to write and run patterns with the local Strudel 1.4.0 engine. **Run / Update**
or Ctrl+Enter evaluates the current code; updates preserve the running clock. The **Stop** button and the console's
Stop/Pause stop it immediately. Starting the arrangement stops Strudel, and starting Strudel stops the arrangement.
Closing the window, hiding the browser tab or revoking Desktop write access also stops its evaluator.

The toolbar holds **Run / Update**, **Stop**, a status light, **Examples**, the **File** menu with **Open code** and
**Download code**, and the **Guide** links. The **Reference** sidebar lists clickable snippets for drums, effects and
synths, and can be folded away.

The eight built-in demo pieces (Synthwave, Acid Techno, Liquid Drum & Bass,
Ambient, Dub Techno, Melody, Groove and Chiptune) use built-in synthesizers and
AudioWorklet effects, and local synthesized drum voices (`bd`, `sd`, `cp`, `hh`,
`oh`, `rim`, `cb`, `lt`, `mt`, `ht`) replace the online REPL's samples so
patterns such as `s("bd sd cp hh")` work without network or sample downloads.
External sample banks (`samples(...)`), MIDI and microphone access are blocked
in the evaluator.

The scratch draft (maximum 64 KiB) is retained in this browser. **Open code** imports a `.strudel` text file after
confirmation; **Download code** saves a portable copy. This code is separate from the arrangement's
`.aurasynth` file, undo history and WAV/MIDI/stem exports, so export it before clearing browser storage. If
autoplay is blocked, click **Click here to enable sound** in the workbench. Errors appear above the editor and stop
the evaluator; fixing the code and running it starts a fresh instance. The evaluator has an opaque sandbox
origin and cannot read the Desktop's DOM, storage, credentials or API responses. Strudel and its integration
are AGPL-3.0-or-later.

## The Tracker

The **Tracker** mode (`Alt+7`) edits ProTracker MOD files and plays the classic Amiga and PC module
formats. Original players run as WebAssembly in the browser: libopenmpt with a small AuraGo edit
extension, and the HivelyTracker replayer. A switch selects **Editor** or **Player**.
The console shows the Tracker's own transport. Starting Tracker playback
stops Arrange, Strudel and RB-338 playback, and starting any of those stops the Tracker.

**Editor.** The editor works on MOD files with 4, 6 or 8 channels. The **File** menu
holds **New**, **Open**, **Save**, **Save as** and **Export WAV**; **Demos** and **Send to Arrange** are beside it.
- Left: the **Order list**, with up to 128 positions, insert, delete and duplicate, song length and
  restart position.
- Centre: the **Pattern** grid, with 64 rows, mute, solo and a VU meter per channel.
- Right: the **Samples** list with the inspector (name, volume 0–64, finetune -8..+7, loop start and
  length).
- Console: **Play song**, **Play pattern**, **Stop** and **Edit** (edit mode), and the display with position, pattern and
  row, **Speed**, **BPM**, **Follow** and **MIDI**.
- Tool row: undo and redo, **Octave**, **Step**, **Volume**, and **Output** with the Amiga model (A500 or A1200) and the
  stereo separation.
- Drawer at the bottom: the keys **Sample editor**, **Sample browser** and **Effect reference** open it.

| Key | Action |
|-----|--------|
| `Z S X D C V G B H N J M` | Notes of the current octave |
| `Q 2 W 3 E R 5 T 6 Y 7 U`, `I 9 O 0 P` | Notes of the next two octaves |
| Hex digits | Sample, effect and parameter columns |
| Arrows, `Tab` / `Shift+Tab` | Move the cursor, next or previous channel |
| `PgUp` / `PgDn`, `Home` / `End` | 16 rows, first or last row |
| `Delete`, `Insert`, `Backspace` | Clear the field, insert a row, delete a row |
| `Space`, `Shift+Space` | Play or stop, play the pattern |
| `Esc` | Edit mode on or off (an open popover closes first) |
| Numpad `+` / `-` | Octave up or down |
| `Shift`+arrows, `Ctrl+C` / `Ctrl+X` / `Ctrl+V` | Select a block, copy, cut, paste |
| `Ctrl+Up` / `Ctrl+Down` (with `Shift`: an octave) | Transpose the block by a semitone |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo or redo (200 steps) |

Keys never fire while a text field has focus. With edit mode on, a note is written into the cell
and the cursor moves by the edit step; with edit mode off, keys only play the note. A connected
MIDI keyboard enters notes too.

**Samples.** The sample editor offers zoom, selection, draggable loop markers, crop,
cut/copy/paste, silence, normalize, reverse, fades, gain, halve rate and "tune to C-3".
- It imports WAV, IFF 8SVX and raw 8-bit, converts them to 8-bit with dither and truncates them at
  131,070 bytes with a notice. It exports WAV and 8SVX.
- **Record instrument** turns a Synth Studio preset into a sample that plays at its original pitch
  on C-3.
- The sample browser lists the classic ST-01..ST-10 sample disks from Aminet: click a name to
  hear it, and **Use** puts it into the selected slot with its loop.

**Player.** The Player opens:
- the MOD family, OctaMED, Oktalyzer, DigiBooster, S3M, XM, IT and the other formats libopenmpt
  reads;
- AHX and HVL.

It shows format, title, message, channels, subsongs and duration. It has **Play**, **Pause**, **Stop**, subsong
select, **Song position** (seek, libopenmpt formats only), **Loop**, a read-only **Patterns** view, **Channel levels**,
an **Oscilloscope**, the **Amiga filter** and **Stereo separation**, WAV export of the current subsong (at most
15 minutes), **Open in Editor** for MODs with at most eight channels, and the **Tracker modules** list with the
**Recent files**.

**UADE:** Exotic Amiga formats such as Future Composer, TFMX, Hippel, Delta Music and Sonic Arranger
play through UADE (GPL-2.0-or-later). When a format needs a second file, for example TFMX
`mdat.*` with `smpl.*`, the Player reads it from the same Desktop folder or from the files you
uploaded together, and names it if it is missing.

**Demos.** **Demos** loads one of five original modules: "Copper Bars", "Warehouse 92",
"Crystal Keep" and "Quiet Pixels" with four channels each, and "Eight Lanes" with eight channels.
They are all mastered to the same loudness.

**Send to Arrange.** Renders the whole song (**Whole song**) or the current pattern (**Current pattern**) into a clip
on an audio track named "Tracker", after asking whether the project tempo should follow the module.
- The clip keeps the module (at most 1 MiB) and renders again when the project opens.
- WAV and stem export include it.
- **Edit in Tracker** on the clip opens the module in the editor.

**Files and limits.**
- Open and save use the Desktop file dialogs (folder `Documents/Synth Studio`); upload, download
  and drag-and-drop work as well.
- The editor takes 15-sample SoundTracker, M.K., M!K!, FLT4, FLT8 and 4CHN/6CHN/8CHN files. Other
  formats and MODs with more than eight channels open in the Player.
- Saving writes canonical M.K., M!K!, 6CHN or 8CHN files.
- `.mod` files do not open from the Desktop by double-click, because `go.mod` uses the same
  extension.
- An unsaved module stays as a draft in this browser and is offered when the window opens again.

## SID Studio

The **SID** mode (`Alt+8`) writes and plays music for the sound chip of the Commodore 64, the SID. A switch
selects **Editor** or **Player**. Like the Tracker, the mode shows its own transport in the console
and hides the song transport; starting it stops playback in the other modes. The engines are the original GoatTracker 2
and libsidplayfp code compiled to WebAssembly; they run in your browser. If an engine cannot load, the tab shows a
notice and the rest of Synth Studio keeps working. If autoplay is blocked, click the sound notice in the tab.

**Editor.** The editor works on GoatTracker 2 songs (`.sng`):
- three voices, each with its own order list, and up to 32 subtunes;
- up to 208 patterns of 1 to 128 rows; each row holds a note, an instrument and a command with its value;
- 63 instruments and four tables (wave, pulse, filter and speed);
- the **Tools** drawer shows the **Tables**, the **Instruments**, the **Registers** and the **Commands** reference.

You enter notes with the computer keyboard, laid out like a piano over two rows as in GoatTracker, or with a MIDI
keyboard. The console offers **Play song**, **Play pattern**, **Stop**, **Edit** (edit mode), **Follow** and **MIDI**;
**Octave** and **Step** are in the tool row below it. The **SID model** (6581 or 8580), **Clock** (PAL or NTSC) and the
other player settings belong to the editor and the draft; the `.sng` file does not store them. Instruments load and save
as `.ins` files.

**Export.** **Export SID** and **Export PRG** create a file that runs on a real C64 or in an emulator. **Export WAV**
renders the current subtune.

**Player.** The Player plays `.sid` files (PSID and RSID) and the other formats libsidplayfp reads. It shows title,
author, release, chip model, clock, subtunes, duration and STIL notes. It has subtune select, model and clock override,
filter curves, digi boost, loop, the playing time, voice mutes under **Voices (click to mute)**, a register view and WAV
export (at most 15 minutes). Its lists are **Classics** (50 tunes from the High Voltage SID Collection), **Demos**,
**Folder** (a Desktop folder) and **Recent**. The C64 ROMs that RSID and BASIC tunes need ship with AuraGo.

**Demos.** **Demos** loads one of five original songs into the editor: a title theme, a demo intro, a chip ballad, a
filter groove and a jingle. Each is mastered to within 1 LU of -16 LUFS integrated.

**Send to Arrange.** Renders a clip on an audio track named "SID".
- From the editor, the song is exported to a `.sid` file first. If its length cannot be measured, for example
  because it loops forever, the clip is three minutes long.
- From the Player, the open file is sent with its known length.
- Only PSID and RSID files of at most 128 KiB can be sent. The clip keeps the file and renders again when the
  project opens; WAV and stem export include it.
- **Open in SID Studio** on the clip opens the file in the Player.

**Files.**
- Open and save use the Desktop file dialogs (folder `Documents/Synth Studio`); upload, download and drag-and-drop
  work as well.
- A PSID or RSID file (recognised by its header) opened in the Tracker Player is offered to the SID Studio Player.
- An unsaved song stays as a draft in this browser and is offered when the window opens again.

## Retro Speech

The **Speech** mode (`Alt+9`) speaks and sings text with emulations of three speech chips from the early 1980s: the
speech synthesizer of the **TI-99/4A** (CD2501E), the **Votrax SC-01A** and the **SPO256-AL2**. The chip cores come
from MAME and run as WebAssembly in your browser; the Votrax and AL2 ROMs ship with AuraGo. Like the Tracker and SID
Studio, the tab shows its own transport in the console and hides the song transport, and starting playback in any of
these modes stops the others. If the engine cannot load, the tab shows a notice and the rest of Synth Studio keeps
working.

**What the chips can do.** We checked this with a speech recogniser, not with listeners. In English, the TI-99/4A is
the easiest to understand, for single words and for whole sentences; the Votrax and the SPO256-AL2 do best with short,
simple phrases. When singing, all three are clearest at low notes, up to about B3, and lose clarity above that. German
sentences are hard to understand on all three chips; single words and short phrases work better. **Tip:** if a line
must be understood, start with the TI-99/4A, keep sung lines low, and write difficult words with syllable breaks or as
phonemes.

**The tab, from top to bottom:**
- The target line reads **Free text**, or "Editing: <track> · <clip>" when a speech clip is selected in Arrange. **New
  speech track** adds a speech track with a four-bar clip that holds the current text and one quarter note per syllable
  (at most sixteen).
- The chip cards choose the chip: **TI-99/4A (CD2501E)**, **Votrax SC-01A** and **SPO256-AL2**. A chip whose ROM could not
  be loaded is disabled.
- The text box has a **Language** switch (English or German) and **Presets**: a greeting, a countdown, the alphabet, a
  weather report, "Ich bin ein Computer", a German robot, numbers and a goodbye.
- The **Syllables** strip shows how the text is split. Click a word to edit its phonemes; they are then written into the
  text in square brackets.
- Knobs: **Speed**, **Glide**, **Vibrato depth**, **Vibrato rate** and **Clock**. The clock knob shifts the chip clock by
  up to 12 semitones, which changes pitch and pace together, as on the real chip.
- **Speak**, **Stop**, **Export WAV** (the spoken text as a 44.1 kHz 16-bit mono file) and the **Demo songs** menu.
- The **Test keyboard** shows C3 to C5 and sings the text one syllable per note. On the computer keyboard the bottom
  letter row starts at C3 and the top row runs from C4 to E5, as in the Tracker and SID Studio; a MIDI keyboard sings the
  same way on a speech track.

Space speaks or stops. `Esc` closes the phonemes editor if it is open, and otherwise stops. The footer reads
"Esc: stop · letter keys: sing · Space: speak/stop · Alt+1–9: views". While a speech clip is
selected, the text, the chip and the knobs edit that clip and its track, and you can undo every change.

**Writing text.**
- English words come from the CMU Pronouncing Dictionary; words it does not know follow letter-to-sound rules. German
  has rules of its own.
- Digits are read as words: 1984 becomes "nineteen eighty-four" in English and "neunzehnhundertvierundachtzig"
  in German.
- A hyphen inside a word sets a syllable break and is not spoken: `com-pu-ter`.
- An underscore joins words into one sung unit, and `~` holds the previous vowel on a new note (a melisma).
- Phonemes in square brackets replace a word, for example `[HH AH0 L OW1]`. An unknown phoneme turns the word red, and
  the word is skipped.
- `.` `!` `?` and `,` shape the speaking melody and add pauses; they do not use notes.
- A single capital letter is spelled out; only the English "A" in front of a word is read as the article. Two to four
  capitals that the dictionary does not know are spelled out too; in German, that applies to capitals without a vowel
  and to known abbreviations such as CDU.

**Singing in Arrange.** Add a speech track from the library (**Retro Speech**, one entry per chip) and write notes into
its clip. The clip bar above the piano roll holds the **Speech text** field, the **Language** switch, the render state and
**Open in Speech tab**. Each note start sings the next syllable; notes that start together sing one syllable as a
chord of up to four voices, and when the syllables run out they start again from the first. The clip renders in the
background and then plays like any other clip; WAV and stem export include it. A clip without notes stays silent, and a
clip longer than 180 seconds is not rendered.

**The demo songs.** The **Demo songs** menu lists four songs: Silicon Heart (synth-pop, English), Nachtstrom
(electro, German), Lullaby for a Lost Satellite (ballad, English) and Three Chip Choir (a cappella, English). A click
loads the song, switches to Arrange and starts it. With unsaved work, Synth Studio asks first. The **Demo song** entry
of the Project menu loads "Neon Sketch" instead.

## Musical Tools

The Perform mode provides eight diatonic chord pads, scale assistance across nine scales and modes (major,
natural minor, Dorian, Phrygian, Lydian, Mixolydian, harmonic minor, minor pentatonic and Hirajoshi), a
live/printable arpeggiator (including converge, diverge and top pedal orders), seeded melodic/rhythmic
variations and a Euclidean drum generator. Hold pads or use the screen/typing/MIDI keyboard for live arpeggios;
the **Latch** switch keeps the last chord running after release.

Every generator follows the same flow: choose a clip, press **Prepare preview**, compare **Original** and **Variation**
in a loop, then **Apply** or **Cancel**. Apply writes ordinary notes as one undo step, and the visible seed, input notes and
controls make the result repeatable. Scale constraints affect new notes only; new projects default to C major
with constraints off.

| Tool | What it does |
|------|--------------|
| **Groove lab** | Quantizes, swings, humanizes and transposes an existing clip in one deterministic, seeded pass. |
| **Chord progression** | Writes a whole diatonic progression into the clip: pop, ballad, jazz, minor, epic, canon, dreamy, darkwave or trance. |
| **Bassline** | Follows the same progression with root, octave, walking, driving-eighth or Acid 303 bounce patterns. |
| **Melody generator** | Composes a deterministic, seeded motif melody locked to the active key and scale. |
| **Harmonizer** | Adds a parallel scale-locked harmony voice (third, fifth, sixth, octave, power fifth or lower third) to existing clip notes. |
| **Reverse clip** | Mirrors the selected clip in time. |

Six momentary Live FX sit before the master limiter ceiling: **Filter drop** sweeps the master low-pass down
and back over 1.5 beats, **HP riser** builds tension with a resonant high-pass sweep over 2 beats, **Stutter**
gates the mix sixteen times over one bar, **Tape stop** brakes pitch downward like a turntable power-off,
**Dub throw** launches a tempo-synced resonant echo burst, and **Beat roll** loops a captured 1/8-note slice
in time. They follow the current tempo, are performance-only, and never enter the project, the WAV mixdown or
the stem export.

Create up to eight named **Scenes** from the current loop boundaries. A scene repeats that range; pressing another
pad queues it for the next bar, and pressing more pads replaces that pending choice. Stop is immediate and
clears pending actions. The **XY pad** controls the selected track's **Tone** horizontally and its **Reverb** vertically.
Enable **Record automation** before a gesture during playback to write tone/reverb points; one gesture is one undo
step. **Edit automation** and **Clear automation** work on the stored curve.

## MIDI Keyboard and Files

Press the **MIDI** key in the console to open the **MIDI keyboard** panel and explicitly connect a keyboard with
**Connect MIDI**; the panel shows the status and the **Select input device** list. The LED on the key is lit while
notes are held. Web MIDI requires a supporting browser and a secure context (HTTPS or a browser-recognized local
origin). A missing device or denied permission does not block mouse editing, and only MIDI input is requested; SysEx
and MIDI output are not used.

Select the recording track, enable **Count in** for the optional one-bar count-in, and record. **Quantize recording**
follows the current grid. **Recording offset**, from -200 to +200 ms, compensates for the input device and browser;
calibrate it with the actual keyboard. A recording take is limited to 64 bars; reaching the project event, file-size or
timeline limit finishes the notes already captured, so split longer performances into successive clips.

Import accepts bounded Standard MIDI type 0 and type 1 files with a constant supported tempo and 4/4 meter, through
**Import MIDI** in the Project menu or in the MIDI panel. Unsupported controller messages, changing tempo or meter,
type 2, and SMPTE timing produce an error instead of silently changing the arrangement. MIDI exports use General MIDI
approximations for the custom Synth Studio presets; use WAV for the actual synthesizer sound and tone/reverb
automation.

## Saving and Exporting

Projects are versioned `.aurasynth` JSON files in Desktop storage; the default folder is `Documents/Synth Studio`.
**Save** in the console writes the project, and **Save a copy** in the Project menu writes it to a new file. New projects
use format v3: project-level harmony, up to eight named bar-range scenes, track-level automation points, a per-track
effect chain and a project master strip. As soon as a rendered audio track (RB-338, Tracker or SID) is added, the project
switches to format v4. Validation accepts v1 to v5; v1 and v2 stay valid unchanged. The editor upgrades a copy in memory.
For a v1 file, saving requires a new filename in the regular picker (suggested: `<name>.v2.aurasynth`) and rejects saving
over the original path, so the original file stays protected. A v2 file is upgraded to v3 in memory and can be saved over
the original path. A Retro Speech track raises the project to format v5; older files still open unchanged.

Editing creates local recovery drafts; named projects autosave. A failed save leaves the document dirty and
retains a recoverable draft. Read-only Desktop mode permits opening and playing files but disables editing,
recording and saving.

The **Export** group of the Project menu offers **WAV**, **MIDI** and **Stems (ZIP)**. Below them, the file actions of
the Project menu can send the WAV, the MIDI or the `Synth Studio (.aurasynth)` project file by email.

- **WAV** downloads stereo 44.1 kHz PCM16 using the same renderer as playback, including per-track effects. It
  renders one finite arrangement pass and adds an effect tail; the transport loop and metronome are not
  exported. The output ceiling holds dense projects at -0.3 dBFS without hard clipping. The complete
  render including the tail is limited to five minutes, 12,000 notes and 256 overlapping voices.
- **Stems** render one post-fader, pre-master WAV per track with notes, then package them as a store-only ZIP
  with UTF-8 names. Tracks without notes are skipped; the master level, EQ, compression and width
  are neutralized while the project's plate/echo character and post-fader sends are preserved, so the stems
  can be mixed elsewhere. The shared output ceiling stays active and protects hot stems from clipping.
- **MIDI** exports the arrangement for other software, with General MIDI approximations for your own synths.

## When No Sound Comes Out

| Symptom | What to check |
|---------|---------------|
| Nothing is audible at all | Open the master strip with the **Master** meter in the console and read the output level; `−∞` means silent. Raise it there or with the **Master level** knob in the console. |
| The level meter stays dark | No sound reaches the output. Check mute, solo and volume of the tracks, and whether the song is playing. The devices show the level on their own meters. |
| One track is silent | Check the track head: volume, mute and solo are there. The reverb and delay sends leave the fader, so the track volume also controls its own tails. |
| The sound cuts out when you switch to another app | Hiding the browser tab pauses playback; minimizing only the Desktop window keeps it running. |
| The Strudel mode is silent or stops on its own | If autoplay is blocked, click **Click here to enable sound** in the workbench. Closing the window, hiding the browser tab or revoking Desktop write access stops the evaluator. |
| The recorded MIDI is late or early | Set **Recording offset** in the MIDI panel, from -200 to +200 ms, and calibrate it with your keyboard. |
| A long recording stops early | A take is limited to 64 bars, and it also stops at the project event, file-size or timeline limit. Split longer performances into successive clips. |
| The export is silent or cuts off | WAV renders one finite arrangement pass and adds an effect tail; the transport loop and the metronome are not exported. The complete render is limited to five minutes, 12,000 notes and 256 overlapping voices. |
| Nothing can be saved | In read-only Desktop mode, opening and playing work but editing, recording and saving are switched off ("Read-only mode"). |
| Your own synth is missing in another browser | Saved synths are browser-local. A project from another browser opens anyway and keeps its track, but the synth shows as "Missing synth" until you design it again there. |
| The Tracker shows an engine notice | The WebAssembly engine could not be loaded. Reload the page; the rest of Synth Studio keeps working. |
| A module opens in the Player instead of the Editor | The Editor takes ProTracker MODs with 4, 6 or 8 channels; other formats and MODs with more channels are play-only. |
| Send to Arrange refuses the module | A Tracker clip stores the module, which may be at most 1 MiB. |
| SID Studio shows an engine notice | The WebAssembly engine could not be loaded. Reload the page; the rest of Synth Studio keeps working. |
| An RSID or BASIC tune stays silent | These tunes need the C64 ROMs that ship with AuraGo. If the Player reports them missing, reload the page. |
| Send to Arrange refuses a SID file | A SID clip stores the file, which must be a PSID or RSID file of at most 128 KiB. |
| The Speech tab shows an engine notice | The speech engine (`speech.wasm`) could not be loaded. Reload the page; the rest of Synth Studio keeps working. |
| A speech clip stays silent | The clip needs notes: each note start sings one syllable. A clip longer than 180 seconds is not rendered, and its state says so. |
| A chip card cannot be chosen | Its ROM could not be loaded. Reload the page; the other chips keep working. |
| A word sounds wrong | Write it with syllable breaks (`com-pu-ter`) or as phonemes in square brackets, for example `[K AH0 M P Y UW1 T ER0]`. Click the word in the syllable strip to edit its phonemes. |
| English words sound odd | The English dictionary could not be loaded, so letter-to-sound rules read every word. Reload the page. |

---

**See also:** [Chapter 4: Web UI](./04-webui.md) · [Chapter 22: Internal Tools](./22-internal-tools.md) · [Chapter 26:
Video Studio](./26-video-studio.md) · [Chapter 14: Security](./14-security.md) · [Chapter 16:
Troubleshooting](./16-troubleshooting.md)

---

**Previous Chapter:** [Chapter 34: Storymaker](./34-storymaker.md)
**Next Chapter:** [Chapter 37: StarTrader](./37-startrader.md)
