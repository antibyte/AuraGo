// SPDX-License-Identifier: MIT
// "Eight Lanes": an original 8-channel synth-pop module for AuraGo. E minor, speed 6, 118 BPM.
// Separate lanes for kick, snare/clap, hats, bass, lead, two pad voices and a pluck arpeggio.
const ARP = {
  Em: 'E-2:2 G-2:2 B-2:2 E-3:2 B-2:2 G-2:2 E-2:2 G-2:2',
  C: 'C-2:2 E-2:2 G-2:2 C-3:2 G-2:2 E-2:2 C-2:2 E-2:2',
  G: 'B-1:2 D-2:2 G-2:2 B-2:2 G-2:2 D-2:2 B-1:2 D-2:2',
  D: 'A-1:2 D-2:2 F#2:2 A-2:2 F#2:2 D-2:2 A-1:2 D-2:2',
  Am: 'A-1:2 C-2:2 E-2:2 A-2:2 E-2:2 C-2:2 A-1:2 C-2:2',
  B: 'B-1:2 D#2:2 F#2:2 B-2:2 F#2:2 D#2:2 B-1:2 D#2:2'
};
const arp = (...chords) => '@pluck ' + chords.map((c) => ARP[c]).join(' ');
const bass8 = (...roots) => '@bass ' + roots.map((n) => '( ' + n + '-1/EC4:2 ' + n + '-1/EC4:2 ' + n + '-2/EC4:2 ' + n + '-1/EC4:2 )x2').join(' ');
const KICK = 'D:k...k...k...k...';
const SNARE = 'D:....s..s....s...';
const CLAP = 'D:....c.......c...';
const HATS = 'D:h.o.h.o.h.o.h.o.';
const HATS_OFF = 'D:..h...h...h...h.';
const PAD_LOW = '@pad G-2:16 G-2:16 G-2:16 F#2:16';
const PAD_HIGH = '@pad B-2:16 C-3:16 D-3:16 A-2:16';
const VERSE_LEAD = '@lead E-2:8 G-2:4 B-2:4 E-3:8 D-3:4 B-2:4 C-3:8 E-3:4 G-3:4 D-3:8 B-2:4 A-2:4';
const FADE = '( -/A01:4 )x15';

export default {
  id: 'eight-lanes',
  title: 'Eight Lanes',
  style: '8-channel synth pop',
  channels: 8,
  speed: 6,
  bpm: 118,
  samples: [
      { id: 'kick', st: 'kick#2', volume: 64 },
      { id: 'snare', st: 'snare', volume: 64 },
      { id: 'clap', st: 'clap', volume: 64 },
      { id: 'hat', st: 'hat#2', volume: 64 },
      { id: 'ohat', st: 'ohat', volume: 64 },
      { id: 'bass', synth: 'bass64', volume: 64 },
      { id: 'lead', synth: 'saw64', volume: 64 },
      { id: 'pad', synth: 'pad', volume: 64 },
      { id: 'pluck', synth: 'pluck', volume: 64 },
      { id: 'bell', synth: 'bell', volume: 64 }
  ],
  drums: { k: ['kick'], s: ['snare'], c: ['clap'], h: ['hat', 0x38], o: ['ohat', 0x3c] },
  tame: ['kick', 'snare', 'clap'],
  patterns: [
      // 0 intro: Em C G D
      ['.64', '.64', HATS_OFF, '@bass E-1:64', '@lead E-2:16 G-2:16 C-2:16 D-2:16', PAD_LOW, PAD_HIGH, arp('Em', 'C', 'G', 'D')],
      // 1 verse: Em C G D
      [KICK, SNARE, HATS, bass8('E', 'C', 'G', 'D'), VERSE_LEAD, PAD_LOW, PAD_HIGH, arp('Em', 'C', 'G', 'D')],
      // 2 chorus: C D Em Em
      [
          KICK, CLAP, HATS, bass8('C', 'D', 'E', 'E'),
          '@lead G-2:2 C-3:2 E-3:4 D-3:2 C-3:2 D-3:4 F#3:6 E-3:2 D-3:4 A-2:4 B-2:2 E-3:2 G-3:4 F#3:2 E-3:2 B-2:4 E-3//444:12 ^:4',
          '@pad G-2:16 F#2:16 G-2:16 G-2:16',
          '@pad E-3:16 D-3:16 B-2:16 B-2:16',
          arp('C', 'D', 'Em', 'Em')
      ],
      // 3 bridge: Am C D B
      [
          'D:k.......k.......', 'D:........s.......', HATS_OFF,
          '@bass A-1:16 C-1:16 D-1:16 B-1:16',
          '@bell E-3:4 C-3:4 A-2:4 C-3:4 G-3:4 E-3:4 C-3:4 E-3:4 F#3:4 D-3:4 A-2:4 F#3:4 D#3:8 F#3:8',
          '@pad A-2:16 G-2:16 F#2:16 F#2:16',
          '@pad C-3:16 E-3:16 A-2:16 B-2:16',
          arp('Am', 'C', 'D', 'B')
      ],
      // 4 outro: E minor fading out
      [
          '=k:64', '.64', 'D:..h...h...h...h.' + '.'.repeat(48),
          '@bass E-1:4 ' + FADE, '@lead B-2:4 ' + FADE, '@pad G-2:4 ' + FADE, '@pad B-2:4 ' + FADE,
          '@pluck E-2:2 G-2:2 B-2:2 E-3:2 B-2:16 .40'
      ]
  ],
  order: [0, 1, 2, 1, 2, 3, 2, 4]
};
