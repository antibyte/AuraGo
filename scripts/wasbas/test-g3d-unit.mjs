// Unit checks of the WasBas P6 loading path (P6 Part 0 §13): the import-section reader and the load table of core.js
// (A2), the runner's on-demand loading (A3) and the Node vendor loader (A4); later parts add the real 3D runtime (C3,
// C4) and positional voices (D2). Everything runs in Node. Run: node scripts/wasbas/test-g3d-unit.mjs
import assert from 'node:assert/strict';
import { loadRuntime } from './node-host.mjs';

const R = loadRuntime();

const checks = [];
function check(name, fn) {
  checks.push({ name, fn });
}

// wasmImporting builds a valid wasm module with one type () -> () and one function import per [module, field] pair,
// in order. Names and the section stay below 128 bytes, so every length is a one-byte LEB128.
function wasmImporting(pairs) {
  const body = [pairs.length];
  for (const [module, field] of pairs) {
    for (const text of [module, field]) body.push(text.length, ...Buffer.from(text, 'ascii'));
    body.push(0, 0);
  }
  return Uint8Array.from([0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 4, 1, 0x60, 0, 0, 2, body.length, ...body]);
}

const scriptKey = (s) => s.dir + '/' + s.file;

// --- core.js: import modules and the load table (A2) ---

check('importModules gives the sorted distinct import modules and null for bytes it cannot parse (A2)', () => {
  const bytes = wasmImporting([['wb_g3d', 'render_world'], ['wb', 'print_str'], ['wb', 'sleep']]);
  assert.equal(WebAssembly.validate(bytes), true, 'the hand-built module is valid wasm');
  assert.deepEqual(R.importModules(bytes), ['wb', 'wb_g3d']);
  assert.deepEqual(R.importModules(bytes.buffer), ['wb', 'wb_g3d']);
  assert.equal(R.importModules(bytes.subarray(0, 20)), null, 'a cut import section');
  assert.equal(R.importModules(Uint8Array.of(0, 1, 2, 3, 4, 5, 6, 7, 8)), null, 'no wasm header');
  assert.equal(R.importModules('wasm'), null);
});

check('scriptsFor puts vendor before runtime files, adds required modules once and drops real-only files in model mode (A2)', () => {
  const phys = [
    'vendor/three-core.iife.js', 'vendor/three-loaders.iife.js', 'vendor/rapier.iife.js',
    'runtime/gfx3d-scene.js', 'runtime/gfx3d.js', 'runtime/gfx3d-render.js', 'runtime/gfx3d-assets.js', 'runtime/gfx3d-fx.js',
    'runtime/physics.js',
  ];
  assert.deepEqual(R.scriptsFor(['wb_phys'], true).map(scriptKey), phys);
  assert.deepEqual(R.scriptsFor(['wb', 'wb_g3d', 'wb_phys', 'wb_g3d', 'wb_phys'], true).map(scriptKey), phys);
  assert.deepEqual(R.scriptsFor(['wb_g3d'], false).map(scriptKey), ['vendor/three-core.iife.js', 'runtime/gfx3d-scene.js', 'runtime/gfx3d.js']);
  assert.deepEqual(R.scriptsFor(['wb', 'wb_gfx', 'wb_snd', 'constructor', '__proto__'], true), []);
  R.loadedScripts.add('vendor/three-core.iife.js');
  try {
    assert.deepEqual(R.scriptsFor(['wb_g3d'], false).map(scriptKey), ['runtime/gfx3d-scene.js', 'runtime/gfx3d.js']);
  } finally {
    R.loadedScripts.delete('vendor/three-core.iife.js');
  }
});

// Later tasks add their checks above this line (P6 Part A contract).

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
  console.error(`g3d unit: ${failed} of ${checks.length} checks failed`);
  process.exit(1);
}
console.log(`g3d unit: ${checks.length} checks OK`);
