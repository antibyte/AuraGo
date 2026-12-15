# Synth Studio Retro Speech — Plan 1: Engines and Vendor Build Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `speech.wasm` (TI-99 CD2501E, Votrax SC-01A and GI SP0256-AL2 cores adapted from MAME) with the plan 0 `rs_*` ABI, ship it with its ROMs, notices, JS ABI module and render Worker, and pin its measurements and goldens. Task 1 is the AL2 go/no-go spike.

**Architecture:** The cores from the feasibility probe go into `tools/speech-wasm/src/` with the final pitch paths (D2, D3), utterance resets (P5) and the AL2 cut (P6), behind the frozen C ABI of plan 0 contract 4a. `scripts/build-speech-vendor.mjs` builds one standalone wasm with the pinned emsdk 7.0.1 and writes a manifest. `scripts/build-speech-content.mjs` downloads and converts the two ROMs. `synth-studio-speech-abi.js` (UMD) and `synth-studio-speech-worker.js` (classic Worker) wrap the engine. `tools/speech-wasm/measure.mjs` produces `measurements.json`. The Node tests produce `goldens.json` and check both.

**Tech Stack:** C++20 compiled with emscripten 7.0.1 (`em++`, `STANDALONE_WASM`), Node 22 (ES modules, `node:assert`), plain browser JavaScript (UMD, classic Worker), PowerShell.

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

Created (all new in this plan unless marked):

- `tools/speech-wasm/emsdk-version.txt`: the pinned emsdk version, `7.0.1`.
- `tools/speech-wasm/PROVENANCE.md`: original MAME URLs and SHA-256 values, the SHA-256 of each probe copy, and a summary of the AuraGo changes.
- `tools/speech-wasm/src/mame/sp0256.cpp`, `sp0256.h`: the SP0256-AL2 core (D3 pitch path, P5 reset, P6 cut).
- `tools/speech-wasm/src/mame/votrax.cpp`, `votrax.h`: the SC-01A core (D2 pitch path, P5 reset).
- `tools/speech-wasm/src/mame/tms5220.cpp`, `tms5220.h`, `tms5110r.hxx`: the TMS5220/CD2501E core and its tables (D3 pitch path, P5 reset).
- `tools/speech-wasm/src/aurago/mame_shim.h`: the MIT shim that replaces the MAME framework.
- `tools/speech-wasm/src/aurago/rs_abi.h`: plan 0 contract 4a, verbatim.
- `tools/speech-wasm/src/aurago/rs_abi.cpp`: the ABI and the host logic per chip.
- `tools/speech-wasm/src/aurago/rs_resample.h`, `rs_resample.cpp`: the 32-tap Kaiser resampler (native rate to 44.1 kHz).
- `tools/speech-wasm/measure.mjs` (new in plan 1): the measurement script and the render and analysis helpers the tests share.
- `tools/speech-wasm/measurements.json`: leads, sc01 lag, gain tables, native durations, native pitch (plan 0 4m).
- `tools/speech-wasm/goldens.json`: D7 render hashes.
- `tools/speech-content/sources.json`: `schema` and the `roms` group (plan 0 4m).
- `scripts/build-speech-vendor.mjs`: builds `speech.wasm` and `manifest.json`; `--check`, `--verify`.
- `scripts/build-speech-content.mjs`: pinned ROM downloads and the AL2 conversion; `--check`, `--pin`. Plan 2 adds groups.
- `scripts/test-synth-studio-speech.mjs`: the Node tests; plan 1 owns section `p1Engine`.
- `ui/js/desktop/apps/synth-studio-speech-abi.js`: `SynthStudioSpeechAbi` (plan 0 4b).
- `ui/js/desktop/apps/synth-studio-speech-worker.js`: the render Worker (plan 0 4c).
- `ui/js/vendor/speech/speech.wasm`, `manifest.json`: the engine and its manifest.
- `ui/js/vendor/speech/roms/sc01a.bin`, `roms/sp0256a-al2.bin`, `roms/NOTICE.txt`: the ROMs and their notice.
- `ui/js/vendor/speech/NOTICE.txt`: the vendor notice file (plan 1 writes the heading and sections 1 and 2).

Modified:

- `.gitattributes` (after :80): speech line-ending and binary rules.
- `.gitignore` (after :125): re-include `ui/js/vendor/speech/**/*.bin`.
- `package.json` (:17): `test:synth-studio` runs the speech tests.
- `licences/THIRD_PARTY_NOTICES.md` (between :246 and :248): the engine and ROM sections.

Scratch (never committed): `C:\disposable\speech\copy-adapted.mjs`, `C:\disposable\speech\al2-spike.mjs`.

## Execution

- maker-agent implements each task and writes every file.
- test-agent runs the Step 2 and Step 4 commands and reports the output. It cannot edit files.
- After Task 5 the controller dispatches one combined reader-agent review over the five commits. Fixes from it go into one maker commit.
- Work in the main checkout on `main`. No worktree.
- Task 1 and Task 3 are go/no-go gates (plan 0 section 7.1). On NO-GO, stop without committing and report the output to the controller.
- Indentation in the C++ blocks is tabs, as in the probe files. Keep it when you edit.

---

### Task 1: Engine sources, vendor build, ROMs and the AL2 spike (go/no-go)

**Files:**
- Create: `tools/speech-wasm/emsdk-version.txt`, `tools/speech-wasm/PROVENANCE.md` (written by the copy script)
- Create: `tools/speech-wasm/src/mame/sp0256.cpp`, `votrax.cpp`, `tms5220.cpp`, `tms5110r.hxx` (copied, then edited)
- Create: `tools/speech-wasm/src/mame/sp0256.h`, `votrax.h`, `tms5220.h` (full content below)
- Create: `tools/speech-wasm/src/aurago/mame_shim.h`, `rs_abi.h`, `rs_abi.cpp`, `rs_resample.h`, `rs_resample.cpp`
- Create: `scripts/build-speech-vendor.mjs`, `scripts/build-speech-content.mjs`, `tools/speech-content/sources.json`
- Create: `ui/js/vendor/speech/speech.wasm`, `manifest.json`, `NOTICE.txt`, `roms/sc01a.bin`, `roms/sp0256a-al2.bin`, `roms/NOTICE.txt` (the binaries and `roms/NOTICE.txt` are written by the scripts)
- Modify: `.gitattributes:80-81`, `.gitignore:125-127`, `licences/THIRD_PARTY_NOTICES.md:246-248`
- Test: `C:\disposable\speech\al2-spike.mjs` (scratch)

- [ ] **Step 1: Write the failing test**

Create the scratch folder first (the scripts below live there and it may not exist yet):

```
New-Item -ItemType Directory -Force C:\disposable\speech | Out-Null
```

Write `C:\disposable\speech\al2-spike.mjs` with a file-write tool. It checks the six AL2 criteria of plan 0 section 7.1 against the repo build, through the raw exports.

```js
// al2-spike.mjs - Retro Speech plan 1 Task 1: the AL2 go/no-go criteria of plan 0 section 7.1 on the repo build.
// usage: node C:\disposable\speech\al2-spike.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const VENDOR = 'C:/Users/Andi/Documents/repo/AuraGo/ui/js/vendor/speech';
const RATE = 44100;
const EV_PHONE = 1, EV_F0 = 4, GET_BUSY_SAMPLES = 4;
const AL2 = { PA4: 3, EH: 7, DD1: 21, AA: 24, HH1: 27, LL: 45, WW: 46, ER1: 51, OW: 53 };
const HELLO = [AL2.HH1, AL2.EH, AL2.LL, AL2.OW, AL2.PA4];
const verdicts = [];
const report = (n, ok, text) => { verdicts.push(ok); console.log((ok ? 'GO    ' : 'NO-GO ') + n + ' ' + text); };
const hash = (alg, b) => createHash(alg).update(b).digest('hex');

const wasm = fs.readFileSync(path.join(VENDOR, 'speech.wasm'));
const manifest = JSON.parse(fs.readFileSync(path.join(VENDOR, 'manifest.json'), 'utf8'));
const rom = fs.readFileSync(path.join(VENDOR, 'roms', 'sp0256a-al2.bin'));
const mod = new WebAssembly.Module(wasm);
const ex = new WebAssembly.Instance(mod, { env: { emscripten_notify_memory_growth() {} } }).exports;
ex._initialize();
const heap = () => ex.memory.buffer;

function run(events, frames) {
  const h = ex.rs_create(3);
  if (h <= 0) throw new Error('rs_create ' + h);
  const rp = ex.rs_alloc(rom.length);
  new Uint8Array(heap(), rp, rom.length).set(rom);
  const rc = ex.rs_load_rom(h, rp, rom.length);
  ex.rs_free(rp);
  if (rc !== 0) throw new Error('rs_load_rom ' + rc);
  const ep = ex.rs_alloc(events.length * 40);
  const dv = new DataView(heap(), ep, events.length * 40);
  events.forEach((e, i) => {
    dv.setUint32(i * 40, e.time, true);
    dv.setUint16(i * 40 + 4, e.kind, true);
    dv.setUint16(i * 40 + 6, e.code || 0, true);
    dv.setFloat32(i * 40 + 8, e.value || 0, true);
    for (let k = 0; k < 14; k++) dv.setInt16(i * 40 + 12 + 2 * k, 0, true);
  });
  const pc = ex.rs_play(h, ep, events.length);
  ex.rs_free(ep);
  if (pc !== events.length) throw new Error('rs_play ' + pc);
  const x = new Float32Array(frames);
  const op = ex.rs_alloc(4096 * 4);
  for (let i = 0; i < frames; i += 4096) {
    const n = Math.min(4096, frames - i);
    if (ex.rs_render(h, op, n) !== n) throw new Error('rs_render');
    x.set(new Float32Array(heap(), op, n), i);
  }
  ex.rs_free(op);
  const busy = ex.rs_get(h, GET_BUSY_SAMPLES);
  ex.rs_destroy(h);
  return { x, busy };
}

// f0 by normalised autocorrelation (the probe's rs.mjs): smallest-lag local maximum within 85% of the best.
function f0acf(x, a, b, fmin = 25, fmax = 1500) {
  const seg = x.subarray(a, b);
  const n = seg.length;
  let mean = 0; for (const v of seg) mean += v; mean /= n;
  const s = Float64Array.from(seg, (v) => v - mean);
  const minLag = Math.floor(RATE / fmax), maxLag = Math.min(Math.ceil(RATE / fmin), Math.floor(n / 2));
  const r = new Float64Array(maxLag + 2);
  const m = n - maxLag - 1;
  let e0 = 0; for (let i = 0; i < m; i++) e0 += s[i] * s[i];
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let acc = 0, e1 = 0;
    for (let i = 0; i < m; i++) { acc += s[i] * s[i + lag]; e1 += s[i + lag] * s[i + lag]; }
    r[lag] = acc / Math.sqrt(e0 * e1 + 1e-30);
  }
  let best = -1; for (let l = minLag; l <= maxLag; l++) if (r[l] > best) best = r[l];
  let lag = -1;
  for (let l = minLag; l <= maxLag; l++) if (r[l] >= 0.85 * best && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { lag = l; break; }
  if (lag < 0) return 0;
  const y0 = r[lag - 1], y1 = r[lag], y2 = r[lag + 1];
  const den = y0 - 2 * y1 + y2;
  return RATE / (lag + (den !== 0 ? 0.5 * (y0 - y2) / den : 0));
}

const phones = (list, f0) => [{ time: 0, kind: EV_F0, value: f0 }, ...list.map((code) => ({ time: 0, kind: EV_PHONE, code }))];
const W0 = Math.round(0.2 * RATE);
const vowelF0 = (f0) => f0acf(run(phones(new Array(16).fill(AL2.AA), f0), W0 + 8192 + 64).x, W0, W0 + 8192);

// 1. build
const imports = WebAssembly.Module.imports(mod).map((i) => i.module + '.' + i.name);
report(1, manifest.emsdk === '7.0.1' && imports.join(',') === 'env.emscripten_notify_memory_growth' && wasm.length < 250 * 1024,
  'build: emsdk ' + manifest.emsdk + ', imports ' + imports.join(',') + ', ' + wasm.length + ' bytes');
// 2. ROM
report(2, rom.length === 2048 && hash('sha1', rom) === 'e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc'
  && hash('sha256', rom) === '98c280fd082169c54081e503dfe7d7d9a6fd46d4ffcc973e199ea0e1d9bc1ac9',
  'AL2 ROM: ' + rom.length + ' bytes, SHA-1 ' + hash('sha1', rom));
// 3. native
const hello0 = run(phones(HELLO, 0), RATE).busy;
const native = vowelF0(0);
report(3, hello0 === 4999 && Math.abs(native / 108.70 - 1) <= 0.005,
  'native: hello ' + hello0 + ' native samples (want 4999), AA f0 ' + native.toFixed(2) + ' Hz (want 108.70 +-0.5%)');
// 4. F0 = 220 Hz
const hello220 = run(phones(HELLO, 220), RATE).busy;
const at220 = vowelF0(220);
report(4, hello220 === 4999 && Math.abs(at220 / 220 - 1) <= 0.03,
  'F0 220: hello ' + hello220 + ' native samples (want 4999), AA f0 ' + at220.toFixed(2) + ' Hz (want 220 +-3%)');
// 5. no allophone exceeds |x| = 1.0
let worst = { peak: 0, code: -1, f0: 0 };
for (let code = 0; code < 64; code++) {
  for (const f0 of [40, 110, 440, 1000]) {
    const x = run(phones([code, code, code, AL2.PA4], f0), RATE).x;
    let p = 0; for (const v of x) { const a = Math.abs(v); if (a > p) p = a; }
    if (p > worst.peak) worst = { peak: p, code, f0 };
  }
}
report(5, worst.peak <= 1.0, 'peak over 64 allophones x 4 f0: ' + worst.peak.toFixed(4) + ' (allophone ' + worst.code + ' at ' + worst.f0 + ' Hz)');
// 6. speed
const LONG = new Array(40).fill([AL2.HH1, AL2.EH, AL2.LL, AL2.OW, AL2.PA4, AL2.WW, AL2.ER1, AL2.LL, AL2.DD1, AL2.PA4]).flat();
const speeds = [0, 220].map((f0) => {
  const t = process.hrtime.bigint();
  run(phones(LONG, f0), 20 * RATE);
  return 20 / (Number(process.hrtime.bigint() - t) / 1e9);
});
report(6, Math.min(...speeds) >= 100, 'speed: ' + speeds.map((s) => s.toFixed(0) + 'x').join(' native, ') + ' at 220 Hz (want >= 100x)');

console.log(verdicts.every(Boolean) ? 'AL2 spike: GO' : 'AL2 spike: NO-GO');
process.exit(verdicts.every(Boolean) ? 0 : 1);
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\al2-spike.mjs
```

Expected: exit code 1 with `Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\ui\js\vendor\speech\speech.wasm'`.

- [ ] **Step 3: Implement**

**3.1 Shared-file check.** These three shared files must be clean before you edit them (plan 0 section 5):

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- .gitattributes; $LASTEXITCODE; git diff --quiet -- .gitignore; $LASTEXITCODE; git diff --quiet -- licences/THIRD_PARTY_NOTICES.md; $LASTEXITCODE
```

Expected: `0`, `0`, `0`. If one prints `1`, another session has changed it: edit anyway, then stage only your hunks with `keep-hunk.mjs` and the marker `speech|Speech` (plan 0 section 5). Write `C:\disposable\speech\keep-hunk.mjs` with the exact content from plan 0 section 5 first if it does not exist.

**3.2 Copy step: the four large adapted MAME files.** The scratch folder `C:\disposable\speech` was created in Step 1 (create it again with the same command if it is missing). Write `C:\disposable\speech\copy-adapted.mjs`. It verifies the MAME originals in `C:\disposable\speech-plan\src\mame\` against the pinned hashes, verifies the twelve probe files in `C:\disposable\speech-plan\adapted\` against `PROBE_SHA256` (it fails if a probe file changed), copies the four large adapted files with LF line ends, checks an anchor line of the probe adaptation in each, prints the SHA-256 of each copy and writes `tools/speech-wasm/PROVENANCE.md` with the copy hashes and the twelve probe hashes.

```js
// copy-adapted.mjs - Retro Speech plan 1 Task 1: copy the four large adapted MAME files from the feasibility
// probe into tools/speech-wasm/src/mame/ (LF line ends), check them, and write tools/speech-wasm/PROVENANCE.md.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const PROBE = 'C:/disposable/speech-plan';
const REPO = 'C:/Users/Andi/Documents/repo/AuraGo';
const TOOLS = path.join(REPO, 'tools', 'speech-wasm');
const MAME_DIR = path.join(TOOLS, 'src', 'mame');
const COMMIT = 'ff00703ad65a44f4f4a5762bf5495f78423fdf56';
const RAW = 'https://raw.githubusercontent.com/mamedev/mame/' + COMMIT + '/src/devices/sound/';
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const lfBytes = (b) => Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const fail = (m) => { console.error('copy-adapted: ' + m); process.exit(1); };

// The original MAME files at ff00703ad (probe-engines.md): name -> [bytes, sha256]
const ORIGINALS = {
  'sp0256.cpp': [53435, '8ed31375adb42893d159a430f0ce2572faf6c425e652307cfccca582e1824d39'],
  'sp0256.h': [4552, '16fef8368cd2a8d652ac0b81509c7bff51d89b353dbaac5d2278acad9045e7ab'],
  'tms5110r.hxx': [24919, '43b114437812a94073804617f78a4fd72e9874292dc9be44660cf7b8904f6480'],
  'tms5220.cpp': [85255, 'd8756ae20310e4808b2eecf50199740b26c82ffd07b8c87b7d05c4ec7fcce3fe'],
  'tms5220.h': [10268, '560454e7a2e38cc0c81b922933002e15fc213ff6c04b66ff93f142e64f5f129e'],
  'votrax.cpp': [34411, '59f54b78864d195c49419262e7c6675919996039e7bd37de3a23a754992c684b'],
  'votrax.h': [8154, '01cd952c80ad2bc48291a9e81eefc527fcdbc5a1881c8976dfa18c70c4c0b3ca']
};

// SHA-256 of the twelve probe files in adapted/ (LF content, computed 2026-12-10). The copy step fails if one changed.
const PROBE_SHA256 = {
  'sp0256.cpp': '9827b3428d952c350c20e1d1c3cabd615bb91a98296d29a1529ffcb004e5e41b',
  'votrax.cpp': '63d712bd4abadbb17ece1a9600e6e4a9aff625557bf3458f0d22d4e93c841058',
  'tms5220.cpp': '285ad5603164d17fad58e56f95908e4d18c8b2c27da84c5a5cd89e37ad92be5d',
  'tms5110r.hxx': 'd92977e5c69f88b365909ccc0999b8ed493e2a75e38953f2ce77ef1af5d28301',
  'sp0256.h': '435b0c1ea10044f5042468fe475ee2639f108c93c2f5410208d8b313467da13d',
  'votrax.h': 'c3c3282a99192c6c6d9d27efa90ad57f49f7630fdbcc304c2eeda41eec02316d',
  'tms5220.h': '2c4f6a6800eee2cffd7d6362ca0002699c3acc5b2836980f611badbad8dc0143',
  'mame_shim.h': '9dcd8bb02d1c3e3b88cbcae12ea89eccca381024d35cf994b4f512a203cdcc74',
  'rs_abi.h': 'f24a72da0e774365d3bd9b02c806c3abea3e3957f94af1c14e65072f40a6731b',
  'rs_abi.cpp': 'bf24ae4c9e52280f512848e6ae3ff0309a356151a79fc39090a9baac802340cb',
  'rs_resample.h': '436cfbd7cd3b568f508659d01c59acef93c58e771b1e00a3cd0febbf2b4d4235',
  'rs_resample.cpp': 'aa855a14322116acd2984f1809c3bb040730fbec0eadd5ab60bbfb4d0498fa01'
};

// The adapted files over 400 lines; each must contain its anchor, a line of the probe's adaptation.
const COPIES = [
  ['sp0256.cpp', 'AuraGo pitch patch: with a target f0 a voiced frame\'s new coefficients are held'],
  ['votrax.cpp', 'probe option 2: a 32-bit phase accumulator decides the reset'],
  ['tms5220.cpp', 'AuraGo probe option: read the chirp at the true fractional time'],
  ['tms5110r.hxx', 'static const struct tms5100_coeffs T0285_2501E_coeff =']
];

for (const [name, [bytes, sum]] of Object.entries(ORIGINALS)) {
  const f = path.join(PROBE, 'src', 'mame', name);
  if (!fs.existsSync(f)) fail('missing original ' + f);
  const b = fs.readFileSync(f);
  if (b.length !== bytes || sha256(b) !== sum) fail('original ' + name + ' is not the pinned MAME file (' + b.length + ' bytes, ' + sha256(b) + ')');
}
console.log('originals ok: ' + Object.keys(ORIGINALS).length + ' MAME files match the pins');

for (const [name, sum] of Object.entries(PROBE_SHA256)) {
  const f = path.join(PROBE, 'adapted', name);
  if (!fs.existsSync(f)) fail('missing probe file ' + f);
  const got = sha256(lfBytes(fs.readFileSync(f)));
  if (got !== sum) fail('probe file adapted/' + name + ' changed: sha256 ' + got + ', pinned ' + sum);
}
console.log('probe ok: ' + Object.keys(PROBE_SHA256).length + ' adapted files match the pins');

fs.mkdirSync(MAME_DIR, { recursive: true });
const copied = [];
for (const [name, anchor] of COPIES) {
  const out = lfBytes(fs.readFileSync(path.join(PROBE, 'adapted', name)));
  const text = out.toString('latin1');
  const lines = text.split('\n');
  if (lines[0] !== '// license:BSD-3-Clause' || !lines[1].startsWith('// copyright-holders:')
      || !lines[2].startsWith('// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/' + name)) fail(name + ': licence or provenance lines missing');
  if (!text.includes(anchor)) fail(name + ': anchor not found, so this is not the probe adaptation: ' + anchor);
  const dest = path.join(MAME_DIR, name);
  fs.writeFileSync(dest, out);
  if (!fs.readFileSync(dest).equals(out)) fail(name + ': the copy differs from the source');
  copied.push([name, out.length, sha256(out)]);
  console.log('copied ' + name + ' ' + out.length + ' bytes sha256 ' + sha256(out));
}

const md = [
  '# Retro Speech engine sources: provenance',
  '',
  '`src/mame/` holds speech chip cores adapted from MAME (https://github.com/mamedev/mame) at commit',
  '`' + COMMIT + '`, under MAME\'s BSD-3-Clause licence. Each file keeps MAME\'s licence and',
  'copyright lines; line 3 names the original file. `src/aurago/` is AuraGo code (MIT).',
  '`scripts/build-speech-vendor.mjs` builds `ui/js/vendor/speech/speech.wasm` from these files.',
  '',
  '## Original MAME files',
  '',
  '| File | Raw URL | Bytes | SHA-256 |',
  '|---|---|---|---|',
  ...Object.entries(ORIGINALS).map(([name, [bytes, sum]]) => '| ' + name + ' | ' + RAW + name + ' | ' + bytes + ' | ' + sum + ' |'),
  '',
  '## Adapted files',
  '',
  'The adaptation was made in the Retro Speech feasibility probe (2026-12-10). Plan 1 Task 1 copied the',
  'four large files from the probe with LF line ends; the SHA-256 below is of each copy before the plan 1',
  'edits. Plan 1 wrote the three headers from its own text (the probe headers with the plan 1 edits).',
  '',
  '| File | Origin | SHA-256 as copied |',
  '|---|---|---|',
  ...copied.map(([name, , sum]) => '| src/mame/' + name + ' | probe adapted/' + name + ' | ' + sum + ' |'),
  '| src/mame/sp0256.h | plan 1 text, from probe adapted/sp0256.h | - |',
  '| src/mame/votrax.h | plan 1 text, from probe adapted/votrax.h | - |',
  '| src/mame/tms5220.h | plan 1 text, from probe adapted/tms5220.h | - |',
  '| src/aurago/* | AuraGo (MIT) | - |',
  '',
  'SHA-256 of the twelve probe files this plan started from (probe `adapted/`, LF content):',
  '',
  '| Probe file | SHA-256 |',
  '|---|---|',
  ...Object.entries(PROBE_SHA256).map(([name, sum]) => '| adapted/' + name + ' | ' + sum + ' |'),
  '',
  '## AuraGo changes',
  '',
  '- All cores: the MAME device framework (device_t, sound streams, timers, save states, memory regions,',
  '  logging) is replaced by `src/aurago/mame_shim.h` and plain constructors. The caller renders one native',
  '  sample at a time and owns the ROM bytes.',
  '- sp0256: pitch override (D3). A 32-bit phase accumulator fires the impulses, each split over two samples',
  '  by its fractional phase. New coefficients wait for the next target impulse. The native cnt/per counter',
  '  keeps driving rpt, so allophone lengths stay native. `utterance_reset()` restarts the sequencer (P5, P6).',
  '- votrax: pitch override (D2). A 32-bit phase accumulator restarts a 16-bit pitch counter; the filter',
  '  commit and the noise gate read an 8-bit shadow counter at the native period. `utterance_reset()` (P5).',
  '- tms5220: pitch override (D3). A phase accumulator replaces the pitch counter compare, and the chirp is',
  '  read at the fractional position. `utterance_reset()` (P5). `aurago_cd2501e_coeffs()` exposes the tables.',
  '- tms5110r.hxx: unchanged apart from line 3.',
  ''
].join('\n');
fs.writeFileSync(path.join(TOOLS, 'PROVENANCE.md'), md);
console.log('wrote tools/speech-wasm/PROVENANCE.md');
```

Run it:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\copy-adapted.mjs
```

Expected: `originals ok: 7 MAME files match the pins`, `probe ok: 12 adapted files match the pins`, then four lines `copied sp0256.cpp … sha256 <64 hex>`, `copied votrax.cpp …`, `copied tms5220.cpp …`, `copied tms5110r.hxx …`, then `wrote tools/speech-wasm/PROVENANCE.md`. Exit code 0. The four printed copy hashes (these are the pre-edit copies) must equal the probe table values: sp0256.cpp `9827b342…e41b`, votrax.cpp `63d712bd…1058`, tms5220.cpp `285ad560…be5d`, tms5110r.hxx `d92977e5…8301` (the full values are in `PROBE_SHA256`). If one differs, stop. Put the four printed SHA-256 values in your task report.

**3.3 Edits on the copied files.** Use exact-string edits.

`tools/speech-wasm/src/mame/tms5110r.hxx` (line 3 becomes the exact provenance line that `--check` requires):

Old:
```
// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/tms5110r.hxx (unchanged apart from this line)
```
New:
```
// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/tms5110r.hxx
```

`tools/speech-wasm/src/mame/sp0256.cpp`, edit S1 (D3: the fractional impulse is always on with a target f0; a stale carry is dropped):

Old:
```
		if (ov_inc)
		{
			if (!per)
			{
				ov_phase = 0xFFFFFFFFu;    /* unvoiced: fire on the first voiced sample */
				ov_apply_pending();
			}
			else if (!amp)
			{
				ov_phase = 0xFFFFFFFFu;    /* silent (pause): likewise */
				ov_apply_pending();
				samp = 0;
			}
			else
			{
				const uint32_t prev = ov_phase;
				ov_phase += ov_inc;
				samp = 0;
				if (ov_carry) { samp = uint16_t(ov_carry); ov_carry = 0; }
				if (ov_phase < prev)       /* wrapped: one target period elapsed */
				{
					ov_apply_pending();
					samp = amp;
					for (int j = 0; j < 6; j++)
						z_data[j][1] = z_data[j][0] = 0;
					if (ov_frac)
					{
						/* probe option 2: the period began d = ov_phase / ov_inc samples ago;
						 * place the impulse at fractional time (one sample late) by splitting it */
						const uint32_t d16 = uint32_t((uint64_t(ov_phase) << 16) / ov_inc);
						const int a1 = int((int64_t(amp) * d16) >> 16);
						samp = uint16_t(a1);
						ov_carry = amp - a1;
					}
				}
			}
		}
```
New:
```
		if (ov_inc)
		{
			if (!per)
			{
				ov_phase = 0xFFFFFFFFu;    /* unvoiced: fire on the first voiced sample */
				ov_apply_pending();
				ov_carry = 0;
			}
			else if (!amp)
			{
				ov_phase = 0xFFFFFFFFu;    /* silent (pause): likewise */
				ov_apply_pending();
				ov_carry = 0;
				samp = 0;
			}
			else
			{
				const uint32_t prev = ov_phase;
				ov_phase += ov_inc;
				samp = 0;
				if (ov_carry) { samp = uint16_t(ov_carry); ov_carry = 0; }
				if (ov_phase < prev)       /* wrapped: one target period elapsed */
				{
					ov_apply_pending();
					for (int j = 0; j < 6; j++)
						z_data[j][1] = z_data[j][0] = 0;
					/* D3: the period began d = ov_phase / ov_inc samples ago; the impulse is
					 * placed at that fractional time (one sample late) by splitting it over
					 * this sample and the next */
					const uint32_t d16 = uint32_t((uint64_t(ov_phase) << 16) / ov_inc);
					const int a1 = int((int64_t(amp) * d16) >> 16);
					samp = uint16_t(a1);
					ov_carry = amp - a1;
				}
			}
		}
```

`tools/speech-wasm/src/mame/sp0256.cpp`, edit S2 (switching the override off clears the carry; new `utterance_reset()` for P5 and P6):

Old:
```
	if (!inc)
		m_filt.ov_apply_pending();       /* switching off: native rules again */
	m_filt.ov_inc = inc;
}
```
New:
```
	if (!inc)
	{
		m_filt.ov_apply_pending();       /* switching off: native rules again */
		m_filt.ov_carry = 0;
	}
	m_filt.ov_inc = inc;
}

// AuraGo (P5, P6): an utterance start or a cut restarts the sequencer, the filter and the
// scratch ring. The pitch override survives; the next voiced sample fires a target impulse.
void sp0256_device::utterance_reset()
{
	const uint32_t inc = m_filt.ov_inc;
	device_reset();
	m_filt.ov_inc = inc;
	m_filt.ov_phase = 0xFFFFFFFFu;
	m_sc_head = m_sc_tail = 0;
}
```

`tools/speech-wasm/src/mame/votrax.cpp`, edit V1 (constructor; the removed members leave the init list):

Old:
```
	  m_pitch_ov(0), m_noise_shadow(false), m_pitch_shadow(0),
```
New:
```
	  m_pitch_shadow(0),
```

`tools/speech-wasm/src/mame/votrax.cpp`, edit V2 (new `utterance_reset()` after `inflection_w`):

Old:
```
	data &= 3;
	if(m_inflection == data)
		return;

	m_inflection = data;
}
```
New:
```
	data &= 3;
	if(m_inflection == data)
		return;

	m_inflection = data;
}


// AuraGo (P5): an utterance starts on a known pitch and update phase, so the first glottal
// pulse and the first filter commit come at a fixed delay after its first phone is written.
void votrax_sc01_device::utterance_reset()
{
	m_pitch = 0;
	m_pitch_shadow = 0;
	m_pitch_phase = 0;
	m_update_counter = 0;
	m_sample_count = 0;
}
```

`tools/speech-wasm/src/mame/votrax.cpp`, edit V3 (D2 in `chip_update`):

Old:
```
	if(m_pitch_ov) {
		// AuraGo pitch patch: 16-bit counter, reset at the target period
		// round(cclock / f0).  ">=" instead of "==" so a shorter new
		// period cannot make the counter miss and run to 65535.
		m_pitch = (m_pitch + 1) & 0xffff;
		if(m_pitch_fracmode && m_pitch_inc) {
			// probe option 2: a 32-bit phase accumulator decides the reset, so the period
			// alternates between floor and ceil and the average f0 is exact
			const u32 prev = m_pitch_phase;
			m_pitch_phase += m_pitch_inc;
			if(m_pitch_phase < prev)
				m_pitch = 0;
		} else
		if(m_pitch >= m_pitch_ov)
			m_pitch = 0;
	} else {
	m_pitch = (m_pitch + 1) & 0xff;
	if(m_pitch == (0xe0 ^ (m_inflection << 5) ^ (m_filt_f1 << 1)) + 2)
		m_pitch = 0;
	}

	// AuraGo probe option: a native 8-bit shadow counter for the filter
	// commit and the noise gate (off by default: they read m_pitch's low bits).
	m_pitch_shadow = (m_pitch_shadow + 1) & 0xff;
	if(m_pitch_shadow == (0xe0 ^ (m_inflection << 5) ^ (m_filt_f1 << 1)) + 2)
		m_pitch_shadow = 0;
	const u16 gate_pitch = m_noise_shadow ? m_pitch_shadow : m_pitch;
```
New:
```
	if(m_pitch_inc) {
		// AuraGo pitch patch (D2): a 32-bit phase accumulator restarts the
		// counter, so the period alternates between floor and ceil of
		// cclock / f0 and the average f0 is exact.  The counter is 16 bits
		// wide so a long target period cannot wrap it.
		m_pitch = (m_pitch + 1) & 0xffff;
		const u32 prev = m_pitch_phase;
		m_pitch_phase += m_pitch_inc;
		if(m_pitch_phase < prev)
			m_pitch = 0;
	} else {
	m_pitch = (m_pitch + 1) & 0xff;
	if(m_pitch == (0xe0 ^ (m_inflection << 5) ^ (m_filt_f1 << 1)) + 2)
		m_pitch = 0;
	}

	// AuraGo pitch patch (D2): an 8-bit shadow counter at the native period
	// (inflection and F1 formula).  With a target f0 the filter commit and
	// the noise gate read it, so both keep the native cadence.
	m_pitch_shadow = (m_pitch_shadow + 1) & 0xff;
	if(m_pitch_shadow == (0xe0 ^ (m_inflection << 5) ^ (m_filt_f1 << 1)) + 2)
		m_pitch_shadow = 0;
	const u16 gate_pitch = m_pitch_inc ? m_pitch_shadow : m_pitch;
```

`tools/speech-wasm/src/mame/votrax.cpp`, edit V4 (D2 noise gate in `analog_calc`):

Old:
```
	double n = 5e3 * (((m_noise_shadow ? m_pitch_shadow : m_pitch) & 0x40 ? m_cur_noise : false) ? 1 : -1);
```
New:
```
	double n = 5e3 * (((m_pitch_inc ? m_pitch_shadow : m_pitch) & 0x40 ? m_cur_noise : false) ? 1 : -1);
```

`tools/speech-wasm/src/mame/tms5220.cpp`, edit T1 (D3: the fractional chirp read is always on with a target f0):

Old:
```
				if (m_pitch_ov_inc && m_pitch_ov_fracmode && m_current_pitch)
				{
					/* AuraGo probe option: read the chirp at the true fractional time since the
					 * target period began (linear interpolation), against period jitter */
```
New:
```
				if (m_pitch_ov_inc && m_current_pitch)
				{
					/* AuraGo pitch patch (D3): read the chirp at the true fractional time since
					 * the target period began (linear interpolation), against period jitter */
```

`tools/speech-wasm/src/mame/tms5220.cpp`, edit T2:

Old:
```
					/* probe option: how far past the wrap the next sample lies, 16-bit fraction */
```
New:
```
					/* D3: how far past the wrap the next sample lies, 16-bit fraction */
```

**3.4 The three MAME headers, full content.** Write each with a file-write tool.

`tools/speech-wasm/src/mame/sp0256.h`:

```cpp
// license:BSD-3-Clause
// copyright-holders:Joseph Zbiciak,Tim Lindner
// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/sp0256.h
/**********************************************************************

    SP0256 Narrator Speech Processor emulation

**********************************************************************
                            _____   _____
                   Vss   1 |*    \_/     | 28  OSC 2
                _RESET   2 |             | 27  OSC 1
           ROM DISABLE   3 |             | 26  ROM CLOCK
                    C1   4 |             | 25  _SBY RESET
                    C2   5 |             | 24  DIGITAL OUT
                    C3   6 |             | 23  Vdi
                   Vdd   7 |    SP0256   | 22  TEST
                   SBY   8 |             | 21  SER IN
                  _LRQ   9 |             | 20  _ALD
                    A8  10 |             | 19  SE
                    A7  11 |             | 18  A1
               SER OUT  12 |             | 17  A2
                    A6  13 |             | 16  A3
                    A5  14 |_____________| 15  A4

**********************************************************************/

/*
   GI SP0256 Narrator Speech Processor

   By Joe Zbiciak. Ported to MAME by tim lindner.

*/

#ifndef MAME_SOUND_SP0256_H
#define MAME_SOUND_SP0256_H

#pragma once

#include "mame_shim.h"

// AuraGo: no device_t / device_sound_interface base; the caller owns the 64 KiB ROM region.
class sp0256_device
{
public:
	explicit sp0256_device(uint32_t clock);

	void ald_w(uint8_t data);
	int lrq_r();
	int sby_r();

	void set_clock(int clock);
	void bitrevbuff(uint8_t *buffer, unsigned int start, unsigned int length);

	// AuraGo shim entry points (were protected device overrides / framework members)
	void set_rom(const uint8_t *rom) { m_rom = rom; }   // 64 KiB region, AL2 mask ROM at 0x1000
	uint32_t clock() const { return m_clock; }
	void device_start() ATTR_COLD;
	void device_reset() ATTR_COLD;
	void sound_stream_update(float *out, int samples); // was sound_stream_update(sound_stream &)

	// AuraGo pitch patch (D3): 0 = native; otherwise the phase increment per native sample (2^32 = one period)
	void set_pitch_override(uint32_t inc);
	int halted() const { return m_halted; }
	int debug_period() const;   // tests: native impulse period in samples (per + 1), 0 = unvoiced
	// AuraGo (P5, P6): restart the sequencer and the filter at an utterance start or a cut
	void utterance_reset();

private:
	struct lpc12_t
	{
		int update(int num_samp, int16_t *out, uint32_t *optr);
		void regdec();

		int       rpt, cnt;       // Repeat counter, Period down-counter.
		uint32_t  per, rng;       // Period, Amplitude, Random Number Generator
		int       amp;
		int16_t   f_coef[6];      // F0 through F5.
		int16_t   b_coef[6];      // B0 through B5.
		int16_t   z_data[6][2];   // Time-delay data for the filter stages.
		uint8_t   r[16];          // The encoded register set.
		int       interp;

		// AuraGo pitch patch: impulses come from this phase accumulator; cnt/per stay as the shadow
		// counter at the native period, which still drives rpt and the interpolation.
		uint32_t  ov_inc;         // 0 = native pitch
		uint32_t  ov_phase;
		// New coefficients from micro() wait for the next target impulse (natively regdec() forces
		// an impulse, so coefficients always start on a zeroed filter).
		int16_t   ov_f[6], ov_b[6];
		bool      ov_pend;
		int       ov_carry;       // D3: second part of a split impulse, injected on the next sample
		void ov_apply_pending()
		{
			if (!ov_pend) return;
			for (int j = 0; j < 6; j++) { f_coef[j] = ov_f[j]; b_coef[j] = ov_b[j]; }
			ov_pend = false;
		}

	private:
		static int16_t limit(int16_t s);
	};

	uint32_t getb(int len);
	void micro();

	void SET_SBY(int line_state)
	{
		if (m_sby_line != line_state)
		{
			m_sby_line = line_state;
		}
	}

	const uint8_t *m_rom;             // 64K ROM.
	uint32_t       m_clock;           // AuraGo: was device_t::clock()

	int            m_sby_line;        // Standby line state
	int            m_cur_len;         // Fullness of current sound buffer.

	int            m_silent;          // Flag: SP0256 is silent.

	std::unique_ptr<int16_t[]> m_scratch; // Scratch buffer for audio.
	uint32_t       m_sc_head;         // Head pointer into scratch circular buf
	uint32_t       m_sc_tail;         // Tail pointer into scratch circular buf

	lpc12_t        m_filt;            // 12-pole filter
	int            m_lrq;             // Load ReQuest.  == 0 if we can accept a load
	int            m_ald;             // Address LoaD.  < 0 if no command pending.
	int            m_pc;              // Microcontroller's PC value.
	int            m_stack;           // Microcontroller's PC stack.
	int            m_fifo_sel;        // True when executing from FIFO.
	int            m_halted;          // True when CPU is halted.
	uint32_t       m_mode;            // Mode register.
	uint32_t       m_page;            // Page set by SETPAGE

	uint32_t       m_fifo_head;       // FIFO head pointer (where new data goes).
	uint32_t       m_fifo_tail;       // FIFO tail pointer (where data comes from).
	uint32_t       m_fifo_bitp;       // FIFO bit-pointer (for partial decles).
	uint16_t       m_fifo[64];        // The 64-decle FIFO.
};


#endif // MAME_SOUND_SP0256_H
```

`tools/speech-wasm/src/mame/votrax.h`:

```cpp
// license:BSD-3-Clause
// copyright-holders:Olivier Galibert
// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/votrax.h
/***************************************************************************

    votrax.h

    Votrax SC01A simulation

***************************************************************************/
#ifndef MAME_SOUND_VOTRAX_H
#define MAME_SOUND_VOTRAX_H

#pragma once

#include "mame_shim.h"

// AuraGo: no device_t / device_sound_interface base. The phone timer is counted in main-clock
// ticks (18 per stream sample) by the caller, see timer_due() / timer_fire().
class votrax_sc01_device
{
public:
	// construction/destruction
	explicit votrax_sc01_device(uint32_t clock);

	void write(uint8_t data);
	void inflection_w(uint8_t data);
	int request() { return m_ar_state; }

	// AuraGo shim entry points (were protected device overrides / framework members)
	void set_rom(const u8 *rom) { m_rom = rom; }        // the 512-byte internal ROM (sc01a.bin)
	void set_clock(u32 clock);                          // was device_clock_changed()
	u32 clock() const { return m_mainclock; }
	void device_start() ATTR_COLD;
	void device_reset() ATTR_COLD;
	void sound_stream_update(float *out, int samples);  // was sound_stream_update(sound_stream &)

	// AuraGo timer replacement: absolute main-clock tick of the pending phone_tick, or -1
	s64 timer_expire() const { return m_timer_expire; }
	void timer_fire();                                  // runs phone_tick(param) and clears the timer
	s64 now_ticks() const { return m_now_ticks; }       // main-clock ticks at the start of the next sample

	// AuraGo pitch patch (D2): 0 = native; otherwise the phase increment per 20 kHz (main/36)
	// tick, round(f0 / cclock * 2^32)
	void set_pitch_inc(u32 inc) { m_pitch_inc = inc; }
	// AuraGo (P5): restart the pitch accumulator, the pitch and shadow counters and the update
	// timing counters at an utterance start
	void utterance_reset();
	// tests: native pitch period in 20 kHz ticks (the 8-bit counter wraps at 256 when the compare is 256)
	int debug_period() const { int p = (0xe0 ^ (m_inflection << 5) ^ (m_filt_f1 << 1)) + 2; return p > 256 ? 256 : p; }

private:
	// Possible timer parameters
	enum {
		T_COMMIT_PHONE,
		T_END_OF_PHONE
	};

	static const char *const s_phone_table[64];
	static const double s_glottal_wave[9];

	void phone_tick(int param);                     // was TIMER_CALLBACK_MEMBER(phone_tick)
	void timer_adjust(u64 ticks, int param);        // was m_timer->adjust(attotime::from_ticks(ticks, m_mainclock), param)
	u64 rom_u64(int i) const;                       // was reinterpret_cast<const u64 *>(m_rom->base())[i]

	const u8 *m_rom;                                // Internal ROM
	u32 m_mainclock;                                // Current main clock
	double m_sclock;                                // Stream sample clock (40KHz, main/18)
	double m_cclock;                                // 20KHz capacitor switching clock (main/36)
	u32 m_sample_count;                             // Sample counter, to cadence chip updates

	// AuraGo timer replacement
	s64 m_now_ticks;                                // main-clock ticks elapsed (18 per stream sample)
	s64 m_timer_now = 0;                            // expiry tick of the timer callback being run
	bool m_in_timer = false;
	s64 m_timer_expire;                             // -1 = never
	int m_timer_param;

	// AuraGo pitch patch (D2)
	u32 m_pitch_inc = 0;                            // 0 = native pitch counter; else f0 / cclock * 2^32
	u32 m_pitch_phase = 0;                          // phase accumulator; a wrap restarts m_pitch
	u8  m_pitch_shadow;                             // native 8-bit pitch counter for the commit and the noise gate

	// Inputs
	u8 m_inflection;                                // 2-bit inflection value
	u8 m_phone;                                     // 6-bit phone value

	// Outputs
	bool m_ar_state;                                // Current ar state

	// "Unpacked" current rom values
	u8 m_rom_duration;                              // Duration in 5KHz units (main/144) of one tick, 16 ticks per phone, 7 bits
	u8 m_rom_vd, m_rom_cld;                         // Duration in ticks of the "voice" and "closure" delays, 4 bits
	u8 m_rom_fa, m_rom_fc, m_rom_va;                // Analog parameters, noise volume, noise freq cutoff and voice volume, 4 bits each
	u8 m_rom_f1, m_rom_f2, m_rom_f2q, m_rom_f3;     // Analog parameters, formant frequencies and Q, 4 bits each
	bool m_rom_closure;                             // Closure bit, true = silence at cld
	bool m_rom_pause;                               // Pause bit

	// Current interpolated values (8 bits each)
	u8 m_cur_fa, m_cur_fc, m_cur_va;
	u8 m_cur_f1, m_cur_f2, m_cur_f2q, m_cur_f3;

	// Current committed values
	u8 m_filt_fa, m_filt_fc, m_filt_va;             // Analog parameters, noise volume, noise freq cutoff and voice volume, 4 bits each
	u8 m_filt_f1, m_filt_f2, m_filt_f2q, m_filt_f3; // Analog parameters, formant frequencies/Q on 4 bits except f2 on 5 bits

	// Internal counters
	u16 m_phonetick;                                // 9-bits phone tick duration counter
	u8  m_ticks;                                    // 5-bits tick counter
	u16 m_pitch;                                    // 7-bits pitch counter (AuraGo: widened to 16 bits for the pitch patch)
	u8  m_closure;                                  // 5-bits glottal closure counter
	u8  m_update_counter;                           // 6-bits counter for the 625Hz (main/1152) and 208Hz (main/3456) update timing generators

	// Internal state
	bool m_cur_closure;                             // Current internal closure state
	u16 m_noise;                                    // 15-bit noise shift register
	bool m_cur_noise;                               // Current noise output

	// Filter coefficients and level histories
	double m_voice_1[4];
	double m_voice_2[4];
	double m_voice_3[4];

	double m_noise_1[3];
	double m_noise_2[3];
	double m_noise_3[2];
	double m_noise_4[2];

	double m_vn_1[4];
	double m_vn_2[4];
	double m_vn_3[4];
	double m_vn_4[4];
	double m_vn_5[2];
	double m_vn_6[2];

	double m_f1_a[4],  m_f1_b[4];                   // F1 filtering
	double m_f2v_a[4], m_f2v_b[4];                  // F2 voice filtering
	double m_f2n_a[2], m_f2n_b[2];                  // F2 noise filtering
	double m_f3_a[4],  m_f3_b[4];                   // F3 filtering
	double m_f4_a[4],  m_f4_b[4];                   // F4 filtering
	double m_fx_a[1],  m_fx_b[2];                   // Final filtering
	double m_fn_a[3],  m_fn_b[3];                   // Noise shaping

	// Compute a total capacitor value based on which bits are currently active
	static double bits_to_caps(u32 value, std::initializer_list<double> caps_values) {
		double total = 0;
		for(double d : caps_values) {
			if(value & 1)
				total += d;
			value >>= 1;
		}
		return total;
	}

	// Shift a history of values by one and insert the new value at the front
	template<u32 N> static void shift_hist(double val, double (&hist_array)[N]) {
		for(u32 i=N-1; i>0; i--)
			hist_array[i] = hist_array[i-1];
		hist_array[0] = val;
	}

	// Apply a filter and compute the result. 'a' is applied to x (inputs) and 'b' to y (outputs)
	template<u32 Nx, u32 Ny, u32 Na, u32 Nb> static double apply_filter(const double (&x)[Nx], const double (&y)[Ny], const double (&a)[Na], const double (&b)[Nb]) {
		double total = 0;
		for(u32 i=0; i<Na; i++)
			total += x[i] * a[i];
		for(u32 i=1; i<Nb; i++)
			total -= y[i-1] * b[i];
		return total / b[0];
	}

	void build_standard_filter(double *a, double *b,
							   double c1t, // Unswitched cap, input, top
							   double c1b, // Switched cap, input, bottom
							   double c2t, // Unswitched cap, over first amp-op, top
							   double c2b, // Switched cap, over first amp-op, bottom
							   double c3,  // Cap between the two op-amps
							   double c4); // Cap over second op-amp

	void build_noise_shaper_filter(double *a, double *b,
								   double c1,  // Cap over first amp-op
								   double c2t, // Unswitched cap between amp-ops, input, top
								   double c2b, // Switched cap between amp-ops, input, bottom
								   double c3,  // Cap over second amp-op
								   double c4); // Switched cap after second amp-op

	void build_lowpass_filter(double *a, double *b,
							  double c1t,  // Unswitched cap, over amp-op, top
							  double c1b); // Switched cap, over amp-op, bottom

	void build_injection_filter(double *a, double *b,
								double c1b, // Switched cap, input, bottom
								double c2t, // Unswitched cap, over first amp-op, top
								double c2b, // Switched cap, over first amp-op, bottom
								double c3,  // Cap between the two op-amps
								double c4); // Cap over second op-amp


	static void interpolate(u8 &reg, u8 target);    // Do one interpolation step
	void chip_update();                             // Global update called at 20KHz (main/36)
	void filters_commit(bool force);                // Commit the currently computed interpolation values to the filters
	void phone_commit();                            // Commit the current phone id
	float analog_calc();                            // Compute one more sample (was sound_stream::sample_t, a float)
};

#endif // MAME_SOUND_VOTRAX_H
```

`tools/speech-wasm/src/mame/tms5220.h`:

```cpp
// license:BSD-3-Clause
// copyright-holders:Frank Palazzolo, Aaron Giles, Jonathan Gevaryahu, Raphael Nabet, Couriersud, Michael Zapf
// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/tms5220.h
#ifndef MAME_SOUND_TMS5220_H
#define MAME_SOUND_TMS5220_H

#pragma once

#include "mame_shim.h"

/* HACK: if defined, uses impossibly perfect 'straight line' interpolation */
#undef TMS5220_PERFECT_INTERPOLATION_HACK

/* clock rate = 80 * output sample rate,     */
/* usually 640000 for 8000 Hz sample rate or */
/* usually 800000 for 10000 Hz sample rate.  */

// AuraGo: no device_t / device_sound_interface base. Only the "hacky instant write" host
// interface is kept (data_w / status_r); the /RS /WS true-timing lines, the VSM callbacks,
// the I/O-ready timer and save states are gone (see tools/speech-wasm/PROVENANCE.md).
class tms5220_device
{
public:
	enum
	{
		RS=2,
		WS=1
	};

	// AuraGo: variant is one of the TMS5220_IS_* values in tms5220.cpp (CD2501E = 8)
	tms5220_device(uint32_t clock, int variant);

	void data_w(uint8_t data);
	uint8_t status_r();

	int readyq_r();
	int intq_r();

	// AuraGo shim entry points (were protected device overrides / framework members)
	uint32_t clock() const { return m_clock; }
	void set_clock(uint32_t clock) { m_clock = clock; } // was device_clock_changed(); rate = clock / 80
	void device_start() ATTR_COLD;
	void device_reset() ATTR_COLD;
	void sound_stream_update(float *out, int samples);  // was sound_stream_update(sound_stream &)
	const struct tms5100_coeffs *coeffs() const { return m_coeff; }
	bool speak_external_active() const { return m_DDIS; }
	bool talking() const { return talk_status() || m_TALKD; }
	unsigned fifo_count() const { return m_fifo_count; }

	// AuraGo pitch patch (D3): 0 = native; otherwise the phase increment per 8 kHz sample (2^32 = one period)
	void set_pitch_override(uint32_t inc) { m_pitch_ov_inc = inc; }
	// AuraGo (P5): reset the chip and the pitch phase at an utterance start; the override survives
	void utterance_reset() { device_reset(); m_pitch_ov_phase = 0; m_pitch_ov_frac = 0; }
	// tests: native pitch period in 8 kHz samples (interpolated m_current_pitch), 0 = unvoiced
	int debug_period() const { return m_OLDP ? 0 : m_current_pitch; }

private:
	static constexpr unsigned FIFO_SIZE = 16;

	void reset() { device_reset(); }  // AuraGo: was device_t::reset()

	void vsm_write(uint8_t rc, uint8_t m0, uint8_t m1, uint8_t addr);
	void vsm_write_addr(uint8_t addr);
	uint8_t vsm_read();
	void vsm_read_and_branch();

	void perform_dummy_read();
	// 52xx or common
	void data_write(int data);
	void update_fifo_status_and_ints();
	int read_bits(int count);
	uint8_t status_read(bool clear_int);
	bool ready_read();
	bool int_read();
	void process(int16_t *buffer, unsigned int size);
	int16_t clip_analog(int16_t cliptemp) const;
	int32_t matrix_multiply(int32_t a, int32_t b) const;
	int32_t lattice_filter();
	void process_command(uint8_t cmd);
	void parse_frame();
	void set_interrupt_state(int state);
	void update_ready_state();

	bool talk_status() const { return m_SPEN || m_TALKD; }
	bool &old_frame_silence_flag() { return m_OLDE; } // 1 if E=0, 0 otherwise.
	bool &old_frame_unvoiced_flag() { return m_OLDP; } // 1 if P=0 (unvoiced), 0 if voiced
	bool new_frame_stop_flag() const { return m_new_frame_energy_idx == 0x0F; } // 1 if this is a stop (Energy = 0xF) frame
	bool new_frame_silence_flag() const { return m_new_frame_energy_idx == 0; } // ditto as above
	bool new_frame_unvoiced_flag() const { return m_new_frame_pitch_idx == 0; } // ditto as above

	// debugging helper
	void printbits(long data, int num);

	// internal state
	uint32_t m_clock;                   /* AuraGo: was device_t::clock() */

	/* coefficient tables */
	const int m_variant;                /* Variant of the 5xxx - see tms5110r.h */

	/* coefficient tables */
	const struct tms5100_coeffs *m_coeff;

	/* these contain global status bits for the 5100 */
	uint8_t m_PDC;
	uint8_t m_CTL_pins;
	uint8_t m_state;

	/* New VSM interface */
	uint32_t m_address;
	bool  m_next_is_address;
	bool  m_schedule_dummy_read;
	uint8_t  m_addr_bit;
	/* read byte */
	uint8_t  m_CTL_buffer;

	/* Old VSM interface; R Nabet : These have been added to emulate speech Roms */
	//bool m_schedule_dummy_read;          /* set after each load address, so that next read operation is preceded by a dummy read */
	uint8_t m_read_byte_register;       /* a serial->parallel shifter, used by "read byte" command to store 8 bits from the VSM */
	bool m_RDB_flag;                   /* whether we should read data register or status register */

	/* these contain data that describes the 128-bit data FIFO */
	uint8_t m_fifo[FIFO_SIZE];
	uint8_t m_fifo_head;
	uint8_t m_fifo_tail;
	uint8_t m_fifo_count;
	uint8_t m_fifo_bits_taken;


	/* these contain global status bits (booleans) */
	bool m_previous_talk_status;/* this is the OLD value of talk_status (i.e. previous value of m_SPEN|m_TALKD), needed for generating interrupts on a falling talk_status edge */
	bool m_SPEN;                /* set on speak(or speak external and BL falling edge) command, cleared on stop command, reset command, or buffer out */
	bool m_DDIS;                /* If 1, DDIS is 1, i.e. Speak External command in progress, writes go to FIFO. */
	bool m_TALK;                /* set on SPEN & RESETL4(pc12->pc0 transition), cleared on stop command or reset command */
	bool m_TALKD;               /* TALK(TCON) value, latched every RESETL4 */
	bool m_buffer_low;          /* If 1, FIFO has less than 8 bytes in it */
	bool m_buffer_empty;        /* If 1, FIFO is empty */
	bool m_irq_pin;             /* state of the IRQ pin (output) */
	bool m_ready_pin;           /* state of the READY pin (output) */

	/* Currently processed command */
	uint8_t m_command_register;

	/* Indicates a value latched from the data lines and not yet processed */
	bool m_data_latched;

	/* these contain data describing the current and previous voice frames */
	bool m_OLDE;
	bool m_OLDP;

	uint8_t m_new_frame_energy_idx;
	uint8_t m_new_frame_pitch_idx;
	uint8_t m_new_frame_k_idx[10];


	/* these are all used to contain the current state of the sound generation */
#ifndef TMS5220_PERFECT_INTERPOLATION_HACK
	int16_t m_current_energy;
	int16_t m_current_pitch;
	int16_t m_current_k[10];
#else
	uint8_t m_old_frame_energy_idx;
	uint8_t m_old_frame_pitch_idx;
	uint8_t m_old_frame_k_idx[10];
	bool m_old_zpar;
	bool m_old_uv_zpar;

	int32_t m_current_energy;
	int32_t m_current_pitch;
	int32_t m_current_k[10];
#endif

	uint16_t m_previous_energy; /* needed for lattice filter to match patent */

	uint8_t m_subcycle;         /* contains the current subcycle for a given PC: 0 is A' (only used on SPKSLOW mode on 51xx), 1 is A, 2 is B */
	uint8_t m_subc_reload;      /* contains 1 for normal speech, 0 when SPKSLOW is active */
	uint8_t m_PC;               /* current parameter counter (what param is being interpolated), ranges from 0 to 12 */
	/* NOTE: the interpolation period counts 1,2,3,4,5,6,7,0 for divide by 8,8,8,4,4,2,2,1 */
	uint8_t m_IP;               /* the current interpolation period */
	bool m_inhibit;             /* If 1, interpolation is inhibited until the DIV1 period */
	bool m_uv_zpar;             /* If 1, zero k5 thru k10 coefficients */
	bool m_zpar;                /* If 1, zero ALL parameters. */
	bool m_pitch_zero;          /* circuit 412; pitch is forced to zero under certain circumstances */
	uint8_t m_c_variant_rate;   /* only relevant for tms5220C's multi frame rate feature; is the actual 4 bit value written on a 0x2* or 0x0* command */
	uint16_t m_pitch_count;     /* pitch counter; provides chirp rom address */

	/* AuraGo pitch patch (D3): a phase accumulator replaces m_current_pitch in the counter compare */
	uint32_t m_pitch_ov_inc;    /* 0 = native */
	uint32_t m_pitch_ov_phase;
	uint16_t m_pitch_ov_frac = 0; /* how far past the wrap the current period began, 16-bit fraction */

	int32_t m_u[11];
	int32_t m_x[10];

	uint16_t m_RNG;             /* the random noise generator configuration is: 1 + x + x^3 + x^4 + x^13 TODO: no it isn't */
	int16_t m_excitation_data;

	/* The TMS52xx has two different ways of providing output data: the
	   analog speaker pin (which was usually used) and the Digital I/O pin.
	   The internal DAC used to feed the analog pin is only 8 bits, and has the
	   funny clipping/clamping logic, while the digital pin gives full 10 bit
	   resolution of the output data.
	   TODO: add an MCFG macro to set this other than the FORCE_DIGITAL define
	 */
	bool m_digital_select;

	/* io_ready: page 3 of the datasheet specifies that READY will be asserted until
	 * data is available or processed by the system.
	 */
	bool m_io_ready;

	/* flag for "true" timing involving rs/ws */
	bool m_true_timing;

	/* rsws - state, rs bit 1, ws bit 0 */
	uint8_t m_rs_ws;
	uint8_t m_read_latch;
	uint8_t m_write_latch;

	emu_timer_stub m_timer_io_ready_stub;     /* AuraGo: never runs in instant-write mode */
	emu_timer_stub *m_timer_io_ready;

	/* callbacks (AuraGo: never bound) */
	devcb_stub m_irq_handler;
	devcb_stub m_readyq_handler;

	// Speech ROM handler
	devcb_stub   m_m0_cb;      // the M0 line
	devcb_stub   m_m1_cb;      // the M1 line
	devcb_stub   m_addr_cb;    // Write to ADD1,2,4,8 - 4 address bits
	devcb_stub   m_data_cb;    // Read one bit from ADD8/Data - voice data
	// On a real chip rom_clk is running all the time
	// Here, we only use it to properly emulate the protocol.
	// Do not rely on it to be a timed signal.
	devcb_stub   m_romclk_cb;  // rom clock - Only used to drive the data lines
};

#endif // MAME_SOUND_TMS5220_H
```

**3.5 The AuraGo shim and resampler, full content** (from the probe's `adapted\mame_shim.h`, `rs_resample.h`, `rs_resample.cpp`; only the header comments change).

`tools/speech-wasm/src/aurago/mame_shim.h`:

```cpp
// SPDX-License-Identifier: MIT
// mame_shim.h - the minimal stand-ins the three adapted MAME sound cores need when they are
// compiled without the MAME framework (AuraGo Synth Studio Retro Speech).
//
// What it replaces:
//   - integer typedefs (u8 .. s64, offs_t) from emucore.h / osdcomm.h
//   - BIT() and bitswap() from emucore.h (same definitions: the first listed bit is the MSB)
//   - LOG / LOGMASKED from logmacro.h (compiled out; no logging)
//   - ATTR_COLD, CLEAR_LINE / ASSERT_LINE
//   - devcb_stub: a callback that is never bound (isunset() is true, calls do nothing, reads 0)
//   - emu_timer_stub: a timer whose adjust() does nothing (only reached on paths the ABI never takes)
// The device_t base, sound streams, timers that matter, save states and memory regions are
// replaced inside each adapted core; see tools/speech-wasm/PROVENANCE.md.
#ifndef AURAGO_MAME_SHIM_H
#define AURAGO_MAME_SHIM_H

#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <cmath>
#include <cassert>
#include <memory>
#include <algorithm>
#include <iterator>
#include <initializer_list>

typedef uint8_t  u8;
typedef uint16_t u16;
typedef uint32_t u32;
typedef uint64_t u64;
typedef int8_t   s8;
typedef int16_t  s16;
typedef int32_t  s32;
typedef int64_t  s64;
typedef uint32_t offs_t;

#define ATTR_COLD
#define LOG(...) do { } while (0)
#define LOGMASKED(mask, ...) do { } while (0)

enum { CLEAR_LINE = 0, ASSERT_LINE = 1 };

template <typename T, typename U> constexpr T BIT(T x, U n) noexcept { return (x >> n) & T(1); }
template <typename T, typename U> constexpr T bitswap(T val, U b) noexcept { return BIT(val, b) << 0U; }
template <typename T, typename U, typename... V> constexpr T bitswap(T val, U b, V... c) noexcept
{
	return (BIT(val, b) << sizeof...(c)) | bitswap(val, c...);
}

struct devcb_stub
{
	bool isunset() const { return true; }
	template <typename... A> int operator()(A...) { return 0; }
};

struct emu_timer_stub
{
	template <typename... A> void adjust(A...) { }
};

inline int clocks_to_attotime(int clocks) { return clocks; }

[[noreturn]] inline void fatalerror(const char *) { abort(); }

#endif
```

`tools/speech-wasm/src/aurago/rs_resample.h`:

```cpp
// SPDX-License-Identifier: MIT
// rs_resample.h - native-rate to 44.1 kHz resampler for Retro Speech (AuraGo Synth Studio).
// Windowed sinc, 32 taps, Kaiser window (beta 6), 512 polyphase rows with linear interpolation
// between rows. Zero latency: output sample j is the band-limited value at native position
// j * rate_in / rate_out, so the core runs 16 native samples ahead of the output.
#ifndef AURAGO_RS_RESAMPLE_H
#define AURAGO_RS_RESAMPLE_H

#include <cstdint>

struct rs_resampler
{
	static const int TAPS = 32;
	static const int HALF = TAPS / 2;
	static const int PHASE_BITS = 9;
	static const int PHASES = 1 << PHASE_BITS;
	static const int RING = 64;                  // power of two, > TAPS + 2

	float table[(PHASES + 1) * TAPS];
	uint64_t step;                               // native samples per output sample, 32.32 fixed point
	double rate_in, rate_out;
	float ring[RING];
	uint64_t pushed;                             // native samples pushed so far
	uint64_t out_index;                          // output samples produced so far

	void init(double in_rate, double out_rate);
	// native samples that must have been pushed before next() may run
	uint64_t native_needed() const { return ((out_index * step) >> 32) + HALF + 1; }
	void push(float s) { ring[pushed & (RING - 1)] = s; pushed++; }
	float next();
	// first native sample index at or after output time t (ceil(t * step / 2^32))
	uint64_t native_index_for(uint64_t t) const { return (t * step + 0xFFFFFFFFull) >> 32; }
};

#endif
```

`tools/speech-wasm/src/aurago/rs_resample.cpp`:

```cpp
// SPDX-License-Identifier: MIT
// rs_resample.cpp - see rs_resample.h.
#include "rs_resample.h"
#include <cmath>
#include <cstring>

static double bessel_i0(double x)
{
	double sum = 1.0, term = 1.0, q = x * x / 4.0;
	for (int k = 1; k < 64; k++)
	{
		term *= q / (double(k) * double(k));
		sum += term;
		if (term < sum * 1e-17) break;
	}
	return sum;
}

void rs_resampler::init(double in_rate, double out_rate)
{
	const double PI = 3.14159265358979323846;
	const double BETA = 6.0;
	rate_in = in_rate;
	rate_out = out_rate;
	step = (uint64_t)llround(in_rate / out_rate * 4294967296.0);
	// cutoff relative to the native Nyquist: below the output Nyquist when downsampling, and a
	// little under 1 so the transition band of the short kernel sits mostly below Nyquist
	double c = (out_rate < in_rate ? out_rate / in_rate : 1.0) * 0.92;
	const double i0b = bessel_i0(BETA);
	for (int ph = 0; ph <= PHASES; ph++)
	{
		const double frac = double(ph) / PHASES;
		double row[TAPS], sum = 0;
		for (int k = 0; k < TAPS; k++)
		{
			// tap k sits at native index floor(p) - (HALF - 1) + k; its distance from p:
			const double d = frac + double(HALF - 1 - k);
			const double x = d / HALF;
			double w = 0;
			if (x > -1.0 && x < 1.0) w = bessel_i0(BETA * sqrt(1.0 - x * x)) / i0b;
			const double a = c * d;
			const double s = (a == 0) ? 1.0 : sin(PI * a) / (PI * a);
			row[k] = c * s * w;
			sum += row[k];
		}
		for (int k = 0; k < TAPS; k++)
			table[ph * TAPS + k] = float(row[k] / sum);   // unity DC gain on every row
	}
	memset(ring, 0, sizeof(ring));
	pushed = 0;
	out_index = 0;
}

float rs_resampler::next()
{
	const uint64_t p = out_index * step;
	const int64_t ip = int64_t(p >> 32);
	const uint32_t frac = uint32_t(p);
	const int ph = int(frac >> (32 - PHASE_BITS));
	const float pf = float(frac & ((1u << (32 - PHASE_BITS)) - 1)) * (1.0f / float(1u << (32 - PHASE_BITS)));
	const float *t0 = &table[ph * TAPS];
	const float *t1 = t0 + TAPS;
	float acc = 0;
	const int64_t base = ip - (HALF - 1);
	for (int k = 0; k < TAPS; k++)
	{
		const float h = t0[k] + pf * (t1[k] - t0[k]);
		acc += ring[(base + k) & (RING - 1)] * h;
	}
	out_index++;
	return acc;
}
```

**3.6 The ABI header, verbatim from plan 0 contract 4a.** `tools/speech-wasm/src/aurago/rs_abi.h`:

```c
// SPDX-License-Identifier: MIT
// rs_abi.h - the raw C ABI of speech.wasm (AuraGo Synth Studio Retro Speech, plan 0 contract 4a).
#ifndef AURAGO_RS_ABI_H
#define AURAGO_RS_ABI_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define RS_ABI_VERSION     1
#define RS_ENGINE_VERSION  1        /* rs_version(): bump when a core, the host logic or the resampler changes output */
#define RS_OUT_RATE        44100
#define RS_MAX_HANDLES     64

/* chip ids for rs_create */
#define RS_CHIP_TI99  1             /* CD2501E (TMS5200 tables), 640 kHz, 8 kHz native */
#define RS_CHIP_SC01  2             /* Votrax SC-01A, 720 kHz, 40 kHz native stream, 20 kHz chip clock */
#define RS_CHIP_AL2   3             /* GI SPO256-AL2, 3.12 MHz, 10 kHz native */

/* error codes (negative; the names follow the SID sd_* ABI) */
#define RS_OK         0
#define RS_E_ARG     -1
#define RS_E_STATE   -2
#define RS_E_RANGE   -3
#define RS_E_NOMEM   -4

/* event kinds */
#define RS_EV_PHONE       1   /* code = phone 0..63.
                                 sc01: written at time; a write during a phone cuts it (as on the chip).
                                 al2 : without RS_PHONE_CUT in p[0]: queued, latched as soon as LRQ is high at or after time;
                                       with RS_PHONE_CUT: at time the sequencer is reset and code is latched at once. */
#define RS_EV_PHONE_WAIT  2   /* code = phone. sc01: written at or after time once A/R is high. al2: as RS_EV_PHONE without cut */
#define RS_EV_FRAME       3   /* ti99: p[0] energy idx 0..15, p[1] repeat 0/1, p[2] pitch idx 0..63, p[3..12] k1..k10 idx, p[13] 0 */
#define RS_EV_F0          4   /* value = target f0 in Hz; 0 = native pitch (MAME behaviour) */
#define RS_EV_GAIN        5   /* value = linear output gain from this output sample on */
#define RS_EV_STOP        6   /* ti99: stop frame (energy 15) ends the utterance; sc01: STOP phone 0x3F once A/R is high; al2: no-op */
#define RS_EV_INFLECTION  7   /* sc01: code = 2-bit inflection (used only while f0 is native) */

#define RS_PHONE_CUT      1   /* p[0] flag of RS_EV_PHONE on al2 */

typedef struct rs_event {
	uint32_t time;      /* output sample index at 44.1 kHz, counted from the handle's first sample */
	uint16_t kind;
	uint16_t code;
	float    value;
	int16_t  p[14];
} rs_event;             /* 40 bytes, little-endian, 4-byte aligned: time@0 kind@4 code@6 value@8 p[k]@12+2k */

/* rs_get keys (tests) */
#define RS_GET_NATIVE_SAMPLES   1   /* native samples rendered so far */
#define RS_GET_BUSY             2   /* 1 while the chip is speaking (al2: !halted, sc01: !A/R, ti99: talk status) */
#define RS_GET_RATE_MILLIHZ     3   /* native rate in mHz */
#define RS_GET_BUSY_SAMPLES     4   /* native samples rendered while busy */
#define RS_GET_PENDING          5   /* queued events + pending phones/utterances */
#define RS_GET_OUT_SAMPLES      6   /* 44.1 kHz samples rendered so far */
#define RS_GET_NATIVE_PERIOD    7   /* current native pitch period (al2/ti99: native samples, sc01: chip ticks), 0 = unvoiced */

int32_t  rs_abi_version(void);
int32_t  rs_version(void);
void    *rs_alloc(int32_t bytes);
void     rs_free(void *p);
int32_t  rs_create(int32_t chip);                                   /* handle 1..64; ARG bad chip; STATE no free slot; NOMEM */
int32_t  rs_destroy(int32_t h);                                     /* OK; ARG unknown handle */
int32_t  rs_load_rom(int32_t h, const uint8_t *ptr, int32_t len);   /* sc01 512, al2 2048 (else ARG); ti99 STATE; after start STATE */
int32_t  rs_set_clock(int32_t h, int32_t steps);                    /* -12..12 else RANGE; after any event or render STATE */
int32_t  rs_play(int32_t h, const rs_event *events, int32_t count); /* returns count; RANGE if times decrease (nothing queued) */
int32_t  rs_render(int32_t h, float *out, int32_t frames);          /* returns frames; STATE if the chip is not started */
int32_t  rs_ti99_tables(int32_t *out);                              /* 410 int32: energy[16] pitch[64] kbits[10] k[10][32]; NULL -> 410 */
int32_t  rs_get(int32_t h, int32_t key);                            /* ARG for an unknown handle or key */

#ifdef __cplusplus
}
#endif
#endif
```

**3.7 The ABI and host logic.** `tools/speech-wasm/src/aurago/rs_abi.cpp` (full; the probe's file with OPTION and `rs_render_native` removed, P5 and P6 added):

```cpp
// SPDX-License-Identifier: MIT
// rs_abi.cpp - the rs_* C ABI around the three adapted MAME cores (AuraGo Synth Studio Retro
// Speech, plan 0 contract 4a).
//
// One handle = one chip voice. Events carry a time in 44.1 kHz output samples; each is applied
// before the native sample ceil(time * rate / 44100) is rendered, which is the native sample
// the zero-latency resampler centres on at that output time. The host logic per chip:
//   al2  : phones wait in a queue and are latched (ald_w) as soon as LRQ is high, like a host
//          that polls LRQ; the AL2 double-buffers, so allophones run back to back. A phone
//          latched while the chip is halted starts an utterance: the sequencer and the impulse
//          phase restart (P5). A RS_PHONE_CUT phone drops the queue, restarts the chip and is
//          latched at its time (P6).
//   sc01 : RS_EV_PHONE drops the phones still waiting and is written at its time (a write
//          during a phone cuts it, as on the chip); RS_EV_PHONE_WAIT is written once A/R is
//          high. The first phone after rs_create or after a STOP has played restarts the pitch
//          accumulator and the counters (P5).
//   ti99 : frames are packed into the TMS52xx bit format at rs_play time and fed through Speak
//          External; the host keeps the 16-byte FIFO full. An utterance starts at the time of
//          its first frame: the core is reset, then Speak External (0x60) is sent (P5). An
//          utterance whose start has come replaces one that is still speaking.
#include "rs_abi.h"
#include "rs_resample.h"
#include "sp0256.h"
#include "votrax.h"
#include "tms5220.h"
#include "tms5110r.hxx"

#include <new>
#include <vector>
#include <deque>

const struct tms5100_coeffs *aurago_cd2501e_coeffs();

namespace {

const int CD2501E_VARIANT = 8;          // TMS5220_IS_CD2501E == TMS5220_IS_5200 in tms5220.cpp
const uint32_t TI99_CLOCK = 640000;
const uint32_t SC01_CLOCK = 720000;
const uint32_t AL2_CLOCK = 3120000;
const uint8_t SC01_STOP = 0x3f;
const uint8_t TI_SPEAK_EXTERNAL = 0x60;
const unsigned TI_FIFO_BYTES = 16;

struct pending_phone
{
	uint8_t code;
	bool wait;                          // write only once LRQ (al2) or A/R (sc01) is high
	bool stop;                          // sc01: the STOP phone of RS_EV_STOP
};

struct utterance
{
	uint64_t start;                     // native sample index
	std::vector<uint8_t> bytes;
	uint32_t bitpos = 0;
	size_t fed = 0;
	bool started = false;
	bool closed = false;

	// the value's bits MSB first, each stored LSB-first in the byte stream (the TMS52xx bit order)
	void put(uint32_t value, int bits)
	{
		for (int b = bits - 1; b >= 0; b--)
		{
			if ((bitpos >> 3) >= bytes.size()) bytes.push_back(0);
			if ((value >> b) & 1) bytes[bitpos >> 3] |= uint8_t(1u << (bitpos & 7));
			bitpos++;
		}
	}
};

struct out_event { uint64_t time; float gain; };

struct voice
{
	int chip = 0;
	int clock_steps = 0;
	uint32_t clock = 0;
	double rate = 0;
	bool ready = false;                 // core started (ROM loaded for sc01/al2)
	bool rendered = false;
	sp0256_device *al2 = nullptr;
	votrax_sc01_device *sc01 = nullptr;
	tms5220_device *ti = nullptr;
	uint8_t *rom = nullptr;             // al2: 64 KiB region; sc01: 512 bytes
	rs_resampler *res = nullptr;

	std::vector<rs_event> events;       // queued, sorted by time
	size_t next_event = 0;
	uint32_t last_time = 0;             // time of the last event accepted by rs_play
	std::deque<pending_phone> phones;
	std::deque<utterance> utts;
	utterance *open_utt = nullptr;      // ti99: the utterance still accepting frames
	std::deque<out_event> gains;
	float gain = 1.0f;
	float f0 = 0;
	bool sc_idle = true;                // sc01: no utterance running (P5)
	bool sc_stop_pending = false;       // sc01: a STOP was written and is still playing

	uint64_t native_n = 0;
	uint64_t busy_samples = 0;

	~voice()
	{
		delete al2;
		delete sc01;
		delete ti;
		delete[] rom;
		delete res;
	}
};

voice *g_handles[RS_MAX_HANDLES + 1];

voice *get(int32_t h)
{
	if (h < 1 || h > RS_MAX_HANDLES) return nullptr;
	return g_handles[h];
}

uint32_t base_clock(int chip)
{
	return chip == RS_CHIP_TI99 ? TI99_CLOCK : chip == RS_CHIP_SC01 ? SC01_CLOCK : AL2_CLOCK;
}

double native_rate(int chip, uint32_t clock)
{
	return chip == RS_CHIP_TI99 ? clock / 80.0 : chip == RS_CHIP_SC01 ? clock / 18.0 : clock / 312.0;
}

// round(f0 / rate * 2^32), clamped to 1..2^31; 0 keeps the native pitch
uint32_t phase_inc(double f0, double rate)
{
	if (!(f0 > 0)) return 0;
	double x = floor(f0 / rate * 4294967296.0 + 0.5);
	if (x < 1) x = 1;
	if (x > 2147483648.0) x = 2147483648.0;
	return uint32_t(x);
}

void apply_f0(voice *v)
{
	if (v->chip == RS_CHIP_SC01)
		v->sc01->set_pitch_inc(phase_inc(v->f0, v->clock / 36.0));      // D2: per 20 kHz chip tick
	else if (v->chip == RS_CHIP_AL2)
		v->al2->set_pitch_override(phase_inc(v->f0, v->rate));          // D3: per native sample
	else
		v->ti->set_pitch_override(phase_inc(v->f0, v->rate));           // D3: per native sample
}

void ti_append_frame(utterance &u, const int16_t *p)
{
	const int e = p[0] & 15;
	u.put(e, 4);
	if (e == 0 || e == 15) return;
	const int rep = p[1] ? 1 : 0;
	const int pitch = p[2] & 63;
	u.put(rep, 1);
	u.put(pitch, 6);
	if (rep) return;
	static const int kbits[10] = { 5, 5, 4, 4, 4, 4, 4, 3, 3, 3 };
	for (int i = 0; i < 4; i++) u.put(p[3 + i] & ((1 << kbits[i]) - 1), kbits[i]);
	if (pitch == 0) return;
	for (int i = 4; i < 10; i++) u.put(p[3 + i] & ((1 << kbits[i]) - 1), kbits[i]);
}

void ti_close(utterance &u)
{
	// pad with zero bytes after the stop frame: Speak External only starts talking when the
	// FIFO passes half full (the 9th byte); bits after the stop frame are never parsed
	while (u.bytes.size() < TI_FIFO_BYTES) u.bytes.push_back(0);
	u.closed = true;
}

utterance &ti_open(voice *v, uint64_t at)
{
	if (!v->open_utt)
	{
		v->utts.emplace_back();
		v->utts.back().start = at;
		v->open_utt = &v->utts.back();
	}
	return *v->open_utt;
}

void apply_event(voice *v, const rs_event &e, uint64_t at)
{
	switch (e.kind)
	{
	case RS_EV_PHONE:
	case RS_EV_PHONE_WAIT:
	{
		const uint8_t code = uint8_t(e.code & 0x3f);
		if (v->chip == RS_CHIP_AL2)
		{
			if (e.kind == RS_EV_PHONE && (e.p[0] & RS_PHONE_CUT))
			{
				// P6: the phones still waiting are dropped, the chip restarts, the phone is latched now
				v->phones.clear();
				v->al2->utterance_reset();
				v->al2->ald_w(code);
			}
			else
				v->phones.push_back({ code, true, false });
		}
		else if (v->chip == RS_CHIP_SC01)
		{
			if (e.kind == RS_EV_PHONE)
				v->phones.clear();          // written at its time: the phones still waiting are dropped
			v->phones.push_back({ code, e.kind == RS_EV_PHONE_WAIT, false });
		}
		break;
	}
	case RS_EV_FRAME:
		if (v->chip == RS_CHIP_TI99) ti_append_frame(ti_open(v, at), e.p);
		break;
	case RS_EV_F0:
		v->f0 = e.value > 0 ? e.value : 0;
		apply_f0(v);
		break;
	case RS_EV_GAIN:
		v->gains.push_back({ e.time, e.value });
		break;
	case RS_EV_STOP:
		if (v->chip == RS_CHIP_TI99)
		{
			if (v->open_utt)
			{
				const int16_t stop[14] = { 15 };
				ti_append_frame(*v->open_utt, stop);
				ti_close(*v->open_utt);
				v->open_utt = nullptr;
			}
		}
		else if (v->chip == RS_CHIP_SC01)
			v->phones.push_back({ SC01_STOP, true, true });
		break;
	case RS_EV_INFLECTION:
		if (v->chip == RS_CHIP_SC01) v->sc01->inflection_w(uint8_t(e.code & 3));
		break;
	default:
		break;
	}
}

void host_poll(voice *v)
{
	if (v->chip == RS_CHIP_AL2)
	{
		while (!v->phones.empty() && v->al2->lrq_r())
		{
			if (v->al2->halted())
				v->al2->utterance_reset();          // P5: a phone latched while halted starts an utterance
			v->al2->ald_w(v->phones.front().code);
			v->phones.pop_front();
		}
	}
	else if (v->chip == RS_CHIP_SC01)
	{
		if (v->sc_stop_pending && v->sc01->request())
		{
			v->sc_stop_pending = false;              // the STOP has played: the utterance is over
			v->sc_idle = true;
		}
		while (!v->phones.empty())
		{
			const pending_phone p = v->phones.front();
			if (p.wait && !v->sc01->request()) break;
			if (p.stop)
				v->sc_stop_pending = true;
			else
			{
				if (v->sc_idle)
					v->sc01->utterance_reset();     // P5: the first phone of an utterance
				v->sc_idle = false;
				v->sc_stop_pending = false;
			}
			v->sc01->write(p.code);
			v->phones.pop_front();
		}
	}
	else
	{
		// P5: an utterance whose start has come replaces the one in front, even if it still speaks
		while (v->utts.size() > 1 && v->utts[1].start <= v->native_n)
		{
			if (v->open_utt == &v->utts.front()) v->open_utt = nullptr;
			v->utts.pop_front();
		}
		if (v->utts.empty()) return;
		utterance &u = v->utts.front();
		if (!u.started)
		{
			if (v->native_n < u.start) return;
			v->ti->utterance_reset();
			v->ti->data_w(TI_SPEAK_EXTERNAL);
			u.started = true;
		}
		if (v->ti->speak_external_active())
		{
			while (v->ti->fifo_count() < TI_FIFO_BYTES && u.fed < u.bytes.size())
				v->ti->data_w(u.bytes[u.fed++]);
		}
		else
		{
			// DDIS dropped: the stop frame is done or the FIFO ran empty
			if (v->open_utt == &u) v->open_utt = nullptr;
			v->utts.pop_front();
		}
	}
}

bool busy(voice *v)
{
	if (v->chip == RS_CHIP_AL2) return !v->al2->halted();
	if (v->chip == RS_CHIP_SC01) return !v->sc01->request();
	return v->ti->talking();
}

float render_native(voice *v)
{
	// events due at this native sample
	while (v->next_event < v->events.size())
	{
		const rs_event &e = v->events[v->next_event];
		const uint64_t at = v->res->native_index_for(e.time);
		if (at > v->native_n) break;
		apply_event(v, e, v->native_n);
		v->next_event++;
	}
	host_poll(v);
	float s = 0;
	if (v->chip == RS_CHIP_AL2) v->al2->sound_stream_update(&s, 1);
	else if (v->chip == RS_CHIP_SC01) v->sc01->sound_stream_update(&s, 1);
	else v->ti->sound_stream_update(&s, 1);
	if (busy(v)) v->busy_samples++;
	v->native_n++;
	return s;
}

bool start_core(voice *v)
{
	v->clock = uint32_t(floor(base_clock(v->chip) * pow(2.0, v->clock_steps / 12.0) + 0.5));
	v->rate = native_rate(v->chip, v->clock);
	if (v->chip == RS_CHIP_AL2)
	{
		v->al2 = new (std::nothrow) sp0256_device(v->clock);
		if (!v->al2) return false;
		v->al2->set_rom(v->rom);
		v->al2->device_start();
		v->al2->device_reset();
	}
	else if (v->chip == RS_CHIP_SC01)
	{
		v->sc01 = new (std::nothrow) votrax_sc01_device(v->clock);
		if (!v->sc01) return false;
		v->sc01->set_rom(v->rom);
		v->sc01->device_start();
		v->sc01->device_reset();
	}
	else
	{
		v->ti = new (std::nothrow) tms5220_device(v->clock, CD2501E_VARIANT);
		if (!v->ti) return false;
		v->ti->device_start();
		v->ti->device_reset();
	}
	v->res->init(v->rate, RS_OUT_RATE);
	apply_f0(v);
	v->ready = true;
	return true;
}

void stop_core(voice *v)
{
	delete v->al2; v->al2 = nullptr;
	delete v->sc01; v->sc01 = nullptr;
	delete v->ti; v->ti = nullptr;
	v->ready = false;
}

} // namespace

extern "C" {

int32_t rs_abi_version(void) { return RS_ABI_VERSION; }
int32_t rs_version(void) { return RS_ENGINE_VERSION; }

void *rs_alloc(int32_t bytes)
{
	if (bytes < 0) return nullptr;
	return malloc(bytes > 0 ? size_t(bytes) : 1);
}

void rs_free(void *p) { free(p); }

int32_t rs_create(int32_t chip)
{
	if (chip != RS_CHIP_TI99 && chip != RS_CHIP_SC01 && chip != RS_CHIP_AL2) return RS_E_ARG;
	int h = 1;
	while (h <= RS_MAX_HANDLES && g_handles[h]) h++;
	if (h > RS_MAX_HANDLES) return RS_E_STATE;
	voice *v = new (std::nothrow) voice();
	if (!v) return RS_E_NOMEM;
	v->chip = chip;
	v->res = new (std::nothrow) rs_resampler();
	if (!v->res) { delete v; return RS_E_NOMEM; }
	if (chip == RS_CHIP_TI99 && !start_core(v)) { delete v; return RS_E_NOMEM; }
	g_handles[h] = v;
	return h;
}

int32_t rs_destroy(int32_t h)
{
	voice *v = get(h);
	if (!v) return RS_E_ARG;
	delete v;
	g_handles[h] = nullptr;
	return RS_OK;
}

int32_t rs_load_rom(int32_t h, const uint8_t *ptr, int32_t len)
{
	voice *v = get(h);
	if (!v || !ptr) return RS_E_ARG;
	if (v->chip == RS_CHIP_TI99) return RS_E_STATE;
	if (v->rendered || v->ready) return RS_E_STATE;
	if (v->chip == RS_CHIP_SC01)
	{
		if (len != 512) return RS_E_ARG;
		v->rom = new (std::nothrow) uint8_t[512];
		if (!v->rom) return RS_E_NOMEM;
		memcpy(v->rom, ptr, 512);
	}
	else
	{
		if (len != 2048) return RS_E_ARG;
		v->rom = new (std::nothrow) uint8_t[65536];
		if (!v->rom) return RS_E_NOMEM;
		memset(v->rom, 0, 65536);
		memcpy(v->rom + 0x1000, ptr, 2048);   // MAME: ROM_LOAD("sp0256a-al2", 0x1000, 0x0800, ...)
	}
	return start_core(v) ? RS_OK : RS_E_NOMEM;
}

int32_t rs_set_clock(int32_t h, int32_t steps)
{
	voice *v = get(h);
	if (!v) return RS_E_ARG;
	if (steps < -12 || steps > 12) return RS_E_RANGE;
	if (v->rendered || !v->events.empty() || !v->utts.empty()) return RS_E_STATE;
	v->clock_steps = steps;
	if (v->ready)
	{
		stop_core(v);
		if (!start_core(v)) return RS_E_NOMEM;
	}
	return RS_OK;
}

int32_t rs_play(int32_t h, const rs_event *events, int32_t count)
{
	voice *v = get(h);
	if (!v || (count > 0 && !events) || count < 0) return RS_E_ARG;
	uint32_t last = v->last_time;
	for (int32_t i = 0; i < count; i++)
	{
		if (events[i].time < last) return RS_E_RANGE;
		last = events[i].time;
	}
	v->last_time = last;
	for (int32_t i = 0; i < count; i++)
	{
		const rs_event &e = events[i];
		// ti99 frames are packed at play time: the Speak External FIFO must be kept full, so an
		// utterance's bytes have to exist before it starts. The time of the first frame after
		// idle (or after a STOP) is the utterance start; later frames follow every 200 samples.
		if (v->chip == RS_CHIP_TI99 && (e.kind == RS_EV_FRAME || e.kind == RS_EV_STOP))
			apply_event(v, e, v->res->native_index_for(e.time));
		else
			v->events.push_back(e);
	}
	return count;
}

int32_t rs_render(int32_t h, float *out, int32_t frames)
{
	voice *v = get(h);
	if (!v || !out || frames < 0) return RS_E_ARG;
	if (!v->ready) return RS_E_STATE;
	v->rendered = true;
	rs_resampler &r = *v->res;
	for (int32_t f = 0; f < frames; f++)
	{
		const uint64_t need = r.native_needed();
		while (r.pushed < need)
			r.push(render_native(v));
		while (!v->gains.empty() && v->gains.front().time <= r.out_index)
		{
			v->gain = v->gains.front().gain;
			v->gains.pop_front();
		}
		out[f] = r.next() * v->gain;
	}
	return frames;
}

int32_t rs_ti99_tables(int32_t *out)
{
	// [16 energy][64 pitch][10 kbits][10 x 32 k] = 410 int32
	const tms5100_coeffs *c = aurago_cd2501e_coeffs();
	if (!out) return 410;
	int n = 0;
	for (int i = 0; i < 16; i++) out[n++] = c->energytable[i];
	for (int i = 0; i < 64; i++) out[n++] = c->pitchtable[i];
	for (int i = 0; i < 10; i++) out[n++] = c->kbits[i];
	for (int k = 0; k < 10; k++)
		for (int i = 0; i < 32; i++) out[n++] = c->ktable[k][i];
	return n;
}

int32_t rs_get(int32_t h, int32_t key)
{
	voice *v = get(h);
	if (!v) return RS_E_ARG;
	switch (key)
	{
	case RS_GET_NATIVE_SAMPLES: return int32_t(v->native_n);
	case RS_GET_BUSY: return v->ready && busy(v) ? 1 : 0;
	case RS_GET_RATE_MILLIHZ: return int32_t(floor(v->rate * 1000.0 + 0.5));
	case RS_GET_BUSY_SAMPLES: return int32_t(v->busy_samples);
	case RS_GET_PENDING: return int32_t(v->events.size() - v->next_event + v->phones.size() + v->utts.size());
	case RS_GET_OUT_SAMPLES: return int32_t(v->res->out_index);
	case RS_GET_NATIVE_PERIOD:
		if (!v->ready) return 0;
		if (v->chip == RS_CHIP_AL2) return v->al2->debug_period();
		if (v->chip == RS_CHIP_SC01) return v->sc01->debug_period();
		return v->ti->debug_period();
	default: return RS_E_ARG;
	}
}

} // extern "C"
```

**3.8 Leftover scan.** No probe option, OPTION event or `rs_render_native` may remain:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path tools\speech-wasm\src\mame\*, tools\speech-wasm\src\aurago\* -Pattern 'probe|ov_frac\b|fracmode|m_noise_shadow|set_pitch_frac|set_noise_shadow|m_pitch_ov\b|RS_EV_OPTION|rs_render_native'
```

Expected: no output.

**3.9 The emsdk pin.** `tools/speech-wasm/emsdk-version.txt` (one line, LF):

```
7.0.1
```

**3.10 The vendor build script.** `scripts/build-speech-vendor.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech vendor build (plan 0 contracts 4a and 4m): compiles the adapted MAME speech cores and the
// rs_* ABI in tools/speech-wasm/src/ into ui/js/vendor/speech/speech.wasm (standalone WebAssembly, no emscripten
// JavaScript) and writes ui/js/vendor/speech/manifest.json.
//   node scripts/build-speech-vendor.mjs             build speech.wasm and manifest.json
//   node scripts/build-speech-vendor.mjs --check     offline: wasm vs manifest, source tree hash, provenance lines, imports, exports
//   node scripts/build-speech-vendor.mjs --verify    clean rebuild into a temp folder, byte-compare with the committed files
//   --out <dir>                                      build mode: write the artefacts to <dir>
// Env: EMSDK (default C:/dev/emsdk on Windows), EMSDK_PYTHON, AURAGO_SPEECH_WASM_CACHE (default ~/.cache/aurago-speech-wasm).
// The C++ driver em++.py (emcc in C++ mode) links libc++ for the cores' std::vector and std::deque.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools', 'speech-wasm');
const SRC = path.join(TOOLS, 'src');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
const CACHE = process.env.AURAGO_SPEECH_WASM_CACHE || path.join(os.homedir(), '.cache', 'aurago-speech-wasm');
const EMSDK = process.env.EMSDK || (process.platform === 'win32' ? 'C:/dev/emsdk' : '');
const MAME_COMMIT = 'ff00703ad65a44f4f4a5762bf5495f78423fdf56';
const PROVENANCE_PREFIX = '// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/';
const MAX_BYTES = 250 * 1024;
const UNITS = ['mame/sp0256.cpp', 'mame/votrax.cpp', 'mame/tms5220.cpp', 'aurago/rs_resample.cpp', 'aurago/rs_abi.cpp'];
const EXPORTS = ['rs_abi_version', 'rs_version', 'rs_alloc', 'rs_free', 'rs_create', 'rs_destroy', 'rs_load_rom', 'rs_set_clock',
  'rs_play', 'rs_render', 'rs_ti99_tables', 'rs_get'];
const REQUIRED_EXPORTS = ['memory', '_initialize', ...EXPORTS];
const IMPORTS = ['env.emscripten_notify_memory_growth'];
const COMPILE = ['-O3', '-std=c++20', '-fno-exceptions', '-fno-rtti', '-DNDEBUG', '-Wall', '-Wno-unused-const-variable',
  '-Wno-unused-private-field', '-Wno-unused-variable'];
const LINK = ['-O3', '-fno-exceptions', '-fno-rtti', '-sSTANDALONE_WASM=1', '--no-entry', '-sALLOW_MEMORY_GROWTH=1',
  '-sINITIAL_MEMORY=2097152', '-sMAXIMUM_MEMORY=67108864', '-sSTACK_SIZE=262144', '-sERROR_ON_UNDEFINED_SYMBOLS=1',
  '-sEXPORTED_FUNCTIONS=' + EXPORTS.map((n) => '_' + n).join(',')];

const lf = (s) => s.replace(/\r\n/g, '\n');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readText = (file) => lf(fs.readFileSync(file, 'utf8'));
const lfBytes = (buf) => Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const fwd = (p) => p.replace(/\\/g, '/');
const fail = (message) => { throw new Error(message); };
const EMSDK_VERSION = readText(path.join(TOOLS, 'emsdk-version.txt')).trim();

// RS_ABI_VERSION and RS_ENGINE_VERSION from rs_abi.h, the single source of both numbers.
function headerVersions() {
  const h = readText(path.join(SRC, 'aurago', 'rs_abi.h'));
  const num = (name) => {
    const m = new RegExp('#define ' + name + '\\s+(\\d+)').exec(h);
    if (!m) fail('rs_abi.h lacks ' + name);
    return Number(m[1]);
  };
  return { abi: num('RS_ABI_VERSION'), engine: num('RS_ENGINE_VERSION') };
}

function listFiles(dir, base = '') {
  const out = [];
  for (const ent of fs.readdirSync(path.join(dir, ...base.split('/').filter(Boolean)), { withFileTypes: true })) {
    const rel = base ? base + '/' + ent.name : ent.name;
    if (ent.isDirectory()) out.push(...listFiles(dir, rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out.sort();
}

// SHA-256 over the sorted lines "rel\0sha256(LF content)\n" of every file under tools/speech-wasm/src/ (rel from src/).
function sourceTreeSha256() {
  const h = createHash('sha256');
  for (const rel of listFiles(SRC)) h.update(rel + '\0' + sha256(lfBytes(fs.readFileSync(path.join(SRC, ...rel.split('/'))))) + '\n');
  return h.digest('hex');
}

function compileFlags() {
  const maps = ['-ffile-prefix-map=' + SRC + '=speech-src'];
  if (fwd(SRC) !== SRC) maps.push('-ffile-prefix-map=' + fwd(SRC) + '=speech-src');
  return [...COMPILE, ...maps, '-I' + path.join(SRC, 'mame'), '-I' + path.join(SRC, 'aurago')];
}

// The manifest records the source folder as <src>, so it does not depend on the checkout path.
function manifestFlags() {
  return { compile: [...COMPILE, '-ffile-prefix-map=<src>=speech-src', '-I<src>/mame', '-I<src>/aurago'], link: LINK.slice() };
}

// ---- toolchain (as build-sid-vendor.mjs, with the C++ driver) -------------------------------

let toolchainCache = null;
function toolchain() {
  if (toolchainCache) return toolchainCache;
  if (!EMSDK || !fs.existsSync(EMSDK)) fail('emsdk not found; set EMSDK (expected C:/dev/emsdk)');
  const emxx = path.join(EMSDK, 'upstream', 'emscripten', 'em++.py');
  if (!fs.existsSync(emxx)) fail('em++.py missing: ' + emxx + ' (run emsdk install/activate ' + EMSDK_VERSION + ')');
  let python = process.env.EMSDK_PYTHON || '';
  if (!python) {
    const pyRoot = path.join(EMSDK, 'python');
    if (fs.existsSync(pyRoot)) {
      const exe = process.platform === 'win32' ? 'python.exe' : path.join('bin', 'python3');
      const found = fs.readdirSync(pyRoot).sort().reverse().map((d) => path.join(pyRoot, d, exe)).find((p) => fs.existsSync(p));
      if (found) python = found;
    }
  }
  if (!python) python = process.platform === 'win32' ? 'python' : 'python3';
  const env = { ...process.env, EMSDK };
  const config = path.join(EMSDK, '.emscripten');
  if (fs.existsSync(config)) env.EM_CONFIG = config;
  const res = spawnSync(python, [emxx, '--version'], { env, encoding: 'utf8', windowsHide: true });
  if (res.status !== 0) fail('em++ --version failed: ' + (res.stderr || res.error));
  const m = /\) (\d+\.\d+\.\d+)/.exec(res.stdout);
  if (!m) fail('cannot parse em++ --version: ' + res.stdout.split('\n')[0]);
  if (m[1] !== EMSDK_VERSION) fail('emsdk ' + m[1] + ' is active, but tools/speech-wasm/emsdk-version.txt pins ' + EMSDK_VERSION);
  toolchainCache = { python, emxx, env, version: m[1] };
  return toolchainCache;
}

function runEmxx(args, cwd) {
  const tc = toolchain();
  return new Promise((resolve, reject) => {
    const child = spawn(tc.python, [tc.emxx, ...args], { cwd, env: tc.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    child.stderr.on('data', (d) => { log += d; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(log);
      else reject(new Error('em++ exited ' + code + ' (cwd ' + cwd + '): ' + args.join(' ') + '\n' + log.slice(-6000)));
    });
  });
}

// ---- build and checks -----------------------------------------------------------------------

function checkWasm(bytes) {
  if (bytes.length >= MAX_BYTES) fail('speech.wasm is ' + bytes.length + ' bytes; it must stay under ' + MAX_BYTES);
  const mod = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(mod).map((i) => i.module + '.' + i.name).sort();
  if (JSON.stringify(imports) !== JSON.stringify(IMPORTS)) fail('speech.wasm imports ' + imports.join(', ') + '; want exactly ' + IMPORTS.join(', '));
  const exports = WebAssembly.Module.exports(mod).map((x) => x.name);
  const missing = REQUIRED_EXPORTS.filter((n) => !exports.includes(n));
  if (missing.length) fail('speech.wasm lacks the exports ' + missing.join(', '));
  const leaked = exports.filter((n) => n.startsWith('_Z'));
  if (leaked.length) fail('speech.wasm leaks C++ symbols: ' + leaked.slice(0, 8).join(', '));
  const ex = new WebAssembly.Instance(mod, { env: { emscripten_notify_memory_growth() {} } }).exports;
  const v = headerVersions();
  if (ex.rs_abi_version() !== v.abi) fail('rs_abi_version() is ' + ex.rs_abi_version() + ', rs_abi.h says ' + v.abi);
  ex._initialize();
  if (ex.rs_version() !== v.engine) fail('rs_version() is ' + ex.rs_version() + ', rs_abi.h says ' + v.engine);
  return { imports };
}

async function build(outDir, objDir) {
  const flags = compileFlags();
  fs.mkdirSync(objDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  const objs = await Promise.all(UNITS.map(async (unit) => {
    const obj = path.join(objDir, unit.replace('/', '_').replace(/\.cpp$/, '.o'));
    await runEmxx(['-c', path.join(SRC, ...unit.split('/')), '-o', obj, ...flags], SRC);
    return obj;
  }));
  const wasmFile = path.join(outDir, 'speech.wasm');
  await runEmxx([...LINK, ...objs, '-o', wasmFile], outDir);
  const bytes = fs.readFileSync(wasmFile);
  checkWasm(bytes);
  const v = headerVersions();
  const manifest = {
    schema: 1,
    abiVersion: v.abi,
    engineVersion: v.engine,
    emsdk: EMSDK_VERSION,
    mame: MAME_COMMIT,
    wasm: { file: 'speech.wasm', bytes: bytes.length, sha256: sha256(bytes) },
    imports: IMPORTS.slice(),
    exports: REQUIRED_EXPORTS.slice(),
    sourceTreeSha256: sourceTreeSha256(),
    flags: manifestFlags()
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

function check(outDir) {
  const mf = path.join(outDir, 'manifest.json');
  if (!fs.existsSync(mf)) fail('missing ' + mf + '; run node scripts/build-speech-vendor.mjs');
  const m = JSON.parse(readText(mf));
  const v = headerVersions();
  if (m.schema !== 1) fail('manifest schema ' + m.schema + ' != 1');
  if (m.abiVersion !== v.abi || m.engineVersion !== v.engine) fail('manifest versions ' + m.abiVersion + '/' + m.engineVersion + ' differ from rs_abi.h ' + v.abi + '/' + v.engine + '; rebuild');
  if (m.emsdk !== EMSDK_VERSION) fail('manifest emsdk ' + m.emsdk + ' != pinned ' + EMSDK_VERSION);
  if (m.mame !== MAME_COMMIT) fail('manifest mame ' + m.mame + ' != ' + MAME_COMMIT);
  const wasmFile = path.join(outDir, m.wasm.file);
  if (!fs.existsSync(wasmFile)) fail('missing ' + wasmFile);
  const bytes = fs.readFileSync(wasmFile);
  if (bytes.length !== m.wasm.bytes || sha256(bytes) !== m.wasm.sha256) fail('Stale speech asset: ' + m.wasm.file + ' differs from manifest.json');
  if (m.sourceTreeSha256 !== sourceTreeSha256()) fail('tools/speech-wasm/src changed since the last build; run node scripts/build-speech-vendor.mjs');
  if (JSON.stringify(m.flags) !== JSON.stringify(manifestFlags())) fail('the build flags changed since the last build; run node scripts/build-speech-vendor.mjs');
  for (const name of listFiles(path.join(SRC, 'mame'))) {
    const lines = readText(path.join(SRC, 'mame', name)).split('\n');
    if (lines[0] !== '// license:BSD-3-Clause' || !lines[1].startsWith('// copyright-holders:') || lines[2] !== PROVENANCE_PREFIX + name) {
      fail('src/mame/' + name + ' lacks the licence, copyright or provenance line');
    }
  }
  for (const name of listFiles(path.join(SRC, 'aurago'))) {
    if (!readText(path.join(SRC, 'aurago', name)).startsWith('// SPDX-License-Identifier: MIT\n')) fail('src/aurago/' + name + ' lacks the MIT SPDX line');
  }
  const info = checkWasm(bytes);
  if (JSON.stringify(info.imports) !== JSON.stringify(m.imports)) fail('manifest imports differ from speech.wasm');
  if (JSON.stringify(m.exports) !== JSON.stringify(REQUIRED_EXPORTS)) fail('manifest exports differ from the required list');
  console.log('speech vendor check ok: ' + m.wasm.file + ' ' + bytes.length + ' bytes, sha256 ' + m.wasm.sha256.slice(0, 12) + ', source tree ' + m.sourceTreeSha256.slice(0, 12));
}

async function verify() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-speech-'));
  try {
    await build(path.join(tmp, 'out'), path.join(tmp, 'obj'));
    const fresh = fs.readFileSync(path.join(tmp, 'out', 'speech.wasm'));
    const committed = path.join(OUT, 'speech.wasm');
    if (!fs.existsSync(committed) || !fresh.equals(fs.readFileSync(committed))) fail('Rebuild differs: speech.wasm');
    const committedManifest = path.join(OUT, 'manifest.json');
    if (!fs.existsSync(committedManifest) || readText(path.join(tmp, 'out', 'manifest.json')) !== readText(committedManifest)) fail('Rebuild differs: manifest.json');
    console.log('speech vendor verify ok: speech.wasm and manifest.json byte-identical');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  let mode = 'build';
  let out = OUT;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check') mode = 'check';
    else if (args[i] === '--verify') mode = 'verify';
    else if (args[i] === '--out' && i + 1 < args.length) out = path.resolve(args[++i]);
    else fail('unknown argument: ' + args[i]);
  }
  if (mode === 'check') return check(out);
  if (mode === 'verify') return verify();
  const m = await build(out, path.join(CACHE, 'obj'));
  console.log('speech vendor written: ' + m.wasm.file + ' ' + m.wasm.bytes + ' bytes, sha256 ' + m.wasm.sha256.slice(0, 12) + ' -> ' + (fwd(path.relative(ROOT, out)) || '.'));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
}
```

**3.11 `.gitattributes` and `.gitignore`.**

`.gitattributes`, old:
```
ui/js/desktop/apps/sid-demos/*.sid binary
internal/desktop/bundled_apps/nasscad/** text=auto eol=lf -whitespace
```
New:
```
ui/js/desktop/apps/sid-demos/*.sid binary
tools/speech-wasm/** text eol=lf
tools/speech-content/** text eol=lf
ui/js/vendor/speech/*.wasm binary
ui/js/vendor/speech/*.bin binary
ui/js/vendor/speech/roms/*.bin binary
internal/desktop/bundled_apps/nasscad/** text=auto eol=lf -whitespace
```

`.gitignore`, old:
```
!ui/js/vendor/sid/**/*.bin

# Audit reports
```
New:
```
!ui/js/vendor/sid/**/*.bin
!ui/js/vendor/speech/
!ui/js/vendor/speech/**/
!ui/js/vendor/speech/**/*.bin

# Audit reports
```

**3.12 ROM pins, content script and vendor notice.**

`tools/speech-content/sources.json` (the values of plan 0 4m, in the `JSON.stringify(…, null, 2)` layout that `--pin` writes):

```json
{
  "schema": 1,
  "roms": {
    "sc01": {
      "url": "https://raw.githubusercontent.com/badvision/jace/935697d0ee9d6972be5356be38fbc904bc4a0c6a/src/main/resources/jace/data/sc01a.bin",
      "bytes": 512,
      "sha256": "854f7d07fa0cd09afb06dc86216456f47e1a07bbd03810b4161dba2e49055dc4",
      "out": "roms/sc01a.bin",
      "outSha1": "1d6da90b1807a01b5e186ef08476119a862b5e6d"
    },
    "al2": {
      "url": "https://raw.githubusercontent.com/GmEsoft/SP0256_CTS256A-AL2/7d10f77af79be549429b3371b9945b91bc1d5b49/SP0256/sp0256_al2.cpp",
      "bytes": 12419,
      "sha256": "fe47ade0dda380b983e4c37334c0b6d00475f2adaaf0ef9ba87ad62663e23959",
      "convert": {
        "array": "mask",
        "offset": 0,
        "length": 2048,
        "bitReverse": false
      },
      "out": "roms/sp0256a-al2.bin",
      "outSha1": "e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc",
      "outSha256": "98c280fd082169c54081e503dfe7d7d9a6fd46d4ffcc973e199ea0e1d9bc1ac9"
    }
  }
}
```

`scripts/build-speech-content.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech content (plan 0 contract 4m, P9): pinned build-time downloads and conversions into
// ui/js/vendor/speech/. Plan 1 owns the "roms" group; plan 2 adds the text groups to GROUPS.
//   node scripts/build-speech-content.mjs           download (cached), verify, write the outputs
//   node scripts/build-speech-content.mjs --check   verify the committed outputs, no network
//   node scripts/build-speech-content.mjs --pin     write the hashes of the cached downloads and outputs into sources.json
// Cache: AURAGO_SPEECH_CACHE (default ~/.cache/aurago-speech), downloads in dl/. A host that refuses Node's fetch can
// place the files there by hand (for example with curl -L -o); the pinned size and SHA-256 are checked either way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCES_FILE = path.join(ROOT, 'tools', 'speech-content', 'sources.json');
export const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
export const CACHE = process.env.AURAGO_SPEECH_CACHE || path.join(os.homedir(), '.cache', 'aurago-speech');
export const USER_AGENT = 'AuraGo-build-speech-content';
const PIN_CAP = 64 * 1024 * 1024;
const DOWNLOAD_GAP_MS = 250;

export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const sha1 = (b) => createHash('sha1').update(b).digest('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export function fail(message) { throw new Error(message); }

export function readSources() { return JSON.parse(fs.readFileSync(SOURCES_FILE, 'utf8')); }
export function writeSources(src) { fs.writeFileSync(SOURCES_FILE, JSON.stringify(src, null, 2) + '\n'); }

// ---- downloads: redirects are refused (a pin must not trust another host), bodies are capped while read ----
let lastDownload = 0;
export async function download(url, cap) {
  const wait = lastDownload + DOWNLOAD_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastDownload = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, redirect: 'manual' });
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) fail('download refused: redirect (HTTP ' + res.status + ') ' + url);
  if (!res.ok) fail('download failed: HTTP ' + res.status + ' ' + url);
  const declared = Number(res.headers.get('content-length'));
  if (declared > cap) { await res.body?.cancel(); fail(url + ': content-length ' + declared + ' is over the ' + cap + ' byte cap'); }
  const chunks = [];
  let total = 0;
  if (res.body) {
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > cap) { await res.body.cancel().catch(() => {}); fail(url + ': body is over the ' + cap + ' byte cap'); }
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks);
}

export function writeAtomic(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.part', bytes);
  fs.renameSync(file + '.part', file);
}

export const cachePath = (url) => path.join(CACHE, 'dl', path.posix.basename(new URL(url).pathname));

// A cached file with the pinned hash is used as is; otherwise it is fetched and must match the pin.
export async function fetchVerified(url, sha, bytes, dest) {
  if (fs.existsSync(dest)) {
    const have = fs.readFileSync(dest);
    if (sha256(have) === sha) return have;
  }
  const got = await download(url, bytes);
  if (got.length !== bytes) fail(url + ': ' + got.length + ' bytes, pinned ' + bytes);
  if (sha256(got) !== sha) fail(url + ': sha256 ' + sha256(got) + ', pinned ' + sha);
  writeAtomic(dest, got);
  return got;
}

// ---- ROMs (plan 1) ----------------------------------------------------------------------------

const ROM_NOTICE = `ROM images for Synth Studio Retro Speech

sp0256a-al2.bin (2048 bytes, SHA-1 e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc)
  SP0256-AL2 ROM image (c) Microchip Technology Inc.
  Distributed under Microchip's permission, which grants a "non-exclusive worldwide right to
  distribute this ROM as long as I acknowledge this copyright."
  The bytes were taken from the data array in https://github.com/GmEsoft/SP0256_CTS256A-AL2 at
  7d10f77af79be549429b3371b9945b91bc1d5b49 (SP0256/sp0256_al2.cpp, offset 0, not bit-reversed).
  Only the ROM bytes are used. No code from that repository is shipped or compiled.

sc01a.bin (512 bytes, SHA-1 1d6da90b1807a01b5e186ef08476119a862b5e6d)
  Votrax SC-01A internal ROM, copyright Federal Screw Works (Votrax).
  Shipped at the AuraGo user's request. The source carries no licence statement for the ROM.
  Source: https://github.com/badvision/jace at 935697d0ee9d6972be5356be38fbc904bc4a0c6a
  (src/main/resources/jace/data/sc01a.bin).
`;

// The bytes of a C array: the text between "<array>[", "{" and "};", every 0xNN in order (the probe's rule).
export function bytesFromCArray(buf, convert) {
  const text = buf.toString('latin1');
  const at = text.indexOf(convert.array + '[');
  if (at < 0) fail('C array ' + convert.array + ' not found');
  const open = text.indexOf('{', at);
  const close = open < 0 ? -1 : text.indexOf('};', open);
  if (close < 0) fail('C array ' + convert.array + ' has no { ... };');
  const all = [...text.slice(open + 1, close).matchAll(/0x([0-9A-Fa-f]{2})/g)].map((m) => parseInt(m[1], 16));
  if (all.length < convert.offset + convert.length) fail('C array ' + convert.array + ' has ' + all.length + ' bytes, need ' + (convert.offset + convert.length));
  const out = Buffer.from(all.slice(convert.offset, convert.offset + convert.length));
  if (convert.bitReverse) {
    for (let i = 0; i < out.length; i++) {
      let b = out[i], r = 0;
      for (let k = 0; k < 8; k++) { r = (r << 1) | (b & 1); b >>= 1; }
      out[i] = r;
    }
  }
  return out;
}

const romOut = (e) => path.join(VENDOR, ...e.out.split('/'));
const romBytes = (e) => (e.convert ? e.convert.length : e.bytes);
const romSha256 = (e) => (e.convert ? e.outSha256 : e.sha256);
const romFromDownload = (e, dl) => (e.convert ? bytesFromCArray(dl, e.convert) : dl);

function romProblem(name, e, buf) {
  if (buf.length !== romBytes(e)) return name + ': ' + buf.length + ' bytes, want ' + romBytes(e);
  if (sha1(buf) !== e.outSha1) return name + ': SHA-1 ' + sha1(buf) + ', want ' + e.outSha1;
  if (sha256(buf) !== romSha256(e)) return name + ': SHA-256 ' + sha256(buf) + ', want ' + romSha256(e);
  return null;
}

async function buildRoms(group) {
  for (const [name, e] of Object.entries(group)) {
    const dl = await fetchVerified(e.url, e.sha256, e.bytes, cachePath(e.url));
    const out = romFromDownload(e, dl);
    const bad = romProblem(name, e, out);
    if (bad) fail(bad);
    writeAtomic(romOut(e), out);
    console.log('  ' + e.out + ': ' + out.length + ' bytes, SHA-1 ' + sha1(out));
  }
  writeAtomic(path.join(VENDOR, 'roms', 'NOTICE.txt'), Buffer.from(ROM_NOTICE, 'utf8'));
  console.log('  roms/NOTICE.txt');
}

function checkRoms(group, problems) {
  for (const [name, e] of Object.entries(group)) {
    const f = romOut(e);
    if (!fs.existsSync(f)) { problems.push('missing ' + e.out); continue; }
    const bad = romProblem(name, e, fs.readFileSync(f));
    if (bad) problems.push(bad);
  }
  const notice = path.join(VENDOR, 'roms', 'NOTICE.txt');
  if (!fs.existsSync(notice)) problems.push('missing roms/NOTICE.txt');
  else if (fs.readFileSync(notice, 'utf8').replace(/\r\n/g, '\n') !== ROM_NOTICE) problems.push('roms/NOTICE.txt differs from the text in build-speech-content.mjs');
}

async function pinRoms(group) {
  for (const [name, e] of Object.entries(group)) {
    const dest = cachePath(e.url);
    const dl = fs.existsSync(dest) ? fs.readFileSync(dest) : await download(e.url, PIN_CAP);
    writeAtomic(dest, dl);
    e.bytes = dl.length;
    e.sha256 = sha256(dl);
    const out = romFromDownload(e, dl);
    e.outSha1 = sha1(out);
    if (e.convert) e.outSha256 = sha256(out);
    console.log('  pinned ' + name + ': ' + e.bytes + ' bytes, output SHA-1 ' + e.outSha1);
  }
}

// Plan 2 adds its groups here. Each group has build(group), check(group, problems) and pin(group).
export const GROUPS = { roms: { build: buildRoms, check: checkRoms, pin: pinRoms } };

function checkNotices(problems) {
  const notice = path.join(VENDOR, 'NOTICE.txt');
  if (!fs.existsSync(notice)) problems.push('missing NOTICE.txt');
  else if (!fs.readFileSync(notice, 'utf8').startsWith('Synth Studio Retro Speech - third-party notices')) problems.push('NOTICE.txt lacks its heading');
}

async function main() {
  const args = process.argv.slice(2);
  for (const a of args) if (a !== '--check' && a !== '--pin') fail('unknown argument: ' + a);
  const src = readSources();
  if (src.schema !== 1) fail('sources.json schema ' + src.schema + ' != 1');
  const groups = Object.entries(GROUPS).map(([name, g]) => {
    if (!src[name]) fail('sources.json has no "' + name + '" group');
    return [name, g, src[name]];
  });
  if (args.includes('--check')) {
    const problems = [];
    for (const [, g, group] of groups) g.check(group, problems);
    checkNotices(problems);
    if (problems.length) fail('speech content check failed:\n  ' + problems.join('\n  '));
    console.log('speech content check ok: ' + groups.map(([name]) => name).join(', '));
    return;
  }
  if (args.includes('--pin')) {
    for (const [name, g, group] of groups) { console.log('pin ' + name); await g.pin(group); }
    writeSources(src);
    console.log('speech content pins written to tools/speech-content/sources.json');
    return;
  }
  for (const [name, g, group] of groups) { console.log('build ' + name); await g.build(group); }
  console.log('speech content written to ui/js/vendor/speech');
}

// Importing the file (tests, plan 2) must not run it.
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => {
    console.error('build-speech-content: ' + ((err && err.message) || err));
    process.exit(1);
  });
}
```

`ui/js/vendor/speech/NOTICE.txt` (heading and sections 1 and 2; plan 2 adds NOTICE sections 3–5 after section 2; plan 3 adds section 6 after them):

```
Synth Studio Retro Speech - third-party notices

AuraGo's own code and data in this folder and in tools/speech-wasm/src/aurago/ are MIT licensed.


1. speech.wasm - speech chip emulation adapted from MAME

speech.wasm is built from speech chip cores of MAME (https://github.com/mamedev/mame),
commit ff00703ad65a44f4f4a5762bf5495f78423fdf56, licensed BSD-3-Clause:

  tms5220.cpp, tms5220.h
    copyright-holders: Frank Palazzolo, Aaron Giles, Jonathan Gevaryahu, Raphael Nabet,
    Couriersud, Michael Zapf
  tms5110r.hxx
    copyright-holders: Frank Palazzolo, Couriersud, Jonathan Gevaryahu
  votrax.cpp, votrax.h
    copyright-holders: Olivier Galibert
  sp0256.cpp, sp0256.h
    copyright-holders: Joseph Zbiciak, Tim Lindner

AuraGo replaced the MAME framework with a small shim and added pitch override paths,
utterance resets and the AL2 cut. The adapted sources are in tools/speech-wasm/ of the
AuraGo repository.

BSD-3-Clause licence:

Copyright (c) the copyright holders listed above.
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.


2. ROM images

See roms/NOTICE.txt.
```

**3.13 Download the ROMs.**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs
```

Expected:
```
build roms
  roms/sc01a.bin: 512 bytes, SHA-1 1d6da90b1807a01b5e186ef08476119a862b5e6d
  roms/sp0256a-al2.bin: 2048 bytes, SHA-1 e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc
  roms/NOTICE.txt
speech content written to ui/js/vendor/speech
```

If the download is refused, seed the cache from the probe and run again (the pinned size and SHA-256 decide):

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; New-Item -ItemType Directory -Force $HOME\.cache\aurago-speech\dl | Out-Null; Copy-Item C:\disposable\speech-plan\src\roms\sc01a.bin $HOME\.cache\aurago-speech\dl\sc01a.bin; Copy-Item C:\disposable\speech-plan\src\al2-gmesoft\sp0256_al2.cpp $HOME\.cache\aurago-speech\dl\sp0256_al2.cpp
```

**3.14 Build the engine.**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-vendor.mjs
```

Expected: one line `speech vendor written: speech.wasm <n> bytes, sha256 <12 hex> -> ui/js/vendor/speech`, with `<n>` between 40000 and 120000 (the probe build was 60342 bytes). Compiler warnings may appear only on failure; a non-zero exit prints the failing em++ command and the log tail.

**3.15 `licences/THIRD_PARTY_NOTICES.md`.** Old:

```
commercial or noncommercial"), relocated by `goatexport.wasm` (see the SID engines section above).

## Browser Linux (unkernel)
```
New:
```
commercial or noncommercial"), relocated by `goatexport.wasm` (see the SID engines section above).

## Synth Studio Retro Speech — speech chip engines (MAME cores)

`ui/js/vendor/speech/speech.wasm` contains speech chip emulation adapted from MAME
(https://github.com/mamedev/mame, commit ff00703ad65a44f4f4a5762bf5495f78423fdf56), licensed
BSD-3-Clause: `tms5220.cpp` and `tms5220.h` (copyright Frank Palazzolo, Aaron Giles, Jonathan
Gevaryahu, Raphael Nabet, Couriersud, Michael Zapf), `tms5110r.hxx` (Frank Palazzolo, Couriersud,
Jonathan Gevaryahu), `votrax.cpp` and `votrax.h` (Olivier Galibert), and `sp0256.cpp` and `sp0256.h`
(Joseph Zbiciak, Tim Lindner). AuraGo replaced the MAME framework with a small shim and added pitch
override paths, utterance resets and the AL2 cut. The adapted sources and their provenance are in
`tools/speech-wasm/`; `scripts/build-speech-vendor.mjs` builds the engine. The full BSD-3-Clause text
is in `ui/js/vendor/speech/NOTICE.txt`. AuraGo's own glue in `tools/speech-wasm/src/aurago/` is MIT.

## Synth Studio Retro Speech — ROMs

`ui/js/vendor/speech/roms/` holds two ROM images. `sp0256a-al2.bin` (2048 bytes) is the SP0256-AL2
ROM, (c) Microchip Technology Inc., distributed under Microchip's permission, which grants a
"non-exclusive worldwide right to distribute this ROM as long as I acknowledge this copyright". Its
bytes were taken from the data array in https://github.com/GmEsoft/SP0256_CTS256A-AL2 at commit
7d10f77af79be549429b3371b9945b91bc1d5b49; no code from that repository is shipped or compiled.
`sc01a.bin` (512 bytes) is the Votrax SC-01A internal ROM, copyright Federal Screw Works (Votrax),
from https://github.com/badvision/jace at commit 935697d0ee9d6972be5356be38fbc904bc4a0c6a. The source
carries no licence statement for it; it is shipped at the project owner's request. URLs, sizes and
hashes are pinned in `tools/speech-content/sources.json`, and `roms/NOTICE.txt` repeats this notice.

## Browser Linux (unkernel)
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-vendor.mjs --check
```
Expected: `speech vendor check ok: speech.wasm <n> bytes, sha256 <12 hex>, source tree <12 hex>`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs --check
```
Expected: `speech content check ok: roms`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git check-ignore -q ui/js/vendor/speech/roms/sc01a.bin; $LASTEXITCODE
```
Expected: `1` (the ROM is not ignored).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\al2-spike.mjs
```
Expected (the numbers vary within the stated limits):
```
GO    1 build: emsdk 7.0.1, imports env.emscripten_notify_memory_growth, <n> bytes
GO    2 AL2 ROM: 2048 bytes, SHA-1 e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc
GO    3 native: hello 4999 native samples (want 4999), AA f0 108.7x Hz (want 108.70 +-0.5%)
GO    4 F0 220: hello 4999 native samples (want 4999), AA f0 2xx.xx Hz (want 220 +-3%)
GO    5 peak over 64 allophones x 4 f0: 0.xxxx (allophone <c> at <f> Hz)
GO    6 speed: <a>x native, <b>x at 220 Hz (want >= 100x)
AL2 spike: GO
```

**Go/no-go.** If any line prints `NO-GO` or the last line is `AL2 spike: NO-GO`: stop. Do not commit. Report the full output to the controller (plan 0 section 7.1). Plan 2 may start once this step prints `AL2 spike: GO` and the commit below exists.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited in this task (all code files are new), so no impact run is needed.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- .gitattributes .gitignore licences/THIRD_PARTY_NOTICES.md scripts/build-speech-content.mjs scripts/build-speech-vendor.mjs tools/speech-content/sources.json tools/speech-wasm/PROVENANCE.md tools/speech-wasm/emsdk-version.txt tools/speech-wasm/src/aurago/mame_shim.h tools/speech-wasm/src/aurago/rs_abi.cpp tools/speech-wasm/src/aurago/rs_abi.h tools/speech-wasm/src/aurago/rs_resample.cpp tools/speech-wasm/src/aurago/rs_resample.h tools/speech-wasm/src/mame/sp0256.cpp tools/speech-wasm/src/mame/sp0256.h tools/speech-wasm/src/mame/tms5110r.hxx tools/speech-wasm/src/mame/tms5220.cpp tools/speech-wasm/src/mame/tms5220.h tools/speech-wasm/src/mame/votrax.cpp tools/speech-wasm/src/mame/votrax.h ui/js/vendor/speech/NOTICE.txt ui/js/vendor/speech/manifest.json ui/js/vendor/speech/roms/NOTICE.txt ui/js/vendor/speech/roms/sc01a.bin ui/js/vendor/speech/roms/sp0256a-al2.bin ui/js/vendor/speech/speech.wasm
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```
Expected: exactly the 26 paths above, nothing else. If another path is staged, stop and report.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: a report listing the new files; `partial: true` is expected.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "build(speech): add the speech chip engines, ROMs and vendor build" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git rev-parse HEAD; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: the commit summary, then `0`.

---

### Task 2: ABI module, shared helpers and engine tests

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-abi.js`
- Create: `tools/speech-wasm/measure.mjs` (new in plan 1)
- Create: `scripts/test-synth-studio-speech.mjs`
- Modify: `package.json:17`
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

`scripts/test-synth-studio-speech.mjs` (complete file for this task):

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech Node tests (plan 0 section 5): one async section per plan, each called from main().
//   node scripts/test-synth-studio-speech.mjs                 run every section
//   node scripts/test-synth-studio-speech.mjs --pin-goldens   rewrite tools/speech-wasm/goldens.json (plan 1, or after an RS_ENGINE_VERSION bump)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
const lf = (s) => s.replace(/\r\n/g, '\n');
const readText = (rel) => lf(fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel), 'utf8'));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const sha1 = (buf) => createHash('sha1').update(buf).digest('hex');
const pcmHash = (f32) => sha256(Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength));

// Loads a UMD file as synth-studio-sid-abi.js is loaded; extraGlobals become parameters of the wrapper.
function loadUmd(relPath, extraGlobals) {
    const names = Object.keys(extraGlobals || {});
    const mod = { exports: {} };
    new Function('module', 'exports', ...names, readText(relPath))(mod, mod.exports, ...names.map((n) => extraGlobals[n]));
    return mod.exports;
}

const throwsCode = (fn, code, label) => assert.throws(fn, (e) => e && e.name === 'RsError' && e.code === code, label + ': want RsError ' + code);

// ---- plan 1: engines --------------------------------------------------------------------------

const P1_ABI = 'ui/js/desktop/apps/synth-studio-speech-abi.js';
let p1Mod = null;

// tools/speech-wasm/measure.mjs: the render and analysis helpers shared with the measurements
async function p1Load() {
    if (!p1Mod) p1Mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'speech-wasm', 'measure.mjs')).href);
    return p1Mod;
}

function p1Vendor(M) {
    for (const [script, ok] of [['scripts/build-speech-vendor.mjs', 'speech vendor check ok'], ['scripts/build-speech-content.mjs', 'speech content check ok']]) {
        const r = spawnSync(process.execPath, [path.join(ROOT, script), '--check'], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
        assert.equal(r.status, 0, script + ' --check failed:\n' + r.stdout + r.stderr);
        assert.ok(r.stdout.includes(ok), script + ' --check printed: ' + r.stdout);
    }
    const m = JSON.parse(readText('ui/js/vendor/speech/manifest.json'));
    assert.equal(m.abiVersion, M.Abi.ABI_VERSION, 'manifest ABI version');
    assert.equal(m.engineVersion, M.Abi.ENGINE_VERSION, 'manifest engine version = SynthStudioSpeechAbi.ENGINE_VERSION');
}

function p1Roms() {
    const sc01 = fs.readFileSync(path.join(VENDOR, 'roms', 'sc01a.bin'));
    const al2 = fs.readFileSync(path.join(VENDOR, 'roms', 'sp0256a-al2.bin'));
    assert.equal(sc01.length, 512, 'sc01a.bin size');
    assert.equal(sha1(sc01), '1d6da90b1807a01b5e186ef08476119a862b5e6d', 'sc01a.bin SHA-1');
    assert.equal(al2.length, 2048, 'sp0256a-al2.bin size');
    assert.equal(sha1(al2), 'e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc', 'sp0256a-al2.bin SHA-1');
}

function p1Abi(M) {
    const A = M.Abi;
    const umd = loadUmd(P1_ABI);
    assert.equal(umd.ABI_VERSION, 1, 'the UMD wrapper exports through module.exports');
    assert.equal(A.ABI_VERSION, 1);
    assert.equal(A.ENGINE_VERSION, 1);
    assert.equal(A.EVENT_BYTES, 40);
    assert.deepEqual({ ...A.CHIP }, { ti99: 1, sc01: 2, al2: 3 });
    assert.equal(A.nativeRate('al2', 0), 10000);
    assert.equal(A.nativeRate('sc01', 12), 80000);
    assert.equal(A.nativeRate('ti99', -12), 4000);

    // packEvents round trip (40-byte records, little-endian)
    const list = [
        { time: 0, kind: A.EV.F0, value: 220.5 },
        { time: 4294967295, kind: A.EV.FRAME, code: 7, p: [10, 0, 40, 16, 16, 8, 8, 8, 8, 8, 4, 4, 4, -3] }
    ];
    const b = A.packEvents(list);
    assert.equal(b.length, 80);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    assert.equal(dv.getUint32(0, true), 0);
    assert.equal(dv.getUint16(4, true), A.EV.F0);
    assert.equal(dv.getFloat32(8, true), 220.5);
    assert.equal(dv.getUint32(40, true), 4294967295);
    assert.equal(dv.getUint16(44, true), A.EV.FRAME);
    assert.equal(dv.getUint16(46, true), 7);
    for (let k = 0; k < 14; k++) assert.equal(dv.getInt16(52 + 2 * k, true), list[1].p[k], 'p[' + k + ']');
    throwsCode(() => A.packEvents([{ time: -1, kind: 1 }]), A.ERR.ARG, 'time -1');
    throwsCode(() => A.packEvents([{ time: 1.5, kind: 1 }]), A.ERR.ARG, 'time 1.5');
    throwsCode(() => A.packEvents([{ time: 4294967296, kind: 1 }]), A.ERR.ARG, 'time 2^32');
    throwsCode(() => A.packEvents([{ time: 0, kind: 1, p: new Array(15).fill(0) }]), A.ERR.ARG, 'p.length 15');

    // engine errors (ARG, STATE, RANGE)
    const eng = M.loadEngine(), roms = M.loadRoms();
    const err = new A.RsError(A.ERR.STATE, 'x');
    assert.equal(err.name, 'RsError');
    assert.equal(err.code, A.ERR.STATE);
    assert.equal(err.op, 'x');
    throwsCode(() => eng.create('nope'), A.ERR.ARG, 'create nope');
    assert.equal(eng.exports.rs_create(9), A.ERR.ARG, 'rs_create(9)');
    const ti = eng.create('ti99'), sc = eng.create('sc01'), al = eng.create('al2');
    throwsCode(() => eng.loadRom(ti, roms.sc01), A.ERR.STATE, 'a ROM on ti99');
    throwsCode(() => eng.loadRom(al, roms.sc01), A.ERR.ARG, 'a 512-byte ROM on al2');
    throwsCode(() => eng.render(sc, 16), A.ERR.STATE, 'render before the ROM');
    throwsCode(() => eng.setClock(ti, 13), A.ERR.RANGE, 'clock 13');
    eng.loadRom(sc, roms.sc01);
    throwsCode(() => eng.loadRom(sc, roms.sc01), A.ERR.STATE, 'a second ROM');
    assert.equal(eng.play(al, [{ time: 100, kind: A.EV.PHONE, code: 24 }, { time: 200, kind: A.EV.PHONE, code: 0 }]), 2, 'play count');
    assert.equal(eng.get(al, A.GET.PENDING), 2, 'two queued events');
    throwsCode(() => eng.play(al, [{ time: 150, kind: A.EV.PHONE, code: 24 }]), A.ERR.RANGE, 'a time before the last');
    assert.equal(eng.get(al, A.GET.PENDING), 2, 'nothing queued after RANGE');
    throwsCode(() => eng.setClock(al, 2), A.ERR.STATE, 'clock after events');
    throwsCode(() => eng.get(al, 99), A.ERR.ARG, 'unknown key');
    for (const h of [ti, sc, al]) eng.destroy(h);
    throwsCode(() => eng.destroy(al), A.ERR.ARG, 'destroy twice');
    const many = [];
    for (let i = 0; i < 64; i++) many.push(eng.create('ti99'));
    throwsCode(() => eng.create('ti99'), A.ERR.STATE, 'a 65th handle');
    for (const h of many) eng.destroy(h);

    const t = eng.tables();
    assert.deepEqual([t.energy.length, t.pitch.length, t.kbits.length, t.k.length], [16, 64, 10, 320], 'table sizes');
    assert.equal(t.pitch[40], 81, 'CD2501E pitch index 40 (8000 / 81 = 98.77 Hz)');
    assert.deepEqual(Array.from(t.kbits), [5, 5, 4, 4, 4, 4, 4, 3, 3, 3], 'k bit widths');
}

function p1Pitch(M) {
    const eng = M.loadEngine(), roms = M.loadRoms();
    // native pitch (probe: al2 period 92 gives 108.70 Hz, ti99 index 40 gives 98.77 Hz)
    const al2 = M.pitchOf(eng, roms, 'al2', 0), ti99 = M.pitchOf(eng, roms, 'ti99', 0);
    assert.ok(Math.abs(al2 / 108.70 - 1) <= 0.005, 'al2 native f0 ' + al2.toFixed(2) + ' Hz, want 108.70 +-0.5%');
    assert.ok(Math.abs(ti99 / 98.77 - 1) <= 0.005, 'ti99 native f0 ' + ti99.toFixed(2) + ' Hz, want 98.77 +-0.5%');
    // sc01: the native f0 follows the chip formula cclock / ((0xe0 ^ infl << 5 ^ f1 << 1) + 2)
    const sc = M.sc01Native(eng, roms);
    assert.ok(sc.formulaHz > 0 && Math.abs(sc.f0 / sc.formulaHz - 1) <= 0.01, 'sc01 native f0 ' + sc.f0.toFixed(2) + ' Hz vs formula ' + sc.formulaHz.toFixed(2));
    // D5 ranges and A3: the target f0 within 3% at both range ends and at 220 Hz on every chip
    for (const [chip, list] of [['ti99', [40, 220, 800]], ['sc01', [50, 220, 800]], ['al2', [40, 220, 1000]]]) {
        for (const f0 of list) {
            const got = M.pitchOf(eng, roms, chip, f0);
            assert.ok(Math.abs(got / f0 - 1) <= 0.03, chip + ' at ' + f0 + ' Hz measures ' + got.toFixed(2) + ' Hz');
        }
    }
}

function p1Durations(M) {
    const A = M.Abi, eng = M.loadEngine(), roms = M.loadRoms();
    const hello = [M.AL2.HH1, M.AL2.EH, M.AL2.LL, M.AL2.OW, M.AL2.PA4];
    for (const f0 of [0, 220]) {
        const ev = [{ time: 0, kind: A.EV.F0, value: f0 }, ...hello.map((code) => ({ time: 0, kind: A.EV.PHONE, code }))];
        assert.equal(M.renderVoice(eng, roms, 'al2', ev, M.RATE).busy, 4999, 'al2 "hello" native samples at f0 ' + f0);
    }
}

function p1Cut(M) {
    const A = M.Abi, E = A.EV, eng = M.loadEngine(), roms = M.loadRoms();
    const T = 13230;
    const held = [{ time: 0, kind: E.F0, value: 110 }, ...Array.from({ length: 16 }, () => ({ time: 0, kind: E.PHONE, code: M.AL2.AA }))];
    const run = (last) => {
        const h = eng.create('al2');
        try {
            eng.loadRom(h, roms.al2);
            eng.play(h, held.concat([last]));
            const x = eng.render(h, 22050);
            return { x, pending: eng.get(h, A.GET.PENDING) };
        } finally {
            eng.destroy(h);
        }
    };
    const cut = run({ time: T, kind: E.PHONE, code: M.AL2.PA1, p: [A.PHONE_CUT] });
    const plain = run({ time: T, kind: E.PHONE, code: M.AL2.PA1 });
    const before = M.rms(cut.x, T - 441, T - 88);
    assert.ok(before > 0.01, 'the held vowel sounds before the cut: rms ' + before);
    assert.ok(M.rms(cut.x, T + 132, T + 882) < 1e-4, 'silent from 3 ms after the cut');
    assert.equal(cut.pending, 0, 'the cut dropped the queued phones');
    assert.ok(M.rms(plain.x, T + 132, T + 882) > before / 4, 'without RS_PHONE_CUT the vowel goes on');
}

function p1Fricatives(M) {
    const A = M.Abi, E = A.EV, eng = M.loadEngine(), roms = M.loadRoms();
    const hf = (x, a, b) => { let s = 0; for (let i = a + 2; i < b; i++) { const d = x[i] - 2 * x[i - 1] + x[i - 2]; s += d * d; } return Math.sqrt(s / (b - a - 2)); };
    const a = 4410, b = a + 16384;
    for (const name of ['S', 'SH', 'F']) {
        const ev = (f0) => [{ time: 0, kind: E.F0, value: f0 }, { time: 0, kind: E.PHONE, code: M.SC01[name] },
            ...Array.from({ length: 7 }, () => ({ time: 0, kind: E.PHONE_WAIT, code: M.SC01[name] })), { time: 0, kind: E.PHONE_WAIT, code: M.SC01.PA0 }];
        const nat = hf(M.renderVoice(eng, roms, 'sc01', ev(0), b + 64).x, a, b);
        const high = hf(M.renderVoice(eng, roms, 'sc01', ev(400), b + 64).x, a, b);
        assert.ok(nat > 1e-4, name + ' is audible at native pitch');
        assert.ok(high >= nat * 0.5, name + ' at 400 Hz: ' + (20 * Math.log10(high / nat)).toFixed(1) + ' dB against native (want >= -6 dB)');
    }
}

function p1Determinism(M) {
    const A = M.Abi, E = A.EV, roms = M.loadRoms();
    const gain = { time: 11025, kind: E.GAIN, value: 0.5 };
    const fx = {
        al2: [{ time: 0, kind: E.F0, value: 220 }, ...[27, 7, 45, 53, 3].map((code) => ({ time: 441, kind: E.PHONE, code })), gain],
        sc01: [{ time: 0, kind: E.F0, value: 220 }, { time: 441, kind: E.PHONE, code: 27 },
            ...[2, 24, 38, 55, 3].map((code) => ({ time: 441, kind: E.PHONE_WAIT, code })), gain],
        ti99: [{ time: 0, kind: E.F0, value: 220 }, ...Array.from({ length: 30 }, () => ({ time: 441, kind: E.FRAME, p: M.TI99_VOWEL })),
            { time: 441, kind: E.STOP }, gain]
    };
    const one = M.loadEngine(), two = M.loadEngine();
    for (const chip of M.CHIPS) {
        const a = pcmHash(M.renderVoice(one, roms, chip, fx[chip], 26460).x);
        const b = pcmHash(M.renderVoice(one, roms, chip, fx[chip], 26460).x);
        const c = pcmHash(M.renderVoice(two, roms, chip, fx[chip], 26460).x);
        assert.equal(a, b, chip + ': the same instance, a second handle');
        assert.equal(a, c, chip + ': a fresh instance');
    }
}

async function p1Engine() {
    const M = await p1Load();
    p1Vendor(M);
    p1Roms();
    p1Abi(M);
    p1Pitch(M);
    p1Durations(M);
    p1Cut(M);
    p1Fricatives(M);
    p1Determinism(M);
}

async function main() {
    await p1Engine();
    console.log('synth-studio-speech: all checks passed');
}

main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: exit code 1 with `Error [ERR_MODULE_NOT_FOUND]: Cannot find module 'C:\Users\Andi\Documents\repo\AuraGo\tools\speech-wasm\measure.mjs'`.

- [ ] **Step 3: Implement**

`ui/js/desktop/apps/synth-studio-speech-abi.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech: JavaScript side of the rs_* C ABI of speech.wasm (plan 0 contract 4b).
// One file for every realm: main thread, classic Worker, Node.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechAbi = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const ABI_VERSION = 1;
    const ENGINE_VERSION = 1;
    const RATE = 44100;
    const MAX_FRAMES = 4096;
    const EVENT_BYTES = 40;
    const CHIP = Object.freeze({ ti99: 1, sc01: 2, al2: 3 });
    const CHIP_NAME = Object.freeze({ 1: 'ti99', 2: 'sc01', 3: 'al2' });
    const EV = Object.freeze({ PHONE: 1, PHONE_WAIT: 2, FRAME: 3, F0: 4, GAIN: 5, STOP: 6, INFLECTION: 7 });
    const PHONE_CUT = 1;
    const GET = Object.freeze({ NATIVE_SAMPLES: 1, BUSY: 2, RATE_MILLIHZ: 3, BUSY_SAMPLES: 4, PENDING: 5, OUT_SAMPLES: 6, NATIVE_PERIOD: 7 });
    const ERR = Object.freeze({ OK: 0, ARG: -1, STATE: -2, RANGE: -3, NOMEM: -4, TRAP: -102, ABI: -103 });
    const ROM_BYTES = Object.freeze({ sc01: 512, al2: 2048 });
    const BASE_CLOCK = Object.freeze({ ti99: 640000, sc01: 720000, al2: 3120000 });
    const DIVIDER = Object.freeze({ ti99: 80, sc01: 18, al2: 312 });
    const KNOWN_IMPORTS = Object.freeze(['env.emscripten_notify_memory_growth']);
    const EXPORT_NAMES = Object.freeze(['rs_abi_version', 'rs_version', 'rs_alloc', 'rs_free', 'rs_create', 'rs_destroy',
        'rs_load_rom', 'rs_set_clock', 'rs_play', 'rs_render', 'rs_ti99_tables', 'rs_get']);
    const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    const wasm = root.WebAssembly;

    class RsError extends Error {
        constructor(code, op) {
            super('Retro Speech engine error ' + code + ' in ' + op);
            this.name = 'RsError';
            this.code = code;
            this.op = op;
        }
    }

    function imports() {
        return { env: { emscripten_notify_memory_growth() {} } };
    }

    function toU8(data, op) {
        if (data instanceof Uint8Array) return data;
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        throw new RsError(ERR.ARG, op);
    }

    // [{ time, kind, code = 0, value = 0, p = [] }] -> Uint8Array(40 * n), little-endian rs_event records
    function packEvents(list) {
        const items = Array.isArray(list) ? list : [];
        const out = new Uint8Array(EVENT_BYTES * items.length);
        const dv = new DataView(out.buffer);
        items.forEach((e, i) => {
            const o = i * EVENT_BYTES;
            const time = e ? e.time : undefined;
            const p = (e && e.p) || [];
            if (!Number.isInteger(time) || time < 0 || time > 4294967295) throw new RsError(ERR.ARG, 'packEvents');
            if (p.length > 14) throw new RsError(ERR.ARG, 'packEvents');
            dv.setUint32(o, time, true);
            dv.setUint16(o + 4, e.kind & 0xffff, true);
            dv.setUint16(o + 6, (e.code || 0) & 0xffff, true);
            dv.setFloat32(o + 8, Number(e.value) || 0, true);
            for (let k = 0; k < p.length; k++) dv.setInt16(o + 12 + 2 * k, p[k] | 0, true);
        });
        return out;
    }

    function nativeRate(chip, steps) {
        const name = typeof chip === 'number' ? CHIP_NAME[chip] : chip;
        if (!has(BASE_CLOCK, name)) throw new RsError(ERR.ARG, 'nativeRate');
        return Math.floor(BASE_CLOCK[name] * Math.pow(2, (steps || 0) / 12) + 0.5) / DIVIDER[name];
    }

    function checkImports(module) {
        for (const imp of wasm.Module.imports(module)) {
            if (imp.kind !== 'function' || !KNOWN_IMPORTS.includes(imp.module + '.' + imp.name)) throw new RsError(ERR.ABI, 'imports');
        }
    }

    function finish(instance) {
        const ex = instance.exports;
        for (const name of EXPORT_NAMES) if (typeof ex[name] !== 'function') throw new RsError(ERR.ABI, name);
        if (ex.rs_abi_version() !== ABI_VERSION) throw new RsError(ERR.ABI, 'rs_abi_version');
        if (typeof ex._initialize === 'function') ex._initialize();
        if (ex.rs_version() !== ENGINE_VERSION) throw new RsError(ERR.ABI, 'rs_version');
        return bind(ex);
    }

    async function instantiate(source) {
        const module = source instanceof wasm.Module ? source : await wasm.compile(toU8(source, 'instantiate'));
        checkImports(module);
        return finish(await wasm.instantiate(module, imports()));
    }

    function instantiateSync(source) {
        const module = source instanceof wasm.Module ? source : new wasm.Module(toU8(source, 'instantiateSync'));
        checkImports(module);
        return finish(new wasm.Instance(module, imports()));
    }

    function bind(ex) {
        let scratch = 0;
        const eng = { exports: ex, dead: false };
        const heap = () => ex.memory.buffer;
        const check = (code, op) => { if (code < 0) throw new RsError(code, op); return code; };
        // A wasm trap marks the engine dead; it must be discarded.
        const guard = (op, fn) => {
            if (eng.dead) throw new RsError(ERR.TRAP, op);
            try {
                return fn();
            } catch (err) {
                if (err instanceof RsError) throw err;
                if (typeof wasm.RuntimeError === 'function' && err instanceof wasm.RuntimeError) {
                    eng.dead = true;
                    throw new RsError(ERR.TRAP, op);
                }
                throw err;
            }
        };
        const withBytes = (bytes, op, fn) => {
            const p = ex.rs_alloc(Math.max(1, bytes.length));
            if (!p) throw new RsError(ERR.NOMEM, op);
            try {
                new Uint8Array(heap(), p, bytes.length).set(bytes);
                return fn(p, bytes.length);
            } finally {
                ex.rs_free(p);
            }
        };

        eng.create = (chipName) => guard('create', () => {
            if (!has(CHIP, chipName)) throw new RsError(ERR.ARG, 'create');
            return check(ex.rs_create(CHIP[chipName]), 'create');
        });
        eng.destroy = (h) => guard('destroy', () => { check(ex.rs_destroy(h | 0), 'destroy'); });
        eng.loadRom = (h, bytes) => guard('loadRom', () => {
            check(withBytes(toU8(bytes, 'loadRom'), 'loadRom', (p, n) => ex.rs_load_rom(h | 0, p, n)), 'loadRom');
        });
        eng.setClock = (h, steps) => guard('setClock', () => { check(ex.rs_set_clock(h | 0, steps | 0), 'setClock'); });
        eng.play = (h, packedOrList) => guard('play', () => {
            const b = Array.isArray(packedOrList) ? packEvents(packedOrList) : toU8(packedOrList, 'play');
            if (b.length % EVENT_BYTES) throw new RsError(ERR.ARG, 'play');
            const n = b.length / EVENT_BYTES;
            if (!n) return 0;
            return check(withBytes(b, 'play', (p) => ex.rs_play(h | 0, p, n)), 'play');
        });
        eng.render = (h, frames) => guard('render', () => {
            const total = Number(frames);
            if (!Number.isInteger(total) || total < 0) throw new RsError(ERR.ARG, 'render');
            if (!scratch) {
                scratch = ex.rs_alloc(MAX_FRAMES * 4);
                if (!scratch) throw new RsError(ERR.NOMEM, 'render');
            }
            const out = new Float32Array(total);
            if (!total) check(ex.rs_render(h | 0, scratch, 0), 'render');
            for (let at = 0; at < total; at += MAX_FRAMES) {
                const n = Math.min(MAX_FRAMES, total - at);
                check(ex.rs_render(h | 0, scratch, n), 'render');
                out.set(new Float32Array(heap(), scratch, n), at);
            }
            return out;
        });
        eng.tables = () => guard('tables', () => {
            const n = check(ex.rs_ti99_tables(0), 'tables');
            const p = ex.rs_alloc(n * 4);
            if (!p) throw new RsError(ERR.NOMEM, 'tables');
            try {
                check(ex.rs_ti99_tables(p), 'tables');
                const a = new Int32Array(heap(), p, n).slice();
                return { energy: a.slice(0, 16), pitch: a.slice(16, 80), kbits: a.slice(80, 90), k: a.slice(90, 410) };
            } finally {
                ex.rs_free(p);
            }
        });
        eng.get = (h, key) => guard('get', () => check(ex.rs_get(h | 0, key | 0), 'get'));
        return eng;
    }

    return {
        ABI_VERSION, ENGINE_VERSION, RATE, MAX_FRAMES, EVENT_BYTES, CHIP, CHIP_NAME, EV, PHONE_CUT, GET, ERR, ROM_BYTES,
        BASE_CLOCK, DIVIDER, KNOWN_IMPORTS, EXPORT_NAMES, RsError, imports, instantiate, instantiateSync, packEvents, nativeRate
    };
});
```

`tools/speech-wasm/measure.mjs` (new in plan 1; Task 3 runs its CLI):

```js
// SPDX-License-Identifier: MIT
// measure.mjs - Retro Speech engine measurements (plan 0 contract 4m: D4 leads, sc01 lag, D6/P29 gain tables, P27 native
// durations) and the render and analysis helpers that scripts/test-synth-studio-speech.mjs shares.
//   node tools/speech-wasm/measure.mjs            measure and print, with the lead gate of plan 0 section 7.1
//   node tools/speech-wasm/measure.mjs --write    also write tools/speech-wasm/measurements.json
//   node tools/speech-wasm/measure.mjs --check    exit 1 unless the measurements equal measurements.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
export const MEASUREMENTS = path.join(ROOT, 'tools', 'speech-wasm', 'measurements.json');
export const RATE = 44100;
export const CHIPS = Object.freeze(['ti99', 'sc01', 'al2']);
export const AL2 = Object.freeze({ PA1: 0, PA4: 3, EH: 7, AA: 24, HH1: 27, LL: 45, OW: 53 });
export const SC01 = Object.freeze({ EH1: 2, PA0: 3, SH: 17, AH1: 21, L: 24, H: 27, F: 29, S: 31, O: 38, U1: 55, STOP: 63 });
export const TI99_VOWEL = Object.freeze([10, 0, 40, 16, 16, 8, 8, 8, 8, 8, 4, 4, 4]);
export const LEAD_F0 = Object.freeze([55, 110, 440]);
export const LEAD_TIMES = Object.freeze(Array.from({ length: 8 }, (_, k) => 4410 + k * 1379));
export const LEAD_CLOCKS = Object.freeze([-12, 12]);
export const GAIN_F0 = Object.freeze([40, 56.5685, 80, 113.137, 160, 226.274, 320, 452.548, 640, 905.097, 1000]);
export const SPREAD_LIMIT = 88;       // output samples (2 ms), plan 0 section 7.1
const SUSTAIN = [0.2, 0.7];           // seconds after the event
const ONSET_WINDOW = 88;              // 2 ms
const ONSET_DB = -20;
const DUR_FRAMES = RATE;              // one second per allophone
const WINDOW = 8192;                  // f0 analysis window

function loadUmd(rel) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(path.join(ROOT, rel), 'utf8'))(mod, mod.exports);
  return mod.exports;
}

export const Abi = loadUmd('ui/js/desktop/apps/synth-studio-speech-abi.js');
const EV = Abi.EV;

export const loadEngine = () => Abi.instantiateSync(fs.readFileSync(path.join(VENDOR, 'speech.wasm')));
export const loadRoms = () => ({
  sc01: fs.readFileSync(path.join(VENDOR, 'roms', 'sc01a.bin')),
  al2: fs.readFileSync(path.join(VENDOR, 'roms', 'sp0256a-al2.bin'))
});

const at = (t, seconds) => t + Math.round(seconds * RATE);
const round2 = (v) => (Math.round(v * 100) / 100) || 0;
const int = (v) => Math.round(v) || 0;

// One voice in the Worker's order: create, ROM, clock, events, render, destroy.
export function renderVoice(eng, roms, chip, events, frames, clock = 0) {
  const h = eng.create(chip);
  try {
    if (chip !== 'ti99') eng.loadRom(h, roms[chip]);
    if (clock) eng.setClock(h, clock);
    eng.play(h, events);
    const x = eng.render(h, frames);
    return { x, busy: eng.get(h, Abi.GET.BUSY_SAMPLES), native: eng.get(h, Abi.GET.NATIVE_SAMPLES), idle: eng.get(h, Abi.GET.BUSY) === 0 };
  } finally {
    eng.destroy(h);
  }
}

// A sustained vowel-only utterance whose first phone or frame is at output sample t (plan 0 4m: AA, AH1, the ti99 frame).
export function vowelEvents(chip, f0, t) {
  const ev = [{ time: 0, kind: EV.F0, value: f0 }];
  if (chip === 'al2') {
    for (let i = 0; i < 32; i++) ev.push({ time: t, kind: EV.PHONE, code: AL2.AA });
  } else if (chip === 'sc01') {
    ev.push({ time: t, kind: EV.PHONE, code: SC01.AH1 });
    for (let i = 0; i < 7; i++) ev.push({ time: t, kind: EV.PHONE_WAIT, code: SC01.AH1 });
  } else {
    for (let i = 0; i < 96; i++) ev.push({ time: t, kind: EV.FRAME, p: TI99_VOWEL });
    ev.push({ time: t, kind: EV.STOP });
  }
  return ev;
}

// The sc01 lag fixture: a running utterance holds PA0, then the vowel is written at t.
export function lagEvents(f0, t) {
  const ev = [{ time: 0, kind: EV.F0, value: f0 }, { time: 0, kind: EV.PHONE, code: SC01.PA0 }, { time: t, kind: EV.PHONE, code: SC01.AH1 }];
  for (let i = 0; i < 7; i++) ev.push({ time: t, kind: EV.PHONE_WAIT, code: SC01.AH1 });
  return ev;
}

export function rms(x, a = 0, b = x.length) {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
}

export const levelDb = (x, a, b) => 20 * Math.log10(rms(x, a, b) + 1e-12);

export function median(list) {
  const s = list.slice().sort((p, q) => p - q);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// f0 by normalised autocorrelation on x[a..b) (the probe's rs.mjs): the smallest-lag local maximum within 85% of
// the best peak, with parabolic interpolation. Returns { f0, r }.
export function f0acf(x, a, b, fmin = 25, fmax = 1500, rate = RATE) {
  const seg = x.subarray(a, b);
  const n = seg.length;
  let mean = 0;
  for (const v of seg) mean += v;
  mean /= n;
  const s = Float64Array.from(seg, (v) => v - mean);
  const minLag = Math.floor(rate / fmax), maxLag = Math.min(Math.ceil(rate / fmin), Math.floor(n / 2));
  const r = new Float64Array(maxLag + 2);
  const m = n - maxLag - 1;
  let e0 = 0;
  for (let i = 0; i < m; i++) e0 += s[i] * s[i];
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let acc = 0, e1 = 0;
    for (let i = 0; i < m; i++) { acc += s[i] * s[i + lag]; e1 += s[i + lag] * s[i + lag]; }
    r[lag] = acc / Math.sqrt(e0 * e1 + 1e-30);
  }
  let best = -1;
  for (let l = minLag; l <= maxLag; l++) if (r[l] > best) best = r[l];
  let lag = -1;
  for (let l = minLag; l <= maxLag; l++) {
    if (r[l] >= 0.85 * best && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { lag = l; break; }
  }
  if (lag < 0) return { f0: 0, r: 0 };
  const y0 = r[lag - 1], y1 = r[lag], y2 = r[lag + 1];
  const den = y0 - 2 * y1 + y2;
  const d = den !== 0 ? 0.5 * (y0 - y2) / den : 0;
  return { f0: rate / (lag + d), r: y1 };
}

// The first output sample i >= from whose centred 2 ms RMS reaches thr. Sample i is the centre of the 88-sample
// window x[i-44 .. i+43], the same window as plan 3's onsetOf (the earlier trailing window read about 1 ms late).
// Samples before from are real samples, not zero. Returns -1 if none.
export function onset(x, from, thr) {
  const half = ONSET_WINDOW / 2;
  const need = thr * thr * ONSET_WINDOW;
  const cum = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) cum[i + 1] = cum[i] + x[i] * x[i];
  for (let i = Math.max(half, from); i < x.length - half; i++) {
    if (cum[i + half] - cum[i - half] >= need) return i;
  }
  return -1;
}

// Onset minus event time, in output samples: the onset is where the centred 2 ms RMS reaches -20 dB of the RMS
// 200-700 ms after the event.
export function leadAt(eng, roms, chip, events, t, clock = 0) {
  const r = renderVoice(eng, roms, chip, events, at(t, SUSTAIN[1]) + 64, clock);
  const thr = rms(r.x, at(t, SUSTAIN[0]), at(t, SUSTAIN[1])) * Math.pow(10, ONSET_DB / 20);
  const o = thr > 0 ? onset(r.x, t - 441, thr) : -1;
  if (o < 0) throw new Error('no onset: ' + chip + ' at ' + t + ', clock ' + clock);
  return o - t;
}

// The measured f0 of the sustained vowel at a target f0 (0 = native), at clock 0.
export function pitchOf(eng, roms, chip, f0) {
  const t = LEAD_TIMES[0], a = at(t, SUSTAIN[0]);
  return f0acf(renderVoice(eng, roms, chip, vowelEvents(chip, f0, t), a + WINDOW + 64).x, a, a + WINDOW).f0;
}

// sc01 native pitch and the chip formula: f0 = cclock / period, with the period read from the chip.
export function sc01Native(eng, roms) {
  const t = LEAD_TIMES[0], a = at(t, SUSTAIN[0]), b = a + WINDOW;
  const h = eng.create('sc01');
  try {
    eng.loadRom(h, roms.sc01);
    eng.play(h, vowelEvents('sc01', 0, t));
    const x = new Float32Array(b + 64);
    x.set(eng.render(h, a), 0);
    const period = eng.get(h, Abi.GET.NATIVE_PERIOD);
    x.set(eng.render(h, b + 64 - a), a);
    return { f0: f0acf(x, a, b).f0, formulaHz: period > 0 ? 20000 / period : 0 };
  } finally {
    eng.destroy(h);
  }
}

export function measureAll(eng, roms) {
  const m = {
    schema: 1, engineVersion: Abi.ENGINE_VERSION, leadSamples: {}, leadSpreadSamples: {}, leadByClock: {}, lagSamples: {},
    gain: { f0: GAIN_F0.slice() }, durMs: {}, native: {}, vowel: { al2: AL2.AA, sc01: SC01.AH1, ti99: TI99_VOWEL.slice() }
  };
  for (const chip of CHIPS) {
    const leads = [];
    for (const f0 of LEAD_F0) for (const t of LEAD_TIMES) leads.push(leadAt(eng, roms, chip, vowelEvents(chip, f0, t), t));
    m.leadSamples[chip] = int(median(leads));
    m.leadSpreadSamples[chip] = Math.max(...leads) - Math.min(...leads);
    m.leadByClock[chip] = {};
    for (const clock of LEAD_CLOCKS) {
      m.leadByClock[chip][String(clock)] = int(median(LEAD_TIMES.map((t) => leadAt(eng, roms, chip, vowelEvents(chip, 110, t), t, clock))));
    }
  }
  const lags = [];
  for (const f0 of LEAD_F0) for (const t of LEAD_TIMES) lags.push(leadAt(eng, roms, 'sc01', lagEvents(f0, t), t));
  m.lagSamples.sc01 = int(median(lags));
  const T = LEAD_TIMES[0];
  for (const chip of CHIPS) {
    const level = (f0) => levelDb(renderVoice(eng, roms, chip, vowelEvents(chip, f0, T), at(T, SUSTAIN[1]) + 64).x, at(T, SUSTAIN[0]), at(T, SUSTAIN[1]));
    const ref = level(110);
    m.gain[chip] = GAIN_F0.map((f0) => round2(ref - level(f0)));
  }
  for (const chip of ['al2', 'sc01']) {
    const rate = Abi.nativeRate(chip, 0);
    m.durMs[chip] = [];
    for (let code = 0; code < 64; code++) {
      const r = renderVoice(eng, roms, chip, [{ time: 0, kind: EV.PHONE, code }], DUR_FRAMES);
      if (!r.idle) throw new Error(chip + ' allophone ' + code + ' still busy after ' + DUR_FRAMES + ' samples');
      m.durMs[chip].push(round2(r.busy / rate * 1000));
    }
  }
  const sc = sc01Native(eng, roms);
  m.native.al2Hz = round2(pitchOf(eng, roms, 'al2', 0));
  m.native.ti99Idx40Hz = round2(pitchOf(eng, roms, 'ti99', 0));
  m.native.sc01Formula = sc.formulaHz > 0 && Math.abs(sc.f0 / sc.formulaHz - 1) <= 0.01;
  return m;
}

// Plan 0 section 7.1 lead gate: spread <= 88 samples, and the lead at clock +-12 within 88 samples (2 ms) of
// round(lead * 2^(-clock/12)).
export function leadGate(m) {
  const lines = [];
  let ok = true;
  for (const chip of CHIPS) {
    const lead = m.leadSamples[chip], spread = m.leadSpreadSamples[chip];
    const parts = [chip + ': lead ' + lead + ' (' + (lead / RATE * 1000).toFixed(2) + ' ms), spread ' + spread];
    let good = spread <= SPREAD_LIMIT;
    for (const clock of LEAD_CLOCKS) {
      const want = Math.round(lead * Math.pow(2, -clock / 12));
      const got = m.leadByClock[chip][String(clock)];
      parts.push('clock ' + clock + ': ' + got + ' (want ' + want + ' +-' + SPREAD_LIMIT + ')');
      if (Math.abs(got - want) > SPREAD_LIMIT) good = false;
    }
    lines.push((good ? 'GO    ' : 'NO-GO ') + parts.join(', '));
    ok = ok && good;
  }
  return { ok, lines };
}

// JSON with the arrays of numbers on one line.
export function formatJson(obj) {
  return JSON.stringify(obj, null, 2).replace(/\[\n\s+([^\[\]{}]*?)\n\s+\]/g, (all, inner) => '[' + inner.split(/,\n\s+/).join(', ') + ']') + '\n';
}

async function main() {
  const args = process.argv.slice(2);
  for (const a of args) if (a !== '--write' && a !== '--check') throw new Error('unknown argument: ' + a);
  const m = measureAll(loadEngine(), loadRoms());
  console.log('lead (samples): ' + CHIPS.map((c) => c + ' ' + m.leadSamples[c]).join(', '));
  console.log('spread (samples): ' + CHIPS.map((c) => c + ' ' + m.leadSpreadSamples[c]).join(', '));
  console.log('sc01 lag (samples): ' + m.lagSamples.sc01);
  for (const c of CHIPS) console.log('gain ' + c + ' (dB): ' + m.gain[c].join(' '));
  console.log('native: al2 ' + m.native.al2Hz + ' Hz, ti99 index 40 ' + m.native.ti99Idx40Hz + ' Hz, sc01 formula ' + (m.native.sc01Formula ? 'ok' : 'FAILS'));
  const gate = leadGate(m);
  for (const line of gate.lines) console.log(line);
  console.log('lead gate: ' + (gate.ok ? 'GO' : 'NO-GO'));
  if (args.includes('--write')) {
    fs.writeFileSync(MEASUREMENTS, formatJson(m));
    console.log('wrote tools/speech-wasm/measurements.json');
  }
  if (args.includes('--check')) {
    const have = fs.existsSync(MEASUREMENTS) ? JSON.parse(fs.readFileSync(MEASUREMENTS, 'utf8')) : null;
    if (JSON.stringify(have) !== JSON.stringify(m)) {
      console.error('measurements.json is stale: run node tools/speech-wasm/measure.mjs --write');
      process.exit(1);
    }
    console.log('measurements.json is up to date');
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
}
```

`package.json` (shared file). Check it is clean first:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- package.json; $LASTEXITCODE
```
Expected: `0`. If `1`, stage only your hunk with `keep-hunk.mjs` and the marker `speech|Speech` (plan 0 section 5).

Old (line 17):
```
    "test:synth-studio": "node scripts/test-synth-studio-audio.mjs && node scripts/test-synth-studio-designer.mjs && node scripts/test-synth-studio-controls.mjs && node scripts/test-synth-studio-curves.mjs && node scripts/test-synth-studio-audio-clips.mjs && node scripts/test-synth-studio-rb338.mjs && node scripts/test-synth-studio-tracker.mjs && node scripts/test-synth-studio-sid.mjs",
```
New:
```
    "test:synth-studio": "node scripts/test-synth-studio-audio.mjs && node scripts/test-synth-studio-designer.mjs && node scripts/test-synth-studio-controls.mjs && node scripts/test-synth-studio-curves.mjs && node scripts/test-synth-studio-audio-clips.mjs && node scripts/test-synth-studio-rb338.mjs && node scripts/test-synth-studio-tracker.mjs && node scripts/test-synth-studio-sid.mjs && node scripts/test-synth-studio-speech.mjs",
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: `synth-studio-speech: all checks passed`, exit code 0, in under 30 s.

If an engine check fails (pitch, durations, cut, fricatives, determinism), the cause is in `tools/speech-wasm/src/`. Fix it there, rebuild with `node scripts/build-speech-vendor.mjs`, rerun `node C:\disposable\speech\al2-spike.mjs` (it must still print `AL2 spike: GO`), and commit the rebuilt `speech.wasm`, `manifest.json` and the source change with this task.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited (the `package.json` change is a script string), so no impact run is needed.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-abi.js tools/speech-wasm/measure.mjs scripts/test-synth-studio-speech.mjs package.json
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```
Expected: exactly those 4 paths (plus `tools/speech-wasm/src/…`, `ui/js/vendor/speech/speech.wasm` and `manifest.json` only if Step 4 needed an engine fix).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): add the speech ABI module and engine tests" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git rev-parse HEAD; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: a partial detect-changes report, the commit summary, then `0`.

---

### Task 3: Measurements and the lead gate (go/no-go)

**Files:**
- Create: `tools/speech-wasm/measurements.json` (written by `measure.mjs --write`)
- Modify: `scripts/test-synth-studio-speech.mjs` (new function `p1Measure` above `p1Engine`, one call in `p1Engine`)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert this function directly above `async function p1Engine() {`:

```js
function p1Measure(M) {
    const eng = M.loadEngine(), roms = M.loadRoms();
    const want = JSON.parse(readText('tools/speech-wasm/measurements.json'));
    assert.equal(want.schema, 1);
    assert.equal(want.engineVersion, M.Abi.ENGINE_VERSION, 'measurements.json is for another engine version');
    assert.deepEqual(M.measureAll(eng, roms), want, 'measurements.json is stale: run node tools/speech-wasm/measure.mjs --write');
    const gate = M.leadGate(want);
    assert.ok(gate.ok, 'lead gate:\n' + gate.lines.join('\n'));

    // D4 at a fresh event time and f0: the onset lands within 5 ms of event time + lead on every chip
    for (const chip of M.CHIPS) {
        const t = 10007;
        const lead = M.leadAt(eng, roms, chip, M.vowelEvents(chip, 220, t), t);
        assert.ok(Math.abs(lead - want.leadSamples[chip]) <= 220, chip + ' at 220 Hz: onset ' + lead + ' samples after the event, lead ' + want.leadSamples[chip]);
    }

    // probe numbers with stated tolerances
    assert.ok(Math.abs(want.native.al2Hz / 108.70 - 1) <= 0.005, 'al2 native ' + want.native.al2Hz);
    assert.ok(Math.abs(want.native.ti99Idx40Hz / 98.77 - 1) <= 0.005, 'ti99 native ' + want.native.ti99Idx40Hz);
    assert.equal(want.native.sc01Formula, true, 'sc01 native pitch follows the chip formula');
    // (amended 2026-12-15) probe start latency at native pitch (first sample above 1e-3): al2 -0.5..4.9 ms, ti99 25.4..50.4 ms.
    // The -20 dB onset comes later than the first sample, so the window is -2 ms .. +40 ms. sc01 is not in this loop: the
    // probe measured event times 0..4000 without the P5 reset and with unsettled formants, so its 61.8..71.7 ms does not
    // apply to this engine; the lead gate and the early-start checks cover sc01.
    for (const [chip, lo, hi] of [['al2', -0.5, 4.9], ['ti99', 25.4, 50.4]]) {
        const ms = want.leadSamples[chip] / M.RATE * 1000;
        assert.ok(ms >= lo - 2 && ms <= hi + 40, chip + ' lead ' + ms.toFixed(2) + ' ms is outside ' + (lo - 2) + '..' + (hi + 40) + ' ms');
    }
    // gain tables: 113 Hz is next to the 110 Hz reference, low f0 is quieter (positive gain), high f0 louder
    for (const chip of M.CHIPS) {
        const g = want.gain[chip];
        assert.equal(g.length, 11, chip + ' gain table size');
        assert.ok(Math.abs(g[3]) <= 1.0, chip + ' gain at 113 Hz: ' + g[3]);
        assert.ok(g[0] > 0 && g[10] < 0, chip + ' gain table slopes the wrong way: ' + g.join(' '));
    }
    // (amended 2026-12-15) probe levels against native pitch: al2 +6.7 dB at 1 kHz (+-4 dB); ti99 +12.7 dB, measured at 650 Hz
    // by the probe, checked at index 8 (640 Hz) (+-2 dB)
    assert.ok(Math.abs(-want.gain.al2[10] - 6.7) <= 4, 'al2 level at 1 kHz ' + -want.gain.al2[10] + ' dB');
    assert.ok(Math.abs(-want.gain.ti99[8] - 12.7) <= 2, 'ti99 level at 640 Hz ' + -want.gain.ti99[8] + ' dB');
    // durations: probe "hello" = 4999 native samples on al2 (499.9 ms), 25310 on sc01 (632.75 ms)
    const d = want.durMs;
    assert.equal(d.al2.length, 64);
    assert.equal(d.sc01.length, 64);
    const al2Hello = [M.AL2.HH1, M.AL2.EH, M.AL2.LL, M.AL2.OW, M.AL2.PA4].reduce((s, c) => s + d.al2[c], 0);
    assert.ok(Math.abs(al2Hello - 499.9) <= 2, 'al2 hello from durMs: ' + al2Hello.toFixed(2) + ' ms');
    const scHello = [M.SC01.H, M.SC01.EH1, M.SC01.L, M.SC01.O, M.SC01.U1, M.SC01.PA0].reduce((s, c) => s + d.sc01[c], 0);
    assert.ok(Math.abs(scHello - 632.75) <= 0.5, 'sc01 hello from durMs: ' + scHello.toFixed(2) + ' ms');
    assert.ok(want.lagSamples.sc01 > 0, 'sc01 lag ' + want.lagSamples.sc01);
}
```

Then in `p1Engine`, old:
```js
    p1Determinism(M);
}
```
New:
```js
    p1Determinism(M);
    p1Measure(M);
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: exit code 1 with `Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\tools\speech-wasm\measurements.json'`.

- [ ] **Step 3: Implement**

Measure and write the file:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node tools/speech-wasm/measure.mjs --write
```

Expected (numbers vary; the decisive line is the gate):
```
lead (samples): ti99 <n>, sc01 <n>, al2 <n>
spread (samples): ti99 <n>, sc01 <n>, al2 <n>
sc01 lag (samples): <n>
gain ti99 (dB): <11 numbers>
gain sc01 (dB): <11 numbers>
gain al2 (dB): <11 numbers>
native: al2 108.7x Hz, ti99 index 40 98.7x Hz, sc01 formula ok
GO    ti99: lead <n> (<ms> ms), spread <n>, clock -12: <n> (want <n> +-88), clock 12: <n> (want <n> +-88)
GO    sc01: …
GO    al2: …
lead gate: GO
wrote tools/speech-wasm/measurements.json
```

**Go/no-go (plan 0 section 7.1, lead constancy).** If any chip line starts with `NO-GO` or the gate line is `lead gate: NO-GO`: stop. Do not commit. Delete `tools/speech-wasm/measurements.json` and report the full output to the controller. The controller decides whether D4 is relaxed for that chip.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```
Expected: `synth-studio-speech: all checks passed`, in under 50 s.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node tools/speech-wasm/measure.mjs --check
```
Expected: the measurement lines, `lead gate: GO`, then `measurements.json is up to date`.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited (`p1Engine` is new in this plan), so no impact run is needed.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- tools/speech-wasm/measurements.json scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```
Expected: exactly those 2 paths.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "test(speech): measure leads, lag, gains and durations" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git rev-parse HEAD; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: a partial detect-changes report, the commit summary, then `0`.

---

### Task 4: Render Worker

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-worker.js`
- Modify: `scripts/test-synth-studio-speech.mjs` (new functions `p1WorkerScope` and `p1Worker` above `p1Engine`, one call in `p1Engine`)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p1Engine() {`:

```js
// The Worker file in a fake classic-Worker scope; importScripts installs the ABI.
function p1WorkerScope(A) {
    const posted = [];
    const self = {
        postMessage: (m, transfer) => posted.push({ m, transfer }),
        importScripts: () => { self.SynthStudioSpeechAbi = A; },
        close: () => { self.closed = true; }
    };
    new Function('self', readText('ui/js/desktop/apps/synth-studio-speech-worker.js'))(self);
    const send = (m) => { posted.length = 0; self.onmessage({ data: m }); return posted.map((p) => p.m); };
    return { self, send, posted };
}

function p1Worker(M) {
    const A = M.Abi, E = A.EV, roms = M.loadRoms();
    const wasm = fs.readFileSync(path.join(VENDOR, 'speech.wasm'));
    const { self, send, posted } = p1WorkerScope(A);
    const W = self.SynthStudioSpeechWorker;
    assert.equal(W.RATE, 44100);

    // protocol
    assert.equal(send({ type: 'render', id: 1, chip: 'al2' })[0].code, 20, 'render before init');
    assert.deepEqual(send({ type: 'init', abiUrl: '/js/desktop/apps/synth-studio-speech-abi.js' })[0], { type: 'ready' });
    assert.equal(send({ type: 'tables', id: 2 })[0].code, 20, 'tables before engine');
    const broken = send({ type: 'engine', bytes: new Uint8Array([0, 97, 115, 109]), roms: {} })[0];
    assert.equal(broken.type, 'failed');
    assert.equal(broken.code, 10, 'a broken wasm');
    const ready = send({ type: 'engine', bytes: wasm, roms: { sc01: null, al2: new Uint8Array(roms.al2) } })[0];
    assert.deepEqual(ready, { type: 'engineReady', chips: { ti99: true, sc01: false, al2: true } });

    const hello = (f0) => A.packEvents([{ time: 0, kind: E.F0, value: f0 }, ...[27, 7, 45, 53, 3].map((code) => ({ time: 0, kind: E.PHONE, code }))]).buffer;
    const req = { type: 'render', id: 3, chip: 'al2', clock: 0, voices: [hello(220)], frames: 22050, trim: 441, limit: true };
    const r = send(req)[0];
    assert.equal(r.type, 'rendered');
    assert.equal(r.id, 3);
    assert.equal(r.frames, 22050);
    assert.ok(r.pcm instanceof ArrayBuffer && r.pcm.byteLength === 22050 * 4, 'pcm is a Float32 ArrayBuffer');
    assert.equal(posted[0].transfer[0], r.pcm, 'pcm is transferred');
    assert.ok(r.peak > 0.01 && r.peak <= 0.8912509, 'peak ' + r.peak);
    assert.equal(pcmHash(new Float32Array(send({ ...req, id: 4 })[0].pcm)), pcmHash(new Float32Array(r.pcm)), 'two renders are identical');

    // limits and failures
    const code = (m) => { const f = send(m)[0]; return [f.code, f.engineCode]; };
    assert.deepEqual(code({ ...req, id: 5, voices: [1, 2, 3, 4, 5].map(() => hello(110)) }), [31, A.ERR.RANGE], 'five voices');
    assert.deepEqual(code({ ...req, id: 6, frames: 0 }), [31, A.ERR.RANGE], 'zero frames');
    assert.deepEqual(code({ ...req, id: 7, trim: 44101 }), [31, A.ERR.RANGE], 'trim over one second');
    assert.deepEqual(code({ ...req, id: 8, chip: 'sc01' }), [31, A.ERR.STATE], 'a chip without its ROM');
    assert.deepEqual(code({ ...req, id: 9, clock: 13 }), [31, A.ERR.RANGE], 'clock 13');

    // renderRequest: trim and mix equal direct renders; no limiter when limit is false
    const eng = M.loadEngine();
    const mixed = W.renderRequest(eng, { sc01: null, al2: new Uint8Array(roms.al2) },
        { chip: 'al2', clock: 0, voices: [hello(220), hello(330)], frames: 22050, trim: 441, limit: false });
    const a = M.renderVoice(eng, roms, 'al2', new Uint8Array(hello(220)), 22491).x.subarray(441);
    const b = M.renderVoice(eng, roms, 'al2', new Uint8Array(hello(330)), 22491).x.subarray(441);
    assert.equal(mixed.pcm.length, 22050);
    let peak = 0;
    for (let i = 0; i < 22050; i++) {
        assert.equal(mixed.pcm[i], Math.fround(a[i] + b[i]), 'mix at ' + i);
        peak = Math.max(peak, Math.abs(mixed.pcm[i]));
    }
    assert.equal(mixed.peak, peak, 'peak of the mix');

    // P24 limiter: identity up to 0.75, tanh knee to the -1 dBFS ceiling
    const x = new Float32Array([0, 0.5, 0.75, 0.8, -1, 2, -3]);
    W.limit(x);
    const w = 0.8912509 - 0.75;
    const knee = (v) => Math.sign(v) * (0.75 + w * Math.tanh((Math.abs(v) - 0.75) / w));
    [0, 0.5, 0.75, knee(0.8), knee(-1), knee(2), knee(-3)].forEach((v, i) => assert.ok(Math.abs(x[i] - v) < 1e-6, 'limit[' + i + '] ' + x[i] + ' vs ' + v));
    for (const v of x) assert.ok(Math.abs(v) < 0.8912509 + 1e-7, 'limit stays under -1 dBFS');

    // tables as plain arrays
    const t = send({ type: 'tables', id: 10 })[0];
    assert.equal(t.type, 'tables');
    assert.equal(t.id, 10);
    assert.ok(Array.isArray(t.tables.k), 'plain arrays');
    assert.deepEqual([t.tables.energy.length, t.tables.pitch.length, t.tables.kbits.length, t.tables.k.length], [16, 64, 10, 320]);
    assert.equal(t.tables.pitch[40], 81);

    send({ type: 'close' });
    assert.equal(self.closed, true, 'close');
}
```

Then in `p1Engine`, old:
```js
    p1Measure(M);
}
```
New:
```js
    p1Measure(M);
    p1Worker(M);
}
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: exit code 1 with `Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\ui\js\desktop\apps\synth-studio-speech-worker.js'`.

- [ ] **Step 3: Implement**

`ui/js/desktop/apps/synth-studio-speech-worker.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech: classic render Worker (plan 0 contract 4c). One engine instance from the cached Module;
// every request uses fresh handles and destroys them, so renders are byte-identical.
//   main -> worker: init{abiUrl} engine{module|bytes, roms{sc01, al2}} render{id, chip, clock, voices, frames, trim, limit}
//                   tables{id} close
//   worker -> main: ready{} engineReady{chips} rendered{id, pcm, frames, peak} tables{id, tables}
//                   failed{id, code, engineCode, message?}
// Codes: 10 engine or ABI load, 20 not ready, 21 trap or unexpected error, 30 ROM load failed, 31 rs_* error.
(function (self) {
    'use strict';

    const RATE = 44100;
    const MAX_VOICES = 4;
    const MAX_RENDER_FRAMES = 180 * RATE;
    const MAX_TRIM = RATE;
    const KNEE = 0.75;
    const CEILING = 0.8912509;          // -1 dBFS (P24)
    let Abi = null;
    let module = null;                  // cached WebAssembly.Module
    let engine = null;                  // live instance; dropped after a trap or an unexpected error
    let roms = { sc01: null, al2: null };
    let chips = null;

    class Failure {
        constructor(code, engineCode, message) {
            this.code = code;
            this.engineCode = engineCode || 0;
            this.message = message;
        }
    }

    const post = (msg, transfer) => self.postMessage(msg, transfer || []);
    const u8 = (data) => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data)
        : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(0));
    const isRs = (err) => !!(Abi && err instanceof Abi.RsError);

    // P24: y = x up to 0.75; above, sign(x) * (0.75 + w * tanh((|x| - 0.75) / w)) with w = ceiling - 0.75. In place.
    function limit(samples) {
        const w = CEILING - KNEE;
        for (let i = 0; i < samples.length; i++) {
            const v = samples[i], a = Math.abs(v);
            if (a > KNEE) samples[i] = Math.sign(v) * (KNEE + w * Math.tanh((a - KNEE) / w));
        }
        return samples;
    }

    // Sum of equal-length Float32Arrays; the score has already put 1/sqrt(n) into the GAIN events.
    function mixVoices(list) {
        const out = new Float32Array(list.length ? list[0].length : 0);
        for (const pcm of list) for (let i = 0; i < out.length; i++) out[i] += pcm[i];
        return out;
    }

    // Pure: also used by the Node tests. romSet = { sc01: bytes|null, al2: bytes|null }.
    function renderRequest(eng, romSet, req) {
        const chip = String(req.chip || '');
        const voices = Array.isArray(req.voices) ? req.voices : [];
        const frames = Number(req.frames), trim = req.trim === undefined ? 0 : Number(req.trim), clock = req.clock === undefined ? 0 : Number(req.clock);
        if (!Object.prototype.hasOwnProperty.call(Abi.CHIP, chip)) throw new Failure(31, Abi.ERR.RANGE, 'unknown chip');
        if (voices.length < 1 || voices.length > MAX_VOICES || !Number.isInteger(frames) || frames < 1 || frames > MAX_RENDER_FRAMES
            || !Number.isInteger(trim) || trim < 0 || trim > MAX_TRIM || !Number.isInteger(clock)) throw new Failure(31, Abi.ERR.RANGE, 'request out of range');
        const rom = chip === 'ti99' ? null : (romSet && romSet[chip]) || null;
        if (chip !== 'ti99' && !rom) throw new Failure(31, Abi.ERR.STATE, 'chip not ready');
        const pcms = [];
        for (const bytes of voices) {
            const h = eng.create(chip);
            try {
                if (rom) {
                    try {
                        eng.loadRom(h, rom);
                    } catch (err) {
                        if (isRs(err) && err.code !== Abi.ERR.TRAP) throw new Failure(30, err.code);
                        throw err;
                    }
                }
                eng.setClock(h, clock);
                eng.play(h, u8(bytes));
                pcms.push(eng.render(h, trim + frames).subarray(trim));
            } finally {
                if (!eng.dead) { try { eng.destroy(h); } catch (_err) { /* the handle goes with the instance */ } }
            }
        }
        const pcm = mixVoices(pcms);
        if (req.limit) limit(pcm);
        let peak = 0;
        for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; }
        return { pcm, peak };
    }

    function tablesRequest(eng) {
        const t = eng.tables();
        return { energy: Array.from(t.energy), pitch: Array.from(t.pitch), kbits: Array.from(t.kbits), k: Array.from(t.k) };
    }

    function live() {
        if (!module || !chips) throw new Failure(20, 0);
        if (!engine || engine.dead) engine = Abi.instantiateSync(module);
        return engine;
    }

    const handlers = {
        init(d) {
            try {
                self.importScripts(String(d.abiUrl || ''));
                Abi = self.SynthStudioSpeechAbi || null;
                if (!Abi) throw new Error('SynthStudioSpeechAbi missing');
                post({ type: 'ready' });
            } catch (_err) {
                Abi = null;
                post({ type: 'failed', id: null, code: 10, engineCode: 0 });
            }
        },
        engine(d) {
            try {
                const mod = d.module || new WebAssembly.Module(u8(d.bytes));
                const eng = Abi.instantiateSync(mod);
                const nextRoms = { sc01: null, al2: null };
                const ready = { ti99: true, sc01: false, al2: false };
                for (const chip of ['sc01', 'al2']) {
                    const raw = d.roms && d.roms[chip];
                    if (!raw) continue;
                    const bytes = u8(raw).slice();
                    let h = 0;
                    try {
                        h = eng.create(chip);
                        eng.loadRom(h, bytes);
                        nextRoms[chip] = bytes;
                        ready[chip] = true;
                    } catch (err) {
                        if (!isRs(err) || eng.dead) throw err;
                    } finally {
                        if (h && !eng.dead) eng.destroy(h);
                    }
                }
                module = mod;
                engine = eng;
                roms = nextRoms;
                chips = ready;
                post({ type: 'engineReady', chips: ready });
            } catch (err) {
                module = null;
                engine = null;
                chips = null;
                post({ type: 'failed', id: null, code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0 });
            }
        },
        render(d) {
            const r = renderRequest(live(), roms, d);
            const buf = r.pcm.buffer;
            post({ type: 'rendered', id: d.id, pcm: buf, frames: r.pcm.length, peak: r.peak }, [buf]);
        },
        tables(d) {
            post({ type: 'tables', id: d.id, tables: tablesRequest(live()) });
        },
        close() { self.close(); }
    };

    function fail(d, err) {
        const id = d && d.id !== undefined ? d.id : null;
        if (err instanceof Failure) {
            const msg = { type: 'failed', id, code: err.code, engineCode: err.engineCode };
            if (err.message) msg.message = err.message;
            post(msg);
        } else if (isRs(err) && err.code !== Abi.ERR.TRAP) {
            post({ type: 'failed', id, code: 31, engineCode: err.code });
        } else {
            engine = null;     // re-instantiated from the cached Module on the next request
            post({ type: 'failed', id, code: 21, engineCode: isRs(err) ? err.code : 0, message: String((err && err.message) || err) });
        }
    }

    self.SynthStudioSpeechWorker = { RATE, handlers, renderRequest, tablesRequest, mixVoices, limit };
    self.onmessage = (e) => {
        const d = e && e.data;
        if (!d || typeof d.type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, d.type)) return;
        if (d.type !== 'init' && d.type !== 'close' && !Abi) { fail(d, new Failure(20, 0)); return; }
        try { handlers[d.type](d); } catch (err) { fail(d, err); }
    };
})(self);
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: `synth-studio-speech: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited, so no impact run is needed.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/desktop/apps/synth-studio-speech-worker.js scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```
Expected: exactly those 2 paths.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): add the speech render worker" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git rev-parse HEAD; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: a partial detect-changes report, the commit summary, then `0`.

---

### Task 5: Goldens and final verification

**Files:**
- Create: `tools/speech-wasm/goldens.json` (written by `--pin-goldens`)
- Modify: `scripts/test-synth-studio-speech.mjs` (golden fixtures and functions above `p1Engine`, one call in `p1Engine`, `--pin-goldens` in `main`)
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p1Engine() {`:

```js
// D7 golden renders. The event lists are the fixtures; goldens.json holds the SHA-256 of the Float32 LE output.
function p1GoldenFixtures(A) {
    const E = A.EV;
    const seq = (time, codes, firstKind, restKind) => codes.map((code, i) => ({ time, kind: i ? restKind : firstKind, code }));
    const frames = (time, n) => Array.from({ length: n }, () => ({ time, kind: E.FRAME, p: [10, 0, 40, 16, 16, 8, 8, 8, 8, 8, 4, 4, 4] }));
    const HELLO_AL2 = [27, 7, 45, 53, 3];
    const HELLO_SC01 = [27, 2, 24, 38, 55, 3];
    return [
        { id: 'al2-hello', chip: 'al2', clock: 0, frames: 26460, events: seq(0, HELLO_AL2, E.PHONE, E.PHONE) },
        { id: 'al2-hello-f220-gain', chip: 'al2', clock: 0, frames: 30870,
            events: [{ time: 0, kind: E.F0, value: 220 }, ...seq(2205, HELLO_AL2, E.PHONE, E.PHONE), { time: 13230, kind: E.GAIN, value: 0.5 }] },
        { id: 'al2-cut-clock-5', chip: 'al2', clock: -5, frames: 22050,
            events: [{ time: 0, kind: E.F0, value: 110 }, ...seq(0, new Array(16).fill(24), E.PHONE, E.PHONE), { time: 13230, kind: E.PHONE, code: 0, p: [A.PHONE_CUT] }] },
        { id: 'sc01-hello', chip: 'sc01', clock: 0, frames: 52920,
            events: [...seq(0, HELLO_SC01, E.PHONE, E.PHONE_WAIT), { time: 0, kind: E.STOP }] },
        { id: 'sc01-hello-f220-inflection', chip: 'sc01', clock: 0, frames: 52920,
            events: [{ time: 0, kind: E.INFLECTION, code: 2 }, { time: 0, kind: E.F0, value: 220 }, ...seq(0, HELLO_SC01, E.PHONE, E.PHONE_WAIT), { time: 0, kind: E.STOP }] },
        { id: 'sc01-two-utterances-clock7', chip: 'sc01', clock: 7, frames: 52920,
            events: [{ time: 0, kind: E.F0, value: 150 }, ...seq(0, [21, 21], E.PHONE, E.PHONE_WAIT), { time: 0, kind: E.STOP },
                ...seq(30870, [21, 3], E.PHONE, E.PHONE_WAIT), { time: 30870, kind: E.STOP }] },
        { id: 'ti99-vowel', chip: 'ti99', clock: 0, frames: 44100, events: [...frames(0, 40), { time: 0, kind: E.STOP }] },
        { id: 'ti99-vowel-f220-clock-12', chip: 'ti99', clock: -12, frames: 44100,
            events: [{ time: 0, kind: E.F0, value: 220 }, ...frames(0, 20), { time: 0, kind: E.STOP }] },
        { id: 'ti99-two-utterances', chip: 'ti99', clock: 0, frames: 44100,
            events: [{ time: 0, kind: E.F0, value: 130 }, ...frames(0, 40), { time: 0, kind: E.STOP }, ...frames(11025, 10), { time: 11025, kind: E.STOP }] }
    ];
}

function p1GoldenRenders(M) {
    const eng = M.loadEngine(), roms = M.loadRoms();
    return p1GoldenFixtures(M.Abi).map((g) => ({
        id: g.id, chip: g.chip, clock: g.clock, frames: g.frames,
        sha256: pcmHash(M.renderVoice(eng, roms, g.chip, g.events, g.frames, g.clock).x)
    }));
}

async function p1PinGoldens() {
    const M = await p1Load();
    const doc = { schema: 1, engineVersion: M.Abi.ENGINE_VERSION, renders: p1GoldenRenders(M) };
    fs.writeFileSync(path.join(ROOT, 'tools', 'speech-wasm', 'goldens.json'), JSON.stringify(doc, null, 2) + '\n');
    console.log('synth-studio-speech: pinned ' + doc.renders.length + ' goldens');
}

function p1Goldens(M) {
    const want = JSON.parse(readText('tools/speech-wasm/goldens.json'));
    assert.equal(want.schema, 1);
    assert.equal(want.engineVersion, M.Abi.ENGINE_VERSION, 'goldens.json is for another engine version');
    assert.deepEqual(p1GoldenRenders(M), want.renders, 'golden renders differ: an output change needs an RS_ENGINE_VERSION bump, --pin-goldens and measure.mjs --write');
}
```

In `p1Engine`, old:
```js
    p1Worker(M);
}
```
New:
```js
    p1Worker(M);
    p1Goldens(M);
}
```

In `main`, old:
```js
async function main() {
    await p1Engine();
```
New:
```js
async function main() {
    if (process.argv.includes('--pin-goldens')) { await p1PinGoldens(); return; }
    await p1Engine();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: exit code 1 with `Error: ENOENT: no such file or directory, open 'C:\Users\Andi\Documents\repo\AuraGo\tools\speech-wasm\goldens.json'`.

- [ ] **Step 3: Implement**

Pin the goldens from this build:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs --pin-goldens
```

Expected: `synth-studio-speech: pinned 9 goldens`. The file has `"schema": 1`, `"engineVersion": 1` and nine entries with distinct `sha256` values.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```
Expected: `synth-studio-speech: all checks passed`, in under 60 s.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio
```
Expected: every Synth Studio suite passes, and the run ends with `synth-studio-speech: all checks passed`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-vendor.mjs --check
```
Expected: `speech vendor check ok: speech.wasm <n> bytes, sha256 <12 hex>, source tree <12 hex>`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-vendor.mjs --verify
```
Expected: `speech vendor verify ok: speech.wasm and manifest.json byte-identical` (needs emsdk 7.0.1; about a minute).

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-content.mjs --check
```
Expected: `speech content check ok: roms`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1 -v
```
Expected: `--- PASS: TestShippedWebAssetsLoadNothingExternal` and `ok`. Count one PASS line.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited (`main` and `p1Engine` are new in this plan), so no impact run is needed.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- tools/speech-wasm/goldens.json scripts/test-synth-studio-speech.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
```
Expected: exactly those 2 paths.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "test(speech): pin the engine goldens" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $sha = git rev-parse HEAD; git merge-base --is-ancestor $sha HEAD; $LASTEXITCODE
```
Expected: a partial detect-changes report, the commit summary, then `0`.

After this commit the controller dispatches the one combined reader-agent review of Tasks 1 to 5 (plan 0 section 5).

---

## Self-review

**Spec and plan 0 coverage (plan 1 slice, plan 0 section 2 row 1):**
- Task 1 AL2 spike, section 7.1 criteria 1–6 → Task 1 (Steps 1, 4).
- Lead-constancy gate (section 7.1, later gate) → Task 3 (Step 3, `leadGate`, `p1Measure`).
- `tools/speech-wasm/` sources, shim, ABI, resampler, `PROVENANCE.md`, `emsdk-version.txt` → Task 1 (3.2–3.9).
- Contract 4a (header verbatim, behaviour rules, build flags, imports, exports, size) → Task 1 (3.6, 3.7, 3.10); tested in Task 2 (`p1Abi`, `p1Vendor`).
- D2 (sc01 accumulator, shadow counter for commit and noise gate) → Task 1 (V1–V4, votrax.h); tested by `p1Pitch` (A3, D5 range) and `p1Fricatives` (S, SH, F at 400 Hz).
- D3 (al2 fractional impulse, deferred coefficients, shadow rpt; ti99 fractional pitch and chirp) → Task 1 (S1, T1, T2, headers); tested by `p1Pitch` and `p1Durations`.
- P5 utterance resets (al2, sc01, ti99) → Task 1 (S2, V2, tms5220.h, `host_poll`); covered by the lead gate and goldens (`sc01-two-utterances-clock7`, `ti99-two-utterances`).
- P6 al2 cut → Task 1 (`apply_event`); tested by `p1Cut`.
- P7, P8 (no OPTION event, no `rs_render_native`; `RS_GET_NATIVE_PERIOD` kept) → Task 1 (3.6–3.8 leftover scan).
- D8 (2/64 MiB memory, 256 KiB stack) → Task 1 (`LINK` flags).
- Vendor build, `--check`, `--verify`, manifest (4m) → Task 1 (3.10, Step 4); Task 5 (Step 4).
- P9 ROM half of the content script, `sources.json`, ROMs, `roms/NOTICE.txt`, D1 conversion → Task 1 (3.12, 3.13).
- P26 notice files, `NOTICE.txt` heading and sections 1–2 → Task 1 (3.12).
- `THIRD_PARTY_NOTICES` engine and ROM sections → Task 1 (3.15).
- `.gitattributes`, `.gitignore` → Task 1 (3.11); `package.json` → Task 2.
- Contract 4b ABI module → Task 2; contract 4c Worker and P24 limiter → Task 4.
- D4, D6, P27, P29 measurements (`measurements.json`: leads at clock −12/0/+12, sc01 lag, gain tables 40–1000 Hz half-octave, durations, native pitch, vowels) → Task 3.
- D7 goldens → Task 5.
- Plan 0 section 5 `p1Engine` list: determinism (Task 2), goldens (Task 5), native pitch (Tasks 2, 3), A3 ±3% (Task 2), al2 hello 4999 with and without override (Task 2), lead spread ≤ 88 (Task 3), sc01 fricatives above 312 Hz (Task 2), ROM sizes and SHA-1 (Task 2), ABI errors ARG/STATE/RANGE (Task 2), Worker `renderRequest` and limiter (Task 4).
- Spec section 3 (the three engines and the ABI) → Tasks 1–4; spec 11.1 (vendor files and notices) → Tasks 1, 5; spec 16 slice for this plan → Tasks 1–5.

**Placeholder scan:** done. Every code step shows complete code. The four adapted MAME files over 400 lines are copied by the named copy step (3.2) and their edits are shown in full; the headers and shim files under 400 lines are shown in full. No "TBD", "TODO" or "similar to Task N".

**Name consistency:** checked against plan 0. `SynthStudioSpeechAbi` exports, `ERR`, `EV`, `GET`, `CHIP`, `PHONE_CUT`, `RsError`; Worker message types `init`, `engine`, `engineReady`, `render`, `rendered`, `tables`, `close`, `failed` and codes 10/20/21/30/31; `self.SynthStudioSpeechWorker = { RATE, handlers, renderRequest, tablesRequest, mixVoices, limit }`; manifest, `sources.json`, `measurements.json`, `goldens.json` keys; `USER_AGENT = 'AuraGo-build-speech-content'`; env `EMSDK`, `EMSDK_PYTHON`, `AURAGO_SPEECH_WASM_CACHE`, `AURAGO_SPEECH_CACHE`; section `p1Engine`; final line `synth-studio-speech: all checks passed`.

## Notes for the controller

**Deviations from plan 0, with reasons:**
1. **`em++.py` instead of `emcc.py`.** Plan 0 says the build runs `emcc.py` like the SID script. The SID script adds `-sDEFAULT_TO_CXX=1` for C++ engines, which is not in the 4a link flags. `em++.py` is emcc's C++ driver (the probe used it) and links libc++ for `std::vector`/`std::deque` without changing the 4a flag list. The version check and `EM_CONFIG` handling are the same.
2. **SHA-256 of the probe files is now stated.** The copy step (Task 1, 3.2) holds `PROBE_SHA256` (12 probe files, LF content) and fails if one differs. It also verifies the seven MAME originals, checks an anchor line in each copied file, prints the SHA-256 of each copy (these four equal the probe table values: they are the pre-edit copies) and records all hashes in `PROVENANCE.md`. The maker reports the four copy values.
3a. **Onset window is centred** (like plan 3's `onsetOf`): sample i is the centre of x[i-44 .. i+43], so plan 1's lead and plan 3's D4 test use one onset definition. Samples before `from` are real samples, not zero. The measured leads in `measurements.json` come from this rule.
3. **The three MAME headers are written from the plan text, not copied.** They are under 400 lines, so the plan shows their final content in full (as plan 0 section 5 requires). `PROVENANCE.md` marks them "plan 1 text, from probe adapted/…".
4. **sc01 `utterance_reset()` also zeroes `m_update_counter` and `m_sample_count`.** Plan 0 names the accumulator, the shadow counter and the pitch counter. The free-running 625/208 Hz update ticks and the chip-update parity also shift the first voice-amplitude commit, up to one native period. Resetting them makes the onset depend only on the event time.
5. **sc01 `RS_EV_PHONE` drops phones still waiting** (like the al2 cut drops its queue). 4a says the phone is "written at time"; a waiting `PHONE_WAIT` queue in front of it would delay it. The al2 cut also drops the queue.
6. **ti99: an utterance whose start has come replaces one that is still speaking** (core reset, then Speak External). The probe waited until the chip was idle, which delays the onset. This keeps D4 for legato notes.
7. **sp0256 `ov_carry` is cleared** when the frame turns unvoiced or silent and when the override is switched off. Without it, a stale half impulse could be injected much later. This is a fix over the probe; it changes output only at those transitions.
8. **The ti99 chirp read "at the fractional position scaled to the period"** is implemented as the probe's measured option: linear interpolation between adjacent chirp entries by the fraction of the sample since the period began.
9. **`tms5110r.hxx` line 3** loses the probe suffix "(unchanged apart from this line)", so `--check` can require the exact provenance line of plan 0.
10. **`sources.json` layout** is `JSON.stringify(…, null, 2)` (what `--pin` writes) instead of plan 0's hand layout. The values are identical.
11. **`roms/NOTICE.txt` is written by `build-speech-content.mjs`** from a constant holding plan 0's exact text; `--check` compares it.
12. **Manifest flags record the source folder as `<src>`**, so the manifest does not depend on the checkout path.
13. **`RS_ENGINE_VERSION` stays 1** through plan 1. The goldens and measurements are pinned once, from the final build. Later output changes follow plan 0's bump rule.
14. **Test tolerances for probe numbers** (stated in `p1Measure`): native f0 ±0.5%; al2 "hello" from `durMs` 499.9 ms ±2 ms; sc01 "hello" 632.75 ms ±0.5 ms; lead within the probe start-latency range −2 ms … +40 ms for al2 and ti99 (the −20 dB onset rule comes later than the probe's first-sample rule; sc01 is not in this check, amended 2026-12-15); level al2 +6.7 dB at 1 kHz ±4 dB and ti99 +12.7 dB at 640 Hz ±2 dB (the probe measured 650 Hz; amended 2026-12-15); gain slope signs. If one of these fails while the engine is otherwise correct, the tolerance is the likely culprit; the controller decides.
15. **Task 3 as executed (amended 2026-12-15).** Commits b5986aac3 and 5c2c44f71. The sc01 reset now also settles the interpolated formants on the STOP phone's targets, and the glottal pulse starts at the first voiced filter commit (`filters_commit`). The commit cadence depends on F1, so a first phone within about 50 ms of the start came about 500 samples late before this fix. `LEAD_CLOCKS` covers all 25 steps (−12..12), and the sc01 lead is the midpoint over 47 semitones. The code blocks of Task 3 above show the plan before execution; where they differ, the committed `measure.mjs`, `votrax.cpp` and `p1Measure` are the reference. The same holds for the ROM notices in the Task 1 code blocks: their claim of a general Microchip permission is wrong. The permission of 2007 was given to Joe Zbiciak only; the committed `roms/NOTICE.txt` is the reference (corrected 2026-12-15).

**Contracts added (new in plan 1):**
- `tools/speech-wasm/measure.mjs` and its exports (`Abi`, `loadEngine`, `loadRoms`, `renderVoice`, `vowelEvents`, `lagEvents`, `rms`, `levelDb`, `median`, `f0acf`, `onset`, `leadAt`, `pitchOf`, `sc01Native`, `measureAll`, `leadGate`, `formatJson`, constants). Plan 3 can reuse `onset`, `leadAt` and `vowelEvents` for its D4 test.
- `measurements.json` key `leadByClock: { ti99: { "-12": n, "12": n }, sc01: …, al2: … }` (all 25 clock steps from −12 to 12, amended 2026-12-15).
- `utterance_reset()` on `sp0256_device`, `votrax_sc01_device` and `tms5220_device`.
- Worker helper signatures: `mixVoices(list)` (equal-length Float32Arrays), `tablesRequest(engine)`.
- `build-speech-content.mjs` exports `GROUPS` (`{ roms: { build, check, pin } }`) plus `download`, `fetchVerified`, `writeAtomic`, `cachePath`, `readSources`, `writeSources`, `sha1`, `sha256`, `fail`. Plan 2 adds its groups to `GROUPS` and its notice checks.
- Scratch: `C:\disposable\speech\copy-adapted.mjs`, `C:\disposable\speech\al2-spike.mjs` (the folder is created in Task 1, Step 1).
- `onset(x, from, thr)` uses the centred 2 ms window, the same as plan 3's `onsetOf`.

**Facts not verified by the planner:**
- That `em++.py --version` prints the version after a `)` like `emcc` does (the regex is the SID one).
- That the onset rule gives a lead spread ≤ 88 samples on every chip. **Main risk: sc01 at 55 Hz.** The first audible glottal pulse may come one target period (18 ms) after the voice amplitude starts, while at 440 Hz it comes 2–4 ms after. If Task 3 reports NO-GO for sc01 only, a candidate remedy for the controller to decide on: in `votrax_sc01_device::chip_update`, with `m_pitch_inc` set, hold `m_pitch_phase` at `0xffffffff` while `m_filt_va == 0`, so the first pulse fires on the first chip tick with a committed voice amplitude (the al2 rule "fire on the first voiced sample"). That changes D2 and needs a decision.
- That the AL2 vowel AA is the one with the probe's 108.70 Hz native pitch, and that `pitch[40]` of the CD2501E table is 81 (both from the probe notes).
- The sc01 "hello" total of 25310 native samples equals the sum of the six single-phone durations within 20 samples.

**For other plans:**
- Plan 2 may start after Task 1 prints `AL2 spike: GO` and is committed. Its content-script tasks extend `GROUPS` in `scripts/build-speech-content.mjs` and add `NOTICE.txt` sections 3–5 after section 2; plan 3 adds section 6 after them.
- Plan 3 reads `leadSamples`, `lagSamples`, `gain`, `durMs` and `vowel` from `measurements.json`; `leadByClock` is extra data it may ignore.
- `.gitignore` now re-includes `ui/js/vendor/speech/**/*.bin`, so plan 2's `cmudict.bin` needs no `-f`.
