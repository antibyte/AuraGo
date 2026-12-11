# WasBas P6 — Part C: Real 3D runtime

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Part C builds the real 3D runtime behind B1's call sites (Part 0 §7, P6-7, P6-16, exit criteria 2 and 5):
- the WebGL2 device lends its context to three;
- `RenderWorld` draws a linear-light, ACES-filmic, multisampled picture, with a sky and its environment map, soft shadows, optional bloom and additive soft particles;
- GLB, glTF, OBJ and STL models load, play their clips and can be picked;
- a deterministic generator writes the binary fixtures, and later the demo assets.

**Architecture:**
- **Device (C1).** `gfx-webgl.js` gains `context()`, `beginExternal()`, `endExternal()` and `drawLayer(tex, w, h)`. `build()` keeps the program, VAO and buffer.
- **Renderer (C2).** `gfx3d-render.js` (`R.g3dRender`) keeps one `WebGLRenderer` per device on that device's context and never resizes it. The frame pipeline:
  1. `beginExternal` and `resetState`;
  2. the scene goes into a 4× MSAA HalfFloat target;
  3. `UnrealBloomPass`, only when the bloom strength is above 0;
  4. `OutputShader` (ACES filmic, exposure, sRGB) into an RGBA8 target;
  5. `resetState`, `endExternal`, then `drawLayer`.
  - The sky is a gradient dome or three's `Sky`, drawn on the far plane. A twin of it goes through `PMREMGenerator` and becomes `scene.environment`.
  - `dispose(g)` frees a run's resources. The runner calls it when a run ends or is dropped, and `ClearWorld` calls it too.
- **Loaders (C3).** `gfx3d-assets.js` (`R.g3dAssets`):
  - `GLTFLoader.parse` with the meshopt decoder, after a JSON pre-check that rejects Draco, basisu, unknown required extensions and external URIs with 73;
  - OBJ and STL get the default `MeshStandardMaterial`;
  - sRGB mipmapped textures from RGBA bytes;
  - `FindChild`;
  - one `AnimationMixer` per entity.
  - `scripts/wasbas/make-g3d-assets.mjs` has a GLB writer, a PNG encoder, animation channels and a WAV writer, and writes the two fixtures.
- **Picking and particles (C4).** `gfx3d-fx.js` (`R.g3dFx`):
  - raycast picking and screen projection through the same view camera the renderer uses;
  - additive soft-sprite emitters with a seeded `mulberry32` stream each;
  - pixel-sized point clouds with a round sprite made in JS.

**Tech Stack:** three 0.186.1 through the vendor globals `WasBasThree` and `WasBasThreeLoaders` (Part A), WebGL2, Node ≥ 22 (ES modules under `scripts/`, classic scripts under `ui/js/wasbas/runtime/`, only `node:` built-ins), Git Bash.

**Batches:**
- C1 runs in batch 5.
- C2, C3 and C4 run in batch 6 ★, in that order. After batch 6 the coordinator runs the browser smoke of the "Batch 6 smoke" section, after Task C4.

**Files:**
- Modify `ui/js/wasbas/runtime/gfx-webgl.js`: the four external-renderer hooks; `build()` keeps program, VAO and buffer (C1).
- Modify `scripts/wasbas/test-runtime-unit.mjs`: `fakeGLCanvas` records calls; the hook check; the 18-method check ignores the hooks (C1).
- Create `ui/js/wasbas/runtime/gfx3d-render.js`: `R.g3dRender` (frame, dispose, own, viewCamera) (C2).
- Modify `ui/js/wasbas/runtime/runner.js`: frees the run's 3D resources at every end and on drop (C2).
- Modify `scripts/test-wasbas.mjs`: `BUDGET_FILES` gains `gfx3d-render.js` (C2), `gfx3d-assets.js` (C3) and `gfx3d-fx.js` (C4).
- Create `scripts/wasbas/make-g3d-assets.mjs`: GLB/PNG/WAV writers, the `--fixtures` mode and the extension point for F2's `--demos` (C3).
- Generated (C3): `internal/wasbas/testdata/g3d/lit-cube.glb` and `internal/wasbas/testdata/g3d/draco-required.glb`.
- Modify `.gitattributes`: the GLB fixtures are binary (C3, CR-C6).
- Create `ui/js/wasbas/runtime/gfx3d-assets.js`: `R.g3dAssets` (C3).
- Modify `scripts/wasbas/test-g3d-unit.mjs`: real-mode helpers, the loader check (C3) and the pick check (C4).
- Create `ui/js/wasbas/runtime/gfx3d-fx.js`: `R.g3dFx` (C4).

---

## Contract for later parts

**C-C1 Fixtures and generator** (C3, Part 0 P6-16, §11):
- **Fixtures** (binary per `.gitattributes`, CR-C6):
  - `internal/wasbas/testdata/g3d/lit-cube.glb`: one node and one mesh, both named `Cube`. A 1 m cube with 24 vertices, normals and UVs. Material `Checker`: `pbrMetallicRoughness` with an embedded 64 × 64 PNG of 8-pixel red (#E02020) and yellow (#F0D020) checks, metallic 0, roughness 0.6. No animation.
  - `internal/wasbas/testdata/g3d/draco-required.glb`: the same cube without a texture, whose `extensionsUsed` and `extensionsRequired` are `["KHR_draco_mesh_compression"]`.
- **Command line:** `node scripts/wasbas/make-g3d-assets.mjs --fixtures [--out <dir>]`.
  - Default directory: `internal/wasbas/testdata/g3d`.
  - It prints one line per file: `make-g3d-assets: <repo-relative path> <n> bytes sha256 <hex>`.
  - Bad arguments print the usage and exit 2.
  - The output is byte-identical on every run. Every file is capped at 512 KiB (`FILE_CAP`).
- **Exports for F2.** The module runs `main` only when it is the entry script, so F2 can import it.
  - `png(w, h, pixels, channels = 4)`: an 8-bit RGBA or RGB PNG with per-row filters chosen by the minimum-sum heuristic.
  - `wav(samples, sampleRate)`: mono 16-bit PCM; float samples are clamped to −1..1.
  - `glb(json, bin)`;
  - `box(sx, sy, sz)` → `{positions, normals, uvs, indices}`;
  - `checker(size, cell, a, b)`;
  - `writeAsset(dir, name, bytes)`;
  - `GlbBuilder` with:
    - `view(array, target)` and `accessor(array, type, target, bounds)`;
    - `primitive(geo, material)` and `mesh(name, primitives)`;
    - `material(def)`, `image(pngBytes)`, `sampler(def)` and `texture(image, sampler)`;
    - `node(def, root)`;
    - `animation(name, channels)`, where a channel is `{node, path: 'translation' | 'rotation' | 'scale', times: Float32Array, values: Float32Array, interpolation = 'LINEAR'}`;
    - `toGLB()`.
  - `GL` holds the glTF enum numbers. `MODES` is a `Map` of flag → `{dir, write(dir)}`.
- **F2's extension point.** F2 adds `--demos` with one `MODES.set('--demos', { dir: <default dir>, write: writeDemos })` directly below the unique line `// F2 adds its demo mode below this line (P6 Part C contract).`, plus its own functions. Nothing else changes.
- **F2 notes:**
  - Demo assets live under `internal/wasbas/examples/<demo>/assets/`. `* text=auto` detects them as binary, so they need no `.gitattributes` line.
  - Give glTF nodes names from `[A-Za-z0-9_]`, so `FindChild` names match without sanitising.

**C-C2 Device hooks** (C1, `gfx-webgl.js`). The Part 0 §7.1 semantics, plus CR-C4:
- `beginExternal()` also unbinds the vertex array.
- `endExternal()` also sets `blendEquation(FUNC_ADD)` and forgets the batch texture.
- `drawLayer` always covers the device's back buffer. Its `w` and `h` arguments are kept for the record only.
- The Canvas2D device has none of the four methods. B1's 73 rule (`typeof dev.context !== 'function'`) therefore holds for exactly that device.

**C-C3 `R.g3dRender`** (C2), beyond §7.3:
- `own(root, list)` and `viewCamera(camRec, w, h)` (CR-C2).
- `dispose(g)` frees everything `g.owned` holds, then re-adds the `g.geoCache` geometries.
  - It also frees the sky meshes, the environment target and the device's scene and output targets, and clears `scene.environment`.
  - The renderer, bloom pass, output quad and PMREM generator belong to the device and live as long as the page.
- Frame size: the device canvas, which equals `host.gfx.width × height` (CR-C1).

**C-C4 World semantics for G1/G3 and the F demos** (CR-C5):
- **Sun.** `WorldSun el, az, turbidity`: elevation in degrees above the horizon; azimuth in degrees clockwise from north (−Z) towards east (+X).
  - The sun direction is `(cos el · sin az, sin el, −cos el · cos az)`.
  - A directional light that matches it uses `RotateEntity light, -el, 180 - az, 0`.
  - three's `Sky` draws it with rayleigh 2, its default clouds (coverage 0.4) drifting in real seconds, and a sun disc that blooms.
  - The Sky's radiance is scaled by 0.1 (CR-C7): in linear light about 0.36 overhead at elevation 10° and 0.85 at 30°. Pair `WorldSun` with `CreateLight("directional", RGB(255, 236, 210), 3)` turned by the rule above, at exposure 1. The sky's light on the ground is then about half the direct sun at 10–30°: shadows are clearly darker but not black, and at 30–45° a sunlit surface shows about its own colour. Intensities 2.5–4 work.
- **Gradient sky.** `WorldSky top, horizon, ground` is a gradient dome. Its colours are sRGB hex, mixed in linear light.
- **Environment.** It exists only with `WorldSky` or `WorldSun`, and only on a GPU whose half-float multisampled target is complete. `WorldEnvironment` scales it (start 1).
- **Bloom.** `WorldBloom strength, radius (0–1), threshold`. The threshold is scene luminance in linear light before exposure. Only the part above it glows, at most 8 per pixel (CR-C7), so a sun disc or a metal glint gives a bounded glow. The pass adds about 9 × strength × the blurred excess; strength 0.3–0.6 suits most scenes. Under `WorldSun` use threshold 1.5 (the sky away from the sun stays below it up to about 40° elevation; the sun's aureole glows as a glare). With `WorldSky` or at night use 0.85–1. An `EntityEmissive` part glows when intensity × its colour's linear luminance is about 1 above the threshold (white: intensity ≥ 2.5 at 1.5). Particles are LDR: a spark adds at most its colour's luminance (≤ 1), so sparks glow only with a threshold ≤ 0.9 over a dark backdrop or where many overlap. Bloom needs the half-float path.
- **Exposure.** `WorldExposure` is the ACES exposure. Shadows use `PCFShadowMap` (soft in 0.186.1).
- **Particles.** Emitter sizes are metres. Particles are additive and fade in over the first 10 % of their life and out over the last 20 %. A textured emitter multiplies the texture, with image row 0 on top.
- **Point clouds.** `CreatePoints` size is screen pixels at any distance. They use normal blending and a soft round sprite.
- **Picking.** `EntityPickable 0` covers an entity's meshes down to the next entity that has its own handle.

**C-C5 `scripts/wasbas/test-g3d-unit.mjs`** (C3, C4):
- **Helpers** (inserted above the Part A marker line):
  - `G3D_FIXTURES`: the fixture directory;
  - `loadReal3d(files)`: loads `three-core.iife.js`, `three-loaders.iife.js` and the named runtime files with `vm`, each once, through `R.loadedScripts`;
  - `quietly(fn)`: awaits `fn` with `console.error` silenced.
- The import line and the marker line stay unchanged.
- The file prints `g3d unit: 7 checks OK` after C3 and `g3d unit: 8 checks OK` after C4.

**C-C6 `BUDGET_FILES`** (`scripts/test-wasbas.mjs`). After C4 the runtime part ends with these lines:
```js
  path.join(RUNTIME_DIR, 'gfx3d.js'),
  path.join(RUNTIME_DIR, 'physics.js'),
  path.join(RUNTIME_DIR, 'gfx3d-render.js'),
  path.join(RUNTIME_DIR, 'gfx3d-assets.js'),
  path.join(RUNTIME_DIR, 'gfx3d-fx.js'),
```

---

## Part 0 change requests

**Answers to Part B's two assumptions:**
1. **`context()`.** C1's WebGL2 device has `context()`. The Canvas2D device of `gfx2d.js` does not, so B1b's `no3d` check raises 73 exactly on the 2D device.
2. **Pick and project sizes.** `camera_pick` and `camera_project` pass `host.gfx.width` and `host.gfx.height`, and `gfx2d.js` always installs them.
   - The device canvas always has that size: `gfx2d.js` calls `dev.resize(g.width, g.height)` at install and at every `Screen`, and `gfx-webgl.js:481-488` sets `canvas.width/height`.
   - `frame` renders at the canvas size (CR-C1). `pick` and `project` build the same `viewCamera(cam, w, h)` from the sizes B passes, so a pick matches the drawn picture.

**Contract update applied:**
- Part C reads `g.world` only as the settings object.
- Part C never calls the matrix helper (`g.worldOf`). It reads `matrixWorld` through three directly, after `updateWorldMatrix(true, false)`.

**CR-C1: §7.2 step 3 takes the size from the device canvas.**
- Change: "resize the targets to `host.gfx.width × height`" becomes "resize the targets to the device canvas (`device.context().canvas.width × height`), which always equals `host.gfx.width × height`".
- Evidence:
  - `frame(g, camRec, device)` gets no host, and B.2 lists no host field on `g`.
  - The size rule itself is the one in answer 2 above.
- Reason: the same numbers, reached without a new parameter on B1's call site.

**CR-C2: §7.3 gains `R.g3dRender.own(root, list)` and `R.g3dRender.viewCamera(camRec, w, h)`.**
- Change, part 1: `parseMesh`, `createEmitter` and `createPoints` hand their geometries, materials and textures to `own(root, list)`.
  - `frame` and `dispose` move the queued resources whose `root` has a handle in `g.handleOf` into `g.owned`.
  - Resources whose root has no handle were never drawn, because their entity was freed or their run ended. They are freed at once.
- Change, part 2: `viewCamera` is the camera that `frame` renders with. `pick` and `project` (C4) use it too.
- Evidence:
  - B.2 says "`owned` (Set; C2's dispose frees them; C3 adds what it loads)".
  - But `parseMesh(bytes, ext)`, `createEmitter(max, texture)` and `createPoints(size)` (§7.3) get no `g`.
  - `CameraOrtho` (row 107) only stores `rec.ortho`. Picking an orthographic view needs the same orthographic camera the renderer uses.
- Reason: no signature in §7.3 changes, and no resource leaks.

**CR-C3: shadow defaults in B's `g.shadow` (`gfx3d-scene.js`, B1a Step 7).**
- Change: in B1a's File block, replace
```js
      light.shadow.bias = -0.0005;
      light.shadow.normalBias = 0.02;
```
with
```js
      // Depth bias of about 5 mm and a normal offset of 1.5 shadow texels for a directional light, whose box is 8r
      // deep; a PCF radius of 2 texels gives soft edges without acne (P6 Part C, CR-C3).
      const directional = rec.light === 'directional';
      light.shadow.bias = directional ? -0.005 / (8 * r) : -0.0005;
      light.shadow.normalBias = directional ? (3 * r) / size : 0.02;
      light.shadow.radius = 2;
```
- Evidence:
  - B's directional shadow camera spans `near −4r` to `far 4r`, so a bias of −0.0005 in normalized depth is 0.0005 × 8r. That is 8 cm at the default range of 20, which lifts shadows off contact points such as domino feet and marbles (peter-panning).
  - In 0.186.1 `PCFShadowMap` takes 5 Vogel-disk hardware-PCF taps scaled by `shadow.radius` texels (`shadowmap_pars_fragment.glsl.js:150-182`). Radius 2 is soft without visible noise.
  - `PCFSoftShadowMap` is removed and warns (`WebGLShadowMap.js:89-104`).
- Reason: the quality bar asks for soft shadows without acne. B owns the file, so the coordinator applies this to B1a's text. If rejected, shadows still work with B's values.

**CR-C4: the hooks do slightly more than the §7.1 list.**
- Change:
  - `beginExternal()` also calls `bindVertexArray(null)`.
  - `endExternal()` also calls `blendEquation(FUNC_ADD)` and sets the batch texture to none.
  - `drawLayer` covers the whole back buffer whatever `w` and `h` say.
- Evidence: `WebGLBindingStates.reset()` (`:625-635`) binds the default VAO only when three's current state is not already the default one. After `endExternal` re-binds the device VAO, three's next index upload (`ELEMENT_ARRAY_BUFFER` is VAO state) would otherwise land in the device's VAO.
- Reason: robustness at the cost of two GL calls per frame.

**CR-C5: semantics §5.1 and §7 leave open.**
- Change: the eight rules of C-C4 become part of §7.
- Evidence:
  - The sun azimuth origin is unspecified.
  - `PointsMaterial` size attenuation scales by the renderer's construction-time height, `materials.refreshMaterialUniforms(…, _height, …)` at `WebGLRenderer.js:2776`. The renderer is never resized (§7.2), so attenuated cloud sizes would be wrong. Clouds therefore use pixels.
  - GLTFLoader renames nodes with `PropertyBinding.sanitizeNodeName` (`PropertyBinding.js:185-189`: whitespace becomes `_`, and `[].:/` are removed). `FindChild` therefore also matches that form.
- Reason: G1 and G3 document them, and F's demos rely on them.

**CR-C6: `.gitattributes` gains `internal/wasbas/testdata/g3d/*.glb binary`.**
- Evidence: `.gitattributes:152` sets `internal/wasbas/testdata/** text eol=lf`. Git would then treat a GLB as text and rewrite CR LF byte pairs on commit. `:156` already marks `documentation/wasbas-manual/assets/*.png binary` the same way.
- Reason: fixture bytes must stay exact. The file is outside §3's Part C list; C3 edits only this one line block.

---

### Task C1: WebGL2 device hooks for an external renderer

**Batch:** 5.

**Files:**
- Modify: `ui/js/wasbas/runtime/gfx-webgl.js`.
- Test: `scripts/wasbas/test-runtime-unit.mjs` (one new check; one existing check fixed).

**Minimal tests** (§13 C1): with `fakeGLCanvas`, after `beginExternal` and foreign GL calls, `endExternal` rebinds the program, VAO, buffer and back framebuffer. The same check confirms that `drawLayer` draws the given texture at once.

**Fix what you break:** "createGfxDevice falls back to the 2D device …" (`test-runtime-unit.mjs:784-802`) compares the key sets of the 2D and WebGL devices. The WebGL device now has four more methods, so Step 1 makes that comparison ignore `EXTERNAL_HOOKS`. The 2D device keeps exactly 18 methods.

- [ ] **Step 1: Precondition, then add the failing check**

```bash
git status --short -- ui/js/wasbas/runtime/gfx-webgl.js scripts/wasbas/test-runtime-unit.mjs
```
Expected: no output. Otherwise stop and report: `commit-paths.sh` would commit foreign changes.

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
// fakeGLCanvas returns a canvas of a tiny fake document and the drawArrays calls of its WebGL2 context, each with the
// texture bound at that time. The context answers every GL constant with a number of its own, every create* and get*
// call with a fresh object (getParameter with 4), the status queries with success and any other call with nothing.
// With webgl2 false, getContext('webgl2') gives null; getContext('2d') always gives an empty object.
function fakeGLCanvas(webgl2) {
  const draws = [];
```
New:
```js
// EXTERNAL_HOOKS are the WebGL2 device's methods for an external renderer (P6 Part 0 §7.1); the 2D device has none.
const EXTERNAL_HOOKS = ['beginExternal', 'context', 'drawLayer', 'endExternal'];

// fakeGLCanvas returns a canvas of a tiny fake document, the drawArrays calls of its WebGL2 context, each with the
// texture bound at that time, every other call as {name, args, ret} (calls) and the context itself (gl). The context
// answers every GL constant with a number of its own, every create* and get* call with a fresh object (getParameter
// with 4), the status queries with success and any other call with nothing.
// With webgl2 false, getContext('webgl2') gives null; getContext('2d') always gives an empty object.
function fakeGLCanvas(webgl2) {
  const draws = [];
  const calls = [];
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
      return /^(create|get)/.test(name) ? () => ({ name }) : () => {};
```
New:
```js
      const made = /^(create|get)/.test(name);
      return (...args) => {
        const ret = made ? { name } : undefined;
        calls.push({ name, args, ret });
        return ret;
      };
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
  return { canvas, draws };
}
```
New:
```js
  return { canvas, draws, calls, gl };
}
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
    assert.deepEqual(Object.keys(got.device).sort(), Object.keys(webgl.device).sort(), mode + ': the same 18 methods');
```
New:
```js
    assert.deepEqual(Object.keys(got.device).sort(), Object.keys(webgl.device).filter((k) => !EXTERNAL_HOOKS.includes(k)).sort(), mode + ': the same 18 methods besides the external hooks');
```

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('loadRuntime loads the runtime files once; each except the WebGL2 device registers its module in load order', () => {
```
New:
```js
check('gfx-webgl: endExternal restores program, vertex array, buffer, back buffer and blending after foreign GL calls; drawLayer draws at once (P6 C1)', () => {
  const { canvas, draws, calls, gl } = fakeGLCanvas(true);
  const dev = R.createWebGLDevice(canvas);
  assert.equal(dev.context(), gl);
  const made = (name) => calls.find((c) => c.name === name).ret;
  const program = made('createProgram');
  const vao = made('createVertexArray');
  const vbo = made('createBuffer');
  const back = made('createFramebuffer');
  dev.rect(0, 0, 4, 4, 0x00ff00, true);
  dev.beginExternal();
  assert.equal(draws.length, 1, 'beginExternal draws the pending batch');
  gl.useProgram(null);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  const from = calls.length;
  dev.endExternal();
  const after = calls.slice(from);
  const has = (name, ...args) => after.some((c) => c.name === name && args.every((a, i) => c.args[i] === a));
  assert.ok(has('useProgram', program), 'the device program');
  assert.ok(has('bindVertexArray', vao), 'the device vertex array');
  assert.ok(has('bindBuffer', gl.ARRAY_BUFFER, vbo), 'the device vertex buffer');
  assert.ok(has('bindFramebuffer', gl.FRAMEBUFFER, back), 'the back buffer');
  assert.ok(has('viewport', 0, 0, 640, 360), 'the screen viewport');
  assert.ok(has('enable', gl.BLEND) && has('disable', gl.DEPTH_TEST), 'blending on, depth test off');
  const layer = { name: 'three target texture' };
  dev.drawLayer(layer, 640, 360);
  assert.deepEqual(draws.at(-1), { texture: layer, count: 6 }, 'one quad of the layer texture, drawn at once');
});

check('loadRuntime loads the runtime files once; each except the WebGL2 device registers its module in load order', () => {
```

- [ ] **Step 2: Run the test and see it fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs; echo "exit $?"
```
Expected:
- `FAIL gfx-webgl: endExternal restores program, …` with `dev.context is not a function`;
- then `wasbas runtime unit: 1 of <n> checks failed` and `exit 1`.
- The fallback check already passes: the filter removes nothing yet.

- [ ] **Step 3: Impact check for `createWebGLDevice`, `build` and `fakeGLCanvas`**

```bash
for s in createWebGLDevice build fakeGLCanvas; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- `createWebGLDevice` is a §14 hot spot. Its callers are `createGfxDevice` (`gfx-webgl.js`) and `test-runtime-unit.mjs`.
- `build` is an ambiguous name (§14). Judge only the `gfx-webgl.js` entry: it is a closure of `createWebGLDevice`, so UNKNOWN is expected.
- `fakeGLCanvas` is used only in `test-runtime-unit.mjs`.
- On HIGH or CRITICAL for these entries: stop and report.
- On UNKNOWN or ambiguous: confirm and go on.
```bash
git grep -n -w -E "createWebGLDevice|fakeGLCanvas" -- ui/js scripts
git grep -n "build()" -- ui/js/wasbas/runtime/gfx-webgl.js
```
Expected:
- The first command shows `createWebGLDevice` in `gfx-webgl.js` (definition, the `createGfxDevice` call, the export) and in `test-runtime-unit.mjs`, and `fakeGLCanvas` only in `test-runtime-unit.mjs`.
- The second command shows three lines: the definition, the call at creation and the call in the restore listener.

- [ ] **Step 4: Implement the hooks**

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
//     {device, kind: 'webgl2' | '2d', canvas}.
(function () {
```
New:
```js
//     {device, kind: 'webgl2' | '2d', canvas}.
//   - P6 (P6 Part 0 §7.1): the WebGL2 device also lends its context to three's WebGLRenderer (gfx3d-render.js).
//     context() gives it; beginExternal() draws the batch and unbinds the vertex array; endExternal() restores the
//     device's GL state; drawLayer(tex, w, h) draws a foreign texture over the whole back buffer at once.
(function () {
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
    let scratch = new Uint8Array(0);
```
New:
```js
    let scratch = new Uint8Array(0);
    // layer is the image token that drawLayer points at a foreign texture for one draw.
    const layer = { held: { tex: null, ref: null }, w: 0, h: 0, pixels: null };
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
      gl.bindVertexArray(gl.createVertexArray());
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
```
New:
```js
      const vao = gl.createVertexArray();
      const vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
      gpu = {
        size: gl.getUniformLocation(program, 'u_size'),
```
New:
```js
      gpu = {
        program: program,
        vao: vao,
        vbo: vbo,
        size: gl.getUniformLocation(program, 'u_size'),
```

Edit: `ui/js/wasbas/runtime/gfx-webgl.js`
Old:
```js
      decodeImage: function (bytes) {
        if (!decoder) decoder = R.createCanvasDevice(doc.createElement('canvas'));
        return decoder.decodeImage(bytes);
      },
```
New:
```js
      decodeImage: function (bytes) {
        if (!decoder) decoder = R.createCanvasDevice(doc.createElement('canvas'));
        return decoder.decodeImage(bytes);
      },
      // context is the WebGL2 context an external renderer may use, or null while it is lost (P6 Part 0 §7.1).
      context: function () {
        return lost ? null : gl;
      },
      // beginExternal draws the batch; the caller may then change any GL state. The vertex array is unbound, so the
      // caller's buffer uploads never touch the device's (P6 Part C, CR-C4).
      beginExternal: function () {
        if (lost) return;
        flush();
        gl.bindVertexArray(null);
      },
      // endExternal restores the state the device's draws rely on, so the next 2D draw works unchanged.
      endExternal: function () {
        if (lost) return;
        gl.useProgram(gpu.program);
        gl.bindVertexArray(gpu.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.vbo);
        gl.activeTexture(gl.TEXTURE0);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.STENCIL_TEST);
        gl.colorMask(true, true, true, true);
        glBlend = -1;
        batchTex = null;
        gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.back);
        gl.viewport(0, 0, w, h);
      },
      // drawLayer draws the WebGLTexture tex (lw x lh, origin bottom-left, display-ready sRGB bytes) over the whole
      // back buffer: no 2D camera, white, blend mode 0, drawn at once. v runs from 1 at the top to 0 at the bottom.
      drawLayer: function (tex, lw, lh) {
        if (lost || !tex) return;
        flush();
        layer.held.tex = tex;
        layer.w = lw;
        layer.h = lh;
        batchTex = layer;
        batchBlend = 0;
        quad(0, 0, w, 0, w, h, 0, h, 0, 1, 1, 0, premul(0xffffff, 1));
        flush();
        layer.held.tex = null;
        batchTex = null;
      },
```

- [ ] **Step 5: Run the tests and see them pass**

```bash
node scripts/wasbas/test-runtime-unit.mjs && node scripts/wasbas/test-runner-unit.mjs && wc -l ui/js/wasbas/runtime/gfx-webgl.js
```
Expected:
- `wasbas runtime unit: <n> checks OK`, one more check than before C1;
- `wasbas runner unit: <m> checks OK`;
- about 735 lines for `gfx-webgl.js`, below 1,100.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): WebGL2 device hooks for an external renderer" -- ui/js/wasbas/runtime/gfx-webgl.js scripts/wasbas/test-runtime-unit.mjs
```
Expected: detect-changes shows `createWebGLDevice`, `build` and `fakeGLCanvas` changed; PARTIAL is expected because of foreign dirty files. The helper prints the new commit.

### Task C2: Render pipeline and run-end dispose

**Batch:** 6 ★ (first task of the batch).

**Files:**
- Create: `ui/js/wasbas/runtime/gfx3d-render.js`.
- Modify: `ui/js/wasbas/runtime/runner.js`, `scripts/test-wasbas.mjs`.

**Minimal tests** (§13 C2): no Node test; E1 and the batch-6 smoke cover the pipeline. This task runs only:
- a one-off load check of the new file in Node (not committed);
- the existing runner checks, which must stay green with the new `finish`/`drop` lines.

**Fix what you break:** nothing breaks. `disposeG3d` does nothing for hosts without `host.g3d`, and no existing runner test makes one.

- [ ] **Step 1: Precondition**

```bash
git status --short -- ui/js/wasbas/runtime/gfx3d-render.js ui/js/wasbas/runtime/runner.js scripts/test-wasbas.mjs
git grep -n "path.join(RUNTIME_DIR, 'physics.js')," -- scripts/test-wasbas.mjs
```
Expected:
- The first command prints nothing. Otherwise stop and report.
- The second prints exactly one line (B2 added it). If it prints none, B2 has not landed: stop and report.

- [ ] **Step 2: Impact check for `finish`, `drop` and `BUDGET_FILES`**

```bash
for s in finish drop BUDGET_FILES; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- `finish` and `drop` are ambiguous names (§14). Judge only the entries in `ui/js/wasbas/runtime/runner.js`. They are closures of `createRunnerSession`, so UNKNOWN is expected.
- `BUDGET_FILES` is used only by `checkLineBudget`.
- On HIGH or CRITICAL for these entries: stop and report.
- On UNKNOWN or ambiguous: confirm and go on.
```bash
git grep -n -w -E "finish|drop" -- ui/js/wasbas/runtime/runner.js
git grep -n -w BUDGET_FILES -- scripts/test-wasbas.mjs
```
Expected:
- The first command shows uses only inside `runner.js`.
- The second shows the definition and the loop in `checkLineBudget`.

- [ ] **Step 3: Create the render module**

File: `ui/js/wasbas/runtime/gfx3d-render.js`
```js
// WasBas real 3D render pipeline (P6 Part 0 §7.2, P6-7). Classic script, loaded on demand for the real runtime only,
// after three-core.iife.js, gfx3d-scene.js and gfx3d.js. It touches no DOM at load time. R.g3dRender:
//   - frame(g, camRec, device) draws one RenderWorld picture of the scene record g (host.g3d) through the camera
//     record camRec. One three WebGLRenderer per device works on the device's own WebGL2 context (gfx-webgl.js,
//     Part 0 §7.1) and is never resized. The scene goes into a 4x multisampled HalfFloat target (UnsignedByte
//     without EXT_color_buffer_float), bloom (UnrealBloomPass) adds to that target when its strength is above 0,
//     and three's OutputShader (ACES filmic, exposure, sRGB) writes an RGBA8 target. The device draws that texture
//     as one full-screen layer. renderer.resetState() runs before and after the three work.
//   - The backdrop is a gradient dome (WorldSky) or three's Sky with the WorldSun direction, on the far plane. A twin
//     without the sun disc becomes the environment map through PMREMGenerator, so PBR metals reflect the sky. The
//     map is rebuilt when the sky changes or the context comes back.
//   - own(root, list) takes GPU resources made outside a frame (loaded meshes, emitters, point clouds). frame and
//     dispose move those whose root has a handle into g.owned and free the rest (P6 Part C, CR-C2).
//   - viewCamera(camRec, w, h) is the three camera a camera record draws with on a w x h screen: its perspective
//     camera, or an orthographic twin for CameraOrtho. Picking and projection (gfx3d-fx.js) use it too.
//   - dispose(g) frees the geometries, materials, textures, sky, environment and render targets of a run.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const MSAA_SAMPLES = 4;
  const ENV_SIZE = 256;
  const ENV_NEAR = 0.1;
  const ENV_FAR = 100;
  const SKY_RAYLEIGH = 2;
  const D2R = Math.PI / 180;

  // The dome is a box centred on the camera, so its local position is the view direction. z = w puts every fragment
  // on the far plane, behind all geometry, as three's Sky does.
  const DOME_VERTEX = [
    'varying vec3 vDir;',
    'void main() {',
    '  vDir = position;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position.z = gl_Position.w;',
    '}',
  ].join('\n');

  // The colours are linear; the horizon blends into the top above and into the ground below.
  const DOME_FRAGMENT = [
    'uniform vec3 topColor;',
    'uniform vec3 horizonColor;',
    'uniform vec3 groundColor;',
    'varying vec3 vDir;',
    'void main() {',
    '  float y = normalize(vDir).y;',
    '  vec3 c = y >= 0.0 ? mix(horizonColor, topColor, pow(y, 0.6)) : mix(horizonColor, groundColor, pow(-y, 0.4));',
    '  gl_FragColor = vec4(c, 1.0);',
    '}',
  ].join('\n');

  // devices maps a device to its renderer and targets, worlds a scene record to its sky and environment, orthos a
  // camera record to its orthographic twin. pending holds the resources of own() until a frame adopts them.
  const devices = new WeakMap();
  const worlds = new WeakMap();
  const orthos = new WeakMap();
  let pending = [];

  // viewCamera returns the camera of camRec for a w x h picture, with its world matrix current. A perspective camera
  // takes the picture's aspect; CameraOrtho (camRec.ortho > 0, the visible height in metres) uses an orthographic
  // twin at the same pose and range.
  function viewCamera(camRec, w, h) {
    const THREE = globalThis.WasBasThree;
    const cam = camRec.obj;
    const aspect = w / h;
    cam.updateWorldMatrix(true, false);
    if (!(camRec.ortho > 0)) {
      if (cam.isPerspectiveCamera && cam.aspect !== aspect) {
        cam.aspect = aspect;
        cam.updateProjectionMatrix();
      }
      return cam;
    }
    let ortho = orthos.get(camRec);
    if (!ortho) {
      ortho = new THREE.OrthographicCamera();
      orthos.set(camRec, ortho);
    }
    const half = camRec.ortho / 2;
    ortho.left = -half * aspect;
    ortho.right = half * aspect;
    ortho.top = half;
    ortho.bottom = -half;
    ortho.near = cam.near;
    ortho.far = cam.far;
    ortho.updateProjectionMatrix();
    cam.matrixWorld.decompose(ortho.position, ortho.quaternion, ortho.scale);
    ortho.updateMatrixWorld(true);
    return ortho;
  }

  // own queues the GPU resources (geometries, materials, textures) of an object made outside a frame.
  function own(root, list) {
    pending.push({ root: root, list: list });
  }

  // free disposes a resource; a texture also closes its ImageBitmap (GLTFLoader's browser images).
  function free(res) {
    if (res.isTexture && res.image && typeof res.image.close === 'function') res.image.close();
    res.dispose();
  }

  // adopt moves the queued resources whose root has a handle in g into g.owned. The others were never drawn (their
  // entity was freed, or their run ended) and are freed now.
  function adopt(g) {
    if (pending.length === 0) return;
    const queued = pending;
    pending = [];
    for (const item of queued) {
      const mine = g.handleOf.has(item.root);
      for (const res of item.list) {
        if (mine) g.owned.add(res);
        else free(res);
      }
    }
  }

  // deviceState returns the renderer and targets of device, made on its current context. The renderer is created
  // inside beginExternal, because its constructor changes GL state.
  function deviceState(THREE, device, gl) {
    let ds = devices.get(device);
    if (ds && ds.gl === gl) return ds;
    const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl, antialias: false });
    renderer.shadowMap.type = THREE.PCFShadowMap;
    ds = {
      gl: gl,
      renderer: renderer,
      half: renderer.extensions.has('EXT_color_buffer_float'),
      restored: 0,
      sceneRT: null,
      outRT: null,
      bloom: null,
      bloomW: 0,
      bloomH: 0,
      outQuad: null,
      pmrem: null,
    };
    const state = ds;
    gl.canvas.addEventListener('webglcontextrestored', function () {
      state.restored++;
    });
    devices.set(device, ds);
    return ds;
  }

  // sceneTarget makes the scene target: HalfFloat with 4x MSAA, else UnsignedByte with 4x, else UnsignedByte without
  // multisampling, whichever framebuffer is complete first on this GPU. Leaving HalfFloat turns bloom and the
  // environment off for the device.
  function sceneTarget(THREE, ds, w, h) {
    const gl = ds.gl;
    const configs = [[THREE.UnsignedByteType, MSAA_SAMPLES], [THREE.UnsignedByteType, 0]];
    if (ds.half) configs.unshift([THREE.HalfFloatType, MSAA_SAMPLES]);
    for (let i = 0; i < configs.length; i++) {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: configs[i][0], samples: configs[i][1], resolveDepthBuffer: false });
      ds.renderer.setRenderTarget(rt);
      if (i === configs.length - 1 || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        if (configs[i][0] !== THREE.HalfFloatType) ds.half = false;
        return rt;
      }
      rt.dispose();
    }
    return null;
  }

  // targets gives the scene and output targets the size w x h.
  function targets(THREE, ds, w, h) {
    if (!ds.sceneRT) {
      ds.sceneRT = sceneTarget(THREE, ds, w, h);
      ds.outRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
    } else if (ds.sceneRT.width !== w || ds.sceneRT.height !== h) {
      ds.sceneRT.setSize(w, h);
      ds.outRT.setSize(w, h);
    }
  }

  // worldState returns g's sky meshes and environment state.
  function worldState(THREE, g, device) {
    let gs = worlds.get(g);
    if (!gs) {
      gs = {
        device: device,
        start: device.now(),
        view: { sun: null, dome: null },
        env: { sun: null, dome: null },
        envScene: new THREE.Scene(),
        envRT: null,
        envKey: '',
        shadows: false,
      };
      worlds.set(g, gs);
    }
    gs.device = device;
    return gs;
  }

  // sunDirection writes the unit vector towards the sun: elevation above the horizon, azimuth clockwise from north
  // (-Z) towards east (+X), both in degrees (P6 Part C, CR-C5).
  function sunDirection(sun, out) {
    const el = sun.elevation * D2R;
    const az = sun.azimuth * D2R;
    return out.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
  }

  function makeDome(THREE, depthTest) {
    const material = new THREE.ShaderMaterial({
      name: 'WasBasSkyDome',
      uniforms: {
        topColor: { value: new THREE.Color() },
        horizonColor: { value: new THREE.Color() },
        groundColor: { value: new THREE.Color() },
      },
      vertexShader: DOME_VERTEX,
      fragmentShader: DOME_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: depthTest,
    });
    const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
    dome.frustumCulled = false;
    return dome;
  }

  function makeSun(THREE, depthTest) {
    const sky = new THREE.Sky();
    sky.material.depthTest = depthTest;
    sky.material.uniforms.rayleigh.value = SKY_RAYLEIGH;
    sky.frustumCulled = false;
    return sky;
  }

  // skyMesh returns the backdrop for the world settings with its uniforms set, or null without a sky. The twin is
  // the environment copy: no sun disc and no depth test, because PMREMGenerator never clears its depth.
  function skyMesh(THREE, gs, world, twin) {
    const slot = twin ? gs.env : gs.view;
    if (world.sun) {
      if (!slot.sun) slot.sun = makeSun(THREE, !twin);
      const u = slot.sun.material.uniforms;
      sunDirection(world.sun, u.sunPosition.value);
      u.turbidity.value = world.sun.turbidity;
      u.showSunDisc.value = twin ? 0 : 1;
      return slot.sun;
    }
    if (world.sky) {
      if (!slot.dome) slot.dome = makeDome(THREE, !twin);
      const u = slot.dome.material.uniforms;
      u.topColor.value.setHex(world.sky.top);
      u.horizonColor.value.setHex(world.sky.horizon);
      u.groundColor.value.setHex(world.sky.ground);
      return slot.dome;
    }
    return null;
  }

  // environment rebuilds the PMREM of the sky twin when the sky settings change or the context came back, and sets
  // scene.environment and its intensity. Without a sky or half floats there is no environment.
  function environment(THREE, g, gs, ds) {
    const world = g.world;
    const key = ds.half && (world.sun || world.sky) ? world.version + ':' + ds.restored : '';
    if (key !== gs.envKey) {
      gs.envKey = key;
      if (gs.envRT) {
        gs.envRT.dispose();
        gs.envRT = null;
      }
      if (key) {
        if (!ds.pmrem) ds.pmrem = new THREE.PMREMGenerator(ds.renderer);
        gs.envScene.clear();
        gs.envScene.add(skyMesh(THREE, gs, world, true));
        gs.envRT = ds.pmrem.fromScene(gs.envScene, 0, ENV_NEAR, ENV_FAR, { size: ENV_SIZE });
      }
    }
    g.scene.environment = gs.envRT ? gs.envRT.texture : null;
    g.scene.environmentIntensity = world.environment;
  }

  // shadows switches the shadow map; a switch recompiles every material of the scene.
  function shadows(g, gs, renderer) {
    const on = !!g.world.shadows;
    renderer.shadowMap.enabled = on;
    if (gs.shadows === on) return;
    gs.shadows = on;
    g.scene.traverse(function (o) {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.needsUpdate = true;
    });
  }

  // bloom adds UnrealBloomPass's glow of the bright parts to the scene target itself.
  function bloom(THREE, ds, settings, w, h) {
    if (!ds.bloom) {
      ds.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), settings.strength, settings.radius, settings.threshold);
    } else if (ds.bloomW !== w || ds.bloomH !== h) {
      ds.bloom.setSize(w, h);
    }
    ds.bloomW = w;
    ds.bloomH = h;
    ds.bloom.strength = settings.strength;
    ds.bloom.radius = settings.radius;
    ds.bloom.threshold = settings.threshold;
    ds.bloom.render(ds.renderer, null, ds.sceneRT, 0, false);
  }

  // output tone maps the scene target (ACES filmic at the exposure) and encodes sRGB into the output target, as
  // three's OutputPass does.
  function output(THREE, ds, exposure) {
    if (!ds.outQuad) {
      const material = new THREE.RawShaderMaterial({
        name: 'WasBasOutput',
        uniforms: THREE.UniformsUtils.clone(THREE.OutputShader.uniforms),
        vertexShader: THREE.OutputShader.vertexShader,
        fragmentShader: THREE.OutputShader.fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
      material.defines = { ACES_FILMIC_TONE_MAPPING: '', SRGB_TRANSFER: '' };
      ds.outQuad = new THREE.FullScreenQuad(material);
    }
    const u = ds.outQuad.material.uniforms;
    u.tDiffuse.value = ds.sceneRT.texture;
    u.toneMappingExposure.value = exposure;
    ds.renderer.toneMappingExposure = exposure;
    ds.renderer.setRenderTarget(ds.outRT);
    ds.outQuad.render(ds.renderer);
  }

  // frame draws g through camRec on device (Part 0 §7.2): nothing while the context is lost.
  function frame(g, camRec, device) {
    const gl = device.context();
    if (!gl) return;
    const THREE = g.three;
    const w = Math.max(1, gl.canvas.width | 0);
    const h = Math.max(1, gl.canvas.height | 0);
    let ds = null;
    device.beginExternal();
    try {
      ds = deviceState(THREE, device, gl);
      const renderer = ds.renderer;
      renderer.resetState();
      adopt(g);
      targets(THREE, ds, w, h);
      const gs = worldState(THREE, g, device);
      const world = g.world;
      const cam = viewCamera(camRec, w, h);
      renderer.setClearColor(world.clearColor, 1);
      shadows(g, gs, renderer);
      environment(THREE, g, gs, ds);
      const backdrop = skyMesh(THREE, gs, world, false);
      if (backdrop) {
        backdrop.position.setFromMatrixPosition(cam.matrixWorld);
        if (backdrop.isSky) backdrop.material.uniforms.time.value = (device.now() - gs.start) / 1000;
        g.scene.add(backdrop);
      }
      try {
        renderer.setRenderTarget(ds.sceneRT);
        renderer.render(g.scene, cam);
      } finally {
        if (backdrop) g.scene.remove(backdrop);
      }
      if (ds.half && world.bloom.strength > 0) bloom(THREE, ds, world.bloom, w, h);
      output(THREE, ds, world.exposure);
    } finally {
      if (ds) ds.renderer.resetState();
      device.endExternal();
    }
    const tex = ds.renderer.properties.get(ds.outRT.texture).__webglTexture;
    if (tex) device.drawLayer(tex, w, h);
  }

  function freeSky(slot) {
    for (const key of ['sun', 'dome']) {
      const mesh = slot[key];
      if (!mesh) continue;
      mesh.geometry.dispose();
      mesh.material.dispose();
      slot[key] = null;
    }
  }

  // dispose frees g's resources (ClearWorld, run end, drop). The shared primitive geometries stay owned: they are
  // uploaded again when a later primitive uses them. The device keeps its renderer, bloom pass and output quad.
  function dispose(g) {
    const gs = worlds.get(g) || null;
    const device = gs ? gs.device : null;
    const ds = device ? devices.get(device) || null : null;
    const live = !!(ds && device.context());
    if (live) {
      device.beginExternal();
      ds.renderer.resetState();
    }
    try {
      adopt(g);
      for (const res of g.owned) free(res);
      g.owned.clear();
      for (const geo of g.geoCache.values()) g.owned.add(geo);
      g.scene.environment = null;
      if (gs) {
        if (gs.envRT) gs.envRT.dispose();
        freeSky(gs.view);
        freeSky(gs.env);
        worlds.delete(g);
      }
      if (ds) {
        if (ds.sceneRT) ds.sceneRT.dispose();
        if (ds.outRT) ds.outRT.dispose();
        ds.sceneRT = null;
        ds.outRT = null;
        ds.renderer.renderLists.dispose();
      }
    } finally {
      if (live) {
        ds.renderer.resetState();
        device.endExternal();
      }
    }
  }

  R.g3dRender = { frame: frame, dispose: dispose, own: own, viewCamera: viewCamera };
})();
```

The three APIs used, checked against `node_modules/three` 0.186.1:
- **WebGLRenderer:**
  - constructor `canvas`/`context`/`antialias` at `src/renderers/WebGLRenderer.js:72-106`;
  - `extensions` at `:504`, `properties` at `:512`, `renderLists` at `:520`, `shadowMap` at `:530`;
  - render targets use the working colour space without tone mapping (`:2378`, `:2387-2397`);
  - `envMapIntensity` comes from `scene.environmentIntensity` (`:2736-2740`);
  - `setRenderTarget` at `:2934`; `resetState` at `:3624-3633`.
- **Render targets:** `RenderTarget` options `samples`, `type`, `resolveDepthBuffer`, `depthBuffer` at `src/core/RenderTarget.js:58-76`; `setSize` at `:365`.
- **Internals:**
  - `__webglTexture` at `src/renderers/webgl/WebGLTextures.js:2031-2033`;
  - the MSAA blit and no invalidation at `:2278` and `:10`.
- **PMREM:** `PMREMGenerator.fromScene(scene, sigma, near, far, {size})` at `src/extras/PMREMGenerator.js:107-139`. Its background box and no depth clear are at `:341-439`, which is why the twin has no depth test.
- **Sky:** `Sky` uniforms `turbidity`, `rayleigh`, `sunPosition`, `showSunDisc` and `time` at `examples/jsm/objects/Sky.js:75-91`; `gl_Position.z = gl_Position.w` at `:146`.
- **Output:** `OutputShader` uniforms and defines at `examples/jsm/shaders/OutputShader.js:19-97`. The `RawShaderMaterial` pattern follows `OutputPass.js:63-68`, `:97-116`.
- **Bloom:** `UnrealBloomPass(resolution, strength, radius, threshold)` at `examples/jsm/postprocessing/UnrealBloomPass.js:46`; `setSize` at `:250`; additive blend into `readBuffer` when not rendering to screen at `:282-375`.
- **Quad:** `FullScreenQuad` at `examples/jsm/postprocessing/Pass.js:138-189`.
- **Shadows:** `PCFShadowMap` is the supported soft type (`WebGLShadowMap.js:89-104`).

- [ ] **Step 4: Free the run's 3D resources in the runner**

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
      if (r.host && r.host.storage) r.host.storage.closeAll();
      postStore(r, true);
```
New:
```js
      if (r.host && r.host.storage) r.host.storage.closeAll();
      disposeG3d(r);
      postStore(r, true);
```

Edit: `ui/js/wasbas/runtime/runner.js`
Old:
```js
    // drop ends a run without wb:exit: a new wb:run replaces it silently.
    function drop(r) {
      if (!r || r.ended) return;
      r.ended = true;
      cancelPending(r);
      if (r.host) r.host.requestStop();
    }
```
New:
```js
    // disposeG3d frees the GPU resources of the run's real 3D scene (P6 Part 0 §7.2) when the run ends and when a new
    // run drops it. A failure here never keeps the run from ending.
    function disposeG3d(r) {
      const g = r.host ? r.host.g3d : null;
      if (!g || g.model || !R.g3dRender) return;
      try {
        R.g3dRender.dispose(g);
      } catch (err) {
        console.warn('wasbas: freeing the 3D scene failed', err);
      }
    }

    // drop ends a run without wb:exit: a new wb:run replaces it silently.
    function drop(r) {
      if (!r || r.ended) return;
      r.ended = true;
      cancelPending(r);
      if (r.host) {
        r.host.requestStop();
        disposeG3d(r);
      }
    }
```

- [ ] **Step 5: Put the module under the line budget**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(RUNTIME_DIR, 'physics.js'),
```
New:
```js
  path.join(RUNTIME_DIR, 'physics.js'),
  path.join(RUNTIME_DIR, 'gfx3d-render.js'),
```

- [ ] **Step 6: Run the load check and the existing tests**

A one-off load check (not committed). It loads the module in Node and checks its exports and both `viewCamera` branches:
```bash
node --input-type=module -e "import vm from 'node:vm'; import { readFileSync } from 'node:fs'; for (const f of ['ui/js/vendor/wasbas/three-core.iife.js', 'ui/js/wasbas/runtime/gfx3d-render.js']) vm.runInThisContext(readFileSync(f, 'utf8'), { filename: f }); const r = globalThis.WasBasRuntime.g3dRender; const cam = new WasBasThree.PerspectiveCamera(60, 1, 0.1, 100); console.log(Object.keys(r).join(' '), r.viewCamera({ obj: cam, ortho: 0 }, 640, 360) === cam, cam.aspect.toFixed(3), r.viewCamera({ obj: cam, ortho: 4 }, 640, 360).isOrthographicCamera);"
```
Expected: `frame dispose own viewCamera true 1.778 true`, with exit 0.

```bash
node scripts/wasbas/test-g3d-unit.mjs && node scripts/wasbas/test-runner-unit.mjs && node --check scripts/test-wasbas.mjs && wc -l ui/js/wasbas/runtime/gfx3d-render.js ui/js/wasbas/runtime/runner.js
```
Expected:
- `g3d unit: 6 checks OK`, then `wasbas runner unit: <n> checks OK`, with the same counts as before.
- `wc` shows about 440 lines for `gfx3d-render.js` and `runner.js` below 1,100.
- The full `npm run test:wasbas` runs at the end of batch 6 (§13).

- [ ] **Step 7: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): three render pipeline on the WebGL2 device; run-end dispose" -- ui/js/wasbas/runtime/gfx3d-render.js ui/js/wasbas/runtime/runner.js scripts/test-wasbas.mjs
```
Expected: detect-changes shows `finish`, `drop` and `BUDGET_FILES` changed, and the new `disposeG3d`; PARTIAL is expected. The helper prints the new commit.

### Task C3: Loaders, textures, animation and the asset generator

**Batch:** 6 ★ (second task).

**Files:**
- Create: `scripts/wasbas/make-g3d-assets.mjs`.
- Create: `ui/js/wasbas/runtime/gfx3d-assets.js`.
- Generate: `internal/wasbas/testdata/g3d/lit-cube.glb` and `internal/wasbas/testdata/g3d/draco-required.glb` (never as File blocks).
- Modify: `.gitattributes` (CR-C6), `scripts/wasbas/test-g3d-unit.mjs`, `scripts/test-wasbas.mjs`.
- Test: `scripts/wasbas/test-g3d-unit.mjs`.

**Minimal tests** (§13 C3), in real mode:
- `parseMesh(lit-cube.glb)` gives one mesh with a `MeshStandardMaterial`;
- `draco-required.glb` rejects with 73.

**Fix what you break:** nothing breaks. The new check runs after the A checks, so loading files into `R.loadedScripts` cannot change their `scriptsFor` results.

- [ ] **Step 1: Precondition**

```bash
git status --short -- scripts/wasbas/make-g3d-assets.mjs ui/js/wasbas/runtime/gfx3d-assets.js internal/wasbas/testdata/g3d .gitattributes scripts/wasbas/test-g3d-unit.mjs scripts/test-wasbas.mjs
git grep -c "path.join(RUNTIME_DIR, 'gfx3d-render.js')," -- scripts/test-wasbas.mjs
```
Expected:
- The first command prints nothing. Otherwise stop and report.
- The second prints `scripts/test-wasbas.mjs:1`, the line C2 added. Otherwise stop and report.

- [ ] **Step 2: Impact check for `BUDGET_FILES`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "BUDGET_FILES" --direction upstream --repo .
```
Expected:
- `BUDGET_FILES` is used only by `checkLineBudget` in `scripts/test-wasbas.mjs`.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN or ambiguous: confirm with the command below and go on.
```bash
git grep -n -w BUDGET_FILES -- scripts/test-wasbas.mjs
```
Expected: the definition and the loop in `checkLineBudget`.

- [ ] **Step 3: Add the failing check**

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
// Later tasks add their checks above this line (P6 Part A contract).
```
New:
```js
// --- the real 3D runtime in Node (C3, C4; P6 Part C contract C-C5) ---

const G3D_FIXTURES = path.join(RUNTIME_DIR, '..', '..', '..', '..', 'internal', 'wasbas', 'testdata', 'g3d');

// loadReal3d loads both vendor bundles and then the named runtime files into this context, each once per process
// (R.loadedScripts), as the runner does for a real-mode wb_g3d module.
function loadReal3d(files) {
  loadVendorNode(['three-core.iife.js', 'three-loaders.iife.js']);
  for (const file of files) {
    const key = 'runtime/' + file;
    if (R.loadedScripts.has(key)) continue;
    const filename = path.join(RUNTIME_DIR, file);
    vm.runInThisContext(readFileSync(filename, 'utf8'), { filename });
    R.loadedScripts.add(key);
  }
}

// quietly awaits fn with console.error silenced: in Node, GLTFLoader cannot decode images and logs each one, and
// the textures stay null (P6 Part 0 §7.4).
async function quietly(fn) {
  const error = console.error;
  console.error = () => {};
  try {
    return await fn();
  } finally {
    console.error = error;
  }
}

check('real 3D: parseMesh gives lit-cube.glb as one MeshStandardMaterial mesh and rejects draco-required.glb with 73 (C3)', async () => {
  loadReal3d(['gfx3d-render.js', 'gfx3d-assets.js']);
  const fixture = (name) => readFileSync(path.join(G3D_FIXTURES, name));
  const decoded = await quietly(() => R.g3dAssets.parseMesh(fixture('lit-cube.glb'), 'glb'));
  const meshes = [];
  decoded.root.traverse((o) => {
    if (o.isMesh) meshes.push(o);
  });
  assert.equal(meshes.length, 1, 'one mesh');
  assert.equal(meshes[0].material.isMeshStandardMaterial, true, 'a MeshStandardMaterial');
  assert.deepEqual(decoded.clips, [], 'no clips');
  await assert.rejects(R.g3dAssets.parseMesh(fixture('draco-required.glb'), 'glb'), (err) => err.number === 73 && /KHR_draco_mesh_compression/.test(err.detail));
});

// Later tasks add their checks above this line (P6 Part A contract).
```

- [ ] **Step 4: Run the test and see it fail**

```bash
node scripts/wasbas/test-g3d-unit.mjs; echo "exit $?"
```
Expected:
- `FAIL real 3D: parseMesh gives lit-cube.glb …` with `ENOENT: no such file or directory, open '…gfx3d-assets.js'`;
- then `g3d unit: 1 of 7 checks failed` and `exit 1`.

- [ ] **Step 5: Create the generator**

File: `scripts/wasbas/make-g3d-assets.mjs`
```js
// WasBas 3D asset generator (P6 Part 0 P6-16, P6 Part C contract C-C1). Own code on node: built-ins only: a GLB
// writer with glTF animation channels, a PNG encoder (node:zlib), a WAV writer with a small synthesizer, and the
// modes that write the test fixtures (--fixtures) and, from Part F2 on, the demo assets. The output is byte-identical
// on every run with the same Node build. The files it writes are MIT licensed, like WasBas.
// Run: node scripts/wasbas/make-g3d-assets.mjs --fixtures [--out <dir>]
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// FILE_CAP is the size cap of one generated file (P6 Part 0 §10.2).
export const FILE_CAP = 512 * 1024;

// GL holds the glTF enum numbers this generator writes.
export const GL = {
  TRIANGLES: 4,
  UNSIGNED_SHORT: 5123,
  UNSIGNED_INT: 5125,
  FLOAT: 5126,
  NEAREST: 9728,
  LINEAR: 9729,
  LINEAR_MIPMAP_LINEAR: 9987,
  REPEAT: 10497,
  CLAMP_TO_EDGE: 33071,
  ARRAY_BUFFER: 34962,
  ELEMENT_ARRAY_BUFFER: 34963,
};

const PNG_SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);
const GLB_MAGIC = 0x46546c67;
const GLB_JSON = 0x4e4f534a;
const GLB_BIN = 0x004e4942;
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

const align4 = (n) => (n + 3) & ~3;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// chunk is one PNG chunk: length, type, data and the CRC of type and data.
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

// filtered is byte x of row y after PNG filter type f (0 None, 1 Sub, 2 Up, 3 Average, 4 Paeth).
function filtered(f, px, y, x, stride, bpp) {
  const at = y * stride + x;
  const a = x >= bpp ? px[at - bpp] : 0;
  const b = y > 0 ? px[at - stride] : 0;
  const c = x >= bpp && y > 0 ? px[at - stride - bpp] : 0;
  if (f === 0) return px[at];
  if (f === 1) return (px[at] - a) & 255;
  if (f === 2) return (px[at] - b) & 255;
  if (f === 3) return (px[at] - ((a + b) >> 1)) & 255;
  return (px[at] - paeth(a, b, c)) & 255;
}

// png encodes 8-bit RGBA (channels 4) or RGB (channels 3) pixels, row 0 on top. Each row takes the filter with the
// smallest sum of its bytes read as signed (the PNG specification's heuristic); deflate runs at level 9.
export function png(w, h, pixels, channels = 4) {
  if (channels !== 3 && channels !== 4) throw new Error('png: channels must be 3 or 4');
  const stride = w * channels;
  if (!(w >= 1 && h >= 1) || pixels.length !== stride * h) {
    throw new Error(`png: ${w} x ${h} x ${channels} needs ${stride * h} bytes, got ${pixels.length}`);
  }
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    let best = 0;
    let bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      let sum = 0;
      for (let x = 0; x < stride; x++) {
        const v = filtered(f, pixels, y, x, stride, channels);
        sum += v < 128 ? v : 256 - v;
      }
      if (sum < bestSum) {
        bestSum = sum;
        best = f;
      }
    }
    const row = y * (stride + 1);
    raw[row] = best;
    for (let x = 0; x < stride; x++) raw[row + 1 + x] = filtered(best, pixels, y, x, stride, channels);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([PNG_SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// synth renders voice(t, i) for t = i / sampleRate over seconds into float samples for wav (P6-16).
export function synth(seconds, sampleRate, voice) {
  const n = Math.max(0, Math.round(seconds * sampleRate));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = voice(i / sampleRate, i);
  return out;
}

// wav is a mono 16-bit PCM WAV file of float samples, clamped to -1..1 (NaN gives 0).
export function wav(samples, sampleRate) {
  const n = samples.length;
  const out = Buffer.alloc(44 + 2 * n);
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + 2 * n, 4);
  out.write('WAVE', 8, 'latin1');
  out.write('fmt ', 12, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] || 0));
    out.writeInt16LE(Math.round(s * 32767), 44 + 2 * i);
  }
  return out;
}

// glb packs glTF JSON and a binary buffer into a GLB 2.0 file: the JSON chunk padded with spaces, the BIN chunk with
// zeros.
export function glb(json, bin) {
  const text = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonLen = align4(text.length);
  const binLen = bin && bin.length > 0 ? align4(bin.length) : 0;
  const total = 20 + jsonLen + (binLen > 0 ? 8 + binLen : 0);
  const out = Buffer.alloc(total);
  out.writeUInt32LE(GLB_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonLen, 12);
  out.writeUInt32LE(GLB_JSON, 16);
  out.set(text, 20);
  out.fill(0x20, 20 + text.length, 20 + jsonLen);
  if (binLen > 0) {
    const at = 20 + jsonLen;
    out.writeUInt32LE(binLen, at);
    out.writeUInt32LE(GLB_BIN, at + 4);
    out.set(bin, at + 8);
  }
  return out;
}

function componentType(array) {
  if (array instanceof Float32Array) return GL.FLOAT;
  if (array instanceof Uint16Array) return GL.UNSIGNED_SHORT;
  if (array instanceof Uint32Array) return GL.UNSIGNED_INT;
  throw new Error('GlbBuilder: accessors take a Float32Array, Uint16Array or Uint32Array');
}

function range(array, size) {
  const min = new Array(size).fill(Infinity);
  const max = new Array(size).fill(-Infinity);
  for (let i = 0; i < array.length; i++) {
    const k = i % size;
    if (array[i] < min[k]) min[k] = array[i];
    if (array[i] > max[k]) max[k] = array[i];
  }
  return { min, max };
}

// GlbBuilder collects glTF objects and one binary buffer. Every add method returns the index of what it added;
// primitive returns the primitive object itself, so a caller may add attributes such as COLOR_0.
export class GlbBuilder {
  constructor() {
    this.json = {
      asset: { version: '2.0', generator: 'WasBas make-g3d-assets' },
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      meshes: [],
      materials: [],
      textures: [],
      images: [],
      samplers: [],
      accessors: [],
      bufferViews: [],
      animations: [],
    };
    this.parts = [];
    this.length = 0;
  }

  push(list, def) {
    this.json[list].push(def);
    return this.json[list].length - 1;
  }

  // view appends the bytes of a typed array (or Buffer) at a 4-byte boundary as a buffer view.
  view(array, target) {
    const pad = align4(this.length) - this.length;
    if (pad > 0) {
      this.parts.push(new Uint8Array(pad));
      this.length += pad;
    }
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength).slice();
    const def = { buffer: 0, byteOffset: this.length, byteLength: bytes.length };
    if (target) def.target = target;
    this.parts.push(bytes);
    this.length += bytes.length;
    return this.push('bufferViews', def);
  }

  // accessor adds array as items of type ('SCALAR', 'VEC2', 'VEC3', 'VEC4'); bounds adds min and max, which glTF
  // requires for POSITION and for animation times.
  accessor(array, type, target, bounds) {
    const size = TYPE_SIZE[type];
    if (!size || array.length % size !== 0) throw new Error(`GlbBuilder: ${array.length} values do not make ${type} items`);
    const def = { bufferView: this.view(array, target), componentType: componentType(array), count: array.length / size, type: type };
    if (bounds) Object.assign(def, range(array, size));
    return this.push('accessors', def);
  }

  // primitive is a triangle primitive of geo {positions, normals?, uvs?, indices?} with material.
  primitive(geo, material) {
    const attributes = { POSITION: this.accessor(geo.positions, 'VEC3', GL.ARRAY_BUFFER, true) };
    if (geo.normals) attributes.NORMAL = this.accessor(geo.normals, 'VEC3', GL.ARRAY_BUFFER, false);
    if (geo.uvs) attributes.TEXCOORD_0 = this.accessor(geo.uvs, 'VEC2', GL.ARRAY_BUFFER, false);
    const def = { attributes: attributes, mode: GL.TRIANGLES };
    if (geo.indices) def.indices = this.accessor(geo.indices, 'SCALAR', GL.ELEMENT_ARRAY_BUFFER, false);
    if (material !== undefined) def.material = material;
    return def;
  }

  mesh(name, primitives) {
    return this.push('meshes', { name: name, primitives: primitives });
  }

  material(def) {
    return this.push('materials', def);
  }

  image(pngBytes) {
    return this.push('images', { bufferView: this.view(pngBytes), mimeType: 'image/png' });
  }

  sampler(def) {
    return this.push('samplers', def);
  }

  texture(image, sampler) {
    const def = { source: image };
    if (sampler !== undefined) def.sampler = sampler;
    return this.push('textures', def);
  }

  // node adds a node; root puts it into the default scene.
  node(def, root) {
    const index = this.push('nodes', def);
    if (root) this.json.scenes[0].nodes.push(index);
    return index;
  }

  // animation adds a clip; a channel is {node, path: 'translation' | 'rotation' | 'scale', times, values,
  // interpolation = 'LINEAR'} with Float32Array times (seconds) and values (VEC4 quaternions for rotation).
  animation(name, channels) {
    const samplers = [];
    const targets = [];
    for (const ch of channels) {
      samplers.push({
        input: this.accessor(ch.times, 'SCALAR', undefined, true),
        output: this.accessor(ch.values, ch.path === 'rotation' ? 'VEC4' : 'VEC3', undefined, false),
        interpolation: ch.interpolation || 'LINEAR',
      });
      targets.push({ sampler: samplers.length - 1, target: { node: ch.node, path: ch.path } });
    }
    return this.push('animations', { name: name, channels: targets, samplers: samplers });
  }

  // toGLB drops the empty top-level lists and returns the GLB bytes.
  toGLB() {
    const json = {};
    for (const [key, value] of Object.entries(this.json)) {
      if (!Array.isArray(value) || value.length > 0) json[key] = value;
    }
    const bin = new Uint8Array(align4(this.length));
    let at = 0;
    for (const part of this.parts) {
      bin.set(part, at);
      at += part.length;
    }
    if (bin.length > 0) json.buffers = [{ byteLength: bin.length }];
    return glb(json, bin);
  }
}

// Each box face is [normal, u axis, v axis] with u x v = normal, so the corners below run counter-clockwise seen from
// outside. A corner is [u sign, v sign, texture u, texture v]; glTF texture v runs down from the image top.
const BOX_FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const BOX_CORNERS = [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]];

// box is an sx x sy x sz box around the origin: 24 vertices with normals and a full texture per face.
export function box(sx, sy, sz) {
  const half = [sx / 2, sy / 2, sz / 2];
  const positions = new Float32Array(72);
  const normals = new Float32Array(72);
  const uvs = new Float32Array(48);
  const indices = new Uint16Array(36);
  let p = 0;
  let t = 0;
  let i = 0;
  BOX_FACES.forEach(([n, u, v], face) => {
    for (const [su, sv, tu, tv] of BOX_CORNERS) {
      for (let k = 0; k < 3; k++) {
        positions[p + k] = (n[k] + su * u[k] + sv * v[k]) * half[k];
        normals[p + k] = n[k];
      }
      p += 3;
      uvs[t++] = tu;
      uvs[t++] = tv;
    }
    for (const o of [0, 1, 2, 0, 2, 3]) indices[i++] = 4 * face + o;
  });
  return { positions, normals, uvs, indices };
}

// checker is size x size opaque RGBA pixels of cell-pixel squares in the colours a and b (0xRRGGBB), a at the
// top left.
export function checker(size, cell, a, b) {
  const px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = ((Math.floor(x / cell) + Math.floor(y / cell)) & 1) === 0 ? a : b;
      const j = 4 * (y * size + x);
      px[j] = (c >> 16) & 255;
      px[j + 1] = (c >> 8) & 255;
      px[j + 2] = c & 255;
      px[j + 3] = 255;
    }
  }
  return px;
}

// writeAsset writes one file below the cap and prints its repo-relative path, size and SHA-256.
export function writeAsset(dir, name, bytes) {
  if (bytes.length > FILE_CAP) throw new Error(`${name}: ${bytes.length} bytes is above the cap of ${FILE_CAP}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  writeFileSync(file, bytes);
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  console.log(`make-g3d-assets: ${rel} ${bytes.length} bytes sha256 ${createHash('sha256').update(bytes).digest('hex')}`);
  return file;
}

// cubeGlb is the 1 m fixture cube: with a texture, material Checker (8-pixel red and yellow squares, metallic 0,
// roughness 0.6); without one, material Plain. required names an extension the file then uses and requires.
function cubeGlb(textured, required) {
  const b = new GlbBuilder();
  let material;
  if (textured) {
    const image = b.image(png(64, 64, checker(64, 8, 0xe02020, 0xf0d020)));
    const sampler = b.sampler({ magFilter: GL.LINEAR, minFilter: GL.LINEAR_MIPMAP_LINEAR, wrapS: GL.REPEAT, wrapT: GL.REPEAT });
    const texture = b.texture(image, sampler);
    material = b.material({ name: 'Checker', pbrMetallicRoughness: { baseColorTexture: { index: texture }, metallicFactor: 0, roughnessFactor: 0.6 } });
  } else {
    material = b.material({ name: 'Plain', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 1], metallicFactor: 0, roughnessFactor: 0.6 } });
  }
  const mesh = b.mesh('Cube', [b.primitive(box(1, 1, 1), material)]);
  b.node({ name: 'Cube', mesh: mesh }, true);
  if (required) {
    b.json.extensionsUsed = [required];
    b.json.extensionsRequired = [required];
  }
  return b.toGLB();
}

// writeFixtures writes the GLB fixtures of the unit and browser tests (P6 Part 0 §11, §13 C3).
function writeFixtures(dir) {
  writeAsset(dir, 'lit-cube.glb', cubeGlb(true, ''));
  writeAsset(dir, 'draco-required.glb', cubeGlb(false, 'KHR_draco_mesh_compression'));
}

// MODES maps a command-line flag to its default directory and writer.
export const MODES = new Map([
  ['--fixtures', { dir: path.join(ROOT, 'internal', 'wasbas', 'testdata', 'g3d'), write: writeFixtures }],
]);
// F2 adds its demo mode below this line (P6 Part C contract).

// main runs one mode: argv is [flag] or [flag, '--out', dir]. It returns the exit code (2 for bad arguments).
export function main(argv) {
  const mode = MODES.get(argv[0]);
  const rest = argv.slice(1);
  const out = rest.length === 2 && rest[0] === '--out' ? path.resolve(rest[1]) : '';
  if (!mode || (rest.length !== 0 && !out)) {
    console.error('usage: node scripts/wasbas/make-g3d-assets.mjs ' + Array.from(MODES.keys()).join(' | ') + ' [--out <dir>]');
    return 2;
  }
  mode.write(out || mode.dir);
  return 0;
}

const entry = process.argv[1] ? path.resolve(process.argv[1]).toLowerCase() : '';
if (entry === fileURLToPath(import.meta.url).toLowerCase()) process.exitCode = main(process.argv.slice(2));
```

- [ ] **Step 6: Mark the fixtures binary (CR-C6)**

Edit: `.gitattributes`
Old:
```
# WasBas test data is compared byte for byte.
internal/wasbas/testdata/** text eol=lf
```
New:
```
# WasBas test data is compared byte for byte.
internal/wasbas/testdata/** text eol=lf
# The P6 mesh fixtures (scripts/wasbas/make-g3d-assets.mjs --fixtures) are binary.
internal/wasbas/testdata/g3d/*.glb binary
```

The rule covers only `testdata/g3d/*.glb`; do not widen it. F1 adds its own line for the demo assets.

- [ ] **Step 7: Generate the fixtures**

```bash
node scripts/wasbas/make-g3d-assets.mjs --fixtures
```
Expected: exactly two lines, each about 2–3 KB:
```
make-g3d-assets: internal/wasbas/testdata/g3d/lit-cube.glb <n> bytes sha256 <64 hex digits>
make-g3d-assets: internal/wasbas/testdata/g3d/draco-required.glb <n> bytes sha256 <64 hex digits>
```

```bash
first=$(sha256sum internal/wasbas/testdata/g3d/*.glb)
node scripts/wasbas/make-g3d-assets.mjs --fixtures > /dev/null
second=$(sha256sum internal/wasbas/testdata/g3d/*.glb)
[ "$first" = "$second" ] && echo deterministic || echo NOT-DETERMINISTIC
wc -c internal/wasbas/testdata/g3d/*.glb
git status --porcelain --untracked-files=all -- internal/wasbas
git check-attr text -- internal/wasbas/testdata/g3d/lit-cube.glb internal/wasbas/testdata/g3d/draco-required.glb
```
Review checklist (report each item):
1. **Sizes:** both files are below 512 KiB (`FILE_CAP`); expect about 2–3 KB each.
2. **Deterministic:** the script prints `deterministic`.
3. **No foreign paths:** `git status` under `internal/wasbas` shows only `?? internal/wasbas/testdata/g3d/draco-required.glb` and `?? internal/wasbas/testdata/g3d/lit-cube.glb`. Any other path means the generator wrote outside its directory: stop and report.
4. **Binary:** `git check-attr` prints `text: unset` for both files.

On any failed item: stop and report. Never hand-edit the GLBs.

- [ ] **Step 8: Create the loader module**

File: `ui/js/wasbas/runtime/gfx3d-assets.js`
```js
// WasBas real 3D assets (P6 Part 0 §7.3, §7.4). Classic script, loaded on demand for the real runtime only, after
// three-core.iife.js, three-loaders.iife.js and gfx3d-render.js. It touches no DOM at load time. R.g3dAssets:
//   - parseMesh(bytes, ext) parses a GLB, glTF, OBJ or STL file into {root, clips}. glTF goes through GLTFLoader with
//     the meshopt decoder after a check of its JSON: Draco, basisu, any other required extension GLTFLoader lacks,
//     and a buffer or image URI that is not data:, reject with 73. OBJ and STL meshes get the runtime's
//     MeshStandardMaterial (0xcccccc, roughness 0.6). Any other failure rejects with 53 and its reason. Meshes cast
//     and receive shadows, textures get 8x anisotropic filtering, and every GPU resource goes to R.g3dRender.own.
//   - textureFromRGBA(w, h, rgba) is a repeating, mipmapped sRGB texture of RGBA bytes whose row 0 is the image top
//     (v = 1).
//   - findChild(rec, name) is the first descendant, depth first, whose name matches name ignoring case, as given or
//     in the form GLTFLoader gives node names (P6 Part C, CR-C5).
//   - animate(g, rec, clip, speed), clipCount(rec) and advance(g, dt) play an entity's clips with one AnimationMixer
//     per entity: one clip at a time, looping; clip -1 stops; a clip number past the last is ignored.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const GLB_MAGIC = 0x46546c67;
  const CHUNK_JSON = 0x4e4f534a;
  const DRACO = 'KHR_draco_mesh_compression';
  const DETAIL_MAX = 200;
  const NAME_MAX = 80;
  const ANISOTROPY = 8;
  const MESH_COLOR = 0xcccccc;
  const MESH_ROUGHNESS = 0.6;

  // SUPPORTED are the extensions GLTFLoader 0.186.1 implements (GLTFLoader.js:629-652) except Draco and basisu,
  // whose decoders the runtime does not ship.
  const SUPPORTED = new Set([
    'KHR_binary_glTF',
    'KHR_lights_punctual',
    'KHR_materials_clearcoat',
    'KHR_materials_dispersion',
    'KHR_materials_ior',
    'KHR_materials_sheen',
    'KHR_materials_specular',
    'KHR_materials_transmission',
    'KHR_materials_iridescence',
    'KHR_materials_anisotropy',
    'KHR_materials_unlit',
    'KHR_materials_volume',
    'KHR_texture_transform',
    'KHR_mesh_quantization',
    'KHR_materials_emissive_strength',
    'EXT_materials_bump',
    'EXT_texture_webp',
    'EXT_texture_avif',
    'EXT_meshopt_compression',
    'KHR_meshopt_compression',
    'EXT_mesh_gpu_instancing',
  ]);

  // mixers maps a scene record to the animation states of its entities: Map(Object3D -> {mixer, action, clip}).
  const mixers = new WeakMap();

  function unsupported(detail) {
    return new R.WasBasRuntimeError(73, -1, detail);
  }

  function broken(detail) {
    return new R.WasBasRuntimeError(53, -1, String(detail).slice(0, DETAIL_MAX));
  }

  // copyBytes returns the bytes as a Uint8Array that owns its whole buffer: the loaders read u8.buffer, and a Node
  // Buffer may share a larger one.
  function copyBytes(bytes) {
    const src = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
    const out = new Uint8Array(src.length);
    out.set(src);
    return out;
  }

  function parseJSON(u8, bad) {
    let json = null;
    try {
      json = JSON.parse(new TextDecoder().decode(u8));
    } catch (err) {
      json = null;
    }
    if (!json || typeof json !== 'object') throw broken(bad);
    return json;
  }

  // gltfJSON returns the JSON of a GLB (its first chunk) or of a glTF text file.
  function gltfJSON(u8) {
    const view = new DataView(u8.buffer);
    if (u8.length >= 4 && view.getUint32(0, true) === GLB_MAGIC) {
      const len = u8.length >= 20 ? view.getUint32(12, true) : 0;
      if (len === 0 || view.getUint32(16, true) !== CHUNK_JSON || 20 + len > u8.length) throw broken('not a valid GLB file');
      return parseJSON(u8.subarray(20, 20 + len), 'not a valid GLB file');
    }
    return parseJSON(u8, 'not a valid glTF file');
  }

  // checkGltf raises 73 for what the runtime cannot load (Part 0 §7.4). GLTFLoader only warns about an unknown
  // required extension (GLTFLoader.js:535-537) and throws for Draco even when it is only used (:1951).
  function checkGltf(json) {
    const required = Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [];
    const used = Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [];
    for (const name of required) {
      if (!SUPPORTED.has(name)) throw unsupported('glTF extension ' + String(name).slice(0, NAME_MAX) + ' is not supported');
    }
    if (used.indexOf(DRACO) >= 0) throw unsupported('glTF extension ' + DRACO + ' is not supported');
    for (const list of [json.buffers, json.images]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item && typeof item.uri === 'string' && !/^data:/i.test(item.uri)) throw unsupported('external glTF files are not supported');
      }
    }
  }

  function loadGltf(u8) {
    checkGltf(gltfJSON(u8));
    const L = globalThis.WasBasThreeLoaders;
    const loader = new L.GLTFLoader();
    loader.setMeshoptDecoder(L.MeshoptDecoder);
    return new Promise(function (resolve, reject) {
      loader.parse(u8.buffer, '', function (gltf) {
        const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (root) resolve({ root: root, clips: gltf.animations || [] });
        else reject(broken('the glTF file has no scene'));
      }, reject);
    });
  }

  // standardFor is the runtime's mesh material for OBJ and STL; it keeps from's name, flat shading and vertex colours.
  function standardFor(THREE, from) {
    const m = new THREE.MeshStandardMaterial({ color: MESH_COLOR, roughness: MESH_ROUGHNESS, metalness: 0 });
    if (from) {
      m.name = from.name;
      m.flatShading = !!from.flatShading;
      m.vertexColors = !!from.vertexColors;
    }
    return m;
  }

  // loadObj swaps OBJLoader's MeshPhongMaterial for the runtime's material; meshes that shared one keep sharing.
  function loadObj(u8) {
    const THREE = globalThis.WasBasThree;
    const root = new globalThis.WasBasThreeLoaders.OBJLoader().parse(new TextDecoder().decode(u8));
    const swapped = new Map();
    root.traverse(function (o) {
      if (!o.isMesh) return;
      const many = Array.isArray(o.material);
      const list = (many ? o.material : [o.material]).map(function (old) {
        if (!swapped.has(old)) swapped.set(old, standardFor(THREE, old));
        return swapped.get(old);
      });
      o.material = many ? list : list[0];
    });
    for (const old of swapped.keys()) old.dispose();
    return { root: root, clips: [] };
  }

  function loadStl(u8) {
    const THREE = globalThis.WasBasThree;
    const geo = new globalThis.WasBasThreeLoaders.STLLoader().parse(u8.buffer);
    const pos = geo.getAttribute('position');
    if (!pos || pos.count < 3) {
      geo.dispose();
      throw broken('the STL file holds no triangles');
    }
    const material = standardFor(THREE, null);
    material.vertexColors = !!geo.hasColors;
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geo, material));
    return { root: root, clips: [] };
  }

  // prepare lets the meshes cast and receive shadows, sharpens textures at grazing angles and hands every GPU
  // resource below the root to R.g3dRender.own (P6 Part C, CR-C2).
  function prepare(loaded) {
    const list = new Set();
    loaded.root.traverse(function (o) {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
      if (o.isSkinnedMesh && o.skeleton) list.add(o.skeleton);
      if (o.geometry) list.add(o.geometry);
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        list.add(m);
        for (const key of Object.keys(m)) {
          const v = m[key];
          if (!v || !v.isTexture) continue;
          if (v.anisotropy < ANISOTROPY) v.anisotropy = ANISOTROPY;
          list.add(v);
        }
      }
    });
    R.g3dRender.own(loaded.root, Array.from(list));
    return loaded;
  }

  // parseMesh resolves with {root, clips} or rejects with WasBasRuntimeError 73 or 53 (Part 0 §7.3).
  function parseMesh(bytes, ext) {
    return new Promise(function (resolve) {
      const u8 = copyBytes(bytes);
      if (ext === 'obj') resolve(loadObj(u8));
      else if (ext === 'stl') resolve(loadStl(u8));
      else resolve(loadGltf(u8));
    }).then(prepare).catch(function (err) {
      if (err instanceof R.WasBasRuntimeError) throw err;
      throw broken(err && err.message ? err.message : String(err));
    });
  }

  // textureFromRGBA copies the rows bottom-up, so image row 0 lands at v = 1 (§5.1).
  function textureFromRGBA(w, h, rgba) {
    const THREE = globalThis.WasBasThree;
    const row = w * 4;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) data.set(rgba.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = ANISOTROPY;
    tex.needsUpdate = true;
    return tex;
  }

  function findChild(rec, name) {
    const want = String(name).toLowerCase();
    if (!want) return null;
    const clean = globalThis.WasBasThree.PropertyBinding.sanitizeNodeName(String(name)).toLowerCase();
    let found = null;
    rec.obj.traverse(function (o) {
      if (found || o === rec.obj) return;
      const n = o.name.toLowerCase();
      if (n === want || n === clean) found = o;
    });
    return found;
  }

  function clipCount(rec) {
    return rec.clips ? rec.clips.length : 0;
  }

  // animate plays clip of rec at speed (Animate). The same clip again only changes the speed.
  function animate(g, rec, clip, speed) {
    const THREE = globalThis.WasBasThree;
    let states = mixers.get(g);
    let state = states ? states.get(rec.obj) : undefined;
    if (clip === -1) {
      if (state && state.action) {
        state.mixer.stopAllAction();
        state.action = null;
        state.clip = -1;
      }
      return;
    }
    if (!(clip >= 0 && clip < clipCount(rec))) return;
    if (!states) {
      states = new Map();
      mixers.set(g, states);
    }
    if (!state) {
      state = { mixer: new THREE.AnimationMixer(rec.obj), action: null, clip: -1 };
      states.set(rec.obj, state);
    }
    if (state.clip !== clip) {
      if (state.action) state.action.stop();
      state.action = state.mixer.clipAction(rec.clips[clip]);
      state.action.reset();
      state.action.setLoop(THREE.LoopRepeat, Infinity);
      state.action.play();
      state.clip = clip;
    }
    state.action.timeScale = speed;
  }

  // advance moves every playing clip of g by dt seconds and drops the states of freed entities.
  function advance(g, dt) {
    const states = mixers.get(g);
    if (!states) return;
    for (const [obj, state] of states) {
      if (!g.handleOf.has(obj)) {
        state.mixer.stopAllAction();
        state.mixer.uncacheRoot(obj);
        states.delete(obj);
      } else if (state.action) {
        state.mixer.update(dt);
      }
    }
  }

  R.g3dAssets = {
    parseMesh: parseMesh,
    textureFromRGBA: textureFromRGBA,
    findChild: findChild,
    animate: animate,
    clipCount: clipCount,
    advance: advance,
  };
})();
```

The three APIs used, checked against `node_modules/three` 0.186.1:
- **GLTFLoader** (`examples/jsm/loaders/GLTFLoader.js`):
  - `parse(data, path, onLoad, onError)` at `:430-551`. Its `JSON.parse` can throw synchronously (`:439-462`), so the call runs inside a Promise executor.
  - `setMeshoptDecoder` at `:377`; `EXTENSIONS` at `:629-652`; Draco without a `DRACOLoader` throws at `:1951`.
  - When `createImageBitmap` is missing (Node), it uses `TextureLoader` (`:2654`). Texture failures resolve to `null` (`:3329-3333`) and are logged (`:3420`). Images go through `self.URL` (`:3355`, `:3368`).
  - Node names are sanitised at `:3759` with `PropertyBinding.sanitizeNodeName` (`src/animation/PropertyBinding.js:185-189`).
- **OBJLoader.parse(text)** (`OBJLoader.js:537`): it falls back to `MeshPhongMaterial` with `flatShading`/`vertexColors` (`:856-862`), and the materials are cached per hash and shared (`:864`).
- **STLLoader.parse(data)** (`STLLoader.js:118`): `hasColors` at `:271-275`.
- **Textures:**
  - `DataTexture` at `src/textures/DataTexture.js:32`;
  - constants `RepeatWrapping` `:556`, `LinearFilter` `:613`, `LinearMipmapLinearFilter` `:634`, `UnsignedByteType` `:643`, `SRGBColorSpace` `:1309`, `LoopRepeat` `:1134` (`src/constants.js`);
  - anisotropy is clamped to the GPU maximum at `WebGLTextures.js:702`.
- **Animation:**
  - `AnimationMixer` `clipAction` `:557`, `stopAllAction` `:652`, `update` `:676`, `uncacheRoot` `:801`;
  - `AnimationAction` `reset` `:202`, `setLoop` `:259`.

- [ ] **Step 9: Put the module under the line budget**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(RUNTIME_DIR, 'gfx3d-render.js'),
```
New:
```js
  path.join(RUNTIME_DIR, 'gfx3d-render.js'),
  path.join(RUNTIME_DIR, 'gfx3d-assets.js'),
```

- [ ] **Step 10: Run the tests and see them pass**

```bash
node scripts/wasbas/test-g3d-unit.mjs && node --check scripts/test-wasbas.mjs && wc -l ui/js/wasbas/runtime/gfx3d-assets.js scripts/wasbas/make-g3d-assets.mjs
```
Expected:
- `g3d unit: 7 checks OK`, with no GLTFLoader output (`quietly`);
- `wc` shows about 300 lines for `gfx3d-assets.js` and about 390 for the generator, both below 1,100.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): 3D mesh loaders, textures, animation and the asset generator with fixtures" -- scripts/wasbas/make-g3d-assets.mjs internal/wasbas/testdata/g3d/lit-cube.glb internal/wasbas/testdata/g3d/draco-required.glb .gitattributes ui/js/wasbas/runtime/gfx3d-assets.js scripts/wasbas/test-g3d-unit.mjs scripts/test-wasbas.mjs
```
Expected: detect-changes shows `BUDGET_FILES` changed and the new symbols of the two new files; PARTIAL is expected. The helper prints the new commit.

### Task C4: Picking, projection, particles and point clouds

**Batch:** 6 ★ (third and last task).

**Files:**
- Create: `ui/js/wasbas/runtime/gfx3d-fx.js`.
- Modify: `scripts/wasbas/test-g3d-unit.mjs`, `scripts/test-wasbas.mjs`.
- Test: `scripts/wasbas/test-g3d-unit.mjs`.

**Minimal tests** (§13 C4), in real mode: `CameraPick` through the screen centre:
- hits a cube 5 m in front;
- returns its handle;
- gives a `PickedZ` within 0.01 of the front face (−4.5).

Emitters and point clouds are covered by the batch-6 smoke.

**Fix what you break:** nothing breaks.

- [ ] **Step 1: Precondition**

```bash
git status --short -- ui/js/wasbas/runtime/gfx3d-fx.js scripts/wasbas/test-g3d-unit.mjs scripts/test-wasbas.mjs
git grep -c "path.join(RUNTIME_DIR, 'gfx3d-assets.js')," -- scripts/test-wasbas.mjs
```
Expected:
- The first command prints nothing. Otherwise stop and report.
- The second prints `scripts/test-wasbas.mjs:1`. Otherwise stop and report.

- [ ] **Step 2: Impact check for `BUDGET_FILES`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "BUDGET_FILES" --direction upstream --repo .
```
Expected:
- The same result as in C3: used only by `checkLineBudget`.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with the command below and go on.
```bash
git grep -n -w BUDGET_FILES -- scripts/test-wasbas.mjs
```
Expected: the definition and the loop in `checkLineBudget`.

- [ ] **Step 3: Add the failing check**

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
// Later tasks add their checks above this line (P6 Part A contract).
```
New:
```js
check('real 3D: CameraPick through the screen centre hits a cube 5 m ahead; PickedZ is its front face (C4)', () => {
  loadReal3d(['gfx3d-scene.js', 'gfx3d.js', 'gfx3d-render.js', 'gfx3d-assets.js', 'gfx3d-fx.js']);
  const host = R.createHost({ g3dModel: false });
  const g3d = host.imports.wb_g3d;
  const cam = g3d.create_camera(60, 0);
  const cube = g3d.create_cube(0);
  g3d.position_entity(cube, 0, 0, -5, 0, 0);
  assert.equal(g3d.camera_pick(cam, host.gfx.width / 2, host.gfx.height / 2, 0), cube, 'the cube handle');
  assert.equal(g3d.picked_entity(), cube);
  assert.ok(Math.abs(g3d.picked_z() + 4.5) < 0.01, 'PickedZ ' + g3d.picked_z());
});

// Later tasks add their checks above this line (P6 Part A contract).
```

- [ ] **Step 4: Run the test and see it fail**

```bash
node scripts/wasbas/test-g3d-unit.mjs; echo "exit $?"
```
Expected:
- `FAIL real 3D: CameraPick through the screen centre …` with `ENOENT: no such file or directory, open '…gfx3d-fx.js'`;
- then `g3d unit: 1 of 8 checks failed` and `exit 1`.

- [ ] **Step 5: Create the module**

File: `ui/js/wasbas/runtime/gfx3d-fx.js`
```js
// WasBas real 3D picking, projection and particles (P6 Part 0 §7.3, §7.5). Classic script, loaded on demand for the
// real runtime only, after three-core.iife.js and gfx3d-render.js. It touches no DOM at load time. R.g3dFx:
//   - pick(g, camRec, x, y, w, h) casts a ray through pixel x, y of a w x h screen with the camera the renderer draws
//     with (R.g3dRender.viewCamera) and returns the nearest hit {obj, point} among the visible, pickable meshes, or
//     null. EntityPickable covers an entity's meshes down to the next entity with its own handle (CR-C5); points and
//     emitters are never pickable.
//   - project(camRec, x, y, z, w, h) is the screen pixel of a world point; a point behind the camera gives -1, -1.
//   - createEmitter(max, texture), configure(rec, field, values) and burst(rec, n) run additive particles in world
//     space. They start at the emitter's world position along its world +Y inside the spread cone at speed ±20 %,
//     blend colour and size from start to end, fade in over the first 10 % of their life and out over the last
//     20 %. Sizes are metres. Each emitter draws from its own mulberry32 stream, seeded with its handle. A texture
//     replaces the soft round dot, image row 0 on top.
//   - createPoints(size) and addPoint(rec, x, y, z, color) build a point cloud in the entity's own space with a round
//     sprite made here; size is in screen pixels (CR-C5).
//   - advance(g, dt) ages, moves and spawns the particles of g's emitters before a frame.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const D2R = Math.PI / 180;
  const SPEED_JITTER = 0.2;
  const FADE_IN = 0.1;
  const FADE_OUT = 0.2;
  const STEP_MAX = 0.25;
  const CLOUD_START = 256;
  const SPRITE_SIZE = 64;
  const SPRITE_CORE = 0.7;

  // Particles are world-space points. A size in metres becomes pixels as three's PointsMaterial computes it:
  // size * projectionMatrix[1][1] * (viewport height / 2), divided by the view depth for a perspective camera.
  const EMITTER_VERTEX = [
    'attribute vec4 aColor;',
    'attribute float aSize;',
    'uniform float uScale;',
    'varying vec4 vColor;',
    'void main() {',
    '  vColor = aColor;',
    '  vec4 mv = viewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float px = aSize * projectionMatrix[1][1] * uScale;',
    '  gl_PointSize = isOrthographic ? px : px / max(-mv.z, 0.001);',
    '}',
  ].join('\n');

  // A soft round dot, (1 - d)^2 towards the rim, or the emitter's texture. The colour is linear; the blending is
  // additive, so the alpha scales the light a particle adds.
  const EMITTER_FRAGMENT = [
    '#ifdef WB_SPRITE',
    'uniform sampler2D uSprite;',
    '#endif',
    'varying vec4 vColor;',
    'void main() {',
    '#ifdef WB_SPRITE',
    '  vec4 t = texture2D(uSprite, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));',
    '  gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);',
    '#else',
    '  float d = length(gl_PointCoord - vec2(0.5)) * 2.0;',
    '  if (d >= 1.0) discard;',
    '  float a = (1.0 - d) * (1.0 - d);',
    '  gl_FragColor = vec4(vColor.rgb, vColor.a * a);',
    '#endif',
    '}',
  ].join('\n');

  // emitters maps an emitter's Points object to its particle state, clouds a point cloud's to its fill.
  const emitters = new WeakMap();
  const clouds = new WeakMap();
  let shared = null;

  // kit returns the shared three helpers, made on first use (three is loaded by then).
  function kit() {
    if (!shared) {
      const THREE = globalThis.WasBasThree;
      shared = {
        THREE: THREE,
        ray: new THREE.Raycaster(),
        ndc: new THREE.Vector2(),
        v: new THREE.Vector3(),
        axis: new THREE.Vector3(),
        u: new THREE.Vector3(),
        w: new THREE.Vector3(),
        color: new THREE.Color(),
        viewport: new THREE.Vector4(),
        sprite: null,
      };
    }
    return shared;
  }

  // mulberry32 is the generator of scripts/wasbas/node-host.mjs: floats in [0, 1).
  function mulberry32(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      let z = state;
      z = Math.imul(z ^ (z >>> 15), z | 1);
      z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
      return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
  }

  // collect adds the visible meshes below obj whose nearest registered record (obj's own, else the inherited flag)
  // is pickable.
  function collect(g, obj, pickable, list) {
    if (!obj.visible) return;
    let on = pickable;
    const h = g.handleOf.get(obj);
    if (h !== undefined) {
      const rec = g.entities.get(h);
      if (rec) on = rec.pickable;
    }
    if (on && obj.isMesh) list.push(obj);
    for (const child of obj.children) collect(g, child, on, list);
  }

  function pick(g, camRec, x, y, w, h) {
    const t = kit();
    g.scene.updateMatrixWorld();
    const cam = R.g3dRender.viewCamera(camRec, w, h);
    const list = [];
    collect(g, g.scene, true, list);
    if (list.length === 0) return null;
    t.ndc.set((x / w) * 2 - 1, -(y / h) * 2 + 1);
    t.ray.setFromCamera(t.ndc, cam);
    const hits = t.ray.intersectObjects(list, false);
    return hits.length > 0 ? { obj: hits[0].object, point: hits[0].point } : null;
  }

  function project(camRec, x, y, z, w, h) {
    const t = kit();
    const cam = R.g3dRender.viewCamera(camRec, w, h);
    t.v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    if (t.v.z >= 0) return { x: -1, y: -1 };
    t.v.applyMatrix4(cam.projectionMatrix);
    return { x: ((t.v.x + 1) / 2) * w, y: ((1 - t.v.y) / 2) * h };
  }

  function dynamic(THREE, count, itemSize) {
    return new THREE.BufferAttribute(new Float32Array(count * itemSize), itemSize).setUsage(THREE.DynamicDrawUsage);
  }

  // createEmitter is the Points object of CreateEmitter with room for max particles. Its settings start as
  // gfx3d.js's rec.emitter does: rate 0, life 1, speed 1, spread 0, no gravity, white, size 0.1.
  function createEmitter(max, texture) {
    const t = kit();
    const THREE = t.THREE;
    const geo = new THREE.BufferGeometry();
    const position = dynamic(THREE, max, 3);
    const color = dynamic(THREE, max, 4);
    const size = dynamic(THREE, max, 1);
    geo.setAttribute('position', position);
    geo.setAttribute('aColor', color);
    geo.setAttribute('aSize', size);
    geo.setDrawRange(0, 0);
    const material = new THREE.ShaderMaterial({
      name: 'WasBasEmitter',
      uniforms: { uScale: { value: 1 }, uSprite: { value: texture || null } },
      vertexShader: EMITTER_VERTEX,
      fragmentShader: EMITTER_FRAGMENT,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    if (texture) material.defines = { WB_SPRITE: '' };
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    points.onBeforeRender = function (renderer) {
      renderer.getCurrentViewport(t.viewport);
      material.uniforms.uScale.value = t.viewport.w / 2;
    };
    emitters.set(points, {
      max: max,
      n: 0,
      rng: null,
      carry: 0,
      rate: 0,
      life: 1,
      speed: 1,
      spread: 0,
      gx: 0,
      gy: 0,
      gz: 0,
      c0: new THREE.Color(1, 1, 1),
      c1: new THREE.Color(1, 1, 1),
      s0: 0.1,
      s1: 0.1,
      pos: position.array,
      vel: new Float32Array(max * 3),
      age: new Float32Array(max),
      span: new Float32Array(max),
      geo: geo,
      position: position,
      color: color,
      size: size,
    });
    R.g3dRender.own(points, [geo, material]);
    return points;
  }

  // configure takes the values gfx3d.js checked: 'rate' [perSecond, life], 'motion' [speed, spread, gx, gy, gz],
  // 'look' [startColor, endColor, startSize, endSize]. Colours turn linear as three's Color.setHex makes them.
  function configure(rec, field, values) {
    const s = emitters.get(rec.obj);
    if (!s) return;
    if (field === 'rate') {
      s.rate = values[0];
      s.life = values[1];
    } else if (field === 'motion') {
      s.speed = values[0];
      s.spread = values[1];
      s.gx = values[2];
      s.gy = values[3];
      s.gz = values[4];
    } else if (field === 'look') {
      s.c0.setHex(values[0]);
      s.c1.setHex(values[1]);
      s.s0 = values[2];
      s.s1 = values[3];
    }
  }

  // spawn starts up to count particles at the emitter's world position, along its world +Y inside the spread cone,
  // uniform over the cone's cap. Each particle takes three numbers of the emitter's stream.
  function spawn(s, rec, count) {
    const n = Math.min(count, s.max - s.n);
    if (!(n > 0)) return;
    const t = kit();
    if (!s.rng) s.rng = mulberry32(rec.h);
    const rng = s.rng;
    const e = rec.obj.matrixWorld.elements;
    const axis = t.axis.set(e[4], e[5], e[6]).normalize();
    const side = Math.abs(axis.x) < 0.9;
    const u = t.u.set(side ? 1 : 0, side ? 0 : 1, 0);
    const w = t.w.crossVectors(axis, u).normalize();
    u.crossVectors(w, axis);
    const cosMax = Math.cos(s.spread * D2R);
    for (let c = 0; c < n; c++) {
      const i = s.n++;
      const cosT = 1 - rng() * (1 - cosMax);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = rng() * 2 * Math.PI;
      const v = s.speed * (1 - SPEED_JITTER + 2 * SPEED_JITTER * rng());
      const a = sinT * Math.cos(phi);
      const b = sinT * Math.sin(phi);
      const j = 3 * i;
      s.pos[j] = e[12];
      s.pos[j + 1] = e[13];
      s.pos[j + 2] = e[14];
      s.vel[j] = (axis.x * cosT + u.x * a + w.x * b) * v;
      s.vel[j + 1] = (axis.y * cosT + u.y * a + w.y * b) * v;
      s.vel[j + 2] = (axis.z * cosT + u.z * a + w.z * b) * v;
      s.age[i] = 0;
      s.span[i] = s.life;
    }
  }

  function burst(rec, count) {
    const s = emitters.get(rec.obj);
    if (!s) return;
    rec.obj.updateWorldMatrix(true, false);
    spawn(s, rec, count);
  }

  // kill moves the last live particle into slot i.
  function kill(s, i) {
    const last = --s.n;
    if (i === last) return;
    const j = 3 * i;
    const l = 3 * last;
    for (let c = 0; c < 3; c++) {
      s.pos[j + c] = s.pos[l + c];
      s.vel[j + c] = s.vel[l + c];
    }
    s.age[i] = s.age[last];
    s.span[i] = s.span[last];
  }

  // stepEmitter ages and moves the particles by dt under gravity, then spawns rate * dt new ones (the fraction carries
  // over to the next frame).
  function stepEmitter(s, rec, dt) {
    const dvx = s.gx * dt;
    const dvy = s.gy * dt;
    const dvz = s.gz * dt;
    let i = 0;
    while (i < s.n) {
      s.age[i] += dt;
      if (s.age[i] >= s.span[i]) {
        kill(s, i);
        continue;
      }
      const j = 3 * i;
      s.vel[j] += dvx;
      s.vel[j + 1] += dvy;
      s.vel[j + 2] += dvz;
      s.pos[j] += s.vel[j] * dt;
      s.pos[j + 1] += s.vel[j + 1] * dt;
      s.pos[j + 2] += s.vel[j + 2] * dt;
      i++;
    }
    if (s.rate > 0) {
      s.carry += s.rate * dt;
      const due = Math.floor(s.carry);
      s.carry -= due;
      spawn(s, rec, due);
    }
  }

  function upload(attr, count) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * attr.itemSize);
    attr.needsUpdate = true;
  }

  // write fills colour, fade and size for the live particles and uploads only that part of the buffers.
  function write(s) {
    const col = s.color.array;
    const size = s.size.array;
    for (let i = 0; i < s.n; i++) {
      const f = s.span[i] > 0 ? s.age[i] / s.span[i] : 1;
      const j = 4 * i;
      col[j] = s.c0.r + (s.c1.r - s.c0.r) * f;
      col[j + 1] = s.c0.g + (s.c1.g - s.c0.g) * f;
      col[j + 2] = s.c0.b + (s.c1.b - s.c0.b) * f;
      col[j + 3] = Math.min(1, f / FADE_IN) * Math.min(1, (1 - f) / FADE_OUT);
      size[i] = s.s0 + (s.s1 - s.s0) * f;
    }
    s.geo.setDrawRange(0, s.n);
    if (s.n === 0) return;
    upload(s.position, s.n);
    upload(s.color, s.n);
    upload(s.size, s.n);
  }

  // advance steps every live emitter of g; a long pause counts as at most a quarter second.
  function advance(g, dt) {
    const d = Math.min(STEP_MAX, Math.max(0, dt || 0));
    for (const rec of g.entities.values()) {
      if (rec.kind !== 'emitter') continue;
      const s = emitters.get(rec.obj);
      if (!s) continue;
      rec.obj.updateWorldMatrix(true, false);
      stepEmitter(s, rec, d);
      write(s);
    }
  }

  // sprite is the shared white dot of the point clouds: opaque to 70 % of the radius, then a smooth edge. It lives
  // as long as the page and is never in g.owned.
  function sprite(THREE) {
    const t = kit();
    if (t.sprite) return t.sprite;
    const n = SPRITE_SIZE;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = ((x + 0.5) / n) * 2 - 1;
        const dy = ((y + 0.5) / n) * 2 - 1;
        const e = Math.min(1, Math.max(0, (Math.sqrt(dx * dx + dy * dy) - SPRITE_CORE) / (1 - SPRITE_CORE)));
        const j = 4 * (y * n + x);
        data[j] = 255;
        data[j + 1] = 255;
        data[j + 2] = 255;
        data[j + 3] = Math.round(255 * (1 - e * e * (3 - 2 * e)));
      }
    }
    const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    t.sprite = tex;
    return tex;
  }

  function cloudGeometry(THREE, cap) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', dynamic(THREE, cap, 3));
    geo.setAttribute('color', dynamic(THREE, cap, 3));
    geo.setDrawRange(0, 0);
    return geo;
  }

  function createPoints(size) {
    const THREE = kit().THREE;
    const geo = cloudGeometry(THREE, CLOUD_START);
    const material = new THREE.PointsMaterial({ size: size, sizeAttenuation: false, map: sprite(THREE), vertexColors: true, transparent: true, depthWrite: false });
    const points = new THREE.Points(geo, material);
    points.frustumCulled = false;
    clouds.set(points, { n: 0, cap: CLOUD_START });
    R.g3dRender.own(points, [geo, material]);
    return points;
  }

  // addPoint appends one point. A full cloud moves to a geometry of twice the room; the old one is freed at once
  // (a second dispose at run end does nothing).
  function addPoint(rec, x, y, z, color) {
    const c = clouds.get(rec.obj);
    if (!c) return;
    const t = kit();
    let geo = rec.obj.geometry;
    if (c.n === c.cap) {
      const bigger = cloudGeometry(t.THREE, c.cap * 2);
      bigger.attributes.position.array.set(geo.attributes.position.array);
      bigger.attributes.color.array.set(geo.attributes.color.array);
      geo.dispose();
      rec.obj.geometry = bigger;
      R.g3dRender.own(rec.obj, [bigger]);
      c.cap *= 2;
      geo = bigger;
    }
    const i = c.n++;
    t.color.setHex(color);
    geo.attributes.position.setXYZ(i, x, y, z);
    geo.attributes.color.setXYZ(i, t.color.r, t.color.g, t.color.b);
    geo.setDrawRange(0, c.n);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  R.g3dFx = {
    pick: pick,
    project: project,
    createEmitter: createEmitter,
    configure: configure,
    burst: burst,
    createPoints: createPoints,
    addPoint: addPoint,
    advance: advance,
  };
})();
```

The three APIs used, checked against `node_modules/three` 0.186.1:
- **Raycaster:** `setFromCamera` at `src/core/Raycaster.js:119-139`; `intersectObjects(objects, recursive)` at `:218`.
- **WebGLRenderer:**
  - `getCurrentViewport` at `WebGLRenderer.js:781`;
  - `object.onBeforeRender(renderer, …)` at `:2158`;
  - the `isOrthographic` uniform is set at `:2634`, and `ShaderMaterial` declares it in its vertex prefix (`WebGLProgram.js:605`).
- **Buffers:**
  - `BufferAttribute` `setUsage` `:167`, `addUpdateRange` `:181`, `clearUpdateRanges` `:190`, `setXYZ` `:580`;
  - `BufferGeometry.setDrawRange` at `:363`.
- **Colour:** `Color.setHex(hex, colorSpace = SRGBColorSpace)` at `src/math/Color.js:204` (sRGB in, linear working colours out).
- **Points:** `PointsMaterial.sizeAttenuation` at `:111`. It is turned off, because attenuation uses the renderer's construction-time height (`WebGLRenderer.js:2776`, CR-C5).
- **Constants:** `AdditiveBlending` `:133`, `DynamicDrawUsage` `:1569`, `LinearFilter` `:613`, `LinearMipmapLinearFilter` `:634`.

- [ ] **Step 6: Put the module under the line budget**

Edit: `scripts/test-wasbas.mjs`
Old:
```js
  path.join(RUNTIME_DIR, 'gfx3d-assets.js'),
```
New:
```js
  path.join(RUNTIME_DIR, 'gfx3d-assets.js'),
  path.join(RUNTIME_DIR, 'gfx3d-fx.js'),
```

- [ ] **Step 7: Run the tests and see them pass**

```bash
node scripts/wasbas/test-g3d-unit.mjs && node --check scripts/test-wasbas.mjs && wc -l ui/js/wasbas/runtime/gfx3d-fx.js
```
Expected:
- `g3d unit: 8 checks OK`;
- about 440 lines for `gfx3d-fx.js`, below 1,100.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): 3D picking, projection, particles and point clouds" -- ui/js/wasbas/runtime/gfx3d-fx.js scripts/wasbas/test-g3d-unit.mjs scripts/test-wasbas.mjs
```
Expected: detect-changes shows `BUDGET_FILES` changed and the new symbols of `gfx3d-fx.js`; PARTIAL is expected. The helper prints the new commit.

## Batch 6 smoke (coordinator, after Task C4)

**Gate first.** Run the full suite once (§13):
```bash
npm run test:wasbas
```
Expected:
- the output includes `g3d unit: 8 checks OK`;
- the last line is `wasbas: <n> cases, <m> runs, <k> demos OK`.

**The program.** Keep it outside the repo, for example in `C:/disposable/wasbas/p6/smoke/p6c-smoke.bas`. Run it in the WasBas browser pane on a WebGL2 GPU.
- The sun is low in the north-north-east (elevation 10°, azimuth 20°), so its disc is in the picture.
- The light uses the C-C4 rule: `RotateEntity light, -el, 180 - az, 0`, which here is −10, 160.

```basic
' P6 Part C smoke: sky and sun, metal, soft shadows, bloom, sparks and 2D on top.
Screen 1280, 720
Dim cam As Integer = CreateCamera(50)
PositionEntity cam, 0, 1.4, 4.2
LookAt cam, 0, 0.6, 0
WorldSun 10, 20, 3
WorldExposure 0.6
WorldShadows 1
WorldBloom 0.8, 0.4, 1.5
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -10, 160, 0
LightShadow sun, 1, 2048, 5
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 30, 1, 30
EntityColor ground, RGB(120, 128, 110)
EntityPBR ground, 0, 0.8
Dim cube As Integer = CreateCube()
PositionEntity cube, -0.9, 0.5, 0
EntityColor cube, RGB(230, 170, 80)
EntityPBR cube, 1, 0.2
Dim orb As Integer = CreateSphere(48)
PositionEntity orb, 0.9, 0.5, 0
EntityEmissive orb, RGB(80, 180, 255), 6
Dim sparks As Integer = CreateEmitter(2000)
PositionEntity sparks, 0.9, 1.05, 0
EmitterRate sparks, 300, 1.2
EmitterMotion sparks, 2, 30, 0, -3, 0
EmitterLook sparks, RGB(255, 220, 120), RGB(255, 40, 0), 0.05, 0.01
Do
    TurnEntity cube, 0, 30 * DeltaTime(), 0
    RenderWorld
    DrawText 20, 20, "P6 Part C smoke", RGB(255, 255, 255)
    Flip
Loop
```

**What to look for** (report each item, with a screenshot). Each item names the part to blame if it fails.

| # | Expected | If not |
|---|---|---|
| 1 | Sky from a warm horizon to blue overhead. A sun disc right of centre, with clouds drifting slowly. | C2 `skyMesh`/`frame` |
| 2 | The gold cube shows the sky's colours on its faces, changing as it turns. It is not flat brown. | C2 `environment` (no PMREM; `EXT_color_buffer_float` missing?) |
| 3 | Long shadows towards the camera. Soft edges, no stripes (acne) on the ground or the cube, no gap where the cube and orb touch the ground. | CR-C3 values in `g.shadow`, `PCFShadowMap` in C2 |
| 4 | Only the sun disc, the orb and the densest sparks glow. | C2 `bloom`; see the threshold note in Self-review |
| 5 | Sparks are round, soft and additive. They go from yellow to red, fade in and out, and fall back under gravity. No squares. | C4 shader and `write` |
| 6 | Smooth cube and orb silhouettes (4× MSAA). | C2 `sceneTarget` fell back |
| 7 | The 2D text is crisp on top of the 3D picture in every frame. | C1 `endExternal`/`drawLayer` |
| 8 | The browser console shows no three or WebGL warnings or errors: no `PCFSoftShadowMap` notice, no `GL_INVALID_*`. | the part that logs |
| 9 | Stop the program, then run it again: the same picture, no console errors. | C2 `disposeG3d`/`dispose` |

If the whole sky glows (item 4), raise the threshold until only the disc, the orb and the sparks glow. Report the value: G's docs need it (see Self-review).

## Self-review

**Part 0 coverage**

| Part 0 item | Where |
|---|---|
| §7.1 device hooks | C1 Step 4; CR-C4 |
| §7.2 steps 1–10, sky, shadows, dispose | C2 Steps 3–4 (frame order, `resetState` twice, `beginExternal`/`endExternal`, `drawLayer`); CR-C1 |
| §7.3 call names | C2 `frame`, `dispose`; C3 `parseMesh`, `textureFromRGBA`, `findChild`, `animate`, `clipCount`, `advance`; C4 `pick`, `project`, `createEmitter`, `configure`, `burst`, `createPoints`, `addPoint`, `advance` |
| §7.4 loaders | C3 Step 8: 73 for Draco, basisu, unknown required extensions and external URIs; 53 for parse failures; OBJ/STL material; null textures in Node accepted |
| §7.5 picking, projection, particles | C4 Step 5 |
| §5.1 rows 93–103, 108–115, 127–128, 158–159, 167–175 | C2 (world settings), C4 (pick/project, particles, points), C3 (LoadMesh, FindChild, textures, Animate, AnimationCount) |
| P6-7 (MSAA) | C2 `sceneTarget` |
| P6-16 generator | C3 Step 5: GLB writer, PNG via `node:zlib`, animation channels, WAV writer plus `synth` |
| §11 E1 fixture | C3 `lit-cube.glb`: red and yellow checks under any light |
| §13 C1–C4 tests | C1 Step 1, C3 Step 3 and C4 Step 3; C2 has none, as planned |
| §3 files and shared-file order | `runner.js` after A3 (C2); `test-wasbas.mjs` B2 → C2 → C3 → C4 (anchors `physics.js` → `gfx3d-render.js` → `gfx3d-assets.js`); `test-g3d-unit.mjs` A4 → C3 → C4; `make-g3d-assets.mjs` C3 → F2. The one file outside §3 is `.gitattributes` (CR-C6). |
| Quality bar | Linear light plus ACES and exposure (C2 `output`); soft, acne-free shadows (CR-C3, `PCFShadowMap`); sky environment map through PMREM (C2); threshold bloom (C2); additive soft sprites (C4); 4× MSAA (C2) |

**Tests**
- C1: one new check, and the existing fallback check fixed (`EXTERNAL_HOOKS`).
- C2: none.
- C3: one check (`g3d unit: 7 checks OK`).
- C4: one check (`8 checks OK`).
- Nothing else. No Go test pins the new runtime files: `js_sync_test.go` reads only the six core files.

**Placeholder scan**
- No File or Edit block holds `…`, TODO or TBD.
- `<n>`, `<hex>` and `<64 hex digits>` appear only in Expected lines, as counts and hashes.
- `<dir>` appears in the generator's usage text on purpose.
- There is no backslash-u escape anywhere.

**Names and signatures checked against §5–§9 and B's real call sites** (`D:/dev-scratch/wasbas-p6-dry/ui/js/wasbas/runtime/gfx3d.js`):

| Call | Line in `gfx3d.js` | C's definition |
|---|---|---|
| `textureFromRGBA(w, h, rgba)` | :111, :628 | C3 |
| `parseMesh(bytes, ext)` → `{root, clips}` | :135, :167 | C3 |
| `g3dAssets.advance(g, dt)` and `g3dFx.advance(g, dt)` | :203–204 | C3, C4 |
| `frame(g, cam, dev)` | :207 | C2 |
| `dispose(g)` | :258 | C2 |
| `pick(g, cam, x, y, host.gfx.width, host.gfx.height)` → `{obj, point}` | :295 | C4 |
| `project(cam, x, y, z, w, h)` → `{x, y}` | :321 | C4 |
| `findChild(rec, name)` | :412 | C3 |
| `createEmitter(max, t.tex)` | :686 | C4 |
| `configure(rec, 'rate' \| 'motion' \| 'look', values)`, value order as passed | :695, :706, :716 | C4 |
| `burst(rec, count)` | :721 | C4 |
| `createPoints(size)` | :727 | C4 |
| `addPoint(rec, x, y, z, color & RGB_MASK)` | :732 | C4 |
| `animate(g, rec, clip, speed)` | :739 | C3 |
| `clipCount(rec)` | :743 | C3 |

- C reads these record fields: `h`, `kind`, `obj`, `ortho`, `pickable` and `clips`.
- C reads these `g` fields: `three`, `scene`, `entities`, `handleOf`, `owned`, `geoCache` and `world`.
- The `world` fields match `defaultWorld()` in `gfx3d-scene.js`: `clearColor`, `sky {top, horizon, ground}`, `sun {elevation, azimuth, turbidity}`, `environment`, `shadows`, `exposure`, `bloom {strength, radius, threshold}` and `version`.
- C never calls `g.worldOf`.

**Generate and commit lines**
- **Generate step.** C3 Step 7:
  - its title starts with "Generate";
  - the command stands alone in its own bash block;
  - the checks follow in a second block, with a review checklist covering caps, determinism (SHA-256 of two runs), foreign paths and `check-attr`;
  - the GLBs are never File blocks.
- **Commit steps.** Every task ends with `detect-changes` and `commit-paths.sh`. Each names every path the task wrote:
  - C1: 2 paths;
  - C2: 3 paths;
  - C3: 7 paths, including both GLBs and `.gitattributes`;
  - C4: 3 paths.
- **Preconditions.** Every task starts with a `git status --short` precondition on its own paths.

**Change requests and contract notes**
- **CR-C1 to CR-C6** are accepted. CR-C3 is in B1a's text as a coordinator erratum, and the dry-run `gfx3d-scene.js:336-341` shows it.
- **C-C1 additions:**
  - The generator also exports `synth(seconds, sampleRate, voice)`, because P6-16 asks for a WAV synthesizer.
  - `GlbBuilder.primitive` returns the primitive object, so F2 can add `COLOR_0`.
  - F2's `MODES.set` line runs before `main`. Any constant it uses must be defined above the marker line or inline (TDZ).
- **C-C1 correction:** the remark that demo assets need no `.gitattributes` line is superseded. F1 adds its own line, and C3's rule stays at `internal/wasbas/testdata/g3d/*.glb`.
- **C-C4 bloom threshold (settled by CR-C7).** With the Sky scaled by 0.1 and the clamped high pass, `WorldSun` scenes use threshold 1.5 with a directional light of 3 at exposure 1; `WorldSky` and night scenes use 0.85–1. Smoke run 2 confirms it. G's docs quote C-C4.
- **Known limit, for G2's docs:** `CopyEntity` of a skinned model keeps the skin bound to the source's bones. B's `g.copy` uses `Object3D.clone`, and `SkeletonUtils` is not in the vendor bundle. Node-transform clips do play on copies.

<!-- END OF PART C PLAN -->

---

## CR-C7: Sun sky on the light scale, clamped bloom, smoke run 2

**Source.** Smoke run 1 on the dry worktree (`C:/disposable/wasbas/p6/smoke/smoke-1-findings.md`). All luminance values here are linear scene luminance (Rec. 709 weights) before exposure, the same quantity run 1 measured.

**What run 1 showed**

- **Bloom floods the frame.** Even at threshold 100 the whole frame turned white.
  - three's `LuminosityHighPassShader` lets the whole texel through once its luminance is above the threshold. It does not subtract the threshold.
  - Run 1 had about 276 pixels above 64 (the sun disc, up to 3.37e4), so the blur received about 9.4e6 of light.
  - `UnrealBloomPass` adds `3 × strength × Σ factor_i × blur_i`, and `Σ factor_i` is 3 at every radius.
  - The widest blur level (cumulative σ ≈ 257 px) alone added about 7 at the frame centre, 420 px from the disc, at strength 0.8.
- **The Sky is about ten times brighter than the lights.**
  - At a 10° sun: 3.6 overhead, 28.4 in the aureole (q99), and 3.4e4 for the disc.
  - On the ground, the sky's environment light was 0.13–0.23. The directional light of intensity 3 added only 0.03.
  - The sky outshone the sun four to eight times. At exposure 0.6 the overhead sky read white, and it hid the sparks.
- **Build errors.** `WorldShadows 1` and `LightShadow sun, 1, 2048, 5` give WB2011, because both parameters are Boolean.

**Decision 1: subtractive, clamped high pass, `BLOOM_CLAMP = 8`**

- A texel of luminance `v` adds `min(v − threshold, 8)`, in its own hue. The texel is first capped at 60000, because half floats overflow to infinity above 65504 and `inf × 0` would be NaN.
- The shader is set once, when the pass is made. `render()` still writes `luminosityThreshold` every frame.
- **Effect on the disc.**
  - The disc now feeds 276 × 8 ≈ 2.2e3 into the blur, about 4,000 times less than run 1.
  - At the frame centre its glow is below 0.002.
  - Within about 10 px of the disc, the two sharpest levels add about `3 × strength × 5`, which is 7.5 at strength 0.5. That is a bounded glare.
- **Why 8.**
  - An `EntityEmissive` part up to threshold + 8 (white at intensity 9.5 over threshold 1.5) keeps a glow that grows with its intensity.
  - Hotter pixels glow like such a part instead of flaring. That covers the disc (3.4e3 after Decision 2) and sun glints on smooth metal (about 1e2).
  - With 32, the disc's glow would reach four times as far and glints would flare. With 2, emissive intensities 4 and 40 would look the same.
- **Limit.** If a large area is above the threshold, it still gains up to 9 × strength × its excess, because every blur level fills up. Keeping big areas below the threshold is the threshold's job (Decision 3).

**Decision 2: `SKY_SCALE = 0.1`**

- `makeSun` rewrites the last colour line of three 0.186.1's Sky fragment shader from `gl_FragColor = vec4( texColor, 1.0 );` to `gl_FragColor = vec4( texColor * 0.100000, 1.0 );`.
  - That line occurs exactly once in `ui/js/vendor/wasbas/three-core.iife.js` (line 4465).
  - A three without it throws in the frame. A unit assertion also catches it at test time.
- The view sky and the environment twin both come from `makeSun`, so PMREM bakes the same scaled sky.
- `WorldSky` gradient domes are not affected.

| Quantity (sun 10°, exposure 1) | Run 1 (scale 1) | After CR-C7 |
|---|---|---|
| Sky overhead | 3.6 | 0.36 |
| Sky top-left | 1.29 | 0.13 |
| q90 (sky away from the sun) | 7.3 | 0.73 |
| q99 (aureole) | 28.4 | 2.8 |
| Disc | 3.4e4 | 3.4e3 |
| Ground light from the sky (sunlit and shadow) | 0.13–0.23 | 0.013–0.023 |
| Ground direct, `CreateLight` intensity 3 | 0.03 | 0.03 |
| Orb (emissive 6) | 2.93 | about 2.54 |

- **The sky reads blue.**
  - ACES maps a neutral 0.36 to sRGB 177 of 255, and the zenith's blue channel leads, so the sky reads mid blue.
  - At 30° the Sky is about 2.35 times brighter. three's sun intensity `1000·(1 − e^(−(1.611 − zenith)/1.5))` is 133 at 10° and 313 at 30°. Overhead becomes about 0.85, a neutral 221, which reads pale blue.
  - Run 1 put a neutral 2.16 on screen, which is 243 (white).
  - A scale of 0.2 would give 1.7 at 30°, which is 239 (white). So 0.1 is the largest scale that keeps 10–30° blue.
- **The sky's light is the same order as the sun.** Ground albedo luminance is 0.205 (RGB 120,128,110) and the light colour luminance is 0.86 (RGB 255,236,210). Direct light is `I · sin(el) · 0.205 · 0.86 / π`.

| Sun elevation | Direct, I = 3 | Sky light at scale 0.1 | Sky / direct |
|---|---|---|---|
| 10° | 0.029 | 0.013–0.023 | 0.45–0.8 |
| 30° | 0.084 | 0.031–0.054 | 0.37–0.64 |

- **Why not 0.05.** It would halve the sky light to a ratio of 0.2–0.4. Shadowed ground would be 0.009 at 10°, which is sRGB 7 of 255 (black).

**Decision 3: light, exposure and threshold under `WorldSun`**

- Use `CreateLight("directional", RGB(255, 236, 210), 3)`, turned with `RotateEntity light, -el, 180 - az, 0`, at exposure 1.
  - Intensities 2.5–4 work, and the default directional 2.5 is inside that range.
  - At 30–45° a sunlit surface shows about its own colour. For example, albedo 0.205 at 40° gives 0.16, which is sRGB 120 for its own sRGB 122.
- Use bloom threshold 1.5.
  - The sky away from the sun stays below it up to about 40° elevation. The aureole near the disc (2–3.3 at 10°) glows as a glare.
  - Use 0.85–1 with `WorldSky` or at night.
  - Use strength 0.3–0.6.
- An emissive part glows when `intensity × its colour's linear luminance` is about 1 above the threshold:
  - white: intensity 2.5 or more;
  - RGB(80,180,255), luminance 0.416: intensity 6 or more.
- **Particles are LDR.** `EmitterLook` colours are 0–255. With additive blending, one spark adds at most its colour's luminance: 0.74 for RGB(255,220,120) and 0.23 for RGB(255,40,0).
  - Sparks now stand out clearly against the scaled sky (0.1–0.7) and the ground (0.02–0.06).
  - They cross a 1.5 threshold only where several overlap.
  - Glowing sparks need threshold 0.9 or less over a dark backdrop. The other way is an HDR emitter intensity, which is an API change outside this CR. Flag it for F/G if a demo needs it.
- **Unchanged.**
  - `defaultWorld()` in `gfx3d-scene.js` (exposure 1, environment 1, bloom off).
  - `LIGHT_DEFAULTS` and validation in `gfx3d.js`.
  - No default changes are needed.

**Notes**

- three resolves a multisampled target and then invalidates its colour buffer, but only on Oculus Browser (`WebGLTextures.js:10`). There, C2's additive bloom blend into the multisampled scene target would land on discarded samples. Elsewhere it is safe. Out of scope.
- If Part E's E1 asserts sky pixel colours, it must use the run-2 scale.

### Task CR-C7: Sky scale and clamped bloom

**Batch:** 6, after Task C4 and before the batch-6 smoke.

**Files:**
- Modify: `ui/js/wasbas/runtime/gfx3d-render.js`, `scripts/wasbas/test-g3d-unit.mjs`.

**Minimal tests:** two assertions in the existing A4 check guard the two vendor anchors. Smoke run 2 and its probe check the picture. There is no new check.

- [ ] **Step 1: Precondition**

```bash
git status --short -- ui/js/wasbas/runtime/gfx3d-render.js scripts/wasbas/test-g3d-unit.mjs
git grep -c -F "gl_FragColor = vec4( texColor, 1.0 );" -- ui/js/vendor/wasbas/three-core.iife.js
git grep -c -F "this.materialHighPassFilter=new" -- ui/js/vendor/wasbas/three-core.iife.js
node scripts/wasbas/test-g3d-unit.mjs
```
Expected:
- The first command prints nothing. Otherwise stop and report.
- The second and third each print `ui/js/vendor/wasbas/three-core.iife.js:1`. Otherwise the vendored three changed: stop and report.
- The last prints `g3d unit: <n> checks OK` (9 in the dry worktree after D2). Note n.

- [ ] **Step 2: Impact check for `makeSun` and `bloom`**

```bash
for s in makeSun bloom; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected:
- Judge only the entries in `ui/js/wasbas/runtime/gfx3d-render.js`. Both are closures of its IIFE, so UNKNOWN is expected.
- `bloom` is an ambiguous name. Ignore entries in other apps.
- On HIGH or CRITICAL for these entries: stop and report.
- On UNKNOWN: confirm and go on.
```bash
git grep -n -E "makeSun\(|[^.a-zA-Z]bloom\(" -- ui/js/wasbas/runtime
```
Expected: four lines, all in `gfx3d-render.js`:
- `function makeSun(`;
- `makeSun(THREE, !twin)` in `skyMesh`;
- `function bloom(`;
- `bloom(THREE, ds, world.bloom, w, h)` in `frame`.

- [ ] **Step 3: Header comment**

Edit: `ui/js/wasbas/runtime/gfx3d-render.js`
Old:
```js
//     without EXT_color_buffer_float), bloom (UnrealBloomPass) adds to that target when its strength is above 0,
//     and three's OutputShader (ACES filmic, exposure, sRGB) writes an RGBA8 target. The device draws that texture
//     as one full-screen layer. renderer.resetState() runs before and after the three work.
//   - The backdrop is a gradient dome (WorldSky) or three's Sky with the WorldSun direction, on the far plane. A twin
//     without the sun disc becomes the environment map through PMREMGenerator, so PBR metals reflect the sky. The
//     map is rebuilt when the sky changes or the context comes back.
```
New:
```js
//     without EXT_color_buffer_float), bloom (UnrealBloomPass with a clamped, subtractive high pass) adds to that
//     target when its strength is above 0, and three's OutputShader (ACES filmic, exposure, sRGB) writes an RGBA8
//     target. The device draws that texture as one full-screen layer. renderer.resetState() runs before and after
//     the three work.
//   - The backdrop is a gradient dome (WorldSky) or three's Sky with the WorldSun direction and its radiance times
//     SKY_SCALE, on the far plane. A twin without the sun disc becomes the environment map through PMREMGenerator,
//     so PBR metals reflect the sky. The map is rebuilt when the sky changes or the context comes back.
```

- [ ] **Step 4: Constants**

Edit: `ui/js/wasbas/runtime/gfx3d-render.js`
Old:
```js
  const MSAA_SAMPLES = 4;
  const ENV_SIZE = 256;
  const ENV_NEAR = 0.1;
  const ENV_FAR = 100;
  const SKY_RAYLEIGH = 2;
  const D2R = Math.PI / 180;
```
New:
```js
  const MSAA_SAMPLES = 4;
  const ENV_SIZE = 256;
  const ENV_NEAR = 0.1;
  const ENV_FAR = 100;
  const SKY_RAYLEIGH = 2;
  const D2R = Math.PI / 180;

  // three's Sky comes out about ten times too bright for WasBas lights: with the sun at 10 degrees it gives 3.6
  // overhead and 28 in the aureole, and its environment light outshines a directional light of 3 on the ground four
  // to eight times (P6 Part C, CR-C7). makeSun multiplies the Sky's output by SKY_SCALE by rewriting SKY_ANCHOR, the
  // colour line of three 0.186.1's Sky fragment shader.
  const SKY_SCALE = 0.1;
  const SKY_ANCHOR = 'gl_FragColor = vec4( texColor, 1.0 );';

  // Bloom's high pass (CR-C7): a texel of luminance v adds min(v - threshold, BLOOM_CLAMP) of light in its own hue,
  // so a sun disc or a metal glint glows like a bright emitter instead of flooding the frame. three's
  // LuminosityHighPassShader passes the whole texel once v is above the threshold. Half floats overflow to infinity
  // above 65504, so the texel is capped first. luminance() comes from three's ShaderMaterial prefix.
  const BLOOM_CLAMP = 8;
  const BLOOM_HIGH_PASS = [
    'uniform sampler2D tDiffuse;',
    'uniform float luminosityThreshold;',
    'varying vec2 vUv;',
    'void main() {',
    '  vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(60000.0));',
    '  float v = luminance(c);',
    '  float excess = clamp(v - luminosityThreshold, 0.0, ' + BLOOM_CLAMP.toFixed(1) + ');',
    '  gl_FragColor = vec4(c * (excess / max(v, 1e-4)), 1.0);',
    '}',
  ].join('\n');
```

- [ ] **Step 5: `makeSun` scales the Sky**

Edit: `ui/js/wasbas/runtime/gfx3d-render.js`
Old:
```js
  function makeSun(THREE, depthTest) {
    const sky = new THREE.Sky();
    sky.material.depthTest = depthTest;
    sky.material.uniforms.rayleigh.value = SKY_RAYLEIGH;
    sky.frustumCulled = false;
    return sky;
  }
```
New:
```js
  // makeSun returns three's Sky with its radiance times SKY_SCALE. The view sky and the environment twin both come
  // from here, so PMREM bakes the same scaled sky the camera sees. A three without the anchor fails the frame.
  function makeSun(THREE, depthTest) {
    const sky = new THREE.Sky();
    const src = sky.material.fragmentShader;
    if (src.indexOf(SKY_ANCHOR) < 0) {
      throw new Error('wasbas: three Sky shader has no "' + SKY_ANCHOR + '"; update SKY_ANCHOR in gfx3d-render.js');
    }
    const scaled = 'gl_FragColor = vec4( texColor * ' + SKY_SCALE.toFixed(6) + ', 1.0 );';
    sky.material.fragmentShader = src.replace(SKY_ANCHOR, scaled);
    sky.material.depthTest = depthTest;
    sky.material.uniforms.rayleigh.value = SKY_RAYLEIGH;
    sky.frustumCulled = false;
    return sky;
  }
```

- [ ] **Step 6: `bloom` installs the clamped high pass**

Edit: `ui/js/wasbas/runtime/gfx3d-render.js`
Old:
```js
  // bloom adds UnrealBloomPass's glow of the bright parts to the scene target itself.
  function bloom(THREE, ds, settings, w, h) {
    if (!ds.bloom) {
      ds.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), settings.strength, settings.radius, settings.threshold);
    } else if (ds.bloomW !== w || ds.bloomH !== h) {
```
New:
```js
  // bloom adds UnrealBloomPass's glow of the bright parts to the scene target itself. The pass gets the clamped high
  // pass (BLOOM_HIGH_PASS) once, when it is made; its render() sets the threshold uniform every frame.
  function bloom(THREE, ds, settings, w, h) {
    if (!ds.bloom) {
      ds.bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), settings.strength, settings.radius, settings.threshold);
      ds.bloom.materialHighPassFilter.fragmentShader = BLOOM_HIGH_PASS;
      ds.bloom.materialHighPassFilter.needsUpdate = true;
    } else if (ds.bloomW !== w || ds.bloomH !== h) {
```

- [ ] **Step 7: Anchor assertions in the A4 check**

Edit: `scripts/wasbas/test-g3d-unit.mjs`
Old:
```js
  assert.equal(typeof globalThis.WasBasThree.Object3D, 'function');
  assert.ok(R.loadedScripts.has('vendor/three-core.iife.js'));
});
```
New:
```js
  assert.equal(typeof globalThis.WasBasThree.Object3D, 'function');
  assert.ok(R.loadedScripts.has('vendor/three-core.iife.js'));
  // gfx3d-render.js rewrites this line of the Sky shader and replaces this pass's high-pass shader (CR-C7).
  const T = globalThis.WasBasThree;
  assert.ok(new T.Sky().material.fragmentShader.includes('gl_FragColor = vec4( texColor, 1.0 );'), 'Sky anchor');
  const pass = new T.UnrealBloomPass(new T.Vector2(64, 64), 1, 0, 1);
  assert.ok(pass.materialHighPassFilter.uniforms.luminosityThreshold, 'bloom high pass uniforms');
});
```

- [ ] **Step 8: Run the checks**

```bash
node scripts/wasbas/test-g3d-unit.mjs && node --check ui/js/wasbas/runtime/gfx3d-render.js && wc -l ui/js/wasbas/runtime/gfx3d-render.js
```
Expected:
- `g3d unit: <n> checks OK`, with the same n as in Step 1. The C3 and C4 checks load the edited `gfx3d-render.js`.
- `wc` shows about 455 lines, below 1,100.
- If the A4 check fails while constructing `Sky` or `UnrealBloomPass` (not on an assertion): stop and report.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "fix(wasbas): put the sun sky on the light scale and clamp bloom in the real 3D runtime" -- ui/js/wasbas/runtime/gfx3d-render.js scripts/wasbas/test-g3d-unit.mjs
```
Expected: detect-changes shows `makeSun` and `bloom` changed, plus the new constants. PARTIAL is expected. The helper prints the new commit.

## Batch 6 smoke, run 2 (coordinator, after Task CR-C7)

For the rerun, this section replaces the program, the table and the closing paragraph of `## Batch 6 smoke`. Run it with the same harness as run 1:
```bash
node C:/disposable/wasbas/p6/smoke/serve.mjs --root D:/dev-scratch/wasbas-p6-dry --port 8897 --profile ide C:/disposable/wasbas/p6/smoke/p6c-smoke.bas
```
Then open `http://127.0.0.1:8897/?sandbox=0&gfx=webgl2`.

**Changes from run 1:**
- `WorldExposure` 0.6 → 1.
- `WorldBloom` strength 0.8 → 0.5.
- The Boolean fixes.
- Kept, now on the right scale: light intensity 3, threshold 1.5 and orb emissive 6.

```basic
' P6 Part C smoke, run 2 (CR-C7): sky and sun, metal, soft shadows, bloom, sparks and 2D on top.
Screen 1280, 720
Dim cam As Integer = CreateCamera(50)
PositionEntity cam, 0, 1.4, 4.2
LookAt cam, 0, 0.6, 0
WorldSun 10, 20, 3
WorldExposure 1
WorldShadows True
WorldBloom 0.5, 0.4, 1.5
Dim sun As Integer = CreateLight("directional", RGB(255, 236, 210), 3)
RotateEntity sun, -10, 160, 0
LightShadow sun, True, 2048, 5
Dim ground As Integer = CreatePlane()
ScaleEntity ground, 30, 1, 30
EntityColor ground, RGB(120, 128, 110)
EntityPBR ground, 0, 0.8
Dim cube As Integer = CreateCube()
PositionEntity cube, -0.9, 0.5, 0
EntityColor cube, RGB(230, 170, 80)
EntityPBR cube, 1, 0.2
Dim orb As Integer = CreateSphere(48)
PositionEntity orb, 0.9, 0.5, 0
EntityEmissive orb, RGB(80, 180, 255), 6
Dim sparks As Integer = CreateEmitter(2000)
PositionEntity sparks, 0.9, 1.05, 0
EmitterRate sparks, 300, 1.2
EmitterMotion sparks, 2, 30, 0, -3, 0
EmitterLook sparks, RGB(255, 220, 120), RGB(255, 40, 0), 0.05, 0.01
Do
    TurnEntity cube, 0, 30 * DeltaTime(), 0
    RenderWorld
    DrawText 20, 20, "P6 Part C smoke", RGB(255, 255, 255)
    Flip
Loop
```

**What to look for** (report each item, with a screenshot).

| # | Expected | If not |
|---|---|---|
| 1 | A bright, warm band at the horizon and a mid blue sky overhead, not white. The sun disc is right of centre near the top (about pixel 935, 55). Clouds drift slowly. | CR-C7 `makeSun` (scale not applied) |
| 2 | The cube's top face is bright gold, because it mirrors the sky near the sun. The side faces mirror the dim ground and horizon, and they get darker and lighter as the cube turns. The scene is darker than run 1, but the cube is not one flat colour. | C2 `environment` |
| 3 | The ground in the sun is dark olive, which fits a 10° sun. The long shadows towards the camera are clearly darker but not black. Soft edges, no acne. | CR-C3; CR-C7 `SKY_SCALE` |
| 4 | Only the sun and the orb glow. The sun: its disc plus a glare that is white within about 120 px and gone by about 300 px, so it does not reach the frame centre. The orb: a near-white core with a blue halo. The rest of the sky, the ground, the cube (except brief glints) and the 2D text do not glow. Sparks need not glow, because they are LDR (C-C4). | CR-C7 `bloom` / `BLOOM_HIGH_PASS` |
| 5 | Sparks are clearly visible against the sky and the ground: round, soft, additive, yellow to red, fading in and out, falling back. | C4 shader and `write` |
| 6 | Smooth cube and orb silhouettes (4× MSAA). | C2 `sceneTarget` |
| 7 | The 2D text is crisp on top in every frame. | C1 `endExternal`/`drawLayer` |
| 8 | The console shows no three or WebGL errors. In particular there is no `THREE.WebGLProgram: Shader Error` (that would be the new high pass or the Sky patch) and no `GL_INVALID_*`. ANGLE X4122 notes are fine. | CR-C7 shader strings |
| 9 | Stop the program and run it again: the same picture, no console errors. | C2 `dispose` |
| 10 | The probe below prints `CR-C7 probe: gates PASS`. | the failing row names the part |

**Probe.** Start the smoke and wait about two seconds. Then paste this into the DevTools console of the page. It reports once, on the next frame with bloom.

```js
// CR-C7 probe (smoke run 2). Paste into the DevTools console of the WasBas page while the smoke runs at 1280 x 720.
// On the next frame with bloom it reads the scene target before and after bloom as linear luminance (Rec. 709,
// before exposure), the quantity smoke run 1 measured, and prints a table and one verdict line.
(() => {
  const P = globalThis.WasBasThree.UnrealBloomPass.prototype;
  const original = P.render;
  const half = (b) => {
    const e = (b >> 10) & 31;
    const m = b & 1023;
    const v = e === 0 ? m * 5.960464477539063e-8 : e === 31 ? (m ? NaN : Infinity) : Math.pow(2, e - 15) * (1 + m / 1024);
    return b & 0x8000 ? -v : v;
  };
  // grab returns the luminance of rt with row 0 at the top (readPixels starts at the bottom row).
  const grab = (renderer, rt) => {
    const w = rt.width;
    const h = rt.height;
    const raw = new Uint16Array(w * h * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, w, h, raw);
    const lum = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = ((h - 1 - y) * w + x) * 4;
        lum[y * w + x] = 0.2126 * half(raw[i]) + 0.7152 * half(raw[i + 1]) + 0.0722 * half(raw[i + 2]);
      }
    }
    return { w: w, h: h, lum: lum };
  };
  // sorted returns the values of the box [x0, y0, x1, y1] (inclusive, top-left origin) in ascending order.
  const sorted = (img, box) => {
    const out = [];
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) out.push(img.lum[y * img.w + x]);
    return out.sort((a, b) => a - b);
  };
  const median = (img, box) => { const v = sorted(img, box); return v[v.length >> 1]; };
  const top = (img, box) => { const v = sorted(img, box); return v[v.length - 1]; };
  const quantile = (img, q) => { const v = Float32Array.from(img.lum).sort(); return v[Math.floor(q * (v.length - 1))]; };
  const share = (img, t) => img.lum.reduce((n, v) => n + (v > t ? 1 : 0), 0) / img.lum.length;
  const BOX = {
    skyTopLeft: [0, 0, 63, 31],
    skyTopCentre: [608, 0, 671, 31],
    cornerBottomLeft: [0, 656, 63, 719],
    groundSun: [1150, 680, 1213, 711],
    groundShadow: [608, 696, 671, 715],
    orb: [794, 370, 809, 385],
    cube: [470, 370, 485, 385],
    centre: [632, 352, 647, 367],
    sparks: [760, 215, 845, 278],
  };
  P.render = function (renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    P.render = original;
    const before = grab(renderer, readBuffer);
    original.call(this, renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    const after = grab(renderer, readBuffer);
    if (before.w !== 1280 || before.h !== 720) console.warn('CR-C7 probe: the boxes assume 1280 x 720');
    const added = { w: before.w, h: before.h, lum: after.lum.map((v, i) => v - before.lum[i]) };
    let disc = 0;
    for (let i = 1; i < before.lum.length; i++) if (before.lum[i] > before.lum[disc]) disc = i;
    let most = 0;
    for (let i = 1; i < added.lum.length; i++) if (added.lum[i] > added.lum[most]) most = i;
    // [row, value, low, high, gate]
    const rows = [
      ['disc max before', before.lum[disc], 1500, 6000, true],
      ['sky top-centre before', median(before, BOX.skyTopCentre), 0.15, 0.9, true],
      ['q90 before', quantile(before, 0.9), 0.3, 1.2, true],
      ['added max', added.lum[most], 2, 60, true],
      ['added bottom-left corner', median(added, BOX.cornerBottomLeft), -0.01, 0.05, true],
      ['added sky top-left', median(added, BOX.skyTopLeft), -0.01, 0.05, true],
      ['added orb', median(added, BOX.orb), 0.5, 8, true],
      ['share after > 8', share(after, 8), 0, 0.01, true],
      ['sky top-left before', median(before, BOX.skyTopLeft), 0.06, 0.25, false],
      ['q99 before', quantile(before, 0.99), 1.5, 4, false],
      ['ground in sun before', median(before, BOX.groundSun), 0.03, 0.09, false],
      ['ground in orb shadow before', median(before, BOX.groundShadow), 0.008, 0.04, false],
      ['orb before', median(before, BOX.orb), 2.2, 3, false],
      ['cube before', median(before, BOX.cube), 0.01, 0.5, false],
      ['added frame centre', median(added, BOX.centre), 0.02, 0.6, false],
      ['sparks max - median before', top(before, BOX.sparks) - median(before, BOX.sparks), 0.3, 3, false],
    ];
    const ok = (r) => r[1] >= r[2] && r[1] <= r[3];
    console.log('CR-C7 probe: disc at ' + (disc % before.w) + ', ' + Math.floor(disc / before.w) +
      ' (run 1: 934, 51); added max at ' + (most % before.w) + ', ' + Math.floor(most / before.w));
    console.table(rows.map((r) => ({ row: r[0], value: +r[1].toPrecision(3), expected: r[2] + ' .. ' + r[3], gate: r[4], ok: ok(r) })));
    const failed = rows.filter((r) => r[4] && !ok(r)).map((r) => r[0]);
    console.log(failed.length ? 'CR-C7 probe: gate FAIL: ' + failed.join(', ') : 'CR-C7 probe: gates PASS');
  };
  console.log('CR-C7 probe armed; it reports on the next frame with bloom.');
})();
```

**Reading the probe.** The predicted values come from the run-1 measurements and the decisions above.

| Row | Predicted | Run 1 | A gate failure means |
|---|---|---|---|
| disc max before | about 3.4e3, at about 935, 55 | 3.37e4 | above 6000: `SKY_SCALE` not applied |
| sky top-centre before | about 0.36 | 3.63 | above 0.9: scale not applied |
| q90 before | about 0.73 | 7.3 | the same |
| added max | about 11, next to the disc | thousands | above 60: the high pass is not clamped (Step 6 not active); below 2: bloom is off |
| added corners | below 0.01 | the frame flooded | the glare is not bounded |
| added orb | about 3 | n/a | the orb does not glow (threshold or high pass) |
| share after > 8 | about 0.1 % (disc and its rim) | most of the frame | a flood |
| ground in sun / orb shadow | about 0.047 / 0.018 | 0.16–0.26 | guide: sky light versus sun (Decision 2) |
| sparks max − median | about 0.6 | sparks invisible | guide: sparks stand out against the backdrop |

The guide rows (gate false) inform tuning. If one is far off, report the value instead of changing code.

<!-- END CR-C7 -->
