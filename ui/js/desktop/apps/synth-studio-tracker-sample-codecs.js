// SPDX-License-Identifier: MIT
// Synth Studio Tracker: sample codecs and sample maths (plan 3). UMD, no DOM, Node-testable.
// WAV (8/16/24/32-bit PCM, 32/64-bit float, any rate, any channel count mixed to mono), IFF 8SVX
// (VHDR loop points and rate, odd chunk padding, truncated bodies, Fibonacci-delta), RAW signed 8-bit;
// WAV and 8SVX export; TPDF dither to signed 8-bit; windowed-sinc resampling; ProTracker limits;
// edit operations; pitch detection. Shared by synth-studio-tracker-samples.js (browser) and
// scripts/build-tracker-samples.mjs (Node), so imports and the shipped ST disks use one 8SVX parser.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerSampleCodecs = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function () {
  'use strict';

  const MAX_BYTES = 131070;   // ProTracker sample limit (65,535 words)
  const C3_RATE = 16574;      // ProTracker C-3: PAL clock 3,546,895 Hz / period 214
  const RAW_RATE = 8287;      // RAW files carry no rate; C-2 (period 428) is assumed
  const C_HZ = 261.6255653;   // a sample "tuned to C-3" sounds this C (or an octave of it) at C-3
  const FIB = [-34, -21, -13, -8, -5, -3, -2, -1, 0, 1, 2, 3, 5, 8, 13, 21];

  class SampleError extends Error {
      constructor(code, detail) {
          super(code + (detail ? ': ' + detail : ''));
          this.name = 'SampleError';
          this.code = code;
          this.detail = detail || '';
      }
  }

  function u8(data) {
      if (data instanceof Uint8Array) return data;
      if (data instanceof ArrayBuffer) return new Uint8Array(data);
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  const tag = (b, o) => (o + 4 <= b.length ? String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]) : '');
  const be32 = (b, o) => b[o] * 16777216 + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
  const be16 = (b, o) => (b[o] << 8) | b[o + 1];
  const le32 = (b, o) => b[o] + (b[o + 1] << 8) + (b[o + 2] << 16) + b[o + 3] * 16777216;
  const le16 = (b, o) => b[o] | (b[o + 1] << 8);
  function latin1(b) { let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
  function writeTag(out, o, id) { for (let i = 0; i < 4; i++) out[o + i] = id.charCodeAt(i); }
  function latinName(text) { return String(text == null ? '' : text).replace(/[^\x20-\x7e\xa0-\xff]/g, '?').slice(0, 22); }
  function latinBytes(text) { const s = latinName(text); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }

  function sniff(bytes) {
      const b = u8(bytes);
      if (tag(b, 0) === 'RIFF' && tag(b, 8) === 'WAVE') return 'wav';
      if (tag(b, 0) === 'FORM') return tag(b, 8) === '8SVX' ? '8svx' : 'iff';
      return 'raw';
  }

  // ---- loops and limits -----------------------------------------------------------------------

  // Even loop inside `len`; anything of 2 bytes or less is "no loop" (start 0, length 2, as ProTracker writes it).
  function fitLoop(start, length, len) {
      // Plain-number arithmetic: bitwise ops would wrap at 2^31 and turn a hostile value negative.
      let s = Math.max(0, Math.floor(start || 0));
      let l = Math.max(0, Math.floor(length || 0));
      if (s >= len) return { loopStart: 0, loopLength: 2 };
      if (s + l > len) l = len - s;
      s -= s % 2;
      l -= l % 2;
      return l > 2 ? { loopStart: s, loopLength: l } : { loopStart: 0, loopLength: 2 };
  }
  function fitSample(pcm, loopStart, loopLength) {
      const len = Math.min(pcm.length, MAX_BYTES) & ~1;
      const out = len === pcm.length ? pcm : pcm.slice(0, len);
      const loop = fitLoop(loopStart, loopLength, len);
      return { pcm: out, loopStart: loop.loopStart, loopLength: loop.loopLength, truncated: pcm.length > MAX_BYTES };
  }
  function cropLoop(start, length, a, b) {
      if (length <= 2) return fitLoop(0, 0, b - a);
      const s = Math.max(start, a), e = Math.min(start + length, b);
      return e - s > 2 ? fitLoop(s - a, e - s, b - a) : fitLoop(0, 0, b - a);
  }
  // Loop after replacing [a, b) with `insertLen` bytes.
  function spliceLoop(start, length, a, b, insertLen, newLen) {
      if (length <= 2) return fitLoop(0, 0, newLen);
      const end = start + length, delta = insertLen - (b - a);
      if (end <= a) return fitLoop(start, length, newLen);
      if (start >= b) return fitLoop(start + delta, length, newLen);
      if (start <= a && end >= b) return fitLoop(start, length + delta, newLen);
      return fitLoop(0, 0, newLen);
  }
  const scaleLoop = (s, r, n) => (s.loopLength > 2 ? fitLoop(Math.round(s.loopStart * r), Math.round(s.loopLength * r), n) : fitLoop(0, 0, n));

  // ---- WAV ------------------------------------------------------------------------------------

  function encodingName(format, bits) {
      const names = { 1: 'PCM', 2: 'MS ADPCM', 3: 'IEEE float', 6: 'A-law', 7: 'mu-law', 0x11: 'IMA ADPCM', 0x55: 'MP3' };
      return (names[format] || 'format 0x' + format.toString(16).padStart(4, '0')) + ', ' + bits + '-bit';
  }

  // opts.maxBytes/targetRate stop decoding once enough frames for MAX_BYTES at the target rate exist.
  function parseWav(bytes, opts) {
      const b = u8(bytes);
      if (tag(b, 0) !== 'RIFF' || tag(b, 8) !== 'WAVE') throw new SampleError('wav_format', 'no RIFF/WAVE header');
      let fmt = null, data = null;
      for (let o = 12; o + 8 <= b.length;) {
          const id = tag(b, o), start = o + 8;
          let size = le32(b, o + 4);
          if (size > b.length - start) size = b.length - start;   // streamed or truncated files
          if (id === 'fmt ') fmt = b.subarray(start, start + size);
          else if (id === 'data' && !data) data = b.subarray(start, start + size);
          o = start + size + (size & 1);
      }
      if (!fmt || fmt.length < 16) throw new SampleError('wav_format', 'no fmt chunk');
      if (!data) throw new SampleError('wav_format', 'no data chunk');
      let format = le16(fmt, 0);
      const channels = le16(fmt, 2), rate = le32(fmt, 4), bits = le16(fmt, 14);
      if (format === 0xfffe && fmt.length >= 26) format = le16(fmt, 24);
      const pcm = format === 1 && (bits === 8 || bits === 16 || bits === 24 || bits === 32);
      const float = format === 3 && (bits === 32 || bits === 64);
      if (!pcm && !float) throw new SampleError('wav_encoding', encodingName(format, bits));
      if (!channels || !rate) throw new SampleError('wav_format', 'zero channels or rate');
      const width = bits >> 3, step = width * channels;
      const total = Math.floor(data.length / step);
      const limit = opts && opts.maxBytes ? Math.ceil((opts.maxBytes + 2) * rate / (opts.targetRate || rate)) + 64 : total;
      const frames = Math.min(total, limit);
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      const read = (o) => {
          if (float) return bits === 32 ? dv.getFloat32(o, true) : dv.getFloat64(o, true);
          if (bits === 8) return (data[o] - 128) / 128;
          if (bits === 16) return dv.getInt16(o, true) / 32768;
          if (bits === 24) return (((data[o + 2] << 24) | (data[o + 1] << 16) | (data[o] << 8)) >> 8) / 8388608;
          return dv.getInt32(o, true) / 2147483648;
      };
      const out = new Float32Array(frames);
      for (let f = 0, o = 0; f < frames; f++, o += step) {
          let sum = 0;
          for (let c = 0; c < channels; c++) sum += read(o + c * width);
          const v = sum / channels;
          out[f] = Number.isFinite(v) ? v : 0;
      }
      return { rate, channels, bits, float, frames: total, samples: out };
  }

  function encodeWav(pcm, rate) {
      const n = pcm.length, out = new Uint8Array(44 + n + (n & 1)), dv = new DataView(out.buffer);
      writeTag(out, 0, 'RIFF'); dv.setUint32(4, 36 + n + (n & 1), true); writeTag(out, 8, 'WAVE');
      writeTag(out, 12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, rate, true); dv.setUint32(28, rate, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
      writeTag(out, 36, 'data'); dv.setUint32(40, n, true);
      for (let i = 0; i < n; i++) out[44 + i] = (pcm[i] + 128) & 255;
      return out;
  }

  // ---- IFF 8SVX -------------------------------------------------------------------------------

  function fibDecode(body) {
      if (body.length < 2) return new Int8Array(0);
      const out = new Int8Array((body.length - 2) * 2);
      let x = (body[1] << 24) >> 24;
      for (let i = 2, o = 0; i < body.length; i++) {
          x = ((x + FIB[body[i] >> 4]) << 24) >> 24; out[o++] = x;
          x = ((x + FIB[body[i] & 15]) << 24) >> 24; out[o++] = x;
      }
      return out;
  }

  // Robust for damaged copies: a wrong FORM size is ignored (chunks are scanned to the end of the
  // file), odd chunks skip their pad byte, a truncated BODY keeps the bytes that are there. The IFF
  // header is never turned into sound data.
  function parse8svx(bytes) {
      const b = u8(bytes);
      if (tag(b, 0) !== 'FORM' || tag(b, 8) !== '8SVX') throw new SampleError('iff_format', 'no FORM 8SVX header');
      let vhdr = null, name = '', body = null;
      for (let o = 12; o + 8 <= b.length;) {
          const id = tag(b, o);
          if (!/^[\x20-\x7e]{4}$/.test(id)) break;
          const size = be32(b, o + 4), start = o + 8, stop = Math.min(b.length, start + size);
          if (id === 'VHDR' && stop - start >= 20) vhdr = b.subarray(start, start + 20);
          else if (id === 'NAME') name = latin1(b.subarray(start, stop));
          else if (id === 'BODY' && !body) body = b.subarray(start, stop);
          o = start + size + (size & 1);
      }
      if (!vhdr) throw new SampleError('iff_format', 'no VHDR chunk');
      if (!body) throw new SampleError('iff_format', 'no BODY chunk');
      const oneShot = be32(vhdr, 0), repeat = be32(vhdr, 4), rate = be16(vhdr, 12), octaves = vhdr[14], comp = vhdr[15], vol = be32(vhdr, 16);
      let pcm;
      if (comp === 0) pcm = new Int8Array(body.buffer, body.byteOffset, body.byteLength).slice();
      else if (comp === 1) pcm = fibDecode(body);
      else throw new SampleError('iff_compression', String(comp));
      if (octaves > 1 && oneShot + repeat > 0 && oneShot + repeat < pcm.length) pcm = pcm.slice(0, oneShot + repeat);   // highest octave only
      return {
          pcm,
          loopStart: repeat > 0 ? oneShot : 0,
          loopLength: repeat > 0 ? repeat : 0,
          rate: rate || RAW_RATE,
          volume: vol > 0 && vol < 0x10000 ? Math.max(1, Math.round(vol / 1024)) : 64,   // Fixed 16.16, 0x10000 = full
          name: name.replace(/\0[\s\S]*$/, '').trim()
      };
  }

  function encode8svx(s) {
      const pcm = s.pcm, looped = s.loopLength > 2, nm = latinBytes(s.name || '');
      const vhdr = new Uint8Array(20), dv = new DataView(vhdr.buffer);
      dv.setUint32(0, looped ? s.loopStart : pcm.length);
      dv.setUint32(4, looped ? s.loopLength : 0);
      dv.setUint16(12, Math.max(1, Math.min(65535, Math.round(s.rate || C3_RATE))));
      vhdr[14] = 1;
      dv.setUint32(16, Math.round(Math.max(0, Math.min(64, s.volume === undefined ? 64 : s.volume)) * 1024));
      const chunks = [['VHDR', vhdr]];
      if (nm.length) chunks.push(['NAME', nm]);
      chunks.push(['BODY', new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)]);   // the full data; readers that honour VHDR loop it
      let size = 4;
      for (const [, d] of chunks) size += 8 + d.length + (d.length & 1);
      const out = new Uint8Array(8 + size), odv = new DataView(out.buffer);
      writeTag(out, 0, 'FORM'); odv.setUint32(4, size); writeTag(out, 8, '8SVX');
      let o = 12;
      for (const [id, d] of chunks) { writeTag(out, o, id); odv.setUint32(o + 4, d.length); out.set(d, o + 8); o += 8 + d.length + (d.length & 1); }
      return out;
  }

  // ---- conversion -------------------------------------------------------------------------------

  // Float [-1, 1] -> signed 8-bit with TPDF dither (deterministic xorshift). Exact zeros stay 0, so
  // silence and padding stay clean.
  function ditherTo8(samples, seed) {
      const out = new Int8Array(samples.length);
      let s = (seed === undefined ? 0x2545f491 : seed) | 0;
      const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
      for (let i = 0; i < samples.length; i++) {
          const x = samples[i];
          if (x === 0) continue;
          const v = Math.round(x * 128 + rnd() - rnd());
          out[i] = v > 127 ? 127 : v < -128 ? -128 : v;
      }
      return out;
  }

  function toFloat(pcm) { const f = new Float32Array(pcm.length); for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 128; return f; }

  // Blackman-windowed sinc, 16 zero crossings, cut-off below the lower Nyquist frequency.
  function resample(samples, from, to) {
      if (from === to || !samples.length) return Float32Array.from(samples);
      const ratio = to / from, n = Math.max(1, Math.round(samples.length * ratio)), out = new Float32Array(n);
      const cutoff = Math.min(1, ratio) * 0.95, width = Math.ceil(16 / cutoff);
      for (let i = 0; i < n; i++) {
          const centre = i / ratio;
          const lo = Math.max(0, Math.ceil(centre - width)), hi = Math.min(samples.length - 1, Math.floor(centre + width));
          let acc = 0, norm = 0;
          for (let j = lo; j <= hi; j++) {
              const t = j - centre, x = t * cutoff;
              const k = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * (0.42 + 0.5 * Math.cos(Math.PI * t / width) + 0.08 * Math.cos(2 * Math.PI * t / width));
              acc += samples[j] * k;
              norm += k;
          }
          out[i] = norm ? acc / norm : 0;
      }
      return out;
  }

  // Any import -> {kind, pcm (even, <= 131,070), loopStart, loopLength, rate, volume, name, resampledFrom, truncated}.
  // WAV is resampled to 16,574 Hz (C-3 plays it at the original pitch) when its rate differs by more
  // than 0.1 %. 8SVX and RAW keep their data unchanged.
  function importSample(bytes) {
      const b = u8(bytes), kind = sniff(b);
      if (kind === 'iff') throw new SampleError('iff_format', 'FORM ' + tag(b, 8));
      let pcm, loopStart = 0, loopLength = 0, rate = RAW_RATE, volume = 64, name = '', resampledFrom = 0, cut = false;
      if (kind === 'wav') {
          const w = parseWav(b, { maxBytes: MAX_BYTES, targetRate: C3_RATE });
          let f = w.samples;
          if (Math.abs(w.rate - C3_RATE) > C3_RATE * 0.001) { f = resample(f, w.rate, C3_RATE); resampledFrom = w.rate; }
          cut = w.frames > w.samples.length;
          pcm = ditherTo8(f);
          rate = C3_RATE;
      } else if (kind === '8svx') {
          const s = parse8svx(b);
          pcm = s.pcm; loopStart = s.loopStart; loopLength = s.loopLength; rate = s.rate; volume = s.volume; name = s.name;
      } else {
          pcm = new Int8Array(b.buffer, b.byteOffset, b.byteLength).slice();
      }
      if (!pcm.length) throw new SampleError('empty');
      const fit = fitSample(pcm, loopStart, loopLength);
      return { kind, pcm: fit.pcm, loopStart: fit.loopStart, loopLength: fit.loopLength, rate, volume, name, resampledFrom, truncated: cut || fit.truncated };
  }

  // ---- edit operations (pure; return new arrays) --------------------------------------------------

  function splice(pcm, a, b, insert) {
      const out = new Int8Array(pcm.length - (b - a) + insert.length);
      out.set(pcm.subarray(0, a)); out.set(insert, a); out.set(pcm.subarray(b), a + insert.length);
      return out;
  }
  function mapRegion(pcm, a, b, fn) {
      const out = pcm.slice();
      for (let i = a; i < b; i++) { const v = Math.round(fn(pcm[i], i)); out[i] = v > 127 ? 127 : v < -128 ? -128 : v; }
      return out;
  }
  const silence = (pcm, a, b) => mapRegion(pcm, a, b, () => 0);
  const gain = (pcm, a, b, factor) => mapRegion(pcm, a, b, (v) => v * factor);
  function reverse(pcm, a, b) { const out = pcm.slice(); out.subarray(a, b).reverse(); return out; }
  function normalize(pcm, a, b) { let peak = 0; for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(pcm[i])); return peak ? gain(pcm, a, b, 127 / peak) : pcm.slice(); }
  function fade(pcm, a, b, fadeIn) { const n = Math.max(1, b - a); return mapRegion(pcm, a, b, (v, i) => v * (fadeIn ? (i - a) / n : (b - 1 - i) / n)); }

  function halveRate(s) {
      const out = ditherTo8(resample(toFloat(s.pcm), 2, 1));
      const loop = scaleLoop(s, 0.5, out.length);
      return { pcm: out, loopStart: loop.loopStart, loopLength: loop.loopLength };
  }

  // Fundamental period in bytes (normalised autocorrelation over up to 4096 bytes, first peak within
  // 90 % of the best one, parabolic interpolation). 0 when no clear pitch exists.
  function detectPeriod(pcm, from, to) {
      const n = Math.min(4096, to - from);
      if (n < 64) return 0;
      const minLag = 8, maxLag = Math.min(2048, n >> 1), r = new Float32Array(maxLag + 2);
      let max = 0;
      for (let lag = minLag; lag <= maxLag; lag++) {
          let s = 0, e1 = 0, e2 = 0;
          for (let i = 0; i + lag < n; i++) { const x = pcm[from + i], y = pcm[from + i + lag]; s += x * y; e1 += x * x; e2 += y * y; }
          r[lag] = e1 && e2 ? s / Math.sqrt(e1 * e2) : 0;
          if (r[lag] > max) max = r[lag];
      }
      if (max < 0.5) return 0;
      for (let lag = minLag + 1; lag < maxLag; lag++) {
          if (r[lag] >= 0.9 * max && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) {
              const y0 = r[lag - 1], y1 = r[lag], y2 = r[lag + 1], d = y0 - 2 * y1 + y2;
              return lag + (d ? 0.5 * (y0 - y2) / d : 0);
          }
      }
      return 0;
  }

  // Resample so that the sample sounds the nearest C when played at ProTracker C-3 (16,574 Hz).
  function tuneToC3(s, from, to) {
      const period = detectPeriod(s.pcm, from, to);
      if (!period) return null;
      const f0 = C3_RATE / period;
      const target = C_HZ * Math.pow(2, Math.round(Math.log2(f0 / C_HZ)));
      const ratio = f0 / target;
      const out = Math.abs(ratio - 1) < 0.001 ? s.pcm.slice() : ditherTo8(resample(toFloat(s.pcm), target, f0));
      const loop = scaleLoop(s, ratio, out.length);
      return { pcm: out, loopStart: loop.loopStart, loopLength: loop.loopLength, period, ratio };
  }

  // Rendered instrument (float, 16,574 Hz) -> trimmed release tail, normalised, dithered 8-bit; null if silent.
  function finishRecording(samples) {
      let peak = 0;
      for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
      if (peak < 1e-4) return null;
      const floor = peak * 0.002;   // -54 dB, below one 8-bit step after normalising
      let end = samples.length;
      while (end > 0 && Math.abs(samples[end - 1]) < floor) end--;
      const n = Math.min(samples.length, end + 16, MAX_BYTES) & ~1;
      if (n < 2) return null;
      let keep = 0;
      for (let i = 0; i < n; i++) keep = Math.max(keep, Math.abs(samples[i]));
      const g = 0.99 / keep, out = new Float32Array(n), fadeLen = Math.min(n, 64);
      for (let i = 0; i < n; i++) out[i] = samples[i] * g;
      for (let i = 0; i < fadeLen; i++) out[n - 1 - i] *= i / fadeLen;   // 4 ms fade-out avoids a click at a cut inside the tail
      return ditherTo8(out);
  }

  return {
      MAX_BYTES, C3_RATE, RAW_RATE, SampleError, sniff, parseWav, encodeWav, parse8svx, encode8svx, importSample,
      ditherTo8, toFloat, resample, fitLoop, fitSample, cropLoop, spliceLoop, splice, silence, gain, reverse, normalize,
      fade, halveRate, detectPeriod, tuneToC3, finishRecording, latinName
  };
});
