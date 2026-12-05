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
