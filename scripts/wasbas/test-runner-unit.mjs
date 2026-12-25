// Unit tests for the browser-only WasBas runner files (P2 Part 0 §6.2–§7.3): the pure helpers of
// screen-view.js and, added by later tasks, the runner.js session driven through a fake env, the runner
// stylesheet and the IDE runner wasbas-run.js with a tiny fake DOM. Everything runs in Node; core.js and
// console.js come from node-host.mjs. Run: node scripts/wasbas/test-runner-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, REPO_ROOT, RUNTIME_DIR, RUNTIME_FILES } from './node-host.mjs';
import { checkEffects } from './test-effects-unit.mjs';
import { checkLiveAudio } from './test-live-audio.mjs';
import { checkBuildLifecycle } from './test-build-lifecycle.mjs';
// The browser-only runtime files, loaded after core.js and console.js like the runner page does.
const BROWSER_FILES = ['screen-view.js', 'runner.js'];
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

// fakeInstantiate turns a JS program into env.instantiate: body(wb, io, imports) returns {main, resume}. io.put
// writes text into the fake memory at 4096 and returns its length; io.print does that and calls wb.print_str;
// io.str(len) reads a string result that the host wrote at the scratch base 16. imports is the whole import
// object (P3: wb, wb_gfx, wb_in, wb_snd).
function fakeInstantiate(body) {
  return async (bytes, imports) => {
    const wb = imports.wb;
    const memory = new WebAssembly.Memory({ initial: 1 });
    const io = {
      put(text) {
        const units = new Uint16Array(memory.buffer, 4096, text.length);
        for (let i = 0; i < text.length; i++) units[i] = text.charCodeAt(i);
        return text.length;
      },
      print(text) {
        wb.print_str(4096, io.put(text));
      },
      str(len) {
        return String.fromCharCode(...new Uint16Array(memory.buffer, 16, len));
      },
    };
    const program = body(wb, io, imports);
    return { exports: { memory, wb_set_fuel() {}, wb_main: program.main, wb_resume: program.resume } };
  };
}

function runMsg(runId, wasm) {
  return { type: 'wb:run', runId, wasm: wasm || new ArrayBuffer(8), debugMap: TEST_MAP, profile: 'ide', fuel: 1000 };
}

const types = (env) => env.posted.map((m) => m.type);

check('validate effect preview messages and both command catalogues', () => checkEffects(R, fakeEnv, fakeInstantiate));
check('checkRunnerMessage accepts the three IDE messages and cleans wb:run', () => {
  const C = R.checkRunnerMessage;
  for (const bad of [null, [], { type: 'wb:stop' }, { type: 'wb:stop', runId: '' }]) assert.equal(C(bad), null);
  assert.equal(C({ type: 'wb:stop', runId: 'x'.repeat(65) }), null);
  assert.equal(C({ type: 'wb:exit', runId: 'a' }), null);
  assert.deepEqual(C({ type: 'wb:stop', runId: 'a', extra: 1 }), { type: 'wb:stop', runId: 'a' });
  assert.deepEqual(C({ type: 'wb:focus', runId: 'a' }), { type: 'wb:focus', runId: 'a' });
  assert.equal(C({ type: 'wb:run', runId: 'a', wasm: new Uint8Array(4) }), null);
  assert.equal(C({ type: 'wb:run', runId: 'a', wasm: new ArrayBuffer(0) }), null);
  const wasm = new ArrayBuffer(4);
  assert.deepEqual(C({ type: 'wb:run', runId: 'a', wasm, fuel: 0.5, profile: 'fast', debugMap: [] }), { type: 'wb:run', runId: 'a', wasm, debugMap: {}, profile: 'ide', fuel: 1000000, store: null });
  const kept = C({ type: 'wb:run', runId: 'a', wasm, fuel: 500, profile: 'release', debugMap: TEST_MAP });
  assert.deepEqual([kept.fuel, kept.profile, kept.debugMap], [500, 'release', TEST_MAP]);
});

check('runnerExitInfo maps exceptions like node-host and positions errors through the debug map', () => {
  const X = R.runnerExitInfo;
  assert.deepEqual(X(new R.WasBasExit(3), TEST_MAP), { status: 'done', exitCode: 3, error: null, detail: '' });
  assert.deepEqual(X(new R.WasBasRuntimeError(9, 3), TEST_MAP), { status: 'error', exitCode: 0, error: { number: 9, message: 'Subscript out of range', line: 4, col: 1, file: 't.bas' }, detail: '' });
  assert.deepEqual(X(new R.WasBasRuntimeError(11, 99), TEST_MAP).error, { number: 11, message: 'Division by zero', line: 0, col: 0, file: '' });
  assert.deepEqual(X(new R.WasBasRuntimeError(1000, 3, 'boom'), TEST_MAP).error, { number: 1000, message: 'Unhandled exception: boom', line: 4, col: 1, file: 't.bas', detail: 'boom' });
  assert.equal(X(new R.WasBasRuntimeError(1000, 3, 'x'.repeat(2500)), TEST_MAP).error.detail.length, 2000);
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

check('a run that never yields keeps only the last STREAM_KEEP units of undrained stdout', async () => {
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb, io) => ({
      main() {
        for (let i = 0; i < 1000; i++) io.print('x'.repeat(999) + '\n');
        io.print('END');
        return 0;
      },
      resume() {
        return 0;
      },
    })),
  });
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('big'));
  const text = env.posted.filter((m) => m.type === 'wb:stdout').map((m) => m.text).join('');
  assert.ok(text.length <= 2 * R.STREAM_KEEP, 'stdout length ' + text.length);
  assert.ok(text.endsWith('END'));
  const exit = env.posted.find((m) => m.type === 'wb:exit');
  assert.ok(exit, 'the run ended');
  assert.equal(exit.status, 'done');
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
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.filter((name) => name !== 'gfx-webgl.js').map((name) => name.slice(0, -3)), 'browser files and the WebGL2 device register no host module');
});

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
    addEventListener() {}, removeEventListener() {},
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
    for (const name of ['wasbas-devices.js', 'wasbas-run.js']) vm.runInThisContext(readFileSync(path.join(REPO_ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', name), 'utf8'), { filename: name });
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

check('live audio requires a fresh desktop gesture and stays scoped to one run', () => checkLiveAudio(R, useFakeDom, BUILD_OK));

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
  assert.deepEqual(sent.transfer, [sent.msg.wasm, sent.msg.devicePort]); // the private device port travels with the module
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

check('createRunner advertises SIMD only for a successful Release feature probe', async () => {
  const validate = WebAssembly.validate;
  const dom = useFakeDom();
  const requests = [];
  const api = async (_, opts) => {
    requests.push(JSON.parse(opts.body));
    return { ok: false, diagnostics: [] };
  };
  const runner = dom.IDE.createRunner({ host: dom.host, api, t: echoT });
  try {
    const request = { files: [], profile: 'release' };
    await runner.run(request);
    assert.deepEqual(requests.shift(), { ...request, simd: true });
    WebAssembly.validate = () => false;
    await runner.run(request);
    assert.deepEqual(requests.shift(), request);
    WebAssembly.validate = () => { throw new Error('restricted'); };
    await runner.run(request);
    assert.deepEqual(requests.shift(), request);
  } finally {
    WebAssembly.validate = validate;
    runner.dispose();
  }
});

check('createRunner answers asset requests from the project the run started with', async () => {
  const dom = useFakeDom();
  let root = 'WasBas/a';
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(url);
    return { status: 200, arrayBuffer: async () => new ArrayBuffer(2) };
  };
  try {
    const runner = dom.IDE.createRunner({ host: dom.host, api: async () => BUILD_OK, t: echoT, onStdout() {}, onStatus() {}, onExit() {}, assetRoot: () => root });
    const frame = dom.frames[0];
    dom.send(frame, { type: 'wb:ready' });
    await runner.run({ files: [{ path: 'src/main.bas', text: 'Print 1\n' }], entry: '', profile: 'ide' });
    const runId = lastSent(frame, 'wb:run').msg.runId;
    root = 'WasBas/b';
    dom.send(frame, { type: 'wb:asset-request', runId, reqId: 1, path: 'assets/dot.png' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(urls.length, 1);
    assert.ok(urls[0].includes('WasBas%2Fa%2Fassets%2Fdot.png'), urls[0]);
    assert.ok(!urls[0].includes('WasBas%2Fb'));
    root = null;
    dom.send(frame, { type: 'wb:exit', runId, status: 'stopped', exitCode: 0, error: null, detail: '' });
    const data = new Uint8Array([1, 3, 5]);
    await runner.run({ files: [], assets: new Map([['assets/dot.png', data]]) });
    const next = lastSent(frame, 'wb:run').msg.runId;
    for (const reqId of [2, 3]) {
      dom.send(frame, { type: 'wb:asset-request', runId: next, reqId, path: 'assets/dot.png' });
      const reply = lastSent(frame, 'wb:asset').msg;
      assert.deepEqual(new Uint8Array(reply.bytes), data);
      assert.notEqual(reply.bytes, data.buffer);
    }
    assert.equal(urls.length, 1);
    runner.dispose();
  } finally {
    globalThis.fetch = realFetch;
  }
});

check('createRunner keeps the project a run started in when it changes during the build', async () => {
  const dom = useFakeDom();
  let root = 'WasBas/a';
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(url);
    return { status: 200, arrayBuffer: async () => new ArrayBuffer(2) };
  };
  try {
    const api = async () => {
      root = 'WasBas/b'; // the user opens project B while A builds
      return BUILD_OK;
    };
    const runner = dom.IDE.createRunner({ host: dom.host, api, t: echoT, onStdout() {}, onStatus() {}, onExit() {}, assetRoot: () => root });
    const frame = dom.frames[0];
    dom.send(frame, { type: 'wb:ready' });
    await runner.run({ files: [{ path: 'src/main.bas', text: 'Print 1\n' }], entry: '', profile: 'ide' });
    const runId = lastSent(frame, 'wb:run').msg.runId;
    dom.send(frame, { type: 'wb:asset-request', runId, reqId: 1, path: 'assets/dot.png' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(urls.length, 1);
    assert.ok(urls[0].includes('WasBas%2Fa%2Fassets%2Fdot.png'), urls[0]);
    runner.dispose();
  } finally {
    globalThis.fetch = realFetch;
  }
});

check('createRunner aborts a pending build on replacement, stop and disposal', () => checkBuildLifecycle(useFakeDom, BUILD_OK));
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

// --- runner.js P3: graphics, Flip, assets, audio hint (P3 Task C5) ---

// fakeDevice returns a device with the given methods; every other method is a no-op that counts its calls in
// device.calls[name].
function fakeDevice(methods) {
  const calls = {};
  const target = Object.assign({ calls }, methods);
  return new Proxy(target, {
    get(t, name) {
      if (name in t || typeof name !== 'string' || name === 'then') return t[name];
      return () => {
        calls[name] = (calls[name] || 0) + 1;
      };
    },
  });
}

// fireFrames runs every animation frame callback that is still pending, in order, like one browser frame.
function fireFrames(env) {
  const due = env.frames.filter((f) => !f.cancelled && !f.fired);
  for (const f of due) {
    f.fired = true;
    f.fn();
  }
  return due.length;
}

check('a Flip waits for an animation frame, then advances the frame, presents once and resumes', async () => {
  const seen = [];
  const env = fakeEnv();
  env.gfxDevice = fakeDevice({ now: () => env.clock, newImage: () => ({}) });
  env.showCanvas = (visible) => seen.push('canvas ' + visible);
  env.instantiate = fakeInstantiate((wb, io, imports) => ({
    main() {
      imports.wb_gfx.rect(10, 10, 40, 40, 0x00ff00, -1);
      seen.push('step ' + imports.wb_gfx.fixed_step(1 / 60, 0));
      return imports.wb_gfx.flip();
    },
    resume() {
      seen.push('step ' + imports.wb_gfx.fixed_step(1 / 60, 0));
      return 0;
    },
  }));
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('g1'));
  assert.deepEqual(seen, ['canvas false', 'step 0']);
  assert.equal(env.gfxDevice.calls.rect, 1);
  assert.equal(env.gfxDevice.calls.present, undefined, 'nothing is presented before the frame');
  assert.equal(fireFrames(env), 2, 'the render tick and the Flip wait');
  assert.deepEqual(seen, ['canvas false', 'step 0', 'canvas true', 'step -1']);
  assert.equal(env.gfxDevice.calls.present, 1);
  assert.deepEqual(env.posted.at(-1), { type: 'wb:exit', runId: 'g1', status: 'done', exitCode: 0, error: null, detail: '' });
});

check('LoadImage asks the IDE for the asset, shows loading after 200 ms and resumes with the decoded image', async () => {
  const seen = [];
  const env = fakeEnv();
  env.gfxDevice = fakeDevice({
    now: () => env.clock,
    newImage: () => ({}),
    decodeImage: async (bytes) => {
      seen.push('decode ' + bytes.byteLength);
      return { width: 2, height: 1, data: Uint8ClampedArray.of(255, 0, 0, 255, 0, 0, 0, 0) };
    },
  });
  env.instantiate = fakeInstantiate((wb, io, imports) => ({
    main() {
      return imports.wb_gfx.load_image(4096, io.put('assets/dot.png'), 2);
    },
    resume() {
      const id = wb.res_i32();
      seen.push(id, imports.wb_gfx.get_pixel(id, 0, 0, 2), imports.wb_gfx.get_pixel(id, 1, 0, 2));
      return 0;
    },
  }));
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('a1'));
  assert.deepEqual(env.posted.at(-1), { type: 'wb:asset-request', runId: 'a1', reqId: 1, path: 'assets/dot.png' });
  assert.deepEqual(env.waits.map((w) => w.ms), [200, 30000]);
  env.waits[0].fn();
  assert.deepEqual(env.posted.at(-1), { type: 'wb:status', runId: 'a1', state: 'loading' });
  session.handle({ type: 'wb:asset', runId: 'a1', reqId: 2, ok: true, bytes: new ArrayBuffer(3), error: null });
  assert.deepEqual(seen, [], 'a reply for another request is dropped');
  session.handle({ type: 'wb:asset', runId: 'a1', reqId: 1, ok: true, bytes: new ArrayBuffer(3), error: null });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(seen, ['decode 3', 1, 0xff0000, -1]);
  assert.equal(env.waits[1].cancelled, true);
  assert.deepEqual(types(env), ['wb:started', 'wb:asset-request', 'wb:status', 'wb:status', 'wb:exit']);
  assert.equal(env.posted.at(-1).status, 'done');
});

check('a failed asset reply ends the load with error 53 at its line', async () => {
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb, io, imports) => ({
      main() {
        return imports.wb_snd.load_sound(4096, io.put('assets/none.wav'), 3);
      },
      resume() {
        wb.res_i32();
        return 0;
      },
    })),
  });
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('a2'));
  assert.equal(env.posted.at(-1).type, 'wb:asset-request');
  session.handle({ type: 'wb:asset', runId: 'a2', reqId: 1, ok: false, bytes: null, error: 'not_found' });
  assert.deepEqual(env.posted.at(-1), { type: 'wb:exit', runId: 'a2', status: 'error', exitCode: 0, error: { number: 53, message: 'File not found', line: 4, col: 1, file: 't.bas' }, detail: '' });
});

check('a sound call with a suspended audio context posts wb:audio-blocked once per run', async () => {
  const env = fakeEnv();
  env.audioDevice = fakeDevice({ blocked: () => true });
  env.instantiate = fakeInstantiate((wb, io, imports) => ({
    main() {
      imports.wb_snd.beep();
      return wb.sleep(10);
    },
    resume() {
      assert.equal(imports.wb_snd.tone(440, 100, 0), 0);
      return 0;
    },
  }));
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('s1'));
  assert.deepEqual(types(env), ['wb:started', 'wb:audio-blocked']);
  assert.equal(env.posted[1].runId, 's1');
  env.waits[0].fn();
  assert.deepEqual(types(env), ['wb:started', 'wb:audio-blocked', 'wb:exit']);
});

// --- runner.js P4c: the QB screen (P4c Part G) ---

// The fake program yields after every 9 ms of fake clock, asks for an Input line when ask is set and Flips once when
// flip is set (WAIT &H3DA, 8 runs __QbFlush, then Flip). Its wb_qb_flush stands in for qbscreen.__QbFlush: it
// presents a side × side frame of index 0, or hides the QB screen when side is 0.
check('QB screen: wb_qb_flush runs at most once per animation frame until the first Flip and once at exit; a QB Flip paints no gfx2d frame; the 4:3 canvas shows, gives way to Input and hides after SCREEN 0', async () => {
  const seen = [];
  let flushes = 0;
  let side = 2;
  let ask = false;
  let flip = false;
  const env = fakeEnv();
  env.gfxDevice = fakeDevice({ now: () => env.clock });
  env.qbDevice = { present: (w, h, rgba) => seen.push('present ' + w + 'x' + h + ' ' + (rgba ? rgba.length : 'null')) };
  env.showQb = (visible) => seen.push('qb ' + visible);
  const program = fakeInstantiate((wb, io, imports) => {
    const loop = () => {
      if (ask) {
        ask = false;
        return wb.input_line();
      }
      if (flip) {
        flip = false;
        return imports.wb_gfx.flip();
      }
      for (;;) {
        if (wb.slice() === 1) return 1;
        env.clock += 3;
      }
    };
    return { main: loop, resume: loop };
  });
  env.instantiate = async (bytes, imports) => {
    const instance = await program(bytes, imports);
    instance.exports.wb_qb_flush = () => {
      flushes++;
      imports.wb_gfx.qb_present(16, side * side, side, side, 1024, side > 0 ? 768 : 0);
    };
    return instance;
  };
  const session = R.createRunnerSession(env);
  await session.handle(runMsg('q1'));
  for (let i = 0; i < 3; i++) env.ticks.at(-1).fn();
  assert.equal(flushes, 0, 'yields alone do not flush');
  assert.equal(fireFrames(env), 1);
  assert.equal(flushes, 1, 'one flush for the one animation frame after four yields');
  env.ticks.at(-1).fn();
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  ask = true;
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  assert.equal(session.keydown(key('Enter')), true);
  assert.equal(fireFrames(env), 1);
  side = 0;
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  side = 2;
  flip = true;
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 2, 'the render frame, which still flushes, and the Flip wait');
  assert.equal(flushes, 6);
  env.ticks.at(-1).fn();
  env.ticks.at(-1).fn();
  assert.equal(fireFrames(env), 1);
  assert.equal(flushes, 6, 'no flush at yields after the first completed Flip');
  assert.equal(env.gfxDevice.calls.present, undefined, 'a Flip without an open gfx2d screen presents no gfx2d frame');
  session.handle({ type: 'wb:stop', runId: 'q1' });
  assert.deepEqual(env.posted.filter((m) => m.type === 'wb:exit'), [{ type: 'wb:exit', runId: 'q1', status: 'stopped', exitCode: 0, error: null, detail: '' }]);
  assert.equal(fireFrames(env), 0);
  assert.equal(flushes, 7, 'six animation frames and the exit');
  assert.deepEqual(seen, [
    'qb false',
    'present 2x2 16', 'qb true',
    'present 2x2 16',
    'present 2x2 16', 'qb false',
    'present 2x2 16', 'qb true',
    'present 0x0 null', 'qb false',
    'present 2x2 16', 'qb true',
    'present 2x2 16',
  ]);
  assert.equal(typeof R.createQbDevice, 'function');
  const css = readFileSync(path.join(REPO_ROOT, 'ui', 'css', 'wasbas-runner.css'), 'utf8');
  assert.match(css, /\.wb-qb \{[^}]*width: min\(100vw, calc\(100vh \* 4 \/ 3\)\);\s*height: min\(100vh, calc\(100vw \* 3 \/ 4\)\);\s*image-rendering: pixelated;/);
  assert.match(css, /\.wb-qb\[hidden\] \{\s*display: none;/);
});

// --- P4c Part K: the program store (wb:run store in, wb:store out) ---

check('a run starts from the wb:run store and posts wb:store at most every 500 ms at yields and after CLOSE 0 at exit', async () => {
  assert.equal(R.checkRunnerMessage(Object.assign(runMsg('k0'), { store: { version: 2, data: {}, files: {} } })).store, null);
  let n = 0;
  const env = fakeEnv({
    instantiate: fakeInstantiate((wb, io, imports) => {
      const save = (text) => imports.wb_io.save_data(4096, io.put(text), 4096, text.length, 1);
      return {
        main() {
          save('a');
          return wb.sleep(1);
        },
        resume() {
          n++;
          save('b' + n);
          return n < 3 ? wb.sleep(1) : 0;
        },
      };
    }),
  });
  const session = R.createRunnerSession(env);
  await session.handle(Object.assign(runMsg('k1'), { store: { version: 1, data: { x: '1' }, files: {} } }));
  env.waits[0].fn();
  env.clock = 600;
  env.waits[1].fn();
  env.waits[2].fn();
  assert.deepEqual(types(env), ['wb:started', 'wb:store', 'wb:store', 'wb:store', 'wb:exit']);
  const stores = env.posted.filter((m) => m.type === 'wb:store');
  assert.deepEqual(stores[0], { type: 'wb:store', runId: 'k1', store: { version: 1, data: { x: '1', a: 'a' }, files: {} } });
  assert.deepEqual(Object.keys(stores[1].store.data), ['x', 'a', 'b1', 'b2'], 'b1 waited for the 500 ms');
  assert.deepEqual(Object.keys(stores[2].store.data), ['x', 'a', 'b1', 'b2', 'b3'], 'the exit sends the last change');
  // An open writer is committed at the end (here a Stop) and only then sent.
  const env2 = fakeEnv({
    instantiate: fakeInstantiate((wb, io, imports) => ({
      main() {
        imports.wb_io.open(4096, io.put('log.txt'), 2, 1, 1);
        imports.wb_io.write(1, 4096, io.put('hi'), 1);
        return wb.sleep(100);
      },
      resume() {
        return 0;
      },
    })),
  });
  const session2 = R.createRunnerSession(env2);
  await session2.handle(runMsg('k2'));
  assert.deepEqual(types(env2), ['wb:started']);
  session2.handle({ type: 'wb:stop', runId: 'k2' });
  assert.deepEqual(types(env2), ['wb:started', 'wb:store', 'wb:exit']);
  assert.deepEqual(env2.posted[1].store, { version: 1, data: {}, files: { 'log.txt': 'hi' } });
  assert.equal(env2.posted[2].status, 'stopped');
});

check('createRunner loads the store before wb:run, PUTs wb:store one at a time (the latest wins) and keeps a refused copy', async () => {
  const dom = useFakeDom();
  const calls = [];
  const puts = [];
  const errors = [];
  const saved = { version: 1, data: { hi: '1' }, files: {} };
  const api = async (url, opts) => {
    calls.push(((opts && opts.method) || 'GET') + ' ' + url);
    return opts && opts.method === 'POST' ? BUILD_OK : saved;
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (url, opts) => new Promise((resolve) => puts.push({ url, method: opts.method, hi: JSON.parse(opts.body).data.hi, resolve }));
  try {
    const runner = dom.IDE.createRunner({ host: dom.host, api, t: echoT, onStdout() {}, onStatus() {}, onExit() {}, assetRoot: () => 'WasBas/p', onStoreError: () => errors.push('store') });
    const frame = dom.frames[0];
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const store = (hi) => ({ version: 1, data: { hi }, files: {} });
    dom.send(frame, { type: 'wb:ready' });
    await runner.run({ files: [], entry: '', profile: 'ide' });
    assert.deepEqual(calls, ['POST /api/wasbas/build', 'GET /api/wasbas/save?root=WasBas%2Fp']);
    const runId = lastSent(frame, 'wb:run').msg.runId;
    assert.deepEqual(lastSent(frame, 'wb:run').msg.store, saved);
    for (const hi of ['2', '3', '4']) dom.send(frame, { type: 'wb:store', runId, store: store(hi) });
    dom.send(frame, { type: 'wb:store', runId: 'stale', store: store('x') });
    dom.send(frame, { type: 'wb:store', runId, store: { version: 2, data: {}, files: {} } });
    assert.deepEqual(puts.map((p) => [p.method, p.url, p.hi]), [['PUT', '/api/wasbas/save?root=WasBas%2Fp', '2']], 'one PUT at a time');
    puts[0].resolve({ status: 204 });
    await settle();
    assert.deepEqual(puts.map((p) => p.hi), ['2', '4'], 'the latest store wins');
    puts[1].resolve({ status: 413 });
    await settle();
    assert.deepEqual(errors, ['store']);
    dom.send(frame, { type: 'wb:exit', runId, status: 'done', exitCode: 0, error: null, detail: '' });
    await runner.run({ files: [], entry: '', profile: 'ide' });
    assert.deepEqual(lastSent(frame, 'wb:run').msg.store, store('4'), 'the next run starts from the refused copy');
    assert.equal(calls.filter((c) => c.startsWith('GET ')).length, 1);
    runner.dispose();
  } finally {
    globalThis.fetch = realFetch;
  }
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
