// SPDX-License-Identifier: MIT
// SID Studio demo "Cyber Loader": a funky C64 loader groove in G minor, 6581, PAL, funk tempo
// 6/4 swing, 28 bars of 16 rows (44.8 s). Feature: funk tempo swing (command E), resonant 6581
// filter-swept bassline (command A), tone portamento bends (command 3) and multiplexed drums.
import { WAVE, FILTER, rel, pw, pmod, filt, cut, fmod, vib, speed16, funk, DRUM_WAVES, SQUARE } from './lib.mjs';

const slide = (note, rows) => `${note}/3{slide}` + (rows > 1 ? ` ./3{slide}*${rows - 1}` : '');
const arp4 = (a, b, c, d) => [[WAVE.PULSE, rel(a)], [WAVE.PULSE, rel(b)], [WAVE.PULSE, rel(c)], [WAVE.PULSE, rel(d)], ['jump', 0]];
const bassLine = (lo, hi, fifth, head) => `C-5:3@2 ${lo}:1${head}@2 C-5:4@2 ${hi}:1@2 C-5:3@2 ${lo}:1@1 ${fifth}:1@1 C-5:4@2 ${hi}:1@2`;

const patterns = {
  intro: './E{swing} .@15',
  rest: '.@16',
  l1: 'G-4:2@3 A#4@3 D-5@2 C-5@2 A#4@2 G-4@4',
  l2: `F-4:2@2 G-4@2 ${slide('A#4', 4)} A-4@4 F-4@4`,
  l3: 'G-4:2@2 A#4@2 D-5@4 F-5@2 D-5@2 C-5@4',
  l4: `${slide('D-5', 6)} C-5@2 A-4@4 F#4@4`,
  l5: 'C-5:2@3 D#5@3 G-5@2 F-5@2 D#5@2 C-5@4',
  l6: `A#4:2@2 D-5@2 ${slide('G-5', 6)} F-5@2 D-5@4`,
  l7: 'D#5:2@4 C-5@4 A#4@4 G-4@4',
  l8: `${slide('A-4', 6)} F#4@2 D-4@4 A-4@4`,
  lEnd: 'G-4:2@12 =@4',
  sGm: '.@2 G-3:5@3 .@1 G-3@2 .@2 G-3@2 .@4',
  sEb: '.@2 D#3:6@3 .@1 D#3@2 .@2 D#3@2 .@4',
  sF: '.@2 F-3:6@3 .@1 F-3@2 .@2 F-3@2 .@4',
  sD7: '.@2 D-3:7@3 .@1 D-3@2 .@2 D-3@2 .@4',
  sCm: '.@2 C-3:5@3 .@1 C-3@2 .@2 C-3@2 .@4',
  sEnd: 'G-3:5@10 =@6',
  bGm: bassLine('G-1', 'G-2', 'D-2', '/A{funkLP}'),
  bEb: bassLine('D#1', 'D#2', 'A#1', ''),
  bF: bassLine('F-1', 'F-2', 'C-2', ''),
  bD: bassLine('D-1', 'D-2', 'A-1', ''),
  bCm: bassLine('C-2', 'C-3', 'G-2', '/A{funkBP}'),
  bEnd: 'C-5:3@2 G-1:1@10 =@4'
};

export default {
  id: 'cyber-loader',
  title: 'Cyber Loader',
  style: 'Funky loader groove',
  feature: 'Funk tempo swing, portamento bends and 6581 filter sweeps',
  settings: {},
  framesPerRow: [6, 4],
  instruments: [
      { name: 'Filter Bass', ad: 0x08, sr: 0xE9, wave: 'saw' },
      { name: 'Funk PWM Lead', ad: 0x08, sr: 0xD9, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x10 },
      { name: 'Kick', ad: 0x08, sr: 0x00, wave: 'kick', pulse: 'square' },
      { name: 'Snare', ad: 0x08, sr: 0x00, wave: 'snare', pulse: 'square' },
      { name: 'Min7 Stab', ad: 0x06, sr: 0x90, wave: 'min7', pulse: 'stabPw' },
      { name: 'Maj7 Stab', ad: 0x06, sr: 0x90, wave: 'maj7', pulse: 'stabPw' },
      { name: 'Dom7 Stab', ad: 0x06, sr: 0x90, wave: 'dom7', pulse: 'stabPw' }
  ],
  tables: {
      wave: {
          saw: [[WAVE.SAW, 0x00], 'stop'],
          plain: [[WAVE.PULSE, 0x00], 'stop'],
          min7: arp4(0, 3, 7, 10),
          maj7: arp4(0, 4, 7, 11),
          dom7: arp4(0, 4, 7, 10),
          kick: DRUM_WAVES.kick,
          snare: DRUM_WAVES.snare
      },
      pulse: {
          square: SQUARE,
          leadPwm: [pw(0x280), pmod(0x34, 0x1C), pmod(0x34, -0x1C), ['jump', 1]],
          stabPw: [pw(0x380), pmod(0x1E, 0x12), 'stop']
      },
      filter: {
          funkLP: [filt(FILTER.LP, 0xB, 4), cut(0x28), fmod(0x28, 3), fmod(0x28, -3), ['jump', 2]],
          funkBP: [filt(FILTER.BP, 0xD, 4), cut(0x38), fmod(0x20, 3), fmod(0x20, -3), ['jump', 2]]
      },
      speed: { slide: [speed16(0x0160)], vib: [vib(6, 4)], swing: [funk(6, 4)] }
  },
  patterns,
  orders: [
      ['intro', 'rest', 'rest', 'rest',
          'l1', 'l2', 'l3', 'l4', 'l1', 'l2', 'l3', 'l4',
          'l5', 'l6', 'l7', 'l8', 'l5', 'l6', 'l7', 'l8',
          'l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'lEnd'],
      ['sGm', 'sEb', 'sF', 'sD7',
          'sGm', 'sEb', 'sF', 'sD7', 'sGm', 'sEb', 'sF', 'sD7',
          'sCm', 'sGm', 'sEb', 'sD7', 'sCm', 'sGm', 'sEb', 'sD7',
          'sGm', 'sEb', 'sF', 'sD7', 'sCm', 'sGm', 'sEb', 'sEnd'],
      ['bGm', 'bEb', 'bF', 'bD',
          'bGm', 'bEb', 'bF', 'bD', 'bGm', 'bEb', 'bF', 'bD',
          'bCm', 'bGm', 'bEb', 'bD', 'bCm', 'bGm', 'bEb', 'bD',
          'bGm', 'bEb', 'bF', 'bD', 'bCm', 'bGm', 'bEb', 'bEnd']
  ],
  lift: [1, 2, 5, 6, 7]
};
