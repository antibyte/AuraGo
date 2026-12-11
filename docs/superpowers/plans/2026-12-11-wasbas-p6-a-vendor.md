# WasBas P6 — Part A: Vendor and on-demand loading

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Part A ships the P6 loading base (Part 0 §4, P6-4, P6-5, exit criteria 1 and 4):
- the pinned vendor bundles of three and Rapier, with a byte-exact `--check`;
- the import-section reader and the load table in `core.js`;
- the runner and the Node host load the 3D files only for modules that import `wb_g3d` or `wb_phys`.

Console and 2D programs load exactly what they load today.

**Architecture:**
- **Vendor (A1).** `scripts/build-wasbas-vendor.mjs` follows `build-aura-drift-vendor.mjs`: the version pins, the in-memory build and `--check`. It builds three IIFEs from `stdin` entries with `esbuild.build`.
  - The loader bundle maps `three` to `globalThis.WasBasThree` through a sharedThree plugin (pattern `build-browser-vendor.js:22-28`).
  - Rapier: `dist/rapier.mjs` exports `FC as init`, and `FC` calls `EI({module_or_path: oC.toByteArray("AGFzbQ…")})`. That is base64-js decoding the embedded wasm in JS, then `WebAssembly.instantiate(bytes, imports)`. The `new URL("rapier_wasm3d_bg.wasm","<deleted>")` and `fetch` branches of `EI` run only when `module_or_path` is undefined, a string, a `Request` or a `URL`. The compat init never passes any of those.
  - Neither `rapier.mjs` nor the bundled three files contain `import.meta`, `document.`, `require(` or `new Function`. So the script needs no `define` and no `supported` setting, and the runner CSP (`script-src … 'wasm-unsafe-eval'`) covers both wasm instantiations: Rapier and the meshopt decoder.
  - `scripts/test-wasbas.mjs` spawns the check as its first stage, so `npm run test:wasbas` runs it. The `test:wasbas` line of `package.json` does not change.
- **Core (A2).** `R.importModules`, `R.ON_DEMAND`, `R.scriptsFor`, `R.loadedScripts` and `R.initVendor` are added. The host gets the `wb_g3d` and `wb_phys` tables and the fields `assetKinds`, `assetBytes` and `g3dModel`. `host.perform()` passes the performer's return value through. `res_i32` carries the error detail. In Node, `LoadSound` gets a silent handle when the asset exists.
- **Runner (A3).** `start` registers the run with `host: null` and reads the import section. It loads the needed scripts in state `loading`, then creates the host. `boot` gives `env.loadScripts`, which appends `<script>` elements only for the fixed `R.ON_DEMAND` names from the two directories the CSP allows. The asset reply consults `host.assetKinds` first. The runner page, its CSP and `TestWasBasRunnerPageIsFrozen` do not change.
- **Node (A4).** `runModule` compiles first, loads the scripts with `vm.runInThisContext`, awaits `R.initVendor()`, then creates the host. It gets the options `assets` and `g3dModel`. The new `scripts/wasbas/test-g3d-unit.mjs` joins `BUDGET_FILES` and the harness.

**Tech Stack:** Node ≥ 22 (ES modules under `scripts/`, classic scripts under `ui/js/wasbas/runtime/`), esbuild 0.28.2, three 0.186.1, @dimforge/rapier3d-compat 0.21.0, Git Bash.

**Batches:** A1 and A2 run in batch 1 ★. A3 and A4 run in batch 2 ★, before B1.

**Files:**
- Create `scripts/build-wasbas-vendor.mjs`: the vendor build and `--check` (A1).
- Generated (A1): `ui/js/vendor/wasbas/three-core.iife.js`, `three-loaders.iife.js`, `rapier.iife.js`, `manifest.json` and `LICENSES.md`.
- Modify `package.json`: the `build:wasbas-vendor` and `check:wasbas-vendor` scripts (A1).
- Modify `scripts/test-wasbas.mjs`: the vendor check stage (A1); `test-g3d-unit.mjs` in `BUDGET_FILES` and in `main` (A4).
- Modify `ui/js/wasbas/runtime/core.js`: the loading API, the host fields, perform results and the `res_i32` detail (A2).
- Modify `ui/js/wasbas/runtime/audio.js`: the headless `LoadSound` with assets (A2).
- Create `scripts/wasbas/test-g3d-unit.mjs`: the P6 unit checks (A2; A3 and A4 add checks).
- Modify `ui/js/wasbas/runtime/runner.js`: on-demand loading and `assetKinds` (A3).
- Modify `scripts/wasbas/node-host.mjs`: on-demand loading, the `assets` and `g3dModel` options, `loadVendorNode` (A4).

---

## Contract for later parts

**C-A1 Vendor globals** (A1, `ui/js/vendor/wasbas/`):
- `globalThis.WasBasThree`: every three 0.186.1 export, plus `Sky`, `OutputShader`, `UnrealBloomPass` and `FullScreenQuad`.
- `globalThis.WasBasThreeLoaders`: `GLTFLoader`, `MeshoptDecoder`, `OBJLoader`, `MTLLoader` and `STLLoader`. Their `three` is `WasBasThree`, so three-core loads first.
- `globalThis.WasBasRapier`: every named export of rapier3d-compat 0.21.0. It is usable after `await R.initVendor()`.
- Commands: rebuild with `npm run build:wasbas-vendor`, check with `npm run check:wasbas-vendor`.

**C-A2 `core.js`** (A2). The table is deep-frozen:
```js
R.ON_DEMAND = {
  wb_g3d: { requires: [],
    vendor: [{ file: 'three-core.iife.js', realOnly: false }, { file: 'three-loaders.iife.js', realOnly: true }],
    runtime: [{ file: 'gfx3d-scene.js', realOnly: false }, { file: 'gfx3d.js', realOnly: false },
      { file: 'gfx3d-render.js', realOnly: true }, { file: 'gfx3d-assets.js', realOnly: true }, { file: 'gfx3d-fx.js', realOnly: true }] },
  wb_phys: { requires: ['wb_g3d'],
    vendor: [{ file: 'rapier.iife.js', realOnly: true }],
    runtime: [{ file: 'physics.js', realOnly: false }] },
};
```

The API:
- `R.importModules(bytes)`: `bytes` is an ArrayBuffer or a typed array. It returns the sorted distinct import module names, `null` for unparseable bytes or a non-function import, and `[]` without an import section.
- `R.scriptsFor(modules, real)` → `[{dir: 'vendor' | 'runtime', file}]`.
  - It adds required modules.
  - All vendor files come before all runtime files, each group in table order.
  - The list has no duplicates. It drops `realOnly` files unless `real`, and drops every `dir/file` in `R.loadedScripts`.
  - Names that are not own keys of the table need nothing.
- `R.loadedScripts`: a `Set` of `'vendor/<file>'` and `'runtime/<file>'`. The loaders add to it; nothing else does.
- `R.initVendor()` → `Promise<void>`. It awaits `WasBasRapier.init()` once per page or process when `WasBasRapier` exists, and retries after a failure.

Host fields set by `createHost`:
- `host.imports.wb_g3d = {}` and `host.imports.wb_phys = {}`;
- `host.assetKinds = {}`: B1 sets `.mesh` and `.texture` to `{decode(bytes, env) → Promise, add(decoded, stmt) → handle}`;
- `host.assetBytes`: the `assets` option when it is a function (`path → Uint8Array | null`), else `null`;
- `host.g3dModel`: `options.g3dModel === true`.

Performers, results and edit anchors:
- `host.perform()` returns what the performer returns, and `host.performers.asset` returns what the asset performer returns.
- A performer that returns a Promise (the Node real-mode `mesh` and `texture` performers, C3) sets `host.result.i32` or `host.result.error = {number, stmt, detail}` and then resolves. It never rejects.
- `wb.res_i32` throws `new WasBasRuntimeError(error.number, error.stmt, error.detail)`.
- **Edit anchors for B:**
  - A2 inserts its block directly above the `createHost` doc comment.
  - It puts its five exports between `R.createHost = createHost;` and `R.modules.core = installCore;`.
  - It does not touch the header comment, `RUNTIME_MESSAGES`, `logValue`, `record` or `defineImport`.
- `audio.js`: only the `host.assetPerformers.sound` block changes. Its final text is in A2 Step 5. B2 and D2 base their Old texts on it.

**C-A3 `runner.js`** (A3):
- **`start(msg)`.**
  1. `drop(run)`.
  2. Build `r` with `host: null`, then reset the canvas, QB and audio.
  3. Set `run = r` and `lastRunId`, post `wb:started` and focus.
  4. `need = R.scriptsFor(R.importModules(msg.wasm) || [], true)`. When `need` is not empty: `setState(r, 'loading')`, `await loadScripts(need)`, `await R.initVendor()`; return if `run !== r || r.ended`; on failure `finish(r, {status: 'trap', detail: 'load: ' + message})`; then `setState(r, 'running')`.
  5. `R.createHost(…)`, then `r.host = host`, `requestFrame()`, instantiate and `wb_main`, as before.
- **`env.loadScripts(list)`** resolves when every listed script has run. It rejects with an `Error` whose message is the file that failed. The boot loader refuses anything not in `R.ON_DEMAND` and shares a load that is still in flight.
- **Asset replies.**
  - A type with an own entry in `host.assetKinds` is decoded by `kind.decode(bytes, env)`, where `env` is the runner env with `gfxDevice` and `audioDevice`. Its handle comes from `kind.add(decoded, request.stmt)`.
  - A `WasBasRuntimeError` thrown or rejected there keeps its `number` and `detail`. Anything else is 53.
- **`r.host === null` during loading.**
  - `finish` returns early after cancelling and posting `wb:exit`.
  - `drop` calls `requestStop` only `if (r.host)`.
  - **C2** adds its run-end dispose in `finish` after that early return, and in `drop` inside an `if (r.host)`.

**C-A4 `node-host.mjs`** (A4):
- `runModule(input, opts)` keeps every earlier option and result field.
- New options:
  - `assets`: an object of path → `Uint8Array`. It becomes `host.assetBytes`, using own keys only.
  - `g3dModel`: default true. `g3dModel: false` is the real mode: it loads the real-only files, `three-loaders.iife.js` and `rapier.iife.js`.
- It compiles first. It loads `R.scriptsFor(WebAssembly.Module.imports names, !g3dModel)` with `vm.runInThisContext`, sets `globalThis.self ??= globalThis` first, then awaits `R.initVendor()`.
- A load failure stops the run as `trap` with detail `load: <file>: <reason>`.
- The suspend loop awaits a thenable from `host.perform()`.
- Exports `VENDOR_DIR` and `loadVendorNode(files)`. `files` are vendor file names, for example `['three-core.iife.js']`.

**C-A5 `scripts/wasbas/test-g3d-unit.mjs`:**
- **Helpers:**
  - `R`;
  - `check(name, fn)`, where `fn` may be async;
  - `wasmImporting(pairs)`, a valid module with one function import per `[module, field]`;
  - `scriptKey(s)`, which gives `'dir/file'`;
  - `sessionEnv(overrides)`, a runner env that records `posted`, never fires waits, ticks or frames, and whose fake `instantiate` returns `wb_main` → 0;
  - `runMessage(runId, bytes)`;
  - `withCreateHost(calls, fn)`.
- **Imports after A4:** `assert`, `readFileSync`, `path`, `vm` and `{ loadRuntime, loadVendorNode, RUNTIME_DIR }` from `./node-host.mjs`. A later part that needs more imports edits the line `import { loadRuntime, loadVendorNode, RUNTIME_DIR } from './node-host.mjs';`.
- **Adding checks:** later parts insert their checks directly above the unique line `// Later tasks add their checks above this line (P6 Part A contract).`
- After A4 the file prints `g3d unit: 6 checks OK`. It is in `BUDGET_FILES`, and `test-wasbas.mjs` spawns it right after the runner unit tests.

---

## Part 0 change requests

**CR-A1: `createHost` creates `host.assetKinds = {}`.**
- Change: §4.2 "New `createHost` options" gains: "`createHost` also sets `host.assetKinds = {}` next to `assetPerformers`."
- Evidence: §4.3 reads `host.assetKinds[request.type]` in the runner, and §7.3 has `gfx3d.js` register `mesh` and `texture`. But no section creates the object. `core.js:396-397` creates `performers` and `assetPerformers` in the same way.
- Reason: B1 assigns into an existing object, and the runner needs no guard for a missing table.

**CR-A2: `host.perform()` and `host.performers.asset` return the performer's result.**
- Change: §4.2 gains: "`host.perform()` returns what `host.performers[kind]` returns, and `host.performers.asset` returns what the asset performer returns. A performer that returns a Promise sets `host.result.i32` or `host.result.error` (`{number, stmt, detail}`) and resolves; it never rejects."
- Evidence: today `core.js:406` and `:477` drop the result. §4.4 says "The loop awaits a thenable that `host.perform()` returns", and §7.3 says the Node real-mode performer returns a Promise.
- Reason: without this the Node loop never sees the thenable. A rejection would end the run before a catchable program's `Try` sees the error.

**CR-A3: runner details for a run without a host.**
- Change: §4.3 gains:
  1. `requestFrame()` moves after `R.createHost`.
  2. After a successful load the state returns to `running`.
  3. Besides `drop` and `finish`, these accept `r.host === null`: `flushStdout` (called by `setState`), the `wb:stop` branch of `handle`, `keydown` and `liveInput`.
  4. `env.loadScripts` rejects with `Error(<file>)`. The boot loader refuses entries outside `R.ON_DEMAND` and shares in-flight loads.
  5. Node's load failure detail is `load: <file>: <reason>`.
- Evidence:
  - `runner.js:191`: `flushStdout` reads `r.host.console`, and `setState` calls it.
  - `runner.js:258-272`: the `requestFrame` callback reads `r.host` through `qbFlush` and `renderNow`.
  - `runner.js:571`, `:592` and `:623` read `r.host.requestStop`, `r.host.input` and `r.host.input`.
- Reason: without these, a key press, a Stop or the `loading` status during a load would throw. A second run that asks for a script still in flight would otherwise run it twice.

---

### Task A1: Vendor build script, bundles, manifest, licences and the check stage

**Files:**
- Create: `scripts/build-wasbas-vendor.mjs`.
- Generate: `ui/js/vendor/wasbas/{three-core.iife.js,three-loaders.iife.js,rapier.iife.js,manifest.json,LICENSES.md}`.
- Modify: `package.json`, `scripts/test-wasbas.mjs`.

**Minimal tests** (§13 A1): `node scripts/build-wasbas-vendor.mjs --check` exits 0 after the Generate step. The Generate step builds twice and compares the SHA-256 of both builds. It also loads the three bundles once in Node; this one-off check is not committed.

**Fix what you break:** nothing breaks. `test-wasbas.mjs` gains a stage that passes once the files exist.

- [ ] **Step 1: Precondition: the paths are clean**

```bash
git status --short -- package.json scripts/test-wasbas.mjs scripts/build-wasbas-vendor.mjs ui/js/vendor/wasbas
```
Expected: no output. If another session has changes there, stop and report: `commit-paths.sh` would commit them.

- [ ] **Step 2: Create the build script**

File: `scripts/build-wasbas-vendor.mjs`
```js
// WasBas vendor bundles (P6 Part 0 §4.1, P6-4). Builds three classic-script IIFEs into ui/js/vendor/wasbas/:
// - three-core.iife.js (global WasBasThree): every export of three plus Sky, OutputShader, UnrealBloomPass and
//   FullScreenQuad;
// - three-loaders.iife.js (global WasBasThreeLoaders): GLTFLoader, MeshoptDecoder, OBJLoader, MTLLoader and STLLoader,
//   with "three" resolved to globalThis.WasBasThree, so a page holds one copy of three;
// - rapier.iife.js (global WasBasRapier): @dimforge/rapier3d-compat. Its init() decodes the wasm the package embeds
//   as base64 and instantiates it from those bytes. The fetch and new URL fallbacks of the wasm-bindgen glue run only
//   when init gets no bytes, which never happens, so esbuild needs no define and the runner CSP nothing new;
// plus manifest.json (pins; bytes and SHA-256 per file) and LICENSES.md. No bundle reads document.currentScript, so
// scripts/wasbas/node-host.mjs loads them with vm. Any installed version other than the pins is refused.
// Run: npm run build:wasbas-vendor (writes), npm run check:wasbas-vendor (--check: rebuilds in memory and compares
// all five files byte for byte; exit 1 on any difference). Both print one line.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'ui', 'js', 'vendor', 'wasbas');
const CHECK = process.argv.includes('--check');
const PINS = { three: '0.186.1', rapier: '0.21.0', esbuild: '0.28.2' };
const PACKAGES = { three: 'three', rapier: '@dimforge/rapier3d-compat', esbuild: 'esbuild' };
// A bundle over its cap means that an unexpected dependency came in.
const CAPS = { 'three-core.iife.js': 1.25 * 1024 * 1024, 'three-loaders.iife.js': 512 * 1024, 'rapier.iife.js': 6 * 1024 * 1024 };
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
const { build } = await import('esbuild');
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
const rapier = await bundle('rapier.iife.js', 'WasBasRapier', RAPIER_ENTRY, []);
if (loaders.inputs.some((input) => input.includes('node_modules/three/build/'))) fail('three-loaders.iife.js holds a second copy of three');
if (!rapier.data.includes('AGFzbQ')) fail('rapier.iife.js does not embed its wasm');

const meshopt = (await packageText('three/examples/jsm/libs/meshopt_decoder.module.js')).split('\n');
const meshoptCopyright = meshopt[1].replace(/^\/\/\s*/, '');
if (!meshopt[0].includes('MIT License') || !meshoptCopyright.startsWith('Copyright')) fail('meshopt_decoder.module.js has no MIT notice in its first two lines');
const licenses = [
  '# WasBas vendor licenses',
  '',
  'Built by `scripts/build-wasbas-vendor.mjs` (`npm run build:wasbas-vendor`) from the pinned npm packages; nothing is downloaded.',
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
  `## @dimforge/rapier3d-compat ${PINS.rapier} (Apache-2.0)`,
  '',
  'In `rapier.iife.js`, with its WebAssembly module embedded as base64.',
  '',
  FENCE + 'text',
  await packageText('@dimforge/rapier3d-compat/LICENSE'),
  FENCE,
  '',
].join('\n');

const outputs = new Map([
  ['three-core.iife.js', core.data],
  ['three-loaders.iife.js', loaders.data],
  ['rapier.iife.js', rapier.data],
  ['LICENSES.md', Buffer.from(licenses)],
]);
const files = {};
for (const name of [...outputs.keys()].sort()) {
  const data = outputs.get(name);
  files[name] = { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
}
outputs.set('manifest.json', Buffer.from(JSON.stringify({ ...PINS, files }, null, 2) + '\n'));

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
```

- [ ] **Step 3: Run the check and see it fail**

```bash
node scripts/build-wasbas-vendor.mjs --check; echo "exit $?"
```
Expected: `wasbas vendor: stale: three-core.iife.js, three-loaders.iife.js, rapier.iife.js, LICENSES.md, manifest.json; run npm run build:wasbas-vendor`, then `exit 1`. No esbuild warning line appears.

- [ ] **Step 4: Generate the vendor bundles (twice, deterministic)**

```bash
node scripts/build-wasbas-vendor.mjs
first=$(sha256sum ui/js/vendor/wasbas/*)
node scripts/build-wasbas-vendor.mjs
second=$(sha256sum ui/js/vendor/wasbas/*)
[ "$first" = "$second" ] && echo deterministic || echo NOT-DETERMINISTIC
echo "$second"
git status --porcelain --untracked-files=all -- ui/js/vendor
```
Expected:
- Each build prints one line `wasbas vendor: built three-core.iife.js <n>, three-loaders.iife.js <n>, rapier.iife.js <n>, LICENSES.md <n>, manifest.json <n>`. The sizes are about 0.75 MiB, 0.15 MiB and 4.3 MiB, all within the caps the script enforces.
- `deterministic`, then five hash lines.
- git status lists exactly the five `?? ui/js/vendor/wasbas/…` files and nothing else under `ui/js/vendor`.

Then check once that the bundles load in Node and that Rapier initializes from the embedded bytes. The command makes `fetch` throw:
```bash
node --input-type=module -e "import vm from 'node:vm'; import { readFileSync } from 'node:fs'; globalThis.fetch = () => { throw new Error('fetch called'); }; for (const f of ['three-core.iife.js', 'three-loaders.iife.js', 'rapier.iife.js']) vm.runInThisContext(readFileSync('ui/js/vendor/wasbas/' + f, 'utf8')); await WasBasRapier.init(); const world = new WasBasRapier.World({ x: 0, y: -9.81, z: 0 }); world.step(); console.log(typeof WasBasThree.Object3D, typeof WasBasThreeLoaders.GLTFLoader, typeof world.step);"
```
Expected: `function function function`, with exit 0.

Review checklist (report each item):
- [ ] sizes are within the caps (`CAPS`);
- [ ] both builds have the same SHA-256;
- [ ] the build printed no esbuild warning;
- [ ] `manifest.json` reads `{"three": "0.186.1", "rapier": "0.21.0", "esbuild": "0.28.2", "files": {…}}` with four file entries;
- [ ] `LICENSES.md` has the three sections (three MIT, meshoptimizer MIT, Rapier Apache-2.0);
- [ ] no foreign path changed.

- [ ] **Step 5: Run the check and see it pass**

```bash
node scripts/build-wasbas-vendor.mjs --check; echo "exit $?"
```
Expected: `wasbas vendor: 5 files current (three 0.186.1, rapier 0.21.0, esbuild 0.28.2)`, then `exit 0`.

- [ ] **Step 6: Impact check for `main` in `scripts/test-wasbas.mjs`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "main" --direction upstream --repo .
```
Expected: `main` is an ambiguous name. Judge only the entry in `scripts/test-wasbas.mjs`. Its only caller is the file's last line.
- On HIGH or CRITICAL for that entry: stop and report.
- On UNKNOWN or ambiguous: confirm and go on.
```bash
git grep -n "main()" -- scripts/test-wasbas.mjs
```
Expected: two lines, `async function main() {` and `await main();`.

- [ ] **Step 7: Add the npm scripts and the check stage**

Edit: `package.json`
Old:
```json
    "test:wasbas": "node scripts/test-wasbas.mjs",
```
New:
```json
    "test:wasbas": "node scripts/test-wasbas.mjs",
    "build:wasbas-vendor": "node scripts/build-wasbas-vendor.mjs",
    "check:wasbas-vendor": "node scripts/build-wasbas-vendor.mjs --check",
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
    console.error('wasbas: this Node lacks WasmGC (need Node >= 22)');
    process.exit(1);
  }
```
New:
```js
    console.error('wasbas: this Node lacks WasmGC (need Node >= 22)');
    process.exit(1);
  }
  // P6 (P6 Part 0 §4.1): the vendor bundles must equal a rebuild from the pinned packages, byte for byte.
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-wasbas-vendor.mjs'), '--check'], { cwd: ROOT, stdio: 'inherit' }).status !== 0) {
    console.error('wasbas: vendor check failed; run npm run build:wasbas-vendor');
    process.exit(1);
  }
```

- [ ] **Step 8: Run the npm check and the syntax check**

```bash
npm run check:wasbas-vendor && node --check scripts/test-wasbas.mjs && echo ok
```
Expected: the `wasbas vendor: 5 files current …` line, then `ok`. The full `npm run test:wasbas` runs at the end of batch 1 (§13).

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): pinned three and Rapier vendor bundles with a byte-exact check" -- scripts/build-wasbas-vendor.mjs package.json scripts/test-wasbas.mjs ui/js/vendor/wasbas/three-core.iife.js ui/js/vendor/wasbas/three-loaders.iife.js ui/js/vendor/wasbas/rapier.iife.js ui/js/vendor/wasbas/manifest.json ui/js/vendor/wasbas/LICENSES.md
```
Expected:
- detect-changes lists only this task's files. PARTIAL is expected because other sessions leave dirty files; note it in the report.
- The helper prints the new commit with eight files.

### Task A2: Core loading API, host options, `res_i32` detail, Node sound performer

**Files:**
- Modify: `ui/js/wasbas/runtime/core.js`, `ui/js/wasbas/runtime/audio.js`.
- Test: create `scripts/wasbas/test-g3d-unit.mjs`.

**Minimal tests** (§13 A2):
1. `importModules` of a hand-built module with imports from `wb` and `wb_g3d` gives `["wb", "wb_g3d"]`, and garbage gives `null`.
2. `scriptsFor(["wb_phys"], true)` keeps the order and has no duplicates. `scriptsFor(["wb_g3d"], false)` has no real-only files.

The existing runtime, runner and JS-sync tests must stay green.

**Fix what you break:** nothing breaks.
- No test pins the host's keys or the import object's keys.
- `host.perform()` results were unused.
- `res_i32` with an empty detail gives the same error as before.

- [ ] **Step 1: Precondition, then write the failing test**

```bash
git status --short -- ui/js/wasbas/runtime/core.js ui/js/wasbas/runtime/audio.js scripts/wasbas/test-g3d-unit.mjs
```
Expected: no output. Otherwise stop and report.

File: `scripts/wasbas/test-g3d-unit.mjs`
```js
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
```

- [ ] **Step 2: Run the test and see it fail**

```bash
node scripts/wasbas/test-g3d-unit.mjs; echo "exit $?"
```
Expected: two `FAIL` lines, with `R.importModules is not a function` and `R.scriptsFor is not a function`, then `g3d unit: 2 of 2 checks failed` and `exit 1`.

- [ ] **Step 3: Impact check for `createHost`, `installCore` and `installAudio`**

```bash
for s in createHost installCore installAudio; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: UNKNOWN or LOW for each. They live in classic-script closures, and `createHost` is a §14 hot spot.
- On HIGH or CRITICAL for the WasBas symbol: stop and report.
- On UNKNOWN: confirm and go on.
```bash
git grep -n -E "createHost|installCore|installAudio" -- ui/js/wasbas scripts/wasbas scripts/test-wasbas.mjs
```
Expected:
- the definitions and `R.createHost = createHost`, `R.modules.core = installCore` and `R.modules.audio = installAudio`;
- `R.createHost(` in `runner.js` `start` and in `node-host.mjs` `runModule`;
- uses in `test-runtime-unit.mjs`.

Nothing else.

- [ ] **Step 4: Edit `core.js`**

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  // createHost returns the host state with its import object host.imports (module "wb" is host.wb). Options:
  // stdin (array of lines), keys (InKey queue), fuel (refill amount), sliceSuspends (function returning true
  // when wb.slice must suspend instead of refilling fuel at once); P3: maxFrames (0 = no limit), keyEvents
  // (headless key script), recordCommands (command log on), gfxDevice, audioDevice and gamepads (browser only).
  // Every R.modules installer is called as installer(host, options).
```
New:
```js
  // P6 on-demand loading (P6 Part 0 §4.2, P6-5). The runner (runner.js start) and the Node host (node-host.mjs
  // runModule) read a module's import section, ask scriptsFor which runtime files and vendor bundles it needs and
  // load them before createHost, so the installers of those files exist when createHost calls R.modules.
  const WASM_HEAD = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
  const SCRIPT_DIRS = ['vendor', 'runtime'];

  function deepFreeze(value) {
    if (value !== null && typeof value === 'object') {
      for (const key of Object.keys(value)) deepFreeze(value[key]);
      Object.freeze(value);
    }
    return value;
  }

  // ON_DEMAND is the load table in load order: per import module the modules it needs first (requires), its vendor
  // bundles (ui/js/vendor/wasbas/) and its runtime files (ui/js/wasbas/runtime/). A realOnly file serves only the
  // real runtime (the browser, and Node with g3dModel false). These fixed names are the only scripts the runner adds
  // to its page.
  const ON_DEMAND = deepFreeze({
    wb_g3d: {
      requires: [],
      vendor: [
        { file: 'three-core.iife.js', realOnly: false },
        { file: 'three-loaders.iife.js', realOnly: true },
      ],
      runtime: [
        { file: 'gfx3d-scene.js', realOnly: false },
        { file: 'gfx3d.js', realOnly: false },
        { file: 'gfx3d-render.js', realOnly: true },
        { file: 'gfx3d-assets.js', realOnly: true },
        { file: 'gfx3d-fx.js', realOnly: true },
      ],
    },
    wb_phys: {
      requires: ['wb_g3d'],
      vendor: [{ file: 'rapier.iife.js', realOnly: true }],
      runtime: [{ file: 'physics.js', realOnly: false }],
    },
  });

  // importModules reads the import section of a wasm module (an ArrayBuffer or a typed array, a Node Buffer too) and
  // returns its import module names, sorted and distinct, or [] without an import section. Bytes it cannot parse and
  // any import that is not a function give null: WasBas emits function imports only.
  function importModules(bytes) {
    let u8 = null;
    if (Object.prototype.toString.call(bytes) === '[object ArrayBuffer]') u8 = new Uint8Array(bytes);
    else if (ArrayBuffer.isView(bytes)) u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (!u8 || u8.length < WASM_HEAD.length) return null;
    for (let i = 0; i < WASM_HEAD.length; i++) if (u8[i] !== WASM_HEAD[i]) return null;
    let pos = WASM_HEAD.length;
    // u32 reads an unsigned LEB128 of at most 5 bytes; -1 when it is cut off or too large.
    const u32 = function () {
      let value = 0;
      for (let shift = 0; shift < 35; shift += 7) {
        if (pos >= u8.length) return -1;
        const b = u8[pos++];
        value += (b & 0x7f) * Math.pow(2, shift);
        if (b < 0x80) return value <= 0xffffffff ? value : -1;
      }
      return -1;
    };
    const decoder = new TextDecoder('utf-8', { fatal: true });
    // name reads a length-prefixed UTF-8 name that ends by end; null when it does not.
    const name = function (end) {
      const n = u32();
      if (n < 0 || pos + n > end) return null;
      pos += n;
      try {
        return decoder.decode(u8.subarray(pos - n, pos));
      } catch (err) {
        return null;
      }
    };
    while (pos < u8.length) {
      const id = u8[pos++];
      const size = u32();
      if (size < 0 || pos + size > u8.length) return null;
      const end = pos + size;
      if (id !== 2) {
        pos = end;
        continue;
      }
      const count = u32();
      if (count < 0 || count * 4 > end - pos) return null;
      const names = new Set();
      for (let i = 0; i < count; i++) {
        const module = name(end);
        if (module === null || name(end) === null || pos >= end || u8[pos++] !== 0 || u32() < 0 || pos > end) return null;
        names.add(module);
      }
      return pos === end ? Array.from(names).sort() : null;
    }
    return [];
  }

  // scriptsFor returns the scripts that modules (import module names) need as [{dir: 'vendor' | 'runtime', file}]:
  // required modules included, every vendor bundle before every runtime file, each in table order, without
  // duplicates, without realOnly files unless real, and without the files in R.loadedScripts. Names that are not
  // keys of ON_DEMAND (wb, wb_gfx and the like) need nothing.
  function scriptsFor(modules, real) {
    const wanted = new Set();
    const want = function (name) {
      if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(ON_DEMAND, name) || wanted.has(name)) return;
      wanted.add(name);
      for (const dep of ON_DEMAND[name].requires) want(dep);
    };
    if (Array.isArray(modules)) for (const name of modules) want(name);
    const list = [];
    const seen = new Set();
    for (const dir of SCRIPT_DIRS) {
      for (const name of Object.keys(ON_DEMAND)) {
        if (!wanted.has(name)) continue;
        for (const entry of ON_DEMAND[name][dir]) {
          const key = dir + '/' + entry.file;
          if ((entry.realOnly && !real) || seen.has(key) || R.loadedScripts.has(key)) continue;
          seen.add(key);
          list.push({ dir: dir, file: entry.file });
        }
      }
    }
    return list;
  }

  // initVendor resolves when the loaded vendor globals are ready. Rapier's compat build needs init(), which decodes the
  // wasm embedded in rapier.iife.js and instantiates it (no fetch). It runs once per page or process; after a failed
  // init the next call tries again.
  let rapierReady = null;
  function initVendor() {
    const rapier = globalThis.WasBasRapier;
    if (!rapier || typeof rapier.init !== 'function') return Promise.resolve();
    if (!rapierReady) {
      rapierReady = Promise.resolve()
        .then(function () {
          return rapier.init();
        })
        .catch(function (err) {
          rapierReady = null;
          throw err;
        });
    }
    return rapierReady;
  }

  // createHost returns the host state with its import object host.imports (module "wb" is host.wb). Options:
  // stdin (array of lines), keys (InKey queue), fuel (refill amount), sliceSuspends (function returning true
  // when wb.slice must suspend instead of refilling fuel at once); P3: maxFrames (0 = no limit), keyEvents
  // (headless key script), recordCommands (command log on), gfxDevice, audioDevice and gamepads (browser only);
  // P6: assets (function path → Uint8Array or null, the headless asset files, host.assetBytes) and g3dModel (true:
  // the 3D model mode of P6 Part 0 §6.3, host.g3dModel). Every R.modules installer is called as
  // installer(host, options).
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
      assetsMissing: [],
      performers: {},
      assetPerformers: {},
    };
    host.imports = { wb: host.wb, wb_gfx: {}, wb_in: {}, wb_snd: {} };

    // A load request {kind: 'asset', type, path, stmt} goes to the performer that gfx2d.js ('image') or
    // audio.js ('sound') registered for its type.
    host.performers.asset = function (request) {
      const perform = host.assetPerformers[request.type];
      if (typeof perform !== 'function') throw new Error('wasbas: no performer for asset type ' + request.type);
      perform(request);
    };
```
New:
```js
      assetsMissing: [],
      performers: {},
      assetPerformers: {},
      assetKinds: {},
      assetBytes: typeof opts.assets === 'function' ? opts.assets : null,
      g3dModel: opts.g3dModel === true,
    };
    host.imports = { wb: host.wb, wb_gfx: {}, wb_in: {}, wb_snd: {}, wb_g3d: {}, wb_phys: {} };

    // A load request {kind: 'asset', type, path, stmt} goes to the performer that gfx2d.js ('image'), audio.js
    // ('sound') or gfx3d.js ('mesh', 'texture'; P6) registered for its type. Its result is returned, so the Node host
    // can await a performer that returns a Promise (P6 Part 0 §4.4). host.assetKinds holds the runner's decoders.
    host.performers.asset = function (request) {
      const perform = host.assetPerformers[request.type];
      if (typeof perform !== 'function') throw new Error('wasbas: no performer for asset type ' + request.type);
      return perform(request);
    };
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
    // perform carries out the pending request before the scheduler calls wb_resume. sleep, input and slice are
    // core's; any other kind goes to host.performers[kind](request) (P3: flip, asset); an unknown kind throws.
```
New:
```js
    // perform carries out the pending request before the scheduler calls wb_resume. sleep, input and slice are
    // core's; any other kind goes to host.performers[kind](request) (P3: flip, asset); an unknown kind throws.
    // It returns what that performer returns (P6: a Promise for a real-mode asset in Node).
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
      if (typeof perform !== 'function') throw new Error('wasbas: unknown suspend request ' + request.kind);
      perform(request);
    };
```
New:
```js
      if (typeof perform !== 'function') throw new Error('wasbas: unknown suspend request ' + request.kind);
      return perform(request);
    };
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
        throw new WasBasRuntimeError(error.number, error.stmt);
```
New:
```js
        // P6: a failed load may carry a detail (the reason of error 73, P6 Part 0 §4.2).
        throw new WasBasRuntimeError(error.number, error.stmt, error.detail);
```

Edit: `ui/js/wasbas/runtime/core.js`
Old:
```js
  R.createHost = createHost;
  R.modules.core = installCore;
```
New:
```js
  R.createHost = createHost;
  R.importModules = importModules;
  R.ON_DEMAND = ON_DEMAND;
  R.scriptsFor = scriptsFor;
  R.loadedScripts = new Set();
  R.initVendor = initVendor;
  R.modules.core = installCore;
```

- [ ] **Step 5: Edit `audio.js`**

Edit: `ui/js/wasbas/runtime/audio.js`
Old:
```js
    host.assetPerformers.sound = function (request) {
      R.assetMissing(host, request);
    };
```
New:
```js
    // The headless LoadSound (P6 Part 0 §4.2): with an asset loader (host.assetBytes) a sound that exists gets a
    // silent handle, as Go's LoadSound with an asset loader does; otherwise the fetch raises 53.
    host.assetPerformers.sound = function (request) {
      const bytes = typeof host.assetBytes === 'function' ? host.assetBytes(request.path) : null;
      if (!bytes) {
        R.assetMissing(host, request);
        return;
      }
      host.result.i32 = s.addSound(null);
    };
```

- [ ] **Step 6: Run the tests and see them pass**

```bash
node scripts/wasbas/test-g3d-unit.mjs && node scripts/wasbas/test-runtime-unit.mjs && node scripts/wasbas/test-runner-unit.mjs
```
Expected: `g3d unit: 2 checks OK`, `wasbas runtime unit: <n> checks OK`, then the runner unit OK line. Exit 0.

```bash
GOCACHE=D:/gocache GOTMPDIR=D:/gotmp go test ./internal/wasbas/host -run '(?i)(TestJSSync)' -count=1
```
Expected: `ok  aurago/internal/wasbas/host`. The JS-sync regexes still match `core.js` and `audio.js`.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): import-section reader, on-demand load table and P6 host options" -- ui/js/wasbas/runtime/core.js ui/js/wasbas/runtime/audio.js scripts/wasbas/test-g3d-unit.mjs
```
Expected: detect-changes shows `createHost`, `installCore` and `installAudio` changed plus the new file; PARTIAL is expected. The helper prints the new commit.

### Task A3: Runner on-demand loading and `assetKinds`

**Files:**
- Modify: `ui/js/wasbas/runtime/runner.js`.
- Test: `scripts/wasbas/test-g3d-unit.mjs` (three checks).

**Minimal tests** (§13 A3), each with a fake env:
- a `wb_g3d` module calls `loadScripts` before `createHost`;
- a console module never calls it;
- a rejected load posts a trap `load: <file>`.

`test-runner-unit.mjs` must stay green.

**Fix what you break:** nothing breaks. The sessions in `test-runner-unit.mjs` use `TEST_MODULE`, which imports only `wb`, or junk bytes that give `null`. So no loading starts, and `createHost`, `wb:started`, `requestFrame` and `instantiate` keep their order (pinned at `:262`, `:415`, `:749` and `:776`).

**Security:** the security-agent reviews this task (Part 0 §14) in Step 6.

- [ ] **Step 1: Precondition, then add the failing checks**

```bash
git status --short -- ui/js/wasbas/runtime/runner.js scripts/wasbas/test-g3d-unit.mjs
```
Expected: no output. Otherwise stop and report.

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
import assert from 'node:assert/strict';
import { loadRuntime } from './node-host.mjs';
```
New:
```js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { loadRuntime, RUNTIME_DIR } from './node-host.mjs';
```

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
// Later tasks add their checks above this line (P6 Part A contract).
```
New:
```js
// --- runner.js: on-demand loading (A3) ---

vm.runInThisContext(readFileSync(path.join(RUNTIME_DIR, 'runner.js'), 'utf8'), { filename: path.join(RUNTIME_DIR, 'runner.js') });

// sessionEnv is a minimal runner env: it records the posts, never fires a wait, tick or frame, and instantiates any
// module as a program whose wb_main returns 0 at once. overrides adds fields such as loadScripts.
function sessionEnv(overrides) {
  const env = { posted: [] };
  const never = () => () => {};
  env.post = (msg) => env.posted.push(msg);
  env.now = () => 0;
  env.localSeconds = () => 0;
  env.wait = never;
  env.tick = never;
  env.frame = never;
  env.instantiate = async () => ({ exports: { memory: new WebAssembly.Memory({ initial: 1 }), wb_set_fuel() {}, wb_main: () => 0, wb_resume: () => 0 } });
  return Object.assign(env, overrides || {});
}

// runMessage is a wb:run message for module bytes (a Uint8Array that owns its whole buffer).
function runMessage(runId, bytes) {
  return { type: 'wb:run', runId, wasm: bytes.buffer, debugMap: {}, profile: 'ide', fuel: 1000 };
}

// withCreateHost awaits fn while every R.createHost call also pushes 'createHost' to calls.
async function withCreateHost(calls, fn) {
  const createHost = R.createHost;
  R.createHost = (opts) => {
    calls.push('createHost');
    return createHost(opts);
  };
  try {
    await fn();
  } finally {
    R.createHost = createHost;
  }
}

check('runner: a wb_g3d module loads its scripts in state loading, then creates the host (A3)', async () => {
  const order = [];
  const env = sessionEnv({
    loadScripts: async (list) => {
      order.push('load ' + list.map(scriptKey).join(' '));
    },
  });
  await withCreateHost(order, () => R.createRunnerSession(env).handle(runMessage('g1', wasmImporting([['wb', 'print_str'], ['wb_g3d', 'render_world']]))));
  assert.deepEqual(order, ['load ' + R.scriptsFor(['wb_g3d'], true).map(scriptKey).join(' '), 'createHost']);
  assert.deepEqual(env.posted.map((m) => m.type + (m.state ? ' ' + m.state : '')), ['wb:started', 'wb:status loading', 'wb:status running', 'wb:exit']);
  assert.equal(env.posted.at(-1).status, 'done');
});

check('runner: a console or 2D module never calls loadScripts (A3)', async () => {
  let loads = 0;
  const env = sessionEnv({
    loadScripts: async () => {
      loads++;
    },
  });
  await R.createRunnerSession(env).handle(runMessage('c1', wasmImporting([['wb', 'print_str'], ['wb_gfx', 'flip']])));
  assert.equal(loads, 0);
  assert.deepEqual(env.posted.map((m) => m.type), ['wb:started', 'wb:exit']);
});

check('runner: a failed load ends the run as trap "load: <file>" before any host exists (A3)', async () => {
  const calls = [];
  const env = sessionEnv({
    loadScripts: async (list) => {
      throw new Error(list[0].file);
    },
  });
  await withCreateHost(calls, () => R.createRunnerSession(env).handle(runMessage('f1', wasmImporting([['wb_phys', 'step']]))));
  assert.deepEqual(calls, []);
  assert.deepEqual(env.posted.at(-1), { type: 'wb:exit', runId: 'f1', status: 'trap', exitCode: 0, error: null, detail: 'load: three-core.iife.js' });
});

// Later tasks add their checks above this line (P6 Part A contract).
```

- [ ] **Step 2: Run the test and see it fail**

```bash
node scripts/wasbas/test-g3d-unit.mjs; echo "exit $?"
```
Expected:
- `FAIL runner: a wb_g3d module loads its scripts …`: the order is `['createHost']`.
- `FAIL runner: a failed load ends the run …`: `calls` is `['createHost']`.
- Then `g3d unit: 2 of 5 checks failed` and `exit 1`.

- [ ] **Step 3: Impact check for the runner functions**

```bash
for s in flushStdout finish drop decodeAsset assetReply start handle keydown liveInput boot; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: `start`, `finish`, `drop`, `handle`, `keydown` and `boot` are ambiguous names (Part 0 §14). Judge only the entries in `ui/js/wasbas/runtime/runner.js`. All ten are closures of `createRunnerSession` or `boot`, so UNKNOWN is expected.
- On HIGH or CRITICAL for a runner.js entry: stop and report.
- On UNKNOWN or ambiguous: confirm and go on.
```bash
git grep -n -w -E "flushStdout|finish|drop|decodeAsset|assetReply|liveInput" -- ui/js/wasbas/runtime/runner.js
git grep -n -E "createRunnerSession|session\.(handle|keydown)" -- ui/js scripts/wasbas
```
Expected:
- The first command shows uses only inside `runner.js`.
- The second shows the session API used by `boot` in `runner.js`, `scripts/wasbas/test-runner-unit.mjs` and `scripts/wasbas/test-g3d-unit.mjs` only.

- [ ] **Step 4: Edit `runner.js`**

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
// and wheel events feed host.input; a suspended audio context is reported once per run with wb:audio-blocked.
```
New:
```js
// and wheel events feed host.input; a suspended audio context is reported once per run with wb:audio-blocked.
// P6: a module that imports wb_g3d or wb_phys first loads the 3D runtime files and vendor bundles it needs (start, boot).
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
  // 'up' or 'cancel'; rect is the canvas's client rect.
```
New:
```js
  // 'up' or 'cancel'; rect is the canvas's client rect. P6: env.loadScripts(list) loads the on-demand scripts
  // ({dir, file} of R.scriptsFor) and rejects with an Error whose message is the file that failed.
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      const screen = r.host.console;
```
New:
```js
      const screen = r.host ? r.host.console : null;
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    // finish ends a run with wb:exit. Any end except done also silences the run's sounds and queued tones.
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      const qbError = info.status === 'trap' ? '' : qbFlush(r);
```
New:
```js
    // finish ends a run with wb:exit. Any end except done also silences the run's sounds and queued tones. A run that
    // ends while its on-demand scripts load has no host yet (P6 Part 0 §4.3) and only says wb:exit.
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      if (!r.host) {
        cancelPending(r);
        post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
        return;
      }
      const qbError = info.status === 'trap' ? '' : qbFlush(r);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      r.ended = true;
      cancelPending(r);
      r.host.requestStop();
    }
```
New:
```js
      r.ended = true;
      cancelPending(r);
      if (r.host) r.host.requestStop();
    }
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    function decodeAsset(type, bytes) {
      return new Promise(function (resolve) {
        if (type === 'image') {
```
New:
```js
    // decodeAsset decodes the bytes of a wb:asset reply. kind is the decoder a host module registered for the type in
    // host.assetKinds (P6 Part 0 §4.3: gfx3d.js's mesh and texture), called with the runner env; images and sounds
    // keep their devices.
    function decodeAsset(kind, type, bytes) {
      return new Promise(function (resolve) {
        if (kind) {
          resolve(kind.decode(bytes, env));
        } else if (type === 'image') {
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    // host.result.error, which the res_i32 fetch raises (P3 §7.7).
    function assetReply(r, reqId, msg) {
      if (run !== r || r.ended || !r.asset || r.asset.reqId !== reqId) return;
      const request = r.asset.request;
      r.asset = null;
      cancelPending(r);
      const host = r.host;
      const fail = function (number) {
        host.result.error = { number: number, stmt: request.stmt };
        resume(r);
      };
      if (!msg || !msg.ok || !msg.bytes) {
        fail(53);
        return;
      }
      decodeAsset(request.type, msg.bytes).then(function (decoded) {
        if (run !== r || r.ended) return;
        try {
          host.result.i32 = request.type === 'image' ? host.gfx.addImage(decoded.width, decoded.height, decoded.data, request.stmt) : host.snd.addSound(decoded);
        } catch (err) {
          fail(err instanceof R.WasBasRuntimeError ? err.number : 53);
          return;
        }
        resume(r);
      }, function () {
        if (run === r && !r.ended) fail(53);
      });
    }
```
New:
```js
    // host.result.error, which the res_i32 fetch raises (P3 §7.7). P6: a type in host.assetKinds decodes and adds
    // itself; a WasBasRuntimeError from it keeps its number and detail (73 with its reason), any other failure is 53.
    function assetReply(r, reqId, msg) {
      if (run !== r || r.ended || !r.asset || r.asset.reqId !== reqId) return;
      const request = r.asset.request;
      r.asset = null;
      cancelPending(r);
      const host = r.host;
      const kinds = host.assetKinds;
      const kind = kinds && Object.prototype.hasOwnProperty.call(kinds, request.type) ? kinds[request.type] : null;
      const fail = function (err) {
        const known = err instanceof R.WasBasRuntimeError;
        host.result.error = { number: known ? err.number : 53, stmt: request.stmt, detail: known ? String(err.detail || '').slice(0, 200) : '' };
        resume(r);
      };
      if (!msg || !msg.ok || !msg.bytes) {
        fail(null);
        return;
      }
      decodeAsset(kind, request.type, msg.bytes).then(function (decoded) {
        if (run !== r || r.ended) return;
        try {
          if (kind) host.result.i32 = kind.add(decoded, request.stmt);
          else host.result.i32 = request.type === 'image' ? host.gfx.addImage(decoded.width, decoded.height, decoded.data, request.stmt) : host.snd.addSound(decoded);
        } catch (err) {
          fail(err);
          return;
        }
        resume(r);
      }, function (err) {
        if (run === r && !r.ended) fail(err);
      });
    }

    // loadScripts loads on-demand scripts through env.loadScripts (boot); an env without it fails on the first file.
    function loadScripts(list) {
      return typeof env.loadScripts === 'function' ? env.loadScripts(list) : Promise.reject(new Error(list[0].file));
    }
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (env.audioDevice) env.audioDevice.reset();
      const host = R.createHost({
        fuel: msg.fuel,
        sliceSuspends: function () {
          return env.now() - r.lastYield >= SLICE_MS;
        },
        recordCommands: false,
        gfxDevice: env.gfxDevice || null,
        qbDevice: env.qbDevice || null,
        audioDevice: env.audioDevice || null,
        gamepads: env.gamepads || null,
        store: msg.store,
      });
      boundStream(host.console);
      host.wb.timer = function () {
        return env.localSeconds();
      };
      host.wb.inkey = function () {
        return host.writeStr(takeKey());
      };
      r.host = host;
      run = r;
      lastRunId = r.id;
      post({ type: 'wb:started', runId: r.id });
      if (env.focus) env.focus();
      requestFrame();
      let instance;
```
New:
```js
      if (env.audioDevice) env.audioDevice.reset();
      run = r;
      lastRunId = r.id;
      post({ type: 'wb:started', runId: r.id });
      if (env.focus) env.focus();
      // P6 (P6 Part 0 §4.3): a module that imports wb_g3d or wb_phys first loads the runtime files and vendor bundles
      // that R.ON_DEMAND lists for it, in state loading. Console and 2D modules need none and start as before. r.host
      // stays null until the load ends; a wb:stop or a new wb:run in between ends this run.
      const need = R.scriptsFor(R.importModules(msg.wasm) || [], true);
      if (need.length > 0) {
        setState(r, 'loading');
        let failed = '';
        try {
          await loadScripts(need);
          await R.initVendor();
        } catch (err) {
          failed = err && err.message ? err.message : String(err);
        }
        if (run !== r || r.ended) return;
        if (failed) {
          finish(r, { status: 'trap', detail: ('load: ' + failed).slice(0, DETAIL_MAX) });
          return;
        }
        setState(r, 'running');
      }
      let host;
      try {
        host = R.createHost({
          fuel: msg.fuel,
          sliceSuspends: function () {
            return env.now() - r.lastYield >= SLICE_MS;
          },
          recordCommands: false,
          gfxDevice: env.gfxDevice || null,
          qbDevice: env.qbDevice || null,
          audioDevice: env.audioDevice || null,
          gamepads: env.gamepads || null,
          store: msg.store,
        });
      } catch (err) {
        // run is already r and wb:started was posted, so a failing installer must end the run (P6 Part A security review).
        finish(r, { status: 'trap', detail: ('createHost: ' + errorText(err)).slice(0, DETAIL_MAX) });
        return;
      }
      boundStream(host.console);
      host.wb.timer = function () {
        return env.localSeconds();
      };
      host.wb.inkey = function () {
        return host.writeStr(takeKey());
      };
      r.host = host;
      requestFrame();
      let instance;
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
        if (r && r.id === msg.runId && !r.ended) {
          r.host.requestStop();
```
New:
```js
        if (r && r.id === msg.runId && !r.ended) {
          if (r.host) r.host.requestStop();
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (r.host.input && typeof event.code === 'string') r.host.input.keyDown(event.code);
```
New:
```js
      if (r.host && r.host.input && typeof event.code === 'string') r.host.input.keyDown(event.code);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      return r && !r.ended && r.host.input ? r : null;
```
New:
```js
      return r && !r.ended && r.host && r.host.input ? r : null;
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    const gfx = R.createGfxDevice(canvas, new URLSearchParams(location.search).get('gfx') || 'auto');
    canvas = gfx.canvas;
    canvas.dataset.gfx = gfx.kind;
```
New:
```js
    const gfx = R.createGfxDevice(canvas, new URLSearchParams(location.search).get('gfx') || 'auto');
    canvas = gfx.canvas;
    canvas.dataset.gfx = gfx.kind;
    // loadOnDemand is env.loadScripts (P6 Part 0 §4.3). It appends the listed scripts to <head> one after another and
    // resolves when all ran, or rejects with an Error naming the first file that failed. Only the fixed names of
    // R.ON_DEMAND load, from the two directories the CSP allows; nothing of the program reaches a URL. A script that
    // still loads for an earlier run is awaited, not added twice.
    const onDemand = new Set();
    for (const name of Object.keys(R.ON_DEMAND)) {
      for (const dir of ['vendor', 'runtime']) {
        for (const entry of R.ON_DEMAND[name][dir]) onDemand.add(dir + '/' + entry.file);
      }
    }
    const inFlight = new Map();
    const loadOne = function (item) {
      const key = item.dir + '/' + item.file;
      if (R.loadedScripts.has(key)) return Promise.resolve();
      if (!onDemand.has(key)) return Promise.reject(new Error(String(item.file)));
      if (!inFlight.has(key)) {
        inFlight.set(key, new Promise(function (resolve, reject) {
          const script = document.createElement('script');
          script.src = parentOrigin + (item.dir === 'vendor' ? '/js/vendor/wasbas/' : '/js/wasbas/runtime/') + item.file;
          const timer = setTimeout(function () {
            inFlight.delete(key);
            script.remove();
            reject(new Error(item.file));
          }, 30000);
          script.onload = function () {
            clearTimeout(timer);
            inFlight.delete(key);
            R.loadedScripts.add(key);
            resolve();
          };
          script.onerror = function () {
            clearTimeout(timer);
            inFlight.delete(key);
            script.remove();
            reject(new Error(item.file));
          };
          document.head.appendChild(script);
        }));
      }
      return inFlight.get(key);
    };
    const loadOnDemand = function (list) {
      return list.reduce(function (chain, item) {
        return chain.then(function () {
          return loadOne(item);
        });
      }, Promise.resolve());
    };
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      focus: focusScreen,
    });
```
New:
```js
      focus: focusScreen,
      loadScripts: loadOnDemand,
    });
```

- [ ] **Step 5: Run the tests and see them pass**

```bash
node scripts/wasbas/test-g3d-unit.mjs && node scripts/wasbas/test-runner-unit.mjs && echo ok
```
Expected: `g3d unit: 5 checks OK`, the runner unit OK line, then `ok`. `runner.js` stays under 1,100 lines; it has about 880.

- [ ] **Step 6: Security review (security-agent, Part 0 §14)**

The coordinator gives the security-agent the output of `git diff -- ui/js/wasbas/runtime/runner.js ui/js/wasbas/runtime/core.js` with this checklist:
1. The only script URLs are `parentOrigin + '/js/vendor/wasbas/' + file` and `parentOrigin + '/js/wasbas/runtime/' + file`. `loadOne` refuses every `dir/file` that is not an entry of the deep-frozen `R.ON_DEMAND`.
2. Nothing of the `wb:run` message (wasm, debugMap, store) or of the program reaches a URL. The import-section names only select table rows, through an own-property lookup in `R.scriptsFor`.
3. `importModules` bounds every read by the section and buffer ends. It returns `null` instead of throwing.
4. The runner page, its CSP and `TestWasBasRunnerPageIsFrozen` are unchanged. The CSP's `script-src` already names both directories (`internal/server/wasbas_runner.go:26`).
5. A failed load ends the run as a trap before any host exists. A Stop or a new run during the load leaves no half-made host.
6. `host.assetKinds` is read through own properties only.

Expected: no finding above "info". On a finding, the maker fixes it in this task, and the step repeats.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): runner loads the 3D scripts and vendor bundles on demand" -- ui/js/wasbas/runtime/runner.js scripts/wasbas/test-g3d-unit.mjs
```
Expected: detect-changes shows the runner functions of Step 3 changed; PARTIAL is expected. The helper prints the new commit.

### Task A4: Node host loading, options and the harness

**Files:**
- Modify: `scripts/wasbas/node-host.mjs`, `scripts/test-wasbas.mjs`.
- Test: `scripts/wasbas/test-g3d-unit.mjs` (one check).

**Minimal tests** (§13 A4): `loadVendorNode(['three-core.iife.js'])` defines `WasBasThree.Object3D`. The `runModule` checks of `test-runtime-unit.mjs` stay green (`:557` bytes that do not compile give a trap; `:562` a compiled Module). The full conformance runs at the end of the batch cover the reordered `runModule`.

**Fix what you break:** nothing breaks.
- Bytes that do not compile still stop as `trap` with an `instantiate: …` detail.
- Modules without `wb_g3d` or `wb_phys` load nothing.
- `await R.initVendor()` resolves at once without Rapier.

- [ ] **Step 1: Precondition, then add the failing check**

```bash
git status --short -- scripts/wasbas/node-host.mjs scripts/test-wasbas.mjs scripts/wasbas/test-g3d-unit.mjs
```
Expected: no output. Otherwise stop and report.

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
import { loadRuntime, RUNTIME_DIR } from './node-host.mjs';
```
New:
```js
import { loadRuntime, loadVendorNode, RUNTIME_DIR } from './node-host.mjs';
```

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
// Later tasks add their checks above this line (P6 Part A contract).
```
New:
```js
// --- node-host.mjs: vendor loading (A4) ---

check('loadVendorNode runs three-core.iife.js in this context and defines WasBasThree (A4)', () => {
  loadVendorNode(['three-core.iife.js']);
  assert.equal(typeof globalThis.WasBasThree.Object3D, 'function');
  assert.ok(R.loadedScripts.has('vendor/three-core.iife.js'));
});

// Later tasks add their checks above this line (P6 Part A contract).
```

- [ ] **Step 2: Run the test and see it fail**

```bash
node scripts/wasbas/test-g3d-unit.mjs; echo "exit $?"
```
Expected: `SyntaxError: The requested module './node-host.mjs' does not provide an export named 'loadVendorNode'`, then `exit 1`.

- [ ] **Step 3: Impact check for `runModule`, `main` and `BUDGET_FILES`**

```bash
for s in runModule main BUDGET_FILES; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- `runModule` is a §14 hot spot. Its callers are in `scripts/test-wasbas.mjs`, `scripts/wasbas/test-runtime-unit.mjs` and `scripts/wasbas/bench.mjs`.
- `main` is ambiguous: judge only `scripts/test-wasbas.mjs`. `BUDGET_FILES` is used only by `checkLineBudget`.
- On HIGH or CRITICAL for these entries: stop and report, and the coordinator decides. The change keeps every option and result field.
- On UNKNOWN or ambiguous: confirm and go on.
```bash
git grep -n -w -E "runModule|BUDGET_FILES" -- scripts/wasbas scripts/test-wasbas.mjs
```
Expected: the definition and comments in `node-host.mjs`; the imports and calls in `test-wasbas.mjs`, `test-runtime-unit.mjs` and `bench.mjs`; `BUDGET_FILES` in `test-wasbas.mjs` only.

- [ ] **Step 4: Edit `node-host.mjs`**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
// (every asset is missing); options maxFrames, keyEvents, recordCommands; results frames,
// commands and assetsMissing.
```
New:
```js
// (every asset is missing); options maxFrames, keyEvents, recordCommands; results frames,
// commands and assetsMissing. P6 (P6 Part 0 §4.4): the on-demand 3D runtime files and vendor
// bundles load with vm (loadVendorNode); runModule options assets and g3dModel.
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
  runtime = globalThis.WasBasRuntime;
  return runtime;
}
```
New:
```js
  runtime = globalThis.WasBasRuntime;
  return runtime;
}

// VENDOR_DIR holds the bundles of scripts/build-wasbas-vendor.mjs (P6 Part 0 §4.1).
export const VENDOR_DIR = path.join(REPO_ROOT, 'ui', 'js', 'vendor', 'wasbas');
const SCRIPT_FILE = /^[a-z0-9][a-z0-9.-]*\.js$/;

// loadScriptsNode runs on-demand scripts ({dir: 'vendor' | 'runtime', file}, as R.scriptsFor lists them) in this
// context with vm, in order and each once per process (R.loadedScripts). GLTFLoader reads self.URL, so self is set
// first (P6 Part 0 §4.4). A failure throws an Error "<file>: <reason>".
function loadScriptsNode(R, list) {
  globalThis.self ??= globalThis;
  for (const item of list) {
    const key = item.dir + '/' + item.file;
    if (R.loadedScripts.has(key)) continue;
    const dir = item.dir === 'vendor' ? VENDOR_DIR : item.dir === 'runtime' ? RUNTIME_DIR : '';
    if (!dir || !SCRIPT_FILE.test(String(item.file))) throw new Error(item.file + ': not an on-demand script');
    const filename = path.join(dir, item.file);
    try {
      vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    } catch (err) {
      throw new Error(item.file + ': ' + (err && err.message ? err.message : String(err)));
    }
    R.loadedScripts.add(key);
  }
}

// loadVendorNode loads vendor bundles by file name, for example ['three-core.iife.js'] (P6 Part 0 §4.4).
export function loadVendorNode(files) {
  loadScriptsNode(loadRuntime(), files.map((file) => ({ dir: 'vendor', file })));
}
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
// store, the committed store {version: 1, data, files} (null without storage.js).
export async function runModule(input, opts = {}) {
```
New:
```js
// store, the committed store {version: 1, data, files} (null without storage.js).
// P6 (P6 Part 0 §4.4): the module compiles first; the on-demand scripts its imports need (R.scriptsFor) load with vm
// before createHost, and a load failure stops the run as trap "load: <file>: <reason>". Option assets ({path:
// Uint8Array}) is the headless asset store (host.assetBytes); g3dModel (default true) is the 3D model mode of §6.3,
// false loads the real three scene, the loaders and Rapier. A performer that returns a Promise is awaited.
export async function runModule(input, opts = {}) {
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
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
```
New:
```js
  const g3dModel = opts.g3dModel !== false;
  let module = null;
  let setupError = '';
  try {
    module = input instanceof WebAssembly.Module ? input : await WebAssembly.compile(input);
  } catch (err) {
    setupError = 'instantiate: ' + (err && err.message ? err.message : String(err));
  }
  if (module) {
    const names = [...new Set(WebAssembly.Module.imports(module).map((imp) => imp.module))].sort();
    try {
      loadScriptsNode(R, R.scriptsFor(names, !g3dModel));
      await R.initVendor();
    } catch (err) {
      setupError = 'load: ' + (err && err.message ? err.message : String(err));
    }
  }
  const assets = opts.assets || null;
  const host = R.createHost({
    stdin: opts.stdin || [],
    keys: opts.keys || '',
    fuel,
    sliceSuspends,
    maxFrames: opts.maxFrames,
    keyEvents: opts.keyEvents || [],
    recordCommands: !!opts.recordCommands,
    store: opts.store,
    assets: assets ? (p) => (Object.prototype.hasOwnProperty.call(assets, p) ? assets[p] : null) : null,
    g3dModel,
  });
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
  let instance;
  try {
    const module = input instanceof WebAssembly.Module ? input : await WebAssembly.compile(input);
    instance = await WebAssembly.instantiate(module, host.imports);
  } catch (err) {
```
New:
```js
  let instance;
  if (setupError) {
    out.stop = 'trap';
    out.detail = setupError;
    return finish();
  }
  try {
    instance = await WebAssembly.instantiate(module, host.imports);
  } catch (err) {
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
      host.perform();
      ex.wb_set_fuel(fuel);
```
New:
```js
      const pending = host.perform();
      if (pending && typeof pending.then === 'function') await pending;
      ex.wb_set_fuel(fuel);
```

- [ ] **Step 5: Edit `test-wasbas.mjs` (budget and harness)**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs'),
];
```
New:
```js
  path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs'),
  path.join(ROOT, 'scripts', 'wasbas', 'test-g3d-unit.mjs'),
];
```

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: runner unit tests failed'); process.exit(1); }
```
New:
```js
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-runner-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: runner unit tests failed'); process.exit(1); }
  if (spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wasbas', 'test-g3d-unit.mjs')], { cwd: ROOT, stdio: 'inherit' }).status !== 0) { console.error('wasbas: g3d unit tests failed'); process.exit(1); }
```

- [ ] **Step 6: Run the tests and see them pass**

```bash
node scripts/wasbas/test-g3d-unit.mjs && node scripts/wasbas/test-runtime-unit.mjs && node --check scripts/test-wasbas.mjs && echo ok
```
Expected: `g3d unit: 6 checks OK`, `wasbas runtime unit: <n> checks OK`, then `ok`. The full `npm run test:wasbas` runs after batch 2 (§13). It runs the vendor check, the three unit files and every conformance case through the reordered `runModule`.

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): node host loads the 3D scripts on demand; assets and g3dModel options" -- scripts/wasbas/node-host.mjs scripts/test-wasbas.mjs scripts/wasbas/test-g3d-unit.mjs
```
Expected: detect-changes shows `runModule`, `main` and `BUDGET_FILES` changed and the new `loadVendorNode`; PARTIAL is expected. The helper prints the new commit.

## Self-review

**Part 0 coverage:**

| Section | Where |
|---|---|
| P6-4 / §4.1: entries, pins, `--check`, manifest shape, `LICENSES.md`, no `currentScript`, npm scripts, check run by `test:wasbas` | A1 |
| P6-5 / §4.2: `importModules`, `ON_DEMAND` (exact load order), `scriptsFor`, `loadedScripts`, `initVendor`, `wb_g3d`/`wb_phys` tables, `assets`/`g3dModel`, `res_i32` detail, Node sound performer | A2 |
| §4.3: `start` flow, `loading` state, trap `load: <file>`, `drop`/`finish` with a null host, `env.loadScripts`, `assetKinds`, error mapping | A3 |
| §4.4: compile first, `Module.imports`, `vm`, `self`, options, awaited thenable, `loadVendorNode`, budget and spawn | A4 |
| Exit 1 | A1 Step 5 |
| Exit 4 | A3's console-module check |

**Tests:** exactly the §13 rows for A1–A4. The only extra is the one-off Node load check in A1's Generate step, which the coordinator asked for (Rapier init without `fetch`).

**Placeholder scan:** every File block and Edit is complete. No "…" appears inside code blocks. Old blocks were copied from `core.js`, `runner.js`, `audio.js`, `node-host.mjs`, `test-wasbas.mjs` and `package.json` at 6dbe369f5, plus A1's edit for A4.

**Names checked against §4 and §7.3:** `R.importModules`, `R.ON_DEMAND`, `R.scriptsFor(modules, real)`, `R.loadedScripts`, `R.initVendor`, `host.assetBytes`, `host.g3dModel`, `host.assetKinds` (CR-A1), `env.loadScripts`, `loadVendorNode`, and the globals `WasBasThree`, `WasBasThreeLoaders` and `WasBasRapier`.

**Generate and commit lines:**
- A1 builds twice and compares SHA-256; the commit names the five generated files.
- Every commit names explicit repo paths only, with no expansions and no out-of-repo files.

**Change requests:** CR-A1 (`assetKinds`), CR-A2 (`perform` returns the performer's result) and CR-A3 (runner details for a run without a host). The plan is written as if all three are accepted.
