# Synth Studio Tracker — Plan 3: Samples

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the sample editor and the sample browser to the Tracker's bottom drawer. This covers WAV, IFF 8SVX and RAW import, WAV and 8SVX export, "record instrument as sample", and the shipped ST-01..ST-10 sample pack, which a build-time LHA/8SVX converter produces.

**Architecture:**
- A UMD codec module (`synth-studio-tracker-sample-codecs.js`) holds every byte-level and DSP routine. It is shared by the browser UI and by `scripts/build-tracker-samples.mjs`, so the same 8SVX parser handles imports and the shipped disks.
- The build script decodes the pinned Aminet LHA archives in pure JS (CRC-16 checked per member) and writes `st/st-NN.bin` plus `st/index.json`.
- `SynthStudioTrackerSamples.create(viewCtx)` registers the drawer tab `samples-editor` and creates `SynthStudioTrackerSampleBrowser`, which registers `samples-browser`. Every edit goes through `viewCtx.apply` with the plan 0 ops `sample` and `sampleProps`.

**Tech Stack:** Vanilla JS (UMD and IIFE modules), Canvas 2D, Web Audio (`AudioBufferSourceNode`, `OfflineAudioContext` via `SynthStudioAudio.renderWav`), Node ≥ 22 (`fetch`, `node:crypto`, `node:vm`), PowerShell 7.

---

**Shared contracts:** This plan implements the plan 3 parts of the plan 0 contracts:
- contract g: `SynthStudioTrackerSamples.create(viewCtx) → {dispose()}`, drawer tabs `samples-editor` and `samples-browser`;
- contract i: `st/index.json` and `st/st-NN.bin`;
- contract h: `tk_smp_*` keys, CSS section, `ss-tk-*` classes.

It uses only these contract names: ViewContext (`tr`, `esc`, `signal`, `notice`, `readonly()`, `blocked()`, `root`, `host`, `files`, `ensureLive`, `live()`, `editor()`, `apply(op)`, `selection`, `drawer.addTab`, `on`), the ops `sample` and `sampleProps`, LiveEngine `noteOn`/`noteOff`/`output`, host `ASSETS.st` and `versioned`, Files `pickOpen`/`upload`/`pickSave`/`write`/`onDrop`, and the Song shape of contract e.

**Impact analysis:** Two kinds of existing function change:
- `SynthStudioAudio.renderWav` (Task 4) gets an optional `sampleRate` render option.
- `main()` in `scripts/test-synth-studio-tracker.mjs` gets `await p3…();` lines (Tasks 1, 2, 4, 8).

Each of those tasks runs `impact` first. `detect-changes` runs before every commit.

**Shell:** PowerShell 7. Run every command from the worktree root. Start each command with `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker;` when your shell does not keep the directory.

## File structure

| Path | Action | Responsibility |
|---|---|---|
| `ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js` | Create | UMD `SynthStudioTrackerSampleCodecs`: WAV/8SVX/RAW parse, WAV/8SVX write, TPDF dither, resampling, ProTracker limits, edit maths, pitch detection, recording finish |
| `ui/js/desktop/apps/synth-studio-tracker-samples.js` | Create | `SynthStudioTrackerSamples`: sample editor tab (canvas, loop markers, ops, import/export, record instrument), creates the browser |
| `ui/js/desktop/apps/synth-studio-tracker-sample-browser.js` | Create | `SynthStudioTrackerSampleBrowser`: sample browser tab over the ST pack (lazy fetch, preview, Use, drag onto a slot) |
| `scripts/build-tracker-samples.mjs` | Create | Download (pinned), LHA decode (-lh0-, -lh4-..-lh7-, levels 0-2, CRC-16), member conversion, `--pin`, `--check` |
| `tools/tracker-samples/sources.json` | Create | Archive URLs, sizes and SHA-256 (filled by `--pin`) |
| `ui/js/vendor/tracker/st/index.json`, `st-01.bin` … `st-10.bin` | Create (generated) | Sample pack (contract i) |
| `ui/js/desktop/apps/synth-studio-audio.js` | Modify lines 1044 and 1049 | Optional offline render rate for `renderWav` |
| `scripts/test-synth-studio-tracker.mjs` | Modify (above `async function main() {` and in `main()`) | `p3Codecs`, `p3Lha`, `p3RenderRate`, `p3SamplesWiring` |
| `scripts/build-ui-bundles.js` | Modify (tracker bundle parts, before the panel entry) | Add codecs, browser and samples files |
| `ui/js/desktop/bundles/synth-studio-tracker.bundle.js` | Regenerate | `npm run build:ui` |
| `ui/css/desktop-app-synth-studio-tracker.css` | Modify (append) | `/* ---- plan 3: samples ---- */` |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify | `synthStudio.tk_smp_*` |
| `licences/THIRD_PARTY_NOTICES.md` | Modify (above `## Browser Linux (unkernel)`) | ST sample disks notice |

### Task 1: Sample codecs module

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js`
- Modify: `scripts/test-synth-studio-tracker.mjs` (section above `async function main() {`, one call in `main()`)

- [ ] **Step 1: Impact check for the test `main()`**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`
Expected: either many unrelated `main` symbols or `UNKNOWN`. Confirm the target with `Select-String -Path scripts\test-synth-studio-tracker.mjs -Pattern '^main\(\)|^async function main'`. Expected: the definition, plus the single call `main().catch(...)` at the end of the file. The only change is inserted `await` lines, so the risk is LOW.

- [ ] **Step 2: Write the failing test**

Insert directly above the line `async function main() {` in `scripts/test-synth-studio-tracker.mjs`:

```js
// ---- plan 3: samples ------------------------------------------------------------------------
function p3Be32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }

// FORM 8SVX from [[id, bytes]]; odd chunks get their pad byte.
function p3Iff(chunks) {
  const parts = [];
  for (const [id, data] of chunks) parts.push(Buffer.from(id, 'latin1'), Buffer.from(p3Be32(data.length)), Buffer.from(data), Buffer.alloc(data.length & 1));
  const body = Buffer.concat(parts);
  return new Uint8Array(Buffer.concat([Buffer.from('FORM', 'latin1'), Buffer.from(p3Be32(body.length + 4)), Buffer.from('8SVX', 'latin1'), body]));
}

function p3Vhdr(oneShot, repeat, rate, octaves, compression, volume) {
  return Uint8Array.from([...p3Be32(oneShot), ...p3Be32(repeat), 0, 0, 0, 0, (rate >> 8) & 255, rate & 255, octaves, compression, ...p3Be32(volume)]);
}

// Stereo WAV, 4 bytes per frame; frames = [[left, right], ...] as int16.
function p3Wav16(rate, frames, format = 1, bits = 16) {
  const n = frames.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0, 'latin1'); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8, 'latin1');
  buf.write('fmt ', 12, 'latin1'); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(format, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(bits, 34);
  buf.write('data', 36, 'latin1'); buf.writeUInt32LE(n * 4, 40);
  frames.forEach(([l, r], i) => { buf.writeInt16LE(l, 44 + i * 4); buf.writeInt16LE(r, 46 + i * 4); });
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
}

async function p3Codecs() {
  const C = loadUmd('ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js');
  const body = Int8Array.from({ length: 100 }, (_, i) => (i % 50) - 25);
  const iff = p3Iff([['NAME', Buffer.from('bass1', 'latin1')], ['VHDR', p3Vhdr(40, 60, 8363, 1, 0, 0x10000)], ['BODY', new Uint8Array(body.buffer)]]);
  const s = C.parse8svx(iff);
  assert.deepEqual([s.name, s.rate, s.volume, s.loopStart, s.loopLength], ['bass1', 8363, 64, 40, 60]);
  assert.deepEqual(Array.from(s.pcm), Array.from(body));
  // A copy whose BODY was cut short keeps what is there; the loop beyond the data is dropped.
  const cut = C.importSample(iff.subarray(0, iff.length - 69));
  assert.deepEqual([cut.kind, cut.pcm.length, cut.loopStart, cut.loopLength], ['8svx', 30, 0, 2]);
  assert.deepEqual(Array.from(cut.pcm), Array.from(body.subarray(0, 30)));
  // Fibonacci-delta BODY, export round trip, other IFF types, RAW
  const fib = C.parse8svx(p3Iff([['VHDR', p3Vhdr(2, 0, 8363, 1, 1, 0x10000)], ['BODY', Uint8Array.of(0, 10, 0x9a)]]));
  assert.deepEqual(Array.from(fib.pcm), [11, 13]);
  const back = C.parse8svx(C.encode8svx({ pcm: body, loopStart: 40, loopLength: 60, rate: 8363, volume: 32, name: 'bass1' }));
  assert.deepEqual([back.name, back.rate, back.volume, back.loopStart, back.loopLength, back.pcm.length], ['bass1', 8363, 32, 40, 60, 100]);
  assert.throws(() => C.importSample(Uint8Array.of(70, 79, 82, 77, 0, 0, 0, 4, 73, 76, 66, 77)), (e) => e.code === 'iff_format');
  const raw = C.importSample(Uint8Array.of(1, 255, 127, 128, 5));
  assert.deepEqual([raw.kind, ...raw.pcm], ['raw', 1, -1, 127, -128]);
  // WAV: 16-bit stereo at 16,574 Hz -> mono signed 8-bit with TPDF dither (exact silence stays 0)
  const w = C.importSample(p3Wav16(16574, [[16384, -16384], [16384, 16384], [-16384, -16384], [32767, 32767]]));
  assert.deepEqual([w.kind, w.rate, w.resampledFrom, w.pcm.length, w.pcm[0], w.pcm[3]], ['wav', 16574, 0, 4, 0, 127]);
  assert.ok(w.pcm instanceof Int8Array && Math.abs(w.pcm[1] - 64) <= 1 && Math.abs(w.pcm[2] + 64) <= 1, String(Array.from(w.pcm)));
  // 44.1 kHz is resampled to 16,574 Hz (C-3) and made even
  const sine = Array.from({ length: 4410 }, (_, i) => { const v = Math.round(Math.sin(2 * Math.PI * 441 * i / 44100) * 29000); return [v, v]; });
  const rs = C.importSample(p3Wav16(44100, sine));
  assert.deepEqual([rs.resampledFrom, rs.rate, rs.pcm.length], [44100, 16574, 1656]);
  assert.ok(Math.max(...rs.pcm) >= 100, 'the resampled sine keeps its level');
  assert.throws(() => C.importSample(p3Wav16(22050, [[0, 0]], 2, 4)), (e) => e.code === 'wav_encoding' && e.detail.includes('ADPCM'));
  // Tune to C-3: a 70-byte period (236.8 Hz at C-3) becomes 16574 / 261.63 = 63.35 bytes
  const tone = Int8Array.from({ length: 4000 }, (_, i) => Math.round(Math.sin(2 * Math.PI * i / 70) * 100));
  assert.ok(Math.abs(C.detectPeriod(tone, 0, tone.length) - 70) < 0.3);
  const tuned = C.tuneToC3({ pcm: tone, loopStart: 0, loopLength: 2 }, 0, tone.length);
  assert.ok(Math.abs(C.detectPeriod(tuned.pcm, 0, tuned.pcm.length) - 16574 / 261.6255653) < 0.5);
}
```

Then insert this line directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p3Codecs();
```

- [ ] **Step 3: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js'`.

- [ ] **Step 4: Write the codecs module**

Create `ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js`:

```js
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
      const s = Math.max(0, Math.floor(start || 0)) & ~1;
      let l = Math.max(0, Math.floor(length || 0)) & ~1;
      if (s >= len) return { loopStart: 0, loopLength: 2 };
      if (s + l > len) l = (len - s) & ~1;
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
```

- [ ] **Step 5: Run the test and watch it pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false. Re-run if either is true.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): add sample codecs for WAV, IFF 8SVX and RAW" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 2: LHA decoder and the sample pack script

**Files:**
- Create: `scripts/build-tracker-samples.mjs`
- Modify: `scripts/test-synth-studio-tracker.mjs` (section above `async function main() {`, one call in `main()`)

The decoder is proven in two places:
- The Node test decodes a hand-assembled -lh5- stream. Its 85 bits are, in order:
- block size 4;
- T tree: n=5, lengths 0,0,1, then the special `01` (one zero), then 1, which gives symbol 2 = `0` and symbol 4 = `1`;
- C tree: n=263, `0`+77 (97 zeros), `1 1 1` (length 2 for `a`, `b`, `c`), `0`+142 (162 zeros), `1` (length 2 for code 262);
- P tree: n=0, single value 2;
- data: `00 01 10 11`, then extra bit `0`. That is the literals `a`, `b`, `c` and a match of length 9 at distance 3.

The result is `00 04 28 05 30 71 37 91 d0 21 b0`, which decodes to `abcabcabcabc`.
- `--pin`, the build and `--check` decode the real archives, and every member's CRC-16 must match. That is the end-to-end proof.

- [ ] **Step 1: Impact check for the test `main()`**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`
Expected: as in Task 1 Step 1 (`UNKNOWN` or unrelated symbols). The only caller is the file's own last line. The risk is LOW.

- [ ] **Step 2: Write the failing test**

Insert directly above the line `async function main() {` (below `p3Codecs`):

```js
// LHA level-0 header + data (the crc is passed in, so a test can break it on purpose).
function p3Lha0(name, method, packed, original, crc) {
  const nm = Buffer.from(name, 'latin1');
  const h = Buffer.alloc(24 + nm.length);
  h.write(method, 2, 'latin1');
  h.writeUInt32LE(packed.length, 7);
  h.writeUInt32LE(original.length, 11);
  h[19] = 0x20; h[20] = 0; h[21] = nm.length;
  nm.copy(h, 22);
  h.writeUInt16LE(crc, 22 + nm.length);
  h[0] = h.length - 2;
  let sum = 0;
  for (let i = 2; i < h.length; i++) sum = (sum + h[i]) & 255;
  h[1] = sum;
  return Buffer.concat([h, packed]);
}

async function p3Lha() {
  const S = await import('./build-tracker-samples.mjs');
  assert.equal(S.crc16(Buffer.from('123456789', 'latin1')), 0xbb3d);
  // Hand-assembled -lh5- stream: T tree {2:'0', 4:'1'}, C tree a/b/c/262 at 2 bits, P tree single symbol 2;
  // codes a, b, c, then a match of length 9 at distance 3.
  const packed = Buffer.from('0004280530713791d021b0', 'hex');
  const text = Buffer.from('abcabcabcabc', 'latin1');
  assert.equal(Buffer.from(S.decodeLzh(packed, '-lh5-', text.length)).toString('latin1'), 'abcabcabcabc');
  const four = Buffer.from([1, 2, 3, 4]);
  const arc = Buffer.concat([p3Lha0('ST-01\\bass1', '-lh5-', packed, text, S.crc16(text)), p3Lha0('ST-01\\raw', '-lh0-', four, four, S.crc16(four)), Buffer.from([0])]);
  const members = S.readLha(arc);
  assert.deepEqual(members.map((m) => [m.path, m.dir, Buffer.from(m.data).toString('hex')]), [['ST-01/bass1', false, text.toString('hex')], ['ST-01/raw', false, '01020304']]);
  assert.throws(() => S.readLha(Buffer.concat([p3Lha0('x', '-lh5-', packed, text, S.crc16(text) ^ 1), Buffer.from([0])])), /CRC mismatch/);
  // Member conversion: folders and icons are skipped, IFF keeps its loop and rate, headerless files are RAW.
  const iff = p3Iff([['VHDR', p3Vhdr(4, 4, 8363, 1, 0, 0x10000)], ['BODY', Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8)]]);
  const conv = S.convertMembers([
      { path: 'ST-01/', dir: true, data: new Uint8Array(0) },
      { path: 'ST-01/disk.info', dir: false, data: Uint8Array.of(0xe3, 0x10, 0, 1) },
      { path: 'ST-01/Snare', dir: false, data: Uint8Array.of(9, 250, 3) },
      { path: 'ST-01/bass1', dir: false, data: iff }
  ]);
  assert.deepEqual(conv.map((s) => [s.name, s.pcm.length, s.loopStart, s.loopLength, s.rate]), [['bass1', 8, 4, 4, 8363], ['Snare', 3, 0, 2, 8287]]);
}
```

Then insert directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p3Lha();
```

- [ ] **Step 3: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `Error [ERR_MODULE_NOT_FOUND]: Cannot find module '…\scripts\build-tracker-samples.mjs'`.

- [ ] **Step 4: Write the build script**

Create `scripts/build-tracker-samples.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Tracker sample pack (plan 3): the ST-01..ST-10 sample disks from Aminet mods/inst
// become ui/js/vendor/tracker/st/st-NN.bin (concatenated signed 8-bit PCM) and st/index.json
// (plan 0 contract i). The network is used at build time only, for the archives pinned in
// tools/tracker-samples/sources.json. LHA (-lh0-, -lh4- .. -lh7-, header levels 0-2, CRC-16) is
// decoded here; IFF 8SVX and RAW are read by ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js.
//
// Modes:
//   (none)    download the pinned archives (cached), convert, write st-NN.bin and index.json
//   --check   verify the committed pack against index.json, then re-derive it from the pinned archives
//             (cache, or a fresh download) and require byte-identical files. Every LHA member's CRC-16
//             is checked on decode, so this is also the end-to-end proof of the LHA decoder.
//   --pin     download every archive, prove it decodes with good CRCs, record bytes and SHA-256 in
//             tools/tracker-samples/sources.json
// Env: AURAGO_TRACKER_CACHE (default ~/.cache/aurago-tracker-wasm); archives are kept in <cache>/st/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCES_FILE = path.join(ROOT, 'tools', 'tracker-samples', 'sources.json');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'tracker', 'st');
const CODECS_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-tracker-sample-codecs.js');
const CACHE = path.join(process.env.AURAGO_TRACKER_CACHE || path.join(os.homedir(), '.cache', 'aurago-tracker-wasm'), 'st');
const MAX_PACK_BYTES = 16 * 1024 * 1024;
const MIN_SAMPLES_PER_DISK = 5;
const SKIP_NAME = /\.(info|readme|txt|doc|diz|guide|nfo)$/i;

function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
  return mod.exports;
}
const Codecs = loadUmd(CODECS_FILE);
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 16777216;
const latin1 = (b, from, to) => { let s = ''; for (let i = from; i < to; i++) s += String.fromCharCode(b[i]); return s; };

// ---- CRC-16 (ARC: polynomial 0xA001 reflected, initial value 0), as LHA stores it ----------------

const CRC_TABLE = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xa001 : c >>> 1; t[i] = c; }
  return t;
})();
export function crc16(bytes) {
  let c = 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return c;
}

// ---- LZH (-lh4- .. -lh7-): static Huffman blocks with an LZ77 window ---------------------------

const METHODS = { '-lh4-': [12, 14, 4], '-lh5-': [13, 14, 4], '-lh6-': [15, 16, 5], '-lh7-': [16, 17, 5] };   // dicbit, np, pbit
const NC = 510, NT = 19, TBIT = 5, CBIT = 9;

class BitReader {
  constructor(buf) { this.buf = buf; this.pos = 0; this.bit = 0; }
  one() {
      const byte = this.pos < this.buf.length ? this.buf[this.pos] : 0;   // LHA reads zeros past the end
      const b = (byte >> (7 - this.bit)) & 1;
      if (++this.bit === 8) { this.bit = 0; this.pos++; }
      return b;
  }
  bits(n) { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | this.one(); return v; }
}

// Canonical codes: by length, then by symbol, MSB first (the order of LHA's make_table).
function huffman(lengths) {
  const count = new Uint16Array(17), offs = new Uint16Array(18);
  for (let s = 0; s < lengths.length; s++) count[lengths[s]]++;
  count[0] = 0;
  for (let i = 1; i <= 16; i++) offs[i + 1] = offs[i] + count[i];
  const symbols = new Uint16Array(offs[17]), next = offs.slice();
  for (let s = 0; s < lengths.length; s++) if (lengths[s]) symbols[next[lengths[s]]++] = s;
  return { count, symbols };
}
function decodeSym(br, tree) {
  if (tree.single !== undefined) return tree.single;
  let code = 0, first = 0, index = 0;
  for (let len = 1; len <= 16; len++) {
      code |= br.one();
      const n = tree.count[len];
      if (code - first < n) return tree.symbols[index + code - first];
      index += n; first += n; first <<= 1; code <<= 1;
  }
  throw new Error('bad Huffman code');
}
function readPtLen(br, nn, nbit, special) {
  const n = br.bits(nbit);
  if (n === 0) return { single: br.bits(nbit) };
  if (n > nn) throw new Error('bad LZH table size');
  const len = new Uint8Array(nn);
  let i = 0;
  while (i < n) {
      let c = br.bits(3);
      if (c === 7) while (br.one()) c++;
      if (c > 16) throw new Error('bad LZH code length');
      len[i++] = c;
      if (i === special) { let z = br.bits(2); while (z-- > 0 && i < nn) len[i++] = 0; }
  }
  return huffman(len);
}
function readCLen(br, t) {
  const n = br.bits(CBIT);
  if (n === 0) return { single: br.bits(CBIT) };
  if (n > NC) throw new Error('bad LZH table size');
  const len = new Uint8Array(NC);
  let i = 0;
  while (i < n) {
      const c = decodeSym(br, t);
      if (c <= 2) {
          let z = c === 0 ? 1 : c === 1 ? br.bits(4) + 3 : br.bits(CBIT) + 20;
          while (z-- > 0 && i < NC) len[i++] = 0;
      } else len[i++] = c - 2;
  }
  return huffman(len);
}

export function decodeLzh(packed, method, size) {
  const m = METHODS[method];
  if (!m) throw new Error('unsupported LHA method ' + method);
  const np = m[1], pbit = m[2], br = new BitReader(packed), out = new Uint8Array(size);
  let pos = 0, block = 0, t = null, c = null, p = null;
  while (pos < size) {
      if (block === 0) {
          block = br.bits(16) || 65536;
          t = readPtLen(br, NT, TBIT, 3);
          c = readCLen(br, t);
          p = readPtLen(br, np, pbit, -1);
      }
      block--;
      const sym = decodeSym(br, c);
      if (sym < 256) { out[pos++] = sym; continue; }
      const len = sym - 253;   // THRESHOLD 3
      let d = decodeSym(br, p);
      if (d !== 0) d = (1 << (d - 1)) + br.bits(d - 1);
      const from = pos - d - 1;
      for (let k = 0; k < len && pos < size; k++, pos++) out[pos] = from + k >= 0 ? out[from + k] : 0x20;   // LHA pre-fills its window with spaces
  }
  return out;
}

// ---- LHA archive (header levels 0, 1, 2) --------------------------------------------------------

export function readLha(buf) {
  const b = buf, members = [];
  let off = 0;
  while (off < b.length && b[off] !== 0) {
      if (off + 24 > b.length) throw new Error('truncated LHA header at ' + off);
      const method = latin1(b, off + 2, off + 7);
      if (!/^-l[hz][0-9a-z]-$/.test(method)) throw new Error('not an LHA header at ' + off);
      const level = b[off + 20], size = u32(b, off + 11);
      let packed = u32(b, off + 7), name = '', dir = '', crc = 0, dataStart = 0;
      const ext = (p, next) => {
          if (p + next > b.length || next < 3) throw new Error('truncated LHA extended header at ' + p);
          const type = b[p], text = latin1(b, p + 1, p + next - 2);
          if (type === 1) name = text;
          else if (type === 2) { dir = text.replace(/\xff/g, '/'); if (dir && !dir.endsWith('/')) dir += '/'; }
      };
      if (level === 0 || level === 1) {
          const hsize = b[off] + 2;
          let sum = 0;
          for (let i = off + 2; i < off + hsize; i++) sum = (sum + b[i]) & 255;
          if (sum !== b[off + 1]) throw new Error('LHA header checksum mismatch at ' + off);
          const nlen = b[off + 21];
          name = latin1(b, off + 22, off + 22 + nlen);
          crc = u16(b, off + 22 + nlen);
          let p = off + hsize;
          if (level === 1) {
              for (let next = u16(b, p - 2); next > 0; next = u16(b, p - 2)) { ext(p, next); packed -= next; p += next; }
          }
          dataStart = p;
      } else if (level === 2) {
          if (off + 26 > b.length) throw new Error('truncated LHA header at ' + off);
          const hsize = u16(b, off);
          crc = u16(b, off + 21);
          let p = off + 26;
          for (let next = u16(b, off + 24); next > 0; next = u16(b, p - 2)) { ext(p, next); p += next; }
          dataStart = off + hsize;
      } else throw new Error('unsupported LHA header level ' + level + ' at ' + off);
      const full = (dir + name).replace(/\\/g, '/');
      if (packed < 0 || dataStart + packed > b.length) throw new Error('truncated LHA member ' + full);
      const raw = b.subarray(dataStart, dataStart + packed);
      if (method === '-lhd-') members.push({ path: full, method, dir: true, data: new Uint8Array(0) });
      else {
          let data;
          try { data = method === '-lh0-' ? Uint8Array.from(raw) : decodeLzh(raw, method, size); }
          catch (err) { throw new Error(full + ': ' + err.message); }
          if (data.length !== size) throw new Error(full + ': size mismatch');
          if (crc16(data) !== crc) throw new Error('CRC mismatch in ' + full + ' (' + method + ')');
          members.push({ path: full, method, dir: false, data });
      }
      off = dataStart + packed;
  }
  return members;
}

// ---- members -> samples ---------------------------------------------------------------------------

const isIcon = (d) => d.length >= 2 && d[0] === 0xe3 && d[1] === 0x10;
function isText(d) {
  if (d.length > 65536) return false;
  let printable = 0, newline = false;
  for (let i = 0; i < d.length; i++) { const c = d[i]; if (c === 10 || c === 13) newline = true; if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) printable++; }
  return newline && printable >= d.length * 0.95;
}
const byName = (a, b) => { const x = a.name.toLowerCase(), y = b.name.toLowerCase(); return x < y ? -1 : x > y ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0; };

// IFF 8SVX is parsed (VHDR loop and rate, the header never becomes sound); files without an IFF
// header are RAW signed 8-bit. Icons, texts, folders and other IFF types are skipped.
export function convertMembers(members, skipped = []) {
  const files = members.filter((m) => !m.dir && m.data.length > 0 && !SKIP_NAME.test(m.path) && !isIcon(m.data) && !isText(m.data));
  const first = files.length ? files[0].path.split('/')[0] : '';
  const strip = files.length && files.every((f) => f.path.includes('/') && f.path.split('/')[0] === first) ? first.length + 1 : 0;
  const out = [];
  for (const f of files) {
      const kind = Codecs.sniff(f.data);
      if (kind === 'iff' || kind === 'wav') { skipped.push(f.path + ': ' + kind); continue; }
      let s;
      try {
          s = kind === '8svx' ? Codecs.parse8svx(f.data)
              : { pcm: new Int8Array(f.data.buffer, f.data.byteOffset, f.data.byteLength).slice(), loopStart: 0, loopLength: 0, rate: Codecs.RAW_RATE };
      } catch (err) { skipped.push(f.path + ': ' + err.message); continue; }
      if (!s.pcm.length) { skipped.push(f.path + ': empty'); continue; }
      const loop = Codecs.fitLoop(s.loopStart, s.loopLength, s.pcm.length);
      out.push({ name: f.path.slice(strip), pcm: s.pcm, loopStart: loop.loopStart, loopLength: loop.loopLength, rate: s.rate, kind });
  }
  return out.sort(byName);
}

// ---- pack -------------------------------------------------------------------------------------------

async function fetchVerified(url, expected, dest) {
  if (fs.existsSync(dest)) {
      const have = fs.readFileSync(dest);
      if (sha256(have) === expected) return have;
  }
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error('download failed ' + res.status + ': ' + url);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== expected) throw new Error('SHA-256 mismatch for ' + url + ': got ' + got + ', want ' + expected);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest + '.part', buf);
  fs.renameSync(dest + '.part', dest);
  return buf;
}

function indexText(index) {
  const disk = (d) => '    {"id": ' + JSON.stringify(d.id) + ', "file": ' + JSON.stringify(d.file) + ', "bytes": ' + d.bytes
      + ', "sha256": ' + JSON.stringify(d.sha256) + ', "samples": [\n' + d.samples.map((s) => '      ' + JSON.stringify(s)).join(',\n') + '\n    ]}';
  return '{\n  "schema": 1,\n  "source": ' + JSON.stringify(index.source) + ',\n  "disks": [\n' + index.disks.map(disk).join(',\n') + '\n  ]\n}\n';
}

async function derive(sources) {
  const disks = [], files = new Map();
  let total = 0;
  for (const d of sources.disks) {
      if (!d.sha256) throw new Error('tools/tracker-samples/sources.json: ' + d.id + ' has no sha256; run node scripts/build-tracker-samples.mjs --pin first');
      const arc = await fetchVerified(d.url, d.sha256, path.join(CACHE, d.id + '.lha'));
      const skipped = [];
      const samples = convertMembers(readLha(arc), skipped);
      for (const s of skipped) console.warn('  skipped ' + d.id + '/' + s);
      if (samples.length < MIN_SAMPLES_PER_DISK) throw new Error(d.id + ': only ' + samples.length + ' samples; unexpected archive layout');
      const list = [], parts = [];
      let offset = 0;
      for (const s of samples) {
          list.push({ name: s.name, offset, length: s.pcm.length, loopStart: s.loopStart, loopLength: s.loopLength, rate: s.rate });
          parts.push(Buffer.from(s.pcm.buffer, s.pcm.byteOffset, s.pcm.length));
          offset += s.pcm.length;
      }
      const bin = Buffer.concat(parts), file = d.id + '.bin';
      total += bin.length;
      files.set(file, bin);
      disks.push({ id: d.id, file, bytes: bin.length, sha256: sha256(bin), samples: list });
  }
  if (total > MAX_PACK_BYTES) throw new Error('sample pack is ' + total + ' bytes, above the ' + MAX_PACK_BYTES + '-byte guard');
  const index = { schema: 1, source: 'Aminet mods/inst st-NN.lha', disks };
  files.set('index.json', Buffer.from(indexText(index), 'utf8'));
  return { index, files };
}

async function build(sources) {
  const { index, files } = await derive(sources);
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/^st-\d\d\.bin$/.test(f) && !files.has(f)) fs.rmSync(path.join(OUT, f));
  for (const [name, buf] of files) fs.writeFileSync(path.join(OUT, name), buf);
  let total = 0, count = 0;
  for (const d of index.disks) { total += d.bytes; count += d.samples.length; console.log(d.id + ': ' + d.samples.length + ' samples, ' + d.bytes + ' bytes'); }
  console.log('tracker samples: wrote ' + count + ' samples, ' + total + ' bytes of PCM to ui/js/vendor/tracker/st/');
}

async function check(sources) {
  const problems = [], indexPath = path.join(OUT, 'index.json');
  if (!fs.existsSync(indexPath)) throw new Error('missing ' + indexPath + '; run node scripts/build-tracker-samples.mjs');
  const committed = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
  let count = 0, total = 0;
  for (const d of committed.disks) {
      const p = path.join(OUT, d.file);
      if (!fs.existsSync(p)) { problems.push('missing ' + d.file); continue; }
      const bin = fs.readFileSync(p);
      if (bin.length !== d.bytes || sha256(bin) !== d.sha256) problems.push(d.file + ' does not match index.json');
      for (const s of d.samples) {
          if (s.offset + s.length > bin.length) problems.push(d.id + '/' + s.name + ' lies outside ' + d.file);
          if (s.loopLength > 2 && s.loopStart + s.loopLength > s.length) problems.push(d.id + '/' + s.name + ' has a loop past its end');
      }
      count += d.samples.length;
      total += d.bytes;
  }
  const listed = new Set(['index.json', ...committed.disks.map((d) => d.file)]);
  for (const f of fs.readdirSync(OUT)) if (!listed.has(f)) problems.push('unlisted file ' + f);
  const { files } = await derive(sources);
  for (const [name, buf] of files) {
      const p = path.join(OUT, name);
      let have = fs.existsSync(p) ? fs.readFileSync(p) : null;
      if (have && name.endsWith('.json')) have = Buffer.from(have.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
      if (!have || !have.equals(buf)) problems.push(name + ' differs from the output re-derived from the pinned archives');
  }
  if (problems.length) throw new Error('tracker samples check failed:\n  ' + problems.join('\n  '));
  console.log('tracker samples: check ok (' + committed.disks.length + ' disks, ' + count + ' samples, ' + total + ' bytes)');
}

async function pin(sources) {
  for (const d of sources.disks) {
      const res = await fetch(d.url, { redirect: 'follow' });
      if (!res.ok) throw new Error('download failed ' + res.status + ': ' + d.url);
      const buf = Buffer.from(await res.arrayBuffer());
      const members = readLha(buf);   // proves the download is a complete LHA archive with good CRCs
      const samples = convertMembers(members);
      d.bytes = buf.length;
      d.sha256 = sha256(buf);
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(path.join(CACHE, d.id + '.lha'), buf);
      console.log(d.id + ': ' + buf.length + ' bytes, ' + members.length + ' members, ' + samples.length + ' samples, sha256 ' + d.sha256);
  }
  fs.writeFileSync(SOURCES_FILE, JSON.stringify(sources, null, 2) + '\n');
  console.log('pinned ' + sources.disks.length + ' archives in tools/tracker-samples/sources.json');
}

async function main(argv) {
  const mode = argv[0] || 'build';
  if (argv.length > 1 || !['build', '--check', '--pin'].includes(mode)) throw new Error('usage: node scripts/build-tracker-samples.mjs [--check | --pin]');
  const sources = JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8'));
  if (mode === '--pin') return pin(sources);
  if (mode === '--check') return check(sources);
  return build(sources);
}

const self = fileURLToPath(import.meta.url);
const invoked = process.argv[1] ? path.resolve(process.argv[1]) : '';
const same = process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self;
if (same) main(process.argv.slice(2)).catch((err) => { console.error(err && err.message ? err.message : err); process.exit(1); });
```

- [ ] **Step 5: Run the test and watch it pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 6: Graph check before commit**

Run: `git add scripts/build-tracker-samples.mjs scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): add the LHA decoder and ST sample pack script" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 3: Pin, build and check the ST-01..ST-10 pack; licence notice

**Files:**
- Create: `tools/tracker-samples/sources.json`, `ui/js/vendor/tracker/st/index.json`, `ui/js/vendor/tracker/st/st-01.bin` … `st-10.bin`
- Modify: `licences/THIRD_PARTY_NOTICES.md` (directly above `## Browser Linux (unkernel)`)

- [ ] **Step 1: Write the sources file (hashes are filled by `--pin`)**

Create `tools/tracker-samples/sources.json` (URLs from spec section 1.5: `mods/inst/st-NN.lha` beside `https://aminet.net/mods/inst/st-01.readme`):

```json
{
"schema": 1,
"readme": "https://aminet.net/mods/inst/st-01.readme",
"licence": "None stated upstream. Shipped at the project owner's request (2026-12-04), like RB-338 Standard.rbm.",
"disks": [
  {
    "id": "st-01",
    "url": "https://aminet.net/mods/inst/st-01.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-02",
    "url": "https://aminet.net/mods/inst/st-02.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-03",
    "url": "https://aminet.net/mods/inst/st-03.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-04",
    "url": "https://aminet.net/mods/inst/st-04.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-05",
    "url": "https://aminet.net/mods/inst/st-05.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-06",
    "url": "https://aminet.net/mods/inst/st-06.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-07",
    "url": "https://aminet.net/mods/inst/st-07.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-08",
    "url": "https://aminet.net/mods/inst/st-08.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-09",
    "url": "https://aminet.net/mods/inst/st-09.lha",
    "bytes": null,
    "sha256": null
  },
  {
    "id": "st-10",
    "url": "https://aminet.net/mods/inst/st-10.lha",
    "bytes": null,
    "sha256": null
  }
]
}
```

- [ ] **Step 2: Pin the archives (network, once)**

Run: `node scripts/build-tracker-samples.mjs --pin`
Expected: ten lines, each of the form `st-01: <n> bytes, <m> members, <k> samples, sha256 <64 hex>`, then `pinned 10 archives in tools/tracker-samples/sources.json`.
- The byte counts should be close to the spec's sizes: 570K, 532K, 561K, 563K, 598K, 468K, 565K, 575K, 475K and 502K.
- `sources.json` now has `bytes` and `sha256` for every disk. Check with `git diff tools/tracker-samples/sources.json`, which shows exactly 20 changed value lines.

If it fails:
- `download failed 403/404`: replace `https://aminet.net/` with the mirror `https://ftp.fau.de/aminet/` in the ten URLs and re-run.
- `unsupported LHA method -lh1-` (or another method): stop and report it. That archive needs an additional decoder this plan does not have.
- `CRC mismatch`: re-run once. If it repeats, stop and report the member name.

- [ ] **Step 3: Build the pack**

Run: `node scripts/build-tracker-samples.mjs`
Expected: possibly a few `skipped st-NN/<name>: …` warnings, then ten `st-NN: <k> samples, <bytes> bytes` lines, then `tracker samples: wrote <N> samples, <T> bytes of PCM to ui/js/vendor/tracker/st/`. T should be roughly 5-9 MB.
- Review the warnings. Readmes, icons and pictures are fine.
- A skipped sound file needs a report before you continue.
- The measured sizes are recorded per disk in `index.json` (`bytes`) as the spec's size record (spec 3.6).

- [ ] **Step 4: Verify the pack**

Run: `node scripts/build-tracker-samples.mjs --check`
Expected: `tracker samples: check ok (10 disks, <N> samples, <T> bytes)`.

- [ ] **Step 5: Verify the binary and ignore rules from plan 1**

Run: `git check-attr binary -- ui/js/vendor/tracker/st/st-01.bin; git check-ignore -q ui/js/vendor/tracker/st/st-01.bin; $LASTEXITCODE`
Expected: `ui/js/vendor/tracker/st/st-01.bin: binary: set`, then `1` (not ignored). If `binary` is unspecified, plan 1 Task 1 Step 6 is missing. Add `ui/js/vendor/tracker/st/*.bin binary` after `ui/js/desktop/apps/rb338-demos/*.rbs binary` in `.gitattributes` and stage that file too.

- [ ] **Step 6: Add the licence notice**

In `licences/THIRD_PARTY_NOTICES.md`, insert directly above the line `## Browser Linux (unkernel)`. That puts it after the tracker engines section from plan 1.

```markdown
## Synth Studio Tracker — ST sample disks

`ui/js/vendor/tracker/st/` holds the samples of the ST-01 to ST-10 sample disks from Aminet
(`mods/inst/st-01.lha` to `st-10.lha`, readme https://aminet.net/mods/inst/st-01.readme). The readme
states no licence. It says that the first five disks of the ST-xx series were originally taken from
the Soundtracker by Unknown of DOC. The disks are shipped by the project owner's decision of
2026-12-04, the same as RB-338's `Standard.rbm`. `scripts/build-tracker-samples.mjs` decodes the LHA
archives, reads the IFF 8SVX sample data, loop points and rates, keeps RAW files as signed 8-bit, and
writes the PCM to `st-NN.bin` with the original file names in `index.json`; the sample data itself is
not altered. The archive URLs, sizes and SHA-256 hashes are pinned in `tools/tracker-samples/sources.json`.
```

- [ ] **Step 7: Graph check before commit**

Run: `git add tools/tracker-samples/sources.json ui/js/vendor/tracker/st/index.json ui/js/vendor/tracker/st/st-01.bin ui/js/vendor/tracker/st/st-02.bin ui/js/vendor/tracker/st/st-03.bin ui/js/vendor/tracker/st/st-04.bin ui/js/vendor/tracker/st/st-05.bin ui/js/vendor/tracker/st/st-06.bin ui/js/vendor/tracker/st/st-07.bin ui/js/vendor/tracker/st/st-08.bin ui/js/vendor/tracker/st/st-09.bin ui/js/vendor/tracker/st/st-10.bin licences/THIRD_PARTY_NOTICES.md; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these 13 files (14 if `.gitattributes` needed the fix), with `partial` and `truncated` false.

- [ ] **Step 8: Commit**

Run: `git commit -m "build(tracker): ship the ST-01..ST-10 sample pack" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 4: Offline render rate in `SynthStudioAudio.renderWav`

Spec 5.7 renders the preset "through the existing Synth Studio audio engine at 16,574 Hz". `renderWav` hard-codes `const rate=44100;` at `ui/js/desktop/apps/synth-studio-audio.js:1049`.

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-audio.js:1044` (insert helper above), `:1049`
- Modify: `scripts/test-synth-studio-tracker.mjs` (section and call)

- [ ] **Step 1: Impact analysis**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "renderWav" --direction upstream --repo .`
Expected callers: `synth-studio.js` (WAV export at about line 1020), `synth-studio-export.js:146` (`renderStems`), and the browser test `ui/desktop_synth_studio_audio_browser_test.go`. Report the risk. If it is HIGH or CRITICAL, warn the user before continuing. If it is `UNKNOWN`, confirm with `Select-String -Path ui\js\desktop\apps\*.js -Pattern 'renderWav\('`. The change adds an optional field that no current caller passes, so their behaviour is unchanged.

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`
Expected: as in Task 1 Step 1.

- [ ] **Step 2: Write the failing test**

Insert directly above `async function main() {`:

```js
async function p3RenderRate() {
  const { createContext, runInContext } = await import('node:vm');
  const { webcrypto } = await import('node:crypto');
  const rates = [];
  class Stop extends Error {}
  class RecordingOffline { constructor(channels, frames, rate) { rates.push(rate); throw new Stop('stop'); } }
  const sb = { console, crypto: webcrypto, TextEncoder, performance, setTimeout, clearTimeout, AudioContext: class {}, OfflineAudioContext: RecordingOffline };
  sb.globalThis = sb; sb.window = sb; sb.self = sb;
  const cx = createContext(sb);
  for (const f of ['ui/js/vendor/synth-studio/gm-data.js', 'ui/js/desktop/apps/synth-studio-presets.js', 'ui/js/desktop/apps/synth-studio-voices.js',
      'ui/js/desktop/apps/synth-studio-fx.js', 'ui/js/desktop/apps/synth-studio-audio.js']) runInContext(fs.readFileSync(f, 'utf8'), cx, { filename: f });
  const project = { tempo: 120, ppq: 480, tracks: [{ id: 'r', instrument: 'lead-square', clips: [{ start: 0, length: 960, notes: [{ pitch: 60, start: 0, duration: 960, velocity: 0.9 }] }] }] };
  for (const opts of [{ sampleRate: 16574 }, undefined, { sampleRate: 5 }]) {
      await sb.SynthStudioAudio.renderWav(project, opts).then(() => assert.fail('renderWav should stop in the fake context'), (e) => assert.ok(e instanceof Stop, String(e)));
  }
  assert.deepEqual(rates, [16574, 44100, 44100]);
}
```

Then insert directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p3RenderRate();
```

- [ ] **Step 3: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:` showing `[44100, 44100, 44100]` against `[16574, 44100, 44100]`.

- [ ] **Step 4: Add the render-rate option**

In `ui/js/desktop/apps/synth-studio-audio.js`, insert directly above line 1044 (`  async function renderWav(project, renderOptions = {}) {`):

```js
// Offline render rate: 44100 unless the caller asks for another rate (the Tracker records
// Synth Studio presets as samples at 16,574 Hz, ProTracker C-3).
function renderRate(renderOptions) {
  const rate = Number(renderOptions?.sampleRate);
  return Number.isInteger(rate) && rate >= 8000 && rate <= 96000 ? rate : 44100;
}

```

Then replace the line (was 1049, now 1056)

```js
  const rate=44100;
```

with

```js
  const rate = renderRate(renderOptions);
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs; node scripts/test-synth-studio-audio.mjs`
Expected: `synth-studio-tracker: all checks passed`, then the audio test finishes with exit code 0.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-audio.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: `renderWav` and the new `renderRate` changed, plus the test file. `partial` and `truncated` are false.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): let Synth Studio render offline at the tracker sample rate" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 5: i18n keys `tk_smp_*`

**Files:**
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`
- Scratch (not committed): `C:\disposable\tracker\p3-i18n.mjs`, `C:\disposable\tracker\p3-i18n.json`

The lang files are flat, with 2-space indent and lines of the form `"synthStudio.<key>": "<text>"`. Placeholders use `{name}`. The UI also reuses these existing keys: `readonly`, `user`, and the category keys `drums`, `bass`, `leads`, `pads`, `keys`.

- [ ] **Step 1: Write the merge script**

Create `C:\disposable\tracker\p3-i18n.mjs`:

```js
// Merge plan-3 tracker keys into ui/lang/desktop/<lang>.json, keeping each file's formatting.
// Usage: node C:\disposable\tracker\p3-i18n.mjs <worktree root> <keys json {lang: {key: text}}>
import fs from 'node:fs';
import path from 'node:path';

const [root, src] = process.argv.slice(2);
if (!root || !src) throw new Error('usage: node p3-i18n.mjs <worktree root> <keys json>');
const all = JSON.parse(fs.readFileSync(src, 'utf8'));
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const keys = Object.keys(all.en || {});
const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
for (const lang of LANGS) {
  const add = all[lang];
  if (!add) throw new Error('missing language ' + lang);
  for (const k of keys) {
      if (typeof add[k] !== 'string' || !add[k].trim()) throw new Error(lang + ': missing ' + k);
      if (holes(add[k]) !== holes(all.en[k])) throw new Error(lang + ': placeholders differ in ' + k);
  }
  const extra = Object.keys(add).filter((k) => !keys.includes(k));
  if (extra.length) throw new Error(lang + ': unknown keys ' + extra.join(', '));
  if (lang !== 'en') {
      const same = keys.filter((k) => add[k] === all.en[k]);
      if (same.length) console.log(lang + ': identical to English, check: ' + same.join(', '));
  }
  const file = path.join(root, 'ui', 'lang', 'desktop', lang + '.json');
  const text = fs.readFileSync(file, 'utf8');
  const existing = JSON.parse(text);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = keys.filter((k) => !Object.prototype.hasOwnProperty.call(existing, 'synthStudio.' + k))
      .map((k) => '  ' + JSON.stringify('synthStudio.' + k) + ': ' + JSON.stringify(add[k]));
  if (!lines.length) { console.log(lang + ': nothing to add'); continue; }
  fs.writeFileSync(file, text.replace(/\s*\}\s*$/, '') + ',' + eol + lines.join(',' + eol) + eol + '}' + eol);
  JSON.parse(fs.readFileSync(file, 'utf8'));
  console.log(lang + ': +' + lines.length);
}
```

- [ ] **Step 2: Write the keys file**

Create `C:\disposable\tracker\p3-i18n.json`. Below are the complete `en` and `de` objects. Add 14 more top-level objects, `cs`, `da`, `el`, `es`, `fr`, `hi`, `it`, `ja`, `nl`, `no`, `pl`, `pt`, `sv` and `zh`, with the same 72 keys. Each value must be a real translation, never an English copy (brand-like tokens such as `IFF 8SVX`, `WAV`, `C-3`, `Hz` and `Aminet` stay as they are). Keep every `{placeholder}` unchanged. Use the locale's number format in `16,574` and `131,070`.

```json
{
"en": {
  "tk_smp_tab_editor": "Sample editor",
  "tk_smp_tab_browser": "Sample browser",
  "tk_smp_slot": "Sample {slot}",
  "tk_smp_no_song": "Open or create a module first.",
  "tk_smp_empty": "This slot is empty. Import a file, record an instrument or use a sample from the browser.",
  "tk_smp_name": "Name",
  "tk_smp_volume": "Volume",
  "tk_smp_finetune": "Finetune",
  "tk_smp_loop": "Loop",
  "tk_smp_length": "{bytes} of {max} bytes",
  "tk_smp_loop_info": "Loop {start} + {length}",
  "tk_smp_loop_off": "No loop",
  "tk_smp_sel": "Selection {start}–{end}",
  "tk_smp_bytes": "{n} bytes",
  "tk_smp_scroll": "Scroll the waveform",
  "tk_smp_drop": "Drop a WAV, IFF 8SVX or RAW file here",
  "tk_smp_zoom_in": "Zoom in",
  "tk_smp_zoom_out": "Zoom out",
  "tk_smp_zoom_sel": "Zoom to selection",
  "tk_smp_zoom_all": "Show all",
  "tk_smp_select_all": "Select all",
  "tk_smp_crop": "Crop",
  "tk_smp_cut": "Cut",
  "tk_smp_copy": "Copy",
  "tk_smp_paste": "Paste",
  "tk_smp_silence": "Silence",
  "tk_smp_normalize": "Normalize",
  "tk_smp_reverse": "Reverse",
  "tk_smp_fade_in": "Fade in",
  "tk_smp_fade_out": "Fade out",
  "tk_smp_gain": "Gain",
  "tk_smp_gain_pct": "Gain in percent",
  "tk_smp_halve": "Halve rate",
  "tk_smp_tune": "Tune to C-3",
  "tk_smp_tune_failed": "No clear pitch was found. The sample was not changed.",
  "tk_smp_preview": "Preview (C-3)",
  "tk_smp_stop": "Stop preview",
  "tk_smp_preview_failed": "The preview could not start.",
  "tk_smp_import": "Import…",
  "tk_smp_upload": "Upload…",
  "tk_smp_export_wav": "Export WAV",
  "tk_smp_export_8svx": "Export IFF 8SVX",
  "tk_smp_exported": "{file} was saved.",
  "tk_smp_export_failed": "The sample could not be saved.",
  "tk_smp_err_open": "The file could not be opened.",
  "tk_smp_imported": "{file} is now in slot {slot}.",
  "tk_smp_resampled": "It was resampled from {from} Hz to 16,574 Hz (C-3).",
  "tk_smp_truncated": "{file} was longer than 131,070 bytes and was truncated.",
  "tk_smp_err_encoding": "{file}: unsupported WAV encoding ({encoding}). The sample slot was not changed.",
  "tk_smp_err_file": "{file} could not be read as WAV, IFF 8SVX or RAW ({reason}). The sample slot was not changed.",
  "tk_smp_err_empty": "{file} contains no sample data. The sample slot was not changed.",
  "tk_smp_st15": "A 15-sample SoundTracker module has only slots 1 to 15.",
  "tk_smp_record": "Record instrument",
  "tk_smp_rec_preset": "Preset",
  "tk_smp_rec_note": "Note",
  "tk_smp_rec_length": "Length (s)",
  "tk_smp_rec_go": "Render into slot {slot}",
  "tk_smp_rec_busy": "Rendering…",
  "tk_smp_rec_done": "{name} was recorded into slot {slot}.",
  "tk_smp_rec_failed": "The instrument could not be rendered: {error}",
  "tk_smp_rec_silent": "The instrument made no sound on this note.",
  "tk_smp_br_disk": "Disk",
  "tk_smp_br_filter": "Filter by name",
  "tk_smp_br_count": "{n} samples",
  "tk_smp_br_loading": "Loading the sample disks…",
  "tk_smp_br_failed": "The sample disks could not be loaded.",
  "tk_smp_br_preview": "Click to preview",
  "tk_smp_br_use": "Use",
  "tk_smp_br_use_title": "Put this sample into the selected sample slot",
  "tk_smp_br_used": "{name} is now in slot {slot}.",
  "tk_smp_br_drag": "Click a name to preview it. Use it, or drag it onto a sample slot.",
  "tk_smp_br_source": "ST-01 to ST-10 from Aminet (mods/inst). No licence is stated upstream."
},
"de": {
  "tk_smp_tab_editor": "Sample-Editor",
  "tk_smp_tab_browser": "Sample-Browser",
  "tk_smp_slot": "Sample {slot}",
  "tk_smp_no_song": "Öffne oder erstelle zuerst ein Modul.",
  "tk_smp_empty": "Dieser Platz ist leer. Importiere eine Datei, nimm ein Instrument auf oder übernimm ein Sample aus dem Browser.",
  "tk_smp_name": "Name",
  "tk_smp_volume": "Lautstärke",
  "tk_smp_finetune": "Feinstimmung",
  "tk_smp_loop": "Schleife",
  "tk_smp_length": "{bytes} von {max} Bytes",
  "tk_smp_loop_info": "Schleife {start} + {length}",
  "tk_smp_loop_off": "Keine Schleife",
  "tk_smp_sel": "Auswahl {start}–{end}",
  "tk_smp_bytes": "{n} Bytes",
  "tk_smp_scroll": "Wellenform verschieben",
  "tk_smp_drop": "WAV-, IFF-8SVX- oder RAW-Datei hier ablegen",
  "tk_smp_zoom_in": "Vergrößern",
  "tk_smp_zoom_out": "Verkleinern",
  "tk_smp_zoom_sel": "Auf Auswahl zoomen",
  "tk_smp_zoom_all": "Alles zeigen",
  "tk_smp_select_all": "Alles auswählen",
  "tk_smp_crop": "Zuschneiden",
  "tk_smp_cut": "Ausschneiden",
  "tk_smp_copy": "Kopieren",
  "tk_smp_paste": "Einfügen",
  "tk_smp_silence": "Stille",
  "tk_smp_normalize": "Normalisieren",
  "tk_smp_reverse": "Umkehren",
  "tk_smp_fade_in": "Einblenden",
  "tk_smp_fade_out": "Ausblenden",
  "tk_smp_gain": "Verstärken",
  "tk_smp_gain_pct": "Verstärkung in Prozent",
  "tk_smp_halve": "Rate halbieren",
  "tk_smp_tune": "Auf C-3 stimmen",
  "tk_smp_tune_failed": "Es wurde keine eindeutige Tonhöhe gefunden. Das Sample blieb unverändert.",
  "tk_smp_preview": "Vorhören (C-3)",
  "tk_smp_stop": "Vorhören stoppen",
  "tk_smp_preview_failed": "Das Vorhören konnte nicht starten.",
  "tk_smp_import": "Importieren…",
  "tk_smp_upload": "Hochladen…",
  "tk_smp_export_wav": "WAV exportieren",
  "tk_smp_export_8svx": "IFF 8SVX exportieren",
  "tk_smp_exported": "{file} wurde gespeichert.",
  "tk_smp_export_failed": "Das Sample konnte nicht gespeichert werden.",
  "tk_smp_err_open": "Die Datei konnte nicht geöffnet werden.",
  "tk_smp_imported": "{file} liegt jetzt auf Platz {slot}.",
  "tk_smp_resampled": "Es wurde von {from} Hz auf 16.574 Hz (C-3) umgerechnet.",
  "tk_smp_truncated": "{file} war länger als 131.070 Bytes und wurde gekürzt.",
  "tk_smp_err_encoding": "{file}: nicht unterstützte WAV-Kodierung ({encoding}). Der Sample-Platz blieb unverändert.",
  "tk_smp_err_file": "{file} konnte nicht als WAV, IFF 8SVX oder RAW gelesen werden ({reason}). Der Sample-Platz blieb unverändert.",
  "tk_smp_err_empty": "{file} enthält keine Sample-Daten. Der Sample-Platz blieb unverändert.",
  "tk_smp_st15": "Ein SoundTracker-Modul mit 15 Samples hat nur die Plätze 1 bis 15.",
  "tk_smp_record": "Instrument aufnehmen",
  "tk_smp_rec_preset": "Preset",
  "tk_smp_rec_note": "Note",
  "tk_smp_rec_length": "Länge (s)",
  "tk_smp_rec_go": "In Platz {slot} rendern",
  "tk_smp_rec_busy": "Wird gerendert…",
  "tk_smp_rec_done": "{name} wurde in Platz {slot} aufgenommen.",
  "tk_smp_rec_failed": "Das Instrument konnte nicht gerendert werden: {error}",
  "tk_smp_rec_silent": "Das Instrument hat auf dieser Note keinen Klang erzeugt.",
  "tk_smp_br_disk": "Diskette",
  "tk_smp_br_filter": "Nach Namen filtern",
  "tk_smp_br_count": "{n} Samples",
  "tk_smp_br_loading": "Sample-Disketten werden geladen…",
  "tk_smp_br_failed": "Die Sample-Disketten konnten nicht geladen werden.",
  "tk_smp_br_preview": "Zum Vorhören klicken",
  "tk_smp_br_use": "Übernehmen",
  "tk_smp_br_use_title": "Dieses Sample in den gewählten Sample-Platz legen",
  "tk_smp_br_used": "{name} liegt jetzt auf Platz {slot}.",
  "tk_smp_br_drag": "Klicke auf einen Namen zum Vorhören. Übernimm ihn oder ziehe ihn auf einen Sample-Platz.",
  "tk_smp_br_source": "ST-01 bis ST-10 von Aminet (mods/inst). Upstream ist keine Lizenz angegeben."
}
}
```

- [ ] **Step 3: Merge into the 16 language files**

Run: `node C:\disposable\tracker\p3-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker C:\disposable\tracker\p3-i18n.json`
Expected: one `<lang>: +72` line per language. Some languages also print a few "identical to English" notes for `tk_smp_name`, `tk_smp_slot`, `tk_smp_rec_preset` and `tk_smp_rec_note`. Review each note, and fix any value that is an untranslated English copy.

- [ ] **Step 4: Run the i18n tests**

Run: `node scripts/test-synth-studio-registration.mjs`
Expected: `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`.

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '(?i)^(TestTranslations_AllKeysPresentInAllLanguages|TestTranslations_AllJSONFilesParse|TestTranslations_NoNestedStructures|TestDesktopDynamicI18nPrefixKeysExistInAllLanguages)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`
Expected: four `--- PASS` lines and `ok`.

- [ ] **Step 5: Graph check before commit**

Run: `git add ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only the 16 language files, with `partial` and `truncated` false.

- [ ] **Step 6: Commit**

Run: `git commit -m "feat(tracker): add sample editor and browser translations" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 6: Sample editor tab

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-samples.js`

- [ ] **Step 1: Write the module**

Create `ui/js/desktop/apps/synth-studio-tracker-samples.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker, plan 3: the "Sample editor" drawer tab (spec 5.6, 5.7). Waveform canvas with
// zoom, selection and draggable loop markers; crop, cut/copy/paste, silence, normalize, reverse, fades,
// gain, halve rate and tune to C-3; WAV / IFF 8SVX / RAW import; WAV and IFF 8SVX export; preview through
// the engine's jam voice; "record instrument as sample" via SynthStudioAudio.renderWav at 16,574 Hz.
// The "Sample browser" tab is synth-studio-tracker-sample-browser.js; codecs and maths live in
// synth-studio-tracker-sample-codecs.js. Every edit is one viewCtx.apply (one undo step).
(function (root) {
  'use strict';

  const PREVIEW_KEY = 'smp:preview';
  const PREVIEW_NOTE = 25;   // ProTracker C-3 (period 214)
  const MARKER_PX = 6;
  const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const IMPORT_ACCEPT = '.wav,.iff,.8svx,.svx,.raw,.smp,.snd,audio/wav,audio/x-wav';
  const OPS = [['select-all', 'tk_smp_select_all'], ['crop', 'tk_smp_crop'], ['cut', 'tk_smp_cut'], ['copy', 'tk_smp_copy'],
      ['paste', 'tk_smp_paste'], ['silence', 'tk_smp_silence'], ['normalize', 'tk_smp_normalize'], ['reverse', 'tk_smp_reverse'],
      ['fade-in', 'tk_smp_fade_in'], ['fade-out', 'tk_smp_fade_out'], ['halve', 'tk_smp_halve'], ['tune', 'tk_smp_tune']];
  const NEEDS_SEL = new Set(['crop', 'cut', 'silence']);
  const NEEDS_DATA = new Set(['normalize', 'reverse', 'fade-in', 'fade-out', 'gain', 'halve', 'tune']);
  const VIEW_ONLY = new Set(['export-wav', 'export-8svx', 'preview', 'zoom-in', 'zoom-out', 'zoom-all', 'select-all']);
  const midiName = (p) => NOTE_NAMES[p % 12] + (Math.floor(p / 12) - 1);
  const clampInt = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt; };
  const baseName = (name) => String(name || '').replace(/^.*[\\/]/, '');

  function create(viewCtx) {
      const C = root.SynthStudioTrackerSampleCodecs;
      const { tr, esc } = viewCtx;
      const offs = [], rates = new Map();   // rates: slot -> source rate of the last import (WAV export header, halve rate)
      let box = null, els = null, renderLife = null, disposed = false, shown = false, busy = false;
      let previewing = false, recordOpen = false, clipboard = null, lastSlot = 0;
      let view = { start: 0, span: 0 }, sel = { a: 0, b: 0 }, drag = null, dragLoop = null;

      const slot = () => { const n = Number(viewCtx.selection.get().sample) | 0; return n >= 1 && n <= 31 ? n : 1; };
      const song = () => { const ed = viewCtx.editor(); return ed ? ed.song : null; };
      const current = () => { const s = song(); return s ? s.samples[slot() - 1] || null : null; };
      const pcmOf = () => { const s = current(); return s && s.pcm ? s.pcm : new Int8Array(0); };
      const canEdit = () => !!song() && !viewCtx.readonly() && !viewCtx.blocked() && !busy;
      const hasSel = () => sel.b > sel.a;
      const field = (name) => (box ? box.querySelector('[data-tk-smp-field="' + name + '"]') : null);
      const sampleLabel = (s, n) => (s && s.name) || tr('tk_smp_slot', { slot: n });

      // ---- writes -------------------------------------------------------------------------------
      // Whole sample through op `sample`. Returns null when refused, else {truncated}.
      function putSample(n, s) {
          const sg = song();
          if (!sg) { viewCtx.notice(tr('tk_smp_no_song')); return null; }
          if (viewCtx.readonly()) { viewCtx.notice(tr('readonly')); return null; }
          if (sg.st15 && n > 15) { viewCtx.notice(tr('tk_smp_st15')); return null; }
          const old = sg.samples[n - 1];
          const fit = C.fitSample(s.pcm, s.loopStart, s.loopLength);
          const ok = viewCtx.apply({
              type: 'sample', slot: n, name: C.latinName(s.name !== undefined ? s.name : old.name), pcm: fit.pcm,
              volume: s.volume !== undefined ? s.volume : old.volume, finetune: s.finetune !== undefined ? s.finetune : old.finetune,
              loopStart: fit.loopStart, loopLength: fit.loopLength
          });
          if (!ok) return null;
          if (s.rate) rates.set(n, s.rate);
          refresh();
          return { truncated: fit.truncated };
      }
      function putProps(props) {
          if (!canEdit() || !current()) return false;
          const ok = viewCtx.apply(Object.assign({ type: 'sampleProps', slot: slot() }, props));
          if (ok) refresh();
          return ok;
      }
      function spliceSample(s, a, b, insert) {
          const pcm = C.splice(s.pcm, a, b, insert);
          return { pcm, loop: C.spliceLoop(s.loopStart, s.loopLength, a, b, insert.length, pcm.length), sel: { a, b: a + insert.length } };
      }
      function gainFactor() { const el = field('gain'); return clampInt(el ? el.value : 100, 0, 400, 100) / 100; }

      function edit(action) {
          const s = current();
          if (!s || !canEdit()) return;
          const pcm = s.pcm, n = slot(), whole = !hasSel();
          const a = whole ? 0 : sel.a, b = whole ? pcm.length : sel.b;
          let r = null;
          if (action === 'crop' && !whole) r = { pcm: pcm.slice(a, b), loop: C.cropLoop(s.loopStart, s.loopLength, a, b), sel: { a: 0, b: b - a } };
          else if (action === 'cut' && !whole) { clipboard = pcm.slice(a, b); r = spliceSample(s, a, b, new Int8Array(0)); }
          else if (action === 'copy' && !whole) { clipboard = pcm.slice(a, b); syncButtons(); return; }
          else if (action === 'paste' && clipboard) r = whole ? spliceSample(s, sel.a, sel.a, clipboard) : spliceSample(s, a, b, clipboard);
          else if (action === 'silence' && !whole) r = { pcm: C.silence(pcm, a, b) };
          else if (action === 'normalize') r = { pcm: C.normalize(pcm, a, b) };
          else if (action === 'reverse') r = { pcm: C.reverse(pcm, a, b) };
          else if (action === 'fade-in') r = { pcm: C.fade(pcm, a, b, true) };
          else if (action === 'fade-out') r = { pcm: C.fade(pcm, a, b, false) };
          else if (action === 'gain') r = { pcm: C.gain(pcm, a, b, gainFactor()) };
          else if (action === 'halve') { const h = C.halveRate(s); r = { pcm: h.pcm, loop: h, sel: { a: 0, b: 0 }, rate: Math.round((rates.get(n) || C.C3_RATE) / 2) }; }
          else if (action === 'tune') {
              const range = s.loopLength > 2 ? [s.loopStart, s.loopStart + s.loopLength] : !whole ? [a, b] : [Math.floor(pcm.length / 10), pcm.length];
              const t = C.tuneToC3(s, range[0], range[1]);
              if (!t) { viewCtx.notice(tr('tk_smp_tune_failed')); return; }
              r = { pcm: t.pcm, loop: t, sel: { a: 0, b: 0 }, rate: C.C3_RATE };
          }
          if (!r) return;
          const loop = r.loop || { loopStart: s.loopStart, loopLength: s.loopLength };
          const put = putSample(n, { pcm: r.pcm, loopStart: loop.loopStart, loopLength: loop.loopLength, rate: r.rate });
          if (!put) return;
          if (r.sel) sel = r.sel;
          if (put.truncated) viewCtx.notice(tr('tk_smp_truncated', { file: sampleLabel(s, n) }));
          refresh();
      }

      // ---- view, selection, loop markers ----------------------------------------------------------
      function fitView() {
          const len = pcmOf().length;
          if (view.span <= 0 || view.span > len) view = { start: 0, span: Math.max(1, len) };
          view.start = Math.max(0, Math.min(view.start, Math.max(0, len - view.span)));
      }
      function clampSel() { const len = pcmOf().length; sel.a = Math.max(0, Math.min(sel.a, len)); sel.b = Math.max(sel.a, Math.min(sel.b, len)); }
      function zoom(factor, centre) {
          const len = pcmOf().length;
          if (!len) return;
          fitView();
          const c = centre === undefined ? view.start + view.span / 2 : centre;
          const span = Math.max(Math.min(len, 32), Math.min(len, Math.round(view.span * factor)));
          view = { start: Math.round(c - (c - view.start) * span / view.span), span };
          fitView();
          draw();
      }
      const xOf = (byte, w) => (byte - view.start) / view.span * w;
      function byteAt(e) {
          const r = els.canvas.getBoundingClientRect();
          const x = Math.max(0, Math.min(r.width, e.clientX - r.left));
          return Math.round(view.start + x / Math.max(1, r.width) * view.span);
      }
      function nearMarker(e, s) {
          if (!s || s.loopLength <= 2 || !canEdit()) return '';
          const w = els.canvas.clientWidth, x = e.clientX - els.canvas.getBoundingClientRect().left;
          if (Math.abs(x - xOf(s.loopStart, w)) <= MARKER_PX) return 'start';
          if (Math.abs(x - xOf(s.loopStart + s.loopLength, w)) <= MARKER_PX) return 'end';
          return '';
      }
      function onDown(e) {
          const s = current();
          if (!s || !s.pcm.length || e.button !== 0) return;
          fitView();
          const marker = nearMarker(e, s);
          if (marker) { drag = { kind: marker }; dragLoop = { loopStart: s.loopStart, loopLength: s.loopLength }; }
          else { const at = byteAt(e); drag = { kind: 'sel', anchor: at }; sel = { a: at, b: at }; }
          els.canvas.setPointerCapture(e.pointerId);
          e.preventDefault();
          draw();
      }
      function onMove(e) {
          const s = current();
          if (!drag) { els.canvas.style.cursor = nearMarker(e, s) ? 'ew-resize' : 'crosshair'; return; }
          if (!s) return;
          const at = byteAt(e), top = s.pcm.length & ~1, even = (v) => Math.max(0, Math.min(top, v & ~1));
          if (drag.kind === 'sel') sel = { a: Math.min(drag.anchor, at), b: Math.max(drag.anchor, at) };
          else if (drag.kind === 'start') {
              const end = dragLoop.loopStart + dragLoop.loopLength, st = Math.min(even(at), end - 4);
              dragLoop = { loopStart: st, loopLength: end - st };
          } else dragLoop = { loopStart: dragLoop.loopStart, loopLength: Math.max(even(at), dragLoop.loopStart + 4) - dragLoop.loopStart };
          draw();
      }
      function onUp() {
          if (!drag) return;
          const kind = drag.kind, l = dragLoop;
          drag = null; dragLoop = null;
          const s = current();
          if (kind !== 'sel' && l && s && (l.loopStart !== s.loopStart || l.loopLength !== s.loopLength)) putProps({ loopStart: l.loopStart, loopLength: l.loopLength });
          syncButtons();
          draw();
      }
      function onWheel(e) {
          if (!pcmOf().length) return;
          e.preventDefault();
          if (e.shiftKey) { fitView(); view.start += Math.round(Math.sign(e.deltaY || e.deltaX) * view.span / 8); fitView(); draw(); return; }
          zoom(e.deltaY < 0 ? 0.8 : 1.25, byteAt(e));
      }

      // ---- drawing --------------------------------------------------------------------------------
      function draw() {
          if (!els || !shown) return;
          const cv = els.canvas, w = Math.max(1, cv.clientWidth), h = Math.max(1, cv.clientHeight), dpr = root.devicePixelRatio || 1;
          if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
          const g = cv.getContext('2d');
          if (!g) return;
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          const css = getComputedStyle(cv), col = (name, dflt) => css.getPropertyValue(name).trim() || dflt;
          g.fillStyle = col('--ss-tk-smp-bg', '#101317');
          g.fillRect(0, 0, w, h);
          g.fillStyle = col('--ss-tk-smp-grid', '#232a31');
          g.fillRect(0, Math.floor(h / 2), w, 1);
          const s = current(), pcm = s && s.pcm ? s.pcm : new Int8Array(0), len = pcm.length;
          fitView();
          if (len) {
              if (hasSel()) { const x0 = xOf(sel.a, w); g.fillStyle = col('--ss-tk-smp-sel', 'rgba(89,227,143,0.18)'); g.fillRect(x0, 0, Math.max(1, xOf(sel.b, w) - x0), h); }
              const loop = dragLoop || (s.loopLength > 2 ? s : null);
              if (loop) {
                  const x0 = xOf(loop.loopStart, w), x1 = xOf(loop.loopStart + loop.loopLength, w), lc = col('--ss-tk-smp-loop', '#f0b648');
                  g.globalAlpha = 0.12; g.fillStyle = lc; g.fillRect(x0, 0, x1 - x0, h); g.globalAlpha = 1;
                  for (const x of [x0, x1]) {
                      g.fillRect(Math.round(x) - 1, 0, 2, h);
                      g.beginPath(); g.moveTo(x - MARKER_PX, 0); g.lineTo(x + MARKER_PX, 0); g.lineTo(x, MARKER_PX + 2); g.fill();
                  }
              }
              g.strokeStyle = col('--ss-tk-smp-wave', '#59e38f');
              g.lineWidth = 1;
              g.beginPath();
              const mid = h / 2, scale = (h / 2 - 2) / 128;
              for (let px = 0; px < w; px++) {
                  const b0 = Math.floor(view.start + px / w * view.span);
                  const b1 = Math.min(len, Math.max(b0 + 1, Math.floor(view.start + (px + 1) / w * view.span)));
                  let lo = 127, hi = -128;
                  for (let i = b0; i < b1; i++) { const v = pcm[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
                  if (lo > hi) continue;
                  g.moveTo(px + 0.5, mid - hi * scale);
                  g.lineTo(px + 0.5, mid - lo * scale + 1);
              }
              g.stroke();
          }
          els.scroll.max = String(Math.max(0, len - view.span));
          els.scroll.value = String(view.start);
          els.scroll.disabled = len <= view.span;
          const parts = [tr('tk_smp_length', { bytes: len, max: C.MAX_BYTES })];
          parts.push(s && s.loopLength > 2 ? tr('tk_smp_loop_info', { start: s.loopStart, length: s.loopLength }) : tr('tk_smp_loop_off'));
          if (hasSel()) parts.push(tr('tk_smp_sel', { start: sel.a, end: sel.b }));
          els.info.textContent = parts.join(' · ');
      }

      // ---- DOM ----------------------------------------------------------------------------------
      function template() {
          const btn = (act, key, extra) => '<button type="button" class="ss-tk-smp-btn" data-tk-smp="' + act + '"' + (extra || '') + '>' + esc(tr(key)) + '</button>';
          let notes = '';
          for (let p = 24; p <= 96; p++) notes += '<option value="' + p + '"' + (p === 60 ? ' selected' : '') + '>' + midiName(p) + '</option>';
          return '<div class="ss-tk-smp">'
              + '<div class="ss-tk-smp-head"><strong data-tk-smp-title></strong>'
              + '<label>' + esc(tr('tk_smp_name')) + ' <input type="text" maxlength="22" spellcheck="false" data-tk-smp-field="name"></label>'
              + '<label>' + esc(tr('tk_smp_volume')) + ' <input type="number" min="0" max="64" step="1" data-tk-smp-field="volume"></label>'
              + '<label>' + esc(tr('tk_smp_finetune')) + ' <input type="number" min="-8" max="7" step="1" data-tk-smp-field="finetune"></label>'
              + '<label><input type="checkbox" data-tk-smp-field="loop"> ' + esc(tr('tk_smp_loop')) + '</label>'
              + '<span class="ss-tk-smp-info" data-tk-smp-info></span></div>'
              + '<div class="ss-tk-smp-wave" data-tk-smp-wave title="' + esc(tr('tk_smp_drop')) + '"><canvas class="ss-tk-smp-canvas" data-tk-smp-canvas></canvas>'
              + '<p class="ss-tk-smp-empty" data-tk-smp-empty hidden></p></div>'
              + '<input type="range" class="ss-tk-smp-scroll" min="0" max="0" step="1" value="0" aria-label="' + esc(tr('tk_smp_scroll')) + '" data-tk-smp-field="scroll">'
              + '<div class="ss-tk-smp-bar">' + btn('zoom-in', 'tk_smp_zoom_in') + btn('zoom-out', 'tk_smp_zoom_out') + btn('zoom-sel', 'tk_smp_zoom_sel') + btn('zoom-all', 'tk_smp_zoom_all')
              + '<span class="ss-tk-smp-sep"></span>' + OPS.map(([a, k]) => btn(a, k)).join('')
              + '<span class="ss-tk-smp-gain">' + btn('gain', 'tk_smp_gain') + '<input type="number" min="0" max="400" step="5" value="100" aria-label="' + esc(tr('tk_smp_gain_pct')) + '" data-tk-smp-field="gain">%</span></div>'
              + '<div class="ss-tk-smp-bar">' + btn('preview', 'tk_smp_preview') + btn('stop', 'tk_smp_stop')
              + '<span class="ss-tk-smp-sep"></span>' + btn('import', 'tk_smp_import') + btn('upload', 'tk_smp_upload') + btn('export-wav', 'tk_smp_export_wav') + btn('export-8svx', 'tk_smp_export_8svx')
              + '<span class="ss-tk-smp-sep"></span>' + btn('record', 'tk_smp_record', ' aria-expanded="false"') + '</div>'
              + '<div class="ss-tk-smp-rec" data-tk-smp-rec hidden>'
              + '<label>' + esc(tr('tk_smp_rec_preset')) + ' <select data-tk-smp-field="preset"></select></label>'
              + '<label>' + esc(tr('tk_smp_rec_note')) + ' <select data-tk-smp-field="note">' + notes + '</select></label>'
              + '<label>' + esc(tr('tk_smp_rec_length')) + ' <input type="number" min="0.1" max="7.9" step="0.1" value="1" data-tk-smp-field="seconds"></label>'
              + '<button type="button" class="ss-tk-smp-btn is-primary" data-tk-smp="rec-go"></button></div>'
              + '</div>';
      }
      function fillPresets() {
          const P = root.SynthStudioPresets, list = field('preset');
          if (!P || !list) return;
          const groups = [...P.categories.map((c) => ({ id: c.id, name: tr(c.id) })), { id: 'user', name: tr('user') }];
          list.innerHTML = groups.map((g) => {
              const items = P.presets.filter((p) => p.category === g.id);
              return items.length ? '<optgroup label="' + esc(g.name) + '">' + items.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('') + '</optgroup>' : '';
          }).join('');
          if (P.get('lead-square')) list.value = 'lead-square';
      }
      function render(container) {
          if (renderLife) renderLife.abort();
          renderLife = new AbortController();
          const rs = { signal: renderLife.signal };
          box = container;
          box.innerHTML = template();
          els = {
              canvas: box.querySelector('[data-tk-smp-canvas]'), wave: box.querySelector('[data-tk-smp-wave]'), info: box.querySelector('[data-tk-smp-info]'),
              scroll: field('scroll'), title: box.querySelector('[data-tk-smp-title]'), empty: box.querySelector('[data-tk-smp-empty]'),
              rec: box.querySelector('[data-tk-smp-rec]'), recGo: box.querySelector('[data-tk-smp="rec-go"]')
          };
          box.addEventListener('click', onClick, rs);
          box.addEventListener('change', onChange, rs);
          els.scroll.addEventListener('input', () => { view.start = Number(els.scroll.value) | 0; fitView(); draw(); }, rs);
          els.canvas.addEventListener('pointerdown', onDown, rs);
          els.canvas.addEventListener('pointermove', onMove, rs);
          els.canvas.addEventListener('pointerup', onUp, rs);
          els.canvas.addEventListener('pointercancel', onUp, rs);
          els.canvas.addEventListener('wheel', onWheel, { signal: renderLife.signal, passive: false });
          const off = viewCtx.files.onDrop(els.wave, (list) => importFiles(list));
          if (typeof off === 'function') renderLife.signal.addEventListener('abort', off, { once: true });
          if (typeof ResizeObserver === 'function') {
              const ro = new ResizeObserver(() => draw());
              ro.observe(els.wave);
              renderLife.signal.addEventListener('abort', () => ro.disconnect(), { once: true });
          }
          fillPresets();
          shown = true;
          lastSlot = 0;
          refresh();
      }
      function refresh() {
          if (!els) return;
          const n = slot(), s = current();
          if (n !== lastSlot) { lastSlot = n; sel = { a: 0, b: 0 }; view = { start: 0, span: 0 }; stopPreview(); }
          clampSel();
          els.title.textContent = tr('tk_smp_slot', { slot: n });
          const put = (name, v) => {
              const el = field(name);
              if (!el || el === document.activeElement) return;
              if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
          };
          put('name', s ? s.name : '');
          put('volume', s ? s.volume : 64);
          put('finetune', s ? s.finetune : 0);
          put('loop', !!(s && s.loopLength > 2));
          const empty = !song() ? tr('tk_smp_no_song') : !s || !s.pcm || !s.pcm.length ? tr('tk_smp_empty') : '';
          els.empty.textContent = empty;
          els.empty.hidden = !empty;
          if (!busy) els.recGo.textContent = tr('tk_smp_rec_go', { slot: n });
          syncButtons();
          draw();
      }
      function syncButtons() {
          if (!box) return;
          const s = current(), len = s && s.pcm ? s.pcm.length : 0, editable = canEdit(), selected = hasSel();
          for (const b of box.querySelectorAll('[data-tk-smp]')) {
              const a = b.dataset.tkSmp;
              let off;
              if (a === 'copy' || a === 'zoom-sel') off = !selected;
              else if (a === 'stop') off = !previewing;
              else if (a === 'paste') off = !editable || !clipboard;
              else if (NEEDS_SEL.has(a)) off = !editable || !selected;
              else if (NEEDS_DATA.has(a)) off = !editable || !len;
              else if (VIEW_ONLY.has(a)) off = !len;
              else off = !editable;   // import, upload, record, rec-go
              b.disabled = off;
          }
          for (const name of ['name', 'volume', 'finetune']) { const el = field(name); if (el) el.disabled = !editable || !s; }
          const loop = field('loop');
          if (loop) loop.disabled = !editable || len < 4;
      }
      function onClick(e) {
          const b = e.target.closest('[data-tk-smp]');
          if (!b || b.disabled) return;
          const a = b.dataset.tkSmp;
          if (a === 'zoom-in') zoom(0.5);
          else if (a === 'zoom-out') zoom(2);
          else if (a === 'zoom-all') { view = { start: 0, span: 0 }; fitView(); draw(); }
          else if (a === 'zoom-sel') { if (hasSel()) { view = { start: sel.a, span: Math.max(32, sel.b - sel.a) }; fitView(); draw(); } }
          else if (a === 'select-all') { sel = { a: 0, b: pcmOf().length }; syncButtons(); draw(); }
          else if (a === 'preview') preview();
          else if (a === 'stop') stopPreview();
          else if (a === 'import') pick(false);
          else if (a === 'upload') pick(true);
          else if (a === 'export-wav') exportAs('wav');
          else if (a === 'export-8svx') exportAs('8svx');
          else if (a === 'record') { recordOpen = !recordOpen; els.rec.hidden = !recordOpen; b.setAttribute('aria-expanded', String(recordOpen)); }
          else if (a === 'rec-go') record();
          else edit(a);
      }
      function onChange(e) {
          const f = e.target.dataset && e.target.dataset.tkSmpField, s = current();
          if (!f || f === 'scroll' || !s || !canEdit()) return;
          if (f === 'name') putProps({ name: C.latinName(e.target.value) });
          else if (f === 'volume') putProps({ volume: clampInt(e.target.value, 0, 64, s.volume) });
          else if (f === 'finetune') putProps({ finetune: clampInt(e.target.value, -8, 7, s.finetune) });
          else if (f === 'loop') {
              const len = s.pcm.length & ~1;
              putProps(e.target.checked ? (hasSel() ? C.fitLoop(sel.a, sel.b - sel.a, len) : C.fitLoop(0, len, len)) : { loopStart: 0, loopLength: 2 });
          }
      }

      // ---- preview, import, export, record --------------------------------------------------------
      async function preview() {
          const s = current();
          if (!s || !s.pcm.length) return;
          try {
              const live = viewCtx.live('editor') || await viewCtx.ensureLive('openmpt', { owner: 'editor' });
              live.noteOn(PREVIEW_KEY, slot(), PREVIEW_NOTE, 1);
              previewing = true;
          } catch (_) { viewCtx.notice(tr('tk_smp_preview_failed')); }
          syncButtons();
      }
      function stopPreview() {
          if (previewing) { try { const live = viewCtx.live('editor'); if (live) live.noteOff(PREVIEW_KEY); } catch (_) { /* engine gone */ } }
          previewing = false;
          syncButtons();
      }
      async function pick(upload) {
          if (!canEdit()) return;
          let list = null;
          try { list = upload ? await viewCtx.files.upload({ multiple: false, accept: IMPORT_ACCEPT }) : await viewCtx.files.pickOpen({ multiple: false }); }
          catch (_) { viewCtx.notice(tr('tk_smp_err_open')); return; }
          if (list && list.length) importFiles(list);
      }
      function importError(file, err) {
          const code = err && err.code;
          if (code === 'wav_encoding') return tr('tk_smp_err_encoding', { file, encoding: err.detail });
          if (code === 'empty') return tr('tk_smp_err_empty', { file });
          return tr('tk_smp_err_file', { file, reason: (err && (err.detail || err.message)) || '' });
      }
      // Spec 11: a failed import names the file and the cause; the slot stays unchanged.
      function importFiles(list) {
          const f = list && list[0];
          if (!f || !canEdit()) return;
          const file = baseName(f.name);
          let r;
          try { r = C.importSample(f.bytes); } catch (err) { viewCtx.notice(importError(file, err)); return; }
          const n = slot();
          const put = putSample(n, { name: r.name || file.replace(/\.[^.]+$/, ''), pcm: r.pcm, loopStart: r.loopStart, loopLength: r.loopLength, volume: r.volume, finetune: 0, rate: r.rate });
          if (!put) return;
          sel = { a: 0, b: 0 };
          view = { start: 0, span: 0 };
          const parts = [tr('tk_smp_imported', { file, slot: n })];
          if (r.resampledFrom) parts.push(tr('tk_smp_resampled', { from: r.resampledFrom }));
          if (r.truncated || put.truncated) parts.push(tr('tk_smp_truncated', { file }));
          viewCtx.notice(parts.join(' '));
          draw();
      }
      async function exportAs(kind) {
          const s = current();
          if (!s || !s.pcm.length) return;
          const n = slot(), rate = rates.get(n) || C.C3_RATE, ext = kind === 'wav' ? 'wav' : '8svx';
          const bytes = kind === 'wav' ? C.encodeWav(s.pcm, rate)
              : C.encode8svx({ pcm: s.pcm, loopStart: s.loopStart, loopLength: s.loopLength, rate, volume: s.volume, name: s.name });
          const base = (s.name || 'sample-' + n).replace(/[^\w.-]+/g, '_');
          try {
              const target = await viewCtx.files.pickSave({ defaultName: base + '.' + ext, extension: ext });
              if (!target) return;
              await viewCtx.files.write(target, bytes);
              viewCtx.notice(tr('tk_smp_exported', { file: baseName(target) }));
          } catch (_) { viewCtx.notice(tr('tk_smp_export_failed')); }
      }
      // Spec 5.7: one note of a Synth Studio preset, rendered offline at 16,574 Hz (C-3 plays it at the
      // original pitch), release tail trimmed, normalised, dithered to 8 bit.
      async function renderPreset(A, instrument, pitch, seconds) {
          const ticks = Math.max(1, Math.round(seconds * 960));   // 120 BPM at 480 PPQ = 960 ticks per second
          const project = { tempo: 120, ppq: 480, tracks: [{ id: 'tk-record', name: 'tk-record', instrument, volume: 1, pan: 0,
              clips: [{ id: 'tk-record-clip', start: 0, length: ticks, notes: [{ pitch, start: 0, duration: ticks, velocity: 0.9 }] }] }] };
          let blob;
          try { blob = await A.renderWav(project, { sampleRate: C.C3_RATE }); }
          catch (err) { if (err && err.code) throw err; blob = await A.renderWav(project); }   // no 16,574 Hz offline context: render at 44,100 Hz and resample
          const wav = C.parseWav(new Uint8Array(await blob.arrayBuffer()));
          return C.finishRecording(wav.rate === C.C3_RATE ? wav.samples : C.resample(wav.samples, wav.rate, C.C3_RATE));
      }
      async function record() {
          if (!canEdit() || !box) return;
          const A = root.SynthStudioAudio, P = root.SynthStudioPresets;
          const id = field('preset').value, preset = P && P.get(id);
          if (!A || !preset) return;
          const pitch = clampInt(field('note').value, 24, 96, 60);
          const seconds = Math.max(0.1, Math.min(7.9, Number(field('seconds').value) || 1));
          const n = slot();
          busy = true;
          els.recGo.textContent = tr('tk_smp_rec_busy');
          syncButtons();
          try {
              const pcm = await renderPreset(A, id, pitch, seconds);
              if (disposed) return;
              if (!pcm) { viewCtx.notice(tr('tk_smp_rec_silent')); return; }
              const name = C.latinName(preset.name + ' ' + midiName(pitch));
              if (putSample(n, { name, pcm, loopStart: 0, loopLength: 2, volume: 64, finetune: 0, rate: C.C3_RATE })) viewCtx.notice(tr('tk_smp_rec_done', { name, slot: n }));
          } catch (err) {
              if (!disposed) viewCtx.notice(tr('tk_smp_rec_failed', { error: (err && err.message) || String(err) }));
          } finally {
              busy = false;
              if (!disposed) refresh();
          }
      }
      // Called by the sample browser ("Use" and drag-and-drop).
      function assign(s, n, name) {
          const put = putSample(n, s);
          if (!put) return false;
          viewCtx.notice(tr('tk_smp_br_used', { name, slot: n }) + (put.truncated ? ' ' + tr('tk_smp_truncated', { file: name }) : ''));
          return true;
      }

      function dispose() {
          if (disposed) return;
          stopPreview();
          disposed = true;
          if (renderLife) renderLife.abort();
          for (const off of offs.splice(0)) { try { off(); } catch (_) { /* already removed */ } }
          if (browser) browser.dispose();
          box = null;
          els = null;
      }

      viewCtx.drawer.addTab({
          id: 'samples-editor', label: tr('tk_smp_tab_editor'), order: 10, render,
          onShow: () => { shown = true; refresh(); },
          onHide: () => { shown = false; stopPreview(); }
      });
      const browser = root.SynthStudioTrackerSampleBrowser ? root.SynthStudioTrackerSampleBrowser.create(viewCtx, { assign }) : null;
      const keep = (off) => { if (typeof off === 'function') offs.push(off); };
      keep(viewCtx.selection.on(() => { if (shown && slot() !== lastSlot) refresh(); }));
      keep(viewCtx.on('song', () => { if (shown) refresh(); }));
      keep(viewCtx.on('view', () => stopPreview()));
      if (viewCtx.signal) viewCtx.signal.addEventListener('abort', dispose, { once: true });
      return { dispose };
  }

  root.SynthStudioTrackerSamples = { create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 2: Syntax and size check**

Run: `node --check ui/js/desktop/apps/synth-studio-tracker-samples.js; (Get-Content ui/js/desktop/apps/synth-studio-tracker-samples.js).Count`
Expected: no output from `--check`, and a line count below 800.

- [ ] **Step 3: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-samples.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 4: Commit**

Run: `git commit -m "feat(tracker): add the sample editor tab with import, export and record instrument" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 7: Sample browser tab

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-sample-browser.js`

- [ ] **Step 1: Write the module**

Create `ui/js/desktop/apps/synth-studio-tracker-sample-browser.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker, plan 3: the "Sample browser" drawer tab (spec 5.8) over the shipped ST-01..ST-10
// pack (ui/js/vendor/tracker/st/index.json + st-NN.bin, fetched lazily, one disk at a time). A click on
// a name previews the sample at its own rate, with its loop. "Use", or a drag onto a sample slot
// ([data-tk-sample]) or the sample editor waveform, puts it into that slot with its IFF loop points.
(function (root) {
  'use strict';

  const DRAG_MIME = 'application/x-aurago-tracker-sample';
  const shared = { index: null, bins: new Map() };   // one download per page, shared by every window

  function create(viewCtx, opts) {
      const { tr, esc } = viewCtx;
      const H = viewCtx.host, C = root.SynthStudioTrackerSampleCodecs;
      const life = new AbortController(), offs = [];
      let box = null, els = null, renderLife = null, disk = 0, filter = '', source = null, playing = '', token = 0, hot = null;
      const url = (name) => H.versioned(H.ASSETS.st + name);
      const slotNow = () => { const n = Number(viewCtx.selection.get().sample) | 0; return n >= 1 && n <= 31 ? n : 1; };

      function loadIndex() {
          if (!shared.index) {
              const p = fetch(url('index.json')).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
                  .then((j) => { if (!j || j.schema !== 1 || !Array.isArray(j.disks)) throw new Error('bad index.json'); return j; });
              shared.index = p;
              p.catch(() => { if (shared.index === p) shared.index = null; });
          }
          return shared.index;
      }
      function loadBin(d) {
          let p = shared.bins.get(d.file);
          if (!p) {
              p = fetch(url(d.file)).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
                  .then((buf) => { if (buf.byteLength !== d.bytes) throw new Error('size mismatch ' + d.file); return buf; });
              shared.bins.set(d.file, p);
              p.catch(() => { if (shared.bins.get(d.file) === p) shared.bins.delete(d.file); });
          }
          return p;
      }
      async function sampleAt(di, i) {
          const idx = await loadIndex();
          const d = idx.disks[di], s = d && d.samples[i];
          if (!s) throw new Error('no sample ' + di + ':' + i);
          const buf = await loadBin(d);
          return { name: s.name, pcm: new Int8Array(buf, s.offset, s.length), loopStart: s.loopStart, loopLength: s.loopLength, rate: s.rate };
      }

      function render(container) {
          if (renderLife) renderLife.abort();
          renderLife = new AbortController();
          const rs = { signal: renderLife.signal };
          box = container;
          box.innerHTML = '<div class="ss-tk-smpb">'
              + '<div class="ss-tk-smpb-head"><label>' + esc(tr('tk_smp_br_disk')) + ' <select data-tk-smpb="disk"></select></label>'
              + '<input type="search" spellcheck="false" placeholder="' + esc(tr('tk_smp_br_filter')) + '" aria-label="' + esc(tr('tk_smp_br_filter')) + '" data-tk-smpb="filter">'
              + '<span class="ss-tk-smpb-count" data-tk-smpb="count"></span></div>'
              + '<p class="ss-tk-smpb-hint">' + esc(tr('tk_smp_br_drag')) + '</p>'
              + '<ul class="ss-tk-smpb-list" data-tk-smpb="list"><li class="ss-tk-smpb-msg">' + esc(tr('tk_smp_br_loading')) + '</li></ul>'
              + '<p class="ss-tk-smpb-source">' + esc(tr('tk_smp_br_source')) + '</p></div>';
          els = {
              disk: box.querySelector('[data-tk-smpb="disk"]'), filter: box.querySelector('[data-tk-smpb="filter"]'),
              count: box.querySelector('[data-tk-smpb="count"]'), list: box.querySelector('[data-tk-smpb="list"]')
          };
          els.disk.addEventListener('change', () => { disk = Number(els.disk.value) | 0; stop(); renderList(); }, rs);
          els.filter.addEventListener('input', () => { filter = els.filter.value.trim().toLowerCase(); renderList(); }, rs);
          els.list.addEventListener('click', onClick, rs);
          els.list.addEventListener('dragstart', onDragStart, rs);
          renderList();
      }
      async function renderList() {
          if (!els) return;
          let idx;
          try { idx = await loadIndex(); }
          catch (_) { if (els) els.list.innerHTML = '<li class="ss-tk-smpb-msg">' + esc(tr('tk_smp_br_failed')) + '</li>'; return; }
          if (!els) return;
          if (els.disk.options.length !== idx.disks.length) els.disk.innerHTML = idx.disks.map((d, i) => '<option value="' + i + '">' + esc(d.id.toUpperCase()) + '</option>').join('');
          if (disk >= idx.disks.length) disk = 0;
          els.disk.value = String(disk);
          const d = idx.disks[disk];
          if (!d) return;
          const rows = [];
          d.samples.forEach((s, i) => {
              if (filter && !s.name.toLowerCase().includes(filter)) return;
              rows.push('<li class="ss-tk-smpb-item' + (playing === disk + ':' + i ? ' is-playing' : '') + '" draggable="true" data-tk-smpb-item="' + i + '">'
                  + '<button type="button" class="ss-tk-smpb-name" data-tk-smpb-act="play" title="' + esc(tr('tk_smp_br_preview')) + '">' + esc(s.name) + '</button>'
                  + '<span class="ss-tk-smpb-meta">' + esc(tr('tk_smp_bytes', { n: s.length })) + (s.loopLength > 2 ? ' · ' + esc(tr('tk_smp_loop')) : '') + '</span>'
                  + '<button type="button" class="ss-tk-smp-btn" data-tk-smpb-act="use" title="' + esc(tr('tk_smp_br_use_title')) + '">' + esc(tr('tk_smp_br_use')) + '</button></li>');
          });
          els.list.innerHTML = rows.join('');
          els.count.textContent = tr('tk_smp_br_count', { n: rows.length });
      }
      function onClick(e) {
          const b = e.target.closest('[data-tk-smpb-act]');
          const li = b && b.closest('[data-tk-smpb-item]');
          if (!li) return;
          const i = Number(li.dataset.tkSmpbItem);
          if (b.dataset.tkSmpbAct === 'play') play(disk, i);
          else use(disk, i, slotNow());
      }
      async function use(di, i, n) {
          try {
              const s = await sampleAt(di, i);
              const name = s.name.split('/').pop();
              opts.assign({ name, pcm: s.pcm.slice(), loopStart: s.loopStart, loopLength: s.loopLength, rate: s.rate, volume: 64, finetune: 0 }, n, name);
          } catch (_) { viewCtx.notice(tr('tk_smp_br_failed')); }
      }

      // Preview through Web Audio on the live engine's context (into its output gain), so the song
      // and the engine stay untouched.
      async function play(di, i) {
          stop();
          const mine = ++token;
          try {
              const livePromise = viewCtx.live('editor') ? Promise.resolve(viewCtx.live('editor')) : viewCtx.ensureLive('openmpt', { owner: 'editor' });
              const [live, s] = await Promise.all([livePromise, sampleAt(di, i)]);
              if (mine !== token || !live) return;
              const ctx = live.output.context;
              if (ctx.state === 'suspended') await ctx.resume();
              const rate = Math.max(3000, Math.min(96000, s.rate || C.RAW_RATE));
              let buf;
              try {
                  buf = ctx.createBuffer(1, Math.max(1, s.pcm.length), rate);
                  buf.copyToChannel(C.toFloat(s.pcm), 0);
              } catch (_) {   // a browser that refuses low buffer rates gets a resampled copy
                  const f = C.resample(C.toFloat(s.pcm), rate, ctx.sampleRate);
                  buf = ctx.createBuffer(1, Math.max(1, f.length), ctx.sampleRate);
                  buf.copyToChannel(f, 0);
              }
              if (mine !== token) return;
              const src = ctx.createBufferSource();
              src.buffer = buf;
              if (s.loopLength > 2) { src.loop = true; src.loopStart = s.loopStart / rate; src.loopEnd = (s.loopStart + s.loopLength) / rate; }
              src.connect(live.output);
              src.onended = () => { if (source === src) { source = null; playing = ''; mark(); } };
              src.start();
              if (src.loop) src.stop(ctx.currentTime + Math.min(6, s.loopStart / rate + 2));
              source = src;
              playing = di + ':' + i;
              mark();
          } catch (_) { if (mine === token) viewCtx.notice(tr('tk_smp_br_failed')); }
      }
      function stop() {
          token++;
          const s = source;
          source = null;
          playing = '';
          if (s) {
              try { s.stop(); } catch (_) { /* not started */ }
              try { s.disconnect(); } catch (_) { /* already gone */ }
          }
          mark();
      }
      function mark() {
          if (!els) return;
          for (const li of els.list.querySelectorAll('[data-tk-smpb-item]')) li.classList.toggle('is-playing', disk + ':' + li.dataset.tkSmpbItem === playing);
      }

      // ---- drag onto a sample slot or the sample editor waveform -----------------------------------
      function onDragStart(e) {
          const li = e.target.closest('[data-tk-smpb-item]');
          if (!li || !e.dataTransfer) return;
          e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ disk, index: Number(li.dataset.tkSmpbItem) }));
          e.dataTransfer.setData('text/plain', li.querySelector('.ss-tk-smpb-name').textContent);
          e.dataTransfer.effectAllowed = 'copy';
      }
      function targetOf(e) {
          if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes(DRAG_MIME) || !e.target.closest) return null;
          const slotEl = e.target.closest('[data-tk-sample]');
          if (slotEl) return { el: slotEl, slot: Number(slotEl.dataset.tkSample) | 0 };
          const wave = e.target.closest('[data-tk-smp-wave]');
          return wave ? { el: wave, slot: slotNow() } : null;
      }
      function setHot(el) {
          if (hot && hot !== el) hot.classList.remove('ss-tk-smp-drop-target');
          hot = el;
          if (el) el.classList.add('ss-tk-smp-drop-target');
      }
      const ls = { signal: life.signal };
      viewCtx.root.addEventListener('dragover', (e) => { const t = targetOf(e); if (!t) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setHot(t.el); }, ls);
      viewCtx.root.addEventListener('dragleave', (e) => { if (hot && !hot.contains(e.relatedTarget)) setHot(null); }, ls);
      viewCtx.root.addEventListener('drop', (e) => {
          const t = targetOf(e);
          setHot(null);
          if (!t) return;
          e.preventDefault();
          e.stopPropagation();
          let data;
          try { data = JSON.parse(e.dataTransfer.getData(DRAG_MIME)); } catch (_) { return; }
          if (t.slot < 1 || t.slot > 31) return;
          viewCtx.selection.set({ sample: t.slot });
          use(data.disk | 0, data.index | 0, t.slot);
      }, ls);

      function dispose() {
          stop();
          life.abort();
          if (renderLife) renderLife.abort();
          for (const off of offs.splice(0)) { try { off(); } catch (_) { /* already removed */ } }
          box = null;
          els = null;
      }

      viewCtx.drawer.addTab({ id: 'samples-browser', label: tr('tk_smp_tab_browser'), order: 20, render, onShow: () => renderList(), onHide: stop });
      const off = viewCtx.on('view', () => stop());
      if (typeof off === 'function') offs.push(off);
      return { dispose };
  }

  root.SynthStudioTrackerSampleBrowser = { create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 2: Syntax and size check**

Run: `node --check ui/js/desktop/apps/synth-studio-tracker-sample-browser.js; (Get-Content ui/js/desktop/apps/synth-studio-tracker-sample-browser.js).Count`
Expected: no output from `--check`, and a line count below 800.

- [ ] **Step 3: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-sample-browser.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 4: Commit**

Run: `git commit -m "feat(tracker): add the ST sample browser tab" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 8: Bundle, CSS, wiring test and final checks

**Files:**
- Modify: `scripts/build-ui-bundles.js` (tracker bundle definition from plan 2b, above the panel entry)
- Regenerate: `ui/js/desktop/bundles/synth-studio-tracker.bundle.js`
- Modify: `ui/css/desktop-app-synth-studio-tracker.css` (append at the end)
- Modify: `scripts/test-synth-studio-tracker.mjs` (section and call)

- [ ] **Step 1: Impact check**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`
Expected: as in Task 1 Step 1. `build-ui-bundles.js` only gets entries added to a data array (`jsBundles`), not a function, so it needs no impact run.

- [ ] **Step 2: Write the failing test**

Insert directly above `async function main() {`:

```js
async function p3SamplesWiring() {
  const { createContext, runInContext } = await import('node:vm');
  const sb = { console };
  sb.window = sb; sb.globalThis = sb;
  const cx = createContext(sb);
  for (const f of ['synth-studio-tracker-sample-codecs.js', 'synth-studio-tracker-sample-browser.js', 'synth-studio-tracker-samples.js']) {
      runInContext(fs.readFileSync('ui/js/desktop/apps/' + f, 'utf8'), cx, { filename: f });
  }
  const tabs = [], rootEvents = [], off = () => {};
  const viewCtx = {
      tr: (k) => k, esc: (s) => String(s), signal: new AbortController().signal, notice() {}, confirm: async () => true,
      readonly: () => false, blocked: () => false, root: { addEventListener: (type) => rootEvents.push(type), removeEventListener() {} },
      host: { ASSETS: { st: '/js/vendor/tracker/st/' }, versioned: (u) => u }, files: {},
      ensureLive: async () => null, live: () => null, editor: () => null, apply: () => false,
      selection: { get: () => ({ sample: 1 }), set() {}, on: () => off },
      drawer: { addTab: (t) => tabs.push(t) }, toolbar: { addAction() {} },
      view: () => 'editor', setView() {}, openBytes() {}, on: () => off
  };
  const inst = sb.SynthStudioTrackerSamples.create(viewCtx);
  assert.deepEqual(tabs.map((t) => t.id), ['samples-editor', 'samples-browser']);
  assert.ok(tabs.every((t) => typeof t.render === 'function' && t.label));
  assert.ok(rootEvents.includes('dragover') && rootEvents.includes('drop'));
  inst.dispose();
  const bundles = fs.readFileSync('scripts/build-ui-bundles.js', 'utf8');
  const order = ['synth-studio-tracker-sample-codecs.js', 'synth-studio-tracker-sample-browser.js', 'synth-studio-tracker-samples.js', 'synth-studio-tracker.js']
      .map((f) => bundles.indexOf("'ui/js/desktop/apps/" + f + "'"));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), 'tracker bundle order: codecs, browser, samples, then the panel');
  const bundle = fs.readFileSync('ui/js/desktop/bundles/synth-studio-tracker.bundle.js', 'utf8');
  assert.ok(bundle.includes('SynthStudioTrackerSampleCodecs') && bundle.includes('SynthStudioTrackerSamples ='), 'the bundle carries the sample modules');
}
```

Then insert directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p3SamplesWiring();
```

- [ ] **Step 3: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `AssertionError [ERR_ASSERTION]: tracker bundle order: codecs, browser, samples, then the panel`.

- [ ] **Step 4: Add the files to the bundle**

Run: `Select-String -Path scripts\build-ui-bundles.js -Pattern "synth-studio-tracker.js'"` to find the panel entry line in the `synth-studio-tracker.bundle.js` definition (plan 2b). Insert these three lines directly above that line, with the same indentation as the neighbouring entries:

```js
    'ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js',
    'ui/js/desktop/apps/synth-studio-tracker-sample-browser.js',
    'ui/js/desktop/apps/synth-studio-tracker-samples.js',
```

- [ ] **Step 5: Append the CSS section**

Append at the end of `ui/css/desktop-app-synth-studio-tracker.css`:

```css
/* ---- plan 3: samples ---- */
.ss-tk-smp {
--ss-tk-smp-bg: var(--ss-well-bg, #101317); --ss-tk-smp-grid: var(--ss-cut, #232a31); --ss-tk-smp-wave: var(--ss-phosphor, #59e38f);
--ss-tk-smp-sel: color-mix(in srgb, var(--ss-phosphor, #59e38f) 18%, transparent); --ss-tk-smp-loop: var(--ss-amber, #f0b648);
display: grid; grid-template-rows: auto minmax(120px, 1fr) auto auto auto auto; gap: 6px;
height: 100%; min-height: 0; padding: 6px; box-sizing: border-box; font-size: 12px;
}
.ss-tk-smp-head, .ss-tk-smp-bar, .ss-tk-smp-rec, .ss-tk-smpb-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.ss-tk-smp-head label, .ss-tk-smp-rec label, .ss-tk-smpb-head label { display: inline-flex; align-items: center; gap: 4px; }
.ss-tk-smp input, .ss-tk-smp select, .ss-tk-smpb input, .ss-tk-smpb select {
background: #0c0f12; color: inherit; border: 1px solid #2a3038; border-radius: 3px; padding: 2px 4px; font: inherit;
}
.ss-tk-smp-head input[type="text"] { width: 16ch; }
.ss-tk-smp-head input[type="number"], .ss-tk-smp-gain input, .ss-tk-smp-rec input { width: 6ch; }
.ss-tk-smp-info { margin-left: auto; font-variant-numeric: tabular-nums; opacity: 0.8; }
.ss-tk-smp-wave { position: relative; min-height: 120px; border: 1px solid #2a3038; border-radius: 4px; overflow: hidden; background: var(--ss-tk-smp-bg); }
.ss-tk-smp-canvas { display: block; width: 100%; height: 100%; cursor: crosshair; touch-action: none; }
.ss-tk-smp-empty { position: absolute; inset: 0; display: grid; place-items: center; margin: 0; padding: 12px; text-align: center; pointer-events: none; opacity: 0.75; }
.ss-tk-smp-empty[hidden], .ss-tk-smp-rec[hidden] { display: none; }
.ss-tk-smp-scroll { width: 100%; margin: 0; }
.ss-tk-smp-btn {
background: linear-gradient(#2b3138, #1d2227); color: inherit; border: 1px solid #3a424c; border-radius: 3px;
padding: 3px 8px; font: inherit; cursor: pointer;
}
.ss-tk-smp-btn:hover:not(:disabled), .ss-tk-smp-btn.is-primary { border-color: #59e38f; }
.ss-tk-smp-btn:disabled { opacity: 0.45; cursor: default; }
.ss-tk-smp-sep { width: 1px; align-self: stretch; background: #2a3038; }
.ss-tk-smp-gain { display: inline-flex; align-items: center; gap: 4px; }
.ss-tk-smp-rec { padding: 6px; border: 1px dashed #3a424c; border-radius: 4px; }
.ss-tk-smp-drop-target { outline: 2px solid #59e38f; outline-offset: -2px; }
.ss-tk-smpb { display: grid; grid-template-rows: auto auto minmax(0, 1fr) auto; gap: 6px; height: 100%; min-height: 0; padding: 6px; box-sizing: border-box; font-size: 12px; }
.ss-tk-smpb-count, .ss-tk-smpb-hint, .ss-tk-smpb-source { margin: 0; opacity: 0.7; }
.ss-tk-smpb-count { margin-left: auto; }
.ss-tk-smpb-list { list-style: none; margin: 0; padding: 0; overflow: auto; border: 1px solid #2a3038; border-radius: 4px; }
.ss-tk-smpb-item { display: flex; align-items: center; gap: 8px; padding: 2px 6px; border-bottom: 1px solid #1c2127; cursor: grab; }
.ss-tk-smpb-item.is-playing { background: rgba(89, 227, 143, 0.12); }
.ss-tk-smpb-name {
flex: 1; min-width: 0; padding: 2px 0; text-align: left; background: none; border: 0; color: inherit; font: inherit;
cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ss-tk-smpb-meta { font-variant-numeric: tabular-nums; opacity: 0.7; }
.ss-tk-smpb-msg { padding: 8px; opacity: 0.75; }
```

- [ ] **Step 6: Build and check the UI bundles**

Run: `npm run build:ui; npm run check:ui`
Expected: both exit with code 0. `ui/js/desktop/bundles/synth-studio-tracker.bundle.js` is regenerated.

- [ ] **Step 7: Run the tests and watch them pass**

Run: `npm run test:synth-studio`
Expected: exit code 0, and the last line is `synth-studio-tracker: all checks passed`.

Run: `node scripts/test-synth-studio-registration.mjs; node scripts/build-tracker-samples.mjs --check`
Expected: the registration pass line, then `tracker samples: check ok (10 disks, <N> samples, <T> bytes)`.

- [ ] **Step 8: Run the guards**

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '(?i)^(TestShippedWebAssetsLoadNothingExternal|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_JS_HardcodedUIToasts|TestTranslations_AllKeysPresentInAllLanguages)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`
Expected: four `--- PASS` lines and `ok`.

- [ ] **Step 9: Graph check before commit**

Run: `git add scripts/build-ui-bundles.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js ui/css/desktop-app-synth-studio-tracker.css scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these four files, with `partial` and `truncated` false. `git status --short` must show no other changes from this plan. If `npm run build:ui` rewrote other bundles, the bundles in main were stale: stage only the tracker bundle and report the others.

- [ ] **Step 10: Commit**

Run: `git commit -m "feat(tracker): bundle and style the sample editor and browser" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
