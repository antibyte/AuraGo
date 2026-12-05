// SPDX-License-Identifier: MIT
// "Copper Bars": an original demoscene-intro module for AuraGo. 4 channels, A minor, speed 6, 125 BPM.
// Am F C G and Dm G C E; pluck arpeggios, octave bass, pulse lead.
const DRUMS_A = 'D:' + 'k.h.s.h.k.k.s.h.'.repeat(3) + 'k.h.s.h.k.s.ssss';
const DRUMS_B = 'D:' + 'k.h.s.h.k.k.s.h.'.repeat(3) + 'k.h.s.h.k.h.s.s.';
const BASS_AFCG = '@bass ( A-1/EC4:2 A-2/EC4:2 )x4 ( F-1/EC4:2 F-2/EC4:2 )x4 ( C-1/EC4:2 C-2/EC4:2 )x4 ( G-1/EC4:2 G-2/EC4:2 )x4';
const ARP_AFCG = '@pluck ( A-1//037:2 )x8 ( F-1//047:2 )x8 ( C-2//047:2 )x8 ( G-1//047:2 )x8';
const FADE = '( -/A01:4 )x15';

export default {
  id: 'copper-bars',
  title: 'Copper Bars',
  style: 'Demoscene intro',
  channels: 4,
  speed: 6,
  bpm: 125,
  samples: [
      { id: 'kick', st: 'kick', volume: 64 },
      { id: 'snare', st: 'snare', volume: 54 },
      { id: 'hat', st: 'hat', volume: 40 },
      { id: 'bass', synth: 'bass64', volume: 50 },
      { id: 'lead', synth: 'pulse25', volume: 40 },
      { id: 'pluck', synth: 'pluck', volume: 46 },
      { id: 'pad', synth: 'pad', volume: 34 }
  ],
  drums: { k: ['kick'], s: ['snare'], h: ['hat', 0x24] },
  tame: ['kick', 'snare'],
  patterns: [
      // 0 intro: hats, held bass, pluck chords on the beat
      [
          'D:k.h.h.h.h.h.h.h.',
          '@bass A-1:16 F-1:16 C-2:16 G-1:16',
          '.64',
          '@pluck ( A-1//037:4 )x4 ( F-1//047:4 )x4 ( C-2//047:4 )x4 ( G-1//047:4 )x4'
      ],
      // 1 groove with a pad line
      [DRUMS_A, BASS_AFCG, '@pad E-2:16 F-2:16 E-2:16 D-2:16', ARP_AFCG],
      // 2 theme A
      [
          DRUMS_B,
          BASS_AFCG,
          '@lead E-2:4 A-2:2 B-2:2 C-3:4 B-2:2 A-2:2 A-2//443:6 G-2:2 F-2:4 E-2:4 G-2:4 C-3:2 D-3:2 E-3:4 D-3:2 C-3:2 D-3//443:6 B-2:2 G-2:4 ^:4',
          ARP_AFCG
      ],
      // 3 theme B: Dm G C E
      [
          DRUMS_A,
          '@bass ( D-1/EC4:2 D-2/EC4:2 )x4 ( G-1/EC4:2 G-2/EC4:2 )x4 ( C-1/EC4:2 C-2/EC4:2 )x4 ( E-1/EC4:2 E-2/EC4:2 )x4',
          '@lead F-2:4 A-2:4 D-3:4 C-3:2 A-2:2 B-2:4 D-3:4 G-3//443:6 F-3:2 E-3:4 D-3:2 C-3:2 G-2:4 E-2:4 G#2:4 B-2:4 E-3//443:8',
          '@pluck ( D-1//037:2 )x8 ( G-1//047:2 )x8 ( C-2//047:2 )x8 ( E-1//047:2 )x8'
      ],
      // 4 outro: A minor chord fading out
      ['=k:64', '@bass A-1:4 ' + FADE, '@lead E-2:4 ' + FADE, '@pad C-2:4 ' + FADE]
  ],
  order: [0, 1, 2, 3, 2, 3, 1, 4]
};
