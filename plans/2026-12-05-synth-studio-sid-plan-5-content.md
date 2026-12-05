# Synth Studio SID Studio — Plan 5: Content Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the C64 ROMs, a pinned 50-tune HVSC #85 selection with `index.json`, and five original GoatTracker demo songs (`.sng` + `.sid` + `demos.json`) that pass the loudness gate, all rebuilt and checked by Node scripts.

**Architecture:** `scripts/build-sid-content.mjs` downloads the ROMs and HVSC files at build time only. Every URL, size and SHA-256 is pinned in `tools/sid-content/sources.json`, and `--check` re-verifies the committed files without network. `scripts/build-sid-demos.mjs` builds songs from code specs (`scripts/sid-demos/<id>.mjs`) through the JS song model and runs the real Worker functions in Node with fresh engine instances: `exportRequest` on goatexport.wasm, `songLengthRequest` on goat.wasm and `renderRequest` on sidplay.wasm. It then fits the master volume (command D) until each demo meets -16 LUFS ±1 and true peak ≤ -1 dBTP.

**Tech Stack:** Node 20 ESM scripts, WebAssembly (sidplay/goat/goatexport from plan 1), the UMD modules `SynthStudioSidAbi`, `SynthStudioSidModel` and the `synth-studio-sid-worker.js` file (plans 1 and 2a), BS.1770-4 meter (adapted copy), PowerShell, Go asset tests.

**Binding inputs:** plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

| File | Responsibility |
|---|---|
| `scripts/sid-demos/lib.mjs` (create) | Shared content tools: UMD loaders, Worker-in-Node shim, fresh engines, export / song length / render, BS.1770 meter (adapted copy), pattern notation, table layout, song builder |
| `scripts/build-sid-content.mjs` (create) | ROM + HVSC download (pinned), `--check`, `--pin`, `--scan`, `--part` |
| `tools/sid-content/sources.json` (create) | Pins: VICE commit, ROM files, HVSC release, documents, 50 tunes |
| `ui/js/vendor/sid/roms/kernal-901227-03.bin`, `basic-901226-01.bin`, `NOTICE.txt` (create, generated) | C64 ROMs |
| `ui/js/vendor/sid/hvsc/<flat>.sid` ×50, `index.json`, `NOTICE.txt` (create, generated) | HVSC selection |
| `scripts/sid-demos/title-theme.mjs`, `demo-intro.mjs`, `chip-ballad.mjs`, `filter-groove.mjs`, `jingle.mjs` (create) | The five song specs |
| `scripts/build-sid-demos.mjs` (create) | Demo build, loudness fit, `--check`, `--wav` |
| `ui/js/desktop/apps/sid-demos/<id>.sng`, `<id>.sid`, `demos.json` (create, generated) | Demo songs |
| `assets/web-assets.json:5` (modify) | Add `.sid`, `.sng` to the ui root |
| `licences/THIRD_PARTY_NOTICES.md` (modify, shared) | Section "Synth Studio SID — C64 ROMs and HVSC selection" |
| `scripts/test-synth-studio-sid.mjs` (modify, shared) | Section `p5Content` |

Preconditions (from plans 1 and 2a, do not redo):
- `ui/js/vendor/sid/{sidplay,goat,goatexport}.wasm` exist and `node scripts/build-sid-vendor.mjs --check` passes.
- `ui/js/desktop/apps/synth-studio-sid-{abi,model,worker}.js` exist.
- `.gitattributes` has the binary lines for `roms/*.bin`, `hvsc/*.sid`, `sid-demos/*.sng|*.sid`, plus `tools/sid-content/** text eol=lf`.
- `.gitignore` re-includes `ui/js/vendor/sid/**/*.bin`.
- `scripts/test-synth-studio-sid.mjs` exists with an `async function main()` that ends in `console.log('synth-studio-sid: all checks passed')`.

If one is missing, stop and report to the controller.

---

### Task 1: Content lib part 1 and the Node pipeline

**Files:**
- Create: `scripts/sid-demos/lib.mjs`
- Modify: `scripts/test-synth-studio-sid.mjs` (insert above `async function main()`, plus one call line above the final `console.log`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that the shared file is clean first:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE
```
Expected: `0`. If not `0`, stop and report (shared-file protocol).

GitNexus impact before editing `main` in the test file:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .
```
Expected: many symbols named `main` exist. The one in `scripts/test-synth-studio-sid.mjs` is called only from the module top level. Report risk LOW. If the result is UNKNOWN, confirm with `git grep -n "main()" -- scripts/test-synth-studio-sid.mjs` (one call at the end of the file).

Insert this block directly above the line `async function main() {`:

```js
// ---- plan 5: content (ROMs, HVSC selection, demo songs) -------------------------------------
let p5EnvCache = null;
async function p5Env() {
  if (!p5EnvCache) {
      p5EnvCache = {
          lib: await import(new URL('./sid-demos/lib.mjs', import.meta.url).href),
          assert: (await import('node:assert/strict')).default,
          fs: (await import('node:fs')).default,
          path: (await import('node:path')).default
      };
  }
  return p5EnvCache;
}

// One pulse instrument, C-4 on row 0 of pattern 0, default tempo 6, 64 rows: 7.68 s.
function p5TinySong(M) {
  const song = M.emptySong();
  song.name = 'p5 tiny';
  Object.assign(song.instruments[1], { ad: 0x09, sr: 0xA9, wave: 1, pulse: 1, gateTimer: 2, firstWave: 0x09, name: 'tiny' });
  const [wave, pulse] = song.tables;
  wave.left[0] = 0x41; wave.right[0] = 0x00; wave.left[1] = 0xff; wave.right[1] = 0x00;
  pulse.left[0] = 0x88; pulse.right[0] = 0x00; pulse.left[1] = 0xff; pulse.right[1] = 0x00;
  song.patterns[0][0] = 0x60 + 48;
  song.patterns[0][1] = 1;
  return song;
}

async function p5Pipeline() {
  const { lib, assert } = await p5Env();
  const sng = lib.Model.serialize(p5TinySong(lib.Model));
  const sid = lib.exportSid(sng, {});
  const header = lib.Model.parseSidHeader(sid);
  assert.equal(header.magic, 'PSID');
  assert.equal(header.songs, 1);
  assert.equal(header.title, 'p5 tiny');
  const ms = lib.songLength(sng, {}, 0);
  assert.ok(Math.abs(ms - 7680) <= 100, 'tiny song length ' + ms);
  const a = lib.renderSid(sid, 1000, { name: 'tiny.sid' });
  const b = lib.renderSid(sid, 1000, { name: 'tiny.sid' });
  assert.equal(a.frames, 44100);
  assert.equal(a.wav.length, 44 + 44100 * 4);
  assert.ok(lib.peakOfWav(a.wav) > 300, 'tiny render is silent');
  assert.equal(lib.sha256(a.wav), lib.sha256(b.wav), 'renders are not deterministic');
  console.log('p5 pipeline ok');
}

async function p5Content() {
  await p5Pipeline();
  // ---- p5Content end ----
}
```

Then add this line directly above `console.log('synth-studio-sid: all checks passed')`, with the same indentation:

```js
  await p5Content();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: the earlier sections print their lines, then
`Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'C:\Users\Andi\Documents\repo\AuraGo\scripts\sid-demos\lib.mjs' imported from C:\Users\Andi\Documents\repo\AuraGo\scripts\test-synth-studio-sid.mjs`

- [ ] **Step 3: Implement**

Create `scripts/sid-demos/lib.mjs`:

```js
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
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 pipeline ok
synth-studio-sid: all checks passed
```

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/sid-demos/lib.mjs scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: changes only in the two files, with no `partial` or `truncated` flag. If either flag appears, run it again.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): content lib with the Worker pipeline in Node" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/sid-demos/lib.mjs scripts/test-synth-studio-sid.mjs
```

---

### Task 2: Content script, sources and the C64 ROMs

**Files:**
- Create: `scripts/build-sid-content.mjs`, `tools/sid-content/sources.json`
- Create (generated): `ui/js/vendor/sid/roms/kernal-901227-03.bin`, `ui/js/vendor/sid/roms/basic-901226-01.bin`, `ui/js/vendor/sid/roms/NOTICE.txt`
- Modify: `scripts/test-synth-studio-sid.mjs` (`p5Content`, new function above it)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that the file is clean (`git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE` gives `0`). Then run impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p5Content" --direction upstream --repo .
```
Expected: one caller, `main` in `scripts/test-synth-studio-sid.mjs`; risk LOW. If the index does not have it yet (UNKNOWN), confirm with `git grep -n "p5Content" -- scripts/test-synth-studio-sid.mjs`.

Insert directly above `async function p5Content() {`:

```js
async function p5Roms() {
  const { lib, assert, fs, path } = await p5Env();
  const src = JSON.parse(fs.readFileSync(path.join(lib.ROOT, 'tools/sid-content/sources.json'), 'utf8'));
  const pins = Object.fromEntries(src.roms.files.map((f) => [f.out, f]));
  const roms = lib.loadRoms();
  assert.equal(lib.sha256(roms.kernal), pins['kernal-901227-03.bin'].sha256);
  assert.equal(lib.sha256(roms.basic), pins['basic-901226-01.bin'].sha256);
  assert.equal(Buffer.from(roms.basic.subarray(4, 12)).toString('latin1'), 'CBMBASIC');
  assert.deepEqual([roms.kernal[0x1ffc], roms.kernal[0x1ffd]], [0xe2, 0xfc]);
  const eng = lib.freshEngine('sidplay');
  const h = eng.create(lib.RATE);
  try { eng.setRoms(h, roms.kernal, roms.basic); } finally { eng.destroy(h); }
  const sid = lib.exportSid(lib.Model.serialize(p5TinySong(lib.Model)), {});
  const r = lib.renderSid(sid, 1000, { name: 'tiny.sid', roms });
  assert.ok(lib.peakOfWav(r.wav) > 300, 'render with ROMs is silent');
  console.log('p5 roms ok');
}
```

In `p5Content`, add `  await p5Roms();` directly above `  // ---- p5Content end ----`.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `p5 pipeline ok`, then
`Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\tools\sid-content\sources.json'`

- [ ] **Step 3: Implement**

Create `tools/sid-content/sources.json`. Its format is exactly what `sourcesText()` writes, so the `--pin` and `--scan` rewrites give clean diffs:

```json
{
  "schema": 1,
  "roms": {
    "repo": "https://github.com/VICE-Team/svn-mirror",
    "commit": "ef0debabd190f1f29892fad624dfd16f55755950",
    "raw": "https://raw.githubusercontent.com/VICE-Team/svn-mirror/",
    "files": [
      {"path":"vice/data/C64/kernal-901227-03.bin","out":"kernal-901227-03.bin","bytes":8192,"sha256":"83c60d47047d7beab8e5b7bf6f67f80daa088b7a6a27de0d7e016f6484042721"},
      {"path":"vice/data/C64/basic","out":"basic-901226-01.bin","bytes":8192,"sha256":"89878cea0a268734696de11c4bae593eaaa506465d2029d619c0e0cbccdfa62d"}
    ]
  },
  "hvsc": {
    "release": "#85",
    "base": "https://www.hvsc.c64.org/download/C64Music",
    "documents": [
      {"path":"/DOCUMENTS/Songlengths.md5","bytes":0,"sha256":""},
      {"path":"/DOCUMENTS/STIL.txt","bytes":0,"sha256":""}
    ],
    "tunes": [

    ]
  }
}
```

Create `scripts/build-sid-content.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// SID Studio content (plan 5): the C64 KERNAL/BASIC ROMs from the pinned VICE tree and the HVSC
// selection (50 tunes, index.json, NOTICE.txt). Every download is pinned by URL and SHA-256 in
// tools/sid-content/sources.json and happens at build time only.
//   node scripts/build-sid-content.mjs                      download (cached), verify, write the files
//   node scripts/build-sid-content.mjs --check              verify the committed files, no network
//   node scripts/build-sid-content.mjs --pin                HVSC: pin empty hashes (trust on first use), verify the rest
//   node scripts/build-sid-content.mjs --scan rsid|basic|2sid   append role tunes found through the documents
//   --part roms|hvsc limits the build or --check to one part.
// Cache: AURAGO_SID_CACHE (default ~/.cache/aurago-sid-wasm); ROMs in dl/, HVSC files in hvsc/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ROOT, Model, sha256 } from './sid-demos/lib.mjs';

const SOURCES = path.join(ROOT, 'tools/sid-content/sources.json');
const ROM_DIR = path.join(ROOT, 'ui/js/vendor/sid/roms');
const HVSC_DIR = path.join(ROOT, 'ui/js/vendor/sid/hvsc');
const CACHE = process.env.AURAGO_SID_CACHE || path.join(os.homedir(), '.cache', 'aurago-sid-wasm');
const TUNE_COUNT = 50;
const MAX_TUNE_BYTES = 65536;
const ROLES = { rsid: 2, basic: 1, '2sid': 1 };
const USER_AGENT = 'AuraGo-build-sid-content';
const SCAN_LIMIT = 400;
const DOWNLOAD_GAP_MS = 250;
const DOCS = [['songlengths', 'Songlengths.md5'], ['stil', 'STIL.txt']];

const md5 = (b) => createHash('md5').update(b).digest('hex');
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readText = (file) => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
function fail(message) { throw new Error(message); }

// ---- sources.json ---------------------------------------------------------------------------
function readSources() { return JSON.parse(fs.readFileSync(SOURCES, 'utf8')); }
function sourcesText(src) {
  const list = (items) => items.map((o) => '      ' + JSON.stringify(o)).join(',\n');
  const r = src.roms;
  const h = src.hvsc;
  return '{\n'
      + '  "schema": ' + src.schema + ',\n'
      + '  "roms": {\n'
      + '    "repo": ' + JSON.stringify(r.repo) + ',\n'
      + '    "commit": ' + JSON.stringify(r.commit) + ',\n'
      + '    "raw": ' + JSON.stringify(r.raw) + ',\n'
      + '    "files": [\n' + list(r.files) + '\n    ]\n'
      + '  },\n'
      + '  "hvsc": {\n'
      + '    "release": ' + JSON.stringify(h.release) + ',\n'
      + '    "base": ' + JSON.stringify(h.base) + ',\n'
      + '    "documents": [\n' + list(h.documents) + '\n    ],\n'
      + '    "tunes": [\n' + list(h.tunes) + '\n    ]\n'
      + '  }\n'
      + '}\n';
}
function writeSources(src) { fs.writeFileSync(SOURCES, sourcesText(src)); }
const docOf = (hvsc, name) => hvsc.documents.find((d) => d.path.endsWith('/' + name)) || fail('sources.json has no ' + name);

// ---- downloads ------------------------------------------------------------------------------
let lastDownload = 0;
async function download(url) {
  const wait = lastDownload + DOWNLOAD_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastDownload = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'follow' });
  if (!res.ok) fail('download failed: HTTP ' + res.status + ' ' + url);
  return Buffer.from(await res.arrayBuffer());
}

function writeAtomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.part', bytes);
  fs.renameSync(file + '.part', file);
}

// A cached file with the right hash is used as is; otherwise it is fetched and must match the pin.
async function fetchVerified(url, sha, bytes, dest) {
  if (fs.existsSync(dest)) {
      const have = fs.readFileSync(dest);
      if (sha256(have) === sha) return have;
  }
  const got = await download(url);
  if (bytes && got.length !== bytes) fail(url + ': ' + got.length + ' bytes, pinned ' + bytes);
  if (sha256(got) !== sha) fail(url + ': sha256 ' + sha256(got) + ', pinned ' + sha);
  writeAtomic(dest, got);
  return got;
}

// mode 'pin' fills an empty pin from the network; 'build' needs the pin; 'offline' reads the cache.
async function obtain(url, entry, dest, mode) {
  if (!entry.sha256) {
      if (mode !== 'pin') fail(entry.path + ': no sha256 pinned; run node scripts/build-sid-content.mjs --pin');
      const got = await download(url);
      writeAtomic(dest, got);
      entry.bytes = got.length;
      entry.sha256 = sha256(got);
      return got;
  }
  if (mode === 'offline') {
      if (!fs.existsSync(dest)) return null;
      const have = fs.readFileSync(dest);
      return sha256(have) === entry.sha256 ? have : null;
  }
  return fetchVerified(url, entry.sha256, entry.bytes, dest);
}

const romUrl = (roms, f) => roms.raw + roms.commit + '/' + f.path;
const romCache = (f) => path.join(CACHE, 'dl', path.posix.basename(f.path));
const hvscUrl = (hvsc, p) => hvsc.base + p.split('/').map(encodeURIComponent).join('/');
const hvscCache = (p) => path.join(CACHE, 'hvsc', Model.hvscFileName(p));

// ---- ROMs -----------------------------------------------------------------------------------
function romProblem(name, buf) {
  if (buf.length !== 8192) return 'not 8192 bytes';
  if (name === 'basic-901226-01.bin') {
      const ok = buf[0] === 0x94 && buf[1] === 0xe3 && buf[2] === 0x7b && buf[3] === 0xe3 && buf.toString('latin1', 4, 12) === 'CBMBASIC';
      return ok ? null : 'not a C64 BASIC ROM';
  }
  return buf[0x1ffc] === 0xe2 && buf[0x1ffd] === 0xfc ? null : 'not a C64 KERNAL ROM (reset vector)';
}

function romNotice(roms) {
  return [
      'C64 ROMs for AuraGo Synth Studio SID Studio',
      '',
      'kernal-901227-03.bin  C64 KERNAL, revision 3 (part 901227-03)',
      'basic-901226-01.bin   C64 BASIC V2 (part 901226-01)',
      '',
      'Copyright (c) Commodore Business Machines. All rights reserved.',
      'According to Cloanto, the current rights holder, these ROMs are distributed only under licence',
      '(https://www.c64forever.com/kb/13-122). AuraGo ships them at the request of the project owner',
      '(decision of 2026-12-05), the same way as the RB-338 Standard.rbm sample set. The character ROM',
      'is not shipped. The SID Player uses these ROMs only to play RSID and BASIC tunes.',
      '',
      'Source: ' + roms.repo + ' at commit ' + roms.commit + ', unchanged:',
      ...roms.files.map((f) => '  ' + f.path + ' -> ' + f.out + '  sha256 ' + f.sha256),
      ''
  ].join('\n');
}

async function buildRoms(roms) {
  fs.mkdirSync(ROM_DIR, { recursive: true });
  for (const f of roms.files) {
      const buf = await fetchVerified(romUrl(roms, f), f.sha256, f.bytes, romCache(f));
      const bad = romProblem(f.out, buf);
      if (bad) fail(f.path + ': ' + bad);
      fs.writeFileSync(path.join(ROM_DIR, f.out), buf);
  }
  fs.writeFileSync(path.join(ROM_DIR, 'NOTICE.txt'), romNotice(roms));
  removeUnlisted(ROM_DIR, new Set(['NOTICE.txt', ...roms.files.map((f) => f.out)]));
  console.log('roms: wrote ' + roms.files.length + ' files');
}

function checkRoms(roms, problems) {
  const start = problems.length;
  const want = new Set(['NOTICE.txt']);
  for (const f of roms.files) {
      want.add(f.out);
      const file = path.join(ROM_DIR, f.out);
      if (!fs.existsSync(file)) { problems.push(rel(file) + ' is missing'); continue; }
      const buf = fs.readFileSync(file);
      if (buf.length !== f.bytes || sha256(buf) !== f.sha256) problems.push(rel(file) + ' does not match its pin');
      const bad = romProblem(f.out, buf);
      if (bad) problems.push(rel(file) + ': ' + bad);
  }
  const notice = path.join(ROM_DIR, 'NOTICE.txt');
  if (!fs.existsSync(notice) || readText(notice) !== romNotice(roms)) problems.push(rel(notice) + ' is stale');
  unlisted(ROM_DIR, want, problems);
  if (problems.length === start) console.log('roms: ' + roms.files.length + ' files ok');
}

// ---- HVSC documents -------------------------------------------------------------------------
// Songlengths.md5 has "; /MUSICIANS/.../x.sid" comment lines followed by "<md5>=<lengths>".
function songlengthPaths(text) {
  const map = new Map();
  let pending = null;
  for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('; /')) { pending = line.slice(2).trim(); continue; }
      const m = /^([0-9a-f]{32})=/i.exec(line);
      if (m && pending) { map.set(pending, m[1].toLowerCase()); pending = null; }
  }
  return map;
}

function parseDocuments(bufs) {
  const songText = bufs.songlengths.toString('latin1');
  const stilText = bufs.stil.toString('latin1');
  return {
      songText, stilText,
      lengths: Model.parseSonglengths(songText),
      md5ByPath: songlengthPaths(songText),
      stil: Model.parseStil(stilText)
  };
}

async function networkDocuments(hvsc, mode) {
  const bufs = {};
  for (const [key, name] of DOCS) {
      const d = docOf(hvsc, name);
      bufs[key] = await obtain(hvscUrl(hvsc, d.path), d, hvscCache(d.path), mode);
  }
  return parseDocuments(bufs);
}

function offlineDocuments(hvsc) {
  const bufs = {};
  for (const [key, name] of DOCS) {
      const d = docOf(hvsc, name);
      const file = hvscCache(d.path);
      if (!d.sha256 || !fs.existsSync(file)) return null;
      const buf = fs.readFileSync(file);
      if (sha256(buf) !== d.sha256) return null;
      bufs[key] = buf;
  }
  return parseDocuments(bufs);
}

function releaseOf(text) {
  const m = /HVSC[^\n#]{0,24}#\s*(\d{2,3})\b/.exec(text.slice(0, 4096));
  return m ? '#' + m[1] : null;
}

function releaseCheck(hvsc, docs) {
  const found = [docs.songText, docs.stilText].map(releaseOf).filter(Boolean);
  if (!found.length) { console.warn('WARNING: no HVSC release number found in the documents; sources.json pins ' + hvsc.release); return; }
  for (const r of found) {
      if (r !== hvsc.release) fail('the HVSC documents say ' + r + ', sources.json pins ' + hvsc.release + '. Report this to the controller; do not change hvsc.release on your own.');
  }
}

// ---- tune records ---------------------------------------------------------------------------
function slugOf(p) {
  const parts = p.split('/').filter(Boolean);
  const stem = parts[parts.length - 1].replace(/\.sid$/i, '');
  return (parts[parts.length - 2] + '-' + stem).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// docs null (offline without cached documents): lengths and STIL come from the committed record.
function tuneRecord(entry, buf, docs, committed = null) {
  const p = entry.path;
  if (buf.length > MAX_TUNE_BYTES) fail(p + ': ' + buf.length + ' bytes, over 64 KiB');
  const h = Model.parseSidHeader(buf);
  if (!h) fail(p + ': not a PSID/RSID file');
  const sum = md5(buf);
  let lengths;
  let stil;
  if (docs) {
      const listed = docs.md5ByPath.get(p);
      if (!listed) fail(p + ': not listed in Songlengths.md5');
      if (listed !== sum) fail(p + ': file md5 ' + sum + ' differs from Songlengths.md5 (' + listed + ')');
      lengths = docs.lengths.get(sum) || [];
      stil = docs.stil.has(p) ? docs.stil.get(p) : null;
  } else {
      lengths = committed.lengths;
      stil = committed.stil;
  }
  if (lengths.length !== h.songs || lengths.some((ms) => !(ms > 0))) fail(p + ': ' + lengths.length + ' song lengths for ' + h.songs + ' subtunes');
  return {
      id: slugOf(p), file: Model.hvscFileName(p), path: p, title: h.title, author: h.author, released: h.released,
      format: h.magic, version: h.version, subtunes: h.songs, startSubtune: Math.max(0, h.startSong - 1),
      sids: 1 + (h.sid2Address ? 1 : 0) + (h.sid3Address ? 1 : 0), basic: !!h.basic, lengths: lengths.slice(),
      md5: sum, stil, bytes: buf.length, sha256: sha256(buf)
  };
}

function roleCounts(records) {
  return {
      rsid: records.filter((r) => r.format === 'RSID' && !r.basic).length,
      basic: records.filter((r) => r.basic).length,
      '2sid': records.filter((r) => r.sids === 2).length
  };
}

function fitsRole(rec, role) {
  if (role === 'rsid') return rec.format === 'RSID' && !rec.basic && rec.sids === 1;
  if (role === 'basic') return rec.basic;
  return rec.sids === 2;
}

function selectionProblems(records) {
  const problems = [];
  if (records.length !== TUNE_COUNT) problems.push(records.length + ' tunes, need ' + TUNE_COUNT);
  for (const key of ['id', 'file', 'path']) {
      const seen = new Set();
      for (const r of records) {
          if (seen.has(r[key])) problems.push('duplicate ' + key + ' ' + r[key]);
          seen.add(r[key]);
      }
  }
  const roles = roleCounts(records);
  for (const [role, need] of Object.entries(ROLES)) if (roles[role] < need) problems.push(roles[role] + ' ' + role + ' tunes, need ' + need);
  for (const r of records) if (r.bytes > MAX_TUNE_BYTES) problems.push(r.path + ' is over 64 KiB');
  return problems;
}

function makeIndex(hvsc, records) {
  return {
      schema: 1, hvsc: hvsc.release, source: hvsc.base,
      documents: { songlengths: docOf(hvsc, 'Songlengths.md5').sha256, stil: docOf(hvsc, 'STIL.txt').sha256 },
      tunes: records
  };
}

function indexText(index) {
  const head = JSON.stringify({ schema: index.schema, hvsc: index.hvsc, source: index.source, documents: index.documents });
  return head.slice(0, -1) + ',"tunes":[\n' + index.tunes.map((t) => '  ' + JSON.stringify(t)).join(',\n') + '\n]}\n';
}

function hvscNotice(index) {
  const composers = [...new Set(index.tunes.map((t) => t.author))].sort(cmp);
  return [
      'HVSC selection for AuraGo Synth Studio SID Studio',
      '',
      'These ' + index.tunes.length + ' files are unchanged copies from the High Voltage SID Collection (HVSC) ' + index.hvsc + ',',
      'downloaded from ' + index.source + '. index.json also carries their entries from the HVSC',
      'documents Songlengths.md5 and STIL.txt.',
      'All tunes are copyrighted by their authors. HVSC grants no licence for them. AuraGo ships this',
      'selection at the request of the project owner (decision of 2026-12-05).',
      '',
      'Composers:',
      ...composers.map((c) => '  ' + c),
      '',
      'Files:',
      ...index.tunes.map((t) => '  ' + t.file + '  ' + t.path + '  "' + t.title + '" by ' + t.author + ' (' + t.released + '), '
          + t.format + ' v' + t.version + ', ' + t.subtunes + (t.subtunes === 1 ? ' subtune' : ' subtunes')),
      ''
  ].join('\n');
}

// ---- directories ----------------------------------------------------------------------------
function unlisted(dir, want, problems) {
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) if (!want.has(name)) problems.push(rel(path.join(dir, name)) + ' is not listed');
}
function removeUnlisted(dir, want) {
  for (const name of fs.readdirSync(dir)) if (!want.has(name)) fs.rmSync(path.join(dir, name), { recursive: true, force: true });
}

// ---- modes ----------------------------------------------------------------------------------
async function buildHvsc(hvsc) {
  const docs = await networkDocuments(hvsc, 'build');
  releaseCheck(hvsc, docs);
  const items = [];
  for (const entry of hvsc.tunes) {
      const buf = await obtain(hvscUrl(hvsc, entry.path), entry, hvscCache(entry.path), 'build');
      items.push({ rec: tuneRecord(entry, buf, docs), buf });
  }
  const problems = selectionProblems(items.map((i) => i.rec));
  if (problems.length) fail('selection: ' + problems.join('; '));
  fs.mkdirSync(HVSC_DIR, { recursive: true });
  for (const { rec, buf } of items) fs.writeFileSync(path.join(HVSC_DIR, rec.file), buf);
  const index = makeIndex(hvsc, items.map((i) => i.rec));
  fs.writeFileSync(path.join(HVSC_DIR, 'index.json'), indexText(index));
  fs.writeFileSync(path.join(HVSC_DIR, 'NOTICE.txt'), hvscNotice(index));
  removeUnlisted(HVSC_DIR, new Set(['index.json', 'NOTICE.txt', ...items.map((i) => i.rec.file)]));
  console.log('hvsc: wrote ' + items.length + ' tunes');
}

function checkHvsc(hvsc, problems) {
  const start = problems.length;
  const indexFile = path.join(HVSC_DIR, 'index.json');
  if (!fs.existsSync(indexFile)) { problems.push(rel(indexFile) + ' is missing'); return; }
  const text = readText(indexFile);
  const index = JSON.parse(text);
  const docs = offlineDocuments(hvsc);
  if (index.schema !== 1 || index.hvsc !== hvsc.release || index.source !== hvsc.base) problems.push('index.json header differs from sources.json');
  if (!index.documents || index.documents.songlengths !== docOf(hvsc, 'Songlengths.md5').sha256
      || index.documents.stil !== docOf(hvsc, 'STIL.txt').sha256) problems.push('index.json document hashes differ from sources.json');
  if (index.tunes.length !== hvsc.tunes.length) problems.push('index.json lists ' + index.tunes.length + ' tunes, sources.json ' + hvsc.tunes.length);
  const want = new Set(['index.json', 'NOTICE.txt']);
  hvsc.tunes.forEach((entry, i) => {
      const t = index.tunes[i];
      if (!t || t.path !== entry.path) { problems.push('index.json tune ' + i + ' is not ' + entry.path); return; }
      want.add(t.file);
      const file = path.join(HVSC_DIR, t.file);
      if (!fs.existsSync(file)) { problems.push(rel(file) + ' is missing'); return; }
      const buf = fs.readFileSync(file);
      if (buf.length !== entry.bytes || sha256(buf) !== entry.sha256) { problems.push(rel(file) + ' does not match its pin'); return; }
      let fresh;
      try { fresh = tuneRecord(entry, buf, docs, t); } catch (err) { problems.push(err.message); return; }
      if (JSON.stringify(fresh) !== JSON.stringify(t)) problems.push('index.json entry for ' + entry.path + ' is stale');
  });
  for (const p of selectionProblems(index.tunes)) problems.push(p);
  if (text !== indexText(index)) problems.push('index.json is not in the canonical format');
  const notice = path.join(HVSC_DIR, 'NOTICE.txt');
  if (!fs.existsSync(notice) || readText(notice) !== hvscNotice(index)) problems.push(rel(notice) + ' is stale');
  unlisted(HVSC_DIR, want, problems);
  if (problems.length === start) {
      console.log('hvsc: ' + index.tunes.length + ' tunes ok (' + (docs ? 'lengths and STIL re-derived' : 'documents not cached; lengths and STIL as committed') + ')');
  }
}

function check(src, part) {
  const problems = [];
  if (part !== 'hvsc') checkRoms(src.roms, problems);
  if (part !== 'roms') checkHvsc(src.hvsc, problems);
  if (problems.length) {
      for (const p of problems) console.error('FAIL ' + p);
      process.exit(1);
  }
  console.log('build-sid-content: check passed');
}

function candidates(docs, wanted) {
  const folder = wanted.slice(0, wanted.lastIndexOf('/') + 1);
  const tokens = wanted.slice(folder.length).replace(/\.sid$/i, '').toLowerCase().split(/[_-]+/).filter((t) => t.length > 2);
  const inFolder = [...docs.md5ByPath.keys()].filter((p) => p.startsWith(folder) && p.indexOf('/', folder.length) < 0);
  if (inFolder.length) {
      const score = (p) => tokens.filter((t) => p.toLowerCase().includes(t)).length;
      return inFolder.map((p) => ({ p, s: score(p) })).sort((a, b) => b.s - a.s || cmp(a.p, b.p)).slice(0, 15).map((x) => x.p);
  }
  const name = folder.split('/').filter(Boolean).pop().toLowerCase().split('_')[0];
  const folders = new Set();
  for (const p of docs.md5ByPath.keys()) {
      const f = p.slice(0, p.lastIndexOf('/') + 1);
      if (f.startsWith('/MUSICIANS/') && f.toLowerCase().includes(name)) folders.add(f);
  }
  return [...folders].sort(cmp).slice(0, 15).map((f) => f + ' (folder)');
}

async function pin(src) {
  const hvsc = src.hvsc;
  const docs = await networkDocuments(hvsc, 'pin');
  writeSources(src);
  releaseCheck(hvsc, docs);
  const missing = hvsc.tunes.filter((t) => !docs.md5ByPath.has(t.path));
  if (missing.length) {
      for (const t of missing) {
          console.error('MISSING ' + t.path);
          const list = candidates(docs, t.path);
          if (!list.length) console.error('  (no candidates)');
          for (const c of list) console.error('  candidate ' + c);
      }
      fail(missing.length + ' tune paths are not in Songlengths.md5; replace them by the plan rules and run --pin again');
  }
  const problems = [];
  const records = [];
  let pinned = 0;
  for (const entry of hvsc.tunes) {
      const wasEmpty = !entry.sha256;
      try {
          const buf = await obtain(hvscUrl(hvsc, entry.path), entry, hvscCache(entry.path), 'pin');
          records.push(tuneRecord(entry, buf, docs));
          if (wasEmpty) pinned++;
      } catch (err) {
          if (wasEmpty) { entry.bytes = 0; entry.sha256 = ''; }
          problems.push('INVALID ' + err.message);
      }
  }
  writeSources(src);
  const roles = roleCounts(records);
  console.log('pinned ' + pinned + ' new, ' + records.length + ' valid of ' + hvsc.tunes.length
      + '; roles rsid ' + roles.rsid + ', basic ' + roles.basic + ', 2sid ' + roles['2sid']);
  if (problems.length) fail(problems.join('\n'));
}

function scanPool(docs, role) {
  const all = [...docs.md5ByPath.keys()].filter((p) => p.startsWith('/MUSICIANS/')).sort(cmp);
  if (role === '2sid') return all.filter((p) => /_2SID\.sid$/i.test(p));
  if (role === 'basic') return all.filter((p) => /basic/i.test(p.slice(p.lastIndexOf('/') + 1)) || /\bBASIC\b/.test(docs.stil.get(p) || ''));
  return all.filter((p) => /\b(digi|digis|sample|samples|sampled|speech)\b/i.test(docs.stil.get(p) || ''));
}

async function scan(src, role) {
  if (!ROLES[role]) fail('--scan needs rsid, basic or 2sid');
  const hvsc = src.hvsc;
  const docs = await networkDocuments(hvsc, 'build');
  const records = [];
  for (const entry of hvsc.tunes) {
      if (entry.sha256) records.push(tuneRecord(entry, await obtain(hvscUrl(hvsc, entry.path), entry, hvscCache(entry.path), 'build'), docs));
  }
  let need = ROLES[role] - roleCounts(records)[role];
  if (need <= 0) { console.log(role + ': already ' + roleCounts(records)[role] + ', nothing to add'); return; }
  if (TUNE_COUNT - hvsc.tunes.length < need) fail('no room: ' + hvsc.tunes.length + ' tunes listed, ' + need + ' ' + role + ' tunes still needed');
  const listed = new Set(hvsc.tunes.map((t) => t.path));
  const added = [];
  let tried = 0;
  for (const p of scanPool(docs, role)) {
      if (need <= 0 || tried >= SCAN_LIMIT) break;
      if (listed.has(p)) continue;
      tried++;
      const entry = { path: p, bytes: 0, sha256: '' };
      let rec;
      try { rec = tuneRecord(entry, await obtain(hvscUrl(hvsc, p), entry, hvscCache(p), 'pin'), docs); } catch (_err) { continue; }
      if (!fitsRole(rec, role)) continue;
      hvsc.tunes.push(entry);
      added.push(p);
      need--;
  }
  writeSources(src);
  for (const p of added) console.log('added ' + p);
  if (need > 0) fail('found only ' + added.length + ' ' + role + ' tunes in ' + tried + ' tries; add one by hand (see the plan)');
  console.log(role + ': added ' + added.length + ', now ' + hvsc.tunes.length + ' tunes');
}

async function build(src, part) {
  if (part !== 'hvsc') await buildRoms(src.roms);
  if (part !== 'roms') await buildHvsc(src.hvsc);
  console.log('build-sid-content: build done');
}

async function main() {
  const args = process.argv.slice(2);
  const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const part = value('--part');
  if (args.includes('--part') && part !== 'roms' && part !== 'hvsc') fail('--part needs roms or hvsc');
  const src = readSources();
  if (args.includes('--check')) return check(src, part);
  if (args.includes('--pin')) return pin(src);
  if (args.includes('--scan')) return scan(src, value('--scan'));
  return build(src, part);
}

main().catch((err) => {
  console.error('build-sid-content: ' + ((err && err.message) || err));
  process.exit(1);
});
```

Build the ROMs. The probe already put `dl/kernal-901227-03.bin` and `dl/basic` in the cache, so this needs no network unless the cache is gone:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-content.mjs --part roms
```
Expected:
```
roms: wrote 2 files
build-sid-content: build done
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-content.mjs --check --part roms
```
Expected:
```
roms: 2 files ok
build-sid-content: check passed
```

Check that git will track the ROMs as binary files:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git check-ignore -q ui/js/vendor/sid/roms/kernal-901227-03.bin; $LASTEXITCODE; git check-attr binary -- ui/js/vendor/sid/roms/kernal-901227-03.bin ui/js/vendor/sid/roms/basic-901226-01.bin
```
Expected:
```
1
ui/js/vendor/sid/roms/kernal-901227-03.bin: binary: set
ui/js/vendor/sid/roms/basic-901226-01.bin: binary: set
```
If the first line is `0` (ignored) or `binary` is unspecified, plan 1's `.gitignore` or `.gitattributes` lines are missing. Stop and report.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 pipeline ok
p5 roms ok
synth-studio-sid: all checks passed
```

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/build-sid-content.mjs tools/sid-content/sources.json ui/js/vendor/sid/roms scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: the new script, sources.json, the three ROM files and the test change, with no `partial` or `truncated` flag.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "build(sid): pinned content script and the C64 ROMs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/build-sid-content.mjs tools/sid-content/sources.json ui/js/vendor/sid/roms scripts/test-synth-studio-sid.mjs
```

---

### Task 3: HVSC selection (50 tunes, index.json, NOTICE.txt)

**Files:**
- Modify: `tools/sid-content/sources.json` (the `"tunes"` list)
- Create (generated): `ui/js/vendor/sid/hvsc/<flat>.sid` ×50, `ui/js/vendor/sid/hvsc/index.json`, `ui/js/vendor/sid/hvsc/NOTICE.txt`
- Modify: `scripts/test-synth-studio-sid.mjs`
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that the file is clean and run `impact "p5Content"`, as in Task 2. Insert above `async function p5Content() {`:

```js
async function p5Hvsc() {
  const { lib, assert, fs, path } = await p5Env();
  const { createHash } = await import('node:crypto');
  const M = lib.Model;
  const dir = path.join(lib.ROOT, lib.VENDOR, 'hvsc');
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const src = JSON.parse(fs.readFileSync(path.join(lib.ROOT, 'tools/sid-content/sources.json'), 'utf8'));
  assert.equal(index.schema, 1);
  assert.equal(index.hvsc, '#85');
  assert.equal(index.tunes.length, 50);
  assert.deepEqual(index.tunes.map((t) => t.path), src.hvsc.tunes.map((t) => t.path));
  for (const t of index.tunes) {
      const buf = fs.readFileSync(path.join(dir, t.file));
      assert.equal(t.file, M.hvscFileName(t.path));
      assert.equal(buf.length, t.bytes, t.path);
      assert.ok(buf.length <= 65536, t.path + ' is over 64 KiB');
      assert.equal(lib.sha256(buf), t.sha256, t.path);
      assert.equal(createHash('md5').update(buf).digest('hex'), t.md5, t.path);
      const h = M.parseSidHeader(buf);
      assert.equal(h.magic, t.format, t.path);
      assert.equal(h.songs, t.subtunes, t.path);
      assert.equal(h.title, t.title, t.path);
      assert.equal(t.lengths.length, t.subtunes, t.path);
      assert.ok(t.startSubtune >= 0 && t.startSubtune < t.subtunes, t.path);
  }
  const rsid = index.tunes.filter((t) => t.format === 'RSID' && !t.basic);
  const basic = index.tunes.filter((t) => t.basic);
  const two = index.tunes.filter((t) => t.sids === 2);
  assert.ok(rsid.length >= 2 && basic.length >= 1 && two.length >= 1, 'role tunes missing');
  const notice = fs.readFileSync(path.join(dir, 'NOTICE.txt'), 'utf8').replace(/\r\n/g, '\n');
  for (const t of index.tunes) assert.ok(notice.includes(t.author) && notice.includes(t.path), 'NOTICE misses ' + t.path);
  // The Player paths: RSID, BASIC and 2SID tunes play with the ROMs (5 s; BASIC 15 s, it types RUN first).
  const roms = lib.loadRoms();
  for (const t of [rsid[0], rsid[1], basic[0], two[0]]) {
      const r = lib.renderSid(fs.readFileSync(path.join(dir, t.file)), t.basic ? 15000 : 5000, { subtune: t.startSubtune, name: t.file, roms });
      assert.ok(lib.peakOfWav(r.wav) > 300, t.path + ' renders silence');
      assert.equal(r.info.subtunes, t.subtunes, t.path);
      assert.equal(r.info.sids, t.sids, t.path);
  }
  console.log('p5 hvsc ok');
}
```

In `p5Content`, add `  await p5Hvsc();` above the end marker.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `p5 roms ok`, then
`Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\ui\js\vendor\sid\hvsc\index.json'`

- [ ] **Step 3: Implement**

**3a. The named tunes.** In `tools/sid-content/sources.json`, replace the empty `"tunes"` list (the `"tunes": [`, blank line, `]` block) with this block, one entry per line:

```json
    "tunes": [
      {"path":"/MUSICIANS/H/Hubbard_Rob/Commando.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Hubbard_Rob/Monty_on_the_Run.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Hubbard_Rob/Thing_on_a_Spring.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Hubbard_Rob/Sanxion.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Hubbard_Rob/Lightforce.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Hubbard_Rob/Delta.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Galway_Martin/Comic_Bakery.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Galway_Martin/Parallax.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Galway_Martin/Green_Beret.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Galway_Martin/Wizball.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Galway_Martin/Arkanoid.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/D/Daglish_Ben/Gauntlet.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/D/Daglish_Ben/Trap.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/D/Daglish_Ben/Deflektor.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/D/Daglish_Ben/Last_Ninja.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/T/Tel_Jeroen/Cybernoid.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/T/Tel_Jeroen/Hawkeye.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/T/Tel_Jeroen/Myth.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/T/Tel_Jeroen/Supremacy.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/F/Follin_Tim/Agent_X_II.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/F/Follin_Tim/LED_Storm.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/F/Follin_Tim/Ghouls_n_Ghosts.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/F/Follin_Tim/Bionic_Commando.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Huelsbeck_Chris/Great_Giana_Sisters.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Huelsbeck_Chris/To_be_on_Top.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/H/Huelsbeck_Chris/R-Type.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Gray_Matt/Driller.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Gray_Matt/Hunters_Moon.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Gray_Matt/Last_Ninja_2.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/W/Whittaker_David/Lazy_Jones.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/C/Cooksey_Mark/Ghosts_n_Goblins.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/L/Lieblich_Russell/Ghostbusters.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/D/Dunn_Jonathan/Platoon.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/G/Gray_Fred/Mutants.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/W/Walker_Martin/Armalyte.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/O/Ouwehand_Reyn/Flimbos_Quest.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/O/Ouwehand_Reyn/Last_Ninja_3.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/R/Rowlands_Steve/Creatures.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/R/Rowlands_Steve/Mayhem_in_Monsterland.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/D/Deenen_Charles/Zamzara.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/J/Joseph_Richard/Barbarian.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/L/Laxity/Alibi.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/D/Drax/Natural_Wonders.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/J/Jammer/Kilowatt.sid","bytes":0,"sha256":""},
      {"path":"/MUSICIANS/L/LFT/Elvenking.sid","bytes":0,"sha256":""}
    ]
```

That is 46 named tunes. The 4 role slots (2 RSID, 1 BASIC, 1 2SID) come from `--scan` in 3c.

**3b. Pin.**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-content.mjs --pin
```
Expected on success (the role numbers depend on the files):
```
pinned 46 new, 46 valid of 46; roles rsid 0, basic 0, 2sid 0
```
The document pins are written to sources.json even when tunes fail. If it fails with `MISSING` or `INVALID` lines, apply these rules in order, then run `--pin` again until it passes:
1. `MISSING` with `candidate <path>` file lines: replace the path with the first candidate printed.
2. `MISSING` with only `(folder)` lines: replace the folder part with the first folder printed, keep the file name, and run `--pin` again. Rule 1 then applies.
3. `MISSING` with `(no candidates)`, or any `INVALID` line (over 64 KiB, md5 or length mismatch): remove the entry and append the first unused reserve below.
4. Never change `hvsc.release`. If the release check fails, stop and report the message to the controller.

Reserves, in order (`/MUSICIANS/` paths):
1. `/MUSICIANS/H/Hubbard_Rob/Crazy_Comets.sid`
2. `/MUSICIANS/H/Hubbard_Rob/International_Karate.sid`
3. `/MUSICIANS/G/Galway_Martin/Times_of_Lore.sid`
4. `/MUSICIANS/D/Daglish_Ben/Krakout.sid`
5. `/MUSICIANS/T/Tel_Jeroen/Cybernoid_II.sid`
6. `/MUSICIANS/W/Whittaker_David/Glider_Rider.sid`
7. `/MUSICIANS/G/Gray_Matt/Tusker.sid`
8. `/MUSICIANS/T/Tel_Jeroen/Robocop_3.sid`
9. `/MUSICIANS/H/Hubbard_Rob/Spellbound.sid`
10. `/MUSICIANS/D/Dunn_Jonathan/Robocop.sid`
11. `/MUSICIANS/H/Hubbard_Rob/Master_of_Magic.sid`
12. `/MUSICIANS/H/Huelsbeck_Chris/Shades.sid`

A reserve that is itself missing is skipped (take the next one). Record every replacement for the commit message body.

**3c. Role tunes.**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-content.mjs --scan rsid; node scripts/build-sid-content.mjs --scan basic; node scripts/build-sid-content.mjs --scan 2sid
```
Expected (paths differ):
```
added /MUSICIANS/.../<rsid tune 1>.sid
added /MUSICIANS/.../<rsid tune 2>.sid
rsid: added 2, now 48 tunes
added /MUSICIANS/.../<basic tune>.sid
basic: added 1, now 49 tunes
added /MUSICIANS/.../<2sid tune>_2SID.sid
2sid: added 1, now 50 tunes
```
A role already covered by named tunes prints `<role>: already N, nothing to add`.

If a scan fails with `found only ...`, the BASIC scan is the likely one. Find a BASIC tune by hand: an RSID file whose header has the BASIC flag (flags bit 1), from the folders printed by `--pin` or a STIL entry that says "BASIC". Append it as `{"path":"...","bytes":0,"sha256":""}` and run `--pin`.

If the list now has fewer than 50 tunes, append the next unused reserves and run `--pin` again.

**3d. Build and check.**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-content.mjs --part hvsc
```
Expected:
```
hvsc: wrote 50 tunes
build-sid-content: build done
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-content.mjs --check
```
Expected:
```
roms: 2 files ok
hvsc: 50 tunes ok (lengths and STIL re-derived)
build-sid-content: check passed
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git check-attr binary -- ui/js/vendor/sid/hvsc/index.json; (Get-ChildItem ui/js/vendor/sid/hvsc -Filter *.sid | Select-Object -First 1 | ForEach-Object { git check-attr binary -- ("ui/js/vendor/sid/hvsc/" + $_.Name) })
```
Expected: `index.json: binary: unspecified` and `<flat>.sid: binary: set`.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 roms ok
p5 hvsc ok
synth-studio-sid: all checks passed
```

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add tools/sid-content/sources.json ui/js/vendor/sid/hvsc scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: sources.json, 52 files under `hvsc/` and the test change, with no `partial` or `truncated` flag.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "build(sid): HVSC #85 selection of 50 tunes with index and notice" -m "Replacements: <list each replaced path and its replacement, or 'none'>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tools/sid-content/sources.json ui/js/vendor/sid/hvsc scripts/test-synth-studio-sid.mjs
```
(Fill the second `-m` from the replacements you recorded in 3b.)

---

### Task 4: Content lib part 2 (meter, notation, tables, builder)

**Files:**
- Modify: `scripts/sid-demos/lib.mjs` (append at the end of the file, after `peakOfWav`)
- Modify: `scripts/test-synth-studio-sid.mjs`
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that the file is clean and run `impact "p5Content"`, as in Task 2. Insert above `async function p5Content() {`:

```js
async function p5DemoLib() {
  const { lib, assert } = await p5Env();
  // Meter: a 1 kHz sine at -23 dBFS peak on both channels reads -23 LUFS and -23 dBTP.
  const n = 3 * lib.RATE;
  const wav = Buffer.alloc(44 + n * 4);
  const amp = Math.pow(10, -23 / 20);
  for (let i = 0; i < n; i++) {
      const v = Math.round(amp * Math.sin(2 * Math.PI * 1000 * i / lib.RATE) * 32767);
      wav.writeInt16LE(v, 44 + 4 * i);
      wav.writeInt16LE(v, 46 + 4 * i);
  }
  const m = lib.measureWav(wav);
  assert.ok(Math.abs(m.lufs + 23) <= 0.2, 'sine loudness ' + m.lufs);
  assert.ok(Math.abs(m.truePeak + 23) <= 0.2, 'sine true peak ' + m.truePeak);
  // Notation.
  assert.equal(lib.noteByte('C-0'), 0x60);
  assert.equal(lib.noteByte('A-4'), 0x60 + 57);
  assert.equal(lib.noteByte('G#7'), 0xbc);
  assert.throws(() => lib.noteByte('A-7'));
  assert.equal(lib.absNote('B-7'), 0xdf);
  const p = lib.parsePattern('C-4:1/F05@2 =*2 ./A{sw} +', { filter: { sw: 3 } });
  assert.deepEqual(Array.from(p), [0x90, 1, 0x0f, 0x05, 0xbd, 0, 0, 0, 0xbe, 0, 0, 0, 0xbe, 0, 0, 0, 0xbd, 0, 0x0a, 3, 0xbf, 0, 0, 0]);
  assert.throws(() => lib.parsePattern('.:1'));
  // Tables: jumps are relative to the program start.
  const t = lib.layoutTable({ a: [[0x41, 0], 'stop'], b: [[0x41, 0], [0x41, 4], ['jump', 0]] });
  assert.deepEqual(t.pointers, { a: 1, b: 3 });
  assert.deepEqual(Array.from(t.left.subarray(0, 5)), [0x41, 0xff, 0x41, 0x41, 0xff]);
  assert.deepEqual(Array.from(t.right.subarray(0, 5)), [0, 0, 0, 4, 3]);
  assert.throws(() => lib.layoutTable({ a: [['jump', 0]] }));
  // Builder: a tiny spec builds, validates, round-trips and sets the volume on voice 3.
  const spec = {
      id: 'p5-tiny', title: 'Tiny', style: 'test', feature: 'test', settings: {}, framesPerRow: 6,
      instruments: [{ name: 'Lead', ad: 0x09, sr: 0xa9, wave: 'plain', pulse: 'half' }],
      tables: { wave: { plain: [[lib.WAVE.PULSE, 0], 'stop'] }, pulse: { half: [lib.pw(0x800), 'stop'] }, filter: {}, speed: {} },
      patterns: { one: 'C-4:1/F06@8 =@8', two: '.@16' },
      orders: [['one'], ['two'], [{ t: 2 }, 'two', { t: 0 }]],
      lift: [1]
  };
  const built = lib.buildSong(spec, { volume: 12, lift: 2 });
  assert.equal(built.rows, 16);
  assert.equal(built.song.instruments[1].sr, 0xc9);
  assert.deepEqual(Array.from(built.song.subtunes[0][2].list), [0xf2, 1, 0xf0]);
  assert.deepEqual(Array.from(built.song.patterns[1].subarray(0, 4)), [0xbd, 0, 0x0d, 12]);
  const sng = lib.Model.serialize(built.song);
  assert.deepEqual(lib.Model.serialize(lib.Model.parse(sng)), sng);
  assert.equal(lib.nominalSeconds(spec, built.rows), 16 * 6 / 50);
  assert.throws(() => lib.buildSong({ ...spec, orders: [['one'], ['two'], ['two', 'two']] }), /voice rows differ/);
  assert.throws(() => lib.buildSong({ ...spec, orders: [['one'], ['two'], [{ t: 2 }, 'two']] }), /transpose 0/);
  console.log('p5 demo lib ok');
}
```

Note: in the builder check, patterns are numbered in key order (`one` = 0, `two` = 1). The volume goes to voice 3's first pattern (`two`, row 0), which is free.

In `p5Content`, add `  await p5DemoLib();` above the end marker.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `p5 hvsc ok`, then `TypeError: lib.measureWav is not a function`

- [ ] **Step 3: Implement**

Append to the end of `scripts/sid-demos/lib.mjs`:

```js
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
      const list = [];
      let total = 0;
      let transpose = 0;
      for (const item of items) {
          if (typeof item === 'string') {
              if (!(item in numbers)) throw new Error(spec.id + ' voice ' + (voice + 1) + ': no pattern "' + item + '"');
              list.push(numbers[item]);
              total += rowsOf[item];
          } else if (item && Number.isInteger(item.t) && item.t >= -16 && item.t <= 14) {
              list.push(0xf0 + item.t);
              transpose = item.t;
          } else {
              throw new Error(spec.id + ' voice ' + (voice + 1) + ': bad order item ' + JSON.stringify(item));
          }
      }
      if (transpose !== 0) throw new Error(spec.id + ' voice ' + (voice + 1) + ': order list must end at transpose 0');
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
```

Check the file size: the whole `lib.mjs` stays under 500 lines (well below 800).

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 hvsc ok
p5 demo lib ok
synth-studio-sid: all checks passed
```

- [ ] **Step 5: GitNexus + commit**

`lib.mjs` only gains new exports, and no existing function changes, so no impact step is needed for it.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/sid-demos/lib.mjs scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): demo lib with meter, notation, tables and song builder" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/sid-demos/lib.mjs scripts/test-synth-studio-sid.mjs
```
Expected from detect-changes: only the two files, with no `partial` or `truncated` flag.

---

### Task 5: Demo specs "Starlight Run" and "Raster Bars"

**Files:**
- Create: `scripts/sid-demos/title-theme.mjs`, `scripts/sid-demos/demo-intro.mjs`
- Modify: `scripts/test-synth-studio-sid.mjs`
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that the file is clean and run `impact "p5Content"`, as in Task 2. Insert above `async function p5Content() {`:

```js
const P5_SPEC_IDS = ['title-theme', 'demo-intro'];
const p5UsesCmd = (song, cmd) => song.patterns.some((p) => { for (let i = 2; i < p.length; i += 4) if (p[i] === cmd) return true; return false; });
const p5Jumps = (table) => { let n = 0; for (let i = 0; i < 255; i++) if (table.left[i] === 0xff && table.right[i] !== 0) n++; return n; };
// Each demo shows its own SID feature; these checks prove the data really uses it.
const P5_FEATURES = {
  'title-theme': (s) => s.tables[1].left.some((l) => l >= 1 && l <= 0x7f) && s.instruments.some((i) => i.vibDelay > 0),
  'demo-intro': (s) => s.tables[0].left.includes(0x23),
  'chip-ballad': (s) => p5Jumps(s.tables[0]) >= 3,
  'filter-groove': (s) => s.tables[2].left.some((l) => l >= 0x80 && l !== 0xff) && p5UsesCmd(s, 0x0a),
  jingle: (s) => p5UsesCmd(s, 0x03) && p5UsesCmd(s, 0x0e)
};

async function p5DemoSpecs() {
  const { lib, assert } = await p5Env();
  const features = new Set();
  for (const id of P5_SPEC_IDS) {
      const spec = (await import(new URL('./sid-demos/' + id + '.mjs', import.meta.url).href)).default;
      assert.equal(spec.id, id);
      assert.ok(spec.title && spec.style && spec.feature, id + ' needs title, style and feature');
      assert.ok(!features.has(spec.feature), id + ' repeats a feature');
      features.add(spec.feature);
      const built = lib.buildSong(spec);
      assert.ok(P5_FEATURES[id](built.song), id + ' does not use its feature');
      const seconds = lib.nominalSeconds(spec, built.rows);
      assert.ok(seconds >= 20 && seconds <= 60, id + ' nominal ' + seconds + ' s');
      const sng = lib.Model.serialize(built.song);
      assert.deepEqual(lib.Model.serialize(lib.Model.parse(sng)), sng, id + ' round trip');
      const ms = lib.songLength(sng, spec.settings, 0);
      assert.ok(Math.abs(ms - seconds * 1000) <= 2000, id + ': goat.wasm measures ' + ms + ' ms, nominal ' + seconds + ' s');
  }
  console.log('p5 demo specs ok');
}
```

In `p5Content`, add `  await p5DemoSpecs();` above the end marker.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `p5 demo lib ok`, then
`Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'C:\Users\Andi\Documents\repo\AuraGo\scripts\sid-demos\title-theme.mjs' imported from C:\Users\Andi\Documents\repo\AuraGo\scripts\test-synth-studio-sid.mjs`

- [ ] **Step 3: Implement**

Create `scripts/sid-demos/title-theme.mjs`:

```js
// SPDX-License-Identifier: MIT
// SID Studio demo "Starlight Run" (plan 5): a game title theme in D minor, 6581, PAL, tempo 5,
// 15 patterns of 32 rows (48 s). Feature: pulse width modulation on every pitched voice and a
// delayed vibrato on the lead. Voice 1 lead, voice 2 wavetable chords, voice 3 bass with the
// snare multiplexed on beats 2 and 4.
import { WAVE, rel, pw, pmod, vib, DRUM_WAVES, SQUARE } from './lib.mjs';

const arp = (a, b, c) => [[WAVE.PULSE, rel(a)], [WAVE.PULSE, rel(b)], [WAVE.PULSE, rel(c)], ['jump', 0]];
const arpBar = (root, ins) => `${root}:${ins}@6 ${root}@6 ${root}@4`;
const bassBar = (lo, hi, pass) => `${lo}:3@2 ${hi}:3@2 C-5:4@2 ${hi}:3@2 ${lo}:3@2 ${hi}:3@2 C-5:4@2 ${pass}:3@2`;
const CHORD = {
  Dm: { arp: arpBar('D-4', 2), bass: bassBar('D-2', 'D-3', 'C-3') },
  Bb: { arp: arpBar('A#3', 5), bass: bassBar('A#1', 'A#2', 'A-2') },
  C: { arp: arpBar('C-4', 5), bass: bassBar('C-2', 'C-3', 'G-2') },
  A: { arp: arpBar('A-3', 5), bass: bassBar('A-1', 'A-2', 'C#3') },
  F: { arp: arpBar('F-3', 5), bass: bassBar('F-2', 'F-3', 'E-3') }
};
const PAIRS = { DmBb: ['Dm', 'Bb'], CA: ['C', 'A'], ADm: ['A', 'Dm'], BbF: ['Bb', 'F'], CDm: ['C', 'Dm'], AA: ['A', 'A'] };

const patterns = {
  intro: './F05 .@31',
  rest: '.@32',
  A1: 'A-4:1@4 D-5@4 F-5@6 E-5@2 | D-5@4 F-5@4 A#5@6 A-5@2',
  A2: 'G-5:1@6 F-5@2 E-5@4 C-5@4 | E-5@12 C#5@4',
  A3: 'A-4:1@4 D-5@4 F-5@6 G-5@2 | A-5@4 A#5@4 A-5@4 F-5@4',
  A4: 'E-5:1@4 C#5@4 A-4@4 C#5@4 | D-5@12 =@4',
  B1: 'D-5:1@8 F-5@8 | C-5@12 A-4@4',
  B2: 'E-5:1@8 G-5@8 | F-5@12 E-5@2 D-5@2',
  B3: 'D-5:1@8 F-5@8 | A-5@12 G-5@2 F-5@2',
  B4: 'E-5:1@16 | C#5@8 E-5@4 A-5@4',
  end: 'D-5:1@24 =@8'
};
for (const [name, [x, y]] of Object.entries(PAIRS)) {
  patterns['a' + name] = CHORD[x].arp + ' | ' + CHORD[y].arp;
  patterns['b' + name] = CHORD[x].bass + ' | ' + CHORD[y].bass;
}
patterns.aEnd = 'D-4:2@24 =@8';
patterns.bEnd = 'D-2:3@24 =@8';

const CHORDS = ['DmBb', 'CA', 'DmBb', 'CA', 'DmBb', 'ADm', 'BbF', 'CDm', 'BbF', 'AA', 'DmBb', 'CA', 'DmBb', 'ADm'];

export default {
  id: 'title-theme',
  title: 'Starlight Run',
  style: 'Game title theme',
  feature: 'Pulse width modulation and delayed vibrato',
  settings: {},
  framesPerRow: 5,
  instruments: [
      { name: 'PWM Lead', ad: 0x09, sr: 0xC9, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x14 },
      { name: 'Minor Arp', ad: 0x09, sr: 0x89, wave: 'minor', pulse: 'arpPwm' },
      { name: 'Pulse Bass', ad: 0x09, sr: 0xA9, wave: 'plain', pulse: 'bassPwm' },
      { name: 'Snare', ad: 0x08, sr: 0x00, wave: 'snare', pulse: 'square' },
      { name: 'Major Arp', ad: 0x09, sr: 0x89, wave: 'major', pulse: 'arpPwm' }
  ],
  tables: {
      wave: { plain: [[WAVE.PULSE, 0x00], 'stop'], minor: arp(0, 3, 7), major: arp(0, 4, 7), snare: DRUM_WAVES.snare },
      pulse: {
          leadPwm: [pw(0x300), pmod(0x60, 0x10), pmod(0x60, -0x10), ['jump', 1]],
          arpPwm: [pw(0x500), pmod(0x40, 0x08), pmod(0x40, -0x08), ['jump', 1]],
          bassPwm: [pw(0x280), pmod(0x20, 0x20), pmod(0x20, -0x20), ['jump', 1]],
          square: SQUARE
      },
      filter: {},
      speed: { vib: [vib(6, 4)] }
  },
  patterns,
  orders: [
      ['intro', 'rest', 'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'A1', 'A2', 'A3', 'A4', 'end'],
      [...CHORDS.map((c) => 'a' + c), 'aEnd'],
      [...CHORDS.map((c) => 'b' + c), 'bEnd']
  ],
  lift: [1, 2, 3, 5]
};
```

Create `scripts/sid-demos/demo-intro.mjs`:

```js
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
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 demo lib ok
p5 demo specs ok
synth-studio-sid: all checks passed
```
If the song-length assertion fails, a pattern's row count or a tempo command is wrong. Fix the spec, not the tolerance.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/sid-demos/title-theme.mjs scripts/sid-demos/demo-intro.mjs scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): demo specs title theme and demoscene intro" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/sid-demos/title-theme.mjs scripts/sid-demos/demo-intro.mjs scripts/test-synth-studio-sid.mjs
```
Expected from detect-changes: only the three files, with no `partial` or `truncated` flag.

---

### Task 6: Demo specs "Distant Shores", "Resonance Drive" and "Bonus Round"

**Files:**
- Create: `scripts/sid-demos/chip-ballad.mjs`, `scripts/sid-demos/filter-groove.mjs`, `scripts/sid-demos/jingle.mjs`
- Modify: `scripts/test-synth-studio-sid.mjs` (the `P5_SPEC_IDS` line)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that the file is clean. `P5_SPEC_IDS` is a constant, not a function, so no impact step is needed. Replace the line

```js
const P5_SPEC_IDS = ['title-theme', 'demo-intro'];
```
with
```js
const P5_SPEC_IDS = ['title-theme', 'demo-intro', 'chip-ballad', 'filter-groove', 'jingle'];
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `p5 demo lib ok`, then
`Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'C:\Users\Andi\Documents\repo\AuraGo\scripts\sid-demos\chip-ballad.mjs' imported from C:\Users\Andi\Documents\repo\AuraGo\scripts\test-synth-studio-sid.mjs`

- [ ] **Step 3: Implement**

Create `scripts/sid-demos/chip-ballad.mjs`:

```js
// SPDX-License-Identifier: MIT
// SID Studio demo "Distant Shores" (plan 5): an arpeggio chip ballad in C major, 8580, PAL,
// tempo 8, 11 patterns of 32 rows (56.32 s). Feature: wavetable arpeggio chords (major, minor and
// major-seventh four-note arps) under a slow PWM lead with a gentle vibrato.
import { WAVE, rel, pw, pmod, vib } from './lib.mjs';

const arp4 = (a, b, c, d) => [[WAVE.PULSE, rel(a)], [WAVE.PULSE, rel(b)], [WAVE.PULSE, rel(c)], [WAVE.PULSE, rel(d)], ['jump', 0]];
// chord: [arp root, arp instrument, bass root, fifth, octave]
const CHORD = {
  C: ['C-4', 2, 'C-2', 'G-2', 'C-3'],
  Am: ['A-3', 3, 'A-1', 'E-2', 'A-2'],
  F: ['F-3', 2, 'F-2', 'C-3', 'F-3'],
  G: ['G-3', 2, 'G-1', 'D-2', 'G-2'],
  Em: ['E-4', 3, 'E-2', 'B-2', 'E-3'],
  Dm: ['D-4', 3, 'D-2', 'A-2', 'D-3'],
  C7: ['C-4', 4, 'C-2', 'G-2', 'C-3']
};
const arpBar = ([root, ins]) => `${root}:${ins}@8 ${root}@8`;
const bassBar = ([, , r, f, o]) => `${r}:5@8 ${f}@4 ${o}@4`;
const PAIRS = { CAm: ['C', 'Am'], FG: ['F', 'G'], C7Am: ['C7', 'Am'], EmF: ['Em', 'F'], DmG: ['Dm', 'G'] };

const patterns = {
  intro: './F08 .@31',
  rest: '.@32',
  A1: 'E-5:1@6 D-5@2 C-5@4 G-4@4 | A-4@8 C-5@4 E-5@4',
  A2: 'F-5:1@6 E-5@2 D-5@4 C-5@4 | D-5@12 =@4',
  A3: 'E-5:1@6 G-5@2 B-5@4 G-5@4 | A-5@8 G-5@4 E-5@4',
  A4: 'F-5:1@4 A-5@4 G-5@4 F-5@4 | E-5@4 D-5@4 B-4@4 D-5@4',
  B1: 'G-5:1@8 B-5@4 G-5@4 | A-5@12 F-5@4',
  B2: 'F-5:1@8 E-5@4 D-5@4 | D-5@8 B-4@4 G-4@4',
  end: 'C-5:1@24 =@8'
};
for (const [name, [x, y]] of Object.entries(PAIRS)) {
  patterns['a' + name] = arpBar(CHORD[x]) + ' | ' + arpBar(CHORD[y]);
  patterns['b' + name] = bassBar(CHORD[x]) + ' | ' + bassBar(CHORD[y]);
}
patterns.aEnd = 'C-4:2@24 =@8';
patterns.bEnd = 'C-2:5@24 =@8';

const CHORDS = ['CAm', 'FG', 'CAm', 'FG', 'C7Am', 'FG', 'EmF', 'DmG', 'CAm', 'FG'];

export default {
  id: 'chip-ballad',
  title: 'Distant Shores',
  style: 'Arpeggio chip ballad',
  feature: 'Wavetable arpeggio chords',
  settings: { model: 2 },
  framesPerRow: 8,
  instruments: [
      { name: 'Ballad Lead', ad: 0x3A, sr: 0xCA, wave: 'plain', pulse: 'leadPwm', speed: 'vib', vibDelay: 0x20 },
      { name: 'Major Arp', ad: 0x0A, sr: 0x9A, wave: 'major', pulse: 'arpPwm' },
      { name: 'Minor Arp', ad: 0x0A, sr: 0x9A, wave: 'minor', pulse: 'arpPwm' },
      { name: 'Maj7 Arp', ad: 0x0A, sr: 0x9A, wave: 'maj7', pulse: 'arpPwm' },
      { name: 'Soft Bass', ad: 0x0A, sr: 0xB9, wave: 'plain', pulse: 'bassPw' }
  ],
  tables: {
      wave: { plain: [[WAVE.PULSE, 0x00], 'stop'], major: arp4(0, 4, 7, 12), minor: arp4(0, 3, 7, 12), maj7: arp4(0, 4, 7, 11) },
      pulse: {
          leadPwm: [pw(0x400), pmod(0x7F, 0x06), pmod(0x7F, -0x06), ['jump', 1]],
          arpPwm: [pw(0x600), pmod(0x40, 0x0A), pmod(0x40, -0x0A), ['jump', 1]],
          bassPw: [pw(0x500), 'stop']
      },
      filter: {},
      speed: { vib: [vib(8, 5)] }
  },
  patterns,
  orders: [
      ['intro', 'rest', 'A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'A1', 'A2', 'end'],
      [...CHORDS.map((c) => 'a' + c), 'aEnd'],
      [...CHORDS.map((c) => 'b' + c), 'bEnd']
  ],
  lift: [1, 2, 3, 4, 5]
};
```

Create `scripts/sid-demos/filter-groove.mjs`:

```js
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
```

Note: `...STABS` twice ends with `{t:0}` and `...BASS_B` twice ends with `{t:0}`, so every order list ends at transpose 0. Each voice has 24 patterns of 16 rows.

Create `scripts/sid-demos/jingle.mjs`:

```js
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
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 demo specs ok
synth-studio-sid: all checks passed
```
If the jingle length check fails, look at the funk tempo first. Command E with speed entry `[7, 5]` must give rows of 7 and 5 frames (gplay.c `funktable`). Report the measured value to the controller instead of loosening the check.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/sid-demos/chip-ballad.mjs scripts/sid-demos/filter-groove.mjs scripts/sid-demos/jingle.mjs scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): demo specs chip ballad, filter groove and jingle" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/sid-demos/chip-ballad.mjs scripts/sid-demos/filter-groove.mjs scripts/sid-demos/jingle.mjs scripts/test-synth-studio-sid.mjs
```
Expected from detect-changes: only the four files, with no `partial` or `truncated` flag.

---

### Task 7: Demo builder, loudness fit and the shipped demos

**Files:**
- Create: `scripts/build-sid-demos.mjs`
- Create (generated): `ui/js/desktop/apps/sid-demos/{title-theme,demo-intro,chip-ballad,filter-groove,jingle}.{sng,sid}`, `ui/js/desktop/apps/sid-demos/demos.json`
- Modify: `scripts/test-synth-studio-sid.mjs`
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that the file is clean and run `impact "p5Content"`, as in Task 2. Insert above `async function p5Content() {`:

```js
async function p5Demos() {
  const { lib, assert, fs, path } = await p5Env();
  const M = lib.Model;
  const dir = path.join(lib.ROOT, 'ui/js/desktop/apps/sid-demos');
  const demos = JSON.parse(fs.readFileSync(path.join(dir, 'demos.json'), 'utf8'));
  const ids = ['title-theme', 'demo-intro', 'chip-ballad', 'filter-groove', 'jingle'];
  assert.deepEqual(demos.map((d) => d.id), ids);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['demos.json', ...ids.flatMap((id) => [id + '.sid', id + '.sng'])].sort());
  const roms = lib.loadRoms();
  for (const d of demos) {
      assert.equal(d.sng, d.id + '.sng');
      assert.equal(d.sid, d.id + '.sid');
      assert.equal(d.subtune, 0);
      const sng = new Uint8Array(fs.readFileSync(path.join(dir, d.sng)));
      const sid = new Uint8Array(fs.readFileSync(path.join(dir, d.sid)));
      assert.deepEqual(M.serialize(M.parse(sng)), sng, d.id + ' model round trip');
      const eng = lib.freshEngine('goat');
      const h = eng.create(lib.RATE);
      let saved;
      try { eng.loadSong(h, sng); saved = eng.saveSong(h); } finally { eng.destroy(h); }
      assert.deepEqual(new Uint8Array(saved), sng, d.id + ' goat.wasm save oracle');
      assert.equal(lib.sha256(sid), d.sha256Sid, d.id + ' sid hash');
      const header = M.parseSidHeader(sid);
      assert.equal(header.magic, 'PSID');
      assert.equal(header.title, d.title);
      assert.equal(header.songs, 1);
      assert.ok(d.lengthMs >= 20000 && d.lengthMs <= 60000, d.id + ' length ' + d.lengthMs);
      assert.ok(Math.abs(d.lufs + 16) <= 1 && d.truePeak <= -1, d.id + ' gate ' + d.lufs + ' / ' + d.truePeak);
  }
  // Lean suite: the render golden of the shortest demo only. `build-sid-demos.mjs --check` re-renders all five.
  const short = demos.reduce((a, b) => (b.lengthMs < a.lengthMs ? b : a));
  const r = lib.renderSid(new Uint8Array(fs.readFileSync(path.join(dir, short.sid))), short.lengthMs, { subtune: short.subtune, name: short.sid, roms });
  assert.equal(lib.sha256(r.wav), short.sha256Render, short.id + ' render golden');
  console.log('p5 demos ok');
}
```

In `p5Content`, add `  await p5Demos();` above the end marker.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `p5 demo specs ok`, then
`Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\ui\js\desktop\apps\sid-demos\demos.json'`

- [ ] **Step 3: Implement**

Create `scripts/build-sid-demos.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// SID Studio demo songs (plan 5). Builds the five specs in scripts/sid-demos/ into GTS5 .sng files
// through the song model, exports .sid on goatexport.wasm, measures the song length on goat.wasm,
// renders on sidplay.wasm with the shipped ROMs (renderRequest, ctl []) and fits the master volume
// (command D) and the sustain lift so every demo meets the gate: -16 LUFS +-1, true peak <= -1 dBTP.
// Writes ui/js/desktop/apps/sid-demos/<id>.sng, <id>.sid and demos.json.
//   node scripts/build-sid-demos.mjs              build
//   node scripts/build-sid-demos.mjs --check      rebuild in memory and compare with the files
//   node scripts/build-sid-demos.mjs --wav <dir>  also write <dir>/<id>.wav for listening
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, Model, buildSong, nominalSeconds, exportSid, songLength, renderSid, loadRoms, measureWav, sha256 } from './sid-demos/lib.mjs';
import titleTheme from './sid-demos/title-theme.mjs';
import demoIntro from './sid-demos/demo-intro.mjs';
import chipBallad from './sid-demos/chip-ballad.mjs';
import filterGroove from './sid-demos/filter-groove.mjs';
import jingle from './sid-demos/jingle.mjs';

const OUT = path.join(ROOT, 'ui/js/desktop/apps/sid-demos');
const SPECS = [titleTheme, demoIntro, chipBallad, filterGroove, jingle];
const IDS = ['title-theme', 'demo-intro', 'chip-ballad', 'filter-groove', 'jingle'];
const TARGET_LUFS = -16;
const LUFS_TOLERANCE = 1;
const MAX_TRUE_PEAK = -1;
const FIT_LUFS = 0.5;
const MAX_LIFT = 4;
const MAX_ROUNDS = 8;
const MIN_MS = 20000;
const MAX_MS = 60000;
const ARRANGE_LIMIT = 128 * 1024;
const TOTAL_LIMIT = 100 * 1024;

const round2 = (v) => Math.round(v * 100) / 100;
const inGate = (c) => Math.abs(c.lufs - TARGET_LUFS) <= LUFS_TOLERANCE && c.truePeak <= MAX_TRUE_PEAK;

function candidate(spec, settings, volume, lift, lengthMs, roms) {
  const { song } = buildSong(spec, { volume, lift });
  const sng = Model.serialize(song);
  const sid = exportSid(sng, settings);
  const { wav } = renderSid(sid, lengthMs, { name: spec.id + '.sid', roms });
  const m = measureWav(wav);
  return { volume, lift, sng, sid, wav, lufs: m.lufs, truePeak: m.truePeak };
}

// The volume only scales the mix; the sustain lift adds loudness without raising the envelope
// peaks, so it fixes both "too quiet at volume 15" and "true peak too high at the target".
function fit(spec, settings, lengthMs, roms) {
  const log = [];
  for (let lift = 0; lift <= MAX_LIFT; lift++) {
      const tried = new Map();
      let volume = 15;
      for (let round = 0; round < MAX_ROUNDS && !tried.has(volume); round++) {
          const c = candidate(spec, settings, volume, lift, lengthMs, roms);
          tried.set(volume, c);
          log.push('lift ' + lift + ', volume ' + volume + ': ' + c.lufs.toFixed(2) + ' LUFS, ' + c.truePeak.toFixed(2) + ' dBTP');
          const err = TARGET_LUFS - c.lufs;
          if (Math.abs(err) <= FIT_LUFS && c.truePeak <= MAX_TRUE_PEAK) break;
          if (err > 0 && volume === 15) break;
          volume = Math.max(1, Math.min(15, Math.round(volume * Math.pow(10, err / 20))));
      }
      const ok = [...tried.values()].filter(inGate)
          .sort((a, b) => Math.abs(a.lufs - TARGET_LUFS) - Math.abs(b.lufs - TARGET_LUFS) || b.volume - a.volume);
      if (ok.length) return ok[0];
  }
  throw new Error(spec.id + ': no volume and lift meet the gate (-16 LUFS +-1, true peak <= -1 dBTP)\n  ' + log.join('\n  '));
}

function buildDemo(spec, roms) {
  const settings = Model.normalizeSettings(spec.settings || {});
  const probe = buildSong(spec, {});
  const nominal = nominalSeconds(spec, probe.rows);
  if (nominal < 20 || nominal > 60) throw new Error(spec.id + ': nominal length ' + nominal + ' s is outside 20-60 s');
  const lengthMs = songLength(Model.serialize(probe.song), settings, 0);
  if (!(lengthMs >= MIN_MS && lengthMs <= MAX_MS)) throw new Error(spec.id + ': song length ' + lengthMs + ' ms is outside 20-60 s');
  if (Math.abs(lengthMs - nominal * 1000) > 1500) {
      console.warn('WARNING ' + spec.id + ': nominal ' + nominal.toFixed(2) + ' s, measured ' + (lengthMs / 1000).toFixed(2) + ' s');
  }
  const best = fit(spec, settings, lengthMs, roms);
  const again = Model.serialize(Model.parse(best.sng));
  if (Buffer.compare(Buffer.from(again), Buffer.from(best.sng)) !== 0) throw new Error(spec.id + ': .sng does not round-trip through the model');
  const header = Model.parseSidHeader(best.sid);
  if (!header || header.magic !== 'PSID' || header.songs !== 1 || header.title !== spec.title
      || header.models[0] !== settings.model || header.clock !== settings.clock) throw new Error(spec.id + ': unexpected .sid header');
  if (best.sid.length > ARRANGE_LIMIT) throw new Error(spec.id + ': .sid is over 128 KiB');
  if (songLength(best.sng, settings, 0) !== lengthMs) throw new Error(spec.id + ': the song length changed with the volume');
  const entry = {
      id: spec.id, title: spec.title, style: spec.style, sng: spec.id + '.sng', sid: spec.id + '.sid', subtune: 0,
      lengthMs, settings, lufs: round2(best.lufs), truePeak: round2(best.truePeak),
      sha256Render: sha256(best.wav), sha256Sid: sha256(best.sid)
  };
  console.log(spec.id + ': ' + (lengthMs / 1000).toFixed(2) + ' s, volume ' + best.volume + ', lift ' + best.lift
      + ', ' + entry.lufs.toFixed(2) + ' LUFS, ' + entry.truePeak.toFixed(2) + ' dBTP');
  return { entry, sng: Buffer.from(best.sng), sid: Buffer.from(best.sid), wav: best.wav };
}

const demosText = (entries) => '[\n' + entries.map((e) => '  ' + JSON.stringify(e)).join(',\n') + '\n]\n';

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const wavAt = args.indexOf('--wav');
  const wavDir = wavAt >= 0 ? args[wavAt + 1] : null;
  if (wavAt >= 0 && !wavDir) throw new Error('--wav needs a directory');
  if (SPECS.map((s) => s.id).join(',') !== IDS.join(',')) throw new Error('spec ids differ from ' + IDS.join(', '));
  const roms = loadRoms();
  const results = SPECS.map((spec) => buildDemo(spec, roms));
  const files = new Map();
  for (const r of results) { files.set(r.entry.sng, r.sng); files.set(r.entry.sid, r.sid); }
  const json = demosText(results.map((r) => r.entry));
  const total = [...files.values()].reduce((n, b) => n + b.length, 0) + Buffer.byteLength(json);
  if (total > TOTAL_LIMIT) throw new Error('demo files total ' + total + ' bytes, over 100 KiB');
  if (wavDir) {
      fs.mkdirSync(wavDir, { recursive: true });
      for (const r of results) fs.writeFileSync(path.join(wavDir, r.entry.id + '.wav'), r.wav);
  }
  if (check) {
      const problems = [];
      for (const [name, bytes] of files) {
          const file = path.join(OUT, name);
          if (!fs.existsSync(file) || Buffer.compare(fs.readFileSync(file), bytes) !== 0) problems.push(name + ' differs');
      }
      const jsonFile = path.join(OUT, 'demos.json');
      if (!fs.existsSync(jsonFile) || fs.readFileSync(jsonFile, 'utf8').replace(/\r\n/g, '\n') !== json) problems.push('demos.json differs');
      if (fs.existsSync(OUT)) for (const name of fs.readdirSync(OUT)) if (name !== 'demos.json' && !files.has(name)) problems.push(name + ' is not a demo file');
      if (problems.length) {
          for (const p of problems) console.error('FAIL ' + p);
          process.exit(1);
      }
      console.log('build-sid-demos: check passed (' + results.length + ' demos, ' + total + ' bytes)');
      return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  for (const name of fs.readdirSync(OUT)) if (name !== 'demos.json' && !files.has(name)) fs.rmSync(path.join(OUT, name), { force: true });
  for (const [name, bytes] of files) fs.writeFileSync(path.join(OUT, name), bytes);
  fs.writeFileSync(path.join(OUT, 'demos.json'), json);
  console.log('build-sid-demos: wrote ' + results.length + ' demos (' + total + ' bytes)');
}

try {
  main();
} catch (err) {
  console.error('build-sid-demos: ' + ((err && err.message) || err));
  process.exit(1);
}
```

Build the demos and keep listening copies in the scratch folder:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-demos.mjs --wav C:\disposable\sid-studio\demos-wav
```
Expected (the numbers differ, but every line stays inside the gate):
```
title-theme: 48.xx s, volume NN, lift N, -16.xx LUFS, -x.xx dBTP
demo-intro: 42.xx s, volume NN, lift N, -1x.xx LUFS, -x.xx dBTP
chip-ballad: 56.xx s, volume NN, lift N, -1x.xx LUFS, -x.xx dBTP
filter-groove: 46.xx s, volume NN, lift N, -1x.xx LUFS, -x.xx dBTP
jingle: 2x.xx s, volume NN, lift N, -1x.xx LUFS, -x.xx dBTP
build-sid-demos: wrote 5 demos (NNNNN bytes)
```
If a demo fails the gate even at lift 4, the error lists every try. Report that log to the controller and do not change the gate. The likely fix is in the spec: raise the `sr` sustain nibbles of the pitched instruments, or shorten drum decays.

Optional listening check (earshot `measure` on `C:\disposable\sid-studio\demos-wav\*.wav`): the LUFS should match the build log within 0.1 LU.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-demos.mjs --check
```
Expected: the same five demo lines, then `build-sid-demos: check passed (5 demos, NNNNN bytes)`.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 demo specs ok
p5 demos ok
synth-studio-sid: all checks passed
```

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git check-attr binary -- ui/js/desktop/apps/sid-demos/jingle.sng ui/js/desktop/apps/sid-demos/jingle.sid
```
Expected: both report `binary: set`. If not, plan 1's `.gitattributes` lines are missing; stop and report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/build-sid-demos.mjs ui/js/desktop/apps/sid-demos scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): five demo songs with the loudness gate" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/build-sid-demos.mjs ui/js/desktop/apps/sid-demos scripts/test-synth-studio-sid.mjs
```
Expected from detect-changes: the builder, 11 files under `sid-demos/` and the test change, with no `partial` or `truncated` flag.

---

### Task 8: Web assets, third-party notices and final verification

**Files:**
- Modify: `assets/web-assets.json:5`
- Modify: `licences/THIRD_PARTY_NOTICES.md` (insert directly above `## Browser Linux (unkernel)`, at line 114 today; plan 1's SID engines section sits right above it)
- Modify: `scripts/test-synth-studio-sid.mjs`
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Check that all three files are clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE; git diff --quiet -- licences/THIRD_PARTY_NOTICES.md; $LASTEXITCODE; git diff --quiet -- assets/web-assets.json; $LASTEXITCODE
```
Expected: `0`, `0`, `0`. If `THIRD_PARTY_NOTICES.md` is dirty from someone else, do not edit it. Finish the other steps and report to the controller.

Run `impact "p5Content"`, as in Task 2. Insert above `async function p5Content() {`:

```js
async function p5Notices() {
  const { lib, assert, fs, path } = await p5Env();
  const read = (f) => fs.readFileSync(path.join(lib.ROOT, f), 'utf8').replace(/\r\n/g, '\n');
  const web = JSON.parse(read('assets/web-assets.json'));
  const ui = web.roots.find((r) => r.source === 'ui');
  for (const ext of ['.sid', '.sng', '.bin', '.json', '.txt']) assert.ok(ui.extensions.includes(ext), 'web-assets.json misses ' + ext);
  const notices = read('licences/THIRD_PARTY_NOTICES.md');
  const at = notices.indexOf('## Synth Studio SID — C64 ROMs and HVSC selection');
  assert.ok(at >= 0, 'THIRD_PARTY_NOTICES.md misses the ROM and HVSC section');
  assert.ok(at < notices.indexOf('## Browser Linux (unkernel)'), 'the section must sit above Browser Linux');
  const section = notices.slice(at, notices.indexOf('\n## ', at + 1));
  for (const s of ['901227-03', '901226-01', 'ef0debabd190f1f29892fad624dfd16f55755950', 'Commodore', 'Cloanto', 'HVSC', '#85',
      'tools/sid-content/sources.json', 'hvsc/NOTICE.txt', 'player.s']) assert.ok(section.includes(s), 'the section misses ' + s);
  console.log('p5 notices ok');
}
```

In `p5Content`, add `  await p5Notices();` above the end marker.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `p5 demos ok`, then
`AssertionError [ERR_ASSERTION]: web-assets.json misses .sid`

- [ ] **Step 3: Implement**

In `assets/web-assets.json` line 5, replace the end of the ui root's extension list

```
".zip", ".rbm", ".rbs", ".mod"]},
```
with
```
".zip", ".rbm", ".rbs", ".mod", ".sid", ".sng"]},
```

In `licences/THIRD_PARTY_NOTICES.md`, insert this section directly above the line `## Browser Linux (unkernel)`, followed by one blank line:

```markdown
## Synth Studio SID — C64 ROMs and HVSC selection

**C64 ROMs.** `ui/js/vendor/sid/roms/` holds the C64 KERNAL (`kernal-901227-03.bin`, part
901227-03) and BASIC V2 (`basic-901226-01.bin`, part 901226-01) ROM images, 8 KiB each, unchanged
from the VICE source tree (https://github.com/VICE-Team/svn-mirror at commit
ef0debabd190f1f29892fad624dfd16f55755950, files `vice/data/C64/kernal-901227-03.bin` and
`vice/data/C64/basic`). They are copyright Commodore Business Machines. According to Cloanto, the
current rights holder, they are distributed only under licence
(https://www.c64forever.com/kb/13-122). They are shipped by the project owner's decision of
2026-12-05, the same as RB-338's `Standard.rbm` and the Tracker's ST sample disks. The SID Player
uses them only to play RSID and BASIC tunes. The character ROM is not shipped. URLs, sizes and
SHA-256 hashes are pinned in `tools/sid-content/sources.json`; `roms/NOTICE.txt` repeats this
notice.

**HVSC selection.** `ui/js/vendor/sid/hvsc/` holds 50 unchanged `.sid` files from the High Voltage
SID Collection (HVSC) #85 (https://www.hvsc.c64.org/), downloaded one by one from
`https://www.hvsc.c64.org/download/C64Music/<path>`, and `index.json` with their entries from the
HVSC documents `Songlengths.md5` and `STIL.txt`. All tunes are copyrighted by their authors; HVSC
grants no licence for them. They are shipped by the project owner's decision of 2026-12-05.
`hvsc/NOTICE.txt` names HVSC and lists every tune with its HVSC path and every composer, and
`index.json` carries the same names. `scripts/build-sid-content.mjs` pins every URL, size and
SHA-256 in `tools/sid-content/sources.json` and runs only at build time; the app never fetches
HVSC at runtime.

**Demo songs.** `ui/js/desktop/apps/sid-demos/` holds five original songs written for AuraGo
(`scripts/sid-demos/*.mjs`, MIT). Their `.sid` exports embed the GoatTracker 2 playroutine
(`player.s`, whose header says "Use it, or song binaries created from it freely for any purpose,
commercial or noncommercial"), relocated by `goatexport.wasm` (see the SID engines section above).
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected output ends with:
```
p5 demos ok
p5 notices ok
synth-studio-sid: all checks passed
```

Final verification (slice map row 5 plus guards):

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-content.mjs --check
```
Expected: `roms: 2 files ok`, `hvsc: 50 tunes ok (...)`, `build-sid-content: check passed`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-demos.mjs --check
```
Expected: five demo lines, then `build-sid-demos: check passed (5 demos, NNNNN bytes)`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio
```
Expected: the Tracker and registration tests pass, and the run ends with `synth-studio-sid: all checks passed`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-vendor.mjs --check
```
Expected: plan 1's passing line. `roms/` and `hvsc/` are not part of the vendor check.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./cmd/assetpack/ -count=1; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1 -v 2>&1 | Select-String -Pattern '^(--- |ok|FAIL)'
```
Expected: `ok  	github.com/.../cmd/assetpack`, then `--- PASS: TestShippedWebAssetsLoadNothingExternal` and an `ok` line for `./ui`. Count one PASS line.

Controller runs (not subagents): the browser test from plan 0 section 4 once the Player (plan 4) is in:
`$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add assets/web-assets.json licences/THIRD_PARTY_NOTICES.md scripts/test-synth-studio-sid.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- licences/THIRD_PARTY_NOTICES.md scripts/test-synth-studio-sid.mjs && git commit -m "docs(sid): ship .sid/.sng assets and the ROM and HVSC notices" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- assets/web-assets.json licences/THIRD_PARTY_NOTICES.md scripts/test-synth-studio-sid.mjs
```
Expected from detect-changes: only the three files, with no `partial` or `truncated` flag.

---

## Self-review

**Spec coverage (spec section → task):**
- 7.1 C64 ROMs (VICE tree, pinned commit, SHA-256, `roms/`, Commodore/Cloanto notice) → Task 2 (script, pins, files, `roms/NOTICE.txt`), Task 8 (THIRD_PARTY section).
- 7.2 HVSC selection:
  - 50 tunes with a composer spread including Laxity, Drax and modern scene composers; at least 2 RSID, 1 BASIC and 1 2SID; ≤ 64 KiB → Task 3 (46 named + `--scan` roles), checked by `selectionProblems` and `p5Hvsc`.
  - Per-file pinned download, no 7z → Task 2 (`obtain`, `fetchVerified`, `hvscUrl`).
  - Songlengths and STIL entries from the pinned documents → Task 2 (`parseDocuments`, `tuneRecord`).
  - Output: flat files, `index.json` (plan 0 shape) and the notice that lists every composer → Tasks 2 and 3.
  - `--check` without downloading → Task 2 (`check`, `offlineDocuments`).
- 7.3 Demo songs:
  - Five original songs from specs in `scripts/sid-demos/*.mjs`, GTS5 through the JS model → Tasks 4-6.
  - `.sid` export (through goatexport, per plan 0 L1) → Tasks 1 and 7.
  - Styles: title theme, demoscene intro, arpeggio ballad, filter-sweep groove, jingle → Tasks 5-6.
  - Stored as `.sng`/`.sid`/`demos.json` → Task 7.
  - Loudness gate through sidplay.wasm in Node → Tasks 4 (meter) and 7 (fit, `--check`, test).
- 10.6 / slice map: `.sid`/`.sng` in `web-assets.json` → Task 8.
- 10.12 licences → Task 8.
- 12 Testing:
  - PSID/RSID header parse for the HVSC selection; Songlengths/STIL entries → `p5Hvsc` plus `--check`.
  - sidplay smoke on the RSID, BASIC and 2SID tunes with ROMs → `p5Hvsc`.
  - Demo SHA-256 golden → `p5Demos`.
  - GTS5 round trip and goat oracle for the demo songs → `p5Demos`.
  - `build-sid-content.mjs --check` and `build-sid-demos.mjs --check` → Task 8.
  - Demo song size under 0.1 MB → `TOTAL_LIMIT` in Task 7.

**Placeholder scan:** done. Every code step shows complete code, and no step says TBD or "similar to". Two parts depend on live data and are given as exact rules, not placeholders: the tune list replacements (Task 3, rules 1-4 plus the reserve list) and the commit body of Task 3 (filled from the recorded replacements).

**Name consistency:** checked against plan 0.
- Globals and modules: `SynthStudioSidAbi`, `SynthStudioSidModel`, `self.SynthStudioSidWorker.{renderRequest, exportRequest, songLengthRequest, handlers}`.
- Engine and ABI calls: `instantiateSync`, `goatCtl`, `setRoms`, `loadSong`/`saveSong`.
- Model calls: `emptySong`, `serialize`, `parse`, `validate`, `normalizeSettings`, `parseSidHeader`, `parseSonglengths`, `parseStil`, `hvscFileName`, `NOTE`.
- Vendor paths and the index/demos shapes follow plan 0 sections 3h and 3i.
- Demo ids are `title-theme`, `demo-intro`, `chip-ballad`, `filter-groove`, `jingle`.
- Test section is `p5Content`, and the file still ends with `synth-studio-sid: all checks passed`.

## Notes for the controller

**Deviations and additions (new in plan 5):**
1. `sources.json` adds a `"bytes"` field to every HVSC document and tune entry; plan 0 lists only `path` and `sha256`. Empty pins are `"bytes":0,"sha256":""` until `--pin` fills them.
2. `build-sid-content.mjs` gets these modes on top of build and `--check`:
   - `--pin`: trust on first use for HVSC hashes, which cannot be known offline (same idea as `build-tracker-samples.mjs`).
   - `--scan rsid|basic|2sid`: fills the role slots from STIL and file-name filters.
   - `--part roms|hvsc`: limits a build or check to one part.

   `--check` re-derives lengths and STIL only when the pinned documents are in the cache; otherwise it says so and keeps the committed values.
3. Tune `id` (new in plan 5) is `slugOf(path)`: composer folder + `-` + file stem, lowercase, with non-alphanumerics turned into `-`.
4. RSID role counting: "2 RSID tunes" means RSID files without the BASIC flag. The BASIC tune is counted separately.
5. Demo spec format (new in plan 5):
   - `{id, title, style, feature, settings, framesPerRow, instruments, tables, patterns, orders, lift}`;
   - the `lib.mjs` API (`buildSong`, `parsePattern`, `layoutTable`, `noteByte`, `absNote`, `nominalSeconds`, the table helpers, `DRUM_WAVES`, `SQUARE`, `AUTHOR = 'AuraGo SID Studio'`, `COPYRIGHT = '2026 AuraGo'`);
   - the test helpers `p5Env`, `p5TinySong`, `P5_SPEC_IDS`, `P5_FEATURES`, `p5UsesCmd`, `p5Jumps`.
6. Loudness fit:
   - The master volume goes in as command D on row 0 of voice 3's first pattern, else voice 2's, else voice 1's.
   - "lift" raises the sustain nibble of listed slots. It replaces a "tame" (lower the level) idea, because SID envelope peaks are fixed: lowering sustain cannot cut the true peak, while raising it lowers the peak-to-loudness ratio.
   - Volume and lift live inside the `.sng`; `demos.json` keeps plan 0's shape.
7. Rendering choices:
   - `sha256Render` is the sidplay render with the shipped ROMs passed as `renderRequest(eng, req, {kernal, basic})`, as the Player's Worker would hold them.
   - Render name `<id>.sid`, `ctl: []`, full `lengthMs`.
8. Spec 7.3 says `.sid` export goes "through goat.wasm". Plan 0 (L1) supersedes this: the export runs on goatexport.wasm.
9. The meter source is `scripts/tracker-demos/lib.mjs` (lines 88-199), not `build-tracker-demos.mjs` as plan 0 says. It is copied with `fs` renamed to `rate`, and no Tracker script is imported.

**GoatTracker facts the demos rely on (checked in `gplay.c`):**
- Commands 1-4 last one row: an empty row resets `command` to 0 (tick-0 `CMD_DONOTHING`). Multi-row slides therefore repeat `3xx` on each row (`./3{slide}`).
- Command D only accepts data < 0x10.
- Funk tempo uses `funktable = speed entry - 1`, so rows alternate 7 and 5 frames.
- `gateTimer` (2) must be ≤ the tick reload, which holds for tempo 5, 6, 8 and funk 7/5.
- A note with command 3 does not retrigger.

**Facts not verified offline:**
- **HVSC paths:** none of the 46 named paths or the 12 reserves could be checked. Rough confidence:
  - High: the Hubbard, Galway, Daglish, Tel, Follin, Hülsbeck and Matt Gray folders and their best-known titles.
  - Medium: file-name spellings such as `To_be_on_Top`, `Ghouls_n_Ghosts`, `LED_Storm`, `Ocean_Loader_2`, `Flimbos_Quest`.
  - Low: `Laxity/Alibi`, `Drax/Natural_Wonders`, `Jammer/Kilowatt`, `LFT/Elvenking` (folders likely right, titles guessed).

  `--pin` fails loudly with candidates, and Task 3 gives deterministic replacement rules.
- **HVSC release:** whether the site still serves #85. `--pin` fails if the documents name a different release and tells the agent to report. The user then decides whether to accept a newer release (plan 0's `"hvsc":"#85"` would change).
- **HVSC document formats:** the Songlengths `; /path` + `md5=` layout, full-file MD5 (HVSC ≥ #68), and the STIL keys returned by `Model.parseStil`.
- **BASIC scan:** the heuristic may find nothing. Task 3 says how to add a BASIC tune by hand.
- **ABI and Worker contracts plan 5 assumes from plans 1/2a:**
  - `Abi.instantiateSync` accepts a compiled `WebAssembly.Module`, as the Tracker ABI does;
  - the worker file only uses `self` (plus optional bare `importScripts`), and `handlers.init` sets its ABI;
  - `renderRequest` returns `wav` as a Uint8Array or ArrayBuffer;
  - the third `roms` argument is `{kernal, basic}` of Uint8Array, and null is allowed;
  - `songLengthRequest` returns the loop length of a song whose order lists restart at 0;
  - `SidInfo.subtunes` and `.sids` are filled for sidplay renders.
- **greloc header fields:** the PSID header from goatexport carries `models[0] === settings.model` and `clock === settings.clock` (flags 16/32 and 4); `build-sid-demos.mjs` checks this.
- **Loudness at volume 15:** estimated at -13 to -15 LUFS. If a demo is too quiet even with lift 4, the build fails with its full try log; the fix belongs in the spec, not the gate.

**For other plans:**
- Plan 4 reads `hvsc/index.json` and `sid-demos/demos.json` in plan 0's shapes, unchanged.
- The Player's "Open in Editor" compares against `sha256Sid`.
- Plan 6 can use the demo `.sid` files (all far below 128 KiB) as Arrange fixtures.
- `scripts/AGENTS.md` entries for `build-sid-content.mjs`, `build-sid-demos.mjs` and `scripts/sid-demos/` are not in this slice. The plan that owns the docs (spec 10.11) should add them.
- `npm run test:synth-studio` renders only the shortest demo in full plus four 5–15 s HVSC smokes (controller change for the lean suite); `build-sid-demos.mjs --check` re-renders all five demos.
