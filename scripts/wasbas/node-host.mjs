// Node host for the WasBas runtime (Part 0 §10). Loads the RUNTIME_FILES of ui/js/wasbas/runtime
// into this context and runs a module under the fake scheduler:
// input_line and sleep always suspend; slice suspends on every 4th call, or with
// probability 1/2 (mulberry32 seeded with chaosSeed) when chaosSeed is set. P3 (P3 Part 0 §7.9):
// headless graphics, input and sound without devices; Flip and asset loads are performed at once
// (every asset is missing); options maxFrames, keyEvents, recordCommands; results frames,
// commands and assetsMissing.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RUNTIME_DIR = path.join(REPO_ROOT, 'ui', 'js', 'wasbas', 'runtime');
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'gfx-webgl.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js'];
export const HARNESS_FUEL = 10000;
const DEFAULT_MAX_YIELDS = 100000;

let runtime = null;

// loadRuntime runs the RUNTIME_FILES in order, once per process, and returns globalThis.WasBasRuntime.
export function loadRuntime() {
  if (runtime) return runtime;
  for (const name of RUNTIME_FILES) {
    const filename = path.join(RUNTIME_DIR, name);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
  }
  runtime = globalThis.WasBasRuntime;
  return runtime;
}

// mulberry32 returns a deterministic generator of floats in [0, 1).
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

function stmtLine(debugMap, stmt) {
  const stmts = debugMap && Array.isArray(debugMap.stmts) ? debugMap.stmts : null;
  if (stmts && stmt >= 0 && stmt < stmts.length && Array.isArray(stmts[stmt])) return stmts[stmt][1];
  return 0;
}

// classify maps an exception thrown out of wb_main/wb_resume to a stop (Part 0 §5.5).
function classify(R, err, debugMap, out) {
  if (err instanceof R.WasBasExit) {
    out.stop = 'done';
    out.exitCode = err.code;
  } else if (err instanceof R.WasBasRuntimeError) {
    out.stop = 'error';
    out.error = { number: err.number, stmt: err.stmt, line: stmtLine(debugMap, err.stmt) };
    if (err.detail) out.error.message = err.detail;
  } else if (err instanceof R.WasBasInputExhausted) {
    out.stop = 'input_exhausted';
  } else if (err instanceof R.WasBasStop) {
    out.stop = 'stopped';
  } else if (err instanceof R.WasBasFrameLimit) {
    out.stop = 'frame_limit';
  } else if (err instanceof RangeError && /call stack/i.test(String(err.message))) {
    out.stop = 'error';
    out.error = { number: 28, stmt: -1, line: 0 };
  } else {
    out.stop = 'trap';
    out.detail = err && err.stack ? err.stack : String(err);
  }
}

// runModule runs a module (bytes or WebAssembly.Module). Options: stdin, keys,
// fuel = 10000, chaosSeed = null, stopAfterYields = null, maxYields = 100000, debugMap;
// P3: maxFrames = 0 (no limit), keyEvents = [] (an unknown key name throws before the run),
// recordCommands = false. Result: {stop, exitCode, stdout, screen, error: {number, stmt, line} |
// null, yields, slices, frames, commands: {counts, last}, assetsMissing}, plus detail for a trap.
// P4a: error.message holds the exception message of an uncaught error 1000; it is absent otherwise.
// A Flip past maxFrames stops the run with frame_limit.
// P4c (P4c Part 0 section 8.5): finish() first calls the module's wb_qb_flush export when there is one and the
// run did not trap (a throw there makes it a trap); the result has pix, the hash of the last QB present, or ''
// when no QB screen is shown.
// P4c Part J (P4c Part 0 section 8.5): option store ({version, data, files}; default an empty store) is the program's
// store at the start. finish() closes every open file, which commits OUTPUT and APPEND text, and the result has
// store, the committed store {version: 1, data, files} (null without storage.js).
export async function runModule(input, opts = {}) {
  const R = loadRuntime();
  const fuel = opts.fuel > 0 ? opts.fuel : HARNESS_FUEL;
  const maxYields = opts.maxYields > 0 ? opts.maxYields : DEFAULT_MAX_YIELDS;
  const stopAfter = opts.stopAfterYields > 0 ? opts.stopAfterYields : null;
  const chaos = opts.chaosSeed === null || opts.chaosSeed === undefined ? null : mulberry32(opts.chaosSeed);
  let sliceCalls = 0;
  const sliceSuspends = chaos ? () => chaos() < 0.5 : () => ++sliceCalls % 4 === 0;
  const host = R.createHost({
    stdin: opts.stdin || [],
    keys: opts.keys || '',
    fuel,
    sliceSuspends,
    maxFrames: opts.maxFrames,
    keyEvents: opts.keyEvents || [],
    recordCommands: !!opts.recordCommands,
    store: opts.store,
  });
  const out = { stop: 'done', exitCode: 0, stdout: '', screen: '', error: null, yields: 0, slices: 0, frames: 0, commands: { counts: {}, last: [] }, assetsMissing: [], pix: '' };
  let flush = null;
  const finish = () => {
    if (flush && out.stop !== 'trap') {
      try {
        flush();
      } catch (err) {
        out.stop = 'trap';
        out.detail = 'wb_qb_flush: ' + (err && err.message ? err.message : String(err));
      }
    }
    if (host.console) {
      out.stdout = host.console.stdout();
      out.screen = host.console.render();
    }
    out.slices = host.slices;
    out.frames = host.gfx ? host.gfx.frames : 0;
    out.commands = { counts: { ...host.commands.counts }, last: host.commands.last.slice() };
    out.assetsMissing = host.assetsMissing.slice();
    out.pix = host.qbScreen ? host.qbScreen.hash : '';
    if (host.storage) host.storage.closeAll();
    out.store = host.storage ? host.storage.snapshot() : null;
    return out;
  };
  let instance;
  try {
    const module = input instanceof WebAssembly.Module ? input : await WebAssembly.compile(input);
    instance = await WebAssembly.instantiate(module, host.imports);
  } catch (err) {
    out.stop = 'trap';
    out.detail = 'instantiate: ' + (err && err.message ? err.message : String(err));
    return finish();
  }
  const ex = instance.exports;
  host.bind(ex);
  if (typeof ex.wb_qb_flush === 'function') flush = ex.wb_qb_flush;
  try {
    if (typeof ex.wb_abi_version === 'function' && ex.wb_abi_version() !== R.ABI_VERSION) {
      throw new Error('module ABI version ' + ex.wb_abi_version() + ', runtime ' + R.ABI_VERSION);
    }
    ex.wb_set_fuel(fuel);
    let status = ex.wb_main();
    while (status === 1) {
      out.yields++;
      if (stopAfter !== null && out.yields >= stopAfter) {
        out.stop = 'stopped';
        return finish();
      }
      if (out.yields > maxYields) {
        out.stop = 'yield_limit';
        return finish();
      }
      host.perform();
      ex.wb_set_fuel(fuel);
      status = ex.wb_resume();
    }
  } catch (err) {
    classify(R, err, opts.debugMap, out);
  }
  return finish();
}
