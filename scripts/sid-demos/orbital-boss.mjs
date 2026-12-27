// SPDX-License-Identifier: MIT
// SID Studio demo "Orbital Boss": a sci-fi boss theme in E harmonic minor, 8580, PAL, tempo 5,
// 15 patterns of 32 rows (48.0 s). Feature: triangle ring modulation (0x15) on voice 2 modulated
// by voice 1's soaring PWM lead, driving metallic sci-fi harmonics alongside fast arpeggios and
// a galloping pulse bass multiplexed with SID kick and snare drums.
import { WAVE, rel, pw, pmod, vib, DRUM_WAVES, SQUARE } from './lib.mjs';

const arp = (a, b, c) => [[WAVE.PULSE, rel(a)], [WAVE.PULSE, rel(b)], [WAVE.PULSE, rel(c)], ['jump', 0]];
const ringArp = (a, b, c) => [[WAVE.TRI_RING, rel(a)], [WAVE.TRI_RING, rel(b)], [WAVE.TRI_RING, rel(c)], ['jump', 0]];
const gallop = (lo, hi, pass) => `C-5:4@2 ${lo}:3@1 ${hi}:3@1 C-5:5@2 ${lo}:3@2 C-5:4@2 ${hi}:3@1 ${lo}:3@1 C-5:5@2 ${pass}:3@2`;
const CHORD = {
  Em: { arp: 'E-4:2@4 E-4@4 E-4@4 E-4@4', ring: 'E-5:6@4 B-4@4 G-5@4 E-5@4', bass: gallop('E-2', 'E-3', 'D-3') },
  C: { arp: 'C-4:7@4 C-4@4 C-4@4 C-4@4', ring: 'C-5:6@4 G-4@4 E-5@4 C-5@4', bass: gallop('C-2', 'C-3', 'B-2') },
  Am: { arp: 'A-3:2@4 A-3@4 A-3@4 A-3@4', ring: 'A-4:6@4 E-5@4 C-5@4 A-4@4', bass: gallop('A-1', 'A-2', 'G-2') },
  B: { arp: 'B-3:7@4 B-3@4 B-3@4 B-3@4', ring: 'B-4:6@4 F#5@4 D#5@4 B-4@4', bass: gallop('B-1', 'B-2', 'D#2') },
  G: { arp: 'G-3:7@4 G-3@4 G-3@4 G-3@4', ring: 'G-4:6@4 D-5@4 B-4@4 G-4@4', bass: gallop('G-1', 'G-2', 'F#2') },
  D: { arp: 'D-4:7@4 D-4@4 D-4@4 D-4@4', ring: 'D-5:6@4 A-4@4 F#5@4 D-5@4', bass: gallop('D-2', 'D-3', 'C-3') }
};
const PAIRS = { EmC: ['Em', 'C'], AmB: ['Am', 'B'], GD: ['G', 'D'], EmB: ['Em', 'B'], CB: ['C', 'B'], BB: ['B', 'B'] };

const patterns = {
  intro: './F05 .@31',
  rest: '.@32',
  A1: 'E-5:1@4 G-5@2 F#5@2 E-5@4 B-4@4 | C-5@4 E-5@2 D-5@2 C-5@6 G-4@2',
  A2: 'A-4:1@4 C-5@4 E-5@4 C-5@4 | B-4@6 D#5@2 F#5@6 D#5@2',
  A3: 'E-5:1@2 G-5@2 B-5@4 A-5@2 G-5@2 F#5@4 | G-5@4 E-5@4 C-5@6 E-5@2',
  A4: 'A-5:1@4 G-5@2 F#5@2 E-5@4 C-5@4 | B-5@8 F#5@4 D#5@4',
  B1: 'G-5:1@6 F#5@2 G-5@4 B-5@4 | A-5@6 G-5@2 F#5@4 D-5@4',
  B2: 'E-5:1@6 G-5@2 B-5@4 G-5@4 | F#5@8 D#5@4 B-4@4',
  B3: 'C-5:1@4 E-5@4 G-5@4 C-6@4 | B-5@4 A-5@4 G-5@4 F#5@4',
  B4: 'E-5:1@4 G-5@4 B-5@4 E-6@4 | D#6@8 B-5@4 F#5@4',
  end: 'E-5:1@24 =@8'
};
for (const [name, [x, y]] of Object.entries(PAIRS)) {
  patterns['a' + name] = CHORD[x].arp + ' | ' + CHORD[y].arp;
  patterns['r' + name] = CHORD[x].ring + ' | ' + CHORD[y].ring;
  patterns['b' + name] = CHORD[x].bass + ' | ' + CHORD[y].bass;
}
patterns.aEnd = 'E-4:2@24 =@8';
patterns.bEnd = 'C-5:4@2 E-2:3@22 =@8';

export default {
  id: 'orbital-boss',
  title: 'Orbital Boss',
  style: 'Sci-fi boss theme',
  feature: 'Triangle ring modulation and harmonic minor boss riffs',
  settings: { model: 2 },
  framesPerRow: 5,
  instruments: [
      { name: 'Boss PWM Lead', ad: 0x09, sr: 0xC9, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x10 },
      { name: 'Minor Arp', ad: 0x09, sr: 0x89, wave: 'minor', pulse: 'arpPwm' },
      { name: 'Gallop Bass', ad: 0x09, sr: 0xA9, wave: 'plain', pulse: 'bassPwm' },
      { name: 'Kick', ad: 0x08, sr: 0x00, wave: 'kick', pulse: 'square' },
      { name: 'Snare', ad: 0x08, sr: 0x00, wave: 'snare', pulse: 'square' },
      { name: 'Ring Bell', ad: 0x08, sr: 0x79, wave: 'ring' },
      { name: 'Major Arp', ad: 0x09, sr: 0x89, wave: 'major', pulse: 'arpPwm' }
  ],
  tables: {
      wave: {
          plain: [[WAVE.PULSE, 0x00], 'stop'],
          minor: arp(0, 3, 7),
          major: arp(0, 4, 7),
          ring: ringArp(0, 7, 12),
          kick: DRUM_WAVES.kick,
          snare: DRUM_WAVES.snare
      },
      pulse: {
          leadPwm: [pw(0x280), pmod(0x50, 0x14), pmod(0x50, -0x14), ['jump', 1]],
          arpPwm: [pw(0x480), pmod(0x38, 0x0A), pmod(0x38, -0x0A), ['jump', 1]],
          bassPwm: [pw(0x240), pmod(0x24, 0x18), pmod(0x24, -0x18), ['jump', 1]],
          square: SQUARE
      },
      filter: {},
      speed: { vib: [vib(5, 4)] }
  },
  patterns,
  orders: [
      ['intro', 'rest', 'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'A1', 'A2', 'A3', 'A4', 'end'],
      ['aEmC', 'aAmB', 'aEmC', 'aAmB', 'rEmC', 'rAmB', 'rGD', 'rEmB', 'rCB', 'rBB', 'aEmC', 'rAmB', 'rEmC', 'aAmB', 'aEnd'],
      ['bEmC', 'bAmB', 'bEmC', 'bAmB', 'bEmC', 'bAmB', 'bGD', 'bEmB', 'bCB', 'bBB', 'bEmC', 'bAmB', 'bEmC', 'bAmB', 'bEnd']
  ],
  lift: [1, 2, 3, 6, 7]
};
