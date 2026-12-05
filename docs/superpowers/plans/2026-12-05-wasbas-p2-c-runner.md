# WasBas P2 — Part C: Runner (browser runtime + IDE run controller)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run compiled WasBas programs in the browser. The runner shows a 16-colour text console with keyboard input, real `Sleep` and `Timer`, an in-console line editor for `Input`, and Stop. An IDE-side controller builds the project, owns the sandboxed runner iframe and reports output, status and exit to the app. Scope: Part 0 §6.2–§6.4, §7, P2-8, P2-9, P2-16.

**Architecture:**
- **`console.js` (C1)** stays DOM-free and shared with Node. It gains two fields:
  - `screen.attrs`: one `Uint8Array(width)` per text row, each cell `(bg << 4) | fg`. It is kept in step by `clear` (also used by `cls` and `width`), the scroll in `newline` and `put`. Cleared and scrolled-in rows take the current colours.
  - `screen.version`: a counter that every mutation increments.
  
  The text model, the stream, `render()` and `stdout()` do not change. Go `host/screen.go` is untouched.
- **`screen-view.js` (C2)** is browser-only and DOM-free at load.
  - `WasBasRuntime.createScreenView(element)` returns `{render(screen, inputState), palette, measure(), fit()}`.
  - It draws one `.wb-row` per text row, made of runs `<span class="wb-a-<fg>-<bg>">`. That class is the span's only class: CSS picks the text colour by the class prefix and the background by the class suffix, so 32 rules replace 256.
  - The block cursor is the inverted cell and carries `data-cursor`.
  - Pure helpers on `WasBasRuntime`: `keyCodeUnits`, `lineEditKey`, `rowRuns`, `inputOverlay`, `attrClass`, `fitFontSize`, `screenPalette`.
- **`runner.js` (C3)** is browser-only.
  - `WasBasRuntime.createRunnerSession(env)` returns `{ready(), handle(msg), keydown(event)}`.
  - `env` = `{post, view, now, localSeconds, tick, frame, wait, focus, instantiate?}`. Every browser API comes through `env`, so a session runs in Node under a fake env.
  - `boot()` wires `env` to the page (`MessageChannel` tick, `requestAnimationFrame`, `setTimeout`, `performance.now`, local time). It runs only when `document` exists.
  - Also exported: `checkRunnerMessage(msg)` and `runnerExitInfo(err, debugMap)`.
  - **Driver:** it works like `node-host.mjs:runModule`, but:
    - `wb.slice` suspends after 8 ms since the last yield;
    - `Sleep ms ≥ 0` uses `wait(ms)`;
    - `Sleep < 0` waits for the next key, and that key still goes into the queue;
    - `Input` opens the line editor; submitting pushes the line into `host.stdin` and calls `host.perform()`, which is the P1 echo plus the stored result;
    - Stop ends the run at once with `stopped`.
  - **Overrides:** `wb.timer` returns real local seconds since midnight; `wb.inkey` reads the queue (≤ 64 units).
  - **Rendering:** at most once per frame, and always before `wb:exit`.
  - **stdout:** batched and flushed per frame, before every status change, before exit, and on a yield when ≥ 100 ms have passed since the last flush.
- **`wasbas-run.js` (C5)** provides `WasBasIDE.createRunner` exactly as in §6.4, plus the change requests below.
- **Tests:** `scripts/wasbas/test-runner-unit.mjs` loads `core.js` and `console.js` through `node-host.mjs`, then `screen-view.js` (and `runner.js` from C3) with `vm.runInThisContext`.
  - It also asserts the < 1100 line budget of those files and of itself.
  - `scripts/test-wasbas.mjs` calls it with one line.
  - Each later task inserts its checks directly above the anchor line `check('browser runtime files and this script stay below the line budget', () => {`.
  - The counts are 9 checks after C2, 17 after C3, 18 after C4 and 21 after C5.
- **Translations:** `wasbas-run.js` uses only `wasbas.run.ready_timeout`, `wasbas.run.network_error` and `desktop.app_wasbas` (the iframe title). All other `wasbas.run.*` texts are Part D's rendering of `onStatus` and `onExit`.
- **Tasks and batches:** C1–C5 as in Part 0 §13, unchanged: C1 and C2 in batch 1, C3 and C4 in batch 2, C5 in batch 3.

**Tech Stack:**
- Vanilla classic-script JS (IIFE, `'use strict'`, no modules, no external assets).
- CSS.
- Node ≥ 22 (`node:vm`, `node:assert/strict`) for the unit scripts.

**Files:**
- `ui/js/wasbas/runtime/console.js` (modify, C1): attribute grid `attrs` and `version` counter.
- `scripts/wasbas/test-runtime-unit.mjs` (modify, C1): attribute checks for colour, scrolling and `Cls`/`Width`.
- `ui/js/wasbas/runtime/screen-view.js` (create, C2): screen view, key map, line editor, run builder, font fitting.
- `scripts/wasbas/test-runner-unit.mjs` (create C2; extended in C3, C4, C5): Node unit checks for the browser runner files and the line budget.
- `scripts/test-wasbas.mjs` (modify, C2): one line that calls `test-runner-unit.mjs`.
- `ui/js/wasbas/runtime/runner.js` (create, C3): message protocol §6.2, driver §6.3, keyboard queue §7.3.
- `ui/css/wasbas-runner.css` (create, C4): runner page stylesheet with CGA palette, colour rules, grid, cursor and reduced motion.
- `ui/js/desktop/apps/wasbas/wasbas-run.js` (create, C5): `WasBasIDE.createRunner` (build, iframe lifecycle, `wb:ready` wait, stop fallback, runId filter).

---

## Part 0 change requests

1. **§6.4: `onExit` info gains `message`** (a string, `''` by default).
   - **What it is:** a line ready to show, which Part C produces for failures that are not program exits:
     - `t('wasbas.run.ready_timeout')` when the runner does not start;
     - `t('wasbas.run.network_error')` when `/api/wasbas/build` cannot be reached;
     - the server's `message` (else `error`) for an HTTP error answer.
   - **Fields:** these three use `status: 'trap'`, and `detail` holds the same text.
   - **For Part D:** `showExit(info)` should print `info.message` when it is non-empty, and its status template otherwise.
   - **Why:** §10 freezes `wasbas.run.ready_timeout` and `wasbas.run.network_error` for Part C, but §6.4 has no field to carry them. If Part D ignores the field, the fallback reads "The program crashed: The runner did not start".
2. **§6.4: `createRunner` options gain two optional callbacks:**
   - **`onShortcut(key)`**, with `key` = `'F5'` | `'Shift+F5'`. It is called for a `wb:key-shortcut` message (§7.3).
     - Without it, the controller calls its own `restart()` for F5 (re-running the last request) and `stop()` for Shift+F5.
     - Why: §7.3 forwards the keys but §6.4 names no receiver, and only the app knows the current editor buffers.
   - **`onBuild(info)`**, called after every build answer. `info` is `{ok, profile, entry, diagnostics, modules, imports, sizes}`: the `BuildResponse` without `wasm_b64` and `debug_map`.
     - Why: Part D's `showBuild(buildInfo)` (§8.2) needs the build answer, and only the runner fetches it.
3. **§6.4 semantics, made exact:**
   - `run()` resolves once the module is posted to the runner, or once the build has failed. The end of the program is reported through `onExit`.
   - `isRunning()` is true from the start of the build until `onExit`.
   - `stop()` during a build drops the build answer and fires `onStatus('idle')` and `onExit({status:'stopped'})`.
   - `run()` while a program runs stops it first; that run's `onExit` fires with `stopped`.
   - After `wb:run` is posted, the runner iframe gets focus, so InKey programs read keys at once.
   - An unexpected second `wb:ready` while running (the iframe reloaded) ends the run with `{status:'stopped', replaced:true}`.
4. **§7.3: placement and modifiers:**
   - **Placement:** `WasBasRuntime.keyCodeUnits` is defined in `screen-view.js`, next to the line editor's key handling. The queue stays in `runner.js`.
   - **Ctrl/Alt/Meta:** the rule also applies to named keys. A modified named key gives `""`, so browser shortcuts such as Ctrl+PageDown keep working.
   - **AltGr:** `getModifierState('AltGraph')` does not count as Ctrl+Alt. German and other layouts type `@ { [ \` with it.
   - **Composition:** a key with `isComposing` gives `""`.
   - **Tests:** the key-map checks live in the new `scripts/wasbas/test-runner-unit.mjs`, because `test-runtime-unit.mjs` loads only `core.js` and `console.js`.
5. **§6.2 / §6.3 details:**
   - **`wb:key-shortcut`:** it carries the last run's id (`''` before the first run). The IDE accepts it after the source check if `runId === lastRunId`.
   - **Short sleeps:** sleeps shorter than 200 ms do not post `sleeping`, because an animation loop would flood the IDE with status changes.
   - **stdout drain:** the browser screen's `stream` is drained after each `wb:stdout`, so its memory stays bounded. `screen.stdout()` therefore means nothing in the runner.
   - **Stack overflow:** Firefox reports it as `InternalError: too much recursion`. It maps to error 28, like `RangeError`.
6. **P2-30: line budget of the browser runtime files.**
   - `scripts/wasbas/test-runner-unit.mjs` asserts < 1100 lines for `screen-view.js`, `runner.js` and itself, so the `scripts/test-wasbas.mjs` edit stays one line (§3).
   - `wasbas-run.js` is covered by `ui/desktop_js_line_budget_test.go`.

---

### Task C1: Console attribute grid and version counter

**Files:**
- Modify: `ui/js/wasbas/runtime/console.js`
- Test: `scripts/wasbas/test-runtime-unit.mjs`

- [ ] **Step 1: Impact analysis for `createScreen`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "createScreen" --direction upstream --repo .
```

Expected:
- One symbol, in `ui/js/wasbas/runtime/console.js`. Its caller is `installConsole` in the same file. Risk LOW.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN or an empty caller set: confirm with `git grep -n "createScreen" -- ui scripts`. The only hits must be in `console.js` (the definition, `installConsole`, `R.createScreen`). Report this and continue.

- [ ] **Step 2: Write the failing checks**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
  assert.equal(host.wb.inkey(), 0);
});
```
New:
```js
  assert.equal(host.wb.inkey(), 0);
});

check('attrs follow Color and print; version counts every mutation', () => {
  const host = newHost();
  const s = host.console;
  assert.equal(s.attrs.length, 25);
  assert.ok(s.attrs.every((row) => row instanceof Uint8Array && row.length === 80 && row.every((a) => a === 0x07)));
  const before = s.version;
  assert.equal(host.wb.color(14, 1), 0);
  show(host, 'x\n');
  assert.equal(s.attrs[0][0], (1 << 4) | 14);
  assert.equal(s.attrs[0][1], 0x07);
  assert.equal(s.attrs[1][0], 0x07);
  assert.ok(s.version > before);
  assert.equal(s.render(), 'x\n');
  assert.equal(s.stdout(), 'x\n');
});

check('attrs scroll with the rows; the new bottom row takes the current colours', () => {
  const host = newHost();
  const s = host.console;
  show(host, 'a\n');
  host.wb.color(12, -1);
  show(host, 'b\n');
  host.wb.color(7, 4);
  show(host, '\n'.repeat(23));
  assert.equal(s.row, 25);
  assert.equal(s.rows[0][0], 98);
  assert.equal(s.attrs[0][0], 0x0c);
  assert.equal(s.attrs.length, 25);
  assert.equal(s.attrs[23][0], 0x07);
  assert.ok(s.attrs[24].every((a) => a === 0x47));
  assert.equal(s.render(), 'b\n');
});

check('cls and width fill attrs with the current colours', () => {
  const host = newHost();
  const s = host.console;
  host.wb.color(15, 1);
  show(host, 'abc');
  host.wb.cls();
  assert.equal(s.attrs.length, 25);
  assert.ok(s.attrs.every((row) => row.length === 80 && row.every((a) => a === 0x1f)));
  assert.equal(s.render(), '');
  assert.equal(host.wb.width(40, 43), 0);
  assert.equal(s.attrs.length, 43);
  assert.ok(s.attrs.every((row) => row.length === 40 && row.every((a) => a === 0x1f)));
  show(host, 'Q');
  assert.equal(s.attrs[0][0], 0x1f);
  assert.equal(s.render(), 'Q\n');
  assert.equal(s.stdout(), 'abcQ');
});
```

- [ ] **Step 3: Run the unit checks, expect the three new ones to fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- Exit 1.
- Three `FAIL` lines, one per new check, each with a TypeError about reading `length` or `0` of `undefined` (`attrs` does not exist yet).
- Final line: `wasbas runtime unit: 3 of 35 checks failed`.

- [ ] **Step 4: Add the attribute grid and the version counter to `console.js`**

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
// "wb". DOM-free; a later IDE renders host.console itself.
```
New:
```js
// "wb". DOM-free. For the browser view (screen-view.js, P2 Part 0 §7.1) it also keeps a per-cell
// attribute grid and a version counter; the text model, the stream and render() are unchanged.
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
  function blankRow(width) {
    return new Uint16Array(width).fill(SPACE);
  }
```
New:
```js
  function blankRow(width) {
    return new Uint16Array(width).fill(SPACE);
  }

  // blankAttrs is one attribute row with attr = (bg << 4) | fg in every cell.
  function blankAttrs(width, attr) {
    return new Uint8Array(width).fill(attr);
  }
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
  // createScreen returns a W×H grid of UTF-16 code units with a 1-based cursor, the
  // colours, the touched flag and the stdout stream (every text passed to print).
```
New:
```js
  // createScreen returns a W×H grid of UTF-16 code units with a 1-based cursor, the
  // colours, the touched flag and the stdout stream (every text passed to print). For the
  // browser view it also keeps attrs, one Uint8Array row of (bg << 4) | fg per text row, in
  // step with rows, and version, a counter that every mutation increments.
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
      rows: [],
      touched: false,
      stream: [],
    };
```
New:
```js
      rows: [],
      attrs: [],
      version: 0,
      touched: false,
      stream: [],
    };

    // currentAttr is what put, cls, width and scrolling store: (bg << 4) | fg.
    function currentAttr() {
      return (screen.bg << 4) | screen.fg;
    }
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
    screen.clear = function () {
      screen.rows = [];
      for (let r = 0; r < screen.height; r++) screen.rows.push(blankRow(screen.width));
      screen.row = 1;
      screen.col = 1;
    };
```
New:
```js
    screen.clear = function () {
      const fill = currentAttr();
      screen.rows = [];
      screen.attrs = [];
      for (let r = 0; r < screen.height; r++) {
        screen.rows.push(blankRow(screen.width));
        screen.attrs.push(blankAttrs(screen.width, fill));
      }
      screen.row = 1;
      screen.col = 1;
      screen.version++;
    };
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
        screen.rows.shift();
        screen.rows.push(blankRow(screen.width));
        screen.row = screen.height;
      }
    };
```
New:
```js
        screen.rows.shift();
        screen.rows.push(blankRow(screen.width));
        screen.attrs.shift();
        screen.attrs.push(blankAttrs(screen.width, currentAttr()));
        screen.row = screen.height;
      }
      screen.version++;
    };
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
      screen.rows[screen.row - 1][screen.col - 1] = c < 32 ? SPACE : c;
      screen.col++;
```
New:
```js
      screen.rows[screen.row - 1][screen.col - 1] = c < 32 ? SPACE : c;
      screen.attrs[screen.row - 1][screen.col - 1] = currentAttr();
      screen.col++;
      screen.version++;
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
      const text = String(value);
      screen.stream.push(text);
```
New:
```js
      const text = String(value);
      screen.stream.push(text);
      screen.version++;
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
      if (row !== -1) screen.row = row;
      if (col !== -1) screen.col = col;
      return 0;
```
New:
```js
      if (row !== -1) screen.row = row;
      if (col !== -1) screen.col = col;
      screen.version++;
      return 0;
```

Edit: `ui/js/wasbas/runtime/console.js`
Old:
```js
      if (fg !== -1) screen.fg = fg;
      if (bg !== -1) screen.bg = bg;
      return 0;
```
New:
```js
      if (fg !== -1) screen.fg = fg;
      if (bg !== -1) screen.bg = bg;
      screen.version++;
      return 0;
```

- [ ] **Step 5: Run the unit checks**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```

Expected: `wasbas runtime unit: 35 checks OK`

- [ ] **Step 6: Run the Node harness (render and stdout unchanged across the conformance suite)**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains:
  - `wasbas runtime unit: 35 checks OK`;
  - `wasbas: number cross-check <n> values OK`;
  - `wasbas: <cases> cases, <runs> runs OK`, with the same case and run counts as before this task.
- A failure that names no Part C file (for example, a Part A change landing in the same batch) is foreign: report it.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): console attribute grid and version counter for the browser view" -- ui/js/wasbas/runtime/console.js scripts/wasbas/test-runtime-unit.mjs
```

Expected:
- `detect-changes` lists only symbols in the two files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 2 files changed.

### Task C2: Screen view, key map and line editor helpers

**Files:**
- Create: `ui/js/wasbas/runtime/screen-view.js`
- Create: `scripts/wasbas/test-runner-unit.mjs`
- Modify: `scripts/test-wasbas.mjs` (one call line)

- [ ] **Step 1: Write the unit script**

File: `scripts/wasbas/test-runner-unit.mjs`
```js
// Unit tests for the browser-only WasBas runner files (P2 Part 0 §6.2–§7.3): the pure helpers of
// screen-view.js and, added by later tasks, the runner.js session driven through a fake env, the runner
// stylesheet and the IDE runner wasbas-run.js with a tiny fake DOM. Everything runs in Node; core.js and
// console.js come from node-host.mjs. Run: node scripts/wasbas/test-runner-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, REPO_ROOT, RUNTIME_DIR } from './node-host.mjs';

// The browser-only runtime files, loaded after core.js and console.js like the runner page does.
const BROWSER_FILES = ['screen-view.js'];
const LINE_BUDGET = 1100;
const NUL = String.fromCharCode(0);
const ESC = String.fromCharCode(27);
const CR = String.fromCharCode(13);
const BS = String.fromCharCode(8);
const TAB = String.fromCharCode(9);

const R = loadRuntime();
for (const name of BROWSER_FILES) {
  const filename = path.join(RUNTIME_DIR, name);
  vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
}

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

// key builds a keydown-like event; mods sets modifier flags or getModifierState.
function key(name, mods) {
  return Object.assign({ key: name, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, isComposing: false }, mods || {});
}

check('keyCodeUnits maps keys to QB key codes (Part 0 §7.3)', () => {
  const K = (name, mods) => R.keyCodeUnits(key(name, mods));
  assert.equal(K('a'), 'a');
  assert.equal(K('Z', { shiftKey: true }), 'Z');
  assert.equal(K(' '), ' ');
  assert.equal(K('Enter'), CR);
  assert.equal(K('Escape'), ESC);
  assert.equal(K('Backspace'), BS);
  assert.equal(K('Tab'), TAB);
  const extended = { ArrowUp: 'H', ArrowDown: 'P', ArrowLeft: 'K', ArrowRight: 'M', Home: 'G', End: 'O', PageUp: 'I', PageDown: 'Q', Delete: 'S', Insert: 'R', F1: ';', F2: '<', F5: '?', F9: 'C', F10: 'D' };
  for (const [name, code] of Object.entries(extended)) assert.equal(K(name), NUL + code, name);
});

check('keyCodeUnits ignores modified, composed and unknown keys; AltGr still types', () => {
  const K = (name, mods) => R.keyCodeUnits(key(name, mods));
  assert.equal(K('c', { ctrlKey: true }), '');
  assert.equal(K('x', { altKey: true }), '');
  assert.equal(K('v', { metaKey: true }), '');
  assert.equal(K('PageDown', { ctrlKey: true }), '');
  assert.equal(K('a', { isComposing: true }), '');
  assert.equal(K('Shift'), '');
  assert.equal(K('Dead'), '');
  assert.equal(K('F11'), '');
  assert.equal(K(String.fromCodePoint(0x1f600)), '');
  assert.equal(K('@', { ctrlKey: true, altKey: true, getModifierState: (m) => m === 'AltGraph' }), '@');
  assert.equal(R.keyCodeUnits(null), '');
});

check('lineEditKey inserts, edits, moves, clears and submits', () => {
  const L = R.lineEditKey;
  let s = { text: '', cursor: 0 };
  for (const k of ['a', 'c']) s = L(s, key(k)).state;
  s = L(s, key('ArrowLeft')).state;
  s = L(s, key('b')).state;
  assert.deepEqual(s, { text: 'abc', cursor: 2 });
  s = L(s, key('Home')).state;
  s = L(s, key('Delete')).state;
  assert.deepEqual(s, { text: 'bc', cursor: 0 });
  s = L(s, key('Backspace')).state;
  assert.deepEqual(s, { text: 'bc', cursor: 0 });
  s = L(s, key('End')).state;
  s = L(s, key('Backspace')).state;
  assert.deepEqual(s, { text: 'b', cursor: 1 });
  s = L(s, key('ArrowRight')).state;
  assert.deepEqual(s, { text: 'b', cursor: 1 });
  assert.deepEqual(L(s, key('Escape')).state, { text: '', cursor: 0 });
  const enter = L(s, key('Enter'));
  assert.equal(enter.handled, true);
  assert.equal(enter.submit, true);
  assert.deepEqual(enter.state, { text: 'b', cursor: 1 });
  const full = L({ text: 'xy', cursor: 2 }, key('z'), 2);
  assert.equal(full.handled, true);
  assert.deepEqual(full.state, { text: 'xy', cursor: 2 });
  assert.equal(L(s, key('Tab')).handled, true);
  assert.equal(L(s, key('c', { ctrlKey: true })).handled, false);
  assert.equal(L(s, key('ArrowUp')).handled, false);
  assert.equal(L(s, key('F5')).handled, false);
});

check('rowRuns groups cells by attribute; attrClass names the colours', () => {
  const units = Uint16Array.from('AB  ', (c) => c.charCodeAt(0));
  const attrs = Uint8Array.of(0x07, 0x07, 0x1e, 0x1e);
  assert.deepEqual(R.rowRuns(units, attrs, 0, null), [
    { attr: 0x07, text: 'AB', cursor: false },
    { attr: 0x1e, text: '  ', cursor: false },
  ]);
  assert.deepEqual(R.rowRuns(units, null, 0, null), [{ attr: 0x07, text: 'AB  ', cursor: false }]);
  assert.equal(R.attrClass(0x1e), 'wb-a-14-1');
  assert.equal(R.attrClass(0x07), 'wb-a-7-0');
  assert.equal(R.attrClass(0xf0), 'wb-a-0-15');
});

check('rowRuns draws the input overlay in its colour and an inverted block cursor', () => {
  const units = Uint16Array.from('AB  ', (c) => c.charCodeAt(0));
  const attrs = Uint8Array.of(0x07, 0x07, 0x1e, 0x1e);
  const overlay = { start: 1, text: 'xy', cursor: 3, attr: 0x07 };
  assert.deepEqual(R.rowRuns(units, attrs, 0, overlay), [
    { attr: 0x07, text: 'Axy', cursor: false },
    { attr: 0xe1, text: ' ', cursor: true },
  ]);
  // The second row of a wrapped input: the row starts at linear cell 4, the input started at cell 3.
  const wrapped = { start: 3, text: 'abc', cursor: 6, attr: 0x1e };
  assert.deepEqual(R.rowRuns(units, attrs, 4, wrapped), [
    { attr: 0x1e, text: 'bc', cursor: false },
    { attr: 0xe1, text: ' ', cursor: true },
    { attr: 0x1e, text: ' ', cursor: false },
  ]);
  // Equal text and background colours: the cursor falls back to black on light grey.
  assert.deepEqual(R.rowRuns(Uint16Array.of(32), Uint8Array.of(0x44), 0, { start: 0, text: '', cursor: 0, attr: 0x44 }), [
    { attr: 0x70, text: ' ', cursor: true },
  ]);
});

check('inputOverlay starts at the screen cursor in the current colours', () => {
  const screen = { width: 80, row: 2, col: 5, fg: 14, bg: 1 };
  assert.equal(R.inputOverlay(screen, null), null);
  assert.deepEqual(R.inputOverlay(screen, { text: 'hi', cursor: 1 }), { start: 84, text: 'hi', cursor: 85, attr: 0x1e });
  assert.equal(R.inputOverlay({ width: 80, row: 1, col: 81, fg: 7, bg: 0 }, { text: '', cursor: 0 }).start, 80);
  assert.equal(R.inputOverlay(screen, { text: 'hi', cursor: 9 }).cursor, 86);
});

check('fitFontSize fits the grid into the viewport within 6..96 px', () => {
  assert.equal(R.fitFontSize(640, 500, 80, 25, 0.5, 1.25), 16);
  assert.equal(R.fitFontSize(600, 500, 80, 25, 0.5, 1.25), 15);
  assert.equal(R.fitFontSize(10, 10, 80, 25, 0.5, 1.25), 6);
  assert.equal(R.fitFontSize(8000, 6000, 80, 25, 0.5, 1.25), 96);
  assert.equal(R.fitFontSize(0, 500, 80, 25, 0.5, 1.25), 16);
});

check('screen-view.js exports the view factory and the palette names', () => {
  assert.equal(typeof R.createScreenView, 'function');
  assert.deepEqual(R.screenPalette, Array.from({ length: 16 }, (_, i) => '--wb-c' + i));
  assert.ok(Object.isFrozen(R.screenPalette));
  assert.equal(R.modules.screen, undefined, 'screen-view.js must not register a host module');
});

check('browser runtime files and this script stay below the line budget', () => {
  const files = [...BROWSER_FILES.map((name) => path.join(RUNTIME_DIR, name)), path.join(REPO_ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs')];
  for (const file of files) {
    const lines = readFileSync(file, 'utf8').split('\n').length;
    assert.ok(lines < LINE_BUDGET, `${path.relative(REPO_ROOT, file)}: ${lines} lines, budget is < ${LINE_BUDGET}`);
  }
});

let failed = 0;
for (const c of checks) {
  try {
    await c.fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${c.name}\n  ${err && err.message ? err.message.split('\n').join('\n  ') : err}`);
  }
}
if (failed > 0) {
  console.error(`wasbas runner unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas runner unit: ${checks.length} checks OK`);
```

- [ ] **Step 2: Run it, expect a load failure**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected: exit 1. The uncaught error is `Error: ENOENT: no such file or directory, open '…/ui/js/wasbas/runtime/screen-view.js'`.

- [ ] **Step 3: Create `screen-view.js`**

File: `ui/js/wasbas/runtime/screen-view.js`
```js
// WasBas screen view (P2 Part 0 §7.2, §7.3). Browser-only classic script of the runner iframe, loaded after
// core.js and console.js and before runner.js. createScreenView(element) draws host.console as one row
// element per text row, each made of attribute runs (<span class="wb-a-<fg>-<bg>">, that class only), fits
// the font size so the grid fills the viewport and draws a pending Input line over the grid with a block
// cursor. The pure helpers (keyCodeUnits, lineEditKey, rowRuns, inputOverlay, attrClass, fitFontSize) touch
// no DOM, so scripts/wasbas/test-runner-unit.mjs tests them in Node; runner.js uses the two key helpers.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const NUL = String.fromCharCode(0);
  const ESC = String.fromCharCode(27);
  const SEP = String.fromCharCode(1);
  const DEFAULT_ATTR = 0x07;
  const CURSOR_FALLBACK_ATTR = 0x70;
  const INPUT_MAX = 255;
  const PROBE_CHARS = 10;
  const REF_FONT_PX = 100;
  const MIN_FONT_PX = 6;
  const MAX_FONT_PX = 96;
  const DEFAULT_FONT_PX = 16;
  const PAD_PX = 8;

  // The CSS custom properties of the 16 console colours (ui/css/wasbas-runner.css).
  const PALETTE = Object.freeze(Array.from({ length: 16 }, function (_, i) {
    return '--wb-c' + i;
  }));

  // QB key codes of the named keys (Part 0 §7.3). Extended keys are NUL followed by the scan code character.
  const NAMED_KEYS = new Map([
    ['Enter', String.fromCharCode(13)],
    ['Escape', ESC],
    ['Backspace', String.fromCharCode(8)],
    ['Tab', String.fromCharCode(9)],
    ['ArrowUp', NUL + 'H'],
    ['ArrowDown', NUL + 'P'],
    ['ArrowLeft', NUL + 'K'],
    ['ArrowRight', NUL + 'M'],
    ['Home', NUL + 'G'],
    ['End', NUL + 'O'],
    ['PageUp', NUL + 'I'],
    ['PageDown', NUL + 'Q'],
    ['Delete', NUL + 'S'],
    ['Insert', NUL + 'R'],
  ]);
  for (let i = 1; i <= 10; i++) NAMED_KEYS.set('F' + i, NUL + String.fromCharCode(58 + i));

  // modified reports Ctrl, Alt or Meta. AltGr (Ctrl+Alt on Windows) types characters, so it does not count.
  function modified(event) {
    if (event.metaKey) return true;
    if (!event.ctrlKey && !event.altKey) return false;
    return !(typeof event.getModifierState === 'function' && event.getModifierState('AltGraph'));
  }

  // printableKey returns event.key when it is one printable UTF-16 code unit typed without Ctrl/Alt/Meta, else ''.
  function printableKey(event) {
    const key = event.key;
    if (typeof key !== 'string' || key.length !== 1 || event.isComposing || modified(event)) return '';
    const c = key.charCodeAt(0);
    return c < 32 || c === 127 ? '' : key;
  }

  // keyCodeUnits maps a keydown event to the code units it adds to the InKey queue (Part 0 §7.3), or ''.
  // A key with Ctrl, Alt or Meta (AltGr excepted) gives '', so browser shortcuts keep working.
  function keyCodeUnits(event) {
    if (!event || typeof event.key !== 'string' || event.isComposing) return '';
    const printable = printableKey(event);
    if (printable) return printable;
    if (modified(event)) return '';
    return NAMED_KEYS.get(event.key) || '';
  }

  function notHandled(text, cursor) {
    return { handled: false, submit: false, state: { text: text, cursor: cursor } };
  }

  // lineEditKey applies one keydown to the Input line editor state {text, cursor} (Part 0 §7.2) and returns
  // {handled, submit, state}: printable keys insert at the cursor (at most max units, default 255);
  // Backspace, Delete, Left, Right, Home and End edit; Escape clears; Enter submits; Tab is swallowed so the
  // focus stays on the screen. handled false leaves the key to the browser.
  function lineEditKey(state, event, max) {
    const text = state && typeof state.text === 'string' ? state.text : '';
    const cursor = Math.max(0, Math.min(text.length, (state && state.cursor) | 0));
    const limit = max > 0 ? max : INPUT_MAX;
    const done = function (next, submit) {
      return { handled: true, submit: submit === true, state: next || { text: text, cursor: cursor } };
    };
    if (!event || typeof event.key !== 'string' || event.isComposing) return notHandled(text, cursor);
    const ch = printableKey(event);
    if (ch) {
      if (text.length >= limit) return done(null);
      return done({ text: text.slice(0, cursor) + ch + text.slice(cursor), cursor: cursor + 1 });
    }
    if (modified(event)) return notHandled(text, cursor);
    switch (event.key) {
      case 'Enter':
        return done(null, true);
      case 'Escape':
        return done({ text: '', cursor: 0 });
      case 'Backspace':
        return done(cursor > 0 ? { text: text.slice(0, cursor - 1) + text.slice(cursor), cursor: cursor - 1 } : null);
      case 'Delete':
        return done(cursor < text.length ? { text: text.slice(0, cursor) + text.slice(cursor + 1), cursor: cursor } : null);
      case 'ArrowLeft':
        return done({ text: text, cursor: Math.max(0, cursor - 1) });
      case 'ArrowRight':
        return done({ text: text, cursor: Math.min(text.length, cursor + 1) });
      case 'Home':
        return done({ text: text, cursor: 0 });
      case 'End':
        return done({ text: text, cursor: text.length });
      case 'Tab':
        return done(null);
      default:
        return notHandled(text, cursor);
    }
  }

  // attrClass is the only class of an attribute run: wb-a-<fg>-<bg> (ui/css/wasbas-runner.css).
  function attrClass(attr) {
    return 'wb-a-' + (attr & 15) + '-' + ((attr >> 4) & 15);
  }

  // cursorAttr inverts a cell for the block cursor; equal colours fall back to black on light grey.
  function cursorAttr(attr) {
    const fg = attr & 15;
    const bg = (attr >> 4) & 15;
    return fg === bg ? CURSOR_FALLBACK_ATTR : (fg << 4) | bg;
  }

  // inputOverlay places a pending Input line in linear cell positions (row - 1) * W + (col - 1): it starts
  // at the screen cursor (a cursor at W+1 starts on the next row) and is drawn in the current colours.
  function inputOverlay(screen, input) {
    if (!input) return null;
    const start = (screen.row - 1) * screen.width + (screen.col - 1);
    const text = String(input.text);
    const cursor = Math.max(0, Math.min(text.length, input.cursor | 0));
    return { start: start, text: text, cursor: start + cursor, attr: ((screen.bg & 15) << 4) | (screen.fg & 15) };
  }

  // rowRuns turns one row (code units, attributes or null for the default) into runs {attr, text, cursor}.
  // base is the linear position of the row's first cell; overlay is an inputOverlay result or null.
  function rowRuns(units, attrs, base, overlay) {
    const runs = [];
    let attr = -1;
    let codes = [];
    const flush = function () {
      if (codes.length > 0) runs.push({ attr: attr, text: String.fromCharCode.apply(null, codes), cursor: false });
      codes = [];
    };
    const from = overlay ? overlay.start : 0;
    const to = overlay ? overlay.start + overlay.text.length : 0;
    for (let c = 0; c < units.length; c++) {
      const p = base + c;
      let unit = units[c];
      let a = attrs && c < attrs.length ? attrs[c] : DEFAULT_ATTR;
      if (p >= from && p < to) {
        unit = overlay.text.charCodeAt(p - from);
        a = overlay.attr;
      }
      if (unit < 32) unit = 32;
      if (overlay && p === overlay.cursor) {
        flush();
        runs.push({ attr: cursorAttr(a), text: String.fromCharCode(unit), cursor: true });
        attr = -1;
        continue;
      }
      if (a !== attr) {
        flush();
        attr = a;
      }
      codes.push(unit);
    }
    flush();
    return runs;
  }

  function runsKey(runs) {
    let key = '';
    for (const run of runs) key += run.attr + (run.cursor ? '*' : ':') + run.text + SEP;
    return key;
  }

  // fitFontSize returns the largest font size (0.1 px steps, clamped to MIN_FONT_PX..MAX_FONT_PX) at which
  // cols × rows cells fit into viewW × viewH, given the cell size per pixel of font size (ratioW, ratioH).
  function fitFontSize(viewW, viewH, cols, rows, ratioW, ratioH) {
    if (!(viewW > 0 && viewH > 0 && cols > 0 && rows > 0 && ratioW > 0 && ratioH > 0)) return DEFAULT_FONT_PX;
    const size = Math.min(viewW / (cols * ratioW), viewH / (rows * ratioH));
    return Math.min(MAX_FONT_PX, Math.max(MIN_FONT_PX, Math.floor(size * 10) / 10));
  }

  // createScreenView(element) → {render(screen, inputState), palette, measure(), fit()} (Part 0 §7.2).
  // render skips a call when the screen object, its version, its size and the input state are unchanged,
  // and repaints only the rows whose runs changed. inputState is null or {text, cursor}.
  function createScreenView(element) {
    const doc = element.ownerDocument;
    const win = doc.defaultView;
    const grid = doc.createElement('div');
    const probe = doc.createElement('span');
    grid.className = 'wb-grid';
    probe.className = 'wb-probe';
    probe.setAttribute('aria-hidden', 'true');
    probe.textContent = 'M'.repeat(PROBE_CHARS);
    element.textContent = '';
    element.appendChild(grid);
    element.appendChild(probe);
    let rowEls = [];
    let rowKeys = [];
    let cols = 0;
    let rows = 0;
    let lastScreen = null;
    let lastVersion = -1;
    let lastInput = '';

    function measure() {
      const box = probe.getBoundingClientRect();
      return { cellW: box.width / PROBE_CHARS, cellH: box.height };
    }

    // fit measures the cell at REF_FONT_PX and sets the largest font size at which the grid fits.
    function fit() {
      if (cols === 0 || rows === 0) return;
      probe.style.fontSize = REF_FONT_PX + 'px';
      const ref = measure();
      const size = fitFontSize(element.clientWidth - 2 * PAD_PX, element.clientHeight - 2 * PAD_PX, cols, rows, ref.cellW / REF_FONT_PX, ref.cellH / REF_FONT_PX);
      grid.style.fontSize = size + 'px';
      probe.style.fontSize = size + 'px';
    }

    function rebuild(width, height) {
      cols = width;
      rows = height;
      rowEls = [];
      rowKeys = [];
      grid.textContent = '';
      for (let r = 0; r < height; r++) {
        const row = doc.createElement('div');
        row.className = 'wb-row';
        grid.appendChild(row);
        rowEls.push(row);
        rowKeys.push('');
      }
      fit();
    }

    function paintRow(row, runs) {
      const fragment = doc.createDocumentFragment();
      for (const run of runs) {
        const span = doc.createElement('span');
        span.className = attrClass(run.attr);
        if (run.cursor) span.setAttribute('data-cursor', '');
        span.textContent = run.text;
        fragment.appendChild(span);
      }
      row.textContent = '';
      row.appendChild(fragment);
    }

    function render(screen, inputState) {
      if (!screen || !Array.isArray(screen.rows)) return;
      const input = inputState ? (inputState.cursor | 0) + SEP + String(inputState.text) : '';
      const sized = screen.width === cols && screen.height === rows;
      if (sized && screen === lastScreen && screen.version === lastVersion && input === lastInput) return;
      if (!sized) rebuild(screen.width, screen.height);
      lastScreen = screen;
      lastVersion = screen.version;
      lastInput = input;
      const overlay = inputOverlay(screen, inputState);
      const attrs = Array.isArray(screen.attrs) ? screen.attrs : [];
      for (let r = 0; r < rows; r++) {
        const units = screen.rows[r];
        if (!units) continue;
        const runs = rowRuns(units, attrs[r] || null, r * cols, overlay);
        const key = runsKey(runs);
        if (key === rowKeys[r]) continue;
        rowKeys[r] = key;
        paintRow(rowEls[r], runs);
      }
    }

    if (win) win.addEventListener('resize', fit);
    return { render: render, palette: PALETTE, measure: measure, fit: fit };
  }

  R.keyCodeUnits = keyCodeUnits;
  R.lineEditKey = lineEditKey;
  R.attrClass = attrClass;
  R.inputOverlay = inputOverlay;
  R.rowRuns = rowRuns;
  R.fitFontSize = fitFontSize;
  R.screenPalette = PALETTE;
  R.createScreenView = createScreenView;
})();
```

- [ ] **Step 4: Run the unit script**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected: `wasbas runner unit: 9 checks OK`

- [ ] **Step 5: Impact analysis for `main` in `scripts/test-wasbas.mjs`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "main" --direction upstream --repo .
```

Expected:
- The name `main` is shared with Go entry points. Read only the entry for `scripts/test-wasbas.mjs`. Its only caller is the module's own top-level `await main();`, so the risk is LOW or UNKNOWN.
- On HIGH or CRITICAL for that entry: stop and report.
- On UNKNOWN: confirm with `git grep -n "main()" -- scripts/test-wasbas.mjs`. It must show only `async function main() {` and `await main();`. Report this and continue.

- [ ] **Step 6: Call the runner unit script from the Node harness (one line)**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
    console.error('wasbas: runtime unit tests failed');
    process.exit(1);
  }
```
New:
```js
    console.error('wasbas: runtime unit tests failed');
    process.exit(1);
  }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: runner unit tests failed'); process.exit(1); }
```

- [ ] **Step 7: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- `wasbas runtime unit: 35 checks OK`, followed by `wasbas runner unit: 9 checks OK`, then the usual `wasbas: number cross-check <n> values OK` and `wasbas: <cases> cases, <runs> runs OK`.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner screen view, key map and line editor helpers" -- ui/js/wasbas/runtime/screen-view.js scripts/wasbas/test-runner-unit.mjs scripts/test-wasbas.mjs
```

Expected:
- `detect-changes` lists only symbols in the three files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 3 files changed.

### Task C3: Runner driver and message protocol (`runner.js`)

**Files:**
- Create: `ui/js/wasbas/runtime/runner.js`
- Modify: `scripts/wasbas/test-runner-unit.mjs` (load `runner.js` and add the session checks)

- [ ] **Step 1: Write the failing session checks**

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
const BROWSER_FILES = ['screen-view.js'];
```
New:
```js
const BROWSER_FILES = ['screen-view.js', 'runner.js'];
```

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
check('browser runtime files and this script stay below the line budget', () => {
```
New:
```js
// --- runner.js (Task C3) ---

// The hand-assembled module of scripts/wasbas/test-runtime-unit.mjs: wb_main prints "Hi" from its data
// segment and returns wb.sleep(7); wb_resume raises runtime error 9 at statement 3 (line 4 of TEST_MAP).
const TEST_MODULE = [
  '0061736d01000000',
  '01130460027f7f0060017f017f6000017f60017f00',
  '022903027762097072696e745f737472000002776205736c65657000010277620872745f6572726f720000',
  '030403020203',
  '0503010001',
  '072e04066d656d6f727902000777625f6d61696e00030977625f726573756d6500040b77625f7365745f6675656c0005',
  '0a1e030c00411041021000410710010b0900410941031002000b050020001a0b',
  '0b0a010041100b0448006900',
].join('');
const TEST_MAP = { version: 1, profile: 'ide', files: ['t.bas'], stmts: [[0, 1, 1, 1, 5], [0, 2, 1, 2, 5], [0, 3, 1, 3, 5], [0, 4, 1, 4, 5]], funcs: [], offsets: [] };

function hexBytes(hex) {
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

// fakeEnv records what a session posts and hands every wait, tick and frame to the test, which fires them by
// hand (entry.fn()) and can see whether the session cancelled them; now() is env.clock, localSeconds() is
// env.seconds.
function fakeEnv(overrides) {
  const env = { posted: [], waits: [], ticks: [], frames: [], renders: [], focused: 0, clock: 0, seconds: 3600.5 };
  const later = (list, extra) => (fn) => {
    const entry = Object.assign({ fn, cancelled: false }, extra);
    list.push(entry);
    return () => {
      entry.cancelled = true;
    };
  };
  env.post = (msg) => env.posted.push(msg);
  env.now = () => env.clock;
  env.localSeconds = () => env.seconds;
  env.view = { render: (screen, input) => env.renders.push({ screen, input }) };
  env.wait = (ms, fn) => later(env.waits, { ms })(fn);
  env.tick = later(env.ticks);
  env.frame = later(env.frames);
  env.focus = () => {
    env.focused++;
  };
  return Object.assign(env, overrides || {});
}

// fakeInstantiate turns a JS program into env.instantiate: body(wb, io) returns {main, resume}. io.print
// writes text into the fake memory at 4096 and calls wb.print_str; io.str(len) reads a string result that the
// host wrote at the scratch base 16.
function fakeInstantiate(body) {
  return async (bytes, imports) => {
    const wb = imports.wb;
    const memory = new WebAssembly.Memory({ initial: 1 });
    const io = {
      print(text) {
        const units = new Uint16Array(memory.buffer, 4096, text.length);
        for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
        wb.print_str(4096, text.length);
      },
      str(len) {
        return String.fromCharCode(...new Uint16Array(memory.buffer, 16, len));
      },
    };
    const program = body(wb, io);
    return { exports: { memory, wb_set_fuel() {}, wb_main: program.main, wb_resume: program.resume } };
  };
}

function runMsg(runId, wasm) {
  return { type: 'wb:run', runId, wasm: wasm || new ArrayBuffer(8), debugMap: TEST_MAP, profile: 'ide', fuel: 1000 };
}

const types = (env) => env.posted.map((m) => m.type);

check('checkRunnerMessage accepts the three IDE messages and cleans wb:run', () => {
  const C = R.checkRunnerMessage;
  assert.equal(C(null), null);
  assert.equal(C([]), null);
  assert.equal(C({ type: 'wb:stop' }), null);
  assert.equal(C({ type: 'wb:stop', runId: '' }), null);
  assert.equal(C({ type: 'wb:stop', runId: 'x'.repeat(65) }), null);
  assert.equal(C({ type: 'wb:exit', runId: 'a' }), null);
  assert.deepEqual(C({ type: 'wb:stop', runId: 'a', extra: 1 }), { type: 'wb:stop', runId: 'a' });
  assert.deepEqual(C({ type: 'wb:focus', runId: 'a' }), { type: 'wb:focus', runId: 'a' });
  assert.equal(C({ type: 'wb:run', runId: 'a', wasm: new Uint8Array(4) }), null);
  assert.equal(C({ type: 'wb:run', runId: 'a', wasm: new ArrayBuffer(0) }), null);
  const wasm = new ArrayBuffer(4);
  assert.deepEqual(C({ type: 'wb:run', runId: 'a', wasm, fuel: 0.5, profile: 'fast', debugMap: [] }), { type: 'wb:run', runId: 'a', wasm, debugMap: {}, profile: 'ide', fuel: 1000000 });
  const kept = C({ type: 'wb:run', runId: 'a', wasm, fuel: 500, profile: 'release', debugMap: TEST_MAP });
  assert.deepEqual([kept.fuel, kept.profile, kept.debugMap], [500, 'release', TEST_MAP]);
});

check('runnerExitInfo maps exceptions like node-host and positions errors through the debug map', () => {
  const X = R.runnerExitInfo;
  assert.deepEqual(X(new R.WasBasExit(3), TEST_MAP), { status: 'done', exitCode: 3, error: null, detail: '' });
  assert.deepEqual(X(new R.WasBasRuntimeError(9, 3), TEST_MAP), { status: 'error', exitCode: 0, error: { number: 9, message: 'Subscript out of range', line: 4, col: 1, file: 't.bas' }, detail: '' });
  assert.deepEqual(X(new R.WasBasRuntimeError(11, 99), TEST_MAP).error, { number: 11, message: 'Division by zero', line: 0, col: 0, file: '' });
  assert.deepEqual(X(new RangeError('Maximum call stack size exceeded'), TEST_MAP).error, { number: 28, message: 'Out of stack space', line: 0, col: 0, file: '' });
  const firefox = new Error('too much recursion');
  firefox.name = 'InternalError';
  assert.equal(X(firefox, TEST_MAP).error.number, 28);
  assert.deepEqual(X(new R.WasBasStop(), TEST_MAP), { status: 'stopped', exitCode: 0, error: null, detail: '' });
  assert.deepEqual(X(new TypeError('boom'), null), { status: 'trap', exitCode: 0, error: null, detail: 'TypeError: boom' });
});

check('a session runs the test module: started, a real 7 ms wait, then stdout and the mapped error', async () => {
  const env = fakeEnv();
  const session = R.createRunnerSession(env);
  await session.handle({ type: 'wb:run', runId: 'r1', wasm: hexBytes(TEST_MODULE).buffer, debugMap: TEST_MAP, profile: 'ide', fuel: 1000 });
  assert.deepEqual(types(env), ['wb:started']);
  assert.equal(env.focused, 1);
  assert.equal(env.waits.length, 1);
  assert.equal(env.waits[0].ms, 7);
  env.waits[0].fn();
  assert.deepEqual(types(env), ['wb:started', 'wb:stdout', 'wb:exit']);
  assert.equal(env.posted[1].text, 'Hi');
  assert.deepEqual(env.posted[2], { type: 'wb:exit', runId: 'r1', status: 'error', exitCode: 0, error: { number: 9, message: 'Subscript out of range', line: 4, col: 1, file: 't.bas' }, detail: '' });
  assert.ok(env.renders.length >= 1);
  assert.equal(env.renders.at(-1).screen.render(), 'Hi\n');
  assert.equal(env.frames.every((f) => f.cancelled), true, 'the exit renders at once and drops the pending frame');
});

check('wb:stop during a sleep cancels the wait and ends with stopped; other run ids are ignored', async () => {
  const env = fakeEnv();
  const session = R.createRunnerSession(env);
  await session.handle({ type: 'wb:run', runId: 'r2', wasm: hexBytes(TEST_MODULE).buffer, debugMap: TEST_MAP });
  session.handle({ type: 'wb:stop', runId: 'other' });
  assert.equal(env.waits[0].cancelled, false);
  session.handle({ type: 'wb:stop', runId: 'r2' });
  assert.equal(env.waits[0].cancelled, true);
  assert.deepEqual(types(env), ['wb:started', 'wb:stdout', 'wb:exit']);
  assert.deepEqual(env.posted[2], { type: 'wb:exit', runId: 'r2', status: 'stopped', exitCode: 0, error: null, detail: '' });
  env.waits[0].fn();
  session.handle({ type: 'wb:stop', runId: 'r2' });
  assert.equal(env.posted.length, 3);
});

check('Input runs the line editor; Enter echoes the line through host.perform and resumes', async () => {
  let got = null;
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb, io) => ({
      main() {
        io.print('Name? ');
        return wb.input_line();
      },
      resume() {
        got = io.str(wb.res_str());
        io.print('Hello ' + got);
        return 0;
      },
    })),
  });
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('r3'));
  assert.deepEqual(types(env), ['wb:started', 'wb:stdout', 'wb:status']);
  assert.equal(env.posted[1].text, 'Name? ');
  assert.equal(env.posted[2].state, 'input');
  for (const k of ['B', 'o', 'b', 'Backspace', 'x']) assert.equal(session.keydown(key(k)), true, k);
  assert.equal(session.keydown(key('ArrowUp')), false);
  env.frames.at(-1).fn();
  assert.deepEqual(env.renders.at(-1).input, { text: 'Box', cursor: 3 });
  assert.equal(session.keydown(key('Enter')), true);
  assert.equal(got, 'Box');
  assert.deepEqual(types(env).slice(3), ['wb:status', 'wb:stdout', 'wb:exit']);
  assert.equal(env.posted[3].state, 'running');
  assert.equal(env.posted[4].text, 'Box\nHello Box');
  assert.equal(env.posted[5].status, 'done');
  assert.equal(env.renders.at(-1).input, null);
  assert.equal(env.renders.at(-1).screen.render(), 'Name? Box\nHello Box\n');
});

check('Sleep without a duration waits for a key that stays in the InKey queue; Timer is local time', async () => {
  const seen = [];
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb, io) => ({
      main() {
        return wb.sleep(-1);
      },
      resume() {
        for (let i = 0; i < 4; i++) seen.push(io.str(wb.inkey()));
        seen.push(wb.timer());
        return 0;
      },
    })),
  });
  const session = R.createRunnerSession(env);
  assert.equal(session.keydown(key('a')), false, 'no run: nothing is queued');
  await session.handle(runMsg('r4'));
  assert.deepEqual(types(env), ['wb:started', 'wb:status']);
  assert.equal(env.posted[1].state, 'waiting_key');
  assert.equal(session.keydown(key('c', { ctrlKey: true })), false);
  assert.equal(session.keydown(key('ArrowUp')), true);
  assert.deepEqual(seen, [NUL, 'H', '', '', 3600.5]);
  assert.deepEqual(types(env).slice(2), ['wb:status', 'wb:exit']);
  assert.equal(env.posted[2].state, 'running');
  assert.equal(env.posted[3].status, 'done');
});

check('slices yield after 8 ms, F5 is forwarded, a new run replaces the old one silently, Stop cancels the tick', async () => {
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb) => {
      const loop = () => {
        for (;;) {
          if (wb.slice() === 1) return 1;
          env.clock += 3;
        }
      };
      return { main: loop, resume: loop };
    }),
  });
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('r5'));
  assert.equal(env.ticks.length, 1);
  assert.equal(env.clock, 9);
  env.ticks[0].fn();
  assert.equal(env.ticks.length, 2);
  assert.equal(env.clock, 18);
  assert.equal(session.keydown(key('F5')), true);
  assert.equal(session.keydown(key('F5', { shiftKey: true })), true);
  assert.deepEqual(env.posted.slice(-2), [
    { type: 'wb:key-shortcut', runId: 'r5', key: 'F5' },
    { type: 'wb:key-shortcut', runId: 'r5', key: 'Shift+F5' },
  ]);
  await session.handle(runMsg('r6'));
  assert.equal(env.ticks[1].cancelled, true);
  assert.ok(!env.posted.some((m) => m.type === 'wb:exit' && m.runId === 'r5'));
  assert.equal(env.ticks.length, 3);
  session.handle({ type: 'wb:stop', runId: 'r6' });
  assert.equal(env.ticks[2].cancelled, true);
  assert.deepEqual(env.posted.at(-1), { type: 'wb:exit', runId: 'r6', status: 'stopped', exitCode: 0, error: null, detail: '' });
  env.ticks[2].fn();
  assert.equal(env.posted.at(-1).type, 'wb:exit');
  assert.equal(env.posted.filter((m) => m.type === 'wb:exit').length, 1);
});

check('a session says wb:ready, ignores junk and reports a module that does not compile as trap', async () => {
  const env = fakeEnv();
  const session = R.createRunnerSession(env);
  session.ready();
  assert.deepEqual(env.posted, [{ type: 'wb:ready' }]);
  assert.equal(session.handle({ type: 'wb:run', runId: 'x' }), undefined);
  assert.equal(session.handle('wb:stop'), undefined);
  assert.equal(session.keydown(key('a')), false);
  assert.equal(env.posted.length, 1);
  await session.handle(runMsg('r7', Uint8Array.of(0, 1, 2, 3).buffer));
  assert.deepEqual(types(env), ['wb:ready', 'wb:started', 'wb:exit']);
  assert.equal(env.posted[2].status, 'trap');
  assert.ok(env.posted[2].detail.startsWith('instantiate: '), env.posted[2].detail);
  assert.equal(env.posted[2].error, null);
  assert.deepEqual(Object.keys(R.modules).sort(), ['console', 'core'], 'browser files register no host module');
});

check('browser runtime files and this script stay below the line budget', () => {
```

- [ ] **Step 2: Run it, expect a load failure**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected: exit 1. The uncaught error is `Error: ENOENT: no such file or directory, open '…/ui/js/wasbas/runtime/runner.js'`.

- [ ] **Step 3: Create `runner.js`**

File: `ui/js/wasbas/runtime/runner.js`
```js
// WasBas runner (P2 Part 0 §6.2, §6.3, §7.3). Browser-only classic script of the runner iframe
// (/api/desktop/wasbas/runner, opaque origin), loaded after core.js, console.js and screen-view.js.
// createRunnerSession(env) is the message protocol and the driver. It instantiates the module and drives
// wb_main / wb_resume like scripts/wasbas/node-host.mjs:runModule, but with real waiting: slices yield after
// 8 ms through a MessageChannel tick, Sleep ms waits ms real milliseconds, Sleep without a duration (or with a
// negative one) waits for a key without consuming it, and Input runs the in-console line editor. It keeps the
// InKey queue, overrides wb.timer and wb.inkey, renders at most once per animation frame and always before
// wb:exit, and maps exceptions like node-host. Every browser API comes through env, so
// scripts/wasbas/test-runner-unit.mjs drives a session in Node; boot() wires env to the page.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const SLICE_MS = 8;
  const SLEEP_STATUS_MS = 200;
  const STDOUT_FLUSH_MS = 100;
  const KEY_QUEUE_MAX = 64;
  const INPUT_MAX = 255;
  const RUN_ID_MAX = 64;
  const DETAIL_MAX = 2000;
  const WASM_MAX_BYTES = 64 * 1024 * 1024;
  const FUEL_MAX = 1000000000;
  const PROFILES = ['debug', 'ide', 'release'];

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isArrayBuffer(value) {
    return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
  }

  // checkRunnerMessage returns a cleaned copy of an IDE message (wb:run, wb:stop, wb:focus; Part 0 §6.2) or
  // null. wb:run needs a non-empty ArrayBuffer; profile, fuel and debugMap fall back to safe defaults.
  function checkRunnerMessage(msg) {
    if (!isPlainObject(msg) || typeof msg.type !== 'string') return null;
    if (typeof msg.runId !== 'string' || msg.runId.length === 0 || msg.runId.length > RUN_ID_MAX) return null;
    if (msg.type === 'wb:stop' || msg.type === 'wb:focus') return { type: msg.type, runId: msg.runId };
    if (msg.type !== 'wb:run') return null;
    if (!isArrayBuffer(msg.wasm) || msg.wasm.byteLength === 0 || msg.wasm.byteLength > WASM_MAX_BYTES) return null;
    return {
      type: 'wb:run',
      runId: msg.runId,
      wasm: msg.wasm,
      debugMap: isPlainObject(msg.debugMap) ? msg.debugMap : {},
      profile: PROFILES.indexOf(msg.profile) >= 0 ? msg.profile : 'ide',
      fuel: Number.isInteger(msg.fuel) && msg.fuel >= 1 && msg.fuel <= FUEL_MAX ? msg.fuel : R.DEFAULT_FUEL,
    };
  }

  function intOr0(value) {
    return Number.isInteger(value) ? value : 0;
  }

  // errorPosition maps a statement id through the debug map: stmts[stmt] = [file, line, col, endLine, endCol]
  // and files[file] is the file name. An unknown id (a stack overflow uses -1) gives line 0, col 0, file ''.
  function errorPosition(debugMap, stmt) {
    const map = isPlainObject(debugMap) ? debugMap : {};
    const stmts = Array.isArray(map.stmts) ? map.stmts : [];
    const files = Array.isArray(map.files) ? map.files : [];
    const entry = Number.isInteger(stmt) && stmt >= 0 && stmt < stmts.length ? stmts[stmt] : null;
    if (!Array.isArray(entry)) return { line: 0, col: 0, file: '' };
    const file = Number.isInteger(entry[0]) && typeof files[entry[0]] === 'string' ? files[entry[0]] : '';
    return { line: intOr0(entry[1]), col: intOr0(entry[2]), file: file };
  }

  function errorText(err) {
    const text = err && typeof err.message === 'string' ? (err.name ? err.name + ': ' : '') + err.message : String(err);
    return text.slice(0, DETAIL_MAX);
  }

  function runtimeError(number, stmt, debugMap) {
    const pos = errorPosition(debugMap, stmt);
    return { number: number, message: R.runtimeMessage(number), line: pos.line, col: pos.col, file: pos.file };
  }

  // runnerExitInfo maps an exception out of wb_main / wb_resume to {status, exitCode, error, detail} like the
  // node-host classify: WasBasExit → done, WasBasRuntimeError → error, WasBasStop → stopped, a stack overflow
  // (RangeError; Firefox: InternalError "too much recursion") → error 28, anything else → trap.
  function runnerExitInfo(err, debugMap) {
    if (err instanceof R.WasBasExit) return { status: 'done', exitCode: err.code | 0, error: null, detail: '' };
    if (err instanceof R.WasBasRuntimeError) return { status: 'error', exitCode: 0, error: runtimeError(err.number, err.stmt, debugMap), detail: '' };
    if (err instanceof R.WasBasStop) return { status: 'stopped', exitCode: 0, error: null, detail: '' };
    if (err instanceof RangeError || (err && err.name === 'InternalError' && /recursion/i.test(String(err.message)))) {
      return { status: 'error', exitCode: 0, error: runtimeError(28, -1, debugMap), detail: '' };
    }
    return { status: 'trap', exitCode: 0, error: null, detail: errorText(err) };
  }

  function defaultInstantiate(bytes, imports) {
    return WebAssembly.compile(bytes).then(function (module) {
      return WebAssembly.instantiate(module, imports);
    });
  }

  // createRunnerSession(env) → {ready(), handle(msg) → Promise|undefined, keydown(event) → boolean}.
  // env: post(msg); view {render(screen, inputState)}; now() in ms; localSeconds(); tick(fn), frame(fn) and
  // wait(ms, fn), each returning a cancel function; focus(); instantiate(bytes, imports) → Promise of an
  // object with exports (optional; WebAssembly by default). keydown returns true when the key was used and
  // its default action must be prevented.
  function createRunnerSession(env) {
    const instantiate = typeof env.instantiate === 'function' ? env.instantiate : defaultInstantiate;
    let run = null;
    let lastRunId = '';
    let keys = '';
    let frameCancel = null;

    function post(msg) {
      try {
        env.post(msg);
      } catch (err) {
        // The parent window is gone; nobody is left to tell.
      }
    }

    // flushStdout sends the text printed since the last flush. The browser drains the stream, so its memory
    // stays bounded; screen.stdout() therefore means nothing in the runner.
    function flushStdout(r) {
      const screen = r.host.console;
      r.lastFlush = env.now();
      if (!screen || screen.stream.length === 0) return;
      const text = screen.stream.join('');
      screen.stream.length = 0;
      if (text) post({ type: 'wb:stdout', runId: r.id, text: text });
    }

    function cancelFrame() {
      if (!frameCancel) return;
      const cancel = frameCancel;
      frameCancel = null;
      cancel();
    }

    function renderNow(r) {
      cancelFrame();
      if (!env.view || !r.host.console) return;
      try {
        env.view.render(r.host.console, r.input ? { text: r.input.text, cursor: r.input.cursor } : null);
      } catch (err) {
        console.error('wasbas runner: render failed', err);
      }
    }

    // requestFrame renders the current run and flushes its stdout on the next animation frame.
    function requestFrame() {
      if (frameCancel) return;
      frameCancel = env.frame(function () {
        frameCancel = null;
        const r = run;
        if (!r || r.ended) return;
        renderNow(r);
        flushStdout(r);
      });
    }

    function setState(r, state) {
      if (r.state === state) return;
      r.state = state;
      flushStdout(r);
      post({ type: 'wb:status', runId: r.id, state: state });
    }

    function cancelPending(r) {
      r.waitingKey = false;
      if (!r.cancel) return;
      const cancel = r.cancel;
      r.cancel = null;
      cancel();
    }

    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      cancelPending(r);
      r.input = null;
      renderNow(r);
      flushStdout(r);
      post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
    }

    // drop ends a run without wb:exit: a new wb:run replaces it silently.
    function drop(r) {
      if (!r || r.ended) return;
      r.ended = true;
      cancelPending(r);
      r.host.requestStop();
    }

    function takeKey() {
      if (keys.length === 0) return '';
      const unit = keys.charAt(0);
      keys = keys.slice(1);
      return unit;
    }

    function step(r, call) {
      if (run !== r || r.ended) return;
      let status;
      try {
        status = call();
      } catch (err) {
        finish(r, runnerExitInfo(err, r.debugMap));
        return;
      }
      if (r.ended) return;
      if (status !== 1) {
        finish(r, { status: 'done', exitCode: 0 });
        return;
      }
      suspend(r);
    }

    // suspend carries out the pending request with real waiting (Part 0 §6.3). Sleeps shorter than
    // SLEEP_STATUS_MS keep the state running, so an animation loop does not flood the IDE with status changes.
    function suspend(r) {
      const request = r.host.pending || { kind: 'slice' };
      requestFrame();
      if (env.now() - r.lastFlush >= STDOUT_FLUSH_MS) flushStdout(r);
      if (request.kind === 'sleep' && request.ms >= 0) {
        if (request.ms >= SLEEP_STATUS_MS) setState(r, 'sleeping');
        r.cancel = env.wait(request.ms, function () {
          r.cancel = null;
          resume(r);
        });
      } else if (request.kind === 'sleep') {
        setState(r, 'waiting_key');
        r.waitingKey = true;
      } else if (request.kind === 'input') {
        r.input = { text: '', cursor: 0 };
        setState(r, 'input');
      } else {
        r.cancel = env.tick(function () {
          r.cancel = null;
          resume(r);
        });
      }
    }

    // resume continues the program. An Input line is pushed into host.stdin, so host.perform() does the P1
    // echo (print line + "\n") and stores the result exactly as the headless host does.
    function resume(r, line) {
      if (run !== r || r.ended) return;
      setState(r, 'running');
      r.lastYield = env.now();
      const host = r.host;
      step(r, function () {
        if (line !== undefined) host.stdin.push(line);
        host.perform();
        host.refillFuel();
        return host.exports.wb_resume();
      });
    }

    async function start(msg) {
      drop(run);
      cancelFrame();
      keys = '';
      const now = env.now();
      const r = { id: msg.runId, host: null, debugMap: msg.debugMap, state: 'running', ended: false, cancel: null, waitingKey: false, input: null, lastYield: now, lastFlush: now };
      const host = R.createHost({
        fuel: msg.fuel,
        sliceSuspends: function () {
          return env.now() - r.lastYield >= SLICE_MS;
        },
      });
      host.wb.timer = function () {
        return env.localSeconds();
      };
      host.wb.inkey = function () {
        return host.writeStr(takeKey());
      };
      r.host = host;
      run = r;
      lastRunId = r.id;
      post({ type: 'wb:started', runId: r.id });
      if (env.focus) env.focus();
      requestFrame();
      let instance;
      try {
        instance = await instantiate(msg.wasm, { wb: host.wb });
      } catch (err) {
        finish(r, { status: 'trap', detail: ('instantiate: ' + (err && err.message ? err.message : String(err))).slice(0, DETAIL_MAX) });
        return;
      }
      if (run !== r || r.ended) return;
      r.lastYield = env.now();
      step(r, function () {
        const ex = instance.exports;
        host.bind(ex);
        if (typeof ex.wb_abi_version === 'function' && ex.wb_abi_version() !== R.ABI_VERSION) {
          throw new Error('module ABI version ' + ex.wb_abi_version() + ', runtime ' + R.ABI_VERSION);
        }
        host.refillFuel();
        return ex.wb_main();
      });
    }

    function handle(raw) {
      const msg = checkRunnerMessage(raw);
      if (!msg) return undefined;
      if (msg.type === 'wb:run') return start(msg);
      if (msg.type === 'wb:stop') {
        const r = run;
        if (r && r.id === msg.runId && !r.ended) {
          r.host.requestStop();
          finish(r, { status: 'stopped' });
        }
        return undefined;
      }
      if (env.focus) env.focus();
      return undefined;
    }

    // keydown: F5 and Shift+F5 go to the IDE (wb:key-shortcut with the last run id, '' before the first run);
    // while Input is pending the line editor takes the key; otherwise a readable key joins the InKey queue
    // (at most KEY_QUEUE_MAX code units, older ones dropped) and wakes a Sleep that waits for a key.
    function keydown(event) {
      if (!event || typeof event.key !== 'string') return false;
      if (event.key === 'F5' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        post({ type: 'wb:key-shortcut', runId: lastRunId, key: event.shiftKey ? 'Shift+F5' : 'F5' });
        return true;
      }
      const r = run;
      if (!r || r.ended) return false;
      if (r.input) {
        const result = R.lineEditKey(r.input, event, INPUT_MAX);
        if (!result.handled) return false;
        if (result.submit) {
          const line = result.state.text;
          r.input = null;
          resume(r, line);
        } else {
          r.input = result.state;
          requestFrame();
        }
        return true;
      }
      const units = R.keyCodeUnits(event);
      if (!units) return false;
      keys = (keys + units).slice(-KEY_QUEUE_MAX);
      if (r.waitingKey) {
        r.waitingKey = false;
        resume(r);
      }
      return true;
    }

    function ready() {
      post({ type: 'wb:ready' });
    }

    return { ready: ready, handle: handle, keydown: keydown };
  }

  // localSeconds is Timer in the browser: real local seconds since midnight (P2-9).
  function localSeconds() {
    const d = new Date();
    return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
  }

  // boot wires a session to the runner page: messages only from window.parent (an opaque origin cannot check
  // the sender's origin), replies to the origin in data-wb-parent, keys from the document.
  function boot() {
    const element = document.getElementById('wb-screen');
    const parentOrigin = document.documentElement.dataset.wbParent || '';
    if (!element || !parentOrigin || window.parent === window) return;
    const channel = new MessageChannel();
    let tickFn = null;
    channel.port1.onmessage = function () {
      const fn = tickFn;
      tickFn = null;
      if (fn) fn();
    };
    const focusScreen = function () {
      element.focus({ preventScroll: true });
    };
    const session = createRunnerSession({
      post: function (msg) {
        window.parent.postMessage(msg, parentOrigin);
      },
      view: R.createScreenView(element),
      now: function () {
        return performance.now();
      },
      localSeconds: localSeconds,
      tick: function (fn) {
        tickFn = fn;
        channel.port2.postMessage(0);
        return function () {
          if (tickFn === fn) tickFn = null;
        };
      },
      frame: function (fn) {
        const id = requestAnimationFrame(fn);
        return function () {
          cancelAnimationFrame(id);
        };
      },
      wait: function (ms, fn) {
        const id = setTimeout(fn, ms);
        return function () {
          clearTimeout(id);
        };
      },
      focus: focusScreen,
    });
    window.addEventListener('message', function (event) {
      if (event.source !== window.parent) return;
      session.handle(event.data);
    });
    document.addEventListener('keydown', function (event) {
      if (session.keydown(event)) event.preventDefault();
    });
    element.addEventListener('pointerdown', focusScreen);
    session.ready();
  }

  R.checkRunnerMessage = checkRunnerMessage;
  R.runnerExitInfo = runnerExitInfo;
  R.createRunnerSession = createRunnerSession;
  // The runner page loads this script in <head>, before #wb-screen exists, so boot waits for the parsed document.
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof document.getElementById === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
  }
})();
```

- [ ] **Step 4: Run the unit script**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected: `wasbas runner unit: 17 checks OK`

- [ ] **Step 5: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains `wasbas runtime unit: 35 checks OK`, `wasbas runner unit: 17 checks OK` and the usual cross-check and case summary lines.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner iframe driver and message protocol" -- ui/js/wasbas/runtime/runner.js scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `detect-changes` lists only symbols in the two files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 2 files changed.

### Task C4: Runner page stylesheet (`wasbas-runner.css`)

**Files:**
- Create: `ui/css/wasbas-runner.css`
- Modify: `scripts/wasbas/test-runner-unit.mjs` (stylesheet check)

- [ ] **Step 1: Write the failing stylesheet check**

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
check('browser runtime files and this script stay below the line budget', () => {
```
New:
```js
// --- wasbas-runner.css (Task C4) ---

check('wasbas-runner.css holds the CGA palette, 32 unambiguous colour rules, the cursor and reduced motion', () => {
  const css = readFileSync(path.join(REPO_ROOT, 'ui', 'css', 'wasbas-runner.css'), 'utf8');
  const cga = ['000000', '0000aa', '00aa00', '00aaaa', 'aa0000', 'aa00aa', 'aa5500', 'aaaaaa', '555555', '5555ff', '55ff55', '55ffff', 'ff5555', 'ff55ff', 'ffff55', 'ffffff'];
  cga.forEach((hex, i) => {
    assert.ok(css.includes(`${R.screenPalette[i]}: #${hex};`), `palette ${i}`);
    assert.ok(css.includes(`.wb-row > [class^="wb-a-${i}-"] { color: var(--wb-c${i}); }`), `text colour ${i}`);
    assert.ok(css.includes(`.wb-row > [class$="-${i}"] { background-color: var(--wb-c${i}); }`), `background ${i}`);
  });
  // Every class attrClass produces matches exactly one text-colour prefix and one background suffix.
  const indexes = cga.map((_, i) => i);
  for (let a = 0; a < 256; a++) {
    const cls = R.attrClass(a);
    assert.deepEqual(indexes.filter((i) => cls.startsWith(`wb-a-${i}-`)), [a & 15], `${cls} text colour`);
    assert.deepEqual(indexes.filter((i) => cls.endsWith(`-${i}`)), [a >> 4], `${cls} background`);
  }
  assert.ok(css.includes('.wb-row > [data-cursor] {'));
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.wb-row > \[data-cursor\]\s*\{\s*animation: none;/);
  assert.ok(!/url\(|@import/i.test(css), 'no url() and no @import');
});

check('browser runtime files and this script stay below the line budget', () => {
```

- [ ] **Step 2: Run it, expect the new check to fail**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- Exit 1.
- `FAIL wasbas-runner.css holds the CGA palette, …` with `ENOENT: no such file or directory, open '…/ui/css/wasbas-runner.css'`.
- Final line: `wasbas runner unit: 1 of 18 checks failed`.

- [ ] **Step 3: Create the stylesheet**

File: `ui/css/wasbas-runner.css`
```css
/* WasBas runner page: the only stylesheet of the sandboxed runner iframe, named in its CSP (P2 Part 0 §6.1,
   §11). It sits outside the desktop shell, so the 16 console colours are the CGA palette as literals
   (--wb-c0 to --wb-c15). screen-view.js gives every attribute run exactly one class, wb-a-<fg>-<bg>: the text
   colour is selected by the class prefix and the background by the class suffix (32 rules instead of 256).
   Runs are inline blocks of the full row height, so backgrounds leave no gaps between rows. The block cursor
   is the inverted cell marked data-cursor; it blinks unless the user prefers reduced motion. */
:root {
    --wb-c0: #000000;
    --wb-c1: #0000aa;
    --wb-c2: #00aa00;
    --wb-c3: #00aaaa;
    --wb-c4: #aa0000;
    --wb-c5: #aa00aa;
    --wb-c6: #aa5500;
    --wb-c7: #aaaaaa;
    --wb-c8: #555555;
    --wb-c9: #5555ff;
    --wb-c10: #55ff55;
    --wb-c11: #55ffff;
    --wb-c12: #ff5555;
    --wb-c13: #ff55ff;
    --wb-c14: #ffff55;
    --wb-c15: #ffffff;
}

html,
body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--wb-c0);
}

.wb-screen {
    position: fixed;
    inset: 0;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 8px;
    background: var(--wb-c0);
    color: var(--wb-c7);
    outline: none;
    cursor: default;
}

.wb-grid,
.wb-probe {
    font-family: ui-monospace, "Cascadia Mono", "Cascadia Code", Consolas, "DejaVu Sans Mono", "Liberation Mono", Menlo, monospace;
    font-size: 16px;
    line-height: 1.2;
    font-kerning: none;
    font-variant-ligatures: none;
}

.wb-grid {
    flex: none;
    background: var(--wb-c0);
}

.wb-screen:focus-visible .wb-grid {
    box-shadow: 0 0 0 1px var(--wb-c8);
}

.wb-row {
    height: 1.2em;
    overflow: hidden;
    white-space: pre;
}

.wb-row > span {
    display: inline-block;
    height: 100%;
    vertical-align: top;
}

.wb-probe {
    position: absolute;
    top: 0;
    left: -10000px;
    display: inline-block;
    visibility: hidden;
    white-space: pre;
}

/* Text colour: the class starts with wb-a-<fg>-. */
.wb-row > [class^="wb-a-0-"] { color: var(--wb-c0); }
.wb-row > [class^="wb-a-1-"] { color: var(--wb-c1); }
.wb-row > [class^="wb-a-2-"] { color: var(--wb-c2); }
.wb-row > [class^="wb-a-3-"] { color: var(--wb-c3); }
.wb-row > [class^="wb-a-4-"] { color: var(--wb-c4); }
.wb-row > [class^="wb-a-5-"] { color: var(--wb-c5); }
.wb-row > [class^="wb-a-6-"] { color: var(--wb-c6); }
.wb-row > [class^="wb-a-7-"] { color: var(--wb-c7); }
.wb-row > [class^="wb-a-8-"] { color: var(--wb-c8); }
.wb-row > [class^="wb-a-9-"] { color: var(--wb-c9); }
.wb-row > [class^="wb-a-10-"] { color: var(--wb-c10); }
.wb-row > [class^="wb-a-11-"] { color: var(--wb-c11); }
.wb-row > [class^="wb-a-12-"] { color: var(--wb-c12); }
.wb-row > [class^="wb-a-13-"] { color: var(--wb-c13); }
.wb-row > [class^="wb-a-14-"] { color: var(--wb-c14); }
.wb-row > [class^="wb-a-15-"] { color: var(--wb-c15); }

/* Background: the class ends with -<bg>. */
.wb-row > [class$="-0"] { background-color: var(--wb-c0); }
.wb-row > [class$="-1"] { background-color: var(--wb-c1); }
.wb-row > [class$="-2"] { background-color: var(--wb-c2); }
.wb-row > [class$="-3"] { background-color: var(--wb-c3); }
.wb-row > [class$="-4"] { background-color: var(--wb-c4); }
.wb-row > [class$="-5"] { background-color: var(--wb-c5); }
.wb-row > [class$="-6"] { background-color: var(--wb-c6); }
.wb-row > [class$="-7"] { background-color: var(--wb-c7); }
.wb-row > [class$="-8"] { background-color: var(--wb-c8); }
.wb-row > [class$="-9"] { background-color: var(--wb-c9); }
.wb-row > [class$="-10"] { background-color: var(--wb-c10); }
.wb-row > [class$="-11"] { background-color: var(--wb-c11); }
.wb-row > [class$="-12"] { background-color: var(--wb-c12); }
.wb-row > [class$="-13"] { background-color: var(--wb-c13); }
.wb-row > [class$="-14"] { background-color: var(--wb-c14); }
.wb-row > [class$="-15"] { background-color: var(--wb-c15); }

.wb-row > [data-cursor] {
    animation: wb-cursor-blink 1.06s step-end infinite;
}

@keyframes wb-cursor-blink {
    50% {
        opacity: 0;
    }
}

@media (prefers-reduced-motion: reduce) {
    .wb-row > [data-cursor] {
        animation: none;
    }
}
```

- [ ] **Step 4: Run the unit script**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected: `wasbas runner unit: 18 checks OK`

- [ ] **Step 5: Run the web guards that scan the new runtime files and the stylesheet**

```bash
go test ./ui -run '(?i)(HardcodedUIToasts|NoLiteralTranslationFallbacks|ShippedWebAssetsLoadNothingExternal)' -count=1
```

Expected: `ok` for package `aurago/ui`. If anything fails, no failure may name `screen-view.js`, `runner.js` or `wasbas-runner.css`; report any other failure as foreign.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner page stylesheet with the CGA palette" -- ui/css/wasbas-runner.css scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `detect-changes` lists only the two files (CSS has no symbols). Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 2 files changed.

### Task C5: IDE runner controller (`wasbas-run.js`)

**Files:**
- Create: `ui/js/desktop/apps/wasbas/wasbas-run.js`
- Modify: `scripts/wasbas/test-runner-unit.mjs` (IDE runner checks with a tiny fake DOM)

- [ ] **Step 1: Write the failing IDE runner checks**

Edit: `scripts/wasbas/test-runner-unit.mjs`
Old:
```js
check('browser runtime files and this script stay below the line budget', () => {
```
New:
```js
// --- wasbas-run.js (Task C5) ---

// useFakeDom installs a tiny fake window (message listeners) and document (iframes that record what the IDE
// posts) as globals and loads wasbas-run.js once; send(frame, data) delivers a message from that frame's
// window, deliver(source, data) from any source.
let runnerIDE = null;
function useFakeDom() {
  const listeners = [];
  const frames = [];
  const win = {
    addEventListener(type, fn) {
      if (type === 'message') listeners.push(fn);
    },
    removeEventListener(type, fn) {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
  };
  const doc = {
    createElement(tag) {
      const el = { tag, className: '', src: '', attributes: {}, posted: [], removed: false, focused: 0 };
      el.setAttribute = (name, value) => {
        el.attributes[name] = String(value);
      };
      el.remove = () => {
        el.removed = true;
      };
      el.focus = () => {
        el.focused++;
      };
      el.contentWindow = { postMessage: (msg, origin, transfer) => el.posted.push({ msg, origin, transfer }) };
      frames.push(el);
      return el;
    },
  };
  const host = {
    children: [],
    appendChild(el) {
      this.children.push(el);
      return el;
    },
  };
  globalThis.window = win;
  globalThis.document = doc;
  if (!runnerIDE) {
    const filename = path.join(REPO_ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', 'wasbas-run.js');
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    runnerIDE = win.WasBasIDE;
  }
  const deliver = (source, data) => {
    for (const fn of listeners.slice()) fn({ data, source });
  };
  return { host, frames, listeners, IDE: runnerIDE, deliver, send: (frame, data) => deliver(frame.contentWindow, data) };
}

const BUILD_OK = { ok: true, profile: 'ide', entry: 'src/main.bas', diagnostics: [], wasm_b64: 'AGFzbQEAAAA=', debug_map: TEST_MAP, modules: ['src/main.bas'], imports: ['wb.print_str'], sizes: { code: 1, data: 0, total: 8 } };
const lastSent = (frame, type) => frame.posted.filter((p) => p.msg.type === type).at(-1);
const echoT = (k) => k;

check('createRunner builds, waits for wb:ready, posts wb:run and accepts only its own messages', async () => {
  const dom = useFakeDom();
  const calls = [];
  const statuses = [];
  const outs = [];
  const exits = [];
  const builds = [];
  const runner = dom.IDE.createRunner({
    host: dom.host,
    api: async (url, opts) => {
      calls.push({ url, opts });
      return BUILD_OK;
    },
    t: echoT,
    onStdout: (text) => outs.push(text),
    onStatus: (state) => statuses.push(state),
    onExit: (info) => exits.push(info),
    onBuild: (info) => builds.push(info),
  });
  const frame = dom.frames[0];
  assert.equal(dom.host.children[0], frame);
  assert.equal(frame.tag, 'iframe');
  assert.equal(frame.className, 'wb-runner-frame');
  assert.deepEqual(frame.attributes, { sandbox: 'allow-scripts allow-pointer-lock', allow: 'autoplay; gamepad', referrerpolicy: 'no-referrer', title: 'desktop.app_wasbas' });
  assert.equal(frame.src, '/api/desktop/wasbas/runner');
  assert.equal(dom.listeners.length, 1);
  dom.send(frame, { type: 'wb:ready' });
  const files = [{ path: 'wasbas.json', text: '{}' }, { path: 'src/main.bas', text: 'Print 1\n' }];
  await runner.run({ files, entry: '', profile: 'ide' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/wasbas/build');
  assert.equal(calls[0].opts.method, 'POST');
  assert.equal(calls[0].opts.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].opts.body), { files, profile: 'ide' });
  assert.deepEqual(builds, [{ ok: true, profile: 'ide', entry: 'src/main.bas', diagnostics: [], modules: ['src/main.bas'], imports: ['wb.print_str'], sizes: { code: 1, data: 0, total: 8 } }]);
  const sent = lastSent(frame, 'wb:run');
  assert.equal(sent.origin, '*');
  assert.deepEqual([...new Uint8Array(sent.msg.wasm)], [0, 97, 115, 109, 1, 0, 0, 0]);
  assert.deepEqual(sent.transfer, [sent.msg.wasm]);
  assert.deepEqual(sent.msg.debugMap, TEST_MAP);
  assert.equal(sent.msg.profile, 'ide');
  assert.equal(sent.msg.fuel, 1000000);
  const runId = sent.msg.runId;
  assert.equal(typeof runId, 'string');
  assert.equal(frame.focused, 1);
  assert.equal(lastSent(frame, 'wb:focus').msg.runId, runId);
  assert.equal(runner.isRunning(), true);
  dom.send(frame, { type: 'wb:started', runId });
  dom.send(frame, { type: 'wb:stdout', runId, text: 'Hi' });
  dom.send(frame, { type: 'wb:stdout', runId: 'stale', text: 'old run' });
  dom.deliver({}, { type: 'wb:stdout', runId, text: 'other window' });
  dom.send(frame, { type: 'wb:status', runId, state: 'bogus' });
  dom.send(frame, { type: 'wb:status', runId, state: 'input' });
  const error = { number: 9, message: 'Subscript out of range', line: 4, col: 1, file: 'src/main.bas' };
  dom.send(frame, { type: 'wb:exit', runId, status: 'error', exitCode: 0, error, detail: '' });
  assert.deepEqual(outs, ['Hi']);
  assert.deepEqual(statuses, ['building', 'running', 'input', 'idle']);
  assert.deepEqual(exits, [{ status: 'error', exitCode: 0, error, detail: '', diagnostics: [], replaced: false, message: '' }]);
  assert.equal(runner.isRunning(), false);
  runner.dispose();
  assert.equal(frame.removed, true);
  assert.equal(dom.listeners.length, 0);
});

check('createRunner reports build failures, server and network errors, and stop() cancels a build', async () => {
  const dom = useFakeDom();
  const statuses = [];
  const exits = [];
  const builds = [];
  const diagnostics = [{ code: 'WB2001', severity: 'error', message: 'Unknown name x', file: 'src/main.bas', line: 1, col: 7 }];
  let mode = 'diagnostics';
  let release = null;
  const api = async () => {
    if (mode === 'network') throw new TypeError('Failed to fetch');
    if (mode === 'server') {
      const err = new Error('too_large');
      err.status = 413;
      err.body = { error: 'too_large' };
      throw err;
    }
    if (mode === 'hang') {
      return new Promise((resolve) => {
        release = resolve;
      });
    }
    return { ok: false, profile: 'debug', entry: 'src/main.bas', diagnostics, wasm_b64: '', debug_map: null, modules: [], imports: [], sizes: { code: 0, data: 0, total: 0 } };
  };
  const runner = dom.IDE.createRunner({ host: dom.host, api, t: echoT, onStdout() {}, onStatus: (s) => statuses.push(s), onExit: (info) => exits.push(info), onBuild: (info) => builds.push(info) });
  dom.send(dom.frames[0], { type: 'wb:ready' });
  await runner.run({ files: [], entry: '', profile: 'debug' });
  mode = 'network';
  await runner.run({ files: [], entry: '', profile: 'ide' });
  mode = 'server';
  await runner.run({ files: [], entry: '', profile: 'ide' });
  assert.deepEqual(exits[0], { status: 'build_failed', exitCode: 0, error: null, detail: '', diagnostics, replaced: false, message: '' });
  assert.deepEqual([exits[1].status, exits[1].message, exits[1].detail], ['trap', 'wasbas.run.network_error', 'wasbas.run.network_error']);
  assert.deepEqual([exits[2].status, exits[2].message, exits[2].detail], ['trap', 'too_large', 'too_large']);
  mode = 'hang';
  const pending = runner.run({ files: [], entry: '', profile: 'ide' });
  assert.equal(runner.isRunning(), true);
  await runner.stop();
  assert.deepEqual([exits[3].status, exits[3].replaced], ['stopped', false]);
  assert.equal(runner.isRunning(), false);
  release(BUILD_OK);
  await pending;
  assert.equal(exits.length, 4);
  assert.deepEqual(builds, [], 'onBuild fires only after a successful build that is still current');
  assert.deepEqual(statuses, ['building', 'idle', 'building', 'idle', 'building', 'idle', 'building', 'idle']);
  assert.equal(dom.frames[0].posted.length, 0);
  runner.dispose();
});

check('stop resolves on wb:exit, replaces an unresponsive runner after 500 ms; shortcuts and reloads are handled', async () => {
  const dom = useFakeDom();
  const exits = [];
  const shortcuts = [];
  const runner = dom.IDE.createRunner({ host: dom.host, api: async () => BUILD_OK, t: echoT, onStdout() {}, onStatus() {}, onExit: (info) => exits.push(info), onShortcut: (k) => shortcuts.push(k) });
  const first = dom.frames[0];
  dom.send(first, { type: 'wb:ready' });
  const request = { files: [], entry: '', profile: 'ide' };
  await runner.run(request);
  let runId = lastSent(first, 'wb:run').msg.runId;
  const stopping = runner.stop();
  assert.equal(lastSent(first, 'wb:stop').msg.runId, runId);
  dom.send(first, { type: 'wb:exit', runId, status: 'stopped', exitCode: 0, error: null, detail: '' });
  await stopping;
  assert.deepEqual([exits[0].status, exits[0].replaced], ['stopped', false]);
  await runner.run(request);
  runId = lastSent(first, 'wb:run').msg.runId;
  dom.send(first, { type: 'wb:key-shortcut', runId, key: 'Shift+F5' });
  dom.send(first, { type: 'wb:key-shortcut', runId, key: 'F6' });
  dom.send(first, { type: 'wb:key-shortcut', runId: 'old', key: 'F5' });
  assert.deepEqual(shortcuts, ['Shift+F5']);
  const began = Date.now();
  await runner.stop();
  assert.ok(Date.now() - began >= 450, 'the fallback waits about 500 ms');
  assert.deepEqual([exits[1].status, exits[1].replaced], ['stopped', true]);
  assert.equal(first.removed, true);
  assert.equal(dom.frames.length, 2);
  assert.equal(dom.host.children.at(-1), dom.frames[1]);
  dom.send(first, { type: 'wb:exit', runId, status: 'done', exitCode: 0, error: null, detail: '' });
  assert.equal(exits.length, 2, 'a late message from the replaced frame is dropped');
  const second = dom.frames[1];
  dom.send(second, { type: 'wb:ready' });
  await runner.run(request);
  assert.equal(lastSent(second, 'wb:run').msg.type, 'wb:run');
  assert.equal(runner.isRunning(), true);
  dom.send(second, { type: 'wb:ready' });
  assert.deepEqual([exits[2].status, exits[2].replaced], ['stopped', true]);
  assert.equal(runner.isRunning(), false);
  runner.dispose();
});

check('browser runtime files and this script stay below the line budget', () => {
```

- [ ] **Step 2: Run it, expect the three new checks to fail**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected:
- Exit 1.
- Three `FAIL createRunner …` / `FAIL stop resolves …` lines, each with `ENOENT: no such file or directory, open '…/ui/js/desktop/apps/wasbas/wasbas-run.js'`.
- Final line: `wasbas runner unit: 3 of 21 checks failed`.

- [ ] **Step 3: Create `wasbas-run.js`**

File: `ui/js/desktop/apps/wasbas/wasbas-run.js`
```js
// WasBas IDE runner (P2 Part 0 §6.4). WasBasIDE.createRunner builds the project through POST /api/wasbas/build
// and runs the module in the sandboxed runner iframe (/api/desktop/wasbas/runner, sandbox="allow-scripts
// allow-pointer-lock", opaque origin). Messages follow §6.2: the IDE posts with targetOrigin '*' (the frame's
// origin is opaque) and accepts a message only when event.source is the frame's own window and the message fits
// a fixed schema; except wb:ready and wb:key-shortcut it must also carry the current runId. Stop waits 500 ms
// for wb:exit and otherwise replaces the iframe, because a Release build has no fuel checks and never yields.
// Classic script; publishes WasBasIDE.createRunner.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    const RUNNER_URL = '/api/desktop/wasbas/runner';
    const BUILD_URL = '/api/wasbas/build';
    const READY_TIMEOUT_MS = 10000;
    const STOP_FALLBACK_MS = 500;
    const RUN_FUEL = 1000000;
    const MAX_STDOUT = 1 << 20;
    const MAX_TEXT = 2000;
    const PROFILES = ['debug', 'ide', 'release'];
    const STATES = ['running', 'input', 'sleeping', 'waiting_key'];
    const EXIT_STATUSES = ['done', 'error', 'stopped', 'trap'];
    const SHORTCUTS = ['F5', 'Shift+F5'];

    // fill replaces {name} placeholders (the ECalc pattern) in case ctx.t leaves them in place.
    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{' + name + '}').join(String(value));
        return out;
    }

    function isObject(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function isInt(value) {
        return typeof value === 'number' && Number.isInteger(value);
    }

    function clip(value, max) {
        return typeof value === 'string' ? value.slice(0, max) : '';
    }

    // base64Buffer decodes BuildResponse.wasm_b64 into a fresh ArrayBuffer, which is transferred to the runner.
    function base64Buffer(b64) {
        const binary = atob(String(b64));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes.buffer;
    }

    function cleanError(raw) {
        if (!isObject(raw) || !isInt(raw.number)) return null;
        return {
            number: raw.number,
            message: clip(raw.message, 400),
            line: isInt(raw.line) ? raw.line : 0,
            col: isInt(raw.col) ? raw.col : 0,
            file: clip(raw.file, 240),
        };
    }

    // checkIncoming returns a cleaned copy of a runner message (Part 0 §6.2, §7.3) or null.
    function checkIncoming(msg) {
        if (!isObject(msg) || typeof msg.type !== 'string') return null;
        if (msg.type === 'wb:ready') return { type: 'wb:ready' };
        if (typeof msg.runId !== 'string') return null;
        const base = { type: msg.type, runId: msg.runId };
        switch (msg.type) {
            case 'wb:started':
                return base;
            case 'wb:stdout':
                return typeof msg.text === 'string' ? Object.assign(base, { text: msg.text.slice(0, MAX_STDOUT) }) : null;
            case 'wb:status':
                return STATES.indexOf(msg.state) >= 0 ? Object.assign(base, { state: msg.state }) : null;
            case 'wb:exit':
                if (EXIT_STATUSES.indexOf(msg.status) < 0) return null;
                return Object.assign(base, { status: msg.status, exitCode: isInt(msg.exitCode) ? msg.exitCode : 0, error: cleanError(msg.error), detail: clip(msg.detail, MAX_TEXT) });
            case 'wb:key-shortcut':
                return SHORTCUTS.indexOf(msg.key) >= 0 ? Object.assign(base, { key: msg.key }) : null;
            default:
                return null;
        }
    }

    // exitInfo fills every field of the onExit payload (Part 0 §6.4).
    function exitInfo(fields) {
        return Object.assign({ status: 'stopped', exitCode: 0, error: null, detail: '', diagnostics: [], replaced: false, message: '' }, fields);
    }

    // buildSummary is the BuildResponse without the module bytes and the debug map (onBuild).
    function buildSummary(resp) {
        return {
            ok: resp.ok === true,
            profile: clip(resp.profile, 16),
            entry: clip(resp.entry, 240),
            diagnostics: Array.isArray(resp.diagnostics) ? resp.diagnostics : [],
            modules: Array.isArray(resp.modules) ? resp.modules : [],
            imports: Array.isArray(resp.imports) ? resp.imports : [],
            sizes: isObject(resp.sizes) ? resp.sizes : { code: 0, data: 0, total: 0 },
        };
    }

    // createRunner({host, api, t, onStdout, onStatus, onExit, onShortcut?, onBuild?}) → {run, stop, restart,
    // focus, fullscreen, isRunning, dispose} (Part 0 §6.4). The iframe is created at once, so it loads while the
    // user edits; run() waits at most READY_TIMEOUT_MS for its wb:ready.
    function createRunner(options) {
        const o = options || {};
        const host = o.host;
        const api = o.api;
        const t = (key, vars) => fill(typeof o.t === 'function' ? o.t(key, vars) : key, vars);
        let frame = null;
        let ready = false;
        let readyWaiters = [];
        let disposed = false;
        let seq = 0;
        let runCount = 0;
        let currentRunId = '';
        let lastRunId = '';
        let running = false;
        let building = false;
        let lastRequest = null;
        let stopping = null;

        function emit(name, value) {
            const fn = o[name];
            if (typeof fn !== 'function') return;
            try {
                fn(value);
            } catch (err) {
                console.error('wasbas runner: ' + name + ' failed', err);
            }
        }

        function newFrame() {
            if (frame) frame.remove();
            ready = false;
            frame = document.createElement('iframe');
            frame.className = 'wb-runner-frame';
            frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
            frame.setAttribute('allow', 'autoplay; gamepad');
            frame.setAttribute('referrerpolicy', 'no-referrer');
            frame.setAttribute('title', t('desktop.app_wasbas'));
            frame.src = RUNNER_URL;
            host.appendChild(frame);
        }

        function post(msg, transfer) {
            if (disposed || !frame || !frame.contentWindow) return false;
            frame.contentWindow.postMessage(msg, '*', transfer || []);
            return true;
        }

        function settleReady(value) {
            const waiters = readyWaiters;
            readyWaiters = [];
            for (const waiter of waiters) {
                clearTimeout(waiter.timer);
                waiter.resolve(value);
            }
        }

        // waitReady resolves true once the current frame has said wb:ready, false after READY_TIMEOUT_MS.
        function waitReady() {
            if (ready) return Promise.resolve(true);
            return new Promise((resolve) => {
                const waiter = { resolve: resolve, timer: 0 };
                waiter.timer = setTimeout(() => {
                    readyWaiters = readyWaiters.filter((w) => w !== waiter);
                    resolve(false);
                }, READY_TIMEOUT_MS);
                readyWaiters.push(waiter);
            });
        }

        function endRun(fields) {
            running = false;
            building = false;
            currentRunId = '';
            if (stopping) {
                const pending = stopping;
                stopping = null;
                clearTimeout(pending.timer);
                pending.resolve();
            }
            emit('onStatus', 'idle');
            emit('onExit', exitInfo(fields));
        }

        // requestErrorText is the onExit message for a failed build request: the network text when the server
        // was not reached (no HTTP status), else the server's message or error code.
        function requestErrorText(err) {
            if (!err || !err.status) return t('wasbas.run.network_error');
            const body = isObject(err.body) ? err.body : {};
            return clip(body.message, MAX_TEXT) || clip(body.error, MAX_TEXT) || clip(err.message, MAX_TEXT);
        }

        function onMessage(event) {
            if (disposed || !frame || !event || event.source !== frame.contentWindow) return;
            const msg = checkIncoming(event.data);
            if (!msg) return;
            if (msg.type === 'wb:ready') {
                ready = true;
                settleReady(true);
                if (running) endRun({ status: 'stopped', replaced: true });
                return;
            }
            if (msg.type === 'wb:key-shortcut') {
                if (msg.runId !== lastRunId) return;
                if (typeof o.onShortcut === 'function') emit('onShortcut', msg.key);
                else if (msg.key === 'F5') restart();
                else stop();
                return;
            }
            if (!running || msg.runId !== currentRunId) return;
            if (msg.type === 'wb:started') emit('onStatus', 'running');
            else if (msg.type === 'wb:stdout') {
                if (msg.text) emit('onStdout', msg.text);
            } else if (msg.type === 'wb:status') emit('onStatus', msg.state);
            else if (msg.type === 'wb:exit') endRun({ status: msg.status, exitCode: msg.exitCode, error: msg.error, detail: msg.detail });
        }

        // run builds request.files and posts the module to the runner. It resolves once the program is posted
        // (or the build failed); the program's end arrives through onExit.
        async function run(request) {
            if (disposed) return;
            const r = request || {};
            const req = {
                files: Array.isArray(r.files) ? r.files : [],
                entry: typeof r.entry === 'string' ? r.entry : '',
                profile: PROFILES.indexOf(r.profile) >= 0 ? r.profile : 'ide',
            };
            lastRequest = req;
            if (running) await stop();
            if (disposed) return;
            const mine = ++seq;
            building = true;
            emit('onStatus', 'building');
            const payload = { files: req.files, profile: req.profile };
            if (req.entry) payload.entry = req.entry;
            let resp;
            try {
                resp = await api(BUILD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
            } catch (err) {
                if (mine !== seq) return;
                const message = requestErrorText(err);
                endRun({ status: 'trap', detail: message, message: message });
                return;
            }
            if (mine !== seq) return;
            if (!isObject(resp) || resp.ok !== true || typeof resp.wasm_b64 !== 'string' || resp.wasm_b64 === '') {
                endRun({ status: 'build_failed', diagnostics: isObject(resp) && Array.isArray(resp.diagnostics) ? resp.diagnostics : [] });
                return;
            }
            emit('onBuild', buildSummary(resp));
            let wasm;
            try {
                wasm = base64Buffer(resp.wasm_b64);
            } catch (err) {
                endRun({ status: 'trap', detail: clip(String(err && err.message ? err.message : err), MAX_TEXT) });
                return;
            }
            const isReady = await waitReady();
            if (mine !== seq || disposed) return;
            if (!isReady) {
                newFrame();
                const message = t('wasbas.run.ready_timeout');
                endRun({ status: 'trap', detail: message, message: message });
                return;
            }
            building = false;
            runCount++;
            currentRunId = 'run-' + runCount + '-' + Math.random().toString(36).slice(2, 10);
            lastRunId = currentRunId;
            running = true;
            const debugMap = isObject(resp.debug_map) ? resp.debug_map : {};
            const profile = PROFILES.indexOf(resp.profile) >= 0 ? resp.profile : req.profile;
            post({ type: 'wb:run', runId: currentRunId, wasm: wasm, debugMap: debugMap, profile: profile, fuel: RUN_FUEL }, [wasm]);
            focus();
        }

        // stop asks the runner to stop and resolves on its wb:exit, or after STOP_FALLBACK_MS by replacing the
        // iframe. During a build it drops the build answer.
        function stop() {
            if (disposed) return Promise.resolve();
            if (stopping) return stopping.promise;
            if (!running) {
                if (building) {
                    seq++;
                    endRun({ status: 'stopped' });
                }
                return Promise.resolve();
            }
            const pending = { promise: null, resolve: null, timer: 0 };
            pending.promise = new Promise((resolve) => {
                pending.resolve = resolve;
            });
            pending.timer = setTimeout(() => {
                if (stopping !== pending) return;
                newFrame();
                endRun({ status: 'stopped', replaced: true });
            }, STOP_FALLBACK_MS);
            stopping = pending;
            post({ type: 'wb:stop', runId: currentRunId });
            return pending.promise;
        }

        async function restart() {
            if (disposed) return;
            await stop();
            if (lastRequest) await run(lastRequest);
        }

        function focus() {
            if (disposed || !frame) return;
            try {
                frame.focus();
            } catch (err) {
                // A detached frame cannot take focus.
            }
            if (ready) post({ type: 'wb:focus', runId: lastRunId || 'none' });
        }

        function fullscreen() {
            if (disposed || !frame || typeof frame.requestFullscreen !== 'function') return;
            try {
                Promise.resolve(frame.requestFullscreen()).then(() => focus(), () => {});
            } catch (err) {
                // Fullscreen is not allowed here; the runner stays in its pane.
            }
        }

        function dispose() {
            if (disposed) return;
            if (running) post({ type: 'wb:stop', runId: currentRunId });
            disposed = true;
            seq++;
            running = false;
            building = false;
            currentRunId = '';
            if (stopping) {
                clearTimeout(stopping.timer);
                stopping.resolve();
                stopping = null;
            }
            settleReady(false);
            window.removeEventListener('message', onMessage);
            if (frame) frame.remove();
            frame = null;
        }

        window.addEventListener('message', onMessage);
        newFrame();

        return {
            run: run,
            stop: stop,
            restart: restart,
            focus: focus,
            fullscreen: fullscreen,
            isRunning: () => running || building,
            dispose: dispose,
        };
    }

    IDE.createRunner = createRunner;
})();
```

- [ ] **Step 4: Run the unit script**

```bash
node scripts/wasbas/test-runner-unit.mjs
```

Expected: `wasbas runner unit: 21 checks OK` (the stop-fallback check takes about 0.5 s).

- [ ] **Step 5: Run the UI guards that scan the new desktop file**

```bash
go test ./ui -run '(?i)(LineBudget|SemanticChunkNames|HardcodedUIToasts|NoLiteralTranslationFallbacks|StaticI18nKeysExistInEnglishBundle|ShippedWebAssetsLoadNothingExternal)' -count=1
```

Expected:
- PASS, except the known foreign failure `TestFrontend_StaticI18nKeysExistInEnglishBundle` from `svg-magic.js` (Part 0 §11). Report that one; do not fix it.
- No failure may name `wasbas-run.js` or the keys `wasbas.run.network_error`, `wasbas.run.ready_timeout` or `desktop.app_wasbas`.
- Those keys come from Part D task D2 (batch 2). If they are missing, report BLOCKED on D2.

- [ ] **Step 6: Run the Node harness**

```bash
npm run test:wasbas
```

Expected:
- Exit 0.
- The output contains `wasbas runtime unit: 35 checks OK`, `wasbas runner unit: 21 checks OK` and the usual cross-check and case summary lines.
- A failure that names no Part C file is foreign: report it.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): IDE runner controller (build, iframe lifecycle, stop fallback)" -- ui/js/desktop/apps/wasbas/wasbas-run.js scripts/wasbas/test-runner-unit.mjs
```

Expected:
- `detect-changes` lists only symbols in the two files. Re-run it while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 2 files changed.
