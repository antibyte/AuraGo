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
