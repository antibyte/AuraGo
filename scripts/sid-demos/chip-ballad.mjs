// SPDX-License-Identifier: MIT
// SID Studio demo "Distant Shores" (plan 5): an arpeggio chip ballad in C major, 8580, PAL,
// tempo 8, 11 patterns of 32 rows (56.32 s). Feature: wavetable arpeggio chords (major, minor and
// major-seventh four-note arps) under a slow PWM lead with a gentle vibrato.
import { WAVE, rel, pw, pmod, vib } from './lib.mjs';

const arp4 = (a, b, c, d) => [[WAVE.PULSE, rel(a)], [WAVE.PULSE, rel(b)], [WAVE.PULSE, rel(c)], [WAVE.PULSE, rel(d)], ['jump', 0]];
// chord: [arp root, arp instrument, bass root, fifth, octave]
const CHORD = {
  C: ['C-4', 2, 'C-2', 'G-2', 'C-3'],
  Am: ['A-3', 3, 'A-1', 'E-2', 'A-2'],
  F: ['F-3', 2, 'F-2', 'C-3', 'F-3'],
  G: ['G-3', 2, 'G-1', 'D-2', 'G-2'],
  Em: ['E-4', 3, 'E-2', 'B-2', 'E-3'],
  Dm: ['D-4', 3, 'D-2', 'A-2', 'D-3'],
  C7: ['C-4', 4, 'C-2', 'G-2', 'C-3']
};
const arpBar = ([root, ins]) => `${root}:${ins}@8 ${root}@8`;
const bassBar = ([, , r, f, o]) => `${r}:5@8 ${f}@4 ${o}@4`;
const PAIRS = { CAm: ['C', 'Am'], FG: ['F', 'G'], C7Am: ['C7', 'Am'], EmF: ['Em', 'F'], DmG: ['Dm', 'G'] };

const patterns = {
  intro: './F08 .@31',
  rest: '.@32',
  A1: 'E-5:1@6 D-5@2 C-5@4 G-4@4 | A-4@8 C-5@4 E-5@4',
  A2: 'F-5:1@6 E-5@2 D-5@4 C-5@4 | D-5@12 =@4',
  A3: 'E-5:1@6 G-5@2 B-5@4 G-5@4 | A-5@8 G-5@4 E-5@4',
  A4: 'F-5:1@4 A-5@4 G-5@4 F-5@4 | E-5@4 D-5@4 B-4@4 D-5@4',
  B1: 'G-5:1@8 B-5@4 G-5@4 | A-5@12 F-5@4',
  B2: 'F-5:1@8 E-5@4 D-5@4 | D-5@8 B-4@4 G-4@4',
  end: 'C-5:1@24 =@8'
};
for (const [name, [x, y]] of Object.entries(PAIRS)) {
  patterns['a' + name] = arpBar(CHORD[x]) + ' | ' + arpBar(CHORD[y]);
  patterns['b' + name] = bassBar(CHORD[x]) + ' | ' + bassBar(CHORD[y]);
}
patterns.aEnd = 'C-4:2@24 =@8';
patterns.bEnd = 'C-2:5@24 =@8';

const CHORDS = ['CAm', 'FG', 'CAm', 'FG', 'C7Am', 'FG', 'EmF', 'DmG', 'CAm', 'FG'];

export default {
  id: 'chip-ballad',
  title: 'Distant Shores',
  style: 'Arpeggio chip ballad',
  feature: 'Wavetable arpeggio chords',
  settings: { model: 2 },
  framesPerRow: 8,
  instruments: [
      { name: 'Ballad Lead', ad: 0x3A, sr: 0xCA, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x20 },
      { name: 'Major Arp', ad: 0x0A, sr: 0x9A, wave: 'major', pulse: 'arpPwm' },
      { name: 'Minor Arp', ad: 0x0A, sr: 0x9A, wave: 'minor', pulse: 'arpPwm' },
      { name: 'Maj7 Arp', ad: 0x0A, sr: 0x9A, wave: 'maj7', pulse: 'arpPwm' },
      { name: 'Soft Bass', ad: 0x0A, sr: 0xB9, wave: 'plain', pulse: 'bassPw' }
  ],
  tables: {
      wave: { plain: [[WAVE.PULSE, 0x00], 'stop'], major: arp4(0, 4, 7, 12), minor: arp4(0, 3, 7, 12), maj7: arp4(0, 4, 7, 11) },
      pulse: {
          leadPwm: [pw(0x400), pmod(0x7F, 0x06), pmod(0x7F, -0x06), ['jump', 1]],
          arpPwm: [pw(0x600), pmod(0x40, 0x0A), pmod(0x40, -0x0A), ['jump', 1]],
          bassPw: [pw(0x500), 'stop']
      },
      filter: {},
      speed: { vib: [vib(8, 5)] }
  },
  patterns,
  orders: [
      ['intro', 'rest', 'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'A1', 'A2', 'end'],
      [...CHORDS.map((c) => 'a' + c), 'aEnd'],
      [...CHORDS.map((c) => 'b' + c), 'bEnd']
  ],
  lift: [1, 2, 3, 4, 5]
};
