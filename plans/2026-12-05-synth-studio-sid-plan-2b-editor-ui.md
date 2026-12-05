# Synth Studio SID Studio — Plan 2b: Editor UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the SID Studio editor as the eighth Synth Studio tab. It has the panel, the toolbar with file and export actions, the order lists, the pattern grid, keyboard, MIDI and jam entry, undo, drafts, the close guard, base CSS and translations, all wired into Synth Studio, the lazy loader, the bundle and the browser test.

**Architecture:** `synth-studio-sid.js` (global `SynthStudioSid`) owns the panel: the AudioContext, one LiveEngine per owner, the document, drafts and exports. It gives view modules a ViewContext. `synth-studio-sid-editor.js` (global `SynthStudioSidEditor`) renders the transport, the order lists and the three-voice grid. The pure helper module `synth-studio-sid-keys.js` (global `SynthStudioSidKeys`, new in plan 2b) holds the key map and the cell, block and order-list logic, so the editor stays under 800 lines and the logic is tested in Node. Placeholder parts for regs, instruments, library, player and arrange complete the bundle, so plans 3, 4 and 6 only have to fill them in and never edit `build-ui-bundles.js`.

**Tech Stack:** Vanilla JS (IIFE and UMD modules, no framework), Web Audio through `SynthStudioSidHost` (plan 2a), the GoatTracker model `SynthStudioSidModel` (plan 2a), Web MIDI through `SynthStudioMIDI`, CSS custom properties of the Synth Studio skin, Node test script `scripts/test-synth-studio-sid.mjs`, Go and rod browser test.

**Binding inputs:** plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

| File | Change | Responsibility |
|---|---|---|
| `ui/js/desktop/apps/synth-studio-sid-keys.js` | Create (new in plan 2b) | Key map, cursor stops, cell, block and order-list helpers, error-key map (UMD, pure) |
| `ui/js/desktop/apps/synth-studio-sid-editor.js` | Create | Editor view: transport, order lists, pattern grid, keyboard, MIDI, jam, song settings popover |
| `ui/js/desktop/apps/synth-studio-sid.js` | Create | Panel: toolbar, view switch, drawer, audio boot, document, drafts, exports, keyboard routing, ViewContext |
| `ui/css/desktop-app-synth-studio-sid.css` | Create | All `ss-sd-*` styles. Section headers for plans 2b, 3, 4 and 6 |
| `ui/js/desktop/apps/synth-studio-sid-regs.js` | Create (placeholder) | Replaced by plan 3 |
| `ui/js/desktop/apps/synth-studio-sid-instruments.js` | Create (placeholder) | Replaced by plan 3 |
| `ui/js/desktop/apps/synth-studio-sid-player.js` | Create (placeholder) | Replaced by plan 4 |
| `ui/js/desktop/bundles/synth-studio-sid.bundle.js` | Create (generated) | files, regs, keys, editor, instruments, player, panel |
| `scripts/test-synth-studio-sid.mjs` | Modify | Section `p2bWiring` and its helpers |
| `scripts/build-ui-bundles.js:166` | Modify | SID bundle entry after the Tracker bundle |
| `ui/js/desktop/core/module-loader.js:457-458` | Modify | SID stylesheet and scripts |
| `scripts/test-synth-studio-registration.mjs:30,47` | Modify | SID asset assertions |
| `ui/js/desktop/apps/synth-studio-workspace.js:3-4,128,206,333,336` | Modify | Mode `sid`, section `ss-sd-workbench`, `onSid`, `sid`, `isSid` |
| `ui/js/desktop/apps/synth-studio.js:54,56,191,197,208,220,226,379,869,887,1366,1383,1396,1402,1425,1430` | Modify | Hints, `ensureSid`, mutual exclusion, Alt+8, keyboard guard, beforeunload, close guard, dispose, instance accessor |
| `ui/css/desktop-app-synth-studio-modern.css:405` | Modify | Three `data-mode=sid` rules |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify | 120 `synthStudio.*` SID keys. "Alt+1–7" becomes "Alt+1–8" |
| `ui/desktop_synth_studio_browser_test.go:22-23,723` | Modify | SID CSS and scripts, SID section |
| `C:\disposable\sid-studio\p2b-i18n.json`, `C:\disposable\sid-studio\p2b-merge-i18n.mjs` | Scratch, outside the repo | Translation data and the insertion script |

Order: Task 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8. Tasks 6 and 7 do not depend on Task 5. Task 8 depends on all others.

---

### Task 1: Key map and pure helpers (`SynthStudioSidKeys`)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-keys.js`
- Modify: `scripts/test-synth-studio-sid.mjs` (add `p2bHelpers`, `p2bKeys`, `p2bWiring` above `async function main()`; add one call in `main()`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

`scripts/test-synth-studio-sid.mjs` is a shared file. Edit it only while it is clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE
```
Expected: `0`. If it prints `1`, another agent is editing the file. Stop this task and report to the controller.

`main()` is an existing function, so run impact first:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .
```
Expected: many `main` symbols, and `UNKNOWN` or LOW for the one in `scripts/test-synth-studio-sid.mjs`. Report the callers and the risk. Treat `UNKNOWN` as unresolved and confirm it with a text search:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts\test-synth-studio-sid.mjs -Pattern '^async function main|^main\(|^await main\('
```
Expected: one definition and one top-level call. Nothing else calls it.

Insert this block directly above `async function main()`:

```js
// ---- plan 2b: editor UI (p2bWiring) ----
// Own helpers: modules load through new Function in this realm, with a sandbox as globalThis/window/self.
async function p2bHelpers() {
  const assert = (await import('node:assert/strict')).default;
  const fs = await import('node:fs');
  const base = new URL('../', import.meta.url);
  const rd = p => fs.readFileSync(new URL(p, base), 'utf8').replace(/\r\n/g, '\n');
  const exists = p => fs.existsSync(new URL(p, base));
  const load = (p, sandbox) => {
    new Function('globalThis', 'window', 'self', 'module', rd(p)).call(sandbox, sandbox, sandbox, sandbox, undefined);
    return sandbox;
  };
  const plain = x => JSON.parse(JSON.stringify(x));
  return { assert, fs, rd, exists, load, plain };
}

function p2bKeys(h) {
  const { assert, plain } = h;
  const g = {};
  h.load('ui/js/desktop/apps/synth-studio-sid-model.js', g);
  h.load('ui/js/desktop/apps/synth-studio-sid-keys.js', g);
  const M = g.SynthStudioSidModel, K = g.SynthStudioSidKeys;
  assert.ok(M && K, 'model and keys load');
  for (const k of ['FIRST', 'LAST', 'REST', 'KEYOFF', 'KEYON']) assert.equal(K.NOTE[k], M.NOTE[k], 'NOTE.' + k + ' mirrors the model');
  for (const k of ['REPEAT', 'TRANSDOWN', 'TRANSUP']) assert.equal(K.ORDER[k], M.ORDER[k], 'ORDER.' + k + ' mirrors the model');
  assert.equal(K.MAX_ROWS, M.LIMITS.rows);
  assert.equal(K.ORDER_MAX, M.LIMITS.orderEntries);
  for (const code of K.NOTE_KEYS) assert.notEqual(M.noteForKey(code, 3), null, code + ' is a note key in the model');
  // Cells.
  assert.deepEqual(plain(K.cellText([0xBD, 0, 0, 0])), { note: M.noteName(0xBD), instr: '..', cmd: '.', data: '..' });
  assert.deepEqual(plain(K.cellText([0x84, 1, 0xF, 6])), { note: M.noteName(0x84), instr: '01', cmd: 'F', data: '06' });
  assert.deepEqual(K.writeNote([0xBD, 0, 3, 4], 0x84, 7), [0x84, 7, 3, 4], 'a real note takes the current instrument');
  assert.deepEqual(K.writeNote([0x84, 7, 0, 0], 0xBE, 2), [0xBE, 7, 0, 0], 'key off keeps the instrument');
  assert.deepEqual(K.writeHex([0x84, 0, 0, 0], 'instr', 0, 3), [0x84, 0x30, 0, 0]);
  assert.deepEqual(K.writeHex([0x84, 0x30, 0, 0], 'instr', 1, 15), [0x84, 0x3F, 0, 0]);
  assert.equal(K.writeHex([0x84, 0x3F, 0, 0], 'instr', 0, 4), null, 'instrument 4F does not exist');
  assert.deepEqual(K.writeHex([0x84, 1, 0, 0x12], 'data', 1, 0xA), [0x84, 1, 0, 0x1A]);
  assert.deepEqual(K.writeHex([0x84, 1, 0, 0], 'cmd', 0, 0xF), [0x84, 1, 0xF, 0]);
  assert.deepEqual(K.clearField([0x84, 1, 0xF, 6], 'note'), [0xBD, 0, 0xF, 6]);
  assert.deepEqual(K.clearField([0x84, 1, 0xF, 6], 'data'), [0x84, 1, 0, 0]);
  assert.equal(K.transposeNote(0xBC, 1), 0xBC, 'G#7 cannot go higher');
  assert.equal(K.transposeNote(0xBE, 1), 0xBE, 'key off is not transposed');
  assert.deepEqual(plain(K.stepCursor('data', 1, 0, 1)), { field: 'note', digit: 0, voice: 1 });
  assert.deepEqual(plain(K.stepCursor('note', 0, 0, -1)), { field: 'note', digit: 0, voice: 0 });
  // Order lists.
  for (const [b, label] of [[0x0A, '0A'], [0xD0, 'R1'], [0xDF, 'R0'], [0xF0, '+0'], [0xF2, '+2'], [0xEF, '-1'], [0xE0, '-10']]) {
    assert.equal(K.orderLabel(b), label, 'label of ' + b);
    assert.equal(K.parseOrderValue(label), b, 'parse of ' + label);
  }
  assert.equal(K.parseOrderValue('ff'), -1);
  assert.equal(K.parseOrderValue('zz'), -1);
  assert.equal(K.bumpOrder(0xCF, 1), 0xCF);
  assert.equal(K.bumpOrder(0xDF, 1), 0xDF);
  assert.equal(K.bumpOrder(0xE0, -1), 0xE0);
  const ins = K.insertEntry(Uint8Array.from([1, 2, 3]), 1, 1, 9);
  assert.deepEqual([...ins.list], [1, 9, 2, 3]);
  assert.equal(ins.restart, 2, 'restart keeps pointing at its entry');
  assert.equal(K.insertEntry(new Uint8Array(254), 0, 0, 1), null, 'order lists hold 254 entries');
  const del = K.deleteEntry(Uint8Array.from([1, 9, 2, 3]), 3, 1);
  assert.deepEqual([...del.list], [1, 2, 3]);
  assert.equal(del.restart, 2);
  assert.equal(K.deleteEntry(Uint8Array.from([5]), 0, 0), null, 'the last entry stays');
  // Keys.
  const ka = (code, key, mods, field) => plain(K.keyAction(code, key, mods || {}, { field: field || 'note' }));
  assert.deepEqual(ka('KeyZ', 'z'), { type: 'note', key: 'KeyZ' });
  assert.deepEqual(ka('Enter', 'Enter'), { type: 'special', note: 0xBE });
  assert.deepEqual(ka('Enter', 'Enter', { shift: true }), { type: 'special', note: 0xBF });
  assert.deepEqual(ka('KeyA', 'a', {}, 'instr'), { type: 'hex', value: 10 });
  assert.deepEqual(ka('KeyZ', 'z', { ctrl: true }), { type: 'undo' });
  assert.equal(K.keyAction('Digit8', '8', { alt: true }, { field: 'note' }), null, 'Alt+digit belongs to Synth Studio');
  assert.deepEqual(ka('End', 'End'), { type: 'row', row: -1, select: false });
  // Blocks on an empty song.
  const s = M.emptySong();
  s.patterns[0].set([0x84, 1, 0, 0], 0);
  s.patterns[1].set([0x90, 2, 0, 0], 0);
  const clip = K.copyBlock(s, [0, 1, 2], { row0: 0, voice0: 0, row1: 0, voice1: 1 });
  assert.deepEqual(plain(clip), { rows: 1, cols: 2, cells: [[0x84, 1, 0, 0], [0x90, 2, 0, 0]] });
  assert.deepEqual(plain(K.pasteCells(s, clip, [0, 1, 2], 4, 1)), [
    { pattern: 1, row: 4, note: 0x84, instr: 1, cmd: 0, data: 0 }, { pattern: 2, row: 4, note: 0x90, instr: 2, cmd: 0, data: 0 }]);
  assert.deepEqual(plain(K.transposeCells(s, [0, 1, 2], { row0: 0, voice0: 0, row1: 0, voice1: 2 }, 12)), [
    { pattern: 0, row: 0, note: 0x90 }, { pattern: 1, row: 0, note: 0x9C }]);
  assert.equal(K.errorKey({ code: 'no_free_command' }), 'sd_err_no_free_command');
  assert.equal(K.errorKey(new Error('x')), 'sd_err_edit');
}

async function p2bWiring() {
  const h = await p2bHelpers();
  p2bKeys(h);
}
```

In `main()`, add this line directly after the line that calls `p2aRuntime()`:

```js
  await p2bWiring();
```

The file must still end with `console.log('synth-studio-sid: all checks passed')` after `main()`.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: the earlier sections pass, then it fails with `Error: ENOENT: no such file or directory, open '...ui\js\desktop\apps\synth-studio-sid-keys.js'`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-keys.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio SID Studio: GoatTracker key map, cursor stops, cell, block and order-list edits.
// Pure functions only; the panel and the editor own the DOM. UMD, Node-testable.
// Adapted from synth-studio-tracker-keys.js
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.SynthStudioSidKeys = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  // The model is read lazily: bundles load in order and the Node loader has no require().
  const M = () => root.SynthStudioSidModel;
  const VOICES = 3;
  const MAX_ROWS = 128;
  const ORDER_MAX = 254;
  const OCTAVES = { min: 0, max: 7 };
  const NOTE = { FIRST: 0x60, LAST: 0xBC, REST: 0xBD, KEYOFF: 0xBE, KEYON: 0xBF };
  const ORDER = { REPEAT: 0xD0, TRANSDOWN: 0xE0, TRANSUP: 0xF0, LAST: 0xFE };
  const FIELDS = ['note', 'instr', 'cmd', 'data'];
  const STOPS = [['note', 0], ['instr', 0], ['instr', 1], ['cmd', 0], ['data', 0], ['data', 1]];
  const NOTE_KEYS = new Set(['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
      'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
      'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP']);
  const ERROR_KEYS = {
      unsupported_format: 'sd_err_format', bad_header: 'sd_err_format', file_too_large: 'sd_err_too_large',
      truncated: 'sd_err_truncated', bad_value: 'sd_err_bad_value', too_many_patterns: 'sd_err_too_many_patterns',
      too_many_subtunes: 'sd_err_too_many_subtunes', order_too_long: 'sd_err_order_too_long', pattern_too_long: 'sd_err_pattern_too_long',
      table_full: 'sd_err_table_full', no_free_pattern: 'sd_err_no_free_pattern', no_free_command: 'sd_err_no_free_command',
      last_subtune: 'sd_err_last_subtune'
  };
  const hex = (n, width) => (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const isNote = n => n >= NOTE.FIRST && n <= NOTE.LAST;

  // ---- cells: [note, instr, cmd, data] ----
  function rowsOf(song, pattern) { const p = song && song.patterns[pattern]; return p ? p.length >> 2 : 0; }
  function cellAt(song, pattern, row) {
      const p = song.patterns[pattern], o = row * 4;
      if (!p || row < 0 || o + 3 >= p.length) return [NOTE.REST, 0, 0, 0];
      return [p[o], p[o + 1], p[o + 2], p[o + 3]];
  }
  function cellText(c) {
      const fx = c[2] !== 0 || c[3] !== 0;
      return { note: M().noteName(c[0]), instr: c[1] ? hex(c[1], 2) : '..', cmd: fx ? hex(c[2], 1) : '.', data: fx ? hex(c[3], 2) : '..' };
  }
  function hexForKey(code, key) {
      const m = /^(?:Digit|Numpad)([0-9])$/.exec(String(code || ''));
      if (m) return Number(m[1]);
      const k = String(key || '');
      return /^[a-f]$/i.test(k) ? parseInt(k, 16) : -1;
  }
  function writeNote(c, note, instr) { return [note & 0xFF, isNote(note) ? clamp(instr | 0, 0, 63) : c[1], c[2], c[3]]; }
  function writeHex(c, field, digit, value) {
      const v = value & 15, out = c.slice();
      if (field === 'instr') {
          const i = digit === 0 ? (v << 4) | (c[1] & 15) : (c[1] & 0xF0) | v;
          if (i > 63) return null;
          out[1] = i;
      } else if (field === 'cmd') out[2] = v;
      else if (field === 'data') out[3] = digit === 0 ? (v << 4) | (c[3] & 15) : (c[3] & 0xF0) | v;
      else return null;
      return out;
  }
  function clearField(c, field) {
      if (field === 'note') return [NOTE.REST, 0, c[2], c[3]];
      if (field === 'instr') return [c[0], 0, c[2], c[3]];
      return [c[0], c[1], 0, 0];
  }
  function transposeNote(note, semis) {
      if (!isNote(note)) return note;
      const n = note + semis;
      return isNote(n) ? n : note;
  }
  function stepCursor(field, digit, voice, dir) {
      let i = STOPS.findIndex(s => s[0] === field && s[1] === (digit | 0));
      if (i < 0) i = 0;
      let v = voice | 0;
      i += dir < 0 ? -1 : 1;
      if (i < 0) { if (v > 0) { v--; i = STOPS.length - 1; } else i = 0; }
      else if (i >= STOPS.length) { if (v < VOICES - 1) { v++; i = 0; } else i = STOPS.length - 1; }
      return { field: STOPS[i][0], digit: STOPS[i][1], voice: v };
  }

  // ---- blocks: {row0, voice0, row1, voice1}; patterns = the pattern shown per voice ----
  function normBlock(b) {
      if (!b) return null;
      return {
          row0: clamp(Math.min(b.row0, b.row1) | 0, 0, MAX_ROWS - 1), row1: clamp(Math.max(b.row0, b.row1) | 0, 0, MAX_ROWS - 1),
          voice0: clamp(Math.min(b.voice0, b.voice1) | 0, 0, VOICES - 1), voice1: clamp(Math.max(b.voice0, b.voice1) | 0, 0, VOICES - 1)
      };
  }
  const cellOf = (pattern, row, c) => ({ pattern, row, note: c[0], instr: c[1], cmd: c[2], data: c[3] });
  function copyBlock(song, patterns, block) {
      const b = normBlock(block), rows = b.row1 - b.row0 + 1, cols = b.voice1 - b.voice0 + 1, cells = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push(cellAt(song, patterns[b.voice0 + c], b.row0 + r));
      return { rows, cols, cells };
  }
  function pasteCells(song, clip, patterns, row, voice) {
      const out = [];
      for (let c = 0; c < clip.cols && voice + c < VOICES; c++) {
          const p = patterns[voice + c], n = rowsOf(song, p);
          for (let r = 0; r < clip.rows && row + r < n; r++) out.push(cellOf(p, row + r, clip.cells[r * clip.cols + c]));
      }
      return out;
  }
  function clearCells(song, patterns, block) {
      const b = normBlock(block), out = [];
      for (let v = b.voice0; v <= b.voice1; v++) {
          const p = patterns[v], n = rowsOf(song, p);
          for (let r = b.row0; r <= b.row1 && r < n; r++) out.push(cellOf(p, r, [NOTE.REST, 0, 0, 0]));
      }
      return out;
  }
  function transposeCells(song, patterns, block, semis) {
      const b = normBlock(block), out = [];
      for (let v = b.voice0; v <= b.voice1; v++) {
          const p = patterns[v], n = rowsOf(song, p);
          for (let r = b.row0; r <= b.row1 && r < n; r++) {
              const c = cellAt(song, p, r), note = transposeNote(c[0], semis);
              if (note !== c[0]) out.push({ pattern: p, row: r, note });
          }
      }
      return out;
  }

  // ---- order lists (GoatTracker display: pattern "0A", repeat "R3" with R0 = 16 times, transpose "+2" / "-3") ----
  function orderKind(b) { return b < ORDER.REPEAT ? 'pattern' : b < ORDER.TRANSDOWN ? 'repeat' : b <= ORDER.LAST ? 'transpose' : 'invalid'; }
  function orderLabel(b) {
      const kind = orderKind(b);
      if (kind === 'pattern') return hex(b, 2);
      if (kind === 'repeat') return 'R' + hex((b - ORDER.REPEAT + 1) & 15, 1);
      if (kind === 'transpose') { const t = b - ORDER.TRANSUP; return (t < 0 ? '-' : '+') + Math.abs(t).toString(16).toUpperCase(); }
      return '??';
  }
  function parseOrderValue(text) {
      const s = String(text == null ? '' : text).trim().toUpperCase();
      let m = /^R([0-9A-F])$/.exec(s);
      if (m) return ORDER.REPEAT + (parseInt(m[1], 16) || 16) - 1;
      m = /^\+([0-9A-E])$/.exec(s);
      if (m) return ORDER.TRANSUP + parseInt(m[1], 16);
      m = /^-(10|[1-9A-F])$/.exec(s);
      if (m) return ORDER.TRANSUP - parseInt(m[1], 16);
      if (/^[0-9A-F]{1,2}$/.test(s)) { const b = parseInt(s, 16); return b <= ORDER.LAST ? b : -1; }
      return -1;
  }
  function bumpOrder(b, dir) {
      const kind = orderKind(b), d = dir < 0 ? -1 : 1;
      if (kind === 'pattern') return clamp(b + d, 0, ORDER.REPEAT - 1);
      if (kind === 'repeat') return clamp(b + d, ORDER.REPEAT, ORDER.TRANSDOWN - 1);
      if (kind === 'transpose') return clamp(b + d, ORDER.TRANSDOWN, ORDER.LAST);
      return b;
  }
  function insertEntry(list, restart, at, byte) {
      const src = Uint8Array.from(list);
      if (src.length >= ORDER_MAX || byte < 0 || byte > ORDER.LAST) return null;
      const i = clamp(at | 0, 0, src.length), out = new Uint8Array(src.length + 1);
      out.set(src.subarray(0, i), 0); out[i] = byte; out.set(src.subarray(i), i + 1);
      return { list: out, restart: src.length && i <= restart ? restart + 1 : restart };
  }
  function deleteEntry(list, restart, at) {
      const src = Uint8Array.from(list);
      if (src.length <= 1) return null;
      const i = clamp(at | 0, 0, src.length - 1), out = new Uint8Array(src.length - 1);
      out.set(src.subarray(0, i), 0); out.set(src.subarray(i + 1), i);
      let r = i < restart ? restart - 1 : restart;
      if (r >= out.length) r = out.length - 1;
      return { list: out, restart: r };
  }
  function setEntry(list, at, byte) {
      const out = Uint8Array.from(list);
      if (byte < 0 || byte > ORDER.LAST || at < 0 || at >= out.length) return null;
      out[at] = byte;
      return out;
  }

  // Maps one keydown to an editor action (spec 5.4). The editor decides focus and edit-mode rules.
  function keyAction(code, key, mods, state) {
      const m = mods || {}, s = state || {};
      if (m.alt) return null;
      const ctrl = !!(m.ctrl || m.meta), shift = !!m.shift, k = String(key || '').toLowerCase();
      if (ctrl) {
          if (k === 'z') return { type: shift ? 'redo' : 'undo' };
          if (k === 'y') return { type: 'redo' };
          if (k === 'c') return { type: 'copy' };
          if (k === 'x') return { type: 'cut' };
          if (k === 'v') return { type: 'paste' };
          if (code === 'ArrowUp' || code === 'ArrowDown') return { type: 'transpose', semis: (code === 'ArrowUp' ? 1 : -1) * (shift ? 12 : 1) };
          return null;
      }
      switch (code) {
          case 'Escape': return { type: 'edit' };
          case 'Space': return { type: shift ? 'playPattern' : 'playStop' };
          case 'ArrowUp': return { type: 'move', rows: -1, select: shift };
          case 'ArrowDown': return { type: 'move', rows: 1, select: shift };
          case 'PageUp': return { type: 'move', rows: -16, select: shift };
          case 'PageDown': return { type: 'move', rows: 16, select: shift };
          case 'Home': return { type: 'row', row: 0, select: shift };
          case 'End': return { type: 'row', row: -1, select: shift };
          case 'ArrowLeft': return { type: 'cursor', dir: -1, select: shift };
          case 'ArrowRight': return { type: 'cursor', dir: 1, select: shift };
          case 'Tab': return { type: 'voice', dir: shift ? -1 : 1 };
          case 'Delete': return { type: 'clear' };
          case 'Insert': return { type: 'insertRow' };
          case 'Backspace': return { type: 'deleteRow' };
          case 'NumpadAdd': case 'NumpadMultiply': return { type: 'octave', dir: 1 };
          case 'NumpadSubtract': case 'NumpadDivide': return { type: 'octave', dir: -1 };
          case 'Enter': case 'NumpadEnter':
              return !s.field || s.field === 'note' ? { type: 'special', note: shift ? NOTE.KEYON : NOTE.KEYOFF } : null;
          default: break;
      }
      if (shift) return null;
      if (!s.field || s.field === 'note') return NOTE_KEYS.has(code) ? { type: 'note', key: code } : null;
      const v = hexForKey(code, key);
      return v >= 0 ? { type: 'hex', value: v } : null;
  }
  function errorKey(err) { const code = err && err.code; return (code && ERROR_KEYS[code]) || 'sd_err_edit'; }

  return {
      VOICES, MAX_ROWS, ORDER_MAX, OCTAVES, NOTE, ORDER, FIELDS, STOPS, NOTE_KEYS, hex, rowsOf, cellAt, cellText, hexForKey,
      writeNote, writeHex, clearField, transposeNote, stepCursor, normBlock, copyBlock, pasteCells, clearCells, transposeCells,
      orderKind, orderLabel, parseOrderValue, bumpOrder, insertEntry, deleteEntry, setEntry, keyAction, errorKey
  };
});
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: no assertion error, and the last line is `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-keys.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: only the two staged files. `partial` and `truncated` are false; if either is true, run it again.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): key map, cursor and order-list helpers for the SID editor" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-keys.js scripts/test-synth-studio-sid.mjs
```
Expected: one commit with 2 files.

---

### Task 2: Editor view (`SynthStudioSidEditor`)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-editor.js`
- Modify: `scripts/test-synth-studio-sid.mjs` (add `p2bEditor`, call it in `p2bWiring`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Confirm the shared test file is clean (`git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE` prints `0`; otherwise stop and report). Run impact for the function you edit:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bWiring" --direction upstream --repo .
```
Expected: caller `main` in `scripts/test-synth-studio-sid.mjs`, risk LOW (or `UNKNOWN`; then confirm with `Select-String -Path scripts\test-synth-studio-sid.mjs -Pattern 'p2bWiring\('`, which shows the definition and the one call in `main()`).

Add above `async function p2bWiring()`:

```js
function p2bEditor(h) {
  const { assert, rd } = h;
  const src = rd('ui/js/desktop/apps/synth-studio-sid-editor.js');
  assert.ok(src.split('\n').length < 800, 'the editor stays under 800 lines');
  const sandbox = {};
  h.load('ui/js/desktop/apps/synth-studio-sid-editor.js', sandbox);
  assert.equal(typeof (sandbox.SynthStudioSidEditor && sandbox.SynthStudioSidEditor.create), 'function', 'SynthStudioSidEditor.create');
  for (const a of ['play-song', 'play-pattern', 'play-cursor', 'stop', 'record', 'octave-up', 'octave-down', 'undo', 'redo', 'follow', 'midi']) {
    assert.ok(src.includes("'" + a + "'"), 'transport action ' + a);
  }
  for (const attr of ['data-sd-subtune', 'data-sd-pos="', 'data-sd-tempo', 'data-sd-octave', 'data-sd-step', 'data-sd-clock', 'data-sd-model',
    'data-sd-volume', 'data-sd-curinstr', 'data-sd-orders="', 'data-sd-order="', 'data-sd-cell', 'data-sd-mute="', 'data-sd-solo="',
    'data-sd-gate="', 'data-sd-side', 'data-sd-popover']) {
    assert.ok(src.includes(attr), 'editor DOM contract ' + attr);
  }
  assert.ok(src.includes("'aurago:synth-studio:sid-editor:1'"), 'editor prefs key');
}
```

In `p2bWiring`, add after `p2bKeys(h);`:

```js
  p2bEditor(h);
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `Error: ENOENT: no such file or directory, open '...synth-studio-sid-editor.js'`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid-editor.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio SID Studio: the GoatTracker editor view (transport, order lists, pattern grid, keyboard, MIDI, jam,
// song settings). Plan 3 fills [data-sd-side] and the drawer.
// Adapted from synth-studio-tracker-editor.js
(function () {
  'use strict';
  const PREF_KEY = 'aurago:synth-studio:sid-editor:1';
  const FIELDS = ['note', 'instr', 'cmd', 'data'];
  const VOICES = [0, 1, 2];
  const HEX_SET = { adparam: 4, playerAddr: 4, zeroPage: 2 };
  const POPT = [['BUFFERED', 'sd_popt_buffered'], ['SOUNDEFFECTS', 'sd_popt_soundeffects'], ['VOLUME', 'sd_popt_volume'], ['AUTHORINFO', 'sd_popt_authorinfo'],
      ['ZPGHOSTREGS', 'sd_popt_zpghost'], ['NOOPTIMIZATION', 'sd_popt_noopt'], ['FULLBUFFERED', 'sd_popt_fullbuffered']];
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const int = (x, def) => (Number.isFinite(x) ? x | 0 : def);
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (_) { return {}; } }
  // The panel keeps `settings` in the same key, so every write merges into what is stored.
  function writePrefs(patch) { try { localStorage.setItem(PREF_KEY, JSON.stringify(Object.assign(readPrefs(), patch))); } catch (_) { /* private mode */ } }

  function create(v, container) {
      const M = window.SynthStudioSidModel, K = window.SynthStudioSidKeys;
      const tr = v.tr, esc = v.esc, fmt = v.fmt;
      const stored = readPrefs();
      const prefs = {
          octave: clamp(int(stored.octave, 3), K.OCTAVES.min, K.OCTAVES.max), step: clamp(int(stored.step, 1), 0, 16),
          follow: stored.follow !== false, highlight: stored.highlight === 16 ? 16 : 4, volume: clamp(int(stored.volume, 80), 0, 100)
      };
      const savePrefs = () => writePrefs({ octave: prefs.octave, step: prefs.step, follow: prefs.follow, highlight: prefs.highlight, volume: prefs.volume });
      const ac = new AbortController(), sig = ac.signal;
      v.signal.addEventListener('abort', () => ac.abort(), { once: true });
      let edit = false, midi = null, midiOn = false, lastSnap = null, clip = null, drag = null, solo = -1, playSig = '', playLead = -1;
      let shownRows = -1, rowEls = [], cellEls = [], cursorEl = null, cursorRow = null, blockEls = [], playEls = [];
      const shownPat = [-1, -1, -1], shown = [null, null, null], voiceOrder = [0, 0, 0], orderHtml = ['', '', ''], gateOn = [false, false, false];
      const held = new Set(), mutes = new Set();

      const key = (action, label, cls) => '<button type="button" class="ss-sd-key' + (cls ? ' ' + cls : '') + '" data-sd-action="' + action + '">' + esc(tr(label)) + '</button>';
      const toggle = (action, label, on) => '<button type="button" class="ss-sd-key ss-sd-toggle" data-sd-action="' + action + '" aria-pressed="' + on + '"><span class="ss-sd-led" aria-hidden="true"></span>' + esc(tr(label)) + '</button>';
      const mini = (attr, text, label) => '<button type="button" class="ss-sd-mini" ' + attr + ' aria-label="' + esc(tr(label)) + '" title="' + esc(tr(label)) + '">' + text + '</button>';
      const field = (label, inner, cls) => '<label class="ss-sd-field' + (cls ? ' ' + cls : '') + '"><span class="ss-sd-sil">' + esc(tr(label)) + '</span>' + inner + '</label>';
      const check = (attr, label) => '<label class="ss-sd-check"><input type="checkbox" ' + attr + '><span>' + esc(tr(label)) + '</span></label>';
      const hexInput = (attr, width) => '<input type="text" class="ss-sd-hex" ' + attr + ' maxlength="' + width + '" size="' + width + '" spellcheck="false" autocomplete="off">';
      const lcd = VOICES.map(vo => '<span class="ss-sd-lcd-v"><i>' + (vo + 1) + '</i><b data-sd-pos="' + vo + '">00 00 00</b></span>').join('');
      const cols = VOICES.map(vo => '<div class="ss-sd-ocol"><span class="ss-sd-sil">' + esc(fmt('sd_voice_n', { n: vo + 1 })) + '</span>' +
          '<ol class="ss-sd-olist" data-sd-orders="' + vo + '" aria-label="' + esc(fmt('sd_voice_n', { n: vo + 1 })) + '"></ol></div>').join('');
      container.innerHTML = '<div class="ss-sd-editor">' +
          '<div class="ss-sd-transport" role="toolbar" aria-label="' + esc(tr('sd_transport')) + '">' +
              '<div class="ss-sd-group">' + key('play-song', 'sd_song_play', 'is-primary') + key('play-pattern', 'sd_pattern_play') + key('play-cursor', 'sd_cursor_play') + key('stop', 'sd_stop') +
                  '<button type="button" class="ss-sd-key ss-sd-rec" data-sd-action="record" aria-pressed="false" title="' + esc(tr('sd_record_hint')) + '"><span class="ss-sd-led" aria-hidden="true"></span>' + esc(tr('sd_edit_mode')) + '</button></div>' +
              '<div class="ss-sd-group">' + field('sd_subtune', '<select data-sd-subtune></select>') +
                  mini('data-sd-action="subtune-add"', '+', 'sd_subtune_add') + mini('data-sd-action="subtune-remove"', '-', 'sd_subtune_remove') + '</div>' +
              '<div class="ss-sd-lcd" title="' + esc(tr('sd_pos') + ' / ' + tr('sd_pat') + ' / ' + tr('sd_row')) + '">' + lcd + '</div>' +
              '<div class="ss-sd-group">' + field('sd_tempo', '<input type="number" data-sd-tempo min="3" max="127" step="1" inputmode="numeric">') +
                  field('sd_step', '<input type="number" data-sd-step min="0" max="16" step="1" inputmode="numeric">') + '</div>' +
              '<div class="ss-sd-group"><span class="ss-sd-sil">' + esc(tr('sd_octave')) + '</span>' + mini('data-sd-action="octave-down"', '-', 'sd_octave_down') +
                  '<output class="ss-sd-out" data-sd-octave>' + prefs.octave + '</output>' + mini('data-sd-action="octave-up"', '+', 'sd_octave_up') + '</div>' +
              field('sd_cur_instr', hexInput('data-sd-curinstr', 2)) +
              field('sd_clock', '<select data-sd-clock><option value="1">PAL</option><option value="2">NTSC</option></select>') +
              field('sd_model', '<select data-sd-model><option value="1">6581</option><option value="2">8580</option></select>') +
              field('sd_volume', '<input type="range" data-ss-kind="knob" data-sd-volume min="0" max="100" step="1" value="' + prefs.volume + '" data-ss-default="80">', 'ss-sd-knob') +
              '<div class="ss-sd-group">' + toggle('follow', 'sd_follow', prefs.follow) + toggle('midi', 'sd_midi', false) + key('undo', 'sd_undo') + key('redo', 'sd_redo') + key('settings', 'sd_settings') + '</div>' +
          '</div>' +
          '<div class="ss-sd-body">' +
              '<aside class="ss-sd-plate ss-sd-orders" aria-label="' + esc(tr('sd_orders')) + '"><h3 class="ss-sd-title">' + esc(tr('sd_orders')) + '</h3>' +
                  '<div class="ss-sd-order-tools">' + mini('data-sd-order-op="insert"', 'INS', 'sd_order_insert') + mini('data-sd-order-op="delete"', 'DEL', 'sd_order_delete') +
                      mini('data-sd-order-op="duplicate"', 'DUP', 'sd_order_duplicate') + mini('data-sd-order-op="loop"', 'RST', 'sd_order_loop') +
                      mini('data-sd-order-op="transpose"', '+/-', 'sd_order_transpose') + mini('data-sd-order-op="repeat"', 'R', 'sd_order_repeat') +
                      mini('data-sd-order-op="down"', '&lt;', 'sd_order_down') + mini('data-sd-order-op="up"', '&gt;', 'sd_order_up') + '</div>' +
                  '<div class="ss-sd-order-edit">' + field('sd_order_value', hexInput('data-sd-order-value', 3)) +
                      field('sd_rows', '<input type="number" data-sd-prows min="1" max="128" step="1" inputmode="numeric">') + '</div>' +
                  '<div class="ss-sd-ocols">' + cols + '</div></aside>' +
              '<section class="ss-sd-gridwrap" data-sd-gridwrap><div class="ss-sd-gridhead" data-sd-gridhead></div>' +
                  '<div class="ss-sd-grid" data-sd-grid tabindex="0" role="grid" aria-label="' + esc(tr('sd_pattern')) + '"></div></section>' +
              '<aside class="ss-sd-side" data-sd-side></aside>' +
          '</div></div>';
      const $ = s => container.querySelector(s);
      const root = $('.ss-sd-editor'), grid = $('[data-sd-grid]'), head = $('[data-sd-gridhead]'), wrap = $('[data-sd-gridwrap]');
      const subtuneEl = $('[data-sd-subtune]'), tempoEl = $('[data-sd-tempo]'), stepEl = $('[data-sd-step]'), octaveEl = $('[data-sd-octave]'), instrEl = $('[data-sd-curinstr]');
      const clockEl = $('[data-sd-clock]'), modelEl = $('[data-sd-model]'), valueEl = $('[data-sd-order-value]'), rowsEl = $('[data-sd-prows]');
      const posEls = VOICES.map(vo => $('[data-sd-pos="' + vo + '"]')), ordersEl = VOICES.map(vo => $('[data-sd-orders="' + vo + '"]'));
      const btn = action => container.querySelector('[data-sd-action="' + action + '"]');
      const song = () => v.editor().song;
      const sel = () => v.selection.get();
      const playing = () => !!(lastSnap && lastSnap.playing);
      const editLive = () => (v.root.hasAttribute('data-sd-ready') && v.view() === 'editor' ? v.live('editor') : null);
      const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
      const setValue = (el, text, force) => { if (el && (force || document.activeElement !== el) && el.value !== text) el.value = text; };
      const subtuneOf = (s, at) => s.subtunes[at.subtune] || s.subtunes[0];
      const curPattern = at => at.patterns[at.voice];
      const rowsHere = at => K.rowsOf(song(), curPattern(at));

      // ---- grid ----
      function buildHead() {
          let hh = '<span class="ss-sd-rownum"></span>';
          for (const vo of VOICES) {
              hh += '<span class="ss-sd-vhead" data-sd-vhead="' + vo + '"><span class="ss-sd-vnum">' + esc(fmt('sd_voice_n', { n: vo + 1 })) + '</span>' +
                  '<span class="ss-sd-vpat" data-sd-vpat="' + vo + '" title="' + esc(tr('sd_pattern')) + '">00</span>' +
                  '<span class="ss-sd-gate" data-sd-gate="' + vo + '" role="img" aria-label="' + esc(fmt('sd_gate_voice', { n: vo + 1 })) + '"></span>' +
                  '<button type="button" class="ss-sd-mini" data-sd-mute="' + vo + '" aria-pressed="false" aria-label="' + esc(fmt('sd_mute_voice', { n: vo + 1 })) + '">M</button>' +
                  '<button type="button" class="ss-sd-mini" data-sd-solo="' + vo + '" aria-pressed="false" aria-label="' + esc(fmt('sd_solo_voice', { n: vo + 1 })) + '">S</button></span>';
          }
          head.innerHTML = hh;
          gateOn.fill(false);
      }
      function build(rows) {
          const h = prefs.highlight;
          let html = '';
          for (let r = 0; r < rows; r++) {
              html += '<div class="ss-sd-row' + (r % (h * 4) === 0 ? ' is-bar' : r % h === 0 ? ' is-beat' : '') + '" data-row="' + r + '" role="row"><span class="ss-sd-rownum" role="rowheader">' + K.hex(r, 2) + '</span>';
              for (const vo of VOICES) {
                  html += '<span class="ss-sd-cell" role="gridcell">';
                  for (const f of FIELDS) html += '<span class="ss-sd-f ss-sd-f-' + f + '" data-sd-cell data-voice="' + vo + '" data-row="' + r + '" data-field="' + f + '"></span>';
                  html += '</span>';
              }
              html += '</div>';
          }
          grid.innerHTML = html;
          rowEls = Array.from(grid.children);
          cellEls = Array.from(grid.querySelectorAll('[data-sd-cell]'));
          shownRows = rows; shownPat.fill(-1); shown.fill(null);
          cursorEl = null; cursorRow = null; blockEls = []; playEls = []; playLead = -1;
      }
      function paintField(el, text, dim) { if (!el) return; if (el.textContent !== text) el.textContent = text; el.classList.toggle('is-dim', dim); }
      function paintVoice(vo, rows) {
          const p = sel().patterns[vo], data = song().patterns[p] || new Uint8Array(0), len = data.length >> 2;
          const prev = shownPat[vo] === p ? shown[vo] : null;
          for (let r = 0; r < rows; r++) {
              const b = (r * 3 + vo) * 4, box = cellEls[b].parentElement, o = r * 4;
              if (r >= len) {
                  if (!box.classList.contains('is-void')) { box.classList.add('is-void'); for (let f = 0; f < 4; f++) paintField(cellEls[b + f], '', true); }
                  continue;
              }
              if (prev && !box.classList.contains('is-void') && o + 3 < prev.length && prev[o] === data[o] && prev[o + 1] === data[o + 1] && prev[o + 2] === data[o + 2] && prev[o + 3] === data[o + 3]) continue;
              box.classList.remove('is-void');
              const t = K.cellText([data[o], data[o + 1], data[o + 2], data[o + 3]]), noFx = !data[o + 2] && !data[o + 3];
              paintField(cellEls[b], t.note, data[o] === K.NOTE.REST);
              paintField(cellEls[b + 1], t.instr, !data[o + 1]);
              paintField(cellEls[b + 2], t.cmd, noFx);
              paintField(cellEls[b + 3], t.data, noFx);
          }
          shownPat[vo] = p; shown[vo] = data.slice();
          setText(head.querySelector('[data-sd-vpat="' + vo + '"]'), K.hex(p, 2));
      }
      function paintGrid() {
          const s = song(), at = sel();
          const rows = Math.max(1, ...at.patterns.map(p => K.rowsOf(s, p)));
          if (rows !== shownRows) build(rows);
          for (const vo of VOICES) paintVoice(vo, rows);
          paintCursor(); paintBlock(); paintPlay(lastSnap);
      }
      function paintCursor() {
          const at = sel(), el = cellEls[(at.row * 3 + at.voice) * 4 + Math.max(0, FIELDS.indexOf(at.field))] || null;
          if (cursorEl !== el) { if (cursorEl) cursorEl.classList.remove('is-cursor'); cursorEl = el; if (el) el.classList.add('is-cursor'); }
          if (el) el.dataset.digit = String(at.digit | 0);
          const row = rowEls[at.row] || null;
          if (cursorRow !== row) { if (cursorRow) cursorRow.classList.remove('is-cursor-row'); cursorRow = row; if (row) row.classList.add('is-cursor-row'); }
      }
      function paintBlock() {
          blockEls.forEach(el => el.classList.remove('is-sel'));
          blockEls = [];
          const b = K.normBlock(sel().block);
          if (!b) return;
          for (let r = b.row0; r <= b.row1 && r < shownRows; r++) {
              for (let vo = b.voice0; vo <= b.voice1; vo++) { const el = cellEls[(r * 3 + vo) * 4]; if (el) { el.parentElement.classList.add('is-sel'); blockEls.push(el.parentElement); } }
          }
      }
      function paintPlay(snap) {
          playEls.forEach(el => el.classList.remove('is-play'));
          playEls = [];
          const g = snap && snap.playing && snap.goat, at = sel();
          let lead = -1;
          if (g) {
              for (const vo of VOICES) {
                  const st = g.voices[vo];
                  if (!st || st.pattern !== at.patterns[vo]) continue;
                  const el = cellEls[(st.row * 3 + vo) * 4];
                  if (el) { el.parentElement.classList.add('is-play'); playEls.push(el.parentElement); if (lead < 0) lead = st.row; }
              }
          }
          if (lead !== playLead) { playLead = lead; if (lead >= 0 && prefs.follow) reveal(lead, true); }
      }
      // The header is sticky inside the scroller, so the visible rows start below it.
      function reveal(row, centre) {
          const el = rowEls[row];
          if (!el) return;
          const top = el.offsetTop, h = el.offsetHeight, headH = head.offsetHeight, view = wrap.clientHeight - headH;
          if (centre) wrap.scrollTop = Math.max(0, top - headH - (view - h) / 2);
          else if (top - headH < wrap.scrollTop) wrap.scrollTop = top - headH;
          else if (top + h > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = top + h - wrap.clientHeight;
      }
      function paintGates(snap) {
          const regs = snap && snap.regs;
          for (const vo of VOICES) {
              const on = !!(regs && (regs[vo * 7 + 4] & 1));
              if (on === gateOn[vo]) continue;
              gateOn[vo] = on;
              const el = head.querySelector('[data-sd-gate="' + vo + '"]');
              if (el) el.classList.toggle('is-on', on);
          }
      }
      function paintLcd() {
          const at = sel(), g = playing() && lastSnap.goat;
          for (const vo of VOICES) {
              const st = g && g.voices[vo];
              setText(posEls[vo], K.hex(st ? st.order : voiceOrder[vo], 2) + ' ' + K.hex(st ? st.pattern : at.patterns[vo], 2) + ' ' + K.hex(st ? st.row : at.row, 2));
          }
      }

      // ---- order lists, subtunes and settings ----
      function renderOrders() {
          const s = song(), at = sel(), sub = subtuneOf(s, at), g = playing() && lastSnap.goat;
          for (const vo of VOICES) {
              const ord = sub[vo], list = ord.list;
              let html = '';
              for (let i = 0; i < list.length; i++) {
                  const cls = 'ss-sd-oentry is-' + K.orderKind(list[i]) + (i === ord.restart ? ' is-loop' : '') + (vo === at.voice && i === at.order ? ' is-current' : '') +
                      (g && g.voices[vo] && g.voices[vo].order === i ? ' is-play' : '');
                  html += '<li><button type="button" class="' + cls + '" data-sd-order="' + i + '" data-voice="' + vo + '"><span class="ss-sd-onum">' + K.hex(i, 2) + '</span>' + esc(K.orderLabel(list[i])) + '</button></li>';
              }
              html += '<li class="ss-sd-oend" data-sd-order-end="' + vo + '">RST ' + K.hex(ord.restart, 2) + '</li>';
              if (html !== orderHtml[vo]) { orderHtml[vo] = html; ordersEl[vo].innerHTML = html; }
          }
          paintOrderEdit();
      }
      function paintOrderEdit(force) {
          const s = song(), at = sel(), b = subtuneOf(s, at)[at.voice].list[at.order];
          setValue(valueEl, b == null ? '' : K.orderLabel(b), force);
          setValue(rowsEl, String(K.rowsOf(s, curPattern(at))), force);
      }
      function paintSubtunes() {
          const count = Math.max(1, M.subtuneCount(song())), at = sel();
          if (subtuneEl.options.length !== count) {
              let html = '';
              for (let i = 0; i < count; i++) html += '<option value="' + i + '">' + (i + 1) + '</option>';
              subtuneEl.innerHTML = html;
          }
          subtuneEl.value = String(Math.min(at.subtune, count - 1));
          btn('subtune-add').disabled = v.readonly() || count >= M.LIMITS.subtunes;
          btn('subtune-remove').disabled = v.readonly() || count <= 1;
      }
      function paintSettings(force) {
          const at = sel(), st = v.settings.get();
          setValue(tempoEl, String(M.startTempo(song(), at.subtune)), force);
          setValue(stepEl, String(prefs.step), force);
          setText(octaveEl, String(prefs.octave));
          setValue(instrEl, K.hex(at.instrument, 2), force);
          setValue(clockEl, String(st.clock), force);
          setValue(modelEl, String(st.model), force);
      }
      function paintTransport() {
          const ed = v.editor(), ro = v.readonly();
          root.classList.toggle('is-edit', edit);
          btn('record').setAttribute('aria-pressed', String(edit));
          btn('record').disabled = ro;
          btn('follow').setAttribute('aria-pressed', String(!!prefs.follow));
          btn('midi').setAttribute('aria-pressed', String(midiOn));
          btn('undo').disabled = ro || !ed.canUndo();
          btn('redo').disabled = ro || !ed.canRedo();
          container.querySelectorAll('[data-sd-order-op]').forEach(b => { b.disabled = ro; });
      }
      function render() { paintGrid(); renderOrders(); paintSubtunes(); paintSettings(true); paintTransport(); paintLcd(); applyMutes(); }

      // ---- engine output, play and jam ----
      function applyMutes() {
          const live = v.live('editor');
          for (const vo of VOICES) {
              const muted = solo >= 0 ? vo !== solo : mutes.has(vo);
              if (live) { try { live.mute(0, vo, muted); } catch (err) { console.error(err); } }
              const m = head.querySelector('[data-sd-mute="' + vo + '"]'), s = head.querySelector('[data-sd-solo="' + vo + '"]'), h = head.querySelector('[data-sd-vhead="' + vo + '"]');
              if (m) m.setAttribute('aria-pressed', String(solo < 0 && mutes.has(vo)));
              if (s) s.setAttribute('aria-pressed', String(solo === vo));
              if (h) h.classList.toggle('is-muted', muted);
          }
      }
      function applyOutput() {
          const live = v.live('editor');
          if (live) { try { live.setVolume(prefs.volume / 100); } catch (err) { console.error(err); } }
          applyMutes();
      }
      function withLive(fn) {
          const live = editLive();
          if (!live) { v.notice(tr('sd_loading')); return; }
          v.beforePlay();
          try { fn(live, sel()); } catch (err) { console.error(err); }
      }
      const playSong = () => withLive((live, at) => live.playSong(at.subtune, -1, 0));
      const playPattern = () => withLive((live, at) => live.playPatterns(at.subtune, at.patterns.slice(), 0));
      const playCursor = () => withLive((live, at) => live.playSong(at.subtune, at.order, at.row));
      function stop() { const live = v.live('editor'); if (live) { try { live.stop(); } catch (_) { /* closed */ } } releaseAll(); }
      function jam(id, note) {
          const live = editLive();
          if (!live) return;
          const at = sel();
          try { live.noteOn(id, at.voice, note, at.instrument); } catch (err) { console.error(err); return; }
          held.add(id);
      }
      function release(id) { if (!held.has(id)) return; held.delete(id); const live = v.live('editor'); if (live) { try { live.noteOff(id); } catch (_) { /* closed */ } } }
      function releaseAll() { for (const id of [...held]) release(id); }

      // ---- editing ----
      const cellOp = (at, c) => ({ type: 'cells', cells: [{ pattern: curPattern(at), row: at.row, note: c[0], instr: c[1], cmd: c[2], data: c[3] }] });
      const blockOrCell = at => at.block || { row0: at.row, row1: at.row, voice0: at.voice, voice1: at.voice };
      function extend(at, row, voice) { const b = at.block || { row0: at.row, voice0: at.voice, row1: at.row, voice1: at.voice }; return { row0: b.row0, voice0: b.voice0, row1: row, voice1: voice }; }
      function setEdit(on) { edit = !!on && !v.readonly(); paintTransport(); }
      function advance() { const at = sel(), n = rowsHere(at); if (prefs.step && n) v.selection.set({ row: (at.row + prefs.step) % n }); }
      function moveTo(row, select) {
          const at = sel(), r = clamp(row, 0, Math.max(0, shownRows - 1)), patch = { row: r };
          if (select) patch.block = extend(at, r, at.block ? at.block.voice1 : at.voice);
          else if (at.block) patch.block = null;
          v.selection.set(patch);
      }
      function writeNote(note) {
          const at = sel();
          if (at.row >= rowsHere(at)) return;
          const old = K.cellAt(song(), curPattern(at), at.row), c = K.writeNote(old, note, at.instrument);
          if (c.every((x, i) => x === old[i]) || v.apply(cellOp(at, c))) advance();
      }
      function noteKey(code, repeat) {
          const note = M.noteForKey(code, prefs.octave);
          if (note == null || repeat) return true;
          jam('kb:' + code, note);
          if (edit && sel().field === 'note' && !v.readonly()) writeNote(note);
          return true;
      }
      function hexKey(value) {
          const at = sel();
          if (at.row >= rowsHere(at)) return;
          const c = K.writeHex(K.cellAt(song(), curPattern(at), at.row), at.field, at.digit, value);
          if (c && v.apply(cellOp(at, c))) advance();
      }
      function clear() {
          const at = sel();
          if (at.block) { const cells = K.clearCells(song(), at.patterns, at.block); if (cells.length) v.apply({ type: 'cells', cells }); return; }
          if (at.row >= rowsHere(at)) return;
          if (v.apply(cellOp(at, K.clearField(K.cellAt(song(), curPattern(at), at.row), at.field)))) advance();
      }
      function insertRow() { const at = sel(); if (at.row < rowsHere(at)) v.apply({ type: 'insertRow', pattern: curPattern(at), row: at.row }); }
      function deleteRow() {
          const at = sel(), row = at.row > 0 ? at.row - 1 : 0;
          if (row >= rowsHere(at)) return;
          if (v.apply({ type: 'deleteRow', pattern: curPattern(at), row }) && at.row > 0) v.selection.set({ row });
      }
      function copy() { const at = sel(); clip = K.copyBlock(song(), at.patterns, blockOrCell(at)); }
      function cut() { const at = sel(); copy(); const cells = K.clearCells(song(), at.patterns, blockOrCell(at)); if (cells.length) v.apply({ type: 'cells', cells }); }
      function paste() { if (!clip) return; const at = sel(), cells = K.pasteCells(song(), clip, at.patterns, at.row, at.voice); if (cells.length) v.apply({ type: 'cells', cells }); }
      function transpose(semis) { const at = sel(), cells = K.transposeCells(song(), at.patterns, blockOrCell(at), semis); if (cells.length) v.apply({ type: 'cells', cells }); }
      function octave(dir) { prefs.octave = clamp(prefs.octave + dir, K.OCTAVES.min, K.OCTAVES.max); savePrefs(); paintSettings(); }
      function cursor(dir, select) {
          const at = sel();
          if (select) { const vo = clamp((at.block ? at.block.voice1 : at.voice) + dir, 0, 2); v.selection.set({ block: extend(at, at.block ? at.block.row1 : at.row, vo) }); return true; }
          const next = K.stepCursor(at.field, at.digit, at.voice, dir);
          v.selection.set(Object.assign(next, { order: voiceOrder[next.voice], block: null }));
          return true;
      }
      function voice(dir) {
          const vo = sel().voice + dir;
          if (vo < 0 || vo > 2) return false;
          v.selection.set({ voice: vo, order: voiceOrder[vo], field: 'note', digit: 0, block: null });
          return true;
      }
      // Clicking an order entry shows its pattern in that voice; Shift+click does it for all three voices.
      function pick(vo, index, all) {
          const s = song(), at = sel(), patterns = at.patterns.slice();
          for (const t of all ? VOICES : [vo]) {
              const hit = M.patternAt(s, at.subtune, t, index);
              if (hit) { patterns[t] = hit.pattern; voiceOrder[t] = index; }
          }
          v.selection.set({ voice: vo, order: index, patterns, block: null });
          paintLcd();
      }
      function orderOp(op) {
          const s = song(), at = sel(), ord = subtuneOf(s, at)[at.voice], i = at.order, cur = ord.list[i];
          let r = null, focus = i;
          switch (op) {
              case 'insert': r = K.insertEntry(ord.list, ord.restart, i + 1, cur == null ? curPattern(at) : cur); focus = Math.min(i + 1, ord.list.length); break;
              case 'delete': r = K.deleteEntry(ord.list, ord.restart, i); if (r) focus = Math.min(i, r.list.length - 1); break;
              case 'loop': if (cur != null) r = { list: Uint8Array.from(ord.list), restart: i }; break;
              case 'transpose': r = K.insertEntry(ord.list, ord.restart, i, K.ORDER.TRANSUP); break;
              case 'repeat': r = K.insertEntry(ord.list, ord.restart, i, K.ORDER.REPEAT + 1); break;
              case 'down': case 'up': if (cur != null) { const list = K.setEntry(ord.list, i, K.bumpOrder(cur, op === 'up' ? 1 : -1)); if (list) r = { list, restart: ord.restart }; } break;
              case 'duplicate': {
                  const free = M.freePattern(s);
                  if (free < 0) { v.notice(tr('sd_err_no_free_pattern')); return; }
                  const ins = K.insertEntry(ord.list, ord.restart, i + 1, free);
                  if (!ins) { v.notice(tr('sd_err_order_too_long')); return; }
                  const ops = [{ type: 'copyPattern', from: curPattern(at), to: free }, { type: 'order', subtune: at.subtune, voice: at.voice, list: ins.list, restart: ins.restart }];
                  if (v.apply({ type: 'batch', ops })) pick(at.voice, Math.min(i + 1, ins.list.length - 1), false);
                  return;
              }
              default: return;
          }
          if (!r) { if (op === 'insert' || op === 'transpose' || op === 'repeat') v.notice(tr('sd_err_order_too_long')); return; }
          if (v.apply({ type: 'order', subtune: at.subtune, voice: at.voice, list: r.list, restart: r.restart })) pick(at.voice, Math.max(0, focus), false);
      }
      function orderValueChanged() {
          const at = sel(), ord = subtuneOf(song(), at)[at.voice], b = K.parseOrderValue(valueEl.value);
          const list = b < 0 ? null : K.setEntry(ord.list, at.order, b);
          if (!list) { v.notice(tr('sd_err_order_value')); paintOrderEdit(true); return; }
          if (v.apply({ type: 'order', subtune: at.subtune, voice: at.voice, list, restart: ord.restart })) pick(at.voice, at.order, false);
          else paintOrderEdit(true);
      }
      function rowsChanged() {
          const at = sel(), n = Math.round(Number(rowsEl.value));
          if (!Number.isFinite(n) || n < 1 || n > M.LIMITS.rows || !v.apply({ type: 'patternRows', pattern: curPattern(at), rows: n })) paintOrderEdit(true);
      }
      function selectSubtune(n) {
          const s = song(), count = Math.max(1, M.subtuneCount(s)), sub = clamp(n | 0, 0, count - 1), at = sel();
          voiceOrder.fill(0);
          const patterns = VOICES.map(vo => { const hit = M.patternAt(s, sub, vo, 0); return hit ? hit.pattern : at.patterns[vo]; });
          v.selection.set({ subtune: sub, order: 0, patterns, row: 0, block: null });
          const live = v.live('editor');
          if (live) { try { live.selectSubtune(sub); } catch (err) { console.error(err); } }
          paintSubtunes(); paintSettings(true);
      }
      function addSubtune() { if (v.apply({ type: 'addSubtune' })) selectSubtune(M.subtuneCount(song()) - 1); }
      function removeSubtune() { const at = sel(); if (v.apply({ type: 'removeSubtune', subtune: at.subtune })) selectSubtune(Math.min(at.subtune, M.subtuneCount(song()) - 1)); }
      function tempoChanged() {
          const n = Math.round(Number(tempoEl.value));
          if (!Number.isFinite(n)) { paintSettings(true); return; }
          let op;
          try { op = M.setStartTempo(song(), sel().subtune, clamp(n, 3, 127)); } catch (err) { v.notice(tr(K.errorKey(err))); paintSettings(true); return; }
          if (!v.apply(op)) paintSettings(true);
      }
      function instrChanged() {
          const n = parseInt(String(instrEl.value).trim(), 16);
          if (n >= 1 && n <= M.LIMITS.instruments) v.selection.set({ instrument: n });
          paintSettings(true);
      }

      // ---- keyboard (called by the panel; true = handled) ----
      function keydown(e) {
          const at = sel();
          const a = K.keyAction(e.code, e.key, { ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey }, { field: at.field });
          if (!a) return false;
          switch (a.type) {
              case 'undo': v.undo(); return true;
              case 'redo': v.redo(); return true;
              case 'edit': setEdit(!edit); return true;
              case 'playStop': if (playing()) stop(); else playSong(); return true;
              case 'playPattern': playPattern(); return true;
              case 'octave': octave(a.dir); return true;
              case 'note': return noteKey(a.key, e.repeat);
              default: break;
          }
          if (!(document.activeElement === grid || grid.contains(document.activeElement))) return false;
          const n = Math.max(1, rowsHere(at));
          switch (a.type) {
              case 'move': moveTo(Math.abs(a.rows) === 1 && !a.select ? (at.row + a.rows + n) % n : at.row + a.rows, a.select); return true;
              case 'row': moveTo(a.row < 0 ? n - 1 : a.row, a.select); return true;
              case 'cursor': return cursor(a.dir, a.select);
              case 'voice': return voice(a.dir);
              case 'copy': copy(); return true;
              default: break;
          }
          if (!edit || v.readonly()) return false;
          switch (a.type) {
              case 'special': writeNote(a.note); return true;
              case 'hex': hexKey(a.value); return true;
              case 'clear': clear(); return true;
              case 'insertRow': insertRow(); return true;
              case 'deleteRow': deleteRow(); return true;
              case 'cut': cut(); return true;
              case 'paste': paste(); return true;
              case 'transpose': transpose(a.semis); return true;
              default: return false;
          }
      }
      function keyup(e) { if (e && e.code) release('kb:' + e.code); }

      // ---- MIDI ----
      function midiNote(pitch, on) {
          const id = 'midi:' + pitch;
          if (!on) { release(id); return; }
          if (!v.active()) return;
          const note = M.midiToNote(pitch);
          if (note == null) return;
          jam(id, note);
          if (edit && sel().field === 'note' && !v.readonly()) writeNote(note);
      }
      async function toggleMidi() {
          if (midiOn) { try { midi.disconnect(); } catch (_) { /* already gone */ } midiOn = false; paintTransport(); return; }
          if (!window.SynthStudioMIDI) { v.notice(tr('sd_midi_unsupported')); return; }
          if (!midi) midi = window.SynthStudioMIDI.create({ onNoteOn: ev => midiNote(ev.pitch, true), onNoteOff: ev => midiNote(ev.pitch, false), onState: () => {} });
          try {
              const inputs = await midi.connect();
              if (!inputs || !inputs.length) { v.notice(tr('sd_midi_none')); return; }
              await midi.select(inputs[0].id);
              midiOn = true;
              v.notice(fmt('sd_midi_connected', { name: inputs[0].name || inputs[0].id }));
          } catch (err) {
              v.notice(tr(err && err.code === 'E_MIDI_DENIED' ? 'sd_midi_denied' : 'sd_midi_unsupported'));
          } finally { paintTransport(); }
      }

      // ---- song settings popover (names, playback controls, export options) ----
      const pop = document.createElement('div');
      pop.className = 'ss-sd-popover ss-sd-settings';
      pop.setAttribute('data-sd-popover', '');
      pop.setAttribute('data-sd-settings', '');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', tr('sd_settings'));
      pop.hidden = true;
      pop.innerHTML = '<fieldset class="ss-sd-fieldset"><legend>' + esc(tr('sd_song')) + '</legend>' +
              field('sd_song_name', '<input type="text" data-sd-song="name" maxlength="31" spellcheck="false">') +
              field('sd_song_author', '<input type="text" data-sd-song="author" maxlength="31" spellcheck="false">') +
              field('sd_song_copyright', '<input type="text" data-sd-song="copyright" maxlength="31" spellcheck="false">') + '</fieldset>' +
          '<fieldset class="ss-sd-fieldset"><legend>' + esc(tr('sd_playback')) + '</legend>' +
              field('sd_multiplier', '<input type="number" data-sd-set="multiplier" min="0" max="16" step="1" inputmode="numeric">') +
              field('sd_hardrestart', hexInput('data-sd-set="adparam"', 4)) +
              check('data-sd-set="fineVibrato"', 'sd_fine_vibrato') + check('data-sd-set="optimizePulse"', 'sd_opt_pulse') + check('data-sd-set="optimizeRealtime"', 'sd_opt_realtime') +
              field('sd_highlight', '<select data-sd-highlight><option value="4">4</option><option value="16">16</option></select>') + '</fieldset>' +
          '<fieldset class="ss-sd-fieldset"><legend>' + esc(tr('sd_export_options')) + '</legend>' +
              field('sd_player_addr', hexInput('data-sd-set="playerAddr"', 4)) + field('sd_zero_page', hexInput('data-sd-set="zeroPage"', 2)) +
              POPT.map(p => check('data-sd-popt="' + M.PLAYER_OPTIONS[p[0]] + '"', p[1])).join('') + '</fieldset>';
      v.root.appendChild(pop);
      function paintPopover() {
          if (pop.hidden) return;
          const s = song(), st = v.settings.get(), ro = v.readonly();
          pop.querySelectorAll('[data-sd-song]').forEach(el => { setValue(el, String(s[el.dataset.sdSong] || '')); el.disabled = ro; });
          pop.querySelectorAll('[data-sd-set]').forEach(el => {
              const k = el.dataset.sdSet;
              if (el.type === 'checkbox') el.checked = !!st[k];
              else setValue(el, HEX_SET[k] ? K.hex(st[k], HEX_SET[k]) : String(st[k]));
          });
          pop.querySelectorAll('[data-sd-popt]').forEach(el => { el.checked = !!(st.playerOptions & Number(el.dataset.sdPopt)); });
          setValue(pop.querySelector('[data-sd-highlight]'), String(prefs.highlight));
      }
      function toggleSettings(anchor) {
          pop.hidden = !pop.hidden;
          if (pop.hidden || !anchor) return;
          const r = anchor.getBoundingClientRect(), base = v.root.getBoundingClientRect();
          pop.style.left = Math.max(8, Math.round(Math.min(r.left - base.left, base.width - pop.offsetWidth - 8))) + 'px';
          pop.style.top = Math.round(r.bottom - base.top + 4) + 'px';
          paintPopover();
          const first = pop.querySelector('input, select');
          if (first) first.focus();
      }
      pop.addEventListener('change', e => {
          const t = e.target;
          if (t.matches('[data-sd-song]')) {
              const op = { type: 'names' };
              op[t.dataset.sdSong] = String(t.value).slice(0, M.LIMITS.nameChars);
              if (!v.apply(op)) paintPopover();
              return;
          }
          if (t.matches('[data-sd-highlight]')) { prefs.highlight = Number(t.value) === 16 ? 16 : 4; savePrefs(); shownRows = -1; paintGrid(); return; }
          if (t.matches('[data-sd-popt]')) {
              const bit = Number(t.dataset.sdPopt), cur = v.settings.get().playerOptions;
              v.settings.set({ playerOptions: t.checked ? cur | bit : cur & ~bit });
              return;
          }
          if (!t.matches('[data-sd-set]')) return;
          const k = t.dataset.sdSet, text = String(t.value).trim();
          let value;
          if (t.type === 'checkbox') value = t.checked ? 1 : 0;
          else if (HEX_SET[k]) value = /^[0-9a-f]{1,4}$/i.test(text) ? parseInt(text, 16) : NaN;
          else value = Math.round(Number(text));
          if (!Number.isFinite(value)) { paintPopover(); return; }
          const patch = {};
          patch[k] = value;
          v.settings.set(patch);
      }, { signal: sig });
      document.addEventListener('pointerdown', e => {
          if (!pop.hidden && !pop.contains(e.target) && !(e.target.closest && e.target.closest('[data-sd-action="settings"]'))) pop.hidden = true;
      }, { signal: sig });

      // ---- events ----
      function run(id, b) {
          switch (id) {
              case 'play-song': playSong(); break;
              case 'play-pattern': playPattern(); break;
              case 'play-cursor': playCursor(); break;
              case 'stop': stop(); break;
              case 'record': setEdit(!edit); grid.focus({ preventScroll: true }); break;
              case 'octave-up': octave(1); break;
              case 'octave-down': octave(-1); break;
              case 'follow': prefs.follow = !prefs.follow; savePrefs(); paintTransport(); break;
              case 'midi': toggleMidi(); break;
              case 'undo': v.undo(); break;
              case 'redo': v.redo(); break;
              case 'settings': toggleSettings(b); break;
              case 'subtune-add': addSubtune(); break;
              case 'subtune-remove': removeSubtune(); break;
              default: break;
          }
      }
      container.addEventListener('click', e => {
          const b = e.target.closest('[data-sd-action]');
          if (b && container.contains(b)) { if (!b.disabled) run(b.dataset.sdAction, b); return; }
          const o = e.target.closest('[data-sd-order]');
          if (o) { pick(+o.dataset.voice, +o.dataset.sdOrder, e.shiftKey); return; }
          const op = e.target.closest('[data-sd-order-op]');
          if (op) { if (!op.disabled && !v.readonly()) orderOp(op.dataset.sdOrderOp); return; }
          const m = e.target.closest('[data-sd-mute]');
          if (m) { const vo = +m.dataset.sdMute; if (mutes.has(vo)) mutes.delete(vo); else mutes.add(vo); solo = -1; applyMutes(); return; }
          const s = e.target.closest('[data-sd-solo]');
          if (s) { const vo = +s.dataset.sdSolo; solo = solo === vo ? -1 : vo; applyMutes(); }
      }, { signal: sig });
      container.addEventListener('change', e => {
          const t = e.target;
          if (t === subtuneEl) selectSubtune(Number(t.value));
          else if (t === tempoEl) tempoChanged();
          else if (t === stepEl) { const n = Math.round(Number(t.value)); if (Number.isFinite(n)) { prefs.step = clamp(n, 0, 16); savePrefs(); } paintSettings(true); }
          else if (t === instrEl) instrChanged();
          else if (t === clockEl) v.settings.set({ clock: Number(t.value) === 2 ? 2 : 1 });
          else if (t === modelEl) v.settings.set({ model: Number(t.value) === 2 ? 2 : 1 });
          else if (t === valueEl) orderValueChanged();
          else if (t === rowsEl) rowsChanged();
      }, { signal: sig });
      container.addEventListener('input', e => {
          if (e.target.matches('[data-sd-volume]')) { prefs.volume = clamp(Number(e.target.value) | 0, 0, 100); savePrefs(); applyOutput(); }
      }, { signal: sig });
      grid.addEventListener('pointerdown', e => {
          const f = e.button === 0 && e.target.closest('[data-sd-cell]');
          if (!f) return;
          const row = +f.dataset.row, vo = +f.dataset.voice, at = sel();
          if (e.shiftKey) { v.selection.set({ block: extend(at, row, vo) }); return; }
          const r = f.getBoundingClientRect(), two = f.dataset.field === 'instr' || f.dataset.field === 'data';
          const patch = { row, voice: vo, field: f.dataset.field, digit: two && e.clientX > r.left + r.width / 2 ? 1 : 0, block: null };
          if (vo !== at.voice) patch.order = voiceOrder[vo];
          v.selection.set(patch);
          drag = { row, vo };
      }, { signal: sig });
      grid.addEventListener('pointermove', e => {
          if (!drag || !(e.buttons & 1)) return;
          const f = e.target.closest('[data-sd-cell]');
          if (!f) return;
          const row = +f.dataset.row, vo = +f.dataset.voice;
          if (row !== drag.row || vo !== drag.vo || sel().block) v.selection.set({ block: { row0: drag.row, voice0: drag.vo, row1: row, voice1: vo } });
      }, { signal: sig });
      window.addEventListener('pointerup', () => { drag = null; }, { signal: sig });
      window.addEventListener('blur', releaseAll, { signal: sig });
      v.on('song', (syncs, meta) => {
          if (meta && meta.document) voiceOrder.fill(0);
          const s = song(), at = sel();
          for (const vo of VOICES) voiceOrder[vo] = Math.min(voiceOrder[vo], Math.max(0, subtuneOf(s, at)[vo].list.length - 1));
          paintGrid(); renderOrders(); paintSubtunes(); paintSettings(); paintTransport(); paintLcd(); paintPopover();
      });
      v.on('snapshot', (snap, owner) => {
          if (owner !== 'editor') return;
          lastSnap = snap;
          const g = snap.playing && snap.goat;
          if (g && prefs.follow) {
              const at = sel(), pats = VOICES.map(vo => (g.voices[vo] && g.voices[vo].pattern < M.LIMITS.patterns ? g.voices[vo].pattern : at.patterns[vo]));
              VOICES.forEach(vo => { if (g.voices[vo]) voiceOrder[vo] = g.voices[vo].order; });
              if (pats.some((p, i) => p !== at.patterns[i]) || voiceOrder[at.voice] !== at.order) v.selection.set({ patterns: pats, order: voiceOrder[at.voice] });
          }
          paintPlay(snap); paintGates(snap); paintLcd();
          const nextSig = g ? VOICES.map(vo => (g.voices[vo] ? g.voices[vo].order : -1)).join(',') : '';
          if (nextSig !== playSig) { playSig = nextSig; renderOrders(); }
      });
      v.on('live', info => { if (info && info.owner === 'editor') applyOutput(); });
      v.on('settings', () => { paintSettings(); paintPopover(); });
      v.selection.on((s, keys) => {
          const has = k => keys.indexOf(k) >= 0;
          if (has('patterns')) paintGrid();
          else {
              if (has('row') || has('voice') || has('field') || has('digit')) paintCursor();
              if (has('block')) paintBlock();
          }
          if (has('subtune')) { paintSubtunes(); paintSettings(true); }
          if (has('subtune') || has('voice') || has('order') || has('patterns')) renderOrders();
          if (has('instrument')) setValue(instrEl, K.hex(s.instrument, 2));
          if (has('row') || has('voice')) reveal(s.row, false);
          paintLcd();
      });

      buildHead();
      render();
      return {
          render,
          focus() { grid.focus({ preventScroll: true }); },
          keydown,
          keyup,
          dispose() {
              releaseAll();
              if (midi) { try { midi.dispose(); } catch (_) { /* already closed */ } midi = null; }
              pop.remove();
              ac.abort();
              container.innerHTML = '';
          }
      };
  }

  window.SynthStudioSidEditor = { create };
})();
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; (Get-Content ui\js\desktop\apps\synth-studio-sid-editor.js).Count
```
Expected: the last test line is `synth-studio-sid: all checks passed`. The line count is below 800.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-editor.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: only these two files; `partial` and `truncated` false.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): GoatTracker editor view with order lists, pattern grid, keyboard and MIDI" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-editor.js scripts/test-synth-studio-sid.mjs
```

---

### Task 3: Panel (`SynthStudioSid`)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid.js`
- Modify: `scripts/test-synth-studio-sid.mjs` (add `p2bPanel`, call it in `p2bWiring`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Confirm the test file is clean (`git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE` prints `0`). `synth-studio-sid.js` is a shared file, but it does not exist yet, so there is nothing to check. Run impact:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bWiring" --direction upstream --repo .
```
Expected: caller `main` only, LOW (or `UNKNOWN`; then confirm with `Select-String` as in Task 2).

Add above `async function p2bWiring()`:

```js
function p2bPanel(h) {
  const { assert, rd } = h;
  const src = rd('ui/js/desktop/apps/synth-studio-sid.js');
  assert.ok(src.split('\n').length < 800, 'the panel stays under 800 lines');
  const sandbox = {};
  h.load('ui/js/desktop/apps/synth-studio-sid.js', sandbox);
  assert.equal(typeof (sandbox.SynthStudioSid && sandbox.SynthStudioSid.create), 'function', 'SynthStudioSid.create');
  for (const a of ['new', 'open', 'save', 'save-as', 'upload', 'download', 'export-sid', 'export-prg', 'export-wav', 'view-editor', 'view-player']) {
    assert.ok(src.includes("'" + a + "'"), 'toolbar action ' + a);
  }
  for (const attr of ['data-sd-ready', 'data-sd-state="', 'data-sd-view="', 'data-sd-peak="', 'data-sd-banner', 'data-sd-retry', 'data-sd-actions',
    'data-sd-dirty', 'data-sd-docstate', 'data-sd-viewhost="', 'data-sd-drawer', 'data-sd-drawertabs', 'data-sd-drawerbody']) {
    assert.ok(src.includes(attr), 'panel DOM contract ' + attr);
  }
  assert.ok(src.includes("ask(tr('mode_sid'), tr('sd_close_confirm'))"), 'guardClose asks with mode_sid and sd_close_confirm');
  assert.ok(src.includes("'aurago:synth-studio:sid-ui:1'"), 'panel prefs key');
  assert.ok(src.includes("ensureLive('goat', { owner: 'editor' })"), 'the editor owns one goat engine');
  assert.ok(src.includes('setTimeout(saveDraftNow, 1500)'), 'drafts are debounced by 1500 ms');
}
```

In `p2bWiring`, add after `p2bEditor(h);`:

```js
  p2bPanel(h);
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `Error: ENOENT: no such file or directory, open '...synth-studio-sid.js'`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-sid.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio SID Studio panel (plan 0 contract g): toolbar, view switch, drawer, audio boot, document, drafts,
// exports and keyboard routing. View modules get a ViewContext.
// Adapted from synth-studio-tracker.js
(function () {
  'use strict';
  const UI_KEY = 'aurago:synth-studio:sid-ui:1';
  const EDITOR_KEY = 'aurago:synth-studio:sid-editor:1';
  const WRITE_ACTIONS = new Set(['save', 'save-as']);
  const EDITOR_ONLY = new Set(['new', 'open', 'save', 'save-as', 'upload', 'download', 'export-sid', 'export-prg', 'export-wav']);
  const EXPORTS = new Set(['export-sid', 'export-prg', 'export-wav']);
  const FIELDS = ['note', 'instr', 'cmd', 'data'];
  const escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baseName = p => String(p || '').split(/[\\/]/).pop().replace(/\.sng$/i, '');
  const headText = u8 => Array.from(u8.subarray(0, 4), b => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
  function readJson(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (_) { return {}; } }
  function mergeJson(key, patch) { try { localStorage.setItem(key, JSON.stringify(Object.assign(readJson(key), patch))); } catch (_) { /* private mode */ } }
  function typing(t) {
      if (!t || !t.tagName) return false;
      if (t.isContentEditable) return true;
      const n = t.tagName;
      if (n === 'TEXTAREA' || n === 'SELECT') return true;
      if (n === 'INPUT') return ['range', 'checkbox', 'radio', 'button', 'submit'].indexOf((t.type || 'text').toLowerCase()) < 0;
      return false;
  }

  function create(section, o) {
      const M = window.SynthStudioSidModel, Host = window.SynthStudioSidHost, Abi = window.SynthStudioSidAbi, K = window.SynthStudioSidKeys;
      const tr = o.tr, esc = o.esc || escape;
      const fmt = (key, vars) => String(tr(key)).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
      const say = text => { if (typeof o.notice === 'function') o.notice(text); };
      const readonly = () => (typeof o.readonly === 'function' ? !!o.readonly() : !!o.readonly);
      const blocked = () => (typeof o.blocked === 'function' ? !!o.blocked() : !!o.blocked);
      const ask = (title, text) => (typeof o.confirm === 'function' ? Promise.resolve(o.confirm(title, text)).then(r => r !== false, () => false) : Promise.resolve(true));
      const ac = new AbortController(), sig = ac.signal;
      if (o.signal) o.signal.addEventListener('abort', () => ac.abort(), { once: true });
      const hasPlayer = !!window.SynthStudioSidPlayer;
      const prefs = Object.assign({ view: 'editor', drawer: false, tab: '' }, readJson(UI_KEY));
      if (!hasPlayer || prefs.view !== 'player') prefs.view = 'editor';
      const savePrefs = () => mergeJson(UI_KEY, { view: prefs.view, drawer: prefs.drawer, tab: prefs.tab });
      let settings = M.normalizeSettings(readJson(EDITOR_KEY).settings || {});
      const listeners = new Map();
      const on = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => { const set = listeners.get(name); if (set) set.delete(fn); }; };
      const emit = (name, ...args) => { for (const fn of [...(listeners.get(name) || [])]) { try { fn(...args); } catch (err) { console.error(err); } } };

      const tb = (id, label) => '<button type="button" class="ss-sd-btn" data-sd-action="' + id + '">' + esc(tr(label)) + '</button>';
      section.innerHTML = '<div class="ss-sd" data-sd-state="idle" data-sd-view="' + prefs.view + '" data-sd-peak="0">' +
          '<div class="ss-sd-banner" data-sd-banner role="status" hidden><span data-sd-banner-text></span><button type="button" class="ss-sd-btn" data-sd-retry hidden>' + esc(tr('sd_retry')) + '</button></div>' +
          '<div class="ss-sd-toolbar" role="toolbar" aria-label="' + esc(tr('mode_sid')) + '">' +
              tb('new', 'sd_new') + tb('open', 'sd_open') + tb('save', 'sd_save') + tb('save-as', 'sd_save_as') + tb('upload', 'sd_upload') + tb('download', 'sd_download') +
              tb('export-sid', 'sd_export_sid') + tb('export-prg', 'sd_export_prg') + tb('export-wav', 'sd_export_wav') +
              '<span class="ss-sd-actions" data-sd-actions></span>' +
              '<span class="ss-sd-doc"><span class="ss-sd-dirty" data-sd-dirty role="img" aria-label="' + esc(tr('sd_unsaved')) + '" title="' + esc(tr('sd_unsaved')) + '" hidden></span><span data-sd-docstate></span></span>' +
              (hasPlayer ? '<span class="ss-sd-seg" role="group" aria-label="' + esc(tr('sd_view')) + '">' +
                  '<button type="button" data-sd-action="view-editor" aria-pressed="false">' + esc(tr('sd_view_editor')) + '</button>' +
                  '<button type="button" data-sd-action="view-player" aria-pressed="false">' + esc(tr('sd_view_player')) + '</button></span>' : '') +
          '</div>' +
          '<div class="ss-sd-views"><div class="ss-sd-view" data-sd-viewhost="editor"></div>' + (hasPlayer ? '<div class="ss-sd-view" data-sd-viewhost="player" hidden></div>' : '') + '</div>' +
          '<div class="ss-sd-drawer" data-sd-drawer hidden><div class="ss-sd-drawer-tabs" role="tablist" aria-label="' + esc(tr('sd_drawer')) + '" data-sd-drawertabs>' +
              '<button type="button" class="ss-sd-drawer-toggle" data-sd-drawer-toggle aria-expanded="false">' + esc(tr('sd_drawer_open')) + '</button></div>' +
              '<div class="ss-sd-drawer-body" data-sd-drawerbody hidden></div></div>' +
          '</div>';
      const sd = section.querySelector('.ss-sd');
      const q = s => sd.querySelector(s);
      const banner = q('[data-sd-banner]'), bannerText = q('[data-sd-banner-text]'), retry = q('[data-sd-retry]');
      const tabsEl = q('[data-sd-drawertabs]'), bodyEl = q('[data-sd-drawerbody]'), toggleEl = q('[data-sd-drawer-toggle]'), drawerEl = q('[data-sd-drawer]');
      const files = window.SynthStudioSidFiles.create({ ctx: o.ctx, signal: sig });

      // ---- state ----
      let context = null, active = false, disposed = false, gesturePending = false, failed = '', frame = 0, peakAt = -1e9, peakBuf = null, exporting = false;
      let editor = M.createEditor(M.emptySong()), doc = { name: '', path: '' }, forcedDirty = false, discarded = false;
      let editRev = 0, editorLoaded = false, loadingSong = false, reloadWanted = false, lastSnap = null, draftTimer = 0, draftChecked = false, shownTab = null;
      const lives = new Map();
      const sel = { subtune: 0, voice: 0, order: 0, patterns: [0, 1, 2], row: 0, field: 'note', digit: 0, instrument: 1, table: 0, tableIndex: 0, block: null };
      const modules = { editor: null, player: null };
      let instruments = null;
      const isModified = () => forcedDirty || !!editor.modified;
      const docName = () => String(doc.name || (editor.song.name || '').trim() || tr('sd_untitled')).replace(/[\\/:*?"<>|]+/g, '_');
      const isPlaying = () => [...lives.values()].some(r => r.ready && r.snap && r.snap.playing);
      const defaultSeconds = () => (window.SynthStudioSidPlayer && window.SynthStudioSidPlayer.DEFAULT_SECONDS) || 180;

      const selection = {
          get: () => Object.assign({}, sel, { patterns: sel.patterns.slice(), block: sel.block ? Object.assign({}, sel.block) : null }),
          set(partial) {
              const keys = [];
              for (const k of Object.keys(partial || {})) {
                  if (!Object.prototype.hasOwnProperty.call(sel, k)) continue;
                  let nv = partial[k], same;
                  if (k === 'block') {
                      nv = nv ? { row0: nv.row0 | 0, voice0: nv.voice0 | 0, row1: nv.row1 | 0, voice1: nv.voice1 | 0 } : null;
                      same = JSON.stringify(nv) === JSON.stringify(sel.block);
                  } else if (k === 'patterns') {
                      nv = [0, 1, 2].map(i => Math.min(M.LIMITS.patterns - 1, Math.max(0, (nv && nv[i]) | 0)));
                      same = nv.every((p, i) => p === sel.patterns[i]);
                  } else if (k === 'field') {
                      nv = FIELDS.indexOf(nv) >= 0 ? nv : 'note';
                      same = nv === sel.field;
                  } else {
                      nv = nv | 0;
                      if (k === 'instrument') nv = Math.min(M.LIMITS.instruments, Math.max(1, nv));
                      same = nv === sel[k];
                  }
                  if (!same) { sel[k] = nv; keys.push(k); }
              }
              if (keys.length) emit('selection', selection.get(), keys);
          },
          on: fn => on('selection', fn)
      };
      function firstPatterns(song, subtune) { return [0, 1, 2].map(v => { const hit = M.patternAt(song, subtune, v, 0); return hit ? hit.pattern : v; }); }
      function clampSelection() {
          const s = editor.song, fix = {}, count = Math.max(1, M.subtuneCount(s)), sub = Math.min(sel.subtune, count - 1);
          if (sub !== sel.subtune) fix.subtune = sub;
          const len = s.subtunes[sub][sel.voice].list.length;
          if (sel.order > Math.max(0, len - 1)) fix.order = Math.max(0, len - 1);
          const rows = Math.max(...sel.patterns.map(p => (s.patterns[p] ? s.patterns[p].length >> 2 : 1)));
          if (sel.row >= rows) fix.row = rows - 1;
          if (Object.keys(fix).length) selection.set(fix);
      }

      // ---- audio and engines (one LiveEngine per owner: editor = goat, player = sidplay) ----
      function fail(key, vars) { failed = fmt(key, vars); refresh(); }
      function bootAudio() {
          if (context || disposed) return context;
          try { context = Host.createContext(); } catch (err) { console.error(err); fail('sd_err_audio'); return null; }
          return context;
      }
      function resumeContext() { if (context && context.state === 'suspended') context.resume().catch(() => {}).finally(refresh); }
      function closeLive(owner) {
          const r = lives.get(owner);
          if (!r) return;
          lives.delete(owner);
          try { r.live.close(); } catch (_) { /* already closed */ }
          if (owner === 'editor') editorLoaded = false;
      }
      function ensureLive(engine, opts) {
          const owner = (opts && opts.owner) || prefs.view;
          const existing = lives.get(owner);
          if (existing && existing.engine === engine) return existing.promise;
          if (existing) closeLive(owner);
          if (!bootAudio()) return Promise.reject(new Error('no audio context'));
          const rec = { owner, engine, live: null, ready: false, snap: null, promise: null };
          rec.live = Host.live(context, {
              engine,
              onSnapshot: snap => {
                  if (lives.get(owner) !== rec) return;
                  const was = !!(rec.snap && rec.snap.playing);
                  rec.snap = snap;
                  if (owner === prefs.view) lastSnap = snap;
                  emit('snapshot', snap, owner);
                  if (was !== !!snap.playing) refresh();
              },
              onEnded: () => { if (lives.get(owner) === rec) refresh(); },
              onCrash: () => { if (lives.get(owner) === rec) { closeLive(owner); fail('sd_err_crash'); } },
              onError: (code, info) => {
                  if (lives.get(owner) !== rec) return;
                  if (code === 10) { closeLive(owner); fail('sd_err_engine', { engine }); return; }
                  console.warn('sid engine error', code, info);
                  say(fmt('sd_err_engine', { engine }));
              }
          });
          lives.set(owner, rec);
          refresh();
          rec.promise = rec.live.ready.then(() => {
              if (lives.get(owner) !== rec) throw new Error('engine closed');
              rec.ready = true;
              emit('live', { owner, engine });
              refresh();
              return rec.live;
          }, err => {
              if (lives.get(owner) === rec) { closeLive(owner); console.error(err); fail('sd_err_engine', { engine }); }
              throw err;
          });
          return rec.promise;
      }
      function live(owner) { const r = lives.get(owner || prefs.view); return r && r.ready ? r.live : null; }
      async function loadSong() {
          const rec = lives.get('editor');
          if (!rec || !rec.ready || disposed) return;
          if (loadingSong) { reloadWanted = true; return; }
          loadingSong = true; editorLoaded = false; refresh();
          try {
              let rev;
              do {
                  reloadWanted = false; rev = editRev;
                  await rec.live.load(M.serialize(editor.song), { name: docName() + '.sng', subtune: sel.subtune, play: false, ctl: Abi.goatCtl(settings) });
              } while ((reloadWanted || rev !== editRev) && lives.get('editor') === rec && !disposed);
              editorLoaded = lives.get('editor') === rec;
              if (editorLoaded) emit('live', { owner: 'editor', engine: 'goat' });
          } catch (err) {
              console.error(err);
              if (lives.get('editor') === rec) fail('sd_err_engine', { engine: 'goat' });
          } finally { loadingSong = false; refresh(); }
      }
      function bootEditor() {
          if (disposed || !context || gesturePending || failed) return;
          const rec = lives.get('editor');
          if (rec) { if (rec.ready && !editorLoaded && !loadingSong) loadSong(); return; }
          ensureLive('goat', { owner: 'editor' }).then(() => loadSong()).catch(() => { /* fail() has shown it */ });
      }
      function bootView() { if (prefs.view === 'editor') bootEditor(); }
      function stopAll() {
          for (const r of lives.values()) if (r.ready) { try { r.live.stop(); } catch (_) { /* closed */ } }
          if (modules.player && typeof modules.player.stop === 'function') { try { modules.player.stop(); } catch (err) { console.error(err); } }
      }
      function beforePlay() {
          if (typeof o.beforePlay === 'function') o.beforePlay();
          for (const [owner, r] of lives) if (owner !== prefs.view && r.ready) { try { r.live.stop(); } catch (_) { /* closed */ } }
          resumeContext();
      }
      function tick() {
          frame = 0;
          if (!active || disposed) return;
          const r = lives.get(prefs.view);
          if (r && r.ready && r.live.analyser) {
              const an = r.live.analyser;
              if (!peakBuf || peakBuf.length !== an.fftSize) peakBuf = new Float32Array(an.fftSize);
              an.getFloatTimeDomainData(peakBuf);
              let peak = 0;
              for (let i = 0; i < peakBuf.length; i++) { const a = Math.abs(peakBuf[i]); if (a > peak) peak = a; }
              const now = performance.now();
              if (peak > 0.01) peakAt = now;
              const flag = now - peakAt <= 100 ? '1' : '0';
              if (sd.dataset.sdPeak !== flag) sd.dataset.sdPeak = flag;
          }
          frame = requestAnimationFrame(tick);
      }

      // ---- document ----
      function report(err) {
          const k = K.errorKey(err);
          if (k === 'sd_err_edit') console.error(err);
          say(tr(k));
      }
      function changed(syncs, meta) {
          editRev++;
          const rec = lives.get('editor');
          if (rec && rec.ready && editorLoaded && !loadingSong) {
              for (const s of syncs || []) {
                  let p;
                  try { p = rec.live.applySync(s, editor); } catch (err) { console.error(err); continue; }
                  if (s && s.type === 'reload' && p && typeof p.then === 'function') {
                      p.then(() => { if (lives.get('editor') === rec) emit('live', { owner: 'editor', engine: 'goat' }); },
                          err => { console.error(err); say(fmt('sd_err_engine', { engine: 'goat' })); });
                  }
              }
          }
          clampSelection();
          scheduleDraft();
          emit('song', syncs || [], meta || {});
          refresh();
      }
      function apply(op) {
          if (readonly()) { say(tr('readonly')); return false; }
          let syncs;
          try { syncs = editor.apply(op); } catch (err) { report(err); return false; }
          changed(syncs);
          return true;
      }
      function history(dir) {
          if (readonly()) return false;
          let syncs = null;
          try { syncs = dir < 0 ? editor.undo() : editor.redo(); } catch (err) { report(err); return false; }
          if (!syncs) return false;
          changed(syncs);
          return true;
      }
      function setDocument(song, meta, dirty) {
          stopAll();
          editor = M.createEditor(song);
          doc = { name: (meta && meta.name) || '', path: (meta && meta.path) || '' };
          forcedDirty = !!dirty;
          editRev++;
          editorLoaded = false;
          selection.set({ subtune: 0, voice: 0, order: 0, patterns: firstPatterns(song, 0), row: 0, field: 'note', digit: 0, block: null });
          emit('song', [{ type: 'reload' }], { document: true });
          const rec = lives.get('editor');
          if (rec && rec.ready) loadSong();
          if (dirty) scheduleDraft();
          refresh();
      }
      async function confirmReplace() { return !isModified() || ask(tr('mode_sid'), tr('sd_replace_confirm')); }
      // GoatTracker songs go to the editor, everything else to the Player; an explicit view wins (plan 0 g).
      async function openBytes(bytes, name, opts) {
          const options = opts || {}, fileName = String(name || 'untitled.sng');
          const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          if (u8.length > M.LIMITS.fileBytes) { say(fmt('sd_err_too_large', { name: fileName })); return false; }
          const view = options.view || (Abi.isGoatSong(u8) ? 'editor' : 'player');
          if (view === 'player') {
              if (!modules.player) { say(fmt('sd_err_format', { name: fileName, found: headText(u8) })); return false; }
              setView('player');
              return Promise.resolve(modules.player.open(u8, fileName, { path: options.path || '', subtune: options.subtune })).then(r => r !== false, err => { console.error(err); return false; });
          }
          let song;
          try { song = M.parse(u8, { multiplier: settings.multiplier }); } catch (err) {
              const code = err && err.code;
              if (code === 'file_too_large') say(fmt('sd_err_too_large', { name: fileName }));
              else if (code === 'unsupported_format' || code === 'bad_header') say(fmt('sd_err_format', { name: fileName, found: headText(u8) }));
              else say(fmt('sd_err_open', { name: fileName, reason: code ? tr(K.errorKey(err)) : String((err && err.message) || err) }));
              return false;
          }
          if (!(await confirmReplace()) || disposed) return false;
          setDocument(song, { name: fileName.replace(/\.[^.]*$/, ''), path: options.path || '' }, false);
          setView('editor');
          return true;
      }
      async function openFrom(list) {
          if (!list || !list.length) return false;
          return openBytes(list[0].bytes, list[0].name, { path: list[0].path || '' });
      }
      async function save(as) {
          if (prefs.view !== 'editor') return false;
          if (readonly()) { say(tr('readonly')); return false; }
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return false; }
          let path = as ? '' : doc.path;
          try { if (!path) path = await files.pickSave({ defaultName: docName() + '.sng', extension: 'sng' }); } catch (err) { console.error(err); say(tr('sd_err_file')); return false; }
          if (!path || disposed) return false;
          const rev = editRev;
          try { const res = await files.write(path, bytes); path = (res && res.path) || path; } catch (err) {
              if (err && err.name === 'AbortError') return false;
              console.error(err); say(tr('sd_err_save')); return false;
          }
          doc.path = path; doc.name = baseName(path);
          if (rev === editRev) {
              editor.markSaved(); forcedDirty = false;
              Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {});
          }
          say(fmt('sd_saved', { name: doc.name + '.sng' }));
          refresh();
          return true;
      }
      function download() {
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return; }
          files.download(docName() + '.sng', bytes, 'application/octet-stream');
      }
      // SID and PRG come from goatexport.wasm (plan 0 L1); WAV renders the current subtune on goat.
      async function exportAs(format) {
          if (exporting || disposed || prefs.view !== 'editor') return;
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return; }
          const subtune = sel.subtune;
          exporting = true; refresh();
          say(fmt('sd_exporting', { format: format.toUpperCase() }));
          try {
              const rend = Host.renderer();
              let out, mime = 'application/octet-stream', fileName = docName() + '.' + format;
              if (format === 'wav') {
                  let ms = await rend.songLength({ bytes, subtune, settings });
                  if (!(ms > 0) || ms >= Abi.MAX_MS) ms = defaultSeconds() * 1000;
                  const res = await rend.render({ engine: 'goat', bytes, name: docName() + '.sng', subtune, lengthMs: ms, skipMs: 0, ctl: Abi.goatCtl(settings) });
                  out = new Uint8Array(res.wav); mime = 'audio/wav';
                  if (M.subtuneCount(editor.song) > 1) fileName = docName() + '-' + (subtune + 1) + '.wav';
              } else {
                  out = await rend.exportSong({ bytes, format, settings });
                  if (format === 'sid') mime = 'audio/prs.sid';
              }
              if (disposed) return;
              files.download(fileName, out, mime);
              say(fmt('sd_exported', { name: fileName }));
          } catch (err) {
              console.warn('sid export failed', err);
              say(fmt('sd_err_export', { reason: (err && (err.message || err.code)) || String(err) }));
          } finally { exporting = false; refresh(); }
      }
      // Editor-only values (not stored in .sng): kept in the editor prefs and drafts, sent with goatCtl.
      function setSettings(partial) {
          settings = M.normalizeSettings(Object.assign({}, settings, partial || {}));
          mergeJson(EDITOR_KEY, { settings });
          const l = live('editor');
          if (l) { try { l.setCtls(Abi.goatCtl(settings)); } catch (err) { console.error(err); } }
          if (isModified()) scheduleDraft();
          emit('settings', Object.assign({}, settings));
      }

      // ---- drafts (spec 5.11) ----
      function scheduleDraft() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraftNow, 1500); }
      function saveDraftNow() {
          clearTimeout(draftTimer); draftTimer = 0;
          if (!isModified() || readonly()) return;
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (_) { return; }
          const payload = { bytes, name: docName(), settings: Object.assign({}, settings) };
          Promise.resolve().then(() => files.drafts.save(o.windowId, payload)).catch(err => console.warn('sid draft not saved', err));
      }
      async function guardClose() {
          if (!isModified() || readonly()) return true;
          const ok = await ask(tr('mode_sid'), tr('sd_close_confirm'));
          if (!ok) return false;
          discarded = true;
          Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {});
          return true;
      }
      async function checkDraft() {
          let d = null;
          try { d = await files.drafts.load(o.windowId); } catch (_) { return; }
          if (!d || !d.bytes || disposed) return;
          const time = d.savedAt ? new Date(d.savedAt).toLocaleString() : '';
          const ok = await ask(tr('sd_draft_title'), fmt('sd_draft_restore', { name: d.name || tr('sd_untitled'), time }));
          if (disposed) return;
          if (!ok) { Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {}); return; }
          const restored = M.normalizeSettings(Object.assign({}, settings, d.settings || {}));
          let song;
          try { song = M.parse(d.bytes instanceof Uint8Array ? d.bytes : new Uint8Array(d.bytes), { multiplier: restored.multiplier }); } catch (_) { say(tr('sd_err_draft')); return; }
          setSettings(restored);
          setDocument(song, { name: d.name || '', path: '' }, true);
          say(tr('sd_draft_restored'));
      }

      // ---- drawer and toolbar registries ----
      const tabs = [];
      const currentTab = () => tabs.find(t => t.id === prefs.tab) || tabs[0] || null;
      function renderTabs() {
          tabsEl.querySelectorAll('[data-sd-tab-btn]').forEach(b => b.remove());
          for (const t of tabs) {
              const b = document.createElement('button');
              b.type = 'button'; b.dataset.sdTabBtn = t.id; b.setAttribute('role', 'tab'); b.textContent = t.label;
              b.setAttribute('aria-selected', String(shownTab === t));
              tabsEl.insertBefore(b, toggleEl);
          }
          drawerEl.hidden = tabs.length === 0;
      }
      function addTab(t) {
          if (!t || !t.id || tabs.some(x => x.id === t.id)) return;
          const panel = document.createElement('div');
          panel.className = 'ss-sd-tabpanel'; panel.dataset.sdTabpanel = t.id; panel.setAttribute('role', 'tabpanel'); panel.hidden = true;
          bodyEl.appendChild(panel);
          tabs.push(Object.assign({ order: 50 }, t, { panel, rendered: false }));
          tabs.sort((a, b) => a.order - b.order);
          renderTabs();
      }
      function showDrawer(open, id) {
          if (id) prefs.tab = id;
          prefs.drawer = !!open && tabs.length > 0;
          const next = prefs.drawer ? currentTab() : null;
          if (shownTab && shownTab !== next) { shownTab.panel.hidden = true; try { if (shownTab.onHide) shownTab.onHide(); } catch (err) { console.error(err); } }
          if (next && next !== shownTab) {
              if (!next.rendered) { next.rendered = true; try { next.render(next.panel); } catch (err) { console.error(err); } }
              next.panel.hidden = false;
              try { if (next.onShow) next.onShow(); } catch (err) { console.error(err); }
          }
          shownTab = next;
          bodyEl.hidden = !prefs.drawer;
          drawerEl.hidden = tabs.length === 0;
          toggleEl.setAttribute('aria-expanded', String(prefs.drawer));
          toggleEl.textContent = tr(prefs.drawer ? 'sd_drawer_close' : 'sd_drawer_open');
          tabsEl.querySelectorAll('[data-sd-tab-btn]').forEach(b => b.setAttribute('aria-selected', String(!!next && b.dataset.sdTabBtn === next.id)));
          savePrefs();
      }
      const extraActions = new Map();
      function addAction(a) {
          if (!a || !a.id || extraActions.has(a.id)) return;
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'ss-sd-btn'; b.dataset.sdAction = a.id; b.dataset.sdScope = a.view || 'both'; b.textContent = a.label;
          q('[data-sd-actions]').appendChild(b);
          extraActions.set(a.id, a);
          refresh();
      }
      function setView(next) {
          const view = next === 'player' && hasPlayer ? 'player' : 'editor';
          if (view === prefs.view) return;
          const left = lives.get(prefs.view);
          if (left) { try { left.live.stop(); } catch (_) { /* closed */ } }
          prefs.view = view;
          lastSnap = lives.get(view) ? lives.get(view).snap : null;
          savePrefs();
          emit('view', view);
          if (context && active) bootView();
          const m = modules[view];
          if (m && typeof m.render === 'function') { try { m.render(); } catch (err) { console.error(err); } }
          refresh();
      }
      function closeOverlay(target) {
          const pop = sd.querySelector('[data-sd-popover]:not([hidden])');
          if (pop) { pop.hidden = true; return true; }
          if (prefs.drawer && drawerEl.contains(target)) { showDrawer(false); toggleEl.focus(); return true; }
          return false;
      }

      // ---- refresh ----
      function refresh() {
          if (disposed) return;
          const rec = lives.get(prefs.view);
          const ready = !!(rec && rec.ready && (prefs.view !== 'editor' || editorLoaded));
          const playing = !!(rec && rec.ready && rec.snap && rec.snap.playing);
          let state = 'loading';
          if (failed) state = 'error';
          else if (gesturePending) state = 'blocked';
          else if (!context || (prefs.view === 'player' && !rec)) state = 'idle';
          else if (playing) state = 'playing';
          else if (ready) state = 'ready';
          sd.dataset.sdState = state;
          sd.dataset.sdView = prefs.view;
          sd.toggleAttribute('data-sd-ready', ready);
          const text = failed || (gesturePending ? tr('sd_audio_blocked') : state === 'loading' && active ? tr('sd_loading') : '');
          bannerText.textContent = text;
          banner.hidden = !text;
          banner.dataset.sdTone = failed ? 'error' : gesturePending ? 'blocked' : 'loading';
          retry.hidden = !failed;
          const ro = readonly();
          sd.querySelectorAll('.ss-sd-toolbar [data-sd-action]').forEach(b => {
              const id = b.dataset.sdAction;
              if (id === 'view-editor' || id === 'view-player') { b.setAttribute('aria-pressed', String(id === 'view-' + prefs.view)); return; }
              b.disabled = (ro && WRITE_ACTIONS.has(id)) || (exporting && EXPORTS.has(id));
              const scope = b.dataset.sdScope || (EDITOR_ONLY.has(id) ? 'editor' : 'both');
              b.hidden = scope !== 'both' && scope !== prefs.view;
          });
          q('[data-sd-dirty]').hidden = !isModified();
          q('[data-sd-docstate]').textContent = prefs.view === 'editor' ? docName() + '.sng' : '';
          sd.querySelectorAll('[data-sd-viewhost]').forEach(h => { h.hidden = h.dataset.sdViewhost !== prefs.view; });
      }

      // ---- activation ----
      const gestureBoot = () => {
          if (!gesturePending || !active || disposed) return;
          gesturePending = false;
          if (bootAudio()) { resumeContext(); bootView(); }
          refresh();
      };
      function activate(next, opts) {
          if (disposed) return;
          const was = active;
          active = !!next;
          if (active) {
              if (opts && opts.restored && !context) gesturePending = true;
              else { gesturePending = false; if (bootAudio()) { resumeContext(); bootView(); } }
              if (!frame) frame = requestAnimationFrame(tick);
              if (!draftChecked) { draftChecked = true; checkDraft(); }
              const m = modules[prefs.view];
              if (m && typeof m.render === 'function') { try { m.render(); } catch (err) { console.error(err); } }
          } else if (was) {
              saveDraftNow();
              if (frame) { cancelAnimationFrame(frame); frame = 0; }
              sd.dataset.sdPeak = '0';
              if (context && context.state === 'running' && !isPlaying()) context.suspend().catch(() => {});
          }
          refresh();
      }
      function dispose() {
          if (disposed) return;
          if (!discarded) saveDraftNow();
          disposed = true; active = false;
          if (frame) cancelAnimationFrame(frame);
          clearTimeout(draftTimer);
          for (const m of [modules.editor, modules.player, instruments]) { if (m && typeof m.dispose === 'function') { try { m.dispose(); } catch (err) { console.error(err); } } }
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (context) { try { context.close(); } catch (_) { /* closed */ } }
          ac.abort();
          listeners.clear();
          section.innerHTML = '';
      }

      // ---- events ----
      for (const type of ['pointerdown', 'keydown', 'click']) sd.addEventListener(type, gestureBoot, { capture: true, signal: sig });
      retry.addEventListener('click', () => {
          failed = '';
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (bootAudio()) { resumeContext(); bootView(); }
          refresh();
      }, { signal: sig });
      q('.ss-sd-toolbar').addEventListener('click', e => {
          const b = e.target.closest('[data-sd-action]');
          if (!b || b.disabled) return;
          const id = b.dataset.sdAction, extra = extraActions.get(id);
          if (extra) { try { extra.run(b); } catch (err) { console.error(err); } return; }
          runAction(id).catch(err => { console.error(err); say(tr('sd_err_file')); });
      }, { signal: sig });
      async function runAction(id) {
          if (id === 'view-editor' || id === 'view-player') { setView(id.slice(5)); return; }
          if (id === 'new') { if (await confirmReplace()) setDocument(M.emptySong(), {}, false); return; }
          if (id === 'open') { await openFrom(await files.pickOpen({ multiple: false, extensions: ['sng'], filterLabel: tr('mode_sid') })); return; }
          if (id === 'upload') { await openFrom(await files.upload({ multiple: false, accept: '.sng' })); return; }
          if (id === 'save' || id === 'save-as') { await save(id === 'save-as'); return; }
          if (id === 'download') { download(); return; }
          if (EXPORTS.has(id)) await exportAs(id.slice(7));
      }
      tabsEl.addEventListener('click', e => {
          const b = e.target.closest('[data-sd-tab-btn]');
          if (b) { const same = prefs.drawer && currentTab() && currentTab().id === b.dataset.sdTabBtn; showDrawer(!same, b.dataset.sdTabBtn); return; }
          if (e.target.closest('[data-sd-drawer-toggle]')) showDrawer(!prefs.drawer);
      }, { signal: sig });
      // Synth Studio's root handler returns early while the SID tab is shown; this one owns the keyboard.
      (o.root || section).addEventListener('keydown', e => {
          if (!active || disposed || e.isComposing) return;
          const t = e.target;
          if (t && t.closest && t.closest('dialog, [role="dialog"], [role="alertdialog"]') && !sd.contains(t)) return;
          const mod = e.ctrlKey || e.metaKey;
          if (mod && !e.altKey && String(e.key || '').toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); return; }
          if (e.defaultPrevented || e.altKey) return;
          if (e.key === 'Escape' && closeOverlay(t)) { e.preventDefault(); return; }
          if (typing(t)) return;
          if (!mod && (e.key === ' ' || e.key === 'Enter') && t && t.closest && t.closest('button, a[href], summary, [role="tab"], input, select, label')) return;
          const m = modules[prefs.view];
          if (m && typeof m.keydown === 'function' && m.keydown(e)) e.preventDefault();
      }, { signal: sig });
      window.addEventListener('keyup', e => { const m = modules.editor; if (m && typeof m.keyup === 'function') m.keyup(e); }, { signal: sig });

      // ---- view context and modules ----
      const viewCtx = {
          tr, esc, fmt, signal: sig, notice: say, confirm: ask, readonly, blocked, root: sd, host: Host, model: M, files,
          active: () => active && !disposed, ensureLive, live, editor: () => editor, apply, undo: () => history(-1), redo: () => history(1),
          settings: { get: () => Object.assign({}, settings), set: setSettings }, beforePlay, docName,
          selection, drawer: { addTab }, toolbar: { addAction }, view: () => prefs.view, setView, openBytes, on
      };
      if (window.SynthStudioSidEditor) modules.editor = window.SynthStudioSidEditor.create(viewCtx, q('[data-sd-viewhost="editor"]'));
      const side = q('[data-sd-side]');
      if (window.SynthStudioSidInstruments && side) instruments = window.SynthStudioSidInstruments.create(viewCtx, side);
      if (hasPlayer) modules.player = window.SynthStudioSidPlayer.create(viewCtx, q('[data-sd-viewhost="player"]'));
      files.onDrop(sd, list => { if (!disposed) openFrom(list).catch(err => console.error(err)); });
      showDrawer(prefs.drawer);
      refresh();

      return {
          activate, stop: stopAll, isPlaying, isModified, guardClose, openBytes,
          song: () => editor.song, snapshot: () => lastSnap, live, dispose
      };
  }

  window.SynthStudioSid = { create };
})();
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; (Get-Content ui\js\desktop\apps\synth-studio-sid.js).Count
```
Expected: `synth-studio-sid: all checks passed`. The line count is below 800.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid.js scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: only these two files; `partial` and `truncated` false.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): SID Studio panel with toolbar, exports, drafts and close guard" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid.js scripts/test-synth-studio-sid.mjs
```

---

### Task 4: Base stylesheet

**Files:**
- Create: `ui/css/desktop-app-synth-studio-sid.css`
- Modify: `scripts/test-synth-studio-sid.mjs` (add `p2bCss`, call it in `p2bWiring`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Confirm the test file is clean (`git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE` prints `0`). Run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bWiring" --direction upstream --repo .` (expected: `main` only, LOW).

Add above `async function p2bWiring()`:

```js
function p2bCss(h) {
  const { assert, rd } = h;
  const css = rd('ui/css/desktop-app-synth-studio-sid.css');
  const heads = ['/* ---- plan 2b: editor ---- */', '/* ---- plan 3: instruments, tables, registers ---- */', '/* ---- plan 4: player ---- */', '/* ---- plan 6: menus ---- */'];
  let last = -1;
  for (const s of heads) { const i = css.indexOf(s); assert.ok(i > last, 'CSS section in order: ' + s); last = i; }
  assert.ok(!/url\(|@import|https?:/i.test(css), 'the SID stylesheet loads nothing');
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}');
  const classes = [...new Set(selectors.match(/\.[a-zA-Z][\w-]*/g) || [])];
  assert.deepEqual(classes.filter(c => !/^\.(ss-sd(-[a-z0-9-]+)?|is-[a-z-]+)$/.test(c)), [], 'the SID stylesheet styles only ss-sd-* classes');
}
```

In `p2bWiring`, add after `p2bPanel(h);`:

```js
  p2bCss(h);
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `Error: ENOENT: no such file or directory, open '...desktop-app-synth-studio-sid.css'`.

- [ ] **Step 3: Implement**

Create `ui/css/desktop-app-synth-studio-sid.css`:

```css
/* SPDX-License-Identifier: MIT */
/* Synth Studio SID Studio. One section per plan; each plan edits only its own section. Classes are ss-sd-* only. */

/* ---- plan 2b: editor ---- */
.ss-sd { --ss-sd-c64: #9a8cf0; position: relative; display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; padding: 8px 10px 10px; color: var(--ss-ink); font-family: var(--ss-label-font); }
.ss-sd [hidden] { display: none !important; }
.ss-sd[data-sd-drop] { outline: 2px dashed var(--ss-phosphor); outline-offset: -4px; }
.ss-sd-plate, .ss-sd-toolbar, .ss-sd-transport, .ss-sd-drawer { border-radius: 9px; background: var(--ss-screws), var(--ss-card); border: 1px solid var(--ss-card-border); box-shadow: var(--ss-edge); }
.ss-sd-toolbar, .ss-sd-transport { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 7px 10px; }
.ss-sd-banner { display: flex; align-items: center; gap: 10px; padding: 7px 12px; border-radius: 7px; font-size: 12px; border: 1px solid color-mix(in srgb, var(--ss-amber) 45%, transparent); background: linear-gradient(180deg, color-mix(in srgb, var(--ss-amber) 22%, transparent), color-mix(in srgb, var(--ss-amber) 7%, transparent)); }
.ss-sd-banner[data-sd-tone="error"] { border-color: color-mix(in srgb, var(--ss-red) 55%, transparent); background: linear-gradient(180deg, color-mix(in srgb, var(--ss-red) 24%, transparent), color-mix(in srgb, var(--ss-red) 7%, transparent)); }
.ss-sd-banner[data-sd-tone="loading"] > span::after { content: ''; display: inline-block; width: 6px; height: 6px; margin-left: 8px; border-radius: 50%; background: var(--ss-amber); animation: ss-blink 1s steps(2) infinite; }

:is(.ss-sd-btn, .ss-sd-key, .ss-sd-mini, .ss-sd-seg > button, .ss-sd-drawer-tabs > button) {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 28px; padding: 0 10px;
  font: 600 11px/1 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; color: var(--ss-ink);
  border: 1px solid var(--ss-rim); border-radius: var(--ss-key-radius); background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer;
}
:is(.ss-sd-btn, .ss-sd-key, .ss-sd-mini, .ss-sd-seg > button, .ss-sd-drawer-tabs > button):hover:not(:disabled) { background: var(--ss-key-hover); }
:is(.ss-sd-btn, .ss-sd-key, .ss-sd-mini, .ss-sd-seg > button, .ss-sd-drawer-tabs > button):active:not(:disabled) { background: var(--ss-key-pressed); box-shadow: none; }
:is(.ss-sd-key, .ss-sd-mini, .ss-sd-seg > button)[aria-pressed="true"], .ss-sd-drawer-tabs > [aria-selected="true"] { background: var(--ss-key-sel); color: var(--ss-phosphor); }
:is(.ss-sd-btn, .ss-sd-key, .ss-sd-mini, .ss-sd-oentry):disabled { opacity: .45; cursor: default; }
.ss-sd :is(button, input, select, [tabindex]):focus-visible { outline: 2px solid var(--ss-phosphor); outline-offset: 2px; }
.ss-sd-key.is-primary { background: var(--ss-primary-grad); box-shadow: var(--ss-primary-shadow); color: #04110e; }
.ss-sd-mini { min-height: 22px; padding: 0 7px; font-size: 10px; }
.ss-sd-led { width: 8px; height: 8px; border-radius: 50%; background: #3a1512; box-shadow: inset 0 1px 1px rgba(0, 0, 0, .6); }
.ss-sd-rec[aria-pressed="true"] > .ss-sd-led { background: var(--ss-red); box-shadow: 0 0 8px var(--ss-red); }
.ss-sd-toggle > .ss-sd-led { background: #13301d; }
.ss-sd-toggle[aria-pressed="true"] > .ss-sd-led { background: var(--ss-green); box-shadow: 0 0 8px var(--ss-green); }

.ss-sd-actions { display: inline-flex; gap: 6px; }
.ss-sd-doc { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; max-width: 30ch; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: 12px var(--ss-mono-font); color: var(--ss-ink-soft); }
.ss-sd-dirty { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--ss-amber); box-shadow: 0 0 6px var(--ss-amber); }
.ss-sd-seg { display: inline-flex; }
.ss-sd-seg > button { border-radius: 0; }
.ss-sd-seg > button:first-child { border-radius: var(--ss-key-radius) 0 0 var(--ss-key-radius); }
.ss-sd-seg > button:last-child { border-radius: 0 var(--ss-key-radius) var(--ss-key-radius) 0; }

.ss-sd-popover { position: absolute; z-index: 20; display: flex; flex-direction: column; gap: 8px; padding: 8px; border-radius: 8px; border: 1px solid var(--ss-card-border); background: var(--ss-card); box-shadow: 0 10px 28px rgba(0, 0, 0, .45); }
.ss-sd-settings { width: min(380px, calc(100% - 20px)); max-height: 70vh; overflow: auto; }
.ss-sd-fieldset { display: grid; gap: 6px; margin: 0; padding: 8px 10px; border: 1px solid var(--ss-cut); border-radius: 7px; }
.ss-sd-fieldset > legend { padding: 0 4px; font: 600 10px/1 var(--ss-label-font); letter-spacing: .12em; text-transform: uppercase; color: var(--ss-phosphor); }
.ss-sd-fieldset .ss-sd-field { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); }
.ss-sd-check { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ss-ink-soft); cursor: pointer; }

.ss-sd-views { display: flex; flex: 1; min-height: 0; }
.ss-sd-view { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
.ss-sd-editor { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; }
.ss-sd-group { display: inline-flex; align-items: center; gap: 6px; }
.ss-sd-field { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.ss-sd-knob { flex-direction: column; gap: 2px; }
.ss-sd-sil { font: 600 10px/1 var(--ss-label-font); letter-spacing: .12em; text-transform: uppercase; color: var(--ss-ink-soft); }
.ss-sd-field :is(input[type=number], input[type=text], select) { min-width: 0; height: 26px; padding: 0 6px; border-radius: 5px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); color: var(--ss-phosphor); font: 13px var(--ss-mono-font); }
.ss-sd-transport input[type=number] { width: 5.5ch; }
.ss-sd-hex { width: 5ch; text-transform: uppercase; }
.ss-sd-out { min-width: 2ch; text-align: center; font: 16px var(--ss-mono-font); color: var(--ss-phosphor); text-shadow: 0 0 6px var(--ss-phosphor-glow); }
.ss-sd-lcd { display: inline-flex; gap: 10px; padding: 4px 10px; border-radius: 6px; background: var(--ss-screen); border: 1px solid var(--ss-cut); font: 11px/1.4 var(--ss-mono-font); color: var(--ss-phosphor-dim); }
.ss-sd-lcd-v { display: inline-flex; align-items: baseline; gap: 5px; }
.ss-sd-lcd-v > i { font-style: normal; color: var(--ss-sd-c64); }
.ss-sd-lcd-v > b { font-weight: 400; font-size: 15px; color: var(--ss-phosphor); text-shadow: 0 0 6px var(--ss-phosphor-glow); }

.ss-sd-body { display: grid; grid-template-columns: minmax(200px, 250px) minmax(0, 1fr) minmax(170px, 230px); gap: 8px; flex: 1; min-height: 260px; }
.ss-sd-body:has(> .ss-sd-side:empty) { grid-template-columns: minmax(200px, 250px) minmax(0, 1fr); }
.ss-sd-side { display: flex; flex-direction: column; min-height: 0; overflow: auto; }
.ss-sd-side:empty { display: none; }
.ss-sd-plate { display: flex; flex-direction: column; gap: 8px; min-height: 0; padding: 10px 12px 12px; }
.ss-sd-title { margin: 0; font: 600 11px/1 var(--ss-label-font); letter-spacing: .14em; text-transform: uppercase; color: var(--ss-phosphor); }
.ss-sd-order-tools { display: flex; flex-wrap: wrap; gap: 4px; }
.ss-sd-order-edit { display: flex; flex-wrap: wrap; gap: 6px 10px; }
.ss-sd-ocols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; flex: 1; min-height: 120px; }
.ss-sd-ocol { display: flex; flex-direction: column; gap: 3px; min-height: 0; }
.ss-sd-olist { display: flex; flex-direction: column; gap: 1px; flex: 1; min-height: 80px; margin: 0; padding: 2px; overflow: auto; list-style: none; border-radius: 6px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); }
.ss-sd-oentry { display: flex; gap: 6px; width: 100%; padding: 2px 5px; border: 0; border-radius: 4px; background: transparent; color: var(--ss-ink-soft); font: 12px/1.3 var(--ss-mono-font); text-align: left; cursor: pointer; }
.ss-sd-oentry:hover:not(:disabled) { background: rgba(255, 255, 255, .05); }
.ss-sd-oentry.is-repeat { color: var(--ss-amber); }
.ss-sd-oentry.is-transpose { color: var(--ss-sd-c64); }
.ss-sd-oentry.is-loop { box-shadow: inset 2px 0 0 var(--ss-amber); }
.ss-sd-oentry.is-play { background: color-mix(in srgb, var(--ss-amber) 20%, transparent); }
.ss-sd-oentry.is-current { background: color-mix(in srgb, var(--ss-phosphor) 18%, transparent); color: var(--ss-phosphor); }
.ss-sd-onum { color: var(--ss-ink-faint); }
.ss-sd-oend { padding: 2px 5px; font: 11px var(--ss-mono-font); color: var(--ss-ink-faint); }

.ss-sd-gridwrap { position: relative; min-width: 0; min-height: 0; overflow: auto; border-radius: 9px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); box-shadow: var(--ss-well-in); }
.ss-sd-gridhead, .ss-sd-row { display: grid; grid-template-columns: 3.2ch repeat(3, minmax(14ch, 1fr)); column-gap: 1px; min-width: max-content; }
.ss-sd-gridhead { position: sticky; top: 0; z-index: 2; padding: 4px 6px; border-bottom: 1px solid var(--ss-cut); background: color-mix(in srgb, var(--ss-well-bg) 70%, #000); }
.ss-sd-vhead { display: flex; align-items: center; gap: 5px; padding: 0 4px; font: 11px var(--ss-mono-font); color: var(--ss-ink-soft); }
.ss-sd-vhead.is-muted { opacity: .5; }
.ss-sd-vnum { color: var(--ss-sd-c64); }
.ss-sd-vpat { color: var(--ss-phosphor); }
.ss-sd-gate { flex: none; width: 8px; height: 8px; margin-left: auto; border-radius: 50%; background: #13301d; box-shadow: inset 0 1px 1px rgba(0, 0, 0, .6); }
.ss-sd-gate.is-on { background: var(--ss-green); box-shadow: 0 0 6px var(--ss-green); }
.ss-sd-grid { padding: 2px 6px 6px; font: 13px/1.35 var(--ss-mono-font); color: var(--ss-ink); }
.ss-sd .ss-sd-grid:focus-visible { outline: 2px solid var(--ss-phosphor-dim); outline-offset: -2px; }
.ss-sd-row.is-beat { background: rgba(255, 255, 255, .03); }
.ss-sd-row.is-bar { background: color-mix(in srgb, var(--ss-phosphor) 6%, transparent); }
.ss-sd-row.is-cursor-row { background: rgba(255, 255, 255, .08); }
.ss-sd-rownum { color: var(--ss-amber); opacity: .75; }
.ss-sd-row.is-bar .ss-sd-rownum { opacity: 1; }
.ss-sd-cell { display: flex; gap: .6ch; padding: 0 .5ch; border-left: 1px solid var(--ss-cut); white-space: pre; cursor: cell; }
.ss-sd-cell.is-void { background: repeating-linear-gradient(135deg, transparent 0 4px, rgba(255, 255, 255, .035) 4px 8px); cursor: default; }
.ss-sd-cell.is-sel { background: color-mix(in srgb, var(--ss-phosphor) 20%, transparent); }
.ss-sd-cell.is-play { background: color-mix(in srgb, var(--ss-amber) 22%, transparent); box-shadow: inset 2px 0 0 var(--ss-amber); }
.ss-sd-f-note { min-width: 3ch; }
.ss-sd-f-instr { min-width: 2ch; color: var(--ss-amber); }
.ss-sd-f-cmd { min-width: 1ch; color: var(--ss-sd-c64); }
.ss-sd-f-data { min-width: 2ch; color: var(--ss-phosphor); }
.ss-sd-f.is-dim { color: var(--ss-ink-faint); }
.ss-sd-f.is-cursor { --ss-sd-cur: rgba(255, 255, 255, .22); border-radius: 2px; background: var(--ss-sd-cur); }
.ss-sd-editor.is-edit .ss-sd-f.is-cursor { --ss-sd-cur: color-mix(in srgb, var(--ss-red) 60%, transparent); }
:is(.ss-sd-f-instr, .ss-sd-f-data).is-cursor[data-digit="0"] { background: linear-gradient(90deg, var(--ss-sd-cur) 50%, transparent 50%); }
:is(.ss-sd-f-instr, .ss-sd-f-data).is-cursor[data-digit="1"] { background: linear-gradient(90deg, transparent 50%, var(--ss-sd-cur) 50%); }
.ss-sd-editor.is-edit .ss-sd-gridwrap { border-color: color-mix(in srgb, var(--ss-red) 50%, var(--ss-cut)); }

.ss-sd-drawer-tabs { display: flex; align-items: center; gap: 4px; padding: 5px 6px; }
.ss-sd-drawer-toggle { margin-left: auto; }
.ss-sd-drawer-body { min-height: 120px; max-height: 38vh; overflow: auto; padding: 8px 10px 10px; border-top: 1px solid var(--ss-cut); }

@media (max-width: 980px) {
  .ss-sd-body, .ss-sd-body:has(> .ss-sd-side:empty) { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(240px, 1fr) auto; overflow: auto; }
  .ss-sd-orders, .ss-sd-side { max-height: 240px; }
}
@media (prefers-reduced-motion: reduce) {
  .ss-sd-banner[data-sd-tone="loading"] > span::after { animation: none; }
}

/* ---- plan 3: instruments, tables, registers ---- */

/* ---- plan 4: player ---- */

/* ---- plan 6: menus ---- */
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

`ui/css/desktop-app-synth-studio-sid.css` is a shared file (new, so it is clean).

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/css/desktop-app-synth-studio-sid.css scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: only these two files; `partial` and `truncated` false.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): base SID Studio stylesheet with per-plan sections" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/css/desktop-app-synth-studio-sid.css scripts/test-synth-studio-sid.mjs
```

---

### Task 5: Placeholders, bundle, lazy loader and registration test

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-sid-regs.js`, `ui/js/desktop/apps/synth-studio-sid-instruments.js`, `ui/js/desktop/apps/synth-studio-sid-library.js`, `ui/js/desktop/apps/synth-studio-sid-player.js`, `ui/js/desktop/apps/synth-studio-sid-arrange.js` (placeholders; plan 3 fills regs and instruments, plan 4 library and player, plan 6 arrange)
- Create (generated): `ui/js/desktop/bundles/synth-studio-sid.bundle.js`
- Modify: `scripts/build-ui-bundles.js:166` (insert after the Tracker bundle's closing `},`)
- Modify: `ui/js/desktop/core/module-loader.js:457-458`
- Modify: `scripts/test-synth-studio-registration.mjs:30,47`
- Modify: `scripts/test-synth-studio-sid.mjs` (add `p2bBundle`, call it in `p2bWiring`)
- Test: `scripts/test-synth-studio-sid.mjs`, `scripts/test-synth-studio-registration.mjs`

- [ ] **Step 1: Write the failing test**

When this plan was written, other sessions had uncommitted changes in `module-loader.js` and `build-ui-bundles.js`. Check all four files you will touch:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($f in 'scripts/test-synth-studio-sid.mjs','scripts/test-synth-studio-registration.mjs','scripts/build-ui-bundles.js','ui/js/desktop/core/module-loader.js') { git diff --quiet -- $f; "$f $LASTEXITCODE" }
```
Expected: each line ends in `0`. If any line ends in `1`, do not edit that file. Skip this task, continue with Tasks 6 and 7, and report to the controller that Task 5 (and therefore Task 8) waits for a clean `module-loader.js` or `build-ui-bundles.js`.

Run impact for the edited symbols:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bWiring" --direction upstream --repo .; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "DESKTOP_APP_ASSETS" --direction upstream --repo .
```
Expected: `p2bWiring`: `main` only, LOW. `DESKTOP_APP_ASSETS`: readers in `module-loader.js` (`loadAppAssets`, `appAssetsReady`), risk LOW to MEDIUM. The edit only appends entries to the `synth-studio` record. If the result is `UNKNOWN`, confirm with `Select-String -Path ui\js\desktop\core\*.js -Pattern 'DESKTOP_APP_ASSETS'`.

Add above `async function p2bWiring()` in `scripts/test-synth-studio-sid.mjs`:

```js
function p2bBundle(h) {
  const { assert, rd } = h;
  const parts = ['files', 'regs', 'keys', 'editor', 'instruments', 'library', 'player', 'arrange'].map(n => 'ui/js/desktop/apps/synth-studio-sid-' + n + '.js')
    .concat(['ui/js/desktop/apps/synth-studio-sid.js']);
  const build = rd('scripts/build-ui-bundles.js');
  const at = build.indexOf("out: 'ui/js/desktop/bundles/synth-studio-sid.bundle.js'");
  assert.ok(at > 0, 'build-ui-bundles.js has the SID bundle');
  const block = build.slice(at, build.indexOf(']', at));
  assert.deepEqual([...block.matchAll(/'([^']+\.js)'/g)].map(m => m[1]).filter(p => !p.includes('/bundles/')), parts, 'SID bundle parts and order');
  for (const [name, plan] of [['regs', 3], ['instruments', 3], ['library', 4], ['player', 4], ['arrange', 6]]) {
    const file = 'ui/js/desktop/apps/synth-studio-sid-' + name + '.js', src = rd(file);
    if (!src.includes('// placeholder, replaced by plan ' + plan)) continue; // the owning plan has replaced it
    assert.equal(src.trimEnd().split('\n').length, 3, name + ' placeholder is three lines');
    const sandbox = {};
    h.load(file, sandbox);
    assert.deepEqual(Object.keys(sandbox), [], name + ' placeholder defines no global');
  }
  const bundle = rd('ui/js/desktop/bundles/synth-studio-sid.bundle.js');
  let last = -1;
  for (const p of parts) { const i = bundle.indexOf('/* ' + p + ' */'); assert.ok(i > last, 'the bundle holds ' + p + ' in order'); last = i; }
  const loader = rd('ui/js/desktop/core/module-loader.js');
  assert.ok(loader.includes("'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js'"),
    'module-loader loads SID after the Tracker and before synth-studio.js');
  assert.ok(loader.includes("'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css')"), 'module-loader loads the SID stylesheet');
}
```

In `p2bWiring`, add after `p2bCss(h);`:

```js
  p2bBundle(h);
```

In `scripts/test-synth-studio-registration.mjs`, after line 30 (`assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-tracker.css'));`) add:

```js
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-sid.css'));
```

and after line 47 (the Tracker scripts line) add:

```js
    '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js',
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-registration.mjs
```
Expected: the SID test fails with `AssertionError [ERR_ASSERTION]: build-ui-bundles.js has the SID bundle`. The registration test fails with an `AssertionError` on the SID stylesheet assertion.

- [ ] **Step 3: Implement**

Create the five placeholders, each exactly three lines.

`ui/js/desktop/apps/synth-studio-sid-regs.js`:
```js
// SPDX-License-Identifier: MIT
// placeholder, replaced by plan 3
(function () {})();
```

`ui/js/desktop/apps/synth-studio-sid-instruments.js`:
```js
// SPDX-License-Identifier: MIT
// placeholder, replaced by plan 3
(function () {})();
```

`ui/js/desktop/apps/synth-studio-sid-library.js`:
```js
// SPDX-License-Identifier: MIT
// placeholder, replaced by plan 4
(function () {})();
```

`ui/js/desktop/apps/synth-studio-sid-player.js`:
```js
// SPDX-License-Identifier: MIT
// placeholder, replaced by plan 4
(function () {})();
```

`ui/js/desktop/apps/synth-studio-sid-arrange.js`:
```js
// SPDX-License-Identifier: MIT
// placeholder, replaced by plan 6
(function () {})();
```

In `scripts/build-ui-bundles.js`, insert after line 166 (the `},` that closes the `synth-studio-tracker.bundle.js` entry, directly before `{ out: 'ui/js/desktop/aura-desktop-sdk.js', ...`):

```js
  {
    out: 'ui/js/desktop/bundles/synth-studio-sid.bundle.js',
    parts: [
      'ui/js/desktop/apps/synth-studio-sid-files.js',
      'ui/js/desktop/apps/synth-studio-sid-regs.js',
      'ui/js/desktop/apps/synth-studio-sid-keys.js',
      'ui/js/desktop/apps/synth-studio-sid-editor.js',
      'ui/js/desktop/apps/synth-studio-sid-instruments.js',
      'ui/js/desktop/apps/synth-studio-sid-library.js',
      'ui/js/desktop/apps/synth-studio-sid-player.js',
      'ui/js/desktop/apps/synth-studio-sid-arrange.js',
      'ui/js/desktop/apps/synth-studio-sid.js'
    ]
  },
```

In `ui/js/desktop/core/module-loader.js`:
- Line 457: replace `'/css/desktop-app-synth-studio-tracker.css')` with `'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css')`.
- Line 458: replace `'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio.js']` with
  `'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js', '/js/desktop/apps/synth-studio.js']`.

Build the bundle:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui
```
Expected: one line per bundle, including `Built ui/js/desktop/bundles/synth-studio-sid.bundle.js (9 parts)`.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-registration.mjs; npm run check:ui
```
Expected:
- `synth-studio-sid: all checks passed`;
- `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`;
- `check:ui` prints `Checked ui/js/desktop/bundles/synth-studio-sid.bundle.js (9 parts)`. If it fails only on a bundle that is not SID (another session's uncommitted sources), note it for the controller and continue.

- [ ] **Step 5: GitNexus + commit**

Only commit the SID bundle, and only while no other agent has uncommitted `synth-studio-sid*` files:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --porcelain -- 'ui/js/desktop/apps/synth-studio-sid*' 'ui/js/desktop/bundles/synth-studio-sid*'
```
Expected: only the five new placeholders and the new bundle (`??`). Leave every other bundle that `build:ui` rewrote unstaged.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-sid-regs.js ui/js/desktop/apps/synth-studio-sid-instruments.js ui/js/desktop/apps/synth-studio-sid-library.js ui/js/desktop/apps/synth-studio-sid-player.js ui/js/desktop/apps/synth-studio-sid-arrange.js ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/build-ui-bundles.js ui/js/desktop/core/module-loader.js scripts/test-synth-studio-registration.mjs scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: the 10 staged files only. `partial` and `truncated` are false.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs scripts/build-ui-bundles.js ui/js/desktop/core/module-loader.js && git commit -m "build(sid): SID bundle with placeholder parts, lazy assets and registration test" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-sid-regs.js ui/js/desktop/apps/synth-studio-sid-instruments.js ui/js/desktop/apps/synth-studio-sid-library.js ui/js/desktop/apps/synth-studio-sid-player.js ui/js/desktop/apps/synth-studio-sid-arrange.js ui/js/desktop/bundles/synth-studio-sid.bundle.js scripts/build-ui-bundles.js ui/js/desktop/core/module-loader.js scripts/test-synth-studio-registration.mjs scripts/test-synth-studio-sid.mjs
```

---

### Task 6: The SID tab in Synth Studio

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-workspace.js:3-4` (MODES, MODE_NAME), `:128` (section after `let tkActive = false;`), `:206` (show/hide after the Tracker block), `:333` and `:336` (exports)
- Modify: `ui/js/desktop/apps/synth-studio.js:54,56,191,197,208,220,226,379,869,887,1366,1383,1396,1402,1425,1430`
- Modify: `ui/css/desktop-app-synth-studio-modern.css:405` (insert after)
- Modify: `scripts/test-synth-studio-sid.mjs` (add `p2bShell`, call it in `p2bWiring`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Shared files: `synth-studio.js` and the test file. Check that all four files are clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; foreach ($f in 'scripts/test-synth-studio-sid.mjs','ui/js/desktop/apps/synth-studio.js','ui/js/desktop/apps/synth-studio-workspace.js','ui/css/desktop-app-synth-studio-modern.css') { git diff --quiet -- $f; "$f $LASTEXITCODE" }
```
Expected: every line ends in `0`. If not, stop and report.

Run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bWiring" --direction upstream --repo .` (expected: `main` only, LOW).

Add above `async function p2bWiring()`:

```js
function p2bShell(h) {
  const { assert, rd } = h;
  const ws = rd('ui/js/desktop/apps/synth-studio-workspace.js');
  assert.ok(ws.includes("const MODES = ['notes', 'sound', 'performance', 'mix', 'strudel', 'rb338', 'tracker', 'sid'];"), 'sid is the eighth workspace mode');
  assert.ok(ws.includes("tracker: 'tracker', sid: 'sid' };"), 'the tab label key is mode_sid');
  assert.ok(ws.includes("sid.className = 'ss-sd-workbench';") && ws.includes("sid.dataset.sidPanel = '';"), 'section.ss-sd-workbench[data-sid-panel]');
  assert.ok(ws.includes('options.onSid(sdOn)') && ws.includes('isSid: () => sdActive,'), 'the workspace reports SID activation');
  const app = rd('ui/js/desktop/apps/synth-studio.js');
  for (const s of ["sid: 'shortcuts_sid'", "'7': 'tracker', '8': 'sid'", 'onSid: active => { if (active) ensureSid(); sid?.activate?.(active); }',
    'function ensureSid()', 'if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });', 'if (workspace.isSid?.()) return;',
    'sid?.isModified?.()', 'if (sid?.guardClose && !(await sid.guardClose())) return false;', 'sid?.dispose?.();', 'sdRelease?.(); sdRelease = null;',
    'let rbRelease = null, tkRelease = null, sdRelease = null;', 'sid: () => sid']) {
    assert.ok(app.includes(s), 'synth-studio.js wires SID Studio: ' + s);
  }
  assert.ok((app.match(/sid\?\.stop\?\.\(\)/g) || []).length >= 5, 'Strudel, RB-338, Tracker, play and stop stop SID Studio');
  assert.ok(/SynthStudioSid\.create\(workspace\.sid, \{\n[^\n]*windowId: sessionKey\(\)/.test(app), 'SID drafts are keyed by the window session');
  const css = rd('ui/css/desktop-app-synth-studio-modern.css');
  for (const s of ['.ss-app[data-mode=sid] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }',
    '.ss-app .ss-sd-workbench { display: none; }',
    '.ss-app[data-mode=sid] .ss-sd-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }']) {
    assert.ok(css.includes(s), 'modern skin rule: ' + s);
  }
}
```

In `p2bWiring`, add after `p2bBundle(h);` (or after `p2bCss(h);` if Task 5 is still blocked):

```js
  p2bShell(h);
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `AssertionError [ERR_ASSERTION]: sid is the eighth workspace mode`.

- [ ] **Step 3: Implement**

Run impact for the functions you edit:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "render" --direction upstream --repo .; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .
```
Expected:
- `render` in `ui/js/desktop/apps/synth-studio.js`: caller `ui/js/desktop/core/menus-and-routing.js` (through `SynthStudioApp.render`, around line 1620). The workspace's inner `render` is called only inside `synth-studio-workspace.js`.
- `create` in `synth-studio-workspace.js`: the only caller is `synth-studio.js:185`.
- Both names are ambiguous across the repo. Pick the entries for these two files and report their risk. Warn the controller on HIGH or CRITICAL. If the result is `UNKNOWN`, confirm with `Select-String -Path ui\js\desktop\core\menus-and-routing.js -Pattern 'SynthStudioApp\.render'` and `Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioWorkspace\.create'` (expected: one hit each).

**`ui/js/desktop/apps/synth-studio-workspace.js`**
1. Line 3: `const MODES = ['notes', 'sound', 'performance', 'mix', 'strudel', 'rb338', 'tracker'];` becomes `const MODES = ['notes', 'sound', 'performance', 'mix', 'strudel', 'rb338', 'tracker', 'sid'];`
2. Line 4: replace `rb338: 'rb338', tracker: 'tracker' };` with `rb338: 'rb338', tracker: 'tracker', sid: 'sid' };`
3. After line 128 (`        let tkActive = false;`) insert:
```js
        const sid = document.createElement('section');
        sid.className = 'ss-sd-workbench';
        sid.dataset.sidPanel = '';
        sid.hidden = true;
        root.insertBefore(sid, root.querySelector('[data-midi-panel]') || root.querySelector('.ss-footer'));
        let sdActive = false;
```
4. After the Tracker show/hide block (old lines 201-206, ending with `            }` after `options.onTracker(tkOn);`) insert:
```js
            const sdOn = view.panel === 'sid';
            sid.hidden = !sdOn;
            if (sdOn !== sdActive) {
                sdActive = sdOn;
                if (started && typeof options.onSid === 'function') options.onSid(sdOn);
            }
```
5. After `            tracker,` (old line 333) insert `            sid,`. After `            isTracker: () => tkActive,` (old line 336) insert `            isSid: () => sdActive,`.

**`ui/js/desktop/apps/synth-studio.js`.** Apply the edits by matching text. Each old text occurs once. Work from the bottom up so the line numbers above stay valid.
1. Line 1430: `            tracker: () => tracker` becomes
```js
            tracker: () => tracker,
            sid: () => sid
```
2. Line 1425: replace `tracker?.dispose?.(); rbRelease?.(); rbRelease = null; tkRelease?.(); tkRelease = null;` with `tracker?.dispose?.(); rbRelease?.(); rbRelease = null; tkRelease?.(); tkRelease = null; sid?.dispose?.(); sdRelease?.(); sdRelease = null;` (the SID part is contiguous, as plan 0 and plan 6 check it)
3. After line 1402 (`            if (tracker?.guardClose && !(await tracker.guardClose())) return false;`) insert:
```js
            if (sid?.guardClose && !(await sid.guardClose())) return false;
```
4. Line 1396: replace `|| tracker?.isModified?.())` with `|| tracker?.isModified?.() || sid?.isModified?.())`
5. After line 1383 (`            if (workspace.isTracker?.()) return;`) insert:
```js
            // SID Studio owns the keyboard, including Ctrl+S, while its tab is shown.
            if (workspace.isSid?.()) return;
```
6. Line 1366: replace `'7': 'tracker' };` with `'7': 'tracker', '8': 'sid' };`
7. Line 887: replace `strudel?.stop(); tracker?.stop?.(); generation++;` with `strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); generation++;`
8. Line 869: replace `strudel?.stop(); rb338?.stop?.(); tracker?.stop?.();` with `strudel?.stop(); rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.();`
9. Line 379: replace `let rbRelease = null, tkRelease = null;` with `let rbRelease = null, tkRelease = null, sdRelease = null;` (plan 6 uses `sdRelease` in `retainClips` and must not declare it again).
10. After line 226 (`        if (workspace.isTracker?.()) ensureTracker()?.activate?.(true, { restored: true });`) insert:
```js
        function ensureSid() {
            if (!sid && !disposed && window.SynthStudioSid) {
                sid = window.SynthStudioSid.create(workspace.sid, {
                    tr, esc, signal, root, windowId: sessionKey(), notice, blocked, readonly, ctx,
                    confirm: (title, text) => ctx.confirmDialog?.(title, text),
                    beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); tracker?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } },
                    sendToArrange
                });
            }
            return sid;
        }
        if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });
```
11. Line 220 (Tracker beforePlay): replace `beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); if (playing)` with `beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); sid?.stop?.(); if (playing)`
12. Line 208 (RB-338 beforePlay): replace `beforePlay: () => { generation++; strudel?.stop(); tracker?.stop?.(); composer?.stop();` with `beforePlay: () => { generation++; strudel?.stop(); tracker?.stop?.(); sid?.stop?.(); composer?.stop();`
13. Line 197 (Strudel beforePlay): replace `beforePlay: () => { rb338?.stop?.(); tracker?.stop?.(); generation++;` with `beforePlay: () => { rb338?.stop?.(); tracker?.stop?.(); sid?.stop?.(); generation++;`
14. Line 191: replace `            onTracker: active => { if (active) ensureTracker(); tracker?.activate?.(active); }` with
```js
            onTracker: active => { if (active) ensureTracker(); tracker?.activate?.(active); },
            onSid: active => { if (active) ensureSid(); sid?.activate?.(active); }
```
15. Line 56: replace `let workspace, composer, stage, strudel, rb338, tracker, parameterGesture = null;` with `let workspace, composer, stage, strudel, rb338, tracker, sid, parameterGesture = null;`
16. Line 54: replace `rb338: 'shortcuts_rb338', tracker: 'shortcuts_tracker' };` with `rb338: 'shortcuts_rb338', tracker: 'shortcuts_tracker', sid: 'shortcuts_sid' };`

**`ui/css/desktop-app-synth-studio-modern.css`.** After line 405 insert:

```css
.ss-app[data-mode=sid] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }
.ss-app .ss-sd-workbench { display: none; }
.ss-app[data-mode=sid] .ss-sd-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }
```

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-rb338.mjs; node scripts/test-synth-studio-tracker.mjs; node --check ui/js/desktop/apps/synth-studio.js; node --check ui/js/desktop/apps/synth-studio-workspace.js
```
Expected: `synth-studio-sid: all checks passed`. The RB-338 and Tracker tests print their pass lines; they read `synth-studio.js` statically and must stay green. `node --check` prints nothing.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/desktop/apps/synth-studio-workspace.js ui/js/desktop/apps/synth-studio.js ui/css/desktop-app-synth-studio-modern.css scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: changed symbols `render` (synth-studio.js), the new `ensureSid`, the workspace's `create` and `render`, and `p2bShell`/`p2bWiring`. `partial` and `truncated` are false. Report the risk the tool assigns. Warn on HIGH or CRITICAL; this is expected for `render`, which is Synth Studio's entry point.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- ui/js/desktop/apps/synth-studio.js scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): SID tab with Alt+8, mutual exclusion and lifecycle wiring" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/desktop/apps/synth-studio-workspace.js ui/js/desktop/apps/synth-studio.js ui/css/desktop-app-synth-studio-modern.css scripts/test-synth-studio-sid.mjs
```

---

### Task 7: Translations in 16 languages

**Files:**
- Modify: `ui/lang/desktop/cs.json`, `da.json`, `de.json`, `el.json`, `en.json`, `es.json`, `fr.json`, `hi.json`, `it.json`, `ja.json`, `nl.json`, `no.json`, `pl.json`, `pt.json`, `sv.json`, `zh.json`
- Modify: `scripts/test-synth-studio-sid.mjs` (add `p2bI18n`, call it in `p2bWiring`)
- Scratch (outside the repo): `C:\disposable\sid-studio\p2b-i18n.json`, `C:\disposable\sid-studio\p2b-merge-i18n.mjs`
- Test: `scripts/test-synth-studio-sid.mjs`, `scripts/test-synth-studio-registration.mjs`

The language files are flat JSON with 2-space indentation and literal UTF-8 text, with no `\u` escapes.

- [ ] **Step 1: Write the failing test**

All 16 files are shared, and when this plan was written they carried another session's uncommitted changes. Check them first:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/lang/desktop/; $LASTEXITCODE; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE
```
Expected: `0` and `0`. If the first value is `1`, do not start this task: do not touch the test file or any language file. Report "Task 7 waits for clean language files" to the controller and go on with Task 8. Task 8 works without the translations; the UI then shows key names.

Run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p2bWiring" --direction upstream --repo .` (expected: `main` only, LOW).

Add above `async function p2bWiring()`:

```js
function p2bI18n(h) {
  const { assert, rd } = h;
  const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
  const DASH = String.fromCodePoint(0x2013);
  const used = new Set(['mode_sid', 'shortcuts_sid']);
  for (const f of ['synth-studio-sid.js', 'synth-studio-sid-editor.js', 'synth-studio-sid-keys.js']) {
    for (const m of rd('ui/js/desktop/apps/' + f).matchAll(/'(sd_[a-z0-9_]+)'/g)) used.add(m[1]);
  }
  for (const lang of LANGS) {
    const dict = JSON.parse(rd('ui/lang/desktop/' + lang + '.json'));
    for (const k of used) assert.ok(typeof dict['synthStudio.' + k] === 'string' && dict['synthStudio.' + k].trim(), lang + ' translates synthStudio.' + k);
    for (const k of ['shortcuts_mix', 'shortcuts_perform', 'shortcuts_sound', 'shortcuts_strudel', 'shortcuts_tracker', 'shortcuts_sid']) {
      assert.ok(dict['synthStudio.' + k].includes('Alt+1' + DASH + '8'), lang + ' ' + k + ' names Alt+1-8');
    }
    assert.ok(!Object.keys(dict).some(k => k.startsWith('synthStudio.') && dict[k].includes('Alt+1' + DASH + '7')), lang + ' has no Alt+1-7 left');
  }
}
```

In `p2bWiring`, add after `p2bShell(h);`:

```js
  p2bI18n(h);
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```
Expected: `AssertionError [ERR_ASSERTION]: cs translates synthStudio.mode_sid`.

- [ ] **Step 3: Implement**

Create the scratch folder: `New-Item -ItemType Directory -Force C:\disposable\sid-studio | Out-Null`.

**3a. Translation data.** Create `C:\disposable\sid-studio\p2b-i18n.json`. It is one object with 16 language objects. Each has exactly the 120 keys below, without the `synthStudio.` prefix. The `en` and `de` objects are complete as shown. Write the `cs`, `da`, `el`, `es`, `fr`, `hi`, `it`, `ja`, `nl`, `no`, `pl`, `pt`, `sv` and `zh` objects yourself, with real translations and never English copies. Rules:
- Use the terms this language already uses in its own `synthStudio.tk_*` keys in the same file (for example `tk_play_pattern`, `tk_octave`, `tk_edit_step`, `tk_close_confirm`, `tk_draft_restore`, `shortcuts_tracker`). This keeps the Tracker and SID Studio consistent.
- Keep these unchanged:
  - placeholders `{name}`, `{engine}`, `{format}`, `{reason}`, `{found}`, `{time}`, `{n}`;
  - names and notation: `SID`, `GoatTracker`, `PRG`, `WAV`, `MIDI`, `Web MIDI`, `PAL`, `NTSC`, `6581`, `8580`, `ADSR`, `1 MiB`, `Esc`, `Ctrl+Z`, `Alt+1–8`, `Z–M / Q–P`, `00–CF`, `R1–R0`, `+0–+E`, `-1–-10`.
- `mode_sid` stays `SID` in all 16 languages.

```json
{
"en": {
  "mode_sid": "SID",
  "shortcuts_sid": "Esc: edit mode · Z–M / Q–P: notes · Enter: key off · Space: play/stop · Shift+Space: pattern · Ctrl+Z: undo · Alt+1–8: views",
  "sd_loading": "Loading the SID engine…",
  "sd_audio_blocked": "Audio is blocked by the browser. Click the panel to enable sound.",
  "sd_retry": "Retry",
  "sd_err_engine": "The {engine} engine could not be loaded. The rest of Synth Studio keeps working.",
  "sd_err_crash": "The SID engine stopped unexpectedly.",
  "sd_err_audio": "Audio output could not be started.",
  "sd_err_file": "The file could not be read or written.",
  "sd_new": "New",
  "sd_open": "Open",
  "sd_save": "Save",
  "sd_save_as": "Save as",
  "sd_upload": "Upload",
  "sd_download": "Download",
  "sd_export_sid": "Export SID",
  "sd_export_prg": "Export PRG",
  "sd_export_wav": "Export WAV",
  "sd_exporting": "Exporting {format}…",
  "sd_exported": "Exported {name}.",
  "sd_err_export": "The export failed: {reason}",
  "sd_view": "View",
  "sd_view_editor": "Editor",
  "sd_view_player": "Player",
  "sd_untitled": "untitled",
  "sd_unsaved": "Unsaved changes",
  "sd_saved": "Saved {name}.",
  "sd_err_save": "The song could not be saved.",
  "sd_replace_confirm": "Replace the current song? Unsaved changes are lost.",
  "sd_close_confirm": "Close Synth Studio? Unsaved changes in SID Studio are lost.",
  "sd_err_format": "{name} is not a GoatTracker song (header: {found}).",
  "sd_err_too_large": "{name} is larger than 1 MiB.",
  "sd_err_open": "{name} could not be opened: {reason}",
  "sd_draft_title": "Restore SID draft",
  "sd_draft_restore": "An unsaved draft of {name} from {time} was found. Restore it?",
  "sd_draft_restored": "Draft restored.",
  "sd_err_draft": "The draft could not be restored.",
  "sd_drawer": "Tools",
  "sd_drawer_open": "Show tools",
  "sd_drawer_close": "Hide tools",
  "sd_err_edit": "The change could not be applied.",
  "sd_transport": "Transport",
  "sd_song_play": "Play song",
  "sd_pattern_play": "Play pattern",
  "sd_cursor_play": "Play from cursor",
  "sd_stop": "Stop",
  "sd_edit_mode": "Edit",
  "sd_record_hint": "Edit mode (Esc): played notes are written into the pattern",
  "sd_subtune": "Subtune",
  "sd_subtune_add": "Add subtune",
  "sd_subtune_remove": "Remove subtune",
  "sd_pos": "Pos",
  "sd_pat": "Pat",
  "sd_row": "Row",
  "sd_tempo": "Tempo",
  "sd_step": "Step",
  "sd_octave": "Octave",
  "sd_octave_down": "Octave down",
  "sd_octave_up": "Octave up",
  "sd_cur_instr": "Instrument",
  "sd_clock": "Clock",
  "sd_model": "SID model",
  "sd_volume": "Volume",
  "sd_follow": "Follow",
  "sd_midi": "MIDI",
  "sd_undo": "Undo",
  "sd_redo": "Redo",
  "sd_settings": "Song settings",
  "sd_orders": "Order lists",
  "sd_order_insert": "Insert entry",
  "sd_order_delete": "Delete entry",
  "sd_order_duplicate": "Duplicate pattern",
  "sd_order_loop": "Set restart position",
  "sd_order_transpose": "Insert transpose",
  "sd_order_repeat": "Insert repeat",
  "sd_order_down": "Previous value",
  "sd_order_up": "Next value",
  "sd_order_value": "Entry",
  "sd_err_order_value": "Enter a pattern (00–CF), a repeat (R1–R0) or a transpose (+0–+E, -1–-10).",
  "sd_rows": "Rows",
  "sd_voice_n": "Voice {n}",
  "sd_pattern": "Pattern",
  "sd_mute_voice": "Mute voice {n}",
  "sd_solo_voice": "Solo voice {n}",
  "sd_gate_voice": "Gate of voice {n}",
  "sd_song": "Song",
  "sd_song_name": "Name",
  "sd_song_author": "Author",
  "sd_song_copyright": "Copyright",
  "sd_playback": "Playback",
  "sd_multiplier": "Speed multiplier",
  "sd_hardrestart": "Hard restart ADSR",
  "sd_fine_vibrato": "Fine vibrato",
  "sd_opt_pulse": "Optimize pulse",
  "sd_opt_realtime": "Optimize realtime commands",
  "sd_highlight": "Row highlight",
  "sd_export_options": "Export options",
  "sd_player_addr": "Player address",
  "sd_zero_page": "Zero page",
  "sd_popt_buffered": "Buffered SID writes",
  "sd_popt_soundeffects": "Sound effect support",
  "sd_popt_volume": "Volume change support",
  "sd_popt_authorinfo": "Store author info",
  "sd_popt_zpghost": "Zero-page ghost registers",
  "sd_popt_noopt": "Disable optimization",
  "sd_popt_fullbuffered": "Full buffering",
  "sd_midi_connected": "MIDI input {name} connected.",
  "sd_midi_none": "No MIDI input found.",
  "sd_midi_denied": "MIDI access was denied.",
  "sd_midi_unsupported": "This browser does not support Web MIDI.",
  "sd_err_truncated": "The song file is truncated.",
  "sd_err_bad_value": "A value is out of range.",
  "sd_err_too_many_patterns": "No more patterns allowed (208 at most).",
  "sd_err_too_many_subtunes": "No more subtunes allowed (32 at most).",
  "sd_err_order_too_long": "The order list is full (254 entries).",
  "sd_err_pattern_too_long": "Patterns can have at most 128 rows.",
  "sd_err_table_full": "The table is full (255 entries).",
  "sd_err_no_free_pattern": "There is no free pattern left.",
  "sd_err_no_free_command": "Row 0 already holds another command; the tempo cannot be set there.",
  "sd_err_last_subtune": "The last subtune cannot be removed."
},
"de": {
  "mode_sid": "SID",
  "shortcuts_sid": "Esc: Editiermodus · Z–M / Q–P: Noten · Enter: Key-off · Leertaste: Start/Stopp · Umschalt+Leertaste: Pattern · Ctrl+Z: Rückgängig · Alt+1–8: Bereiche",
  "sd_loading": "SID-Engine wird geladen…",
  "sd_audio_blocked": "Der Browser blockiert die Audioausgabe. Klicke auf das Panel, um den Ton zu aktivieren.",
  "sd_retry": "Erneut versuchen",
  "sd_err_engine": "Die Engine {engine} konnte nicht geladen werden. Der Rest von Synth Studio funktioniert weiter.",
  "sd_err_crash": "Die SID-Engine wurde unerwartet beendet.",
  "sd_err_audio": "Die Audioausgabe konnte nicht gestartet werden.",
  "sd_err_file": "Die Datei konnte nicht gelesen oder geschrieben werden.",
  "sd_new": "Neu",
  "sd_open": "Öffnen",
  "sd_save": "Speichern",
  "sd_save_as": "Speichern unter",
  "sd_upload": "Hochladen",
  "sd_download": "Herunterladen",
  "sd_export_sid": "SID exportieren",
  "sd_export_prg": "PRG exportieren",
  "sd_export_wav": "WAV exportieren",
  "sd_exporting": "{format} wird exportiert…",
  "sd_exported": "{name} exportiert.",
  "sd_err_export": "Der Export ist fehlgeschlagen: {reason}",
  "sd_view": "Ansicht",
  "sd_view_editor": "Editor",
  "sd_view_player": "Player",
  "sd_untitled": "unbenannt",
  "sd_unsaved": "Ungespeicherte Änderungen",
  "sd_saved": "{name} gespeichert.",
  "sd_err_save": "Der Song konnte nicht gespeichert werden.",
  "sd_replace_confirm": "Aktuellen Song ersetzen? Ungespeicherte Änderungen gehen verloren.",
  "sd_close_confirm": "Synth Studio schließen? Ungespeicherte Änderungen im SID Studio gehen verloren.",
  "sd_err_format": "{name} ist kein GoatTracker-Song (Kennung: {found}).",
  "sd_err_too_large": "{name} ist größer als 1 MiB.",
  "sd_err_open": "{name} konnte nicht geöffnet werden: {reason}",
  "sd_draft_title": "SID-Entwurf wiederherstellen",
  "sd_draft_restore": "Ein ungespeicherter Entwurf von {name} vom {time} wurde gefunden. Wiederherstellen?",
  "sd_draft_restored": "Entwurf wiederhergestellt.",
  "sd_err_draft": "Der Entwurf konnte nicht wiederhergestellt werden.",
  "sd_drawer": "Werkzeuge",
  "sd_drawer_open": "Werkzeuge zeigen",
  "sd_drawer_close": "Werkzeuge ausblenden",
  "sd_err_edit": "Die Änderung konnte nicht übernommen werden.",
  "sd_transport": "Transport",
  "sd_song_play": "Song abspielen",
  "sd_pattern_play": "Pattern abspielen",
  "sd_cursor_play": "Ab Cursor abspielen",
  "sd_stop": "Stopp",
  "sd_edit_mode": "Edit",
  "sd_record_hint": "Editiermodus (Esc): gespielte Noten werden ins Pattern geschrieben",
  "sd_subtune": "Subtune",
  "sd_subtune_add": "Subtune hinzufügen",
  "sd_subtune_remove": "Subtune entfernen",
  "sd_pos": "Pos",
  "sd_pat": "Pat",
  "sd_row": "Zeile",
  "sd_tempo": "Tempo",
  "sd_step": "Schritt",
  "sd_octave": "Oktave",
  "sd_octave_down": "Oktave runter",
  "sd_octave_up": "Oktave hoch",
  "sd_cur_instr": "Instrument",
  "sd_clock": "Videonorm",
  "sd_model": "SID-Modell",
  "sd_volume": "Lautstärke",
  "sd_follow": "Folgen",
  "sd_midi": "MIDI",
  "sd_undo": "Rückgängig",
  "sd_redo": "Wiederholen",
  "sd_settings": "Song-Einstellungen",
  "sd_orders": "Orderlisten",
  "sd_order_insert": "Eintrag einfügen",
  "sd_order_delete": "Eintrag löschen",
  "sd_order_duplicate": "Pattern duplizieren",
  "sd_order_loop": "Neustartposition setzen",
  "sd_order_transpose": "Transponierung einfügen",
  "sd_order_repeat": "Wiederholung einfügen",
  "sd_order_down": "Vorheriger Wert",
  "sd_order_up": "Nächster Wert",
  "sd_order_value": "Eintrag",
  "sd_err_order_value": "Gib ein Pattern (00–CF), eine Wiederholung (R1–R0) oder eine Transponierung (+0–+E, -1–-10) ein.",
  "sd_rows": "Zeilen",
  "sd_voice_n": "Stimme {n}",
  "sd_pattern": "Pattern",
  "sd_mute_voice": "Stimme {n} stummschalten",
  "sd_solo_voice": "Stimme {n} solo",
  "sd_gate_voice": "Gate von Stimme {n}",
  "sd_song": "Song",
  "sd_song_name": "Name",
  "sd_song_author": "Autor",
  "sd_song_copyright": "Copyright",
  "sd_playback": "Wiedergabe",
  "sd_multiplier": "Geschwindigkeitsfaktor",
  "sd_hardrestart": "Hard-Restart-ADSR",
  "sd_fine_vibrato": "Feines Vibrato",
  "sd_opt_pulse": "Pulse optimieren",
  "sd_opt_realtime": "Echtzeitbefehle optimieren",
  "sd_highlight": "Zeilenmarkierung",
  "sd_export_options": "Exportoptionen",
  "sd_player_addr": "Player-Adresse",
  "sd_zero_page": "Zeropage",
  "sd_popt_buffered": "Gepufferte SID-Schreibzugriffe",
  "sd_popt_soundeffects": "Soundeffekte unterstützen",
  "sd_popt_volume": "Lautstärkeänderungen unterstützen",
  "sd_popt_authorinfo": "Autoreninfo speichern",
  "sd_popt_zpghost": "Zeropage-Schattenregister",
  "sd_popt_noopt": "Optimierung abschalten",
  "sd_popt_fullbuffered": "Volle Pufferung",
  "sd_midi_connected": "MIDI-Eingang {name} verbunden.",
  "sd_midi_none": "Kein MIDI-Eingang gefunden.",
  "sd_midi_denied": "Der MIDI-Zugriff wurde verweigert.",
  "sd_midi_unsupported": "Dieser Browser unterstützt kein Web MIDI.",
  "sd_err_truncated": "Die Songdatei ist unvollständig.",
  "sd_err_bad_value": "Ein Wert liegt außerhalb des gültigen Bereichs.",
  "sd_err_too_many_patterns": "Keine weiteren Patterns möglich (höchstens 208).",
  "sd_err_too_many_subtunes": "Keine weiteren Subtunes möglich (höchstens 32).",
  "sd_err_order_too_long": "Die Orderliste ist voll (254 Einträge).",
  "sd_err_pattern_too_long": "Patterns können höchstens 128 Zeilen haben.",
  "sd_err_table_full": "Die Tabelle ist voll (255 Einträge).",
  "sd_err_no_free_pattern": "Es ist kein freies Pattern mehr übrig.",
  "sd_err_no_free_command": "Zeile 0 enthält bereits einen anderen Befehl; das Tempo kann dort nicht gesetzt werden.",
  "sd_err_last_subtune": "Der letzte Subtune kann nicht entfernt werden."
}
}
```

Add the objects `"cs"`, `"da"`, `"el"`, `"es"`, `"fr"`, `"hi"`, `"it"`, `"ja"`, `"nl"`, `"no"`, `"pl"`, `"pt"`, `"sv"` and `"zh"` with the same 120 keys, translated.

**3b. Insertion script.** Create `C:\disposable\sid-studio\p2b-merge-i18n.mjs`:

```js
// SPDX-License-Identifier: MIT
// Plan 2b: inserts the SID Studio keys (data keys without the 'synthStudio.' prefix) after the last existing
// "synthStudio." line of every ui/lang/desktop/<lang>.json, and moves the shortcut hints from Alt+1–7 to Alt+1–8.
// Text-based: every other line (another session's edits included) stays byte-identical. All files are checked
// before any file is written.
import fs from 'node:fs';
import path from 'node:path';

const [repo, dataFile] = process.argv.slice(2);
if (!repo || !dataFile) { console.error('usage: node p2b-merge-i18n.mjs <repo> <data.json>'); process.exit(2); }
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const EXPECTED = 120;
const DASH = String.fromCodePoint(0x2013);
const OLD = 'Alt+1' + DASH + '7', NEW = 'Alt+1' + DASH + '8';
const SAME_OK = new Set(['mode_sid', 'sd_view_editor', 'sd_view_player', 'sd_midi', 'sd_pos', 'sd_pat', 'sd_edit_mode', 'sd_transport', 'sd_pattern',
  'sd_song', 'sd_song_name', 'sd_song_copyright', 'sd_subtune', 'sd_tempo', 'sd_cur_instr', 'sd_hardrestart']);
const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
const keys = Object.keys(data.en || {});
if (keys.length !== EXPECTED) throw new Error('expected ' + EXPECTED + ' English keys, got ' + keys.length);
const vars = s => (String(s).match(/\{[a-z]+\}/g) || []).sort().join(',');
for (const lang of LANGS) {
  const add = data[lang];
  if (!add) throw new Error('missing language ' + lang);
  const missing = keys.filter(k => typeof add[k] !== 'string' || !add[k].trim());
  const extra = Object.keys(add).filter(k => !keys.includes(k));
  if (missing.length || extra.length) throw new Error(lang + ': missing [' + missing.join(', ') + '] extra [' + extra.join(', ') + ']');
  const wrong = keys.filter(k => vars(add[k]) !== vars(data.en[k]));
  if (wrong.length) throw new Error(lang + ': placeholders differ in ' + wrong.join(', '));
  if (!add.shortcuts_sid.includes(NEW)) throw new Error(lang + ': shortcuts_sid must contain ' + NEW);
  if (lang !== 'en') {
    const copies = keys.filter(k => !SAME_OK.has(k) && add[k] === data.en[k]);
    if (copies.length > 2) throw new Error(lang + ': translate these English copies: ' + copies.join(', '));
  }
}
const planned = [];
for (const lang of LANGS) {
  const file = path.join(repo, 'ui', 'lang', 'desktop', lang + '.json');
  const raw = fs.readFileSync(file, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const before = JSON.parse(raw);
  const present = keys.filter(k => Object.prototype.hasOwnProperty.call(before, 'synthStudio.' + k));
  if (present.length) throw new Error(lang + ': keys already present: ' + present.join(', '));
  const lines = raw.split(/\r?\n/);
  let last = -1, replaced = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*"synthStudio\./.test(lines[i])) continue;
    last = i;
    if (lines[i].includes(OLD)) { lines[i] = lines[i].split(OLD).join(NEW); replaced++; }
  }
  if (last < 0) throw new Error(lang + ': no synthStudio. key found');
  const indent = /^(\s*)/.exec(lines[last])[1];
  const hadComma = /,\s*$/.test(lines[last]);
  if (!hadComma) lines[last] = lines[last].replace(/\s*$/, '') + ',';
  const inserted = keys.map((k, i) => indent + JSON.stringify('synthStudio.' + k) + ': ' + JSON.stringify(data[lang][k]) + (i < keys.length - 1 || hadComma ? ',' : ''));
  lines.splice(last + 1, 0, ...inserted);
  const text = lines.join(eol);
  const after = JSON.parse(text);
  for (const k of keys) if (after['synthStudio.' + k] !== data[lang][k]) throw new Error(lang + ': ' + k + ' did not round-trip');
  if (Object.keys(after).length !== Object.keys(before).length + keys.length) throw new Error(lang + ': unexpected key count');
  planned.push({ lang, file, text, replaced });
}
for (const p of planned) {
  fs.writeFileSync(p.file, p.text);
  console.log(p.lang + ': +' + keys.length + ' keys, ' + p.replaced + ' shortcut hints');
}
```

**3c. Run it** (the language files must still be clean; check again just before the run):

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/lang/desktop/; if ($LASTEXITCODE -eq 0) { node C:\disposable\sid-studio\p2b-merge-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo C:\disposable\sid-studio\p2b-i18n.json } else { 'language files are dirty: stop and report' }
```
Expected: 16 lines such as `de: +120 keys, 5 shortcut hints`. If the script throws a validation error, fix the data file and run it again. It writes nothing until every file passes.

**3d. Check the shortcut hints:**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; (Select-String -Path ui\lang\desktop\*.json -Pattern 'Alt\+1.7').Count; (Select-String -Path ui\lang\desktop\*.json -Pattern 'Alt\+1.8').Count
```
Expected: `0`, then `96` (5 updated hints plus `shortcuts_sid`, in 16 files).

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; node scripts/test-synth-studio-registration.mjs; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)Desktop.*(I18n|Translation|Locale)' -count=1
```
Expected:
- `synth-studio-sid: all checks passed`;
- the registration pass line, which checks `synthStudio.*` key parity across all 16 locales;
- `ok` for the `ui` package (the desktop locale files still parse and keep their coverage).

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: the 16 language files and the test file (`p2bI18n`, `p2bWiring`). `partial` and `truncated` are false.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --stat -- ui/lang/desktop scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): translate SID Studio into 16 languages and move the view hints to Alt+1-8" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-sid.mjs
```

---

### Task 8: Browser-test SID section and final verification

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go:22` (CSS link), `:23` (scripts), after `:723` (`// ---- Tracker end ----`)
- Test: `ui/desktop_synth_studio_browser_test.go` (`TestDesktopSynthStudioBrowser`, run by the controller only)

This task needs Task 5 (the bundle) and Task 6 (the tab).

- [ ] **Step 1: Write the failing test**

The browser test is a shared file. Check that it is clean:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/desktop_synth_studio_browser_test.go; $LASTEXITCODE
```
Expected: `0`. Otherwise stop and report.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .
```
Expected: no callers (a Go test), LOW or `UNKNOWN`. Confirm with `Select-String -Path ui\*.go -Pattern 'TestDesktopSynthStudioBrowser'`, which shows only the definition.

Edits:
1. Line 22: replace `<link rel="stylesheet" href="/css/desktop-app-synth-studio-tracker.css">` with `<link rel="stylesheet" href="/css/desktop-app-synth-studio-tracker.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-sid.css">`.
2. Line 23: replace `"/js/desktop/bundles/synth-studio-tracker.bundle.js", "/js/desktop/apps/synth-studio.js"` with `"/js/desktop/bundles/synth-studio-tracker.bundle.js", "/js/desktop/apps/synth-studio-sid-abi.js", "/js/desktop/apps/synth-studio-sid-model.js", "/js/desktop/apps/synth-studio-sid-host.js", "/js/desktop/bundles/synth-studio-sid.bundle.js", "/js/desktop/apps/synth-studio.js"`.
3. Insert after line 723 (`	// ---- Tracker end ----`) and before `	page.MustElement("[data-work-tab=notes]").MustClick()`:

```go
	// ---- SID ----
	// GoatTracker runs in an AudioWorklet (goat.wasm). Alt+8 opens SID Studio; a note typed on the keyboard must
	// reach the song model and the running engine, and the pattern must play audibly.
	for _, asset := range []string{"/js/vendor/sid/goat.wasm", "/js/desktop/apps/synth-studio-sid-worklet.js", "/js/desktop/apps/synth-studio-sid-abi.js"} {
		resp, err := http.Get(srv.URL + asset)
		if err != nil {
			t.Fatal(err)
		}
		size := resp.ContentLength
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusOK || size == 0 {
			t.Fatalf("%s is not served: status %d, length %d", asset, resp.StatusCode, size)
		}
	}
	sdWait := func(name, js string) {
		deadline := time.Now().Add(30 * time.Second)
		for !page.MustEval(js).Bool() {
			if time.Now().After(deadline) {
				t.Fatalf("SID: %s timed out (state %s, errors %s)", name, page.MustEval(`()=>document.querySelector('.ss-sd')?.dataset.sdState||'missing'`).Str(), page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
			}
			time.Sleep(100 * time.Millisecond)
		}
	}
	sdKey := func(key, code string, vk, mods int) {
		for _, typ := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
			if err := (proto.InputDispatchKeyEvent{Type: typ, Key: key, Code: code, Modifiers: mods, WindowsVirtualKeyCode: vk}).Call(page); err != nil {
				t.Fatal(err)
			}
		}
	}
	check("SID tab is offered", `()=>!!document.querySelector('[data-work-tab=sid]')`)
	page.MustEval(`()=>document.querySelector('[data-work-tab=tracker]').focus()`)
	sdKey("8", "Digit8", 56, 1)
	sdWait("Alt+8 selects the SID tab", `()=>document.querySelector('[data-work-tab=sid]').getAttribute('aria-selected')==='true'`)
	sdWait("engine boot", `()=>!!document.querySelector('.ss-sd[data-sd-ready]')||document.querySelector('.ss-sd')?.dataset.sdState==='error'`)
	check("SID engine is ready and the arrangement transport is hidden", `()=>fixtureErrors.length===0&&!!document.querySelector('.ss-sd[data-sd-ready]')&&document.querySelector('.ss-sd').dataset.sdView==='editor'&&[...document.querySelectorAll('.ss-transport')].every(e=>getComputedStyle(e).display==='none')`)
	page.MustEval(`async()=>{const M=SynthStudioSidModel,s=M.emptySong();Object.assign(s.instruments[1],{ad:0x00,sr:0xF0,wave:1,name:'saw'});s.tables[0].left[0]=0x21;s.tables[0].right[0]=0x00;s.tables[0].left[1]=0xFF;s.tables[0].right[1]=0x00;return await synthInstance().sid().openBytes(M.serialize(s),'sd-browser.sng',{view:'editor'})}`)
	sdWait("editor reload", `()=>!!document.querySelector('.ss-sd[data-sd-ready]')&&synthInstance().sid().song().instruments[1].name==='saw'`)
	page.MustElement(`.ss-sd [data-sd-cell][data-voice="0"][data-row="0"][data-field="note"]`).MustClick()
	sdKey("Escape", "Escape", 27, 0)
	check("Esc switches SID Studio to edit mode", `()=>document.querySelector('.ss-sd [data-sd-action=record]').getAttribute('aria-pressed')==='true'`)
	sdKey("z", "KeyZ", 90, 0)
	sdWait("note in the model", `()=>{const M=SynthStudioSidModel,o=+document.querySelector('.ss-sd [data-sd-octave]').textContent,p=synthInstance().sid().song().patterns[0];return p[0]===M.noteForKey('KeyZ',o)&&p[1]===1}`)
	sdWait("note in the engine", `async()=>{const M=SynthStudioSidModel,l=synthInstance().sid().live('editor');if(!l)return false;const o=+document.querySelector('.ss-sd [data-sd-octave]').textContent,s=M.parse(await l.saveSong());return s.patterns[0][0]===M.noteForKey('KeyZ',o)}`)
	check("the typed note shows in the grid", `()=>{const M=SynthStudioSidModel,o=+document.querySelector('.ss-sd [data-sd-octave]').textContent;return document.querySelector('.ss-sd [data-sd-cell][data-voice="0"][data-row="0"][data-field="note"]').textContent===M.noteName(M.noteForKey('KeyZ',o))}`)
	sdWait("note preview fades", `()=>document.querySelector('.ss-sd').dataset.sdPeak==='0'`)
	page.MustElement(".ss-sd [data-sd-action=play-pattern]").MustClick()
	sdWait("pattern playback starts", `()=>synthInstance().sid().isPlaying()`)
	sdWait("audible pattern playback", `()=>document.querySelector('.ss-sd').dataset.sdPeak==='1'`)
	check("SID Studio plays without errors", `()=>fixtureErrors.length===0&&synthInstance().sid().isPlaying()`)
	page.MustElement(".ss-sd [data-sd-action=stop]").MustClick()
	sdWait("playback stops", `()=>!synthInstance().sid().isPlaying()`)
	sdKey("Escape", "Escape", 27, 0)
	check("Esc leaves edit mode", `()=>document.querySelector('.ss-sd [data-sd-action=record]').getAttribute('aria-pressed')==='false'`)
	// ---- SID end ----
```

Later plans insert their checks before `// ---- SID end ----`.

- [ ] **Step 2: Run it and see it fail**

The browser test needs the full stack. Subagents only compile it:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; gofmt -l ui/desktop_synth_studio_browser_test.go; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui
```
Expected: no output from `gofmt -l` (run `gofmt -w ui/desktop_synth_studio_browser_test.go` if it lists the file) and no output from `go vet`.

Controller runs (not the subagent) the red/green check: `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`. If Tasks 1-7 are complete it is expected to pass at once. A failure names the SID step that timed out and prints the panel state and `fixtureErrors`.

- [ ] **Step 3: Implement**

No production code. The section exercises the code from Tasks 1-6. If the controller reports a failure, fix the named cause in the module it points to. Re-run that module's Node check, then ask the controller to run the browser test again. Do not loosen the checks.

- [ ] **Step 4: Run it and see it pass**

Final verification by the subagent:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio; node scripts/test-synth-studio-registration.mjs; npm run check:ui; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1; go test ./cmd/assetpack -count=1; go vet ./ui
```
Expected:
- `npm run test:synth-studio` ends with `synth-studio-sid: all checks passed`;
- the registration pass line;
- `check:ui` shows `Checked ui/js/desktop/bundles/synth-studio-sid.bundle.js (9 parts)` (a failure that names only a non-SID bundle is noted for the controller, not fixed here);
- `ok` for both Go test runs, and no `go vet` output.

Controller runs: `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`. Expected: `ok  	aurago/ui` (or the module path of the `ui` package) with every SID check passing.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/desktop_synth_studio_browser_test.go; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```
Expected: one file, symbol `TestDesktopSynthStudioBrowser`. `partial` and `truncated` are false.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- ui/desktop_synth_studio_browser_test.go && git commit -m "test(sid): browser test opens SID Studio with Alt+8, types a note and hears the pattern" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/desktop_synth_studio_browser_test.go
```

---

## Self-review

**Spec coverage (sections owned by plan 2b):**
- 5.1 Layout:
  - toolbar: Task 3 (Send to Arrange and Demos are plan 6);
  - transport strip with Play song, Play pattern, Play from cursor, Stop, Edit LED, subtune selector, POS/PAT/ROW per voice, Tempo, Octave, Edit step, PAL/NTSC, 6581/8580, volume: Task 2;
  - left order lists and centre grid with voice headers (number, mute/solo, gate LED): Task 2;
  - right column `[data-sd-side]` and bottom drawer as empty hosts: Tasks 2 and 3 (contents are plan 3).
- 5.2 Order lists:
  - helpers (labels, parse, insert, delete, restart shift, 254 limit): Task 1;
  - UI (insert, delete, duplicate, set loop, transpose, repeat, value edit, per-subtune lists, pattern rows): Task 2.
- 5.3 Pattern grid: Task 2 (variable lengths with void cells, per-voice patterns, follow, current-row bar, 4/16 highlight setting).
- 5.4 Keyboard: key map in Task 1; editor rules (edit mode, advance, jam, focus) in Task 2; panel routing (popover first on Esc, no keys in text inputs, Ctrl+S) in Task 3; MIDI in Task 2.
- 5.7 Limits: enforced by the plan 2a model; the UI uses `LIMITS` (Tasks 1 and 2).
- 5.10 Files: open, save, save as, upload, download, drag-and-drop, export SID/PRG/WAV: Task 3.
- 5.11 Drafts and close guard: Task 3 (drafts, `guardClose`, dirty marker); Task 6 (window guard, beforeunload, session key).
- 10.1-10.4 integration: Task 6. 10.6 assets and bundles: Task 5. 10.9 i18n: Task 7. 10.10 tests: Task 8 and `p2bWiring`.
- 11 Error handling (corrupt or unknown file with name and header, engine load failure banner, autoplay notice, export failure with reason): Task 3.
- Not owned by plan 2b: 5.5, 5.6, 5.8 and 5.9 (plan 3); 6 (plan 4); 7 (plan 5); 8 (plan 6).

**Placeholder scan:** done. Every code step shows the full code. The only part left to the implementer is the 14 translated language objects in Task 7, under explicit rules and validated by the script. The Tracker plan 2b used the same approach.

**Name consistency:** checked against plan 0 sections 3e-3h:
- globals `SynthStudioSid`, `SynthStudioSidEditor`, `SynthStudioSidKeys` (new);
- `data-sd-*` attributes, `ss-sd-*` classes, storage keys `aurago:synth-studio:sid-ui:1` and `aurago:synth-studio:sid-editor:1`;
- ViewContext fields, the selection shape, `owner:'editor'` with engine `goat`;
- i18n prefixes: only `sd_*` keys outside the reserved `sd_ins_`, `sd_tbl_`, `sd_reg_`, `sd_cmd_`, `sd_pl_`, `sd_arr_`, `sd_demo_` and `sd_handoff_` prefixes.

## Notes for the controller

**Deviations from plan 0, with reasons**
1. **Extra bundle part `synth-studio-sid-keys.js` (global `SynthStudioSidKeys`).** It keeps the editor under 800 lines and makes the key and order logic testable in Node. The final bundle order becomes `files, regs, keys, editor, instruments, library, player, arrange, panel` (9 parts), not plan 0's six parts. The controller added placeholders for plan 4's `synth-studio-sid-library.js` and plan 6's `synth-studio-sid-arrange.js`, so plans 3, 4 and 6 never edit `build-ui-bundles.js`.
2. **Translations.** The plan gives `en` and `de` in full. The maker writes the other 14 languages under the rules in Task 7, and the insertion script rejects missing keys, wrong placeholders and English copies. The Tracker plan 2b worked the same way.
3. **Exports download** (`files.download`) instead of opening a save dialog, as the Tracker's WAV export does. WAV renders the current subtune on `goat` through `renderer().render`. The length comes from `songLength`, falling back to `SynthStudioSidPlayer.DEFAULT_SECONDS` or 180 s when the result is capped or 0.
4. **Play from cursor** passes the selected voice's order index to `playSong(subtune, order, row)`. The ABI takes one order index, so voices whose lists differ in shape start from the same index.
5. **Enter / Shift+Enter** in the note column write key off and key on (GoatTracker RETURN and SHIFT+RETURN). The spec 5.4 table does not list them; they are added to `shortcuts_sid`.

**Contracts added (new in plan 2b)**
- **Keys module API:** `VOICES, MAX_ROWS, ORDER_MAX, OCTAVES, NOTE, ORDER, FIELDS, STOPS, NOTE_KEYS, hex, rowsOf, cellAt, cellText, hexForKey, writeNote, writeHex, clearField, transposeNote, stepCursor, normBlock, copyBlock, pasteCells, clearCells, transposeCells, orderKind, orderLabel, parseOrderValue, bumpOrder, insertEntry, deleteEntry, setEntry, keyAction, errorKey`.
- **Toolbar and transport actions:** `settings`, `subtune-add`, `subtune-remove`.
- **DOM:** `[data-sd-banner-text]`, `[data-sd-tone]`, `[data-sd-drawer-toggle]`, `[data-sd-scope]`, `[data-sd-grid]`, `[data-sd-gridhead]`, `[data-sd-gridwrap]`, `[data-sd-vhead]`, `[data-sd-vpat]`, `[data-sd-order-op=insert|delete|duplicate|loop|transpose|repeat|down|up]`, `[data-sd-order-value]`, `[data-sd-prows]`, `[data-sd-order-end]`, `[data-sd-settings]`, `[data-sd-song=name|author|copyright]`, `[data-sd-set=multiplier|adparam|fineVibrato|optimizePulse|optimizeRealtime|playerAddr|zeroPage]`, `[data-sd-popt=<bit>]`, `[data-sd-highlight]`.
- **CSS variable** `--ss-sd-c64`.
- **The `song` event** has a second argument, `{document: true}`, when a new document replaces the song (`setDocument`).
- **Test helpers** in `scripts/test-synth-studio-sid.mjs`: `p2bHelpers`, `p2bKeys`, `p2bEditor`, `p2bPanel`, `p2bCss`, `p2bBundle`, `p2bShell`, `p2bI18n`, plus `p2bWiring`.
- **`sdRelease`** is declared by plan 2b at `synth-studio.js:379` (`let rbRelease = null, tkRelease = null, sdRelease = null;`), so that the dispose line plan 0 prescribes is valid. Plan 6 only assigns it in `retainClips` and must not declare it again.

**For other plans**
- **Plan 3:**
  - `[data-sd-side]` is an `aside` inside the editor body. It is hidden by CSS while empty. The panel creates `SynthStudioSidInstruments.create(viewCtx, side)` after the editor, only if the global exists.
  - The drawer stays `hidden` until a tab is registered.
  - The editor keeps `[data-sd-curinstr]` in sync with `selection.instrument` both ways.
  - Plan 3 registers `regs`, `tables` and `commands` itself, and owns the `sd_ins_`, `sd_tbl_`, `sd_reg_` and `sd_cmd_` keys.
- **Plan 4:**
  - The Editor|Player switch and the player view host appear only when `window.SynthStudioSidPlayer` exists.
  - All toolbar file and export actions are editor-only, so they hide in the Player view.
  - `openBytes` routes non-GoatTracker bytes to `player.open(u8, name, {path, subtune})` and treats a returned `false` as failure.
- **Plan 6:**
  - `opts.sendToArrange` is passed to the panel but not used by 2b.
  - Toolbar actions can be added with `viewCtx.toolbar.addAction` or by editing the panel.
  - The order-tool button texts are GoatTracker notation and are not translated (`INS`, `DEL`, `DUP`, `RST`, `+/-`, `R`, `<`, `>`, `M`, `S`); their `aria-label` and `title` are translated. The i18n audit should accept them.

**Facts I could not verify (plan 2a is not written yet)**
- That the model, host, files and ABI modules match plan 0 exactly. The plan calls: `normalizeSettings`, `subtuneCount`, `patternAt`, `freePattern`, `startTempo`, `setStartTempo`, `noteForKey`, `midiToNote`, `PLAYER_OPTIONS`, `LIMITS`; `goatCtl`, `isGoatSong`, `MAX_MS`; `renderer().exportSong`, `songLength`, `render`; `files.drafts.save/load/clear`, `pickOpen`, `pickSave`, `write`, `upload`, `download`, `onDrop`.
- That the model file loads with the plan's `new Function('globalThis', 'window', 'self', 'module', src)` loader. It does if it uses the same UMD wrapper as the Tracker model.
- That `scripts/test-synth-studio-sid.mjs` has a `main()` that calls `p2aRuntime()`. Task 1 adds `await p2bWiring();` after that call.

**Shared-file state when this plan was written**
- All 16 language files, `ui/js/desktop/core/module-loader.js` and `scripts/build-ui-bundles.js` carry another session's uncommitted changes.
- Task 5 (and so Task 8) and Task 7 may be blocked. Each task checks first and tells the maker to report instead of editing. Tasks 1-4 and 6 do not depend on those files.

**Related, not changed**
- `scripts/test-synth-studio-recording.mjs` is not wired into any npm script. It runs `stop()` from `synth-studio.js` inside `with (state)`, and its state already lacks `tracker`. After this plan it also lacks `sid`. If anyone revives that test, add `tracker: null, sid: null` to its state.
- GitNexus symbol names `main`, `render` and `create` are ambiguous across the repo. The impact steps name the file to pick and give a text-search fallback.
