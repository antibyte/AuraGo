// SPDX-License-Identifier: MIT
// SID Studio demo "Resonance Drive" (plan 5): a filter-sweep bass groove in A minor, 6581, PAL,
// tempo 6, 24 bars of 16 rows (46.08 s). Feature: filter table programs on the voice 3 saw bass,
// restarted per bar with command A: a resonant low-pass sweep, a band-pass wah and a slow opening
// low-pass for the outro. Voice 1 drums, voice 2 chord stabs and the lead.
import { WAVE, FILTER, rel, pw, pmod, filt, cut, fmod, vib, DRUM_WAVES, SQUARE } from './lib.mjs';

const RIFF = 'A-2@1 A-1@1 .@1 A-1@1 G-2@2 A-1@2 C-3@1 A-1@1 D-3@2 E-3@2';
const riff = (head) => `A-1:1${head}@2 ${RIFF}`;

const patterns = {
  dStart: 'C-5:2/F06@2 C-5:4@2 C-5:3@2 C-5:4@2 C-5:2@2 C-5:4@1 C-5:2@1 C-5:3@2 C-5:5@2',
  dGroove: 'C-5:2@2 C-5:4@2 C-5:3@2 C-5:4@2 C-5:2@2 C-5:4@1 C-5:2@1 C-5:3@2 C-5:5@2',
  dFill: 'C-5:2@2 C-5:4@2 C-5:3@2 C-5:4@2 C-5:2@2 C-5:3@1 C-5:3@1 C-5:3@1 C-5:3@1 C-5:3@2',
  dEnd: 'C-5:2@2 C-5:4@2 C-5:3@2 C-5:4@2 C-5:2@4 .@4',
  rest: '.@16',
  sMin: '.@2 A-3:6@3 A-3@3 .@2 A-3@2 .@4',
  sMaj: '.@2 A-3:7@3 A-3@3 .@2 A-3@2 .@4',
  sEnd: '.@2 A-3:6@6 =@8',
  m1: 'D-5:8@3 F-5@3 A-5@2 G-5@2 F-5@2 D-5@4',
  m2: 'E-5:8@6 C-5@2 A-4@8',
  m3: 'C-5:8@3 D-5@3 F-5@2 A-5@4 G-5@2 F-5@2',
  m4: 'G#5:8@6 E-5@2 B-4@4 =@4',
  m5: 'A-5:8@4 G-5@2 F-5@2 D-5@4 F-5@4',
  m6: 'E-5:8@3 G-5@3 A-5@2 C-6@8',
  m7: 'A-5:8@4 G-5@4 F-5@4 C-5@4',
  m8: 'B-4:8@6 G#4@2 E-4@4 =@4',
  bLP: riff('/A{sweepLP}'),
  bBP: riff('/A{wahBP}'),
  bOpen: riff('/A{openLP}'),
  bPlain: riff(''),
  bEnd: 'A-1:1@8 =@8'
};

const DRUM_SECTION = ['dGroove', 'dGroove', 'dGroove', 'dFill'];
const STABS = ['sMin', 'sMin', { t: -4 }, 'sMaj', { t: -2 }, 'sMaj', { t: 0 }];
const BASS_A = ['bLP', 'bLP', { t: -4 }, 'bLP', { t: -2 }, 'bLP', { t: 0 }];
const BASS_B = [{ t: 5 }, 'bBP', { t: 0 }, 'bBP', { t: -4 }, 'bBP', { t: -5 }, 'bBP', { t: 0 }];

export default {
  id: 'filter-groove',
  title: 'Resonance Drive',
  style: 'Filter-sweep bass groove',
  feature: 'Filter table sweeps (resonant low-pass, band-pass wah)',
  settings: {},
  framesPerRow: 6,
  instruments: [
      { name: 'Filter Bass', ad: 0x08, sr: 0xA9, wave: 'saw' },
      { name: 'Kick', ad: 0x08, sr: 0x00, wave: 'kick', pulse: 'square' },
      { name: 'Snare', ad: 0x08, sr: 0x00, wave: 'snare', pulse: 'square' },
      { name: 'Closed Hat', ad: 0x03, sr: 0x00, wave: 'hatClosed' },
      { name: 'Open Hat', ad: 0x07, sr: 0x00, wave: 'hatOpen' },
      { name: 'Min7 Stab', ad: 0x06, sr: 0x00, wave: 'min7', pulse: 'stabPw' },
      { name: 'Major Stab', ad: 0x06, sr: 0x00, wave: 'major', pulse: 'stabPw' },
      { name: 'Funk Lead', ad: 0x08, sr: 0xB9, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x10 }
  ],
  tables: {
      wave: {
          saw: [[WAVE.SAW, 0x00], 'stop'],
          plain: [[WAVE.PULSE, 0x00], 'stop'],
          min7: [[WAVE.PULSE, rel(0)], [WAVE.PULSE, rel(3)], [WAVE.PULSE, rel(7)], [WAVE.PULSE, rel(10)], ['jump', 0]],
          major: [[WAVE.PULSE, rel(0)], [WAVE.PULSE, rel(4)], [WAVE.PULSE, rel(7)], [WAVE.PULSE, rel(12)], ['jump', 0]],
          ...DRUM_WAVES
      },
      pulse: {
          square: SQUARE,
          stabPw: [pw(0x300), pmod(0x20, 0x10), 'stop'],
          leadPwm: [pw(0x200), pmod(0x30, 0x20), pmod(0x30, -0x20), ['jump', 1]]
      },
      filter: {
          sweepLP: [filt(FILTER.LP, 0xC, 4), cut(0x10), fmod(0x30, 2), fmod(0x30, -2), ['jump', 2]],
          wahBP: [filt(FILTER.BP, 0xF, 4), cut(0x20), fmod(0x18, 4), fmod(0x18, -4), ['jump', 2]],
          openLP: [filt(FILTER.LP, 0x8, 4), cut(0x30), fmod(0x7F, 1), 'stop']
      },
      speed: { vib: [vib(6, 4)] }
  },
  patterns,
  orders: [
      ['dStart', 'dGroove', 'dGroove', 'dFill', ...DRUM_SECTION, ...DRUM_SECTION, ...DRUM_SECTION, ...DRUM_SECTION,
          'dGroove', 'dGroove', 'dGroove', 'dEnd'],
      ['rest', 'rest', 'rest', 'rest', ...STABS, ...STABS, 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8',
          'sMin', 'sMin', 'sMin', 'sEnd'],
      ['bLP', 'bLP', 'bLP', 'bLP', ...BASS_A, ...BASS_A, ...BASS_B, ...BASS_B, 'bOpen', 'bPlain', 'bPlain', 'bEnd']
  ],
  lift: [1, 6, 7, 8]
};
