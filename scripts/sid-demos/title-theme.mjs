// SPDX-License-Identifier: MIT
// SID Studio demo "Starlight Run" (plan 5): a game title theme in D minor, 6581, PAL, tempo 5,
// 15 patterns of 32 rows (48 s). Feature: pulse width modulation on every pitched voice and a
// delayed vibrato on the lead. Voice 1 lead, voice 2 wavetable chords, voice 3 bass with the
// snare multiplexed on beats 2 and 4.
import { WAVE, rel, pw, pmod, vib, DRUM_WAVES, SQUARE } from './lib.mjs';

const arp = (a, b, c) => [[WAVE.PULSE, rel(a)], [WAVE.PULSE, rel(b)], [WAVE.PULSE, rel(c)], ['jump', 0]];
const arpBar = (root, ins) => `${root}:${ins}@6 ${root}@6 ${root}@4`;
const bassBar = (lo, hi, pass) => `${lo}:3@2 ${hi}:3@2 C-5:4@2 ${hi}:3@2 ${lo}:3@2 ${hi}:3@2 C-5:4@2 ${pass}:3@2`;
const CHORD = {
  Dm: { arp: arpBar('D-4', 2), bass: bassBar('D-2', 'D-3', 'C-3') },
  Bb: { arp: arpBar('A#3', 5), bass: bassBar('A#1', 'A#2', 'A-2') },
  C: { arp: arpBar('C-4', 5), bass: bassBar('C-2', 'C-3', 'G-2') },
  A: { arp: arpBar('A-3', 5), bass: bassBar('A-1', 'A-2', 'C#3') },
  F: { arp: arpBar('F-3', 5), bass: bassBar('F-2', 'F-3', 'E-3') }
};
const PAIRS = { DmBb: ['Dm', 'Bb'], CA: ['C', 'A'], ADm: ['A', 'Dm'], BbF: ['Bb', 'F'], CDm: ['C', 'Dm'], AA: ['A', 'A'] };

const patterns = {
  intro: './F05 .@31',
  rest: '.@32',
  A1: 'A-4:1@4 D-5@4 F-5@6 E-5@2 | D-5@4 F-5@4 A#5@6 A-5@2',
  A2: 'G-5:1@6 F-5@2 E-5@4 C-5@4 | E-5@12 C#5@4',
  A3: 'A-4:1@4 D-5@4 F-5@6 G-5@2 | A-5@4 A#5@4 A-5@4 F-5@4',
  A4: 'E-5:1@4 C#5@4 A-4@4 C#5@4 | D-5@12 =@4',
  B1: 'D-5:1@8 F-5@8 | C-5@12 A-4@4',
  B2: 'E-5:1@8 G-5@8 | F-5@12 E-5@2 D-5@2',
  B3: 'D-5:1@8 F-5@8 | A-5@12 G-5@2 F-5@2',
  B4: 'E-5:1@16 | C#5@8 E-5@4 A-5@4',
  end: 'D-5:1@24 =@8'
};
for (const [name, [x, y]] of Object.entries(PAIRS)) {
  patterns['a' + name] = CHORD[x].arp + ' | ' + CHORD[y].arp;
  patterns['b' + name] = CHORD[x].bass + ' | ' + CHORD[y].bass;
}
patterns.aEnd = 'D-4:2@24 =@8';
patterns.bEnd = 'D-2:3@24 =@8';

const CHORDS = ['DmBb', 'CA', 'DmBb', 'CA', 'DmBb', 'ADm', 'BbF', 'CDm', 'BbF', 'AA', 'DmBb', 'CA', 'DmBb', 'ADm'];

export default {
  id: 'title-theme',
  title: 'Starlight Run',
  style: 'Game title theme',
  feature: 'Pulse width modulation and delayed vibrato',
  settings: {},
  framesPerRow: 5,
  instruments: [
      { name: 'PWM Lead', ad: 0x09, sr: 0xC9, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x14 },
      { name: 'Minor Arp', ad: 0x09, sr: 0x89, wave: 'minor', pulse: 'arpPwm' },
      { name: 'Pulse Bass', ad: 0x09, sr: 0xA9, wave: 'plain', pulse: 'bassPwm' },
      { name: 'Snare', ad: 0x08, sr: 0x00, wave: 'snare', pulse: 'square' },
      { name: 'Major Arp', ad: 0x09, sr: 0x89, wave: 'major', pulse: 'arpPwm' }
  ],
  tables: {
      wave: { plain: [[WAVE.PULSE, 0x00], 'stop'], minor: arp(0, 3, 7), major: arp(0, 4, 7), snare: DRUM_WAVES.snare },
      pulse: {
          leadPwm: [pw(0x300), pmod(0x60, 0x10), pmod(0x60, -0x10), ['jump', 1]],
          arpPwm: [pw(0x500), pmod(0x40, 0x08), pmod(0x40, -0x08), ['jump', 1]],
          bassPwm: [pw(0x280), pmod(0x20, 0x20), pmod(0x20, -0x20), ['jump', 1]],
          square: SQUARE
      },
      filter: {},
      speed: { vib: [vib(6, 4)] }
  },
  patterns,
  orders: [
      ['intro', 'rest', 'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'A1', 'A2', 'A3', 'A4', 'end'],
      [...CHORDS.map((c) => 'a' + c), 'aEnd'],
      [...CHORDS.map((c) => 'b' + c), 'bEnd']
  ],
  lift: [1, 2, 3, 5]
};
