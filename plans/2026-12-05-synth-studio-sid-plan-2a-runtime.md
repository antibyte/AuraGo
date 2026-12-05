# Synth Studio SID Studio — Plan 2a: Runtime Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the SID Studio runtime: the GoatTracker song model with its editor, plus the host, worklet, worker and files modules, so plan 2b only has to build the UI.

**Architecture:** `synth-studio-sid-model.js` is a pure UMD module. It parses GTS2-GTS5 and `GTS!` (a port of GoatTracker 2.77 `loadsong()`), writes GTS5 (`savesong()`), and holds an undoable editor that returns typed syncs. The host owns asset loading, the live `aurago-sid` AudioWorklet engine and one shared classic render Worker. The worklet and worker drive the `SynthStudioSidAbi` engines from plan 1, and the files module wraps the Tracker files instance and adds folders, drafts and recent files.

**Tech Stack:** vanilla-JS UMD modules, AudioWorklet, classic Web Worker, IndexedDB, localStorage, WebAssembly (`sidplay.wasm`, `goat.wasm`, `goatexport.wasm` from plan 1), Node test script.

**Binding inputs:** plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

- Create `ui/js/desktop/apps/synth-studio-sid-model.js`: contract 3e (`SynthStudioSidModel`). It holds the song model, parse/serialize, helpers, instrument files, SID header, Songlengths, STIL, register decoding and the editor.
- Create `ui/js/desktop/apps/synth-studio-sid-worker.js`: contract 3d (classic Worker, `self.SynthStudioSidWorker`).
- Create `ui/js/desktop/apps/synth-studio-sid-worklet.js`: contract 3c (processor `aurago-sid`).
- Create `ui/js/desktop/apps/synth-studio-sid-host.js`: contract 3f (`SynthStudioSidHost`).
- Create `ui/js/desktop/apps/synth-studio-sid-files.js`: section 3g Files (`SynthStudioSidFiles`).
- Modify `scripts/test-synth-studio-sid.mjs` (shared, created by plan 1): add section `p2aRuntime` and its call in `main()`.

**Line ranges in the test file.** Plan 1 creates this file and it does not exist yet. Every edit is therefore anchored on text found with `Select-String`, not on line numbers:
- the line `async function main() {`;
- the line `await p1Engines();`;
- the marker comments this plan adds.

**Shared-file protocol for the test file (every task):**
- Edit `scripts/test-synth-studio-sid.mjs` only after this prints `0`:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE
```

- If it prints `1`, someone else has uncommitted edits. Do not edit the file. Finish the module part, then report to the controller.
- Commit it with the chained `git --no-pager diff -- scripts/test-synth-studio-sid.mjs && git commit …` shown in each task.

**Test helpers assumed from plan 1:** `assert` (`node:assert/strict`), `fs` (`node:fs`) and `loadUmd(file)`. Check them once before Task 1:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts/test-synth-studio-sid.mjs -Pattern "loadUmd","node:assert","await p1Engines\(\)","async function main\(\) \{" | ForEach-Object { $_.LineNumber.ToString() + ': ' + $_.Line.Trim() }
```

Expected: at least one line for each of the four patterns.
- If `loadUmd` or `assert` is missing, stop and report to the controller.
- If `await p1Engines();` is missing, add the `p2aRuntime` call as the first line of `main()` instead.

**Fixtures:** every fixture is built inside the test. The engine checks are skipped with a clear message when a `.wasm` file is missing.

---

### Task 1: Model core (constants, parse, serialize, order and note helpers)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-model.js`
- Modify: `scripts/test-synth-studio-sid.mjs` (insert above `async function main() {`, and one call inside `main()`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Run the shared-file check (it must print `0`). Then insert this block directly above the line `async function main() {`:

```js
// ==== p2aRuntime (plan 2a) ====
const P2A_MODEL = 'ui/js/desktop/apps/synth-studio-sid-model.js';
const p2aM = () => loadUmd(P2A_MODEL);
const p2aBytes = (...parts) => {
    const out = [];
    for (const p of parts) {
        if (typeof p === 'number') out.push(p & 255);
        else if (typeof p === 'string') for (let i = 0; i < p.length; i++) out.push(p.charCodeAt(i) & 255);
        else for (const b of p) out.push(b & 255);
    }
    return Uint8Array.from(out);
};
const p2aStr = (s, n) => { const a = new Array(n).fill(0); for (let i = 0; i < Math.min(n, s.length); i++) a[i] = s.charCodeAt(i); return a; };
const p2aRow = (note, instr = 0, cmd = 0, data = 0) => [note, instr, cmd, data];
const p2aRows = (n, fill) => { const out = []; for (let i = 0; i < n; i++) out.push(...(fill ? fill(i) : p2aRow(0xBD))); return out; };
const p2aExpectCode = (fn, code) => assert.throws(fn, (e) => e && e.code === code, 'expected ' + code);

// A GTS5 song at the limits: 31-char name, 128-row pattern, pattern 207, instrument 63, full wave table.
function p2aEdgeSong(M) {
    const s = M.emptySong();
    s.name = 'N'.repeat(31); s.author = 'Author'; s.copyright = '2026 Test';
    s.subtunes[0][0] = { list: Uint8Array.from([0xF3, 0xD2, 3, 0xEE, 207]), restart: 1 };
    s.subtunes[0][1] = { list: Uint8Array.from([1]), restart: 0 };
    s.subtunes[0][2] = { list: Uint8Array.from([2, 4]), restart: 1 };
    s.subtunes[1][0] = { list: Uint8Array.from([5]), restart: 0 };
    s.subtunes[1][1] = { list: Uint8Array.from([5]), restart: 0 };
    s.subtunes[1][2] = { list: Uint8Array.from([5]), restart: 0 };
    s.patterns[3] = Uint8Array.from(p2aRows(128, (i) => (i === 0 ? p2aRow(0x90, 63, 15, 5) : i === 127 ? p2aRow(0xBE) : p2aRow(0xBD))));
    s.patterns[4] = Uint8Array.from(p2aRow(0xBF, 0, 4, 2));
    s.patterns[207] = Uint8Array.from(p2aRows(16, (i) => p2aRow(i % 2 ? 0xBD : 0x60 + i, 1, 0, 0)));
    s.instruments[1] = Object.assign(s.instruments[1], { ad: 0x09, sr: 0xA0, wave: 1, pulse: 1, name: 'Lead' });
    s.instruments[63] = Object.assign(s.instruments[63], { ad: 0x11, sr: 0x22, wave: 3, speed: 1, vibDelay: 4, gateTimer: 0x82, firstWave: 0x41, name: 'F'.repeat(15) });
    for (let i = 0; i < 255; i++) { s.tables[0].left[i] = 0x10 + (i % 0xC0); s.tables[0].right[i] = i; }
    s.tables[1].left.set([0x88, 0x20, 0xFF]); s.tables[1].right.set([0x00, 0x10, 0x02]);
    s.tables[3].left[0] = 0x01; s.tables[3].right[0] = 0x30;
    return s;
}

// GTS4: legato flags move into gateTimer; pulse speeds are NOT doubled.
function p2aGts(ident, { pulseRow = [0x10, 0x20], firstWave = 0x89, tables = 4 } = {}) {
    const order = [1, 0, 0, 0, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00];
    const instr = [2, 0x09, 0x00, 0, 1, 0, 0, 0, 0x02, firstWave, ...p2aStr('A', 16),
                      0x0A, 0x00, 0, 0, 0, 0, 0, 0x02, 0x00, ...p2aStr('B', 16)];
    const tbl = [];
    for (let t = 0; t < tables; t++) tbl.push(...(t === 1 ? [1, pulseRow[0], pulseRow[1]] : [0]));
    const pat = [1, 3, ...p2aRow(0x90, 1, 0, 0), ...p2aRow(0xBD), ...p2aRow(0xFF)];
    return p2aBytes(ident, p2aStr('S', 32), p2aStr('', 32), p2aStr('', 32), order.slice(1).length ? [1] : [], order.slice(1), instr, tbl, pat);
}

// GTS2: 3 tables; vibrato and portamento parameters become speed-table pointers (gsong.c 249-328).
function p2aGts2() {
    const order = [1, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00];
    const instr = [1, 0x09, 0x00, 0, 0, 0, 0x00, 0x23, 0x02, 0x09, ...p2aStr('V', 16)];
    const tbl = [0, 0, 0];
    const pat = [1, 4, ...p2aRow(0x90, 1, 1, 0x40), ...p2aRow(0xBD, 0, 4, 0x23), ...p2aRow(0xBD, 0, 14, 0x65), ...p2aRow(0xFF)];
    return p2aBytes('GTS2', p2aStr('', 32), p2aStr('', 32), p2aStr('', 32), order, instr, tbl, pat);
}

// GTS!: GoatTracker 1 song (gsong.c 330-806), values worked out by hand in plan 2a.
function p2aGts1() {
    const order = [1, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00];
    const instr = [0x09, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 4, ...p2aStr('Lead', 16), 0x41, 0x00, 0xFF, 0x00];
    for (let c = 2; c < 32; c++) instr.push(...new Array(8 + 16).fill(0));
    const rows = [0x18, 0x0F, 0x06, 0x18, 0x0D, 0x01, 0x1A, 0x00, 0x47, 0x5E, 0x00, 0x00, 0x5F, 0x07, 0xF8, 0xFF, 0x00, 0x00];
    const filt = new Array(256).fill(0); filt[4] = 0x40; filt[5] = 0x31; filt[6] = 0x00; filt[7] = 0x01;
    return p2aBytes('GTS!', p2aStr('Old', 32), p2aStr('', 32), p2aStr('', 32), order, instr, [1, rows.length], rows, filt);
}

function p2aModelCore() {
    const M = p2aM();
    assert.equal(M.LIMITS.patterns, 208); assert.equal(M.LIMITS.rows, 128); assert.equal(M.NOTE.REST, 0xBD);
    assert.equal(M.CMD.length, 16); assert.equal(M.CMD[15], 'setTempo'); assert.equal(M.ORDER.TRANSUP, 0xF0);
    assert.ok(Object.isFrozen(M.LIMITS) && Object.isFrozen(M.DEFAULT_SETTINGS));

    const e = M.emptySong();
    assert.deepEqual(Array.from(e.subtunes[0][2].list), [2]); assert.equal(e.subtunes[1][0].list.length, 0);
    assert.equal(e.patterns.length, 208); assert.equal(e.patterns[100].length, 64 * 4); assert.equal(e.patterns[100][0], 0xBD);
    assert.equal(e.instruments[5].gateTimer, 2); assert.equal(e.instruments[5].firstWave, 9); assert.equal(e.instruments[0].firstWave, 0);
    const eb = M.serialize(e);
    assert.equal(eb.length, 902);
    assert.equal(String.fromCharCode(...eb.subarray(0, 4)), 'GTS5');
    assert.deepEqual(Array.from(eb.subarray(100, 113)), [1, 2, 0, 0xFF, 0, 2, 1, 0xFF, 0, 2, 2, 0xFF, 0]);
    assert.deepEqual(Array.from(eb.subarray(113, 120)), [0, 0, 0, 0, 0, 3, 65]);
    assert.equal(M.detectSong(eb), 'GTS5'); assert.equal(M.detectSong(p2aBytes('XXXX')), null);

    const edge = p2aEdgeSong(M);
    M.validate(edge);
    const b = M.serialize(edge);
    assert.deepEqual(Array.from(M.serialize(M.parse(b))), Array.from(b), 'GTS5 round trip');
    const back = M.parse(b);
    assert.equal(back.name, 'N'.repeat(31)); assert.equal(back.patterns[3].length, 128 * 4); assert.equal(back.patterns[4].length, 4);
    assert.equal(back.instruments[63].name, 'F'.repeat(15)); assert.equal(back.tables[0].right[254], 254);
    assert.equal(back.subtunes[0][0].restart, 1); assert.equal(M.subtuneCount(back), 2);

    p2aExpectCode(() => M.parse(p2aBytes('ABCD', new Array(200).fill(0))), 'unsupported_format');
    p2aExpectCode(() => M.parse(b.subarray(0, 150)), 'truncated');
    p2aExpectCode(() => M.parse(new Uint8Array(1048577)), 'file_too_large');
    const many = Uint8Array.from(b); many[100] = 33;
    p2aExpectCode(() => M.parse(many), 'too_many_subtunes');
    const noEnd = M.serialize(e); noEnd[noEnd.length - 4] = 0xBD;
    p2aExpectCode(() => M.parse(noEnd), 'pattern_too_long');

    const g4 = M.parse(p2aGts('GTS4'));
    assert.equal(g4.instruments[1].firstWave, 0x09); assert.equal(g4.instruments[1].gateTimer, 0x82);
    assert.equal(g4.instruments[2].gateTimer, 0x42); assert.equal(g4.tables[1].right[0], 0x20);
    assert.equal(g4.instruments[3].gateTimer, 2);
    const g3 = M.parse(p2aGts('GTS3', { pulseRow: [0x10, 0xF0] }));
    assert.equal(g3.tables[1].right[0], 0xE0, 'GTS3 pulse speed doubled');
    assert.equal(M.parse(p2aGts('GTS3', { pulseRow: [0x10, 0x50] })).tables[1].right[0], 0x7F, 'clamped');
    assert.equal(M.parse(p2aGts('GTS4'), { multiplier: 0 }).instruments[3].gateTimer, 1);

    const g2 = M.parse(p2aGts2());
    assert.equal(g2.instruments[1].speed, 1); assert.equal(g2.instruments[1].vibDelay, 0);
    assert.deepEqual([g2.tables[3].left[0], g2.tables[3].right[0]], [2, 0x30]);
    assert.deepEqual(Array.from(g2.patterns[0].subarray(0, 12)), [0x90, 1, 1, 2, 0xBD, 0, 4, 1, 0xBD, 0, 14, 3]);
    assert.deepEqual([g2.tables[3].left[1], g2.tables[3].right[1], g2.tables[3].left[2], g2.tables[3].right[2]], [1, 0, 6, 5]);

    const g1 = M.parse(p2aGts1());
    assert.equal(g1.name, 'Old');
    assert.deepEqual(Array.from(g1.patterns[0]), [0x78, 1, 15, 6, 0x78, 1, 10, 1, 0x7A, 2, 0, 0, 0xBE, 0, 0, 0, 0xBD, 0, 13, 8]);
    assert.deepEqual(Array.from(g1.tables[0].left.subarray(0, 7)), [0x41, 0xFF, 0x41, 0, 0, 0, 0xFF]);
    assert.deepEqual(Array.from(g1.tables[0].right.subarray(0, 7)), [0, 0, 0, 4, 7, 0, 4]);
    assert.deepEqual([g1.tables[1].left[0], g1.tables[1].left[1], g1.tables[2].left[0], g1.tables[2].right[0], g1.tables[2].right[1]], [0x88, 0xFF, 0xB0, 0x40, 1]);
    assert.equal(g1.instruments[2].name, 'Lead047'); assert.equal(g1.instruments[2].wave, 3); assert.equal(g1.instruments[1].pulse, 1);
    assert.equal(g1.instruments[31].wave, 3); assert.equal(g1.instruments[32].wave, 0);

    assert.deepEqual(M.decodeOrder(5), { type: 'pattern', value: 5 });
    assert.deepEqual(M.decodeOrder(0xD3), { type: 'repeat', value: 3 });
    assert.deepEqual(M.decodeOrder(0xE1), { type: 'transpose', value: -15 });
    assert.equal(M.decodeOrder(0xFF).type, 'invalid');
    for (const v of [0, 207, 0xD0, 0xDF, 0xE0, 0xF0, 0xFE]) assert.equal(M.encodeOrder(M.decodeOrder(v)), v);
    assert.deepEqual(M.patternAt(edge, 0, 0, 0), { pattern: 3, transpose: 3, repeat: 2 });
    assert.deepEqual(M.patternAt(edge, 0, 0, 3), { pattern: 207, transpose: -2, repeat: 0 });
    assert.equal(M.patternAt(edge, 0, 0, 9), null);
    assert.equal(M.freePattern(e), 3); assert.equal(M.freePattern(edge), 6);

    assert.equal(M.noteName(0x60), 'C-0'); assert.equal(M.noteName(0xBC), 'G#7'); assert.equal(M.noteName(0xBD), '...');
    assert.equal(M.noteName(0xBE), '---'); assert.equal(M.noteName(0xBF), '+++'); assert.equal(M.noteName(0x10), '???');
    assert.equal(M.noteForKey('KeyZ', 4), 0x90); assert.equal(M.noteForKey('Digit2', 0), 0x6D); assert.equal(M.noteForKey('KeyP', 7), null);
    assert.equal(M.noteForKey('KeyA', 3), null); assert.equal(M.midiToNote(60), 0x90); assert.equal(M.midiToNote(105), null);

    assert.equal(M.startTempo(e, 0), 6); assert.equal(M.startTempo(edge, 0), 5);
    const op = M.setStartTempo(e, 0, 8);
    assert.deepEqual(op, { type: 'cells', cells: [{ pattern: 0, row: 0, cmd: 15, data: 8 }] });
    const busy = M.emptySong(); busy.patterns[0][2] = 3;
    p2aExpectCode(() => M.setStartTempo(busy, 0, 8), 'no_free_command');
    p2aExpectCode(() => M.setStartTempo(e, 0, 2), 'bad_value');

    const bad = M.emptySong(); bad.subtunes[0][0] = { list: Uint8Array.from([0, 1]), restart: 2 };
    p2aExpectCode(() => M.validate(bad), 'bad_value');
    bad.subtunes[0][0] = { list: new Uint8Array(255), restart: 0 };
    p2aExpectCode(() => M.validate(bad), 'order_too_long');
}

async function p2aRuntime() {
    p2aModelCore();
    // p2aRuntime: end of calls
}
// ==== end p2aRuntime ====

```

Then, inside `main()`, add this directly after the line `await p1Engines();`:

```js
    await p2aRuntime();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: it exits with code 1 and prints `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-sid-model.js'`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-model.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio SID: GoatTracker 2.77 song model (plan 0 contract e). Pure data, Node-testable UMD.
// parse() ports gsong.c loadsong() (lines 177-846): GTS3/4/5 at 189-246, GTS2 at 249-328, GTS! at 330-806,
// post-load fixes at 809-845. serialize() follows savesong() (22-125) and countpatternlengths() (1320-1351).
// Table edits follow gtable.c (deletetable 543-623, inserttable 625-758, gettablelen 760-769,
// gettablepartlen 771-787, makespeedtable 857-913, deleteinstrtable 915-940). Plans 2a only: no engine here.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const LIMITS = Object.freeze({ voices: 3, subtunes: 32, orderEntries: 254, patterns: 208, rows: 128, defaultRows: 64, instruments: 63,
      tables: 4, tableLength: 255, nameBytes: 32, nameChars: 31, instrumentNameBytes: 16, instrumentNameChars: 15, notes: 96, fileBytes: 1048576 });
  const NOTE = Object.freeze({ FIRST: 0x60, LAST: 0xBC, REST: 0xBD, KEYOFF: 0xBE, KEYON: 0xBF, END: 0xFF });
  const ORDER = Object.freeze({ REPEAT: 0xD0, TRANSDOWN: 0xE0, TRANSUP: 0xF0, LOOP: 0xFF });
  const TABLE = Object.freeze({ WAVE: 0, PULSE: 1, FILTER: 2, SPEED: 3 });
  const CMD = Object.freeze(['none', 'portaUp', 'portaDown', 'tonePorta', 'vibrato', 'setAD', 'setSR', 'setWave', 'setWavePtr',
      'setPulsePtr', 'setFilterPtr', 'setFilterCtrl', 'setFilterCutoff', 'setMasterVol', 'funkTempo', 'setTempo']);
  const PLAYER_OPTIONS = Object.freeze({ BUFFERED: 8, SOUNDEFFECTS: 16, VOLUME: 32, AUTHORINFO: 64, ZPGHOSTREGS: 128, NOOPTIMIZATION: 256, FULLBUFFERED: 512 });
  const DEFAULT_SETTINGS = Object.freeze({ multiplier: 1, adparam: 0x0F00, clock: 1, model: 1, fineVibrato: 1, optimizePulse: 1, optimizeRealtime: 1,
      curve6581: 500, range6581: 500, curve8580: 500, playerAddr: 0x1000, zeroPage: 0xFC, playerOptions: 0 });
  const MST = { NOFINEVIB: 0, FINEVIB: 1, FUNKTEMPO: 2, PORTAMENTO: 3 }; // gtable.h
  const C = { PORTAUP: 1, PORTADOWN: 2, TONEPORTA: 3, VIBRATO: 4, SETWAVEPTR: 8, SETFILTERPTR: 10, SETMASTERVOL: 13, FUNKTEMPO: 14, SETTEMPO: 15 };
  const MEM_ROWS = LIMITS.rows + 1; // GoatTracker pattern memory: MAX_PATTROWS*4+4 bytes

  class SidModelError extends Error {
      constructor(code, detail) { super('sid model: ' + code + (detail ? ' (' + detail + ')' : '')); this.name = 'SidModelError'; this.code = code; this.detail = detail || ''; }
  }
  const fail = (code, detail) => { throw new SidModelError(code, detail); };

  // ---- song shape -----------------------------------------------------------------------------

  const blankInstrument = (slot, multiplier) => ({ ad: 0, sr: 0, wave: 0, pulse: 0, filter: 0, speed: 0, vibDelay: 0,
      gateTimer: slot ? (multiplier ? (2 * multiplier) & 255 : 1) : 0, firstWave: slot ? 9 : 0, name: '' });
  function defaultPattern(rows) { const p = new Uint8Array((rows || LIMITS.defaultRows) * 4); for (let i = 0; i < p.length; i += 4) p[i] = NOTE.REST; return p; }

  function emptySong(multiplier) {
      const m = multiplier === undefined ? 1 : multiplier;
      const subtunes = [];
      for (let s = 0; s < LIMITS.subtunes; s++) {
          const voices = [];
          for (let v = 0; v < 3; v++) voices.push({ list: s === 0 ? Uint8Array.of(v) : new Uint8Array(0), restart: 0 });
          subtunes.push(voices);
      }
      const instruments = [];
      for (let i = 0; i <= LIMITS.instruments; i++) instruments.push(blankInstrument(i, m));
      const tables = [];
      for (let t = 0; t < 4; t++) tables.push({ left: new Uint8Array(255), right: new Uint8Array(255) });
      const patterns = [];
      for (let p = 0; p < LIMITS.patterns; p++) patterns.push(defaultPattern());
      return { name: '', author: '', copyright: '', subtunes, instruments, tables, patterns };
  }

  const latin1 = (bytes) => { let s = ''; for (const b of bytes) { if (!b) break; s += String.fromCharCode(b); } return s; };
  function putLatin1(out, off, text, size) {
      const s = String(text || '');
      for (let i = 0; i < size; i++) { const c = i < s.length ? s.charCodeAt(i) : 0; out[off + i] = c > 255 ? 0x3F : c; }
  }
  const clampName = (s, n) => String(s == null ? '' : s).slice(0, n);

  // ---- loadsong() port --------------------------------------------------------------------------

  function reader(bytes) {
      let pos = 4;
      return {
          u8() { if (pos >= bytes.length) fail('truncated', 'at ' + pos); return bytes[pos++]; },
          take(n) { if (pos + n > bytes.length) fail('truncated', 'at ' + pos); const b = bytes.subarray(pos, pos + n); pos += n; return b; },
          get pos() { return pos; }
      };
  }

  // GoatTracker memory images: order lists of 256 bytes, patterns of 129 rows (clearpattern, gsong.c 1443-1450).
  function memory(multiplier) {
      const orders = [];
      for (let s = 0; s < LIMITS.subtunes; s++) {
          const v3 = [];
          for (let c = 0; c < 3; c++) { const a = new Uint8Array(256); if (s === 0) { a[0] = c; a[1] = 0xFF; } else a[0] = 0xFF; v3.push(a); }
          orders.push(v3);
      }
      const pats = [];
      for (let p = 0; p < LIMITS.patterns; p++) {
          const a = new Uint8Array(MEM_ROWS * 4);
          for (let r = 0; r < MEM_ROWS; r++) a[r * 4] = r < LIMITS.defaultRows ? NOTE.REST : NOTE.END;
          pats.push(a);
      }
      const instr = [];
      for (let i = 0; i <= LIMITS.instruments; i++) instr.push(Object.assign(blankInstrument(i, multiplier), { nameBytes: new Uint8Array(16) }));
      const lt = [], rt = [];
      for (let t = 0; t < 4; t++) { lt.push(new Uint8Array(255)); rt.push(new Uint8Array(255)); }
      return { orders, pats, instr, lt, rt, names: [new Uint8Array(32), new Uint8Array(32), new Uint8Array(32)] };
  }

  function readOrders(r, mem) {
      const amount = r.u8();
      if (amount > LIMITS.subtunes) fail('too_many_subtunes', String(amount));
      for (let d = 0; d < amount; d++) for (let c = 0; c < 3; c++) { const n = r.u8() + 1; mem.orders[d][c].set(r.take(n)); }
  }

  // makespeedtable(data, mode, makenew=0), gtable.c 857-913: reuse a matching row, else the first empty one.
  function makeSpeed(mem, data, mode) {
      if (!data) return -1;
      let l = 0, rr = 0;
      if (mode === MST.NOFINEVIB) { l = (data & 0xF0) >> 4; rr = (data & 0x0F) << 4; }
      else if (mode === MST.FINEVIB) { l = (data & 0x70) >> 4; rr = (((data & 0x0F) << 4) | ((data & 0x80) >> 4)) & 255; }
      else if (mode === MST.FUNKTEMPO) { l = (data & 0xF0) >> 4; rr = data & 0x0F; }
      else { l = (data << 2) >> 8; rr = (data << 2) & 0xFF; }
      const L = mem.lt[3], R = mem.rt[3];
      for (let c = 0; c < 255; c++) if (L[c] === l && R[c] === rr) return c;
      for (let c = 0; c < 255; c++) if (!L[c] && !R[c]) { L[c] = l; R[c] = rr; return c; }
      return -1;
  }

  function readInstrument(r, ins, gts2, mem) {
      ins.ad = r.u8(); ins.sr = r.u8(); ins.wave = r.u8(); ins.pulse = r.u8(); ins.filter = r.u8();
      if (gts2) { ins.vibDelay = r.u8(); ins.speed = (makeSpeed(mem, r.u8(), MST.FINEVIB) + 1) & 255; }
      else { ins.speed = r.u8(); ins.vibDelay = r.u8(); }
      ins.gateTimer = r.u8(); ins.firstWave = r.u8(); ins.nameBytes = Uint8Array.from(r.take(16));
  }

  function readV2(r, mem, ident) {
      const gts2 = ident === 'GTS2';
      readOrders(r, mem);
      const amount = r.u8();
      if (amount > LIMITS.instruments) fail('bad_value', 'instruments ' + amount);
      for (let c = 1; c <= amount; c++) readInstrument(r, mem.instr[c], gts2, mem);
      for (let t = 0; t < (gts2 ? 3 : 4); t++) { const n = r.u8(); mem.lt[t].set(r.take(n)); mem.rt[t].set(r.take(n)); }
      const pats = r.u8();
      if (pats > LIMITS.patterns) fail('too_many_patterns', String(pats));
      for (let c = 0; c < pats; c++) {
          const rows = r.u8();
          if (rows > MEM_ROWS) fail('pattern_too_long', 'pattern ' + c);
          const p = mem.pats[c];
          p.set(r.take(rows * 4));
          if (!gts2) continue;
          for (let d = 0; d < rows; d++) {
              const cmd = p[d * 4 + 2];
              if (cmd === C.FUNKTEMPO) p[d * 4 + 3] = (makeSpeed(mem, p[d * 4 + 3], MST.FUNKTEMPO) + 1) & 255;
              else if (cmd >= C.PORTAUP && cmd <= C.TONEPORTA) p[d * 4 + 3] = (makeSpeed(mem, p[d * 4 + 3], MST.PORTAMENTO) + 1) & 255;
              else if (cmd === C.VIBRATO) p[d * 4 + 3] = (makeSpeed(mem, p[d * 4 + 3], MST.FINEVIB) + 1) & 255;
          }
      }
  }

  // GTS! pulse conversion (gsong.c 434-538); writes into PTBL from fp, returns the new fp.
  function convertPulse(mem, ins, pulse, add, lo, hi, fp) {
      const L = mem.lt[1], R = mem.rt[1];
      const put = (l, r) => { if (fp >= 255) return false; L[fp] = l & 255; R[fp] = r & 255; fp++; return true; };
      const run = (time, speed) => { while (time) { const t = Math.min(time, 127); if (!put(t, speed)) return false; time -= t; } return true; };
      if (fp >= 255) return fp;
      ins.pulse = fp + 1;
      put(0x80 | (pulse >> 4), pulse << 4);
      if (!add) { put(0xFF, 0); return fp; }
      const start = pulse * 16;
      let cur = pulse * 16, dist = hi * 16 - cur, time;
      if (dist > 0) { time = Math.trunc(dist / add); cur += time * add; if (!run(time, add >> 1)) return fp; }
      const hlpos = fp;
      dist = cur - lo * 16;
      if (dist > 0) { time = Math.trunc(dist / add); cur -= time * add; if (!run(time, -(add >> 1))) return fp; }
      if (start < hi * 16 && start > cur) {
          dist = start - cur;
          if (dist > 0 && !run(Math.trunc(dist / add), add >> 1)) return fp;
          put(0xFF, ins.pulse + 1);
      } else {
          dist = hi * 16 - cur;
          if (dist > 0 && !run(Math.trunc(dist / add), add >> 1)) return fp;
          put(0xFF, hlpos + 1);
      }
      return fp;
  }

  function readV1(r, mem) {
      readOrders(r, mem);
      const WL = mem.lt[0], WR = mem.rt[0], FL = mem.lt[2], FR = mem.rt[2];
      let fw = 0, fp = 0, ff = 0, numfilter = 0;
      const pl = [], pa = [], plo = [], phi = [];
      for (let c = 1; c < 32; c++) {
          const ins = mem.instr[c];
          ins.ad = r.u8(); ins.sr = r.u8(); pl[c] = r.u8(); pa[c] = r.u8(); plo[c] = r.u8(); phi[c] = r.u8();
          ins.filter = r.u8();
          if (ins.filter > numfilter) numfilter = ins.filter;
          if (pl[c] & 1) ins.gateTimer |= 0x80;
          pl[c] &= 0xFE;
          const wavelen = r.u8() >> 1;
          ins.nameBytes = Uint8Array.from(r.take(16));
          ins.wave = (fw + 1) & 255;
          for (let d = 0; d < wavelen; d++) {
              const a = r.u8(), b = r.u8();
              if (fw >= 255) continue;
              WL[fw] = a; WR[fw] = b;
              if (a === 0xFF && b) WR[fw] = (b + ins.wave - 1) & 255;
              if (a >= 0x08 && a <= 0x0F) WL[fw] = a | 0xE0;
              fw++;
          }
          if (wavelen === 2 && fw >= 2 && !WL[fw - 2] && !WR[fw - 2]) { ins.wave = 0; fw -= 2; WL[fw] = WR[fw] = WL[fw + 1] = WR[fw + 1] = 0; }
          if (!pl[c]) continue;
          let dup = 0;
          for (let d = 1; d < c; d++) if (pl[d] === pl[c] && pa[d] === pa[c] && plo[d] === plo[c] && phi[d] === phi[c]) { dup = d; break; }
          if (dup) ins.pulse = mem.instr[dup].pulse;
          else fp = convertPulse(mem, ins, pl[c], pa[c], plo[c], phi[c], fp);
      }
      const amount = r.u8();
      if (amount > LIMITS.patterns) fail('too_many_patterns', String(amount));
      for (let c = 0; c < amount; c++) {
          const n = Math.trunc(r.u8() / 3);
          const p = mem.pats[c];
          for (let d = 0; d < n; d++) {
              let note = r.u8(), cmd = r.u8(), data = r.u8();
              const instr = cmd >> 3;
              cmd &= 7;
              if (note === 0x5E) note = NOTE.KEYOFF;
              else if (note === 0x5F) note = NOTE.REST;
              else if (note !== NOTE.END) { note = (note + NOTE.FIRST) & 255; if (note > NOTE.LAST) note = NOTE.REST; }
              if (cmd === 5) { cmd = C.SETFILTERPTR; if (data > numfilter) numfilter = data; }
              else if (cmd === 7) { if (data < 0xF0) cmd = C.SETTEMPO; else { cmd = C.SETMASTERVOL; data &= 0x0F; } }
              p[d * 4] = note; p[d * 4 + 1] = instr; p[d * 4 + 2] = cmd; p[d * 4 + 3] = data;
          }
      }
      let fi = 1;
      for (const p of mem.pats) for (let d = 0; d < MEM_ROWS && p[d * 4] !== NOTE.END; d++) if (p[d * 4 + 1] >= fi) fi = p[d * 4 + 1] + 1;
      const ft = r.take(256);
      const fmap = new Uint8Array(64), jump = new Int32Array(64).fill(-1);
      for (let c = 0; c < 64; c++) if (ft[c * 4 + 3] > numfilter) numfilter = ft[c * 4 + 3];
      if (numfilter > 63) numfilter = 63;
      for (let c = 1; c <= numfilter; c++) {
          fmap[c] = ff + 1;
          if (!(ft[c * 4] | ft[c * 4 + 1] | ft[c * 4 + 2] | ft[c * 4 + 3])) continue;
          if (ft[c * 4]) {
              FL[ff] = 0x80 + (ft[c * 4 + 1] & 0x70); FR[ff] = ft[c * 4]; ff++;
              if (ft[c * 4 + 2]) { FL[ff] = 0; FR[ff] = ft[c * 4 + 2]; ff++; }
          } else {
              let time = ft[c * 4 + 1];
              while (time) { const t = Math.min(time, 127); FL[ff] = t; FR[ff] = ft[c * 4 + 2]; ff++; time -= t; }
          }
          if (ft[c * 4 + 3] !== c + 1) { jump[c] = ff; FL[ff] = 0xFF; FR[ff] = ft[c * 4 + 3]; ff++; }
      }
      const fm = (x) => (x < 64 ? fmap[x] : 0); // C reads past filtermap[64] here; 0 is the safe value
      for (let c = 1; c <= numfilter; c++) if (jump[c] !== -1) FR[jump[c]] = fm(FR[jump[c]]);
      for (let c = 1; c < 32; c++) mem.instr[c].filter = fm(mem.instr[c].filter);
      const arp = new Map();
      for (const p of mem.pats) {
          let i = 0;
          for (let d = 0; d < MEM_ROWS; d++) {
              const o = d * 4;
              if (p[o + 1]) i = p[o + 1];
              const cmd = p[o + 2];
              if (cmd >= C.PORTAUP && cmd <= C.TONEPORTA) p[o + 3] = (makeSpeed(mem, p[o + 3], MST.PORTAMENTO) + 1) & 255;
              if (cmd === C.VIBRATO) p[o + 3] = (makeSpeed(mem, p[o + 3], MST.NOFINEVIB) + 1) & 255;
              if (cmd === C.SETFILTERPTR) p[o + 3] = fm(p[o + 3]);
              if (cmd === C.SETTEMPO && !p[o + 3]) { p[o + 2] = C.FUNKTEMPO; p[o + 3] = (makeSpeed(mem, (ft[2] << 4) | (ft[3] & 0x0F), MST.FUNKTEMPO) + 1) & 255; }
              if (p[o + 2] !== 0 || !p[o + 3]) continue;
              if (p[o] >= NOTE.FIRST && p[o] <= NOTE.LAST && i) {
                  const param = p[o + 3], key = i * 256 + param;
                  if (!arp.has(key)) {
                      const start = fw + 1;
                      if (mem.instr[i].wave) for (let e = mem.instr[i].wave - 1; e < 255 && WL[e] !== 0xFF; e++) if (fw < 255) WL[fw++] = WL[e];
                      const loop = fw + 1;
                      if (fw < 252) {
                          const hi = (param & 0x80) >> 7;
                          WL[fw] = hi; WR[fw++] = (param & 0x70) >> 4;
                          WL[fw] = hi; WR[fw++] = param & 0x0F;
                          WL[fw] = hi; WR[fw++] = 0;
                          WL[fw] = 0xFF; WR[fw++] = loop & 255;
                          if (fi <= LIMITS.instruments) {
                              arp.set(key, fi + 256);
                              const copy = Object.assign({}, mem.instr[i], { nameBytes: Uint8Array.from(mem.instr[i].nameBytes), wave: start & 255 });
                              const nm = latin1(copy.nameBytes);
                              if (nm.length < 13) { const t = nm + '0' + (param & 0x7F).toString(16).toUpperCase().padStart(2, '0'); copy.nameBytes.fill(0); putLatin1(copy.nameBytes, 0, t, 16); }
                              mem.instr[fi++] = copy;
                          } else arp.set(key, start & 255);
                      }
                  }
                  const m = arp.get(key) || 0;
                  if (m && m < 256) { p[o + 2] = C.SETWAVEPTR; p[o + 3] = m; }
                  else if (m) { p[o + 1] = m - 256; p[o + 3] = 0; }
              }
              if (!p[o + 2]) p[o + 3] = 0;
          }
      }
  }

  function parse(bytes, opts) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      if (b.length > LIMITS.fileBytes) fail('file_too_large', String(b.length));
      const ident = detectSong(b);
      if (!ident) fail('unsupported_format');
      const mult = opts && opts.multiplier !== undefined ? opts.multiplier | 0 : 1;
      const mem = memory(mult);
      const r = reader(b);
      for (let i = 0; i < 3; i++) mem.names[i] = Uint8Array.from(r.take(32));
      if (ident === 'GTS!') readV1(r, mem); else readV2(r, mem, ident);
      const v = ident.charCodeAt(3);
      if (v < 0x34) {
          const L = mem.lt[1], R = mem.rt[1];
          for (let c = 0; c < 255; c++) if (L[c] < 0x80 && R[c]) { let s = (R[c] << 24 >> 24) * 2; s = Math.max(-128, Math.min(127, s)); R[c] = s & 255; }
      }
      if (v < 0x35) for (let c = 1; c <= LIMITS.instruments; c++) {
          const ins = mem.instr[c];
          if (ins.firstWave >= 0x80) { ins.gateTimer |= 0x80; ins.firstWave &= 0x7F; }
          if (!ins.firstWave) ins.gateTimer |= 0x40;
      }
      return fromMemory(mem, mult);
  }

  function fromMemory(mem, mult) {
      const song = emptySong(mult);
      song.name = latin1(mem.names[0]); song.author = latin1(mem.names[1]); song.copyright = latin1(mem.names[2]);
      for (let s = 0; s < LIMITS.subtunes; s++) for (let c = 0; c < 3; c++) {
          const a = mem.orders[s][c];
          let len = 0;
          while (len < LIMITS.orderEntries && a[len] !== ORDER.LOOP) len++;
          let restart = a[len + 1];
          if (!len || restart >= len) restart = 0; // GoatTracker treats restart >= length as "stop"; the model loops (plan 2a note)
          song.subtunes[s][c] = { list: Uint8Array.from(a.subarray(0, len)), restart };
      }
      for (let p = 0; p < LIMITS.patterns; p++) {
          const a = mem.pats[p];
          let rows = 0;
          while (rows < MEM_ROWS && a[rows * 4] !== NOTE.END) rows++;
          if (rows > LIMITS.rows) fail('pattern_too_long', 'pattern ' + p);
          if (!rows) fail('bad_value', 'pattern ' + p + ' has no rows');
          song.patterns[p] = Uint8Array.from(a.subarray(0, rows * 4));
      }
      for (let i = 1; i <= LIMITS.instruments; i++) {
          const m = mem.instr[i];
          song.instruments[i] = { ad: m.ad & 255, sr: m.sr & 255, wave: m.wave & 255, pulse: m.pulse & 255, filter: m.filter & 255, speed: m.speed & 255,
              vibDelay: m.vibDelay & 255, gateTimer: m.gateTimer & 255, firstWave: m.firstWave & 255, name: latin1(m.nameBytes) };
      }
      for (let t = 0; t < 4; t++) { song.tables[t].left.set(mem.lt[t]); song.tables[t].right.set(mem.rt[t]); }
      return song;
  }

  // ---- savesong() -------------------------------------------------------------------------------

  const instrUsed = (ins) => !!(ins.ad | ins.sr | ins.wave | ins.pulse | ins.filter | ins.speed | ins.vibDelay);
  function tableLen(t) { for (let c = 254; c >= 0; c--) if (t.left[c] | t.right[c]) return c + 1; return 0; }
  function subtuneCount(song) {
      for (let d = LIMITS.subtunes - 1; d > 0; d--) if (song.subtunes[d].every((v) => v.list.length > 0)) return d + 1;
      return 1;
  }
  function highestPattern(song) {
      let hi = 0;
      song.patterns.forEach((p, c) => {
          for (let o = 0; o < p.length; o += 4) if (p[o] !== NOTE.REST || p[o + 1] || p[o + 2] || p[o + 3]) { hi = c; break; }
      });
      for (const st of song.subtunes) for (const v of st) for (const x of v.list) if (x < ORDER.REPEAT && x > hi) hi = x;
      return hi;
  }
  function instrumentRecord(song, slot) {
      const ins = song.instruments[slot], rec = new Uint8Array(25);
      rec.set([ins.ad, ins.sr, ins.wave, ins.pulse, ins.filter, ins.speed, ins.vibDelay, ins.gateTimer, ins.firstWave]);
      putLatin1(rec, 9, clampName(ins.name, 16), 16);
      return rec;
  }

  function serialize(song) {
      const out = [];
      const push = (...v) => { for (const x of v) out.push(x & 255); };
      const str = (s) => { const a = new Uint8Array(32); putLatin1(a, 0, clampName(s, 32), 32); push(...a); };
      push(0x47, 0x54, 0x53, 0x35); str(song.name); str(song.author); str(song.copyright);
      const amount = subtuneCount(song);
      push(amount);
      for (let d = 0; d < amount; d++) for (let c = 0; c < 3; c++) {
          const v = song.subtunes[d][c];
          push(v.list.length + 1, ...v.list, ORDER.LOOP, v.restart);
      }
      let hiInstr = 0;
      for (const p of song.patterns) for (let o = 1; o < p.length; o += 4) if (p[o] > hiInstr) hiInstr = p[o];
      for (let i = 1; i <= LIMITS.instruments; i++) if (instrUsed(song.instruments[i]) && i > hiInstr) hiInstr = i;
      push(hiInstr);
      for (let i = 1; i <= hiInstr; i++) push(...instrumentRecord(song, i));
      for (const t of song.tables) { const n = tableLen(t); push(n, ...t.left.subarray(0, n), ...t.right.subarray(0, n)); }
      const pats = highestPattern(song) + 1;
      push(pats);
      for (let c = 0; c < pats; c++) { const p = song.patterns[c]; push(p.length / 4 + 1, ...p, NOTE.END, 0, 0, 0); }
      return Uint8Array.from(out);
  }

  function detectSong(bytes) {
      if (!bytes || bytes.length < 4 || bytes[0] !== 0x47 || bytes[1] !== 0x54 || bytes[2] !== 0x53) return null;
      const v = String.fromCharCode(bytes[3]);
      return '2345!'.indexOf(v) >= 0 ? 'GTS' + v : null;
  }

  function validate(song) {
      const latinLen = (s, n, what) => { const t = String(s || ''); if (t.length > n || /[^\x00-\xff]/.test(t)) fail('bad_value', what); };
      latinLen(song.name, LIMITS.nameBytes, 'name'); latinLen(song.author, LIMITS.nameBytes, 'author'); latinLen(song.copyright, LIMITS.nameBytes, 'copyright');
      song.subtunes.forEach((st, s) => st.forEach((v, c) => {
          const where = 'subtune ' + s + ' voice ' + c;
          if (v.list.length > LIMITS.orderEntries) fail('order_too_long', where);
          for (const x of v.list) if (x === ORDER.LOOP) fail('bad_value', where + ' end mark');
          if (v.list.length ? v.restart >= v.list.length : v.restart !== 0) fail('bad_value', where + ' restart');
      }));
      song.patterns.forEach((p, c) => {
          const rows = p.length / 4;
          if (!Number.isInteger(rows) || rows < 1 || rows > LIMITS.rows) fail('pattern_too_long', 'pattern ' + c);
          for (let o = 0; o < p.length; o += 4) {
              if (p[o] < NOTE.FIRST || p[o] > NOTE.KEYON) fail('bad_value', 'note in pattern ' + c);
              if (p[o + 1] > LIMITS.instruments || p[o + 2] > 15) fail('bad_value', 'pattern ' + c);
          }
      });
      for (let i = 1; i <= LIMITS.instruments; i++) latinLen(song.instruments[i].name, LIMITS.instrumentNameBytes, 'instrument ' + i);
      return true;
  }

  // ---- order lists, notes, tempo ---------------------------------------------------------------

  function decodeOrder(byte) {
      const b = byte & 255;
      if (b < ORDER.REPEAT) return { type: 'pattern', value: b };
      if (b < ORDER.TRANSDOWN) return { type: 'repeat', value: b - ORDER.REPEAT };
      if (b < ORDER.LOOP) return { type: 'transpose', value: b - ORDER.TRANSUP };
      return { type: 'invalid', value: b };
  }
  function encodeOrder(e) {
      const v = e.value | 0;
      if (e.type === 'pattern' && v >= 0 && v < LIMITS.patterns) return v;
      if (e.type === 'repeat' && v >= 0 && v <= 15) return ORDER.REPEAT + v;
      if (e.type === 'transpose' && v >= -16 && v <= 14) return ORDER.TRANSUP + v;
      return fail('bad_value', 'order entry');
  }
  // Walks the list like the sequencer (gplay.c 959-1009): transposes are sticky, a repeat applies to the next pattern.
  function patternAt(song, subtune, voice, index) {
      const v = song.subtunes[subtune] && song.subtunes[subtune][voice];
      if (!v || index < 0 || index >= v.list.length) return null;
      let transpose = 0, repeat = 0;
      for (let i = 0; i < v.list.length; i++) {
          const e = decodeOrder(v.list[i]);
          if (e.type === 'transpose') transpose = e.value;
          else if (e.type === 'repeat') repeat = e.value;
          else if (e.type === 'pattern') { if (i >= index) return { pattern: e.value, transpose, repeat }; repeat = 0; }
      }
      return null;
  }
  function isDefaultPattern(p) {
      if (p.length !== LIMITS.defaultRows * 4) return false;
      for (let o = 0; o < p.length; o += 4) if (p[o] !== NOTE.REST || p[o + 1] || p[o + 2] || p[o + 3]) return false;
      return true;
  }
  function referenced(song) {
      const used = new Uint8Array(LIMITS.patterns);
      for (const st of song.subtunes) for (const v of st) for (const x of v.list) if (x < ORDER.REPEAT) used[x] = 1;
      return used;
  }
  function freePattern(song, skip) {
      const used = referenced(song);
      for (let p = 0; p < LIMITS.patterns; p++) if (!used[p] && !(skip && skip.has(p)) && isDefaultPattern(song.patterns[p])) return p;
      return -1;
  }

  const NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  function noteName(byte) {
      if (byte >= NOTE.FIRST && byte <= NOTE.LAST) { const n = byte - NOTE.FIRST; return NAMES[n % 12] + Math.floor(n / 12); }
      if (byte === NOTE.REST) return '...';
      if (byte === NOTE.KEYOFF) return '---';
      if (byte === NOTE.KEYON) return '+++';
      return '???';
  }
  const KEYS = {};
  ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM'].forEach((k, i) => { KEYS[k] = i; });
  ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU'].forEach((k, i) => { KEYS[k] = 12 + i; });
  ['KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'].forEach((k, i) => { KEYS[k] = 24 + i; });
  function noteForKey(code, octave) {
      if (!Object.prototype.hasOwnProperty.call(KEYS, code)) return null;
      const o = Math.max(0, Math.min(7, octave | 0));
      const n = NOTE.FIRST + o * 12 + KEYS[code];
      return n > NOTE.LAST ? null : n;
  }
  const midiToNote = (m) => (Number.isInteger(m) && m >= 12 && m <= 104 ? NOTE.FIRST + m - 12 : null);

  // Command F data: $03-$7F tempo on all voices, $83-$FF current voice only, $00-$01 funktempo (readme line 685).
  function startTempo(song, subtune) {
      for (let v = 0; v < 3; v++) {
          const at = patternAt(song, subtune, v, 0);
          if (!at) continue;
          const p = song.patterns[at.pattern];
          if (p[2] === C.SETTEMPO) { const t = p[3] & 0x7F; return t < 3 ? 6 : t; }
      }
      return 6;
  }
  function setStartTempo(song, subtune, tempo) {
      const t = tempo | 0;
      if (t < 3 || t > 127) fail('bad_value', 'tempo ' + tempo);
      const at = patternAt(song, subtune, 0, 0);
      if (!at) fail('bad_value', 'subtune ' + subtune + ' voice 1 has no pattern');
      const p = song.patterns[at.pattern];
      if (p[2] !== 0 && p[2] !== C.SETTEMPO) fail('no_free_command', 'pattern ' + at.pattern);
      return { type: 'cells', cells: [{ pattern: at.pattern, row: 0, cmd: C.SETTEMPO, data: t }] };
  }

  // ---- plan 2a Task 2 adds instruments, settings, SID header, text files and registers here ----

  // ---- plan 2a Task 3 adds the editor here ----

  return { LIMITS, NOTE, ORDER, TABLE, CMD, PLAYER_OPTIONS, DEFAULT_SETTINGS, SidModelError, emptySong, parse, serialize, validate, detectSong,
      subtuneCount, decodeOrder, encodeOrder, patternAt, freePattern, noteName, noteForKey, midiToNote, startTempo, setStartTempo, instrumentRecord };
});
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node --check ui/js/desktop/apps/synth-studio-sid-model.js
```

Expected: the last line is `synth-studio-sid: all checks passed`, and `node --check` prints nothing.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .
```

`main` is the test script's entry point.
- Expected callers: none, or only the script itself.
- `UNKNOWN` is fine here, because nothing imports this script. Confirm that with `Select-String -Path scripts\*.mjs,package.json -Pattern 'test-synth-studio-sid'`: only `package.json` should match.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-model.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

- Expected: only the two staged files are listed.
- Re-run the command if the result says `partial` or `truncated`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): song model core with GTS2-5 and GTS! parse and GTS5 write" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-model.js scripts/test-synth-studio-sid.mjs
```

---

### Task 2: Model extras (instrument files, settings, SID header, Songlengths, STIL, registers)

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-sid-model.js`: the marker line `// ---- plan 2a Task 2 adds …` and the final `return {…}` (both from Task 1)
- Modify: `scripts/test-synth-studio-sid.mjs`: above `async function p2aRuntime() {`, plus one call above `// p2aRuntime: end of calls`
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Run the shared-file check (it must print `0`). Then insert above `async function p2aRuntime() {`:

```js
function p2aModelExtras() {
    const M = p2aM();
    const s = p2aEdgeSong(M);
    assert.deepEqual(Array.from(M.instrumentRecord(s, 1).subarray(0, 13)), [0x09, 0xA0, 1, 1, 0, 0, 0, 2, 9, 0x4C, 0x65, 0x61, 0x64]);

    const gti = M.serializeInstrument(s, 63);
    assert.equal(String.fromCharCode(...gti.subarray(0, 4)), 'GTI5');
    const parsed = M.parseInstrument(gti);
    assert.equal(parsed.instrument.name, 'F'.repeat(15)); assert.equal(parsed.instrument.gateTimer, 0x82);
    assert.equal(parsed.parts[0].left.length, 252, 'wave part runs to the end of the table');
    assert.equal(parsed.parts[3].left.length, 1, 'speed part is one row');
    assert.equal(parsed.parts[1].left.length, 0); assert.equal(parsed.ident, 'GTI5'); assert.equal(parsed.vibParam, 0);

    const gti3 = p2aBytes('GTI3', 0x09, 0x00, 0, 1, 0, 0, 0, 0x02, 0x80, p2aStr('P', 16), 0, 2, 0x88, 0x10, 0x00, 0x30, 0, 0);
    const p3 = M.parseInstrument(gti3);
    assert.equal(p3.instrument.gateTimer, 0xC2); assert.equal(p3.instrument.firstWave, 0);
    assert.deepEqual(Array.from(p3.parts[1].right), [0x00, 0x60], 'GTI3 pulse speed doubled');
    const gti2 = p2aBytes('GTI2', 0x09, 0x00, 0, 0, 0, 0x05, 0x23, 0x02, 0x09, p2aStr('V', 16), 0, 0, 0);
    const p2 = M.parseInstrument(gti2);
    assert.equal(p2.ident, 'GTI2'); assert.equal(p2.vibParam, 0x23); assert.equal(p2.instrument.vibDelay, 5); assert.equal(p2.parts.length, 4);
    p2aExpectCode(() => M.parseInstrument(p2aBytes('GTI9', 0)), 'unsupported_format');
    p2aExpectCode(() => M.parseInstrument(p2aBytes('GTI5', 1, 2)), 'truncated');

    const st = M.normalizeSettings({ multiplier: 40, adparam: -3, model: 7, playerAddr: 0x1234, zeroPage: 1, playerOptions: 0xFFFF, curve6581: 2000 });
    assert.deepEqual([st.multiplier, st.adparam, st.model, st.playerAddr, st.zeroPage, st.playerOptions, st.curve6581], [16, 0, 1, 0x1200, 2, 0x3F8, 1000]);
    assert.deepEqual(M.normalizeSettings(null), Object.assign({}, M.DEFAULT_SETTINGS));

    const hdr = new Uint8Array(0x7C + 4);
    hdr.set(p2aBytes('PSID', 0x00, 0x02, 0x00, 0x7C, 0x00, 0x00, 0x10, 0x00, 0x10, 0x03, 0x00, 0x03, 0x00, 0x02, 0, 0, 0, 0));
    hdr.set(p2aStr('Tune', 32), 0x16); hdr.set(p2aStr('Me', 32), 0x36); hdr.set(p2aStr('1987 X', 32), 0x56);
    hdr[0x76] = 0x00; hdr[0x77] = 0x24; hdr[0x7A] = 0x42; hdr.set([0x00, 0x10, 0xEA, 0x60], 0x7C);
    const h = M.parseSidHeader(hdr);
    assert.deepEqual([h.magic, h.version, h.dataOffset, h.loadAddress, h.initAddress, h.playAddress, h.songs, h.startSong],
        ['PSID', 2, 0x7C, 0x1000, 0x1000, 0x1003, 3, 2]);
    assert.deepEqual([h.title, h.author, h.released, h.clock, h.models[0], h.sid2Address, h.sid3Address, h.basic, h.musPlayer, h.dataBytes],
        ['Tune', 'Me', '1987 X', 1, 2, 0xD420, 0, false, false, 4]);
    assert.equal(M.parseSidHeader(p2aBytes('ABCD', new Array(130).fill(0))), null);
    p2aExpectCode(() => M.parseSidHeader(hdr.subarray(0, 40)), 'bad_header');

    const sl = M.parseSonglengths('; comment\r\n[Database]\r\n0123456789ABCDEF0123456789abcdef=1:05 0:30.500(G) 12:00\r\n');
    assert.deepEqual(sl.get('0123456789abcdef0123456789abcdef'), [65000, 30500, 720000]);
    const stil = M.parseStil('### header\r\n/MUSICIANS/H/Hubbard_Rob/\r\n  COMMENT: dir\r\n\r\n/MUSICIANS/H/Hubbard_Rob/Commando.sid\r\n  TITLE: Commando\r\n\r\n');
    assert.equal(stil.get('/MUSICIANS/H/Hubbard_Rob/Commando.sid'), '  TITLE: Commando');
    assert.equal(stil.get('/MUSICIANS/H/Hubbard_Rob/'), '  COMMENT: dir');

    const regs = new Uint8Array(96);
    const f = Math.round(440 * 16777216 / 985248);
    regs[0] = f & 255; regs[1] = f >> 8; regs[2] = 0x00; regs[3] = 0x08; regs[4] = 0x41; regs[5] = 0x1A; regs[6] = 0xF3;
    regs[0x15] = 0x05; regs[0x16] = 0x20; regs[0x17] = 0xF3; regs[0x18] = 0x1F;
    const d = M.decodeRegs(regs, 0, 1);
    assert.equal(d.voices[0].note, 0x60 + 57); assert.equal(d.voices[0].pulse, 0x800);
    assert.ok(d.voices[0].wave.pulse && d.voices[0].wave.gate && !d.voices[0].wave.saw);
    assert.deepEqual([d.voices[0].attack, d.voices[0].decay, d.voices[0].sustain, d.voices[0].release], [1, 10, 15, 3]);
    assert.deepEqual([d.filter.cutoff, d.filter.resonance, d.filter.lp, d.filter.voice3off, d.volume], [0x105, 15, true, false, 15]);
    assert.deepEqual(d.filter.route, [true, true, false, false]);
    assert.equal(M.decodeRegs(regs, 0, 2).voices[0].note, 0x60 + 56);

    assert.equal(M.formatMs(65000), '1:05'); assert.equal(M.formatMs(0), '0:00'); assert.equal(M.formatMs(-5), '0:00');
    assert.equal(M.hvscFileName('/MUSICIANS/H/Hubbard_Rob/Commando (v2).sid'), 'musicians__h__hubbard_rob__commando__v2_.sid');
}

```

Then add this line directly above `    // p2aRuntime: end of calls`:

```js
    p2aModelExtras();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: exit code 1 with `TypeError: M.serializeInstrument is not a function`.

- [ ] **Step 3: Implement**

**GitNexus impact.** The model file is new in this plan, so the graph may not know it yet:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "instrumentRecord" --direction upstream --repo .; Select-String -Path ui\js\desktop\apps\*.js -Pattern "SynthStudioSidModel" | Select-Object -ExpandProperty Path -Unique
```

- Expected risk is `UNKNOWN` or LOW.
- The text search must list only `synth-studio-sid-model.js` (no consumer exists yet).

**Code.** Replace the line `  // ---- plan 2a Task 2 adds instruments, settings, SID header, text files and registers here ----` with:

```js
  // ---- instrument files (saveinstrument gsong.c 127-175, loadinstrument 848-1228) ---------------

  function partLen(t, num, pos) { // gettablepartlen, gtable.c 771-787
      if (pos < 0) return 0;
      if (num === TABLE.SPEED) return 1;
      let c = pos;
      for (; c < 255; c++) if (t.left[c] === 0xFF) { c++; break; }
      return c - pos;
  }
  function serializeInstrument(song, slot) {
      const out = [0x47, 0x54, 0x49, 0x35, ...instrumentRecord(song, slot)];
      const ins = song.instruments[slot], ptrs = [ins.wave, ins.pulse, ins.filter, ins.speed];
      for (let c = 0; c < 4; c++) {
          if (!ptrs[c]) { out.push(0); continue; }
          const pos = ptrs[c] - 1, t = song.tables[c], n = partLen(t, c, pos);
          out.push(n, ...t.left.subarray(pos, pos + n), ...t.right.subarray(pos, pos + n));
      }
      return Uint8Array.from(out);
  }
  // Returns {instrument, parts:[{left,right}×4], ident, vibParam}. Table pointers keep the file values
  // (needed for jump relocation); GTI2 vibrato is converted by the importInstrument op (plan 2a).
  function parseInstrument(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      const ident = b.length >= 4 ? String.fromCharCode(b[0], b[1], b[2], b[3]) : '';
      if (!/^GTI[2-5]$/.test(ident)) fail('unsupported_format');
      const r = reader(b);
      const ins = blankInstrument(1, 1);
      let vibParam = 0;
      ins.ad = r.u8(); ins.sr = r.u8(); ins.wave = r.u8(); ins.pulse = r.u8(); ins.filter = r.u8();
      if (ident === 'GTI2') { ins.vibDelay = r.u8(); vibParam = r.u8(); ins.speed = 0; } else { ins.speed = r.u8(); ins.vibDelay = r.u8(); }
      ins.gateTimer = r.u8(); ins.firstWave = r.u8(); ins.name = latin1(r.take(16)).slice(0, LIMITS.instrumentNameChars);
      const parts = [];
      for (let c = 0; c < 4; c++) {
          if (c === 3 && ident === 'GTI2') { parts.push({ left: new Uint8Array(0), right: new Uint8Array(0) }); continue; }
          const n = r.u8();
          parts.push({ left: Uint8Array.from(r.take(n)), right: Uint8Array.from(r.take(n)) });
      }
      const v = ident.charCodeAt(3);
      if (v < 0x34) { const p = parts[1]; for (let c = 0; c < p.left.length; c++) if (p.left[c] < 0x80 && p.right[c]) p.right[c] = Math.max(-128, Math.min(127, (p.right[c] << 24 >> 24) * 2)) & 255; }
      if (v < 0x35) { if (ins.firstWave >= 0x80) { ins.firstWave &= 0x7F; ins.gateTimer |= 0x80; } if (!ins.firstWave) ins.gateTimer |= 0x40; }
      return { instrument: ins, parts, ident, vibParam };
  }

  // ---- settings ---------------------------------------------------------------------------------

  function normalizeSettings(partial) {
      const p = partial || {}, d = DEFAULT_SETTINGS;
      const int = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
      const pick = (k, lo, hi) => (p[k] === undefined || p[k] === null ? d[k] : int(p[k], lo, hi, d[k]));
      const out = { multiplier: pick('multiplier', 0, 16), adparam: pick('adparam', 0, 0xFFFF), clock: pick('clock', 1, 2), model: pick('model', 1, 2),
          fineVibrato: pick('fineVibrato', 0, 1), optimizePulse: pick('optimizePulse', 0, 1), optimizeRealtime: pick('optimizeRealtime', 0, 1),
          curve6581: pick('curve6581', 0, 1000), range6581: pick('range6581', 0, 1000), curve8580: pick('curve8580', 0, 1000),
          playerAddr: pick('playerAddr', 0, 0xFF00) & 0xFF00, zeroPage: pick('zeroPage', 2, 0xFE), playerOptions: pick('playerOptions', 0, 0xFFFF) & 0x3F8 };
      if (p.model !== undefined && (p.model | 0) !== 1 && (p.model | 0) !== 2) out.model = d.model;
      return out;
  }

  // ---- .sid header, Songlengths.md5, STIL.txt -----------------------------------------------------

  function parseSidHeader(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      if (b.length < 4) return null;
      const magic = String.fromCharCode(b[0], b[1], b[2], b[3]);
      if (magic !== 'PSID' && magic !== 'RSID') return null;
      if (b.length < 0x76) fail('bad_header', 'truncated');
      const be16 = (o) => (b[o] << 8) | b[o + 1];
      const version = be16(4), dataOffset = be16(6);
      if (dataOffset > b.length || (version >= 2 && b.length < 0x7C)) fail('bad_header', 'truncated');
      let loadAddress = be16(8), dataStart = dataOffset;
      if (!loadAddress) { if (dataOffset + 2 > b.length) fail('bad_header', 'truncated'); loadAddress = b[dataOffset] | (b[dataOffset + 1] << 8); dataStart += 2; }
      const flags = version >= 2 ? be16(0x76) : 0;
      const addr = (x) => (x ? 0xD000 | (x << 4) : 0);
      return { magic, version, dataOffset, loadAddress, initAddress: be16(0x0A), playAddress: be16(0x0C), songs: be16(0x0E), startSong: be16(0x10),
          speed: ((b[0x12] << 24) | (b[0x13] << 16) | (b[0x14] << 8) | b[0x15]) >>> 0,
          title: latin1(b.subarray(0x16, 0x36)), author: latin1(b.subarray(0x36, 0x56)), released: latin1(b.subarray(0x56, 0x76)),
          flags, clock: (flags >> 2) & 3, models: [(flags >> 4) & 3, (flags >> 6) & 3, (flags >> 8) & 3],
          sid2Address: version >= 3 ? addr(b[0x7A]) : 0, sid3Address: version >= 4 ? addr(b[0x7B]) : 0,
          basic: magic === 'RSID' && !!(flags & 2), musPlayer: !!(flags & 1), dataBytes: b.length - dataStart };
  }
  function parseSonglengths(text) {
      const out = new Map();
      for (const raw of String(text || '').replace(/\r\n/g, '\n').split('\n')) {
          const line = raw.trim();
          if (!line || line[0] === ';' || line[0] === '[') continue;
          const m = /^([0-9a-fA-F]{32})=(.*)$/.exec(line);
          if (!m) continue;
          const ms = [];
          for (const tok of m[2].trim().split(/\s+/)) {
              const t = /^(\d+):(\d{1,2})(?:\.(\d{1,3}))?/.exec(tok);
              if (t) ms.push((+t[1] * 60 + +t[2]) * 1000 + (t[3] ? +t[3].padEnd(3, '0') : 0));
          }
          out.set(m[1].toLowerCase(), ms);
      }
      return out;
  }
  function parseStil(text) {
      const out = new Map();
      let key = null, body = [];
      const flush = () => { if (key) out.set(key, body.join('\n').replace(/\s+$/, '')); key = null; body = []; };
      for (const line of String(text || '').replace(/\r\n/g, '\n').split('\n')) {
          if (line[0] === '#') continue;
          if (line[0] === '/') { flush(); key = line.trim(); continue; }
          if (!line.trim()) { flush(); continue; }
          if (key) body.push(line);
      }
      flush();
      return out;
  }

  // ---- registers ---------------------------------------------------------------------------------

  function decodeRegs(regs96, sid, clock) {
      const r = regs96.subarray((sid | 0) * 32, (sid | 0) * 32 + 32);
      const clockHz = clock === 2 ? 1022727 : 985248;
      const voices = [];
      for (let v = 0; v < 3; v++) {
          const o = v * 7, freq = r[o] | (r[o + 1] << 8), ctrl = r[o + 4];
          const hz = freq * clockHz / 16777216;
          let note = null;
          if (hz > 0) { const n = Math.round(57 + 12 * Math.log2(hz / 440)); if (n >= 0 && n < LIMITS.notes - 3) note = NOTE.FIRST + n; }
          voices.push({ freq, hz, note, pulse: r[o + 2] | ((r[o + 3] & 0x0F) << 8),
              wave: { tri: !!(ctrl & 0x10), saw: !!(ctrl & 0x20), pulse: !!(ctrl & 0x40), noise: !!(ctrl & 0x80), test: !!(ctrl & 8), ring: !!(ctrl & 4), sync: !!(ctrl & 2), gate: !!(ctrl & 1) },
              attack: r[o + 5] >> 4, decay: r[o + 5] & 15, sustain: r[o + 6] >> 4, release: r[o + 6] & 15 });
      }
      return { voices, filter: { cutoff: (r[0x15] & 7) | (r[0x16] << 3), resonance: r[0x17] >> 4, route: [!!(r[0x17] & 1), !!(r[0x17] & 2), !!(r[0x17] & 4), !!(r[0x17] & 8)],
          lp: !!(r[0x18] & 0x10), bp: !!(r[0x18] & 0x20), hp: !!(r[0x18] & 0x40), voice3off: !!(r[0x18] & 0x80) }, volume: r[0x18] & 15 };
  }
  function formatMs(ms) { const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  const hvscFileName = (path) => String(path || '').replace(/^\//, '').toLowerCase().split('/').join('__').replace(/[^a-z0-9._-]/g, '_');
```

Then replace the final `return {…};` statement with:

```js
  return { LIMITS, NOTE, ORDER, TABLE, CMD, PLAYER_OPTIONS, DEFAULT_SETTINGS, SidModelError, emptySong, parse, serialize, validate, detectSong,
      subtuneCount, decodeOrder, encodeOrder, patternAt, freePattern, noteName, noteForKey, midiToNote, startTempo, setStartTempo, instrumentRecord,
      parseInstrument, serializeInstrument, normalizeSettings, parseSidHeader, parseSonglengths, parseStil, decodeRegs, formatMs, hvscFileName };
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node --check ui/js/desktop/apps/synth-studio-sid-model.js
```

Expected: `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-model.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

- Expected: the two files are listed.
- Re-run on `partial` or `truncated`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): instrument files, settings, SID header, Songlengths, STIL and register decoding" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-model.js scripts/test-synth-studio-sid.mjs
```

---

### Task 3: Editor (ops, syncs, undo/redo)

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-sid-model.js`: the marker `// ---- plan 2a Task 3 adds the editor here ----` and the final `return {…}`
- Modify: `scripts/test-synth-studio-sid.mjs`: above `async function p2aRuntime() {`, plus one call
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Run the shared-file check. Then insert above `async function p2aRuntime() {`:

```js
function p2aEditor() {
    const M = p2aM();
    const ed = M.createEditor(M.emptySong());
    assert.equal(ed.modified, false); assert.equal(ed.canUndo(), false);

    let syncs = ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 2, note: 0x90, instr: 1 }, { pattern: 0, row: 3, cmd: 15, data: 6 }] });
    assert.equal(syncs.length, 1); assert.equal(syncs[0].type, 'cells');
    assert.deepEqual(Array.from(syncs[0].list), [0, 2, 0x90, 1, 0, 0, 0, 3, 0xBD, 0, 15, 6]);
    assert.equal(ed.modified, true);
    const undo = ed.undo();
    assert.deepEqual(Array.from(undo[0].list), [0, 2, 0xBD, 0, 0, 0, 0, 3, 0xBD, 0, 0, 0]);
    assert.equal(ed.song.patterns[0][8], 0xBD); assert.equal(ed.modified, false);
    assert.deepEqual(Array.from(ed.redo()[0].list.subarray(0, 6)), [0, 2, 0x90, 1, 0, 0]);
    p2aExpectCode(() => ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 64, note: 0x90 }] }), 'bad_value');
    p2aExpectCode(() => ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x10 }] }), 'bad_value');

    syncs = ed.apply({ type: 'insertRow', pattern: 0, row: 1 });
    assert.equal(ed.song.patterns[0][12], 0x90, 'row 2 moved to 3'); assert.equal(ed.song.patterns[0].length, 256);
    assert.equal(syncs[0].list.length, 63 * 6);
    ed.apply({ type: 'deleteRow', pattern: 0, row: 1 });
    assert.equal(ed.song.patterns[0][8], 0x90); assert.equal(ed.song.patterns[0][252], 0xBD);

    const before = ed.song.patterns[0];
    assert.deepEqual(ed.apply({ type: 'patternRows', pattern: 0, rows: 32 }), [{ type: 'reload' }]);
    assert.equal(ed.song.patterns[0].length, 128); assert.notEqual(ed.song.patterns[0], before);
    assert.deepEqual(ed.undo(), [{ type: 'reload' }]); assert.equal(ed.song.patterns[0], before);
    p2aExpectCode(() => ed.apply({ type: 'patternRows', pattern: 0, rows: 129 }), 'pattern_too_long');

    syncs = ed.apply({ type: 'order', subtune: 0, voice: 1, list: [1, 0xD1, 3], restart: 2 });
    assert.deepEqual([syncs[0].type, syncs[0].subtune, syncs[0].voice, Array.from(syncs[0].list), syncs[0].restart], ['order', 0, 1, [1, 0xD1, 3], 2]);
    p2aExpectCode(() => ed.apply({ type: 'order', subtune: 0, voice: 1, list: [208], restart: 0 }), 'bad_value');
    p2aExpectCode(() => ed.apply({ type: 'order', subtune: 0, voice: 1, list: new Array(255).fill(0), restart: 0 }), 'order_too_long');
    p2aExpectCode(() => ed.apply({ type: 'order', subtune: 0, voice: 1, list: [1], restart: 1 }), 'bad_value');

    syncs = ed.apply({ type: 'instrument', slot: 2, ad: 0x33, wave: 1, name: 'A very long instrument name' });
    assert.equal(ed.song.instruments[2].name, 'A very long ins'); assert.equal(syncs[0].slot, 2); assert.equal(syncs[0].record[0], 0x33);
    syncs = ed.apply({ type: 'table', table: 0, entries: [{ index: 0, left: 0x41, right: 0 }, { index: 1, left: 0xFF, right: 0 }] });
    assert.deepEqual(Array.from(syncs[0].list), [0, 0, 0x41, 0, 0, 1, 0xFF, 0]);

    // insertTableRow / deleteTableRow move pointers like gtable.c inserttable(mode 0) / deletetable.
    const t = M.createEditor(M.emptySong());
    t.apply({ type: 'table', table: 0, entries: [{ index: 0, left: 0x41, right: 0 }, { index: 1, left: 0x21, right: 0 }, { index: 2, left: 0xFF, right: 2 }] });
    t.apply({ type: 'instrument', slot: 1, wave: 2 }); t.apply({ type: 'instrument', slot: 2, wave: 1 });
    t.apply({ type: 'cells', cells: [{ pattern: 0, row: 0, cmd: 8, data: 3 }] });
    assert.deepEqual(t.apply({ type: 'insertTableRow', table: 0, index: 1 }), [{ type: 'reload' }]);
    assert.deepEqual([t.song.instruments[1].wave, t.song.instruments[2].wave, t.song.tables[0].right[3], t.song.patterns[0][3]], [3, 1, 3, 4]);
    assert.deepEqual(Array.from(t.song.tables[0].left.subarray(0, 4)), [0x41, 0, 0x21, 0xFF]);
    t.apply({ type: 'deleteTableRow', table: 0, index: 1 });
    assert.deepEqual([t.song.instruments[1].wave, t.song.tables[0].right[2], t.song.patterns[0][3]], [2, 2, 3]);
    const full = M.createEditor(M.emptySong());
    full.apply({ type: 'table', table: 1, entries: [{ index: 254, left: 1, right: 1 }] });
    p2aExpectCode(() => full.apply({ type: 'insertTableRow', table: 1, index: 0 }), 'table_full');

    // importInstrument appends the parts at the table ends and relocates jumps (loadinstrument).
    const src = M.emptySong();
    src.tables[0].left.set([0x11, 0x41, 0xFF]); src.tables[0].right.set([0, 0, 2]);
    src.instruments[1] = Object.assign(src.instruments[1], { ad: 0x0A, wave: 2, name: 'Imp' });
    const gti = M.serializeInstrument(src, 1);
    const im = M.createEditor(M.emptySong());
    im.apply({ type: 'table', table: 0, entries: [{ index: 0, left: 0x81, right: 0 }, { index: 1, left: 0xFF, right: 0 }] });
    assert.deepEqual(im.apply({ type: 'importInstrument', slot: 5, bytes: gti }), [{ type: 'reload' }]);
    assert.equal(im.song.instruments[5].wave, 3); assert.equal(im.song.instruments[5].name, 'Imp');
    assert.deepEqual(Array.from(im.song.tables[0].left.subarray(2, 4)), [0x41, 0xFF]); assert.equal(im.song.tables[0].right[3], 3);
    im.undo(); assert.equal(im.song.instruments[5].wave, 0); assert.equal(im.song.tables[0].left[2], 0);

    const cp = M.createEditor(M.emptySong());
    cp.apply({ type: 'cells', cells: [{ pattern: 1, row: 0, note: 0x70 }] });
    cp.apply({ type: 'copyPattern', from: 1, to: 9 });
    assert.equal(cp.song.patterns[9][0], 0x70); assert.notEqual(cp.song.patterns[9], cp.song.patterns[1]);
    syncs = cp.apply({ type: 'clearPattern', pattern: 9 });
    assert.equal(syncs[0].type, 'cells'); assert.equal(cp.song.patterns[9][0], 0xBD);

    const sub = M.createEditor(M.emptySong());
    assert.deepEqual(sub.apply({ type: 'addSubtune' }), [{ type: 'reload' }]);
    assert.equal(M.subtuneCount(sub.song), 2);
    assert.deepEqual(sub.song.subtunes[1].map((v) => v.list[0]), [3, 4, 5]);
    sub.apply({ type: 'addSubtune' });
    sub.apply({ type: 'removeSubtune', subtune: 0 });
    assert.deepEqual(sub.song.subtunes[0].map((v) => v.list[0]), [3, 4, 5]); assert.equal(M.subtuneCount(sub.song), 2);
    sub.apply({ type: 'removeSubtune', subtune: 0 });
    p2aExpectCode(() => sub.apply({ type: 'removeSubtune', subtune: 0 }), 'last_subtune');

    const nm = M.createEditor(M.emptySong());
    assert.deepEqual(nm.apply({ type: 'names', name: 'X'.repeat(40), author: 'Me' }), []);
    assert.equal(nm.song.name.length, 31); assert.equal(nm.modified, true);
    nm.markSaved(); assert.equal(nm.modified, false);
    const b = nm.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x61 }] }, { type: 'cells', cells: [{ pattern: 0, row: 1, note: 0x62 }] }] });
    assert.equal(b.length, 1); assert.equal(b[0].list.length, 12);
    assert.deepEqual(nm.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x63 }] }, { type: 'patternRows', pattern: 5, rows: 8 }] }), [{ type: 'reload' }]);
    assert.throws(() => nm.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x64 }] }, { type: 'patternRows', pattern: 5, rows: 0 }] }));
    assert.equal(nm.song.patterns[0][0], 0x63, 'failed batch rolled back');
    assert.deepEqual(nm.replace(M.emptySong()), [{ type: 'reload' }]); assert.equal(nm.canUndo(), false); assert.equal(nm.modified, false);

    const lim = M.createEditor(M.emptySong(), { historyLimit: 2 });
    for (let i = 0; i < 4; i++) lim.apply({ type: 'cells', cells: [{ pattern: 0, row: i, note: 0x70 }] });
    assert.ok(lim.undo() && lim.undo()); assert.equal(lim.undo(), null);
}

```

Then add above `    // p2aRuntime: end of calls`:

```js
    p2aEditor();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: exit code 1 with `TypeError: M.createEditor is not a function`.

- [ ] **Step 3: Implement**

**GitNexus impact.**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "serialize" --direction upstream --repo .
```

- The graph has many unrelated `serialize` symbols. Report the risk.
- `UNKNOWN` or hits outside `synth-studio-sid-*` are unrelated. Confirm with `Select-String -Path ui\js\desktop\apps\*.js -Pattern "SynthStudioSidModel"`, which still shows only the model file.

**Code.** Replace the marker `  // ---- plan 2a Task 3 adds the editor here ----` with:

```js
  // ---- editor -------------------------------------------------------------------------------------

  const INSTR_KEYS = ['ad', 'sr', 'wave', 'pulse', 'filter', 'speed', 'vibDelay', 'gateTimer', 'firstWave'];
  const byte = (v, what) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 255) fail('bad_value', what); return n; };
  const rangeInt = (v, lo, hi, what) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) fail('bad_value', what); return n; };
  const cellRec = (song, p, row) => { const a = song.patterns[p]; return [p, row, a[row * 4], a[row * 4 + 1], a[row * 4 + 2], a[row * 4 + 3]]; };
  const cellsSync = (recs) => ({ type: 'cells', list: Uint8Array.from([].concat(...recs)) });
  const tablesSync = (recs) => ({ type: 'tables', list: Uint8Array.from([].concat(...recs)) });
  const orderSync = (song, s, v) => ({ type: 'order', subtune: s, voice: v, list: Uint8Array.from(song.subtunes[s][v].list), restart: song.subtunes[s][v].restart });
  const RELOAD = () => [{ type: 'reload' }];

  // Copy-on-write snapshot of everything a structural op can touch; '_restore' puts it back (new in plan 2a).
  function snapshotAll(song) {
      return { patterns: song.patterns.slice(), instruments: song.instruments.map((i) => Object.assign({}, i)),
          tables: song.tables.map((t) => ({ left: t.left, right: t.right })), subtunes: song.subtunes.map((st) => st.slice()) };
  }
  function restoreAll(song, snap) {
      const prev = snapshotAll(song);
      song.patterns = snap.patterns.slice(); song.instruments = snap.instruments.map((i) => Object.assign({}, i));
      song.tables = snap.tables.map((t) => ({ left: t.left, right: t.right })); song.subtunes = snap.subtunes.map((st) => st.slice());
      return prev;
  }
  function cloneTables(song) { song.tables = song.tables.map((t) => ({ left: Uint8Array.from(t.left), right: Uint8Array.from(t.right) })); }
  function clonePatterns(song) { song.patterns = song.patterns.map((p) => Uint8Array.from(p)); }

  function checkPatternRow(song, p, row) {
      rangeInt(p, 0, LIMITS.patterns - 1, 'pattern');
      rangeInt(row, 0, song.patterns[p].length / 4 - 1, 'row ' + row + ' of pattern ' + p);
  }

  function opCells(song, cells) {
      const before = [], after = [];
      const list = Array.isArray(cells) ? cells : [];
      for (const c of list) {
          checkPatternRow(song, c.pattern, c.row);
          if (c.note !== undefined) rangeInt(c.note, NOTE.FIRST, NOTE.KEYON, 'note');
          if (c.instr !== undefined) rangeInt(c.instr, 0, LIMITS.instruments, 'instr');
          if (c.cmd !== undefined) rangeInt(c.cmd, 0, 15, 'cmd');
          if (c.data !== undefined) byte(c.data, 'data');
      }
      const touched = new Set();
      for (const c of list) {
          if (!touched.has(c.pattern)) { touched.add(c.pattern); song.patterns[c.pattern] = Uint8Array.from(song.patterns[c.pattern]); }
          before.push(cellRec(song, c.pattern, c.row));
          const a = song.patterns[c.pattern], o = c.row * 4;
          if (c.note !== undefined) a[o] = c.note;
          if (c.instr !== undefined) a[o + 1] = c.instr;
          if (c.cmd !== undefined) a[o + 2] = c.cmd;
          if (c.data !== undefined) a[o + 3] = c.data;
          after.push(cellRec(song, c.pattern, c.row));
      }
      const inverse = { type: 'cells', cells: before.reverse().map((r) => ({ pattern: r[0], row: r[1], note: r[2], instr: r[3], cmd: r[4], data: r[5] })) };
      return { inverse, syncs: list.length ? [cellsSync(after)] : [] };
  }

  function shiftRows(song, p, row, insert) {
      checkPatternRow(song, p, row);
      const a = song.patterns[p], rows = a.length / 4, cells = [];
      for (let r = row; r < rows; r++) {
          const from = insert ? r - 1 : r + 1;
          const src = insert ? (r === row ? null : from) : (from < rows ? from : null);
          const v = src === null ? [NOTE.REST, 0, 0, 0] : Array.from(a.subarray(src * 4, src * 4 + 4));
          cells.push({ pattern: p, row: r, note: v[0], instr: v[1], cmd: v[2], data: v[3] });
      }
      return opCells(song, cells);
  }

  function opOrder(song, op) {
      const s = rangeInt(op.subtune, 0, LIMITS.subtunes - 1, 'subtune'), v = rangeInt(op.voice, 0, 2, 'voice');
      const list = Uint8Array.from(op.list || []);
      if (list.length > LIMITS.orderEntries) fail('order_too_long', String(list.length));
      for (const x of list) if (x === ORDER.LOOP || (x >= LIMITS.patterns && x < ORDER.REPEAT)) fail('bad_value', 'order byte ' + x);
      const restart = Number(op.restart) || 0;
      if (list.length ? !Number.isInteger(restart) || restart < 0 || restart >= list.length : restart !== 0) fail('bad_value', 'restart');
      const old = song.subtunes[s][v];
      song.subtunes[s] = song.subtunes[s].slice();
      song.subtunes[s][v] = { list, restart };
      return { inverse: { type: 'order', subtune: s, voice: v, list: Array.from(old.list), restart: old.restart }, syncs: [orderSync(song, s, v)] };
  }

  function opInstrument(song, op) {
      const slot = rangeInt(op.slot, 1, LIMITS.instruments, 'slot');
      const old = song.instruments[slot], next = Object.assign({}, old), inverse = { type: 'instrument', slot };
      for (const k of INSTR_KEYS) if (op[k] !== undefined) { next[k] = byte(op[k], k); inverse[k] = old[k]; }
      if (op.name !== undefined) {
          const n = clampName(op.name, LIMITS.instrumentNameChars);
          if (/[^\x00-\xff]/.test(n)) fail('bad_value', 'name');
          next.name = n; inverse.name = old.name;
      }
      song.instruments = song.instruments.slice();
      song.instruments[slot] = next;
      return { inverse, syncs: [{ type: 'instrument', slot, record: instrumentRecord(song, slot) }] };
  }

  function opTable(song, op) {
      const t = rangeInt(op.table, 0, 3, 'table');
      const entries = Array.isArray(op.entries) ? op.entries : [];
      for (const e of entries) { rangeInt(e.index, 0, 254, 'index'); byte(e.left, 'left'); byte(e.right, 'right'); }
      const tb = song.tables[t], left = Uint8Array.from(tb.left), right = Uint8Array.from(tb.right), before = [], after = [];
      for (const e of entries) { before.push({ index: e.index, left: left[e.index], right: right[e.index] }); left[e.index] = e.left; right[e.index] = e.right; after.push([t, e.index, e.left, e.right]); }
      song.tables = song.tables.slice();
      song.tables[t] = { left, right };
      return { inverse: { type: 'table', table: t, entries: before.reverse() }, syncs: entries.length ? [tablesSync(after)] : [] };
  }

  // gtable.c pointer fixes shared by insert (mode 0: >= pos) and delete (> pos).
  function shiftPointers(song, num, pos, delta) {
      const hit = (ptr) => (delta > 0 ? ptr - 1 >= pos : ptr - 1 > pos);
      const isRef = (cmd) => (num < TABLE.SPEED ? cmd === C.SETWAVEPTR + num : cmd === C.FUNKTEMPO || (cmd >= C.PORTAUP && cmd <= C.VIBRATO));
      const ptrKey = ['wave', 'pulse', 'filter', 'speed'][num];
      song.instruments = song.instruments.map((ins, i) => (i && ins[ptrKey] && hit(ins[ptrKey]) ? Object.assign({}, ins, { [ptrKey]: (ins[ptrKey] + delta) & 255 }) : ins));
      const W = song.tables[TABLE.WAVE];
      for (let c = 0; c < 255; c++) if (W.left[c] >= 0xF0 && W.left[c] <= 0xFE && isRef(W.left[c] & 15) && hit(W.right[c])) W.right[c] = (W.right[c] + delta) & 255;
      for (const a of song.patterns) for (let o = 0; o < a.length; o += 4) if (isRef(a[o + 2]) && hit(a[o + 3])) a[o + 3] = (a[o + 3] + delta) & 255;
      if (num !== TABLE.SPEED) { const T = song.tables[num]; for (let c = 0; c < 255; c++) if (T.left[c] === 0xFF && hit(T.right[c])) T.right[c] = (T.right[c] + delta) & 255; }
  }
  function insertTable(song, num, pos) {
      const T = song.tables[num];
      if (T.left[254] | T.right[254]) fail('table_full', 'table ' + num);
      shiftPointers(song, num, pos, 1);
      T.left.copyWithin(pos + 1, pos, 254); T.right.copyWithin(pos + 1, pos, 254);
      T.left[pos] = 0; T.right[pos] = 0;
  }
  function deleteTable(song, num, pos) {
      const T = song.tables[num];
      shiftPointers(song, num, pos, -1);
      T.left.copyWithin(pos, pos + 1); T.right.copyWithin(pos, pos + 1);
      T.left[254] = 0; T.right[254] = 0;
  }
  // deleteinstrtable, gtable.c 915-940 (eraseok is never reset between tables, as upstream).
  function deleteInstrTable(song, slot) {
      let eraseOk = true;
      const keys = ['wave', 'pulse', 'filter', 'speed'];
      for (let c = 0; c < 4; c++) {
          const ptr = song.instruments[slot][keys[c]];
          if (!ptr) continue;
          const pos = ptr - 1;
          let len = partLen(song.tables[c], c, pos);
          for (let d = 1; d <= LIMITS.instruments; d++) {
              const q = song.instruments[d][keys[c]];
              if (d !== slot && q && q - 1 >= pos && q - 1 < pos + len) eraseOk = false;
          }
          if (eraseOk) while (len--) deleteTable(song, c, pos);
      }
  }
  // speed-table helper for GTI2 vibrato (makespeedtable with fine vibrato, gtable.c 857-913)
  function speedRow(song, data) {
      if (!data) return 0;
      const l = (data & 0x70) >> 4, r = (((data & 0x0F) << 4) | ((data & 0x80) >> 4)) & 255, S = song.tables[3];
      for (let c = 0; c < 255; c++) if (S.left[c] === l && S.right[c] === r) return c + 1;
      for (let c = 0; c < 255; c++) if (!S.left[c] && !S.right[c]) { S.left[c] = l; S.right[c] = r; return c + 1; }
      return fail('table_full', 'speed table');
  }
  function importInstrument(song, slot, bytes) {
      const gi = parseInstrument(bytes);
      const ins = Object.assign({}, gi.instrument);
      const optr = [ins.wave, ins.pulse, ins.filter, ins.speed];
      song.instruments = song.instruments.slice();
      song.instruments[slot] = Object.assign({}, song.instruments[slot]);
      deleteInstrTable(song, slot);
      const keys = ['wave', 'pulse', 'filter', 'speed'];
      for (let c = 0; c < 4; c++) {
          const part = gi.parts[c], n = part.left.length;
          if (gi.ident === 'GTI2' && c === 3) continue;
          if (!n) { ins[keys[c]] = 0; continue; }
          const start = tableLen(song.tables[c]);
          if (start + n > 255) fail('table_full', 'table ' + c);
          const T = song.tables[c];
          T.left.set(part.left, start); T.right.set(part.right, start);
          if (c !== TABLE.SPEED) for (let d = start; d < start + n; d++) if (T.left[d] === 0xFF && T.right[d]) T.right[d] = (T.right[d] - optr[c] + start + 1) & 255;
          ins[keys[c]] = start + 1;
      }
      if (gi.ident === 'GTI2') ins.speed = speedRow(song, gi.vibParam);
      song.instruments[slot] = ins;
  }

  function structural(song, fn) {
      const snap = snapshotAll(song);
      cloneTables(song); clonePatterns(song);
      try { fn(); } catch (err) { restoreAll(song, snap); throw err; }
      return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
  }

  function run(song, op) {
      switch (op && op.type) {
          case 'cells': return opCells(song, op.cells);
          case 'insertRow': return shiftRows(song, op.pattern, op.row, true);
          case 'deleteRow': return shiftRows(song, op.pattern, op.row, false);
          case 'patternRows': {
              const p = rangeInt(op.pattern, 0, LIMITS.patterns - 1, 'pattern');
              const rows = Number(op.rows);
              if (!Number.isInteger(rows) || rows < 1 || rows > LIMITS.rows) fail('pattern_too_long', String(op.rows));
              const old = song.patterns[p], next = defaultPattern(rows);
              next.set(old.subarray(0, Math.min(old.length, next.length)));
              song.patterns = song.patterns.slice(); song.patterns[p] = next;
              return { inverse: { type: '_restore', snap: Object.assign(snapshotAll(song), { patterns: Object.assign(song.patterns.slice(), { [p]: old }) }) }, syncs: RELOAD() };
          }
          case 'order': return opOrder(song, op);
          case 'instrument': return opInstrument(song, op);
          case 'importInstrument': { const slot = rangeInt(op.slot, 1, LIMITS.instruments, 'slot'); return structural(song, () => importInstrument(song, slot, op.bytes)); }
          case 'table': return opTable(song, op);
          case 'insertTableRow': case 'deleteTableRow': {
              const t = rangeInt(op.table, 0, 3, 'table'), i = rangeInt(op.index, 0, 254, 'index');
              return structural(song, () => (op.type === 'insertTableRow' ? insertTable(song, t, i) : deleteTable(song, t, i)));
          }
          case 'copyPattern': {
              const from = rangeInt(op.from, 0, LIMITS.patterns - 1, 'from'), to = rangeInt(op.to, 0, LIMITS.patterns - 1, 'to');
              const snap = snapshotAll(song);
              song.patterns = song.patterns.slice(); song.patterns[to] = Uint8Array.from(song.patterns[from]);
              return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
          }
          case 'clearPattern': {
              const p = rangeInt(op.pattern, 0, LIMITS.patterns - 1, 'pattern'), cells = [];
              for (let r = 0; r < song.patterns[p].length / 4; r++) cells.push({ pattern: p, row: r, note: NOTE.REST, instr: 0, cmd: 0, data: 0 });
              return opCells(song, cells);
          }
          case 'addSubtune': {
              const at = subtuneCount(song);
              if (at >= LIMITS.subtunes) fail('too_many_subtunes');
              const skip = new Set(), picks = [];
              for (let v = 0; v < 3; v++) { const p = freePattern(song, skip); if (p < 0) fail('no_free_pattern'); skip.add(p); picks.push(p); }
              const snap = snapshotAll(song);
              song.subtunes = song.subtunes.slice();
              song.subtunes[at] = picks.map((p) => ({ list: Uint8Array.of(p), restart: 0 }));
              return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
          }
          case 'removeSubtune': {
              const count = subtuneCount(song), s = rangeInt(op.subtune, 0, LIMITS.subtunes - 1, 'subtune');
              if (count <= 1) fail('last_subtune');
              const snap = snapshotAll(song);
              const list = song.subtunes.slice();
              list.splice(s, 1);
              list.push([0, 1, 2].map(() => ({ list: new Uint8Array(0), restart: 0 })));
              song.subtunes = list;
              return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
          }
          case 'names': {
              const inverse = { type: 'names' };
              for (const k of ['name', 'author', 'copyright']) if (op[k] !== undefined) {
                  const v = clampName(op[k], LIMITS.nameChars);
                  if (/[^\x00-\xff]/.test(v)) fail('bad_value', k);
                  inverse[k] = song[k]; song[k] = v;
              }
              return { inverse, syncs: [] };
          }
          case '_restore': { const prev = restoreAll(song, op.snap); return { inverse: { type: '_restore', snap: prev }, syncs: RELOAD() }; }
          case 'batch': {
              const done = [];
              try { for (const sub of op.ops || []) done.push(run(song, sub)); } catch (err) { for (let i = done.length - 1; i >= 0; i--) run(song, done[i].inverse); throw err; }
              return { inverse: { type: 'batch', ops: done.map((d) => d.inverse).reverse() }, syncs: mergeSyncs([].concat(...done.map((d) => d.syncs))) };
          }
          default: return fail('bad_value', 'op ' + (op && op.type));
      }
  }

  // Any reload collapses to one reload; neighbouring cells/tables syncs merge into one message.
  function mergeSyncs(list) {
      if (list.some((s) => s.type === 'reload')) return RELOAD();
      const out = [];
      for (const s of list) {
          const last = out[out.length - 1];
          if (last && last.type === s.type && (s.type === 'cells' || s.type === 'tables')) {
              const m = new Uint8Array(last.list.length + s.list.length); m.set(last.list); m.set(s.list, last.list.length); last.list = m;
          } else out.push(s);
      }
      return out;
  }

  function createEditor(initial, opts) {
      const limit = Math.max(1, (opts && opts.historyLimit) || 200);
      let song = initial, undoStack = [], redoStack = [], counter = 0, current = 0, saved = 0;
      const step = (entry, from, to) => {
          const r = run(song, entry.inverse);
          to.push({ inverse: r.inverse, id: entry.id });
          current = from.length ? from[from.length - 1].id : 0;
          return r.syncs;
      };
      return {
          get song() { return song; },
          apply(op) {
              const r = run(song, op);
              const id = ++counter;
              undoStack.push({ inverse: r.inverse, id, prev: current });
              if (undoStack.length > limit) undoStack.shift();
              redoStack = [];
              current = id;
              return r.syncs;
          },
          undo() {
              const e = undoStack.pop();
              if (!e) return null;
              const r = run(song, e.inverse);
              redoStack.push({ inverse: r.inverse, id: e.id, prev: e.prev });
              current = e.prev;
              return r.syncs;
          },
          redo() {
              const e = redoStack.pop();
              if (!e) return null;
              const r = run(song, e.inverse);
              undoStack.push({ inverse: r.inverse, id: e.id, prev: e.prev });
              current = e.id;
              return r.syncs;
          },
          canUndo() { return undoStack.length > 0; },
          canRedo() { return redoStack.length > 0; },
          get modified() { return current !== saved; },
          markSaved() { saved = current; },
          replace(next) { song = next; undoStack = []; redoStack = []; current = saved = ++counter; return RELOAD(); },
          _step: step
      };
  }
```

Then replace the final `return {…};` with:

```js
  return { LIMITS, NOTE, ORDER, TABLE, CMD, PLAYER_OPTIONS, DEFAULT_SETTINGS, SidModelError, emptySong, parse, serialize, validate, detectSong,
      subtuneCount, decodeOrder, encodeOrder, patternAt, freePattern, noteName, noteForKey, midiToNote, startTempo, setStartTempo, instrumentRecord,
      parseInstrument, serializeInstrument, normalizeSettings, parseSidHeader, parseSonglengths, parseStil, decodeRegs, formatMs, hvscFileName, createEditor };
```

Notes on this code:
- `_step` is internal and unused. Remove it if the reviewer prefers; the tests do not use it.
- The `patternRows` inverse snapshot keeps the old pattern object, so undo restores that same reference (the test checks this).

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node --check ui/js/desktop/apps/synth-studio-sid-model.js; (Get-Content ui/js/desktop/apps/synth-studio-sid-model.js).Count
```

Expected:
- `synth-studio-sid: all checks passed`;
- a line count of about 900. Report it; see the controller notes.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-model.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): song editor with ops, syncs and undo" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-model.js scripts/test-synth-studio-sid.mjs
```

---

### Task 4: Engine oracle (model against `goat.wasm`)

**Files:**
- Modify: `scripts/test-synth-studio-sid.mjs`: above `async function p2aRuntime() {`, plus one call
- Test: `scripts/test-synth-studio-sid.mjs`

This task adds tests only. It needs `ui/js/vendor/sid/goat.wasm` and `ui/js/desktop/apps/synth-studio-sid-abi.js` from plan 1. If either is missing, it prints a skip line.

- [ ] **Step 1: Write the failing test**

Run the shared-file check. Then insert above `async function p2aRuntime() {`:

```js
const P2A_ABI_FILE = 'ui/js/desktop/apps/synth-studio-sid-abi.js';
const p2aAbi = () => (fs.existsSync(P2A_ABI_FILE) ? loadUmd(P2A_ABI_FILE) : null);
const p2aWasm = (name) => { const f = 'ui/js/vendor/sid/' + name + '.wasm'; return fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : null; };
const p2aSkip = (what) => console.log('synth-studio-sid: skip ' + what);

// A non-silent song: instrument 1 = sawtooth, C-4 on voice 1 at row 0.
function p2aToneSong(M) {
    const s = M.emptySong();
    s.instruments[1] = Object.assign(s.instruments[1], { ad: 0x00, sr: 0xF0, wave: 1, name: 'Saw' });
    s.tables[0].left.set([0x21, 0xFF]); s.tables[0].right.set([0x00, 0x00]);
    s.patterns[0][0] = 0x90; s.patterns[0][1] = 1;
    return s;
}

function p2aOracle() {
    const M = p2aM(), A = p2aAbi(), goat = p2aWasm('goat');
    if (!A || !goat) { p2aSkip('engine oracle (goat.wasm or synth-studio-sid-abi.js missing; plan 1)'); return; }
    const mod = new WebAssembly.Module(goat);
    const fresh = () => { const eng = A.instantiateSync(mod); return { eng, h: eng.create(44100) }; };
    const fixtures = { empty: M.serialize(M.emptySong()), edge: M.serialize(p2aEdgeSong(M)), tone: M.serialize(p2aToneSong(M)),
        gts4: p2aGts('GTS4'), gts3: p2aGts('GTS3', { pulseRow: [0x10, 0xF0] }), gts2: p2aGts2(), gts1: p2aGts1() };
    for (const [name, bytes] of Object.entries(fixtures)) {
        const { eng, h } = fresh();
        eng.loadSong(h, bytes);
        assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(M.serialize(M.parse(bytes))), 'oracle ' + name);
        eng.destroy(h);
    }
    // Sync oracle: every editor sync applied to a live engine leaves it equal to the model.
    const { eng, h } = fresh();
    const ed = M.createEditor(M.parse(fixtures.edge));
    eng.loadSong(h, fixtures.edge);
    const applySyncs = (syncs) => {
        for (const s of syncs || []) {
            if (s.type === 'cells') for (let i = 0; i < s.list.length; i += 6) eng.setCell(h, ...s.list.subarray(i, i + 6));
            else if (s.type === 'tables') for (let i = 0; i < s.list.length; i += 4) eng.setTable(h, ...s.list.subarray(i, i + 4));
            else if (s.type === 'order') eng.setOrder(h, s.subtune, s.voice, s.list, s.restart);
            else if (s.type === 'instrument') eng.setInstrument(h, s.slot, s.record);
            else if (s.type === 'reload') eng.loadSong(h, M.serialize(ed.song));
        }
    };
    const ops = [
        { type: 'cells', cells: [{ pattern: 3, row: 5, note: 0x95, instr: 2, cmd: 1, data: 3 }] },
        { type: 'insertRow', pattern: 207, row: 2 }, { type: 'deleteRow', pattern: 3, row: 0 },
        { type: 'order', subtune: 0, voice: 1, list: [1, 0xD3, 6, 0xF1, 1], restart: 4 },
        { type: 'instrument', slot: 7, ad: 0x12, sr: 0x34, wave: 2, name: 'Seven' },
        { type: 'table', table: 2, entries: [{ index: 0, left: 0x90, right: 0x40 }, { index: 1, left: 0xFF, right: 0 }] },
        { type: 'patternRows', pattern: 4, rows: 20 }, { type: 'insertTableRow', table: 1, index: 1 },
        { type: 'clearPattern', pattern: 207 }, { type: 'addSubtune' }, { type: 'names', name: 'Renamed' }
    ];
    for (const op of ops) {
        applySyncs(ed.apply(op));
        if (op.type === 'names') eng.loadSong(h, M.serialize(ed.song));
        assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(M.serialize(ed.song)), 'sync oracle ' + op.type);
    }
    while (ed.canUndo()) applySyncs(ed.undo());
    eng.loadSong(h, M.serialize(ed.song));
    assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(fixtures.edge), 'undo back to the start');
    eng.destroy(h);

    const zip = process.env.AURAGO_SID_CACHE || ((process.env.USERPROFILE || process.env.HOME || '') + '/.cache/aurago-sid-wasm/dl');
    const examples = fs.existsSync(zip + '/examples') ? fs.readdirSync(zip + '/examples').filter((f) => /\.sng$/i.test(f)) : [];
    if (!examples.length) p2aSkip('GoatTracker examples (unpacked cache examples/ missing)');
    for (const f of examples) {
        const once = M.serialize(M.parse(new Uint8Array(fs.readFileSync(zip + '/examples/' + f))));
        assert.deepEqual(Array.from(M.serialize(M.parse(once))), Array.from(once), 'stable re-parse ' + f);
    }
}

```

Then add above `    // p2aRuntime: end of calls`:

```js
    p2aOracle();
```

- [ ] **Step 2: Run it and see it fail**

The model already exists, so with plan 1 merged this test runs straight away. "See it fail" here means checking that a broken model is caught. In `p2aOracle` only, temporarily change `fixtures.gts1` to `p2aGts('GTS4', { firstWave: 0 })`, then run:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected:
- with `goat.wasm` present, it passes. The change still gives a valid file, which shows the oracle accepts every legal GTS4.
- Now set `M.serialize(M.parse(bytes))` to `M.serialize(M.emptySong())` for one run. That must fail with `AssertionError … oracle edge`.
- Revert both changes.
- Without `goat.wasm`: `synth-studio-sid: skip engine oracle (…)`.

- [ ] **Step 3: Implement**

No production code: this task only adds tests.
- If an `oracle <name>` assertion fails for real, the model port is wrong, not the engine.
- Fix `parse`/`serialize` in `synth-studio-sid-model.js` against the cited gsong.c lines, then re-run.
- Before any such fix, run the impact step:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "parse" --direction upstream --repo .
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: `synth-studio-sid: all checks passed`, plus a skip line for each missing optional input.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "test(sid): engine oracle for the song model and editor syncs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs
```

If Step 3 changed the model, add `ui/js/desktop/apps/synth-studio-sid-model.js` to both the `git add` and the commit pathspec.

---

### Task 5: Render worker

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-worker.js`
- Modify: `scripts/test-synth-studio-sid.mjs`: above `async function p2aRuntime() {`, plus one call
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Run the shared-file check. Then insert above `async function p2aRuntime() {`:

```js
function p2aWorkerScope(A) {
    const posted = [];
    const self = { postMessage: (m, t) => posted.push(m), importScripts: () => { self.SynthStudioSidAbi = A; }, close: () => { self.closed = true; } };
    new Function('self', fs.readFileSync('ui/js/desktop/apps/synth-studio-sid-worker.js', 'utf8'))(self);
    const send = (m) => { posted.length = 0; self.onmessage({ data: m }); return posted.slice(); };
    return { self, send };
}

function p2aWorker() {
    const M = p2aM(), A = p2aAbi(), goat = p2aWasm('goat'), gx = p2aWasm('goatexport'), sp = p2aWasm('sidplay');
    if (!A) { p2aSkip('worker (synth-studio-sid-abi.js missing; plan 1)'); return; }
    const { self, send } = p2aWorkerScope(A);
    assert.equal(self.SynthStudioSidWorker.RATE, 44100);
    assert.equal(send({ type: 'render', id: 1, engine: 'goat', bytes: new Uint8Array(4), lengthMs: 10 })[0].code, 20, 'before init');
    assert.equal(send({ type: 'init', abiUrl: '/x.js' })[0].type, 'ready');
    assert.equal(send({ type: 'render', id: 2, engine: 'goat', bytes: new Uint8Array(4), lengthMs: 10 })[0].code, 20, 'engine not sent');
    assert.equal(send({ type: 'export', id: 3, bytes: new Uint8Array(4), format: 'sid' })[0].code, 10, 'goatexport never sent');
    const bad = send({ type: 'engine', engine: 'goat', bytes: new Uint8Array([0, 97, 115, 109]) })[0];
    assert.deepEqual([bad.type, bad.id, bad.code, bad.engine], ['failed', null, 10, 'goat']);
    if (!goat) { p2aSkip('worker goat checks (goat.wasm missing)'); return; }
    assert.deepEqual(send({ type: 'engine', engine: 'goat', bytes: goat })[0], { type: 'engineReady', engine: 'goat' });
    const tone = M.serialize(p2aToneSong(M));
    const r1 = send({ type: 'render', id: 4, engine: 'goat', bytes: tone, subtune: 0, lengthMs: 500 })[0];
    assert.equal(r1.type, 'rendered'); assert.equal(r1.frames, 22050); assert.equal(r1.rate, 44100);
    const wav = new Uint8Array(r1.wav), dv = new DataView(r1.wav);
    assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF'); assert.equal(dv.getUint32(24, true), 44100); assert.equal(dv.getUint32(40, true), 22050 * 4);
    let loud = 0; for (let i = 44; i < wav.length; i += 2) loud = Math.max(loud, Math.abs(dv.getInt16(i, true)));
    assert.ok(loud > 100, 'goat render is not silent');
    const r2 = send({ type: 'render', id: 5, engine: 'goat', bytes: tone, subtune: 0, lengthMs: 500 })[0];
    assert.deepEqual(new Uint8Array(r2.wav), wav, 'fresh instance per request is deterministic');
    const r3 = send({ type: 'render', id: 6, engine: 'goat', bytes: tone, lengthMs: 500, skipMs: 100 })[0];
    assert.equal(r3.frames, 17640);
    assert.deepEqual(new Uint8Array(r3.wav).subarray(44), wav.subarray(44 + 4410 * 4), 'skip renders the same tail');
    assert.equal(send({ type: 'render', id: 7, engine: 'goat', bytes: new Uint8Array(40), lengthMs: 100 })[0].code, 30);
    assert.equal(send({ type: 'render', id: 8, engine: 'goat', bytes: tone, lengthMs: 0 })[0].code, 31);
    const len1 = send({ type: 'songLength', id: 9, bytes: tone, subtune: 0, ctl: A.goatCtl(M.DEFAULT_SETTINGS) })[0];
    assert.equal(len1.type, 'songLength'); assert.ok(len1.ms > 0 && len1.ms <= 900000);
    assert.equal(send({ type: 'songLength', id: 10, bytes: tone, subtune: 0, ctl: [] })[0].ms, len1.ms);
    if (!gx) { p2aSkip('worker export (goatexport.wasm missing)'); return; }
    assert.equal(send({ type: 'engine', engine: 'goatexport', bytes: gx })[0].type, 'engineReady');
    const ex = send({ type: 'export', id: 11, bytes: tone, format: 'sid', ctl: A.goatCtl(M.DEFAULT_SETTINGS), playerAddr: 0x1000, zeroPage: 0xFC, playerOptions: 0 })[0];
    assert.equal(ex.type, 'exported');
    const sid = new Uint8Array(ex.bytes);
    assert.equal(String.fromCharCode(...sid.subarray(0, 4)), 'PSID');
    const exBad = send({ type: 'export', id: 12, bytes: new Uint8Array(40), format: 'sid', ctl: [] })[0];
    assert.deepEqual([exBad.type, exBad.code, exBad.engineCode], ['failed', 31, -7]); assert.equal(typeof exBad.message, 'string');
    if (!sp) { p2aSkip('worker sidplay checks (sidplay.wasm missing)'); return; }
    assert.equal(send({ type: 'engine', engine: 'sidplay', bytes: sp, roms: null })[0].type, 'engineReady');
    const info = send({ type: 'info', id: 13, engine: 'sidplay', bytes: sid, name: 'song.sid' })[0];
    assert.equal(info.type, 'info'); assert.ok(info.info.subtunes >= 1); assert.match(String(info.info.md5), /^[0-9a-f]{32}$/);
    const rs = send({ type: 'render', id: 14, engine: 'sidplay', bytes: sid, name: 'song.sid', lengthMs: 500 })[0];
    const rdv = new DataView(rs.wav); let peak = 0; for (let i = 44; i < rs.wav.byteLength; i += 2) peak = Math.max(peak, Math.abs(rdv.getInt16(i, true)));
    assert.ok(peak > 100, 'exported .sid plays in sidplay');
    send({ type: 'close' }); assert.equal(self.closed, true);
}

```

Then add above `    // p2aRuntime: end of calls`:

```js
    p2aWorker();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: exit code 1 with `ENOENT … synth-studio-sid-worker.js`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-worker.js`:

```js
// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-worker.js
// Synth Studio SID: classic render Worker (plan 0 contract d). Every request runs on a fresh engine
// instance and handle, then destroys them, so renders are byte-identical.
//   main -> worker: init{abiUrl} engine{engine, module|bytes, roms?}
//                   render{id, engine, bytes, name?, companion?, subtune, lengthMs, skipMs, ctl}
//                   info{id, engine, bytes, name?, companion?} export{id, bytes, format, ctl, playerAddr, zeroPage, playerOptions}
//                   songLength{id, bytes, subtune, ctl} close
//   worker -> main: ready{} engineReady{engine} rendered{id, wav, frames, rate, info} info{id, info}
//                   exported{id, bytes} songLength{id, ms} failed{id, code, engineCode, engine?, message?}
// Codes: 10 engine/ABI (export: goatexport never sent), 20 engine not sent, 21 trap, 30 load failed, 31 operation failed.
(function (self) {
  'use strict';

  const RATE = 44100;
  const modules = new Map(); // engine name -> {module, roms: {kernal, basic}|null}
  let Abi = null;

  class Failure {
      constructor(code, engineCode, message) { this.code = code; this.engineCode = engineCode || 0; this.message = message; }
  }

  const post = (msg, transfer) => self.postMessage(msg, transfer || []);
  const u8 = (data) => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data)
      : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(0));
  const isSd = (err) => !!(Abi && err instanceof Abi.SdError);
  const errorText = (eng, h) => { try { return eng.string(h, Abi.STR.ERROR) || ''; } catch (_err) { return ''; } };
  const framesOf = (ms) => Math.floor((ms * 44100) / 1000);

  function open(name, missingCode) {
      const rec = modules.get(String(name || ''));
      if (!rec || !Abi) throw new Failure(missingCode || 20, 0);
      return { eng: Abi.instantiateSync(rec.module), rec };
  }

  function loadInto(eng, h, d) {
      try {
          if (eng.name === 'sidplay') eng.load(h, u8(d.bytes), { companion: d.companion ? u8(d.companion) : null, name: d.name ? String(d.name) : '' });
          else eng.loadSong(h, u8(d.bytes));
      } catch (err) {
          if (isSd(err)) throw new Failure(30, err.code, errorText(eng, h));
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

  // Render order from contract d, steps 1-8. `eng` is a fresh sidplay or goat Engine.
  function renderRequest(eng, req, roms) {
      const lengthMs = Number(req.lengthMs), skipMs = Number(req.skipMs) || 0;
      if (!Number.isInteger(lengthMs) || lengthMs < 1 || lengthMs > 900000 || !Number.isInteger(skipMs) || skipMs < 0 || skipMs >= lengthMs) {
          throw new Abi.SdError(Abi.ERR.RANGE, 'render length');
      }
      const h = eng.create(RATE);
      try {
          if (eng.name === 'sidplay') eng.setRoms(h, roms && roms.kernal ? roms.kernal : null, roms && roms.basic ? roms.basic : null);
          eng.setCtls(h, Array.isArray(req.ctl) ? req.ctl : []);
          loadInto(eng, h, req);
          const subtune = req.subtune | 0;
          eng.selectSubtune(h, subtune);
          eng.setCtl(h, Abi.CTL.LENGTH_MS, lengthMs);
          if (eng.name === 'sidplay') eng.setPlaying(h, true); else eng.playSong(h, subtune, -1, 0);
          const info = Abi.readInfo(eng, h);
          let skip = framesOf(skipMs);
          while (skip > 0) { const n = Math.min(skip, Abi.MAX_FRAMES); eng.render(h, n); skip -= n; }
          const frames = framesOf(lengthMs) - framesOf(skipMs);
          const wav = new Uint8Array(44 + frames * 4);
          const dv = new DataView(wav.buffer);
          writeHeader(dv, frames);
          let off = 44;
          for (let left = frames; left > 0;) {
              const n = Math.min(left, Abi.MAX_FRAMES);
              const out = eng.render(h, n).out;
              for (let i = 0; i < n * 2; i++) {
                  const v = Math.round(out[i] * 32767);
                  dv.setInt16(off, v > 32767 ? 32767 : v < -32768 ? -32768 : v, true);
                  off += 2;
              }
              left -= n;
          }
          return { wav, frames, info };
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  const exportCtl = (list) => (Array.isArray(list) ? list : []).filter((p) => p && (p[0] === Abi.CTL.MODEL || p[0] === Abi.CTL.CLOCK || p[0] >= Abi.CTL.GT_MULTIPLIER));

  // `eng` is a fresh goatexport Engine (licence decision L1).
  function exportRequest(eng, req) {
      const h = eng.create(RATE);
      try {
          eng.setCtls(h, exportCtl(req.ctl));
          eng.loadSong(h, u8(req.bytes));
          const format = req.format === 'prg' ? Abi.GT_FORMAT.prg : Abi.GT_FORMAT.sid;
          return eng.exportSong(h, format, { playerAddr: req.playerAddr == null ? 0x1000 : req.playerAddr | 0, zeroPage: req.zeroPage == null ? 0xFC : req.zeroPage | 0, options: req.playerOptions | 0 });
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  // `eng` is a fresh goat Engine; pass_ms changes engine state, so it never shares an instance.
  function songLengthRequest(eng, req) {
      const h = eng.create(RATE);
      try {
          eng.setCtls(h, Array.isArray(req.ctl) ? req.ctl : []);
          loadInto(eng, h, req);
          return eng.passMs(h, req.subtune | 0);
      } finally {
          try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
      }
  }

  const handlers = {
      init(d) {
          try {
              self.importScripts(String(d.abiUrl || ''));
              Abi = self.SynthStudioSidAbi || null;
              if (!Abi) throw new Error('SynthStudioSidAbi missing');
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
              if (Abi.instantiateSync(module).name !== name) throw new Abi.SdError(Abi.ERR.ABI, 'engine ' + name);
              const roms = d.roms ? { kernal: d.roms.kernal ? u8(d.roms.kernal).slice() : null, basic: d.roms.basic ? u8(d.roms.basic).slice() : null } : null;
              modules.set(name, { module, roms });
              post({ type: 'engineReady', engine: name });
          } catch (err) {
              modules.delete(name);
              post({ type: 'failed', id: null, code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, engine: name });
          }
      },
      render(d) {
          const { eng, rec } = open(d.engine);
          if (eng.name === 'goatexport') throw new Abi.SdError(Abi.ERR.NO_EXPORT, 'render');
          const r = renderRequest(eng, d, rec.roms);
          post({ type: 'rendered', id: d.id, wav: r.wav.buffer, frames: r.frames, rate: RATE, info: r.info }, [r.wav.buffer]);
      },
      info(d) {
          const { eng, rec } = open(d.engine);
          const h = eng.create(RATE);
          try {
              if (eng.name === 'sidplay') eng.setRoms(h, rec.roms && rec.roms.kernal, rec.roms && rec.roms.basic);
              loadInto(eng, h, d);
              post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) });
          } finally {
              try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
          }
      },
      export(d) {
          const { eng } = open('goatexport', 10);
          let bytes;
          try { bytes = exportRequest(eng, d); } catch (err) {
              throw new Failure(31, Abi.ERR.EXPORT, String((err && err.message) || err));
          }
          const buf = u8(bytes).slice().buffer;
          post({ type: 'exported', id: d.id, bytes: buf }, [buf]);
      },
      songLength(d) {
          const { eng } = open('goat');
          post({ type: 'songLength', id: d.id, ms: songLengthRequest(eng, d) });
      },
      close() { self.close(); }
  };

  function fail(d, err) {
      const id = d.id === undefined ? null : d.id;
      if (err instanceof Failure) {
          const msg = { type: 'failed', id, code: err.code, engineCode: err.engineCode };
          if (err.message) msg.message = err.message;
          post(msg);
      } else if (isSd(err)) post({ type: 'failed', id, code: 31, engineCode: err.code });
      else post({ type: 'failed', id, code: 21, engineCode: 0, message: String((err && err.message) || err) });
  }

  self.SynthStudioSidWorker = { RATE, handlers, renderRequest, exportRequest, songLengthRequest };
  self.onmessage = (e) => {
      const d = e && e.data;
      if (!d || typeof d.type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, d.type)) return;
      if (d.type !== 'init' && !Abi) { fail(d, new Failure(d.type === 'export' ? 10 : 20, 0)); return; }
      try { handlers[d.type](d); } catch (err) { fail(d, err); }
  };
})(self);
```

Fix before running, in the `info` handler: the `setRoms` line must pass `null` when no ROMs are stored. Use exactly this line instead of the one above:

```js
              if (eng.name === 'sidplay') eng.setRoms(h, rec.roms && rec.roms.kernal ? rec.roms.kernal : null, rec.roms && rec.roms.basic ? rec.roms.basic : null);
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node --check ui/js/desktop/apps/synth-studio-sid-worker.js
```

Expected: `synth-studio-sid: all checks passed`. A missing `.wasm` gives a skip line instead.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-worker.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): render worker with export and song length" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-worker.js scripts/test-synth-studio-sid.mjs
```

---

### Task 6: AudioWorklet processor `aurago-sid`

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-worklet.js`
- Modify: `scripts/test-synth-studio-sid.mjs`: above `async function p2aRuntime() {`, plus one call
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Run the shared-file check. Then insert above `async function p2aRuntime() {`:

```js
// Fake engine: records calls; render ends at `endAt` frames when LENGTH_MS is set.
function p2aFakeEngine(name, calls) {
    let playing = false, pos = 0, ended = false, length = 0, sub = 0;
    const log = (...a) => calls.push(a.join(' '));
    return { name,
        create: () => 1, destroy: () => log('destroy'), setRoms: () => log('roms'),
        load: () => { log('load'); pos = 0; ended = false; playing = false; },
        loadSong: () => { log('loadSong'); pos = 0; ended = false; playing = false; },
        selectSubtune: (h, n) => { log('select', n); sub = n; pos = 0; ended = false; if (name === 'goat') playing = false; },
        setPlaying: (h, on) => { log('playing', on ? 1 : 0); playing = !!on; },
        playSong: (h, s, o, r) => { log('playSong', s, o, r); sub = s; playing = true; pos = 0; ended = false; },
        playPatterns: (h, s, p, r) => { log('playPatterns', s, p.join(','), r); playing = true; },
        isEnded: () => ended,
        render: (h, n) => { log('render', n); let f = n; if (playing && length && pos + n >= length) { f = Math.max(0, length - pos); ended = true; } if (playing) pos += f; const out = new Float32Array(2 * n).fill(0.5, 0, 2 * f); return { frames: f, out }; },
        setCtls: (h, list) => { for (const [c, v] of list) { log('ctl', c, v); if (c === 8) { length = v; pos = 0; ended = false; } } },
        setCtl: (h, c, v) => log('ctl', c, v),
        setVoiceMute: (h, s, v, m) => log('mute', s, v, m ? 1 : 0),
        setCell: (h, ...a) => log('cell', a.join(',')), setOrder: (h, s, v, l, r) => log('order', s, v, Array.from(l).join(','), r),
        setInstrument: (h, s, rec) => log('instr', s, rec.length), setTable: (h, ...a) => log('table', a.join(',')),
        jam: (h, v, n, i) => log('jam', v, n, i), release: (h, v) => log('release', v),
        saveSong: () => Uint8Array.of(1, 2, 3), regs: () => new Uint8Array(96),
        state: () => ({ playing: playing ? 1 : 0, subtune: sub, filterPos: 0, tempo: 6, voices: [0, 1, 2].map(() => ({ order: 0, pattern: 0, row: 0, wavePos: 0, pulsePos: 0, instr: 0 })) }),
        info: (h, k) => (k === 3 ? sub : k === 4 ? 1 : k === 16 ? pos : null) };
}

function p2aWorkletRig(A, engineName) {
    const calls = [], out = [];
    let proc = null;
    const fakeAbi = Object.assign({}, A, { instantiateSync: () => p2aFakeEngine(engineName, calls),
        readInfo: () => ({ engine: engineName, subtunes: 2, startSubtune: 1 }) });
    const saved = {};
    const g = { AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => out.push(m), onmessage: null }; } },
        registerProcessor: (n, C) => { assert.equal(n, 'aurago-sid'); proc = new C(); }, sampleRate: 44100, SynthStudioSidAbi: fakeAbi };
    for (const k of Object.keys(g)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = g[k]; }
    try { new Function(fs.readFileSync('ui/js/desktop/apps/synth-studio-sid-worklet.js', 'utf8'))(); }
    finally { for (const k of Object.keys(g)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; } }
    const send = (m) => { out.length = 0; proc.port.onmessage({ data: m }); return out.slice(); };
    const pump = (quanta) => { const L = new Float32Array(128), R = new Float32Array(128); for (let i = 0; i < quanta; i++) proc.process([], [[L, R]]); return L; };
    return { calls, out, send, pump };
}

function p2aWorklet() {
    const A = p2aAbi();
    if (!A) { p2aSkip('worklet (synth-studio-sid-abi.js missing; plan 1)'); return; }
    const sp = p2aWorkletRig(A, 'sidplay');
    assert.equal(sp.send({ type: 'play' })[0].code, 20, 'before init');
    assert.deepEqual(sp.send({ type: 'init', bytes: new Uint8Array(1), engine: 'sidplay', roms: null })[0], { type: 'ready', engine: 'sidplay', abi: 1 });
    assert.deepEqual(sp.send({ type: 'stop' }), [], 'stop before load does nothing');
    sp.send({ type: 'mute', sid: 0, voice: 2, mute: true });
    sp.calls.length = 0;
    const loaded = sp.send({ type: 'load', id: 1, bytes: new Uint8Array(8), ctl: [[8, 1000]], play: true });
    assert.deepEqual(sp.calls.slice(0, 5), ['ctl 8 1000', 'load', 'select 1', 'mute 0 2 1', 'playing 1']);
    assert.deepEqual([loaded[0].type, loaded[0].ok, loaded[0].id], ['loaded', true, 1]); assert.equal(loaded[1].type, 'snap');
    sp.calls.length = 0; sp.out.length = 0;
    sp.pump(400);
    const ended = sp.out.filter((m) => m.type === 'ended');
    assert.equal(ended.length, 1, 'ended once with loop off');
    assert.ok(sp.calls.includes('playing 0'));
    sp.calls.length = 0; sp.pump(8);
    assert.ok(!sp.calls.some((c) => c.startsWith('render')), 'sidplay is idle after the end');
    sp.send({ type: 'loop', on: true }); sp.send({ type: 'play' });
    sp.out.length = 0; sp.calls.length = 0; sp.pump(400);
    assert.equal(sp.out.filter((m) => m.type === 'ended').length, 0, 'loop on never ends');
    assert.ok(sp.calls.filter((c) => c === 'select 1').length >= 1, 'gapless re-select');
    sp.send({ type: 'stop' });
    assert.ok(sp.calls.includes('playing 0'));

    const gt = p2aWorkletRig(A, 'goat');
    gt.send({ type: 'init', bytes: new Uint8Array(1), engine: 'goat' });
    assert.deepEqual(gt.send({ type: 'noteOn', key: 'kb:KeyZ', voice: 0, note: 0x90, instr: 1 }), [], 'jam before load ignored');
    gt.send({ type: 'load', id: 2, bytes: new Uint8Array(8), subtune: 1, position: { order: 3, row: 4 }, play: true });
    assert.ok(gt.calls.includes('loadSong') && gt.calls.includes('select 1') && gt.calls.includes('playSong 1 3 4'));
    gt.send({ type: 'cells', list: Uint8Array.of(0, 1, 0x90, 1, 0, 0, 2, 3, 0xBD, 0, 15, 6) });
    assert.ok(gt.calls.includes('cell 0,1,144,1,0,0') && gt.calls.includes('cell 2,3,189,0,15,6'));
    gt.send({ type: 'tables', list: Uint8Array.of(0, 0, 0x41, 0) }); assert.ok(gt.calls.includes('table 0,0,65,0'));
    gt.send({ type: 'order', subtune: 0, voice: 1, list: Uint8Array.of(1, 2), restart: 1 }); assert.ok(gt.calls.includes('order 0 1 1,2 1'));
    gt.send({ type: 'stop' }); gt.calls.length = 0;
    gt.send({ type: 'noteOn', key: 'kb:KeyZ', voice: 0, note: 0x90, instr: 1 });
    gt.send({ type: 'noteOn', key: 'midi:60', voice: 0, note: 0x91, instr: 1 });
    gt.send({ type: 'noteOff', key: 'kb:KeyZ' });
    assert.ok(!gt.calls.includes('release 0'), 'a replaced key does not release the voice');
    gt.send({ type: 'noteOff', key: 'midi:60' }); assert.ok(gt.calls.includes('release 0'));
    gt.calls.length = 0; gt.pump(Math.ceil(44100 * 3 / 128) + 20);
    const renders = gt.calls.filter((c) => c.startsWith('render')).length;
    assert.ok(renders >= 258 && renders <= 262, 'about 3 s tail then silence: ' + renders);
    const saved = gt.send({ type: 'save', id: 9 })[0];
    assert.deepEqual([saved.type, saved.id, Array.from(new Uint8Array(saved.bytes))], ['saved', 9, [1, 2, 3]]);
    const snap = gt.send({ type: 'playSong', subtune: 0, order: 0, row: 0 })[0];
    assert.deepEqual([snap.type, snap.playing, snap.clock, snap.sids, snap.regs.length, snap.goat.tempo], ['snap', true, 1, 1, 96, 6]);
    gt.send({ type: 'close' }); assert.ok(gt.calls.includes('destroy'));
}

```

Then add above `    // p2aRuntime: end of calls`:

```js
    p2aWorklet();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: exit code 1 with `ENOENT … synth-studio-sid-worklet.js`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-worklet.js`:

```js
// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-worklet.js
// Synth Studio SID: AudioWorkletProcessor 'aurago-sid' (plan 0 contract c). Hosts one sidplay or goat engine at
// the context's sampleRate, renders ahead CALL_FRAMES at a time and applies port messages between process() calls.
// synth-studio-sid-abi.js must be added to the same AudioWorkletGlobalScope first (globalThis.SynthStudioSidAbi).
//   in:  init load play pause stop subtune ctl mute loop playSong playPatterns cells order instrument tables
//        noteOn noteOff save info close
//   out: ready loaded snap ended saved info error crash
// Error codes: 10 instantiate/ABI, 20 command before ready, 21 trap, 30 load failed, 31 operation failed.
(function () {
  'use strict';

  const CALL_FRAMES = 512;
  const SNAP_EVERY = 2;
  const TAIL_SECONDS = 3;
  const STATEFUL = new Set(['load', 'play', 'pause', 'stop', 'subtune', 'ctl', 'playSong', 'playPatterns', 'noteOn', 'noteOff']);
  const BEFORE_LOAD_IGNORED = new Set(['play', 'pause', 'stop', 'subtune', 'playSong', 'playPatterns', 'cells', 'order', 'instrument', 'tables', 'noteOn', 'noteOff']);
  const Abi = globalThis.SynthStudioSidAbi;

  class SidProcessor extends AudioWorkletProcessor {
      constructor() {
          super();
          this.eng = null;
          this.h = 0;
          this.closed = false;
          this.mutes = new Set(); // 'sid:voice'
          this.loop = false;
          this.left = new Float32Array(CALL_FRAMES);
          this.right = new Float32Array(CALL_FRAMES);
          this.reset();
          this.port.onmessage = (e) => this.onMessage(e.data);
      }

      reset() {
          this.loaded = false;
          this.playing = false;
          this.endedSent = false;
          this.tail = 0;
          this.owners = [null, null, null]; // voice -> jam key
          this.chunks = 0;
          this.at = CALL_FRAMES;
      }

      get goat() { return !!this.eng && this.eng.name === 'goat'; }
      post(msg, transfer) { this.port.postMessage(msg, transfer || []); }
      current() { const n = this.eng.info(this.h, Abi.INFO.SUBTUNE); return n == null ? 0 : n; }
      held() { return this.owners.some((k) => k !== null); }
      startTail() { this.tail = TAIL_SECONDS * sampleRate; }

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
              if (!Abi) throw new Error('SynthStudioSidAbi missing');
              const eng = Abi.instantiateSync(d.module || d.bytes);
              if (eng.name !== d.engine || (eng.name !== 'sidplay' && eng.name !== 'goat')) throw new Abi.SdError(Abi.ERR.ABI, 'engine ' + d.engine);
              const h = eng.create(sampleRate);
              if (eng.name === 'sidplay') {
                  const r = d.roms || null;
                  eng.setRoms(h, r && r.kernal ? new Uint8Array(r.kernal) : null, r && r.basic ? new Uint8Array(r.basic) : null);
              }
              this.eng = eng;
              this.h = h;
              this.post({ type: 'ready', engine: eng.name, abi: Abi.ABI_VERSION });
          } catch (err) {
              this.dropEngine();
              this.post({ type: 'error', code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0, op: 'init' });
          }
      }

      applyMutes() {
          for (const key of this.mutes) {
              const [sid, voice] = key.split(':').map(Number);
              try { this.eng.setVoiceMute(this.h, sid, voice, true); } catch (_err) { /* goat has only SID 1 */ }
          }
      }

      load(d) {
          const eng = this.eng, h = this.h;
          this.reset();
          try {
              if (Array.isArray(d.ctl) && d.ctl.length) eng.setCtls(h, d.ctl);
              if (eng.name === 'sidplay') {
                  eng.load(h, new Uint8Array(d.bytes), { companion: d.companion ? new Uint8Array(d.companion) : null, name: d.name ? String(d.name) : '' });
                  const start = eng.info(h, Abi.INFO.START_SUBTUNE);
                  eng.selectSubtune(h, d.subtune == null ? (start == null ? 0 : start) : d.subtune | 0);
              } else {
                  eng.loadSong(h, new Uint8Array(d.bytes));
                  eng.selectSubtune(h, d.subtune == null ? 0 : d.subtune | 0);
              }
          } catch (err) {
              if (!(err instanceof Abi.SdError)) throw err;
              let message = '';
              try { message = eng.string(h, Abi.STR.ERROR) || ''; } catch (_err) { message = ''; }
              this.post({ type: 'loaded', id: d.id, ok: false, code: 30, engineCode: err.code, message });
              return false;
          }
          this.loaded = true;
          this.applyMutes();
          if (d.play) {
              if (eng.name === 'sidplay') eng.setPlaying(h, true);
              else { const sub = d.subtune == null ? 0 : d.subtune | 0; eng.playSong(h, sub, d.position ? d.position.order | 0 : -1, d.position ? d.position.row | 0 : 0); }
              this.playing = true;
          }
          this.post({ type: 'loaded', id: d.id, ok: true, info: Abi.readInfo(eng, h) });
          return true;
      }

      stopEngine(rewind) {
          const eng = this.eng, h = this.h;
          eng.setPlaying(h, false);
          this.playing = false;
          this.endedSent = false;
          if (this.goat) this.startTail();
          else if (rewind) eng.selectSubtune(h, this.current());
      }

      handle(d) {
          const eng = this.eng, h = this.h;
          switch (d.type) {
              case 'load': return this.load(d);
              case 'play':
                  if (this.goat) { eng.playSong(h, this.current(), -1, 0); this.tail = 0; }
                  else { if (eng.isEnded(h)) eng.selectSubtune(h, this.current()); eng.setPlaying(h, true); }
                  this.playing = true;
                  this.endedSent = false;
                  break;
              case 'pause': if (this.goat) this.stopEngine(false); else { eng.setPlaying(h, false); this.playing = false; } break;
              case 'stop': this.stopEngine(true); break;
              case 'subtune':
                  eng.selectSubtune(h, d.n | 0);
                  this.endedSent = false;
                  if (this.playing) { if (this.goat) eng.playSong(h, d.n | 0, -1, 0); else eng.setPlaying(h, true); }
                  break;
              case 'ctl': eng.setCtls(h, Array.isArray(d.list) ? d.list : []); break;
              case 'mute': {
                  const key = (d.sid | 0) + ':' + (d.voice | 0);
                  if (d.mute) this.mutes.add(key); else this.mutes.delete(key);
                  if (this.loaded) eng.setVoiceMute(h, d.sid | 0, d.voice | 0, !!d.mute);
                  break;
              }
              case 'loop': this.loop = !!d.on; break;
              case 'playSong': eng.playSong(h, d.subtune | 0, d.order | 0, d.row | 0); this.playing = true; this.tail = 0; this.endedSent = false; break;
              case 'playPatterns': eng.playPatterns(h, d.subtune | 0, (d.patterns || [0, 0, 0]).map((p) => p | 0), d.row | 0); this.playing = true; this.tail = 0; break;
              case 'cells': { const l = d.list; for (let i = 0; i + 5 < l.length; i += 6) eng.setCell(h, l[i], l[i + 1], l[i + 2], l[i + 3], l[i + 4], l[i + 5]); break; }
              case 'order': eng.setOrder(h, d.subtune | 0, d.voice | 0, new Uint8Array(d.list), d.restart | 0); break;
              case 'instrument': eng.setInstrument(h, d.slot | 0, new Uint8Array(d.record)); break;
              case 'tables': { const l = d.list; for (let i = 0; i + 3 < l.length; i += 4) eng.setTable(h, l[i], l[i + 1], l[i + 2], l[i + 3]); break; }
              case 'noteOn': {
                  const key = String(d.key), voice = d.voice | 0;
                  for (let v = 0; v < 3; v++) if (v !== voice && this.owners[v] === key) { this.owners[v] = null; eng.release(h, v); }
                  this.owners[voice] = key;
                  eng.jam(h, voice, d.note | 0, d.instr | 0);
                  this.tail = 0;
                  break;
              }
              case 'noteOff': {
                  const key = String(d.key);
                  for (let v = 0; v < 3; v++) if (this.owners[v] === key) { this.owners[v] = null; eng.release(h, v); this.startTail(); }
                  break;
              }
              case 'save': { const b = eng.saveSong(h).slice(); this.post({ type: 'saved', id: d.id, bytes: b.buffer }, [b.buffer]); break; }
              case 'info': this.post({ type: 'info', id: d.id, info: Abi.readInfo(eng, h) }); break;
              default: break;
          }
          return true;
      }

      onMessage(d) {
          if (!d || this.closed) return;
          if (d.type === 'init') { this.init(d); return; }
          if (d.type === 'close') { this.close(); return; }
          if (!this.eng) { this.post({ type: 'error', code: 20, engineCode: 0, op: String(d.type), id: d.id }); return; }
          if (!this.loaded && BEFORE_LOAD_IGNORED.has(d.type)) return;
          try {
              const ok = this.handle(d);
              if (ok !== false && this.loaded && STATEFUL.has(d.type)) this.snap();
          } catch (err) {
              if (Abi && err instanceof Abi.SdError) this.post({ type: 'error', code: 31, engineCode: err.code, op: String(d.type), id: d.id });
              else this.crash(err);
          }
      }

      snap() {
          const eng = this.eng, h = this.h;
          const num = (k, dflt) => { const v = eng.info(h, k); return v == null ? dflt : v; };
          const clock = num(Abi.INFO.EFF_CLOCK, num(Abi.INFO.CLOCK, 1)) === 2 ? 2 : 1;
          const regs = eng.regs(h);
          this.post({ type: 'snap', playing: this.playing, ended: !!eng.isEnded(h), subtune: num(Abi.INFO.SUBTUNE, 0), ms: num(Abi.INFO.POSITION_MS, 0),
              clock, sids: num(Abi.INFO.SIDS, 1), regs, goat: this.goat ? eng.state(h) : null }, [regs.buffer]);
      }

      active() {
          if (!this.loaded) return false;
          if (this.playing) return true;
          return this.goat && (this.held() || this.tail > 0);
      }

      copy(out, from, n) {
          for (let i = 0, j = 0; i < n; i++, j += 2) { this.left[from + i] = out[j]; this.right[from + i] = out[j + 1]; }
      }

      renderChunk() {
          const L = this.left, R = this.right, eng = this.eng, h = this.h;
          this.at = 0;
          if (!this.active()) { L.fill(0); R.fill(0); return; }
          const r = eng.render(h, CALL_FRAMES);
          this.copy(r.out, 0, CALL_FRAMES);
          if (!this.playing && this.tail > 0 && !this.held()) this.tail = Math.max(0, this.tail - CALL_FRAMES);
          if (this.playing && this.goat && !eng.state(h).playing) { this.playing = false; this.startTail(); }
          if (this.playing && r.frames < CALL_FRAMES && eng.isEnded(h)) {
              if (this.loop) {
                  const sub = this.current();
                  eng.selectSubtune(h, sub);
                  if (this.goat) eng.playSong(h, sub, -1, 0); else eng.setPlaying(h, true);
                  const rest = CALL_FRAMES - r.frames;
                  this.copy(eng.render(h, rest).out, r.frames, rest);
              } else {
                  eng.setPlaying(h, false);
                  this.playing = false;
                  if (this.goat) this.startTail();
                  if (!this.endedSent) { this.endedSent = true; this.snap(); this.post({ type: 'ended' }); }
                  return;
              }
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

  registerProcessor('aurago-sid', SidProcessor);
})();
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node --check ui/js/desktop/apps/synth-studio-sid-worklet.js
```

Expected: `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-worklet.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): aurago-sid AudioWorklet processor" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-worklet.js scripts/test-synth-studio-sid.mjs
```

---

### Task 7: Host (assets, live engine, renderer, WAV helpers, content indexes)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-host.js`
- Modify: `scripts/test-synth-studio-sid.mjs`: above `async function p2aRuntime() {`, plus one call
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Run the shared-file check. Then insert above `async function p2aRuntime() {`:

```js
async function p2aHost() {
    const M = p2aM(), A = p2aAbi();
    if (!A) { p2aSkip('host (synth-studio-sid-abi.js missing; plan 1)'); return; }
    const fetched = [], posted = [];
    let node = null;
    const files = { '/js/vendor/sid/goat.wasm': p2aWasm('goat') || new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]) };
    class FakeNode { constructor(ctx, name, opts) { assert.equal(name, 'aurago-sid'); assert.deepEqual(opts.outputChannelCount, [2]); node = this;
        this.port = { postMessage: (m) => posted.push(m), onmessage: null }; } connect() {} disconnect() {} }
    const audioParam = { value: 1 };
    const ctx = { createGain: () => ({ gain: audioParam, connect() {}, disconnect() {} }), createAnalyser: () => ({ fftSize: 0, connect() {}, disconnect() {} }),
        destination: {}, audioWorklet: { addModule: async (u) => { fetched.push('module ' + u); } },
        createBuffer: (ch, len, rate) => { const d = [new Float32Array(len), new Float32Array(len)]; return { length: len, sampleRate: rate, getChannelData: (i) => d[i] }; } };
    const saved = {};
    const g = { AuraLazyAssets: { versionedURL: (u) => u + '?v=t' }, AudioWorkletNode: FakeNode, SynthStudioSidAbi: A, SynthStudioSidModel: M,
        fetch: async (u) => { const path = u.replace(/\?v=t$/, ''); fetched.push(path);
            if (path.endsWith('index.json')) return { ok: false, status: 404 };
            if (path.endsWith('demos.json')) return { ok: true, json: async () => [{ id: 'jingle' }] };
            const b = files[path]; return b ? { ok: true, arrayBuffer: async () => b.slice().buffer } : { ok: false, status: 404 }; } };
    for (const k of Object.keys(g)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = g[k]; }
    try {
        const H = loadUmd('ui/js/desktop/apps/synth-studio-sid-host.js');
        assert.equal(H.RATE, 44100); assert.equal(H.ASSETS.engines.goatexport, '/js/vendor/sid/goatexport.wasm');
        assert.equal(H.versioned('/a.js'), '/a.js?v=t');
        assert.equal(await H.hvscIndex(), null); assert.deepEqual(await H.demos(), [{ id: 'jingle' }]);
        assert.deepEqual(Array.from(await H.fetchBytes('/js/vendor/sid/goat.wasm')).slice(0, 4), [0, 97, 115, 109]);
        if (!p2aWasm('goat')) { p2aSkip('host live engine (goat.wasm missing)'); return; }
        const errors = [];
        const live = H.live(ctx, { engine: 'goat', onError: (c) => errors.push(c) });
        const loadP = live.load(M.serialize(M.emptySong()), { play: false, subtune: 0 });
        await new Promise((r) => setTimeout(r, 50));
        assert.ok(node, 'worklet node created');
        assert.deepEqual(fetched.filter((f) => f.startsWith('module')), ['module /js/desktop/apps/synth-studio-sid-abi.js?v=t', 'module /js/desktop/apps/synth-studio-sid-worklet.js?v=t']);
        assert.equal(posted[0].type, 'init'); assert.equal(posted[0].engine, 'goat'); assert.equal(posted[0].roms, null);
        assert.ok(!fetched.some((f) => f.includes('goatexport')), 'goatexport is not fetched for a live engine');
        assert.equal(posted[1].type, 'load');
        node.port.onmessage({ data: { type: 'ready', engine: 'goat', abi: 1 } });
        await live.ready;
        node.port.onmessage({ data: { type: 'loaded', id: posted[1].id, ok: true, info: { subtunes: 1 } } });
        assert.deepEqual(await loadP, { subtunes: 1 });
        node.port.onmessage({ data: { type: 'snap', playing: true, subtune: 0, goat: { voices: [{ order: 2, row: 7 }, {}, {}] } } });
        const ed = M.createEditor(M.emptySong());
        posted.length = 0;
        live.applySync(ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 1, note: 0x90 }] })[0], ed);
        assert.equal(posted[0].type, 'cells'); assert.ok(posted[0].list instanceof Uint8Array);
        const reloadP = live.applySync({ type: 'reload' }, ed);
        assert.deepEqual([posted[1].type, posted[1].subtune, posted[1].position.order, posted[1].position.row, posted[1].play], ['load', 0, 2, 7, true]);
        node.port.onmessage({ data: { type: 'loaded', id: posted[1].id, ok: false, code: 30, engineCode: -3, message: 'bad' } });
        await assert.rejects(reloadP, (e) => e.code === 30 && e.engineCode === -3);
        const saveP = live.saveSong();
        node.port.onmessage({ data: { type: 'saved', id: posted[posted.length - 1].id, bytes: Uint8Array.of(7).buffer } });
        assert.deepEqual(Array.from(await saveP), [7]);
        live.noteOn('kb:KeyZ', 0, 0x90, 1); live.noteOff('kb:KeyZ'); live.mute(0, 1, true); live.setLoop(true); live.setVolume(2);
        assert.deepEqual(posted.slice(-4).map((m) => m.type), ['noteOn', 'noteOff', 'mute', 'loop']); assert.equal(audioParam.value, 1);
        live.close(); await assert.rejects(live.info());

        const wav = new Uint8Array(44 + 8); const dv = new DataView(wav.buffer);
        dv.setUint32(24, 44100, true); dv.setInt16(44, 16384, true); dv.setInt16(46, -32768, true);
        const buf = H.wavToBuffer(ctx, wav);
        assert.equal(buf.length, 2); assert.equal(buf.getChannelData(0)[0], 0.5); assert.equal(buf.getChannelData(1)[0], -1);
    } finally {
        for (const k of Object.keys(g)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
    }
}

```

Then add above `    // p2aRuntime: end of calls`:

```js
    await p2aHost();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: exit code 1 with `ENOENT … synth-studio-sid-host.js`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-host.js`:

```js
// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-host.js
// Synth Studio SID host (plan 0 contract f): versioned asset URLs, lazily compiled engines, the AudioContext
// factory, the live AudioWorklet engine (LiveEngine), the shared offline render Worker, WAV helpers and the
// content indexes. Plan 6 adds clipKey, arrangeRequest and clips directly above the final return.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidHost = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const ASSETS = Object.freeze({
      abi: '/js/desktop/apps/synth-studio-sid-abi.js',
      worklet: '/js/desktop/apps/synth-studio-sid-worklet.js',
      worker: '/js/desktop/apps/synth-studio-sid-worker.js',
      manifest: '/js/vendor/sid/manifest.json',
      engines: Object.freeze({ sidplay: '/js/vendor/sid/sidplay.wasm', goat: '/js/vendor/sid/goat.wasm', goatexport: '/js/vendor/sid/goatexport.wasm' }),
      roms: Object.freeze({ kernal: '/js/vendor/sid/roms/kernal-901227-03.bin', basic: '/js/vendor/sid/roms/basic-901226-01.bin' }),
      hvsc: '/js/vendor/sid/hvsc/',
      demos: '/js/desktop/apps/sid-demos/'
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

  function sdError(code, engineCode, op, message) {
      const err = new Error(message || ('sid ' + op + ' failed: ' + code + (engineCode ? ' (' + engineCode + ')' : '')));
      err.code = code;
      err.engineCode = engineCode || 0;
      err.op = op;
      return err;
  }

  // ---- assets -------------------------------------------------------------------------------

  async function fetchBytes(url) {
      const res = await root.fetch(versioned(url));
      if (!res.ok) throw new Error('sid asset ' + url + ' failed: ' + res.status);
      return new Uint8Array(await res.arrayBuffer());
  }
  async function fetchJson(url) {
      try {
          const res = await root.fetch(versioned(url));
          if (!res || !res.ok) return null;
          return await res.json();
      } catch (_err) {
          return null;
      }
  }
  async function loadRoms() {
      try {
          const [kernal, basic] = await Promise.all([fetchBytes(ASSETS.roms.kernal), fetchBytes(ASSETS.roms.basic)]);
          if (kernal.length !== 8192 || basic.length !== 8192) return null;
          return { kernal: kernal.buffer, basic: basic.buffer };
      } catch (_err) {
          return null;
      }
  }

  const assetCache = new Map();
  function assets(engine) {
      const name = String(engine || '');
      if (!ASSETS.engines[name]) return Promise.reject(new Error('unknown sid engine ' + name));
      if (assetCache.has(name)) return assetCache.get(name);
      const p = (async () => {
          const [bytes, roms] = await Promise.all([fetchBytes(ASSETS.engines[name]), name === 'sidplay' ? loadRoms() : Promise.resolve(null)]);
          const module = await WebAssembly.compile(bytes);
          return { module, bytes, roms };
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
  // close() leaves the AudioContext open; the panel owns it. After crash or code 10 the engine is dead.
  function live(context, opts) {
      const o = opts || {};
      const engine = String(o.engine || 'sidplay');
      if (engine !== 'sidplay' && engine !== 'goat') throw new Error('unknown live sid engine ' + engine);
      const output = context.createGain();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      output.connect(analyser);
      analyser.connect(context.destination);

      let node = null, closed = false, failed = null, nextId = 1, last = null, playing = false;
      const pendingOut = [];
      const waiting = new Map();
      let readySettled = false, readyResolve, readyReject;
      const ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
      ready.catch(() => { /* surfaced through onError/onCrash as well */ });

      const settleReady = (ok, value) => { if (readySettled) return; readySettled = true; if (ok) readyResolve(); else readyReject(value); };
      const rejectAll = (err) => { const list = Array.from(waiting.values()); waiting.clear(); for (const w of list) w.reject(err); };
      const markFailed = (err) => { if (!failed) failed = err; pendingOut.length = 0; settleReady(false, err); rejectAll(err); };
      const post = (msg, transfer) => {
          if (closed || failed) return;
          if (!node) pendingOut.push([msg, transfer]);
          else node.port.postMessage(msg, transfer || []);
      };
      const request = (type, extra, transfer) => new Promise((resolve, reject) => {
          if (closed) { reject(new Error('sid engine closed')); return; }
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
                  else settle(d.id, false, sdError(d.code, d.engineCode, 'load', d.message || ''));
                  break;
              case 'saved': settle(d.id, true, new Uint8Array(d.bytes)); break;
              case 'info': settle(d.id, true, d.info); break;
              case 'error': {
                  const err = sdError(d.code, d.engineCode, d.op || 'engine');
                  if (d.id != null && settle(d.id, false, err)) break;
                  if (d.code === 10) markFailed(err);
                  if (o.onError) o.onError(d.code, { engineCode: d.engineCode || 0, op: d.op || '' });
                  break;
              }
              case 'crash': {
                  const err = new Error(d.message || 'sid engine crashed');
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
          node = new root.AudioWorkletNode(context, 'aurago-sid', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
          node.port.onmessage = onMessage;
          node.onprocessorerror = () => {
              if (closed) return;
              const err = new Error('sid worklet processor error');
              err.code = 21;
              markFailed(err);
              if (o.onCrash) o.onCrash(err.message);
          };
          node.connect(output);
          postWithModule(node.port, { type: 'init', engine, roms: a.roms }, a);
          for (const [msg, transfer] of pendingOut.splice(0)) node.port.postMessage(msg, transfer || []);
      })();
      boot.catch((err) => {
          if (closed) return;
          const e = err instanceof Error ? err : new Error(String(err));
          e.code = 10;
          markFailed(e);
          if (o.onError) o.onError(10, { engineCode: 0, op: 'boot' });
      });

      // Structural edits: reload the serialized song at the last position, keeping the playing state.
      function reload(editor) {
          const Model = root.SynthStudioSidModel;
          if (!editor || !Model) return Promise.reject(new Error('sid model unavailable'));
          let bytes;
          try { bytes = Model.serialize(editor.song); } catch (err) { return Promise.reject(err); }
          const count = Model.subtuneCount(editor.song);
          const subtune = Math.min(last ? last.subtune | 0 : 0, count - 1);
          const v0 = last && last.goat && last.goat.voices && last.goat.voices[0];
          const position = v0 ? { order: v0.order | 0, row: v0.row | 0 } : null;
          return api.load(bytes, { subtune, position, play: playing });
      }

      const u8copy = (data) => toU8(data).slice();

      const api = {
          engine, ready, output, analyser,
          load(bytes, options) {
              const p = options || {};
              const buf = copyBuf(bytes), transfer = [buf];
              const msg = { bytes: buf, play: !!p.play };
              if (p.name) msg.name = String(p.name);
              if (p.companion) { msg.companion = copyBuf(p.companion); transfer.push(msg.companion); }
              if (p.subtune != null) msg.subtune = p.subtune | 0;
              if (p.position) msg.position = { order: p.position.order | 0, row: p.position.row | 0 };
              if (Array.isArray(p.ctl)) msg.ctl = p.ctl;
              playing = !!p.play;
              return request('load', msg, transfer);
          },
          play() { playing = true; post({ type: 'play' }); },
          pause() { playing = false; post({ type: 'pause' }); },
          stop() { playing = false; post({ type: 'stop' }); },
          selectSubtune(n) { post({ type: 'subtune', n: n | 0 }); },
          setCtls(list) { post({ type: 'ctl', list: Array.isArray(list) ? list : [] }); },
          mute(sid, voice, on) { post({ type: 'mute', sid: sid | 0, voice: voice | 0, mute: !!on }); },
          setLoop(on) { post({ type: 'loop', on: !!on }); },
          playSong(subtune, order, row) { playing = true; post({ type: 'playSong', subtune: subtune | 0, order: order | 0, row: row | 0 }); },
          playPatterns(subtune, patterns, row) { playing = true; post({ type: 'playPatterns', subtune: subtune | 0, patterns: Array.from(patterns || [0, 0, 0], (p) => p | 0), row: row | 0 }); },
          applySync(sync, editor) {
              if (!sync) return undefined;
              switch (sync.type) {
                  case 'cells': { const list = u8copy(sync.list); post({ type: 'cells', list }, [list.buffer]); return undefined; }
                  case 'tables': { const list = u8copy(sync.list); post({ type: 'tables', list }, [list.buffer]); return undefined; }
                  case 'order': { const list = u8copy(sync.list); post({ type: 'order', subtune: sync.subtune | 0, voice: sync.voice | 0, list, restart: sync.restart | 0 }, [list.buffer]); return undefined; }
                  case 'instrument': { const record = u8copy(sync.record); post({ type: 'instrument', slot: sync.slot | 0, record }, [record.buffer]); return undefined; }
                  case 'reload': return reload(editor);
                  default: return undefined;
              }
          },
          noteOn(key, voice, note, instr) { post({ type: 'noteOn', key: String(key), voice: voice | 0, note: note | 0, instr: instr | 0 }); },
          noteOff(key) { post({ type: 'noteOff', key: String(key) }); },
          saveSong() { return request('save'); },
          info() { return request('info'); },
          setVolume(v) { output.gain.value = Math.max(0, Math.min(1, Number(v) || 0)); },
          close() {
              if (closed) return;
              try { if (node) node.port.postMessage({ type: 'close' }); } catch (_err) { /* port already gone */ }
              closed = true;
              const err = new Error('sid engine closed');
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

  function goatControls(settings) {
      const Model = root.SynthStudioSidModel, Abi = root.SynthStudioSidAbi;
      const s = Model ? Model.normalizeSettings(settings) : Object.assign({}, settings || {});
      return { s, ctl: Abi ? Abi.goatCtl(s) : [] };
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
              const err = sdError(d.code, d.engineCode, 'engine');
              if (d.engine && engineWait.has(d.engine)) { const q = engineWait.get(d.engine); engineWait.delete(d.engine); q.reject(err); }
              else teardown(err);
              return;
          }
          const q = waiting.get(d.id);
          if (!q) return;
          waiting.delete(d.id);
          if (d.type === 'failed') q.reject(sdError(d.code, d.engineCode, q.op, d.message));
          else if (d.type === 'rendered') q.resolve({ wav: d.wav, frames: d.frames, rate: d.rate, info: d.info });
          else if (d.type === 'info') q.resolve(d.info);
          else if (d.type === 'exported') q.resolve(new Uint8Array(d.bytes));
          else if (d.type === 'songLength') q.resolve(d.ms);
          else q.resolve(d);
      };

      const start = () => {
          if (up) return up;
          const w = new root.Worker(versioned(ASSETS.worker));
          worker = w;
          up = new Promise((resolve, reject) => { upWait = { resolve, reject }; });
          up.catch(() => { /* surfaced through the awaiting caller */ });
          w.onmessage = onMessage(w);
          w.onerror = (ev) => { if (worker === w) teardown(new Error((ev && ev.message) || 'sid worker error')); };
          w.postMessage({ type: 'init', abiUrl: versioned(ASSETS.abi) });
          return up;
      };

      const ensureEngine = (name) => {
          if (engines.has(name)) return engines.get(name);
          const p = (async () => {
              const a = await assets(name);
              await start();
              const w = worker;
              if (!w) throw new Error('sid renderer closed');
              const done = new Promise((resolve, reject) => engineWait.set(name, { resolve, reject }));
              postWithModule(w, { type: 'engine', engine: name, roms: a.roms }, a);
              await done;
          })();
          engines.set(name, p);
          p.catch(() => { if (engines.get(name) === p) engines.delete(name); });
          return p;
      };

      const call = async (engine, op, msg, transfer) => {
          busy++;
          if (idle) { root.clearTimeout(idle); idle = null; }
          try {
              await ensureEngine(engine);
              const w = worker;
              if (!w) throw new Error('sid renderer closed');
              return await new Promise((resolve, reject) => {
                  const id = nextId++;
                  waiting.set(id, { resolve, reject, op });
                  try { w.postMessage(Object.assign({ id }, msg), transfer); } catch (err) { waiting.delete(id); reject(err); }
              });
          } finally {
              busy--;
              if (busy === 0 && worker) {
                  idle = root.setTimeout(() => { idle = null; if (busy === 0) teardown(new Error('sid renderer idle')); }, RENDER_IDLE_MS);
                  if (idle && typeof idle.unref === 'function') idle.unref();
              }
          }
      };

      const loadFields = (r, transfer) => {
          const bytes = copyBuf(r.bytes);
          transfer.push(bytes);
          const out = { engine: String(r.engine || 'sidplay'), bytes };
          if (r.name) out.name = String(r.name);
          if (r.companion) { out.companion = copyBuf(r.companion); transfer.push(out.companion); }
          return out;
      };

      return {
          render(req) {
              const r = req || {}, transfer = [];
              const msg = Object.assign({ type: 'render', subtune: r.subtune | 0, lengthMs: r.lengthMs | 0, skipMs: r.skipMs | 0, ctl: Array.isArray(r.ctl) ? r.ctl : [] }, loadFields(r, transfer));
              return call(msg.engine, 'render', msg, transfer);
          },
          info(req) {
              const transfer = [];
              const msg = Object.assign({ type: 'info' }, loadFields(req || {}, transfer));
              return call(msg.engine, 'info', msg, transfer);
          },
          exportSong(req) {
              const r = req || {}, { s, ctl } = goatControls(r.settings);
              const bytes = copyBuf(r.bytes);
              return call('goatexport', 'export', { type: 'export', bytes, format: r.format === 'prg' ? 'prg' : 'sid', ctl,
                  playerAddr: s.playerAddr, zeroPage: s.zeroPage, playerOptions: s.playerOptions }, [bytes]);
          },
          songLength(req) {
              const r = req || {}, { ctl } = goatControls(r.settings);
              const bytes = copyBuf(r.bytes);
              return call('goat', 'songLength', { type: 'songLength', bytes, subtune: r.subtune | 0, ctl }, [bytes]);
          },
          close() { teardown(new Error('sid renderer closed')); }
      };
  }

  // ---- WAV helpers ----------------------------------------------------------------------------

  function wavToBuffer(context, wav) {
      const dv = new DataView(wav instanceof ArrayBuffer ? wav : copyBuf(wav));
      const rate = dv.byteLength >= 44 ? dv.getUint32(24, true) : RATE;
      const frames = Math.max(0, (dv.byteLength - 44) >> 2);
      const buf = context.createBuffer(2, Math.max(1, frames), rate || RATE);
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) { l[i] = dv.getInt16(44 + i * 4, true) / 32768; r[i] = dv.getInt16(46 + i * 4, true) / 32768; }
      return buf;
  }

  function audioBufferOfWav(wav) {
      const dv = wav instanceof ArrayBuffer ? new DataView(wav) : new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
      const frames = Math.max(0, (dv.byteLength - 44) >> 2);
      const rate = dv.byteLength >= 44 ? dv.getUint32(24, true) || RATE : RATE;
      const buf = new root.AudioBuffer({ numberOfChannels: 2, length: Math.max(1, frames), sampleRate: rate });
      const l = buf.getChannelData(0), r = buf.getChannelData(1);
      for (let i = 0; i < frames; i++) { l[i] = dv.getInt16(44 + i * 4, true) / 32768; r[i] = dv.getInt16(46 + i * 4, true) / 32768; }
      return buf;
  }

  // ---- content indexes (files arrive with plan 5) -----------------------------------------------

  async function hvscIndex() {
      const j = await fetchJson(ASSETS.hvsc + 'index.json');
      return j && Array.isArray(j.tunes) ? j : null;
  }
  async function demos() {
      const j = await fetchJson(ASSETS.demos + 'demos.json');
      return Array.isArray(j) ? j : [];
  }

  return { ASSETS, RATE, versioned, assets, createContext, live, renderer, wavToBuffer, audioBufferOfWav, fetchBytes, hvscIndex, demos };
});
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node --check ui/js/desktop/apps/synth-studio-sid-host.js
```

Expected: `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-host.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): host with live engine, renderer and asset loading" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-host.js scripts/test-synth-studio-sid.mjs
```

---

### Task 8: Files module

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-files.js`
- Modify: `scripts/test-synth-studio-sid.mjs`: above `async function p2aRuntime() {`, plus one call
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Run the shared-file check. Then insert above `async function p2aRuntime() {`:

```js
function p2aFakeIdb() {
    const stores = new Map();
    const req = (fn) => { const r = {}; setImmediate(() => { r.result = fn(); if (r.onsuccess) r.onsuccess(); }); return r; };
    return { open: () => { const r = {}; setImmediate(() => {
        r.result = { objectStoreNames: { contains: (n) => stores.has(n) }, createObjectStore: (n) => stores.set(n, new Map()),
            transaction: (n) => { const s = stores.get(n); const tx = {}; const store = {
                put: (v, k) => req(() => { s.set(k, v); setImmediate(() => tx.oncomplete && tx.oncomplete()); }),
                get: (k) => { const r2 = { result: s.get(k) }; setImmediate(() => tx.oncomplete && tx.oncomplete()); return r2; },
                delete: (k) => { s.delete(k); setImmediate(() => tx.oncomplete && tx.oncomplete()); return { result: undefined }; } };
                tx.objectStore = () => store; return tx; } };
        if (r.onupgradeneeded) r.onupgradeneeded(); if (r.onsuccess) r.onsuccess(); }); return r; } };
}

async function p2aFiles() {
    const calls = [], storage = new Map(), dialogs = [], apis = [];
    const trackerInstance = { pickOpen: async (q) => { calls.push(['pickOpen', q]); return null; }, pickSave: async () => 'Documents/x.sng',
        read: async (p) => Uint8Array.of(1), write: async (p) => ({ path: p, version: 'v1' }), upload: async () => null, download: () => calls.push(['download']),
        siblings: () => { throw new Error('not reused'); } };
    const saved = {};
    const g = { SynthStudioTrackerFiles: { create: (o) => { calls.push(['trackerCreate', o]); return trackerInstance; } },
        localStorage: { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
        indexedDB: p2aFakeIdb() };
    for (const k of Object.keys(g)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = g[k]; }
    try {
        const F = loadUmd('ui/js/desktop/apps/synth-studio-sid-files.js');
        assert.deepEqual([F.DB_NAME, F.STORE, F.DRAFT_MAX, F.RECENT_KEY, F.RECENT_MAX, F.READ_MAX, F.FOLDER],
            ['aurago-synth-sid', 'drafts', 1048576, 'aurago:synth-studio:sid-recent', 20, 1048576, 'Documents/Synth Studio']);
        const ctx = { openFileDialog: async (o) => { dialogs.push(o); return { canceled: false, path: 'Documents/Synth Studio/HVSC', folder: { path: 'Documents/Synth Studio/HVSC', name: 'HVSC' } }; },
            api: async (u) => { apis.push(u); return { status: 'ok', files: [{ name: 'A.sid', path: 'D/A.sid', type: 'file' }, { name: 'Sub', path: 'D/Sub', type: 'directory' }, { name: 'B', path: 'D/B', is_dir: true }] }; } };
        const files = F.create({ ctx, signal: null });
        assert.equal(calls[0][0], 'trackerCreate'); assert.equal(calls[0][1].ctx, ctx);
        await files.pickOpen({ extensions: ['sng'] }); assert.deepEqual(calls[1], ['pickOpen', { extensions: ['sng'] }]);
        assert.deepEqual(await files.write('Documents/x.sng', Uint8Array.of(1)), { path: 'Documents/x.sng', version: 'v1' });
        assert.equal(await files.pickFolder({ title: 'HVSC' }), 'Documents/Synth Studio/HVSC');
        assert.deepEqual(dialogs[0], { mode: 'select-folder', initialPath: 'Documents/Synth Studio', title: 'HVSC' });
        assert.deepEqual(await files.list('D'), [{ name: 'A.sid', path: 'D/A.sid', isDir: false }, { name: 'Sub', path: 'D/Sub', isDir: true }, { name: 'B', path: 'D/B', isDir: true }]);
        assert.equal(apis[0], '/api/desktop/files?path=D');
        assert.equal(typeof files.siblings, 'undefined', 'only the six reused methods');

        assert.equal(await files.drafts.save('w1', { bytes: new Uint8Array(1048577), name: 'big', settings: {} }), false);
        assert.equal(await files.drafts.save('w1', { bytes: Uint8Array.of(9, 8), name: 'song.sng', settings: { model: 2 } }), true);
        const d = await files.drafts.load('w1');
        assert.deepEqual([Array.from(d.bytes), d.name, d.settings.model, typeof d.savedAt], [[9, 8], 'song.sng', 2, 'number']);
        assert.equal(await files.drafts.load('none'), null);
        await files.drafts.clear('w1'); assert.equal(await files.drafts.load('w1'), null);

        for (let i = 0; i < 22; i++) files.recent.add('D/' + i + '.sid');
        files.recent.add('D/3.sid', 'Three');
        const rec = files.recent.list();
        assert.equal(rec.length, 20); assert.deepEqual([rec[0].path, rec[0].name], ['D/3.sid', 'Three']);
        files.recent.clear(); assert.deepEqual(files.recent.list(), []);

        const listeners = {}, ds = {};
        const el = { dataset: ds, addEventListener: (t, fn) => { listeners[t] = fn; }, contains: () => false };
        const off = files.onDrop(el, () => {});
        listeners.dragover({ dataTransfer: { types: ['Files'] }, preventDefault() {} });
        assert.equal(ds.sdDrop, '1');
        off(); assert.equal(ds.sdDrop, undefined);
    } finally {
        for (const k of Object.keys(g)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
    }
}

```

Then add above `    // p2aRuntime: end of calls`:

```js
    await p2aFiles();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: exit code 1 with `ENOENT … synth-studio-sid-files.js`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-files.js`:

```js
// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-files.js
// Synth Studio SID files (plan 0 section g, Files). pickOpen, pickSave, read, write, upload and download
// delegate to SynthStudioTrackerFiles.create({ctx, signal}) (reuse rule: main-thread bundle code only).
// This module adds folder picking, folder listing, drag and drop, IndexedDB drafts and recent files.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidFiles = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const FOLDER = 'Documents/Synth Studio';
  const DB_NAME = 'aurago-synth-sid';
  const STORE = 'drafts';
  const DRAFT_MAX = 1048576;
  const RECENT_KEY = 'aurago:synth-studio:sid-recent';
  const RECENT_MAX = 20;
  const READ_MAX = 1048576;

  const baseName = (p) => String(p || '').split('/').pop() || '';

  function fileError(code, cause) {
      const err = new Error('sid file: ' + code);
      err.code = code;
      if (cause) err.cause = cause;
      return err;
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
      const TF = root.SynthStudioTrackerFiles;
      if (!TF || typeof TF.create !== 'function') throw fileError('unavailable');
      const tk = TF.create({ ctx, signal });

      async function pickFolder(p) {
          if (typeof ctx.openFileDialog !== 'function') return null;
          const choice = await ctx.openFileDialog({ mode: 'select-folder', initialPath: FOLDER, title: p && p.title });
          if (!choice || choice.canceled) return null;
          return (choice.folder && choice.folder.path) || choice.path || null;
      }

      // Response of GET /api/desktop/files: {status, files:[{name, path, type:'file'|'directory', …}]}.
      async function list(path) {
          if (typeof ctx.api !== 'function') throw fileError('unavailable');
          const body = await ctx.api('/api/desktop/files?path=' + encodeURIComponent(String(path || '')), signal ? { signal } : undefined);
          const entries = Array.isArray(body && body.files) ? body.files : [];
          return entries.map((e) => {
              const kind = String(e.type || '').toLowerCase();
              return { name: String(e.name || baseName(e.path)), path: String(e.path || ''), isDir: kind === 'directory' || kind === 'folder' || !!e.is_dir };
          });
      }

      // Marks the element with data-sd-drop="1" while files hover over it. Returns off().
      function onDrop(element, handler) {
          const ac = new AbortController();
          const opt = { signal: ac.signal };
          if (signal) signal.addEventListener('abort', () => ac.abort(), { once: true });
          const hasFiles = (e) => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0);
          const clear = () => { delete element.dataset.sdDrop; };
          element.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); element.dataset.sdDrop = '1'; }, opt);
          element.addEventListener('dragleave', (e) => { if (!e.relatedTarget || !element.contains(e.relatedTarget)) clear(); }, opt);
          element.addEventListener('drop', (e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              e.stopPropagation();
              clear();
              const picked = Array.from(e.dataTransfer.files || []).filter((f) => f.size <= READ_MAX);
              if (!picked.length) return;
              Promise.all(picked.map(fileBytes)).then((all) => handler(all), () => {});
          }, opt);
          return () => { clear(); ac.abort(); };
      }

      const drafts = {
          async save(windowId, draft) {
              const d = draft || {};
              if (!d.bytes || d.bytes.length > DRAFT_MAX) return false;
              const copy = new Uint8Array(d.bytes);
              const settings = d.settings && typeof d.settings === 'object' ? JSON.parse(JSON.stringify(d.settings)) : {};
              await inStore('readwrite', (s) => s.put({ bytes: copy.buffer, name: String(d.name || ''), settings, savedAt: Date.now() }, String(windowId || 'current')));
              return true;
          },
          // Returns a Promise (IndexedDB is asynchronous); see plan 2a notes.
          async load(windowId) {
              let v;
              try { v = await inStore('readonly', (s) => s.get(String(windowId || 'current'))); } catch (_err) { return null; }
              if (!v || !v.bytes) return null;
              return { bytes: new Uint8Array(v.bytes), name: String(v.name || ''), settings: v.settings || {}, savedAt: Number(v.savedAt) || 0 };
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

      return {
          pickOpen: (q) => tk.pickOpen(q), pickSave: (q) => tk.pickSave(q), read: (p, q) => tk.read(p, q), write: (p, b) => tk.write(p, b),
          upload: (q) => tk.upload(q), download: (n, b, m) => tk.download(n, b, m),
          pickFolder, list, onDrop, drafts, recent
      };
  }

  return { create, FOLDER, DB_NAME, STORE, DRAFT_MAX, RECENT_KEY, RECENT_MAX, READ_MAX };
});
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node --check ui/js/desktop/apps/synth-studio-sid-files.js
```

Expected: `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .; Select-String -Path ui\js\desktop\apps\synth-studio-tracker-files.js -Pattern "return \{ pickOpen"
```

This is a read-only check that the reused Tracker API is unchanged. `return { pickOpen, upload, read, write, pickSave, download, siblings, onDrop, drafts, recent };` must still be present; no Tracker file is edited.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-files.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git --no-pager diff --cached -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): files module with folders, drafts and recent files" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-files.js scripts/test-synth-studio-sid.mjs
```

---

### Task 9: Final verification

**Files:**
- Test: all files above. No edits and no commit unless a guard fails.

- [ ] **Step 1: Write the failing test**

There is no new test. This task runs the guards.

- [ ] **Step 2: Run it and see it fail**

Not applicable. Go to Step 4.

- [ ] **Step 3: Implement**

No code. If a guard below fails because of a plan 2a file:
1. Fix it in that file.
2. Re-run the guard.
3. Commit with the Task 1-8 pattern, using the message `fix(sid): <what>`.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($f in 'model','host','worklet','worker','files') { node --check "ui/js/desktop/apps/synth-studio-sid-$f.js"; "$f " + (Get-Content "ui/js/desktop/apps/synth-studio-sid-$f.js").Count }
```

Expected: no syntax errors. Line counts are about: model 900, host 470, worklet 300, worker 210, files 190.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio
```

Expected:
- the last line is `synth-studio-sid: all checks passed`;
- the earlier Tracker and Synth Studio suites also pass.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)(TestShippedWebAssetsLoadNothingExternal)' -count=1 -v 2>&1 | Select-String -Pattern '^(--- |ok|FAIL)'
```

Expected: `--- PASS: TestShippedWebAssetsLoadNothingExternal` and `ok`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run check:ui
```

- Expected: it passes.
- If it fails only on a bundle that is not SID, note that for the controller and continue (plan 0 section 4).

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --short -- ui/js/desktop/apps/synth-studio-sid-*.js scripts/test-synth-studio-sid.mjs
```

- Expected: empty output. Everything was committed in Tasks 1-8.
- If Step 3 changed anything: `git add` those paths, run detect-changes (`--scope staged`), then commit with `fix(sid): …` and the pathspec.

---

## Self-review

**Spec coverage (plan 0 contracts owned by plan 2a):**
- Contract 3e, song model:
  - constants, `emptySong`, `parse` (GTS3/4/5, GTS2, GTS!, post fixes, multiplier), `serialize`, `validate`, `detectSong`, `subtuneCount`, order, note and tempo helpers, `instrumentRecord`: Task 1.
  - `parseInstrument`, `serializeInstrument`, `normalizeSettings`, `parseSidHeader`, `parseSonglengths`, `parseStil`, `decodeRegs`, `formatMs`, `hvscFileName`: Task 2.
  - `createEditor`, every op in the table, syncs, batch collapse, undo/redo, `replace`, `markSaved`, `historyLimit`: Task 3.
  - oracle "`serialize(parse(x))` equals `sd_gt_load` + `sd_gt_save`", plus a sync oracle and optional example files: Task 4.
- Contract 3d, worker (init, engine, render order steps 1-8, WAV, info, export on goatexport with control filter, songLength on goat, failure codes, Node globals): Task 5.
- Contract 3c, worklet (init/ready/error 10, load order, mute set re-applied, sidplay and goat gating, 3 s tail, loop/ended, all goat edit messages, noteOn/noteOff ownership, save, info, snap fields, errors 20/30/31, crash): Task 6.
- Contract 3f, host:
  - `ASSETS`, `RATE`, `versioned`, `assets` (ROMs optional, goatexport lazy), `createContext`;
  - `live` with every LiveEngine method and the `applySync` reload rule;
  - `renderer` (render, info, exportSong, songLength, close, 30 s idle);
  - `wavToBuffer`, `audioBufferOfWav`, `fetchBytes`, `hvscIndex`, `demos`.
  - All in Task 7. Plan 6 adds the clip API above the final return.
- Section 3g, files (six delegated methods, `pickFolder`, `list`, `onDrop` with `data-sd-drop`, drafts, recent, constants, reuse rule): Task 8.
- Node section `p2aRuntime` with its call in `main()`: Task 1; extended in Tasks 2-8.
- Guards (`TestShippedWebAssetsLoadNothingExternal`, `check:ui`, `node --check`, line counts): Task 9.

**Placeholder scan:** done.
- No "TBD", "TODO" or "similar to Task N".
- Every code step contains the full code.
- The two inline fix instructions (Task 5 `info` `setRoms`, and the optional `_step` removal in Task 3) state the exact replacement line.

**Name consistency:** checked against plan 0.
- Globals: `SynthStudioSidModel`, `SynthStudioSidHost`, `SynthStudioSidFiles`, `self.SynthStudioSidWorker`. Processor: `aurago-sid`.
- Message types and fields: as in 3c/3d.
- Error codes: as in plan 0.
- Constants: `LIMITS`, `NOTE`, `ORDER`, `TABLE`, `CMD`, `PLAYER_OPTIONS`, `DEFAULT_SETTINGS`.
- Files constants: `FOLDER`, `DB_NAME`, `STORE`, `DRAFT_MAX`, `RECENT_KEY`, `RECENT_MAX`, `READ_MAX`.
- Test helpers all use the `p2a` prefix.

## Notes for the controller

1. **Model file size.** `synth-studio-sid-model.js` is about 900 lines, over the "about 800" guideline.
   - It is not split, because plan 0 makes it one global loaded by plan 2b's module-loader list (abi, model, host, bundle).
   - A split would add a script that plan 2b does not know about. If the reviewer insists, the cleanest cut is to move `createEditor` and its helpers into a new `synth-studio-sid-model-editor.js` that augments the global. Plan 2b's loader list and the registration test would then need that file after the model.
2. **Normalisations in `parse` (deviations, forced by the plan 0 song shape):**
   - restart ≥ list length becomes 0. GoatTracker treats it as "stop at the end" (gplay.c 959-1009); the model and `sd_gt_set_order` require restart < length, so such songs now loop.
   - The end row of a pattern is written as `[0xFF,0,0,0]`. Junk instr/cmd/data bytes in a file's ENDPATT row are dropped.
   - Bytes after the first NUL in name fields, and order-list bytes after the end mark, are not kept.
   - These files are therefore not byte-identical after a round trip. For that reason the real GoatTracker `examples/` files are used only as a "stable re-parse" smoke test, not as byte oracles. They are skipped unless the cache folder `examples/` is unpacked (`AURAGO_SID_CACHE`, default `~/.cache/aurago-sid-wasm/dl/examples`).
   - Out-of-range `filtermap` reads in the GTS! port (C reads past the 64-entry array) use 0.
3. **Editor deviations from gtable.c:**
   - `insertTableRow` throws `table_full` when row 254 is in use, where GoatTracker silently drops it.
   - `importInstrument` throws `table_full` instead of truncating.
   - GTI2 vibrato becomes a speed-table row after the old tables are deleted. GoatTracker creates it before `deleteinstrtable`, so its pointer can be shifted by that delete; this avoids the upstream bug.
   - `insertTableRow` uses `inserttable(mode 0)` (plain Insert).
4. **Added contracts (new in plan 2a):**
   - `parseInstrument` also returns `ident` and `vibParam`.
   - The editor uses an internal `_restore` op and an unused internal `_step` member, which may be removed.
   - `emptySong(multiplier?)` takes an optional multiplier, default 1.
   - Neighbouring `cells`/`tables` syncs inside one apply are merged into one message.
   - `freePattern(song, skip?)` takes an optional Set of patterns to skip; it is used by `addSubtune`.
5. **Files deviations:**
   - Plan 0 maps `{files:[{name, path, is_dir}]}`, but the real `/api/desktop/files` response uses `type: 'file'|'directory'` (`internal/desktop/types.go` 143-156, `desktop_handlers_files.go` 76-82). `list` accepts both forms.
   - `drafts.load` returns a Promise because IndexedDB is asynchronous. Plan 0 shows a plain value; plans 2b and 4 must `await` it.
   - `drafts.save(windowId, {bytes, name, settings})` follows plan 0. The Tracker used positional arguments.
   - `pickFolder` reads `choice.folder.path`, falling back to `choice.path` (`file-dialog-runtime.js` 426-429). Plan 4 still confirms this.
6. **Worker export errors:**
   - Every export failure (load, relocator, `SdError(EXIT)`, a trap) is reported as `failed {code:31, engineCode:-7, message}`, as contract d literally says.
   - A missing goatexport module gives `code:10`. Render, info and songLength without their engine give `code:20`.
   - `render` checks `lengthMs` 1..900000 and `skipMs < lengthMs`; otherwise it returns code 31 / `ERR.RANGE`.
7. **`startTempo` interpretation:** the command F data is masked with `& 0x7F`; values below 3 (funktempo recall) give the default 6. `setStartTempo` accepts 3..127 and writes data below 0x80 (all voices).
8. **Assumed from plan 1 (unwritten when this plan was written):**
   - test helpers `loadUmd`, `assert`, `fs`, and `await p1Engines();` in `main()`;
   - the `SynthStudioSidAbi` API exactly as in plan 0 3b, in particular that `instantiateSync` accepts a Module or bytes, `render().out`, `state()`, `regs()`, `setRoms(h, null, null)`, `setCtls(h, [])`, and that `readInfo` reports `md5` for PSID.
   - The worker, worklet and host tests skip themselves with a clear line when the ABI or a `.wasm` file is missing.
9. **Not verified:**
   - `passMs` values (the test checks only range and determinism);
   - the exact `exportSong` header (the test checks only the `PSID` magic);
   - the worklet tail window (the fake-engine test allows 258-262 renders);
   - whether goat reports `POSITION_MS` (the snap uses 0 when it returns null).
10. **Plan 6:** the host has no `clipKey`, `arrangeRequest` or `clips` yet. Add them directly above the final `return` in `synth-studio-sid-host.js` and extend its export object.