// SPDX-License-Identifier: MIT
// "Midnight Funk": an original 4-channel Amiga funk-fusion module for AuraGo.
// E Dorian / E minor, speed 6, 116 BPM. Features syncopated ST drums, slapped octave bass
// with portamento and note-cut articulations, ProTracker 7th-chord arpeggios and vibrato lead.
const DRUMS_A = 'D:' + 'k.h.s.h.k.k.s.h.k.h.s.h..kk.s.h.k.h.s.h.k.k.s.h.k.h.s.h.k.s.ttss';
const DRUMS_B = 'D:' + 'k.h.c.h.k.k.c.h.k.h.s.h.k.k.c.h.k.h.c.h.k.k.c.h.k.h.s.h.k.t.t.ss';
const DRUMS_BRK = 'D:' + 'k...h...k...h...k...h...k...h...k...h...k...h...k...h...s.t.t.ss';
const BASS_A = '@bass E-1/EC4:2 .2 E-1/EC4:2 E-2/EC4:2 .2 D-2/EC4:2 E-2/EC4:2 G-2/EC4:2 '
    + 'A-1/EC4:2 .2 A-1/EC4:2 A-2/EC4:2 .2 G-1/EC4:2 A-1/EC4:2 B-1/EC4:2 '
    + 'C-2/EC4:2 .2 C-2/EC4:2 C-3/EC4:2 .2 B-1/EC4:2 C-2/EC4:2 D-2/EC4:2 '
    + 'B-1/EC4:2 .2 B-1/EC4:2 B-2/EC4:2 .2 A-1/EC4:2 F#1/EC4:2 D#1/EC4:2';
const BASS_B = '@bass A-1/EC4:2 .2 A-1/EC4:2 A-2/EC4:2 .2 G-1/EC4:2 A-1/EC4:2 C-2/EC4:2 '
    + 'D-2/EC4:2 .2 D-2/EC4:2 D-3/EC4:2 .2 C-2/EC4:2 D-2/EC4:2 F#2/EC4:2 '
    + 'G-1/EC4:2 .2 G-1/EC4:2 G-2/EC4:2 .2 F#1/EC4:2 G-1/EC4:2 A-1/EC4:2 '
    + 'B-1/EC4:2 .2 B-1/EC4:2 B-2/EC4:2 .2 A-1/EC4:2 F#1/EC4:2 B-1/EC4:2';
const CHORDS_A = '@organ .2 E-2//03A:2 .2 E-2//03A:2 .4 D-2//047:2 .2 '
    + '.2 A-1//04A:2 .2 A-1//04A:2 .4 G-1//047:2 .2 '
    + '.2 C-2//04B:2 .2 C-2//04B:2 .4 B-1//037:2 .2 '
    + '.2 B-1//04A:2 .2 B-1//04A:2 .4 B-1//047:2 .2';
const CHORDS_B = '@pluck ( A-1//03A:2 )x8 ( D-2//04A:2 )x8 ( G-1//04B:2 )x8 ( B-1//04A:2 )x8';
const FADE = '( -/A01:4 )x15';

export default {
  id: 'midnight-funk',
  title: 'Midnight Funk',
  style: 'Amiga funk fusion',
  channels: 4,
  speed: 6,
  bpm: 116,
  samples: [
      { id: 'kick', st: 'kick', volume: 64 },
      { id: 'snare', st: 'snare', volume: 56 },
      { id: 'clap', st: 'clap', volume: 50 },
      { id: 'hat', st: 'hat', volume: 42 },
      { id: 'tom', st: 'tom', volume: 54 },
      { id: 'bass', synth: 'bass64', volume: 58 },
      { id: 'organ', synth: 'organ64', volume: 42 },
      { id: 'pluck', synth: 'pluck', volume: 46 },
      { id: 'lead', synth: 'saw64', volume: 44 },
      { id: 'bell', synth: 'bell', volume: 44 }
  ],
  drums: { k: ['kick'], s: ['snare'], c: ['clap'], h: ['hat', 0x26], t: ['tom', 0x32] },
  tame: ['kick', 'snare', 'clap'],
  patterns: [
      // 0 intro: tight hi-hats, funk bass riff, warm organ stabs
      [
          'D:k.h...h.k.h...h.k.h...h.k.h...h.k.h.s.h.k.h.s.h.k.h.s.h.k.s.ttss',
          BASS_A,
          '.32 @bell B-2:4 G-2:4 E-2:4 G-2:4 B-2:4 D-3:4 B-2//443:8',
          CHORDS_A
      ],
      // 1 verse groove: E Dorian theme A
      [
          DRUMS_A,
          BASS_A,
          '@lead .4 E-2:2 G-2:2 A-2:4 B-2//443:4 A-2:2 G-2:2 E-2:4 .2 D-2:2 E-2:4 '
              + 'G-2:4 A-2:2 B-2:2 D-3//443:6 C-3:2 B-2:4 A-2:2 G-2:2 F#2:4 B-2:4',
          CHORDS_A
      ],
      // 2 chorus lift: Am7 D9 Gmaj7 B7 with driving pluck chords
      [
          DRUMS_B,
          BASS_B,
          '@lead C-3:4 E-3:2 D-3:2 C-3:4 B-2:2 A-2:2 A-2//443:6 F#2:2 D-2:4 F#2:4 '
              + 'G-2:4 B-2:2 D-3:2 G-3//443:6 E-3:2 F#3:4 D#3:2 B-2:2 F#2:4 B-2:4',
          CHORDS_B
      ],
      // 3 breakdown: sparse kick/hats, crystalline bell solo over sustained bass
      [
          DRUMS_BRK,
          '@bass E-1:16 A-1:16 C-2:16 B-1:16',
          '@bell E-3:4 B-2:4 G-2:4 B-2:4 A-2:4 C#3:4 E-3:4 G-3:4 '
              + 'G-3:4 E-3:4 C-3:4 G-2:4 F#2:4 B-2:4 D#3:4 F#3:4',
          '@organ E-2//03A:16 A-1//04A:16 C-2//04B:16 B-1//04A:16'
      ],
      // 4 climax funk solo: high energy answer riff with portamento slides
      [
          DRUMS_B,
          BASS_A,
          '@lead E-3:4 D-3/318:2 B-2:2 A-2:2 G-2:2 E-2:4 G-2:2 A-2:2 B-2:2 C#3:2 E-3//444:8 '
              + 'E-3:2 G-3:2 A-3:4 G-3:2 E-3:2 D-3:4 B-2:2 F#3:2 D#3:2 B-2:2 E-3//444:6 ^:2',
          '@pluck ( E-2//03A:2 )x8 ( A-1//04A:2 )x8 ( C-2//04B:2 )x8 ( B-1//04A:2 )x8'
      ],
      // 5 outro: funky tag fading out on Em9
      ['=k:64', '@bass E-1:4 ' + FADE, '@lead B-2:4 ' + FADE, '@organ E-2//03A:4 ' + FADE]
  ],
  order: [0, 1, 2, 1, 3, 4, 2, 5]
};
