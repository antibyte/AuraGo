# Synth Studio Pro - design

Date: 2026-12-21. Status: approved by the user on the mock-up (look: all three finishes, switchable; arrangement: all nine views).

## Goal

Synth Studio becomes a product that looks and handles like a commercial instrument: photo-real hardware, one console that never
moves, everything that belongs to the selected track within reach. No function of today's app is lost; the project format, the audio
result and the exports do not change.

## Principles

1. **One console.** Project, transport, display and output sit in one 72 px bar on top, in every view. Devices put their transport into
   the same place.
2. **Rendered hardware.** Knobs, fader caps, keys, pads, piano keys and screws are Blender/Cycles renders (own work), one light from the
   top. CSS does plates, displays and layout. While a knob turns, its light stays still: a body strip covers one knurl period, the
   pointer is a separate rotated sprite.
3. **Displays show, knobs set.** Waveform, filter, envelope, EQ and clip previews are drawn from the real values.
4. **Quiet panel, bright signal.** Accent = value or active. Track colour = belongs to a track. Red = record or clip. Only Play is fully
   lit; any other active key is pressed in, with accent text and a light bar.
5. **Lettering.** Geist for names and text in sentence case, Barlow Condensed 600 upper-case only for engraved control labels, Geist
   Mono with tabular figures for values and displays. Smallest size 10.5 px.

## Finishes

`data-finish` on `.ss-app`: `graphite` (default), `walnut`, `silver`. Chosen in the project menu ("Finish"), kept in
`localStorage` `aurago:synth-studio:finish`, applied at once in every open Synth Studio window. A finish only changes tokens and sprite
URLs, never layout, except the walnut cheeks (18 px left and right, hidden below 1100 px). Canvas drawings read their colours from CSS
variables and repaint on the event `ss-finish-change` on the root.

## Frame

- **Console** (72 px): left block 304 px: brand mark, project name (rename), project menu, save key with state LED, undo, redo. Middle:
  transport keys and main display. Right block 330 px: stereo meter, master knob with dB, library key, MIDI key.
- **Project menu**: New, Open, Save as, Import MIDI, Export (WAV, MIDI, Stems), E-mail, Demo song, Finish, Guided tour.
- **Main display** (one glass panel): position large, tempo, signature, key and scale, loop range, loop and metronome switches, live
  spectrum or scope. Tempo and loop bars are edited in place (native inputs inside the glass).
- **Rail** (76 px): icon and label. Song: Arrange, Sound, Perform, Mixer. Devices: RB-338, Tracker, SID, Speech, Strudel. Alt+1..9 as
  today.
- **Status line** (24 px): save state, hint for the view, counts.
- Library drawer and MIDI panel open over the work area, not beside it.

## Views

**Arrange.** The ruler row holds "+ Track", track count, bar numbers with loop brace, snap and zoom (own column, right). Track header 236 px, row
64 px: colour edge, instrument icon, name and instrument, M S arm, volume fader with the live level behind it, FX count. Clips as tinted
glass with a crisp note miniature. Song overview below the tracks: the whole song in one line, viewport frame can be dragged. Dock (46 %, resizable,
collapsible): tabs Notes, Sound, Channel. Notes: piano roll with piano keys, notes in the track colour with brightness by velocity, velocity
lane (drag a stem; drag across several; selected notes move together). Sound: the quick controls of the selected track (instrument, pan, tone, resonance,
drive, sends) with its curves. Channel: strip of the selected track laid flat (fader, meter, FX slots, sends). The old quick strip is
replaced by the Sound tab.

**Sound.** Left 228 px: tracks, below it the preset browser (search, categories, list), always open. Preset bar: previous, next, name display,
Mutate, Random, Reset, Save as new synth. Synth panel with everything visible at 1440 x 800: oscillator with waveform, filter with response and hero
cutoff, envelope with four faders, sub and noise, FM, LFO, pitch, channel. FX rack with four slots in signal order. Three-octave piano with
computer-key letters. Tracks without a synth patch (drums, GM, audio, speech) show their channel controls, drum pads instead of
the piano, and no empty panels.

**Mixer.** Strips over the full height: name plate, four FX slots, sends, pan, M/S, long fader with dB scale and live stereo-looking
level meter, dB readout. Master section: output, 3-band EQ, compressor, reverb and echo, all visible at 1440 x 800.

**Perform, stage.** Three columns without gaps: scenes (8 rubber pads) over chords (8 rubber pads, arpeggio switches) | large XY glass with axis
names, glowing trail and the two macro knobs | six effect pads, take recorder with display, automation. **Compose**: generator list with icons |
generator panel with knobs and a before/after note preview | bar with target clip and the primary action.

**Devices.** Console middle = the device's transport keys and display. Below it one device bar (44 px): name plate, File menu, save, document
name, device extras, view switch, Demos, "Send to Arrange". RB-338: rack with kit knobs, pads as step keys. Tracker and SID: one tool row, pattern
grid, side panels, drawer. Speech: three chip cards, text and syllables, knobs, piano. Strudel: code glass, reference column.

## Sizes

Reference 1440 x 804. At 1100-1300 px plates reflow, nothing is cut off. Below 1100 px the rail shows icons only and the console drops the scope.
Below 760 px the console has two rows, the rail becomes a horizontal strip below it, views are one column and scroll. Touch targets for
pads and keys on coarse pointers are at least 44 px.

## Behaviour that must stay

All hooks and keyboard shortcuts in the inventory, undo per gesture, focus restore after re-render, redraw waits for running drags, session
restore, read-only mode, audio unlock rules, reduced motion, 16 languages, screen-reader names. Range inputs stay in the DOM as the source of truth.

## New audio taps

One AnalyserNode per live track bus after the channel gain and a left/right pair on the master, live context only. Offline renders and exports
stay byte-for-byte what they are.
