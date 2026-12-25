// Unit tests for the WasBas JS runtime (core.js, console.js) and the Node host (Part 0 §5, §6, §10).
// Run: node scripts/wasbas/test-runtime-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, mulberry32, runModule, RUNTIME_DIR, RUNTIME_FILES } from './node-host.mjs';

const R = loadRuntime();
const SCRATCH = 16;
const CORE_IMPORTS = [
  'format_i64', 'format_f64', 'scalar_op',
  'sleep', 'timer', 'slice', 'rt_error', 'end', 'math_sin', 'math_cos', 'math_tan', 'math_atan', 'math_exp', 'math_log', 'math_pow', 'fmt_f64', 'fmt_f32', 'parse_f64', 'res_i32', 'res_f64', 'res_str', 'err_take', 'rt_exc'];
const CONSOLE_IMPORTS = ['print_str', 'print_zone', 'cls', 'locate', 'color', 'width', 'input_line', 'inkey'];

// Hand-assembled module. Imports wb.print_str, wb.sleep, wb.rt_error; exports memory,
// wb_main (print "Hi" from the data segment at 16, return wb.sleep(7)), wb_resume
// (wb.rt_error(9, 3), unreachable) and wb_set_fuel (drops its argument).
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
// Hand-assembled P3 module. Imports wb_gfx.flip; exports memory, wb_main and wb_resume (each returns
// wb_gfx.flip(), so every resume flips again) and wb_set_fuel (ignores its argument).
const FLIP_MODULE = [
  '0061736d01000000',
  '0109026000017f60017f00',
  '020f010677625f67667804666c69700000',
  '030403000001',
  '0503010001',
  '072e04066d656d6f727902000777625f6d61696e00010977625f726573756d6500020b77625f7365745f6675656c0003',
  '0a0e03040010000b040010000b02000b',
].join('');

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

function hexBytes(hex) {
  return Uint8Array.from(hex.match(/../g), (h) => parseInt(h, 16));
}

function newHost(opts, maxPages) {
  const host = R.createHost(opts || {});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: maxPages || 16 }) });
  return host;
}

function show(host, text) {
  host.wb.print_str(SCRATCH, host.writeStr(text));
}

check('wb_host respects mode, grants, cancellation and closed handles', () => {
  for (const mode of ['html', 'aurago', 'backend']) {
    const requests = [];
    const host = newHost({hostInfo: {mode, capabilities: mode === 'html' ? [] : ['agent']}, hostRequest: q => requests.push(q)});
    const api = host.imports.wb_host;
    const result = n => host.readStr(SCRATCH, n);
    assert.equal(result(api.host_mode()), mode);
    assert.equal(result(api.host_version()), '1');
    assert.equal(api.host_can(SCRATCH, host.writeStr('agent')), mode === 'html' ? 0 : -1);
    const id = api.agent_ask(SCRATCH, host.writeStr('private prompt'));
    if (mode === 'html') {
      assert.equal(result(api.host_state(id)), 'error');
      assert.equal(result(api.host_error(id)), 'unavailable');
      assert.equal(requests.length, 0);
    } else {
      assert.equal(result(api.host_state(id)), 'pending');
      assert.equal(requests[0].args[0], 'private prompt');
      host.serviceReply({id, value:'answer'});
      assert.equal(result(api.host_state(id)), 'done');
      assert.equal(result(api.host_result(id)), 'answer');
      const pending = api.agent_ask(SCRATCH, host.writeStr('cancel this'));
      api.host_close(pending);
      assert.equal(requests.at(-1).op, 'cancel');
      host.serviceReply({id:pending, value:'late'});
      assert.equal(result(api.host_result(pending)), '');
    }
    api.host_close(id);
    assert.equal(result(api.host_state(id)), 'closed');
  }
});

check('formatDouble follows Part 0 §6.6', () => {
  const a = 0.1;
  const b = 0.2;
  const cases = [
    [0.1, '0.1'], [1e-5, '0.00001'], [1e-6, '1E-6'], [1e15, '1000000000000000'], [1e16, '1E+16'],
    [a + b, '0.30000000000000004'], [2.5, '2.5'], [-0, '0'], [0, '0'], [NaN, 'NaN'], [Infinity, 'Inf'],
    [-Infinity, '-Inf'], [-1.5, '-1.5'], [123456789, '123456789'], [0.000123, '0.000123'],
    [1234.5678, '1234.5678'], [1.5e300, '1.5E+300'], [5e-324, '5E-324'], [-2.5e-7, '-2.5E-7'], [100, '100'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatDouble(x), want, `formatDouble(${x})`);
});

check('formatSingle uses the first toPrecision that round-trips', () => {
  const cases = [
    [0.1, '0.1'], [1 / 3, '0.33333334'], [1e8, '1E+8'], [16777216, '16777216'], [16777218, '16777218'],
    [1e7, '10000000'], [123456.789, '123456.79'], [3.14159, '3.14159'], [-2.5, '-2.5'], [1e-6, '1E-6'],
    [0, '0'], [NaN, 'NaN'], [-Infinity, '-Inf'],
  ];
  for (const [x, want] of cases) assert.equal(R.formatSingle(Math.fround(x)), want, `formatSingle(${x})`);
});

check('parseVal follows Part 0 §6.6', () => {
  const cases = [
    ['  12abc', 12], ['-3.5e2', -350], ['1e', 1], ['.5', 0.5], ['&HFF', 255], ['1_000', 1], ['- 3', 0], ['', 0],
    ['&O17', 15], ['&B101', 5], ['&hff', 255], ['&H', 0], ['1.5D2', 150], ['\t42', 42], ['+.5e-1', 0.05],
    ['1e999999', Infinity], ['1e0000003', 1000], ['12.34.56', 12.34], ['e5', 0],
  ];
  for (const [text, want] of cases) assert.equal(R.parseVal(text), want, `parseVal(${JSON.stringify(text)})`);
  assert.ok(Object.is(R.parseVal('-0'), -0));
  assert.ok(Object.is(R.parseVal(''), 0));
});

check('runtimeMessage and the error classes', () => {
  assert.equal(R.runtimeMessage(9), 'Subscript out of range');
  assert.equal(R.runtimeMessage(28), 'Out of stack space');
  assert.equal(R.runtimeMessage(99), 'Runtime error 99');
  const err = new R.WasBasRuntimeError(9, 3);
  assert.ok(err instanceof Error);
  assert.equal(err.number, 9);
  assert.equal(err.stmt, 3);
  assert.equal(new R.WasBasExit(3).code, 3);
  assert.ok(new R.WasBasStop() instanceof Error);
  assert.ok(new R.WasBasInputExhausted() instanceof Error);
  assert.equal(R.ABI_VERSION, 1);
  assert.equal(R.SCRATCH_BASE, 16);
});

check('strings cross memory as UTF-16 code units; memory grows by pages', () => {
  const host = newHost({}, 3);
  const text = 'Hi' + String.fromCodePoint(0x1f600) + String.fromCharCode(0xd800);
  const n = host.writeStr(text);
  assert.equal(n, 5);
  assert.equal(host.readStr(SCRATCH, n), text);
  const long = 'x'.repeat(40000);
  assert.equal(host.writeStr(long), 40000);
  assert.equal(host.memory.buffer.byteLength, 2 * R.PAGE_BYTES);
  assert.equal(host.readStr(SCRATCH, 40000), long);
  assert.throws(() => host.writeStr('y'.repeat(200000)), (e) => e instanceof R.WasBasRuntimeError && e.number === 7 && e.stmt === -1);
});

check('the host provides the 31 wb imports', () => {
  const names = Object.keys(newHost().wb).sort();
  assert.equal(names.length, 31);
  assert.deepEqual(names, [...CORE_IMPORTS, ...CONSOLE_IMPORTS].sort());
});

check('sleep always suspends and advances the virtual clock on perform', () => {
  const host = newHost();
  assert.equal(host.wb.timer(), 0);
  assert.equal(host.wb.sleep(250), 1);
  assert.deepEqual(host.pending, { kind: 'sleep', ms: 250 });
  host.perform();
  assert.equal(host.pending, null);
  assert.equal(host.wb.timer(), 0.25);
  host.wb.sleep(-5);
  host.perform();
  assert.equal(host.wb.timer(), 0.25);
});

check('slice refills fuel on status 0, suspends by policy and throws after a stop request', () => {
  const answers = [false, true];
  const fuel = [];
  let stops = 0;
  const host = R.createHost({ fuel: 1234, sliceSuspends: () => answers.shift() });
  host.bind({ memory: new WebAssembly.Memory({ initial: 1 }), wb_set_fuel: (n) => fuel.push(n), wb_stop: () => stops++ });
  assert.equal(host.wb.slice(), 0);
  assert.deepEqual(fuel, [1234]);
  assert.equal(host.wb.slice(), 1);
  assert.deepEqual(host.pending, { kind: 'slice' });
  assert.equal(host.slices, 2);
  host.requestStop();
  assert.equal(stops, 1);
  assert.throws(() => host.wb.slice(), R.WasBasStop);
});

check('rt_error and end throw', () => {
  const host = newHost();
  assert.throws(() => host.wb.rt_error(9, 4), (e) => e instanceof R.WasBasRuntimeError && e.number === 9 && e.stmt === 4);
  assert.throws(() => host.wb.end(3), (e) => e instanceof R.WasBasExit && e.code === 3);
});

check('math imports follow Go math where JS differs', () => {
  const wb = newHost().wb;
  assert.equal(wb.math_pow(1, NaN), 1);
  assert.equal(wb.math_pow(-1, Infinity), 1);
  assert.equal(wb.math_pow(2, 10), 1024);
  assert.ok(Number.isNaN(wb.math_pow(NaN, 1)));
  assert.equal(wb.math_sin(0), 0);
  assert.equal(wb.math_exp(0), 1);
  assert.equal(wb.math_log(1), 0);
  assert.equal(wb.math_atan(0), 0);
});

check('fmt_f64, fmt_f32 and parse_f64 cross the scratch area', () => {
  const host = newHost();
  const wb = host.wb;
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(0.1)), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f32(Math.fround(0.1))), '0.1');
  assert.equal(host.readStr(SCRATCH, wb.fmt_f64(-1e16)), '-1E+16');
  assert.equal(wb.parse_f64(SCRATCH, host.writeStr('  -3.5e2')), -350);
});

check('res_str, res_i32 and res_f64 return the pending result', () => {
  const host = newHost();
  host.result.str = 'abc';
  assert.equal(host.readStr(SCRATCH, host.wb.res_str()), 'abc');
  assert.equal(host.wb.res_i32(), 0);
  assert.equal(host.wb.res_f64(), 0);
});

check('wellFormed replaces lone surrogates only', () => {
  const fffd = String.fromCharCode(0xfffd);
  const smile = String.fromCodePoint(0x1f600);
  assert.equal(R.wellFormed('a' + String.fromCharCode(0xdc00) + 'b'), 'a' + fffd + 'b');
  assert.equal(R.wellFormed(String.fromCharCode(0xd800)), fffd);
  assert.equal(R.wellFormed('x' + smile), 'x' + smile);
});

check('perform delivers input lines and ends with WasBasInputExhausted', () => {
  const host = newHost({ stdin: ['x'] });
  host.pending = { kind: 'input' };
  host.perform();
  assert.equal(host.result.str, 'x');
  host.pending = { kind: 'input' };
  assert.throws(() => host.perform(), R.WasBasInputExhausted);
});

check('print writes to the screen and to the stdout stream', () => {
  const host = newHost();
  show(host, 'Hello\n');
  assert.equal(host.console.stdout(), 'Hello\n');
  assert.equal(host.console.render(), 'Hello\n');
  assert.equal(host.console.touched, false);
});

check('print wraps after column 80 only when the next unit arrives', () => {
  const host = newHost();
  show(host, 'x'.repeat(80));
  assert.equal(host.console.col, 81);
  show(host, '\n');
  show(host, 'z');
  assert.equal(host.console.render(), 'x'.repeat(80) + '\nz\n');
  const other = newHost();
  show(other, 'x'.repeat(80) + 'y');
  assert.equal(other.console.render(), 'x'.repeat(80) + '\ny\n');
});

check('a newline below row 25 scrolls the screen up', () => {
  const host = newHost();
  let text = '';
  for (let i = 1; i <= 26; i++) text += 'L' + i + '\n';
  show(host, text);
  let want = '';
  for (let i = 3; i <= 26; i++) want += 'L' + i + '\n';
  assert.equal(host.console.render(), want);
  assert.equal(host.console.stdout(), text);
});

check('tab prints spaces up to the next multiple of 8, at least one', () => {
  const host = newHost();
  show(host, 'a\tb\n\tx');
  assert.equal(host.console.render(), 'a       b\n        x\n');
});

check('print_zone advances to the next 14-column zone or prints a newline', () => {
  const host = newHost();
  show(host, 'ab');
  host.wb.print_zone();
  show(host, 'c');
  assert.equal(host.console.render(), 'ab' + ' '.repeat(12) + 'c\n');
  const other = newHost();
  show(other, 'x'.repeat(69));
  other.wb.print_zone();
  assert.equal(other.console.col, 71);
  other.wb.print_zone();
  assert.equal(other.console.row, 2);
  assert.equal(other.console.stdout(), 'x'.repeat(69) + ' \n');
});

check('carriage return goes to column 1; control characters show as spaces', () => {
  const host = newHost();
  const bell = String.fromCharCode(7);
  show(host, 'abc\rX\na' + bell + 'b');
  assert.equal(host.console.render(), 'Xbc\na b\n');
  assert.equal(host.console.stdout(), 'abc\rX\na' + bell + 'b');
});

check('locate, color and width validate, return 0 or 5, and set touched', () => {
  const host = newHost();
  const wb = host.wb;
  assert.equal(wb.locate(3, 5), 0);
  show(host, 'Q');
  assert.equal(host.console.render(), '\n\n    Q\n');
  assert.equal(host.console.touched, true);
  assert.equal(wb.locate(0, 1), 5);
  assert.equal(wb.locate(26, 1), 5);
  assert.equal(wb.locate(-1, 81), 5);
  assert.equal(wb.locate(-1, -1), 0);
  assert.equal(host.console.row, 3);
  assert.equal(host.console.col, 6);
  assert.equal(wb.color(15, -1), 0);
  assert.equal(host.console.fg, 15);
  assert.equal(wb.color(16, 0), 5);
  assert.equal(wb.color(-1, -2), 5);
  assert.equal(host.console.fg, 15);
  assert.equal(wb.width(60, -1), 5);
  assert.equal(wb.width(80, 30), 5);
  assert.equal(wb.width(40, -1), 0);
  assert.equal(host.console.width, 40);
  assert.equal(host.console.render(), '');
  assert.equal(wb.width(80, 43), 0);
  assert.equal(host.console.height, 43);
  assert.equal(host.console.stdout(), 'Q');
});

check('render trims trailing spaces and trailing empty rows', () => {
  const host = newHost();
  show(host, 'ab   \n\n\n');
  assert.equal(host.console.render(), 'ab\n');
  assert.equal(newHost().console.render(), '');
});

check('cls clears the screen but not the stream', () => {
  const host = newHost();
  show(host, 'abc');
  host.wb.cls();
  assert.equal(host.console.render(), '');
  show(host, 'Z');
  assert.equal(host.console.render(), 'Z\n');
  assert.equal(host.console.stdout(), 'abcZ');
});

check('lone surrogates become U+FFFD in stdout and screen', () => {
  const host = newHost();
  const fffd = String.fromCharCode(0xfffd);
  const smile = String.fromCodePoint(0x1f600);
  show(host, 'A' + String.fromCharCode(0xd83d) + '\n' + smile);
  assert.equal(host.console.stdout(), 'A' + fffd + '\n' + smile);
  assert.equal(host.console.render(), 'A' + fffd + '\n' + smile + '\n');
});

check('input_line suspends; perform echoes the line and res_str returns it', () => {
  const host = newHost({ stdin: ['Bob'] });
  assert.equal(host.wb.input_line(), 1);
  assert.deepEqual(host.pending, { kind: 'input' });
  host.perform();
  assert.equal(host.console.stdout(), 'Bob\n');
  assert.equal(host.console.render(), 'Bob\n');
  assert.equal(host.readStr(SCRATCH, host.wb.res_str()), 'Bob');
  assert.equal(host.wb.input_line(), 1);
  assert.throws(() => host.perform(), R.WasBasInputExhausted);
});

check('inkey returns the next key code unit, then the empty string', () => {
  const host = newHost({ keys: 'ab' });
  assert.equal(host.readStr(SCRATCH, host.wb.inkey()), 'a');
  assert.equal(host.readStr(SCRATCH, host.wb.inkey()), 'b');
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

check('validAssetPath accepts assets/ paths only (P3 Part 0 §7.4)', () => {
  assert.equal(R.validAssetPath('assets/sprites/Hero 2.png'), true);
  assert.equal(R.validAssetPath('assets/../secret.png'), false);
  assert.equal(R.validAssetPath('img/hero.png'), false);
});

check('defineImport decodes Strings, logs counts and the last 64 calls, and installs fn itself without recording', () => {
  const host = newHost({ recordCommands: true });
  const calls = [];
  R.defineImport(host, 'wb_gfx', 'probe', 'idst', (i, d, s, t) => {
    calls.push([i, d, s, t]);
    return 5;
  });
  R.defineImport(host, 'wb_in', 'probe', 'i', (i) => i + 1);
  const long = host.writeStr('x'.repeat(70));
  assert.equal(host.imports.wb_gfx.probe(7, NaN, SCRATCH, long, 9), 5);
  assert.deepEqual(calls, [[7, NaN, 'x'.repeat(70), 9]]);
  assert.equal(host.imports.wb_in.probe(1), 2);
  assert.deepEqual(host.commands, { counts: { 'wb_gfx.probe': 1, 'wb_in.probe': 1 }, last: [{ name: 'wb_gfx.probe', args: [7, 'NaN', 'x'.repeat(64)] }] });
  const short = host.writeStr('a');
  for (let i = 1; i <= 65; i++) host.imports.wb_gfx.probe(i, -Infinity, SCRATCH, short, 0);
  assert.equal(host.commands.counts['wb_gfx.probe'], 66);
  assert.equal(host.commands.last.length, 64);
  assert.deepEqual(host.commands.last[0], { name: 'wb_gfx.probe', args: [2, '-Infinity', 'a'] });
  const quiet = newHost();
  const fn = (x) => x;
  R.defineImport(quiet, 'wb_snd', 'probe', 'i', fn);
  assert.equal(quiet.imports.wb_snd.probe, fn, 'no wrapper, so a call allocates nothing');
  assert.deepEqual(quiet.commands, { counts: {}, last: [] });
});

check('res_i32 throws a stored load error once, then returns the result again', () => {
  const host = newHost();
  host.result.i32 = 4;
  host.result.error = { number: 53, stmt: 2 };
  assert.throws(() => host.wb.res_i32(), (e) => e instanceof R.WasBasRuntimeError && e.number === 53 && e.stmt === 2);
  assert.equal(host.result.error, null);
  assert.equal(host.wb.res_i32(), 4);
});

check('err_take arms a catchable host: statement errors and load errors are recorded, not thrown (P4a)', () => {
  const host = newHost();
  R.defineImport(host, 'wb_snd', 'probe', 'it', (x, stmt) => {
    if (x < 0) throw new R.WasBasRuntimeError(5, stmt);
    if (x === 0) throw new R.WasBasRuntimeError(7, -1);
    return x;
  });
  const probe = host.imports.wb_snd.probe;
  assert.throws(() => probe(-1, 2), (e) => e instanceof R.WasBasRuntimeError && e.number === 5 && e.stmt === 2);
  assert.equal(host.wb.err_take(), 0);
  assert.equal(probe(-1, 2), 0);
  assert.equal(probe(4, 2), 4);
  assert.equal(host.wb.err_take(), 5);
  assert.equal(host.wb.err_take(), 0);
  assert.throws(() => probe(0, 2), (e) => e instanceof R.WasBasRuntimeError && e.number === 7 && e.stmt === -1);
  host.result.i32 = 4;
  host.result.error = { number: 53, stmt: 4 };
  assert.equal(host.wb.res_i32(), 0);
  assert.equal(host.result.error, null);
  assert.equal(host.wb.err_take(), 53);
  assert.equal(host.wb.res_i32(), 4);
});

check('rt_exc raises the runtime error with the exception message as detail (P4a)', () => {
  const host = newHost();
  const n = host.writeStr('boom');
  assert.throws(() => host.wb.rt_exc(1000, 3, SCRATCH, n), (e) => e instanceof R.WasBasRuntimeError && e.number === 1000 && e.stmt === 3 && e.detail === 'boom' && e.message.endsWith(': boom'));
  assert.equal(R.runtimeMessage(1000), 'Unhandled exception');
  assert.equal(new R.WasBasRuntimeError(9, 3).detail, '');
});

check('the key script drives KeyDown and KeyHit by frame (P3 Part 0 §7.6); an unknown key name throws', () => {
  const host = newHost({ keyEvents: [{ frame: 1, key: 'right', hold: 2 }, { frame: 0, key: 'SPACE', hold: 0 }] });
  const input = host.imports.wb_in;
  const seen = [];
  for (let frame = 0; frame <= 3; frame++) {
    if (frame > 0) host.input.script(frame);
    seen.push([input.key_down(205), input.key_hit(205), input.key_down(57)]);
  }
  assert.deepEqual(seen, [[0, 0, -1], [-1, -1, 0], [-1, 0, 0], [0, 0, 0]]);
  assert.equal(input.key_down(999), 0);
  assert.throws(() => R.createHost({ keyEvents: [{ frame: 0, key: 'nope', hold: 1 }] }), /unknown key/);
});

check('Flip advances frames, clock and key script; the frame limit stops runModule with frame_limit', async () => {
  const host = newHost({ maxFrames: 2, keyEvents: [{ frame: 1, key: 'space', hold: 1 }] });
  const gfx = host.imports.wb_gfx;
  assert.equal(gfx.delta_time(), 1 / 60);
  assert.equal(gfx.flip(), 1);
  assert.deepEqual(host.pending, { kind: 'flip' });
  host.perform();
  assert.deepEqual([host.gfx.frames, host.clockMs, gfx.millisecs(), host.imports.wb_in.key_down(57)], [1, 16, 16, -1]);
  gfx.flip();
  host.perform();
  assert.deepEqual([host.gfx.frames, host.clockMs], [2, 33]);
  gfx.flip();
  assert.throws(() => host.perform(), R.WasBasFrameLimit);
  assert.deepEqual([host.gfx.frames, host.clockMs], [2, 33]);
  const r = await runModule(hexBytes(FLIP_MODULE), { maxFrames: 2, recordCommands: true });
  assert.equal(r.stop, 'frame_limit');
  assert.equal(r.frames, 2);
  const flip = { name: 'wb_gfx.flip', args: [] };
  assert.deepEqual(r.commands, { counts: { 'wb_gfx.flip': 3 }, last: [flip, flip, flip] });
  assert.deepEqual(r.assetsMissing, []);
});

check('FixedStep is False before the first Flip, then True once per frame', () => {
  const host = newHost();
  const gfx = host.imports.wb_gfx;
  const step = 1 / 60;
  assert.equal(gfx.fixed_step(step, 1), 0);
  const got = [];
  for (let i = 0; i < 3; i++) {
    gfx.flip();
    host.perform();
    got.push(gfx.fixed_step(step, 1), gfx.fixed_step(step, 1));
  }
  assert.deepEqual(got, [-1, 0, -1, 0, -1, 0]);
});

check('CreateImage pixels start transparent; SetPixel/GetPixel are binary-alpha; a freed image is error 5', () => {
  const host = newHost();
  const gfx = host.imports.wb_gfx;
  const img = gfx.create_image(3, 2, 1);
  assert.equal(img, 1);
  assert.equal(gfx.get_pixel(img, 0, 0, 1), -1);
  assert.equal(gfx.set_pixel(img, 1, 1, 0x12345678), 0);
  assert.equal(gfx.get_pixel(img, 1, 1, 1), 0x345678);
  assert.equal(gfx.set_pixel(img, 1, 1, -5), 0);
  assert.equal(gfx.get_pixel(img, 1, 1, 1), -1);
  assert.equal(gfx.set_pixel(img, 3, 0, 0xff), 0);
  assert.equal(gfx.get_pixel(img, 3, 0, 1), -1);
  assert.equal(gfx.create_image(1, 1, 1), 2);
  assert.equal(gfx.free_image(img), 0);
  assert.throws(() => gfx.get_pixel(img, 0, 0, 7), (e) => e instanceof R.WasBasRuntimeError && e.number === 5 && e.stmt === 7);
  assert.equal(gfx.create_image(1, 1, 1), 3, 'handles are never reused');
});

check('Sound validates freq, ms and wave; an invalid sound handle is error 5; LoadSound fails headless with 53', () => {
  const host = newHost();
  const snd = host.imports.wb_snd;
  assert.deepEqual([snd.tone(440, 100, 0), snd.tone(0, 1, 3), snd.tone(20000, 10000, 2), snd.beep()], [0, 0, 0, undefined]);
  assert.deepEqual([snd.tone(19.5, 100, 0), snd.tone(NaN, 100, 0), snd.tone(440, 0, 0), snd.tone(440, 10001, 0), snd.tone(440, 100, 4)], [5, 5, 5, 5, 5]);
  assert.deepEqual([snd.play_sound(1, 1, 0, 1), snd.stop_sound(0), snd.free_sound(1)], [5, 5, 5]);
  assert.equal(snd.load_sound(SCRATCH, host.writeStr('assets/none.wav'), 3), 1);
  assert.deepEqual(host.pending, { kind: 'asset', type: 'sound', path: 'assets/none.wav', stmt: 3 });
  host.perform();
  assert.deepEqual(host.assetsMissing, ['assets/none.wav']);
  assert.throws(() => host.wb.res_i32(), (e) => e instanceof R.WasBasRuntimeError && e.number === 53 && e.stmt === 3);
  assert.throws(() => snd.load_sound(SCRATCH, host.writeStr('none.wav'), 4), (e) => e instanceof R.WasBasRuntimeError && e.number === 52 && e.stmt === 4);
});

check('runModule: print, one sleep yield, then a runtime error mapped to its line', async () => {
  const r = await runModule(hexBytes(TEST_MODULE), { debugMap: TEST_MAP });
  assert.equal(r.stop, 'error');
  assert.equal(r.exitCode, 0);
  assert.equal(r.stdout, 'Hi');
  assert.equal(r.screen, 'Hi\n');
  assert.deepEqual(r.error, { number: 9, stmt: 3, line: 4 });
  assert.equal(r.yields, 1);
});

check('runModule stops at stopAfterYields', async () => {
  const r = await runModule(hexBytes(TEST_MODULE), { debugMap: TEST_MAP, stopAfterYields: 1 });
  assert.equal(r.stop, 'stopped');
  assert.equal(r.yields, 1);
  assert.equal(r.error, null);
  assert.equal(r.stdout, 'Hi');
});

check('runModule reports bytes that do not compile as trap', async () => {
  const r = await runModule(Uint8Array.of(0, 1, 2), {});
  assert.equal(r.stop, 'trap');
});

check('runModule accepts a compiled WebAssembly.Module and works without a debug map', async () => {
  const mod = await WebAssembly.compile(hexBytes(TEST_MODULE));
  const r = await runModule(mod, {});
  assert.equal(r.stop, 'error');
  assert.deepEqual(r.error, { number: 9, stmt: 3, line: 0 });
});

check('mulberry32 is deterministic per seed and stays in [0, 1)', () => {
  const a = mulberry32(1);
  const b = mulberry32(1);
  const c = mulberry32(2);
  const seqA = [a(), a(), a(), a(), a()];
  assert.deepEqual([b(), b(), b(), b(), b()], seqA);
  assert.notDeepEqual([c(), c(), c(), c(), c()], seqA);
  for (const v of seqA) assert.ok(v >= 0 && v < 1);
});

check('imageHeaderSize reads PNG, GIF and JPEG sizes from the header and refuses unknown bytes', () => {
  const png = new Uint8Array(33);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  png.set([0, 0, 0x3e, 0x80, 0, 0, 0x3e, 0x80], 16);
  assert.deepEqual(R.imageHeaderSize(png), { width: 16000, height: 16000 });
  const gif = Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 2, 0, 3, 0, 0, 0]);
  assert.deepEqual(R.imageHeaderSize(gif), { width: 2, height: 3 });
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 7, 0, 5, 3, 1, 0x22, 0]);
  assert.deepEqual(R.imageHeaderSize(jpeg), { width: 5, height: 7 });
  assert.equal(R.imageHeaderSize(Uint8Array.from([7, 200, 13, 99, 1, 250, 66, 3, 141, 77, 9, 180])), null);
  assert.equal(R.imageHeaderSize(png.subarray(0, 20)), null);
});

check('qb_present hashes the QB frame with FNV-1a 64, hands the device RGBA and hides again (P4c Part 0 §8.3, §8.4)', () => {
  const fnvRef = (bytes) => {
    let h = 0xcbf29ce484222325n;
    for (const b of bytes) h = ((h ^ BigInt(b)) * 0x100000001b3n) & 0xffffffffffffffffn;
    return h.toString(16).padStart(16, '0');
  };
  assert.equal(fnvRef([97]), 'af63dc4c8601ec8c');
  const shown = [];
  const host = newHost({ qbDevice: { present: (w, h, rgba) => shown.push([w, h, rgba ? Array.from(rgba.subarray(0, 8)) : null]) } });
  const pal = Array.from({ length: 768 }, (_, i) => i % 251);
  new Uint16Array(host.memory.buffer, 16, 4).set([1, 15, 0x1ff, 4]);
  new Uint16Array(host.memory.buffer, 64, 768).set(pal);
  assert.equal(host.qbScreen.hash, '');
  host.imports.wb_gfx.qb_present(16, 4, 2, 2, 64, 768);
  assert.equal(host.qbScreen.hash, fnvRef([2, 0, 2, 0, 1, 15, 0xff, 4, ...pal]));
  assert.deepEqual([host.qbScreen.w, host.qbScreen.h, host.qbScreen.presents], [2, 2, 1]);
  assert.deepEqual(shown, [[2, 2, [3, 4, 5, 255, 45, 46, 47, 255]]]);
  assert.throws(() => host.imports.wb_gfx.qb_present(16, 3, 2, 2, 64, 768), /qb_present/);
  host.imports.wb_gfx.qb_present(16, 0, 0, 0, 64, 0);
  assert.deepEqual([host.qbScreen.w, host.qbScreen.hash], [0, '']);
  assert.deepEqual(shown[shown.length - 1], [0, 0, null]);
});

check('document calls and asynchronous handles isolate runs and never log data', () => {
  const sent = [];
  const host = newHost({ recordCommands: true, network: m => sent.push(m) });
  const str = text => [SCRATCH, host.writeStr(text)];
  const read = size => host.readStr(SCRATCH, size);
  const net = host.imports.wb_net, data = host.imports.wb_data;
  const state = id => read(net.net_state(id));
  assert.equal(data.json_valid(...str('['.repeat(65) + '1' + ']'.repeat(65))), 0);
  assert.equal(data.xml_valid(...str('<x>'.repeat(65) + '</x>'.repeat(65))), 0);
  assert.equal(data.xml_valid(...str('<!DOCTYPE r SYSTEM "file:///x"><r/>')), 0);
  assert.equal(data.xml_valid(...str('<a>&#0;</a>')), 0);
  assert.equal(data.xml_valid(...str('<a><!--comment--><![CDATA[<]]></a>')), 1);
  assert.equal(data.json_valid(...str('1e999')), 0);
  assert.equal(read(data.json_compact(...str('{"3":1,"10":2}'))), '{"10":2,"3":1}');
  const id = net.socket_open(...str('wss://example.org/'));
  assert.equal(state(id), 'pending');
  assert.equal(net.socket_send(id, ...str('early')), 0);
  host.networkReply({ id, state: 'open' });
  assert.equal(net.socket_send(id, ...str('hello')), 1);
  host.networkReply({ id, state: 'message', text: '' });
  host.networkReply({ id, state: 'message', text: 'reply' });
  assert.equal(net.socket_available(id), 2);
  assert.equal(read(net.socket_receive(id)), '');
  assert.equal(read(net.socket_receive(id)), 'reply');
  net.net_close(id);
  host.networkReply({ id, state: 'open' });
  assert.equal(state(id), 'closed');
  assert.deepEqual(sent.map(m => m.op), ['start', 'send', 'read', 'read', 'close']);
  for (let i = 0; i < 16; i++) assert.ok(net.http_get(...str('https://example.org/')));
  assert.equal(net.http_get(...str('https://example.org/')), 0);
  assert.deepEqual(host.commands, { counts: {}, last: [] });
  assert.equal(newHost({}).imports.wb_net.http_get(SCRATCH, 0), 0);
});

check('wb_gui uses per-run names, string properties, radio groups and deterministic headless events', () => {
  const host = newHost({});
  const gui = host.imports.wb_gui;
  function strings(...args) {
    const units = new Uint16Array(host.memory.buffer);
    let offset = SCRATCH;
    return args.flatMap(text => {
      const start = offset;
      for (let i = 0; i < text.length; i++, offset += 2) units[offset / 2] = text.charCodeAt(i);
      return [start, text.length];
    });
  }
  const add = (kind, name) => gui.add(...strings(kind, name, 'Test'), 0, 0, 160, 100);
  const set = (name, key, value) => gui.set(...strings(name, key, value));
  const get = (name, key) => host.readStr(SCRATCH, gui.get(...strings(name, key)));
  assert.equal(add('Timer', 'Early'), 5);
  assert.equal(add('form', 'Main'), 0);
  assert.equal(get('main', 'theme'), 'VB6');
  for (const id of ['AuraGoDark', 'AuraGoLight', 'iOS', 'Futuristic', 'GlossyBlack', 'Glass', 'Ubuntu', 'Amiga']) {
    assert.equal(set('main', 'Theme', id.toLowerCase()), 0);
    assert.equal(get('Main', 'Theme'), id);
  }
  assert.equal(set('Main', 'Theme', 'unknown'), 5);
  assert.equal(get('Main', 'Theme'), 'Amiga');
  assert.equal(add('Form', 'Other'), 0);
  assert.equal(get('Main', 'Active'), '0');
  assert.equal(get('Other', 'Active'), '1');
  assert.equal(set('Main', 'Active', '1'), 0);
  assert.equal(get('Main', 'Active'), '1');
  assert.equal(add('TextBox', 'Name1'), 0);
  assert.equal(get('Name1', 'Parent'), 'Other');
  assert.equal(set('Name1', 'Parent', 'Main'), 5);
  assert.equal(set('name1', 'TEXT', 'Grüße'), 0);
  assert.equal(get('Name1', 'Caption'), 'Grüße');
  assert.equal(add('Label', 'NAME1'), 5);
  assert.equal(add('Label', 'bad name'), 5);
  assert.equal(set('Name1', 'kind', 'Image'), 5);
  assert.equal(add('ListBox', 'Options'), 0);
  assert.equal(set('Options', 'Value', '1'), 0);
  assert.equal(get('Options', 'Text'), 'Beta');
  for (const name of ['First', 'Second']) {
    assert.equal(add('OptionButton', name), 0);
    assert.equal(set(name, 'Value', '1'), 0);
  }
  assert.equal(get('First', 'Value'), '0');
  assert.equal(add('Canvas2D', 'View'), 0);
  assert.equal(add('Canvas3D', 'Scene'), 5);
  assert.equal(add('Form', 'Radio'), 0);
  assert.equal(add('OptionButton', 'Third'), 0);
  assert.equal(set('Third', 'Value', '1'), 0);
  assert.equal(get('Second', 'Value'), '1');
  assert.equal(set('Radio', 'Visible', '0'), 0);
  assert.equal(get('Main', 'Active'), '1');
  for (let i = 1; i < 128; i++) assert.equal(add('Label', 'L' + i), 0);
  assert.equal(add('Label', 'Excess'), 5);
  for (let i = 0; i < 160; i++) assert.equal(add('Form', 'Test' + i), 0);
  assert.equal(add('Label', 'FirstOnLast'), 0);
  assert.equal(get('FirstOnLast', 'Parent'), 'Test159');
  assert.equal(host.readStr(SCRATCH, gui.event()), 'Main_Close');
  assert.equal(newHost({}).imports.wb_gui.event(), 0);
});

check('wb_io keeps the store: files, items, data, every error number and the quota edge (P4c Part 0 §8.2, P4b-29, P4b-30)', () => {
  const MAX = 1048576;
  const pad = 'x'.repeat(MAX - 100);
  const old = ' 12 , "a, b"  ,  c d  \r\n-3\n';
  const line = 'Hi' + ' '.repeat(12) + 'x';
  const src = { version: 1, data: { pad: pad }, files: { 'old.txt': old, 'Bad.txt': 'dropped' } };
  const host = newHost({ store: src });
  const io = host.imports.wb_io;
  const s = (text) => [SCRATCH, host.writeStr(text)];
  const s2 = (a, b) => {
    const units = new Uint16Array(host.memory.buffer);
    for (let i = 0; i < a.length; i++) units[SCRATCH / 2 + i] = a.charCodeAt(i);
    for (let i = 0; i < b.length; i++) units[SCRATCH / 2 + a.length + i] = b.charCodeAt(i);
    return [SCRATCH, a.length, SCRATCH + 2 * a.length, b.length];
  };
  const str = (n) => host.readStr(SCRATCH, n);
  const err = (n) => (e) => e instanceof R.WasBasRuntimeError && e.number === n && e.stmt === 7;
  assert.equal(host.storage.units(), MAX - 63);

  assert.equal(io.freefile(7), 1);
  io.open(...s(' Notes.TXT '), 2, 1, 7);
  io.write(1, ...s('Hi'), 7);
  io.zone(1, 7);
  io.write(1, ...s('x\n'), 7);
  assert.throws(() => io.open(...s('notes.txt'), 1, 2, 7), err(55));
  assert.throws(() => io.kill(...s('NOTES.txt'), 7), err(55));
  assert.throws(() => io.eof(1, 7), err(54));
  assert.throws(() => io.write(3, ...s('a'), 7), err(52));
  assert.throws(() => io.write(256, ...s('a'), 7), err(52));
  assert.throws(() => io.open(...s('a.txt'), 2, 1, 7), err(55));
  assert.throws(() => io.open(...s('a:b'), 2, 2, 7), err(64));
  assert.throws(() => io.open(...s('missing'), 1, 2, 7), err(53));
  assert.throws(() => io.open(...s('a.txt'), 4, 2, 7), err(5));
  io.close(1);

  io.open(...s('notes.txt'), 1, 2, 7);
  assert.equal(io.lof(2, 7), 16);
  assert.equal(str(io.read_line(2, 7)), line);
  assert.equal(io.eof(2, 7), -1);
  assert.throws(() => io.read_line(2, 7), err(62));
  assert.throws(() => io.write(2, ...s('z'), 7), err(54));
  io.open(...s('OLD.TXT'), 1, 1, 7);
  assert.equal(str(io.read_item(1, 1, 7)), '12');
  assert.equal(str(io.read_item(1, 0, 7)), 'a, b');
  assert.equal(str(io.read_item(1, 0, 7)), 'c d');
  assert.equal(io.eof(1, 7), 0);
  assert.equal(str(io.read_line(1, 7)), '-3');
  assert.equal(io.eof(1, 7), -1);
  assert.throws(() => io.read_item(1, 0, 7), err(62));
  for (let n = 3; n <= 255; n++) io.open(...s('old.txt'), 1, n, 7);
  assert.throws(() => io.freefile(7), err(67));
  io.close(0);

  assert.throws(() => io.save_data(...s2('', 'v'), 7), err(5));
  io.save_data(...s2('k', 'v'), 7);
  assert.equal(str(io.load_data(...s('k'))), 'v');
  assert.equal(str(io.load_data(...s('nope'))), '');
  assert.throws(() => io.save_data(...s2('big', 'y'.repeat(34)), 7), err(61));
  io.save_data(...s2('big', 'y'.repeat(33)), 7);
  assert.throws(() => io.open(...s('z'), 2, 1, 7), err(61));
  io.open(...s('notes.txt'), 3, 1, 7);
  assert.throws(() => io.write(1, ...s('!'), 7), err(61));
  assert.equal(io.lof(1, 7), 16);
  io.close(1);
  io.delete_data(...s('big'), 7);
  assert.throws(() => io.delete_data(...s(''), 7), err(5));
  io.kill(...s('old.txt'), 7);
  assert.throws(() => io.kill(...s('old.txt'), 7), err(53));

  assert.equal(host.storage.units(), MAX - 70);
  assert.equal(host.storage.changes, 6);
  const snap = host.storage.snapshot();
  assert.deepEqual(Object.keys(snap.data), ['pad', 'k']);
  assert.ok(snap.version === 1 && snap.data.pad === pad && snap.data.k === 'v');
  assert.deepEqual(snap.files, { 'notes.txt': line + '\n' });
  assert.deepEqual(Object.keys(src.files), ['old.txt', 'Bad.txt']);
  assert.equal(R.storeFileName('  Notes.TXT '), 'notes.txt');
  assert.equal(R.storeFileName('.x'), null);
});

// --- gfx-webgl.js: the WebGL2 device against a recording fake context (P5b Part 0 §17.7, §17.9 J1) ---

// EXTERNAL_HOOKS are the WebGL2 device's methods for an external renderer (P6 Part 0 §7.1); the 2D device has none.
const EXTERNAL_HOOKS = ['beginExternal', 'context', 'drawLayer', 'endExternal'];

// fakeGLCanvas returns a canvas of a tiny fake document, the drawArrays calls of its WebGL2 context, each with the
// texture bound at that time, every other call as {name, args, ret} (calls) and the context itself (gl). The context
// answers every GL constant with a number of its own, every create* and get* call with a fresh object (getParameter
// with 4), the status queries with success and any other call with nothing.
// With webgl2 false, getContext('webgl2') gives null; getContext('2d') always gives an empty object.
function fakeGLCanvas(webgl2) {
  const draws = [];
  const calls = [];
  const consts = new Map();
  let bound = null;
  const own = {
    bindTexture(target, texture) {
      bound = texture;
    },
    drawArrays(mode, first, count) {
      draws.push({ texture: bound, count });
    },
    getParameter: () => 4,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
  };
  const gl = new Proxy(own, {
    get(target, name) {
      if (typeof name !== 'string' || name in target) return target[name];
      if (/^[A-Z0-9_]+$/.test(name)) {
        if (!consts.has(name)) consts.set(name, consts.size + 1);
        return consts.get(name);
      }
      const made = /^(create|get)/.test(name);
      return (...args) => {
        const ret = made ? { name } : undefined;
        calls.push({ name, args, ret });
        return ret;
      };
    },
  });
  const canvas = {
    ownerDocument: { createElement: () => fakeGLCanvas(false).canvas },
    parentNode: {},
    attributes: [{ name: 'class', value: 'wb-canvas' }],
    attrs: {},
    asked: [],
    replacedBy: null,
    width: 300,
    height: 150,
    setAttribute(name, value) {
      canvas.attrs[name] = value;
    },
    replaceWith(other) {
      canvas.replacedBy = other;
    },
    addEventListener() {},
    getContext(type) {
      canvas.asked.push(type);
      if (type === '2d') return {};
      return type === 'webgl2' && webgl2 ? gl : null;
    },
  };
  return { canvas, draws, calls, gl };
}

// webglWithImage returns a WebGL2 device on a fake canvas, its draw list and an uploaded 8 x 8 image.
function webglWithImage() {
  const { canvas, draws } = fakeGLCanvas(true);
  const dev = R.createWebGLDevice(canvas);
  assert.ok(dev, 'the fake context gives a device');
  const img = dev.newImage(8, 8);
  dev.upload(img, new Int32Array(64).fill(0xff00ff), 8, 8);
  return { dev, draws, img };
}

check('gfx-webgl: 10,000 sprites of one image and blend mode are one draw; SetAlpha and Camera changes do not split it', () => {
  const { dev, draws, img } = webglWithImage();
  for (let i = 0; i < 10000; i++) {
    if (i % 100 === 0) dev.style(i % 200 === 0 ? 0.5 : 1, 0, 1);
    if (i === 5000) dev.camera([2, 0, 0, 2, 10, 10]);
    dev.sprite(img, 0, 0, 8, 8, i % 640, i % 360, i % 90, 1);
  }
  assert.equal(draws.length, 0, 'nothing is drawn before present');
  dev.present();
  assert.deepEqual(draws.map((d) => d.count), [60000]);
});

check('gfx-webgl: a Rect between two sprite runs ends the first run and is drawn between them', () => {
  const { dev, draws, img } = webglWithImage();
  for (let i = 0; i < 3; i++) dev.sprite(img, 0, 0, 8, 8, 10 + i, 10, 0, 1);
  dev.rect(0, 0, 4, 4, 0x00ff00, true);
  dev.sprite(img, 0, 0, 8, 8, 20, 20, 0, 1);
  dev.present();
  assert.deepEqual(draws.map((d) => d.count), [18, 6, 6]);
  assert.ok(draws[0].texture === draws[2].texture && draws[1].texture !== draws[0].texture, 'image, white shape texture, image');
});

check('gfx-webgl: mirrored and warped quads share the sprite texture batch', () => {
  const { dev, draws, img } = webglWithImage();
  dev.sprite(img, 0, 0, 8, 8, 20, 20, 0, 1);
  dev.spriteQuad(img, 0, 0, 8, 8, 16, 0, 0, 0, 0, 16, 16, 16);
  dev.spriteQuad(img, 0, 0, 8, 8, 0, 0, 18, 3, 10, 13, 1, 16);
  dev.present();
  assert.deepEqual(draws.map((draw) => draw.count), [18]);
});

check('gfx-webgl: createGfxDevice falls back to the 2D device on a fresh canvas when getContext(webgl2) is null; mode 2d never asks for WebGL2', () => {
  const glCanvas = fakeGLCanvas(true).canvas;
  const webgl = R.createGfxDevice(glCanvas, 'auto');
  assert.ok(webgl.kind === 'webgl2' && webgl.canvas === glCanvas && glCanvas.replacedBy === null, 'WebGL2 keeps the canvas');
  for (const mode of ['auto', 'webgl2']) {
    const { canvas } = fakeGLCanvas(false);
    const got = R.createGfxDevice(canvas, mode);
    assert.equal(got.kind, '2d', mode);
    assert.deepEqual(canvas.asked, ['webgl2'], mode);
    assert.ok(got.canvas !== canvas && canvas.replacedBy === got.canvas, mode + ': a fresh canvas takes its place');
    assert.equal(got.canvas.attrs.class, 'wb-canvas', mode + ': with the same attributes');
    assert.deepEqual(Object.keys(got.device).sort(), Object.keys(webgl.device).filter((k) => !EXTERNAL_HOOKS.includes(k)).sort(), mode + ': the same methods besides the external hooks');
  }
  const { canvas } = fakeGLCanvas(false);
  const plain = R.createGfxDevice(canvas, '2d');
  assert.ok(plain.kind === '2d' && plain.canvas === canvas && canvas.replacedBy === null, 'mode 2d keeps the canvas');
  assert.deepEqual(canvas.asked, ['2d']);
  assert.equal(Object.keys(plain.device).length, 25);
  assert.equal(typeof plain.device.effect, 'function');
});

check('gfx-webgl: endExternal restores program, vertex array, buffer, back buffer and blending after foreign GL calls; drawLayer draws at once (P6 C1)', () => {
  const { canvas, draws, calls, gl } = fakeGLCanvas(true);
  const dev = R.createWebGLDevice(canvas);
  assert.equal(dev.context(), gl);
  const made = (name) => calls.find((c) => c.name === name).ret;
  const program = made('createProgram');
  const vao = made('createVertexArray');
  const vbo = made('createBuffer');
  const back = made('createFramebuffer');
  dev.rect(0, 0, 4, 4, 0x00ff00, true);
  dev.beginExternal();
  assert.equal(draws.length, 1, 'beginExternal draws the pending batch');
  gl.useProgram(null);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  const from = calls.length;
  dev.endExternal();
  const after = calls.slice(from);
  const has = (name, ...args) => after.some((c) => c.name === name && args.every((a, i) => c.args[i] === a));
  assert.ok(has('useProgram', program), 'the device program');
  assert.ok(has('bindVertexArray', vao), 'the device vertex array');
  assert.ok(has('bindBuffer', gl.ARRAY_BUFFER, vbo), 'the device vertex buffer');
  assert.ok(has('bindFramebuffer', gl.FRAMEBUFFER, back), 'the back buffer');
  assert.ok(has('viewport', 0, 0, 640, 360), 'the screen viewport');
  assert.ok(has('enable', gl.BLEND) && has('disable', gl.DEPTH_TEST), 'blending on, depth test off');
  const layer = { name: 'three target texture' };
  dev.drawLayer(layer, 640, 360);
  assert.deepEqual(draws.at(-1), { texture: layer, count: 6 }, 'one quad of the layer texture, drawn at once');
});

check('par.js in-thread hub routes, reports from() and detects deadlock', () => {
  vm.runInThisContext(readFileSync(path.join(RUNTIME_DIR, 'par.js'), 'utf8'), { filename: 'par.js' });
  try {
    const host = newHost({});
    const made = [];
    const makeInstance = (id, ctx) => {
      const f = {
        id, ctx, started: false, killed: false, queue: [], delivered: [],
        start() { this.started = true; },
        resume() {
          const m = this.queue.shift();
          if (m) ctx.post(0, 'R' + m.blob.slice(1));
        },
        deliver(blob, from) { this.queue.push({ blob, from }); this.delivered.push(blob); },
        kill() { this.killed = true; },
        runnable() { return !this.started || this.queue.length > 0; },
      };
      made.push(f);
      return f;
    };
    R.parHub(host, { makeInstance });
    const par = host.imports.wb_par;
    const send = (to, text) => par.post(to, SCRATCH, host.writeStr(text));
    const recv = () => host.readStr(SCRATCH, par.recv());
    assert.equal(par.spawn(), 1);
    assert.equal(par.spawn(), 2);
    send(1, 'Tx');
    assert.deepEqual(made[0].delivered, ['Tx']);
    par.wait(1, 7);
    assert.deepEqual(host.pending, { kind: 'par', block: 1, stmt: 7 });
    host.perform();
    assert.equal(recv(), 'Rx');
    assert.equal(par.from(), 1);
    assert.equal(recv(), '');
    par.kill(2);
    assert.equal(made[1].killed, true);
    send(2, 'Ty');
    assert.deepEqual(made[1].delivered, []);
    made[1].ctx.post(0, 'Rlate');
    assert.equal(recv(), '');
    par.wait(1, 9);
    assert.throws(() => host.perform(), (err) => err instanceof R.WasBasRuntimeError && err.number === 81 && err.stmt === 9);
    const stats = [];
    host.onParStat = (s) => stats.push(s);
    par.stat(1, 2);
    assert.deepEqual(stats, [{ running: 1, total: 2 }]);
    assert.deepEqual(host.parStat, { running: 1, total: 2 });
  } finally {
    delete R.modules.par;
  }
});

check('par.js asynchronous wait slices the in-thread stepping, continues in order and stops on cancel', () => {
  vm.runInThisContext(readFileSync(path.join(RUNTIME_DIR, 'par.js'), 'utf8'), { filename: 'par.js' });
  try {
    const host = newHost({});
    let clock = 0;
    let steps = 0;
    let ctx0 = null;
    const makeInstance = (id, ctx) => (ctx0 = ctx, { start() {}, resume() { steps++; clock++; }, deliver() {}, kill() {}, runnable: () => true });
    R.parHub(host, { makeInstance, now: () => clock, sliceMs: 5 });
    host.imports.wb_par.spawn();
    const ticks = [];
    const tick = (fn) => { ticks.push(fn); return () => { ticks.splice(ticks.indexOf(fn), 1); }; };
    const runTick = () => ticks.shift()();
    let resumed = 0;
    const request = { kind: 'par', block: 1, stmt: 7 };
    host.parAwait(request, tick, () => { resumed++; });
    assert.equal(steps, 5, 'the first stretch ends with the slice');
    assert.equal(ticks.length, 1);
    runTick();
    assert.equal(steps, 10, 'the next stretch continues');
    ctx0.post(0, 'Rx');
    runTick();
    assert.equal(ticks.length, 1, 'ready: main resumes on a tick');
    runTick();
    assert.equal(resumed, 1);
    const stopped = host.parAwait({ kind: 'par', block: 1, stmt: 7 }, tick, () => { resumed++; });
    stopped();
    assert.equal(ticks.length, 0);
    assert.equal(steps, 10);
  } finally {
    delete R.modules.par;
  }
});

check('loadRuntime loads the runtime files once; each except the WebGL2 device registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'gfx-webgl.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js', 'gui.js', 'data.js', 'net.js', 'host.js']);
  assert.equal(loadRuntime(), R);
  assert.equal(R, globalThis.WasBasRuntime);
  // gfx-webgl.js holds a device, not a host module (P5b Part 0 §17.7).
  assert.deepEqual(Object.keys(R.modules), RUNTIME_FILES.filter((name) => name !== 'gfx-webgl.js').map((name) => name.slice(0, -3)));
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
  console.error(`wasbas runtime unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas runtime unit: ${checks.length} checks OK`);
