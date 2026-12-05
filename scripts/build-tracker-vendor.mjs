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
    hvl: { id: 2, file: 'hvl.wasm', exports: ['exports-common.txt'], maxBytes: 256 * 1024, initialMemory: 16777216, exceptions: false }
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
    const o = { mode: 'build', engine: null, referenceHvl: null };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--check') o.mode = 'check';
        else if (a === '--rebuild-check') o.mode = 'rebuild-check';
        else if (a === '--prepare') o.mode = 'prepare';
        else if (a === '--toolchain') o.mode = 'toolchain';
        else if (a === '--pin') o.mode = 'pin';
        else if (a === '--engine') o.engine = argv[++i];
        else if (a === '--reference-hvl') o.referenceHvl = argv[++i];
        else throw new Error('unknown argument: ' + a);
    }
    if (o.engine && !ENGINES[o.engine]) throw new Error('unknown engine: ' + o.engine);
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
            else reject(new Error('emcc exited ' + code + ' (cwd ' + cwd + '): ' + args.join(' ') + '\n' + log.slice(-6000)));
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

function salt(srcDir, ehMode) {
    const h = createHash('sha256');
    h.update(readText(SOURCES_FILE));
    h.update(EMSDK_VERSION);
    h.update(fwd(srcDir));
    h.update(ehMode);
    h.update(readText(path.join(TOOLS, SOURCES.libopenmpt.patches)));
    for (const f of fs.readdirSync(GLUE).filter((n) => n.endsWith('.h') || n.endsWith('.hpp')).sort()) h.update(f + '\n' + readText(path.join(GLUE, f)));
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
    const src = engine === 'openmpt' ? await prepareOpenmpt() : await prepareHvl();
    const units = engine === 'openmpt' ? openmptUnits(src, eh) : hvlUnits(src);
    console.log('building ' + engine + ' (' + units.length + ' units)');
    const objs = await compileAll(units, path.join(objRoot, engine), salt(src, eh.mode));
    const outFile = path.join(outDir, e.file);
    await linkEngine(engine, objs, outFile, eh);
    const bytes = fs.readFileSync(outFile);
    const info = checkWasm(engine, bytes);
    console.log('  ' + e.file + ': ' + bytes.length + ' bytes, imports: ' + info.imports.join(' '));
    return { src, info, eh };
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

function licenseFiles(openmptSrc, hvlSrc) {
    return {
        'licenses/libopenmpt-BSD-3-Clause.txt': readText(path.join(openmptSrc, 'LICENSE')),
        'licenses/miniz-MIT.txt': readText(path.join(openmptSrc, 'include', 'miniz', 'LICENSE')),
        'licenses/minimp3-CC0-1.0.txt': readText(path.join(openmptSrc, 'include', 'minimp3', 'LICENSE')),
        'licenses/stb_vorbis-MIT-or-Unlicense.txt': stbVorbisLicense(openmptSrc),
        'licenses/hivelytracker-BSD-3-Clause.txt': readText(path.join(hvlSrc, 'LICENSE'))
    };
}

function licensesMd() {
    const o = SOURCES.libopenmpt, h = SOURCES.hivelytracker;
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
        '',
        'libopenmpt: Copyright (c) 2004-2026 OpenMPT Project Developers and Contributors, Copyright (c) 1997-2003 Olivier Lapicque.',
        'HivelyTracker: Copyright (c) 2006-2018 Pete Gordon. The full licence texts are in `licenses/`.',
        ''
    ].join('\n');
}

function writeArtefacts(outDir, built) {
    const texts = { ...licenseFiles(built.openmpt.src, built.hvl.src), 'LICENSES.md': licensesMd() };
    for (const [name, text] of Object.entries(texts)) {
        const f = path.join(outDir, ...name.split('/'));
        mkdirp(path.dirname(f));
        fs.writeFileSync(f, lf(text));
    }
    const manifest = {
        schema: 1,
        abi: Abi.ABI_VERSION,
        toolchain: { emsdk: EMSDK_VERSION, exceptions: built.openmpt.eh.mode },
        sources: SOURCES,
        engines: {},
        files: {}
    };
    for (const engine of Object.keys(ENGINES)) manifest.engines[engine] = built[engine].info;
    const names = [...Object.values(ENGINES).map((e) => e.file), ...Object.keys(texts)].sort();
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
    if (opt.mode === 'check') return check(OUT);
    if (opt.mode === 'toolchain') {
        const tc = toolchain();
        const eh = await exceptionFlags();
        console.log('emsdk ' + tc.version + ' ok; exceptions: ' + eh.mode + ' (' + eh.flags.join(' ') + ')');
        return;
    }
    if (opt.mode === 'pin') return pin(opt.referenceHvl);
    if (opt.mode === 'prepare') {
        const a = await prepareOpenmpt();
        const b = await prepareHvl();
        console.log('sources ready:\n  ' + a + '\n  ' + b);
        return;
    }
    if (opt.mode === 'rebuild-check') return rebuildCheck();
    if (opt.engine) { await buildEngine(opt.engine, OUT, path.join(CACHE, 'obj')); return; }
    const manifest = await buildAll(OUT, path.join(CACHE, 'obj'));
    console.log('tracker vendor written: ' + Object.keys(manifest.files).length + ' files to ui/js/vendor/tracker');
}

main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
