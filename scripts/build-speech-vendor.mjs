#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech vendor build (plan 0 contracts 4a and 4m): compiles the adapted MAME speech cores and the
// rs_* ABI in tools/speech-wasm/src/ into ui/js/vendor/speech/speech.wasm (standalone WebAssembly, no emscripten
// JavaScript) and writes ui/js/vendor/speech/manifest.json.
//   node scripts/build-speech-vendor.mjs             build speech.wasm and manifest.json
//   node scripts/build-speech-vendor.mjs --check     offline: wasm vs manifest, source tree hash, provenance lines, imports, exports
//   node scripts/build-speech-vendor.mjs --verify    clean rebuild into a temp folder, byte-compare with the committed files
//   --out <dir>                                      build mode: write the artefacts to <dir>
// Env: EMSDK (default C:/dev/emsdk on Windows), EMSDK_PYTHON, AURAGO_SPEECH_WASM_CACHE (default ~/.cache/aurago-speech-wasm).
// The C++ driver em++.py (emcc in C++ mode) links libc++ for the cores' std::vector and std::deque.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools', 'speech-wasm');
const SRC = path.join(TOOLS, 'src');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
const CACHE = process.env.AURAGO_SPEECH_WASM_CACHE || path.join(os.homedir(), '.cache', 'aurago-speech-wasm');
const EMSDK = process.env.EMSDK || (process.platform === 'win32' ? 'C:/dev/emsdk' : '');
const MAME_COMMIT = 'ff00703ad65a44f4f4a5762bf5495f78423fdf56';
const PROVENANCE_PREFIX = '// Adapted for AuraGo from MAME ff00703ad, src/devices/sound/';
const MAX_BYTES = 250 * 1024;
const UNITS = ['mame/sp0256.cpp', 'mame/votrax.cpp', 'mame/tms5220.cpp', 'aurago/rs_resample.cpp', 'aurago/rs_abi.cpp'];
const EXPORTS = ['rs_abi_version', 'rs_version', 'rs_alloc', 'rs_free', 'rs_create', 'rs_destroy', 'rs_load_rom', 'rs_set_clock',
  'rs_play', 'rs_render', 'rs_ti99_tables', 'rs_get'];
const REQUIRED_EXPORTS = ['memory', '_initialize', ...EXPORTS];
const IMPORTS = ['env.emscripten_notify_memory_growth'];
const COMPILE = ['-O3', '-std=c++20', '-fno-exceptions', '-fno-rtti', '-DNDEBUG', '-Wall', '-Wno-unused-const-variable',
  '-Wno-unused-private-field', '-Wno-unused-variable'];
const LINK = ['-O3', '-fno-exceptions', '-fno-rtti', '-sSTANDALONE_WASM=1', '--no-entry', '-sALLOW_MEMORY_GROWTH=1',
  '-sINITIAL_MEMORY=2097152', '-sMAXIMUM_MEMORY=67108864', '-sSTACK_SIZE=262144', '-sERROR_ON_UNDEFINED_SYMBOLS=1',
  '-sEXPORTED_FUNCTIONS=' + EXPORTS.map((n) => '_' + n).join(',')];

const lf = (s) => s.replace(/\r\n/g, '\n');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readText = (file) => lf(fs.readFileSync(file, 'utf8'));
const lfBytes = (buf) => Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const fwd = (p) => p.replace(/\\/g, '/');
const fail = (message) => { throw new Error(message); };
const EMSDK_VERSION = readText(path.join(TOOLS, 'emsdk-version.txt')).trim();

// RS_ABI_VERSION and RS_ENGINE_VERSION from rs_abi.h, the single source of both numbers.
function headerVersions() {
  const h = readText(path.join(SRC, 'aurago', 'rs_abi.h'));
  const num = (name) => {
    const m = new RegExp('#define ' + name + '\\s+(\\d+)').exec(h);
    if (!m) fail('rs_abi.h lacks ' + name);
    return Number(m[1]);
  };
  return { abi: num('RS_ABI_VERSION'), engine: num('RS_ENGINE_VERSION') };
}

function listFiles(dir, base = '') {
  const out = [];
  for (const ent of fs.readdirSync(path.join(dir, ...base.split('/').filter(Boolean)), { withFileTypes: true })) {
    const rel = base ? base + '/' + ent.name : ent.name;
    if (ent.isDirectory()) out.push(...listFiles(dir, rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out.sort();
}

// SHA-256 over the sorted lines "rel\0sha256(LF content)\n" of every file under tools/speech-wasm/src/ (rel from src/).
function sourceTreeSha256() {
  const h = createHash('sha256');
  for (const rel of listFiles(SRC)) h.update(rel + '\0' + sha256(lfBytes(fs.readFileSync(path.join(SRC, ...rel.split('/'))))) + '\n');
  return h.digest('hex');
}

function compileFlags() {
  const maps = ['-ffile-prefix-map=' + SRC + '=speech-src'];
  if (fwd(SRC) !== SRC) maps.push('-ffile-prefix-map=' + fwd(SRC) + '=speech-src');
  return [...COMPILE, ...maps, '-I' + path.join(SRC, 'mame'), '-I' + path.join(SRC, 'aurago')];
}

// The manifest records the source folder as <src>, so it does not depend on the checkout path.
function manifestFlags() {
  return { compile: [...COMPILE, '-ffile-prefix-map=<src>=speech-src', '-I<src>/mame', '-I<src>/aurago'], link: LINK.slice() };
}

// ---- toolchain (as build-sid-vendor.mjs, with the C++ driver) -------------------------------

let toolchainCache = null;
function toolchain() {
  if (toolchainCache) return toolchainCache;
  if (!EMSDK || !fs.existsSync(EMSDK)) fail('emsdk not found; set EMSDK (expected C:/dev/emsdk)');
  const emxx = path.join(EMSDK, 'upstream', 'emscripten', 'em++.py');
  if (!fs.existsSync(emxx)) fail('em++.py missing: ' + emxx + ' (run emsdk install/activate ' + EMSDK_VERSION + ')');
  let python = process.env.EMSDK_PYTHON || '';
  if (!python) {
    const pyRoot = path.join(EMSDK, 'python');
    if (fs.existsSync(pyRoot)) {
      const exe = process.platform === 'win32' ? 'python.exe' : path.join('bin', 'python3');
      const found = fs.readdirSync(pyRoot).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).reverse().map((d) => path.join(pyRoot, d, exe)).find((p) => fs.existsSync(p));
      if (found) python = found;
    }
  }
  if (!python) python = process.platform === 'win32' ? 'python' : 'python3';
  const env = { ...process.env, EMSDK };
  const config = path.join(EMSDK, '.emscripten');
  if (fs.existsSync(config)) env.EM_CONFIG = config;
  const res = spawnSync(python, [emxx, '--version'], { env, encoding: 'utf8', windowsHide: true });
  if (res.status !== 0) fail('em++ --version failed: ' + (res.stderr || res.error));
  const m = /\) (\d+\.\d+\.\d+)/.exec(res.stdout);
  if (!m) fail('cannot parse em++ --version: ' + res.stdout.split('\n')[0]);
  if (m[1] !== EMSDK_VERSION) fail('emsdk ' + m[1] + ' is active, but tools/speech-wasm/emsdk-version.txt pins ' + EMSDK_VERSION);
  toolchainCache = { python, emxx, env, version: m[1] };
  return toolchainCache;
}

function runEmxx(args, cwd) {
  const tc = toolchain();
  return new Promise((resolve, reject) => {
    const child = spawn(tc.python, [tc.emxx, ...args], { cwd, env: tc.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    child.stderr.on('data', (d) => { log += d; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(log);
      else reject(new Error('em++ exited ' + code + ' (cwd ' + cwd + '): ' + args.join(' ') + '\n' + log.slice(-6000)));
    });
  });
}

// ---- build and checks -----------------------------------------------------------------------

function checkWasm(bytes) {
  if (bytes.length >= MAX_BYTES) fail('speech.wasm is ' + bytes.length + ' bytes; it must stay under ' + MAX_BYTES);
  const mod = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(mod).map((i) => i.module + '.' + i.name).sort();
  if (JSON.stringify(imports) !== JSON.stringify(IMPORTS)) fail('speech.wasm imports ' + imports.join(', ') + '; want exactly ' + IMPORTS.join(', '));
  const exports = WebAssembly.Module.exports(mod).map((x) => x.name);
  const missing = REQUIRED_EXPORTS.filter((n) => !exports.includes(n));
  if (missing.length) fail('speech.wasm lacks the exports ' + missing.join(', '));
  const leaked = exports.filter((n) => n.startsWith('_Z'));
  if (leaked.length) fail('speech.wasm leaks C++ symbols: ' + leaked.slice(0, 8).join(', '));
  const ex = new WebAssembly.Instance(mod, { env: { emscripten_notify_memory_growth() {} } }).exports;
  const v = headerVersions();
  if (ex.rs_abi_version() !== v.abi) fail('rs_abi_version() is ' + ex.rs_abi_version() + ', rs_abi.h says ' + v.abi);
  ex._initialize();
  if (ex.rs_version() !== v.engine) fail('rs_version() is ' + ex.rs_version() + ', rs_abi.h says ' + v.engine);
  return { imports };
}

async function build(outDir, objDir) {
  const flags = compileFlags();
  fs.mkdirSync(objDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });
  const objs = await Promise.all(UNITS.map(async (unit) => {
    const obj = path.join(objDir, unit.replace('/', '_').replace(/\.cpp$/, '.o'));
    await runEmxx(['-c', path.join(SRC, ...unit.split('/')), '-o', obj, ...flags], SRC);
    return obj;
  }));
  const wasmFile = path.join(outDir, 'speech.wasm');
  await runEmxx([...LINK, ...objs, '-o', wasmFile], outDir);
  const bytes = fs.readFileSync(wasmFile);
  checkWasm(bytes);
  const v = headerVersions();
  const manifest = {
    schema: 1,
    abiVersion: v.abi,
    engineVersion: v.engine,
    emsdk: EMSDK_VERSION,
    mame: MAME_COMMIT,
    wasm: { file: 'speech.wasm', bytes: bytes.length, sha256: sha256(bytes) },
    imports: IMPORTS.slice(),
    exports: REQUIRED_EXPORTS.slice(),
    sourceTreeSha256: sourceTreeSha256(),
    flags: manifestFlags()
  };
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

function check(outDir) {
  const mf = path.join(outDir, 'manifest.json');
  if (!fs.existsSync(mf)) fail('missing ' + mf + '; run node scripts/build-speech-vendor.mjs');
  const m = JSON.parse(readText(mf));
  const v = headerVersions();
  if (m.schema !== 1) fail('manifest schema ' + m.schema + ' != 1');
  if (m.abiVersion !== v.abi || m.engineVersion !== v.engine) fail('manifest versions ' + m.abiVersion + '/' + m.engineVersion + ' differ from rs_abi.h ' + v.abi + '/' + v.engine + '; rebuild');
  if (m.emsdk !== EMSDK_VERSION) fail('manifest emsdk ' + m.emsdk + ' != pinned ' + EMSDK_VERSION);
  if (m.mame !== MAME_COMMIT) fail('manifest mame ' + m.mame + ' != ' + MAME_COMMIT);
  const wasmFile = path.join(outDir, m.wasm.file);
  if (!fs.existsSync(wasmFile)) fail('missing ' + wasmFile);
  const bytes = fs.readFileSync(wasmFile);
  if (bytes.length !== m.wasm.bytes || sha256(bytes) !== m.wasm.sha256) fail('Stale speech asset: ' + m.wasm.file + ' differs from manifest.json');
  if (m.sourceTreeSha256 !== sourceTreeSha256()) fail('tools/speech-wasm/src changed since the last build; run node scripts/build-speech-vendor.mjs');
  if (JSON.stringify(m.flags) !== JSON.stringify(manifestFlags())) fail('the build flags changed since the last build; run node scripts/build-speech-vendor.mjs');
  for (const name of listFiles(path.join(SRC, 'mame'))) {
    const lines = readText(path.join(SRC, 'mame', name)).split('\n');
    if (lines[0] !== '// license:BSD-3-Clause' || !lines[1].startsWith('// copyright-holders:') || lines[2] !== PROVENANCE_PREFIX + name) {
      fail('src/mame/' + name + ' lacks the licence, copyright or provenance line');
    }
  }
  for (const name of listFiles(path.join(SRC, 'aurago'))) {
    if (!readText(path.join(SRC, 'aurago', name)).startsWith('// SPDX-License-Identifier: MIT\n')) fail('src/aurago/' + name + ' lacks the MIT SPDX line');
  }
  const info = checkWasm(bytes);
  if (JSON.stringify(info.imports) !== JSON.stringify(m.imports)) fail('manifest imports differ from speech.wasm');
  if (JSON.stringify(m.exports) !== JSON.stringify(REQUIRED_EXPORTS)) fail('manifest exports differ from the required list');
  console.log('speech vendor check ok: ' + m.wasm.file + ' ' + bytes.length + ' bytes, sha256 ' + m.wasm.sha256.slice(0, 12) + ', source tree ' + m.sourceTreeSha256.slice(0, 12));
}

async function verify() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-speech-'));
  try {
    await build(path.join(tmp, 'out'), path.join(tmp, 'obj'));
    const fresh = fs.readFileSync(path.join(tmp, 'out', 'speech.wasm'));
    const committed = path.join(OUT, 'speech.wasm');
    if (!fs.existsSync(committed) || !fresh.equals(fs.readFileSync(committed))) fail('Rebuild differs: speech.wasm');
    const committedManifest = path.join(OUT, 'manifest.json');
    if (!fs.existsSync(committedManifest) || readText(path.join(tmp, 'out', 'manifest.json')) !== readText(committedManifest)) fail('Rebuild differs: manifest.json');
    console.log('speech vendor verify ok: speech.wasm and manifest.json byte-identical');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  let mode = 'build';
  let out = OUT;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check') mode = 'check';
    else if (args[i] === '--verify') mode = 'verify';
    else if (args[i] === '--out' && i + 1 < args.length) out = path.resolve(args[++i]);
    else fail('unknown argument: ' + args[i]);
  }
  if (mode === 'check') return check(out);
  if (mode === 'verify') return verify();
  const m = await build(out, path.join(CACHE, 'obj'));
  console.log('speech vendor written: ' + m.wasm.file + ' ' + m.wasm.bytes + ' bytes, sha256 ' + m.wasm.sha256.slice(0, 12) + ' -> ' + (fwd(path.relative(ROOT, out)) || '.'));
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
}
