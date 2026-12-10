// SPDX-License-Identifier: MIT
// Shared tools of the SID Studio content scripts (plan 5). Part 1: UMD loaders, the real Worker
// file run in-process, fresh engine instances, and the export / song length / render calls.
// Part 2 (appended in Task 4): BS.1770-4 meter, pattern notation, table layout, song builder.
// Everything is deterministic: every request runs on a fresh engine instance, as in the Worker.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const APPS = 'ui/js/desktop/apps/';
export const VENDOR = 'ui/js/vendor/sid/';
export const RATE = 44100;

// The package is "type": "module", so the UMD files load as CommonJS function bodies.
export function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(path.join(ROOT, file), 'utf8'))(mod, mod.exports);
  return mod.exports;
}
export const Abi = loadUmd(APPS + 'synth-studio-sid-abi.js');
export const Model = loadUmd(APPS + 'synth-studio-sid-model.js');

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const asBuffer = (data) => (Buffer.isBuffer(data) ? data
  : data instanceof ArrayBuffer ? Buffer.from(data)
  : Buffer.from(data.buffer, data.byteOffset, data.byteLength));

// The real Worker file runs with a tiny `self` shim (as the Tracker tests do). Its init handler
// pulls the ABI in through importScripts, so renderRequest and friends see this Abi object.
let worker = null;
export function loadWorker() {
  if (worker) return worker;
  const posted = [];
  const shim = {
      SynthStudioSidAbi: Abi,
      importScripts: () => { shim.SynthStudioSidAbi = Abi; },
      postMessage: (msg) => { posted.push(msg); },
      close: () => {},
      addEventListener: () => {}
  };
  const src = fs.readFileSync(path.join(ROOT, APPS + 'synth-studio-sid-worker.js'), 'utf8');
  new Function('self', 'importScripts', 'SynthStudioSidAbi', src)(shim, shim.importScripts, Abi);
  const api = shim.SynthStudioSidWorker;
  if (!api || typeof api.renderRequest !== 'function' || typeof api.exportRequest !== 'function'
      || typeof api.songLengthRequest !== 'function') throw new Error('SynthStudioSidWorker is missing or incomplete');
  if (api.handlers && typeof api.handlers.init === 'function') {
      api.handlers.init({ type: 'init', abiUrl: 'synth-studio-sid-abi.js' });
      if (posted.some((m) => m && m.type === 'failed')) throw new Error('SID worker init failed');
  }
  worker = api;
  return worker;
}

const modules = new Map();
export function engineModule(name) {
  if (!modules.has(name)) {
      const file = path.join(ROOT, VENDOR + name + '.wasm');
      if (!fs.existsSync(file)) throw new Error('missing ' + VENDOR + name + '.wasm (run node scripts/build-sid-vendor.mjs)');
      modules.set(name, new WebAssembly.Module(fs.readFileSync(file)));
  }
  return modules.get(name);
}

// A fresh instance per request, compiled once per engine name (plan 0 contract d).
export function freshEngine(name) {
  const eng = Abi.instantiateSync(engineModule(name));
  if (eng.name !== name) throw new Error('engine ' + eng.name + ' is not ' + name);
  return eng;
}

export function loadRoms() {
  const read = (f) => new Uint8Array(fs.readFileSync(path.join(ROOT, VENDOR + 'roms/' + f)));
  return { kernal: read('kernal-901227-03.bin'), basic: read('basic-901226-01.bin') };
}

// .sng -> .sid through goatexport.wasm (licence decision L1: export runs only there).
export function exportSid(sng, settings) {
  const s = Model.normalizeSettings(settings || {});
  const out = loadWorker().exportRequest(freshEngine('goatexport'), {
      bytes: new Uint8Array(sng), format: 'sid', ctl: Abi.goatCtl(s),
      playerAddr: s.playerAddr, zeroPage: s.zeroPage, playerOptions: s.playerOptions
  });
  return new Uint8Array(out);
}

// Song length in ms on goat.wasm (900000 = capped).
export function songLength(sng, settings, subtune = 0) {
  const s = Model.normalizeSettings(settings || {});
  return loadWorker().songLengthRequest(freshEngine('goat'), { bytes: new Uint8Array(sng), subtune, ctl: Abi.goatCtl(s) });
}

// sidplay.wasm render with ctl:[] (header model and clock), PCM16 stereo 44100 WAV.
export function renderSid(sid, lengthMs, { subtune = 0, skipMs = 0, name = 'song.sid', roms = null } = {}) {
  const r = loadWorker().renderRequest(freshEngine('sidplay'), {
      engine: 'sidplay', bytes: new Uint8Array(sid), name, subtune, lengthMs, skipMs, ctl: []
  }, roms);
  return { wav: asBuffer(r.wav), frames: r.frames, info: r.info };
}

export function peakOfWav(wav) {
  let peak = 0;
  for (let o = 44; o + 1 < wav.length; o += 2) {
      const a = Math.abs(wav.readInt16LE(o));
      if (a > peak) peak = a;
  }
  return peak;
}

// ---- loudness and true peak ------------------------------------------------------------------
// Adapted copy of the meter in scripts/tracker-demos/lib.mjs (ITU-R BS.1770-4); Tracker scripts are
// never imported. wav: Buffer with a 44-byte header, PCM16 stereo at RATE.
export function pcmOfWav(wav) {
  const n = (wav.length - 44) >> 2;
  const left = new Float64Array(n);
  const right = new Float64Array(n);
  for (let i = 0; i < n; i++) {
      left[i] = wav.readInt16LE(44 + 4 * i) / 32768;
      right[i] = wav.readInt16LE(46 + 4 * i) / 32768;
  }
  return { left, right };
}

export function measureWav(wav) {
  const { left, right } = pcmOfWav(wav);
  return { lufs: integratedLoudness([left, right], RATE), truePeak: truePeakDb([left, right]) };
}

// K-weighting: the high shelf and the RLB high pass from their analog parameters (bilinear transform).
export function kWeightingFilters(rate) {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan(Math.PI * f0 / rate);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = {
      b0: (Vh + Vb * K / Q + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q + K * K) / a0,
      a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan(Math.PI * f0 / rate);
  a0 = 1 + K / Q + K * K;
  const highpass = { b0: 1, b1: -2, b2: 1, a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [shelf, highpass];
}

function biquad(x, f) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
      const v = f.b0 * x[i] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
      y[i] = v;
  }
  return y;
}

// 400 ms blocks with 75 % overlap from 100 ms steps; absolute gate -70 LUFS, relative gate -10 LU.
export function integratedLoudness(channels, rate) {
  const [shelf, highpass] = kWeightingFilters(rate);
  const step = Math.round(0.1 * rate);
  const steps = Math.floor(channels[0].length / step);
  const energy = new Float64Array(steps);
  for (const ch of channels) {
      const k = biquad(biquad(ch, shelf), highpass);
      for (let s = 0; s < steps; s++) {
          let sum = 0;
          for (let i = s * step; i < (s + 1) * step; i++) sum += k[i] * k[i];
          energy[s] += sum;
      }
  }
  const blockLength = 4 * step;
  const blocks = [];
  for (let j = 0; j + 4 <= steps; j++) blocks.push((energy[j] + energy[j + 1] + energy[j + 2] + energy[j + 3]) / blockLength);
  const loudness = (z) => -0.691 + 10 * Math.log10(z);
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const absolute = blocks.filter((z) => z > 0 && loudness(z) > -70);
  if (!absolute.length) return -Infinity;
  const relative = loudness(mean(absolute)) - 10;
  const kept = absolute.filter((z) => loudness(z) > relative);
  return loudness(mean(kept));
}

// True peak: 4x oversampling with a 49-tap Hann-windowed sinc in polyphase form (BS.1770-4 Annex 2).
const TP_TAPS = 49;
const TP_FACTOR = 4;
const TP_PHASES = (() => {
  const h = new Float64Array(TP_TAPS);
  for (let j = 0; j < TP_TAPS; j++) {
      const m = j - (TP_TAPS - 1) / 2;
      const x = Math.PI * m / TP_FACTOR;
      h[j] = (m === 0 ? 1 : Math.sin(x) / x) * 0.5 * (1 - Math.cos(2 * Math.PI * j / (TP_TAPS - 1)));
  }
  const phases = [];
  for (let p = 0; p < TP_FACTOR; p++) {
      const taps = [];
      for (let j = p; j < TP_TAPS; j += TP_FACTOR) taps.push(h[j]);
      phases.push(Float64Array.from(taps));
  }
  return phases;
})();

export function truePeakDb(channels) {
  let peak = 0;
  for (const x of channels) {
      for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > peak) peak = a; }
      for (let n = 0; n < x.length; n++) {
          for (const taps of TP_PHASES) {
              let s = 0;
              for (let k = 0; k < taps.length && k <= n; k++) s += taps[k] * x[n - k];
              const a = Math.abs(s);
              if (a > peak) peak = a;
          }
      }
  }
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity;
}

// ---- pattern notation -----------------------------------------------------------------------
// Tokens are separated by spaces or "|" bar marks: CELL[@rows][*count]
//   CELL = NOTE[:instr][/Cdd] | .[/Cdd] | =[/Cdd] | +[/Cdd]
//   NOTE C-0..G#7; "." empty row, "=" key off, "+" key on.
//   /Cdd: command C (hex 1-F) with two hex data digits; /C{name}: the 1-based position of a named
//   table program (commands 1-4 and E use the speed table, 8 wave, 9 pulse, A filter).
//   @rows: the cell plus rows-1 empty rows. *count repeats the whole token.
// GoatTracker resets commands 1-4 on every row without a command, so a slide that spans several
// rows repeats its command on each row ("./3{slide}").
const SEMITONE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const TOKEN = /^(?:([A-G][-#][0-7])|(\.)|(=)|(\+))(?::(\d{1,2}))?(?:\/([1-9A-F])(?:([0-9A-F]{2})|\{([A-Za-z]\w*)\}))?(?:@(\d{1,3}))?(?:\*(\d{1,3}))?$/;
const CMD_TABLE = { 1: 'speed', 2: 'speed', 3: 'speed', 4: 'speed', 8: 'wave', 9: 'pulse', 10: 'filter', 14: 'speed' };

function noteIndex(name) {
  const m = /^([A-G])([-#])([0-7])$/.exec(String(name));
  if (!m || (m[2] === '#' && (m[1] === 'E' || m[1] === 'B'))) throw new Error('bad note ' + name);
  return Number(m[3]) * 12 + SEMITONE[m[1]] + (m[2] === '#' ? 1 : 0);
}

export function noteByte(name) {
  const index = noteIndex(name);
  if (index > Model.NOTE.LAST - Model.NOTE.FIRST) throw new Error('note above G#7: ' + name);
  return Model.NOTE.FIRST + index;
}

// Wave table right side for an absolute note: 0x81 (C#0) .. 0xDF (B-7).
export function absNote(name) {
  const index = noteIndex(name);
  if (index < 1 || index > 95) throw new Error('absolute note out of range: ' + name);
  return 0x80 | index;
}

export function parsePattern(text, pointers = {}) {
  const rows = [];
  for (const token of String(text).split(/[\s|]+/).filter(Boolean)) {
      const m = TOKEN.exec(token);
      if (!m) throw new Error('bad token "' + token + '"');
      if (m[5] && !m[1]) throw new Error('instrument without a note in "' + token + '"');
      const note = m[1] ? noteByte(m[1]) : m[3] ? Model.NOTE.KEYOFF : m[4] ? Model.NOTE.KEYON : Model.NOTE.REST;
      const instr = m[5] ? Number(m[5]) : 0;
      if (instr > 63) throw new Error('instrument over 63 in "' + token + '"');
      const cmd = m[6] ? parseInt(m[6], 16) : 0;
      let data = 0;
      if (m[7]) data = parseInt(m[7], 16);
      else if (m[8]) {
          const table = CMD_TABLE[cmd];
          const pos = table && pointers[table] ? pointers[table][m[8]] : 0;
          if (!pos) throw new Error('no ' + (table || 'table') + ' program "' + m[8] + '" for "' + token + '"');
          data = pos;
      }
      const span = m[9] ? Number(m[9]) : 1;
      const count = m[10] ? Number(m[10]) : 1;
      if (span < 1 || count < 1) throw new Error('bad length in "' + token + '"');
      for (let c = 0; c < count; c++) {
          rows.push([note, instr, cmd, data]);
          for (let r = 1; r < span; r++) rows.push([Model.NOTE.REST, 0, 0, 0]);
      }
  }
  if (rows.length < 1 || rows.length > 128) throw new Error('pattern has ' + rows.length + ' rows (1..128)');
  const bytes = new Uint8Array(rows.length * 4);
  rows.forEach((r, i) => bytes.set(r, i * 4));
  return bytes;
}

// ---- table helpers --------------------------------------------------------------------------
export const WAVE = { TRI: 0x11, SAW: 0x21, PULSE: 0x41, NOISE: 0x81, SAW_SYNC: 0x23, TRI_RING: 0x15 };
export const FILTER = { LP: 0x10, BP: 0x20, HP: 0x40 };
export const KEEP = 0x80;
function inRange(v, lo, hi, what) {
  if (!(Number.isInteger(v) && v >= lo && v <= hi)) throw new Error(what + ' out of range: ' + v);
  return v;
}
export const rel = (semitones) => inRange(semitones, 0, 0x5f, 'relative note');
export const pw = (width) => [0x80 | ((inRange(width, 0, 0xfff, 'pulse width') >> 8) & 0x0f), width & 0xff];
export const pmod = (frames, speed) => [inRange(frames, 1, 0x7f, 'pulse time'), inRange(speed, -128, 127, 'pulse speed') & 0xff];
export const filt = (type, res, voices) => [0x80 | type, (inRange(res, 0, 15, 'resonance') << 4) | inRange(voices, 0, 7, 'filter voices')];
export const cut = (value) => [0x00, inRange(value, 0, 0xff, 'cutoff')];
export const fmod = (frames, speed) => [inRange(frames, 1, 0x7f, 'filter time'), inRange(speed, -128, 127, 'filter speed') & 0xff];
export const vib = (cmp, shift) => [0x80 | inRange(cmp, 0, 0x7f, 'vibrato compare'), inRange(shift, 0, 15, 'vibrato shift')];
export const speed16 = (v) => [(inRange(v, 0, 0x7fff, 'speed') >> 8) & 0xff, v & 0xff];
export const funk = (a, b) => [inRange(a, 3, 0x7f, 'funk tempo'), inRange(b, 3, 0x7f, 'funk tempo')];

// Shared drum wave programs (their pulse frames use the SQUARE pulse program).
export const DRUM_WAVES = {
  kick: [[WAVE.NOISE, absNote('C-7')], [WAVE.PULSE, absNote('A#3')], [WAVE.PULSE, absNote('F-3')], [WAVE.PULSE, absNote('C-3')],
      [WAVE.PULSE, absNote('A#2')], [WAVE.PULSE, absNote('F#2')], [WAVE.PULSE, absNote('D-2')], [WAVE.PULSE, absNote('A#1')], 'stop'],
  snare: [[WAVE.NOISE, absNote('C-7')], [WAVE.PULSE, absNote('D-4')], [WAVE.NOISE, absNote('A#6')], [WAVE.NOISE, absNote('G-6')],
      [WAVE.NOISE, absNote('E-6')], 'stop'],
  hatClosed: [[WAVE.NOISE, absNote('B-7')], 'stop'],
  hatOpen: [[WAVE.NOISE, absNote('A#7')], 'stop']
};
export const SQUARE = [pw(0x800), 'stop'];

// programs: {name: rows}; a row is [left, right], 'stop' (= FF 00) or ['jump', k] (k counted from
// the program start). Returns {left, right, pointers: {name: 1-based position}, used}.
export function layoutTable(programs, label = 'table') {
  const left = new Uint8Array(255);
  const right = new Uint8Array(255);
  const pointers = {};
  const isJump = (row) => Array.isArray(row) && row[0] === 'jump';
  let pos = 0;
  for (const [name, rows] of Object.entries(programs || {})) {
      if (!Array.isArray(rows) || !rows.length) throw new Error(label + ' program ' + name + ' is empty');
      const start = pos;
      pointers[name] = start + 1;
      if (rows[0] === 'stop' || isJump(rows[0])) throw new Error(label + ' program ' + name + ' starts with a jump');
      rows.forEach((row, k) => {
          if (pos >= 255) throw new Error(label + ' table is full');
          if (row === 'stop') {
              left[pos] = 0xff; right[pos] = 0;
          } else if (isJump(row)) {
              const target = row[1];
              if (!(Number.isInteger(target) && target >= 0 && target < rows.length) || rows[target] === 'stop' || isJump(rows[target])) {
                  throw new Error(label + ' program ' + name + ' row ' + k + ': bad jump target ' + target);
              }
              left[pos] = 0xff; right[pos] = start + target + 1;
          } else {
              const [l, r] = row;
              if (!(Number.isInteger(l) && Number.isInteger(r) && l >= 0 && l <= 0xfe && r >= 0 && r <= 0xff)) {
                  throw new Error(label + ' program ' + name + ' row ' + k + ': bad values ' + JSON.stringify(row));
              }
              left[pos] = l; right[pos] = r;
          }
          pos++;
      });
  }
  return { left, right, pointers, used: pos };
}

// ---- song builder ---------------------------------------------------------------------------
// spec = {id, title, style, feature, settings, framesPerRow (number or [a, b] funk tempo),
//   instruments: [{name, ad, sr, wave, pulse?, filter?, speed?, vibDelay?, gateTimer?, firstWave?}],
//   tables: {wave, pulse, filter, speed: {program: rows}}, patterns: {name: notation},
//   orders: [items x3] with pattern names and {t: semitones}, lift: [instrument slots]}
// Instruments take slots 1..N; patterns are numbered in key order; all three voices must have the
// same row total and end at transpose 0. The master volume (command D) goes on row 0 of the first
// pattern of voice 3, else voice 2, else voice 1, whichever has no command there.
// lift raises the sustain nibble of the spec.lift slots (louder sustain, same envelope peak).
export const AUTHOR = 'AuraGo SID Studio';
export const COPYRIGHT = '2026 AuraGo';
const TABLE_KEYS = ['wave', 'pulse', 'filter', 'speed'];

export function buildSong(spec, { volume = 15, lift = 0 } = {}) {
  const song = Model.emptySong();
  song.name = spec.title;
  song.author = AUTHOR;
  song.copyright = COPYRIGHT;
  const pointers = {};
  TABLE_KEYS.forEach((key, t) => {
      const laid = layoutTable((spec.tables && spec.tables[key]) || {}, spec.id + ' ' + key);
      song.tables[t].left.set(laid.left);
      song.tables[t].right.set(laid.right);
      pointers[key] = laid.pointers;
  });
  const ptr = (key, name, where) => {
      if (name === undefined || name === null) return 0;
      const pos = pointers[key][name];
      if (!pos) throw new Error(where + ': no ' + key + ' program "' + name + '"');
      return pos;
  };
  if (spec.instruments.length > 63) throw new Error(spec.id + ': more than 63 instruments');
  spec.instruments.forEach((ins, i) => {
      const slot = i + 1;
      const where = spec.id + ' instrument ' + slot + ' (' + ins.name + ')';
      let sr = ins.sr;
      if (lift > 0 && (spec.lift || []).includes(slot)) sr = (Math.min(15, (sr >> 4) + lift) << 4) | (sr & 0x0f);
      Object.assign(song.instruments[slot], {
          ad: ins.ad, sr, wave: ptr('wave', ins.wave, where), pulse: ptr('pulse', ins.pulse, where),
          filter: ptr('filter', ins.filter, where), speed: ptr('speed', ins.speed, where),
          vibDelay: ins.vibDelay || 0, gateTimer: ins.gateTimer === undefined ? 2 : ins.gateTimer,
          firstWave: ins.firstWave === undefined ? 0x09 : ins.firstWave, name: ins.name
      });
      if (!song.instruments[slot].wave) throw new Error(where + ': needs a wave program');
  });
  const names = Object.keys(spec.patterns);
  if (names.length > 208) throw new Error(spec.id + ': more than 208 patterns');
  const numbers = {};
  const rowsOf = {};
  names.forEach((name, n) => {
      let bytes;
      try { bytes = parsePattern(spec.patterns[name], pointers); } catch (err) { throw new Error(spec.id + ' pattern ' + name + ': ' + err.message); }
      song.patterns[n] = bytes;
      numbers[name] = n;
      rowsOf[name] = bytes.length / 4;
  });
  if (!Array.isArray(spec.orders) || spec.orders.length !== 3) throw new Error(spec.id + ': needs three order lists');
  const totals = spec.orders.map((items, voice) => {
      // The engine grammar (Model.validate) wants a pattern after every transpose, so a trailing
      // transpose (the reset to 0 before the loop) moves to the first pattern as a prefix.
      const entries = [];
      let total = 0;
      let transpose = 0;
      let pending = null;
      for (const item of items) {
          if (typeof item === 'string') {
              if (!(item in numbers)) throw new Error(spec.id + ' voice ' + (voice + 1) + ': no pattern "' + item + '"');
              entries.push({ t: pending, p: numbers[item] });
              pending = null;
              total += rowsOf[item];
          } else if (item && Number.isInteger(item.t) && item.t >= -16 && item.t <= 14) {
              pending = item.t;
              transpose = item.t;
          } else {
              throw new Error(spec.id + ' voice ' + (voice + 1) + ': bad order item ' + JSON.stringify(item));
          }
      }
      if (transpose !== 0) throw new Error(spec.id + ' voice ' + (voice + 1) + ': order list must end at transpose 0');
      if (pending !== null && entries.length && entries[0].t === null) entries[0].t = pending;
      const list = [];
      for (const e of entries) {
          if (e.t !== null) list.push(0xf0 + e.t);
          list.push(e.p);
      }
      song.subtunes[0][voice] = { list: Uint8Array.from(list), restart: 0 };
      return total;
  });
  if (totals[0] !== totals[1] || totals[1] !== totals[2]) throw new Error(spec.id + ': voice rows differ ' + totals.join('/'));
  setVolume(song, spec, volume);
  Model.validate(song);
  return { song, pointers, rows: totals[0], patterns: numbers };
}

function setVolume(song, spec, volume) {
  if (!(Number.isInteger(volume) && volume >= 1 && volume <= 15)) throw new Error(spec.id + ': bad volume ' + volume);
  for (const voice of [2, 1, 0]) {
      const first = Array.from(song.subtunes[0][voice].list).find((b) => b < 0xd0);
      const p = song.patterns[first];
      if (p[2] === 0) { p[2] = 0x0d; p[3] = volume; return; }
  }
  throw new Error(spec.id + ': no free command cell for the volume');
}

// All demos are PAL (50 frames per second).
export function nominalSeconds(spec, rows) {
  const f = Array.isArray(spec.framesPerRow) ? (spec.framesPerRow[0] + spec.framesPerRow[1]) / 2 : spec.framesPerRow;
  return rows * f / 50;
}
