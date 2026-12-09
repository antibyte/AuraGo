#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio SID vendor build (plan 0 sections 3a and 3i). Three standalone WebAssembly engines with the raw
// sd_* C ABI (no emscripten JavaScript):
//   sidplay.wasm     libsidplayfp 3.1.2 + libresidfp 1.3.0 + AuraGo glue            GPL-2.0-or-later
//   goat.wasm        GoatTracker 2.77 core + libresidfp 1.3.0 + AuraGo glue          GPL (GoatTracker states no version: GPL-2.0-or-later)
//   goatexport.wasm  GoatTracker 2.77 song model, relocator, Exomizer asm + glue      GPL; src/asm: Magnus Lind licence
// Writes ui/js/vendor/sid/{*.wasm, sources.zip, manifest.json, LICENSES.md, licenses/}.
// Modes:
//   (none)                   full build, then all artefacts and the manifest
//   --engine <name>|all      build engine .wasm files only (no manifest); --out <dir> picks the folder
//   --check                  artefacts vs manifest.json, licence decision L1, stale sources.zip
//   --rebuild-check          clean rebuild into a temp dir, byte-compare with the committed files
//   --verify-sources         rebuild the engines from sources.zip and compare with the manifest
//   --toolchain              verify the pinned emsdk and probe the wasm exception flags
//   --sources-dir <dir>      read libsidplayfp/, libresidfp/, goattracker/ from <dir> (the sources.zip layout)
// Env: EMSDK (default C:/dev/emsdk on Windows), EMSDK_PYTHON, AURAGO_SID_CACHE, AURAGO_SID_JOBS.
// A host that refuses Node's fetch: download with plain `curl -L --create-dirs -o <cache>/dl/<file> <url>`; the
// pinned SHA-256 is checked either way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools', 'sid-wasm');
const GLUE = path.join(TOOLS, 'glue');
const GEN = path.join(GLUE, 'gen');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'sid');
const SOURCES_FILE = path.join(TOOLS, 'sources.json');
const ABI_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-sid-abi.js');
const CACHE = process.env.AURAGO_SID_CACHE || path.join(os.homedir(), '.cache', 'aurago-sid-wasm');
const EMSDK = process.env.EMSDK || (process.platform === 'win32' ? 'C:/dev/emsdk' : '');
const OPT = '-O2';
const SOURCES_ZIP = 'sources.zip';
const GOAT_SJLJ = true;   // false: goatexport lets exit() reach proc_exit (plan 0 section 3a fallback)
const PLAYERS_GEN = 1;    // bump when playersHeader() output changes

const ENGINES = {
  sidplay: { id: 1, file: 'sidplay.wasm', exports: ['exports-common.txt', 'exports-sidplay.txt'], maxBytes: 1024 * 1024, cxx: true,
    version: 'libsidplayfp 3.1.2, libresidfp 1.3.0', license: 'GPL-2.0-or-later' },
  goat: { id: 2, file: 'goat.wasm', exports: ['exports-common.txt', 'exports-goat.txt'], maxBytes: 768 * 1024, cxx: true,
    version: 'GoatTracker 2.77, libresidfp 1.3.0',
    license: 'GPL-2.0-or-later (GoatTracker readme: "Distributed under GNU General Public License", no version; GPL v2 text shipped)' },
  goatexport: { id: 3, file: 'goatexport.wasm', exports: ['exports-goatexport.txt'], maxBytes: 512 * 1024, cxx: false,
    version: 'GoatTracker 2.77 relocator', license: 'GPL-2.0-or-later (as goat.wasm) combined with src/asm under Magnus Lind\'s licence ("for any non-commercial, non-profit purpose")' }
};

const RESIDFP_SRC = ['Dac.cpp', 'EnvelopeGenerator.cpp', 'ExternalFilter.cpp', 'Filter.cpp', 'Filter6581.cpp', 'Filter8580.cpp',
  'FilterModelConfig.cpp', 'FilterModelConfig6581.cpp', 'FilterModelConfig8580.cpp', 'Integrator6581.cpp', 'Integrator8580.cpp',
  'OpAmp.cpp', 'SID.cpp', 'Spline.cpp', 'State.cpp', 'WaveformCalculator.cpp', 'WaveformGenerator.cpp',
  'resample/SincResampler.cpp', 'residfp/residfp.cpp', 'version.cc'];
const SIDPLAYFP_SRC = ['EventScheduler.cpp', 'player.cpp', 'psiddrv.cpp', 'reloc65.cpp', 'simpleMixer.cpp', 'sidemu.cpp',
  'c64/c64.cpp', 'c64/mmu.cpp', 'c64/VIC_II/mos656x.cpp', 'c64/CPU/mos6510.cpp', 'c64/CPU/mos6510debug.cpp',
  'c64/CIA/interrupt.cpp', 'c64/CIA/mos652x.cpp', 'c64/CIA/SerialPort.cpp', 'c64/CIA/timer.cpp', 'c64/CIA/tod.cpp',
  'sidplayfp/sidplayfp.cpp', 'sidplayfp/sidbuilder.cpp', 'sidplayfp/SidConfig.cpp', 'sidplayfp/SidInfo.cpp',
  'sidplayfp/SidTune.cpp', 'sidplayfp/SidTuneInfo.cpp', 'sidtune/MUS.cpp', 'sidtune/p00.cpp', 'sidtune/prg.cpp',
  'sidtune/PSID.cpp', 'sidtune/SidTuneBase.cpp', 'sidtune/SidTuneTools.cpp', 'utils/iniParser.cpp', 'utils/SidDatabase.cpp',
  'builders/residfp-builder/residfp-builder.cpp', 'builders/residfp-builder/residfp-emu.cpp'];
const GT_CORE = ['src/gsong.c', 'src/gplay.c', 'src/gtable.c', 'src/ginstr.c', 'src/bme/bme_end.c', 'src/bme/bme_io.c'];
const GT_ASM = ['asmtab', 'chnkpool', 'expr', 'lexyy', 'log', 'membuf', 'membufio', 'namedbuf', 'parse', 'pc', 'vec'].map((n) => 'src/asm/' + n + '.c');

const lf = (s) => s.replace(/\r\n/g, '\n');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readText = (file) => lf(fs.readFileSync(file, 'utf8'));
const mkdirp = (dir) => fs.mkdirSync(dir, { recursive: true });
const fwd = (p) => p.replace(/\\/g, '/');
const byName = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const isText = (buf) => !buf.subarray(0, 8000).includes(0);
const normalise = (buf) => (isText(buf) && buf.includes(13) ? Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : buf);

function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
  return mod.exports;
}

const Abi = loadUmd(ABI_FILE);
const SOURCES = JSON.parse(readText(SOURCES_FILE));
const EMSDK_VERSION = readText(path.join(TOOLS, 'emsdk-version.txt')).trim();
let ARGS = { mode: 'build', engine: null, out: null, sourcesDir: null };

function parseArgs(argv) {
  const o = { mode: 'build', engine: null, out: null, sourcesDir: null };
  const val = (i) => { if (i >= argv.length) throw new Error('missing value after ' + argv[i - 1]); return argv[i]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') o.mode = 'check';
    else if (a === '--rebuild-check') o.mode = 'rebuild-check';
    else if (a === '--verify-sources') o.mode = 'verify-sources';
    else if (a === '--toolchain') o.mode = 'toolchain';
    else if (a === '--engine') o.engine = val(++i);
    else if (a === '--out') o.out = path.resolve(val(++i));
    else if (a === '--sources-dir') o.sourcesDir = path.resolve(val(++i));
    else throw new Error('unknown argument: ' + a);
  }
  if (o.engine && o.engine !== 'all' && !ENGINES[o.engine]) throw new Error('unknown engine: ' + o.engine);
  return o;
}

// ---- toolchain (copied from build-tracker-vendor.mjs) ------------------------------------------

let toolchainCache = null;
function toolchain() {
  if (toolchainCache) return toolchainCache;
  if (!EMSDK || !fs.existsSync(EMSDK)) throw new Error('emsdk not found; set EMSDK (expected C:/dev/emsdk)');
  const emccPy = path.join(EMSDK, 'upstream', 'emscripten', 'emcc.py');
  if (!fs.existsSync(emccPy)) throw new Error('emcc.py missing: ' + emccPy + ' (run emsdk install/activate ' + EMSDK_VERSION + ')');
  let python = process.env.EMSDK_PYTHON || '';
  if (!python) {
    const pyRoot = path.join(EMSDK, 'python');
    if (fs.existsSync(pyRoot)) {
      const exe = process.platform === 'win32' ? 'python.exe' : path.join('bin', 'python3');
      const found = fs.readdirSync(pyRoot).sort().reverse().map((d) => path.join(pyRoot, d, exe)).find((p) => fs.existsSync(p));
      if (found) python = found;
    }
  }
  if (!python) python = process.platform === 'win32' ? 'python' : 'python3';
  const env = { ...process.env, EMSDK };
  const config = path.join(EMSDK, '.emscripten');
  if (fs.existsSync(config)) env.EM_CONFIG = config;
  const res = spawnSync(python, [emccPy, '--version'], { env, encoding: 'utf8', windowsHide: true });
  if (res.status !== 0) throw new Error('emcc --version failed: ' + (res.stderr || res.error));
  const m = /\) (\d+\.\d+\.\d+)/.exec(res.stdout);
  if (!m) throw new Error('cannot parse emcc --version: ' + res.stdout.split('\n')[0]);
  if (m[1] !== EMSDK_VERSION) throw new Error('emcc ' + m[1] + ' is active, but tools/sid-wasm/emsdk-version.txt pins ' + EMSDK_VERSION);
  toolchainCache = { python, emccPy, env, version: m[1], eh: null };
  return toolchainCache;
}

function runEmcc(args, cwd) {
  const tc = toolchain();
  return new Promise((resolve, reject) => {
    const child = spawn(tc.python, [tc.emccPy, ...args], { cwd, env: tc.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    child.stderr.on('data', (d) => { log += d; });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(log);
      else {
        const errs = log.split('\n').filter((l) => /error|undefined symbol|duplicate symbol|unsupported/i.test(l) && l.length < 600).slice(0, 40).join('\n');
        reject(new Error('emcc exited ' + code + ' (cwd ' + cwd + '): ' + args.join(' ') + '\n' + (errs ? errs + '\n' : '') + log.slice(-6000)));
      }
    });
  });
}

const EH_PROBE = [
  'extern "C" int sd_probe_eh(int x) {',
  '    try { if (x) throw x; } catch (int y) { return y + 1; }',
  '    return 0;',
  '}',
  ''
].join('\n');

async function exceptionFlags() {
  const tc = toolchain();
  if (tc.eh) return tc.eh;
  const dir = path.join(CACHE, 'probe');
  mkdirp(dir);
  fs.writeFileSync(path.join(dir, 'eh.cpp'), EH_PROBE);
  const base = ['-O2', 'eh.cpp', '-o', 'eh.wasm', '--no-entry', '-sSTANDALONE_WASM=1', '-sDEFAULT_TO_CXX=1', '-sEXPORTED_FUNCTIONS=_sd_probe_eh'];
  const tries = [{ mode: 'legacy', flags: ['-fwasm-exceptions', '-sWASM_LEGACY_EXCEPTIONS=1'] }, { mode: 'exnref', flags: ['-fwasm-exceptions'] }];
  let last = null;
  for (const t of tries) {
    try {
      await runEmcc([...t.flags, ...base], dir);
      const mod = new WebAssembly.Module(fs.readFileSync(path.join(dir, 'eh.wasm')));
      const imports = {};
      for (const imp of WebAssembly.Module.imports(mod)) (imports[imp.module] ||= {})[imp.name] = () => 0;
      const inst = new WebAssembly.Instance(mod, imports);
      if (inst.exports._initialize) inst.exports._initialize();
      if (inst.exports.sd_probe_eh(6) !== 7) throw new Error('exception probe returned a wrong value');
      tc.eh = t;
      return t;
    } catch (err) {
      last = err;
    }
  }
  throw new Error('no working wasm exception mode: ' + (last && last.message));
}

// ---- sources -----------------------------------------------------------------------------------

async function fetchVerified(url, expected, dest) {
  if (fs.existsSync(dest)) {
    const have = fs.readFileSync(dest);
    if (sha256(have) === expected) return have;
  }
  mkdirp(path.dirname(dest));
  let res = null, why = '';
  try { res = await fetch(url); } catch (err) { why = String(err && err.message ? err.message : err); }
  if (!res || !res.ok) {
    throw new Error('download failed (' + (res ? res.status : why) + '): ' + url
      + '\nFetch it by hand, then run again (the SHA-256 is checked):\n  curl -L --create-dirs -o "' + dest + '" "' + url + '"');
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== expected) throw new Error('SHA-256 mismatch for ' + url + ': got ' + got + ', want ' + expected);
  fs.writeFileSync(dest + '.part', buf);
  fs.renameSync(dest + '.part', dest);
  return buf;
}

function safeRel(name) {
  const norm = fwd(name).replace(/^\.\//, '');
  if (!norm || norm.startsWith('/') || /^[A-Za-z]:/.test(norm) || norm.split('/').some((p) => p === '..')) throw new Error('unsafe path in archive: ' + name);
  return norm;
}

function untarMap(buf, top, wanted) {
  const field = (h, a, b) => { const s = h.subarray(a, b); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('utf8'); };
  const map = new Map();
  let off = 0, longName = null, paxPath = null;
  while (off + 512 <= buf.length) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    let name = field(h, 0, 100);
    const size = parseInt(field(h, 124, 136).trim() || '0', 8);
    const type = h[156] === 0 ? '0' : String.fromCharCode(h[156]);
    if (h.subarray(257, 263).toString('latin1') === 'ustar\0') {
      const prefix = field(h, 345, 500);
      if (prefix) name = prefix + '/' + name;
    }
    off += 512;
    const data = buf.subarray(off, off + size);
    off += Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = data.toString('utf8').replace(/\0+$/, ''); continue; }
    if (type === 'x') { const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(data.toString('utf8')); paxPath = m ? m[1] : null; continue; }
    if (type === 'g') continue;
    if (longName !== null) { name = longName; longName = null; }
    if (paxPath !== null) { name = paxPath; paxPath = null; }
    if (type !== '0' && type !== '7') continue;
    const rel = safeRel(name);
    if (!rel.startsWith(top + '/')) continue;
    const sub = rel.slice(top.length + 1);
    if (sub && wanted(sub)) map.set(sub, normalise(Buffer.from(data)));
  }
  return map;
}

function unzipMap(buf, wanted, norm = true) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('zip has no end record');
  const map = new Map();
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip: bad central header');
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    const rel = safeRel(name);
    if (!wanted(rel)) continue;
    const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = zlib.inflateRawSync(raw);
    else throw new Error('zip: ' + name + ' uses method ' + method);
    if (data.length !== size || crc32(data) !== crc) throw new Error('zip: bad data for ' + name);
    map.set(rel, norm ? normalise(data) : data);
  }
  return map;
}

function listFiles(dir, base) {
  const out = [];
  const at = base ? path.join(dir, ...base.split('/')) : dir;
  for (const ent of fs.readdirSync(at, { withFileTypes: true })) {
    if (ent.name === '.git') continue;
    const rel = base ? base + '/' + ent.name : ent.name;
    if (ent.isDirectory()) out.push(...listFiles(dir, rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out.sort();
}

function dirMap(dir, wanted) {
  if (!fs.existsSync(dir)) throw new Error('missing source folder ' + dir);
  const map = new Map();
  for (const rel of listFiles(dir)) if (wanted(rel)) map.set(rel, normalise(fs.readFileSync(path.join(dir, ...rel.split('/')))));
  return map;
}

function treeDigest(map) {
  const h = createHash('sha256');
  for (const rel of [...map.keys()].sort()) h.update(rel + '\0' + sha256(map.get(rel)) + '\n');
  return h.digest('hex');
}

function writeTree(map, dir) {
  for (const [rel, buf] of map) {
    const f = path.join(dir, ...rel.split('/'));
    mkdirp(path.dirname(f));
    fs.writeFileSync(f, buf);
  }
}

function applyPatches(root, spec) {
  for (const p of spec.patches) {
    const file = path.join(root, ...p.file.split('/'));
    const text = fs.readFileSync(file, 'utf8');
    const count = text.split(p.find).length - 1;
    if (count !== p.count) throw new Error('patch for ' + p.file + ' expected ' + p.count + ' match(es), found ' + count);
    fs.writeFileSync(file, text.split(p.find).join(p.replace));
  }
}

const SP_SKIP = /^src\/(builders\/(exsid|usbsid|sidlite)-builder|utils\/STILview)\//;
const libWanted = (rel) => ['COPYING', 'AUTHORS', 'AUTHORS.md', 'README.md'].includes(rel) || (rel.startsWith('src/') && !SP_SKIP.test(rel));
const gtWanted = (rel) => ['copying', 'readme.txt', 'src/player.s', 'src/altplayer.s'].includes(rel)
  || /^src\/(gsong|gplay|gtable|ginstr|greloc)\.c$/.test(rel) || /^src\/[^/]+\.h$/.test(rel)
  || /^src\/bme\/(bme_end|bme_io)\.c$/.test(rel) || /^src\/bme\/[^/]+\.h$/.test(rel) || /^src\/asm\/[^/]+\.[ch]$/.test(rel);

function requireFiles(inp) {
  const need = [
    ...SIDPLAYFP_SRC.map((f) => ['libsidplayfp', 'src/' + f]), ...RESIDFP_SRC.map((f) => ['libresidfp', 'src/' + f]),
    ...[...GT_CORE, 'src/greloc.c', ...GT_ASM, 'src/player.s', 'src/altplayer.s', 'copying'].map((f) => ['goattracker', f]),
    ['libsidplayfp', 'COPYING'], ['libresidfp', 'COPYING'], ['libsidplayfp', 'src/libs/hashlib/LICENSE']
  ];
  for (const [k, rel] of need) if (!inp[k].has(rel)) throw new Error(k + ' tree lacks ' + rel);
}

async function inputs() {
  let out;
  if (ARGS.sourcesDir) {
    const d = ARGS.sourcesDir;
    out = { libsidplayfp: dirMap(path.join(d, 'libsidplayfp'), libWanted), libresidfp: dirMap(path.join(d, 'libresidfp'), libWanted),
      goattracker: dirMap(path.join(d, 'goattracker'), gtWanted), origin: 'dir' };
  } else {
    out = { origin: 'pinned' };
    for (const key of ['libsidplayfp', 'libresidfp', 'goattracker']) {
      const s = SOURCES[key];
      const dest = path.join(CACHE, 'dl', path.basename(decodeURIComponent(new URL(s.url).pathname)));
      const buf = await fetchVerified(s.url, s.sha256, dest);
      out[key] = key === 'goattracker' ? unzipMap(buf, gtWanted) : untarMap(zlib.gunzipSync(buf), s.dir, libWanted);
    }
  }
  requireFiles(out);
  return out;
}

function cArray(name, buf) {
  const lines = [];
  for (let i = 0; i < buf.length; i += 16) lines.push('  ' + Array.from(buf.subarray(i, i + 16), (x) => '0x' + x.toString(16).padStart(2, '0')).join(',') + ',');
  return 'static const unsigned char ' + name + '[] = {\n' + lines.join('\n') + '\n};\nstatic const size_t ' + name + '_len = ' + buf.length + ';\n';
}

function playersHeader(player, alt) {
  return '/* Generated by scripts/build-sid-vendor.mjs from GoatTracker 2.77 src/player.s and src/altplayer.s; do not edit. */\n'
    + '#include <stddef.h>\n' + cArray('sd_player_s', player) + cArray('sd_altplayer_s', alt);
}

let prepared = null;
async function prepare() {
  if (prepared) return prepared;
  const inp = await inputs();
  const patchText = readText(path.join(TOOLS, SOURCES.goattracker.patches));
  const key = sha256(Buffer.from([treeDigest(inp.libsidplayfp), treeDigest(inp.libresidfp), treeDigest(inp.goattracker), patchText, String(PLAYERS_GEN)].join('\n'))).slice(0, 16);
  const dir = path.join(CACHE, 'src', 'sid-' + key);
  const p = { dir, key, sp: path.join(dir, 'libsidplayfp'), rf: path.join(dir, 'libresidfp'), gt: path.join(dir, 'goattracker'), players: path.join(dir, 'players'), inputs: inp };
  if (!fs.existsSync(path.join(dir, '.complete'))) {
    fs.rmSync(dir, { recursive: true, force: true });
    writeTree(inp.libsidplayfp, p.sp);
    writeTree(inp.libresidfp, p.rf);
    writeTree(inp.goattracker, p.gt);
    applyPatches(p.gt, JSON.parse(patchText));
    mkdirp(p.players);
    fs.writeFileSync(path.join(p.players, 'sd_players.h'), playersHeader(inp.goattracker.get('src/player.s'), inp.goattracker.get('src/altplayer.s')));
    fs.writeFileSync(path.join(dir, '.complete'), inp.origin + '\n');
  }
  prepared = p;
  return p;
}

// ---- compile and link --------------------------------------------------------------------------

function prefixMaps(pairs) {
  const out = [];
  for (const [abs, alias] of pairs) {
    out.push('-ffile-prefix-map=' + abs + '=' + alias);
    if (fwd(abs) !== abs) out.push('-ffile-prefix-map=' + fwd(abs) + '=' + alias);
  }
  return out;
}

function sjljFlags(eh) {
  return GOAT_SJLJ ? [...eh.flags.filter((f) => f !== '-fwasm-exceptions'), '-sSUPPORT_LONGJMP=wasm'] : ['-DSD_GT_SJLJ=0'];
}

function engineUnits(engine, p, eh) {
  const maps = prefixMaps([[p.sp, '/src/libsidplayfp'], [p.rf, '/src/libresidfp'], [p.gt, '/src/goattracker'], [p.players, '/src/players'], [GLUE, '/src/glue']]);
  const spSrc = path.join(p.sp, 'src'), rfSrc = path.join(p.rf, 'src'), gtSrc = path.join(p.gt, 'src');
  const rfInc = ['-I' + GEN, '-I' + path.join(GEN, 'residfp'), '-I' + rfSrc, '-I' + path.join(rfSrc, 'residfp')];
  const rfFlags = [OPT, ...eh.flags, '-std=c++17', '-DNDEBUG', '-ffast-math', '-fno-unsafe-math-optimizations', ...rfInc, ...maps];
  const spFlags = [OPT, ...eh.flags, '-std=c++17', '-DHAVE_CONFIG_H', '-DNDEBUG', '-I' + GEN, '-I' + path.join(GEN, 'residfp'), '-I' + spSrc,
    '-I' + path.join(spSrc, 'builders', 'residfp-builder'), '-I' + path.join(spSrc, 'libs', 'hashlib'), '-I' + rfSrc, '-I' + path.join(rfSrc, 'residfp'), '-I' + GLUE, ...maps];
  const gtInc = ['-I' + gtSrc, '-I' + path.join(gtSrc, 'bme'), '-I' + path.join(gtSrc, 'asm')];
  const gtFlags = [OPT, '-std=gnu11', '-w', ...gtInc, '-Dfopen=sd_vfs_fopen', '-Dfclose=sd_vfs_fclose', ...maps];
  const glueC = [OPT, '-std=gnu11', '-w', '-I' + GLUE, ...gtInc, ...maps];
  const glueCxx = [OPT, ...eh.flags, '-std=c++17', '-DNDEBUG', ...rfInc, '-I' + GLUE, ...maps];
  const units = [];
  const add = (file, key, flags) => units.push({ file, key, flags });
  const gt = (rel, flags) => add(path.join(p.gt, ...rel.split('/')), 'goattracker/' + rel, flags);
  const glue = (name, flags) => add(path.join(GLUE, name), 'glue/' + name, flags);
  // libresidfp builds its filter tables on std::thread, which is unsupported here: those two units get the synchronous shim/thread.
  const residfp = () => RESIDFP_SRC.forEach((f) => add(path.join(rfSrc, ...f.split('/')), 'libresidfp/src/' + f, /^FilterModelConfig(6581|8580).cpp$/.test(f) ? [...rfFlags, '-I' + path.join(GLUE, 'shim')] : rfFlags));
  if (engine === 'sidplay') {
    SIDPLAYFP_SRC.forEach((f) => add(path.join(spSrc, ...f.split('/')), 'libsidplayfp/src/' + f, spFlags));
    residfp();
    glue('sidplay_glue.cpp', spFlags);
  } else if (engine === 'goat') {
    GT_CORE.forEach((f) => gt(f, gtFlags));
    residfp();
    glue('sd_residfp.cpp', glueCxx);
    for (const f of ['goat_glue.c', 'goat_check.c', 'goat_stubs.c']) glue(f, glueC);
  } else {
    GT_CORE.forEach((f) => gt(f, gtFlags));
    gt('src/greloc.c', [...gtFlags, '-DSD_GOATEXPORT', '-DGT2RELOC', '-Dexit=sd_gt_exit']);
    GT_ASM.forEach((f) => gt(f, [...gtFlags, '-Dexit=sd_gt_exit']));
    glue('goatexport_glue.c', [...glueC, '-I' + p.players, ...sjljFlags(eh)]);
    glue('goat_check.c', glueC);
    glue('goat_stubs.c', [...glueC, '-DSD_GOATEXPORT']);
  }
  glue('sd_common.c', glueC);
  glue('sd_vfs.c', glueC);
  return units;
}

function salt(ehMode, key) {
  const h = createHash('sha256');
  h.update(readText(SOURCES_FILE));
  h.update(EMSDK_VERSION);
  h.update(ehMode);
  h.update(key);
  h.update(String(GOAT_SJLJ));
  for (const rel of listFiles(GLUE).filter((r) => r.endsWith('.h') || r.startsWith('shim/'))) h.update(rel + '\n' + readText(path.join(GLUE, ...rel.split('/'))));
  return h.digest('hex');
}

async function compileAll(units, objDir, saltHex) {
  mkdirp(objDir);
  const cpus = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
  const jobs = Math.max(1, Number(process.env.AURAGO_SID_JOBS) || cpus - 1);
  const objs = new Array(units.length);
  let next = 0, done = 0, built = 0;
  const worker = async () => {
    while (next < units.length) {
      const i = next++;
      const u = units[i];
      const key = sha256(Buffer.from(JSON.stringify([u.key, sha256(fs.readFileSync(u.file)), u.flags.map(fwd), saltHex]))).slice(0, 40);
      const obj = path.join(objDir, key + '.o');
      if (!fs.existsSync(obj)) {
        const tmp = path.join(objDir, key + '.part.o');
        await runEmcc(['-c', u.file, '-o', tmp, ...u.flags], path.dirname(u.file));
        fs.renameSync(tmp, obj);
        built++;
      }
      objs[i] = obj;
      done++;
      if (done % 25 === 0 || done === units.length) console.log('  compiled ' + done + '/' + units.length + ' (' + built + ' new)');
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  return objs;
}

function exportList(engine) {
  const names = [];
  for (const f of ENGINES[engine].exports) {
    for (const line of readText(path.join(TOOLS, f)).split('\n')) {
      const t = line.trim();
      if (t && !t.startsWith('#')) names.push(t);
    }
  }
  return names;
}

async function linkEngine(engine, objs, outFile, eh) {
  const e = ENGINES[engine];
  const mode = e.cxx ? [...eh.flags, '-sDEFAULT_TO_CXX=1'] : sjljFlags(eh).filter((f) => f.startsWith('-s'));
  const args = [OPT, ...mode, '-sSTANDALONE_WASM=1', '--no-entry', '-sALLOW_MEMORY_GROWTH=1', '-sMAXIMUM_MEMORY=536870912',
    '-sSTACK_SIZE=1048576', '-sERROR_ON_UNDEFINED_SYMBOLS=1', '-sEXPORTED_FUNCTIONS=' + exportList(engine).map((n) => '_' + n).join(','), ...objs, '-o', outFile];
  mkdirp(path.dirname(outFile));
  await runEmcc(args, path.dirname(outFile));
}

function checkWasm(engine, bytes) {
  const e = ENGINES[engine];
  if (bytes.length > e.maxBytes) throw new Error(e.file + ' is ' + bytes.length + ' bytes, limit ' + e.maxBytes);
  const mod = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(mod);
  for (const imp of imports) {
    const known = Abi.KNOWN_IMPORTS[imp.module];
    if (imp.kind !== 'function' || !known || !known.includes(imp.name)) throw new Error(e.file + ' has an unsupported import ' + imp.module + '.' + imp.name + ' (' + imp.kind + ')');
  }
  const exports = WebAssembly.Module.exports(mod).map((x) => x.name);
  if (!exports.includes('memory')) throw new Error(e.file + ' exports no memory');
  const have = exports.filter((n) => n.startsWith('sd_')).sort();
  const want = exportList(engine).slice().sort();
  if (engine !== 'goatexport' && have.includes('sd_gt_export')) throw new Error('licence decision L1: ' + e.file + ' must not export sd_gt_export');
  if (JSON.stringify(have) !== JSON.stringify(want)) throw new Error(e.file + ' exports ' + have.join(',') + '; want exactly ' + want.join(','));
  const leaked = exports.filter((n) => n.startsWith('_Z'));
  if (leaked.length) throw new Error(e.file + ' leaks C++ symbols: ' + leaked.slice(0, 8).join(', '));
  const eng = Abi.instantiateSync(mod);
  if (eng.id !== e.id) throw new Error(e.file + ' reports engine id ' + eng.id + ', want ' + e.id);
  const version = eng.string(0, Abi.STR.VERSION);
  if (version !== e.version) throw new Error(e.file + ' reports version "' + version + '", want "' + e.version + '"');
  const extensions = eng.string(0, Abi.STR.EXTENSIONS).split(',').filter(Boolean);
  return { file: e.file, id: e.id, version: e.version, license: e.license, imports: imports.map((i) => i.module + '.' + i.name).sort(), exports: exports.slice().sort(), extensions };
}

async function buildEngine(engine, outDir, objRoot) {
  const e = ENGINES[engine];
  const eh = await exceptionFlags();
  const p = await prepare();
  const units = engineUnits(engine, p, eh);
  console.log('building ' + engine + ' (' + units.length + ' units)');
  const objs = await compileAll(units, objRoot, salt(eh.mode, p.key));
  const outFile = path.join(outDir, e.file);
  await linkEngine(engine, objs, outFile, eh);
  const bytes = fs.readFileSync(outFile);
  const info = checkWasm(engine, bytes);
  console.log('  ' + e.file + ': ' + bytes.length + ' bytes, imports: ' + info.imports.join(' '));
  return { info, eh, p };
}

// ---- GPL corresponding source ------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Deterministic STORE zip: sorted entries, fixed date 2000-01-01, UTF-8 flag.
function zipStore(files) {
  const DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, nb, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28);
    ch.writeUInt32LE(off, 42);
    central.push(ch, nb);
    off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

function auragoSourceFiles() {
  return [...new Set([
    ...listFiles(GLUE).map((r) => 'tools/sid-wasm/glue/' + r),
    ...listFiles(path.join(TOOLS, 'patches')).map((r) => 'tools/sid-wasm/patches/' + r),
    ...fs.readdirSync(TOOLS).filter((n) => /^exports-[a-z]+\.txt$/.test(n)).map((n) => 'tools/sid-wasm/' + n),
    'tools/sid-wasm/sources.json', 'tools/sid-wasm/emsdk-version.txt', 'scripts/build-sid-vendor.mjs', 'ui/js/desktop/apps/synth-studio-sid-abi.js'
  ])].sort();
}

function sourcesReadme() {
  const sp = SOURCES.libsidplayfp, rf = SOURCES.libresidfp, gt = SOURCES.goattracker;
  return [
    'Corresponding source of ui/js/vendor/sid/sidplay.wasm, goat.wasm and goatexport.wasm (AuraGo Synth Studio SID).',
    '',
    'sidplay.wasm     libsidplayfp ' + sp.version + ' and libresidfp ' + rf.version + ' with the AuraGo glue; GPL-2.0-or-later.',
    'goat.wasm        GoatTracker ' + gt.version + ' song model and playroutine, libresidfp ' + rf.version + ', AuraGo glue; GPL.',
    '                 GoatTracker\'s readme says only "Distributed under GNU General Public License" (no version; the GPL v2 text',
    '                 is included), recorded here as GPL-2.0-or-later.',
    'goatexport.wasm  GoatTracker ' + gt.version + ' song model, relocator (greloc.c) and Exomizer assembler (src/asm/) with the',
    '                 AuraGo glue. It combines GoatTracker\'s GPL code with the Exomizer code in goattracker/src/asm/, which is',
    '                 under Magnus Lind\'s licence ("for any non-commercial, non-profit purpose"), as GoatTracker ' + gt.version,
    '                 distributes it; see LICENSES.md next to the engines. src/asm/ is compiled into goatexport.wasm only.',
    '',
    'Downloads (SHA-256 pinned in aurago/tools/sid-wasm/sources.json):',
    '  ' + sp.url, '  ' + rf.url, '  ' + gt.url,
    '',
    'Layout (text files normalised to LF line ends, upstream files unpatched):',
    '  libsidplayfp/  libsidplayfp src/ (without the unused exsid, usbsid, sidlite builders and STILview)',
    '  libresidfp/    libresidfp src/',
    '  goattracker/   the GoatTracker files the build uses',
    '  aurago/        build script, patches, glue, generated config headers, ABI header and module, export lists, sources.json, emsdk version',
    '',
    'Rebuild with Node 22 or newer and emsdk ' + EMSDK_VERSION + ' (EMSDK points to it), from this folder:',
    '  node aurago/scripts/build-sid-vendor.mjs --engine all --sources-dir . --out out',
    'out/sidplay.wasm, out/goat.wasm and out/goatexport.wasm then equal the shipped files byte for byte.',
    ''
  ].join('\n');
}

function sourcesZip(p) {
  const files = [];
  for (const key of ['libsidplayfp', 'libresidfp', 'goattracker']) for (const [rel, buf] of p.inputs[key]) files.push([key + '/' + rel, buf]);
  for (const rel of auragoSourceFiles()) files.push(['aurago/' + rel, Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8')]);
  files.push(['README-SOURCES.txt', Buffer.from(sourcesReadme(), 'utf8')]);
  return zipStore(files.sort(byName));
}

function checkSourcesZip(outDir) {
  const zip = unzipMap(fs.readFileSync(path.join(outDir, SOURCES_ZIP)), () => true, false);
  for (const rel of auragoSourceFiles()) {
    const have = zip.get('aurago/' + rel);
    const want = Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8');
    if (!have || !have.equals(want)) throw new Error('Stale sources.zip: aurago/' + rel + ' differs from the working tree; run node scripts/build-sid-vendor.mjs');
  }
}

async function verifySources() {
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
  const zip = unzipMap(fs.readFileSync(path.join(OUT, SOURCES_ZIP)), () => true, false);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-sid-src-'));
  try {
    writeTree(zip, tmp);
    const res = spawnSync(process.execPath, [path.join(tmp, 'aurago', 'scripts', 'build-sid-vendor.mjs'), '--engine', 'all', '--sources-dir', tmp, '--out', path.join(tmp, 'out')],
      { cwd: tmp, env: { ...process.env, AURAGO_SID_CACHE: path.join(tmp, 'cache') }, stdio: 'inherit', windowsHide: true });
    if (res.status !== 0) throw new Error('rebuild from sources.zip failed with exit code ' + res.status);
    const lines = [];
    for (const e of Object.values(ENGINES)) {
      const want = manifest.files[e.file];
      if (!want) throw new Error('manifest.json lists no ' + e.file + '; build the vendor first');
      const got = fs.readFileSync(path.join(tmp, 'out', e.file));
      if (sha256(got) !== want.sha256) throw new Error(e.file + ' rebuilt from sources.zip differs: ' + sha256(got) + ' != ' + want.sha256);
      lines.push(e.file + ' ' + got.length + ' bytes');
    }
    console.log('sid sources check ok: rebuilt from sources.zip byte-identical (' + lines.join(', ') + ')');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- licences and manifest ---------------------------------------------------------------------

function magnusLindLicense(gt) {
  const lines = lf(gt.get('src/asm/membuf.c').toString('latin1')).split('\n');
  const start = lines.findIndex((l) => /Copyright \(c\).*Magnus Lind/.test(l));
  if (start < 0) throw new Error('Magnus Lind licence block not found in src/asm/membuf.c');
  let end = start;
  while (end < lines.length && lines[end].trim() !== '*/') end++;
  return lines.slice(start, end).map((l) => l.replace(/^ \*( |$)/, '')).join('\n').trimEnd() + '\n';
}

function playroutineNotice(gt) {
  const lines = lf(gt.get('src/player.s').toString('latin1')).split('\n');
  const end = lines.findIndex((l, i) => i > 0 && /^;-{10,}/.test(l));
  if (end < 2) throw new Error('playroutine header not found in src/player.s');
  return lines.slice(1, end).map((l) => l.replace(/^; ?/, '')).join('\n').trimEnd() + '\n';
}

function licenseFiles(p) {
  const t = (key, rel) => lf(p.inputs[key].get(rel).toString('utf8'));
  return {
    'licenses/libsidplayfp-GPL-2.0.txt': t('libsidplayfp', 'COPYING'),
    'licenses/libresidfp-GPL-2.0.txt': t('libresidfp', 'COPYING'),
    'licenses/hashlib-MIT.txt': t('libsidplayfp', 'src/libs/hashlib/LICENSE'),
    'licenses/goattracker-GPL-2.0.txt': t('goattracker', 'copying'),
    'licenses/exomizer-asm-MagnusLind.txt': magnusLindLicense(p.inputs.goattracker),
    'licenses/goattracker-playroutine.txt': playroutineNotice(p.inputs.goattracker)
  };
}

function licensesMd(p) {
  const sp = SOURCES.libsidplayfp, rf = SOURCES.libresidfp, gt = SOURCES.goattracker;
  return [
    '# Synth Studio SID engines: licences',
    '',
    'Generated by `scripts/build-sid-vendor.mjs`; do not edit by hand.',
    '',
    '| Artefact | Component | Version | Licence | Text |',
    '|---|---|---|---|---|',
    '| sidplay.wasm | libsidplayfp (' + sp.url + ') | ' + sp.version + ' | GPL-2.0-or-later | licenses/libsidplayfp-GPL-2.0.txt |',
    '| sidplay.wasm | hashlib md5, bundled with libsidplayfp ' + sp.version + ' | bundled | MIT | licenses/hashlib-MIT.txt |',
    '| sidplay.wasm, goat.wasm | libresidfp (' + rf.url + ') | ' + rf.version + ' | GPL-2.0-or-later | licenses/libresidfp-GPL-2.0.txt |',
    '| sidplay.wasm, goat.wasm | AuraGo glue shim/thread (tools/sid-wasm/glue/shim/thread, compiled into the two libresidfp filter units) | this repository | GPL-2.0-or-later (its header) | licenses/libresidfp-GPL-2.0.txt |',
    '| sidplay.wasm | AuraGo glue (tools/sid-wasm/glue: sidplay_glue.cpp, sd_vfs.*, gen/) | this repository | GPL-2.0-or-later | licenses/libsidplayfp-GPL-2.0.txt |',
    '| goat.wasm, goatexport.wasm | GoatTracker 2 song model and playroutine (' + gt.url + ') | ' + gt.version + ' | GPL. Its readme.txt says "Distributed under GNU General Public License" (no version); the GPL v2 text is included. Recorded as GPL-2.0-or-later | licenses/goattracker-GPL-2.0.txt |',
    '| goat.wasm | AuraGo glue (goat_glue.c, goat_check.c, goat_stubs.c: GPL-2.0-only; sd_residfp.*, sd_vfs.*: GPL-2.0-or-later; sd_common.c: MIT) | this repository | as listed | licenses/goattracker-GPL-2.0.txt |',
    '| goatexport.wasm | GoatTracker 2 relocator greloc.c | ' + gt.version + ' | GPL, as the GoatTracker row above | licenses/goattracker-GPL-2.0.txt |',
    '| goatexport.wasm | Exomizer 2 assembler, GoatTracker src/asm/ (Magnus Lind) | ' + gt.version + ' | Magnus Lind licence (non-commercial, non-profit) | licenses/exomizer-asm-MagnusLind.txt |',
    '| goatexport.wasm | src/asm/asmtab.c (Bison output), src/asm/lexyy.c (flex output) | ' + gt.version + ' | GPL with the Bison exception; flex output has no licence header | licenses/goattracker-GPL-2.0.txt |',
    '| goatexport.wasm | AuraGo glue (goatexport_glue.c, goat_check.c, goat_stubs.c: GPL-2.0-only; sd_vfs.*: GPL-2.0-or-later; sd_common.c: MIT) | this repository | as listed | licenses/goattracker-GPL-2.0.txt |',
    '| all three | sd_abi.h, sd_common.c, sd_common.h | this repository | MIT | SPDX headers |',
    '| exported .sid/.prg files | GoatTracker playroutine player.s, altplayer.s (embedded by goatexport.wasm) | ' + gt.version + ' | free for any purpose (its own header) | licenses/goattracker-playroutine.txt |',
    '| sources.zip | Corresponding source of the three engines | this build | as its contents | README-SOURCES.txt inside |',
    '',
    'Licence decision L1 (2026-12-05): GoatTracker\'s src/asm/ (the Exomizer 2 assembler that .sid/.prg export needs) carries',
    'Magnus Lind\'s licence, which allows redistribution for any non-commercial, non-profit purpose. It is compiled only into',
    'goatexport.wasm, which holds GoatTracker\'s GPL code and this Exomizer code together with AuraGo glue (goatexport_glue.c,',
    'goat_check.c, goat_stubs.c, sd_vfs.*, sd_common.c). goat.wasm and sidplay.wasm contain no src/asm/ and no greloc.c.',
    'The licence applies to goatexport.wasm and to sources.zip\'s goattracker/src/asm/. Its full text:',
    '',
    '```text',
    magnusLindLicense(p.inputs.goattracker).trimEnd(),
    '```',
    '',
    'libsidplayfp and libresidfp: Copyright Leandro Nini, Antti Lankila, Dag Lem and contributors. GoatTracker 2: Copyright',
    'Lasse Oorni and contributors. sidplay.wasm and goat.wasm are distributed under the GPL; sources.zip holds their',
    'corresponding source. goatexport.wasm is GoatTracker\'s GPL code combined with the Exomizer code above, as GoatTracker ' + gt.version,
    'distributes it. The full licence texts are in `licenses/`.',
    '',
    'GoatTracker licence version: its readme.txt says only "Distributed under GNU General Public License"; the archive ships the',
    'GPL v2 text (licenses/goattracker-GPL-2.0.txt). No version is stated, GPL v2 section 9 lets any version apply, and this',
    'document records GoatTracker as GPL-2.0-or-later.',
    ''
  ].join('\n');
}

function writeArtefacts(outDir, built) {
  const p = built.sidplay.p;
  const texts = { ...licenseFiles(p), 'LICENSES.md': licensesMd(p) };
  for (const [name, text] of Object.entries(texts)) {
    const f = path.join(outDir, ...name.split('/'));
    mkdirp(path.dirname(f));
    fs.writeFileSync(f, lf(text));
  }
  fs.writeFileSync(path.join(outDir, SOURCES_ZIP), sourcesZip(p));
  const manifest = { schema: 1, abi: Abi.ABI_VERSION, toolchain: { emsdk: EMSDK_VERSION, exceptions: built.sidplay.eh.mode }, sources: SOURCES, engines: {}, files: {} };
  for (const engine of Object.keys(ENGINES)) manifest.engines[engine] = built[engine].info;
  const names = [...Object.values(ENGINES).map((e) => e.file), SOURCES_ZIP, ...Object.keys(texts)].sort();
  for (const name of names) {
    const b = fs.readFileSync(path.join(outDir, ...name.split('/')));
    manifest.files[name] = { bytes: b.length, sha256: sha256(b) };
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

async function buildAll(outDir, objRoot) {
  const built = {};
  for (const engine of Object.keys(ENGINES)) built[engine] = await buildEngine(engine, outDir, objRoot);
  return writeArtefacts(outDir, built);
}

// ---- checks ------------------------------------------------------------------------------------

function check(outDir) {
  const mf = path.join(outDir, 'manifest.json');
  if (!fs.existsSync(mf)) throw new Error('missing ' + mf + '; run node scripts/build-sid-vendor.mjs');
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  if (manifest.abi !== Abi.ABI_VERSION) throw new Error('manifest ABI ' + manifest.abi + ' != ' + Abi.ABI_VERSION);
  if (manifest.toolchain.emsdk !== EMSDK_VERSION) throw new Error('manifest emsdk ' + manifest.toolchain.emsdk + ' != pinned ' + EMSDK_VERSION);
  if (JSON.stringify(manifest.sources) !== JSON.stringify(SOURCES)) throw new Error('manifest sources differ from tools/sid-wasm/sources.json; rebuild');
  for (const [name, rec] of Object.entries(manifest.files)) {
    const f = path.join(outDir, ...name.split('/'));
    if (!fs.existsSync(f)) throw new Error('Missing sid asset: ' + name);
    const b = fs.readFileSync(f);
    if (b.length !== rec.bytes || sha256(b) !== rec.sha256) throw new Error('Stale sid asset: ' + name);
  }
  const listed = new Set(Object.keys(manifest.files));
  for (const dir of ['', 'licenses']) {
    const abs = path.join(outDir, dir);
    if (!fs.existsSync(abs)) continue;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!ent.isFile() || (dir === '' && ent.name === 'manifest.json')) continue;
      const rel = dir ? dir + '/' + ent.name : ent.name;
      if (!listed.has(rel)) throw new Error('Unlisted sid asset: ' + rel);
    }
  }
  for (const engine of Object.keys(ENGINES)) if (!manifest.engines[engine]) throw new Error('manifest lacks engine ' + engine);
  for (const [engine, rec] of Object.entries(manifest.engines)) {
    if (!ENGINES[engine]) throw new Error('manifest names unknown engine ' + engine);
    const info = checkWasm(engine, fs.readFileSync(path.join(outDir, rec.file)));
    if (JSON.stringify(info) !== JSON.stringify(rec)) throw new Error('manifest entry for ' + engine + ' does not match ' + rec.file);
  }
  checkSourcesZip(outDir);
  console.log('sid vendor check ok: ' + listed.size + ' files, engines ' + Object.keys(manifest.engines).join(', '));
}

async function rebuildCheck() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-sid-'));
  try {
    const manifest = await buildAll(path.join(tmp, 'out'), path.join(tmp, 'obj'));
    for (const name of [...Object.keys(manifest.files), 'manifest.json']) {
      const fresh = fs.readFileSync(path.join(tmp, 'out', ...name.split('/')));
      const committed = path.join(OUT, ...name.split('/'));
      if (!fs.existsSync(committed) || !fresh.equals(fs.readFileSync(committed))) throw new Error('Rebuild differs: ' + name);
    }
    console.log('sid rebuild check ok: ' + Object.keys(manifest.files).length + ' files byte-identical');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  ARGS = parseArgs(process.argv.slice(2));
  const outDir = ARGS.out || OUT;
  if (ARGS.mode === 'check') return check(outDir);
  if (ARGS.mode === 'toolchain') {
    const tc = toolchain();
    const eh = await exceptionFlags();
    console.log('emsdk ' + tc.version + ' ok; exceptions: ' + eh.mode + ' (' + eh.flags.join(' ') + ')');
    return;
  }
  if (ARGS.mode === 'rebuild-check') return rebuildCheck();
  if (ARGS.mode === 'verify-sources') return verifySources();
  const objRoot = path.join(CACHE, 'obj');
  if (ARGS.engine) {
    for (const engine of ARGS.engine === 'all' ? Object.keys(ENGINES) : [ARGS.engine]) await buildEngine(engine, outDir, objRoot);
    return;
  }
  const manifest = await buildAll(outDir, objRoot);
  console.log('sid vendor written: ' + Object.keys(manifest.files).length + ' files to ' + (fwd(path.relative(ROOT, outDir)) || '.'));
}

main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
