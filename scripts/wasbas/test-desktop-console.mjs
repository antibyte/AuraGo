// Unit tests for the pure parts of the WasBas console panel (ui/js/desktop/apps/wasbas/wasbas-console.js, Part 0
// §8.2): the 200,000-character cap, the problem message lookup and the exit line for every onExit payload. The
// runner's own failures (it did not start, the server could not be reached, an HTTP error) carry info.message, which
// wins over the status template (Part 0 §6.4). Texts come from ui/lang/wasbas/en.json.
// Run: node scripts/wasbas/test-desktop-console.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'wasbas', 'wasbas-console.js');
const EN = JSON.parse(readFileSync(path.join(ROOT, 'ui', 'lang', 'wasbas', 'en.json'), 'utf8'));

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(readFileSync(SOURCE, 'utf8'), sandbox, { filename: SOURCE });
const U = sandbox.window.WasBasIDE.consoleUtil;
// Like the desktop translator: an unknown key comes back as the key itself.
const t = (key, vars) => U.fill(Object.hasOwn(EN, key) ? EN[key] : key, vars);
const plain = (value) => JSON.parse(JSON.stringify(value));

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

check('the console keeps the last 200,000 characters without splitting a surrogate pair', () => {
  assert.equal(U.trimFront('abcdef', 10), 'abcdef');
  assert.equal(U.trimFront('abcdef', 4), 'cdef');
  const smile = String.fromCodePoint(0x1f600);
  assert.equal(U.trimFront(`ab${smile}cd`, 3), 'cd');
  assert.equal(U.trimFront(`ab${smile}cd`, 4), `${smile}cd`);
  assert.equal(U.trimFront('x'.repeat(200005), 200000).length, 200000);
});

check('problems use wasbas.diag.<code> with the args, else the server message', () => {
  assert.equal(U.diagMessage(t, { code: 'WB2001', args: { name: 'missing' }, message: 'server text' }), "'missing' is not declared");
  assert.equal(U.diagMessage(t, { code: 'WB9999', args: {}, message: 'server text' }), 'server text');
  assert.equal(U.locationText('src/main.bas', 3, 7), 'src/main.bas:3:7');
  assert.equal(U.locationText('', 2, 1), '2:1');
  assert.equal(U.locationText('main.bas', 0, 0), 'main.bas');
  assert.equal(U.errorCount([{ severity: 'error' }, { severity: 'warning' }, { severity: 'error' }]), 2);
  assert.equal(U.errorCount([{ severity: 'warning' }]), 1);
});

check('a runner failure prints info.message instead of the status template', () => {
  for (const message of [EN['wasbas.run.ready_timeout'], EN['wasbas.run.network_error'], 'too_large']) {
    assert.deepEqual(plain(U.exitInfo(t, { status: 'trap', detail: message, message })), { status: 'trap', text: message, jump: null });
  }
});

check('every program exit has its template', () => {
  assert.equal(U.exitInfo(t, { status: 'done', exitCode: 0, message: '' }).text, 'Program finished (exit code 0)');
  assert.equal(U.exitInfo(t, { status: 'stopped' }).text, 'Program stopped');
  assert.equal(U.exitInfo(t, { status: 'stopped', replaced: true }).text, 'The runner did not respond and was restarted');
  assert.equal(U.exitInfo(t, { status: 'trap', detail: 'unreachable' }).text, 'The program crashed: unreachable');
  const failed = { status: 'build_failed', diagnostics: [{ severity: 'error' }, { severity: 'error' }, { severity: 'warning' }] };
  assert.equal(U.exitInfo(t, failed).text, 'Build failed with 2 errors');
});

check('a runtime error is localized through wasbas.rt.<n> and offers a jump to its line', () => {
  const exit = plain(U.exitInfo(t, { status: 'error', error: { number: 11, message: 'Division by zero', line: 4, col: 3, file: 'src/main.bas' } }));
  assert.deepEqual(exit, { status: 'error', text: `Runtime error 11: ${EN['wasbas.rt.11']} (line 4)`, jump: { file: 'src/main.bas', line: 4, col: 3 } });
  assert.equal(U.exitInfo(t, { status: 'error', error: { number: 28, message: 'Out of stack space', line: 0, col: 0, file: '' } }).jump, null);
  assert.equal(U.runtimeMessage(t, { number: 250, message: 'Runtime error 250' }), 'Runtime error 250');
});

let failed = 0;
for (const { name, fn } of checks) {
  try {
    await fn();
  } catch (err) {
    failed++;
    console.error(`FAIL ${name}\n  ${err && err.stack ? err.stack : err}`);
  }
}
if (failed) {
  console.error(`wasbas desktop console: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`wasbas desktop console: ${checks.length} checks OK`);
