// SPDX-License-Identifier: MIT
// Shared tools of the Synth Studio Tracker demo modules (plan 6): the Worker-equivalent render,
// the BS.1770-4 loudness and true-peak meter, the pattern notation, the synthesized instrument
// kit, the ST-01..ST-10 drum picker and the song assembler. Everything is deterministic.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// The package is "type": "module", so the UMD files load as CommonJS function bodies.
function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(path.join(ROOT, file), 'utf8'))(mod, mod.exports);
  return mod.exports;
}
export const Abi = loadUmd('ui/js/desktop/apps/synth-studio-tracker-abi.js');
export const Model = loadUmd('ui/js/desktop/apps/synth-studio-tracker-model.js');

export const RATE = 44100;
export const MAX_SECONDS = 900;
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

let enginePromise = null;
export function openEngine() {
  if (!enginePromise) enginePromise = Abi.instantiate(fs.readFileSync(path.join(ROOT, 'ui/js/vendor/tracker/openmpt.wasm')));
  return enginePromise;
}

// ---- Worker-equivalent render (plan 0 contract d) -------------------------------------------
// 44100 Hz, LOOP=0, MAX_SECONDS, editor load, 4096-frame chunks until the song ends,
// PCM16 stereo WAV with clamp(round(x * 32767), -32768, 32767).
export function renderWav(eng, bytes, { flags = Abi.LOAD.EDITOR, maxSeconds = MAX_SECONDS, speed, bpm } = {}) {
  const h = eng.create(RATE);
  try {
      eng.setCtl(h, Abi.CTL.LOOP, 0);
      eng.setCtl(h, Abi.CTL.MAX_SECONDS, maxSeconds);
      eng.load(h, bytes, flags);
      eng.selectSubsong(h, 0); // same call order as the plan 2a worker renderRequest
      if (speed && bpm) eng.setInitialTempo(h, speed, bpm);
      eng.setPlaying(h, true);
      const parts = [];
      let frames = 0;
      for (;;) {
          const r = eng.render(h, Abi.MAX_FRAMES);
          if (r.frames > 0) {
              const pcm = new Int16Array(r.frames * 2);
              for (let i = 0; i < pcm.length; i++) {
                  const v = Math.round(r.data[i] * 32767);
                  pcm[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
              }
              parts.push(pcm);
              frames += r.frames;
          }
          if (r.frames < Abi.MAX_FRAMES) break;
      }
      return { wav: wavFile(parts, frames), frames };
  } finally {
      eng.destroy(h);
  }
}

function wavFile(parts, frames) {
  const data = frames * 4;
  const out = Buffer.alloc(44 + data);
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + data, 4);
  out.write('WAVE', 8, 'latin1');
  out.write('fmt ', 12, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(2, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * 4, 28);
  out.writeUInt16LE(4, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(data, 40);
  let o = 44;
  for (const p of parts) {
      Buffer.from(p.buffer, p.byteOffset, p.byteLength).copy(out, o);
      o += p.byteLength;
  }
  return out;
}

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

// ---- ITU-R BS.1770-4 integrated loudness ----------------------------------------------------
// K-weighting: the high shelf and the RLB high pass from their analog parameters, mapped with
// the bilinear transform for any rate (48 kHz gives the coefficients printed in BS.1770).
export function kWeightingFilters(fs) {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan(Math.PI * f0 / fs);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = {
      b0: (Vh + Vb * K / Q + K * K) / a0, b1: 2 * (K * K - Vh) / a0, b2: (Vh - Vb * K / Q + K * K) / a0,
      a1: 2 * (K * K - 1) / a0, a2: (1 - K / Q + K * K) / a0
  };
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan(Math.PI * f0 / fs);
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

// channels: Float64Array per channel (L, R; weight 1 each). 400 ms blocks with 75 % overlap,
// built from 100 ms steps; absolute gate -70 LUFS, relative gate -10 LU.
export function integratedLoudness(channels, fs) {
  const [shelf, highpass] = kWeightingFilters(fs);
  const step = Math.round(0.1 * fs);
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

// ---- true peak: 4x oversampling (BS.1770-4 Annex 2) ------------------------------------------
// 49-tap Hann-windowed sinc interpolator in polyphase form: y[4n+p] = sum_k h[p+4k] x[n-k].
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
// A channel line covers 64 rows. Tokens (whitespace separated):
//   .  .N         one or N empty rows
//   @id           sets the sample of the following notes (takes no row)
//   C-2 C#2 ...   a note C-1..B-3 of the current sample; '-' no note; '^' note cut (C00)
//   =x            drum x of spec.drums (its sample, its note, its optional Cxx volume)
//   suffixes      @id sample for this and the following notes; /EPP effect E with hex param PP
//                 on the first row; //EPP the effect on every row of the token; :N N rows
//   ( ... )xN     repeats the group N times
// A drum line 'D:<steps>' has 16, 32 or 64 characters, repeated to 64 rows; '.' and '-' are empty.
const NOTE_SEMI = { 'C-': 0, 'C#': 1, 'D-': 2, 'D#': 3, 'E-': 4, 'F-': 5, 'F#': 6, 'G-': 7, 'G#': 8, 'A-': 9, 'A#': 10, 'B-': 11 };
const CELL = /^(?:([A-G][-#][1-3])|(-)|(\^)|=([A-Za-z]))(?:@([a-z0-9]+))?(?:(\/\/?)([0-9A-F])([0-9A-F]{2}))?(?::(\d+))?$/;

export function noteIndex(name) {
  const semi = NOTE_SEMI[name.slice(0, 2)];
  const oct = Number(name[2]);
  if (semi === undefined || !(oct >= 1 && oct <= 3)) throw new Error('bad note ' + name);
  return (oct - 1) * 12 + semi + 1;
}

function expandGroups(tokens, where) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t === '(') {
          let depth = 1, j = i + 1;
          for (; j < tokens.length; j++) {
              if (tokens[j] === '(') depth++;
              else if (/^\)x\d+$/.test(tokens[j]) && --depth === 0) break;
          }
          if (j >= tokens.length) throw new Error(where + ': unclosed group');
          const inner = expandGroups(tokens.slice(i + 1, j), where);
          const n = Number(tokens[j].slice(2));
          for (let k = 0; k < n; k++) out.push(...inner);
          i = j;
      } else if (/^\)x\d+$/.test(t)) {
          throw new Error(where + ': stray ' + t);
      } else {
          out.push(t);
      }
  }
  return out;
}

function slotOf(id, ctx) {
  const k = ctx.slots.get(id);
  if (!k) throw new Error(ctx.where + ': unknown sample ' + id);
  return k.slot;
}

function drumCell(c, ctx) {
  const d = ctx.drums[c];
  if (!d) throw new Error(ctx.where + ': unknown drum ' + c);
  const hasVolume = d.volume !== undefined && d.volume !== null;
  return { note: d.note, sample: d.slot, effect: hasVolume ? 0xc : 0, param: hasVolume ? d.volume : 0 };
}

// Returns 64 cells ({note, sample, effect, param} or null).
export function parseLine(line, ctx) {
  const where = ctx.where;
  const text = String(line).trim();
  const cells = [];
  if (text.startsWith('D:')) {
      const chars = text.slice(2).replace(/\s+/g, '');
      if (![16, 32, 64].includes(chars.length)) throw new Error(where + ': a drum line needs 16, 32 or 64 steps, got ' + chars.length);
      for (let r = 0; r < 64; r++) {
          const c = chars[r % chars.length];
          cells.push(c === '.' || c === '-' ? null : drumCell(c, ctx));
      }
      return cells;
  }
  let sample = 0;
  for (const t of expandGroups(text.split(/\s+/).filter(Boolean), where)) {
      let m = /^\.(\d*)$/.exec(t);
      if (m) { for (let k = 0; k < (m[1] ? Number(m[1]) : 1); k++) cells.push(null); continue; }
      m = /^@([a-z0-9]+)$/.exec(t);
      if (m) { sample = slotOf(m[1], ctx); continue; }
      m = CELL.exec(t);
      if (!m) throw new Error(where + ': bad token ' + t);
      const len = m[9] ? Number(m[9]) : 1;
      if (!(len >= 1)) throw new Error(where + ': bad length in ' + t);
      let first;
      if (m[4]) {
          if (m[5]) throw new Error(where + ': a drum token takes no sample: ' + t);
          first = drumCell(m[4], ctx);
      } else {
          if (m[5]) sample = slotOf(m[5], ctx);
          if (m[1] && !sample) throw new Error(where + ': note without a sample: ' + t);
          first = { note: m[1] ? noteIndex(m[1]) : 0, sample: m[1] ? sample : 0, effect: 0, param: 0 };
          if (m[3]) { first.effect = 0xc; first.param = 0; }
      }
      const fx = m[6] ? { effect: parseInt(m[7], 16), param: parseInt(m[8], 16), every: m[6] === '//' } : null;
      if (fx) {
          if (first.effect) throw new Error(where + ': two effects in ' + t);
          first.effect = fx.effect;
          first.param = fx.param;
      }
      cells.push(first);
      for (let k = 1; k < len; k++) cells.push(fx && fx.every ? { note: 0, sample: 0, effect: fx.effect, param: fx.param } : null);
  }
  if (cells.length !== 64) throw new Error(where + ': ' + cells.length + ' rows, expected 64');
  return cells;
}

export function compilePattern(lines, channels, ctx) {
  if (lines.length !== channels) throw new Error(ctx.where + ': ' + lines.length + ' channel lines for ' + channels + ' channels');
  const words = new Uint32Array(64 * channels);
  lines.forEach((line, c) => {
      const cells = parseLine(line, { ...ctx, where: ctx.where + ' channel ' + (c + 1) });
      cells.forEach((cell, r) => { if (cell) words[r * channels + c] = Model.encodeCell(cell); });
  });
  return words;
}

// ---- synthesized instruments ----------------------------------------------------------------
// Generated at the ProTracker C-3 rate. 32-sample waves, pluck and bell sound C-3 as C5; 64-sample
// waves, the pad and the stab sound C-3 as C4. Percussion fallbacks play at C-3.
const C3_RATE = 16574;
function rng(seed) {
  let s = seed | 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; };
}
function toPcm(f, peak) {
  let m = 0;
  for (const v of f) m = Math.max(m, Math.abs(v));
  const n = f.length & ~1;
  const g = m > 0 ? peak / m : 0;
  const out = new Int8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.max(-128, Math.min(127, Math.round(f[i] * g)));
  return out;
}
function fadeEdges(f, attack, release) {
  for (let i = 0; i < attack && i < f.length; i++) f[i] *= i / attack;
  for (let i = 0; i < release && i < f.length; i++) f[f.length - 1 - i] *= i / release;
  return f;
}
function additive(len, cycles, harmonics) {
  const f = new Float64Array(len);
  for (const [k, a] of harmonics) for (let i = 0; i < len; i++) f[i] += a * Math.sin(2 * Math.PI * k * cycles * i / len);
  return f;
}
const sawHarmonics = (n) => Array.from({ length: n }, (_, i) => [i + 1, 1 / (i + 1)]);
const loop = (f) => ({ pcm: toPcm(f, 110), loopStart: 0, loopLength: f.length & ~1 });
const oneShot = (f, peak = 110) => ({ pcm: toPcm(f, peak), loopStart: 0, loopLength: 2 });
const wave32 = (fn) => Float64Array.from({ length: 32 }, (_, i) => fn(i));

function padWave() {
  const len = 8192, f = new Float64Array(len);
  for (const [cycles, gain] of [[128, 1], [129, 0.8], [127, 0.6]]) {
      for (let k = 1; k <= 8; k++) {
          const a = gain / k;
          for (let i = 0; i < len; i++) f[i] += a * Math.sin(2 * Math.PI * k * cycles * i / len);
      }
  }
  return f;
}
function decaying(len, period, partials) {
  const f = new Float64Array(len);
  for (const [ratio, a, d] of partials) {
      for (let i = 0; i < len; i++) f[i] += a * Math.exp(-d * i / C3_RATE) * Math.sin(2 * Math.PI * ratio * i / period);
  }
  return fadeEdges(f, 66, 512);
}
function stabWave() {
  const len = 4096, f = new Float64Array(len);
  for (const r of [1, Math.pow(2, 3 / 12), Math.pow(2, 7 / 12), 2]) {
      for (let k = 1; k <= 6; k++) {
          for (let i = 0; i < len; i++) f[i] += (1 / k) * Math.exp(-5 * i / C3_RATE) * Math.sin(2 * Math.PI * k * r * i / 64);
      }
  }
  return fadeEdges(f, 33, 256);
}
function sweep(len, base, depth, tau, decay) {
  const f = new Float64Array(len);
  let ph = 0;
  for (let i = 0; i < len; i++) {
      const t = i / C3_RATE;
      ph += 2 * Math.PI * (base + depth * Math.exp(-t / tau)) / C3_RATE;
      f[i] = Math.sin(ph) * Math.exp(-t / decay);
  }
  return fadeEdges(f, 0, 200);
}
function noiseHit(len, seed, decay) {
  const r = rng(seed), f = new Float64Array(len);
  let prev = 0;
  for (let i = 0; i < len; i++) {
      const n = r();
      f[i] = (n - prev) * 0.5 * Math.exp(-(i / C3_RATE) / decay);
      prev = n;
  }
  return fadeEdges(f, 0, 64);
}

export const SYNTHS = {
  square32: () => loop(wave32((i) => (i < 16 ? 1 : -1))),
  pulse25: () => loop(wave32((i) => (i < 8 ? 1 : -1))),
  pulse12: () => loop(wave32((i) => (i < 4 ? 1 : -1))),
  tri32: () => loop(wave32((i) => (i < 16 ? -1 + i / 8 : 3 - i / 8))),
  saw64: () => loop(additive(64, 1, sawHarmonics(12))),
  bass64: () => loop(additive(64, 1, [[1, 1], [2, 0.55], [3, 0.3], [4, 0.18], [5, 0.1], [6, 0.06]])),
  sine64: () => loop(additive(64, 1, [[1, 1]])),
  organ64: () => loop(additive(64, 1, [[1, 1], [2, 0.7], [3, 0.5], [4, 0.3], [6, 0.2], [8, 0.15]])),
  pad: () => loop(padWave()),
  pluck: () => oneShot(decaying(6144, 32, [[1, 1, 6], [2, 0.5, 9], [3, 0.33, 12], [4, 0.25, 15], [5, 0.2, 18], [6, 0.16, 21]])),
  bell: () => oneShot(decaying(8192, 32, [[1, 1, 4], [2, 0.35, 6], [2.76, 0.45, 7], [5.4, 0.25, 10], [8.93, 0.12, 14]])),
  stab: () => oneShot(stabWave()),
  kick: () => oneShot(sweep(4000, 45, 110, 0.03, 0.18), 120),
  tom: () => oneShot(sweep(5000, 90, 60, 0.05, 0.22), 120),
  snare: () => {
      const f = noiseHit(4000, 0x5eed1, 0.09);
      for (let i = 0; i < f.length; i++) f[i] += 0.3 * Math.sin(2 * Math.PI * 185 * i / C3_RATE) * Math.exp(-(i / C3_RATE) / 0.05);
      return oneShot(f, 120);
  },
  hat: () => oneShot(noiseHit(1200, 0x5eed2, 0.025), 120),
  ohat: () => oneShot(noiseHit(5000, 0x5eed3, 0.16), 120),
  clap: () => {
      const f = noiseHit(3000, 0x5eed4, 0.08);
      for (let i = 0; i < f.length; i++) { const t = i / C3_RATE; if (t < 0.03 && (t * 100) % 1 >= 0.5) f[i] *= 0.2; }
      return oneShot(f, 120);
  },
  crash: () => oneShot(noiseHit(16000, 0x5eed5, 0.6), 120)
};

export function synthSample(name) {
  const g = SYNTHS[name];
  if (!g) throw new Error('unknown synth sample ' + name);
  return g();
}

// ---- ST-01..ST-10 drum picker ---------------------------------------------------------------
// A role is matched against the original sample names in pack order: patterns first, then disks,
// then samples. One-shot samples within the size range only. 'kick#2' takes the second match.
// A role without any match uses its synthesized fallback.
export const ROLES = {
  kick: { patterns: [/^bass ?drum/i, /^(kick|bdrum|bd(?![a-z]))/i, /bass ?drum|kick/i], maxBytes: 24000, synth: 'kick' },
  snare: { patterns: [/^snare/i, /^(sd|sn)(?![a-z])/i, /snare/i], maxBytes: 24000, synth: 'snare' },
  hat: { patterns: [/^(hi[- ]?hat|hh(?![a-z]))/i, /hi[- ]?hat|closed ?hat/i], exclude: /open/i, maxBytes: 12000, synth: 'hat' },
  ohat: { patterns: [/open[- ]?(hi[- ]?)?hat/i, /^(oh|ohh)(?![a-z])/i], maxBytes: 30000, synth: 'ohat' },
  clap: { patterns: [/clap/i], maxBytes: 24000, synth: 'clap' },
  tom: { patterns: [/^tom/i, /(^|[^a-z])tom/i], maxBytes: 30000, synth: 'tom' },
  crash: { patterns: [/crash/i, /cymbal|ride/i], maxBytes: 60000, synth: 'crash' }
};

export function loadPack() {
  const dir = path.join(ROOT, 'ui/js/vendor/tracker/st');
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const bins = new Map();
  return {
      index,
      hash: sha256(JSON.stringify(index)),
      bin(file) {
          if (!bins.has(file)) bins.set(file, fs.readFileSync(path.join(dir, file)));
          return bins.get(file);
      }
  };
}

// The ProTracker note (1..36) whose PAL playback rate is nearest to the sample's own rate.
export function noteForRate(rate) {
  if (!(rate > 0)) return 25;
  let best = 25, err = Infinity;
  for (let n = 1; n <= 36; n++) {
      const e = Math.abs(Math.log((3546894.6 / Model.PERIODS[n - 1]) / rate));
      if (e < err) { err = e; best = n; }
  }
  return best;
}

export function pickRole(pack, key) {
  const [baseName, nthText] = String(key).split('#');
  const role = ROLES[baseName];
  if (!role) throw new Error('unknown ST role ' + key);
  const nth = Math.max(1, Number(nthText) || 1);
  const found = [];
  for (const re of role.patterns) {
      for (const d of pack.index.disks) {
          for (const s of d.samples) {
              const short = String(s.name).split(/[\\/:]/).pop();
              if (!re.test(short) || (role.exclude && role.exclude.test(short))) continue;
              if (s.length < 300 || s.length > role.maxBytes || s.loopLength > 2) continue;
              if (!found.some((f) => f.disk === d.id && f.name === s.name)) found.push({ disk: d.id, name: s.name, note: noteForRate(s.rate) });
          }
      }
  }
  if (!found.length) return { synth: role.synth };
  return found[Math.min(nth, found.length) - 1];
}

function stPcm(pack, pick) {
  const disk = pack.index.disks.find((d) => d.id === pick.disk);
  const s = disk && disk.samples.find((x) => x.name === pick.name);
  if (!s) throw new Error('ST sample ' + pick.disk + '/' + pick.name + ' is not in the pack: run node scripts/build-tracker-demos.mjs --pick');
  const b = pack.bin(disk.file).subarray(s.offset, s.offset + s.length);
  const f = new Float64Array(b.length);
  for (let i = 0; i < b.length; i++) f[i] = (b[i] << 24) >> 24;
  return toPcm(f, 120);
}

// ---- song assembly --------------------------------------------------------------------------
const latin1Name = (text) => String(text).replace(/[^\x20-\x7e]/g, '?').slice(0, 22);

// One entry per spec sample in slot order.
export function buildKit(spec, picks, pack) {
  return spec.samples.map((s, i) => {
      let made, name, note = 25;
      if (s.synth) {
          made = synthSample(s.synth);
          name = 'synth ' + s.synth;
      } else if (s.st) {
          const pick = picks.roles[s.st];
          if (!pick) throw new Error(spec.id + ': picks.json has no entry for ' + s.st + ': run --pick');
          if (pick.synth) {
              made = synthSample(pick.synth);
              name = 'synth ' + pick.synth;
          } else {
              made = { pcm: stPcm(pack, pick), loopStart: 0, loopLength: 2 };
              name = String(pick.name).split(/[\\/:]/).pop();
              note = pick.note;
          }
      } else {
          throw new Error(spec.id + ': sample ' + s.id + ' needs st or synth');
      }
      return { id: s.id, slot: i + 1, name: latin1Name(name), volume: s.volume, finetune: s.finetune || 0, note, ...made };
  });
}

function drumTable(spec, slots) {
  const drums = {};
  for (const [c, entry] of Object.entries(spec.drums || {})) {
      const k = slots.get(entry[0]);
      if (!k) throw new Error(spec.id + ': drum ' + c + ' names the unknown sample ' + entry[0]);
      drums[c] = { slot: k.slot, note: k.note, volume: entry[1] };
  }
  return drums;
}

// Static check of a spec without samples: notation, channel counts, orders, names.
export function checkSpec(spec) {
  if (![4, 6, 8].includes(spec.channels)) throw new Error(spec.id + ': channels must be 4, 6 or 8');
  if (!spec.title || spec.title.length > 20) throw new Error(spec.id + ': title must have 1..20 characters');
  if (spec.samples.length > 31) throw new Error(spec.id + ': at most 31 samples');
  const slots = new Map(spec.samples.map((s, i) => [s.id, { slot: i + 1, note: 25 }]));
  const drums = drumTable(spec, slots);
  spec.patterns.forEach((lines, p) => compilePattern(lines, spec.channels, { slots, drums, where: spec.id + ' pattern ' + p }));
  if (spec.order.length < 1 || spec.order.length > 128) throw new Error(spec.id + ': 1..128 orders');
  for (const p of spec.order) if (!(p >= 0 && p < spec.patterns.length)) throw new Error(spec.id + ': order names missing pattern ' + p);
  for (const id of spec.tame || []) if (!slots.has(id)) throw new Error(spec.id + ': tame names unknown sample ' + id);
  return true;
}

export function buildSong(spec, kit) {
  checkSpec(spec);
  const ch = spec.channels;
  const song = Model.emptySong({ channels: ch });
  song.name = spec.title;
  for (const k of kit) {
      song.samples[k.slot - 1] = { name: k.name, pcm: k.pcm, volume: k.volume, finetune: k.finetune, loopStart: k.loopStart, loopLength: k.loopLength };
  }
  const slots = new Map(kit.map((k) => [k.id, k]));
  const drums = drumTable(spec, slots);
  song.patterns = spec.patterns.map((lines, p) => compilePattern(lines, ch, { slots, drums, where: spec.id + ' pattern ' + p }));
  song.orders = new Uint8Array(128);
  spec.order.forEach((p, i) => { song.orders[i] = p; });
  song.length = spec.order.length;
  for (const c of Model.setInitialTempo(song, spec.speed, spec.bpm)) song.patterns[c.pattern][c.row * ch + c.channel] = c.word;
  Model.validate(song);
  return song;
}

// Gain inside the song: per sample dB = global + tame[id]. The volume is scaled first; a volume
// above 64 turns into a PCM boost of at most 2x (6 dB). Cxx values scale like their sample's
// volume, or by the global factor when no sample was triggered earlier in that channel.
export function applyLevels(base, spec, kit, global, tame) {
  const song = structuredClone(base);
  const factor = new Map();
  for (const k of kit) {
      const db = global + (tame[k.id] || 0);
      let vol = k.volume * Math.pow(10, db / 20);
      let boost = 1;
      if (vol > 64) { boost = vol / 64; vol = 64; }
      if (boost > 2) throw new Error(spec.id + ': ' + k.id + ' needs ' + (20 * Math.log10(boost)).toFixed(1) + ' dB above volume 64; raise the base volumes in the spec');
      const v = Math.max(1, Math.min(64, Math.round(vol)));
      const s = song.samples[k.slot - 1];
      s.volume = v;
      if (boost > 1) s.pcm = Int8Array.from(k.pcm, (x) => Math.max(-128, Math.min(127, Math.round(x * boost))));
      factor.set(k.slot, v / k.volume);
  }
  const globalFactor = Math.pow(10, global / 20);
  const ch = spec.channels;
  for (const words of song.patterns) {
      for (let c = 0; c < ch; c++) {
          let current = 0;
          for (let r = 0; r < 64; r++) {
              const i = r * ch + c;
              const w = words[i];
              const smp = ((w >>> 24) & 0xf0) | ((w >>> 12) & 0x0f);
              if (smp) current = smp;
              if (((w >>> 8) & 0x0f) !== 0x0c) continue;
              const f = current && factor.has(current) ? factor.get(current) : globalFactor;
              const param = Math.max(0, Math.min(64, Math.round((w & 0xff) * f)));
              words[i] = ((w & 0xffffff00) | param) >>> 0;
          }
      }
  }
  return song;
}
