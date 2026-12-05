// SPDX-License-Identifier: MIT
// "Crystal Keep": an original game-title-theme module for AuraGo. 4 channels, D minor, speed 6, 120 BPM.
// Tom fanfare, march drums, brass melody, bell interlude and a final D minor chord.
const MARCH = 'D:' + 'k...s...k.k.s...'.repeat(3) + 'k...s...t.t.tttt';
const FADE11 = '( -/A01:4 )x11';

export default {
  id: 'crystal-keep',
  title: 'Crystal Keep',
  style: 'Game title theme',
  channels: 4,
  speed: 6,
  bpm: 120,
  samples: [
      { id: 'kick', st: 'kick', volume: 60 },
      { id: 'snare', st: 'snare', volume: 54 },
      { id: 'tom', st: 'tom', volume: 56 },
      { id: 'crash', st: 'crash', volume: 40 },
      { id: 'bass', synth: 'bass64', volume: 52 },
      { id: 'brass', synth: 'saw64', volume: 44 },
      { id: 'bell', synth: 'bell', volume: 42 },
      { id: 'pad', synth: 'pad', volume: 34 }
  ],
  drums: { k: ['kick'], s: ['snare'], t: ['tom'], x: ['crash'] },
  tame: ['kick', 'snare', 'tom'],
  patterns: [
      // 0 fanfare: toms and bell motif over Dm Bb C A
      [
          'D:' + 't...t...t.t.t...'.repeat(3) + 't.t.t.t.tttttttt',
          '@bass D-1:16 A#1:16 C-2:16 A-1:16',
          '@bell D-3:2 .2 A-2:2 .2 D-3:2 E-3:2 F-3:4 E-3:2 .2 D-3:2 .2 C-3:4 .4 A#2:2 .2 F-2:2 .2 A#2:2 C-3:2 D-3:4 A-2:4 C#3:4 E-3:4 .4',
          '@pad D-2:16 D-2:16 E-2:16 E-2:16'
      ],
      // 1 theme A: Dm Bb C Dm
      [
          MARCH,
          '@bass ( D-1/EC4:4 A-1/EC4:4 )x2 ( A#1/EC4:4 F-1/EC4:4 )x2 ( C-2/EC4:4 G-1/EC4:4 )x2 D-1/EC4:4 A-1/EC4:4 D-1/EC4:4 D-2/EC4:4',
          '@brass D-2:4 F-2:2 A-2:2 D-3:6 C-3:2 A#2:4 A-2:2 G-2:2 F-2:4 D-2:4 E-2:4 G-2:2 C-3:2 E-3:6 D-3:2 D-3//444:12 ^:4',
          '@pad F-2:16 F-2:16 G-2:16 F-2:16'
      ],
      // 2 theme B: Gm Dm A A
      [
          'D:x...s...k.k.s...' + 'k...s...k.k.s...'.repeat(2) + 'k...s...t.t.tttt',
          '@bass ( G-1/EC4:4 D-2/EC4:4 )x2 ( D-1/EC4:4 A-1/EC4:4 )x2 ( A-1/EC4:4 E-1/EC4:4 )x2 A-1/EC4:4 E-1/EC4:4 A-1/EC4:4 A-2/EC4:4',
          '@brass G-2:4 A#2:2 D-3:2 G-3:6 F-3:2 F-3:4 E-3:2 D-3:2 A-2:4 F-2:4 E-2:4 A-2:2 C#3:2 E-3:6 D-3:2 C#3//444:12 ^:4',
          '@pad D-2:16 D-2:16 C#2:16 E-2:16'
      ],
      // 3 bell interlude: Bb C Dm Dm
      [
          'D:k.......s.......',
          '@bass A#1:16 C-2:16 D-1:16 D-1:16',
          '@bell F-3:4 D-3:4 A#2:4 D-3:4 G-3:4 E-3:4 C-3:4 E-3:4 A-3:4 F-3:4 D-3:4 F-3:4 A-3:8 .8',
          '@pad D-2:16 E-2:16 F-2:16 A-2:16'
      ],
      // 4 ending: A7 run into a held D minor
      [
          'D:t.t.t.t.ttttttttx' + '.'.repeat(47),
          '@bass A-1:16 D-1:4 ' + FADE11,
          '@brass A-2:4 C#3:4 E-3:4 G-3:4 D-3:4 ' + FADE11,
          '@pad E-2:16 F-2:4 ' + FADE11
      ]
  ],
  order: [0, 1, 2, 1, 3, 2, 4]
};
