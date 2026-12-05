# Synth Studio Tracker — Plan 2a: Editor runtime

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the five runtime modules of the Tracker editor: the MOD model with undoable edit ops, the AudioWorklet processor, the offline render Worker, the main-thread host, and the files module. They have no UI and are covered by Node tests. Plan 2b builds the UI on top of them.

**Architecture:**
- `synth-studio-tracker-model.js` is the source of truth. Every edit op returns typed syncs.
- `synth-studio-tracker-host.js` owns the assets, the AudioContext factory, the LiveEngine (node → GainNode → AnalyserNode → destination) and one shared lazy render Worker.
- `synth-studio-tracker-worklet.js` hosts one `tk_*` engine at the context's `sampleRate` and renders ahead 512 frames at a time.
- `synth-studio-tracker-worker.js` renders deterministic 16-bit WAV, using a fresh engine instance for every request.
- `synth-studio-tracker-files.js` reads binary files through `/api/desktop/download`, writes them through multipart `/api/desktop/upload`, and keeps drafts in IndexedDB.

**Tech Stack:** vanilla JS UMD modules, AudioWorklet, classic Web Worker (`importScripts`), IndexedDB, localStorage, the desktop file API, the `tk_*` JS ABI module from plan 1, and Node ≥ 22 tests (`node:assert`, `WebAssembly`, `FormData`/`Blob`/`Response` globals).

---

**Shared contracts:**
- Plan 0 contract c (worklet protocol), contract d (worker protocol, without `discover`), contract e (MOD model, in full), and contract f (host, without `detectEngines` and `clips`).
- The `Files` part of plan 0 section g.

**Impact analysis:**
- Every module is a new file.
- The only existing symbol this plan touches is `main()` in `scripts/test-synth-studio-tracker.mjs`, which plan 1 created. This plan only inserts `await p2a…();` lines into it. Task 1 Step 1 runs impact on it once.
- `detect-changes` runs before every commit.

**Shell:** PowerShell 7. Prefix every command with `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker;`.

**Placement of later additions:**
- `detectEngines(bytes, name)` (plan 4): a new function in `synth-studio-tracker-host.js`, directly above the final `return {…}`, and added to that export object.
- `clips` (plan 6): a `createClips()` function in the same place, exported as `clips: createClips()`.
- `discover` (plan 5):
- a `discover(d)` entry in the worker's `handlers` table;
- a `discover({bytes, name, files})` method in the object that `createRenderer()` returns. Its reply already reaches the waiting promise through the generic `q.resolve(d)` branch in the host's `onMessage`.

## Resolved: binary file I/O through the desktop file API

| Need | Mechanism (evidence) |
|---|---|
| The text route cannot carry binary | `GET /api/desktop/file` returns JSON `{content: string}` (`internal/server/desktop_handlers_files.go:121-134`). `PUT` takes JSON `{path, content}` and writes `[]byte(body.Content)` (`:135-161`). Synth Studio uses it for `.aurasynth` text (`ui/js/desktop/apps/synth-studio-storage.js:81-86`, `:136`). |
| Binary read | `GET /api/desktop/download?path=…` serves the raw bytes with `ETag: NoteVersion(data)` (`desktop_handlers_files.go:477-513`, ETag at `:510`), routed at `internal/server/server_routes.go:568`. Precedent: Tresor reads through `fetch('/api/desktop/download?path=…', {credentials:'same-origin', cache:'no-store'})` (`ui/js/desktop/apps/tresor.js:309`). Use plain `fetch`, because the desktop `api()` only parses JSON and returns `{}` for other bodies (`ui/js/desktop/core/desktop-foundation.js:1104-1105`). |
| Binary write | `POST /api/desktop/upload` takes multipart `file` (the filename comes from the part) and `path` (the destination **folder**) (`desktop_handlers_files.go:416-475`), routed at `server_routes.go:567`. A precondition header is mandatory (`:425-429`; `desktop_file_versions.go:24-52`): `If-None-Match: *` (create) or `If-Match: "<64 hex>"` (66 characters). The byte write path is the same one PUT uses (`internal/desktop/service_files.go:433-505`). Precedents: Notes posts with `If-None-Match:*` (`ui/js/desktop/apps/notes.js:618`); the dialog import builds the form (`ui/js/desktop/core/file-dialog-runtime.js:530-533`). |
| Overwrite and conflicts | `ctx.api` is the desktop `api()` (`ui/js/desktop/core/menus-and-routing.js:743`, Synth Studio context at `:1620`). For an upload FormData it adds `If-None-Match: *` when no precondition is given (`ui/js/desktop/core/file-conflict-runtime.js:12-15`). On `412 file_conflict` it shows the desktop Replace/Copy dialog and retries with `If-Match` or a copy name (`:23-64`). `api()` puts the response `ETag` into `body.version` (`desktop-foundation.js:1121`). Files therefore sends `If-Match` with the version it last read or wrote for that path, and otherwise lets `api()` default to create-or-ask. |
| Dialogs | `ctx.openFileDialog` resolves `{canceled, path, paths, files}` (`file-dialog-runtime.js:432-438`). `ctx.saveFileDialog` resolves `{canceled, path, name}` and writes nothing unless `options.content` is a string (`:395-424`). Initial folder `Documents/Synth Studio`, as in `synth-studio-storage.js:212-216` and `:275-281`. |
| Browser-test fixture | Not needed. Plan 0 defines the plan 2 browser test as keyboard entry plus pattern play, which calls no `/api/desktop/download` or `/upload`. The fixture's `fetch` (`ui/testdata/synth-studio-fixture.js:6-21`) answers unknown `/api/` paths with `{}`. A later plan that tests desktop open or save must add both endpoints there. The NOTES describe how. |

## File structure

| Path | Action | Responsibility |
|---|---|---|
| `ui/js/desktop/apps/synth-studio-tracker-model.js` | Create | Contract e: parse, serialize, validate, signature, codec, tempo, patternSong, createEditor |
| `ui/js/desktop/apps/synth-studio-tracker-worker.js` | Create | Contract d: classic render Worker with a `handlers` table, deterministic WAV |
| `ui/js/desktop/apps/synth-studio-tracker-host.js` | Create | Contract f: ASSETS, versioned, assets, createContext, live, renderer, wavToBuffer, clipKey |
| `ui/js/desktop/apps/synth-studio-tracker-worklet.js` | Create | Contract c: processor `aurago-tracker` |
| `ui/js/desktop/apps/synth-studio-tracker-files.js` | Create | Files: dialogs, binary read/write, upload, download, siblings, drop, drafts, recent |
| `scripts/test-synth-studio-tracker.mjs` | Modify (insert above `async function main() {` and above the final `console.log`) | Sections `p2aModel`, `p2aEditor`, `p2aWorker`, `p2aWorklet`, `p2aFiles` and their `p2a*` helpers |

### Task 1: MOD model core (parse, serialize, validate, codec, tempo)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-model.js`
- Modify: `scripts/test-synth-studio-tracker.mjs` (insert above `async function main() {`; one line in `main()`)
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p2aModel`)

- [ ] **Step 1: Impact check on `main()` of the test script**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`
Expected: either many unrelated `main` symbols, or `risk: UNKNOWN`. Confirm by text search with `Select-String -Path scripts\test-synth-studio-tracker.mjs -Pattern 'main\('`. Expected: exactly two lines, `async function main() {` and `main().catch(…)`. Risk is LOW, because lines are only inserted.

- [ ] **Step 2: Write the failing test**

In `scripts/test-synth-studio-tracker.mjs`, insert this block directly above `async function main() {`:

```js
// ---- plan 2a: model, editor, worker, worklet, files ----------------------------------------
const P2A_DIR = 'ui/js/desktop/apps/synth-studio-tracker-';
const p2aLoad = (name) => loadUmd(P2A_DIR + name + '.js');

// Replaces globals for one section; the returned function restores them.
function p2aSwap(values) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// Canonical MOD bytes built straight from a spec, independent of the model under test.
function p2aModBytes(o) {
  const ns = o.st15 ? 15 : 31, head = o.st15 ? 600 : 1084, fch = o.fileChannels || 4;
  const patBytes = 64 * fch * 4;
  const smp = o.samples || [];
  const b = new Uint8Array(head + o.filePatterns * patBytes + smp.reduce((n, s) => n + s.words * 2, 0));
  latin1Into(b, 0, o.title || '', 20);
  for (let s = 0; s < ns; s++) b[20 + s * 30 + 29] = 1;
  for (const s of smp) {
      const h = 20 + (s.slot - 1) * 30;
      latin1Into(b, h, s.name, 22);
      b[h + 22] = s.words >> 8; b[h + 23] = s.words & 255;
      b[h + 24] = s.finetune & 15; b[h + 25] = s.volume;
      b[h + 27] = s.loopStart; b[h + 29] = s.loopLength;
  }
  const oo = 20 + ns * 30;
  b[oo] = o.length; b[oo + 1] = o.restart;
  (o.orders || []).forEach((p, i) => { b[oo + 2 + i] = p; });
  if (!o.st15) latin1Into(b, 1080, o.tag, 4);
  for (const [fp, row, ch, word] of o.cells || []) putCell(b, head + fp * patBytes + (row * fch + ch) * 4, word);
  let off = head + o.filePatterns * patBytes;
  for (const s of smp) { for (let i = 0; i < s.words * 2; i++) b[off + i] = (i * 37 + s.slot) & 255; off += s.words * 2; }
  return b;
}

function p2aRichMod() {
  const orders = [0, 2, 1, 2];
  orders[100] = 1;
  return p2aModBytes({
      tag: 'M.K.', title: 'Tracker ' + String.fromCodePoint(0xe9) + 't', length: 4, restart: 0x7f, orders, filePatterns: 3,
      cells: [[0, 0, 0, cellWord(428, 1, 0xf, 0x03)], [2, 63, 3, cellWord(113, 2, 0xc, 0x20)], [1, 5, 2, cellWord(0, 0, 0xa, 0x0f)]],
      samples: [{ slot: 1, name: 'square', words: 16, finetune: -3, volume: 64, loopStart: 0, loopLength: 16 },
          { slot: 2, name: 'noise', words: 8, finetune: 0, volume: 40, loopStart: 0, loopLength: 1 }]
  });
}

async function p2aModel() {
  const M = p2aLoad('model');
  assert.deepEqual([M.PERIODS.length, M.PERIODS[12], M.LIMITS.fileBytes], [36, 428, 4194304]);
  const rich = p2aRichMod();
  const song = M.parse(rich);
  assert.equal(song.name, 'Tracker ' + String.fromCodePoint(0xe9) + 't');
  assert.deepEqual([song.channels, song.st15, song.length, song.restart, song.patterns.length, song.orders[100]], [4, false, 4, 0x7f, 3, 1]);
  assert.deepEqual([song.samples[0].finetune, song.samples[0].loopLength, song.samples[1].volume, song.samples[2].loopLength, song.samples[0].pcm.length], [-3, 32, 40, 2, 32]);
  assert.deepEqual(M.decodeCell(song.patterns[2][63 * 4 + 3]), { note: 36, period: 113, sample: 2, effect: 0xc, param: 0x20 });
  assert.deepEqual([M.signature(song), M.initialTempo(song).speed], ['M.K.', 3]);
  const st15 = p2aModBytes({ st15: true, title: 'st song', length: 1, restart: 0x78, orders: [0], filePatterns: 1, cells: [[0, 0, 0, cellWord(214, 1, 0, 0)]], samples: [{ slot: 1, name: 'st-01:bass', words: 8, finetune: 0, volume: 64, loopStart: 0, loopLength: 1 }] });
  const ch8 = p2aModBytes({ tag: '8CHN', fileChannels: 8, length: 2, restart: 0, orders: [0, 1], filePatterns: 2, cells: [[1, 10, 7, cellWord(214, 1, 0, 0)]] });
  const mk65 = p2aModBytes({ tag: 'M!K!', length: 65, restart: 0x7f, orders: Array.from({ length: 65 }, (_, i) => i), filePatterns: 65 });
  for (const [label, bytes] of [['M.K.', rich], ['buildTestMod', buildTestMod()], ['st15', st15], ['8CHN', ch8], ['M!K!', mk65]]) {
      assert.equal(Buffer.compare(Buffer.from(M.serialize(M.parse(bytes))), Buffer.from(bytes)), 0, label + ' round trip');
  }
  const s15 = M.parse(st15);
  assert.deepEqual([s15.st15, s15.channels, s15.samples[15].pcm.length, M.signature(s15)], [true, 4, 0, '']);
  const s8 = M.parse(ch8);
  assert.deepEqual([s8.channels, M.decodeCell(s8.patterns[1][10 * 8 + 7]).note, M.signature(s8)], [8, 25, '8CHN']);
  assert.equal(M.signature(M.parse(mk65)), 'M!K!');
  const fw = cellWord(320, 3, 0xc, 0x30);
  const flt = M.parse(p2aModBytes({ tag: 'FLT8', length: 2, restart: 0, orders: [0, 2], filePatterns: 4, cells: [[3, 4, 1, fw]] }));
  assert.deepEqual([flt.channels, flt.patterns.length, flt.orders[1], flt.patterns[1][4 * 8 + 5], M.signature(flt)], [8, 2, 1, fw, '8CHN']);
  assert.throws(() => M.parse(NOT_A_MODULE), (e) => e instanceof M.ModError && e.code === 'unsupported_format');
  const wide = rich.slice();
  latin1Into(wide, 1080, '12CH', 4);
  assert.throws(() => M.parse(wide), (e) => e.code === 'too_many_channels');
  assert.throws(() => M.parse(rich.subarray(0, 2000)), (e) => e.code === 'truncated');
  assert.equal(M.encodeCell({ note: 13, sample: 17, effect: 0xc, param: 0x40 }), cellWord(428, 17, 0xc, 0x40));
  assert.deepEqual(M.decodeCell(M.encodeCell({ note: -1, period: 1000, sample: 0, effect: 0, param: 0 })), { note: -1, period: 1000, sample: 0, effect: 0, param: 0 });
  assert.deepEqual([1, 13, 36, 0, -1].map(M.noteName), ['C-1', 'C-2', 'B-3', '---', '???']);
  const empty = M.emptySong();
  assert.deepEqual([empty.restart, empty.patterns.length, M.signature(empty), M.emptySong({ channels: 6 }).restart], [0x7f, 1, 'M.K.', 0]);
  assert.deepEqual(M.initialTempo(empty), { speed: 6, bpm: 125 });
  const tc = M.setInitialTempo(empty, 3, 140);
  assert.deepEqual(tc.map((c) => [c.pattern, c.row, c.channel, M.decodeCell(c.word).effect, M.decodeCell(c.word).param]), [[0, 0, 0, 15, 3], [0, 0, 1, 15, 140]]);
  assert.deepEqual(M.setInitialTempo(song, 4, 125).map((c) => [c.channel, M.decodeCell(c.word).param, M.decodeCell(c.word).period]), [[0, 4, 428]]);
  const busy = M.emptySong();
  for (let c = 0; c < 4; c++) busy.patterns[0][c] = cellWord(0, 0, 0xc, 0x10);
  assert.throws(() => M.setInitialTempo(busy, 3, 140), (e) => e.code === 'no_free_effect');
  const ps = M.patternSong(song, 2);
  assert.deepEqual([ps.song.orders[0], ps.song.length, ps.song.restart, ps.speed, ps.bpm], [2, 1, 0, 3, 125]);
  assert.equal(M.parse(M.serialize(ps.song)).patterns.length, 3);
}
```

Then insert this line directly above `    console.log('synth-studio-tracker: all checks passed');` in `main()`:

```js
  await p2aModel();
```

- [ ] **Step 3: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-model.js'`.

- [ ] **Step 4: Write the model core**

Create `ui/js/desktop/apps/synth-studio-tracker-model.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker: ProTracker MOD model (plan 0 contract e). Parse (M.K., M!K!, FLT4, 4CHN,
// 6CHN, 8CHN, FLT8, 15-sample SoundTracker), canonical serialize, validate, cell codec and
// initial tempo; createEditor adds the undoable edit ops that return engine syncs.
// No DOM, no audio. UMD: module.exports in Node, globalThis.SynthStudioTrackerModel elsewhere.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const LIMITS = Object.freeze({
      samples: 31, sampleBytes: 131070, orders: 128, rows: 64, patternsMK: 64, patterns: 100,
      nameChars: 20, sampleNameChars: 22, fileBytes: 4194304
  });
  const PERIODS = Uint16Array.from([
      856, 808, 762, 720, 678, 640, 604, 570, 538, 508, 480, 453,
      428, 404, 381, 360, 339, 320, 302, 285, 269, 254, 240, 226,
      214, 202, 190, 180, 170, 160, 151, 143, 135, 127, 120, 113
  ]);
  const PERIOD_NOTE = new Map(Array.from(PERIODS, (p, i) => [p, i + 1]));
  const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const TAG_CHANNELS = Object.freeze({ 'M.K.': 4, 'M!K!': 4, FLT4: 4, '4CHN': 4, '6CHN': 6, '8CHN': 8, FLT8: 8 });

  class ModError extends Error {
      constructor(code, detail) {
          super('mod ' + code + (detail ? ': ' + detail : ''));
          this.name = 'ModError';
          this.code = code;
          this.detail = detail || '';
      }
  }
  function fail(code, detail) { throw new ModError(code, detail); }

  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const isEven = (v, hi) => isInt(v, 0, hi) && (v & 1) === 0;
  const u16 = (b, o) => (b[o] << 8) | b[o + 1];
  const put16 = (b, o, v) => { b[o] = (v >> 8) & 255; b[o + 1] = v & 255; };
  const tagAt = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

  function toBytes(data) {
      if (data instanceof Uint8Array) return data;
      if (data instanceof ArrayBuffer) return new Uint8Array(data);
      if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return fail('bad_value', 'bytes');
  }
  function readName(b, off, len) {
      let s = '';
      for (let i = 0; i < len; i++) { const c = b[off + i]; if (!c) break; s += String.fromCharCode(c); }
      return s;
  }
  function writeName(b, off, text, len) {
      const s = String(text || '');
      for (let i = 0; i < Math.min(s.length, len); i++) { const c = s.charCodeAt(i); b[off + i] = c < 256 ? c : 63; }
  }
  function emptySample() { return { name: '', pcm: new Int8Array(0), volume: 0, finetune: 0, loopStart: 0, loopLength: 2 }; }

  // ---- parse --------------------------------------------------------------------------------

  function looksLikeSt15(b) {
      if (b.length < 600 || b[470] < 1 || b[470] > 128) return false;
      for (let i = 0; i < 20; i++) if (b[i] && b[i] < 32) return false;
      for (let s = 0; s < 15; s++) {
          const h = 20 + s * 30;
          if (b[h + 25] > 64) return false;
          for (let i = 0; i < 22; i++) if (b[h + i] && b[h + i] < 32) return false;
      }
      return true;
  }

  function detect(b) {
      if (b.length >= 1084) {
          const tag = tagAt(b, 1080);
          if (TAG_CHANNELS[tag]) return { channels: TAG_CHANNELS[tag], samples: 31, header: 1084, flt8: tag === 'FLT8' };
          const m = /^(\d)CHN$/.exec(tag) || /^(\d\d)C[HN]$/.exec(tag);
          if (m) fail(Number(m[1]) > 8 ? 'too_many_channels' : 'unsupported_format', tag);
      }
      if (looksLikeSt15(b)) return { channels: 4, samples: 15, header: 600, flt8: false };
      return fail('unsupported_format');
  }

  function parse(input) {
      const b = toBytes(input);
      if (b.length > LIMITS.fileBytes) fail('file_too_large', String(b.length));
      if (b.length < 600) fail('unsupported_format');
      const f = detect(b);
      const ns = f.samples;
      const oo = 20 + ns * 30;
      const length = Math.min(128, Math.max(1, b[oo]));
      const restart = b[oo + 1];
      const orders = b.slice(oo + 2, oo + 130);
      if (f.flt8) for (let i = 0; i < 128; i++) orders[i] >>= 1;
      let top = 0;
      for (let i = 0; i < 128; i++) if (orders[i] > top) top = orders[i];
      const count = top + 1;
      if (count > (ns === 15 ? LIMITS.patternsMK : LIMITS.patterns)) fail('too_many_patterns', String(count));
      const fch = f.flt8 ? 4 : f.channels;
      const filePatterns = f.flt8 ? count * 2 : count;
      const patBytes = 64 * fch * 4;
      let off = f.header;
      if (b.length < off + filePatterns * patBytes) fail('truncated', 'patterns');
      const patterns = [];
      for (let p = 0; p < count; p++) patterns.push(new Uint32Array(64 * f.channels));
      for (let fp = 0; fp < filePatterns; fp++) {
          const pat = patterns[f.flt8 ? fp >> 1 : fp];
          const chOff = f.flt8 && (fp & 1) ? 4 : 0;
          for (let r = 0; r < 64; r++) {
              for (let c = 0; c < fch; c++) {
                  const o = off + (r * fch + c) * 4;
                  pat[r * f.channels + c + chOff] = ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
              }
          }
          off += patBytes;
      }
      const samples = [];
      for (let s = 0; s < 31; s++) {
          if (s >= ns) { samples.push(emptySample()); continue; }
          const h = 20 + s * 30;
          const len = u16(b, h + 22) * 2;
          const nib = b[h + 24] & 15;
          const pcm = new Int8Array(len);
          const avail = Math.max(0, Math.min(len, b.length - off));
          if (avail > 0) pcm.set(new Int8Array(b.buffer, b.byteOffset + off, avail));
          off += len;
          samples.push({
              name: readName(b, h, 22), pcm, volume: Math.min(64, b[h + 25]), finetune: nib >= 8 ? nib - 16 : nib,
              loopStart: u16(b, h + 26) * 2, loopLength: u16(b, h + 28) * 2
          });
      }
      return { name: readName(b, 0, 20), channels: f.channels, st15: ns === 15, samples, orders, length, restart, patterns };
  }

  // ---- validate and serialize -------------------------------------------------------------

  function validateSample(s, slot, st15) {
      const where = 'sample ' + slot;
      if (!s || typeof s.name !== 'string' || s.name.length > LIMITS.sampleNameChars) fail('bad_value', where + ' name');
      if (!(s.pcm instanceof Int8Array)) fail('bad_value', where + ' pcm');
      if (s.pcm.length > LIMITS.sampleBytes) fail('sample_too_long', where);
      if (s.pcm.length & 1) fail('bad_value', where + ' odd length');
      if (!isInt(s.volume, 0, 64) || !isInt(s.finetune, -8, 7)) fail('bad_value', where + ' volume or finetune');
      if (!isEven(s.loopStart, LIMITS.sampleBytes) || !isEven(s.loopLength, LIMITS.sampleBytes)) fail('bad_value', where + ' loop');
      if (st15 && slot > 15 && (s.pcm.length || s.name)) fail('bad_value', where + ' beyond 15 samples');
  }

  function validate(song) {
      if (!song || typeof song !== 'object') fail('bad_value', 'song');
      if (typeof song.name !== 'string' || song.name.length > LIMITS.nameChars) fail('bad_value', 'name');
      if (song.channels !== 4 && song.channels !== 6 && song.channels !== 8) fail('too_many_channels', String(song.channels));
      if (typeof song.st15 !== 'boolean' || (song.st15 && song.channels !== 4)) fail('bad_value', 'st15');
      if (!Array.isArray(song.samples) || song.samples.length !== LIMITS.samples) fail('bad_value', 'samples');
      song.samples.forEach((s, i) => validateSample(s, i + 1, song.st15));
      if (!(song.orders instanceof Uint8Array) || song.orders.length !== LIMITS.orders) fail('bad_value', 'orders');
      if (!isInt(song.length, 1, 128)) fail('bad_value', 'length');
      if (!isInt(song.restart, 0, 255)) fail('bad_value', 'restart');
      if (!Array.isArray(song.patterns) || song.patterns.length < 1) fail('bad_value', 'patterns');
      if (song.patterns.length > (song.st15 ? LIMITS.patternsMK : LIMITS.patterns)) fail('too_many_patterns', String(song.patterns.length));
      const cells = 64 * song.channels;
      for (const p of song.patterns) if (!(p instanceof Uint32Array) || p.length !== cells) fail('bad_value', 'pattern size');
      let top = 0;
      for (let i = 0; i < 128; i++) {
          if (song.orders[i] >= song.patterns.length) fail('order_pattern_missing', String(i));
          if (song.orders[i] > top) top = song.orders[i];
      }
      if (top < song.patterns.length - 1 && song.length === 128) fail('unreferenced_pattern', String(song.patterns.length - 1));
      return song;
  }

  function signature(song) {
      if (song.st15) return '';
      if (song.channels === 6) return '6CHN';
      if (song.channels === 8) return '8CHN';
      return song.patterns.length > LIMITS.patternsMK ? 'M!K!' : 'M.K.';
  }

  // Orders as written: a pattern beyond max(orders) survives through orders[127] (length < 128).
  function writtenOrders(song) {
      const out = Uint8Array.from(song.orders);
      let top = 0;
      for (let i = 0; i < 128; i++) if (out[i] > top) top = out[i];
      if (top < song.patterns.length - 1) out[127] = song.patterns.length - 1;
      return out;
  }

  function serialize(song) {
      validate(song);
      const ns = song.st15 ? 15 : 31;
      const header = song.st15 ? 600 : 1084;
      let pcmBytes = 0;
      for (let s = 0; s < ns; s++) pcmBytes += song.samples[s].pcm.length;
      const total = header + song.patterns.length * 64 * song.channels * 4 + pcmBytes;
      if (total > LIMITS.fileBytes) fail('file_too_large', String(total));
      const b = new Uint8Array(total);
      writeName(b, 0, song.name, 20);
      for (let s = 0; s < ns; s++) {
          const smp = song.samples[s], h = 20 + s * 30;
          writeName(b, h, smp.name, 22);
          put16(b, h + 22, smp.pcm.length >> 1);
          b[h + 24] = smp.finetune & 15;
          b[h + 25] = smp.volume;
          put16(b, h + 26, smp.loopStart >> 1);
          put16(b, h + 28, smp.loopLength >> 1);
      }
      const oo = 20 + ns * 30;
      b[oo] = song.length;
      b[oo + 1] = song.restart;
      b.set(writtenOrders(song), oo + 2);
      if (!song.st15) writeName(b, 1080, signature(song), 4);
      let off = header;
      for (const pat of song.patterns) {
          for (let i = 0; i < pat.length; i++, off += 4) {
              const w = pat[i];
              b[off] = w >>> 24; b[off + 1] = (w >>> 16) & 255; b[off + 2] = (w >>> 8) & 255; b[off + 3] = w & 255;
          }
      }
      for (let s = 0; s < ns; s++) {
          const pcm = song.samples[s].pcm;
          b.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length), off);
          off += pcm.length;
      }
      return b;
  }

  function emptySong(opts) {
      const channels = (opts && opts.channels) || 4;
      if (channels !== 4 && channels !== 6 && channels !== 8) fail('too_many_channels', String(channels));
      const samples = [];
      for (let i = 0; i < 31; i++) samples.push(emptySample());
      return {
          name: '', channels, st15: false, samples, orders: new Uint8Array(128), length: 1,
          restart: channels === 4 ? 0x7f : 0, patterns: [new Uint32Array(64 * channels)]
      };
  }

  // ---- cells, notes, tempo ----------------------------------------------------------------

  function encodeCell(cell) {
      const c = cell || {};
      const note = c.note | 0;
      const period = note > 0 && note <= 36 ? PERIODS[note - 1] : note === -1 ? (c.period | 0) & 0xfff : 0;
      const sample = (c.sample | 0) & 255;
      return (((sample & 0xf0) | ((period >> 8) & 0x0f)) * 0x1000000 + (period & 0xff) * 0x10000
          + (((sample & 0x0f) << 4) | ((c.effect | 0) & 0x0f)) * 0x100 + ((c.param | 0) & 0xff)) >>> 0;
  }

  function decodeCell(word) {
      const w = word >>> 0;
      const b0 = w >>> 24, b1 = (w >>> 16) & 255, b2 = (w >>> 8) & 255;
      const period = ((b0 & 0x0f) << 8) | b1;
      return {
          note: period === 0 ? 0 : (PERIOD_NOTE.get(period) || -1), period,
          sample: (b0 & 0xf0) | (b2 >> 4), effect: b2 & 0x0f, param: w & 255
      };
  }

  function noteName(note) {
      if (note === 0) return '---';
      if (!isInt(note, 1, 36)) return '???';
      return NOTE_NAMES[(note - 1) % 12] + (1 + Math.floor((note - 1) / 12));
  }

  const fxOf = (w) => (w >>> 8) & 15;
  const withFx = (w, x) => ((w & 0xfffff000) | 0xf00 | (x & 255)) >>> 0;

  function initialTempo(song) {
      let speed = 6, bpm = 125;
      const pat = song.patterns[song.orders[0]];
      if (!pat) return { speed, bpm };
      for (let c = 0; c < song.channels; c++) {
          const w = pat[c];
          if (fxOf(w) !== 15) continue;
          const x = w & 255;
          if (x >= 1 && x <= 31) speed = x;
          else if (x >= 32) bpm = x;
      }
      return { speed, bpm };
  }

  // Pure: returns the row-0 cells of pattern orders[0] that realise speed/bpm; the song is unchanged.
  function setInitialTempo(song, speed, bpm) {
      if (!isInt(speed, 1, 31) || !isInt(bpm, 32, 255)) fail('bad_value', 'tempo');
      const p = song.orders[0];
      const pat = song.patterns[p];
      if (!pat) fail('order_pattern_missing', '0');
      const words = Array.from(pat.subarray(0, song.channels));
      let speedDone = false, bpmDone = false;
      for (let c = 0; c < words.length; c++) {
          if (fxOf(words[c]) !== 15) continue;
          const x = words[c] & 255;
          if (x >= 1 && x <= 31) { words[c] = withFx(words[c], speed); speedDone = true; }
          else if (x >= 32) { words[c] = withFx(words[c], bpm); bpmDone = true; }
      }
      const need = [];
      if (!speedDone && speed !== 6) need.push(speed);
      if (!bpmDone && bpm !== 125) need.push(bpm);
      for (const x of need) {
          const c = words.findIndex((w) => fxOf(w) === 0 && (w & 255) === 0);
          if (c < 0) fail('no_free_effect');
          words[c] = withFx(words[c], x);
      }
      const out = [];
      for (let c = 0; c < words.length; c++) if (words[c] !== pat[c]) out.push({ pattern: p, row: 0, channel: c, word: words[c] });
      return out;
  }

  // Shallow copy that plays only pattern p (patterns and samples are shared, never mutate them).
  function patternSong(song, p) {
      if (!isInt(p, 0, song.patterns.length - 1)) fail('bad_value', 'pattern');
      const t = initialTempo(song);
      const orders = new Uint8Array(128);
      orders[0] = p;
      return { song: Object.assign({}, song, { orders, length: 1, restart: 0 }), speed: t.speed, bpm: t.bpm };
  }

  return { LIMITS, PERIODS, ModError, parse, serialize, validate, signature, emptySong, encodeCell, decodeCell, noteName, initialTempo, setInitialTempo, patternSong };
});
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-model.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false. Re-run if either is true.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): MOD model parse, canonical serialize, validate and tempo helpers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 2: Editor ops, syncs and undo/redo

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-tracker-model.js` (insert above the final `return {…}` line and replace that line)
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p2aEditor`)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
async function p2aEditor() {
  const M = p2aLoad('model');
  const ed = M.createEditor(M.parse(p2aRichMod()), { historyLimit: 50 });
  const ser = () => Buffer.from(M.serialize(ed.song));
  const types = (syncs) => syncs.map((s) => s.type);
  // apply, undo, redo: syncs of the expected types each way, song bytes restored each way
  const step = (op, want) => {
      const a = ser();
      const syncs = ed.apply(op);
      assert.deepEqual(types(syncs), want, op.type + ' syncs');
      const b = ser();
      assert.notEqual(Buffer.compare(a, b), 0, op.type + ' changed the song');
      assert.deepEqual(types(ed.undo()), want, op.type + ' undo syncs');
      assert.equal(Buffer.compare(ser(), a), 0, op.type + ' undo');
      assert.deepEqual(types(ed.redo()), want, op.type + ' redo syncs');
      assert.equal(Buffer.compare(ser(), b), 0, op.type + ' redo');
      return syncs;
  };
  assert.equal(ed.modified, false);
  const w = M.encodeCell({ note: 25, sample: 1, effect: 0, param: 0 });
  assert.deepEqual(Array.from(step({ type: 'cells', cells: [{ pattern: 1, row: 8, channel: 1, word: w }] }, ['cells'])[0].list), [1, 8, 1, w]);
  step({ type: 'insertRow', pattern: 2, row: 60 }, ['cells']);
  step({ type: 'deleteRow', pattern: 0, row: 0, channel: 0 }, ['cells', 'tempo']);
  assert.throws(() => ed.apply({ type: 'removePattern', pattern: 1 }), (e) => e.code === 'pattern_in_use');
  const table = new Uint8Array(128);
  table[1] = 2;
  const os = step({ type: 'orders', orders: table, length: 2, restart: 0 }, ['orders'])[0];
  assert.deepEqual([os.table[1], os.length, os.restart], [2, 2, 0]);
  step({ type: 'removePattern', pattern: 1 }, ['reload']);
  assert.deepEqual([ed.song.patterns.length, ed.song.orders[1]], [2, 1]);
  step({ type: 'addPattern' }, ['reload']);
  step({ type: 'clonePattern', pattern: 0 }, ['reload']);
  assert.deepEqual([ed.song.patterns.length, Array.from(ed.song.patterns[3])], [4, Array.from(ed.song.patterns[0])]);
  step({ type: 'channels', channels: 8 }, ['reload']);
  assert.equal(ed.song.patterns[0].length, 512);
  step({ type: 'name', name: 'Renamed' }, []);
  const pcm = new Int8Array(64).fill(40);
  const ss = step({ type: 'sample', slot: 3, name: 'kick', pcm, volume: 50, finetune: 2, loopStart: 0, loopLength: 2 }, ['sample'])[0];
  assert.deepEqual([ss.slot, ss.pcm.length, ss.volume, ss.finetune, ss.name], [3, 64, 50, 2, 'kick']);
  assert.notEqual(ed.song.samples[2].pcm, pcm, 'the editor keeps its own copy');
  const sp = step({ type: 'sampleProps', slot: 1, volume: 20 }, ['sampleProps'])[0];
  assert.deepEqual([sp.volume, sp.loopLength, sp.finetune], [20, 32, -3]);
  step({ type: 'sampleProps', slot: 1, name: 'lead' }, []);
  const ts = step({ type: 'tempo', speed: 4, bpm: 150 }, ['cells', 'tempo']);
  assert.deepEqual([ts[1].speed, ts[1].bpm, M.initialTempo(ed.song).speed, M.initialTempo(ed.song).bpm], [4, 150, 4, 150]);
  const bs = step({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 1, channel: 2, word: w }] }, { type: 'cells', cells: [{ pattern: 0, row: 2, channel: 3, word: w }] }] }, ['cells']);
  assert.equal(bs[0].list.length, 8);
  const before = ser();
  assert.throws(() => ed.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 3, channel: 0, word: w }] }, { type: 'removePattern', pattern: 0 }] }), (e) => e.code === 'pattern_in_use');
  assert.equal(Buffer.compare(ser(), before), 0, 'a failed batch leaves the song unchanged');
  assert.equal(ed.modified, true);
  ed.markSaved();
  assert.equal(ed.modified, false);
  ed.undo();
  assert.equal(ed.modified, true);
  ed.redo();
  assert.equal(ed.modified, false);
  const small = M.createEditor(M.emptySong(), { historyLimit: 2 });
  for (const n of ['a', 'b', 'c']) small.apply({ type: 'name', name: n });
  assert.ok(small.undo() && small.undo());
  assert.deepEqual([small.undo(), small.song.name], [null, 'a']);
  assert.deepEqual(small.replace(M.emptySong({ channels: 6 })), [{ type: 'reload' }]);
  assert.deepEqual([small.canUndo(), small.canRedo(), small.modified, small.song.channels], [false, false, false, 6]);
}
```

Then insert directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p2aEditor();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `TypeError: M.createEditor is not a function`.

- [ ] **Step 3: Add the editor**

In `ui/js/desktop/apps/synth-studio-tracker-model.js`, insert this block directly above the line `    return { LIMITS, PERIODS, ModError, parse, serialize, validate, signature, emptySong, encodeCell, decodeCell, noteName, initialTempo, setInitialTempo, patternSong };`:

```js
  // ---- editor -------------------------------------------------------------------------------
  // Each apply(op) is one undo step and returns the syncs the host mirrors into the engine.
  // Ops validate before they mutate; a failing batch is rolled back. The internal ops
  // _tempoCells, _insertPattern and _layout only appear as undo inverses.

  const reloadSync = () => ({ type: 'reload' });

  function coalesce(syncs) {
      if (syncs.some((s) => s.type === 'reload')) return [reloadSync()];
      const out = [];
      for (const s of syncs) {
          const prev = out[out.length - 1];
          if (s.type === 'cells' && prev && prev.type === 'cells') {
              const list = new Uint32Array(prev.list.length + s.list.length);
              list.set(prev.list);
              list.set(s.list, prev.list.length);
              out[out.length - 1] = { type: 'cells', list };
          } else {
              out.push(s);
          }
      }
      return out;
  }

  function createEditor(initial, opts) {
      let song = validate(initial);
      const limit = Math.max(1, (opts && opts.historyLimit) || 200);
      let undoStack = [], redoStack = [], counter = 0, current = 0, saved = 0;

      const patternLimit = () => (song.st15 ? LIMITS.patternsMK : LIMITS.patterns);
      const checkPattern = (p) => { if (!isInt(p, 0, song.patterns.length - 1)) fail('bad_value', 'pattern'); };
      const checkSlot = (slot) => { if (!isInt(slot, 1, song.st15 ? 15 : 31)) fail('bad_value', 'slot'); };
      const sampleSync = (slot, s) => ({ type: 'sample', slot, pcm: s.pcm, loopStart: s.loopStart, loopLength: s.loopLength, volume: s.volume, finetune: s.finetune, name: s.name });

      function opCells(cells) {
          if (!Array.isArray(cells)) fail('bad_value', 'cells');
          for (const c of cells) {
              if (!c) fail('bad_value', 'cell');
              checkPattern(c.pattern);
              if (!isInt(c.row, 0, 63) || !isInt(c.channel, 0, song.channels - 1) || !isInt(c.word, 0, 0xffffffff)) fail('bad_value', 'cell');
          }
          const old = cells.map((c) => ({ pattern: c.pattern, row: c.row, channel: c.channel, word: song.patterns[c.pattern][c.row * song.channels + c.channel] }));
          const list = new Uint32Array(cells.length * 4);
          cells.forEach((c, i) => {
              const w = c.word >>> 0;
              song.patterns[c.pattern][c.row * song.channels + c.channel] = w;
              list[i * 4] = c.pattern; list[i * 4 + 1] = c.row; list[i * 4 + 2] = c.channel; list[i * 4 + 3] = w;
          });
          return { syncs: cells.length ? [{ type: 'cells', list }] : [], inverse: { type: 'cells', cells: old.reverse() } };
      }

      function opShift(op, dir) {
          checkPattern(op.pattern);
          if (!isInt(op.row, 0, 63)) fail('bad_value', 'row');
          if (op.channel != null && !isInt(op.channel, 0, song.channels - 1)) fail('bad_value', 'channel');
          const ch = song.channels, pat = song.patterns[op.pattern], cells = [];
          const chans = op.channel == null ? Array.from({ length: ch }, (_, i) => i) : [op.channel];
          for (const c of chans) {
              for (let r = op.row; r < 64; r++) {
                  let w;
                  if (dir > 0) w = r === op.row ? 0 : pat[(r - 1) * ch + c];
                  else w = r === 63 ? 0 : pat[(r + 1) * ch + c];
                  if (w !== pat[r * ch + c]) cells.push({ pattern: op.pattern, row: r, channel: c, word: w });
              }
          }
          return opCells(cells);
      }

      function opOrders(op) {
          const t = op.orders;
          if (!(t instanceof Uint8Array) || t.length !== 128) fail('bad_value', 'orders');
          if (!isInt(op.length, 1, 128) || !isInt(op.restart, 0, 255)) fail('bad_value', 'length or restart');
          let top = 0;
          for (let i = 0; i < 128; i++) {
              if (t[i] >= song.patterns.length) fail('order_pattern_missing', String(i));
              if (t[i] > top) top = t[i];
          }
          if (op.length === 128 && top < song.patterns.length - 1) fail('unreferenced_pattern');
          const inverse = { type: 'orders', orders: Uint8Array.from(song.orders), length: song.length, restart: song.restart };
          song.orders = Uint8Array.from(t);
          song.length = op.length;
          song.restart = op.restart;
          return { syncs: [{ type: 'orders', table: Uint8Array.from(t), length: op.length, restart: op.restart }], inverse };
      }

      function opAppend(words) {
          if (song.patterns.length >= patternLimit()) fail('too_many_patterns');
          if (song.length === 128) fail('unreferenced_pattern');
          song.patterns.push(words);
          return { syncs: [reloadSync()], inverse: { type: 'removePattern', pattern: song.patterns.length - 1 } };
      }

      function opRemove(p) {
          checkPattern(p);
          if (song.patterns.length < 2) fail('bad_value', 'last pattern');
          for (let i = 0; i < song.length; i++) if (song.orders[i] === p) fail('pattern_in_use', String(i));
          const inverse = { type: '_insertPattern', pattern: p, words: song.patterns[p], orders: Uint8Array.from(song.orders) };
          song.patterns.splice(p, 1);
          for (let i = 0; i < 128; i++) {
              if (song.orders[i] > p) song.orders[i]--;
              else if (song.orders[i] === p) song.orders[i] = 0;
          }
          return { syncs: [reloadSync()], inverse };
      }

      function opInsert(op) {
          song.patterns.splice(op.pattern, 0, op.words);
          song.orders = Uint8Array.from(op.orders);
          return { syncs: [reloadSync()], inverse: { type: 'removePattern', pattern: op.pattern } };
      }

      function opChannels(n) {
          if (n !== 4 && n !== 6 && n !== 8) fail('too_many_channels', String(n));
          if (n === song.channels) return { syncs: [], inverse: { type: 'channels', channels: n } };
          const inverse = { type: '_layout', channels: song.channels, st15: song.st15, patterns: song.patterns };
          const old = song.channels, keep = Math.min(old, n);
          song.patterns = song.patterns.map((pat) => {
              const out = new Uint32Array(64 * n);
              for (let r = 0; r < 64; r++) for (let c = 0; c < keep; c++) out[r * n + c] = pat[r * old + c];
              return out;
          });
          song.channels = n;
          if (n !== 4) song.st15 = false;
          return { syncs: [reloadSync()], inverse };
      }

      function opLayout(op) {
          const inverse = { type: '_layout', channels: song.channels, st15: song.st15, patterns: song.patterns };
          song.channels = op.channels;
          song.st15 = op.st15;
          song.patterns = op.patterns;
          return { syncs: [reloadSync()], inverse };
      }

      function opName(name) {
          if (typeof name !== 'string' || name.length > LIMITS.nameChars) fail('bad_value', 'name');
          const inverse = { type: 'name', name: song.name };
          song.name = name;
          return { syncs: [], inverse };
      }

      function opSample(op) {
          checkSlot(op.slot);
          const next = {
              name: op.name == null ? '' : op.name, pcm: op.pcm instanceof Int8Array ? new Int8Array(op.pcm) : op.pcm,
              volume: op.volume, finetune: op.finetune, loopStart: op.loopStart, loopLength: op.loopLength
          };
          validateSample(next, op.slot, song.st15);
          const prev = song.samples[op.slot - 1];
          song.samples[op.slot - 1] = next;
          return { syncs: [sampleSync(op.slot, next)], inverse: Object.assign({ type: 'sample', slot: op.slot }, prev) };
      }

      function opSampleProps(op) {
          checkSlot(op.slot);
          const prev = song.samples[op.slot - 1];
          const keys = ['name', 'volume', 'finetune', 'loopStart', 'loopLength'].filter((k) => op[k] !== undefined);
          const next = Object.assign({}, prev);
          for (const k of keys) next[k] = op[k];
          validateSample(next, op.slot, song.st15);
          const inverse = { type: 'sampleProps', slot: op.slot };
          for (const k of keys) inverse[k] = prev[k];
          song.samples[op.slot - 1] = next;
          const audible = keys.some((k) => k !== 'name');
          return {
              syncs: audible ? [{ type: 'sampleProps', slot: op.slot, loopStart: next.loopStart, loopLength: next.loopLength, volume: next.volume, finetune: next.finetune }] : [],
              inverse
          };
      }

      function opTempoCells(cells, speed, bpm) {
          if (!isInt(speed, 1, 31) || !isInt(bpm, 32, 255)) fail('bad_value', 'tempo');
          const before = initialTempo(song);
          const r = opCells(cells);
          return { syncs: r.syncs.concat([{ type: 'tempo', speed, bpm }]), inverse: { type: '_tempoCells', cells: r.inverse.cells, speed: before.speed, bpm: before.bpm } };
      }

      function opBatch(ops) {
          if (!Array.isArray(ops)) fail('bad_value', 'batch');
          const done = [];
          let syncs = [];
          try {
              for (const o of ops) {
                  const r = run(o);
                  done.push(r.inverse);
                  syncs = syncs.concat(r.syncs);
              }
          } catch (err) {
              for (let i = done.length - 1; i >= 0; i--) run(done[i]);
              throw err;
          }
          return { syncs: coalesce(syncs), inverse: { type: 'batch', ops: done.reverse() } };
      }

      function run(op) {
          if (!op || typeof op.type !== 'string') fail('bad_value', 'op');
          switch (op.type) {
              case 'cells': return opCells(op.cells);
              case 'insertRow': return opShift(op, 1);
              case 'deleteRow': return opShift(op, -1);
              case 'orders': return opOrders(op);
              case 'addPattern': return opAppend(new Uint32Array(64 * song.channels));
              case 'clonePattern': checkPattern(op.pattern); return opAppend(Uint32Array.from(song.patterns[op.pattern]));
              case 'removePattern': return opRemove(op.pattern);
              case 'channels': return opChannels(op.channels);
              case 'name': return opName(op.name);
              case 'sample': return opSample(op);
              case 'sampleProps': return opSampleProps(op);
              case 'tempo': return opTempoCells(setInitialTempo(song, op.speed, op.bpm), op.speed, op.bpm);
              case 'batch': return opBatch(op.ops);
              case '_tempoCells': return opTempoCells(op.cells, op.speed, op.bpm);
              case '_insertPattern': return opInsert(op);
              case '_layout': return opLayout(op);
              default: return fail('bad_value', 'op ' + op.type);
          }
      }

      // Keeps the engine's default speed/BPM equal to initialTempo(song) after any op.
      function step(op) {
          const t0 = initialTempo(song);
          const r = run(op);
          const syncs = coalesce(r.syncs);
          if (!(syncs.length === 1 && syncs[0].type === 'reload')) {
              const t1 = initialTempo(song);
              if ((t0.speed !== t1.speed || t0.bpm !== t1.bpm) && !syncs.some((s) => s.type === 'tempo')) syncs.push({ type: 'tempo', speed: t1.speed, bpm: t1.bpm });
          }
          return { syncs, inverse: r.inverse };
      }

      return {
          get song() { return song; },
          apply(op) {
              const r = step(op);
              undoStack.push({ inverse: r.inverse, prev: current });
              if (undoStack.length > limit) undoStack.shift();
              redoStack = [];
              current = ++counter;
              return r.syncs;
          },
          undo() {
              const e = undoStack.pop();
              if (!e) return null;
              const r = step(e.inverse);
              redoStack.push({ inverse: r.inverse, next: current });
              current = e.prev;
              return r.syncs;
          },
          redo() {
              const e = redoStack.pop();
              if (!e) return null;
              const r = step(e.inverse);
              undoStack.push({ inverse: r.inverse, prev: current });
              current = e.next;
              return r.syncs;
          },
          canUndo() { return undoStack.length > 0; },
          canRedo() { return redoStack.length > 0; },
          get modified() { return current !== saved; },
          markSaved() { saved = current; },
          replace(next) {
              song = validate(next);
              undoStack = [];
              redoStack = [];
              current = ++counter;
              saved = current;
              return [reloadSync()];
          }
      };
  }

```

Then replace the line

```js
  return { LIMITS, PERIODS, ModError, parse, serialize, validate, signature, emptySong, encodeCell, decodeCell, noteName, initialTempo, setInitialTempo, patternSong };
```

with

```js
  return { LIMITS, PERIODS, ModError, parse, serialize, validate, signature, emptySong, encodeCell, decodeCell, noteName, initialTempo, setInitialTempo, patternSong, createEditor };
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 5: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-model.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false.

- [ ] **Step 6: Commit**

Run: `git commit -m "feat(tracker): undoable MOD editor ops with engine syncs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 3: Render worker and host

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-worker.js`, `ui/js/desktop/apps/synth-studio-tracker-host.js`
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p2aWorker`: the real worker file runs in Node behind a fake `Worker` and is driven by `Host.renderer()`)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
// A Worker stand-in that runs the real worker file in-process with a tiny `self` shim.
class P2aFakeWorker {
  constructor(url) {
      assert.match(String(url), /synth-studio-tracker-worker\.js/);
      this.onmessage = null;
      this.onerror = null;
      this.dead = false;
      const shim = {
          importScripts: (u) => { assert.match(String(u), /synth-studio-tracker-abi\.js/); shim.SynthStudioTrackerAbi = Abi; },
          postMessage: (msg) => { if (!this.dead) setImmediate(() => this.onmessage && this.onmessage({ data: msg })); },
          close: () => { this.dead = true; }
      };
      new Function('self', fs.readFileSync(P2A_DIR + 'worker.js', 'utf8'))(shim);
      this.shim = shim;
  }
  postMessage(msg) { if (!this.dead) setImmediate(() => this.shim.onmessage({ data: msg })); }
  terminate() { this.dead = true; }
}

async function p2aWorker() {
  const Host = p2aLoad('host');
  const M = p2aLoad('model');
  const restore = p2aSwap({
      fetch: async (url) => new Response(fs.readFileSync('ui' + String(url).split('?')[0])),
      Worker: P2aFakeWorker
  });
  const rend = Host.renderer();
  try {
      assert.equal(Host.renderer(), rend, 'one shared renderer');
      const mod = M.serialize(M.parse(buildTestMod()));
      const req = { engine: 'openmpt', bytes: mod, flags: Abi.LOAD.EDITOR, maxSeconds: 3 };
      const a = await rend.render(req);
      const b = await rend.render(req);
      const wa = Buffer.from(a.wav), wb = Buffer.from(b.wav);
      assert.deepEqual([a.rate, a.frames, wa.length], [44100, 3 * 44100, 44 + 3 * 44100 * 4]);
      assert.deepEqual([wa.toString('latin1', 0, 4), wa.toString('latin1', 8, 16), wa.readUInt16LE(22), wa.readUInt32LE(24), wa.readUInt16LE(34)], ['RIFF', 'WAVEfmt ', 2, 44100, 16]);
      assert.equal(Buffer.compare(wa, wb), 0, 'byte-identical WAV from the same input');
      assert.ok(wa.subarray(44).some((x) => x !== 0), 'WAV is not silent');
      assert.ok(a.info.editable);
      assert.equal(await rend.probe(mod), 1);
      await assert.rejects(rend.render({ engine: 'openmpt', bytes: NOT_A_MODULE }), (e) => e.code === 30 && e.engineCode === Abi.ERR.FORMAT);
      const ctx = { createBuffer: (n, len, rate) => { const d = [new Float32Array(len), new Float32Array(len)]; return { numberOfChannels: n, length: len, sampleRate: rate, getChannelData: (i) => d[i] }; } };
      const buf = Host.wavToBuffer(ctx, a.wav);
      assert.deepEqual([buf.length, buf.sampleRate, buf.getChannelData(0)[1000]], [a.frames, 44100, wa.readInt16LE(44 + 4000) / 32768]);
      assert.equal(Host.clipKey({ audio: { kind: 'tracker', mode: 'song', start: 0, end: 4, song: 'QUJD' } }), 'tracker|song|0|4|QUJD');
      assert.equal(Host.clipKey({ audio: { kind: 'rb338', mode: 'song' } }), '');
  } finally {
      rend.close();
      restore();
  }
}
```

Then insert directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p2aWorker();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-host.js'`.

- [ ] **Step 3: Write the worker**

Create `ui/js/desktop/apps/synth-studio-tracker-worker.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker: classic render Worker (plan 0 contract d). Deterministic offline WAV
// renders, probes and info reads, each request in a fresh engine instance from the compiled module.
//   main -> worker: init{abiUrl} engine{engine, module|bytes, extra?}
//                   render{id, engine, bytes, flags, subsong, speed?, bpm?, maxSeconds, ctl, files, name}
//                   probe{id, bytes} info{id, engine, bytes, flags, files, name} close
//   worker -> main: ready{} engineReady{engine} rendered{id, wav, frames, rate, info} probed{id, result}
//                   info{id, info} failed{id, code, engineCode, engine?, message?}
// Codes: 10 engine/ABI, 20 engine not sent, 21 trap, 30 load failed, 31 operation failed.
// Plan 5 adds handlers.discover. Only `self` is referenced, so Node tests load the file with a shim.
(function (self) {
  'use strict';

  const RATE = 44100;
  const BLOCK = 4096;
  const modules = new Map(); // engine name -> {module, extra: Uint8Array|null, shared: Engine|null}
  let Abi = null;

  class Failure {
      constructor(code, engineCode) { this.code = code; this.engineCode = engineCode || 0; }
  }

  const post = (msg, transfer) => self.postMessage(msg, transfer || []);
  const u8 = (data) => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  const clampInt = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

  function record(name) {
      const rec = modules.get(String(name || ''));
      if (!rec || !Abi) throw new Failure(20, 0);
      return rec;
  }

  // A fresh instance per request keeps renders byte-identical: the WASI shim's PRNG seed and the
  // engine heap start from the same state every time.
  function open(name) {
      const rec = record(name);
      const eng = Abi.instantiateSync(rec.module);
      const h = eng.create(RATE);
      if (rec.extra) eng.addFile(h, 'uade-players.bin', rec.extra);
      return { eng, h };
  }

  function loadInto(eng, h, d) {
      try {
          if (eng.name === 'uade') {
              eng.clearFiles(h);
              for (const f of d.files || []) eng.addFile(h, String(f.name || ''), u8(f.bytes));
              eng.setFilename(h, String(d.name || 'module'));
          }
          eng.load(h, u8(d.bytes), d.flags | 0);
      } catch (err) {
          if (err instanceof Abi.TkError) throw new Failure(30, err.code);
          throw err;
      }
  }

  function writeHeader(dv, frames) {
      const data = frames * 4;
      const tag = (o, s) => { for (let i = 0; i < 4; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
      tag(0, 'RIFF'); dv.setUint32(4, 36 + data, true); tag(8, 'WAVE'); tag(12, 'fmt ');
      dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 2, true); dv.setUint32(24, RATE, true);
      dv.setUint32(28, RATE * 4, true); dv.setUint16(32, 4, true); dv.setUint16(34, 16, true);
      tag(36, 'data'); dv.setUint32(40, data, true);
  }

  // Plays until the engine reports the end (LOOP=0 and MAX_SECONDS guarantee it); 16-bit stereo.
  function renderPcm(eng, h) {
      const blocks = [];
      let frames = 0;
      for (;;) {
          const r = eng.render(h, BLOCK);
          if (r.frames > 0) {
              const n = r.frames * 2;
              const block = new Uint8Array(n * 2);
              const dv = new DataView(block.buffer);
              const src = r.data;
              for (let i = 0; i < n; i++) {
                  const v = Math.round(src[i] * 32767);
                  dv.setInt16(i * 2, v > 32767 ? 32767 : v < -32768 ? -32768 : v, true);
              }
              blocks.push(block);
              frames += r.frames;
          }
          if (r.frames < BLOCK) break;
      }
      const wav = new Uint8Array(44 + frames * 4);
      writeHeader(new DataView(wav.buffer), frames);
      let off = 44;
      for (const b of blocks) { wav.set(b, off); off += b.length; }
      return { wav, frames };
  }

  function renderRequest(d) {
      const { eng, h } = open(d.engine);
      try {
          eng.setCtl(h, Abi.CTL.LOOP, 0);
          eng.setCtl(h, Abi.CTL.MAX_SECONDS, clampInt(d.maxSeconds, 1, 86400, 900));
          for (const pair of Array.isArray(d.ctl) ? d.ctl : []) eng.setCtl(h, pair[0], pair[1]);
          loadInto(eng, h, d);
          eng.selectSubsong(h, d.subsong | 0);
          if (d.speed && d.bpm) eng.setInitialTempo(h, d.speed, d.bpm);
          const info = Abi.readInfo(eng, h);
          eng.setPlaying(h, true);
          const out = renderPcm(eng, h);
          return { wav: out.wav, frames: out.frames, info };
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  const handlers = {
      init(d) {
          try {
              self.importScripts(String(d.abiUrl || ''));
              Abi = self.SynthStudioTrackerAbi || null;
              if (!Abi) throw new Error('SynthStudioTrackerAbi missing');
              post({ type: 'ready' });
          } catch (_err) {
              post({ type: 'failed', id: null, code: 10, engineCode: 0 });
          }
      },
      engine(d) {
          const name = String(d.engine || '');
          try {
              if (!Abi) throw new Failure(20, 0);
              const module = d.module || new WebAssembly.Module(u8(d.bytes));
              const probe = Abi.instantiateSync(module);
              if (probe.name !== name) throw new Abi.TkError(Abi.ERR.ABI, 'engine ' + name);
              modules.set(name, { module, extra: d.extra ? u8(d.extra).slice() : null, shared: probe });
              post({ type: 'engineReady', engine: name });
          } catch (err) {
              modules.delete(name);
              post({ type: 'failed', id: null, code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, engine: name });
          }
      },
      render(d) {
          const r = renderRequest(d);
          post({ type: 'rendered', id: d.id, wav: r.wav.buffer, frames: r.frames, rate: RATE, info: r.info }, [r.wav.buffer]);
      },
      probe(d) {
          const rec = record('openmpt');
          if (!rec.shared) rec.shared = Abi.instantiateSync(rec.module);
          post({ type: 'probed', id: d.id, result: rec.shared.probe(u8(d.bytes)) });
      },
      info(d) {
          const { eng, h } = open(d.engine);
          try {
              loadInto(eng, h, d);
              post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) });
          } finally {
              try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
          }
      },
      close() { self.close(); }
  };

  function fail(d, err) {
      const id = d.id === undefined ? null : d.id;
      if (err instanceof Failure) post({ type: 'failed', id, code: err.code, engineCode: err.engineCode });
      else if (Abi && err instanceof Abi.TkError) post({ type: 'failed', id, code: 31, engineCode: err.code });
      else {
          for (const rec of modules.values()) rec.shared = null;
          post({ type: 'failed', id, code: 21, engineCode: 0, message: String((err && err.message) || err) });
      }
  }

  self.SynthStudioTrackerWorker = { RATE, handlers, renderRequest };
  self.onmessage = (e) => {
      const d = e && e.data;
      if (!d || typeof d.type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, d.type)) return;
      try { handlers[d.type](d); } catch (err) { fail(d, err); }
  };
})(self);
```

- [ ] **Step 4: Write the host**

Create `ui/js/desktop/apps/synth-studio-tracker-host.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker host (plan 0 contract f): versioned asset URLs, lazily compiled engines,
// the AudioContext factory, the live AudioWorklet engine (LiveEngine) and the shared offline
// render Worker. Plan 4 adds detectEngines and plan 6 adds clips, both directly above the final
// return and in its export object.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerHost = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const ASSETS = Object.freeze({
      abi: '/js/desktop/apps/synth-studio-tracker-abi.js',
      worklet: '/js/desktop/apps/synth-studio-tracker-worklet.js',
      worker: '/js/desktop/apps/synth-studio-tracker-worker.js',
      manifest: '/js/vendor/tracker/manifest.json',
      engines: Object.freeze({ openmpt: '/js/vendor/tracker/openmpt.wasm', hvl: '/js/vendor/tracker/hvl.wasm', uade: '/js/vendor/tracker/uade.wasm' }),
      uadePlayers: '/js/vendor/tracker/uade-players.bin',
      st: '/js/vendor/tracker/st/',
      demos: '/js/desktop/apps/tracker-demos/'
  });
  const RATE = 44100;
  const RENDER_IDLE_MS = 30000;

  function versioned(url) {
      const lazy = root.AuraLazyAssets;
      if (lazy && typeof lazy.versionedURL === 'function') return lazy.versionedURL(url);
      return url + '?v=' + encodeURIComponent(root.BUILD_VERSION || 'dev');
  }

  function toU8(data) {
      if (data instanceof Uint8Array) return data;
      if (data instanceof ArrayBuffer) return new Uint8Array(data);
      if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return Uint8Array.from(data || []);
  }
  const copyBuf = (data) => toU8(data).slice().buffer;

  function tkError(code, engineCode, op) {
      const err = new Error('tracker ' + op + ' failed: ' + code + (engineCode ? ' (' + engineCode + ')' : ''));
      err.code = code;
      err.engineCode = engineCode || 0;
      err.op = op;
      return err;
  }

  // ---- assets -------------------------------------------------------------------------------

  const assetCache = new Map();

  async function fetchBytes(url) {
      const res = await root.fetch(versioned(url));
      if (!res.ok) throw new Error('tracker asset ' + url + ' failed: ' + res.status);
      return res.arrayBuffer();
  }

  function assets(engine) {
      const name = String(engine || '');
      if (!ASSETS.engines[name]) return Promise.reject(new Error('unknown tracker engine ' + name));
      if (assetCache.has(name)) return assetCache.get(name);
      const p = (async () => {
          const [bytes, extra] = await Promise.all([
              fetchBytes(ASSETS.engines[name]),
              name === 'uade' ? fetchBytes(ASSETS.uadePlayers) : Promise.resolve(null)
          ]);
          const module = await WebAssembly.compile(bytes);
          return { module, bytes, extra };
      })();
      assetCache.set(name, p);
      p.catch(() => { if (assetCache.get(name) === p) assetCache.delete(name); });
      return p;
  }

  // Posts the compiled module; browsers that cannot clone it get the bytes (DataCloneError).
  function postWithModule(target, msg, a) {
      try {
          target.postMessage(Object.assign({}, msg, { module: a.module }));
      } catch (err) {
          if (!err || err.name !== 'DataCloneError') throw err;
          target.postMessage(Object.assign({}, msg, { bytes: a.bytes }));
      }
  }

  // ---- AudioContext and the live engine -----------------------------------------------------

  // Synchronous: call it inside the user gesture.
  function createContext() {
      const Ctor = root.AudioContext || root.webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio is not available');
      try {
          return new Ctor({ sampleRate: RATE, latencyHint: 'interactive' });
      } catch (_err) {
          return new Ctor({ latencyHint: 'interactive' });
      }
  }

  const moduleLoads = new WeakMap();
  function addModules(context) {
      let p = moduleLoads.get(context);
      if (!p) {
          p = context.audioWorklet.addModule(versioned(ASSETS.abi)).then(() => context.audioWorklet.addModule(versioned(ASSETS.worklet)));
          moduleLoads.set(context, p);
          p.catch(() => { if (moduleLoads.get(context) === p) moduleLoads.delete(context); });
      }
      return p;
  }

  // Callbacks: onSnapshot(snap), onEnded(), onCrash(message), onError(code, {engineCode, op}).
  // close() leaves the AudioContext open; the caller owns it.
  function live(context, opts) {
      const o = opts || {};
      const engine = String(o.engine || 'openmpt');
      const output = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      output.connect(analyser);
      analyser.connect(context.destination);

      let node = null, closed = false, failed = null, nextId = 1;
      let last = null, playing = false, loopPattern = -1;
      const pendingOut = [];
      const waiting = new Map();
      let readySettled = false, readyResolve, readyReject;
      const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
      ready.catch(() => { /* surfaced through onError/onCrash as well */ });

      const settleReady = (ok, value) => {
          if (readySettled) return;
          readySettled = true;
          if (ok) readyResolve(); else readyReject(value);
      };
      const rejectAll = (err) => {
          const list = Array.from(waiting.values());
          waiting.clear();
          for (const w of list) w.reject(err);
      };
      const markFailed = (err) => {
          if (!failed) failed = err;
          pendingOut.length = 0;
          settleReady(false, err);
          rejectAll(err);
      };
      const post = (msg, transfer) => {
          if (closed || failed) return;
          if (!node) pendingOut.push([msg, transfer]);
          else node.port.postMessage(msg, transfer || []);
      };
      const request = (type, extra, transfer) => new Promise((resolve, reject) => {
          if (closed) { reject(new Error('tracker engine closed')); return; }
          if (failed) { reject(failed); return; }
          const id = nextId++;
          waiting.set(id, { resolve, reject });
          post(Object.assign({ type, id }, extra || {}), transfer);
      });
      const settle = (id, ok, value) => {
          const w = waiting.get(id);
          if (!w) return false;
          waiting.delete(id);
          if (ok) w.resolve(value); else w.reject(value);
          return true;
      };

      const onMessage = (e) => {
          const d = e.data;
          if (!d) return;
          switch (d.type) {
              case 'ready': settleReady(true); break;
              case 'snap': last = d; playing = !!d.playing; if (o.onSnapshot) o.onSnapshot(d); break;
              case 'ended': playing = false; if (o.onEnded) o.onEnded(); break;
              case 'loaded':
                  if (d.ok) settle(d.id, true, d.info);
                  else settle(d.id, false, tkError(d.code, d.engineCode, 'load'));
                  break;
              case 'patternText': settle(d.id, true, d.rows); break;
              case 'info': settle(d.id, true, d.info); break;
              case 'error': {
                  const err = tkError(d.code, d.engineCode, d.op || 'engine');
                  if (d.id != null && settle(d.id, false, err)) break;
                  if (d.code === 10) markFailed(err);
                  if (o.onError) o.onError(d.code, { engineCode: d.engineCode || 0, op: d.op || '' });
                  break;
              }
              case 'crash': {
                  const err = new Error(d.message || 'tracker engine crashed');
                  err.code = 21;
                  markFailed(err);
                  if (o.onCrash) o.onCrash(d.message || 'crash');
                  break;
              }
              default: break;
          }
      };

      const boot = (async () => {
          const [a] = await Promise.all([assets(engine), addModules(context)]);
          if (closed) return;
          node = new root.AudioWorkletNode(context, 'aurago-tracker', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
          node.port.onmessage = onMessage;
          node.onprocessorerror = () => {
              if (closed) return;
              const err = new Error('tracker worklet processor error');
              err.code = 21;
              markFailed(err);
              if (o.onCrash) o.onCrash(err.message);
          };
          node.connect(output);
          postWithModule(node.port, { type: 'init', engine, extra: a.extra }, a);
          for (const [msg, transfer] of pendingOut.splice(0)) node.port.postMessage(msg, transfer || []);
      })();
      boot.catch((err) => {
          if (closed) return;
          const e = err instanceof Error ? err : new Error(String(err));
          if (e.code == null) e.code = 10;
          markFailed(e);
          if (o.onError) o.onError(10, { engineCode: 0, op: 'boot' });
      });

      // Structural edits: reload the serialized song at the last position, keep playing state and
      // an active pattern loop.
      function reload(editor) {
          const Model = root.SynthStudioTrackerModel;
          if (!editor || !Model) return Promise.reject(new Error('tracker model unavailable'));
          let bytes;
          try { bytes = Model.serialize(editor.song); } catch (err) { return Promise.reject(err); }
          const wasPlaying = playing, loopP = loopPattern;
          const position = last ? { order: last.order, row: last.row } : null;
          const done = api.load(bytes, { flags: 1, position, play: wasPlaying });
          if (wasPlaying && loopP >= 0 && loopP < editor.song.patterns.length) api.playPattern(loopP, last ? last.row : 0);
          return done;
      }

      const api = {
          engine, ready, output, analyser,
          load(bytes, options) {
              const p = options || {};
              const transfer = [];
              const buf = copyBuf(bytes);
              transfer.push(buf);
              const files = (p.files || []).map((f) => { const b = copyBuf(f.bytes); transfer.push(b); return { name: String(f.name || ''), bytes: b }; });
              loopPattern = -1;
              playing = !!p.play;
              const msg = { bytes: buf, flags: p.flags | 0, name: p.name ? String(p.name) : '', files, play: !!p.play };
              if (p.position) msg.position = { order: p.position.order | 0, row: p.position.row | 0 };
              return request('load', msg, transfer);
          },
          play() { playing = true; post({ type: 'play' }); },
          pause() { playing = false; post({ type: 'pause' }); },
          stop() { playing = false; loopPattern = -1; post({ type: 'stop' }); },
          seek(seconds) { post({ type: 'seek', seconds: Number(seconds) || 0 }); },
          setPosition(order, row) { post({ type: 'position', order: order | 0, row: row | 0 }); },
          selectSubsong(n) { loopPattern = -1; post({ type: 'subsong', n: n | 0 }); },
          setCtl(ctl, value) { post({ type: 'ctl', ctl: ctl | 0, value: value | 0 }); },
          mute(channel, on) { post({ type: 'mute', channel: channel | 0, mute: !!on }); },
          applySync(sync, editor) {
              if (!sync) return undefined;
              switch (sync.type) {
                  case 'cells': { const list = Uint32Array.from(sync.list); post({ type: 'cells', list }, [list.buffer]); return undefined; }
                  case 'orders': {
                      const table = new Uint8Array(128);
                      table.set(toU8(sync.table).subarray(0, 128));
                      post({ type: 'orders', table, length: sync.length | 0, restart: sync.restart | 0 }, [table.buffer]);
                      return undefined;
                  }
                  case 'sample': {
                      const pcm = Int8Array.from(sync.pcm);
                      post({ type: 'sample', slot: sync.slot | 0, pcm, loopStart: sync.loopStart | 0, loopLength: sync.loopLength | 0, volume: sync.volume | 0, finetune: sync.finetune | 0, name: sync.name || '' }, [pcm.buffer]);
                      return undefined;
                  }
                  case 'sampleProps':
                      post({ type: 'sampleProps', slot: sync.slot | 0, loopStart: sync.loopStart | 0, loopLength: sync.loopLength | 0, volume: sync.volume | 0, finetune: sync.finetune | 0 });
                      return undefined;
                  case 'tempo': post({ type: 'tempo', speed: sync.speed | 0, bpm: sync.bpm | 0 }); return undefined;
                  case 'reload': return reload(editor);
                  default: return undefined;
              }
          },
          playPattern(pattern, row) {
              loopPattern = pattern | 0;
              if (loopPattern >= 0) playing = true;
              post({ type: 'playPattern', pattern: pattern | 0, row: row | 0 });
          },
          noteOn(key, sample, note, volume) { post({ type: 'noteOn', key: String(key), sample: sample | 0, note: note | 0, volume: volume == null ? 1 : Number(volume) }); },
          noteOff(key) { post({ type: 'noteOff', key: String(key) }); },
          setTempo(speed, bpm) { post({ type: 'tempo', speed: speed | 0, bpm: bpm | 0 }); },
          patternText(p) { return request('patternText', { pattern: p | 0 }); },
          info() { return request('info'); },
          setVolume(v) { output.gain.value = Math.max(0, Math.min(1, Number(v) || 0)); },
          close() {
              if (closed) return;
              try { if (node) node.port.postMessage({ type: 'close' }); } catch (_err) { /* port already gone */ }
              closed = true;
              const err = new Error('tracker engine closed');
              rejectAll(err);
              settleReady(false, err);
              if (node) {
                  node.port.onmessage = null;
                  node.onprocessorerror = null;
                  try { node.disconnect(); } catch (_err) { /* already disconnected */ }
              }
              try { output.disconnect(); } catch (_err) { /* already disconnected */ }
              try { analyser.disconnect(); } catch (_err) { /* already disconnected */ }
          }
      };
      return api;
  }

  // ---- shared offline renderer ----------------------------------------------------------------

  let shared = null;
  function renderer() {
      if (!shared) shared = createRenderer();
      return shared;
  }

  // One lazy classic Worker; terminated after 30 s without requests and restarted on demand.
  // close() terminates it now; the renderer stays usable.
  function createRenderer() {
      let worker = null, up = null, upWait = null, idle = null, busy = 0, nextId = 1;
      const waiting = new Map();
      const engines = new Map();
      const engineWait = new Map();

      const teardown = (err) => {
          const w = worker;
          worker = null;
          up = null;
          if (idle) { root.clearTimeout(idle); idle = null; }
          if (w) {
              w.onmessage = null;
              w.onerror = null;
              try { w.terminate(); } catch (_err) { /* already gone */ }
          }
          if (upWait) { upWait.reject(err); upWait = null; }
          for (const q of engineWait.values()) q.reject(err);
          engineWait.clear();
          engines.clear();
          const list = Array.from(waiting.values());
          waiting.clear();
          for (const q of list) q.reject(err);
      };

      const onMessage = (w) => (e) => {
          if (worker !== w) return;
          const d = e.data;
          if (!d) return;
          if (d.type === 'ready') { if (upWait) { upWait.resolve(); upWait = null; } return; }
          if (d.type === 'engineReady') {
              const q = engineWait.get(d.engine);
              if (q) { engineWait.delete(d.engine); q.resolve(); }
              return;
          }
          if (d.type === 'failed' && d.id == null) {
              const err = tkError(d.code, d.engineCode, 'engine');
              if (d.engine && engineWait.has(d.engine)) {
                  const q = engineWait.get(d.engine);
                  engineWait.delete(d.engine);
                  q.reject(err);
              } else if (upWait) {
                  upWait.reject(err);
                  upWait = null;
              }
              return;
          }
          const q = waiting.get(d.id);
          if (!q) return;
          waiting.delete(d.id);
          if (d.type === 'failed') q.reject(tkError(d.code, d.engineCode, 'render'));
          else if (d.type === 'rendered') q.resolve({ wav: d.wav, frames: d.frames, rate: d.rate, info: d.info });
          else if (d.type === 'probed') q.resolve(d.result);
          else if (d.type === 'info') q.resolve(d.info);
          else q.resolve(d);
      };

      const start = () => {
          if (up) return up;
          const w = new root.Worker(versioned(ASSETS.worker));
          worker = w;
          up = new Promise((resolve, reject) => { upWait = { resolve, reject }; });
          up.catch(() => { /* surfaced through the awaiting caller */ });
          w.onmessage = onMessage(w);
          w.onerror = (ev) => { if (worker === w) teardown(new Error((ev && ev.message) || 'tracker worker error')); };
          w.postMessage({ type: 'init', abiUrl: versioned(ASSETS.abi) });
          return up;
      };

      const ensureEngine = (name) => {
          if (engines.has(name)) return engines.get(name);
          const p = (async () => {
              const a = await assets(name);
              await start();
              const w = worker;
              if (!w) throw new Error('tracker renderer closed');
              const done = new Promise((resolve, reject) => engineWait.set(name, { resolve, reject }));
              postWithModule(w, { type: 'engine', engine: name, extra: a.extra }, a);
              await done;
          })();
          engines.set(name, p);
          p.catch(() => { if (engines.get(name) === p) engines.delete(name); });
          return p;
      };

      const call = async (engine, msg, transfer) => {
          busy++;
          if (idle) { root.clearTimeout(idle); idle = null; }
          try {
              await ensureEngine(engine);
              const w = worker;
              if (!w) throw new Error('tracker renderer closed');
              return await new Promise((resolve, reject) => {
                  const id = nextId++;
                  waiting.set(id, { resolve, reject });
                  try { w.postMessage(Object.assign({ id }, msg), transfer); } catch (err) { waiting.delete(id); reject(err); }
              });
          } finally {
              busy--;
              if (busy === 0 && worker) {
                  idle = root.setTimeout(() => { idle = null; if (busy === 0) teardown(new Error('tracker renderer idle')); }, RENDER_IDLE_MS);
                  if (idle && typeof idle.unref === 'function') idle.unref();
              }
          }
      };

      const loadFields = (r, transfer) => {
          const bytes = copyBuf(r.bytes);
          transfer.push(bytes);
          const files = (r.files || []).map((f) => { const b = copyBuf(f.bytes); transfer.push(b); return { name: String(f.name || ''), bytes: b }; });
          return { engine: String(r.engine || 'openmpt'), bytes, flags: r.flags | 0, files, name: r.name ? String(r.name) : '' };
      };

      return {
          render(req) {
              const r = req || {};
              const transfer = [];
              const msg = Object.assign({ type: 'render', subsong: r.subsong | 0, maxSeconds: r.maxSeconds || 900, ctl: Array.isArray(r.ctl) ? r.ctl : [] }, loadFields(r, transfer));
              if (r.speed && r.bpm) { msg.speed = r.speed | 0; msg.bpm = r.bpm | 0; }
              return call(msg.engine, msg, transfer);
          },
          probe(bytes) {
              const b = copyBuf(bytes);
              return call('openmpt', { type: 'probe', bytes: b }, [b]);
          },
          info(req) {
              const transfer = [];
              const msg = Object.assign({ type: 'info' }, loadFields(req || {}, transfer));
              return call(msg.engine, msg, transfer);
          },
          close() { teardown(new Error('tracker renderer closed')); }
      };
  }

  // ---- helpers for audio clips ----------------------------------------------------------------

  function wavToBuffer(context, wav) {
      const dv = new DataView(wav instanceof ArrayBuffer ? wav : copyBuf(wav));
      const rate = dv.byteLength >= 44 ? dv.getUint32(24, true) : RATE;
      const frames = Math.max(0, (dv.byteLength - 44) >> 2);
      const buf = context.createBuffer(2, Math.max(1, frames), rate || RATE);
      const l = buf.getChannelData(0);
      const r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) {
          l[i] = dv.getInt16(44 + i * 4, true) / 32768;
          r[i] = dv.getInt16(46 + i * 4, true) / 32768;
      }
      return buf;
  }

  function clipKey(clip) {
      const a = clip && clip.audio;
      if (!a || a.kind !== 'tracker') return '';
      return 'tracker|' + a.mode + '|' + a.start + '|' + a.end + '|' + a.song;
  }

  return { ASSETS, RATE, versioned, assets, createContext, live, renderer, wavToBuffer, clipKey };
});
```

- [ ] **Step 5: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`, and the process exits right away. The idle timer is `unref`'d, and `close()` clears it.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-worker.js ui/js/desktop/apps/synth-studio-tracker-host.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these three files, with `partial` and `truncated` false.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): render worker with deterministic WAV and the tracker host" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 4: AudioWorklet processor

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-worklet.js`
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p2aWorklet`, with fake `AudioWorkletProcessor`, `registerProcessor` and `sampleRate` globals)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
async function p2aWorklet() {
  const M = p2aLoad('model');
  const posted = [];
  const registered = {};
  const restore = p2aSwap({
      AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null, postMessage: (m) => posted.push(m) }; } },
      registerProcessor: (name, cls) => { registered[name] = cls; },
      sampleRate: 44100,
      SynthStudioTrackerAbi: Abi
  });
  try {
      new Function(fs.readFileSync(P2A_DIR + 'worklet.js', 'utf8'))();
      const Proc = registered['aurago-tracker'];
      assert.equal(typeof Proc, 'function');
      const p = new Proc({});
      const send = (d) => p.port.onmessage({ data: d });
      const reply = (type, id) => posted.filter((m) => m.type === type && (id === undefined || m.id === id));
      const L = new Float32Array(128), R = new Float32Array(128);
      const run = (quanta) => {
          let s = 0;
          for (let q = 0; q < quanta; q++) {
              L.fill(0); R.fill(0);
              assert.equal(p.process([], [[L, R]]), true);
              for (let i = 0; i < 128; i++) s += L[i] * L[i] + R[i] * R[i];
          }
          return Math.sqrt(s / (quanta * 256));
      };
      const ed = M.createEditor(M.parse(buildTestMod()));
      send({ type: 'load', id: 1, bytes: M.serialize(ed.song).buffer, flags: Abi.LOAD.EDITOR });
      assert.equal(reply('error', 1)[0].code, 20, 'command before ready');
      send({ type: 'init', bytes: fs.readFileSync(VENDOR + 'openmpt.wasm'), engine: 'openmpt' });
      assert.deepEqual(reply('ready')[0], { type: 'ready', engine: 'openmpt', abi: 1 });
      send({ type: 'load', id: 2, bytes: M.serialize(ed.song).buffer, flags: Abi.LOAD.EDITOR });
      const loaded = reply('loaded', 2)[0];
      assert.ok(loaded.ok && loaded.info.editable, 'editor load');
      assert.equal(run(20), 0, 'silent while stopped');
      send({ type: 'play' });
      assert.ok(run(200) > 0.01, 'play renders the song');
      const snap = reply('snap').at(-1);
      assert.deepEqual([snap.playing, snap.vu.length], [true, 8]);
      send({ type: 'stop' });
      run(10);
      assert.equal(run(20), 0, 'stop silences');
      send({ type: 'noteOn', key: 'kb:KeyZ', sample: 1, note: 13, volume: 1 });
      assert.ok(run(100) > 0.01, 'jam while stopped');
      send({ type: 'noteOff', key: 'kb:KeyZ' });
      run(40);
      assert.ok(run(100) < 1e-4, 'noteOff cuts the jam voice');
      send({ type: 'patternText', id: 3, pattern: 0 });
      const before = reply('patternText', 3)[0].rows;
      const syncs = ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 8, channel: 1, word: M.encodeCell({ note: 25, sample: 1, effect: 0, param: 0 }) }] });
      send({ type: 'cells', list: syncs[0].list });
      send({ type: 'patternText', id: 4, pattern: 0 });
      const after = reply('patternText', 4)[0].rows;
      const c2 = before[0][0].slice(0, 3);
      assert.notEqual(after[8][1], before[8][1], 'cells sync reached the engine');
      assert.equal(after[8][1].slice(0, 3), c2.slice(0, 2) + (Number(c2[2]) + 1), 'C-3 is one octave above the C-2 in row 0');
      send({ type: 'load', id: 5, bytes: NOT_A_MODULE.slice().buffer, flags: 0 });
      assert.deepEqual(reply('loaded', 5)[0], { type: 'loaded', id: 5, ok: false, code: 30, engineCode: Abi.ERR.FORMAT });
      assert.equal(reply('error').length, 1, 'no other errors');
  } finally {
      restore();
  }
}
```

Then insert directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p2aWorklet();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-worklet.js'`.

- [ ] **Step 3: Write the worklet**

Create `ui/js/desktop/apps/synth-studio-tracker-worklet.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker: AudioWorkletProcessor 'aurago-tracker' (plan 0 contract c). Hosts one tk_*
// engine at the context's sampleRate, renders ahead CALL_FRAMES at a time and applies port messages
// between process() calls. synth-studio-tracker-abi.js must be added to the same
// AudioWorkletGlobalScope first (globalThis.SynthStudioTrackerAbi).
//   in:  init load play pause stop seek position subsong ctl mute cells orders sample sampleProps tempo
//        playPattern noteOn noteOff patternText info close
//   out: ready loaded snap ended patternText info error crash
// Error codes: 10 instantiate/ABI, 20 command before ready, 21 trap, 30 load failed, 31 operation failed.
(function () {
  'use strict';

  const CALL_FRAMES = 512;
  const SNAP_EVERY = 2;
  const JAM_SECONDS = 10;
  const STATEFUL = new Set(['load', 'play', 'pause', 'stop', 'seek', 'position', 'subsong', 'playPattern', 'tempo', 'orders']);
  const QUIET = new Set(['stop', 'pause', 'noteOff', 'mute']); // harmless before a song is loaded
  const Abi = globalThis.SynthStudioTrackerAbi;

  class TrackerProcessor extends AudioWorkletProcessor {
      constructor() {
          super();
          this.eng = null;
          this.h = 0;
          this.closed = false;
          this.mutes = new Set();
          this.left = new Float32Array(CALL_FRAMES);
          this.right = new Float32Array(CALL_FRAMES);
          this.reset();
          this.port.onmessage = (e) => this.onMessage(e.data);
      }

      reset() {
          this.loaded = false;
          this.editor = false;
          this.channels = 0;
          this.playing = false;
          this.endedSent = false;
          this.jamLeft = 0;
          this.chunks = 0;
          this.voices = new Map();
          this.at = CALL_FRAMES;
      }

      post(msg, transfer) { this.port.postMessage(msg, transfer || []); }

      dropEngine() {
          if (this.eng && this.h) {
              try { this.eng.destroy(this.h); } catch (_err) { /* a trapped instance */ }
          }
          this.eng = null;
          this.h = 0;
      }

      init(d) {
          this.dropEngine();
          this.reset();
          try {
              if (!Abi) throw new Error('SynthStudioTrackerAbi missing');
              const eng = Abi.instantiateSync(d.module || d.bytes);
              if (d.engine && eng.name !== d.engine) throw new Abi.TkError(Abi.ERR.ABI, 'engine ' + d.engine);
              const h = eng.create(sampleRate);
              if (d.extra) eng.addFile(h, 'uade-players.bin', new Uint8Array(d.extra));
              this.eng = eng;
              this.h = h;
              this.post({ type: 'ready', engine: eng.name, abi: Abi.ABI_VERSION });
          } catch (err) {
              this.post({ type: 'error', code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, op: 'init' });
          }
      }

      load(d) {
          const eng = this.eng, h = this.h;
          this.reset();
          try {
              if (eng.name === 'uade') {
                  eng.clearFiles(h);
                  for (const f of d.files || []) eng.addFile(h, String(f.name || ''), new Uint8Array(f.bytes));
                  eng.setFilename(h, String(d.name || 'module'));
              }
              eng.load(h, new Uint8Array(d.bytes), d.flags | 0);
          } catch (err) {
              if (err instanceof Abi.TkError) { this.post({ type: 'loaded', id: d.id, ok: false, code: 30, engineCode: err.code }); return; }
              throw err;
          }
          this.loaded = true;
          this.editor = (d.flags | 0) === Abi.LOAD.EDITOR;
          this.channels = eng.channels(h);
          for (const ch of this.mutes) {
              try { eng.setChannelMute(h, ch, true); } catch (_err) { /* channel beyond this song */ }
          }
          if (d.position) {
              try { eng.setPosition(h, d.position.order | 0, d.position.row | 0); } catch (_err) { /* position beyond the new song */ }
          }
          const info = Abi.readInfo(eng, h);
          if (d.play) { eng.setPlaying(h, true); this.playing = true; }
          this.post({ type: 'loaded', id: d.id, ok: true, info });
      }

      handle(d) {
          const eng = this.eng, h = this.h;
          switch (d.type) {
              case 'load': this.load(d); break;
              case 'play':
                  if (eng.isEnded(h)) eng.selectSubsong(h, eng.subsong(h));
                  eng.setPlaying(h, true);
                  this.playing = true;
                  this.endedSent = false;
                  break;
              case 'pause': eng.setPlaying(h, false); this.playing = false; break;
              case 'stop':
                  eng.setPlaying(h, false);
                  this.playing = false;
                  this.endedSent = false;
                  if (this.editor) { eng.playPattern(h, -1, 0); eng.setPosition(h, 0, 0); }
                  else eng.selectSubsong(h, eng.subsong(h));
                  break;
              case 'seek': eng.seekSeconds(h, Number(d.seconds) || 0); this.endedSent = false; break;
              case 'position': eng.setPosition(h, d.order | 0, d.row | 0); this.endedSent = false; break;
              case 'subsong': eng.selectSubsong(h, d.n | 0); this.endedSent = false; break;
              case 'ctl': eng.setCtl(h, d.ctl | 0, d.value | 0); break;
              case 'mute':
                  if (d.mute) this.mutes.add(d.channel | 0); else this.mutes.delete(d.channel | 0);
                  if (this.loaded) eng.setChannelMute(h, d.channel | 0, !!d.mute);
                  break;
              case 'cells': {
                  const l = d.list;
                  for (let i = 0; i + 3 < l.length; i += 4) eng.setCell(h, l[i], l[i + 1], l[i + 2], l[i + 3]);
                  break;
              }
              case 'orders': eng.setOrders(h, d.table, d.length | 0, d.restart | 0); break;
              case 'sample': eng.setSample(h, d.slot | 0, d.pcm, d.loopStart | 0, d.loopLength | 0, d.volume | 0, d.finetune | 0, d.name || ''); break;
              case 'sampleProps': eng.setSampleProps(h, d.slot | 0, d.loopStart | 0, d.loopLength | 0, d.volume | 0, d.finetune | 0); break;
              case 'tempo': eng.setInitialTempo(h, d.speed | 0, d.bpm | 0); break;
              case 'playPattern':
                  eng.playPattern(h, d.pattern | 0, d.row | 0);
                  if (!eng.isEnded(h)) { eng.setPlaying(h, true); this.playing = true; }
                  this.endedSent = false;
                  break;
              case 'noteOn': {
                  const key = String(d.key);
                  const old = this.voices.get(key);
                  if (old !== undefined) { this.voices.delete(key); eng.stopNote(h, old); }
                  this.voices.set(key, eng.playNote(h, d.sample | 0, d.note | 0, d.volume == null ? 1 : Number(d.volume)));
                  this.jamLeft = JAM_SECONDS * sampleRate;
                  break;
              }
              case 'noteOff': {
                  const key = String(d.key);
                  const voice = this.voices.get(key);
                  if (voice !== undefined) { this.voices.delete(key); eng.stopNote(h, voice); }
                  break;
              }
              case 'patternText': this.post({ type: 'patternText', id: d.id, rows: eng.patternText(h, d.pattern | 0) }); break;
              case 'info': this.post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) }); break;
              default: break;
          }
      }

      onMessage(d) {
          if (!d || this.closed) return;
          if (d.type === 'init') { this.init(d); return; }
          if (d.type === 'close') { this.close(); return; }
          if (!this.eng) { this.post({ type: 'error', code: 20, engineCode: 0, op: String(d.type), id: d.id }); return; }
          if (!this.loaded && QUIET.has(d.type)) { if (d.type === 'mute') this.handle(d); return; }
          try {
              this.handle(d);
              if (this.loaded && STATEFUL.has(d.type)) this.snap();
          } catch (err) {
              if (Abi && err instanceof Abi.TkError) this.post({ type: 'error', code: 31, engineCode: err.code, op: String(d.type), id: d.id });
              else this.crash(err);
          }
      }

      snap() {
          const s = this.eng.state(this.h);
          const vu = this.eng.vu(this.h, Math.min(this.channels, Abi.MAX_VU_CHANNELS));
          this.post({
              type: 'snap', playing: this.playing, ended: s.ended, order: s.order, row: s.row, pattern: s.pattern,
              speed: s.speed, tempo: s.tempo, seconds: s.seconds, subsong: s.subsong, vu
          }, [vu.buffer]);
      }

      renderChunk() {
          const L = this.left, R = this.right;
          this.at = 0;
          if (!this.loaded || (!this.playing && this.jamLeft <= 0)) { L.fill(0); R.fill(0); return; }
          const r = this.eng.render(this.h, CALL_FRAMES);
          const d = r.data;
          for (let i = 0, j = 0; i < CALL_FRAMES; i++, j += 2) { L[i] = d[j]; R[i] = d[j + 1]; }
          if (this.jamLeft > 0) this.jamLeft -= CALL_FRAMES;
          if (this.playing && r.frames < CALL_FRAMES && this.eng.isEnded(this.h)) {
              this.playing = false;
              if (!this.endedSent) {
                  this.endedSent = true;
                  this.snap();
                  this.post({ type: 'ended' });
              }
              return;
          }
          if (++this.chunks % SNAP_EVERY === 0) this.snap();
      }

      crash(err) {
          this.dropEngine();
          this.reset();
          this.post({ type: 'crash', message: String((err && err.message) || err) });
      }

      close() {
          this.dropEngine();
          this.reset();
          this.closed = true;
          this.port.onmessage = null;
      }

      process(_inputs, outputs) {
          if (this.closed) return false;
          const out = outputs[0];
          if (!out || !out[0] || !this.eng) return true;
          const L = out[0];
          const R = out[1] || out[0];
          const n = L.length;
          try {
              for (let i = 0; i < n;) {
                  if (this.at >= CALL_FRAMES) this.renderChunk();
                  const k = Math.min(n - i, CALL_FRAMES - this.at);
                  L.set(this.left.subarray(this.at, this.at + k), i);
                  if (R !== L) R.set(this.right.subarray(this.at, this.at + k), i);
                  this.at += k;
                  i += k;
              }
          } catch (err) {
              L.fill(0);
              if (R !== L) R.fill(0);
              this.crash(err);
          }
          return true;
      }
  }

  registerProcessor('aurago-tracker', TrackerProcessor);
})();
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 5: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-worklet.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false.

- [ ] **Step 6: Commit**

Run: `git commit -m "feat(tracker): aurago-tracker AudioWorklet processor" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 5: Files module (desktop binary I/O, upload, download, drop, drafts, recent)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-files.js`
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p2aFiles`: request shapes of read and write, versions, readonly, recent)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
async function p2aFiles() {
  const Files = p2aLoad('files');
  const store = new Map();
  const etag = '"' + 'a'.repeat(64) + '"', next = '"' + 'b'.repeat(64) + '"';
  const fetched = [], posted = [];
  const restore = p2aSwap({
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
      fetch: async (url) => { fetched.push(String(url)); return new Response(Uint8Array.of(1, 2, 3), { headers: { ETag: etag } }); }
  });
  const api = async (url, opts) => { posted.push({ url, opts }); return { status: 'ok', path: opts.body.get('path') + '/' + opts.body.get('file').name, version: next }; };
  try {
      const files = Files.create({ ctx: { readonly: false, api } });
      const path = 'Documents/Synth Studio/song.mod';
      assert.deepEqual(Array.from(await files.read(path)), [1, 2, 3]);
      assert.equal(fetched[0], '/api/desktop/download?path=Documents%2FSynth%20Studio%2Fsong.mod');
      assert.deepEqual(await files.write(path, Uint8Array.of(9, 8)), { path, version: next });
      const up = posted[0];
      assert.deepEqual([up.url, up.opts.method, up.opts.body.get('path'), up.opts.headers['If-Match']], ['/api/desktop/upload', 'POST', 'Documents/Synth Studio', etag]);
      const part = up.opts.body.get('file');
      assert.equal(part.name, 'song.mod');
      assert.deepEqual(Array.from(new Uint8Array(await part.arrayBuffer())), [9, 8]);
      await files.write(path, Uint8Array.of(7));
      assert.equal(posted[1].opts.headers['If-Match'], next, 'the version of the last write is used next');
      await files.write('Documents/Synth Studio/new.mod', Uint8Array.of(1));
      assert.equal(posted[2].opts.headers, undefined, 'unknown file: the desktop api() adds If-None-Match: *');
      await assert.rejects(Files.create({ ctx: { readonly: true, api } }).write(path, Uint8Array.of(1)), (e) => e.code === 'readonly');
      files.recent.add(path);
      files.recent.add('Documents/b.mod', 'b.mod');
      files.recent.add(path, 'song.mod');
      assert.deepEqual(files.recent.list().map((e) => [e.path, e.name]), [[path, 'song.mod'], ['Documents/b.mod', 'b.mod']]);
      assert.ok(JSON.parse(store.get(Files.RECENT_KEY)).every((e) => !('bytes' in e)), 'paths only');
      files.recent.clear();
      assert.deepEqual(files.recent.list(), []);
  } finally {
      restore();
  }
}
```

Then insert directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p2aFiles();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-files.js'`.

- [ ] **Step 3: Write the files module**

Create `ui/js/desktop/apps/synth-studio-tracker-files.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker files (plan 0 section g, Files). Binary reads use GET /api/desktop/download
// (raw bytes + ETag); binary writes use multipart POST /api/desktop/upload (field `path` = folder,
// field `file` = bytes with the file name) through ctx.api, which adds If-None-Match: * and runs
// the desktop Replace/Copy conflict dialog. If-Match carries the version this instance last read
// or wrote. Also: host upload and download, drag and drop, IndexedDB drafts, recent files.
// Failures reject with err.code; `tr` and `notice` are accepted for API symmetry.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerFiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const FOLDER = 'Documents/Synth Studio';
  const DB_NAME = 'aurago-synth-tracker';
  const STORE = 'drafts';
  const DRAFT_MAX = 4 * 1024 * 1024;
  const RECENT_KEY = 'aurago:synth-studio:tracker-recent';
  const RECENT_MAX = 20;
  const READ_MAX = 64 * 1024 * 1024;

  const baseName = (p) => String(p || '').split('/').pop() || '';
  const dirName = (p) => String(p || '').split('/').slice(0, -1).join('/');
  const joinPath = (dir, name) => (dir ? dir + '/' + name : name);

  function fileError(code, cause) {
      const err = new Error('tracker file: ' + code);
      err.code = code;
      if (cause) err.cause = cause;
      return err;
  }

  async function readBounded(response, limit) {
      if (!response.body || typeof response.body.getReader !== 'function') {
          const buf = await response.arrayBuffer();
          if (buf.byteLength > limit) throw fileError('file_too_large');
          return new Uint8Array(buf);
      }
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > limit) {
              try { await reader.cancel(); } catch (_err) { /* stream already closed */ }
              throw fileError('file_too_large');
          }
          chunks.push(value);
      }
      const out = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.byteLength; }
      return out;
  }

  async function fileBytes(file) {
      if (file.size > READ_MAX) throw fileError('file_too_large');
      return { name: String(file.name || ''), bytes: new Uint8Array(await file.arrayBuffer()) };
  }

  let dbPromise = null;
  function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve, reject) => {
          const idb = root.indexedDB;
          if (!idb) { reject(fileError('unavailable')); return; }
          const req = idb.open(DB_NAME, 1);
          req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error || fileError('unavailable'));
          req.onblocked = () => reject(fileError('unavailable'));
      });
      dbPromise.catch(() => { dbPromise = null; });
      return dbPromise;
  }

  function inStore(mode, fn) {
      return openDb().then((db) => new Promise((resolve, reject) => {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          tx.oncomplete = () => resolve(req ? req.result : undefined);
          tx.onerror = () => reject(tx.error || fileError('draft_failed'));
          tx.onabort = () => reject(tx.error || fileError('draft_failed'));
      }));
  }

  function create(opts) {
      const o = opts || {};
      const ctx = o.ctx || {};
      const signal = o.signal || null;
      const versions = new Map(); // path -> ETag of the bytes this instance last read or wrote

      async function read(path, readOpts) {
          const limit = (readOpts && readOpts.maxBytes) || READ_MAX;
          let res;
          try {
              res = await root.fetch('/api/desktop/download?path=' + encodeURIComponent(path), { credentials: 'same-origin', cache: 'no-store', signal });
          } catch (err) {
              if (err && err.name === 'AbortError') throw err;
              throw fileError('read_failed', err);
          }
          if (!res.ok) throw fileError('read_failed');
          const bytes = await readBounded(res, limit);
          const tag = res.headers && typeof res.headers.get === 'function' ? res.headers.get('ETag') : null;
          if (tag) versions.set(path, tag);
          return bytes;
      }

      async function write(path, bytes) {
          if (ctx.readonly) throw fileError('readonly');
          if (typeof ctx.api !== 'function') throw fileError('unavailable');
          const name = baseName(path);
          if (!name) throw fileError('bad_path');
          const form = new root.FormData();
          form.append('path', dirName(path));
          form.append('file', new root.Blob([bytes], { type: 'application/octet-stream' }), name);
          const known = versions.get(path);
          const saved = await ctx.api('/api/desktop/upload', { method: 'POST', body: form, headers: known ? { 'If-Match': known } : undefined, signal });
          const at = (saved && saved.path) || path;
          const version = (saved && saved.version) || null;
          if (version) versions.set(at, version);
          return { path: at, version };
      }

      async function pickOpen(p) {
          const q = p || {};
          if (typeof ctx.openFileDialog !== 'function') return null;
          const custom = Array.isArray(q.extensions) && q.extensions.length;
          const choice = await ctx.openFileDialog({
              title: q.title, initialPath: FOLDER, multiple: !!q.multiple, signal,
              filters: [{ label: q.filterLabel || (custom ? 'Modules' : 'ProTracker MOD'), extensions: custom ? q.extensions : ['mod'] }]
          });
          if (!choice || choice.canceled) return null;
          const paths = Array.isArray(choice.paths) && choice.paths.length ? choice.paths : (choice.path ? [choice.path] : []);
          if (!paths.length) return null;
          const out = [];
          for (const path of paths) out.push({ name: baseName(path), path, bytes: await read(path) });
          return out;
      }

      async function pickSave(p) {
          const q = p || {};
          if (ctx.readonly || typeof ctx.saveFileDialog !== 'function') return null;
          const ext = String(q.extension || 'mod').replace(/^\./, '').toLowerCase();
          const choice = await ctx.saveFileDialog({
              title: q.title, initialPath: FOLDER, defaultName: q.defaultName || 'untitled.' + ext,
              defaultExtension: '.' + ext, filters: [{ label: ext.toUpperCase(), extensions: [ext] }], signal
          });
          if (!choice || choice.canceled || !choice.path) return null;
          return choice.path;
      }

      // Hidden file input like RB-338; call inside a user gesture. Resolves null on cancel.
      function upload(p) {
          const q = p || {};
          const doc = root.document;
          if (!doc) return Promise.resolve(null);
          const input = doc.createElement('input');
          input.type = 'file';
          input.hidden = true;
          input.multiple = !!q.multiple;
          if (q.accept) input.accept = q.accept;
          doc.body.appendChild(input);
          return new Promise((resolve, reject) => {
              let done = false;
              const onFocus = () => root.setTimeout(() => { if (!input.files || !input.files.length) finish([]); }, 400);
              const finish = (files) => {
                  if (done) return;
                  done = true;
                  root.removeEventListener('focus', onFocus);
                  input.remove();
                  if (!files.length) { resolve(null); return; }
                  Promise.all(files.map(fileBytes)).then(resolve, reject);
              };
              input.addEventListener('change', () => finish(Array.from(input.files || [])), { once: true });
              input.addEventListener('cancel', () => finish([]), { once: true });
              root.addEventListener('focus', onFocus);
              if (signal) signal.addEventListener('abort', () => finish([]), { once: true });
              input.click();
          });
      }

      function download(name, bytes, mime) {
          const doc = root.document;
          if (!doc) return;
          const url = root.URL.createObjectURL(new root.Blob([bytes], { type: mime || 'application/octet-stream' }));
          const a = doc.createElement('a');
          a.href = url;
          a.download = String(name || 'download');
          a.rel = 'noopener';
          doc.body.appendChild(a);
          a.click();
          a.remove();
          root.setTimeout(() => root.URL.revokeObjectURL(url), 4000);
      }

      // Companion files next to `path`, matched case-insensitively; returns the requested names.
      async function siblings(path, names) {
          const dir = dirName(path);
          const want = new Map((names || []).map((n) => [String(n).toLowerCase(), String(n)]));
          if (!want.size) return [];
          let listed = null;
          try {
              const body = await ctx.api('/api/desktop/files?path=' + encodeURIComponent(dir), { signal });
              listed = Array.isArray(body && body.files) ? body.files : [];
          } catch (_err) {
              listed = null;
          }
          const found = [];
          if (listed) {
              for (const entry of listed) {
                  const kind = String(entry.type || '').toLowerCase();
                  if (kind === 'directory' || kind === 'folder' || entry.is_dir) continue;
                  const name = String(entry.name || baseName(entry.path));
                  if (!want.has(name.toLowerCase())) continue;
                  found.push({ name: want.get(name.toLowerCase()), bytes: await read(joinPath(dir, name)) });
              }
              return found;
          }
          for (const name of want.values()) {
              try { found.push({ name, bytes: await read(joinPath(dir, name)) }); } catch (_err) { /* not there */ }
          }
          return found;
      }

      // Marks the element with data-tk-drop="1" while files hover over it. Returns off().
      function onDrop(element, handler) {
          const ac = new AbortController();
          const opt = { signal: ac.signal };
          if (signal) signal.addEventListener('abort', () => ac.abort(), { once: true });
          const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0);
          const clear = () => { delete element.dataset.tkDrop; };
          element.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); element.dataset.tkDrop = '1'; }, opt);
          element.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !element.contains(e.relatedTarget)) clear(); }, opt);
          element.addEventListener('drop', (e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              clear();
              const files = Array.from(e.dataTransfer.files || []).filter((f) => f.size <= READ_MAX);
              if (!files.length) return;
              Promise.all(files.map(fileBytes)).then((list) => handler(list), () => {});
          }, opt);
          return () => { clear(); ac.abort(); };
      }

      const drafts = {
          async save(windowId, bytes, name) {
              if (!bytes || bytes.length > DRAFT_MAX) return false;
              const copy = new Uint8Array(bytes);
              await inStore('readwrite', (s) => s.put({ bytes: copy.buffer, name: String(name || ''), savedAt: Date.now() }, String(windowId || 'current')));
              return true;
          },
          async load(windowId) {
              let v;
              try { v = await inStore('readonly', (s) => s.get(String(windowId || 'current'))); } catch (_err) { return null; }
              if (!v || !v.bytes) return null;
              return { bytes: new Uint8Array(v.bytes), name: String(v.name || ''), savedAt: Number(v.savedAt) || 0 };
          },
          async clear(windowId) {
              try { await inStore('readwrite', (s) => s.delete(String(windowId || 'current'))); } catch (_err) { /* nothing stored */ }
          }
      };

      const recent = {
          list() {
              try {
                  const v = JSON.parse(root.localStorage.getItem(RECENT_KEY) || '[]');
                  if (!Array.isArray(v)) return [];
                  return v.filter((e) => e && typeof e.path === 'string').slice(0, RECENT_MAX)
                      .map((e) => ({ path: e.path, name: String(e.name || baseName(e.path)), at: Number(e.at) || 0 }));
              } catch (_err) {
                  return [];
              }
          },
          add(path, name) {
              if (!path) return;
              const next = [{ path: String(path), name: String(name || baseName(path)), at: Date.now() }]
                  .concat(recent.list().filter((e) => e.path !== path)).slice(0, RECENT_MAX);
              try { root.localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch (_err) { /* storage disabled */ }
          },
          clear() {
              try { root.localStorage.removeItem(RECENT_KEY); } catch (_err) { /* storage disabled */ }
          }
      };

      return { pickOpen, upload, read, write, pickSave, download, siblings, onDrop, drafts, recent };
  }

  return { create, FOLDER, DB_NAME, STORE, DRAFT_MAX, RECENT_KEY, RECENT_MAX, READ_MAX };
});
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 5: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-files.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false.

- [ ] **Step 6: Commit**

Run: `git commit -m "feat(tracker): files module with binary desktop I/O, drafts and recent files" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 6: Final verification

**Files:** none changed. There is no commit unless a step needed a fix, in which case run the graph check and commit only those paths.

- [ ] **Step 1: Full Synth Studio suite**

Run: `npm run test:synth-studio`
Expected: exit code 0. The last line is `synth-studio-tracker: all checks passed`.

- [ ] **Step 2: Syntax check of every new module**

Run: `foreach ($f in 'model','host','worklet','worker','files') { node --check "ui/js/desktop/apps/synth-studio-tracker-$f.js"; if ($LASTEXITCODE) { "FAIL $f" } }`
Expected: no output.

- [ ] **Step 3: File size rule**

Run: `Get-ChildItem ui/js/desktop/apps/synth-studio-tracker-*.js | ForEach-Object { '{0} {1}' -f $_.Name, (Get-Content $_.FullName).Count }`
Expected: every file below 800 lines (model about 560, host about 470, worklet about 260, worker about 200, files about 330).

- [ ] **Step 4: No external loads, UI checks**

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1; npm run check:ui`
Expected: `ok  	github.com/…/ui` and exit code 0 from `check:ui`.
