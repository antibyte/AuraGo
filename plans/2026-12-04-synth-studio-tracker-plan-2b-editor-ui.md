# Synth Studio Tracker — Plan 2b: Editor UI and Synth Studio wiring

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the seventh Synth Studio mode tab "Tracker" (Alt+7). It has a ProTracker MOD editor with transport, pattern grid, the full ProTracker keyboard, MIDI note entry and jamming, an order list with song settings, a sample list with an inspector, and an effect reference. It also has file open/save/upload/download/drag-drop, draft autosave with a restore prompt, and WAV export. The tab is wired into Synth Studio's modes, shortcuts, transport hiding and mutual-exclusion hooks.

**Architecture:**
- `synth-studio-tracker.js` is the panel (plan 0 contract g). It owns the AudioContext (created inside the activating click), one LiveEngine per view owner (`editor`, `player`), the document (`Editor` from the model), the selection store, the drawer, the toolbar, drafts and keyboard routing. It hands a ViewContext to the view modules.
- `synth-studio-tracker-editor.js` is the editor view: transport strip, grid, keyboard, MIDI, jam and WAV export. It uses `synth-studio-tracker-lists.js` (order list, song settings, sample list and inspector, effect reference drawer tab) and the pure, Node-tested `synth-studio-tracker-keys.js` (key map, cursor stops, cell and block edits).
- All four files plus plan 2a's `synth-studio-tracker-files.js` go into `synth-studio-tracker.bundle.js`. The ABI, model and host stay separate scripts.

**Tech Stack:** Plain browser JavaScript (IIFE/UMD, no build step beyond concatenation), CSS custom properties of the graphite Synth Studio skin, Web MIDI through `synth-studio-midi.js`, Node ≥ 22 `node:assert`, Go + rod browser test, PowerShell 7.

---

**Shared contracts:** This plan implements plan 0 contract g (Panel, ViewContext, view module `SynthStudioTrackerEditor`, `synth-studio.js` wiring) and the plan-2 parts of contract h (DOM, CSS, i18n, browser test). It consumes contracts b (`SynthStudioTrackerAbi.LOAD`, `.CTL`), e (`SynthStudioTrackerModel`), f (`SynthStudioTrackerHost`) and the Files part of g (`SynthStudioTrackerFiles`) exactly as plan 2a implements them.

**Impact analysis:** Task 7 edits `render` (synth-studio.js, including the nested `ensureRb338`, `play`, `stop`) and `create` (synth-studio-workspace.js). Task 9 edits `TestDesktopSynthStudioBrowser`. Each gets an explicit `impact` step. The other edits touch data literals (module-loader asset list, bundle list, registration test arrays), CSS and JSON.

**Shell:** PowerShell 7. Run every command from the worktree root. Start each command with `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker;` when your shell does not keep the directory. Temporary scripts go to `C:\disposable\tracker\` (create it with `New-Item -ItemType Directory -Force C:\disposable\tracker`), never into the repository.

## File structure

| Path | Action | Responsibility |
|---|---|---|
| `ui/js/desktop/apps/synth-studio-tracker-keys.js` | Create | Pure ProTracker key map, cursor stops, cell/block edits (UMD, global `SynthStudioTrackerKeys`) |
| `ui/js/desktop/apps/synth-studio-tracker-lists.js` | Create | Order list, song settings, sample list + inspector, effect reference tab (global `SynthStudioTrackerLists`) |
| `ui/js/desktop/apps/synth-studio-tracker-editor.js` | Create | Editor view (global `SynthStudioTrackerEditor`) |
| `ui/js/desktop/apps/synth-studio-tracker.js` | Create | Panel (global `SynthStudioTracker`) |
| `ui/css/desktop-app-synth-studio-tracker.css` | Create | Tracker stylesheet, section `plan 2b: editor` |
| `ui/js/desktop/bundles/synth-studio-tracker.bundle.js` | Create (generated) | `npm run build:ui` output |
| `scripts/build-ui-bundles.js` | Modify after line 150 | Bundle definition |
| `ui/js/desktop/core/module-loader.js` | Modify lines 401-402 | Tracker CSS and scripts |
| `scripts/test-synth-studio-registration.mjs` | Modify lines 29 and 45 | Asset assertions |
| `ui/js/desktop/apps/synth-studio-workspace.js` | Modify lines 3, 4, 122, 194, 320, 322 | Mode, section, `onTracker`, `isTracker` |
| `ui/js/desktop/apps/synth-studio.js` | Modify lines 54, 56, 190, 196, 205, 211, 824, 842, 1321, 1336, 1349, 1373, 1377 | Wiring per contract g |
| `ui/css/desktop-app-synth-studio-modern.css` | Modify after line 402 | Transport hiding for `data-mode=tracker` |
| `ui/lang/desktop/<16 langs>.json` | Modify | 131 keys, Alt+1–7 |
| `scripts/test-synth-studio-tracker.mjs` | Modify | `p2bKeys` section |
| `ui/desktop_synth_studio_browser_test.go` | Modify lines 22, 23, 51, after 590 | Tracker section |

### Task 1: Keyboard and block logic module

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-keys.js`
- Modify: `scripts/test-synth-studio-tracker.mjs` (new section above `async function main() {`, registration above the final `console.log`)

- [ ] **Step 1: Write the failing test**

In `scripts/test-synth-studio-tracker.mjs`, insert directly above the line `async function main() {`:

```js
// ---- plan 2b: ProTracker keyboard and block logic ----
function p2bKeys() {
  const M = loadUmd('ui/js/desktop/apps/synth-studio-tracker-model.js');
  globalThis.SynthStudioTrackerModel = M;
  const K = loadUmd('ui/js/desktop/apps/synth-studio-tracker-keys.js');
  assert.equal(K.noteForCode('KeyZ', 2), 13);
  assert.equal(K.noteForCode('KeyQ', 1), 13);
  assert.equal(K.noteForCode('KeyU', 2), 24);
  assert.equal(K.noteForCode('KeyI', 1), 25);
  assert.equal(K.noteForCode('KeyP', 1), 29);
  assert.equal(K.noteForCode('KeyI', 2), 0, 'octave 2 plus the I row is past B-3');
  assert.equal(K.noteForCode('KeyA', 2), 0);
  assert.equal(K.hexForKey('Digit7', '/'), 7);
  assert.equal(K.hexForKey('KeyQ', 'a'), 10, 'hex letters follow the keyboard layout');
  assert.equal(K.hexForKey('KeyG', 'g'), -1);
  assert.equal(K.midiToNote(60), 13);
  assert.equal(K.midiToNote(47), 0);
  assert.equal(K.EFFECTS.length, 32);
  const base = M.encodeCell({ note: 0, sample: 0, effect: 0xC, param: 0x20 }) >>> 0;
  const noted = K.writeNote(base, 13, 1);
  assert.deepEqual(K.cellText(noted), { note: 'C-2', sample: '01', effect: 'C', param: '20' });
  assert.equal(M.decodeCell(K.writeHex(noted, 'sample', 0, 1)).sample, 0x11);
  assert.equal(K.writeHex(noted, 'sample', 0, 2), -1, 'sample numbers stop at 1F');
  assert.equal(M.decodeCell(K.writeHex(noted, 'param', 1, 0xF)).param, 0x2F);
  assert.deepEqual(K.cellText(K.clearField(noted, 'note')), { note: '---', sample: '..', effect: 'C', param: '20' });
  assert.equal(M.decodeCell(K.transposeWord(noted, 12)).note, 25);
  assert.equal(K.transposeWord(noted, 24), noted, 'out-of-range transposition keeps the cell');
  assert.deepEqual(K.stepCursor('param', 1, 0, 1, 4), { field: 'note', digit: 0, channel: 1 });
  assert.deepEqual(K.stepCursor('note', 0, 0, -1, 4), { field: 'note', digit: 0, channel: 0 });
  assert.deepEqual(K.keyAction('KeyZ', 'z', {}, { field: 'note' }), { type: 'note', key: 'KeyZ' });
  assert.deepEqual(K.keyAction('Digit5', '5', {}, { field: 'param' }), { type: 'hex', value: 5 });
  assert.equal(K.keyAction('KeyZ', 'z', {}, { field: 'effect' }), null);
  assert.deepEqual(K.keyAction('KeyZ', 'z', { ctrl: true, shift: true }, {}), { type: 'redo' });
  assert.deepEqual(K.keyAction('ArrowDown', 'ArrowDown', { ctrl: true, shift: true }, {}), { type: 'transpose', semis: -12 });
  assert.deepEqual(K.keyAction('Escape', 'Escape', {}, {}), { type: 'edit' });
  assert.deepEqual(K.keyAction('Space', ' ', { shift: true }, {}), { type: 'playPattern' });
  assert.deepEqual(K.keyAction('Backspace', 'Backspace', {}, {}), { type: 'deleteRow', all: false });
  assert.equal(K.keyAction('KeyZ', 'z', { alt: true }, { field: 'note' }), null);
  const words = new Uint32Array(64 * 4), w2 = M.encodeCell({ note: 30, sample: 2, effect: 0, param: 0 }) >>> 0;
  words[0] = noted; words[5] = w2;
  const clip = K.copyBlock(words, 4, { row0: 1, ch0: 1, row1: 0, ch1: 0 });
  assert.deepEqual([clip.rows, clip.cols, Array.from(clip.words)], [2, 2, [noted, 0, 0, w2]]);
  assert.deepEqual(K.pasteCells(clip, 3, 63, 3, 4), [{ pattern: 3, row: 63, channel: 3, word: noted }]);
  assert.equal(K.clearCells(3, { row0: 0, row1: 1, ch0: 0, ch1: 0 }, 4).length, 2);
  const up = K.transposeCells(words, 4, 0, { row0: 0, row1: 1, ch0: 0, ch1: 1 }, 12);
  assert.deepEqual(up.map(c => [c.row, c.channel, M.decodeCell(c.word).note]), [[0, 0, 25]]);
  console.log('p2b keys: ok');
}

```

Then insert directly above the line `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p2bKeys();
```

- [ ] **Step 2: Run the test and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: the run fails with `Error: ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-keys.js'`.

- [ ] **Step 3: Write the module**

Create `ui/js/desktop/apps/synth-studio-tracker-keys.js`:

```js
// Synth Studio Tracker: ProTracker key map, cursor stops, cell and block edits.
// Pure functions only; the panel and the editor own the DOM. UMD, Node-testable.
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.SynthStudioTrackerKeys = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  // The model is read lazily: bundles load in order and the Node loader has no require().
  const M = () => root.SynthStudioTrackerModel;
  const ROWS = 64;
  const OCTAVES = { min: 1, max: 2 };
  const KEY_NOTES = {
      KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11,
      KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23,
      KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28
  };
  const FIELDS = ['note', 'sample', 'effect', 'param'];
  const STOPS = [['note', 0], ['sample', 0], ['sample', 1], ['effect', 0], ['param', 0], ['param', 1]];
  const EFFECTS = [['0xy', '0'], ['1xx', '1'], ['2xx', '2'], ['3xx', '3'], ['4xy', '4'], ['5xy', '5'], ['6xy', '6'], ['7xy', '7'],
      ['8xx', '8'], ['9xx', '9'], ['Axy', 'a'], ['Bxx', 'b'], ['Cxx', 'c'], ['Dxy', 'd'], ['Exy', 'e'], ['Fxx', 'f']];
  for (let i = 0; i < 16; i++) EFFECTS.push(['E' + i.toString(16).toUpperCase() + 'x', 'e' + i.toString(16)]);
  const hex = (n, width) => (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  function noteForCode(code, octave) {
      if (!has(KEY_NOTES, code)) return 0;
      const n = (clamp(octave | 0, OCTAVES.min, OCTAVES.max) - 1) * 12 + KEY_NOTES[code] + 1;
      return n >= 1 && n <= 36 ? n : 0;
  }
  function hexForKey(code, key) {
      const m = /^(?:Digit|Numpad)([0-9])$/.exec(String(code || ''));
      if (m) return Number(m[1]);
      const k = String(key || '');
      return /^[a-f]$/i.test(k) ? parseInt(k, 16) : -1;
  }
  function midiToNote(pitch) { const n = (pitch | 0) - 47; return n >= 1 && n <= 36 ? n : 0; }
  function cell(word) { return M().decodeCell(word >>> 0); }
  function encode(c) { return M().encodeCell({ note: c.note, period: c.period, sample: c.sample, effect: c.effect, param: c.param }) >>> 0; }
  function cellText(word) {
      const c = cell(word), fx = c.effect !== 0 || c.param !== 0;
      return { note: M().noteName(c.note), sample: c.sample ? hex(c.sample, 2) : '..', effect: fx ? hex(c.effect, 1) : '.', param: fx ? hex(c.param, 2) : '..' };
  }
  function writeNote(word, note, sample) {
      const c = cell(word);
      c.note = note; c.period = 0;
      if (note > 0) c.sample = clamp(sample | 0, 0, 31);
      return encode(c);
  }
  function writeHex(word, field, digit, value) {
      const c = cell(word), v = value & 15;
      if (field === 'sample') {
          const s = digit === 0 ? (v << 4) | (c.sample & 15) : (c.sample & 0xF0) | v;
          if (s > 31) return -1;
          c.sample = s;
      } else if (field === 'effect') c.effect = v;
      else if (field === 'param') c.param = digit === 0 ? (v << 4) | (c.param & 15) : (c.param & 0xF0) | v;
      else return -1;
      return encode(c);
  }
  function clearField(word, field) {
      const c = cell(word);
      if (field === 'note') { c.note = 0; c.period = 0; c.sample = 0; }
      else if (field === 'sample') c.sample = 0;
      else { c.effect = 0; c.param = 0; }
      return encode(c);
  }
  function transposeWord(word, semis) {
      const c = cell(word);
      if (c.note < 1) return word >>> 0;
      const n = c.note + semis;
      if (n < 1 || n > 36) return word >>> 0;
      c.note = n; c.period = 0;
      return encode(c);
  }
  function stepCursor(field, digit, channel, dir, channels) {
      let i = STOPS.findIndex(s => s[0] === field && s[1] === (digit | 0));
      if (i < 0) i = 0;
      let ch = channel | 0;
      i += dir < 0 ? -1 : 1;
      if (i < 0) { if (ch > 0) { ch--; i = STOPS.length - 1; } else i = 0; }
      else if (i >= STOPS.length) { if (ch < channels - 1) { ch++; i = 0; } else i = STOPS.length - 1; }
      return { field: STOPS[i][0], digit: STOPS[i][1], channel: ch };
  }
  function normBlock(b, channels) {
      if (!b) return null;
      return {
          row0: clamp(Math.min(b.row0, b.row1) | 0, 0, ROWS - 1), row1: clamp(Math.max(b.row0, b.row1) | 0, 0, ROWS - 1),
          ch0: clamp(Math.min(b.ch0, b.ch1) | 0, 0, channels - 1), ch1: clamp(Math.max(b.ch0, b.ch1) | 0, 0, channels - 1)
      };
  }
  function copyBlock(words, channels, block) {
      const b = normBlock(block, channels), rows = b.row1 - b.row0 + 1, cols = b.ch1 - b.ch0 + 1, out = new Uint32Array(rows * cols);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out[r * cols + c] = words[(b.row0 + r) * channels + b.ch0 + c];
      return { rows, cols, words: out };
  }
  function pasteCells(clip, pattern, row, channel, channels) {
      const cells = [];
      for (let r = 0; r < clip.rows && row + r < ROWS; r++) {
          for (let c = 0; c < clip.cols && channel + c < channels; c++) cells.push({ pattern, row: row + r, channel: channel + c, word: clip.words[r * clip.cols + c] >>> 0 });
      }
      return cells;
  }
  function clearCells(pattern, block, channels) {
      const b = normBlock(block, channels), cells = [];
      for (let r = b.row0; r <= b.row1; r++) for (let c = b.ch0; c <= b.ch1; c++) cells.push({ pattern, row: r, channel: c, word: 0 });
      return cells;
  }
  function transposeCells(words, channels, pattern, block, semis) {
      const b = normBlock(block, channels), cells = [];
      for (let r = b.row0; r <= b.row1; r++) {
          for (let c = b.ch0; c <= b.ch1; c++) {
              const old = words[r * channels + c] >>> 0, word = transposeWord(old, semis);
              if (word !== old) cells.push({ pattern, row: r, channel: c, word });
          }
      }
      return cells;
  }
  // Maps one keydown to an editor action (spec 5.3). The editor decides focus and edit-mode rules.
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
          case 'End': return { type: 'row', row: ROWS - 1, select: shift };
          case 'ArrowLeft': return { type: 'cursor', dir: -1, select: shift };
          case 'ArrowRight': return { type: 'cursor', dir: 1, select: shift };
          case 'Tab': return { type: 'channel', dir: shift ? -1 : 1 };
          case 'Delete': return { type: 'clear' };
          case 'Insert': return { type: 'insertRow', all: shift };
          case 'Backspace': return { type: 'deleteRow', all: shift };
          case 'NumpadAdd': return { type: 'octave', dir: 1 };
          case 'NumpadSubtract': return { type: 'octave', dir: -1 };
          default: break;
      }
      if (shift) return null;
      if (!s.field || s.field === 'note') return has(KEY_NOTES, code) ? { type: 'note', key: code } : null;
      const v = hexForKey(code, key);
      return v >= 0 ? { type: 'hex', value: v } : null;
  }

  return {
      ROWS, OCTAVES, KEY_NOTES, FIELDS, STOPS, EFFECTS, hex, noteForCode, hexForKey, midiToNote, cellText, writeNote, writeHex,
      clearField, transposeWord, stepCursor, normBlock, copyBlock, pasteCells, clearCells, transposeCells, keyAction
  };
});
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: output contains `p2b keys: ok` and ends with `synth-studio-tracker: all checks passed`.

- [ ] **Step 5: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-keys.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false. If either is true, run it again.

- [ ] **Step 6: Commit**

Run: `git commit -m "feat(tracker): add the ProTracker keyboard and block logic module" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 2: Order list, sample list and effect reference

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-lists.js`

These lists are DOM code. The browser test in Task 9 covers them, so this task has no unit test.

- [ ] **Step 1: Write the module**

Create `ui/js/desktop/apps/synth-studio-tracker-lists.js`:

```js
// Synth Studio Tracker: order list, song settings, sample list, sample inspector and the effect reference tab.
(function () {
  'use strict';
  const pad = (n, w) => String(n).padStart(w, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function create(v, hosts) {
      const K = window.SynthStudioTrackerKeys;
      const tr = v.tr, esc = v.esc, fmt = v.fmt;
      const ac = new AbortController(), sig = ac.signal;
      v.signal.addEventListener('abort', () => ac.abort(), { once: true });
      const field = (key, control) => '<label class="ss-tk-field"><span class="ss-tk-sil">' + esc(tr(key)) + '</span>' + control + '</label>';
      const tool = (op, key, text) => '<button type="button" class="ss-tk-mini" data-tk-order-op="' + op + '" title="' + esc(tr(key)) + '" aria-label="' + esc(tr(key)) + '">' + esc(text) + '</button>';
      hosts.orders.innerHTML = '<div class="ss-tk-plate ss-tk-orders">' +
          '<h3 class="ss-tk-title">' + esc(tr('tk_orders')) + '</h3>' +
          '<div class="ss-tk-song">' +
              field('tk_song_name', '<input type="text" data-tk-song="name" maxlength="20" spellcheck="false" autocomplete="off">') +
              field('tk_channels', '<select data-tk-song="channels"><option value="4">4</option><option value="6">6</option><option value="8">8</option></select>') +
              field('tk_length', '<input type="number" data-tk-song="length" min="1" max="128" step="1">') +
              field('tk_restart', '<input type="number" data-tk-song="restart" min="0" max="255" step="1">') +
          '</div>' +
          '<div class="ss-tk-order-tools">' + tool('insert', 'tk_order_insert', tr('tk_order_insert')) + tool('delete', 'tk_order_delete', tr('tk_order_delete')) +
              tool('duplicate', 'tk_order_duplicate', tr('tk_order_duplicate')) + tool('down', 'tk_order_pattern_down', '-') + tool('up', 'tk_order_pattern_up', '+') + '</div>' +
          '<ol class="ss-tk-list" data-tk-orderlist aria-label="' + esc(tr('tk_orders')) + '"></ol></div>';
      hosts.samples.innerHTML = '<div class="ss-tk-plate ss-tk-samples">' +
          '<h3 class="ss-tk-title">' + esc(tr('tk_samples')) + '</h3>' +
          '<ol class="ss-tk-list" data-tk-samplelist aria-label="' + esc(tr('tk_samples')) + '"></ol>' +
          '<div class="ss-tk-inspector">' +
              field('tk_sample_name', '<input type="text" data-tk-prop="name" maxlength="22" spellcheck="false" autocomplete="off">') +
              field('tk_volume', '<input type="number" data-tk-prop="volume" min="0" max="64" step="1">') +
              field('tk_finetune', '<input type="number" data-tk-prop="finetune" min="-8" max="7" step="1">') +
              field('tk_loop_start', '<input type="number" data-tk-prop="loopStart" min="0" step="2">') +
              field('tk_loop_length', '<input type="number" data-tk-prop="loopLength" min="0" step="2">') +
              '<div class="ss-tk-field"><span class="ss-tk-sil">' + esc(tr('tk_sample_length')) + '</span><output data-tk-sample-length>0</output></div>' +
          '</div></div>';
      const orderList = hosts.orders.querySelector('[data-tk-orderlist]'), sampleList = hosts.samples.querySelector('[data-tk-samplelist]');
      let orderSig = '', sampleSig = '';
      const setVal = (el, value, force) => { if (el && (force || document.activeElement !== el)) el.value = String(value); };
      const current = (b, on) => { b.classList.toggle('is-current', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); };

      function render(force) {
          const song = v.editor().song, s = v.selection.get(), ro = v.readonly();
          setVal(hosts.orders.querySelector('[data-tk-song="name"]'), song.name, force);
          setVal(hosts.orders.querySelector('[data-tk-song="channels"]'), song.channels, force);
          setVal(hosts.orders.querySelector('[data-tk-song="length"]'), song.length, force);
          setVal(hosts.orders.querySelector('[data-tk-song="restart"]'), song.restart, force);
          hosts.orders.querySelectorAll('[data-tk-song], [data-tk-order-op]').forEach(el => { el.disabled = ro; });
          const os = song.length + ':' + Array.from(song.orders.subarray(0, song.length)).join(',');
          if (force || os !== orderSig) {
              orderSig = os;
              let html = '';
              for (let i = 0; i < song.length; i++) html += '<li><button type="button" class="ss-tk-item" data-tk-order="' + i + '"><span class="ss-tk-num">' + pad(i, 3) + '</span><span>' + pad(song.orders[i], 2) + '</span></button></li>';
              orderList.innerHTML = html;
          }
          const ss = song.samples.map(x => x.name + '|' + x.pcm.length).join('/') + (song.st15 ? '/st15' : '');
          if (force || ss !== sampleSig) {
              sampleSig = ss;
              let html = '';
              for (let n = 1; n <= 31; n++) {
                  const sm = song.samples[n - 1], off = song.st15 && n > 15;
                  html += '<li><button type="button" class="ss-tk-item' + (sm.pcm.length ? '' : ' is-empty') + '" data-tk-sample="' + n + '"' + (off ? ' disabled' : '') + '>' +
                      '<span class="ss-tk-num">' + K.hex(n, 2) + '</span><span class="ss-tk-sname">' + esc(sm.name || '') + '</span></button></li>';
              }
              sampleList.innerHTML = html;
          }
          mark(s);
          inspector(s, force);
      }
      function mark(s) {
          orderList.querySelectorAll('[data-tk-order]').forEach(b => current(b, +b.dataset.tkOrder === s.order));
          sampleList.querySelectorAll('[data-tk-sample]').forEach(b => current(b, +b.dataset.tkSample === s.sample));
      }
      function inspector(s, force) {
          const sm = v.editor().song.samples[s.sample - 1];
          if (!sm) return;
          for (const k of ['name', 'volume', 'finetune', 'loopStart', 'loopLength']) setVal(hosts.samples.querySelector('[data-tk-prop="' + k + '"]'), sm[k], force);
          hosts.samples.querySelector('[data-tk-sample-length]').textContent = fmt('tk_bytes', { n: sm.pcm.length });
          const ro = v.readonly();
          hosts.samples.querySelectorAll('[data-tk-prop]').forEach(el => { el.disabled = ro; });
      }
      function orderOp(kind) {
          const song = v.editor().song, s = v.selection.get(), at = s.order, src = song.orders[at];
          const orders = new Uint8Array(song.orders), restart = song.restart;
          if (kind === 'insert' || kind === 'duplicate') {
              if (song.length >= 128) { v.notice(tr('tk_err_orders_full')); return; }
              const pat = kind === 'duplicate' ? song.patterns.length : src;
              orders.copyWithin(at + 2, at + 1, 127);
              orders[at + 1] = pat;
              const op = { type: 'orders', orders, length: song.length + 1, restart };
              const ok = v.apply(kind === 'duplicate' ? { type: 'batch', ops: [{ type: 'clonePattern', pattern: src }, op] } : op);
              if (ok) v.selection.set({ order: at + 1, pattern: pat, row: 0, block: null });
              return;
          }
          if (kind === 'delete') {
              if (song.length <= 1) return;
              const length = song.length - 1;
              orders.copyWithin(at, at + 1, 128);
              orders[127] = 0;
              if (v.apply({ type: 'orders', orders, length, restart })) { const o = Math.min(at, length - 1); v.selection.set({ order: o, pattern: orders[o], row: 0, block: null }); }
              return;
          }
          const next = src + (kind === 'up' ? 1 : -1);
          if (next < 0) return;
          orders[at] = next;
          const op = { type: 'orders', orders, length: song.length, restart };
          const ok = next >= song.patterns.length ? v.apply({ type: 'batch', ops: [{ type: 'addPattern' }, op] }) : v.apply(op);
          if (ok) v.selection.set({ pattern: next, row: 0, block: null });
      }

      hosts.orders.addEventListener('click', e => {
          const item = e.target.closest('[data-tk-order]');
          if (item) { const i = +item.dataset.tkOrder; v.selection.set({ order: i, pattern: v.editor().song.orders[i], row: 0, block: null }); return; }
          const op = e.target.closest('[data-tk-order-op]');
          if (op && !op.disabled) orderOp(op.dataset.tkOrderOp);
      }, { signal: sig });
      hosts.orders.addEventListener('change', e => {
          const t = e.target.closest('[data-tk-song]');
          if (!t) return;
          const song = v.editor().song, k = t.dataset.tkSong;
          let ok = false;
          if (k === 'name') ok = v.apply({ type: 'name', name: String(t.value).slice(0, 20) });
          else if (k === 'channels') ok = v.apply({ type: 'channels', channels: Number(t.value) | 0 });
          else {
              const n = Math.round(Number(t.value));
              if (Number.isFinite(n)) {
                  ok = v.apply({ type: 'orders', orders: new Uint8Array(song.orders), length: k === 'length' ? clamp(n, 1, 128) : song.length, restart: k === 'restart' ? clamp(n, 0, 255) : song.restart });
              }
          }
          if (!ok) render(true);
      }, { signal: sig });
      hosts.samples.addEventListener('click', e => {
          const b = e.target.closest('[data-tk-sample]');
          if (b && !b.disabled) v.selection.set({ sample: +b.dataset.tkSample });
      }, { signal: sig });
      hosts.samples.addEventListener('change', e => {
          const t = e.target.closest('[data-tk-prop]');
          if (!t) return;
          const s = v.selection.get(), sm = v.editor().song.samples[s.sample - 1], k = t.dataset.tkProp, len = sm.pcm.length;
          const op = { type: 'sampleProps', slot: s.sample };
          if (k === 'name') op.name = String(t.value).slice(0, 22);
          else {
              const n = Math.round(Number(t.value));
              if (!Number.isFinite(n)) { inspector(s, true); return; }
              if (k === 'volume') op.volume = clamp(n, 0, 64);
              else if (k === 'finetune') op.finetune = clamp(n, -8, 7);
              else if (k === 'loopStart') {
                  op.loopStart = clamp(n - (n & 1), 0, Math.max(0, len - 2));
                  const room = Math.max(0, len - op.loopStart);
                  if (sm.loopLength > room) op.loopLength = room - (room & 1);
              } else op.loopLength = clamp(n - (n & 1), 0, Math.max(0, len - sm.loopStart));
          }
          if (!v.apply(op)) inspector(s, true);
      }, { signal: sig });
      v.selection.on((s, keys) => {
          if (keys.indexOf('order') >= 0 || keys.indexOf('sample') >= 0) mark(s);
          if (keys.indexOf('sample') >= 0) inspector(s, true);
      });
      v.drawer.addTab({
          id: 'fx-reference', label: tr('tk_fx_reference'), order: 30,
          render(container) {
              container.innerHTML = '<dl class="ss-tk-fxref">' + K.EFFECTS.map(fx => '<dt>' + esc(fx[0]) + '</dt><dd>' + esc(tr('tk_fx_' + fx[1])) + '</dd>').join('') + '</dl>';
          }
      });
      render(true);
      return {
          render,
          dispose() { ac.abort(); hosts.orders.innerHTML = ''; hosts.samples.innerHTML = ''; }
      };
  }

  window.SynthStudioTrackerLists = { create };
})();
```

- [ ] **Step 2: Syntax check**

Run: `node --check ui/js/desktop/apps/synth-studio-tracker-lists.js; $LASTEXITCODE`
Expected: `0` and no other output.

- [ ] **Step 3: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-lists.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 4: Commit**

Run: `git commit -m "feat(tracker): add order list, sample list and effect reference" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 3: Pattern editor view

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-editor.js`

- [ ] **Step 1: Write the module**

Create `ui/js/desktop/apps/synth-studio-tracker-editor.js`:

```js
// Synth Studio Tracker: the ProTracker editor view (transport, pattern grid, keyboard, MIDI, jam, WAV export).
(function () {
  'use strict';
  const PREF_KEY = 'aurago:synth-studio:tracker-editor:1';
  const FIELDS = ['note', 'sample', 'effect', 'param'];
  const pad2 = n => String(n).padStart(2, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (_) { return {}; } }

  function create(v, container) {
      const M = window.SynthStudioTrackerModel, K = window.SynthStudioTrackerKeys, Abi = window.SynthStudioTrackerAbi;
      const tr = v.tr, esc = v.esc, fmt = v.fmt;
      const prefs = Object.assign({ octave: 2, step: 1, follow: true, amiga: 2, separation: 100, volume: 80 }, readPrefs());
      prefs.octave = clamp(prefs.octave | 0, K.OCTAVES.min, K.OCTAVES.max);
      const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) { /* private mode */ } };
      const ac = new AbortController(), sig = ac.signal;
      v.signal.addEventListener('abort', () => ac.abort(), { once: true });
      let edit = false, midi = null, midiOn = false, lastSnap = null, clip = null, exporting = false, drag = null, solo = -1;
      let shownPattern = -1, shownChannels = 0, shown = null, playRow = -1, cursorEl = null, cursorRow = null;
      let rowEls = [], cellEls = [], vuEls = [], blockEls = [];
      const held = new Set(), mutes = new Set();

      const key = (action, label, cls) => '<button type="button" class="ss-tk-key' + (cls ? ' ' + cls : '') + '" data-tk-action="' + action + '">' + esc(tr(label)) + '</button>';
      const toggle = (action, label, on) => '<button type="button" class="ss-tk-key ss-tk-toggle" data-tk-action="' + action + '" aria-pressed="' + on + '"><span class="ss-tk-led" aria-hidden="true"></span>' + esc(tr(label)) + '</button>';
      const num = (name, label, min, max) => '<label class="ss-tk-field"><span class="ss-tk-sil">' + esc(tr(label)) + '</span><input type="number" data-tk-num="' + name + '" min="' + min + '" max="' + max + '" step="1" inputmode="numeric"></label>';
      const knob = (name, label, max, def) => '<label class="ss-tk-field ss-tk-knob"><span class="ss-tk-sil">' + esc(tr(label)) + '</span><input type="range" data-ss-kind="knob" data-tk-knob="' + name + '" min="0" max="' + max + '" step="1" value="' + prefs[name] + '" data-ss-default="' + def + '"></label>';
      container.innerHTML = '<div class="ss-tk-editor">' +
          '<div class="ss-tk-transport" role="toolbar" aria-label="' + esc(tr('tk_transport')) + '">' +
              '<div class="ss-tk-group">' + key('play-song', 'tk_play_song', 'is-primary') + key('play-pattern', 'tk_play_pattern') + key('stop', 'tk_stop') +
                  '<button type="button" class="ss-tk-key ss-tk-rec" data-tk-action="record" aria-pressed="false" title="' + esc(tr('tk_record_hint')) + '"><span class="ss-tk-led" aria-hidden="true"></span>' + esc(tr('tk_edit_mode')) + '</button></div>' +
              '<div class="ss-tk-lcd"><span>' + esc(tr('tk_pos')) + ' <b data-tk-out="pos">00</b></span><span>' + esc(tr('tk_pat')) + ' <b data-tk-out="pat">00</b></span><span>' + esc(tr('tk_row')) + ' <b data-tk-out="row">00</b></span></div>' +
              '<div class="ss-tk-group">' + num('speed', 'tk_speed', 1, 31) + num('bpm', 'tk_bpm', 32, 255) + num('step', 'tk_edit_step', 0, 16) + '</div>' +
              '<div class="ss-tk-group"><span class="ss-tk-sil">' + esc(tr('tk_octave')) + '</span>' +
                  '<button type="button" class="ss-tk-key" data-tk-action="octave-down" aria-label="' + esc(tr('tk_octave_down')) + '">-</button>' +
                  '<output class="ss-tk-out" data-tk-out="octave">' + prefs.octave + '</output>' +
                  '<button type="button" class="ss-tk-key" data-tk-action="octave-up" aria-label="' + esc(tr('tk_octave_up')) + '">+</button></div>' +
              '<label class="ss-tk-field"><span class="ss-tk-sil">' + esc(tr('tk_amiga')) + '</span><select data-tk-ctl="amiga">' +
                  [[2, 'A500'], [3, 'A1200'], [0, tr('tk_filter_off')]].map(o => '<option value="' + o[0] + '"' + (o[0] === prefs.amiga ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>' +
              knob('separation', 'tk_stereo', 200, 100) + knob('volume', 'tk_volume_master', 100, 80) +
              '<div class="ss-tk-group">' + toggle('follow', 'tk_follow', !!prefs.follow) + toggle('midi', 'tk_midi', false) + key('undo', 'tk_undo') + key('redo', 'tk_redo') + '</div>' +
          '</div>' +
          '<div class="ss-tk-body">' +
              '<aside class="ss-tk-side" data-tk-orders-host></aside>' +
              '<section class="ss-tk-gridwrap" data-tk-gridwrap><div class="ss-tk-gridhead" data-tk-gridhead></div>' +
                  '<div class="ss-tk-grid" data-tk-grid tabindex="0" role="grid" aria-label="' + esc(tr('tk_pattern')) + '"></div></section>' +
              '<aside class="ss-tk-side" data-tk-samples-host></aside>' +
          '</div></div>';
      const $ = s => container.querySelector(s);
      const root = $('.ss-tk-editor'), grid = $('[data-tk-grid]'), head = $('[data-tk-gridhead]'), wrap = $('[data-tk-gridwrap]');
      const outs = {};
      container.querySelectorAll('[data-tk-out]').forEach(el => { outs[el.dataset.tkOut] = el; });
      const out = (name, text) => { const el = outs[name]; if (el && el.textContent !== text) el.textContent = text; };
      const btn = action => container.querySelector('[data-tk-action="' + action + '"]');
      const song = () => v.editor().song;
      const sel = () => v.selection.get();
      const editLive = () => (v.root.hasAttribute('data-tk-ready') && v.view() === 'editor' ? v.live('editor') : null);
      const lists = window.SynthStudioTrackerLists.create(v, { orders: $('[data-tk-orders-host]'), samples: $('[data-tk-samples-host]') });

      // ---- grid ----
      function build(channels) {
          let html = '';
          for (let r = 0; r < K.ROWS; r++) {
              html += '<div class="ss-tk-row' + (r % 16 === 0 ? ' is-bar' : r % 4 === 0 ? ' is-beat' : '') + '" data-row="' + r + '" role="row"><span class="ss-tk-rownum" role="rowheader">' + pad2(r) + '</span>';
              for (let c = 0; c < channels; c++) {
                  html += '<span class="ss-tk-cell" role="gridcell">';
                  for (const f of FIELDS) html += '<span class="ss-tk-f ss-tk-f-' + f + '" data-tk-cell data-row="' + r + '" data-ch="' + c + '" data-field="' + f + '"></span>';
                  html += '</span>';
              }
              html += '</div>';
          }
          grid.innerHTML = html;
          let hh = '<span class="ss-tk-rownum"></span>';
          for (let c = 0; c < channels; c++) {
              hh += '<span class="ss-tk-chead" data-tk-chead="' + c + '"><span class="ss-tk-chnum">' + (c + 1) + '</span>' +
                  '<button type="button" class="ss-tk-mini" data-tk-mute="' + c + '" aria-pressed="false" aria-label="' + esc(fmt('tk_mute_ch', { n: c + 1 })) + '">M</button>' +
                  '<button type="button" class="ss-tk-mini" data-tk-solo="' + c + '" aria-pressed="false" aria-label="' + esc(fmt('tk_solo_ch', { n: c + 1 })) + '">S</button>' +
                  '<span class="ss-tk-vu" data-tk-vu="' + c + '"><i></i></span></span>';
          }
          head.innerHTML = hh;
          wrap.style.setProperty('--ss-tk-ch', String(channels));
          rowEls = Array.from(grid.children);
          cellEls = Array.from(grid.querySelectorAll('[data-tk-cell]'));
          vuEls = Array.from(head.querySelectorAll('[data-tk-vu]'));
          shownChannels = channels; shown = null; playRow = -1; cursorEl = null; cursorRow = null; blockEls = [];
          for (const c of [...mutes]) if (c >= channels) mutes.delete(c);
          if (solo >= channels) solo = -1;
          applyMutes();
      }
      function paintField(el, text, dim) { if (!el) return; if (el.textContent !== text) el.textContent = text; el.classList.toggle('is-dim', dim); }
      function paintGrid() {
          const s = song(), at = sel();
          if (s.channels !== shownChannels) build(s.channels);
          if (at.pattern !== shownPattern) { shownPattern = at.pattern; shown = null; if (rowEls[playRow]) rowEls[playRow].classList.remove('is-play'); playRow = -1; }
          const words = s.patterns[shownPattern];
          if (!words) return;
          for (let i = 0; i < words.length; i++) {
              if (shown && shown[i] === words[i]) continue;
              const t = K.cellText(words[i]), b = i * 4;
              paintField(cellEls[b], t.note, t.note === '---');
              paintField(cellEls[b + 1], t.sample, t.sample === '..');
              paintField(cellEls[b + 2], t.effect, t.effect === '.');
              paintField(cellEls[b + 3], t.param, t.param === '..');
          }
          shown = Uint32Array.from(words);
          paintCursor(); paintBlock(); paintPlay(lastSnap);
      }
      function paintCursor() {
          const at = sel(), el = cellEls[(at.row * shownChannels + at.channel) * 4 + Math.max(0, FIELDS.indexOf(at.field))] || null;
          if (cursorEl !== el) { if (cursorEl) cursorEl.classList.remove('is-cursor'); cursorEl = el; if (el) el.classList.add('is-cursor'); }
          if (el) el.dataset.digit = String(at.digit | 0);
          const row = rowEls[at.row] || null;
          if (cursorRow !== row) { if (cursorRow) cursorRow.classList.remove('is-cursor-row'); cursorRow = row; if (row) row.classList.add('is-cursor-row'); }
      }
      function paintBlock() {
          blockEls.forEach(el => el.classList.remove('is-sel'));
          blockEls = [];
          const b = K.normBlock(sel().block, shownChannels);
          if (!b) return;
          for (let r = b.row0; r <= b.row1; r++) {
              for (let c = b.ch0; c <= b.ch1; c++) {
                  const el = cellEls[(r * shownChannels + c) * 4];
                  if (el && el.parentElement) { el.parentElement.classList.add('is-sel'); blockEls.push(el.parentElement); }
              }
          }
      }
      function paintPlay(snap) {
          const row = snap && snap.playing && snap.pattern === shownPattern ? snap.row : -1;
          if (row === playRow) return;
          if (rowEls[playRow]) rowEls[playRow].classList.remove('is-play');
          playRow = row;
          if (rowEls[row]) { rowEls[row].classList.add('is-play'); if (prefs.follow) reveal(row, true); }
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
      function paintVu(snap) {
          const vu = snap && snap.vu;
          vuEls.forEach((el, c) => { const lv = vu ? Math.max(vu[c * 2] || 0, vu[c * 2 + 1] || 0) : 0; el.style.setProperty('--ss-tk-vu', Math.min(1, lv).toFixed(3)); });
      }
      function paintLcd() {
          const at = sel(), p = !!(lastSnap && lastSnap.playing);
          out('pos', pad2(p ? lastSnap.order : at.order));
          out('pat', pad2(p ? lastSnap.pattern : at.pattern));
          out('row', pad2(p ? lastSnap.row : at.row));
      }
      function paintSettings(force) {
          const t = M.initialTempo(song());
          for (const [name, value] of [['speed', t.speed], ['bpm', t.bpm], ['step', prefs.step]]) {
              const el = $('[data-tk-num="' + name + '"]');
              if (el && (force || document.activeElement !== el)) el.value = String(value);
          }
          out('octave', String(prefs.octave));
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
      }
      function render() { paintGrid(); lists.render(true); paintSettings(true); paintTransport(); paintLcd(); paintVu(lastSnap); }

      // ---- engine output ----
      function applyMutes() {
          const live = v.live('editor');
          for (let c = 0; c < shownChannels; c++) {
              const muted = solo >= 0 ? c !== solo : mutes.has(c);
              if (live) live.mute(c, muted);
              const m = head.querySelector('[data-tk-mute="' + c + '"]'), s = head.querySelector('[data-tk-solo="' + c + '"]'), h = head.querySelector('[data-tk-chead="' + c + '"]');
              if (m) m.setAttribute('aria-pressed', String(solo < 0 && mutes.has(c)));
              if (s) s.setAttribute('aria-pressed', String(solo === c));
              if (h) h.classList.toggle('is-muted', muted);
          }
      }
      function applyOutput() {
          const live = v.live('editor');
          if (!live) return;
          live.setCtl(Abi.CTL.AMIGA_FILTER, prefs.amiga);
          live.setCtl(Abi.CTL.STEREO_SEPARATION, prefs.separation);
          live.setVolume(prefs.volume / 100);
          applyMutes();
      }
      function playSong() {
          const live = editLive();
          if (!live) { v.notice(tr('tk_loading')); return; }
          v.beforePlay();
          live.stop();
          live.setPosition(sel().order, 0);
          live.play();
      }
      function playPattern() {
          const live = editLive();
          if (!live) { v.notice(tr('tk_loading')); return; }
          v.beforePlay();
          live.playPattern(sel().pattern, 0);
      }
      function stop() { const live = v.live('editor'); if (live) live.stop(); releaseAll(); }
      function jam(id, note) {
          const live = editLive();
          if (!live) return;
          live.noteOn(id, sel().sample, note, 1);
          held.add(id);
      }
      function release(id) { if (!held.has(id)) return; held.delete(id); const live = v.live('editor'); if (live) live.noteOff(id); }
      function releaseAll() { for (const id of [...held]) release(id); }

      // ---- editing ----
      const cellOp = (at, word) => ({ type: 'cells', cells: [{ pattern: at.pattern, row: at.row, channel: at.channel, word }] });
      const wordAt = at => song().patterns[at.pattern][at.row * song().channels + at.channel] >>> 0;
      const blockOrCell = at => at.block || { row0: at.row, row1: at.row, ch0: at.channel, ch1: at.channel };
      function extend(at, row, ch) { const b = at.block || { row0: at.row, ch0: at.channel, row1: at.row, ch1: at.channel }; return { row0: b.row0, ch0: b.ch0, row1: row, ch1: ch }; }
      function setEdit(on) { edit = !!on && !v.readonly(); paintTransport(); }
      function advance() { if (prefs.step) v.selection.set({ row: (sel().row + prefs.step) % K.ROWS }); }
      function moveTo(row, select) {
          const at = sel(), r = clamp(row, 0, K.ROWS - 1), patch = { row: r };
          if (select) patch.block = extend(at, r, at.block ? at.block.ch1 : at.channel);
          else if (at.block) patch.block = null;
          v.selection.set(patch);
      }
      function writeNote(note) {
          const at = sel(), old = wordAt(at), word = K.writeNote(old, note, at.sample);
          if (word === old || v.apply(cellOp(at, word))) advance();
      }
      function noteKey(code, repeat) {
          const note = K.noteForCode(code, prefs.octave);
          if (!note || repeat) return true;
          jam('kb:' + code, note);
          if (edit && sel().field === 'note') writeNote(note);
          return true;
      }
      function hexKey(value) {
          const at = sel(), word = K.writeHex(wordAt(at), at.field, at.digit, value);
          if (word >= 0 && v.apply(cellOp(at, word))) advance();
      }
      function clear() { const at = sel(); if (v.apply(cellOp(at, K.clearField(wordAt(at), at.field)))) advance(); }
      function insertRow(all) { const at = sel(), op = { type: 'insertRow', pattern: at.pattern, row: at.row }; if (!all) op.channel = at.channel; v.apply(op); }
      function deleteRow(all) {
          const at = sel(), row = at.row > 0 ? at.row - 1 : 0, op = { type: 'deleteRow', pattern: at.pattern, row };
          if (!all) op.channel = at.channel;
          if (v.apply(op) && at.row > 0) v.selection.set({ row });
      }
      function copy() { const at = sel(); clip = K.copyBlock(song().patterns[at.pattern], song().channels, blockOrCell(at)); }
      function cut() { const at = sel(); copy(); v.apply({ type: 'cells', cells: K.clearCells(at.pattern, blockOrCell(at), song().channels) }); }
      function paste() { if (!clip) return; const at = sel(); const cells = K.pasteCells(clip, at.pattern, at.row, at.channel, song().channels); if (cells.length) v.apply({ type: 'cells', cells }); }
      function transpose(semis) {
          const at = sel(), cells = K.transposeCells(song().patterns[at.pattern], song().channels, at.pattern, blockOrCell(at), semis);
          if (cells.length) v.apply({ type: 'cells', cells });
      }
      function octave(dir) { prefs.octave = clamp(prefs.octave + dir, K.OCTAVES.min, K.OCTAVES.max); savePrefs(); paintSettings(); }
      function cursor(dir, select) {
          const at = sel(), ch = song().channels;
          if (select) { const c = clamp((at.block ? at.block.ch1 : at.channel) + dir, 0, ch - 1); v.selection.set({ block: extend(at, at.block ? at.block.row1 : at.row, c) }); return true; }
          v.selection.set(Object.assign(K.stepCursor(at.field, at.digit, at.channel, dir, ch), { block: null }));
          return true;
      }
      function channel(dir) {
          const c = sel().channel + dir;
          if (c < 0 || c >= song().channels) return false;
          v.selection.set({ channel: c, field: 'note', digit: 0, block: null });
          return true;
      }
      function numChanged(t) {
          const name = t.dataset.tkNum, n = Math.round(Number(t.value));
          if (name === 'step') { prefs.step = Number.isFinite(n) ? clamp(n, 0, 16) : prefs.step; savePrefs(); paintSettings(true); return; }
          const cur = M.initialTempo(song());
          const speed = name === 'speed' ? clamp(n, 1, 31) : cur.speed, bpm = name === 'bpm' ? clamp(n, 32, 255) : cur.bpm;
          if (!Number.isFinite(n) || !v.apply({ type: 'tempo', speed, bpm })) paintSettings(true);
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
              case 'playStop': if (lastSnap && lastSnap.playing) stop(); else playSong(); return true;
              case 'playPattern': playPattern(); return true;
              case 'octave': octave(a.dir); return true;
              case 'note': return noteKey(a.key, e.repeat);
              default: break;
          }
          if (!(document.activeElement === grid || grid.contains(document.activeElement))) return false;
          switch (a.type) {
              case 'move': moveTo(Math.abs(a.rows) === 1 && !a.select ? (at.row + a.rows + K.ROWS) % K.ROWS : at.row + a.rows, a.select); return true;
              case 'row': moveTo(a.row, a.select); return true;
              case 'cursor': return cursor(a.dir, a.select);
              case 'channel': return channel(a.dir);
              case 'copy': copy(); return true;
              default: break;
          }
          if (!edit || v.readonly()) return false;
          switch (a.type) {
              case 'hex': hexKey(a.value); return true;
              case 'clear': clear(); return true;
              case 'insertRow': insertRow(a.all); return true;
              case 'deleteRow': deleteRow(a.all); return true;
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
          const note = K.midiToNote(pitch);
          if (!note) return;
          jam(id, note);
          if (edit && sel().field === 'note' && !v.readonly()) writeNote(note);
      }
      async function toggleMidi() {
          if (midiOn) { try { midi.disconnect(); } catch (_) { /* already gone */ } midiOn = false; paintTransport(); return; }
          if (!window.SynthStudioMIDI) { v.notice(tr('tk_midi_unsupported')); return; }
          if (!midi) {
              midi = window.SynthStudioMIDI.create({
                  onNoteOn: ev => midiNote(ev.pitch, true), onNoteOff: ev => midiNote(ev.pitch, false),
                  onController: () => {}, onState: () => {}
              });
          }
          try {
              const inputs = await midi.connect();
              if (!inputs || !inputs.length) { v.notice(tr('tk_midi_none')); return; }
              midi.select(inputs[0].id);
              midiOn = true;
              v.notice(fmt('tk_midi_connected', { name: inputs[0].name || inputs[0].id }));
          } catch (err) {
              v.notice(tr(err && err.code === 'E_MIDI_DENIED' ? 'tk_midi_denied' : 'tk_midi_unsupported'));
          } finally { paintTransport(); }
      }

      // ---- WAV export (toolbar action + popover) ----
      const pop = document.createElement('div');
      pop.className = 'ss-tk-popover'; pop.dataset.tkPopover = ''; pop.hidden = true; pop.setAttribute('role', 'menu');
      pop.innerHTML = '<button type="button" role="menuitem" data-tk-export="song">' + esc(tr('tk_export_song')) + '</button>' +
          '<button type="button" role="menuitem" data-tk-export="pattern">' + esc(tr('tk_export_pattern')) + '</button>';
      v.root.appendChild(pop);
      function toggleExport(anchor) {
          pop.hidden = !pop.hidden;
          if (pop.hidden || !anchor) return;
          const r = anchor.getBoundingClientRect(), base = v.root.getBoundingClientRect();
          pop.style.left = Math.round(r.left - base.left) + 'px';
          pop.style.top = Math.round(r.bottom - base.top + 4) + 'px';
          pop.querySelector('button').focus();
      }
      async function exportWav(mode) {
          if (exporting) return;
          exporting = true;
          try {
              const at = sel(), job = { engine: 'openmpt', flags: Abi.LOAD.EDITOR, maxSeconds: 900, name: v.docName() + '.mod',
                  ctl: [[Abi.CTL.AMIGA_FILTER, prefs.amiga], [Abi.CTL.STEREO_SEPARATION, prefs.separation]] };
              if (mode === 'pattern') { const ps = M.patternSong(song(), at.pattern); job.bytes = M.serialize(ps.song); job.speed = ps.speed; job.bpm = ps.bpm; }
              else job.bytes = M.serialize(song());
              v.notice(tr('tk_exporting'));
              const res = await v.host.renderer().render(job);
              v.files.download(v.docName() + (mode === 'pattern' ? '-p' + pad2(at.pattern) : '') + '.wav', new Uint8Array(res.wav), 'audio/wav');
          } catch (err) {
              console.warn('tracker export failed', err);
              v.notice(tr('tk_err_export'));
          } finally { exporting = false; }
      }
      v.toolbar.addAction({ id: 'export-wav', label: tr('tk_export_wav'), view: 'editor', run: anchor => toggleExport(anchor) });
      pop.addEventListener('click', e => { const b = e.target.closest('[data-tk-export]'); if (!b) return; pop.hidden = true; exportWav(b.dataset.tkExport); }, { signal: sig });
      document.addEventListener('pointerdown', e => {
          if (!pop.hidden && !pop.contains(e.target) && !e.target.closest('[data-tk-action="export-wav"]')) pop.hidden = true;
      }, { signal: sig });

      // ---- events ----
      function run(id) {
          switch (id) {
              case 'play-song': playSong(); break;
              case 'play-pattern': playPattern(); break;
              case 'stop': stop(); break;
              case 'record': setEdit(!edit); grid.focus({ preventScroll: true }); break;
              case 'octave-up': octave(1); break;
              case 'octave-down': octave(-1); break;
              case 'follow': prefs.follow = !prefs.follow; savePrefs(); paintTransport(); break;
              case 'midi': toggleMidi(); break;
              case 'undo': v.undo(); break;
              case 'redo': v.redo(); break;
              default: break;
          }
      }
      container.addEventListener('click', e => {
          const b = e.target.closest('[data-tk-action]');
          if (b && container.contains(b)) { if (!b.disabled) run(b.dataset.tkAction); return; }
          const m = e.target.closest('[data-tk-mute]');
          if (m) { const c = +m.dataset.tkMute; if (mutes.has(c)) mutes.delete(c); else mutes.add(c); solo = -1; applyMutes(); return; }
          const s = e.target.closest('[data-tk-solo]');
          if (s) { const c = +s.dataset.tkSolo; solo = solo === c ? -1 : c; applyMutes(); }
      }, { signal: sig });
      container.addEventListener('change', e => {
          const t = e.target;
          if (t.matches('[data-tk-num]')) numChanged(t);
          else if (t.matches('[data-tk-ctl="amiga"]')) { prefs.amiga = Number(t.value) | 0; savePrefs(); applyOutput(); }
      }, { signal: sig });
      container.addEventListener('input', e => {
          const t = e.target;
          if (t.matches('[data-tk-knob]')) { prefs[t.dataset.tkKnob] = Number(t.value) | 0; savePrefs(); applyOutput(); }
      }, { signal: sig });
      grid.addEventListener('pointerdown', e => {
          const f = e.button === 0 && e.target.closest('[data-tk-cell]');
          if (!f) return;
          const row = +f.dataset.row, ch = +f.dataset.ch, at = sel();
          if (e.shiftKey) { v.selection.set({ block: extend(at, row, ch) }); return; }
          const r = f.getBoundingClientRect(), two = f.dataset.field === 'sample' || f.dataset.field === 'param';
          v.selection.set({ row, channel: ch, field: f.dataset.field, digit: two && e.clientX > r.left + r.width / 2 ? 1 : 0, block: null });
          drag = { row, ch };
      }, { signal: sig });
      grid.addEventListener('pointermove', e => {
          if (!drag || !(e.buttons & 1)) return;
          const f = e.target.closest('[data-tk-cell]');
          if (!f) return;
          const row = +f.dataset.row, ch = +f.dataset.ch;
          if (row !== drag.row || ch !== drag.ch || sel().block) v.selection.set({ block: { row0: drag.row, ch0: drag.ch, row1: row, ch1: ch } });
      }, { signal: sig });
      window.addEventListener('pointerup', () => { drag = null; }, { signal: sig });
      window.addEventListener('blur', releaseAll, { signal: sig });
      v.on('song', () => { paintGrid(); lists.render(); paintSettings(); paintTransport(); paintLcd(); });
      v.on('snapshot', (snap, owner) => {
          if (owner !== 'editor') return;
          lastSnap = snap;
          if (prefs.follow && snap.playing && snap.pattern !== sel().pattern && snap.pattern < song().patterns.length) v.selection.set({ pattern: snap.pattern, order: snap.order });
          paintPlay(snap); paintVu(snap); paintLcd();
      });
      v.on('live', info => { if (info && info.owner === 'editor') applyOutput(); });
      v.selection.on((s, keys) => {
          if (keys.indexOf('pattern') >= 0) paintGrid();
          else {
              if (keys.some(k => k === 'row' || k === 'channel' || k === 'field' || k === 'digit')) paintCursor();
              if (keys.indexOf('block') >= 0) paintBlock();
          }
          if (keys.indexOf('row') >= 0 || keys.indexOf('channel') >= 0) reveal(s.row, false);
          paintLcd();
      });

      paintGrid(); paintSettings(true); paintTransport(); paintLcd();
      return {
          render,
          focus() { grid.focus({ preventScroll: true }); },
          keydown,
          keyup,
          dispose() {
              releaseAll();
              if (midi) { try { midi.dispose(); } catch (_) { /* already closed */ } midi = null; }
              lists.dispose();
              pop.remove();
              ac.abort();
              container.innerHTML = '';
          }
      };
  }

  window.SynthStudioTrackerEditor = { create };
})();
```

- [ ] **Step 2: Syntax check**

Run: `node --check ui/js/desktop/apps/synth-studio-tracker-editor.js; $LASTEXITCODE`
Expected: `0` and no other output.

- [ ] **Step 3: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-editor.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 4: Commit**

Run: `git commit -m "feat(tracker): add the pattern editor view" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 4: Tracker panel

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker.js`

- [ ] **Step 1: Write the panel**

Create `ui/js/desktop/apps/synth-studio-tracker.js`:

```js
// Synth Studio Tracker panel (plan 0 contract g): toolbar, view switch, drawer, audio boot,
// document and drafts, keyboard routing. View modules get a ViewContext.
(function () {
  'use strict';
  const UI_KEY = 'aurago:synth-studio:tracker-ui:1';
  const ERR_CODES = ['unsupported_format', 'truncated', 'too_many_channels', 'too_many_patterns', 'sample_too_long', 'bad_value',
      'pattern_in_use', 'order_pattern_missing', 'unreferenced_pattern', 'no_free_effect', 'file_too_large'];
  const WRITE_ACTIONS = new Set(['save', 'save-as']);
  const EDITOR_ONLY = new Set(['save', 'save-as', 'download']);
  const escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baseName = p => String(p || '').split(/[\\/]/).pop().replace(/\.mod$/i, '');
  function readPrefs() { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; } catch (_) { return {}; } }
  function typing(t) {
      if (!t || !t.tagName) return false;
      if (t.isContentEditable) return true;
      const n = t.tagName;
      if (n === 'TEXTAREA' || n === 'SELECT') return true;
      if (n === 'INPUT') return ['range', 'checkbox', 'radio', 'button', 'submit'].indexOf((t.type || 'text').toLowerCase()) < 0;
      return false;
  }

  function create(section, o) {
      const M = window.SynthStudioTrackerModel, Host = window.SynthStudioTrackerHost, Abi = window.SynthStudioTrackerAbi;
      const tr = o.tr, esc = o.esc || escape;
      const fmt = (key, vars) => String(tr(key)).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
      const say = text => { if (typeof o.notice === 'function') o.notice(text); };
      const readonly = () => (typeof o.readonly === 'function' ? !!o.readonly() : !!o.readonly);
      const blocked = () => (typeof o.blocked === 'function' ? !!o.blocked() : !!o.blocked);
      const ask = (title, text) => (typeof o.confirm === 'function' ? Promise.resolve(o.confirm(title, text)).then(r => r !== false, () => false) : Promise.resolve(true));
      const ac = new AbortController(), sig = ac.signal;
      if (o.signal) o.signal.addEventListener('abort', () => ac.abort(), { once: true });
      const hasPlayer = !!window.SynthStudioTrackerPlayer;
      const prefs = Object.assign({ view: 'editor', drawer: false, tab: '' }, readPrefs());
      if (!hasPlayer) prefs.view = 'editor';
      const savePrefs = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(prefs)); } catch (_) { /* private mode */ } };
      const listeners = new Map();
      const on = (name, fn) => { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => { const set = listeners.get(name); if (set) set.delete(fn); }; };
      const emit = (name, ...args) => { for (const fn of [...(listeners.get(name) || [])]) { try { fn(...args); } catch (err) { console.error(err); } } };

      const tb = (id, label) => '<button type="button" class="ss-tk-btn" data-tk-action="' + id + '">' + esc(tr(label)) + '</button>';
      section.innerHTML = '<div class="ss-tk" data-tk-state="idle" data-tk-view="' + prefs.view + '" data-tk-peak="0">' +
          '<div class="ss-tk-banner" data-tk-banner role="status" hidden><span data-tk-banner-text></span><button type="button" class="ss-tk-btn" data-tk-retry hidden>' + esc(tr('tk_retry')) + '</button></div>' +
          '<div class="ss-tk-toolbar" role="toolbar" aria-label="' + esc(tr('mode_tracker')) + '">' +
              tb('new', 'tk_new') + tb('open', 'tk_open') + tb('save', 'tk_save') + tb('save-as', 'tk_save_as') + tb('upload', 'tk_upload') + tb('download', 'tk_download') +
              '<span class="ss-tk-actions" data-tk-actions></span>' +
              '<span class="ss-tk-doc"><span class="ss-tk-dirty" data-tk-dirty role="img" aria-label="' + esc(tr('tk_unsaved')) + '" title="' + esc(tr('tk_unsaved')) + '" hidden></span><span data-tk-docstate></span></span>' +
              (hasPlayer ? '<span class="ss-tk-seg" role="group" aria-label="' + esc(tr('tk_view')) + '">' +
                  '<button type="button" data-tk-action="view-editor" aria-pressed="false">' + esc(tr('tk_view_editor')) + '</button>' +
                  '<button type="button" data-tk-action="view-player" aria-pressed="false">' + esc(tr('tk_view_player')) + '</button></span>' : '') +
          '</div>' +
          '<div class="ss-tk-views"><div class="ss-tk-view" data-tk-viewhost="editor"></div>' + (hasPlayer ? '<div class="ss-tk-view" data-tk-viewhost="player" hidden></div>' : '') + '</div>' +
          '<div class="ss-tk-drawer" data-tk-drawer><div class="ss-tk-drawer-tabs" role="tablist" aria-label="' + esc(tr('tk_drawer')) + '" data-tk-drawertabs>' +
              '<button type="button" class="ss-tk-drawer-toggle" data-tk-drawer-toggle aria-expanded="false">' + esc(tr('tk_drawer_open')) + '</button></div>' +
              '<div class="ss-tk-drawer-body" data-tk-drawerbody hidden></div></div>' +
          '</div>';
      const tk = section.querySelector('.ss-tk');
      const q = s => tk.querySelector(s);
      const banner = q('[data-tk-banner]'), bannerText = q('[data-tk-banner-text]'), retry = q('[data-tk-retry]');
      const tabsEl = q('[data-tk-drawertabs]'), bodyEl = q('[data-tk-drawerbody]'), toggleEl = q('[data-tk-drawer-toggle]'), drawerEl = q('[data-tk-drawer]');
      const files = window.SynthStudioTrackerFiles.create({ ctx: o.ctx, tr, notice: say, signal: sig });

      // ---- state ----
      let context = null, active = false, disposed = false, gesturePending = false, failed = '', frame = 0, peakAt = -1e9, peakBuf = null;
      let editor = M.createEditor(M.emptySong({ channels: 4 })), doc = { name: '', path: '' }, forcedDirty = false;
      let editRev = 0, editorLoaded = false, loadingSong = false, reloadWanted = false, lastSnap = null, draftTimer = 0, draftChecked = false, shownTab = null;
      const lives = new Map();
      const sel = { pattern: 0, row: 0, channel: 0, field: 'note', digit: 0, sample: 1, order: 0, block: null };
      const modules = { editor: null, player: null };
      let samplesModule = null;
      const isModified = () => forcedDirty || !!editor.modified;
      const docName = () => String(doc.name || (editor.song.name || '').trim() || tr('tk_untitled')).replace(/[\\/:*?"<>|]+/g, '_');
      const isPlaying = () => [...lives.values()].some(r => r.ready && r.snap && r.snap.playing);

      const selection = {
          get: () => Object.assign({}, sel, { block: sel.block ? Object.assign({}, sel.block) : null }),
          set(partial) {
              const keys = [];
              for (const k of Object.keys(partial || {})) {
                  if (!Object.prototype.hasOwnProperty.call(sel, k)) continue;
                  let nv = partial[k];
                  if (k === 'block') nv = nv ? { row0: nv.row0 | 0, ch0: nv.ch0 | 0, row1: nv.row1 | 0, ch1: nv.ch1 | 0 } : null;
                  else if (k !== 'field') nv = nv | 0;
                  const same = k === 'block' ? JSON.stringify(nv) === JSON.stringify(sel.block) : nv === sel[k];
                  if (!same) { sel[k] = nv; keys.push(k); }
              }
              if (keys.length) emit('selection', selection.get(), keys);
          },
          on: fn => on('selection', fn)
      };
      function clampSelection() {
          const s = editor.song, fix = {};
          if (sel.pattern >= s.patterns.length) fix.pattern = s.patterns.length - 1;
          if (sel.channel >= s.channels) fix.channel = s.channels - 1;
          if (sel.order >= s.length) fix.order = s.length - 1;
          if (sel.block && Math.max(sel.block.ch0, sel.block.ch1) >= s.channels) fix.block = null;
          if (Object.keys(fix).length) selection.set(fix);
      }

      // ---- audio and engines ----
      function fail(key, vars) { failed = fmt(key, vars); refresh(); }
      function bootAudio() {
          if (context || disposed) return context;
          try { context = Host.createContext(); } catch (err) { console.error(err); fail('tk_err_audio'); return null; }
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
              onCrash: () => { if (lives.get(owner) === rec) { closeLive(owner); fail('tk_err_crash'); } },
              onError: err => { if (lives.get(owner) === rec) { console.warn('tracker engine error', err); say(fmt('tk_err_engine', { engine })); } }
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
              if (lives.get(owner) === rec) { closeLive(owner); console.error(err); fail('tk_err_engine', { engine }); }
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
                  await rec.live.load(M.serialize(editor.song), { flags: Abi.LOAD.EDITOR, name: docName() + '.mod', position: { order: 0, row: 0 }, play: false });
              } while ((reloadWanted || rev !== editRev) && lives.get('editor') === rec && !disposed);
              editorLoaded = lives.get('editor') === rec;
              if (editorLoaded) emit('live', { owner: 'editor', engine: 'openmpt' });
          } catch (err) {
              if (err && ERR_CODES.indexOf(err.code) >= 0) report(err);
              else { console.error(err); fail('tk_err_engine', { engine: 'openmpt' }); }
          } finally { loadingSong = false; refresh(); }
      }
      function bootEditor() {
          if (disposed || !context || gesturePending || failed) return;
          const rec = lives.get('editor');
          if (rec) { if (rec.ready && !editorLoaded && !loadingSong) loadSong(); return; }
          ensureLive('openmpt', { owner: 'editor' }).then(() => loadSong()).catch(() => { /* fail() has shown it */ });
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
              if (tk.dataset.tkPeak !== flag) tk.dataset.tkPeak = flag;
          }
          frame = requestAnimationFrame(tick);
      }

      // ---- document ----
      function report(err) {
          const code = err && err.code;
          if (code && ERR_CODES.indexOf(code) >= 0) say(tr('tk_err_' + code));
          else { console.error(err); say(tr('tk_err_edit')); }
      }
      function changed(syncs) {
          editRev++;
          const rec = lives.get('editor');
          if (rec && rec.ready && editorLoaded && !loadingSong) {
              for (const s of syncs || []) { try { rec.live.applySync(s, editor); } catch (err) { console.error(err); } }
          }
          clampSelection();
          scheduleDraft();
          emit('song', syncs || []);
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
          const first = song.orders[0] < song.patterns.length ? song.orders[0] : 0;
          selection.set({ pattern: first, order: 0, row: 0, channel: 0, field: 'note', digit: 0, block: null });
          emit('song', [{ type: 'reload' }]);
          const rec = lives.get('editor');
          if (rec && rec.ready) loadSong();
          if (dirty) scheduleDraft();
          refresh();
      }
      async function confirmReplace() { return !isModified() || ask(tr('mode_tracker'), tr('tk_replace_confirm')); }
      async function openBytes(bytes, name, opts) {
          const options = opts || {}, fileName = String(name || 'untitled.mod');
          const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          const toPlayer = () => {
              setView('player');
              return Promise.resolve(modules.player.open(u8, fileName, { path: options.path || '', files: options.files || [] })).then(() => true, err => { console.error(err); return false; });
          };
          if (options.view === 'player' && modules.player) return toPlayer();
          let song;
          try { song = M.parse(u8); } catch (err) {
              if (modules.player && err && (err.code === 'unsupported_format' || err.code === 'too_many_channels')) return toPlayer();
              say(fmt('tk_err_open', { name: fileName, engines: tr('tk_engine_editor') }));
              return false;
          }
          if (!(await confirmReplace()) || disposed) return false;
          setDocument(song, { name: fileName.replace(/\.[^.]*$/, ''), path: options.path || '' }, false);
          if (options.path && files.recent) files.recent.add(options.path, fileName);
          setView('editor');
          return true;
      }
      async function openFrom(list) {
          if (!list || !list.length) return false;
          const first = list[0];
          return openBytes(first.bytes, first.name, { path: first.path || '', files: list.slice(1).map(f => ({ name: f.name, bytes: f.bytes })) });
      }
      async function save(as) {
          if (prefs.view !== 'editor') return false;
          if (readonly()) { say(tr('readonly')); return false; }
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return false; }
          let path = as ? '' : doc.path;
          try { if (!path) path = await files.pickSave({ defaultName: docName() + '.mod', extension: 'mod' }); } catch (err) { console.error(err); say(tr('tk_err_file')); return false; }
          if (!path || disposed) return false;
          const rev = editRev;
          try { await files.write(path, bytes); } catch (err) { console.error(err); say(tr('tk_err_save')); return false; }
          doc.path = path; doc.name = baseName(path);
          if (rev === editRev) {
              editor.markSaved(); forcedDirty = false;
              Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {});
          }
          if (files.recent) files.recent.add(path, doc.name + '.mod');
          say(fmt('tk_saved', { name: doc.name + '.mod' }));
          refresh();
          return true;
      }
      function download() {
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (err) { report(err); return; }
          files.download(docName() + '.mod', bytes, 'audio/x-mod');
      }

      // ---- drafts (spec 5.11) ----
      function scheduleDraft() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraftNow, 1500); }
      function saveDraftNow() {
          clearTimeout(draftTimer); draftTimer = 0;
          if (!isModified() || readonly()) return;
          let bytes;
          try { bytes = M.serialize(editor.song); } catch (_) { return; }
          const name = docName();
          Promise.resolve().then(() => files.drafts.save(o.windowId, bytes, name)).catch(err => console.warn('tracker draft not saved', err));
      }
      async function checkDraft() {
          let d = null;
          try { d = await files.drafts.load(o.windowId); } catch (_) { return; }
          if (!d || !d.bytes || disposed) return;
          const time = d.savedAt ? new Date(d.savedAt).toLocaleString() : '';
          const ok = await ask(tr('tk_draft_title'), fmt('tk_draft_restore', { name: d.name || tr('tk_untitled'), time }));
          if (disposed) return;
          if (!ok) { Promise.resolve().then(() => files.drafts.clear(o.windowId)).catch(() => {}); return; }
          let song;
          try { song = M.parse(d.bytes instanceof Uint8Array ? d.bytes : new Uint8Array(d.bytes)); } catch (_) { say(tr('tk_err_draft')); return; }
          setDocument(song, { name: d.name || '', path: '' }, true);
          say(tr('tk_draft_restored'));
      }

      // ---- drawer and toolbar registries ----
      const tabs = [];
      const currentTab = () => tabs.find(t => t.id === prefs.tab) || tabs[0] || null;
      function renderTabs() {
          tabsEl.querySelectorAll('[data-tk-tab-btn]').forEach(b => b.remove());
          for (const t of tabs) {
              const b = document.createElement('button');
              b.type = 'button'; b.dataset.tkTabBtn = t.id; b.setAttribute('role', 'tab'); b.textContent = t.label;
              b.setAttribute('aria-selected', String(shownTab === t));
              tabsEl.insertBefore(b, toggleEl);
          }
      }
      function addTab(t) {
          if (!t || !t.id || tabs.some(x => x.id === t.id)) return;
          const panel = document.createElement('div');
          panel.className = 'ss-tk-tabpanel'; panel.dataset.tkTabpanel = t.id; panel.setAttribute('role', 'tabpanel'); panel.hidden = true;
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
          toggleEl.setAttribute('aria-expanded', String(prefs.drawer));
          toggleEl.textContent = tr(prefs.drawer ? 'tk_drawer_close' : 'tk_drawer_open');
          tabsEl.querySelectorAll('[data-tk-tab-btn]').forEach(b => b.setAttribute('aria-selected', String(!!next && b.dataset.tkTabBtn === next.id)));
          savePrefs();
      }
      const extraActions = new Map();
      function addAction(a) {
          if (!a || !a.id || extraActions.has(a.id)) return;
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'ss-tk-btn'; b.dataset.tkAction = a.id; b.dataset.tkScope = a.view || 'both'; b.textContent = a.label;
          q('[data-tk-actions]').appendChild(b);
          extraActions.set(a.id, a);
          refresh();
      }
      function setView(next) {
          const view = next === 'player' && hasPlayer ? 'player' : 'editor';
          if (view === prefs.view) return;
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
          const pop = tk.querySelector('[data-tk-popover]:not([hidden])');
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
          tk.dataset.tkState = state;
          tk.dataset.tkView = prefs.view;
          tk.toggleAttribute('data-tk-ready', ready);
          const text = failed || (gesturePending ? tr('tk_audio_blocked') : state === 'loading' && active ? tr('tk_loading') : '');
          bannerText.textContent = text;
          banner.hidden = !text;
          banner.dataset.tkTone = failed ? 'error' : gesturePending ? 'blocked' : 'loading';
          retry.hidden = !failed;
          const ro = readonly();
          tk.querySelectorAll('.ss-tk-toolbar [data-tk-action]').forEach(b => {
              const id = b.dataset.tkAction;
              if (id === 'view-editor' || id === 'view-player') { b.setAttribute('aria-pressed', String(id === 'view-' + prefs.view)); return; }
              b.disabled = ro && WRITE_ACTIONS.has(id);
              const scope = b.dataset.tkScope || (EDITOR_ONLY.has(id) ? 'editor' : 'both');
              b.hidden = scope !== 'both' && scope !== prefs.view;
          });
          q('[data-tk-dirty]').hidden = !isModified();
          q('[data-tk-docstate]').textContent = prefs.view === 'editor' ? docName() + '.mod' : '';
          tk.querySelectorAll('[data-tk-viewhost]').forEach(h => { h.hidden = h.dataset.tkViewhost !== prefs.view; });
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
              tk.dataset.tkPeak = '0';
              if (context && context.state === 'running' && !isPlaying()) context.suspend().catch(() => {});
          }
          refresh();
      }
      function dispose() {
          if (disposed) return;
          saveDraftNow();
          disposed = true; active = false;
          if (frame) cancelAnimationFrame(frame);
          clearTimeout(draftTimer);
          for (const m of [modules.editor, modules.player, samplesModule]) { if (m && typeof m.dispose === 'function') { try { m.dispose(); } catch (err) { console.error(err); } } }
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (context) { try { context.close(); } catch (_) { /* closed */ } }
          ac.abort();
          listeners.clear();
          section.innerHTML = '';
      }

      // ---- events ----
      for (const type of ['pointerdown', 'keydown', 'click']) tk.addEventListener(type, gestureBoot, { capture: true, signal: sig });
      retry.addEventListener('click', () => {
          failed = '';
          for (const owner of [...lives.keys()]) closeLive(owner);
          if (bootAudio()) { resumeContext(); bootView(); }
          refresh();
      }, { signal: sig });
      q('.ss-tk-toolbar').addEventListener('click', e => {
          const b = e.target.closest('[data-tk-action]');
          if (!b || b.disabled) return;
          const id = b.dataset.tkAction, extra = extraActions.get(id);
          if (extra) { try { extra.run(b); } catch (err) { console.error(err); } return; }
          toolbar(id).catch(err => { console.error(err); say(tr('tk_err_file')); });
      }, { signal: sig });
      async function toolbar(id) {
          if (id === 'view-editor' || id === 'view-player') { setView(id.slice(5)); return; }
          if (id === 'new') { if (await confirmReplace()) setDocument(M.emptySong({ channels: 4 }), {}, false); return; }
          if (id === 'open') { await openFrom(await files.pickOpen({ multiple: hasPlayer })); return; }
          if (id === 'upload') { await openFrom(await files.upload({ multiple: hasPlayer, accept: hasPlayer ? '' : '.mod' })); return; }
          if (id === 'save' || id === 'save-as') { await save(id === 'save-as'); return; }
          if (id === 'download') download();
      }
      tabsEl.addEventListener('click', e => {
          const b = e.target.closest('[data-tk-tab-btn]');
          if (b) { const same = prefs.drawer && currentTab() && currentTab().id === b.dataset.tkTabBtn; showDrawer(!same, b.dataset.tkTabBtn); return; }
          if (e.target.closest('[data-tk-drawer-toggle]')) showDrawer(!prefs.drawer);
      }, { signal: sig });
      // Synth Studio's root handler returns early while the Tracker tab is shown; this one owns the keyboard.
      (o.root || section).addEventListener('keydown', e => {
          if (!active || disposed || e.isComposing) return;
          const t = e.target;
          if (t && t.closest && t.closest('dialog, [role="dialog"], [role="alertdialog"]') && !tk.contains(t)) return;
          const mod = e.ctrlKey || e.metaKey;
          if (mod && !e.altKey && String(e.key || '').toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); return; }
          if (e.defaultPrevented || e.altKey || typing(t)) return;
          if (e.key === 'Escape' && closeOverlay(t)) { e.preventDefault(); return; }
          if (!mod && (e.key === ' ' || e.key === 'Enter') && t && t.closest && t.closest('button, a[href], summary, [role="tab"]')) return;
          const m = modules[prefs.view];
          if (m && typeof m.keydown === 'function' && m.keydown(e)) e.preventDefault();
      }, { signal: sig });
      window.addEventListener('keyup', e => { const m = modules.editor; if (m && typeof m.keyup === 'function') m.keyup(e); }, { signal: sig });

      // ---- view context and modules ----
      const viewCtx = {
          tr, esc, fmt, signal: sig, notice: say, confirm: ask, readonly, blocked, root: tk, host: Host, files,
          ensureLive, live, editor: () => editor, apply, undo: () => history(-1), redo: () => history(1), beforePlay, docName,
          selection, drawer: { addTab }, toolbar: { addAction }, view: () => prefs.view, setView, openBytes, on
      };
      if (window.SynthStudioTrackerEditor) modules.editor = window.SynthStudioTrackerEditor.create(viewCtx, q('[data-tk-viewhost="editor"]'));
      if (hasPlayer) modules.player = window.SynthStudioTrackerPlayer.create(viewCtx, q('[data-tk-viewhost="player"]'));
      if (window.SynthStudioTrackerSamples) samplesModule = window.SynthStudioTrackerSamples.create(viewCtx);
      files.onDrop(tk, list => { if (!disposed) openFrom(list).catch(err => console.error(err)); });
      showDrawer(prefs.drawer);
      refresh();

      return {
          activate, stop: stopAll, isPlaying, isModified, openBytes,
          song: () => editor.song, snapshot: () => lastSnap, live, dispose
      };
  }

  window.SynthStudioTracker = { create };
})();
```

- [ ] **Step 2: Syntax check**

Run: `node --check ui/js/desktop/apps/synth-studio-tracker.js; $LASTEXITCODE`
Expected: `0` and no other output.

- [ ] **Step 3: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 4: Commit**

Run: `git commit -m "feat(tracker): add the tracker panel with drafts, files and keyboard routing" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 5: Tracker stylesheet

**Files:**
- Create: `ui/css/desktop-app-synth-studio-tracker.css`

- [ ] **Step 1: Write the stylesheet**

Create `ui/css/desktop-app-synth-studio-tracker.css`:

```css
/* Synth Studio Tracker. Each plan appends one section at the end; classes are ss-tk-* only. */

/* ---- plan 2b: editor ---- */
.ss-tk { position: relative; display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; padding: 8px 10px 10px; color: var(--ss-ink); font-family: var(--ss-label-font); }
.ss-tk [hidden] { display: none !important; }
.ss-tk[data-tk-drop] { outline: 2px dashed var(--ss-phosphor); outline-offset: -4px; }
.ss-tk-plate, .ss-tk-toolbar, .ss-tk-transport, .ss-tk-drawer { border-radius: 9px; background: var(--ss-screws), var(--ss-card); border: 1px solid var(--ss-card-border); box-shadow: var(--ss-edge); }
.ss-tk-toolbar, .ss-tk-transport { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 7px 10px; }
.ss-tk-banner { display: flex; align-items: center; gap: 10px; padding: 7px 12px; border-radius: 7px; font-size: 12px; border: 1px solid color-mix(in srgb, var(--ss-amber) 45%, transparent); background: linear-gradient(180deg, color-mix(in srgb, var(--ss-amber) 22%, transparent), color-mix(in srgb, var(--ss-amber) 7%, transparent)); }
.ss-tk-banner[data-tk-tone="error"] { border-color: color-mix(in srgb, var(--ss-red) 55%, transparent); background: linear-gradient(180deg, color-mix(in srgb, var(--ss-red) 24%, transparent), color-mix(in srgb, var(--ss-red) 7%, transparent)); }
.ss-tk-banner[data-tk-tone="loading"] > span::after { content: ''; display: inline-block; width: 6px; height: 6px; margin-left: 8px; border-radius: 50%; background: var(--ss-amber); animation: ss-blink 1s steps(2) infinite; }

:is(.ss-tk-btn, .ss-tk-key, .ss-tk-mini, .ss-tk-seg > button, .ss-tk-drawer-tabs > button, .ss-tk-popover > button) {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 28px; padding: 0 10px;
  font: 600 11px/1 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; color: var(--ss-ink);
  border: 1px solid var(--ss-rim); border-radius: var(--ss-key-radius); background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer;
}
:is(.ss-tk-btn, .ss-tk-key, .ss-tk-mini, .ss-tk-seg > button, .ss-tk-drawer-tabs > button, .ss-tk-popover > button):hover:not(:disabled) { background: var(--ss-key-hover); }
:is(.ss-tk-btn, .ss-tk-key, .ss-tk-mini, .ss-tk-seg > button, .ss-tk-drawer-tabs > button, .ss-tk-popover > button):active:not(:disabled) { background: var(--ss-key-pressed); box-shadow: none; }
:is(.ss-tk-key, .ss-tk-mini, .ss-tk-seg > button)[aria-pressed="true"], .ss-tk-drawer-tabs > [aria-selected="true"] { background: var(--ss-key-sel); color: var(--ss-phosphor); }
:is(.ss-tk-btn, .ss-tk-key, .ss-tk-mini, .ss-tk-item):disabled { opacity: .45; cursor: default; }
.ss-tk :is(button, input, select, [tabindex]):focus-visible { outline: 2px solid var(--ss-phosphor); outline-offset: 2px; }
.ss-tk-key.is-primary { background: var(--ss-primary-grad); box-shadow: var(--ss-primary-shadow); color: #04110e; }
.ss-tk-mini { min-height: 22px; padding: 0 7px; font-size: 10px; }
.ss-tk-led { width: 8px; height: 8px; border-radius: 50%; background: #3a1512; box-shadow: inset 0 1px 1px rgba(0, 0, 0, .6); }
.ss-tk-rec[aria-pressed="true"] > .ss-tk-led { background: var(--ss-red); box-shadow: 0 0 8px var(--ss-red); }
.ss-tk-toggle > .ss-tk-led { background: #13301d; }
.ss-tk-toggle[aria-pressed="true"] > .ss-tk-led { background: var(--ss-green); box-shadow: 0 0 8px var(--ss-green); }

.ss-tk-actions { display: inline-flex; gap: 6px; }
.ss-tk-doc { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; max-width: 30ch; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: 12px var(--ss-mono-font); color: var(--ss-ink-soft); }
.ss-tk-dirty { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--ss-amber); box-shadow: 0 0 6px var(--ss-amber); }
.ss-tk-seg { display: inline-flex; }
.ss-tk-seg > button { border-radius: 0; }
.ss-tk-seg > button:first-child { border-radius: var(--ss-key-radius) 0 0 var(--ss-key-radius); }
.ss-tk-seg > button:last-child { border-radius: 0 var(--ss-key-radius) var(--ss-key-radius) 0; }
.ss-tk-popover { position: absolute; z-index: 20; display: flex; flex-direction: column; gap: 4px; padding: 6px; border-radius: 8px; border: 1px solid var(--ss-card-border); background: var(--ss-card); box-shadow: 0 10px 28px rgba(0, 0, 0, .45); }
.ss-tk-popover > button { justify-content: flex-start; padding: 7px 12px; }

.ss-tk-views { display: flex; flex: 1; min-height: 0; }
.ss-tk-view { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; }
.ss-tk-editor { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; }
.ss-tk-group { display: inline-flex; align-items: center; gap: 6px; }
.ss-tk-field { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.ss-tk-knob { flex-direction: column; gap: 2px; }
.ss-tk-sil { font: 600 10px/1 var(--ss-label-font); letter-spacing: .12em; text-transform: uppercase; color: var(--ss-ink-soft); }
.ss-tk-field :is(input[type=number], input[type=text], select) { min-width: 0; height: 26px; padding: 0 6px; border-radius: 5px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); color: var(--ss-phosphor); font: 13px var(--ss-mono-font); }
.ss-tk-transport input[type=number] { width: 5.5ch; }
.ss-tk-out { min-width: 2ch; text-align: center; font: 16px var(--ss-mono-font); color: var(--ss-phosphor); text-shadow: 0 0 6px var(--ss-phosphor-glow); }
.ss-tk-lcd { display: inline-flex; gap: 12px; padding: 4px 10px; border-radius: 6px; background: var(--ss-screen); border: 1px solid var(--ss-cut); font: 11px/1.4 var(--ss-mono-font); color: var(--ss-phosphor-dim); text-transform: uppercase; }
.ss-tk-lcd b { font-weight: 400; font-size: 17px; color: var(--ss-phosphor); text-shadow: 0 0 6px var(--ss-phosphor-glow); }

.ss-tk-body { display: grid; grid-template-columns: minmax(150px, 190px) minmax(0, 1fr) minmax(170px, 220px); gap: 8px; flex: 1; min-height: 260px; }
.ss-tk-side { display: flex; flex-direction: column; min-height: 0; overflow: auto; }
.ss-tk-plate { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; padding: 10px 12px 12px; }
.ss-tk-title { margin: 0; font: 600 11px/1 var(--ss-label-font); letter-spacing: .14em; text-transform: uppercase; color: var(--ss-phosphor); }
.ss-tk-song, .ss-tk-inspector { display: grid; gap: 6px; }
:is(.ss-tk-song, .ss-tk-inspector) .ss-tk-field { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); }
.ss-tk-inspector output { font: 13px var(--ss-mono-font); color: var(--ss-ink-soft); }
.ss-tk-order-tools { display: flex; flex-wrap: wrap; gap: 4px; }
.ss-tk-list { display: flex; flex-direction: column; gap: 1px; flex: 1; min-height: 80px; margin: 0; padding: 2px; overflow: auto; list-style: none; border-radius: 6px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); }
.ss-tk-item { display: flex; gap: 8px; width: 100%; padding: 3px 6px; border: 0; border-radius: 4px; background: transparent; color: var(--ss-ink-soft); font: 12px/1.3 var(--ss-mono-font); text-align: left; cursor: pointer; }
.ss-tk-item:hover:not(:disabled) { background: rgba(255, 255, 255, .05); }
.ss-tk-item.is-current { background: color-mix(in srgb, var(--ss-phosphor) 18%, transparent); color: var(--ss-phosphor); }
.ss-tk-item.is-empty .ss-tk-sname { color: var(--ss-ink-faint); }
.ss-tk-num { color: var(--ss-amber); }
.ss-tk-sname { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

.ss-tk-gridwrap { position: relative; min-width: 0; min-height: 0; overflow: auto; border-radius: 9px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); box-shadow: var(--ss-well-in); }
.ss-tk-gridhead, .ss-tk-row { display: grid; grid-template-columns: 3.2ch repeat(var(--ss-tk-ch, 4), minmax(13ch, 1fr)); column-gap: 1px; min-width: max-content; }
.ss-tk-gridhead { position: sticky; top: 0; z-index: 2; padding: 4px 6px; border-bottom: 1px solid var(--ss-cut); background: color-mix(in srgb, var(--ss-well-bg) 70%, #000); }
.ss-tk-chead { display: flex; align-items: center; gap: 4px; padding: 0 4px; font: 11px var(--ss-mono-font); color: var(--ss-ink-soft); }
.ss-tk-chead.is-muted { opacity: .5; }
.ss-tk-vu { flex: 1; height: 6px; overflow: hidden; border-radius: 3px; background: rgba(255, 255, 255, .06); }
.ss-tk-vu > i { display: block; height: 100%; width: calc(var(--ss-tk-vu, 0) * 100%); background: linear-gradient(90deg, var(--ss-green), var(--ss-amber) 75%, var(--ss-red)); transition: width 60ms linear; }
.ss-tk-grid { padding: 2px 6px 6px; font: 13px/1.35 var(--ss-mono-font); color: var(--ss-ink); }
.ss-tk .ss-tk-grid:focus-visible { outline: 2px solid var(--ss-phosphor-dim); outline-offset: -2px; }
.ss-tk-row.is-beat { background: rgba(255, 255, 255, .03); }
.ss-tk-row.is-bar { background: color-mix(in srgb, var(--ss-phosphor) 6%, transparent); }
.ss-tk-row.is-cursor-row { background: rgba(255, 255, 255, .08); }
.ss-tk-row.is-play { background: color-mix(in srgb, var(--ss-amber) 22%, transparent); box-shadow: inset 2px 0 0 var(--ss-amber); }
.ss-tk-rownum { color: var(--ss-amber); opacity: .75; }
.ss-tk-row.is-bar .ss-tk-rownum { opacity: 1; }
.ss-tk-cell { display: flex; gap: .6ch; padding: 0 .5ch; border-left: 1px solid var(--ss-cut); white-space: pre; cursor: cell; }
.ss-tk-cell.is-sel { background: color-mix(in srgb, var(--ss-phosphor) 20%, transparent); }
.ss-tk-f-sample { color: var(--ss-amber); }
.ss-tk-f-effect, .ss-tk-f-param { color: var(--ss-phosphor); }
.ss-tk-f.is-dim { color: var(--ss-ink-faint); }
.ss-tk-f.is-cursor { --ss-tk-cur: rgba(255, 255, 255, .22); border-radius: 2px; background: var(--ss-tk-cur); }
.ss-tk-editor.is-edit .ss-tk-f.is-cursor { --ss-tk-cur: color-mix(in srgb, var(--ss-red) 60%, transparent); }
:is(.ss-tk-f-sample, .ss-tk-f-param).is-cursor[data-digit="0"] { background: linear-gradient(90deg, var(--ss-tk-cur) 50%, transparent 50%); }
:is(.ss-tk-f-sample, .ss-tk-f-param).is-cursor[data-digit="1"] { background: linear-gradient(90deg, transparent 50%, var(--ss-tk-cur) 50%); }
.ss-tk-editor.is-edit .ss-tk-gridwrap { border-color: color-mix(in srgb, var(--ss-red) 50%, var(--ss-cut)); }

.ss-tk-drawer-tabs { display: flex; align-items: center; gap: 4px; padding: 5px 6px; }
.ss-tk-drawer-toggle { margin-left: auto; }
.ss-tk-drawer-body { min-height: 120px; max-height: 38vh; overflow: auto; padding: 8px 10px 10px; border-top: 1px solid var(--ss-cut); }
.ss-tk-fxref { display: grid; grid-template-columns: max-content 1fr; gap: 3px 14px; margin: 0; font-size: 12px; }
.ss-tk-fxref dt { font: 13px var(--ss-mono-font); color: var(--ss-phosphor); }
.ss-tk-fxref dd { margin: 0; color: var(--ss-ink-soft); }

@media (max-width: 980px) {
  .ss-tk-body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(240px, 1fr) auto; overflow: auto; }
  .ss-tk-side { max-height: 220px; }
}
@media (prefers-reduced-motion: reduce) {
  .ss-tk-vu > i { transition: none; }
  .ss-tk-banner[data-tk-tone="loading"] > span::after { animation: none; }
}
```

- [ ] **Step 2: Check for external loads**

Run: `Select-String -Path ui\css\desktop-app-synth-studio-tracker.css -Pattern 'url\(|@import|http' | Measure-Object | Select-Object -ExpandProperty Count`
Expected: `0`.

- [ ] **Step 3: Graph check before commit**

Run: `git add ui/css/desktop-app-synth-studio-tracker.css; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 4: Commit**

Run: `git commit -m "style(tracker): add the tracker editor stylesheet" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 6: Bundle and lazy asset registration

**Files:**
- Modify: `scripts/test-synth-studio-registration.mjs` (lines 29 and 45)
- Modify: `ui/js/desktop/core/module-loader.js` (lines 401-402)
- Modify: `scripts/build-ui-bundles.js` (after line 150)
- Create (generated): `ui/js/desktop/bundles/synth-studio-tracker.bundle.js`

- [ ] **Step 1: Write the failing assertions**

In `scripts/test-synth-studio-registration.mjs`, after line 29 (`assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-rb338.css'));`) insert:

```js
assert.ok(assets.styles.includes('/css/desktop-app-synth-studio-tracker.css'));
```

Replace line 45

```js
  '/js/desktop/apps/synth-studio-rb338-model.js', '/js/desktop/apps/synth-studio-rb338-host.js', '/js/desktop/bundles/synth-studio-rb338.bundle.js',
```

with

```js
  '/js/desktop/apps/synth-studio-rb338-model.js', '/js/desktop/apps/synth-studio-rb338-host.js', '/js/desktop/bundles/synth-studio-rb338.bundle.js',
  '/js/desktop/apps/synth-studio-tracker-abi.js', '/js/desktop/apps/synth-studio-tracker-model.js', '/js/desktop/apps/synth-studio-tracker-host.js', '/js/desktop/bundles/synth-studio-tracker.bundle.js',
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-registration.mjs`
Expected: `AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:` pointing at the tracker stylesheet assertion.

- [ ] **Step 3: Register the assets**

In `ui/js/desktop/core/module-loader.js` line 401, replace

```js
          styles: appStyles('/css/desktop-app-synth-studio.css', '/css/desktop-app-synth-studio-modern.css', '/css/desktop-app-synth-studio-rb338.css'),
```

with

```js
          styles: appStyles('/css/desktop-app-synth-studio.css', '/css/desktop-app-synth-studio-modern.css', '/css/desktop-app-synth-studio-rb338.css', '/css/desktop-app-synth-studio-tracker.css'),
```

In line 402, replace the text `'/js/desktop/bundles/synth-studio-rb338.bundle.js', '/js/desktop/apps/synth-studio.js']` with:

```js
'/js/desktop/bundles/synth-studio-rb338.bundle.js', '/js/desktop/apps/synth-studio-tracker-abi.js', '/js/desktop/apps/synth-studio-tracker-model.js', '/js/desktop/apps/synth-studio-tracker-host.js', '/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio.js']
```

In `scripts/build-ui-bundles.js`, directly after line 150 (the `},` that closes the `synth-studio-rb338.bundle.js` entry) insert:

```js
{
  out: 'ui/js/desktop/bundles/synth-studio-tracker.bundle.js',
  parts: [
    'ui/js/desktop/apps/synth-studio-tracker-files.js',
    'ui/js/desktop/apps/synth-studio-tracker-keys.js',
    'ui/js/desktop/apps/synth-studio-tracker-lists.js',
    'ui/js/desktop/apps/synth-studio-tracker-editor.js',
    'ui/js/desktop/apps/synth-studio-tracker.js'
  ]
},
```

Plans 3 and 4 insert their files directly above `'ui/js/desktop/apps/synth-studio-tracker.js'`.

- [ ] **Step 4: Build the bundles**

Run: `npm run build:ui; git status --short`
Expected: the build exits 0. `git status --short` lists `?? ui/js/desktop/bundles/synth-studio-tracker.bundle.js` and the three modified files from this task, and nothing else. If other bundles show up as modified, leave them unstaged and mention it in the task report.

- [ ] **Step 5: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-registration.mjs; npm run check:ui`
Expected: `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`, then `check:ui` exits 0.

- [ ] **Step 6: Graph check before commit**

Run: `git add scripts/test-synth-studio-registration.mjs ui/js/desktop/core/module-loader.js scripts/build-ui-bundles.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these four files, with `partial` and `truncated` false.

- [ ] **Step 7: Commit**

Run: `git commit -m "build(tracker): bundle the tracker UI and register its assets" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 7: Tracker tab in Synth Studio

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-workspace.js` (lines 3, 4, after 122, after 194, 320, 322)
- Modify: `ui/js/desktop/apps/synth-studio.js` (lines 54, 56, 190, 196, 205, after 210, 211, 824, 842, 1321, after 1336, 1349, 1373, 1377)
- Modify: `ui/css/desktop-app-synth-studio-modern.css` (after line 402)

Line numbers refer to the files before this task. Match the quoted text when applying an edit, because earlier inserts shift the numbers.

- [ ] **Step 1: Impact analysis for the workspace `create`**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .`
Many symbols are named `create`. Read the entry for `ui/js/desktop/apps/synth-studio-workspace.js`. Expected caller: `render` in `ui/js/desktop/apps/synth-studio.js` (line 185). Report the risk level. If it is HIGH or CRITICAL, warn before you edit. If it is UNKNOWN, or the file does not resolve, confirm the callers with `Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioWorkspace\.create'`. Expected: exactly one hit, `synth-studio.js:185`.

- [ ] **Step 2: Impact analysis for the `synth-studio.js` functions**

Run, one at a time:
`node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "render" --direction upstream --repo .`
`node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "ensureRb338" --direction upstream --repo .`
`node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "play" --direction upstream --repo .`
`node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "stop" --direction upstream --repo .`
For each one, read the entry whose file is `ui/js/desktop/apps/synth-studio.js`. Report callers and risk, and warn on HIGH/CRITICAL. Expected:
- `render` is called through `window.SynthStudioApp.render` from `ui/js/desktop/core/menus-and-routing.js:1620` (and its copy in `main.bundle.js`).
- `ensureRb338`, `play` and `stop` are closures inside `render`, called only from inside `synth-studio.js`.

If any result is UNKNOWN or ambiguous, confirm by text search:
- `Select-String -Path ui\js\desktop\core\menus-and-routing.js -Pattern 'SynthStudioApp\.render'` (expected: 1 hit)
- `Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern 'ensureRb338\(|[^.\w]play\(|[^.\w]stop\('` (all hits are inside `synth-studio.js`)

- [ ] **Step 3: Workspace mode and section**

In `ui/js/desktop/apps/synth-studio-workspace.js`:

Replace line 3 with:

```js
  const MODES = ['notes', 'sound', 'performance', 'mix', 'strudel', 'rb338', 'tracker'];
```

Replace line 4 with:

```js
  const MODE_NAME = { notes: 'arrange', sound: 'sound', performance: 'perform', mix: 'mix', strudel: 'strudel', rb338: 'rb338', tracker: 'tracker' };
```

After line 122 (`        let rbActive = false;`) insert:

```js
      const tracker = document.createElement('section');
      tracker.className = 'ss-tk-workbench';
      tracker.dataset.trackerPanel = '';
      tracker.hidden = true;
      root.insertBefore(tracker, root.querySelector('[data-midi-panel]') || root.querySelector('.ss-footer'));
      let tkActive = false;
```

After line 194 (the `}` that closes `if (rbOn !== rbActive) {`) insert:

```js
          const tkOn = view.panel === 'tracker';
          tracker.hidden = !tkOn;
          if (tkOn !== tkActive) {
              tkActive = tkOn;
              if (started && typeof options.onTracker === 'function') options.onTracker(tkOn);
          }
```

Replace line 320 (`            rb338,`) with:

```js
          rb338,
          tracker,
```

Replace line 322 (`            isRb338: () => rbActive,`) with:

```js
          isRb338: () => rbActive,
          isTracker: () => tkActive,
```

- [ ] **Step 4: `synth-studio.js` wiring**

In `ui/js/desktop/apps/synth-studio.js`:

Line 54: replace `rb338: 'shortcuts_rb338' };` with `rb338: 'shortcuts_rb338', tracker: 'shortcuts_tracker' };`.

Line 56: replace with

```js
      let workspace, composer, stage, strudel, rb338, tracker, parameterGesture = null;
```

Line 190: replace

```js
          onRb338: active => { if (active) ensureRb338(); rb338?.activate?.(active); }
```

with

```js
          onRb338: active => { if (active) ensureRb338(); rb338?.activate?.(active); },
          onTracker: active => { if (active) ensureTracker(); tracker?.activate?.(active); }
```

Line 196: replace

```js
          beforePlay: () => { rb338?.stop?.(); generation++; composer?.stop(); if (playing) stop(); else { audio.stop(); panic(); } },
```

with

```js
          beforePlay: () => { rb338?.stop?.(); tracker?.stop?.(); generation++; composer?.stop(); if (playing) stop(); else { audio.stop(); panic(); } },
```

Line 205: replace

```js
                  beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); if (playing) stop(); else { audio.stop(); panic(); } },
```

with

```js
                  beforePlay: () => { generation++; strudel?.stop(); tracker?.stop?.(); composer?.stop(); if (playing) stop(); else { audio.stop(); panic(); } },
```

Replace line 211 (`        if (workspace.isRb338?.()) ensureRb338()?.activate?.(true, { restored: true });`) with:

```js
      if (workspace.isRb338?.()) ensureRb338()?.activate?.(true, { restored: true });
      function ensureTracker() {
          if (!tracker && !disposed && window.SynthStudioTracker) {
              tracker = window.SynthStudioTracker.create(workspace.tracker, {
                  tr, esc, signal, root, windowId: id, notice, blocked, readonly, ctx,
                  confirm: (title, text) => ctx.confirmDialog?.(title, text),
                  beforePlay: () => { generation++; strudel?.stop(); composer?.stop(); rb338?.stop?.(); if (playing) stop(); else { audio.stop(); panic(); } },
                  sendToArrange
              });
          }
          return tracker;
      }
      if (workspace.isTracker?.()) ensureTracker()?.activate?.(true, { restored: true });
```

Line 824: replace `            strudel?.stop(); rb338?.stop?.();` with `            strudel?.stop(); rb338?.stop?.(); tracker?.stop?.();`.

Line 842: replace `            strudel?.stop(); generation++;` with `            strudel?.stop(); tracker?.stop?.(); generation++;`.

Line 1321: replace with

```js
      const MODE_KEYS = { '1': 'notes', '2': 'sound', '3': 'performance', '4': 'mix', '5': 'strudel', '6': 'rb338', '7': 'tracker' };
```

After line 1336 (`            if (workspace.isRb338?.()) { … return; }`) insert:

```js
          // The Tracker panel owns the keyboard, including Ctrl+S, while its tab is shown.
          if (workspace.isTracker?.()) return;
```

Line 1349: replace `if (storage.state.dirty || rb338?.isModified?.())` with `if (storage.state.dirty || rb338?.isModified?.() || tracker?.isModified?.())`.

Line 1373: replace `rb338?.dispose?.(); rbRelease?.();` with `rb338?.dispose?.(); tracker?.dispose?.(); rbRelease?.();`.

Line 1377: replace `            editor, storage, stage, audio` with:

```js
          editor, storage, stage, audio,
          tracker: () => tracker
```

- [ ] **Step 5: Transport hiding**

In `ui/css/desktop-app-synth-studio-modern.css`, after line 402 (`.ss-app[data-mode=rb338] .ss-rb338-workbench:not([hidden]) { … }`) insert:

```css
.ss-app[data-mode=tracker] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }
.ss-app .ss-tk-workbench { display: none; }
.ss-app[data-mode=tracker] .ss-tk-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }
```

- [ ] **Step 6: Verify**

Run: `node --check ui/js/desktop/apps/synth-studio.js; node --check ui/js/desktop/apps/synth-studio-workspace.js; node scripts/test-synth-studio-registration.mjs; npm run test:synth-studio`
Expected: both syntax checks print nothing. The registration test prints its pass line. `test:synth-studio` exits 0 with `synth-studio-tracker: all checks passed` as its last line.

- [ ] **Step 7: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-workspace.js ui/js/desktop/apps/synth-studio.js ui/css/desktop-app-synth-studio-modern.css; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these three files. The changed symbols are `create` (workspace) and `render` (synth-studio.js, including its closures). `partial` and `truncated` are false.

- [ ] **Step 8: Commit**

Run: `git commit -m "feat(tracker): add the Tracker tab to Synth Studio" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 8: Translations in 16 languages

**Files:**
- Modify: `ui/lang/desktop/cs.json`, `da.json`, `de.json`, `el.json`, `en.json`, `es.json`, `fr.json`, `hi.json`, `it.json`, `ja.json`, `nl.json`, `no.json`, `pl.json`, `pt.json`, `sv.json`, `zh.json`
- Temporary (outside the repo): `C:\disposable\tracker\p2b-i18n.json`, `C:\disposable\tracker\p2b-merge-i18n.mjs`

The files are flat JSON with 2-space indentation, keys like `"synthStudio.mode_rb338": "RB-338"`, and literal UTF-8 text with no `\u` escapes.

- [ ] **Step 1: Write the translation data**

Create `C:\disposable\tracker\p2b-i18n.json`. It is one object with 16 language objects. Each language object has exactly the 131 keys below, without the `synthStudio.` prefix. The `en` and `de` objects are complete as shown. For `cs`, `da`, `el`, `es`, `fr`, `hi`, `it`, `ja`, `nl`, `no`, `pl`, `pt`, `sv` and `zh`, write real translations of exactly these keys, never English copies. Keep these unchanged:
- placeholders `{name}`, `{engine}`, `{engines}`, `{time}`, `{n}`;
- effect notation (`xx`, `x`, `y`, `00–40`, `E0x–EFx`);
- the names and labels `ProTracker`, `libopenmpt`, `MOD`, `M.K.`, `M!K!`, `A500`, `MIDI`, `Web MIDI`, `BPM`, `WAV`, `Alt+1–7`, `Ctrl+Z`, `Esc`, `Z–M / Q–P`.

`mode_tracker` stays `Tracker` wherever the language uses that loan word (it does in all 16).

```json
{
"en": {
  "mode_tracker": "Tracker",
  "shortcuts_tracker": "Esc: edit mode · Z–M / Q–P: notes · Space: play/stop · Shift+Space: pattern · Ctrl+Z: undo · Alt+1–7: views",
  "tk_loading": "Loading the tracker engine…",
  "tk_audio_blocked": "Audio is blocked by the browser. Click the panel to enable sound.",
  "tk_retry": "Retry",
  "tk_err_engine": "The {engine} engine could not be loaded. The rest of Synth Studio keeps working.",
  "tk_err_crash": "The tracker engine stopped unexpectedly.",
  "tk_err_audio": "Audio output could not be started.",
  "tk_err_file": "The file could not be read or written.",
  "tk_new": "New",
  "tk_open": "Open",
  "tk_save": "Save",
  "tk_save_as": "Save as",
  "tk_upload": "Upload",
  "tk_download": "Download",
  "tk_export_wav": "Export WAV",
  "tk_export_song": "Whole song",
  "tk_export_pattern": "Current pattern",
  "tk_exporting": "Rendering WAV…",
  "tk_err_export": "The WAV export failed.",
  "tk_view": "View",
  "tk_view_editor": "Editor",
  "tk_view_player": "Player",
  "tk_untitled": "untitled",
  "tk_unsaved": "Unsaved changes",
  "tk_saved": "Saved {name}.",
  "tk_err_save": "The module could not be saved.",
  "tk_replace_confirm": "Replace the current module? Unsaved changes are lost.",
  "tk_err_open": "{name} could not be opened. Tried: {engines}.",
  "tk_engine_editor": "ProTracker MOD editor (libopenmpt)",
  "tk_draft_title": "Restore tracker draft",
  "tk_draft_restore": "An unsaved draft of {name} from {time} was found. Restore it?",
  "tk_draft_restored": "Draft restored.",
  "tk_err_draft": "The draft could not be restored.",
  "tk_drawer": "Tools",
  "tk_drawer_open": "Show tools",
  "tk_drawer_close": "Hide tools",
  "tk_transport": "Transport",
  "tk_play_song": "Play song",
  "tk_play_pattern": "Play pattern",
  "tk_stop": "Stop",
  "tk_edit_mode": "Edit",
  "tk_record_hint": "Edit mode (Esc): typed notes are written into the pattern",
  "tk_pos": "Pos",
  "tk_pat": "Pat",
  "tk_row": "Row",
  "tk_speed": "Speed",
  "tk_bpm": "BPM",
  "tk_edit_step": "Step",
  "tk_octave": "Octave",
  "tk_octave_down": "Octave down",
  "tk_octave_up": "Octave up",
  "tk_amiga": "Amiga",
  "tk_filter_off": "No filter",
  "tk_stereo": "Stereo",
  "tk_volume_master": "Volume",
  "tk_follow": "Follow",
  "tk_midi": "MIDI",
  "tk_undo": "Undo",
  "tk_redo": "Redo",
  "tk_midi_connected": "MIDI input {name} connected.",
  "tk_midi_none": "No MIDI input found.",
  "tk_midi_denied": "MIDI access was denied.",
  "tk_midi_unsupported": "This browser does not support Web MIDI.",
  "tk_pattern": "Pattern",
  "tk_mute_ch": "Mute channel {n}",
  "tk_solo_ch": "Solo channel {n}",
  "tk_orders": "Order list",
  "tk_song_name": "Song name",
  "tk_channels": "Channels",
  "tk_length": "Length",
  "tk_restart": "Restart",
  "tk_order_insert": "Insert",
  "tk_order_delete": "Delete",
  "tk_order_duplicate": "Duplicate",
  "tk_order_pattern_down": "Previous pattern number",
  "tk_order_pattern_up": "Next pattern number",
  "tk_err_orders_full": "The order list is full (128 positions).",
  "tk_samples": "Samples",
  "tk_sample_name": "Name",
  "tk_volume": "Volume",
  "tk_finetune": "Finetune",
  "tk_loop_start": "Loop start",
  "tk_loop_length": "Loop length",
  "tk_sample_length": "Length",
  "tk_bytes": "{n} bytes",
  "tk_fx_reference": "Effect reference",
  "tk_err_edit": "The change could not be applied.",
  "tk_err_unsupported_format": "This file is not a ProTracker MOD.",
  "tk_err_truncated": "The module file is truncated.",
  "tk_err_too_many_channels": "The editor supports 4, 6 or 8 channels.",
  "tk_err_too_many_patterns": "No more patterns allowed (64 for M.K., 100 for M!K!).",
  "tk_err_sample_too_long": "Samples can be at most 131,070 bytes long.",
  "tk_err_bad_value": "The value is out of range.",
  "tk_err_pattern_in_use": "The pattern is still used in the order list.",
  "tk_err_order_pattern_missing": "The order list names a pattern that does not exist.",
  "tk_err_unreferenced_pattern": "A pattern is not in the order list and cannot be saved while all 128 positions are used.",
  "tk_err_no_free_effect": "Row 0 has no free effect column for the speed or BPM command.",
  "tk_err_file_too_large": "The file is larger than 4 MiB.",
  "tk_fx_0": "Arpeggio: cycles note, note + x and note + y semitones on each tick",
  "tk_fx_1": "Portamento up: raises the pitch by xx per tick",
  "tk_fx_2": "Portamento down: lowers the pitch by xx per tick",
  "tk_fx_3": "Tone portamento: slides to the note at speed xx",
  "tk_fx_4": "Vibrato: speed x, depth y",
  "tk_fx_5": "Tone portamento continues, plus volume slide x up / y down",
  "tk_fx_6": "Vibrato continues, plus volume slide x up / y down",
  "tk_fx_7": "Tremolo: volume vibrato with speed x, depth y",
  "tk_fx_8": "Panning 00–FF (ignored by ProTracker, used by other players)",
  "tk_fx_9": "Sample offset: starts the sample at xx × 256 bytes",
  "tk_fx_a": "Volume slide: x up or y down per tick",
  "tk_fx_b": "Position jump: continues at order xx",
  "tk_fx_c": "Set volume 00–40",
  "tk_fx_d": "Pattern break: next order, starting at row x × 10 + y",
  "tk_fx_e": "Extended commands E0x–EFx (see below)",
  "tk_fx_f": "Set speed 01–1F (ticks per row) or tempo 20–FF (BPM)",
  "tk_fx_e0": "Amiga filter: 0 on, 1 off",
  "tk_fx_e1": "Fine portamento up by x",
  "tk_fx_e2": "Fine portamento down by x",
  "tk_fx_e3": "Glissando control: 0 off, 1 on",
  "tk_fx_e4": "Vibrato waveform: 0 sine, 1 ramp, 2 square (+4: no retrigger)",
  "tk_fx_e5": "Set finetune x",
  "tk_fx_e6": "Pattern loop: 0 sets the start, x repeats x times",
  "tk_fx_e7": "Tremolo waveform: 0 sine, 1 ramp, 2 square (+4: no retrigger)",
  "tk_fx_e8": "Unused (some players: coarse panning)",
  "tk_fx_e9": "Retrigger the note every x ticks",
  "tk_fx_ea": "Fine volume slide up by x",
  "tk_fx_eb": "Fine volume slide down by x",
  "tk_fx_ec": "Note cut after x ticks",
  "tk_fx_ed": "Note delay by x ticks",
  "tk_fx_ee": "Pattern delay: repeats the row x times",
  "tk_fx_ef": "Invert loop (funk repeat) at speed x"
},
"de": {
  "mode_tracker": "Tracker",
  "shortcuts_tracker": "Esc: Editiermodus · Z–M / Q–P: Noten · Leertaste: Start/Stopp · Umschalt+Leertaste: Pattern · Ctrl+Z: Rückgängig · Alt+1–7: Bereiche",
  "tk_loading": "Tracker-Engine wird geladen…",
  "tk_audio_blocked": "Der Browser blockiert die Audioausgabe. Klicke auf das Panel, um den Ton zu aktivieren.",
  "tk_retry": "Erneut versuchen",
  "tk_err_engine": "Die Engine {engine} konnte nicht geladen werden. Der Rest von Synth Studio funktioniert weiter.",
  "tk_err_crash": "Die Tracker-Engine wurde unerwartet beendet.",
  "tk_err_audio": "Die Audioausgabe konnte nicht gestartet werden.",
  "tk_err_file": "Die Datei konnte nicht gelesen oder geschrieben werden.",
  "tk_new": "Neu",
  "tk_open": "Öffnen",
  "tk_save": "Speichern",
  "tk_save_as": "Speichern unter",
  "tk_upload": "Hochladen",
  "tk_download": "Herunterladen",
  "tk_export_wav": "WAV exportieren",
  "tk_export_song": "Ganzer Song",
  "tk_export_pattern": "Aktuelles Pattern",
  "tk_exporting": "WAV wird berechnet…",
  "tk_err_export": "Der WAV-Export ist fehlgeschlagen.",
  "tk_view": "Ansicht",
  "tk_view_editor": "Editor",
  "tk_view_player": "Player",
  "tk_untitled": "unbenannt",
  "tk_unsaved": "Ungespeicherte Änderungen",
  "tk_saved": "{name} gespeichert.",
  "tk_err_save": "Das Modul konnte nicht gespeichert werden.",
  "tk_replace_confirm": "Aktuelles Modul ersetzen? Ungespeicherte Änderungen gehen verloren.",
  "tk_err_open": "{name} konnte nicht geöffnet werden. Versucht: {engines}.",
  "tk_engine_editor": "ProTracker-MOD-Editor (libopenmpt)",
  "tk_draft_title": "Tracker-Entwurf wiederherstellen",
  "tk_draft_restore": "Ein ungespeicherter Entwurf von {name} vom {time} wurde gefunden. Wiederherstellen?",
  "tk_draft_restored": "Entwurf wiederhergestellt.",
  "tk_err_draft": "Der Entwurf konnte nicht wiederhergestellt werden.",
  "tk_drawer": "Werkzeuge",
  "tk_drawer_open": "Werkzeuge zeigen",
  "tk_drawer_close": "Werkzeuge ausblenden",
  "tk_transport": "Transport",
  "tk_play_song": "Song abspielen",
  "tk_play_pattern": "Pattern abspielen",
  "tk_stop": "Stopp",
  "tk_edit_mode": "Edit",
  "tk_record_hint": "Editiermodus (Esc): gespielte Noten werden ins Pattern geschrieben",
  "tk_pos": "Pos",
  "tk_pat": "Pat",
  "tk_row": "Zeile",
  "tk_speed": "Speed",
  "tk_bpm": "BPM",
  "tk_edit_step": "Schritt",
  "tk_octave": "Oktave",
  "tk_octave_down": "Oktave runter",
  "tk_octave_up": "Oktave hoch",
  "tk_amiga": "Amiga",
  "tk_filter_off": "Kein Filter",
  "tk_stereo": "Stereo",
  "tk_volume_master": "Lautstärke",
  "tk_follow": "Folgen",
  "tk_midi": "MIDI",
  "tk_undo": "Rückgängig",
  "tk_redo": "Wiederholen",
  "tk_midi_connected": "MIDI-Eingang {name} verbunden.",
  "tk_midi_none": "Kein MIDI-Eingang gefunden.",
  "tk_midi_denied": "Der MIDI-Zugriff wurde verweigert.",
  "tk_midi_unsupported": "Dieser Browser unterstützt kein Web MIDI.",
  "tk_pattern": "Pattern",
  "tk_mute_ch": "Kanal {n} stummschalten",
  "tk_solo_ch": "Kanal {n} solo",
  "tk_orders": "Order-Liste",
  "tk_song_name": "Songname",
  "tk_channels": "Kanäle",
  "tk_length": "Länge",
  "tk_restart": "Neustart",
  "tk_order_insert": "Einfügen",
  "tk_order_delete": "Löschen",
  "tk_order_duplicate": "Duplizieren",
  "tk_order_pattern_down": "Vorherige Patternnummer",
  "tk_order_pattern_up": "Nächste Patternnummer",
  "tk_err_orders_full": "Die Order-Liste ist voll (128 Positionen).",
  "tk_samples": "Samples",
  "tk_sample_name": "Name",
  "tk_volume": "Lautstärke",
  "tk_finetune": "Feinstimmung",
  "tk_loop_start": "Loop-Start",
  "tk_loop_length": "Loop-Länge",
  "tk_sample_length": "Länge",
  "tk_bytes": "{n} Bytes",
  "tk_fx_reference": "Effektreferenz",
  "tk_err_edit": "Die Änderung konnte nicht übernommen werden.",
  "tk_err_unsupported_format": "Diese Datei ist kein ProTracker-MOD.",
  "tk_err_truncated": "Die Moduldatei ist unvollständig.",
  "tk_err_too_many_channels": "Der Editor unterstützt 4, 6 oder 8 Kanäle.",
  "tk_err_too_many_patterns": "Keine weiteren Patterns möglich (64 bei M.K., 100 bei M!K!).",
  "tk_err_sample_too_long": "Samples dürfen höchstens 131.070 Bytes lang sein.",
  "tk_err_bad_value": "Der Wert liegt außerhalb des gültigen Bereichs.",
  "tk_err_pattern_in_use": "Das Pattern wird noch in der Order-Liste verwendet.",
  "tk_err_order_pattern_missing": "Die Order-Liste nennt ein Pattern, das es nicht gibt.",
  "tk_err_unreferenced_pattern": "Ein Pattern steht nicht in der Order-Liste und kann nicht gespeichert werden, solange alle 128 Positionen belegt sind.",
  "tk_err_no_free_effect": "Zeile 0 hat keine freie Effektspalte für den Speed- oder BPM-Befehl.",
  "tk_err_file_too_large": "Die Datei ist größer als 4 MiB.",
  "tk_fx_0": "Arpeggio: wechselt pro Tick zwischen Note, Note + x und Note + y Halbtönen",
  "tk_fx_1": "Portamento hoch: hebt die Tonhöhe pro Tick um xx",
  "tk_fx_2": "Portamento runter: senkt die Tonhöhe pro Tick um xx",
  "tk_fx_3": "Tonportamento: gleitet mit Tempo xx zur Note",
  "tk_fx_4": "Vibrato: Tempo x, Tiefe y",
  "tk_fx_5": "Tonportamento läuft weiter, dazu Lautstärkerampe x hoch / y runter",
  "tk_fx_6": "Vibrato läuft weiter, dazu Lautstärkerampe x hoch / y runter",
  "tk_fx_7": "Tremolo: Lautstärkevibrato mit Tempo x, Tiefe y",
  "tk_fx_8": "Panorama 00–FF (ProTracker ignoriert es, andere Player nutzen es)",
  "tk_fx_9": "Sample-Offset: startet das Sample bei xx × 256 Bytes",
  "tk_fx_a": "Lautstärkerampe: pro Tick x hoch oder y runter",
  "tk_fx_b": "Positionssprung: weiter bei Order xx",
  "tk_fx_c": "Lautstärke setzen 00–40",
  "tk_fx_d": "Pattern-Abbruch: nächste Order ab Zeile x × 10 + y",
  "tk_fx_e": "Erweiterte Befehle E0x–EFx (siehe unten)",
  "tk_fx_f": "Speed 01–1F (Ticks pro Zeile) oder Tempo 20–FF (BPM) setzen",
  "tk_fx_e0": "Amiga-Filter: 0 an, 1 aus",
  "tk_fx_e1": "Feines Portamento hoch um x",
  "tk_fx_e2": "Feines Portamento runter um x",
  "tk_fx_e3": "Glissando: 0 aus, 1 an",
  "tk_fx_e4": "Vibrato-Wellenform: 0 Sinus, 1 Rampe, 2 Rechteck (+4: kein Neustart)",
  "tk_fx_e5": "Finetune x setzen",
  "tk_fx_e6": "Pattern-Schleife: 0 setzt den Start, x wiederholt x-mal",
  "tk_fx_e7": "Tremolo-Wellenform: 0 Sinus, 1 Rampe, 2 Rechteck (+4: kein Neustart)",
  "tk_fx_e8": "Unbenutzt (manche Player: grobes Panorama)",
  "tk_fx_e9": "Note alle x Ticks neu anschlagen",
  "tk_fx_ea": "Feine Lautstärkerampe hoch um x",
  "tk_fx_eb": "Feine Lautstärkerampe runter um x",
  "tk_fx_ec": "Note nach x Ticks abschneiden",
  "tk_fx_ed": "Note um x Ticks verzögern",
  "tk_fx_ee": "Pattern-Verzögerung: wiederholt die Zeile x-mal",
  "tk_fx_ef": "Loop invertieren (Funk Repeat) mit Tempo x"
}
}
```

Add the objects `"cs"`, `"da"`, `"el"`, `"es"`, `"fr"`, `"hi"`, `"it"`, `"ja"`, `"nl"`, `"no"`, `"pl"`, `"pt"`, `"sv"` and `"zh"` with the same 131 keys, translated.

- [ ] **Step 2: Write the merge script**

Create `C:\disposable\tracker\p2b-merge-i18n.mjs`:

```js
// Merges {lang: {key: text}} (keys without the 'synthStudio.' prefix) into ui/lang/desktop/<lang>.json
// and moves the Synth Studio shortcut hints from Alt+1–6 to Alt+1–7. Refuses files whose formatting would change.
import fs from 'node:fs';
import path from 'node:path';

const [repo, dataFile] = process.argv.slice(2);
if (!repo || !dataFile) { console.error('usage: node p2b-merge-i18n.mjs <repo> <data.json>'); process.exit(2); }
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const DASH = String.fromCodePoint(0x2013);
const OLD = 'Alt+1' + DASH + '6', NEW = 'Alt+1' + DASH + '7';
const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
const keys = Object.keys(data.en || {});
if (keys.length !== 131) throw new Error('expected 131 English keys, got ' + keys.length);
for (const lang of LANGS) {
  const add = data[lang];
  if (!add) throw new Error('missing language ' + lang);
  const missing = keys.filter(k => typeof add[k] !== 'string' || !add[k].trim());
  const extra = Object.keys(add).filter(k => !keys.includes(k));
  if (missing.length || extra.length) throw new Error(lang + ': missing [' + missing.join(', ') + '] extra [' + extra.join(', ') + ']');
}
for (const lang of LANGS) {
  const file = path.join(repo, 'ui', 'lang', 'desktop', lang + '.json');
  const raw = fs.readFileSync(file, 'utf8');
  const crlf = raw.includes('\r\n');
  const obj = JSON.parse(raw);
  if (JSON.stringify(obj, null, 2) + '\n' !== raw.replace(/\r\n/g, '\n')) throw new Error(file + ': formatting differs from JSON.stringify(obj, null, 2); merge this file by hand');
  let replaced = 0, added = 0;
  for (const k of Object.keys(obj)) {
      if (k.startsWith('synthStudio.') && typeof obj[k] === 'string' && obj[k].includes(OLD)) { obj[k] = obj[k].split(OLD).join(NEW); replaced++; }
  }
  for (const k of keys) { const full = 'synthStudio.' + k; if (!(full in obj)) added++; obj[full] = data[lang][k]; }
  const same = lang === 'en' ? 0 : keys.filter(k => data[lang][k] === data.en[k]).length;
  let text = JSON.stringify(obj, null, 2) + '\n';
  if (crlf) text = text.replace(/\n/g, '\r\n');
  fs.writeFileSync(file, text);
  console.log(lang + ': +' + added + ' keys, ' + replaced + ' shortcut hints, ' + same + ' values equal to English');
}
```

- [ ] **Step 3: Run the merge**

Run: `node C:\disposable\tracker\p2b-merge-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker C:\disposable\tracker\p2b-i18n.json`
Expected: 16 lines such as `de: +131 keys, 4 shortcut hints, 9 values equal to English`. Brand-like values (`Tracker`, `MIDI`, `BPM`, `Pos`, `Pat`, `Amiga`, `Stereo`) may equal English. If a language reports more than 12 equal values, review and translate the others, then run the step again.

- [ ] **Step 4: Check the shortcut hints**

Run: `(Select-String -Path ui\lang\desktop\*.json -Pattern 'Alt\+1.6').Count; (Select-String -Path ui\lang\desktop\*.json -Pattern 'Alt\+1.7').Count`
Expected: `0`, then `80` (4 updated hints plus `shortcuts_tracker`, in 16 files).

- [ ] **Step 5: Run the desktop i18n tests**

Run: `node scripts/test-synth-studio-registration.mjs; $env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '(?i)Desktop.*(I18n|Translation|Locale)' -count=1`
Expected:
- The registration test prints its pass line. It checks `synthStudio.*` key parity across all 16 locales.
- `go test` prints `ok` for the `ui` package, which confirms all desktop locale files still parse and keep their coverage.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only the 16 language files and no changed symbols, with `partial` and `truncated` false.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): translate the tracker editor into 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 9: Browser test and final verification

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go` (lines 22, 23, 48-51, after line 590)

- [ ] **Step 1: Impact analysis**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .`
Expected: no callers (it is a Go test entry point), risk LOW or UNKNOWN. If UNKNOWN, confirm with `Select-String -Path ui\*.go -Pattern 'TestDesktopSynthStudioBrowser'`. Expected: only its own declaration.

- [ ] **Step 2: Page assets and time budget**

In line 22, replace `<link rel="stylesheet" href="/css/desktop-app-synth-studio-rb338.css">` with
`<link rel="stylesheet" href="/css/desktop-app-synth-studio-rb338.css"><link rel="stylesheet" href="/css/desktop-app-synth-studio-tracker.css">`.

In line 23, replace `"/js/desktop/bundles/synth-studio-rb338.bundle.js", "/js/desktop/apps/synth-studio.js",` with:

```go
"/js/desktop/bundles/synth-studio-rb338.bundle.js", "/js/desktop/apps/synth-studio-tracker-abi.js", "/js/desktop/apps/synth-studio-tracker-model.js", "/js/desktop/apps/synth-studio-tracker-host.js", "/js/desktop/bundles/synth-studio-tracker.bundle.js", "/js/desktop/apps/synth-studio.js",
```

Replace lines 48-51 with:

```go
	// The page context carries one deadline for the whole run. The demo holds 138
	// clips and the responsive pass renders the arrangement twelve times, so the
	// budget has to cover the complete flow. The Tracker section adds a wasm
	// engine boot and an audible playback check.
	page := newSmokeBrowser(t).MustPage().Timeout(300 * time.Second)
```

- [ ] **Step 3: Write the Tracker section**

After line 590 (`	check("RB-338 demo menu loads the first demo", …)`) and before `	page.MustElement("[data-work-tab=notes]").MustClick()`, insert:

```go
	// ---- Tracker ----
	// libopenmpt runs in an AudioWorklet. A note typed on the ProTracker keyboard must reach the
	// MOD model and the running engine, and the pattern must play audibly.
	for _, asset := range []string{"/js/vendor/tracker/openmpt.wasm", "/js/desktop/apps/synth-studio-tracker-worklet.js", "/js/desktop/apps/synth-studio-tracker-abi.js"} {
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
	tkWait := func(name, js string) {
		deadline := time.Now().Add(30 * time.Second)
		for !page.MustEval(js).Bool() {
			if time.Now().After(deadline) {
				t.Fatalf("Tracker: %s timed out (state %s)", name, page.MustEval(`()=>document.querySelector('.ss-tk')?.dataset.tkState||'missing'`).Str())
			}
			time.Sleep(100 * time.Millisecond)
		}
	}
	tkKey := func(key, code string, vk int) {
		for _, typ := range []proto.InputDispatchKeyEventType{proto.InputDispatchKeyEventTypeKeyDown, proto.InputDispatchKeyEventTypeKeyUp} {
			if err := (proto.InputDispatchKeyEvent{Type: typ, Key: key, Code: code, WindowsVirtualKeyCode: vk}).Call(page); err != nil {
				t.Fatal(err)
			}
		}
	}
	check("Tracker tab is offered", `()=>!!document.querySelector('[data-work-tab=tracker]')`)
	page.MustElement("[data-work-tab=tracker]").MustClick()
	tkWait("engine boot", `()=>!!document.querySelector('.ss-tk[data-tk-ready]')||document.querySelector('.ss-tk')?.dataset.tkState==='error'`)
	check("Tracker engine is ready and the arrangement transport is hidden", `()=>fixtureErrors.length===0&&!!document.querySelector('.ss-tk[data-tk-ready]')&&document.querySelector('.ss-tk').dataset.tkView==='editor'&&[...document.querySelectorAll('.ss-transport')].every(e=>getComputedStyle(e).display==='none')`)
	page.MustEval(`async()=>{const M=SynthStudioTrackerModel,s=M.emptySong({channels:4}),pcm=new Int8Array(64);for(let i=0;i<64;i++)pcm[i]=i<32?100:-100;Object.assign(s.samples[0],{name:'square',pcm,volume:64,finetune:0,loopStart:0,loopLength:64});return await synthInstance().tracker().openBytes(M.serialize(s),'tk-browser.mod',{view:'editor'})}`)
	tkWait("editor reload", `()=>!!document.querySelector('.ss-tk[data-tk-ready]')&&synthInstance().tracker().song().samples[0].name==='square'`)
	page.MustElement(`.ss-tk [data-tk-cell][data-row="0"][data-ch="0"][data-field="note"]`).MustClick()
	tkKey("Escape", "Escape", 27)
	check("Esc switches the Tracker to edit mode", `()=>document.querySelector('.ss-tk [data-tk-action=record]').getAttribute('aria-pressed')==='true'`)
	tkKey("z", "KeyZ", 90)
	tkWait("note in the model", `()=>{const c=SynthStudioTrackerModel.decodeCell(synthInstance().tracker().song().patterns[0][0]);return c.note===13&&c.sample===1}`)
	tkWait("note in the engine", `async()=>{const l=synthInstance().tracker().live();if(!l)return false;const t=await l.patternText(0);return String(t[0][0]).startsWith('C-5')}`)
	check("the typed note shows in the grid", `()=>document.querySelector('.ss-tk [data-tk-cell][data-row="0"][data-ch="0"][data-field="note"]').textContent==='C-2'`)
	page.MustElement(".ss-tk [data-tk-action=play-pattern]").MustClick()
	tkWait("audible pattern playback", `()=>document.querySelector('.ss-tk').dataset.tkPeak==='1'`)
	check("Tracker plays without errors", `()=>fixtureErrors.length===0&&synthInstance().tracker().isPlaying()`)
	page.MustElement(".ss-tk [data-tk-action=stop]").MustClick()
	tkKey("Escape", "Escape", 27)
	check("Esc leaves edit mode", `()=>document.querySelector('.ss-tk [data-tk-action=record]').getAttribute('aria-pressed')==='false'`)
	// ---- Tracker end ----
```

- [ ] **Step 4: Run the browser test**

Run: `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`
Expected: `ok` for the `ui` package. On failure, the `Tracker: <name> timed out (state …)` message names the step. `state error` means the engine did not boot: check `fixtureErrors` and the host asset URLs.

- [ ] **Step 5: Final verification**

Run: `npm run test:synth-studio; node scripts/test-synth-studio-registration.mjs; npm run check:ui; $env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1`
Expected:
- `test:synth-studio` ends with `synth-studio-tracker: all checks passed`.
- The registration test prints its pass line.
- `check:ui` exits 0.
- The external-asset guard prints `ok` for the `ui` package.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/desktop_synth_studio_browser_test.go; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with the changed symbol `TestDesktopSynthStudioBrowser`. `partial` and `truncated` are false.

- [ ] **Step 7: Commit**

Run: `git commit -m "test(tracker): browser test for the Tracker tab" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
