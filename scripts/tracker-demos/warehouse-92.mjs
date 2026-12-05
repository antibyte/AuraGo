// SPDX-License-Identifier: MIT
// "Warehouse 92": an original 1992-rave module for AuraGo. 4 channels, G minor, speed 6, 138 BPM.
// Four-on-the-floor, offbeat bass, parallel minor-chord stabs, a saw riff and a snare-roll break.
const KICKS = 'D:k...k...k...k...';
const HATS = 'D:h.o.c.o.h.o.c.o.';
const BASS = '@bass ( .2 G-1/EC3:2 .2 G-2/EC3:2 )x4 ( .2 D#1/EC3:2 .2 D#2/EC3:2 )x2 ( .2 F-1/EC3:2 .2 F-2/EC3:2 )x2';
const STABS = '@stab G-2:3 G-2:3 G-2:4 G-2:6 G-2:3 G-2:3 G-2:4 G-2:3 F-2:3 D#2:3 D#2:3 D#2:4 D#2:6 F-2:3 F-2:3 F-2:4 F-2:2 G-2:4';
const LEAD = '@lead G-2/EC4:2 G-2/EC4:2 A#2/EC4:2 G-2/EC4:2 D-3:4 C-3:2 A#2:2 G-2/EC4:2 G-2/EC4:2 A#2/EC4:2 G-2/EC4:2 F-3:4 D-3:4 '
  + 'D#3:4 D-3:2 C-3:2 A#2:4 G-2:4 F-2/EC4:2 F-2/EC4:2 A-2:2 C-3:2 F-3//444:8';

export default {
  id: 'warehouse-92',
  title: 'Warehouse 92',
  style: '1992 rave',
  channels: 4,
  speed: 6,
  bpm: 138,
  samples: [
      { id: 'kick', st: 'kick#2', volume: 64 },
      { id: 'clap', st: 'clap', volume: 52 },
      { id: 'snare', st: 'snare#2', volume: 48 },
      { id: 'hat', st: 'hat', volume: 36 },
      { id: 'ohat', st: 'ohat', volume: 40 },
      { id: 'bass', synth: 'bass64', volume: 56 },
      { id: 'stab', synth: 'stab', volume: 46 },
      { id: 'lead', synth: 'saw64', volume: 42 }
  ],
  drums: { k: ['kick'], c: ['clap'], s: ['snare'], h: ['hat', 0x20], o: ['ohat', 0x2c] },
  tame: ['kick', 'clap', 'snare'],
  patterns: [
      // 0 intro
      [KICKS, 'D:..h...h...h...h.', '.64', '@stab G-2:16 G-2:16 D#2:16 F-2:16'],
      // 1 main: stabs
      [KICKS, HATS, BASS, STABS],
      // 2 riff
      [KICKS, HATS, BASS, LEAD],
      // 3 breakdown with snare roll
      [
          'D:' + '.'.repeat(32) + 's...s...s...s...' + 's.s.s.s.ssssssss',
          'D:..o...o...o...o.',
          '@bass G-1:16 G-1:16 D#1:16 F-1:16',
          '@stab G-2:16 G-2:16 D#2:16 F-2:16'
      ],
      // 4 outro
      [
          'D:' + 'k...'.repeat(8) + 'k' + '.'.repeat(31),
          'D:' + 'h.o.c.o.'.repeat(4) + '.'.repeat(32),
          '@bass G-1:4 ( -/A01:4 )x15',
          '@stab G-2:64'
      ]
  ],
  order: [0, 1, 1, 2, 2, 3, 1, 2, 4]
};
