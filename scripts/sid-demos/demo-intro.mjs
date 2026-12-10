// SPDX-License-Identifier: MIT
// SID Studio demo "Raster Bars" (plan 5): a demoscene intro in E minor, 6581, PAL, tempo 6,
// 11 patterns of 32 rows (42.24 s). Feature: hard sync. Voice 2 plays the melody with saw + sync,
// swept +12..+24 semitones by its wave table, synced to voice 1 playing the same notes on pulse.
// Voice 3 multiplexes kick, snare and bass.
import { WAVE, KEEP, rel, pw, pmod, vib, DRUM_WAVES, SQUARE } from './lib.mjs';

const groove = (lo, hi) => `C-5:3@2 ${lo}:5@2 C-5:4@2 ${hi}:5@2 C-5:3@2 ${lo}:5@1 ${lo}:5@1 C-5:4@2 ${hi}:5@2`;
const half = (lo, hi) => `C-5:3@2 ${lo}:5@6 C-5:4@2 ${hi}:5@6`;
const ROOT = { Em: ['E-2', 'E-3'], C: ['C-2', 'C-3'], G: ['G-1', 'G-2'], D: ['D-2', 'D-3'] };

const MELODY = {
  A1: (i) => `E-4:${i}@2 G-4@2 B-4@4 A-4@2 G-4@2 E-4@4 | E-4@2 G-4@2 C-5@4 B-4@2 A-4@2 G-4@4`,
  A2: (i) => `D-5:${i}@4 B-4@2 G-4@2 A-4@4 B-4@4 | A-4@6 F#4@2 D-4@8`,
  A3: (i) => `E-5:${i}@4 D-5@2 B-4@2 G-4@4 B-4@4 | C-5@4 B-4@2 A-4@2 G-4@4 E-4@4`,
  A4: (i) => `D-5:${i}@2 E-5@2 D-5@2 B-4@2 G-4@4 A-4@4 | F#4@4 A-4@4 D-5@6 =@2`,
  B1: (i) => `G-4:${i}@8 E-4@8 | F#4@8 A-4@8`,
  B2: (i) => `B-4:${i}@12 A-4@4 | G-4@12 =@4`,
  end: (i) => `E-4:${i}@24 =@8`
};

const patterns = { intro: './F06 .@31', rest: '.@32' };
for (const [name, line] of Object.entries(MELODY)) {
  patterns['m' + name] = line(1);
  patterns['s' + name] = line(2);
}
patterns.gEmC = groove(...ROOT.Em) + ' | ' + groove(...ROOT.C);
patterns.gGD = groove(...ROOT.G) + ' | ' + groove(...ROOT.D);
patterns.hCD = half(...ROOT.C) + ' | ' + half(...ROOT.D);
patterns.hEmEm = half(...ROOT.Em) + ' | ' + half(...ROOT.Em);
patterns.gEnd = 'C-5:3@2 E-2:5@22 =@8';

const SONG = ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'A1', 'A2', 'end'];

export default {
  id: 'demo-intro',
  title: 'Raster Bars',
  style: 'Demoscene intro',
  feature: 'Hard sync lead and drum/bass multiplexing',
  settings: {},
  framesPerRow: 6,
  instruments: [
      { name: 'Sync Master', ad: 0x08, sr: 0xB9, wave: 'plain', pulse: 'masterPwm', speed: 'vib', vibDelay: 0x20 },
      { name: 'Sync Slave', ad: 0x08, sr: 0xB9, wave: 'syncSweep' },
      { name: 'Kick', ad: 0x08, sr: 0x00, wave: 'kick', pulse: 'square' },
      { name: 'Snare', ad: 0x08, sr: 0x00, wave: 'snare', pulse: 'square' },
      { name: 'Pulse Bass', ad: 0x09, sr: 0xA9, wave: 'plain', pulse: 'bassPwm' }
  ],
  tables: {
      wave: {
          plain: [[WAVE.PULSE, 0x00], 'stop'],
          syncSweep: [
              [WAVE.SAW_SYNC, rel(12)], [WAVE.SAW_SYNC, rel(15)], [WAVE.SAW_SYNC, rel(18)], [WAVE.SAW_SYNC, rel(21)], [WAVE.SAW_SYNC, rel(24)],
              [WAVE.SAW_SYNC, rel(19)], [0x03, KEEP], [WAVE.SAW_SYNC, rel(23)], [0x03, KEEP], ['jump', 5]
          ],
          kick: DRUM_WAVES.kick,
          snare: DRUM_WAVES.snare
      },
      pulse: {
          masterPwm: [pw(0x600), pmod(0x60, 0x08), pmod(0x60, -0x08), ['jump', 1]],
          bassPwm: [pw(0x400), pmod(0x40, 0x0C), pmod(0x40, -0x0C), ['jump', 1]],
          square: SQUARE
      },
      filter: {},
      speed: { vib: [vib(6, 4)] }
  },
  patterns,
  orders: [
      ['intro', 'rest', ...SONG.map((n) => 'm' + n)],
      ['rest', 'rest', ...SONG.map((n) => 's' + n)],
      ['gEmC', 'gGD', 'gEmC', 'gGD', 'gEmC', 'gGD', 'hCD', 'hEmEm', 'gEmC', 'gGD', 'gEnd']
  ],
  lift: [1, 2, 5]
};
