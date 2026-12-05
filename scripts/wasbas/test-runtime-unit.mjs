// Unit tests for the WasBas JS runtime core (Part 0 §5, §6.6).
// Run: node scripts/wasbas/test-runtime-unit.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RUNTIME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ui', 'js', 'wasbas', 'runtime');
for (const name of ['core.js']) {
  const filename = path.join(RUNTIME_DIR, name);
  vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
}

const R = globalThis.WasBasRuntime;
const SCRATCH = 16;
const CORE_IMPORTS = ['sleep', 'timer', 'slice', 'rt_error', 'end', 'math_sin', 'math_cos', 'math_tan', 'math_atan', 'math_exp', 'math_log', 'math_pow', 'fmt_f64', 'fmt_f32', 'parse_f64', 'res_i32', 'res_f64', 'res_str'];

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

function newHost(opts, maxPages) {
  const host = R.createHost(opts || {});
  host.bind({ memory: new WebAssembly.Memory({ initial: 1, maximum: maxPages || 16 }) });
  return host;
}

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

check('the host provides the 18 core wb imports', () => {
  assert.deepEqual(Object.keys(newHost().wb).sort(), [...CORE_IMPORTS].sort());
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
