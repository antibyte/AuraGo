// SPDX-License-Identifier: MIT
// "Neon Overdrive": an original 8-channel progressive synthwave & action module for AuraGo.
// C minor, speed 6, 132 BPM. Uses all eight lanes: kick/crash, snare/clap/toms, driving hats,
// octave bass, soaring pulse/saw hero lead, dual stereo harmony pads and cascading arpeggios.
const ARP = {
  Cm: 'C-2:2 D#2:2 G-2:2 C-3:2 G-2:2 D#2:2 C-2:2 D#2:2',
  Ab: 'G#1:2 C-2:2 D#2:2 G#2:2 D#2:2 C-2:2 G#1:2 C-2:2',
  Eb: 'D#2:2 G-2:2 A#2:2 D#3:2 A#2:2 G-2:2 D#2:2 G-2:2',
  Bb: 'A#1:2 D-2:2 F-2:2 A#2:2 F-2:2 D-2:2 A#1:2 D-2:2',
  Fm: 'F-1:2 G#1:2 C-2:2 F-2:2 C-2:2 G#1:2 F-1:2 G#1:2',
  Gm: 'G-1:2 A#1:2 D-2:2 G-2:2 D-2:2 A#1:2 G-1:2 A#1:2',
  G: 'G-1:2 B-1:2 D-2:2 G-2:2 D-2:2 B-1:2 G-1:2 B-1:2'
};
const arp = (...chords) => '@pluck ' + chords.map((c) => ARP[c]).join(' ');
const bassRoll = (...roots) => '@bass ' + roots.map((n) => '( ' + n + '1/EC4:2 ' + n + '1/EC4:2 ' + n + '2/EC4:2 ' + n + '1/EC4:2 )x2').join(' ');
const KICK = 'D:k...k...k...k...';
const KICK_CRASH = 'D:x...k...k...k...k...k...k...k...k...k...k...k...k...k...k...k...';
const SNARE = 'D:....s.......s.......s.......s.......s.......s.......s.....t.t.ss';
const CLAP = 'D:....c.......c.......c.......c.......c.......c.......c.....t.ssss';
const HATS = 'D:h.o.h.o.h.o.h.o.';
const HATS_16 = 'D:hho.hho.hho.hho.';
const HATS_INTRO = 'D:..h...h...h...h.';
const PAD_MAIN_LO = '@pad D#2:16 D#2:16 G-2:16 F-2:16';
const PAD_MAIN_HI = '@pad G-2:16 C-3:16 A#2:16 D-3:16';
const PAD_BUILD_LO = '@pad G#2:16 A#2:16 C-3:16 B-2:16';
const PAD_BUILD_HI = '@pad C-3:16 D-3:16 D#3:16 D-3:16';
const FADE = '( -/A01:4 )x15';

export default {
  id: 'neon-overdrive',
  title: 'Neon Overdrive',
  style: '8-channel synthwave',
  channels: 8,
  speed: 6,
  bpm: 132,
  samples: [
      { id: 'kick', st: 'kick#2', volume: 64 },
      { id: 'snare', st: 'snare#2', volume: 62 },
      { id: 'clap', st: 'clap', volume: 60 },
      { id: 'hat', st: 'hat#2', volume: 56 },
      { id: 'ohat', st: 'ohat', volume: 58 },
      { id: 'crash', st: 'crash', volume: 52 },
      { id: 'tom', st: 'tom', volume: 60 },
      { id: 'bass', synth: 'bass64', volume: 64 },
      { id: 'lead', synth: 'pulse25', volume: 58 },
      { id: 'saw', synth: 'saw64', volume: 56 },
      { id: 'pad', synth: 'pad', volume: 54 },
      { id: 'pluck', synth: 'pluck', volume: 58 },
      { id: 'bell', synth: 'bell', volume: 56 },
      { id: 'stab', synth: 'stab', volume: 52 }
  ],
  drums: { k: ['kick'], s: ['snare'], c: ['clap'], h: ['hat', 0x36], o: ['ohat', 0x3a], x: ['crash', 0x34], t: ['tom', 0x3a] },
  tame: ['kick', 'snare', 'clap', 'crash'],
  patterns: [
      // 0 intro: atmospheric pads, shimmering arp, distant kick & hats
      [
          'D:k.......k.......k.......k.......k...k...k...k...k...k...k...k...',
          '.60 =t:2 =s =s',
          HATS_INTRO,
          '@bass C-1:16 G#1:16 D#1:16 A#1:16',
          '@bell G-3:8 D#3:8 C-3:8 G-2:8 A#2:8 D-3:8 G-3:8 F-3:8',
          PAD_MAIN_LO,
          PAD_MAIN_HI,
          arp('Cm', 'Ab', 'Eb', 'Bb')
      ],
      // 1 verse: Cm Ab Eb Bb driving pulse
      [
          KICK, SNARE, HATS,
          bassRoll('C-', 'G#', 'D#', 'A#'),
          '@lead G-2:4 C-3:4 D#3:6 D-3:2 C-3:4 G#2:4 C-3:8 D#3:4 G-3:4 F-3:4 D#3:4 D-3//443:12 ^:4',
          PAD_MAIN_LO,
          PAD_MAIN_HI,
          arp('Cm', 'Ab', 'Eb', 'Bb')
      ],
      // 2 build / bridge: Fm Gm Ab G rising intensity with stabs
      [
          KICK_CRASH, CLAP, HATS_16,
          bassRoll('F-', 'G-', 'G#', 'G-'),
          '@saw F-2:4 G#2:4 C-3:4 D#3:4 D-3:4 A#2:4 G-2:4 D-3:4 D#3:4 C-3:4 G#2:4 D#3:4 D-3//444:8 B-2:4 G-2:4',
          PAD_BUILD_LO,
          PAD_BUILD_HI,
          arp('Fm', 'Gm', 'Ab', 'G')
      ],
      // 3 chorus / overdrive drop: soaring hero theme + harmonic counter-lead
      [
          KICK_CRASH, CLAP, HATS_16,
          bassRoll('C-', 'G#', 'D#', 'A#'),
          '@lead C-3:2 D#3:2 G-3:4 F-3:2 D#3:2 D-3:4 C-3:4 D#3:4 G#3//444:6 G-3:2 G-3:4 A#3:4 G-3:4 D#3:4 F-3:4 D-3:4 A#2:4 D-3:4',
          '@pad D#2:16 C-2:16 G-2:16 F-2:16',
          '@bell G-3:4 C-3:4 D#3:4 G-3:4 G#3:4 D#3:4 C-3:4 G#2:4 A#3:4 G-3:4 D#3:4 A#2:4 F-3:4 D-3:4 A#2:4 F-2:4',
          arp('Cm', 'Ab', 'Eb', 'Bb')
      ],
      // 4 breakdown: half-time space section with bell counter-melody and stab accents
      [
          'D:k...............k...............k.......k.......k...k...k...k...',
          '.48 =s:4 =s:4 =s:2 =s:2 =t =t =t =t',
          HATS_INTRO,
          '@bass G#1:16 A#1:16 C-2:16 G-1:16',
          '@bell C-3:4 D#3:4 G-3:4 C-3:4 D-3:4 F-3:4 A#3:4 F-3:4 G-3:4 D#3:4 C-3:4 G-2:4 B-2:8 D-3:8',
          '@stab G#1:4 .12 A#1:4 .12 C-2:4 .12 G-1:4 .12',
          '@pad D#3:16 F-3:16 G-3:16 G-3:16',
          arp('Ab', 'Bb', 'Cm', 'G')
      ],
      // 5 climax finale: octave-lifted hero hook with full energy
      [
          KICK_CRASH, CLAP, HATS_16,
          bassRoll('G#', 'A#', 'C-', 'C-'),
          '@saw G#3:6 G-3:2 D#3:4 C-3:4 A#3:6 G-3:2 F-3:4 D-3:4 C-3:2 D#3:2 G-3:4 A#3:4 G-3:4 C-3//444:12 ^:4',
          '@pad C-2:16 D-2:16 D#2:16 D#2:16',
          '@pad G#2:16 A#2:16 C-3:16 G-2:16',
          arp('Ab', 'Bb', 'Cm', 'Cm')
      ],
      // 6 outro: C minor chord fading cleanly out
      [
          '=x:64', '.64', 'D:..h...h...h...h.' + '.'.repeat(48),
          '@bass C-1:4 ' + FADE, '@lead G-2:4 ' + FADE, '@pad D#2:4 ' + FADE, '@pad G-2:4 ' + FADE,
          '@pluck C-2:2 D#2:2 G-2:2 C-3:2 G-2:16 .40'
      ]
  ],
  order: [0, 1, 2, 3, 1, 4, 3, 5, 6]
};
