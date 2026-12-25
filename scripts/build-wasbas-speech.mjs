// Builds the WasBas speech engine (tools/wasbas-speech: Phonon text to speech as raw-ABI WebAssembly).
//   node scripts/build-wasbas-speech.mjs          build the plain and the relaxed module, write them and
//                                                 wasbas-speech-LICENSES.txt into ui/js/vendor/wasbas/, print the pins
//   node scripts/build-wasbas-speech.mjs --check  rebuild and compare with the committed files byte for byte
//   node scripts/build-wasbas-speech.mjs --stt    build the parked speech-to-text module into tools/wasbas-speech/out/
// Needs Rust 1.99.1 with the wasm32-unknown-unknown target and the binaryen devDependency (npm ci). cargo fetches the
// crates locked in Cargo.lock once; the build runs offline against a vendored copy with remapped paths, so it gives
// the same bytes in any checkout. The printed pins go into the SPEECH block of scripts/build-wasbas-vendor.mjs and
// into internal/wasbas/speech/catalog.go.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const crate = path.join(root, 'tools', 'wasbas-speech');
const manifestPath = path.join(crate, 'Cargo.toml');
const vendorOut = path.join(root, 'ui', 'js', 'vendor', 'wasbas');
const sttOut = path.join(crate, 'out');
const check = process.argv.includes('--check');
const stt = process.argv.includes('--stt');
if (check && stt) throw new Error('--check and --stt cannot be combined');

const UPSTREAM = 'https://github.com/gradium-ai/xn-ptts';
const TAG = 'v0.10.2';
const TOOLCHAIN = '1.99.1';
const TARGET = 'wasm32-unknown-unknown';
const WASM_OPT = path.join(root, 'node_modules', 'binaryen', 'bin', 'wasm-opt');
const OPT_FLAGS = ['-O3', '--enable-simd', '--enable-bulk-memory', '--enable-nontrapping-float-to-int', '--enable-sign-ext', '--enable-mutable-globals'];
const MAX_WASM_BYTES = 6 * 1024 * 1024;
const ALLOWED = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', 'Unicode-3.0']);
const IMPORTS = JSON.stringify([{ module: 'env', name: 'host_read', kind: 'function' }]);
const TTS_EXPORTS = ['memory', 'wb_abi_version', 'wb_alloc', 'wb_free', 'wb_last_error', 'tts_load', 'tts_add_voice', 'tts_free_voice', 'tts_start', 'tts_next_chunk', 'tts_steps', 'tts_pcm_len', 'tts_levels', 'tts_levels_len', 'tts_step_latents', 'tts_latent_len', 'tts_decode_begin', 'tts_decode', 'tts_resample16', 'tts_stop', 'tts_sample_rate', 'tts_frame_len'];
const STT_EXPORTS = ['stt_load', 'stt_sample_rate', 'stt_delay_s', 'stt_session', 'stt_push', 'stt_flush', 'stt_result_ptr', 'stt_result_len', 'stt_inactivity_ptr', 'stt_inactivity_len'];
const VARIANTS = stt
  ? [{ key: 'stt', file: 'wasbas-speech-stt.wasm', features: '+simd128', cargo: ['--features', 'stt'], opt: [] }]
  : [
      { key: 'plain', file: 'wasbas-speech.wasm', features: '+simd128', cargo: [], opt: [] },
      { key: 'relaxed', file: 'wasbas-speech-relaxed.wasm', features: '+simd128,+relaxed-simd', cargo: [], opt: ['--enable-relaxed-simd'] },
    ];
const NOTICES = stt ? 'wasbas-speech-stt-LICENSES.txt' : 'wasbas-speech-LICENSES.txt';
const FENCE = '`'.repeat(3);
const LICENCE_FILE = /^(licen[cs]e|copying|notice|copyright|unlicense)([-._].*)?$/i;

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const lf = (text) => text.replaceAll('\r\n', '\n');
const fwd = (p) => p.replaceAll('\x5c', '/');
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', opts.quiet ? 'pipe' : 'inherit'], ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status}) ${r.error || ''}\n${r.stderr || ''}`);
  return r.stdout;
}

// licenceAllowed evaluates an SPDX expression (AND, OR, WITH, parentheses, and the old "/" for OR) on the allowlist.
function licenceAllowed(expr) {
  const toks = expr.replaceAll('/', ' OR ').replaceAll('(', ' ( ').replaceAll(')', ' ) ').trim().split(/\s+/);
  let i = 0;
  function atom() {
    const t = toks[i++];
    if (t === '(') {
      const v = any();
      i++;
      return v;
    }
    if (toks[i] === 'WITH') i += 2; // an exception only adds permissions
    return ALLOWED.has(t);
  }
  function all() {
    let v = atom();
    while (toks[i] === 'AND') {
      i++;
      const w = atom();
      v = v && w;
    }
    return v;
  }
  function any() {
    let v = all();
    while (toks[i] === 'OR') {
      i++;
      const w = all();
      v = v || w;
    }
    return v;
  }
  const ok = any();
  return ok && i === toks.length;
}

// shippedPackages walks the normal dependencies of the crate for the target and feature set; proc-macro crates run in
// the compiler and are not part of the module, so the walk does not enter them.
function shippedPackages(meta) {
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set();
  const todo = [meta.resolve.root];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of nodes.get(id).deps) {
      if (!d.dep_kinds.some((k) => k.kind === null)) continue;
      const pkg = byId.get(d.pkg);
      if (pkg.targets.some((t) => t.kind.includes('proc-macro'))) continue;
      todo.push(d.pkg);
    }
  }
  seen.delete(meta.resolve.root);
  return [...seen].map((id) => byId.get(id)).sort((a, b) => cmp(a.name, b.name) || cmp(a.version, b.version));
}

// licenceTexts returns the licence files of a package; a package without one gets the repository's SPDX texts.
async function licenceTexts(pkg) {
  const dir = path.dirname(pkg.manifest_path);
  const names = new Set((await fs.readdir(dir, { withFileTypes: true })).filter((e) => e.isFile() && LICENCE_FILE.test(e.name)).map((e) => e.name));
  if (pkg.license_file) names.add(fwd(pkg.license_file));
  const texts = [];
  for (const name of [...names].sort(cmp)) texts.push({ name, text: lf(await fs.readFile(path.join(dir, name), 'utf8')) });
  if (!texts.length && pkg.license) {
    for (const id of pkg.license.split(/[\s()/]+/).filter((t) => t && !['AND', 'OR', 'WITH'].includes(t))) {
      const text = await fs.readFile(path.join(root, 'licences', 'texts', `${id}.txt`), 'utf8').catch(() => null);
      if (text) texts.push({ name: `licences/texts/${id}.txt (the package ships no licence file)`, text: lf(text) });
    }
  }
  if (!texts.length) throw new Error(`${pkg.name} ${pkg.version} ships no licence file and no SPDX text exists for ${pkg.license}`);
  return texts;
}

async function notices(cfgPath, cargoArgs) {
  const meta = JSON.parse(run('cargo', [`+${TOOLCHAIN}`, 'metadata', '--format-version', '1', '--locked', '--offline', '--config', cfgPath, '--filter-platform', TARGET, '--manifest-path', manifestPath, ...cargoArgs], { quiet: true }));
  const pkgs = shippedPackages(meta);
  const bad = pkgs.filter((p) => !p.license || !licenceAllowed(p.license)).map((p) => `${p.name} ${p.version} (${p.license || 'no licence field'})`);
  if (bad.length) throw new Error('crate licences outside the allowlist: ' + bad.join(', '));
  const files = VARIANTS.map((v) => '`' + v.file + '`').join(' and ');
  const lines = [
    '# WasBas speech engine: licences',
    '',
    `${files} ${VARIANTS.length > 1 ? 'are' : 'is'} AuraGo's crate \`tools/wasbas-speech\` (MIT OR Apache-2.0, derived from`,
    `the ptts-wasm binding of ${UPSTREAM}), compiled to WebAssembly with Rust ${TOOLCHAIN} together with the`,
    `${pkgs.length} crates below (${UPSTREAM} tag ${TAG} and its dependencies). Generated by`,
    '`scripts/build-wasbas-speech.mjs`.',
    '',
    '## Phonon model and voices',
    '',
    'The modules contain no model weights. They run the separate Phonon speech package: the unchanged q8 weights of',
    '`gradium/phonon-40m-multilingual` (CC BY-NC 4.0, noncommercial use only; commercial use needs permission from',
    'Gradium) and the voices of `gradium/phonon-voices` (Apache-2.0). Provenance and attribution:',
    '`documentation/phonon.md` in the AuraGo repository. Both licence texts follow at the end of this file.',
    '',
    '## Crates',
    '',
  ];
  const seen = new Map();
  for (const p of pkgs) {
    lines.push(`### ${p.name} ${p.version} (${p.license})`, '');
    for (const { name, text } of await licenceTexts(p)) {
      const key = sha256(text);
      if (seen.has(key)) {
        lines.push(`${name}: same text as ${seen.get(key)}.`, '');
        continue;
      }
      seen.set(key, `${p.name} ${p.version} ${name}`);
      lines.push(`${name}:`, '', FENCE + 'text', text.trimEnd(), FENCE, '');
    }
  }
  for (const [title, file] of [['Creative Commons Attribution-NonCommercial 4.0 International (model weights)', 'CC-BY-NC-4.0.txt'], ['Apache License 2.0 (voices)', 'Apache-2.0.txt']]) {
    lines.push(`## ${title}`, '', FENCE + 'text', lf(await fs.readFile(path.join(root, 'licences', 'texts', file), 'utf8')).trimEnd(), FENCE, '');
  }
  return lines.join('\n');
}

async function checkModule(name, wasm, required) {
  if (wasm.length > MAX_WASM_BYTES) throw new Error(`${name} has ${wasm.length} bytes, more than ${MAX_WASM_BYTES}`);
  const mod = await WebAssembly.compile(wasm);
  const imports = JSON.stringify(WebAssembly.Module.imports(mod));
  if (imports !== IMPORTS) throw new Error(`${name} must import only env.host_read: ${imports}`);
  const exported = new Set(WebAssembly.Module.exports(mod).map((e) => e.name));
  const missing = required.filter((n) => !exported.has(n));
  if (missing.length) throw new Error(`${name} lacks exports: ${missing.join(', ')}`);
}

const installed = run('rustup', ['target', 'list', '--installed', '--toolchain', TOOLCHAIN], { quiet: true });
if (!installed.split(/\r?\n/).includes(TARGET)) throw new Error(`Rust ${TOOLCHAIN} lacks the ${TARGET} target; this script does not download it`);
if (!existsSync(WASM_OPT)) throw new Error('binaryen is missing: run npm ci');

const cargoHome = process.env.CARGO_HOME || path.join(os.homedir(), '.cargo');
// rustc applies the last matching --remap-path-prefix, so a folder nested in another comes after it.
const rustflags = (features, targetDir, vendorDir) => [
  `-Ctarget-feature=${features}`,
  '--cfg',
  'getrandom_backend="custom"',
  `--remap-path-prefix=${cargoHome}=/cargo`,
  `--remap-path-prefix=${crate}=/aurago-wasbas-speech`,
  `--remap-path-prefix=${targetDir}=/target`,
  `--remap-path-prefix=${vendorDir}=/vendor`,
];
const vendorConfig = (dir) => `[source.crates-io]
replace-with = "vendored-sources"

[source."git+${UPSTREAM}?tag=${TAG}"]
git = "${UPSTREAM}"
tag = "${TAG}"
replace-with = "vendored-sources"

[source.vendored-sources]
directory = "${dir}"
`;

const outputs = new Map();
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wasbas-speech-'));
try {
  const vendorDir = path.join(tmp, 'vendor');
  run('cargo', [`+${TOOLCHAIN}`, 'vendor', '--versioned-dirs', '--locked', '--manifest-path', manifestPath, vendorDir], { quiet: true });
  const cfgPath = path.join(tmp, 'vendor-config.toml');
  await fs.writeFile(cfgPath, vendorConfig(fwd(vendorDir)));
  for (const v of VARIANTS) {
    const targetDir = path.join(crate, 'target', v.key);
    run('cargo', [`+${TOOLCHAIN}`, 'build', '--release', '--locked', '--offline', '--config', cfgPath, '--target', TARGET, '--manifest-path', manifestPath, ...v.cargo], {
      env: { ...process.env, RUSTFLAGS: '', CARGO_TARGET_DIR: targetDir, CARGO_ENCODED_RUSTFLAGS: rustflags(v.features, targetDir, vendorDir).join(String.fromCharCode(31)) },
    });
    const raw = path.join(targetDir, TARGET, 'release', 'aurago_wasbas_speech.wasm');
    const opt = path.join(tmp, v.file);
    run(process.execPath, [WASM_OPT, raw, ...OPT_FLAGS, ...v.opt, '-o', opt]);
    const wasm = await fs.readFile(opt);
    await checkModule(v.file, wasm, stt ? [...TTS_EXPORTS, ...STT_EXPORTS] : TTS_EXPORTS);
    outputs.set(v.file, wasm);
  }
  outputs.set(NOTICES, Buffer.from(await notices(cfgPath, stt ? ['--features', 'stt'] : [])));
} finally {
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 3 });
}

const outDir = stt ? sttOut : vendorOut;
if (check) {
  const stale = [];
  for (const [name, data] of outputs) {
    const current = await fs.readFile(path.join(outDir, name)).catch(() => null);
    if (!current || !current.equals(data)) stale.push(name);
  }
  if (stale.length) {
    console.error(`wasbas speech: differs from the committed files: ${stale.join(', ')}`);
    process.exit(1);
  }
  console.log(`wasbas speech: ${[...outputs.keys()].join(', ')} reproduced byte for byte`);
} else {
  await fs.mkdir(outDir, { recursive: true });
  for (const [name, data] of outputs) await fs.writeFile(path.join(outDir, name), data);
  console.log(`wasbas speech: ${[...outputs].map(([n, d]) => `${n} ${d.length}`).join(', ')} written to ${fwd(path.relative(root, outDir))}`);
  if (!stt) {
    console.log('SPEECH files for scripts/build-wasbas-vendor.mjs:');
    for (const [name, data] of outputs) console.log(`    '${name}': { bytes: ${data.length}, sha256: '${sha256(data)}' },`);
    console.log('EngineInfo.Files for internal/wasbas/speech/catalog.go:');
    for (const [name, data] of outputs) console.log(`\t\t"${name}": {Size: ${data.length}, SHA256: "${sha256(data)}"},`);
  }
}
