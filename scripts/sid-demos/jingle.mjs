// SPDX-License-Identifier: MIT
// SID Studio demo "Bonus Round" (plan 5): a short jingle in C major, 8580, PAL, funk tempo 7/5
// (swing), 12 bars of 16 rows (about 23 s). Feature: tone portamento slides on the lead (command 3,
// repeated on every row of the slide because GoatTracker resets it on rows without a command) and
// funk tempo swing (command E) set from the speed table.
import { WAVE, rel, pw, pmod, vib, speed16, funk } from './lib.mjs';

const slide = (note, rows) => `${note}/3{slide}` + (rows > 1 ? ` ./3{slide}*${rows - 1}` : '');
const arp = (a, b, c) => [[WAVE.PULSE, rel(a)], [WAVE.PULSE, rel(b)], [WAVE.PULSE, rel(c)], ['jump', 0]];

const patterns = {
  l1: 'C-5:1/E{swing}@2 E-5@2 G-5@4 E-5@2 G-5@2 C-6@4',
  l2: `${slide('A-5', 6)} G-5@2 E-5@4 C-5@4`,
  l3: `F-5@4 A-5@4 ${slide('C-6', 6)} A-5@2`,
  l4: 'B-5@4 G-5@4 D-5@4 G-5@4',
  l5: 'E-5@2 G-5@2 C-6@4 B-5@2 C-6@2 E-6@4',
  l6: `${slide('C-6', 4)} A-5@4 E-5@4 A-5@4`,
  l7: `F-5@4 A-5@4 ${slide('D-6', 8)}`,
  l8: 'B-5@4 A-5@2 G-5@2 F-5@4 D-5@4',
  l9: 'E-5@4 G-5@4 C-6@8',
  l10: `A-5@4 C-6@4 ${slide('F-6', 8)}`,
  l11: 'D-6@4 B-5@4 G-5@4 B-5@4',
  l12: `G-5@2 ${slide('C-6', 10)} =@4`,
  cMaj: '.@2 C-4:2@2 .@2 C-4@2 .@2 C-4@2 .@2 C-4@2',
  cMin: '.@2 A-3:3@2 .@2 A-3@2 .@2 A-3@2 .@2 A-3@2',
  cEnd: '.@2 C-4:2@6 =@8',
  wMaj: 'C-2:4@4 E-2@4 G-2@4 A-2@4',
  wMin: 'A-1:4@4 C-2@4 E-2@4 G-2@4',
  wEnd: 'C-2:4@8 =@8'
};

// Bars: C Am F G | C Am Dm G | C F G C
export default {
  id: 'jingle',
  title: 'Bonus Round',
  style: 'Short jingle',
  feature: 'Tone portamento slides and funk tempo swing',
  settings: { model: 2 },
  framesPerRow: [7, 5],
  instruments: [
      { name: 'Slide Lead', ad: 0x08, sr: 0xB9, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x14 },
      { name: 'Major Arp', ad: 0x07, sr: 0x00, wave: 'major', pulse: 'arpPw' },
      { name: 'Minor Arp', ad: 0x07, sr: 0x00, wave: 'minor', pulse: 'arpPw' },
      { name: 'Walk Bass', ad: 0x09, sr: 0xA9, wave: 'plain', pulse: 'bassPw' }
  ],
  tables: {
      wave: { plain: [[WAVE.PULSE, 0x00], 'stop'], major: arp(0, 4, 7), minor: arp(0, 3, 7) },
      pulse: {
          leadPwm: [pw(0x400), pmod(0x40, 0x10), pmod(0x40, -0x10), ['jump', 1]],
          arpPw: [pw(0x600), 'stop'],
          bassPw: [pw(0x400), 'stop']
      },
      filter: {},
      speed: { slide: [speed16(0x0180)], vib: [vib(6, 4)], swing: [funk(7, 5)] }
  },
  patterns,
  orders: [
      ['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8', 'l9', 'l10', 'l11', 'l12'],
      ['cMaj', 'cMin', { t: -7 }, 'cMaj', { t: -5 }, 'cMaj', { t: 0 }, 'cMaj', 'cMin', { t: 5 }, 'cMin', { t: -5 }, 'cMaj',
          { t: 0 }, 'cMaj', { t: -7 }, 'cMaj', { t: -5 }, 'cMaj', { t: 0 }, 'cEnd'],
      ['wMaj', 'wMin', { t: 5 }, 'wMaj', { t: 7 }, 'wMaj', { t: 0 }, 'wMaj', 'wMin', { t: 5 }, 'wMin', { t: 7 }, 'wMaj',
          { t: 0 }, 'wMaj', { t: 5 }, 'wMaj', { t: 7 }, 'wMaj', { t: 0 }, 'wEnd']
  ],
  lift: [1, 2, 3, 4]
};
