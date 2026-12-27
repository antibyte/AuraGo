// WasBas vendor bundles. Rebuilds 3D and tracker scripts, and checks the source-pinned Bfxr DSP.
// - three-core.iife.js (global WasBasThree): every export of three plus Sky, OutputShader, UnrealBloomPass and
//   FullScreenQuad;
// - three-loaders.iife.js (global WasBasThreeLoaders): GLTFLoader, MeshoptDecoder, OBJLoader, MTLLoader and STLLoader,
//   with "three" resolved to globalThis.WasBasThree, so a page holds one copy of three;
// - rapier2d.iife.js (global WasBasRapier2D) embeds the independent 2D WASM engine.
// - rapier.iife.js (global WasBasRapier): @dimforge/rapier3d-compat. Its init() decodes the wasm the package embeds
//   as base64 and instantiates it from those bytes. The fetch and new URL fallbacks of the wasm-bindgen glue run only
//   when init gets no bytes, which never happens, so esbuild needs no define and the runner CSP nothing new;
// - wllama.iife.js, wllama.wasm and gguf-download.iife.js: the browser GGUF runtime and verified download worker;
// - cactus.js and cactus.wasm: the pinned Cactus 4.2.2 WebAssembly engine, copied byte for byte and checked here;
// - wasbas-speech.wasm, wasbas-speech-relaxed.wasm and wasbas-speech-LICENSES.txt: the speech engine, built by
//   scripts/build-wasbas-speech.mjs (needs Rust) and checked here against the SPEECH pins;
// plus manifest.json (pins; bytes and SHA-256 per file) and LICENSES.txt. No bundle reads document.currentScript, so
// scripts/wasbas/node-host.mjs loads them with vm. Any installed version other than the pins is refused.
// Run: npm run build:wasbas-vendor (writes), npm run check:wasbas-vendor (--check: rebuilds in memory and compares
// all outputs byte for byte and exits with status 1 on any difference). Both print one line.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGPUCommands, gpuHooks } from './wasbas/gguf-webgpu.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'ui', 'js', 'vendor', 'wasbas');
const CHECK = process.argv.includes('--check');
const PINS = { three: '0.188.0', rapier: '0.21.0', rapier2d: '0.21.0', esbuild: '0.28.2', wllama: '4.1.0', hashes: '2.5.1' };
// Cactus engine files are vendored as they are; size and SHA-256 come from the pinned download record.
const CACTUS = {
  version: '4.2.2',
  revision: 'd5ad8824d2f5305114f9b2eceb1e7c682b4edfc1',
  files: {
    'cactus.js': { bytes: 62319, sha256: '5c86183d227d5a4a82f7cc80079fff3d85543841c7086a357953218a4a7f0912' },
    'cactus.wasm': { bytes: 1409412, sha256: '97e7cd983709da956bd9a9baf53ca452d4c82c78a128ca04ec5676310e554b39' },
  },
};
// WasBas speech engine (tools/wasbas-speech), built by scripts/build-wasbas-speech.mjs, which needs Rust. Size and
// SHA-256 are the pins that script prints; internal/wasbas/speech/catalog.go repeats them (speech/mirror_test.go).
const SPEECH = {
  abi: 1,
  ptts: 'v0.10.2',
  files: {
    'wasbas-speech.wasm': { bytes: 3998643, sha256: 'f0e4f9e625a3f72b9c3999fec40b5f24c363476492a5813ec9c098f7e4abeaf3' },
    'wasbas-speech-relaxed.wasm': { bytes: 4019373, sha256: 'a84f7d71666524dccc27d99b9f5851536565a0edd301d1b1bd58ef282c05c1a9' },
    'wasbas-speech-LICENSES.txt': { bytes: 296537, sha256: '864beedf33a2e63e539ac738443c9177c40f713f938bc4c1957d935c3c975d21' },
  },
};
const PACKAGES = { three: 'three', rapier: '@dimforge/rapier3d-compat', rapier2d: '@dimforge/rapier2d-compat', esbuild: 'esbuild', wllama: '@wllama/wllama', hashes: '@noble/hashes' };
// A bundle over its cap means that an unexpected dependency came in.
const CAPS = { 'three-core.iife.js': 1.25 * 1024 * 1024, 'three-loaders.iife.js': 512 * 1024, 'rapier.iife.js': 6 * 1024 * 1024 };
CAPS['rapier2d.iife.js'] = 4 * 1024 * 1024;
CAPS['gguf-download.iife.js'] = 16 * 1024;
CAPS['wllama.iife.js'] = 150 * 1024;
const FENCE = '`'.repeat(3);
const CORE_ENTRY = [
  "export * from 'three';",
  "export { Sky } from 'three/addons/objects/Sky.js';",
  "export { OutputShader } from 'three/addons/shaders/OutputShader.js';",
  "export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';",
  "export { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';",
].join('\n');
const LOADERS_ENTRY = [
  "export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';",
  "export { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';",
  "export { OBJLoader } from 'three/addons/loaders/OBJLoader.js';",
  "export { MTLLoader } from 'three/addons/loaders/MTLLoader.js';",
  "export { STLLoader } from 'three/addons/loaders/STLLoader.js';",
].join('\n');
const RAPIER_ENTRY = "export * from '@dimforge/rapier3d-compat';";
const MIT_TERMS = [
  'Permission is hereby granted, free of charge, to any person obtaining a copy',
  'of this software and associated documentation files (the "Software"), to deal',
  'in the Software without restriction, including without limitation the rights',
  'to use, copy, modify, merge, publish, distribute, sublicense, and/or sell',
  'copies of the Software, and to permit persons to whom the Software is',
  'furnished to do so, subject to the following conditions:',
  '',
  'The above copyright notice and this permission notice shall be included in all',
  'copies or substantial portions of the Software.',
  '',
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR',
  'IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,',
  'FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE',
  'AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER',
  'LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,',
  'OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE',
  'SOFTWARE.',
].join('\n');

function fail(message) {
  console.error('wasbas vendor: ' + message);
  process.exit(1);
}

async function installedVersion(name) {
  try {
    return JSON.parse(await readFile(path.join(ROOT, 'node_modules', name, 'package.json'), 'utf8')).version;
  } catch {
    return 'nothing';
  }
}

// packageText reads a text file of an installed package with LF line ends and no surrounding blank lines.
async function packageText(file) {
  return (await readFile(path.join(ROOT, 'node_modules', file), 'utf8')).replaceAll('\r\n', '\n').trim();
}

for (const key of Object.keys(PINS)) {
  const found = await installedVersion(PACKAGES[key]);
  if (found !== PINS[key]) fail(`needs ${PACKAGES[key]} ${PINS[key]}, found ${found}; run npm ci`);
}
const { build, transform } = await import('esbuild');
const three = await import('three');

// sharedThree resolves the bare specifier "three" of the loader addons to the global of three-core.iife.js
// (pattern: the sharedThree plugin of scripts/build-browser-vendor.js).
const sharedThree = {
  name: 'wasbas-shared-three',
  setup(builder) {
    builder.onResolve({ filter: /^three$/ }, () => ({ path: 'three', namespace: 'wasbas-shared-three' }));
    builder.onLoad({ filter: /.*/, namespace: 'wasbas-shared-three' }, () => ({
      contents: Object.keys(three).map((name) => `export const ${name}=globalThis.WasBasThree.${name};`).join('\n'),
      loader: 'js',
    }));
  },
};

async function bundle(file, globalName, contents, plugins) {
  const result = await build({
    stdin: { contents, resolveDir: ROOT, sourcefile: file.replace('.iife.js', '.entry.js'), loader: 'js' },
    absWorkingDir: ROOT,
    bundle: true,
    format: 'iife',
    globalName,
    platform: 'browser',
    target: 'es2022',
    minify: true,
    legalComments: 'inline',
    write: false,
    metafile: true,
    logLevel: 'silent',
    plugins,
  });
  for (const warning of result.warnings) console.error(`wasbas vendor: ${file}: esbuild warning: ${warning.text}`);
  const data = Buffer.from(result.outputFiles[0].contents);
  if (data.length > CAPS[file]) fail(`${file} has ${data.length} bytes, over its cap of ${CAPS[file]}`);
  if (data.includes('document.currentScript')) fail(`${file} reads document.currentScript`);
  return { data, inputs: Object.keys(result.metafile.inputs).map((input) => input.replaceAll('\\', '/')) };
}

const core = await bundle('three-core.iife.js', 'WasBasThree', CORE_ENTRY, []);
const loaders = await bundle('three-loaders.iife.js', 'WasBasThreeLoaders', LOADERS_ENTRY, [sharedThree]);
const rapier2d = await bundle('rapier2d.iife.js', 'WasBasRapier2D', "export * from '@dimforge/rapier2d-compat';", []);
if (!rapier2d.data.includes('AGFzbQ')) fail('rapier2d.iife.js does not embed its wasm');
const rapier = await bundle('rapier.iife.js', 'WasBasRapier', RAPIER_ENTRY, []);

// wllama builds its worker from JavaScript in a custom WASM section. Verify the exact
// command paths we rely on before adapting that source in the WebGPU worker only.
const wasm = await readFile(path.join(ROOT, 'node_modules/@wllama/wllama/esm/wasm/wllama.wasm'));
const [section] = WebAssembly.Module.customSections(new WebAssembly.Module(wasm), 'wllama_js');
if (!section || createHash('sha256').update(Buffer.from(section)).digest('hex') !==
    '4e1c282770e7dc988b13980f3255065652cc513595b19f4dac1f4043e603bbd2') fail('review wllama WebGPU command paths');
const glue = new TextDecoder().decode(section);
for (const [site] of gpuHooks) {
  if (glue.split(site).length !== 2) fail(`expected one wllama worker call to ${site}`);
}
const { code: gpuSetup } = await transform(`const wbGPU = (${createGPUCommands})();`, { target: 'es2022', minify: true });

// Chrome rejects module workers created from a file: page's opaque blob origin.
// The file player uses a single-thread worker without imports. Keep modules on HTTP(S) and free both URLs.
const workerSetup = {
  name: 'wasbas-wllama-worker',
  setup(builder) {
    builder.onLoad({ filter: /[\\/]@wllama[\\/]wllama[\\/]esm[\\/]index\.js$/ }, async ({ path }) => {
      const code = await readFile(path, 'utf8');
      const marker = 'return new Worker(workerURL, { type: "module" });';
      // The pinned LFM3 jumps between tensors. A 32 MiB read-ahead fetched 2.06 GB for a 1.10 GB
      // file on WebGPU. An 8 MiB window reads 1.49 GB and keeps large sequential reads batched.
      const readChunk = 'const READ_CHUNK = 32 * 1024 * 1024;';
      const init = 'let mainModuleCode = moduleCode.replace("var Module", "var ___Module");';
      if ([marker, readChunk, init].some(site => code.split(site).length !== 2)) fail('review wllama worker setup before updating');
      const bounded = code.replace(readChunk, 'const READ_CHUNK = 8 * 1024 * 1024;').replace(init, () => `${init}
        if (!this.resources.noWebGPU) {
          for (const [site, hook] of ${JSON.stringify(gpuHooks)}) mainModuleCode = mainModuleCode.replace(site, hook);
          mainModuleCode = ${JSON.stringify(gpuSetup)} + mainModuleCode;
        }`);
      return { contents: bounded.replace(marker, `try {
        return new Worker(workerURL, { type: location.protocol === "file:" ? "classic" : "module" });
      } finally { URL.revokeObjectURL(workerURL); }`) };
    });
  }
};
const wllama = await bundle('wllama.iife.js', undefined, "import { Wllama } from '@wllama/wllama'; globalThis.WasBasWllama = Wllama;", [workerSetup]);
const gguf = await bundle('gguf-download.iife.js', undefined, "import './ui/js/wasbas/gguf-download.js';", []);
if (loaders.inputs.some((input) => input.includes('node_modules/three/build/'))) fail('three-loaders.iife.js holds a second copy of three');
if (!rapier.data.includes('AGFzbQ')) fail('rapier.iife.js does not embed its wasm');

const meshopt = (await packageText('three/examples/jsm/libs/meshopt_decoder.module.js')).split('\n');
const meshoptCopyright = meshopt[1].replace(/^\/\/\s*/, '');
if (!meshopt[0].includes('MIT License') || !meshoptCopyright.startsWith('Copyright')) fail('meshopt_decoder.module.js has no MIT notice in its first two lines');
// The sandbox cannot fetch a Wasm binary. Pack the existing Tracker ABI and
// engine together as one on-demand classic script, including offline exports.
const localText = async file => (await readFile(path.join(ROOT, file), 'utf8')).replaceAll('\r\n', '\n').trim();
const tracker = 'ui/js/vendor/tracker/';
const trackerABI = await localText('ui/js/desktop/apps/synth-studio-tracker-abi.js');
const engine = await readFile(path.join(ROOT, tracker, 'openmpt.wasm'));
const openmpt = Buffer.from(trackerABI + '\nglobalThis.WasBasOpenMPT = "' + engine.toString('base64') + '";\n');
const trackerNotices = await Promise.all(['libopenmpt-BSD-3-Clause', 'miniz-MIT', 'minimp3-CC0-1.0', 'stb_vorbis-MIT-or-Unlicense']
  .map(name => localText(tracker + 'licenses/' + name + '.txt')));
const bfxr = await localText('ui/js/vendor/wasbas/bfxr.iife.js');
const cactusFiles = new Map();
for (const [name, pin] of Object.entries(CACTUS.files)) {
  const data = await readFile(path.join(OUT_DIR, name)).catch(() => null);
  if (!data) fail(`${name} is missing in ${OUT_DIR}`);
  if (data.length !== pin.bytes) fail(`${name} has ${data.length} bytes, pinned ${pin.bytes}`);
  const sum = createHash('sha256').update(data).digest('hex');
  if (sum !== pin.sha256) fail(`${name} has SHA-256 ${sum}, pinned ${pin.sha256}`);
  cactusFiles.set(name, data);
}
const speechFiles = new Map();
for (const [name, pin] of Object.entries(SPEECH.files)) {
  const data = await readFile(path.join(OUT_DIR, name)).catch(() => null);
  if (!data) fail(`${name} is missing in ${OUT_DIR}; run npm run build:wasbas-speech`);
  if (data.length !== pin.bytes) fail(`${name} has ${data.length} bytes, pinned ${pin.bytes}`);
  const sum = createHash('sha256').update(data).digest('hex');
  if (sum !== pin.sha256) fail(`${name} has SHA-256 ${sum}, pinned ${pin.sha256}`);
  speechFiles.set(name, data);
}
const cactusLicense = await localText('ui/js/vendor/wasbas/cactus-LICENSE.txt');
const licenses = [
  '# WasBas vendor licenses',
  '',
  'Built offline by `scripts/build-wasbas-vendor.mjs` from pinned packages and repository sources.',
  '',
  '## wllama and llama.cpp (wllama.iife.js and wllama.wasm)',
  await packageText('@wllama/wllama/LICENCE'),
  '',
  'llama.cpp (MIT) Copyright (c) 2023-2026 The ggml authors',
  MIT_TERMS,
  '',
  '## @noble/hashes (gguf-download.iife.js)',
  await packageText('@noble/hashes/LICENSE'),
  '',
  '## Bfxr 1.0.4 (MIT with Apache-2.0 SfxrSynth portions)',
  '',
  bfxr.slice(0, bfxr.indexOf('(function')).trim(),
  'SfxrSynth Copyright 2010 Thomas Vian. Apache-2.0 text below.',
  '',
  '## libopenmpt and bundled codecs in openmpt.iife.js',
  ...trackerNotices,
  '',
  'AuraGo tracker glue and JavaScript ABI (MIT)',
  await localText('LICENSE'),
  '',
  `## three ${PINS.three} (MIT)`,
  '',
  'In `three-core.iife.js`, and as the addons GLTFLoader, OBJLoader, MTLLoader and STLLoader in `three-loaders.iife.js`.',
  '',
  FENCE + 'text',
  await packageText('three/LICENSE'),
  FENCE,
  '',
  '## meshoptimizer decoder (MIT)',
  '',
  'In `three-loaders.iife.js`, from `three/examples/jsm/libs/meshopt_decoder.module.js`.',
  '',
  FENCE + 'text',
  'MIT License',
  '',
  meshoptCopyright,
  '',
  MIT_TERMS,
  FENCE,
  '',
  `## @dimforge/rapier2d-compat ${PINS.rapier2d} (Apache-2.0)`,
  '',
  'In `rapier2d.iife.js`, with its WebAssembly module embedded as base64.',
  '',
  FENCE + 'text',
  await packageText('@dimforge/rapier2d-compat/LICENSE'),
  FENCE,
  '',
  `## @dimforge/rapier3d-compat ${PINS.rapier} (Apache-2.0)`,
  '',
  'In `rapier.iife.js`, with its WebAssembly module embedded as base64.',
  '',
  FENCE + 'text',
  await packageText('@dimforge/rapier3d-compat/LICENSE'),
  FENCE,
  '',
  `## Cactus ${CACTUS.version} engine (Apache-2.0)`,
  '',
  `In \`cactus.js\` and \`cactus.wasm\`, from Cactus-Compute/cactus revision ${CACTUS.revision}. Licence text copied as \`cactus-LICENSE.txt\`.`,
  '',
  FENCE + 'text',
  cactusLicense,
  FENCE,
  '',
  `## WasBas speech engine (ptts ${SPEECH.ptts}, MIT OR Apache-2.0)`,
  '',
  'In `wasbas-speech.wasm` and `wasbas-speech-relaxed.wasm`, built from `tools/wasbas-speech` by `scripts/build-wasbas-speech.mjs`. The licence of every crate compiled into them, the Phonon model credit and the CC BY-NC 4.0 and Apache-2.0 texts are in `wasbas-speech-LICENSES.txt`.',
  '',
].join('\n');

const outputs = new Map([
  ['wllama.wasm', wasm],
  ['wllama.iife.js', wllama.data],
  ['gguf-download.iife.js', gguf.data],
  ['openmpt.iife.js', openmpt],
  ['three-core.iife.js', core.data],
  ['three-loaders.iife.js', loaders.data],
  ['rapier.iife.js', rapier.data],
  ['rapier2d.iife.js', rapier2d.data],
  ['LICENSES.txt', Buffer.from(licenses)],
  ...cactusFiles,
  ...speechFiles,
]);
const files = { 'bfxr.iife.js': { bytes: Buffer.byteLength(bfxr + '\n'), sha256: createHash('sha256').update(bfxr + '\n').digest('hex') } };
for (const name of [...outputs.keys()].sort()) {
  const data = outputs.get(name);
  files[name] = { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}
outputs.set('manifest.json', Buffer.from(JSON.stringify({ ...PINS, cactus: CACTUS.version, speech: SPEECH.ptts, files }, null, 2) + '\n'));

if (CHECK) {
  const stale = [];
  for (const [name, data] of outputs) {
    const current = await readFile(path.join(OUT_DIR, name)).catch(() => null);
    if (!current || !current.equals(data)) stale.push(name);
  }
  if (stale.length > 0) fail(`stale: ${stale.join(', ')}; run npm run build:wasbas-vendor`);
  console.log(`wasbas vendor: ${outputs.size} files current (three ${PINS.three}, rapier ${PINS.rapier}, esbuild ${PINS.esbuild})`);
} else {
  await mkdir(OUT_DIR, { recursive: true });
  for (const [name, data] of outputs) await writeFile(path.join(OUT_DIR, name), data);
  console.log(`wasbas vendor: built ${[...outputs].map(([name, data]) => `${name} ${data.length}`).join(', ')}`);
}
