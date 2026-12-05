// SPDX-License-Identifier: MIT
// "Quiet Pixels": an original chip-ballad module for AuraGo. 4 channels, C major, speed 6, 96 BPM.
// Square-wave chord arpeggios, triangle bass, thin pulse lead, soft drums.
const ARP_CAFG = '@arp C-2//047:16 A-1//037:16 F-1//047:16 G-1//047:16';
const BASS_1 = '@bass C-1:8 G-1:8 A-1:8 E-1:8 F-1:8 C-1:8 G-1:8 D-1:8';
const BEAT = 'D:k...h...s...h...';

export default {
  id: 'quiet-pixels',
  title: 'Quiet Pixels',
  style: 'Chip ballad',
  channels: 4,
  speed: 6,
  bpm: 96,
  samples: [
      { id: 'kick', st: 'kick', volume: 64 },
      { id: 'snare', st: 'snare', volume: 64 },
      { id: 'hat', st: 'hat', volume: 64 },
      { id: 'bass', synth: 'tri32', volume: 54 },
      { id: 'lead', synth: 'pulse12', volume: 44 },
      { id: 'arp', synth: 'square32', volume: 30 }
  ],
  drums: { k: ['kick', 0x30], s: ['snare', 0x28], h: ['hat', 0x18] },
  tame: ['kick', 'snare'],
  patterns: [
      // 0 intro: C Am F G
      ['D:h...h...h...h...', BASS_1, '.64', ARP_CAFG],
      // 1 verse A: C Am F G
      [
          BEAT,
          BASS_1,
          '@lead E-2:6 G-2:2 C-3:4 B-2:2 G-2:2 A-2//443:8 E-2:4 G-2:4 F-2:6 A-2:2 C-3:4 D-3:2 C-3:2 B-2//443:8 G-2:4 D-2:4',
          ARP_CAFG
      ],
      // 2 verse B: F G Em Am
      [
          BEAT,
          '@bass F-1:8 C-1:8 G-1:8 D-1:8 E-1:8 B-1:8 A-1:8 E-1:8',
          '@lead A-2:4 C-3:4 F-3:6 E-3:2 D-3:4 B-2:4 G-2:6 A-2:2 B-2:4 G-2:2 E-2:2 G-2:4 B-2:4 A-2//443:12 ^:4',
          '@arp F-1//047:16 G-1//047:16 E-2//037:16 A-1//037:16'
      ],
      // 3 chorus: F G C Am
      [
          'D:k...h.h.s...h.hh',
          '@bass F-1:4 F-1:4 C-1:4 F-1:4 G-1:4 G-1:4 D-1:4 G-1:4 C-1:4 C-1:4 G-1:4 C-1:4 A-1:4 A-1:4 E-1:4 A-1:4',
          '@lead C-3:2 D-3:2 F-3:4 A-3:4 G-3:2 F-3:2 G-3:6 D-3:2 B-2:4 D-3:4 E-3:2 F-3:2 G-3:4 C-3:4 E-3:2 G-3:2 A-3//443:8 G-3:4 E-3:4',
          '@arp F-1//047:16 G-1//047:16 C-2//047:16 A-1//037:16'
      ],
      // 4 outro: C major fading out
      ['=k:64', '@bass C-1:4 ( -/A01:4 )x15', '@lead E-3:4 ( -/A01:4 )x15', '@arp C-2//047:4 ( -/A01:1 -//047:3 )x15']
  ],
  order: [0, 1, 2, 3, 1, 3, 4]
};
