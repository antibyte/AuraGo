#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Tracker vendor build. Builds the tracker engines as standalone WebAssembly with the
// raw tk_* C ABI (plan 0 contract a; no emscripten JavaScript):
//   openmpt.wasm  libopenmpt 0.8.10 + AuraGo edit glue      (BSD-3-Clause + MIT)
//   hvl.wasm      HivelyTracker replayer + AuraGo glue       (BSD-3-Clause + MIT)
// and writes ui/js/vendor/tracker/{*.wasm, manifest.json, LICENSES.md, licenses/}.
//
// Modes:
//   (none)                        full build of every engine, then all artefacts and the manifest
//   --engine <name>               build one engine's .wasm into ui/js/vendor/tracker (no manifest)
//   --check                       fast: artefacts vs manifest.json (hashes, imports, exports, sizes)
//   --rebuild-check               clean rebuild into a temp dir, byte-compare with the committed files
//   --prepare                     download, verify, extract and patch the sources, then exit
//   --toolchain                   verify the pinned emsdk and probe the wasm exception flags
//   --pin --reference-hvl <dir>   fill the HivelyTracker hashes in sources.json after comparing the
//                                 downloads with a local checkout of the pinned commit
// Env: EMSDK (default C:/dev/emsdk on Windows), EMSDK_PYTHON, AURAGO_TRACKER_CACHE, AURAGO_TRACKER_JOBS.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools', 'tracker-wasm');
const GLUE = path.join(TOOLS, 'glue');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'tracker');
const SOURCES_FILE = path.join(TOOLS, 'sources.json');
const ABI_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-tracker-abi.js');
const CACHE = process.env.AURAGO_TRACKER_CACHE || path.join(os.homedir(), '.cache', 'aurago-tracker-wasm');
const EMSDK = process.env.EMSDK || (process.platform === 'win32' ? 'C:/dev/emsdk' : '');
const OPT = '-O3';

const ENGINES = {
  openmpt: { id: 1, file: 'openmpt.wasm', exports: ['exports-common.txt', 'exports-openmpt.txt'], maxBytes: 4 * 1024 * 1024, initialMemory: 33554432, exceptions: true },
  hvl: { id: 2, file: 'hvl.wasm', exports: ['exports-common.txt'], maxBytes: 256 * 1024, initialMemory: 16777216, exceptions: false },
  uade: { id: 3, file: 'uade.wasm', exports: ['exports-common.txt', 'exports-uade.txt'], maxBytes: 2 * 1024 * 1024, initialMemory: 33554432, exceptions: false }
};

const lf = (s) => s.replace(/\r\n/g, '\n');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readText = (file) => lf(fs.readFileSync(file, 'utf8'));
const mkdirp = (dir) => fs.mkdirSync(dir, { recursive: true });
const fwd = (p) => p.replace(/\\/g, '/');

function loadUmd(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
}

const Abi = loadUmd(ABI_FILE);
const SOURCES = JSON.parse(readText(SOURCES_FILE));
const EMSDK_VERSION = readText(path.join(TOOLS, 'emsdk-version.txt')).trim();

function parseArgs(argv) {
  const o = { mode: 'build', engine: null, referenceHvl: null, referenceUade: null, referenceBencode: null, uadeSrc: null, bencodeSrc: null, out: null, players: true };
  const abs = (v) => { if (!v) throw new Error('missing value after ' + argv[argv.indexOf(v) - 1]); return path.resolve(v); };
  for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--check') o.mode = 'check';
      else if (a === '--rebuild-check') o.mode = 'rebuild-check';
      else if (a === '--prepare') o.mode = 'prepare';
      else if (a === '--toolchain') o.mode = 'toolchain';
      else if (a === '--pin') o.mode = 'pin';
      else if (a === '--verify-sources') o.mode = 'verify-sources';
      else if (a === '--engine') o.engine = argv[++i];
      else if (a === '--reference-hvl') o.referenceHvl = argv[++i];
      else if (a === '--reference-uade') o.referenceUade = abs(argv[++i]);
      else if (a === '--reference-bencode') o.referenceBencode = abs(argv[++i]);
      else if (a === '--uade-src') o.uadeSrc = abs(argv[++i]);
      else if (a === '--bencode-src') o.bencodeSrc = abs(argv[++i]);
      else if (a === '--out') o.out = abs(argv[++i]);
      else if (a === '--no-players') o.players = false;
      else throw new Error('unknown argument: ' + a);
  }
  if (o.engine && !ENGINES[o.engine]) throw new Error('unknown engine: ' + o.engine);
  if (!!o.uadeSrc !== !!o.bencodeSrc) throw new Error('--uade-src and --bencode-src must be given together');
  return o;
}

// ---- toolchain ---------------------------------------------------------------------------------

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
    if (m[1] !== EMSDK_VERSION) throw new Error('emcc ' + m[1] + ' is active, but tools/tracker-wasm/emsdk-version.txt pins ' + EMSDK_VERSION);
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
    'extern "C" int tk_probe_eh(int x) {',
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
    const base = ['-O2', 'eh.cpp', '-o', 'eh.wasm', '--no-entry', '-sSTANDALONE_WASM=1', '-sDEFAULT_TO_CXX=1', '-sEXPORTED_FUNCTIONS=_tk_probe_eh'];
    const tries = [
        { mode: 'legacy', flags: ['-fwasm-exceptions', '-sWASM_LEGACY_EXCEPTIONS=1'] },
        { mode: 'exnref', flags: ['-fwasm-exceptions'] }
    ];
    let last = null;
    for (const t of tries) {
        try {
            await runEmcc([...t.flags, ...base], dir);
            const mod = new WebAssembly.Module(fs.readFileSync(path.join(dir, 'eh.wasm')));
            const imports = {};
            for (const imp of WebAssembly.Module.imports(mod)) (imports[imp.module] ||= {})[imp.name] = () => 0;
            const inst = new WebAssembly.Instance(mod, imports);
            if (inst.exports._initialize) inst.exports._initialize();
            if (inst.exports.tk_probe_eh(6) !== 7) throw new Error('exception probe returned a wrong value');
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
        if (!expected || sha256(have) === expected) return have;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error('download failed ' + res.status + ': ' + url);
    const buf = Buffer.from(await res.arrayBuffer());
    const got = sha256(buf);
    if (expected && got !== expected) throw new Error('SHA-256 mismatch for ' + url + ': got ' + got + ', want ' + expected);
    mkdirp(path.dirname(dest));
    fs.writeFileSync(dest + '.part', buf);
    fs.renameSync(dest + '.part', dest);
    return buf;
}

function safeRel(name) {
    const norm = fwd(name).replace(/^\.\//, '');
    if (!norm || norm.startsWith('/') || /^[A-Za-z]:/.test(norm) || norm.split('/').some((p) => p === '..')) throw new Error('unsafe path in archive: ' + name);
    return norm;
}

function untar(buf, dest) {
    const field = (h, a, b) => { const s = h.subarray(a, b); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('utf8'); };
    let off = 0, longName = null, paxPath = null, count = 0;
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
        const rel = safeRel(name);
        const target = path.join(dest, ...rel.split('/').filter(Boolean));
        if (type === '5') { mkdirp(target); continue; }
        if (type !== '0' && type !== '7') continue; // links and devices are skipped
        mkdirp(path.dirname(target));
        fs.writeFileSync(target, data);
        count++;
    }
    return count;
}

function applyPatches(root, spec) {
    for (const p of spec.patches) {
        const file = path.join(root, ...p.file.split('/'));
        const text = fs.readFileSync(file, 'utf8');
        const crlf = text.includes('\r\n');
        const find = crlf ? p.find.replace(/\n/g, '\r\n') : p.find;
        const repl = crlf ? p.replace.replace(/\n/g, '\r\n') : p.replace;
        const count = text.split(find).length - 1;
        if (count !== p.count) throw new Error('patch for ' + p.file + ' expected ' + p.count + ' match(es), found ' + count);
        fs.writeFileSync(file, text.split(find).join(repl));
    }
}

async function prepareOpenmpt() {
    const s = SOURCES.libopenmpt;
    const patchText = readText(path.join(TOOLS, s.patches));
    const dir = path.join(CACHE, 'src', 'libopenmpt-' + s.version + '-' + sha256(Buffer.from(s.sha256 + patchText)).slice(0, 12));
    const root = path.join(dir, s.dir);
    if (fs.existsSync(path.join(dir, '.complete'))) return root;
    const tgz = await fetchVerified(s.url, s.sha256, path.join(CACHE, 'dl', path.basename(new URL(s.url).pathname)));
    fs.rmSync(dir, { recursive: true, force: true });
    mkdirp(dir);
    const files = untar(zlib.gunzipSync(tgz), dir);
    if (!fs.existsSync(root)) throw new Error('archive has no top directory ' + s.dir);
    applyPatches(root, JSON.parse(patchText));
    fs.writeFileSync(path.join(dir, '.complete'), String(files) + '\n');
    return root;
}

async function prepareHvl(opts) {
    const allowUnpinned = !!(opts && opts.allowUnpinned);
    const s = SOURCES.hivelytracker;
    const dir = path.join(CACHE, 'src', 'hivelytracker-' + s.commit.slice(0, 12));
    for (const f of s.files) {
        if (!f.sha256 && !allowUnpinned) throw new Error('sources.json: ' + f.path + ' has no sha256; run --pin --reference-hvl <checkout> first');
        await fetchVerified(s.raw + s.commit + '/' + f.path, f.sha256, path.join(dir, ...f.path.split('/')));
    }
    return dir;
}

async function pin(referenceDir) {
    if (!referenceDir || !fs.existsSync(referenceDir)) throw new Error('--pin needs --reference-hvl <local checkout of ' + SOURCES.hivelytracker.commit + '>');
    const dir = await prepareHvl({ allowUnpinned: true });
    for (const f of SOURCES.hivelytracker.files) {
        const got = fs.readFileSync(path.join(dir, ...f.path.split('/')));
        const ref = fs.readFileSync(path.join(referenceDir, ...f.path.split('/')));
        if (lf(got.toString('latin1')) !== lf(ref.toString('latin1'))) throw new Error('download differs from the reference checkout: ' + f.path);
        f.sha256 = sha256(got);
    }
    fs.writeFileSync(SOURCES_FILE, JSON.stringify(SOURCES, null, 2) + '\n');
    console.log('pinned ' + SOURCES.hivelytracker.files.length + ' HivelyTracker files in tools/tracker-wasm/sources.json');
}

// ---- compile and link --------------------------------------------------------------------------

const OPENMPT_DIRS = ['src/openmpt/all', 'src/openmpt/base', 'src/openmpt/logging', 'src/openmpt/random', 'src/openmpt/fileformat_base',
    'src/openmpt/soundbase', 'src/openmpt/soundfile_data', 'common', 'soundlib', 'soundlib/plugins', 'soundlib/plugins/dmo', 'sounddsp'];
const OPENMPT_EXTRA = ['libopenmpt/libopenmpt_impl.cpp', 'libopenmpt/libopenmpt_ext_impl.cpp', 'libopenmpt/libopenmpt_cxx.cpp'];
const OPENMPT_C = ['include/miniz/miniz.c', 'include/minimp3/minimp3.c', 'include/stb_vorbis/stb_vorbis.c'];

function prefixMaps(pairs) {
    const out = [];
    for (const [abs, alias] of pairs) {
        out.push('-ffile-prefix-map=' + abs + '=' + alias);
        if (fwd(abs) !== abs) out.push('-ffile-prefix-map=' + fwd(abs) + '=' + alias);
    }
    return out;
}

function openmptUnits(src, eh) {
    const maps = prefixMaps([[src, '/src/libopenmpt'], [GLUE, '/src/glue']]);
    const defs = ['-DNDEBUG', '-DLIBOPENMPT_BUILD', '-DMPT_WITH_MINIZ', '-DMPT_WITH_MINIMP3', '-DMPT_WITH_STBVORBIS',
        '-DSTB_VORBIS_NO_PULLDATA_API', '-DSTB_VORBIS_NO_STDIO', '-DAURAGO_TRACKER_WASM'];
    const incs = ['-I' + src, '-I' + path.join(src, 'src'), '-I' + path.join(src, 'common'), '-I' + path.join(src, 'include'), '-I' + GLUE];
    const cxx = [OPT, ...eh.flags, '-std=c++20', ...defs, ...incs, ...maps];
    const cc = [OPT, ...eh.flags, '-std=c17', '-fno-strict-aliasing', ...defs, ...incs, ...maps];
    const units = [];
    for (const d of OPENMPT_DIRS) {
        const abs = path.join(src, ...d.split('/'));
        if (!fs.existsSync(abs)) continue;
        for (const f of fs.readdirSync(abs).filter((n) => n.endsWith('.cpp')).sort()) units.push({ file: path.join(abs, f), key: d + '/' + f, flags: cxx });
    }
    for (const f of OPENMPT_EXTRA) units.push({ file: path.join(src, ...f.split('/')), key: f, flags: cxx });
    for (const f of OPENMPT_C) units.push({ file: path.join(src, ...f.split('/')), key: f, flags: cc });
    for (const f of ['openmpt_glue.cpp', 'openmpt_edit.cpp']) units.push({ file: path.join(GLUE, f), key: 'glue/' + f, flags: cxx });
    return units;
}

function hvlUnits(src) {
    const flags = [OPT, '-std=c17', '-fno-strict-aliasing', '-DNDEBUG', '-I' + path.join(src, 'hvl2wav'), '-I' + GLUE,
        '-Wno-error=incompatible-pointer-types', '-Wno-error=int-conversion', '-Wno-error=implicit-function-declaration',
        ...prefixMaps([[src, '/src/hivelytracker'], [GLUE, '/src/glue']])];
    return [{ file: path.join(GLUE, 'hvl_glue.c'), key: 'glue/hvl_glue.c', flags }];
}

function salt(srcDir, ehMode, extraTexts) {
  const h = createHash('sha256');
  h.update(readText(SOURCES_FILE));
  h.update(EMSDK_VERSION);
  h.update(fwd(srcDir));
  h.update(ehMode);
  h.update(readText(path.join(TOOLS, SOURCES.libopenmpt.patches)));
  for (const f of fs.readdirSync(GLUE).filter((n) => n.endsWith('.h') || n.endsWith('.hpp')).sort()) h.update(f + '\n' + readText(path.join(GLUE, f)));
  for (const t of extraTexts || []) h.update(t);
  return h.digest('hex');
}

async function compileAll(units, objDir, saltHex) {
    mkdirp(objDir);
    const cpus = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
    const jobs = Math.max(1, Number(process.env.AURAGO_TRACKER_JOBS) || cpus - 1);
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
    const args = [OPT, ...(e.exceptions ? [...eh.flags, '-sDEFAULT_TO_CXX=1'] : []), '-sSTANDALONE_WASM=1', '--no-entry', '-sALLOW_MEMORY_GROWTH=1',
        '-sINITIAL_MEMORY=' + e.initialMemory, '-sMAXIMUM_MEMORY=536870912', '-sSTACK_SIZE=1048576', '-sERROR_ON_UNDEFINED_SYMBOLS=1',
        '-sEXPORTED_FUNCTIONS=' + exportList(engine).map((n) => '_' + n).join(','), ...objs, '-o', outFile];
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
    const missing = ['memory', ...exportList(engine)].filter((n) => !exports.includes(n));
    if (missing.length) throw new Error(e.file + ' lacks exports: ' + missing.join(', '));
    const leaked = exports.filter((n) => n.startsWith('_Z') || n.startsWith('openmpt_'));
    if (leaked.length) throw new Error(e.file + ' leaks library symbols: ' + leaked.slice(0, 8).join(', '));
    const eng = Abi.instantiateSync(mod);
    if (eng.id !== e.id) throw new Error(e.file + ' reports engine id ' + eng.id + ', want ' + e.id);
    const extensions = eng.string(0, Abi.STR.EXTENSIONS).split(';').filter(Boolean);
    return { file: e.file, id: e.id, imports: imports.map((i) => i.module + '.' + i.name).sort(), exports: exports.slice().sort(), extensions };
}

async function buildEngine(engine, outDir, objRoot) {
  const e = ENGINES[engine];
  const eh = e.exceptions ? await exceptionFlags() : { mode: 'none', flags: [] };
  let src, units, saltHex, uade = null;
  if (engine === 'openmpt') {
      src = await prepareOpenmpt();
      units = openmptUnits(src, eh);
      saltHex = salt(src, eh.mode);
  } else if (engine === 'hvl') {
      src = await prepareHvl();
      units = hvlUnits(src);
      saltHex = salt(src, eh.mode);
  } else {
      uade = await prepareUade();
      src = uade.root;
      units = uadeUnits(uade);
      saltHex = salt(src, eh.mode, uadeSaltTexts(uade));
  }
  console.log('building ' + engine + ' (' + units.length + ' units)');
  const objs = await compileAll(units, path.join(objRoot, engine), saltHex);
  const outFile = path.join(outDir, e.file);
  await linkEngine(engine, objs, outFile, eh);
  const bytes = fs.readFileSync(outFile);
  const info = checkWasm(engine, bytes);
  console.log('  ' + e.file + ': ' + bytes.length + ' bytes, imports: ' + info.imports.join(' '));
  if (uade && (!ARGS || ARGS.players)) {
      const bundle = uadePlayersBundle(uade);
      fs.writeFileSync(path.join(outDir, UADE_PLAYERS_FILE), bundle);
      console.log('  ' + UADE_PLAYERS_FILE + ': ' + bundle.length + ' bytes');
  }
  return { src, info, eh, uade };
}

// ---- uade (plan 5) -----------------------------------------------------------------------------
// UADE 3.05 runs in-process: libuade and uadecore share one wasm and talk over in-memory pipes
// (tools/tracker-wasm/glue/uade_*.c). Inputs come from the pinned GitLab archives, or from local
// checkouts (--uade-src/--bencode-src; used by the spike and by --verify-sources). Text files are
// normalised to LF, so both origins give the same tree and the same build.

const UADE_VERSION = '3.05';
const UADE_PATCH = 'patches/uade-3.05.json';
const UADE_GLUE_INC = path.join(GLUE, 'uade-include');
const UADE_PLAYERS_FILE = 'uade-players.bin';
const UADE_PLAYERS_MAX = 4 * 1024 * 1024;
const UADE_NAME_MAX = 248;
const SOURCES_ZIP = 'sources.zip';
const UADE_GLUE_C = ['uade_pipe.c', 'uade_os.c', 'uade_vfs.c', 'uade_core.c', 'uade_stubs.c', 'uade_glue.c'];
const UADE_CORE_C = ['newcpu.c', 'memory.c', 'custom.c', 'cia.c', 'audio.c', 'compiler.c', 'missing.c', 'sd-sound-generic.c',
  'md-support.c', 'cfgfile.c', 'fpp.c', 'debug.c', 'readcpu.c', 'uade.c', 'uademain.c', 'sinctable.c', 'text_scope.c', 'write_audio.c'];
const UADE_LIB_C = ['uadeipc.c', 'amifilemagic.c', 'eagleplayer.c', 'effects.c', 'uadecontrol.c', 'uadeconf.c', 'uadestate.c',
  'uadeutils.c', 'md5.c', 'rmc.c', 'songdb.c', 'songinfo.c', 'vparray.c', 'support.c', 'fifo.c'];
const UADE_ROOT_FILES = ['COPYING', 'COPYING.GPL', 'COPYING.LGPL', 'version', 'eagleplayer.conf', 'uaerc'];

let ARGS = null; // set by main(); read by prepareUade() and buildEngine()

const uadeWanted = (rel) => UADE_ROOT_FILES.includes(rel) || /^src\/[^/]+$/.test(rel)
  || /^(src\/include|src\/machdep|src\/frontends\/common|src\/frontends\/include|amigasrc\/score|players)\//.test(rel);
const bencodeWanted = (rel) => ['bencode.c', 'include/bencodetools/bencode.h', 'LICENSE'].includes(rel);
const byName = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const isText = (buf) => !buf.subarray(0, 8000).includes(0);
const normalise = (buf) => (isText(buf) && buf.includes(13) ? Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : buf);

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

// Tracked files of a git checkout (untracked build leftovers must not change the tree), else all files.
function trackedFiles(dir) {
  if (fs.existsSync(path.join(dir, '.git'))) {
      const res = spawnSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      if (res.status === 0) return res.stdout.split('\0').filter(Boolean).sort();
  }
  return listFiles(dir);
}

function treeMap(dir, wanted) {
  const map = new Map();
  for (const rel of trackedFiles(dir)) {
      if (!wanted(rel)) continue;
      const file = path.join(dir, ...rel.split('/'));
      if (fs.existsSync(file) && fs.statSync(file).isFile()) map.set(rel, normalise(fs.readFileSync(file)));
  }
  return map;
}

function treeDigest(map) {
  const h = createHash('sha256');
  for (const rel of [...map.keys()].sort()) h.update(rel + '\0' + sha256(map.get(rel)) + '\n');
  return h.digest('hex');
}

function treeDiff(a, b) {
  const out = [];
  for (const rel of new Set([...a.keys(), ...b.keys()])) {
      const x = a.get(rel), y = b.get(rel);
      if (!x || !y || !x.equals(y)) out.push(rel);
  }
  return out.sort();
}

function writeTree(map, dir) {
  for (const [rel, buf] of map) {
      const f = path.join(dir, ...rel.split('/'));
      mkdirp(path.dirname(f));
      fs.writeFileSync(f, buf);
  }
}

function extractArchive(key, s, buf) {
  const dir = path.join(CACHE, 'src', key + '-' + s.commit.slice(0, 12) + '-archive');
  const marker = path.join(dir, '.complete');
  if (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8').trim() !== sha256(buf)) {
      fs.rmSync(dir, { recursive: true, force: true });
      mkdirp(dir);
      untar(zlib.gunzipSync(buf), dir);
      fs.writeFileSync(marker, sha256(buf) + '\n');
  }
  const tops = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory());
  if (tops.length !== 1) throw new Error(key + ' archive: expected one top directory, found ' + tops.length);
  return path.join(dir, tops[0].name);
}

async function uadeInputs() {
  if (ARGS && ARGS.uadeSrc) {
      return { uade: treeMap(ARGS.uadeSrc, uadeWanted), bencode: treeMap(ARGS.bencodeSrc, bencodeWanted), origin: 'local' };
  }
  const out = {};
  for (const [key, wanted] of [['uade', uadeWanted], ['bencodetools', bencodeWanted]]) {
      const s = SOURCES[key];
      if (!s || !s.sha256 || !s.tree) throw new Error('sources.json: ' + key + ' is not pinned; run --pin --reference-uade <checkout> --reference-bencode <checkout>, or pass --uade-src and --bencode-src');
      const buf = await fetchVerified(s.url, s.sha256, path.join(CACHE, 'dl', key + '-' + s.commit + '.tar.gz'));
      const map = treeMap(extractArchive(key, s, buf), wanted);
      if (treeDigest(map) !== s.tree) throw new Error(key + ': extracted tree ' + treeDigest(map) + ' differs from the pinned tree ' + s.tree);
      out[key] = map;
  }
  return { uade: out.uade, bencode: out.bencodetools, origin: 'pinned' };
}

async function pinUade(refUade, refBencode) {
  if (!refUade || !refBencode || !fs.existsSync(refUade) || !fs.existsSync(refBencode)) {
      throw new Error('--pin needs --reference-uade <checkout of ' + (SOURCES.uade || {}).commit + '> and --reference-bencode <checkout of ' + (SOURCES.bencodetools || {}).commit + '>');
  }
  for (const [key, ref, wanted] of [['uade', refUade, uadeWanted], ['bencodetools', refBencode, bencodeWanted]]) {
      const s = SOURCES[key];
      if (!s) throw new Error('sources.json has no ' + key + ' entry');
      const buf = await fetchVerified(s.url, null, path.join(CACHE, 'dl', key + '-' + s.commit + '.tar.gz'));
      const got = treeMap(extractArchive(key, s, buf), wanted);
      const diff = treeDiff(got, treeMap(ref, wanted));
      if (diff.length) throw new Error(key + ': the archive differs from the reference checkout in ' + diff.length + ' file(s): ' + diff.slice(0, 10).join(', '));
      s.sha256 = sha256(buf);
      s.tree = treeDigest(got);
  }
  fs.writeFileSync(SOURCES_FILE, JSON.stringify(SOURCES, null, 2) + '\n');
  console.log('pinned uade ' + SOURCES.uade.sha256 + ' and bencodetools ' + SOURCES.bencodetools.sha256 + ' in tools/tracker-wasm/sources.json');
}

// build68k and gencpu run as emscripten node programs (NODERAWFS: real files relative to src/).
async function generateCpu(p) {
  const src = path.join(p.root, 'src');
  const toolDir = path.join(p.dir, 'tools');
  mkdirp(toolDir);
  const flags = ['-O1', '-std=gnu11', '-w', '-D_GNU_SOURCE', '-I' + UADE_GLUE_INC, '-I' + src, '-I' + path.join(src, 'include'),
      '-I' + path.join(src, 'frontends', 'include'), '-sNODERAWFS=1', '-sEXIT_RUNTIME=1', '-sSINGLE_FILE=1', '-sALLOW_MEMORY_GROWTH=1'];
  const run = (js) => {
      const res = spawnSync(process.execPath, [js], { cwd: src, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
      if (res.status !== 0) throw new Error(path.basename(js) + ' exited ' + res.status + ': ' + String(res.stderr || res.error).slice(-4000));
      return lf(res.stdout);
  };
  await runEmcc([...flags, 'build68k.c', '-o', path.join(toolDir, 'build68k.js')], src);
  fs.writeFileSync(path.join(src, 'cpudefs.c'), run(path.join(toolDir, 'build68k.js')));
  await runEmcc([...flags, 'gencpu.c', 'readcpu.c', 'missing.c', 'cpudefs.c', '-o', path.join(toolDir, 'gencpu.js')], src);
  fs.writeFileSync(path.join(src, 'cpuemu.c'), run(path.join(toolDir, 'gencpu.js')));
  for (const f of ['cpudefs.c', 'cpuemu.c', 'cpustbl.c', 'cputbl.h']) {
      const file = path.join(src, f);
      if (!fs.existsSync(file) || fs.statSync(file).size === 0) throw new Error('UADE CPU generator did not write ' + f);
  }
}

// TK_STR_EXTENSIONS: every eagleplayer.conf prefix, lower case, sorted, ';'-joined.
function uadeExtensionsHeader(conf) {
  const set = new Set();
  for (const line of conf.split('\n')) {
      if (/^\s*(#|comment:)/i.test(line)) continue;
      const m = /(?:^|\s)prefixes=(\S+)/.exec(line);
      if (!m) continue;
      for (const part of m[1].split(',')) {
          const e = part.trim().toLowerCase();
          if (/^[a-z0-9_.+-]+$/.test(e)) set.add(e);
      }
  }
  if (!set.size) throw new Error('eagleplayer.conf lists no prefixes');
  return '/* Generated by scripts/build-tracker-vendor.mjs from UADE eagleplayer.conf; do not edit. */\n'
      + '#define TK_UADE_EXTENSIONS "' + [...set].sort().join(';') + '"\n';
}

async function prepareUade() {
  const inputs = await uadeInputs();
  const patchText = readText(path.join(TOOLS, UADE_PATCH));
  const key = sha256(Buffer.from([treeDigest(inputs.uade), treeDigest(inputs.bencode), patchText, EMSDK_VERSION].join('\n'))).slice(0, 12);
  const dir = path.join(CACHE, 'src', 'uade-' + UADE_VERSION + '-' + key);
  const p = { dir, root: path.join(dir, 'work', 'uade'), bencode: path.join(dir, 'work', 'bencodetools'), gen: path.join(dir, 'gen'), inputs };
  if (fs.existsSync(path.join(dir, '.complete'))) return p;
  fs.rmSync(dir, { recursive: true, force: true });
  writeTree(inputs.uade, p.root);
  writeTree(inputs.bencode, p.bencode);
  applyPatches(p.root, JSON.parse(patchText));
  await generateCpu(p);
  mkdirp(p.gen);
  fs.writeFileSync(path.join(p.gen, 'uade_extensions.h'), uadeExtensionsHeader(readText(path.join(p.root, 'eagleplayer.conf'))));
  fs.writeFileSync(path.join(dir, '.complete'), inputs.origin + '\n');
  return p;
}

function uadeUnits(p) {
  const src = path.join(p.root, 'src');
  const incs = [UADE_GLUE_INC, src, path.join(src, 'include'), path.join(src, 'frontends', 'include'), path.join(src, 'frontends', 'common'),
      path.join(p.bencode, 'include'), p.gen, GLUE].map((d) => '-I' + d);
  const flags = [OPT, '-std=gnu11', '-fno-strict-aliasing', '-w', '-DNDEBUG', '-D_GNU_SOURCE', '-DAURAGO_TRACKER_WASM', '-Dfopen=tk_uade_fopen',
      '-Wno-error=implicit-function-declaration', '-Wno-error=int-conversion', '-Wno-error=incompatible-pointer-types',
      '-Wno-error=implicit-int', '-Wno-error=return-type', '-Wno-error=incompatible-function-pointer-types', ...incs,
      ...prefixMaps([[p.root, '/src/uade'], [p.bencode, '/src/bencodetools'], [p.gen, '/src/gen'], [GLUE, '/src/glue']])];
  const units = [];
  const add = (file, key, extra) => units.push({ file, key, flags: extra ? [...flags, ...extra] : flags });
  for (const f of UADE_CORE_C) add(path.join(src, f), 'uade/src/' + f);
  add(path.join(src, 'cpudefs.c'), 'uade/gen/cpudefs.c');
  add(path.join(src, 'cpustbl.c'), 'uade/gen/cpustbl.c');
  for (let n = 1; n <= 8; n++) add(path.join(src, 'cpuemu.c'), 'uade/gen/cpuemu.c#' + n, ['-DPART_' + n]);
  for (const f of UADE_LIB_C) add(path.join(src, 'frontends', 'common', f), 'uade/common/' + f);
  add(path.join(p.bencode, 'bencode.c'), 'bencodetools/bencode.c');
  for (const f of UADE_GLUE_C) add(path.join(GLUE, f), 'glue/' + f);
  return units;
}

function uadeSaltTexts(p) {
  return [
      readText(path.join(TOOLS, UADE_PATCH)),
      ...listFiles(UADE_GLUE_INC).map((r) => r + '\n' + readText(path.join(UADE_GLUE_INC, ...r.split('/')))),
      readText(path.join(p.gen, 'uade_extensions.h'))
  ];
}

// TKUADEP1: magic, u32 LE count, per entry (u16 LE name length, UTF-8 name, u32 LE offset, u32 LE length), data.
function uadePlayersBundle(p) {
  const take = (rel) => { const b = p.inputs.uade.get(rel); if (!b) throw new Error('UADE tree lacks ' + rel); return b; };
  const entries = [];
  for (const [rel, buf] of p.inputs.uade) if (rel.startsWith('players/')) entries.push([rel, buf]);
  entries.push(['score', take('amigasrc/score/score')], ['eagleplayer.conf', take('eagleplayer.conf')], ['uaerc', take('uaerc')]);
  entries.sort(byName);
  let headerLen = 12;
  for (const [name] of entries) {
      const n = Buffer.byteLength(name, 'utf8');
      if (n > UADE_NAME_MAX) throw new Error('bundle name too long: ' + name);
      headerLen += 2 + n + 8;
  }
  const total = headerLen + entries.reduce((s, e) => s + e[1].length, 0);
  if (total > UADE_PLAYERS_MAX) throw new Error(UADE_PLAYERS_FILE + ' would be ' + total + ' bytes, limit ' + UADE_PLAYERS_MAX);
  const out = Buffer.alloc(total);
  out.write('TKUADEP1', 0, 'latin1');
  out.writeUInt32LE(entries.length, 8);
  let h = 12, d = headerLen;
  for (const [name, buf] of entries) {
      const nb = Buffer.from(name, 'utf8');
      out.writeUInt16LE(nb.length, h); h += 2;
      nb.copy(out, h); h += nb.length;
      out.writeUInt32LE(d, h); out.writeUInt32LE(buf.length, h + 4); h += 8;
      buf.copy(out, d); d += buf.length;
  }
  return out;
}

// ---- uade: GPL corresponding source ------------------------------------------------------------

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

function unzipStore(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('sources.zip has no end record');
  const out = new Map();
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
      if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('sources.zip: bad central header');
      const nl = buf.readUInt16LE(p + 28), size = buf.readUInt32LE(p + 20), lo = buf.readUInt32LE(p + 42);
      const name = buf.toString('utf8', p + 46, p + 46 + nl);
      if (buf.readUInt16LE(p + 10) !== 0) throw new Error('sources.zip: ' + name + ' is not stored');
      const data = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
      out.set(safeRel(name), buf.subarray(data, data + size));
      p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

// The AuraGo files a rebuild of uade.wasm needs (repo-relative, LF in the zip).
function auragoSourceFiles() {
  return [...new Set([
      ...listFiles(path.join(TOOLS, 'patches')).map((r) => 'tools/tracker-wasm/patches/' + r),
      ...fs.readdirSync(GLUE).filter((n) => /\.(h|hpp)$/.test(n) || /^uade_[a-z_]+\.c$/.test(n)).map((n) => 'tools/tracker-wasm/glue/' + n),
      ...listFiles(UADE_GLUE_INC).map((r) => 'tools/tracker-wasm/glue/uade-include/' + r),
      'tools/tracker-wasm/exports-common.txt', 'tools/tracker-wasm/exports-uade.txt', 'tools/tracker-wasm/sources.json',
      'tools/tracker-wasm/emsdk-version.txt', 'scripts/build-tracker-vendor.mjs', 'ui/js/desktop/apps/synth-studio-tracker-abi.js'
  ])].sort();
}

function sourcesReadme() {
  const u = SOURCES.uade || {}, b = SOURCES.bencodetools || {};
  return [
      'Corresponding source of ui/js/vendor/tracker/uade.wasm (AuraGo Synth Studio Tracker).',
      '',
      'uade.wasm is UADE ' + UADE_VERSION + ' (' + (u.repo || 'local') + ', commit ' + (u.commit || 'local') + ') with bencodetools',
      '(' + (b.repo || 'local') + ', commit ' + (b.commit || 'local') + ') and the AuraGo glue, built as standalone WebAssembly.',
      'uade.wasm and the glue (aurago/tools/tracker-wasm/glue/uade_*.c, glue/uade-include/) are GPL-2.0-or-later.',
      'bencodetools is BSD-2-Clause. The UADE score is LGPL-2.1-or-later. The eagleplayer binaries ship in',
      'uade-players.bin exactly as the UADE source tree ships them; see uade/COPYING.',
      '',
      'Layout:',
      '  uade/          UADE sources as pinned, unpatched (players/ is in uade-players.bin)',
      '  bencodetools/  bencodetools sources',
      '  aurago/        build script, patches, glue, ABI header, export lists, sources.json, emsdk version',
      '',
      'Rebuild with Node 22 or newer and emsdk ' + EMSDK_VERSION + ' (EMSDK points to it), from this folder:',
      '  node aurago/scripts/build-tracker-vendor.mjs --engine uade --out out --uade-src uade --bencode-src bencodetools --no-players',
      'out/uade.wasm then equals the shipped uade.wasm byte for byte.',
      ''
  ].join('\n');
}

function sourcesZip(p) {
  const files = [];
  for (const [rel, buf] of p.inputs.uade) if (!rel.startsWith('players/')) files.push(['uade/' + rel, buf]);
  for (const [rel, buf] of p.inputs.bencode) files.push(['bencodetools/' + rel, buf]);
  for (const rel of auragoSourceFiles()) files.push(['aurago/' + rel, Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8')]);
  files.push(['README-SOURCES.txt', Buffer.from(sourcesReadme(), 'utf8')]);
  return zipStore(files.sort(byName));
}

function checkSourcesZip(outDir) {
  const zip = unzipStore(fs.readFileSync(path.join(outDir, SOURCES_ZIP)));
  for (const rel of auragoSourceFiles()) {
      const have = zip.get('aurago/' + rel);
      const want = Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8');
      if (!have || !have.equals(want)) throw new Error('Stale sources.zip: aurago/' + rel + ' differs from the working tree; run node scripts/build-tracker-vendor.mjs');
  }
}

async function verifySources() {
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
  const want = manifest.files && manifest.files['uade.wasm'];
  if (!want) throw new Error('manifest.json lists no uade.wasm; build the vendor first');
  const zip = unzipStore(fs.readFileSync(path.join(OUT, SOURCES_ZIP)));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-tracker-src-'));
  try {
      for (const [rel, buf] of zip) {
          const f = path.join(tmp, ...rel.split('/'));
          mkdirp(path.dirname(f));
          fs.writeFileSync(f, buf);
      }
      const res = spawnSync(process.execPath, [path.join(tmp, 'aurago', 'scripts', 'build-tracker-vendor.mjs'), '--engine', 'uade',
          '--out', path.join(tmp, 'out'), '--uade-src', path.join(tmp, 'uade'), '--bencode-src', path.join(tmp, 'bencodetools'), '--no-players'],
          { cwd: tmp, env: { ...process.env, AURAGO_TRACKER_CACHE: path.join(tmp, 'cache') }, stdio: 'inherit', windowsHide: true });
      if (res.status !== 0) throw new Error('rebuild from sources.zip failed with exit code ' + res.status);
      const got = fs.readFileSync(path.join(tmp, 'out', 'uade.wasm'));
      if (sha256(got) !== want.sha256) throw new Error('uade.wasm rebuilt from sources.zip differs: ' + sha256(got) + ' != ' + want.sha256);
      console.log('tracker sources check ok: uade.wasm rebuilt from sources.zip is byte-identical (' + got.length + ' bytes)');
  } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- licences and manifest ---------------------------------------------------------------------

function stbVorbisLicense(src) {
    const lines = readText(path.join(src, 'include', 'stb_vorbis', 'stb_vorbis.c')).split('\n');
    const start = lines.findIndex((l) => l.includes('This software is available under 2 licenses'));
    if (start < 0) throw new Error('stb_vorbis licence block not found');
    let end = start;
    while (end < lines.length && lines[end].trim() !== '*/') end++;
    return lines.slice(start, end).join('\n').trimEnd() + '\n';
}

function licenseFiles(openmptSrc, hvlSrc, uadePrep) {
    return {
        'licenses/libopenmpt-BSD-3-Clause.txt': readText(path.join(openmptSrc, 'LICENSE')),
        'licenses/miniz-MIT.txt': readText(path.join(openmptSrc, 'include', 'miniz', 'LICENSE')),
        'licenses/minimp3-CC0-1.0.txt': readText(path.join(openmptSrc, 'include', 'minimp3', 'LICENSE')),
        'licenses/stb_vorbis-MIT-or-Unlicense.txt': stbVorbisLicense(openmptSrc),
        'licenses/hivelytracker-BSD-3-Clause.txt': readText(path.join(hvlSrc, 'LICENSE')),
        'licenses/uade-GPL-2.0.txt': readText(path.join(uadePrep.root, 'COPYING.GPL')),
        'licenses/uade-LGPL-2.1.txt': readText(path.join(uadePrep.root, 'COPYING.LGPL')),
        'licenses/uade-COPYING.txt': readText(path.join(uadePrep.root, 'COPYING')),
        'licenses/bencodetools-BSD-2-Clause.txt': readText(path.join(uadePrep.bencode, 'LICENSE'))
    };
}

function licensesMd() {
    const o = SOURCES.libopenmpt, h = SOURCES.hivelytracker, u = SOURCES.uade, b = SOURCES.bencodetools;
    return [
        '# Synth Studio Tracker engines: licences',
        '',
        'Generated by `scripts/build-tracker-vendor.mjs`; do not edit by hand.',
        '',
        '| Artefact | Component | Version | Licence | Text |',
        '|---|---|---|---|---|',
        '| openmpt.wasm | libopenmpt (' + o.url + ') | ' + o.version + ' | BSD-3-Clause | licenses/libopenmpt-BSD-3-Clause.txt |',
        '| openmpt.wasm | miniz, bundled with libopenmpt ' + o.version + ' | bundled | MIT | licenses/miniz-MIT.txt |',
        '| openmpt.wasm | minimp3, bundled with libopenmpt ' + o.version + ' | bundled | CC0-1.0 | licenses/minimp3-CC0-1.0.txt |',
        '| openmpt.wasm | stb_vorbis, bundled with libopenmpt ' + o.version + ' | bundled | MIT OR Unlicense | licenses/stb_vorbis-MIT-or-Unlicense.txt |',
        '| hvl.wasm | HivelyTracker replayer hvl2wav/replay.c (' + h.repo + ') | commit ' + h.commit + ' | BSD-3-Clause | licenses/hivelytracker-BSD-3-Clause.txt |',
        '| openmpt.wasm, hvl.wasm | AuraGo tracker glue (tools/tracker-wasm/glue) | this repository | MIT | SPDX headers in the glue sources |',
        '| uade.wasm | UADE uadecore and libuade (' + u.repo + ') | ' + u.version + ', commit ' + u.commit + ' | GPL-2.0-or-later | licenses/uade-GPL-2.0.txt, licenses/uade-COPYING.txt |',
        '| uade.wasm | bencodetools (' + b.repo + ') | commit ' + b.commit + ' | BSD-2-Clause | licenses/bencodetools-BSD-2-Clause.txt |',
        '| uade.wasm | AuraGo UADE glue (tools/tracker-wasm/glue/uade_*.c, glue/uade-include) and patches | this repository | GPL-2.0-or-later | licenses/uade-GPL-2.0.txt |',
        '| uade-players.bin | UADE score (amigasrc/score) | ' + u.version + ' | LGPL-2.1-or-later | licenses/uade-LGPL-2.1.txt |',
        '| uade-players.bin | UADE eagleplayers (players/) | ' + u.version + ' | various, stated inside each player binary; shipped as the UADE tree ships them | licenses/uade-COPYING.txt |',
        '| sources.zip | Corresponding source of uade.wasm (UADE, bencodetools, glue, patches, build script) | this build | as its contents | README-SOURCES.txt inside |',
        '',
        'libopenmpt: Copyright (c) 2004-2026 OpenMPT Project Developers and Contributors, Copyright (c) 1997-2003 Olivier Lapicque.',
        'HivelyTracker: Copyright (c) 2006-2018 Pete Gordon. bencodetools: Copyright (C) 2009-2020 Heikki Orsila.',
        'UADE: see licenses/uade-COPYING.txt for its authors and terms. uade.wasm is GPL-2.0-or-later; the browser combination',
        'containing it follows GPL terms, and sources.zip holds its corresponding source. The full licence texts are in `licenses/`.',
        ''
    ].join('\n');
}

function writeArtefacts(outDir, built) {
    const texts = { ...licenseFiles(built.openmpt.src, built.hvl.src, built.uade.uade), 'LICENSES.md': licensesMd() };
    for (const [name, text] of Object.entries(texts)) {
        const f = path.join(outDir, ...name.split('/'));
        mkdirp(path.dirname(f));
        fs.writeFileSync(f, lf(text));
    }
    fs.writeFileSync(path.join(outDir, SOURCES_ZIP), sourcesZip(built.uade.uade));
    const manifest = {
        schema: 1,
        abi: Abi.ABI_VERSION,
        toolchain: { emsdk: EMSDK_VERSION, exceptions: built.openmpt.eh.mode },
        sources: SOURCES,
        engines: {},
        files: {}
    };
    for (const engine of Object.keys(ENGINES)) manifest.engines[engine] = built[engine].info;
    const names = [...Object.values(ENGINES).map((e) => e.file), UADE_PLAYERS_FILE, SOURCES_ZIP, ...Object.keys(texts)].sort();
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
    if (!fs.existsSync(mf)) throw new Error('missing ' + mf + '; run node scripts/build-tracker-vendor.mjs');
    const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
    if (manifest.abi !== Abi.ABI_VERSION) throw new Error('manifest ABI ' + manifest.abi + ' != ' + Abi.ABI_VERSION);
    if (manifest.toolchain.emsdk !== EMSDK_VERSION) throw new Error('manifest emsdk ' + manifest.toolchain.emsdk + ' != pinned ' + EMSDK_VERSION);
    if (JSON.stringify(manifest.sources) !== JSON.stringify(SOURCES)) throw new Error('manifest sources differ from tools/tracker-wasm/sources.json; rebuild');
    for (const [name, rec] of Object.entries(manifest.files)) {
        const f = path.join(outDir, ...name.split('/'));
        if (!fs.existsSync(f)) throw new Error('Missing tracker asset: ' + name);
        const b = fs.readFileSync(f);
        if (b.length !== rec.bytes || sha256(b) !== rec.sha256) throw new Error('Stale tracker asset: ' + name);
    }
    const listed = new Set(Object.keys(manifest.files));
    for (const dir of ['', 'licenses']) {
        const abs = path.join(outDir, dir);
        if (!fs.existsSync(abs)) continue;
        for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
            if (!ent.isFile() || (dir === '' && ent.name === 'manifest.json')) continue;
            const rel = dir ? dir + '/' + ent.name : ent.name;
            if (!listed.has(rel)) throw new Error('Unlisted tracker asset: ' + rel);
        }
    }
    for (const [engine, rec] of Object.entries(manifest.engines)) {
        if (!ENGINES[engine]) throw new Error('manifest names unknown engine ' + engine);
        const info = checkWasm(engine, fs.readFileSync(path.join(outDir, rec.file)));
        if (JSON.stringify(info) !== JSON.stringify(rec)) throw new Error('manifest entry for ' + engine + ' does not match ' + rec.file);
    }
    if (manifest.files[SOURCES_ZIP]) checkSourcesZip(outDir);
    console.log('tracker vendor check ok: ' + listed.size + ' files, engines ' + Object.keys(manifest.engines).join(', '));
}

async function rebuildCheck() {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-tracker-'));
    try {
        const manifest = await buildAll(path.join(tmp, 'out'), path.join(tmp, 'obj'));
        for (const name of [...Object.keys(manifest.files), 'manifest.json']) {
            const fresh = fs.readFileSync(path.join(tmp, 'out', ...name.split('/')));
            const committed = path.join(OUT, ...name.split('/'));
            if (!fs.existsSync(committed) || !fresh.equals(fs.readFileSync(committed))) throw new Error('Rebuild differs: ' + name);
        }
        console.log('tracker rebuild check ok: ' + Object.keys(manifest.files).length + ' files byte-identical');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  ARGS = opt;
  const outDir = opt.out || OUT;
  if (opt.mode === 'check') return check(outDir);
  if (opt.mode === 'toolchain') {
      const tc = toolchain();
      const eh = await exceptionFlags();
      console.log('emsdk ' + tc.version + ' ok; exceptions: ' + eh.mode + ' (' + eh.flags.join(' ') + ')');
      return;
  }
  if (opt.mode === 'pin') return opt.referenceUade || opt.referenceBencode ? pinUade(opt.referenceUade, opt.referenceBencode) : pin(opt.referenceHvl);
  if (opt.mode === 'prepare') {
      const a = await prepareOpenmpt();
      const b = await prepareHvl();
      const c = await prepareUade();
      console.log('sources ready:\n  ' + a + '\n  ' + b + '\n  ' + c.root);
      return;
  }
  if (opt.mode === 'rebuild-check') return rebuildCheck();
  if (opt.mode === 'verify-sources') return verifySources();
  if (opt.engine) { await buildEngine(opt.engine, outDir, path.join(CACHE, 'obj')); return; }
  const manifest = await buildAll(outDir, path.join(CACHE, 'obj'));
  console.log('tracker vendor written: ' + Object.keys(manifest.files).length + ' files to ' + (fwd(path.relative(ROOT, outDir)) || '.'));
}
main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
